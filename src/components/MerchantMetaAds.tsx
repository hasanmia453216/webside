import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Megaphone,
  Radio,
  Share2,
} from 'lucide-react';
import type { Product } from '../data/products';
import type {
  CourierAccountStatus,
  MetaIntegrationConfig,
  StoreSettings,
} from '../types/store';
import type { CurrencyCode } from '../utils/currency';
import {
  fireTestPixelEvent,
  isValidPixelId,
  normalizeAdAccountId,
  normalizeFacebookPageUrl,
} from '../lib/metaPixel';
import { downloadMetaCatalogCsv } from '../lib/metaCatalog';
import { CourierConnectionCard } from './CourierConnectionCard';

interface MerchantMetaAdsProps {
  products: Product[];
  currency: CurrencyCode;
  settings: StoreSettings;
  onSaveSettings: (next: StoreSettings) => Promise<void> | void;
  onCourierStatusChange?: (status: CourierAccountStatus) => void;
}

const DEFAULT_META: MetaIntegrationConfig = {
  pixelId: '',
  adAccountId: '',
  facebookPageUrl: '',
  pageName: 'H.I.A Shopbd.com',
  pixelEnabled: false,
};

export function MerchantMetaAds({
  products,
  currency,
  settings,
  onSaveSettings,
  onCourierStatusChange,
}: MerchantMetaAdsProps) {
  const initialMeta = settings.meta ?? DEFAULT_META;

  const [pageName, setPageName] = useState(initialMeta.pageName);
  const [facebookPageUrl, setFacebookPageUrl] = useState(initialMeta.facebookPageUrl);
  const [adAccountId, setAdAccountId] = useState(initialMeta.adAccountId);
  const [pixelId, setPixelId] = useState(initialMeta.pixelId);
  const [pixelEnabled, setPixelEnabled] = useState(initialMeta.pixelEnabled);

  const [formError, setFormError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedFeedUrl, setCopiedFeedUrl] = useState(false);

  useEffect(() => {
    const next = settings.meta ?? DEFAULT_META;
    setPageName(next.pageName);
    setFacebookPageUrl(next.facebookPageUrl);
    setAdAccountId(next.adAccountId);
    setPixelId(next.pixelId);
    setPixelEnabled(next.pixelEnabled);
  }, [settings.meta]);

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://localhost:3000';
  const catalogFeedUrl = `${originUrl}/api/meta/catalog.csv`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaveMessage('');

    const cleanPixel = pixelId.trim();
    if (cleanPixel && !isValidPixelId(cleanPixel)) {
      setFormError('Meta Pixel ID must be a 10 to 20 digit numeric ID from Events Manager.');
      return;
    }

    if (pixelEnabled && !cleanPixel) {
      setFormError('Enter your Meta Pixel ID before enabling Pixel tracking.');
      return;
    }

    const normalizedAdAccount = normalizeAdAccountId(adAccountId);
    if (normalizedAdAccount === null) {
      setFormError('Ad Account ID should be numeric (e.g. 1234567890 or act_1234567890).');
      return;
    }

    const normalizedPageUrl = normalizeFacebookPageUrl(facebookPageUrl);
    if (normalizedPageUrl === null) {
      setFormError('Enter a valid https://facebook.com/... or https://fb.com/... Page URL.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveSettings({
        ...settings,
        meta: {
          pixelId: cleanPixel,
          adAccountId: normalizedAdAccount,
          facebookPageUrl: normalizedPageUrl,
          pageName: pageName.trim() || 'H.I.A Shopbd.com',
          pixelEnabled: pixelEnabled && Boolean(cleanPixel),
        },
      });
      setSaveMessage(
        'Facebook Page & Meta Pixel settings saved and published to the customer storefront.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save Meta settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestPixel = () => {
    const result = fireTestPixelEvent(pixelId, currency);
    setTestResult(result);
  };

  const handleCopyFeedUrl = async () => {
    try {
      await navigator.clipboard.writeText(catalogFeedUrl);
      setCopiedFeedUrl(true);
      window.setTimeout(() => setCopiedFeedUrl(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const normalizedSavedAdNumeric = (settings.meta?.adAccountId ?? '').replace(/^act_/, '');
  const adsManagerUrl = normalizedSavedAdNumeric
    ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(normalizedSavedAdNumeric)}`
    : 'https://adsmanager.facebook.com/adsmanager/manage/campaigns';

  const savedMeta = settings.meta;
  const hasSavedPixel = Boolean(savedMeta?.pixelEnabled && isValidPixelId(savedMeta?.pixelId ?? ''));
  const hasSavedAdAccount = Boolean(savedMeta?.adAccountId);
  const hasSavedPage = Boolean(savedMeta?.facebookPageUrl);
  const isMetaConnected = hasSavedPixel || hasSavedAdAccount || hasSavedPage;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]">
            Facebook Ads &amp; Courier Integrations
          </h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Connect your Meta Ad Account, Pixel &amp; Facebook Page alongside your Courier Merchant
            Account, and clearly verify when each channel is connected.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="https://business.facebook.com/events_manager2"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-white px-3.5 text-xs font-medium text-[#18181B] hover:bg-[#F2F1ED]"
          >
            <span>Meta Events Manager</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#71717A]" />
          </a>
          <a
            href={adsManagerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white hover:bg-[#132C26]"
          >
            <span>Open Ads Manager</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Main Configuration Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-xl border border-[#E5E3DC] bg-white p-6"
      >
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E3DC] pb-5 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
              <Megaphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#18181B]">
                Meta Pixel &amp; Ad Account Connection
              </h2>
              <p className="mt-0.5 text-xs text-[#52525B]">
                Once enabled, your customer storefront automatically tracks PageView, ViewContent,
                AddToCart, InitiateCheckout, and Purchase events in {currency}.
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {isMetaConnected ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/10 px-3 py-1.5 text-xs font-semibold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  Connected
                  {hasSavedAdAccount ? ` · ${savedMeta?.adAccountId}` : ''}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 py-1.5 text-xs font-medium text-[#71717A]">
                Not Connected
              </span>
            )}
          </div>
        </div>

        {isMetaConnected && (
          <div className="rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/5 p-4 text-xs">
            <p className="font-semibold text-[#15803D]">
              Facebook ও Meta অ্যাকাউন্ট কানেক্টেড আছে
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-[#3F3F46]">
              <span>
                Ad Account: {hasSavedAdAccount ? savedMeta?.adAccountId : 'Not set'}
              </span>
              <span>
                Meta Pixel: {hasSavedPixel ? `${savedMeta?.pixelId} (Active)` : 'Inactive'}
              </span>
              <span>
                Facebook Page: {hasSavedPage ? savedMeta?.pageName || savedMeta?.facebookPageUrl : 'Not set'}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="meta-pixel-id" className="mb-1 block text-xs font-medium text-[#52525B]">
              Meta Pixel / Dataset ID
            </label>
            <input
              id="meta-pixel-id"
              type="text"
              inputMode="numeric"
              value={pixelId}
              onChange={(e) => setPixelId(e.target.value)}
              placeholder="e.g. 123456789012345"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#71717A]">
              Found in Meta Events Manager → Data Sources → Settings → Dataset ID.
            </p>
          </div>

          <div>
            <label htmlFor="meta-ad-account" className="mb-1 block text-xs font-medium text-[#52525B]">
              Meta Ad Account ID (Optional Reference)
            </label>
            <input
              id="meta-ad-account"
              type="text"
              value={adAccountId}
              onChange={(e) => setAdAccountId(e.target.value)}
              placeholder="e.g. act_9876543210"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#71717A]">
              Kept private in the Merchant Console for one-click access to your Ads Manager.
            </p>
          </div>

          <div>
            <label htmlFor="fb-page-name" className="mb-1 block text-xs font-medium text-[#52525B]">
              Facebook Page Name
            </label>
            <input
              id="fb-page-name"
              type="text"
              value={pageName}
              onChange={(e) => setPageName(e.target.value)}
              placeholder="H.I.A Shopbd.com"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="fb-page-url" className="mb-1 block text-xs font-medium text-[#52525B]">
              Facebook Page URL
            </label>
            <input
              id="fb-page-url"
              type="url"
              value={facebookPageUrl}
              onChange={(e) => setFacebookPageUrl(e.target.value)}
              placeholder="https://www.facebook.com/yourstorepage"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#71717A]">
              Displayed as a verified Facebook Page link in the storefront footer.
            </p>
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-4 py-3">
          <div>
            <span className="block text-xs font-semibold text-[#18181B]">
              Enable Meta Pixel Standard E-Commerce Events
            </span>
            <span className="mt-0.5 block text-[11px] text-[#71717A]">
              Sends PageView, ViewContent, AddToCart, InitiateCheckout, and Purchase events.
            </span>
          </div>
          <input
            type="checkbox"
            checked={pixelEnabled}
            onChange={(e) => setPixelEnabled(e.target.checked)}
            className="h-4 w-4 accent-[#1A3C34]"
          />
        </label>

        {formError && (
          <div className="flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {saveMessage && (
          <div className="flex items-center gap-2 rounded-lg border border-[#16A34A]/25 bg-[#16A34A]/8 px-3.5 py-2.5 text-xs text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E3DC] pt-5">
          <button
            type="button"
            onClick={handleTestPixel}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-4 text-xs font-medium text-[#18181B] hover:bg-[#F2F1ED]"
          >
            <Radio className="h-3.5 w-3.5 text-[#1A3C34]" />
            <span>Send Test Pixel Event</span>
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="h-10 rounded-lg bg-[#1A3C34] px-5 text-xs font-medium text-white transition-colors hover:bg-[#132C26] disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : 'Save & Publish Meta Settings'}
          </button>
        </div>

        {testResult && (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              testResult.ok
                ? 'border-[#16A34A]/25 bg-[#16A34A]/8 text-[#15803D]'
                : 'border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}
      </form>

      {/* Product Catalog Feed for Facebook Shop & Advantage+ Shopping Ads */}
      <section className="rounded-xl border border-[#E5E3DC] bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E3DC] pb-5 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#18181B]">
                Facebook Shop &amp; Dynamic Ads Product Catalog ({products.length} items)
              </h2>
              <p className="mt-0.5 text-xs text-[#52525B]">
                Import your catalog into Meta Commerce Manager using the live scheduled CSV feed URL
                or download a CSV file directly.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => downloadMetaCatalogCsv(products, originUrl, currency, settings.rates)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white hover:bg-[#132C26] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Meta Catalog CSV ({currency})</span>
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="meta-feed-url" className="mb-1 block text-xs font-medium text-[#52525B]">
              Scheduled Feed URL (for Meta Commerce Manager → Data Sources → Data Feed)
            </label>
            <div className="flex gap-2">
              <input
                id="meta-feed-url"
                type="text"
                readOnly
                value={catalogFeedUrl}
                className="h-10 flex-1 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-xs text-[#18181B] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyFeedUrl}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] px-4 text-xs font-medium text-[#18181B] hover:bg-[#E7E4DC] whitespace-nowrap shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedFeedUrl ? 'Copied' : 'Copy Feed URL'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] p-4 text-xs text-[#52525B]">
            <p className="font-semibold text-[#18181B]">কীভাবে কানেক্ট করবেন (Quick Setup Guide):</p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 leading-relaxed">
              <li>
                <strong>Meta Events Manager</strong> থেকে আপনার Dataset/Pixel ID কপি করে ওপরের ঘরে
                বসিয়ে <strong>Save &amp; Publish</strong> চাপুন—সাথে সাথেই ওপরে সবুজ{' '}
                <strong>Connected</strong> স্ট্যাটাস দেখাবে।
              </li>
              <li>
                আপনার <strong>Facebook Page</strong>-এর লিংক ও <strong>Ad Account ID</strong> বসালে
                স্টোরফ্রন্ট ফুটারে পেজ যুক্ত হবে এবং অ্যাডস ম্যানেজার শর্টকাট কাজ করবে।
              </li>
              <li>
                <strong>Meta Commerce Manager → Catalog → Add Items → Data Feed</strong>-এ গিয়ে ওপরের
                Feed URL-টি পেস্ট করুন বা CSV ফাইল আপলোড করুন।
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Courier Merchant Account Card */}
      <CourierConnectionCard onStatusChange={onCourierStatusChange} />
    </div>
  );
}
