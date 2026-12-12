import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Box,
  Check,
  CheckCircle2,
  DollarSign,
  Edit3,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Megaphone,
  Package,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { CATEGORIES, type Category, type Product } from '../data/products';
import type {
  ConfirmedOrder,
  CourierAccountStatus,
  OrderStatus,
  StoreSettings,
} from '../types/store';
import {
  CURRENCIES,
  convertFromUsd,
  convertToUsd,
  formatPrice,
  type CurrencyCode,
} from '../utils/currency';
import { getFirebaseIdToken } from '../lib/googleAuth';
import { isValidPixelId } from '../lib/metaPixel';
import { ProductVisual } from './ProductVisual';
import { MerchantAiReports } from './MerchantAiReports';
import { MerchantMetaAds } from './MerchantMetaAds';

type MerchantTab = 'overview' | 'products' | 'orders' | 'ai-reports' | 'meta' | 'settings';

interface MerchantDashboardProps {
  products: Product[];
  orders: ConfirmedOrder[];
  currency: CurrencyCode;
  settings: StoreSettings;
  onCurrencyChange: (currency: CurrencyCode) => void;
  onUpdateSettings: (next: StoreSettings) => void;
  onSaveProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus: (orderNumber: string, status: OrderStatus) => void;
  onResetCatalogDefaults: () => void;
  onSwitchToStorefront: () => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Confirmed — Preparing Shipment',
  'Packed — Ready for Courier',
  'Shipped — In Transit',
  'Delivered',
  'Cancelled',
  'Returned',
];

const PRODUCT_CATEGORIES: Exclude<Category, 'All'>[] = [
  'Kitchen Item',
  'Dress',
  'Electronics Product',
  'Others',
];

function getStatusBadgeStyle(status: OrderStatus): string {
  switch (status) {
    case 'Delivered':
      return 'border-[#16A34A]/25 bg-[#16A34A]/8 text-[#15803D]';
    case 'Cancelled':
      return 'border-[#DC2626]/25 bg-[#DC2626]/8 text-[#B91C1C]';
    case 'Returned':
      return 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]';
    case 'Shipped — In Transit':
      return 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]';
    case 'Packed — Ready for Courier':
      return 'border-[#1A3C34]/25 bg-[#1A3C34]/8 text-[#1A3C34]';
    default:
      return 'border-[#D4D4D8] bg-[#F4F4F5] text-[#3F3F46]';
  }
}

