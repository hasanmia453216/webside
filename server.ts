import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebConfig(): FirebaseConfigFile {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseConfigFile;
    }
  } catch (err) {
    console.error('Failed to read firebase-applet-config.json:', err);
  }
  return {};
}

const firebaseConfig = loadFirebaseWebConfig();
const DEFAULT_ADMIN_EMAILS = ['rkhasan590@gmail.com'];

function getAllowedAdminEmails(): Set<string> {
  const configured = (process.env.ADMIN_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const combined = configured.length > 0 ? configured : DEFAULT_ADMIN_EMAILS;
  return new Set(combined);
}

interface VerifiedAdminRequest extends Request {
  adminEmail?: string;
}

async function requireAdminAuth(
  req: VerifiedAdminRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      return res.status(401).json({ error: 'Missing authentication token.' });
    }

    const firebaseApiKey = firebaseConfig.apiKey;
    if (!firebaseApiKey) {
      return res.status(500).json({ error: 'Auth configuration unavailable on server.' });
    }

    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );

    if (!lookupRes.ok) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const userRecord = lookupData.users?.[0];
    const email = userRecord?.email?.trim().toLowerCase();

    if (!email || !userRecord?.emailVerified) {
      return res.status(403).json({ error: 'Verified Google email required.' });
    }

    const allowedAdmins = getAllowedAdminEmails();
    if (!allowedAdmins.has(email)) {
      return res.status(403).json({
        error: 'Access restricted to authorized store administrator.',
      });
    }

    req.adminEmail = email;
    return next();
  } catch (err) {
    console.error('Admin verification error:', err);
    return res.status(500).json({ error: 'Failed to verify administrator session.' });
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface DailyOrderItem {
  orderNumber: string;
  status: string;
  totalFormatted: string;
  paymentMethod: string;
  itemCount: number;
  customerCity: string;
}

interface DailyCountsInput {
  totalOrders: number;
  deliveredCount: number;
  cancelledCount: number;
  returnedCount: number;
  pendingCount: number;
  deliveredRevenueFormatted: string;
  lostRevenueFormatted: string;
}

interface MonthlyDailyRowInput {
  date: string;
  totalOrders: number;
  delivered: number;
  cancelled: number;
  returned: number;
  pending: number;
  deliveredRevenueFormatted: string;
}

interface MonthlyTotalsInput {
  totalOrders: number;
  delivered: number;
  cancelled: number;
  returned: number;
  pending: number;
  deliveryRatePercent: number;
  deliveredRevenueFormatted: string;
  lostRevenueFormatted: string;
}

interface PersistedMetaConfig {
  pixelId: string;
  adAccountId: string;
  facebookPageUrl: string;
  pageName: string;
  pixelEnabled: boolean;
}

interface PersistedCatalogItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  price: number;
  availability: string;
  image?: string;
}

type CourierProviderName =
  | 'Steadfast Courier'
  | 'Pathao Courier'
  | 'RedX'
  | 'Paperfly'
  | 'Custom Courier';

interface PersistedCourierState {
  connected: boolean;
  provider: CourierProviderName;
  merchantId: string;
  storeName: string;
  pickupPhone: string;
  apiKey: string;
  secretKey: string;
  connectedAt: string;
}

interface PersistedStoreState {
  settings: {
    freeShippingThresholdUsd: number;
    standardShippingFeeUsd: number;
    rates: { USD: number; BDT: number; EUR: number };
    promoCode: string;
    promoDiscountPercent: number;
    meta: PersistedMetaConfig;
  };
  courier: PersistedCourierState;
  catalogCurrency: 'USD' | 'BDT' | 'EUR';
  products: PersistedCatalogItem[];
}

const STORE_STATE_PATH = path.resolve(__dirname, 'data', 'store-config.json');

