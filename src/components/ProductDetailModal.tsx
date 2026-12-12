import { useEffect, useState } from 'react';
import { Check, Heart, Minus, Plus, ShieldCheck, Truck, X } from 'lucide-react';
import type { Product } from '../data/products';
import { formatPrice, type CurrencyCode, type CurrencyRates } from '../utils/currency';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  currency: CurrencyCode;
  rates: CurrencyRates;
  freeShippingThresholdUsd: number;
  isWishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (productId: string, variantId: string, quantity: number) => void;
  onClose: () => void;
}

export function ProductDetailModal({
  product,
  currency,
  rates,
  freeShippingThresholdUsd,
  isWishlisted,
  onToggleWishlist,
  onAddToCart,
  onClose,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    if (product) {
      setSelectedVariantId(product.variants[0]?.id ?? '');
      setQuantity(1);
      setJustAdded(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  const handleAdd = () => {
    onAddToCart(product.id, activeVariant.id, quantity);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        className="relative grid max-h-[90vh] w-full max-w-4xl grid-cols-1 overflow-y-auto rounded-2xl border border-[#E5E3DC] bg-[#FAFAF8] shadow-2xl md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E3DC] bg-[#FAFAF8] text-[#18181B] transition-colors hover:bg-[#F2F1ED] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A3C34]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left: Product Visual & Specs */}
        <div className="flex flex-col justify-between bg-[#F2F1ED] p-6 md:col-span-6 md:p-8">
          <div className="overflow-hidden rounded-xl border border-[#E5E3DC] bg-[#EFECE6]">
            <ProductVisual product={product} className="aspect-[4/3] w-full" />
          </div>

          <div className="mt-6 space-y-2.5 border-t border-[#E2DFD7] pt-5 text-xs text-[#52525B]">
            <div className="flex items-center justify-between gap-4">
              <span>Dimensions &amp; Spec</span>
              <span className="text-right font-medium text-[#18181B]">{product.dimensions}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Workshop Origin</span>
              <span className="text-right font-medium text-[#18181B]">{product.origin}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Reference SKU</span>
              <span className="font-mono text-right font-medium text-[#18181B]">{product.sku}</span>
            </div>
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="flex flex-col justify-between p-6 md:col-span-6 md:p-8">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#71717A]">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{product.material}</span>
            </div>

            <h2
              id="pdp-title"
              className="mt-2 font-[var(--font-display)] text-3xl font-semibold tracking-tight text-[#18181B]"
            >
              {product.name}
            </h2>

            <div className="mt-3 flex items-baseline gap-3">
              <span className="text-2xl font-semibold tabular-nums text-[#18181B]">
                {formatPrice(product.price, currency, rates)}
              </span>
              {product.compareAtPrice && (
                <span className="text-sm tabular-nums text-[#71717A] line-through">
                  {formatPrice(product.compareAtPrice, currency, rates)}
                </span>
              )}
              <span className="text-xs font-medium text-[#1A3C34]">{product.availability}</span>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-[#52525B]">{product.description}</p>

            {/* Finish / Variant Selector */}
            <div className="mt-6">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#52525B]">Finish</span>
                <span className="font-medium text-[#18181B]">{activeVariant.label}</span>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const selected = variant.id === activeVariant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A3C34] ${
                        selected
                          ? 'border-[#1A3C34] bg-[#1A3C34]/5 text-[#18181B]'
                          : 'border-[#E5E3DC] bg-white text-[#52525B] hover:border-[#A1A1AA]'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: variant.swatchHex }}
                      />
                      <span>{variant.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Quantity & Buy Actions */}
          <div className="mt-8 space-y-4 border-t border-[#E5E3DC] pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 items-center rounded-lg border border-[#E5E3DC] bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="flex h-full w-10 items-center justify-center text-[#52525B] hover:text-[#18181B] focus-visible:outline-2 focus-visible:outline-[#1A3C34]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-medium tabular-nums text-[#18181B]">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                  aria-label="Increase quantity"
                  className="flex h-full w-10 items-center justify-center text-[#52525B] hover:text-[#18181B] focus-visible:outline-2 focus-visible:outline-[#1A3C34]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAdd}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#1A3C34] px-5 text-sm font-medium text-white transition-colors hover:bg-[#132C26] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A3C34]"
              >
                {justAdded ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Added to Bag</span>
                  </>
                ) : (
                  <span>
                    Add to Bag — {formatPrice(product.price * quantity, currency, rates)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                aria-label={isWishlisted ? 'Remove from saved items' : 'Save item'}
                className={`flex h-11 w-11 items-center justify-center rounded-lg border transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A3C34] ${
                  isWishlisted
                    ? 'border-[#1A3C34] bg-[#1A3C34]/8 text-[#1A3C34]'
                    : 'border-[#E5E3DC] bg-white text-[#52525B] hover:border-[#A1A1AA] hover:text-[#18181B]'
                }`}
              >
                <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#52525B]">
              <span className="inline-flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5 text-[#1A3C34]" />
                Free shipping over {formatPrice(freeShippingThresholdUsd, currency, rates)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1A3C34]" />
                5-year studio warranty · COD available
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
