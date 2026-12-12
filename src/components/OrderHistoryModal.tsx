import { useEffect } from 'react';
import { PackageCheck, X } from 'lucide-react';
import type { ConfirmedOrder } from '../types/store';
import { formatPrice, type CurrencyCode, type CurrencyRates } from '../utils/currency';

interface OrderHistoryModalProps {
  isOpen: boolean;
  currency: CurrencyCode;
  rates: CurrencyRates;
  orders: ConfirmedOrder[];
  onClose: () => void;
}

export function OrderHistoryModal({
  isOpen,
  currency,
  rates,
  orders,
  onClose,
}: OrderHistoryModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-history-title"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5E3DC] bg-[#FAFAF8] p-6 shadow-2xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E3DC] pb-4">
          <h2
            id="order-history-title"
            className="font-[var(--font-display)] text-2xl font-semibold text-[#18181B]"
          >
            Order History
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order history"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F2F1ED] hover:text-[#18181B]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="py-12 text-center">
            <PackageCheck className="mx-auto h-8 w-8 stroke-[1.5] text-[#71717A]" />
            <p className="mt-3 text-sm font-medium text-[#18181B]">No completed orders yet</p>
            <p className="mt-1 text-xs text-[#71717A]">
              Orders placed from your shopping bag will appear here for tracking.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {orders.map((order) => (
              <div
                key={order.orderNumber}
                className="rounded-xl border border-[#E5E3DC] bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E3DC] pb-3">
                  <div>
                    <span className="font-mono text-xs font-medium text-[#18181B]">
                      Order #{order.orderNumber}
                    </span>
                    <span className="mx-2 text-[#A1A1AA]">·</span>
                    <span className="text-xs text-[#71717A]">
                      {new Date(order.createdAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-[#1A3C34]">{order.status}</span>
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-[#52525B]">
                  {order.items.map((item) => (
                    <li
                      key={`${order.orderNumber}-${item.productId}-${item.variantLabel}`}
                      className="flex justify-between"
                    >
                      <span>
                        {item.quantity} × {item.name} ({item.variantLabel})
                      </span>
                      <span className="tabular-nums text-[#18181B]">
                        {formatPrice(
                          item.unitPrice * item.quantity,
                          order.currency ?? currency,
                          rates,
                        )}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex items-center justify-between border-t border-[#E5E3DC] pt-3 text-xs">
                  <span className="text-[#71717A]">
                    Deliver to {order.customer.fullName}, {order.customer.city} ·{' '}
                    {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Card Payment'}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-[#18181B]">
                    {formatPrice(order.total, order.currency ?? currency, rates)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