const DEFAULT_STORE_STATE: PersistedStoreState = {
  settings: {
    freeShippingThresholdUsd: 250,
    standardShippingFeeUsd: 18,
    rates: { USD: 1, BDT: 120, EUR: 0.92 },
    promoCode: 'WELCOME10',
    promoDiscountPercent: 10,
    meta: {
      pixelId: '',
      adAccountId: '',
      facebookPageUrl: '',
      pageName: 'H.I.A Shopbd.com',
      pixelEnabled: false,
    },
  },
  courier: {
    connected: false,
    provider: 'Steadfast Courier',
    merchantId: '',
    storeName: 'H.I.A Shopbd.com',
    pickupPhone: '',
    apiKey: '',
    secretKey: '',
    connectedAt: '',
  },
  catalogCurrency: 'USD',
  products: [
    {
      id: 'cast-iron-dutch-oven',
      sku: 'HIA-KIT-101',
      name: 'Enameled Cast-Iron Dutch Oven',
      category: 'Kitchen Item',
      description:
        'Heavy-gauge matte charcoal cast-iron cooking pot with a heat-safe brass lid knob for even heat distribution across gas, induction, and oven baking.',
      price: 145,
      availability: 'In Stock',
      image: '/src/assets/images/product_kitchen_cookware_1797114235119.jpg',
    },
    {
      id: 'tailored-linen-midi-dress',
      sku: 'HIA-DRS-201',
      name: 'Tailored Linen Midi Dress',
      category: 'Dress',
      description:
        'Lightweight ivory and olive paneled midi dress with a structured waist belt and tailored drape designed for warm weather comfort.',
      price: 74,
      availability: 'In Stock',
      image: '/src/assets/images/product_linen_dress_1797114235196.jpg',
    },
    {
      id: 'lyra-walnut-speaker',
      sku: 'HIA-ELC-301',
      name: 'Monolith Wireless Bluetooth Speaker',
      category: 'Electronics Product',
      description:
        'Acoustic-damped wooden wireless speaker with bead-blasted aluminum controls, crisp stereo drivers, and 18-hour rechargeable battery.',
      price: 195,
      availability: 'In Stock',
      image: '/src/assets/images/product_walnut_speaker_1797110630229.jpg',
    },
    {
      id: 'sage-cotton-linen-panjabi',
      sku: 'HIA-DRS-204',
      name: 'Sage Cotton-Linen Mandarin Shirt',
      category: 'Dress',
      description:
        'Breathable sage-olive mandarin collar shirt crafted from soft slub cotton-linen weave with contrast collar and cuff detailing.',
      price: 42,
      availability: 'In Stock',
      image: '/src/assets/images/product_linen_shirt_1797114247081.jpg',
    },
    {
      id: 'architect-leather-tote',
      sku: 'HIA-OTH-401',
      name: 'Full-Grain Everyday Leather Tote',
      category: 'Others',
      description:
        'Structured everyday carryall bag crafted from vegetable-tanned leather with solid brass rivets and a padded 16-inch laptop sleeve.',
      price: 165,
      availability: 'Limited Run',
      image: '/src/assets/images/product_leather_tote_1797110630495.jpg',
    },
  ],
};

function sanitizeFacebookUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    const allowed = new Set([
      'facebook.com',
      'www.facebook.com',
      'm.facebook.com',
      'web.facebook.com',
      'fb.com',
      'www.fb.com',
    ]);
    if (u.protocol !== 'https:' || !allowed.has(u.hostname.toLowerCase())) {
      return '';
    }
    return u.toString();
  } catch {
    return '';
  }
}

function loadStoreState(): PersistedStoreState {
  try {
    if (fs.existsSync(STORE_STATE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_STATE_PATH, 'utf8')) as Partial<PersistedStoreState>;
      return {
        settings: {
          ...DEFAULT_STORE_STATE.settings,
          ...(raw.settings ?? {}),
          rates: {
            ...DEFAULT_STORE_STATE.settings.rates,
            ...(raw.settings?.rates ?? {}),
          },
          meta: {
            ...DEFAULT_STORE_STATE.settings.meta,
            ...(raw.settings?.meta ?? {}),
          },
        },
        courier: {
          ...DEFAULT_STORE_STATE.courier,
          ...(raw.courier ?? {}),
        },
        catalogCurrency: raw.catalogCurrency ?? DEFAULT_STORE_STATE.catalogCurrency,
        products:
          Array.isArray(raw.products) && raw.products.length > 0
            ? raw.products
            : DEFAULT_STORE_STATE.products,
      };
    }
  } catch (err) {
    console.error('Failed to read store-config.json:', err);
  }
  return structuredClone(DEFAULT_STORE_STATE);
}

