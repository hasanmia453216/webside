import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ConfirmedOrder, StoreSettings } from '../types/store';
import { formatPrice, type CurrencyCode } from '../utils/currency';
import {
  getAccessToken,
  getFirebaseIdToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from '../lib/googleAuth';
import {
  createOrderTrackerSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetInfo,
  syncDailyLogToSheet,
  syncMonthlyReportToSheet,
  type SpreadsheetInfo,
} from '../lib/googleSheets';
import { GoogleSignInButton } from './GoogleSignInButton';

interface MerchantAiReportsProps {
  orders: ConfirmedOrder[];
  currency: CurrencyCode;
  settings: StoreSettings;
}

interface DailyAiResult {
  headline: string;
  executiveSummary: string;
  actionRecommendation: string;
  sheetRowNote: string;
  bengaliNote: string;
}

interface MonthlyAiResult {
  reportTitle: string;
  overviewNarrative: string;
  topInsights: string[];
  nextMonthActions: string[];
  sheetSummaryCell: string;
  bengaliSummary: string;
}

interface PendingConfirmAction {
  kind: 'daily' | 'monthly';
  title: string;
  description: string;
  details: string[];
}

const STORAGE_SHEET_KEY = 'kuro_oak_google_sheet_v1';

function getOrderDateIso(order: ConfirmedOrder): string {
  return order.createdAt.slice(0, 10);
}

export function MerchantAiReports({
  orders,
  currency,
  settings,
}: MerchantAiReportsProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const latest = orders[0]?.createdAt?.slice(0, 10);
    return latest || new Date().toISOString().slice(0, 10);
  });

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const latest = orders[0]?.createdAt?.slice(0, 7);
    return latest || new Date().toISOString().slice(0, 7);
  });

  // Google Auth state (token strictly cached in memory via googleAuth.ts)
  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // Linked Spreadsheet metadata (ID/title/URL only, never tokens)
  const [spreadsheet, setSpreadsheet] = useState<SpreadsheetInfo | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SHEET_KEY);
      return saved ? (JSON.parse(saved) as SpreadsheetInfo) : null;
    } catch {
      return null;
    }
  });
  const [sheetInput, setSheetInput] = useState('');
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetStatusMsg, setSheetStatusMsg] = useState('');
  const [sheetError, setSheetError] = useState('');

  // AI Daily state
  const [dailyAi, setDailyAi] = useState<DailyAiResult | null>(null);
  const [dailyAiLoading, setDailyAiLoading] = useState(false);
  const [dailyAiError, setDailyAiError] = useState('');

  // AI Monthly state
  const [monthlyAi, setMonthlyAi] = useState<MonthlyAiResult | null>(null);
  const [monthlyAiLoading, setMonthlyAiLoading] = useState(false);
  const [monthlyAiError, setMonthlyAiError] = useState('');

  // Mandatory confirmation dialog for Google Sheets mutations
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);

  useEffect(() => {
    const unsub = initAuth((user, sheetsToken) => {
      setGoogleUser(user);
      setNeedsAuth(!user || !sheetsToken);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    try {
      if (spreadsheet) {
        localStorage.setItem(STORAGE_SHEET_KEY, JSON.stringify(spreadsheet));
      } else {
        localStorage.removeItem(STORAGE_SHEET_KEY);
      }
    } catch {
      // ignore storage failure
    }
  }, [spreadsheet]);

  // Reset AI summaries when date or month changes so displayed text always matches selection
  useEffect(() => {
    setDailyAi(null);
    setDailyAiError('');
  }, [selectedDate]);

  useEffect(() => {
    setMonthlyAi(null);
    setMonthlyAiError('');
  }, [selectedMonth]);

  // Daily breakdown metrics
  const dailyMetrics = useMemo(() => {
    const dayOrders = orders.filter((o) => getOrderDateIso(o) === selectedDate);
    let delivered = 0;
    let cancelled = 0;
    let returned = 0;
    let pending = 0;
    let deliveredRevUsd = 0;
    let lostRevUsd = 0;

    for (const o of dayOrders) {
      if (o.status === 'Delivered') {
        delivered += 1;
        deliveredRevUsd += o.total;
      } else if (o.status === 'Cancelled') {
        cancelled += 1;
        lostRevUsd += o.total;
      } else if (o.status === 'Returned') {
        returned += 1;
        lostRevUsd += o.total;
      } else {
        pending += 1;
      }
    }

    return {
      dayOrders,
      totalOrders: dayOrders.length,
      delivered,
      cancelled,
      returned,
      pending,
      deliveredRevUsd,
      lostRevUsd,
    };
  }, [orders, selectedDate]);

  // Monthly daily ledger rows + grand totals
  const monthlyMetrics = useMemo(() => {
    const monthOrders = orders.filter((o) => getOrderDateIso(o).startsWith(selectedMonth));
    const byDate = new Map<
      string,
      {
        date: string;
        totalOrders: number;
        delivered: number;
        cancelled: number;
        returned: number;
        pending: number;
        deliveredRevUsd: number;
        lostRevUsd: number;
      }
    >();

    for (const o of monthOrders) {
      const date = getOrderDateIso(o);
      const current = byDate.get(date) ?? {
        date,
        totalOrders: 0,
        delivered: 0,
        cancelled: 0,
        returned: 0,
        pending: 0,
        deliveredRevUsd: 0,
        lostRevUsd: 0,
      };
      current.totalOrders += 1;
      if (o.status === 'Delivered') {
        current.delivered += 1;
        current.deliveredRevUsd += o.total;
      } else if (o.status === 'Cancelled') {
        current.cancelled += 1;
        current.lostRevUsd += o.total;
      } else if (o.status === 'Returned') {
        current.returned += 1;
        current.lostRevUsd += o.total;
      } else {
        current.pending += 1;
      }
      byDate.set(date, current);
    }

    const dailyRows = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));

    const totals = dailyRows.reduce(
      (acc, row) => ({
        totalOrders: acc.totalOrders + row.totalOrders,
        delivered: acc.delivered + row.delivered,
        cancelled: acc.cancelled + row.cancelled,
        returned: acc.returned + row.returned,
        pending: acc.pending + row.pending,
        deliveredRevUsd: acc.deliveredRevUsd + row.deliveredRevUsd,
        lostRevUsd: acc.lostRevUsd + row.lostRevUsd,
      }),
      {
        totalOrders: 0,
        delivered: 0,
        cancelled: 0,
        returned: 0,
        pending: 0,
        deliveredRevUsd: 0,
        lostRevUsd: 0,
      },
    );

    const deliveryRatePercent =
      totals.totalOrders > 0 ? Math.round((totals.delivered / totals.totalOrders) * 100) : 0;

    return {
      dailyRows,
      totals,
      deliveryRatePercent,
    };
  }, [orders, selectedMonth]);

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthError('');
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setNeedsAuth(false);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logoutGoogle();
    setGoogleUser(null);
    setNeedsAuth(true);
    setSheetStatusMsg('');
  };

  const requireToken = (): string | null => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setSheetError('Please sign in with Google to access Google Sheets.');
      return null;
    }
    return token;
  };

  const handleCreateSpreadsheet = async () => {
    const token = requireToken();
    if (!token) return;

    setSheetLoading(true);
    setSheetError('');
    setSheetStatusMsg('');
    try {
      const info = await createOrderTrackerSpreadsheet(token, 'H.I.A Shopbd.com');
      setSpreadsheet(info);
      setSheetStatusMsg(`Created "${info.title}" with Daily Log, Monthly Report & Order Details tabs.`);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Failed to create Google Sheet.');
    } finally {
      setSheetLoading(false);
    }
  };

  const handleConnectExistingSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = requireToken();
    if (!token || !sheetInput.trim()) return;

    setSheetLoading(true);
    setSheetError('');
    setSheetStatusMsg('');
    try {
      const id = extractSpreadsheetId(sheetInput);
      const info = await fetchSpreadsheetInfo(token, id);
      setSpreadsheet(info);
      setSheetInput('');
      setSheetStatusMsg(`Connected to "${info.title}".`);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Could not access that spreadsheet.');
    } finally {
      setSheetLoading(false);
    }
  };

  const handleRunDailyAi = async () => {
    setDailyAiLoading(true);
    setDailyAiError('');
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) {
        throw new Error('Admin sign-in session required to run AI analysis.');
      }

      const res = await fetch('/api/ai/daily-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          date: selectedDate,
          currency,
          counts: {
            totalOrders: dailyMetrics.totalOrders,
            deliveredCount: dailyMetrics.delivered,
            cancelledCount: dailyMetrics.cancelled,
            returnedCount: dailyMetrics.returned,
            pendingCount: dailyMetrics.pending,
            deliveredRevenueFormatted: formatPrice(
              dailyMetrics.deliveredRevUsd,
              currency,
              settings.rates,
            ),
            lostRevenueFormatted: formatPrice(dailyMetrics.lostRevUsd, currency, settings.rates),
          },
          orders: dailyMetrics.dayOrders.map((o) => ({
            orderNumber: o.orderNumber,
            status: o.status,
            totalFormatted: formatPrice(o.total, currency, settings.rates),
            paymentMethod: o.paymentMethod,
            itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
            customerCity: o.customer.city,
          })),
        }),
      });

      const data = (await res.json()) as DailyAiResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'AI daily analysis failed.');
      }
      setDailyAi(data);
    } catch (err) {
      setDailyAiError(err instanceof Error ? err.message : 'AI daily analysis failed.');
    } finally {
      setDailyAiLoading(false);
    }
  };

  const handleRunMonthlyAi = async () => {
    setMonthlyAiLoading(true);
    setMonthlyAiError('');
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) {
        throw new Error('Admin sign-in session required to run AI monthly report.');
      }

      const res = await fetch('/api/ai/monthly-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          month: selectedMonth,
          currency,
          totals: {
            totalOrders: monthlyMetrics.totals.totalOrders,
            delivered: monthlyMetrics.totals.delivered,
            cancelled: monthlyMetrics.totals.cancelled,
            returned: monthlyMetrics.totals.returned,
            pending: monthlyMetrics.totals.pending,
            deliveryRatePercent: monthlyMetrics.deliveryRatePercent,
            deliveredRevenueFormatted: formatPrice(
              monthlyMetrics.totals.deliveredRevUsd,
              currency,
              settings.rates,
            ),
            lostRevenueFormatted: formatPrice(
              monthlyMetrics.totals.lostRevUsd,
              currency,
              settings.rates,
            ),
          },
          dailyRows: monthlyMetrics.dailyRows.map((row) => ({
            date: row.date,
            totalOrders: row.totalOrders,
            delivered: row.delivered,
            cancelled: row.cancelled,
            returned: row.returned,
            pending: row.pending,
            deliveredRevenueFormatted: formatPrice(
              row.deliveredRevUsd,
              currency,
              settings.rates,
            ),
          })),
        }),
      });

      const data = (await res.json()) as MonthlyAiResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'AI monthly report failed.');
      }
      setMonthlyAi(data);
    } catch (err) {
      setMonthlyAiError(err instanceof Error ? err.message : 'AI monthly report failed.');
    } finally {
      setMonthlyAiLoading(false);
    }
  };

  const requestDailySheetSync = () => {
    if (!requireToken()) return;
    if (!spreadsheet) {
      setSheetError('Create or connect a Google Sheet above before syncing.');
      return;
    }

    setPendingConfirm({
      kind: 'daily',
      title: `Update Google Sheet for ${selectedDate}?`,
      description: `This will update or append the dated summary row in "${spreadsheet.title}" (tabs: Daily Log & Order Details).`,
      details: [
        `Date: ${selectedDate}`,
        `Delivered: ${dailyMetrics.delivered} · Cancelled: ${dailyMetrics.cancelled} · Returned: ${dailyMetrics.returned} · Pending: ${dailyMetrics.pending}`,
        `Individual dated orders to sync in Order Details: ${dailyMetrics.dayOrders.length}`,
      ],
    });
  };

  const requestMonthlySheetSync = () => {
    if (!requireToken()) return;
    if (!spreadsheet) {
      setSheetError('Create or connect a Google Sheet above before syncing.');
      return;
    }

    setPendingConfirm({
      kind: 'monthly',
      title: `Save Monthly Report for ${selectedMonth} to Google Sheets?`,
      description: `This will update or append the end-of-month totals row in "${spreadsheet.title}" (tab: Monthly Report).`,
      details: [
        `Month: ${selectedMonth}`,
        `Total Orders: ${monthlyMetrics.totals.totalOrders} · Delivered: ${monthlyMetrics.totals.delivered} · Cancelled: ${monthlyMetrics.totals.cancelled} · Returned: ${monthlyMetrics.totals.returned}`,
        `Net Delivered Revenue: ${formatPrice(monthlyMetrics.totals.deliveredRevUsd, currency, settings.rates)} (${monthlyMetrics.deliveryRatePercent}% delivery rate)`,
      ],
    });
  };

  const executeConfirmedSync = async () => {
    if (!pendingConfirm || !spreadsheet) return;
    const token = requireToken();
    if (!token) {
      setPendingConfirm(null);
      return;
    }

    setIsSyncingSheet(true);
    setSheetError('');
    setSheetStatusMsg('');

    try {
      if (pendingConfirm.kind === 'daily') {
        const result = await syncDailyLogToSheet(token, spreadsheet.spreadsheetId, {
          date: selectedDate,
          totalOrders: dailyMetrics.totalOrders,
          delivered: dailyMetrics.delivered,
          cancelled: dailyMetrics.cancelled,
          returned: dailyMetrics.returned,
          pending: dailyMetrics.pending,
          deliveredRevenue: formatPrice(dailyMetrics.deliveredRevUsd, currency, settings.rates),
          lostRevenue: formatPrice(dailyMetrics.lostRevUsd, currency, settings.rates),
          aiNote:
            dailyAi?.sheetRowNote ??
            `Delivered ${dailyMetrics.delivered}, Cancelled ${dailyMetrics.cancelled}, Returned ${dailyMetrics.returned}`,
          orders: dailyMetrics.dayOrders.map((o) => ({
            date: getOrderDateIso(o),
            orderNumber: o.orderNumber,
            customerName: o.customer.fullName,
            city: o.customer.city,
            paymentMethod: o.paymentMethod === 'cod' ? 'COD' : 'Card',
            status: o.status,
            itemsSummary: o.items.map((i) => `${i.quantity}x ${i.name}`).join(', '),
            totalFormatted: formatPrice(o.total, currency, settings.rates),
          })),
        });
        setSheetStatusMsg(
          `Synced ${selectedDate} (${result.action} Daily Log row and ${result.ordersSynced} order rows).`,
        );
      } else {
        const result = await syncMonthlyReportToSheet(token, spreadsheet.spreadsheetId, {
          month: selectedMonth,
          totalOrders: monthlyMetrics.totals.totalOrders,
          delivered: monthlyMetrics.totals.delivered,
          cancelled: monthlyMetrics.totals.cancelled,
          returned: monthlyMetrics.totals.returned,
          deliveryRatePercent: monthlyMetrics.deliveryRatePercent,
          netRevenue: formatPrice(monthlyMetrics.totals.deliveredRevUsd, currency, settings.rates),
          lostValue: formatPrice(monthlyMetrics.totals.lostRevUsd, currency, settings.rates),
          aiSummary:
            monthlyAi?.sheetSummaryCell ??
            `Month ${selectedMonth}: ${monthlyMetrics.totals.delivered} delivered, ${monthlyMetrics.totals.cancelled} cancelled, ${monthlyMetrics.totals.returned} returned.`,
        });
        setSheetStatusMsg(
          `Saved Monthly Report for ${selectedMonth} (${result.action} Monthly Report tab).`,
        );
      }
      setPendingConfirm(null);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Google Sheets sync failed.');
      setPendingConfirm(null);
    } finally {
      setIsSyncingSheet(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]">
            AI Daily &amp; Monthly Operations
          </h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Count daily deliveries, cancellations, and returns with AI, sync dated rows to Google
            Sheets, and generate month-end total reports.
          </p>
        </div>
      </div>

      {/* Google Sheets Connection Panel */}
      <section className="rounded-xl border border-[#E5E3DC] bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E3DC] pb-5 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#18181B]">Google Sheets Connection</h2>
              <p className="mt-0.5 text-xs text-[#52525B]">
                {needsAuth
                  ? 'Sign in with Google to create or update your dated Daily Log & Monthly Report spreadsheets.'
                  : `Connected as ${googleUser?.email ?? 'Google Account'}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {needsAuth ? (
              <GoogleSignInButton
                onClick={handleGoogleSignIn}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
              />
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs font-medium text-[#52525B] hover:bg-[#F2F1ED] hover:text-[#18181B]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>
            )}
          </div>
        </div>

        {authError && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{authError}</span>
          </div>
        )}

        {!needsAuth && (
          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              {spreadsheet ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#18181B]">
                      {spreadsheet.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#71717A]">
                      Tabs: {spreadsheet.sheetTitles.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={spreadsheet.spreadsheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#1A3C34] hover:bg-[#F2F1ED]"
                    >
                      <span>Open Sheet</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setSpreadsheet(null)}
                      className="h-8 rounded-md px-2 text-xs text-[#71717A] hover:text-[#18181B]"
                    >
                      Change
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleCreateSpreadsheet}
                    disabled={sheetLoading}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {sheetLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Create Order Tracker Sheet</span>
                  </button>
                  <span className="text-xs text-[#71717A]">or link an existing sheet →</span>
                </div>
              )}
            </div>

            <form
              onSubmit={handleConnectExistingSheet}
              className="flex gap-2 lg:col-span-6"
            >
              <input
                type="text"
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                placeholder="Paste existing Google Sheet URL or ID..."
                aria-label="Existing Google Sheet URL or ID"
                className="h-10 flex-1 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sheetLoading || !sheetInput.trim()}
                className="h-10 rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] px-4 text-xs font-medium text-[#18181B] hover:bg-[#E7E4DC] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Connect
              </button>
            </form>
          </div>
        )}

        {sheetStatusMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#16A34A]/25 bg-[#16A34A]/8 px-3.5 py-2.5 text-xs text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{sheetStatusMsg}</span>
          </div>
        )}

        {sheetError && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{sheetError}</span>
          </div>
        )}
      </section>

      {/* Section A: Daily Fulfillment & Cancellation AI Counter */}
      <section className="rounded-xl border border-[#E5E3DC] bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E3DC] pb-5 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-base font-semibold text-[#18181B]">
              Daily Delivery &amp; Cancellation Log
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Select any date to count Delivered, Cancelled, and Returned orders and sync directly
              to the dated Google Sheet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs text-[#52525B]">
              <Calendar className="h-3.5 w-3.5 text-[#1A3C34]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Select date for daily count"
                className="bg-transparent font-mono text-xs font-medium text-[#18181B] focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={handleRunDailyAi}
              disabled={dailyAiLoading}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#1A3C34] bg-[#1A3C34]/5 px-4 text-xs font-medium text-[#1A3C34] transition-colors hover:bg-[#1A3C34]/10 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {dailyAiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Run AI Daily Count</span>
            </button>

            <button
              type="button"
              onClick={requestDailySheetSync}
              disabled={needsAuth || !spreadsheet || isSyncingSheet}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Sync Daily Sheet</span>
            </button>
          </div>
        </div>

        {/* Daily Metric Grid */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] p-3.5">
            <p className="text-[11px] text-[#71717A]">Date Orders</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#18181B]">
              {dailyMetrics.totalOrders}
            </p>
          </div>
          <div className="rounded-lg border border-[#16A34A]/25 bg-[#16A34A]/5 p-3.5">
            <p className="text-[11px] text-[#15803D]">Delivered</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#15803D]">
              {dailyMetrics.delivered}
            </p>
          </div>
          <div className="rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/5 p-3.5">
            <p className="text-[11px] text-[#B91C1C]">Cancelled</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#B91C1C]">
              {dailyMetrics.cancelled}
            </p>
          </div>
          <div className="rounded-lg border border-[#D97706]/30 bg-[#D97706]/8 p-3.5">
            <p className="text-[11px] text-[#B45309]">Returned</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#B45309]">
              {dailyMetrics.returned}
            </p>
          </div>
          <div className="rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] p-3.5">
            <p className="text-[11px] text-[#71717A]">Delivered Sales</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#18181B]">
              {formatPrice(dailyMetrics.deliveredRevUsd, currency, settings.rates)}
            </p>
          </div>
          <div className="rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] p-3.5">
            <p className="text-[11px] text-[#71717A]">Cancel / Return Loss</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#18181B]">
              {formatPrice(dailyMetrics.lostRevUsd, currency, settings.rates)}
            </p>
          </div>
        </div>

        {/* AI Daily Analysis Output */}
        {dailyAiError && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{dailyAiError}</span>
          </div>
        )}

        {dailyAi && (
          <div className="mt-5 rounded-xl border border-[#1A3C34]/20 bg-[#F7F6F2] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#18181B]">{dailyAi.headline}</h3>
              <span className="font-mono text-[11px] text-[#1A3C34]">{selectedDate}</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#3F3F46]">
              {dailyAi.executiveSummary}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#1A3C34]">
              {dailyAi.bengaliNote}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E5E3DC] pt-3 text-xs md:grid-cols-2">
              <div>
                <span className="font-medium text-[#71717A]">Recommendation: </span>
                <span className="text-[#18181B]">{dailyAi.actionRecommendation}</span>
              </div>
              <div>
                <span className="font-medium text-[#71717A]">Sheet Note: </span>
                <span className="font-mono text-[11px] text-[#18181B]">
                  {dailyAi.sheetRowNote}
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section B: End-of-Month Totals & AI Monthly Report */}
      <section className="rounded-xl border border-[#E5E3DC] bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E3DC] pb-5 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-base font-semibold text-[#18181B]">
              End-of-Month Totals &amp; AI Monthly Report
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Aggregates all dated deliveries, cancellations, and returns for the selected month and
              generates a board-ready monthly report.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs text-[#52525B]">
              <Calendar className="h-3.5 w-3.5 text-[#1A3C34]" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Select month for monthly report"
                className="bg-transparent font-mono text-xs font-medium text-[#18181B] focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={handleRunMonthlyAi}
              disabled={monthlyAiLoading}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#1A3C34] bg-[#1A3C34]/5 px-4 text-xs font-medium text-[#1A3C34] transition-colors hover:bg-[#1A3C34]/10 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {monthlyAiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Generate Monthly Report</span>
            </button>

            <button
              type="button"
              onClick={requestMonthlySheetSync}
              disabled={needsAuth || !spreadsheet || isSyncingSheet}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Save Monthly Sheet</span>
            </button>
          </div>
        </div>

        {/* Dated Ledger Table for the Month */}
        {monthlyMetrics.dailyRows.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[#18181B]">
              No orders recorded in {selectedMonth}
            </p>
            <p className="mt-1 text-xs text-[#71717A]">
              Choose another month or place/update orders in the Orders tab.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-lg border border-[#E5E3DC]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E3DC] bg-[#FAFAF8] text-[#71717A]">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 text-right font-medium">Total Orders</th>
                  <th className="px-4 py-3 text-right font-medium">Delivered</th>
                  <th className="px-4 py-3 text-right font-medium">Cancelled</th>
                  <th className="px-4 py-3 text-right font-medium">Returned</th>
                  <th className="px-4 py-3 text-right font-medium">Pending</th>
                  <th className="px-4 py-3 text-right font-medium">Delivered Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E3DC]">
                {monthlyMetrics.dailyRows.map((row) => (
                  <tr
                    key={row.date}
                    onClick={() => setSelectedDate(row.date)}
                    className={`cursor-pointer transition-colors hover:bg-[#FAFAF8] ${
                      row.date === selectedDate ? 'bg-[#1A3C34]/4' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-medium text-[#18181B]">{row.date}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#18181B]">
                      {row.totalOrders}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D]">
                      {row.delivered}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B91C1C]">
                      {row.cancelled}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B45309]">
                      {row.returned}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#52525B]">
                      {row.pending}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-[#18181B]">
                      {formatPrice(row.deliveredRevUsd, currency, settings.rates)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-[#E5E3DC] bg-[#F2F1ED] font-semibold text-[#18181B]">
                <tr>
                  <td className="px-4 py-3 font-mono text-xs">
                    TOTAL ({selectedMonth} · {monthlyMetrics.deliveryRatePercent}% Delivered)
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {monthlyMetrics.totals.totalOrders}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#15803D]">
                    {monthlyMetrics.totals.delivered}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B91C1C]">
                    {monthlyMetrics.totals.cancelled}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B45309]">
                    {monthlyMetrics.totals.returned}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#52525B]">
                    {monthlyMetrics.totals.pending}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatPrice(monthlyMetrics.totals.deliveredRevUsd, currency, settings.rates)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* AI Monthly Report Output */}
        {monthlyAiError && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{monthlyAiError}</span>
          </div>
        )}

        {monthlyAi && (
          <div className="mt-6 rounded-xl border border-[#1A3C34]/20 bg-[#F7F6F2] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E3DC] pb-3">
              <h3 className="font-[var(--font-display)] text-2xl font-semibold text-[#18181B]">
                {monthlyAi.reportTitle}
              </h3>
              <span className="font-mono text-xs font-medium text-[#1A3C34]">
                {selectedMonth}
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#3F3F46]">
              {monthlyAi.overviewNarrative}
            </p>
            <p className="mt-2.5 rounded-lg border border-[#E5E3DC] bg-white px-4 py-3 text-xs leading-relaxed text-[#1A3C34]">
              {monthlyAi.bengaliSummary}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <h4 className="text-xs font-semibold text-[#18181B]">Key Operational Insights</h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#52525B]">
                  {monthlyAi.topInsights.map((insight, idx) => (
                    <li key={idx}>{insight}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-[#18181B]">Next Month Action Plan</h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#52525B]">
                  {monthlyAi.nextMonthActions.map((action, idx) => (
                    <li key={idx}>{action}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Mandatory Confirmation Dialog before Mutating Google Sheets */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-sync-title"
          onClick={() => !isSyncingSheet && setPendingConfirm(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E5E3DC] bg-[#FAFAF8] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3
                id="confirm-sheet-sync-title"
                className="font-[var(--font-display)] text-2xl font-semibold text-[#18181B]"
              >
                {pendingConfirm.title}
              </h3>
              <button
                type="button"
                disabled={isSyncingSheet}
                onClick={() => setPendingConfirm(null)}
                aria-label="Cancel confirmation"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F2F1ED]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-[#52525B]">
              {pendingConfirm.description}
            </p>

            <ul className="mt-4 space-y-1.5 rounded-lg border border-[#E5E3DC] bg-white p-3.5 text-xs text-[#18181B]">
              {pendingConfirm.details.map((line, idx) => (
                <li key={idx} className="font-mono text-[11px]">
                  {line}
                </li>
              ))}
            </ul>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isSyncingSheet}
                onClick={() => setPendingConfirm(null)}
                className="h-10 rounded-lg border border-[#E5E3DC] bg-white px-4 text-xs font-medium text-[#52525B] hover:bg-[#F2F1ED]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSyncingSheet}
                onClick={executeConfirmedSync}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-5 text-xs font-medium text-white hover:bg-[#132C26] disabled:opacity-60"
              >
                {isSyncingSheet && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Confirm &amp; Update Sheet</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
