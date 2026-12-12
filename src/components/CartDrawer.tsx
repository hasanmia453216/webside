import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  ConfirmedOrder,
  HydratedCartItem,
  PaymentMethod,
  StoreSettings,
} from '../types/store';
import { formatPrice, type CurrencyCode } from '../utils/currency';
import { ProductVisual } from './ProductVisual';

type DrawerStep = 'bag' | 'checkout' | 'confirmation';

interface CartDrawerProps {
  isOpen: boolean;
  currency: CurrencyCode;
  settings: StoreSettings;
  items: HydratedCartItem[];
  onClose: () => void;
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onInitiateCheckout?: (items: HydratedCartItem[], totalUsd: number) => void;
  onOrderConfirmed: (order: ConfirmedOrder) => void;
}

export function CartDrawer({
  isOpen,
  currency,
  settings,
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onInitiateCheckout,
  onOrderConfirmed,
}: CartDrawerProps) {
  const [step, setStep] = useState<DrawerStep>('bag');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && items.length > 0 && step === 'confirmation') {
      setStep('bag');
      setConfirmedOrder(null);
    }
  }, [isOpen, items.length, step]);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const discount =
    appliedPromo === settings.promoCode
      ? Math.round(subtotal * (settings.promoDiscountPercent / 100))
      : 0;
  const discountedSubtotal = Math.max(0, subtotal - discount);
  const shipping =
    items.length === 0 || discountedSubtotal >= settings.freeShippingThresholdUsd
      ? 0
      : settings.standardShippingFeeUsd;
  const total = discountedSubtotal + shipping;
  const remainingForFreeShipping = Math.max(
    0,
    settings.freeShippingThresholdUsd - discountedSubtotal,
  );
  const shippingProgress =
    settings.freeShippingThresholdUsd > 0
      ? Math.min(100, (discountedSubtotal / settings.freeShippingThresholdUsd) * 100)
      : 100;

  const handleApplyPromo = (e: FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    if (code === settings.promoCode.toUpperCase()) {
      setAppliedPromo(settings.promoCode.toUpperCase());
      setPromoError('');
    } else {
      setPromoError(
        `Invalid code. Try ${settings.promoCode} for ${settings.promoDiscountPercent}% off.`,
      );
    }
  };

  const handleCheckoutSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim() || !address.trim() || !city.trim() || !postalCode.trim()) {
      setFormError('Please complete all delivery fields before placing your order.');
      return;
    }

    const orderNumber = `HIA-${Math.floor(1000 + Math.random() * 9000)}`;
    const newOrder: ConfirmedOrder = {
      orderNumber,
      createdAt: new Date().toISOString(),
      status: 'Confirmed — Preparing Shipment',
      currency,
      paymentMethod,
      customer: {
        fullName: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        postalCode: postalCode.trim(),
      },
      items: items.map((item) => ({
        productId: item.product.id,
        sku: item.product.sku,
        name: item.product.name,
        variantLabel: item.variant.label,
        unitPrice: item.product.price,
        quantity: item.quantity,
      })),
      subtotal,
      discount,
      shipping,
      total,
    };

    setFormError('');
    setConfirmedOrder(newOrder);
    onOrderConfirmed(newOrder);
    setStep('confirmation');
  };

  const handleCloseDrawer = () => {
    if (step === 'confirmation') {
      setStep('bag');
      setConfirmedOrder(null);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onClick={handleCloseDrawer}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-[#E5E3DC] bg-[#FAFAF8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#E5E3DC] px-6 py-4">
          <div className="flex items-center gap-3">
            {step === 'checkout' && (
              <button
                type="button"
                onClick={() => setStep('bag')}
                aria-label="Back to bag"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E3DC] bg-white text-[#18181B] hover:bg-[#F2F1ED]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <h2 className="font-[var(--font-display)] text-2xl font-semibold text-[#18181B]">
              {step === 'bag' && 'Shopping Bag'}
              {step === 'checkout' && 'Checkout'}
              {step === 'confirmation' && 'Order Receipt'}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleCloseDrawer}
            aria-label="Close bag"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#52525B] transition-colors hover:bg-[#F2F1ED] hover:text-[#18181B]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step 1: Bag */}
        {step === 'bag' && (
          <>
            {items.length > 0 && (
              <div className="border-b border-[#E5E3DC] bg-[#F2F1ED] px-6 py-3">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5 text-[#1A3C34]" />
                    {remainingForFreeShipping === 0
                      ? 'Complimentary express shipping unlocked'
                      : `Add ${formatPrice(remainingForFreeShipping, currency, settings.rates)} more for free shipping`}
                  </span>
                  <span className="font-medium tabular-nums text-[#18181B]">
                    {Math.round(shippingProgress)}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2DFD7]">
                  <div
                    className="h-full bg-[#1A3C34] transition-all duration-300"
                    style={{ width: `${shippingProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E5E3DC] bg-[#F2F1ED] text-[#52525B]">
                    <ShoppingBag className="h-6 w-6 stroke-[1.5]" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-[#18181B]">Your bag is empty</h3>
                  <p className="mt-1.5 max-w-xs text-sm text-[#71717A]">
                    Select lighting, tabletop stoneware, or studio objects from the collection to begin.
                  </p>
                  <button
                    type="button"
                    onClick={handleCloseDrawer}
                    className="mt-6 rounded-lg bg-[#1A3C34] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#132C26]"
                  >
                    Browse Collection
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-[#E5E3DC]">
                  {items.map((item) => (
                    <li
                      key={`${item.product.id}-${item.variant.id}`}
                      className="flex gap-4 py-4 first:pt-0"
                    >
                      <div className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-[#E5E3DC] bg-[#EFECE6]">
                        <ProductVisual product={item.product} className="h-full w-full" />
                      </div>
                      <div className="flex flex-1 flex-col justify-between">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-[#18181B]">
                              {item.product.name}
                            </h3>
                            <p className="mt-0.5 text-xs text-[#71717A]">{item.variant.label}</p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-[#18181B]">
                            {formatPrice(item.product.price * item.quantity, currency, settings.rates)}
                          </span>
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          <div className="flex h-8 items-center rounded-md border border-[#E5E3DC] bg-white">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateQuantity(item.product.id, item.variant.id, -1)
                              }
                              aria-label={`Decrease ${item.product.name} quantity`}
                              className="flex h-full w-8 items-center justify-center text-[#52525B] hover:text-[#18181B]"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-medium tabular-nums text-[#18181B]">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateQuantity(item.product.id, item.variant.id, 1)
                              }
                              aria-label={`Increase ${item.product.name} quantity`}
                              className="flex h-full w-8 items-center justify-center text-[#52525B] hover:text-[#18181B]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.product.id, item.variant.id)}
                            aria-label={`Remove ${item.product.name}`}
                            className="inline-flex items-center gap-1 text-xs text-[#71717A] transition-colors hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {items.length > 0 && (
              <div className="border-t border-[#E5E3DC] bg-white px-6 py-5">
                <form onSubmit={handleApplyPromo} className="flex gap-2">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder={`Promo code (e.g. ${settings.promoCode})`}
                    aria-label="Promo code"
                    className="h-10 flex-1 rounded-lg border border-[#E5E3DC] bg-[#FAFAF8] px-3 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#1A3C34] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-lg border border-[#E5E3DC] bg-[#F2F1ED] px-4 text-xs font-medium text-[#18181B] transition-colors hover:bg-[#E7E4DC] whitespace-nowrap shrink-0"
                  >
                    Apply
                  </button>
                </form>
                {promoError && <p className="mt-1.5 text-xs text-[#B91C1C]">{promoError}</p>}
                {appliedPromo && (
                  <p className="mt-1.5 text-xs font-medium text-[#1A3C34]">
                    Code {appliedPromo} applied — {settings.promoDiscountPercent}% studio discount
                  </p>
                )}

                <div className="mt-4 space-y-2 border-t border-[#E5E3DC] pt-4 text-sm">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Subtotal</span>
                    <span className="tabular-nums text-[#18181B]">
                      {formatPrice(subtotal, currency, settings.rates)}
                    </span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-[#1A3C34]">
                      <span>Discount ({settings.promoDiscountPercent}%)</span>
                      <span className="tabular-nums">
                        -{formatPrice(discount, currency, settings.rates)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#52525B]">
                    <span>Express Shipping</span>
                    <span className="tabular-nums text-[#18181B]">
                      {shipping === 0
                        ? 'Complimentary'
                        : formatPrice(shipping, currency, settings.rates)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E5E3DC] pt-2.5 text-base font-semibold text-[#18181B]">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {formatPrice(total, currency, settings.rates)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onInitiateCheckout?.(items, total);
                    setStep('checkout');
                  }}
                  className="mt-4 h-11 w-full rounded-lg bg-[#1A3C34] text-sm font-medium text-white transition-colors hover:bg-[#132C26]"
                >
                  Proceed to Checkout — {formatPrice(total, currency, settings.rates)}
                </button>
              </div>
            )}
          </>
        )}

        {/* Step 2: Checkout Form */}
        {step === 'checkout' && (
          <form onSubmit={handleCheckoutSubmit} className="flex flex-1 flex-col overflow-y-auto">
            <div className="flex-1 space-y-6 px-6 py-5">
              {/* Payment Method */}
              <div>
                <span className="text-xs font-semibold tracking-wide text-[#52525B]">
                  Payment Method
                </span>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      paymentMethod === 'card'
                        ? 'border-[#1A3C34] bg-[#1A3C34]/8 text-[#18181B]'
                        : 'border-[#E5E3DC] bg-white text-[#52525B] hover:border-[#A1A1AA]'
                    }`}
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>Card Payment</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cod')}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      paymentMethod === 'cod'
                        ? 'border-[#1A3C34] bg-[#1A3C34]/8 text-[#18181B]'
                        : 'border-[#E5E3DC] bg-white text-[#52525B] hover:border-[#A1A1AA]'
                    }`}
                  >
                    <Truck className="h-4 w-4" />
                    <span>Cash on Delivery</span>
                  </button>
                </div>
                {paymentMethod === 'cod' && (
                  <p className="mt-2 rounded-lg bg-[#F2F1ED] px-3 py-2 text-xs text-[#52525B]">
                    Pay{' '}
                    <span className="font-semibold tabular-nums text-[#18181B]">
                      {formatPrice(total, currency, settings.rates)}
                    </span>{' '}
                    in cash or mobile tap upon courier arrival.
                  </p>
                )}
              </div>

              {/* Delivery Verification Details */}
              <div className="space-y-3.5">
                <span className="block text-xs font-semibold tracking-wide text-[#52525B]">
                  Delivery Details
                </span>

                <div>
                  <label htmlFor="checkout-name" className="mb-1 block text-xs text-[#52525B]">
                    Full Name
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aria Rahman"
                    className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="checkout-phone" className="mb-1 block text-xs text-[#52525B]">
                    Phone Number
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 234-8910"
                    className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="checkout-address" className="mb-1 block text-xs text-[#52525B]">
                    Street Address
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="420 Mercer Street, Apt 4B"
                    className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="checkout-city" className="mb-1 block text-xs text-[#52525B]">
                      City
                    </label>
                    <input
                      id="checkout-city"
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="New York"
                      className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="checkout-postal" className="mb-1 block text-xs text-[#52525B]">
                      Postal Code
                    </label>
                    <input
                      id="checkout-postal"
                      type="text"
                      required
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="10013"
                      className="h-10 w-full rounded-lg border border-[#E5E3DC] bg-white px-3 text-sm text-[#18181B] focus:border-[#1A3C34] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <p className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                  {formError}
                </p>
              )}
            </div>

            <div className="border-t border-[#E5E3DC] bg-white px-6 py-5">
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-[#52525B]">
                  Order Total ({items.reduce((acc, i) => acc + i.quantity, 0)} items)
                </span>
                <span className="text-base font-semibold tabular-nums text-[#18181B]">
                  {formatPrice(total, currency, settings.rates)}
                </span>
              </div>
              <button
                type="submit"
                className="h-11 w-full rounded-lg bg-[#1A3C34] text-sm font-medium text-white transition-colors hover:bg-[#132C26]"
              >
                {paymentMethod === 'cod'
                  ? `Confirm COD Order — ${formatPrice(total, currency, settings.rates)}`
                  : `Place Order — ${formatPrice(total, currency, settings.rates)}`}
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Confirmation Receipt */}
        {step === 'confirmation' && confirmedOrder && (
          <div className="flex flex-1 flex-col justify-between overflow-y-auto px-6 py-6">
            <div>
              <div className="flex items-start gap-3 rounded-xl border border-[#1A3C34]/20 bg-[#1A3C34]/5 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1A3C34]" />
                <div>
                  <p className="font-mono text-xs font-medium text-[#1A3C34]">
                    Order #{confirmedOrder.orderNumber} {confirmedOrder.status}
                  </p>
                  <p className="mt-1 text-xs text-[#52525B]">
                    Your receipt has been saved to your Order History for easy tracking.
                  </p>
                </div>
              </div>

              <div className="mt-6 space-y-4">
                <div>
                  <h3 className="text-xs font-semibold tracking-wide text-[#52525B]">
                    Shipping Destination
                  </h3>
                  <p className="mt-1.5 text-sm font-medium text-[#18181B]">
                    {confirmedOrder.customer.fullName}
                  </p>
                  <p className="text-xs text-[#52525B]">
                    {confirmedOrder.customer.address}, {confirmedOrder.customer.city}{' '}
                    {confirmedOrder.customer.postalCode}
                  </p>
                  <p className="text-xs text-[#52525B]">{confirmedOrder.customer.phone}</p>
                </div>

                <div className="border-t border-[#E5E3DC] pt-4">
                  <h3 className="text-xs font-semibold tracking-wide text-[#52525B]">
                    Items Summary
                  </h3>
                  <ul className="mt-2.5 space-y-2">
                    {confirmedOrder.items.map((item) => (
                      <li
                        key={`${item.productId}-${item.variantLabel}`}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="text-[#18181B]">
                          {item.quantity} × {item.name}{' '}
                          <span className="text-[#71717A]">({item.variantLabel})</span>
                        </span>
                        <span className="font-medium tabular-nums text-[#18181B]">
                          {formatPrice(
                            item.unitPrice * item.quantity,
                            confirmedOrder.currency ?? currency,
                            settings.rates,
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5 border-t border-[#E5E3DC] pt-4 text-xs">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Payment Method</span>
                    <span className="font-medium text-[#18181B]">
                      {confirmedOrder.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Card Payment'}
                    </span>
                  </div>
                  {confirmedOrder.discount > 0 && (
                    <div className="flex justify-between text-[#1A3C34]">
                      <span>Discount</span>
                      <span className="tabular-nums">
                        -
                        {formatPrice(
                          confirmedOrder.discount,
                          confirmedOrder.currency ?? currency,
                          settings.rates,
                        )}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#52525B]">
                    <span>Shipping</span>
                    <span className="tabular-nums text-[#18181B]">
                      {confirmedOrder.shipping === 0
                        ? 'Complimentary'
                        : formatPrice(
                            confirmedOrder.shipping,
                            confirmedOrder.currency ?? currency,
                            settings.rates,
                          )}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E5E3DC] pt-2 text-sm font-semibold text-[#18181B]">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {formatPrice(
                        confirmedOrder.total,
                        confirmedOrder.currency ?? currency,
                        settings.rates,
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCloseDrawer}
              className="mt-8 h-11 w-full rounded-lg bg-[#1A3C34] text-sm font-medium text-white transition-colors hover:bg-[#132C26]"
            >
              Continue Shopping
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
