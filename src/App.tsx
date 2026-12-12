import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Heart,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  PRODUCTS as DEFAULT_PRODUCTS,
  type Category,
  type Product,
} from './data/products';
import { INITIAL_ORDERS } from './data/orders';
import type {
  CartItem,
  ConfirmedOrder,
  HydratedCartItem,
  OrderStatus,
  StoreSettings,
} from './types/store';
import {
  CURRENCIES,
  DEFAULT_CURRENCY_RATES,
  formatPrice,
  type CurrencyCode,
} from './utils/currency';
import {
  getFirebaseIdToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
  verifyAdminSession,
} from './lib/googleAuth';
import {
  initMetaPixel,
  normalizeFacebookPageUrl,
  trackMetaAddToCart,
  trackMetaInitiateCheckout,
  trackMetaPurchase,
  trackMetaViewContent,
} from './lib/metaPixel';
import { ProductVisual } from './components/ProductVisual';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { OrderHistoryModal } from './components/OrderHistoryModal';
import { MerchantDashboard } from './components/MerchantDashboard';
import { MerchantAuthGate } from './components/MerchantAuthGate';

type SortOption = 'featured' | 'price-asc' | 'price-desc';
type ViewMode = 'storefront' | 'merchant';

const STORAGE_CART_KEY = 'kuro_oak_cart_v1';
const STORAGE_WISHLIST_KEY = 'kuro_oak_wishlist_v1';
const STORAGE_ORDERS_KEY = 'kuro_oak_orders_v2';
const STORAGE_PRODUCTS_KEY = 'hia_shopbd_products_v2';
const LEGACY_PRODUCTS_KEY = 'kuro_oak_products_v1';
const STORAGE_CURRENCY_KEY = 'kuro_oak_currency_v1';
const STORAGE_SETTINGS_KEY = 'kuro_oak_settings_v1';

