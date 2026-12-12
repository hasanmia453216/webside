import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Truck,
  Unplug,
} from 'lucide-react';
import type { CourierAccountStatus, CourierProvider } from '../types/store';
import { getFirebaseIdToken } from '../lib/googleAuth';

interface CourierConnectionCardProps {
  onStatusChange?: (status: CourierAccountStatus) => void;
}

const COURIER_PROVIDERS: CourierProvider[] = [
  'Steadfast Courier',
  'Pathao Courier',
  'RedX',
  'Paperfly',
  'Custom Courier',
];

export function CourierConnectionCard({ onStatusChange }: CourierConnectionCardProps) {
  const [status, setStatus] = useState<CourierAccountStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const [provider, setProvider] = useState<CourierProvider>('Steadfast Courier');
  const [merchantId, setMerchantId] = useState('');
  const [storeName, setStoreName] = useState('H.I.A Shopbd.com');
  const [pickupPhone, setPickupPhone] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [secretKey, setSecretKey] = useState('');

  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getFirebaseIdToken();
        if (!token) return;
        const res = await fetch('/api/admin/courier-config', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { courier?: CourierAccountStatus };
        if (!active || !data.courier) return;
        setStatus(data.courier);
        onStatusChange?.(data.courier);
        if (data.courier.connected) {
          setProvider(data.courier.provider);
          setMerchantId(data.courier.merchantId);
          setStoreName(data.courier.storeName || 'H.I.A Shopbd.com');
          setPickupPhone(data.courier.pickupPhone || '');
        }
      } catch {
        // ignore transient load failure
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [onStatusChange]);

  const handleConnect = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!merchantId.trim()) {
      setError('Enter your Courier Merchant ID or Store ID.');
      return;
    }
    if (!apiKey.trim() && !status?.hasApiKey) {
      setError('Enter your Courier API Key / Access Token.');
      return;
    }

    setSaving(true);
    try {
      const token = await getFirebaseIdToken();
      if (!token) {
        throw new Error('Admin sign-in required.');
      }

      const res = await fetch('/api/admin/courier-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider,
          merchantId: merchantId.trim(),
          storeName: storeName.trim() || 'H.I.A Shopbd.com',
          pickupPhone: pickupPhone.trim(),
          apiKey: apiKey.trim(),
          secretKey: secretKey.trim(),
        }),
      });

      const data = (await res.json()) as { courier?: CourierAccountStatus; error?: string };
      if (!res.ok || !data.courier) {
        throw new Error(data.error || 'Could not connect courier merchant account.');
      }

      setStatus(data.courier);
      onStatusChange?.(data.courier);
      setApiKey('');
      setSecretKey('');
      setSuccessMsg(
        `${data.courier.provider} Merchant Account connected (ID: ${data.courier.merchantId}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Courier connection failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError('');
    setSuccessMsg('');
    try {
      const token = await getFirebaseIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/courier-config', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { courier?: CourierAccountStatus };
      if (res.ok && data.courier) {
        setStatus(data.courier);
        onStatusChange?.(data.courier);
        setMerchantId('');
        setPickupPhone('');
        setApiKey('');
        setSecretKey('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect courier account.');
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#E5E3DC] bg-white p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E5E3DC] pb-5 md:flex-row md:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#18181B]">
              Courier Merchant Account (Parcel &amp; COD Delivery)
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Connect Steadfast, Pathao, RedX, or Paperfly merchant credentials to dispatch orders
              directly from the Orders tab.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {loading ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 py-1.5 text-xs text-[#71717A]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Checking...</span>
            </span>
          ) : status?.connected ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/10 px-3 py-1.5 text-xs font-semibold text-[#15803D]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Connected · {status.provider}</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 py-1.5 text-xs font-medium text-[#71717A]">
              Not Connected
            </span>
          )}
        </div>
      </div>

      {/* Connected Confirmation Summary */}
      {status?.connected && (
        <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/5 p-4 sm:flex-row sm:items-center">
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-[#15803D]">
              কুরিয়ার মার্চেন্ট অ্যাকাউন্ট কানেক্টেড আছে ({status.provider})
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-[#3F3F46]">
              <span>Merchant ID: {status.merchantId}</span>
              <span>Store: {status.storeName}</span>
              {status.pickupPhone && <span>Pickup: {status.pickupPhone}</span>}
              {status.maskedApiKey && <span>API Key: {status.maskedApiKey}</span>}
            </div>
          </div>

          <button
            type="button"
            onClick={handleDisconnect}
            disabled={disconnecting}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Unplug className="h-3.5 w-3.5" />
            <span>{disconnecting ? 'Disconnecting...' : 'Disconnect'}</span>
          </button>
        </div>
      )}

      {/* Connection Form */}
      <form onSubmit={handleConnect} className="mt-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="courier-provider" className="mb-1 block text-xs font-medium text-[#52525B]">
              Courier Service Provider
            </label>
            <select
              id="courier-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as CourierProvider)}
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
            >
              {COURIER_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="courier-merchant-id" className="mb-1 block text-xs font-medium text-[#52525B]">
              Merchant ID / Store ID
            </label>
            <input
              id="courier-merchant-id"
              type="text"
              required
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
              placeholder="e.g. SF-482910 or Store ID"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="courier-store-name" className="mb-1 block text-xs font-medium text-[#52525B]">
              Merchant Store Name
            </label>
            <input
              id="courier-store-name"
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="H.I.A Shopbd.com"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="courier-pickup-phone" className="mb-1 block text-xs font-medium text-[#52525B]">
              Pickup Phone Number (Optional)
            </label>
            <input
              id="courier-pickup-phone"
              type="tel"
              value={pickupPhone}
              onChange={(e) => setPickupPhone(e.target.value)}
              placeholder="+880 17XX-XXXXXX"
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="courier-api-key" className="mb-1 block text-xs font-medium text-[#52525B]">
              Courier API Key {status?.hasApiKey ? '(Leave blank to keep saved key)' : ''}
            </label>
            <input
              id="courier-api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={status?.hasApiKey ? `Saved (${status.maskedApiKey})` : 'Paste API Key'}
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="courier-secret-key" className="mb-1 block text-xs font-medium text-[#52525B]">
              Courier Secret Key {status?.hasSecretKey ? '(Saved securely on server)' : '(Optional)'}
            </label>
            <input
              id="courier-secret-key"
              type="password"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder={status?.hasSecretKey ? '••••••••••••' : 'Paste Secret Key if required'}
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-[#16A34A]/25 bg-[#16A34A]/8 px-3.5 py-2.5 text-xs text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#E5E3DC] pt-4">
          <span className="text-[11px] text-[#71717A]">
            API keys are stored encrypted/server-side only and never sent to customer browsers.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-lg bg-[#1A3C34] px-5 text-xs font-medium text-white transition-colors hover:bg-[#132C26] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {saving
              ? 'Connecting...'
              : status?.connected
                ? 'Update Courier Connection'
                : 'Connect Courier Account'}
          </button>
        </div>
      </form>
    </section>
  );
}
