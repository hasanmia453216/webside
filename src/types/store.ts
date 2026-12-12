import type { Product, ProductVariant } from '../data/products';
import type { CurrencyCode, CurrencyRates } from '../utils/currency';

export interface CartItem {
  productId: string;
  variantId: string;
  quantity: number;
}

export interface OrderLineItem {
  productId: string;
  sku: string;
  name: string;
  variantLabel: string;
  unitPrice: number;
  quantity: number;
}

export type PaymentMethod = 'card' | 'cod';

export type OrderStatus =
  | 'Confirmed — Preparing Shipment'
  | 'Packed — Ready for Courier'
  | 'Shipped — In Transit'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned';

export type CourierProvider =
  | 'Steadfast Courier'
  | 'Pathao Courier'
  | 'RedX'
  | 'Paperfly'
  | 'Custom Courier';

export interface CourierAccountStatus {
  connected: boolean;
  provider: CourierProvider;
  merchantId: string;
  storeName: string;
  pickupPhone: string;
  hasApiKey: boolean;
  hasSecretKey: boolean;
  maskedApiKey: string;
  connectedAt: string;
}

export interface ConfirmedOrder {
  orderNumber: string;
  createdAt: string;
  status: OrderStatus;
  currency?: CurrencyCode;
  paymentMethod: PaymentMethod;
  customer: {
    fullName: string;
    phone: string;
    address: string;
    city: string;
    postalCode: string;
  };
  items: OrderLineItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  courierBooking?: {
    provider: CourierProvider;
    consignmentId: string;
    bookedAt: string;
  };
}

export interface MetaIntegrationConfig {
  pixelId: string;
  adAccountId: string;
  facebookPageUrl: string;
  pageName: string;
  pixelEnabled: boolean;
}

export interface StoreSettings {
  freeShippingThresholdUsd: number;
  standardShippingFeeUsd: number;
  rates: CurrencyRates;
  promoCode: string;
  promoDiscountPercent: number;
  meta?: MetaIntegrationConfig;
}

export interface HydratedCartItem {
  product: Product;
  variant: ProductVariant;
  quantity: number;
}