const DEFAULT_SETTINGS: StoreSettings = {
  freeShippingThresholdUsd: 250,
  standardShippingFeeUsd: 18,
  rates: DEFAULT_CURRENCY_RATES,
  promoCode: 'WELCOME10',
  promoDiscountPercent: 10,
};

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('merchant') === '1' || window.location.hash === '#merchant') {
      return 'merchant';
    }
    return 'storefront';
  });
  const [adminStatus, setAdminStatus] = useState<'unverified' | 'checking' | 'authorized'>(
    'unverified',
  );
  const [adminSigningIn, setAdminSigningIn] = useState(false);
  const [adminError, setAdminError] = useState('');

  const [bannerVisible, setBannerVisible] = useState(true);
  const [failedCatalogImages, setFailedCatalogImages] = useState<Record<string, boolean>>({});

  const heroCatalogTiles: Array<{
    category: Exclude<Category, 'All'>;
    subtitle: string;
    image: string;
    alt: string;
  }> = [
    {
      category: 'Kitchen Item',
      subtitle: 'Cookware, Glass & Kettles',
      image: '/src/assets/images/product_kitchen_cookware_1797114235119.jpg',
      alt: 'Enameled cast-iron Dutch oven and curated kitchen cookware',
    },
    {
      category: 'Dress',
      subtitle: 'Linen & Cotton Apparel',
      image: '/src/assets/images/product_linen_dress_1797114235196.jpg',
      alt: 'Tailored breathable linen dress and everyday wardrobe essentials',
    },
    {
      category: 'Electronics Product',
      subtitle: 'Audio, Lighting & Tech',
      image: '/src/assets/images/product_walnut_speaker_1797110630229.jpg',
      alt: 'Wireless walnut Bluetooth speaker and modern home electronics',
    },
    {
      category: 'Others',
      subtitle: 'Leather Goods & Home Decor',
      image: '/src/assets/images/product_leather_tote_1797110630495.jpg',
      alt: 'Full-grain everyday leather tote bag and curated lifestyle objects',
    },
  ];

  const [activeCategory, setActiveCategory] = useState<Category>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [showSavedOnly, setShowSavedOnly] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(() => {
    try {
      const pid = new URLSearchParams(window.location.search).get('product');
      if (pid) {
        return DEFAULT_PRODUCTS.find((p) => p.id === pid) ?? null;
      }
    } catch {
      // ignore invalid query params
    }
    return null;
  });
  const [isBagOpen, setIsBagOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CURRENCY_KEY);
      if (saved === 'USD' || saved === 'BDT' || saved === 'EUR') return saved;
      return 'USD';
    } catch {
      return 'USD';
    }
  });

  const [settings, setSettings] = useState<StoreSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      return saved ? { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<StoreSettings>) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PRODUCTS_KEY);
      if (saved) return JSON.parse(saved) as Product[];
      const legacy = localStorage.getItem(LEGACY_PRODUCTS_KEY);
      if (legacy) {
        const legacyItems = JSON.parse(legacy) as Array<Omit<Product, 'category'> & { category: string }>;
        const legacyDefaultIds = new Set([
          'cantilever-desk-lamp',
          'lyra-walnut-speaker',
          'fluted-pour-over-set',
          'architect-leather-tote',
          'belgian-linen-throw',
          'radial-wall-chronometer',
          'borosilicate-carafe-duo',
          'monolith-desk-tray',
        ]);
        const customMapped: Product[] = legacyItems
          .filter((item) => !legacyDefaultIds.has(item.id))
          .map((item) => ({
            ...item,
            category:
              item.category === 'Tableware'
                ? 'Kitchen Item'
                : item.category === 'Lighting' || item.category === 'Audio & Tech'
                  ? 'Electronics Product'
                  : item.category === 'Dress'
                    ? 'Dress'
                    : item.category === 'Kitchen Item'
                      ? 'Kitchen Item'
                      : item.category === 'Electronics Product'
                        ? 'Electronics Product'
                        : 'Others',
          }));
        return [...customMapped, ...DEFAULT_PRODUCTS];
      }
      return DEFAULT_PRODUCTS;
    } catch {
      return DEFAULT_PRODUCTS;
    }
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CART_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_WISHLIST_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [orders, setOrders] = useState<ConfirmedOrder[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ORDERS_KEY);
      if (saved !== null) return JSON.parse(saved) as ConfirmedOrder[];
      return INITIAL_ORDERS;
    } catch {
      return INITIAL_ORDERS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRODUCTS_KEY, JSON.stringify(products));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WISHLIST_KEY, JSON.stringify(wishlist));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CURRENCY_KEY, currency);
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [currency]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [settings]);

  useEffect(() => {
    let active = true;
    fetch('/api/storefront-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { settings?: Partial<StoreSettings> } | null) => {
        if (!active || !data?.settings) return;
        setSettings((prev) => ({
          ...prev,
          ...data.settings,
          rates: { ...prev.rates, ...(data.settings?.rates ?? {}) },
          meta: data.settings?.meta
            ? {
                pixelId: data.settings.meta.pixelId ?? '',
                adAccountId: prev.meta?.adAccountId ?? '',
                facebookPageUrl: data.settings.meta.facebookPageUrl ?? '',
                pageName: data.settings.meta.pageName ?? 'H.I.A Shopbd.com',
                pixelEnabled: Boolean(data.settings.meta.pixelEnabled),
              }
            : prev.meta,
        }));
      })
      .catch(() => {
        // Ignore transient config load errors; local defaults remain active
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (settings.meta?.pixelEnabled && settings.meta.pixelId) {
      initMetaPixel(settings.meta.pixelId, settings.meta.pixelEnabled);
    }
  }, [settings.meta?.pixelEnabled, settings.meta?.pixelId]);

  useEffect(() => {
    const unsubscribe = initAuth(async (user) => {
      if (!user) {
        setAdminStatus('unverified');
        return;
      }
      setAdminStatus('checking');
      try {
        const result = await verifyAdminSession();
        if (result.authorized) {
          setAdminStatus('authorized');
          setAdminError('');
          const token = await getFirebaseIdToken();
          if (token) {
            fetch('/api/admin/store-config', {
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((data: { settings?: Partial<StoreSettings> } | null) => {
                if (!data?.settings) return;
                setSettings((prev) => ({
                  ...prev,
                  ...data.settings,
                  rates: { ...prev.rates, ...(data.settings?.rates ?? {}) },
                  meta: data.settings?.meta ?? prev.meta,
                }));
              })
              .catch(() => {
                // ignore
              });
          }
        } else {
          setAdminStatus('unverified');
          await logoutGoogle();
          setAdminError(result.error || 'Access restricted to authorized store administrator.');
        }
      } catch {
        setAdminStatus('unverified');
      }
    });
    return () => unsubscribe();
  }, []);

  const handleAdminSignIn = async () => {
    setAdminSigningIn(true);
    setAdminError('');
    try {
      const signInResult = await googleSignIn();
      if (!signInResult) {
        setAdminError('Sign-in was cancelled.');
        return;
      }
      setAdminStatus('checking');
      const verification = await verifyAdminSession(signInResult.idToken);
      if (verification.authorized) {
        setAdminStatus('authorized');
      } else {
        setAdminStatus('unverified');
        await logoutGoogle();
        setAdminError(
          verification.error || 'Access restricted to authorized store administrator.',
        );
      }
    } catch (err) {
      setAdminStatus('unverified');
      setAdminError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAdminSigningIn(false);
    }
  };

  const hydratedCart: HydratedCartItem[] = useMemo(() => {
    return cart
      .map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) return null;
        const variant =
          product.variants.find((v) => v.id === item.variantId) ?? product.variants[0];
        return { product, variant, quantity: item.quantity };
      })
      .filter((entry): entry is HydratedCartItem => entry !== null);
  }, [cart, products]);

  const totalBagCount = useMemo(
    () => hydratedCart.reduce((sum, item) => sum + item.quantity, 0),
    [hydratedCart],
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = products.filter((product) => {
      if (activeCategory !== 'All' && product.category !== activeCategory) {
        return false;
      }
      if (showSavedOnly && !wishlist.includes(product.id)) {
        return false;
      }
      if (query) {
        const haystack =
          `${product.name} ${product.category} ${product.material} ${product.description}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return [...list].sort((a, b) => a.featuredRank - b.featuredRank);
  }, [products, activeCategory, searchQuery, sortBy, showSavedOnly, wishlist]);

  const handleOpenProduct = (product: Product) => {
    setSelectedProduct(product);
    trackMetaViewContent(product, currency, settings.rates);
  };

  const handleAddToCart = (productId: string, variantId?: string, quantity = 1) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const resolvedVariantId = variantId ?? product.variants[0].id;

    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.productId === productId && item.variantId === resolvedVariantId,
      );
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: Math.min(20, updated[existingIndex].quantity + quantity),
        };
        return updated;
      }
      return [...prev, { productId, variantId: resolvedVariantId, quantity }];
    });

    trackMetaAddToCart(product, quantity, currency, settings.rates);

    setRecentlyAddedId(productId);
    window.setTimeout(() => {
      setRecentlyAddedId((current) => (current === productId ? null : current));
    }, 1400);
  };

  const handleUpdateQuantity = (productId: string, variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId === productId && item.variantId === variantId) {
            return { ...item, quantity: item.quantity + delta };
          }
          return item;
        })
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemoveItem = (productId: string, variantId: string) => {
    setCart((prev) =>
      prev.filter((item) => !(item.productId === productId && item.variantId === variantId)),
    );
  };

  const handleToggleWishlist = (productId: string) => {
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  };

  const persistConfigToServer = async (
    nextSettings: StoreSettings,
    nextProducts: Product[],
    nextCurrency: CurrencyCode,
  ) => {
    const token = await getFirebaseIdToken();
    if (!token) return;
    const res = await fetch('/api/storefront-config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        settings: nextSettings,
        catalogCurrency: nextCurrency,
        products: nextProducts.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          description: p.description,
          price: p.price,
          availability: p.availability,
          image: p.image,
        })),
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Failed to save store configuration on server.');
    }
  };

  const handleUpdateSettings = async (nextSettings: StoreSettings) => {
    setSettings(nextSettings);
    await persistConfigToServer(nextSettings, products, currency);
  };

  const handleOrderConfirmed = (order: ConfirmedOrder) => {
    setOrders((prev) => [order, ...prev]);
    setCart([]);
    trackMetaPurchase(order, currency, settings.rates);
  };

  // Merchant handlers
  const handleSaveProduct = (savedProduct: Product) => {
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === savedProduct.id);
      const next = exists
        ? prev.map((p) => (p.id === savedProduct.id ? savedProduct : p))
        : [savedProduct, ...prev];
      void persistConfigToServer(settings, next, currency).catch(() => {});
      return next;
    });
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== productId);
      void persistConfigToServer(settings, next, currency).catch(() => {});
      return next;
    });
    setCart((prev) => prev.filter((item) => item.productId !== productId));
    setWishlist((prev) => prev.filter((id) => id !== productId));
  };

  const handleUpdateOrderStatus = (orderNumber: string, status: OrderStatus) => {
    setOrders((prev) =>
      prev.map((order) => (order.orderNumber === orderNumber ? { ...order, status } : order)),
    );
  };

  const handleResetCatalogDefaults = () => {
    setProducts(DEFAULT_PRODUCTS);
    void persistConfigToServer(settings, DEFAULT_PRODUCTS, currency).catch(() => {});
  };

  const jumpToCategory = (category: Category) => {
    setActiveCategory(category);
    setShowSavedOnly(false);
    const el = document.getElementById('collection');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  if (viewMode === 'merchant') {
    if (adminStatus !== 'authorized') {
      return (
        <MerchantAuthGate
          isChecking={adminStatus === 'checking'}
          isSigningIn={adminSigningIn}
          error={adminError}
          onSignIn={handleAdminSignIn}
          onBackToStorefront={() => setViewMode('storefront')}
        />
      );
    }

    return (
      <MerchantDashboard
        products={products}
        orders={orders}
        currency={currency}
        settings={settings}
        onCurrencyChange={(nextCurr) => {
          setCurrency(nextCurr);
          void persistConfigToServer(settings, products, nextCurr).catch(() => {});
        }}
        onUpdateSettings={handleUpdateSettings}
        onSaveProduct={handleSaveProduct}
        onDeleteProduct={handleDeleteProduct}
        onUpdateOrderStatus={handleUpdateOrderStatus}
        onResetCatalogDefaults={handleResetCatalogDefaults}
        onSwitchToStorefront={() => setViewMode('storefront')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#18181B]">
      {/* Slim Dismissible Promotional Banner (<= 36px, non-sticky) */}
      {bannerVisible && (
        <div className="border-b border-[#E5E3DC] bg-[#1A3C34] px-4 py-2 text-xs text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <span className="w-6 shrink-0" aria-hidden="true" />
            <p className="truncate text-center font-medium">
              Complimentary express shipping over{' '}
              {formatPrice(settings.freeShippingThresholdUsd, currency, settings.rates)} · Use code{' '}
              <span className="font-mono underline decoration-white/40 underline-offset-2">
                {settings.promoCode}
              </span>{' '}
              at checkout
            </p>
            <button
              type="button"
              onClick={() => setBannerVisible(false)}
              aria-label="Dismiss announcement"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-[#E5E3DC] bg-[#FAFAF8]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6 lg:px-10">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            className="font-[var(--font-display)] text-2xl font-semibold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
          >
            H.I.A Shopbd.com
          </a>

          {/* Zone 2: 4 concise single-line catalog links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-sm font-medium text-[#52525B] md:flex"
          >
            <button
              type="button"
              onClick={() => jumpToCategory('Kitchen Item')}
              className="hover:text-[#18181B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Kitchen Item
            </button>
            <button
              type="button"
              onClick={() => jumpToCategory('Dress')}
              className="hover:text-[#18181B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Dress
            </button>
            <button
              type="button"
              onClick={() => jumpToCategory('Electronics Product')}
              className="hover:text-[#18181B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Electronics Product
            </button>
            <button
              type="button"
              onClick={() => jumpToCategory('Others')}
              className="hover:text-[#18181B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Others
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsBagOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1A3C34] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A3C34]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">Bag ({totalBagCount})</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Section 1: Storefront Hero Showcase */}
        <section className="mx-auto max-w-7xl px-6 pt-10 pb-14 lg:px-10 lg:pt-14 lg:pb-20">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-5">
              <p className="text-xs font-medium text-[#71717A]">
                H.I.A Shopbd.com · Kitchen, Dress, Electronics &amp; Everyday Goods
              </p>

              <h1 className="mt-4 font-[var(--font-display)] text-[clamp(2.5rem,4.4vw,4rem)] font-medium leading-[1.06] tracking-tight text-balance text-[#18181B]">
                Curated essentials for your kitchen, wardrobe, and tech.
              </h1>

              <p className="mt-5 max-w-md text-base leading-relaxed text-[#52525B]">
                Shop quality cookware, breathable linen &amp; cotton apparel, wireless electronics,
                and everyday home essentials with Cash on Delivery and fast nationwide dispatch.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => jumpToCategory('All')}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#1A3C34] px-6 text-sm font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0"
                >
                  <span>Explore Collection</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#craft"
                  className="inline-flex h-11 items-center rounded-lg border border-[#E5E3DC] bg-white px-5 text-sm font-medium text-[#18181B] transition-colors hover:bg-[#F2F1ED] whitespace-nowrap shrink-0"
                >
                  Our Craft
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="grid h-full grid-cols-1 gap-4 sm:grid-cols-2">
                {heroCatalogTiles.map((tile) => {
                  const itemCount = products.filter((p) => p.category === tile.category).length;
                  const imgFailed = Boolean(failedCatalogImages[tile.category]);

                  return (
                    <button
                      key={tile.category}
                      type="button"
                      onClick={() => jumpToCategory(tile.category)}
                      className="group relative flex min-h-[190px] flex-col justify-end overflow-hidden rounded-2xl border border-[#E5E3DC] bg-[#EFECE6] text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A3C34] sm:min-h-[215px]"
                    >
                      {!imgFailed ? (
                        <img
                          src={tile.image}
                          alt={tile.alt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedCatalogImages((prev) => ({ ...prev, [tile.category]: true }))
                          }
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-br from-[#EFECE6] to-[#DFD9CC]" />
                      )}

                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                      />

                      <div className="relative z-10 flex items-end justify-between gap-3 p-4 sm:p-5">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-white/80 tabular-nums">
                            {itemCount} {itemCount === 1 ? 'Item' : 'Items'} · {tile.subtitle}
                          </p>
                          <h2 className="mt-1 font-[var(--font-display)] text-xl font-semibold tracking-tight text-white sm:text-2xl">
                            {tile.category}
                          </h2>
                        </div>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-xs transition-colors group-hover:bg-[#1A3C34]">
                          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Featured Collection Catalog */}
        <section
          id="collection"
          className="border-t border-[#E5E3DC] bg-[#F5F4F0]/60 py-14 lg:py-20"
        >
          <div className="mx-auto max-w-7xl px-6 lg:px-10">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-medium text-[#71717A]">
                  Curated Catalog · {products.length} Editions
                </p>
                <h2 className="mt-1.5 font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B] md:text-4xl">
                  Featured Collection
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowSavedOnly((prev) => !prev)}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showSavedOnly
                      ? 'border-[#1A3C34] bg-[#1A3C34] text-white'
                      : 'border-[#E5E3DC] bg-white text-[#18181B] hover:bg-[#F2F1ED]'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${showSavedOnly ? 'fill-current' : ''}`} />
                  <span className="tabular-nums">Saved ({wishlist.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsOrdersOpen(true)}
                  className="inline-flex h-10 items-center rounded-lg border border-[#E5E3DC] bg-white px-3.5 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F2F1ED] whitespace-nowrap shrink-0"
                >
                  Orders ({orders.length})
                </button>
              </div>
            </div>

            {/* Filter Toolbar: Categories + Search + Sort + Currency */}
            <div className="mt-8 flex flex-col gap-4 border-b border-[#E5E3DC] pb-6 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Product categories"
                className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#EAE8E1] p-1"
              >
                {CATEGORIES.map((category) => {
                  const isActive = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveCategory(category)}
                      className={`h-9 rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-white text-[#18181B] shadow-xs'
                          : 'text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1 sm:w-60">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search objects or materials..."
                    aria-label="Search products"
                    className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white pr-3 pl-9 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Sort products"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="h-10 rounded-lg border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                >
                  <option value="featured">Sort: Featured</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>

                <select
                  aria-label="Select currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="h-10 rounded-lg border border-[#E5E3DC] bg-white px-3 text-xs font-medium text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                >
                  {Object.values(CURRENCIES).map((curr) => (
                    <option key={curr.code} value={curr.code}>
                      {curr.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Product Grid */}
            {filteredProducts.length === 0 ? (
              <div className="mt-12 rounded-2xl border border-[#E5E3DC] bg-white px-6 py-16 text-center">
                <p className="text-base font-medium text-[#18181B]">
                  No objects match your current filter
                </p>
                <p className="mt-1.5 text-sm text-[#71717A]">
                  Reset your search or category selection to view the full studio collection.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('All');
                    setSearchQuery('');
                    setShowSavedOnly(false);
                  }}
                  className="mt-5 h-10 rounded-lg bg-[#1A3C34] px-5 text-xs font-medium text-white transition-colors hover:bg-[#132C26]"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => {
                  const isSaved = wishlist.includes(product.id);
                  const isAdded = recentlyAddedId === product.id;

                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col justify-between rounded-xl border border-[#E5E3DC] bg-white p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <div>
                        <div className="relative overflow-hidden rounded-lg bg-[#EFECE6]">
                          <button
                            type="button"
                            onClick={() => handleOpenProduct(product)}
                            aria-label={`View details for ${product.name}`}
                            className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#1A3C34]"
                          >
                            <ProductVisual product={product} className="aspect-[4/3] w-full" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleWishlist(product.id)}
                            aria-label={
                              isSaved
                                ? `Remove ${product.name} from saved items`
                                : `Save ${product.name}`
                            }
                            className={`absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                              isSaved
                                ? 'border-[#1A3C34] bg-[#1A3C34] text-white'
                                : 'border-[#E5E3DC] bg-white/90 text-[#52525B] hover:text-[#18181B]'
                            }`}
                          >
                            <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
                          </button>
                        </div>

                        <div className="mt-4">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                            <span className="truncate">
                              {product.category} · {product.material}
                            </span>
                            <span className="shrink-0 font-medium text-[#1A3C34]">
                              {product.availability}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenProduct(product)}
                            className="mt-1.5 block text-left text-base font-semibold text-[#18181B] hover:underline underline-offset-4"
                          >
                            {product.name}
                          </button>
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#F0EFEA] pt-4">
                        <div className="flex items-baseline gap-2">
                          <span className="text-[15px] font-semibold tabular-nums text-[#18181B]">
                            {formatPrice(product.price, currency, settings.rates)}
                          </span>
                          {product.compareAtPrice && (
                            <span className="text-xs tabular-nums text-[#71717A] line-through">
                              {formatPrice(product.compareAtPrice, currency, settings.rates)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenProduct(product)}
                            className="h-9 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#F2F1ED] whitespace-nowrap shrink-0"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddToCart(product.id)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1A3C34] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0"
                          >
                            {isAdded ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>Added</span>
                              </>
                            ) : (
                              <span>Add to Bag</span>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Section 3: Craftsmanship & Provenance */}
        <section id="craft" className="mx-auto max-w-7xl px-6 py-16 lg:px-10 lg:py-24">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-[#71717A]">Material Provenance</p>
              <h2 className="mt-2 font-[var(--font-display)] text-3xl font-semibold tracking-tight text-balance text-[#18181B] md:text-4xl">
                Built from honest raw materials that age gracefully.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#52525B]">
                Every H.I.A Shopbd.com object is produced in numbered runs alongside specialist
                stoneware kilns, brass machinists, and timber workshops. We skip synthetic veneers
                and seasonal markdown cycles in favor of lasting repairability.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 lg:col-span-7">
              <div className="rounded-xl border border-[#E5E3DC] bg-[#F2F1ED] p-6">
                <p className="font-[var(--font-display)] text-3xl font-semibold tabular-nums text-[#18181B]">
                  100%
                </p>
                <p className="mt-1 text-sm font-medium text-[#18181B]">Solid Raw Timber &amp; Brass</p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">
                  FSC-certified American walnut and unlacquered architectural brass.
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E3DC] bg-[#F2F1ED] p-6">
                <p className="font-[var(--font-display)] text-3xl font-semibold tabular-nums text-[#18181B]">
                  5 Years
                </p>
                <p className="mt-1 text-sm font-medium text-[#18181B]">Studio Repair Warranty</p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">
                  Full hardware and electrical coverage with replacement parts in stock.
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E3DC] bg-[#F2F1ED] p-6">
                <p className="font-[var(--font-display)] text-3xl font-semibold tabular-nums text-[#18181B]">
                  48 Hours
                </p>
                <p className="mt-1 text-sm font-medium text-[#18181B]">Insured Dispatch</p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">
                  Card or Cash on Delivery available with complimentary shipping over{' '}
                  {formatPrice(settings.freeShippingThresholdUsd, currency, settings.rates)}.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Section 4: Footer */}
      <footer className="border-t border-[#E5E3DC] bg-[#F2F1ED]">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 px-6 py-12 md:flex-row md:items-center lg:px-10">
          <div>
            <span className="font-[var(--font-display)] text-xl font-semibold text-[#18181B]">
              H.I.A Shopbd.com
            </span>
            <p className="mt-1 text-xs text-[#52525B]">
              Kitchen Item, Dress, Electronics Product, and Everyday Goods.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#52525B]">
            <button
              type="button"
              onClick={() => jumpToCategory('All')}
              className="hover:text-[#18181B]"
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setIsOrdersOpen(true)}
              className="hover:text-[#18181B]"
            >
              Order History
            </button>
            <button
              type="button"
              onClick={() => setIsBagOpen(true)}
              className="hover:text-[#18181B]"
            >
              Shopping Bag
            </button>
            {(() => {
              const fbUrl = normalizeFacebookPageUrl(settings.meta?.facebookPageUrl ?? '');
              if (!fbUrl) return null;
              return (
                <a
                  href={fbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#18181B]"
                >
                  {settings.meta?.pageName || 'Facebook Page'}
                </a>
              );
            })()}
            <button
              type="button"
              onClick={() => setViewMode('merchant')}
              className="text-[#71717A] hover:text-[#18181B]"
            >
              Owner Sign In
            </button>
            <span className="text-[#71717A]">
              © {new Date().getFullYear()} H.I.A Shopbd.com
            </span>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <ProductDetailModal
        product={selectedProduct}
        currency={currency}
        rates={settings.rates}
        freeShippingThresholdUsd={settings.freeShippingThresholdUsd}
        isWishlisted={selectedProduct ? wishlist.includes(selectedProduct.id) : false}
        onToggleWishlist={handleToggleWishlist}
        onAddToCart={handleAddToCart}
        onClose={() => setSelectedProduct(null)}
      />

      <CartDrawer
        isOpen={isBagOpen}
        currency={currency}
        settings={settings}
        items={hydratedCart}
        onClose={() => setIsBagOpen(false)}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onInitiateCheckout={(cartItems, totalUsd) =>
          trackMetaInitiateCheckout(cartItems, totalUsd, currency, settings.rates)
        }
        onOrderConfirmed={handleOrderConfirmed}
      />

      <OrderHistoryModal
        isOpen={isOrdersOpen}
        currency={currency}
        rates={settings.rates}
        orders={orders}
        onClose={() => setIsOrdersOpen(false)}
      />
    </div>
  );
}