export function MerchantDashboard({
  products,
  orders,
  currency,
  settings,
  onCurrencyChange,
  onUpdateSettings,
  onSaveProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onResetCatalogDefaults,
  onSwitchToStorefront,
}: MerchantDashboardProps) {
  const [activeTab, setActiveTab] = useState<MerchantTab>('ai-reports');
  const [productSearch, setProductSearch] = useState('');
  const [productCategory, setProductCategory] = useState<Category>('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | OrderStatus>('All');

  // Inline quick-price editing state (in active display currency)
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');

  // Product Add/Edit modal state
  const [modalProduct, setModalProduct] = useState<Product | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);

  // Settings form state
  const [bdtRateInput, setBdtRateInput] = useState(String(settings.rates.BDT));
  const [eurRateInput, setEurRateInput] = useState(String(settings.rates.EUR));
  const [freeShipInput, setFreeShipInput] = useState(String(settings.freeShippingThresholdUsd));
  const [shipFeeInput, setShipFeeInput] = useState(String(settings.standardShippingFeeUsd));
  const [promoCodeInput, setPromoCodeInput] = useState(settings.promoCode);
  const [promoPercentInput, setPromoPercentInput] = useState(String(settings.promoDiscountPercent));
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);
  const [courierStatus, setCourierStatus] = useState<CourierAccountStatus | null>(null);

  const handleCourierStatusChange = useCallback((next: CourierAccountStatus) => {
    setCourierStatus(next);
  }, []);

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
        if (active && data.courier) {
          setCourierStatus(data.courier);
        }
      } catch {
        // ignore transient error
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const isMetaConnected = Boolean(
    settings.meta?.adAccountId ||
      (settings.meta?.pixelEnabled && isValidPixelId(settings.meta?.pixelId ?? '')) ||
      settings.meta?.facebookPageUrl,
  );

  const metrics = useMemo(() => {
    const validOrders = orders.filter(
      (o) => o.status !== 'Cancelled' && o.status !== 'Returned',
    );
    const grossRevenueUsd = validOrders.reduce((sum, order) => sum + order.total, 0);
    const pendingFulfillment = orders.filter(
      (o) => o.status !== 'Delivered' && o.status !== 'Cancelled' && o.status !== 'Returned',
    ).length;
    const avgOrderUsd = validOrders.length > 0 ? grossRevenueUsd / validOrders.length : 0;
    const limitedRunCount = products.filter((p) => p.availability === 'Limited Run').length;

    return {
      grossRevenueUsd,
      totalOrders: orders.length,
      pendingFulfillment,
      avgOrderUsd,
      totalProducts: products.length,
      limitedRunCount,
    };
  }, [orders, products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productCategory !== 'All' && p.category !== productCategory) return false;
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.material} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, productCategory, productSearch]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'All' && o.status !== orderStatusFilter) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.customer.fullName} ${o.customer.city} ${o.customer.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderStatusFilter, orderSearch]);

  const startInlinePriceEdit = (product: Product) => {
    setEditingPriceId(product.id);
    setEditingPriceValue(String(convertFromUsd(product.price, currency, settings.rates)));
  };

  const commitInlinePriceEdit = (product: Product) => {
    const parsed = Number(editingPriceValue);
    if (!Number.isNaN(parsed) && parsed > 0) {
      const nextUsd = Math.max(1, convertToUsd(parsed, currency, settings.rates));
      onSaveProduct({ ...product, price: nextUsd });
    }
    setEditingPriceId(null);
  };

  const openCreateProduct = () => {
    setModalProduct(null);
    setIsProductModalOpen(true);
  };

  const openEditProduct = (product: Product) => {
    setModalProduct(product);
    setIsProductModalOpen(true);
  };

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    const bdt = Math.max(1, Number(bdtRateInput) || settings.rates.BDT);
    const eur = Math.max(0.1, Number(eurRateInput) || settings.rates.EUR);
    const freeShip = Math.max(0, Number(freeShipInput) || 0);
    const shipFee = Math.max(0, Number(shipFeeInput) || 0);
    const promoPct = Math.min(80, Math.max(0, Number(promoPercentInput) || 0));

    onUpdateSettings({
      ...settings,
      freeShippingThresholdUsd: freeShip,
      standardShippingFeeUsd: shipFee,
      rates: { USD: 1, BDT: bdt, EUR: eur },
      promoCode: promoCodeInput.trim().toUpperCase() || 'WELCOME10',
      promoDiscountPercent: promoPct,
    });
    setSettingsSavedMsg(true);
    window.setTimeout(() => setSettingsSavedMsg(false), 2000);
  };

  const breadcrumbLabel =
    activeTab === 'overview'
      ? 'Overview'
      : activeTab === 'products'
        ? 'Products & Pricing'
        : activeTab === 'orders'
          ? 'Orders'
          : activeTab === 'ai-reports'
            ? 'AI & Sheets Reports'
            : activeTab === 'meta'
              ? 'FB Ads & Courier'
              : 'Currency & Store';

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F6F2] text-[#18181B] lg:flex-row">
      {/* Left Sidebar Navigation */}
      <aside className="w-full shrink-0 border-b border-[#E5E3DC] bg-[#F2F1ED] lg:w-64 lg:border-r lg:border-b-0">
        <div className="flex h-16 items-center justify-between border-b border-[#E5E3DC] px-6">
          <div>
            <span className="font-[var(--font-display)] text-xl font-semibold tracking-tight text-[#18181B]">
              H.I.A Shopbd.com
            </span>
            <p className="text-[11px] font-medium text-[#71717A]">Merchant Console</p>
          </div>
          <button
            type="button"
            onClick={onSwitchToStorefront}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E5E3DC] bg-white px-2.5 text-xs font-medium text-[#18181B] lg:hidden"
          >
            <Store className="h-3.5 w-3.5" />
            <span>Storefront</span>
          </button>
        </div>

        <nav
          aria-label="Merchant navigation"
          className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:gap-1 lg:p-4"
        >
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`flex h-10 items-center gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'overview'
                ? 'bg-[#1A3C34] text-white'
                : 'text-[#52525B] hover:bg-[#EAE8E1] hover:text-[#18181B]'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`flex h-10 items-center justify-between gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'products'
                ? 'bg-[#1A3C34] text-white'
                : 'text-[#52525B] hover:bg-[#EAE8E1] hover:text-[#18181B]'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Box className="h-4 w-4" />
              <span>Products &amp; Pricing</span>
            </span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                activeTab === 'products' ? 'text-white/80' : 'text-[#71717A]'
              }`}
            >
              {products.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex h-10 items-center justify-between gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'orders'
                ? 'bg-[#1A3C34] text-white'
                : 'text-[#52525B] hover:bg-[#EAE8E1] hover:text-[#18181B]'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <ShoppingCart className="h-4 w-4" />
              <span>Orders</span>
            </span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                activeTab === 'orders' ? 'text-white/80' : 'text-[#71717A]'
              }`}
            >
              {orders.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai-reports')}
            className={`flex h-10 items-center gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'ai-reports'
                ? 'bg-[#1A3C34] text-white'
                : 'text-[#52525B] hover:bg-[#EAE8E1] hover:text-[#18181B]'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>AI &amp; Sheets Reports</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('meta')}
            className={`flex h-10 items-center justify-between gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'meta'
                ? 'bg-[#1A3C34] text-white'
                : 'text-[#52525B] hover:bg-[#EAE8E1] hover:text-[#18181B]'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Megaphone className="h-4 w-4" />
              <span>FB Ads &amp; Courier</span>
            </span>
            {(isMetaConnected || courierStatus?.connected) && (
              <span
                className={`h-2 w-2 rounded-full ${
                  activeTab === 'meta' ? 'bg-white' : 'bg-[#16A34A]'
                }`}
                title="Integrations Connected"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex h-10 items-center gap-2.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'settings'
                ? 'bg-[#1A3C34] text-white'
                : 'text-[#52525B] hover:bg-[#EAE8E1] hover:text-[#18181B]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Currency &amp; Store</span>
          </button>
        </nav>

        <div className="hidden border-t border-[#E5E3DC] p-4 lg:block">
          <div className="rounded-lg border border-[#E5E3DC] bg-white p-3.5">
            <p className="text-xs font-medium text-[#18181B]">Storefront Sync Active</p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#71717A]">
              Price, inventory, and currency updates reflect immediately on the customer storefront.
            </p>
            <button
              type="button"
              onClick={onSwitchToStorefront}
              className="mt-3 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[#E5E3DC] bg-[#FAFAF8] text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F2F1ED]"
            >
              <span>Open Customer View</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb left, 1-2 actions right */}
        <header className="flex h-16 items-center justify-between gap-4 border-b border-[#E5E3DC] bg-[#FAFAF8] px-6 lg:px-8">
          <div className="flex items-center gap-2 text-xs text-[#71717A]">
            <span className="font-medium text-[#52525B]">Merchant</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-[#18181B]">{breadcrumbLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <select
              aria-label="Merchant display currency"
              value={currency}
              onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)}
              className="h-9 rounded-lg border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
            >
              {Object.values(CURRENCIES).map((curr) => (
                <option key={curr.code} value={curr.code}>
                  {curr.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onSwitchToStorefront}
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0 sm:inline-flex"
            >
              <Store className="h-3.5 w-3.5" />
              <span>View Storefront</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]">
                    Store Overview
                  </h1>
                  <p className="mt-1 text-sm text-[#52525B]">
                    Live sales ledger, fulfillment queue, and active catalog summary.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={openCreateProduct}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Product</span>
                </button>
              </div>

              {/* KPI Strip (Single-Elevation Flat Grid) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="flex items-center justify-between text-xs text-[#71717A]">
                    <span>Gross Revenue</span>
                    <DollarSign className="h-4 w-4 text-[#1A3C34]" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#18181B]">
                    {formatPrice(metrics.grossRevenueUsd, currency, settings.rates)}
                  </p>
                  <p className="mt-1 text-xs text-[#52525B]">
                    Across {metrics.totalOrders} confirmed orders
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="flex items-center justify-between text-xs text-[#71717A]">
                    <span>Pending Fulfillment</span>
                    <Package className="h-4 w-4 text-[#D97706]" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#18181B]">
                    {metrics.pendingFulfillment}
                  </p>
                  <p className="mt-1 text-xs text-[#52525B]">
                    Orders awaiting delivery completion
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="flex items-center justify-between text-xs text-[#71717A]">
                    <span>Average Order Value</span>
                    <ShoppingCart className="h-4 w-4 text-[#1A3C34]" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#18181B]">
                    {formatPrice(metrics.avgOrderUsd, currency, settings.rates)}
                  </p>
                  <p className="mt-1 text-xs text-[#52525B]">
                    Calculated in {currency} ({CURRENCIES[currency].symbol})
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="flex items-center justify-between text-xs text-[#71717A]">
                    <span>Active Catalog</span>
                    <Box className="h-4 w-4 text-[#1A3C34]" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#18181B]">
                    {metrics.totalProducts}
                  </p>
                  <p className="mt-1 text-xs text-[#52525B]">
                    {metrics.limitedRunCount} marked Limited Run
                  </p>
                </div>
              </div>

              {/* Recent Orders + Quick Pricing Watchlist */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="rounded-xl border border-[#E5E3DC] bg-white xl:col-span-7">
                  <div className="flex items-center justify-between border-b border-[#E5E3DC] px-5 py-4">
                    <h2 className="text-sm font-semibold text-[#18181B]">Recent Customer Orders</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className="text-xs font-medium text-[#1A3C34] hover:underline underline-offset-4"
                    >
                      Manage all orders
                    </button>
                  </div>

                  {orders.length === 0 ? (
                    <div className="p-8 text-center">
                      <p className="text-sm font-medium text-[#18181B]">No orders placed yet</p>
                      <p className="mt-1 text-xs text-[#71717A]">
                        Orders completed in the Customer Storefront will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E5E3DC] bg-[#FAFAF8] text-[#71717A]">
                          <tr>
                            <th className="px-5 py-3 font-medium">Order</th>
                            <th className="px-4 py-3 font-medium">Customer</th>
                            <th className="px-4 py-3 font-medium">Status</th>
                            <th className="px-5 py-3 text-right font-medium">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E3DC]">
                          {orders.slice(0, 5).map((order) => (
                            <tr key={order.orderNumber} className="hover:bg-[#FAFAF8]">
                              <td className="px-5 py-3 font-mono font-medium text-[#18181B] whitespace-nowrap">
                                #{order.orderNumber}
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-[#18181B]">
                                  {order.customer.fullName}
                                </p>
                                <p className="text-[11px] text-[#71717A]">
                                  {order.customer.city} ·{' '}
                                  {order.paymentMethod === 'cod' ? 'COD' : 'Card'}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${getStatusBadgeStyle(order.status)}`}
                                >
                                  {order.status.split(' — ')[0]}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right font-mono font-medium tabular-nums text-[#18181B]">
                                {formatPrice(order.total, currency, settings.rates)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Quick Inventory & Price List */}
                <div className="rounded-xl border border-[#E5E3DC] bg-white xl:col-span-5">
                  <div className="flex items-center justify-between border-b border-[#E5E3DC] px-5 py-4">
                    <h2 className="text-sm font-semibold text-[#18181B]">Catalog Price Snapshot</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('products')}
                      className="text-xs font-medium text-[#1A3C34] hover:underline underline-offset-4"
                    >
                      Edit prices
                    </button>
                  </div>

                  <ul className="divide-y divide-[#E5E3DC]">
                    {products.slice(0, 5).map((product) => (
                      <li
                        key={product.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#FAFAF8]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#18181B]">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-[#71717A]">
                            {product.sku} · {product.availability}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#18181B]">
                          {formatPrice(product.price, currency, settings.rates)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Connected Accounts Overview */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
                      <Megaphone className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#18181B]">
                        Facebook Ad Account &amp; Pixel
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#71717A]">
                        {isMetaConnected
                          ? `${settings.meta?.adAccountId || 'Ad Account'} · Pixel ${settings.meta?.pixelId || 'Linked'}`
                          : 'Not connected yet'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('meta')}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                      isMetaConnected
                        ? 'border-[#16A34A]/30 bg-[#16A34A]/10 text-[#15803D]'
                        : 'border-[#E5E3DC] bg-[#FAFAF8] text-[#18181B] hover:bg-[#F2F1ED]'
                    }`}
                  >
                    {isMetaConnected && <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>{isMetaConnected ? 'Connected' : 'Connect'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E5E3DC] bg-white p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] text-[#1A3C34]">
                      <Truck className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#18181B]">
                        Courier Merchant Account
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#71717A]">
                        {courierStatus?.connected
                          ? `${courierStatus.provider} · ID: ${courierStatus.merchantId}`
                          : 'Not connected yet'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('meta')}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                      courierStatus?.connected
                        ? 'border-[#16A34A]/30 bg-[#16A34A]/10 text-[#15803D]'
                        : 'border-[#E5E3DC] bg-[#FAFAF8] text-[#18181B] hover:bg-[#F2F1ED]'
                    }`}
                  >
                    {courierStatus?.connected && <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>{courierStatus?.connected ? 'Connected' : 'Connect'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRODUCTS & PRICING */}
          {activeTab === 'products' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]">
                    Products &amp; Pricing
                  </h1>
                  <p className="mt-1 text-sm text-[#52525B]">
                    Click any price to edit it directly in {currency}, toggle stock status, or add
                    new studio items.
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onResetCatalogDefaults}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E3DC] bg-white px-3.5 text-xs font-medium text-[#52525B] transition-colors hover:bg-[#F2F1ED] hover:text-[#18181B] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Defaults</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateProduct}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Product</span>
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Filter by name or SKU..."
                    aria-label="Filter catalog products"
                    className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white pr-3 pl-9 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setProductCategory(cat)}
                      className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        productCategory === cat
                          ? 'border-[#1A3C34] bg-[#1A3C34] text-white'
                          : 'border-[#E5E3DC] bg-white text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* High-Density Product Table */}
              <div className="overflow-hidden rounded-xl border border-[#E5E3DC] bg-white">
                {filteredProducts.length === 0 ? (
                  <div className="p-12 text-center">
                    <p className="text-sm font-medium text-[#18181B]">No matching products</p>
                    <p className="mt-1 text-xs text-[#71717A]">
                      Clear your filter or add a new item to the catalog.
                    </p>
                    <button
                      type="button"
                      onClick={openCreateProduct}
                      className="mt-4 h-9 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white"
                    >
                      Add First Product
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E3DC] bg-[#FAFAF8] text-[#71717A]">
                        <tr>
                          <th className="px-5 py-3 font-medium">Product</th>
                          <th className="px-4 py-3 font-medium">SKU</th>
                          <th className="px-4 py-3 font-medium">Category</th>
                          <th className="px-4 py-3 font-medium">Stock Status</th>
                          <th className="px-4 py-3 text-right font-medium">
                            Price ({currency})
                          </th>
                          <th className="px-5 py-3 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E3DC]">
                        {filteredProducts.map((product) => {
                          const isEditingPrice = editingPriceId === product.id;
                          return (
                            <tr key={product.id} className="hover:bg-[#FAFAF8]">
                              <td className="px-5 py-3">
                                <div className="flex items-center gap-3">
                                  <div className="h-10 w-12 shrink-0 overflow-hidden rounded-md border border-[#E5E3DC] bg-[#EFECE6]">
                                    <ProductVisual product={product} className="h-full w-full" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-[#18181B]">
                                      {product.name}
                                    </p>
                                    <p className="truncate text-[11px] text-[#71717A]">
                                      {product.material}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-[11px] text-[#52525B] whitespace-nowrap">
                                {product.sku}
                              </td>
                              <td className="px-4 py-3 text-[#52525B] whitespace-nowrap">
                                {product.category}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSaveProduct({
                                      ...product,
                                      availability:
                                        product.availability === 'In Stock'
                                          ? 'Limited Run'
                                          : 'In Stock',
                                    })
                                  }
                                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    product.availability === 'In Stock'
                                      ? 'border-[#16A34A]/25 bg-[#16A34A]/8 text-[#15803D] hover:bg-[#16A34A]/15'
                                      : 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309] hover:bg-[#D97706]/20'
                                  }`}
                                >
                                  {product.availability}
                                </button>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                {isEditingPrice ? (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <span className="font-mono text-[#71717A]">
                                      {CURRENCIES[currency].symbol}
                                    </span>
                                    <input
                                      type="number"
                                      min="1"
                                      autoFocus
                                      value={editingPriceValue}
                                      onChange={(e) => setEditingPriceValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitInlinePriceEdit(product);
                                        if (e.key === 'Escape') setEditingPriceId(null);
                                      }}
                                      aria-label={`New price for ${product.name}`}
                                      className="h-8 w-24 rounded-md border border-[#1A3C34] bg-white px-2 text-right font-mono text-xs tabular-nums text-[#18181B] focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => commitInlinePriceEdit(product)}
                                      aria-label="Save price"
                                      className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1A3C34] text-white"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => startInlinePriceEdit(product)}
                                    title="Click to edit price"
                                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono font-semibold tabular-nums text-[#18181B] hover:bg-[#EAE8E1]"
                                  >
                                    <span>
                                      {formatPrice(product.price, currency, settings.rates)}
                                    </span>
                                    <Edit3 className="h-3 w-3 text-[#71717A]" />
                                  </button>
                                )}
                              </td>
                              <td className="px-5 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditProduct(product)}
                                    className="h-8 rounded-md border border-[#E5E3DC] bg-white px-2.5 text-[11px] font-medium text-[#18181B] hover:bg-[#F2F1ED]"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteProduct(product.id)}
                                    aria-label={`Delete ${product.name}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E3DC] bg-white text-[#71717A] hover:border-[#FCA5A5] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ORDERS */}
          {activeTab === 'orders' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]">
                  Order Fulfillment
                </h1>
                <p className="mt-1 text-sm text-[#52525B]">
                  Track customer orders, inspect COD vs. card payments, and advance shipment status.
                </p>
              </div>

              {courierStatus?.connected && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/5 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2 font-medium text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Courier Connected: {courierStatus.provider} (Merchant ID:{' '}
                      {courierStatus.merchantId})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('meta')}
                    className="font-medium text-[#1A3C34] hover:underline underline-offset-4"
                  >
                    Manage Courier Settings
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search order # or customer..."
                    aria-label="Search orders"
                    className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white pr-3 pl-9 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter orders by status"
                  value={orderStatusFilter}
                  onChange={(e) =>
                    setOrderStatusFilter(e.target.value as 'All' | OrderStatus)
                  }
                  className="h-10 rounded-lg border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                >
                  <option value="All">All Statuses</option>
                  {ORDER_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#E5E3DC] bg-white">
                {filteredOrders.length === 0 ? (
                  <div className="p-12 text-center">
                    <p className="text-sm font-medium text-[#18181B]">No orders found</p>
                    <p className="mt-1 text-xs text-[#71717A]">
                      Adjust your filter or place an order from the Customer Storefront.
                    </p>
                    <button
                      type="button"
                      onClick={onSwitchToStorefront}
                      className="mt-4 h-9 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white"
                    >
                      Go to Storefront
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E3DC] bg-[#FAFAF8] text-[#71717A]">
                        <tr>
                          <th className="px-5 py-3 font-medium">Order ID</th>
                          <th className="px-4 py-3 font-medium">Customer &amp; Address</th>
                          <th className="px-4 py-3 font-medium">Items</th>
                          <th className="px-4 py-3 font-medium">Payment</th>
                          <th className="px-4 py-3 text-right font-medium">Total</th>
                          <th className="px-5 py-3 font-medium">Fulfillment Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E3DC]">
                        {filteredOrders.map((order) => (
                          <tr key={order.orderNumber} className="hover:bg-[#FAFAF8]">
                            <td className="px-5 py-3.5 align-top whitespace-nowrap">
                              <span className="font-mono font-semibold text-[#18181B]">
                                #{order.orderNumber}
                              </span>
                              <p className="mt-0.5 text-[11px] text-[#71717A]">
                                {new Date(order.createdAt).toLocaleDateString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <p className="font-semibold text-[#18181B]">
                                {order.customer.fullName}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#52525B]">
                                {order.customer.address}, {order.customer.city}
                              </p>
                              <p className="text-[11px] text-[#71717A]">{order.customer.phone}</p>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <ul className="space-y-1 text-[11px] text-[#52525B]">
                                {order.items.map((item) => (
                                  <li key={`${order.orderNumber}-${item.sku}-${item.variantLabel}`}>
                                    <span className="font-medium text-[#18181B]">
                                      {item.quantity}×
                                    </span>{' '}
                                    {item.name} ({item.variantLabel})
                                  </li>
                                ))}
                              </ul>
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <span className="font-medium text-[#18181B]">
                                {order.paymentMethod === 'cod'
                                  ? 'Cash on Delivery'
                                  : 'Card Payment'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right align-top font-mono font-semibold tabular-nums text-[#18181B] whitespace-nowrap">
                              {formatPrice(order.total, currency, settings.rates)}
                            </td>
                            <td className="px-5 py-3.5 align-top whitespace-nowrap">
                              <select
                                aria-label={`Status for order ${order.orderNumber}`}
                                value={order.status}
                                onChange={(e) =>
                                  onUpdateOrderStatus(
                                    order.orderNumber,
                                    e.target.value as OrderStatus,
                                  )
                                }
                                className={`h-8 rounded-md border px-2 text-[11px] font-medium focus:outline-none ${getStatusBadgeStyle(order.status)}`}
                              >
                                {ORDER_STATUSES.map((status) => (
                                  <option key={status} value={status}>
                                    {status}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: AI & GOOGLE SHEETS REPORTS */}
          {activeTab === 'ai-reports' && (
            <MerchantAiReports orders={orders} currency={currency} settings={settings} />
          )}

          {/* TAB 5: FACEBOOK ADS & COURIER */}
          {activeTab === 'meta' && (
            <MerchantMetaAds
              products={products}
              currency={currency}
              settings={settings}
              onSaveSettings={onUpdateSettings}
              onCourierStatusChange={handleCourierStatusChange}
            />
          )}

          {/* TAB 6: CURRENCY & STORE SETTINGS */}
          {activeTab === 'settings' && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h1 className="font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]">
                  Currency &amp; Store Settings
                </h1>
                <p className="mt-1 text-sm text-[#52525B]">
                  Configure conversion rates (e.g., USD to BDT Taka), shipping thresholds, and
                  active promo rules.
                </p>
              </div>

              <form
                onSubmit={handleSaveSettings}
                className="space-y-6 rounded-xl border border-[#E5E3DC] bg-white p-6"
              >
                <div>
                  <h2 className="text-sm font-semibold text-[#18181B]">
                    Exchange Rates (Base: 1 USD)
                  </h2>
                  <p className="mt-0.5 text-xs text-[#71717A]">
                    Adjust how Dollar prices convert into Bangladeshi Taka (BDT ৳) and Euro (EUR €).
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="rate-bdt" className="mb-1 block text-xs text-[#52525B]">
                        1 USD in BDT (৳)
                      </label>
                      <input
                        id="rate-bdt"
                        type="number"
                        step="0.5"
                        min="1"
                        value={bdtRateInput}
                        onChange={(e) => setBdtRateInput(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="rate-eur" className="mb-1 block text-xs text-[#52525B]">
                        1 USD in EUR (€)
                      </label>
                      <input
                        id="rate-eur"
                        type="number"
                        step="0.01"
                        min="0.1"
                        value={eurRateInput}
                        onChange={(e) => setEurRateInput(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#E5E3DC] pt-6">
                  <h2 className="text-sm font-semibold text-[#18181B]">
                    Shipping &amp; Promo Configuration
                  </h2>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="free-ship" className="mb-1 block text-xs text-[#52525B]">
                        Free Shipping Threshold (USD base)
                      </label>
                      <input
                        id="free-ship"
                        type="number"
                        min="0"
                        value={freeShipInput}
                        onChange={(e) => setFreeShipInput(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="ship-fee" className="mb-1 block text-xs text-[#52525B]">
                        Standard Shipping Fee (USD base)
                      </label>
                      <input
                        id="ship-fee"
                        type="number"
                        min="0"
                        value={shipFeeInput}
                        onChange={(e) => setShipFeeInput(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="promo-code" className="mb-1 block text-xs text-[#52525B]">
                        Active Promo Code
                      </label>
                      <input
                        id="promo-code"
                        type="text"
                        value={promoCodeInput}
                        onChange={(e) => setPromoCodeInput(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm uppercase text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="promo-pct" className="mb-1 block text-xs text-[#52525B]">
                        Discount Percentage (%)
                      </label>
                      <input
                        id="promo-pct"
                        type="number"
                        min="0"
                        max="80"
                        value={promoPercentInput}
                        onChange={(e) => setPromoPercentInput(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#E5E3DC] pt-5">
                  <span className="text-xs font-medium text-[#1A3C34]">
                    {settingsSavedMsg ? 'Settings saved and synced to storefront.' : ''}
                  </span>
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#1A3C34] px-5 text-xs font-medium text-white transition-colors hover:bg-[#132C26]"
                  >
                    Save Configuration
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Product Modal */}
      {isProductModalOpen && (
        <ProductEditorModal
          initialProduct={modalProduct}
          currency={currency}
          rates={settings.rates}
          onSave={(saved) => {
            onSaveProduct(saved);
            setIsProductModalOpen(false);
          }}
          onClose={() => setIsProductModalOpen(false)}
        />
      )}
    </div>
  );
}

interface ProductEditorModalProps {
  initialProduct: Product | null;
  currency: CurrencyCode;
  rates: StoreSettings['rates'];
  onSave: (product: Product) => void;
  onClose: () => void;
}

function ProductEditorModal({
  initialProduct,
  currency,
  rates,
  onSave,
  onClose,
}: ProductEditorModalProps) {
  const [name, setName] = useState(initialProduct?.name ?? '');
  const [sku, setSku] = useState(
    initialProduct?.sku ?? `HIA-NEW-${Math.floor(100 + Math.random() * 899)}`,
  );
  const [category, setCategory] = useState<Exclude<Category, 'All'>>(
    initialProduct?.category ?? 'Kitchen Item',
  );
  const [material, setMaterial] = useState(initialProduct?.material ?? 'Brushed Brass & Stone');
  const [priceInCurrency, setPriceInCurrency] = useState(
    String(
      initialProduct
        ? convertFromUsd(initialProduct.price, currency, rates)
        : convertFromUsd(120, currency, rates),
    ),
  );
  const [availability, setAvailability] = useState<'In Stock' | 'Limited Run'>(
    initialProduct?.availability ?? 'In Stock',
  );
  const [dimensions, setDimensions] = useState(
    initialProduct?.dimensions ?? '24 cm × 18 cm · Studio Edition',
  );
  const [origin, setOrigin] = useState(initialProduct?.origin ?? 'HIA Workshop');
  const [description, setDescription] = useState(
    initialProduct?.description ?? '',
  );
  const [aiTone, setAiTone] = useState<'en' | 'bn' | 'bilingual'>('bilingual');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiTagline, setAiTagline] = useState('');

  const handleGenerateAiDescription = async (): Promise<{
    description: string;
    material: string;
    dimensions: string;
  } | null> => {
    if (!name.trim()) {
      setAiError('আগে পণ্যের নাম লিখুন (Enter a product name first).');
      return null;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const token = await getFirebaseIdToken();
      if (!token) {
        throw new Error('Admin sign-in required.');
      }

      const numPrice = Number(priceInCurrency);
      const formattedPrice =
        !Number.isNaN(numPrice) && numPrice > 0
          ? `${CURRENCIES[currency].symbol}${numPrice} ${currency}`
          : undefined;

      const res = await fetch('/api/ai/product-description', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          category,
          material: material.trim(),
          priceFormatted: formattedPrice,
          tone: aiTone,
        }),
      });

      const data = (await res.json()) as {
        description?: string;
        suggestedMaterial?: string;
        suggestedDimensions?: string;
        bengaliTagline?: string;
        error?: string;
      };
      if (!res.ok || !data.description) {
        throw new Error(data.error || 'Could not generate AI description.');
      }

      const nextMaterial =
        data.suggestedMaterial && (!initialProduct || material === 'Brushed Brass & Stone')
          ? data.suggestedMaterial
          : material;
      const nextDimensions =
        data.suggestedDimensions &&
        (!initialProduct || dimensions === '24 cm × 18 cm · Studio Edition')
          ? data.suggestedDimensions
          : dimensions;

      setDescription(data.description);
      setMaterial(nextMaterial);
      setDimensions(nextDimensions);
      if (data.bengaliTagline) {
        setAiTagline(data.bengaliTagline);
      }

      return {
        description: data.description,
        material: nextMaterial,
        dimensions: nextDimensions,
      };
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI generation failed.');
      return null;
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    let finalDescription = description.trim();
    let finalMaterial = material.trim();
    let finalDimensions = dimensions.trim();

    if (!finalDescription) {
      const generated = await handleGenerateAiDescription();
      if (generated) {
        finalDescription = generated.description;
        finalMaterial = generated.material;
        finalDimensions = generated.dimensions;
      } else {
        finalDescription = `${name.trim()} crafted for everyday living at H.I.A Shopbd.com.`;
      }
    }

    const numericPrice = Math.max(1, Number(priceInCurrency) || 1);
    const usdPrice = Math.max(1, convertToUsd(numericPrice, currency, rates));

    const product: Product = initialProduct
      ? {
          ...initialProduct,
          name: name.trim(),
          sku: sku.trim(),
          category,
          material: finalMaterial,
          price: usdPrice,
          availability,
          dimensions: finalDimensions,
          origin: origin.trim(),
          description: finalDescription,
        }
      : {
          id: `${name
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
          sku: sku.trim(),
          name: name.trim(),
          category,
          material: finalMaterial,
          price: usdPrice,
          availability,
          svgKind:
            category === 'Kitchen Item'
              ? 'carafe'
              : category === 'Electronics Product'
                ? 'clock'
                : 'tray',
          description: finalDescription,
          dimensions: finalDimensions,
          origin: origin.trim(),
          variants: [
            { id: 'studio-finish', label: 'Studio Finish', swatchHex: '#8A7968' },
            { id: 'matte-charcoal', label: 'Matte Charcoal', swatchHex: '#27272A' },
          ],
          featuredRank: 99,
        };

    onSave(product);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={initialProduct ? 'Edit product' : 'Add new product'}
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5E3DC] bg-[#FAFAF8] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E3DC] pb-4">
          <h2 className="font-[var(--font-display)] text-2xl font-semibold text-[#18181B]">
            {initialProduct ? 'Edit Product' : 'Add New Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F2F1ED]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-name" className="mb-1 block font-medium text-[#52525B]">
                Product Name
              </label>
              <input
                id="prod-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Atelier Desk Tray"
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-sku" className="mb-1 block font-medium text-[#52525B]">
                SKU Code
              </label>
              <input
                id="prod-sku"
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="prod-category" className="mb-1 block font-medium text-[#52525B]">
                Category
              </label>
              <select
                id="prod-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as Exclude<Category, 'All'>)
                }
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-price" className="mb-1 block font-medium text-[#52525B]">
                Price ({CURRENCIES[currency].symbol} {currency})
              </label>
              <input
                id="prod-price"
                type="number"
                min="1"
                required
                value={priceInCurrency}
                onChange={(e) => setPriceInCurrency(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 font-mono text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prod-stock" className="mb-1 block font-medium text-[#52525B]">
                Availability
              </label>
              <select
                id="prod-stock"
                value={availability}
                onChange={(e) => setAvailability(e.target.value as 'In Stock' | 'Limited Run')}
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              >
                <option value="In Stock">In Stock</option>
                <option value="Limited Run">Limited Run</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-material" className="mb-1 block font-medium text-[#52525B]">
                Material
              </label>
              <input
                id="prod-material"
                type="text"
                required
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-origin" className="mb-1 block font-medium text-[#52525B]">
                Workshop Origin
              </label>
              <input
                id="prod-origin"
                type="text"
                required
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prod-dims" className="mb-1 block font-medium text-[#52525B]">
              Dimensions &amp; Specs
            </label>
            <input
              id="prod-dims"
              type="text"
              required
              value={dimensions}
              onChange={(e) => setDimensions(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="prod-desc" className="font-medium text-[#52525B]">
                Description
              </label>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="AI description language"
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value as 'en' | 'bn' | 'bilingual')}
                  className="h-7 rounded-md border border-[#E5E3DC] bg-white px-2 text-[11px] font-medium text-[#52525B] focus:outline-none"
                >
                  <option value="bilingual">EN + বাংলা</option>
                  <option value="bn">বাংলা</option>
                  <option value="en">English</option>
                </select>
                <button
                  type="button"
                  onClick={handleGenerateAiDescription}
                  disabled={aiLoading}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[#1A3C34] bg-[#1A3C34]/8 px-2.5 text-[11px] font-medium text-[#1A3C34] hover:bg-[#1A3C34]/15 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {aiLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  <span>{aiLoading ? 'লিখছে...' : 'AI দিয়ে লিখুন'}</span>
                </button>
              </div>
            </div>
            <textarea
              id="prod-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="খালি রাখলে Create চাপলেই AI অটোমেটিক বিবরণ তৈরি করে নেবে..."
              className="w-full rounded-lg border border-[#E5E3DC] bg-white p-3 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
            />
            {aiError && <p className="mt-1 text-[11px] text-[#B91C1C]">{aiError}</p>}
            {aiTagline && !aiError && (
              <p className="mt-1 text-[11px] text-[#1A3C34]">AI Highlight: {aiTagline}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E5E3DC] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-[#E5E3DC] bg-white px-4 font-medium text-[#52525B] hover:bg-[#F2F1ED]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-5 font-medium text-white hover:bg-[#132C26] disabled:opacity-60"
            >
              {aiLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {aiLoading
                  ? 'AI বিবরণ লিখছে...'
                  : initialProduct
                    ? 'Save Changes'
                    : 'Create Product'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
