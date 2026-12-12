import type { Product } from '../data/products';
import type { ConfirmedOrder, HydratedCartItem } from '../types/store';
import { convertFromUsd, type CurrencyCode, type CurrencyRates } from '../utils/currency';

type FbqFn = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  push?: (...args: unknown[]) => void;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    fbq?: FbqFn;
    _fbq?: FbqFn;
  }
}

const ALLOWED_FB_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.com',
  'www.fb.com',
]);

let initializedPixelId: string | null = null;

export function isValidPixelId(value: string): boolean {
  return /^\d{10,20}$/.test(value.trim());
}

export function normalizeAdAccountId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^act_\d{6,20}$/.test(trimmed)) return trimmed;
  if (/^\d{6,20}$/.test(trimmed)) return `act_${trimmed}`;
  return null;
}

export function normalizeFacebookPageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_FB_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function ensureFbqStub(): FbqFn | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  if (!window.fbq) {
    const fbq: FbqFn = (...args: unknown[]) => {
      if (fbq.callMethod) {
        fbq.callMethod(...args);
      } else {
        fbq.queue?.push(args);
      }
    };
    if (!window._fbq) window._fbq = fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    window.fbq = fbq;

    const scriptId = 'meta-pixel-fbevents-js';
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      const firstScript = document.getElementsByTagName('script')[0];
      if (firstScript?.parentNode) {
        firstScript.parentNode.insertBefore(script, firstScript);
      } else {
        document.head.appendChild(script);
      }
    }
  }

  return window.fbq ?? null;
}

export function initMetaPixel(pixelId: string, enabled: boolean): boolean {
  const cleanId = pixelId.trim();
  if (!enabled || !isValidPixelId(cleanId)) {
    return false;
  }

  const fbq = ensureFbqStub();
  if (!fbq) return false;

  if (initializedPixelId !== cleanId) {
    fbq('init', cleanId);
    fbq('track', 'PageView');
    initializedPixelId = cleanId;
  }
  return true;
}

export function getActivePixelId(): string | null {
  return initializedPixelId;
}

function trackStandardEvent(eventName: string, params: Record<string, unknown>) {
  if (!initializedPixelId || typeof window === 'undefined' || !window.fbq) return;
  window.fbq('track', eventName, params);
}

export function trackMetaViewContent(
  product: Product,
  currency: CurrencyCode,
  rates: CurrencyRates,
) {
  trackStandardEvent('ViewContent', {
    content_ids: [product.sku],
    content_name: product.name,
    content_category: product.category,
    content_type: 'product',
    value: convertFromUsd(product.price, currency, rates),
    currency,
  });
}

export function trackMetaAddToCart(
  product: Product,
  quantity: number,
  currency: CurrencyCode,
  rates: CurrencyRates,
) {
  trackStandardEvent('AddToCart', {
    content_ids: [product.sku],
    content_name: product.name,
    content_type: 'product',
    num_items: quantity,
    value: convertFromUsd(product.price * quantity, currency, rates),
    currency,
  });
}

export function trackMetaInitiateCheckout(
  items: HydratedCartItem[],
  totalUsd: number,
  currency: CurrencyCode,
  rates: CurrencyRates,
) {
  if (items.length === 0) return;
  trackStandardEvent('InitiateCheckout', {
    content_ids: items.map((i) => i.product.sku),
    content_type: 'product',
    num_items: items.reduce((sum, i) => sum + i.quantity, 0),
    value: convertFromUsd(totalUsd, currency, rates),
    currency,
  });
}

export function trackMetaPurchase(
  order: ConfirmedOrder,
  currency: CurrencyCode,
  rates: CurrencyRates,
) {
  trackStandardEvent('Purchase', {
    content_ids: order.items.map((i) => i.sku),
    content_type: 'product',
    num_items: order.items.reduce((sum, i) => sum + i.quantity, 0),
    value: convertFromUsd(order.total, currency, rates),
    currency,
    order_id: order.orderNumber,
  });
}

export function fireTestPixelEvent(
  pixelId: string,
  currency: CurrencyCode,
): { ok: boolean; message: string } {
  const cleanId = pixelId.trim();
  if (!isValidPixelId(cleanId)) {
    return { ok: false, message: 'Enter a valid 10–20 digit Meta Pixel ID first.' };
  }
  const initialized = initMetaPixel(cleanId, true);
  if (!initialized || !window.fbq) {
    return { ok: false, message: 'Could not initialize Meta Pixel script in this browser.' };
  }
  window.fbq('track', 'PageView');
  window.fbq('trackCustom', 'MerchantPixelTest', {
    currency,
    source: 'merchant_console',
    timestamp: new Date().toISOString(),
  });
  return {
    ok: true,
    message: `Pixel ${cleanId} fired PageView & MerchantPixelTest. Verify in Meta Events Manager → Test Events.`,
  };
}