function maskSecretValue(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

function toPublicCourierStatus(c: PersistedCourierState) {
  return {
    connected: Boolean(c.connected),
    provider: c.provider,
    merchantId: c.merchantId,
    storeName: c.storeName,
    pickupPhone: c.pickupPhone,
    hasApiKey: Boolean(c.apiKey),
    hasSecretKey: Boolean(c.secretKey),
    maskedApiKey: maskSecretValue(c.apiKey),
    connectedAt: c.connectedAt,
  };
}

function saveStoreState(next: PersistedStoreState): void {
  try {
    const dir = path.dirname(STORE_STATE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_STATE_PATH, JSON.stringify(next, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist store-config.json:', err);
  }
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Verify admin identity server-side
  app.get('/api/auth/verify-admin', requireAdminAuth, (req: VerifiedAdminRequest, res) => {
    return res.json({ authorized: true, email: req.adminEmail });
  });

  // Public storefront configuration (excludes merchant-only Ad Account ID)
  app.get('/api/storefront-config', (_req, res) => {
    const state = loadStoreState();
    return res.json({
      settings: {
        freeShippingThresholdUsd: state.settings.freeShippingThresholdUsd,
        standardShippingFeeUsd: state.settings.standardShippingFeeUsd,
        rates: state.settings.rates,
        promoCode: state.settings.promoCode,
        promoDiscountPercent: state.settings.promoDiscountPercent,
        meta: {
          pixelId: state.settings.meta.pixelId,
          facebookPageUrl: state.settings.meta.facebookPageUrl,
          pageName: state.settings.meta.pageName,
          pixelEnabled: state.settings.meta.pixelEnabled,
        },
      },
    });
  });

  // Admin full store configuration
  app.get('/api/admin/store-config', requireAdminAuth, (_req, res) => {
    const state = loadStoreState();
    return res.json({ settings: state.settings, catalogCurrency: state.catalogCurrency });
  });

  // Admin-only update for storefront & Meta configuration + catalog feed
  app.put('/api/storefront-config', requireAdminAuth, (req, res) => {
    const body = req.body as {
      settings?: Partial<PersistedStoreState['settings']>;
      catalogCurrency?: 'USD' | 'BDT' | 'EUR';
      products?: PersistedCatalogItem[];
    };

    const current = loadStoreState();
    const incomingSettings = body.settings ?? {};
    const incomingMeta = incomingSettings.meta ?? current.settings.meta;

    const cleanPixelId =
      typeof incomingMeta.pixelId === 'string' && /^\d{10,20}$/.test(incomingMeta.pixelId.trim())
        ? incomingMeta.pixelId.trim()
        : '';

    const rawAdAccount = typeof incomingMeta.adAccountId === 'string' ? incomingMeta.adAccountId.trim() : '';
    const cleanAdAccount = /^(act_)?\d{6,20}$/.test(rawAdAccount)
      ? rawAdAccount.startsWith('act_')
        ? rawAdAccount
        : `act_${rawAdAccount}`
      : '';

    const cleanPageUrl = sanitizeFacebookUrl(incomingMeta.facebookPageUrl);
    const cleanPageName =
      typeof incomingMeta.pageName === 'string' && incomingMeta.pageName.trim()
        ? incomingMeta.pageName.trim().slice(0, 80)
        : current.settings.meta.pageName;

    const nextState: PersistedStoreState = {
      settings: {
        freeShippingThresholdUsd:
          typeof incomingSettings.freeShippingThresholdUsd === 'number' &&
          incomingSettings.freeShippingThresholdUsd >= 0
            ? incomingSettings.freeShippingThresholdUsd
            : current.settings.freeShippingThresholdUsd,
        standardShippingFeeUsd:
          typeof incomingSettings.standardShippingFeeUsd === 'number' &&
          incomingSettings.standardShippingFeeUsd >= 0
            ? incomingSettings.standardShippingFeeUsd
            : current.settings.standardShippingFeeUsd,
        rates: {
          USD: 1,
          BDT:
            typeof incomingSettings.rates?.BDT === 'number' && incomingSettings.rates.BDT >= 1
              ? incomingSettings.rates.BDT
              : current.settings.rates.BDT,
          EUR:
            typeof incomingSettings.rates?.EUR === 'number' && incomingSettings.rates.EUR >= 0.1
              ? incomingSettings.rates.EUR
              : current.settings.rates.EUR,
        },
        promoCode:
          typeof incomingSettings.promoCode === 'string' && incomingSettings.promoCode.trim()
            ? incomingSettings.promoCode.trim().toUpperCase().slice(0, 24)
            : current.settings.promoCode,
        promoDiscountPercent:
          typeof incomingSettings.promoDiscountPercent === 'number'
            ? Math.min(80, Math.max(0, incomingSettings.promoDiscountPercent))
            : current.settings.promoDiscountPercent,
        meta: {
          pixelId: cleanPixelId,
          adAccountId: cleanAdAccount,
          facebookPageUrl: cleanPageUrl,
          pageName: cleanPageName,
          pixelEnabled: Boolean(incomingMeta.pixelEnabled) && Boolean(cleanPixelId),
        },
      },
      courier: current.courier,
      catalogCurrency:
        body.catalogCurrency === 'BDT' || body.catalogCurrency === 'EUR' || body.catalogCurrency === 'USD'
          ? body.catalogCurrency
          : current.catalogCurrency,
      products: Array.isArray(body.products)
        ? body.products
            .filter(
              (p) =>
                p &&
                typeof p.id === 'string' &&
                typeof p.sku === 'string' &&
                typeof p.name === 'string' &&
                typeof p.price === 'number',
            )
            .slice(0, 200)
            .map((p) => ({
              id: p.id,
              sku: p.sku,
              name: p.name,
              category: typeof p.category === 'string' ? p.category : 'Home Objects',
              description: typeof p.description === 'string' ? p.description : p.name,
              price: Math.max(1, p.price),
              availability: typeof p.availability === 'string' ? p.availability : 'In Stock',
              image: typeof p.image === 'string' ? p.image : undefined,
            }))
        : current.products,
    };

    saveStoreState(nextState);
    return res.json({ saved: true, settings: nextState.settings });
  });

  // Admin Courier Merchant Account configuration (API secrets stay server-side)
  app.get('/api/admin/courier-config', requireAdminAuth, (_req, res) => {
    const state = loadStoreState();
    return res.json({ courier: toPublicCourierStatus(state.courier) });
  });

  app.put('/api/admin/courier-config', requireAdminAuth, (req, res) => {
    const body = req.body as {
      provider?: string;
      merchantId?: string;
      storeName?: string;
      pickupPhone?: string;
      apiKey?: string;
      secretKey?: string;
    };

    const allowedProviders = new Set<CourierProviderName>([
      'Steadfast Courier',
      'Pathao Courier',
      'RedX',
      'Paperfly',
      'Custom Courier',
    ]);
    const provider = allowedProviders.has(body.provider as CourierProviderName)
      ? (body.provider as CourierProviderName)
      : null;

    if (!provider) {
      return res.status(400).json({ error: 'Select a valid courier provider.' });
    }

    const merchantId = typeof body.merchantId === 'string' ? body.merchantId.trim().slice(0, 64) : '';
    const storeName =
      typeof body.storeName === 'string' && body.storeName.trim()
        ? body.storeName.trim().slice(0, 80)
        : 'H.I.A Shopbd.com';
    const pickupPhone =
      typeof body.pickupPhone === 'string' ? body.pickupPhone.trim().slice(0, 30) : '';

    const current = loadStoreState();
    const incomingApiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const incomingSecretKey = typeof body.secretKey === 'string' ? body.secretKey.trim() : '';

    const resolvedApiKey = incomingApiKey || current.courier.apiKey;
    const resolvedSecretKey = incomingSecretKey || current.courier.secretKey;

    if (!merchantId) {
      return res.status(400).json({ error: 'Courier Merchant ID / Store ID is required.' });
    }
    if (!resolvedApiKey) {
      return res.status(400).json({ error: 'Courier API Key / Token is required to connect.' });
    }

    const nextState: PersistedStoreState = {
      ...current,
      courier: {
        connected: true,
        provider,
        merchantId,
        storeName,
        pickupPhone,
        apiKey: resolvedApiKey,
        secretKey: resolvedSecretKey,
        connectedAt: new Date().toISOString(),
      },
    };

    saveStoreState(nextState);
    return res.json({ courier: toPublicCourierStatus(nextState.courier) });
  });

  app.delete('/api/admin/courier-config', requireAdminAuth, (_req, res) => {
    const current = loadStoreState();
    const nextState: PersistedStoreState = {
      ...current,
      courier: {
        ...DEFAULT_STORE_STATE.courier,
        connected: false,
      },
    };
    saveStoreState(nextState);
    return res.json({ courier: toPublicCourierStatus(nextState.courier) });
  });

  // Live Meta Commerce Manager Scheduled Product Feed (CSV)
  app.get('/api/meta/catalog.csv', (req, res) => {
    const state = loadStoreState();
    const baseOrigin = (
      process.env.APP_URL || `${req.protocol}://${req.get('host') || 'localhost:3000'}`
    ).replace(/\/+$/, '');
    const curr = state.catalogCurrency;
    const rate = state.settings.rates[curr] ?? 1;

    const headers = [
      'id',
      'title',
      'description',
      'availability',
      'condition',
      'price',
      'link',
      'image_link',
      'brand',
      'google_product_category',
    ];

    const rows = state.products.map((product) => {
      const converted = Math.round(product.price * rate);
      const availability = product.availability === 'In Stock' ? 'in stock' : 'available for order';
      const imageLink = product.image
        ? product.image.startsWith('http')
          ? product.image
          : `${baseOrigin}${product.image}`
        : `${baseOrigin}/`;

      return [
        product.sku,
        product.name,
        product.description,
        availability,
        'new',
        `${converted} ${curr}`,
        `${baseOrigin}/?product=${encodeURIComponent(product.id)}`,
        imageLink,
        'H.I.A Shopbd.com',
        product.category,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="hia-shopbd-meta-catalog.csv"');
    return res.send([headers.join(','), ...rows].join('\n'));
  });

  // AI Product Description Generator (Admin Protected)
  app.post('/api/ai/product-description', requireAdminAuth, async (req, res) => {
    try {
      const { name, category, material, priceFormatted, tone } = req.body as {
        name?: string;
        category?: string;
        material?: string;
        priceFormatted?: string;
        tone?: 'en' | 'bn' | 'bilingual';
      };

      if (typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Enter a product name first.' });
      }

      const ai = getGeminiClient();
      const cleanName = name.trim().slice(0, 120);
      const cleanCategory =
        typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : 'Home Goods';
      const cleanMaterial =
        typeof material === 'string' && material.trim() ? material.trim().slice(0, 80) : '';
      const langInstruction =
        tone === 'bn'
          ? 'Write the main description in crisp, natural Bengali suitable for an online store in Bangladesh.'
          : tone === 'bilingual'
            ? 'Write a 2-sentence English e-commerce description followed by a short Bengali highlight line.'
            : 'Write a crisp, high-converting 2-sentence English e-commerce product description.';

      const prompt = [
        `Store Brand: H.I.A Shopbd.com`,
        `Product Name: ${cleanName}`,
        `Category: ${cleanCategory}`,
        cleanMaterial ? `Material / Key Spec: ${cleanMaterial}` : '',
        priceFormatted ? `Price: ${priceFormatted}` : '',
        langInstruction,
        `Also suggest concise material and dimension/spec labels if missing, plus a short Bengali tagline for the merchant.`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an e-commerce copywriter for H.I.A Shopbd.com. Write clear, trustworthy product descriptions without exaggerated or unverified claims.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              description: {
                type: Type.STRING,
                description: 'Ready-to-publish product description (2-3 crisp sentences).',
              },
              suggestedMaterial: {
                type: Type.STRING,
                description: 'Concise 2-4 word material/finish label.',
              },
              suggestedDimensions: {
                type: Type.STRING,
                description: 'Concise dimension or package specification line.',
              },
              bengaliTagline: {
                type: Type.STRING,
                description: 'Short 1-line summary in natural Bengali.',
              },
            },
            required: [
              'description',
              'suggestedMaterial',
              'suggestedDimensions',
              'bengaliTagline',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini returned an empty product description.' });
      }
      return res.json(JSON.parse(rawText));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate product description.';
      console.error('AI product description error:', err);
      return res.status(500).json({ error: message });
    }
  });

  // AI Daily Fulfillment & Cancellation Summary (Admin Protected)
  app.post('/api/ai/daily-summary', requireAdminAuth, async (req, res) => {
    try {
      const { date, currency, counts, orders } = req.body as {
        date?: string;
        currency?: string;
        counts?: DailyCountsInput;
        orders?: DailyOrderItem[];
      };

      if (
        typeof date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !counts ||
        typeof counts.totalOrders !== 'number'
      ) {
        return res.status(400).json({ error: 'Invalid date or counts payload.' });
      }

      const ai = getGeminiClient();

      const prompt = [
        `Analyze the merchant's daily order fulfillment metrics for date ${date} (Currency: ${currency ?? 'USD'}).`,
        `Exact daily counts: Total Orders=${counts.totalOrders}, Delivered=${counts.deliveredCount}, Cancelled=${counts.cancelledCount}, Returned=${counts.returnedCount}, Pending=${counts.pendingCount}, Delivered Revenue=${counts.deliveredRevenueFormatted}, Cancelled/Returned Value=${counts.lostRevenueFormatted}.`,
        `Orders on this date: ${JSON.stringify(Array.isArray(orders) ? orders : [])}`,
        `Provide a concise operational headline, a 2-sentence executive summary, one practical recommendation for the merchant, and a short 1-line Google Sheet note.`,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an e-commerce operations analyst assisting a boutique store merchant. Always cite the exact counts provided without inventing numbers.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Short 5-8 word summary headline for this date.',
              },
              executiveSummary: {
                type: Type.STRING,
                description: '2 concise sentences summarizing deliveries, cancellations, and returns.',
              },
              actionRecommendation: {
                type: Type.STRING,
                description: '1 practical operational recommendation based on the day metrics.',
              },
              sheetRowNote: {
                type: Type.STRING,
                description: 'Compact single-line note (under 100 chars) suitable for a Google Sheet cell.',
              },
              bengaliNote: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence summary in natural Bengali for the merchant.',
              },
            },
            required: [
              'headline',
              'executiveSummary',
              'actionRecommendation',
              'sheetRowNote',
              'bengaliNote',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini returned an empty response.' });
      }

      const parsed = JSON.parse(rawText);
      return res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate daily AI summary.';
      console.error('Daily AI summary error:', err);
      return res.status(500).json({ error: message });
    }
  });

  // AI End-of-Month Totals & Operations Report (Admin Protected)
  app.post('/api/ai/monthly-report', requireAdminAuth, async (req, res) => {
    try {
      const { month, currency, totals, dailyRows } = req.body as {
        month?: string;
        currency?: string;
        totals?: MonthlyTotalsInput;
        dailyRows?: MonthlyDailyRowInput[];
      };

      if (
        typeof month !== 'string' ||
        !/^\d{4}-\d{2}$/.test(month) ||
        !totals ||
        typeof totals.totalOrders !== 'number'
      ) {
        return res.status(400).json({ error: 'Invalid month or totals payload.' });
      }

      const ai = getGeminiClient();

      const prompt = [
        `Generate an end-of-month e-commerce fulfillment report for month ${month} (Currency: ${currency ?? 'USD'}).`,
        `Verified Monthly Totals: Total Orders=${totals.totalOrders}, Delivered=${totals.delivered}, Cancelled=${totals.cancelled}, Returned=${totals.returned}, Pending=${totals.pending}, Delivery Completion Rate=${totals.deliveryRatePercent}%, Net Delivered Revenue=${totals.deliveredRevenueFormatted}, Lost Value (Cancelled+Returned)=${totals.lostRevenueFormatted}.`,
        `Daily breakdown rows: ${JSON.stringify(Array.isArray(dailyRows) ? dailyRows : [])}`,
        `Summarize overall monthly delivery performance, cancellation and return patterns, 3 concrete insights, 3 next-month action steps, a compact Google Sheet summary cell, and a clear Bengali summary.`,
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior e-commerce operations analyst preparing a monthly board-ready fulfillment report. Never invent numbers outside the provided totals.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reportTitle: {
                type: Type.STRING,
                description: 'Formal monthly report title including month and year.',
              },
              overviewNarrative: {
                type: Type.STRING,
                description: '2-3 sentence summary of total deliveries, cancellations, returns, and revenue.',
              },
              topInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 crisp data-backed insights from the monthly ledger.',
              },
              nextMonthActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 practical steps to improve delivery rate and lower cancellations/returns.',
              },
              sheetSummaryCell: {
                type: Type.STRING,
                description: 'Single concise paragraph (under 180 chars) to store in the Monthly Report Google Sheet.',
              },
              bengaliSummary: {
                type: Type.STRING,
                description: 'Clear 2-3 sentence monthly summary in Bengali covering deliveries, cancellations, and returns.',
              },
            },
            required: [
              'reportTitle',
              'overviewNarrative',
              'topInsights',
              'nextMonthActions',
              'sheetSummaryCell',
              'bengaliSummary',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini returned an empty monthly report.' });
      }

      const parsed = JSON.parse(rawText);
      return res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate monthly AI report.';
      console.error('Monthly AI report error:', err);
      return res.status(500).json({ error: message });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
