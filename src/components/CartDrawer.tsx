import React from 'react';
import { CartItem } from '../types';
import { getProductSpecSummary } from '../lib/productSpecs';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  onUpdateQuantity?: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onCheckout: () => void;
  onAddMoreProducts?: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  onRemoveItem,
  onClearCart,
  onCheckout,
  onAddMoreProducts,
}) => {
  if (!isOpen) return null;

  const availableItems = cartItems.filter((i) => i.product.is_active !== false);
  const unavailableItems = cartItems.filter((i) => i.product.is_active === false);

  const totalMWK = availableItems.reduce(
    (acc, item) => acc + item.product.price * item.quantity,
    0
  );

  const hasUnavailable = unavailableItems.length > 0;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6">
        <div className="w-screen max-w-lg sm:max-w-xl bg-surface-container-lowest border-l border-outline-variant/60 shadow-2xl flex flex-col">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-outline-variant/30 flex justify-between items-center bg-surface-container-lowest">
            <div className="flex items-center gap-3">
              <button
                onClick={onClose}
                className="p-1.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors flex items-center gap-1 text-sm font-bold"
                title="Back to previous screen"
              >
                <span className="material-symbols-outlined text-[22px]">arrow_back</span>
                <span className="hidden sm:inline">Back</span>
              </button>
              <div className="h-5 w-px bg-outline-variant/40" />
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[24px]">shopping_bag</span>
                <h2 className="text-body-lg font-extrabold text-on-surface text-lg">Shopping Cart</h2>
                <span className="text-xs bg-primary-container/30 text-primary font-extrabold px-2.5 py-0.5 rounded-full">
                  {cartItems.reduce((acc, i) => acc + i.quantity, 0)} {cartItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* Items List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {cartItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-on-surface-variant">
                <span className="material-symbols-outlined text-6xl text-outline/50 mb-3">
                  shopping_cart_off
                </span>
                <h3 className="font-bold text-on-surface text-xl mb-1">Your cart is empty</h3>
                <p className="text-sm mb-6 max-w-xs">
                  Browse our natural wellness products to add items.
                </p>
                <button
                  onClick={() => {
                    onClose();
                    onAddMoreProducts?.();
                  }}
                  className="bg-primary text-on-primary px-8 py-3 rounded-xl font-bold text-sm hover:brightness-110 active:scale-95 transition-all shadow-md flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[20px]">add_shopping_cart</span>
                  <span>Browse Products</span>
                </button>
              </div>
            ) : (
              <>
                {/* Unavailable items warning banner */}
                {hasUnavailable && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                    <div className="font-bold mb-1 flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px]">warning</span>
                      Some items are no longer available
                    </div>
                    <p className="text-xs">
                      The following item{unavailableItems.length > 1 ? 's have' : ' has'} been removed from the catalog. Please remove {unavailableItems.length > 1 ? 'them' : 'it'} from your cart before checking out.
                    </p>
                  </div>
                )}

                {/* Unavailable items */}
                {unavailableItems.map((item) => (
                  <div
                    key={item.product.id}
                    className="flex gap-4 p-4 bg-red-50 rounded-2xl border border-red-200 relative opacity-70"
                  >
                    <div className="w-24 h-24 rounded-xl bg-white border border-red-100 flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-red-300 text-4xl">hide_image</span>
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <h4 className="font-bold text-red-800 text-base truncate">{item.product.name}</h4>
                        <p className="text-xs text-red-600 font-medium mt-1">This item is no longer available</p>
                      </div>
                      <button
                        onClick={() => onRemoveItem(item.product.id)}
                        className="text-xs text-red-600 font-bold hover:underline flex items-center gap-1 self-start mt-2"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete</span>
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}

                {/* Available items */}
                {availableItems.map((item) => (
                  <div
                    key={item.product.id}
                    className="flex gap-4 p-4 bg-surface-container-low rounded-2xl border border-outline-variant/30 relative group shadow-sm hover:shadow-md transition-shadow"
                  >
                    <img
                      src={item.product.image}
                      alt={item.product.name}
                      loading="lazy"
                      className="w-24 h-24 object-contain rounded-xl bg-white p-2 border border-outline-variant/20 shrink-0"
                    />
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-on-surface text-base truncate pr-2">
                            {item.product.name}
                          </h4>
                          <button
                            onClick={() => onRemoveItem(item.product.id)}
                            className="text-error hover:bg-red-50 p-1 rounded-lg transition-colors shrink-0"
                            title="Remove item"
                          >
                            <span className="material-symbols-outlined text-[20px]">delete</span>
                          </button>
                        </div>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          {getProductSpecSummary(item.product, 2).join(' | ')}
                        </p>
                      </div>

                      <div className="flex items-center justify-between mt-3 pt-2 border-t border-outline-variant/20">
                        <span className="text-xs font-bold text-on-surface-variant">Unit Price:</span>
                        <span className="text-base font-black text-primary">
                          MWK {(item.product.price * item.quantity).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Add Another Product Button */}
                <button
                  onClick={() => {
                    onClose();
                    onAddMoreProducts?.();
                  }}
                  className="w-full border-2 border-dashed border-primary/40 hover:border-primary text-primary py-3.5 rounded-2xl font-bold text-sm hover:bg-primary/5 transition-all flex items-center justify-center gap-2 mt-2"
                >
                  <span className="material-symbols-outlined text-[20px]">add_shopping_cart</span>
                  <span>Add Another Product</span>
                </button>
              </>
            )}
          </div>

          {/* Footer */}
          {cartItems.length > 0 && (
            <div className="p-4 sm:p-6 border-t border-outline-variant/30 bg-surface-container-lowest space-y-4">
              <div className="flex justify-between items-baseline bg-surface-container-low p-4 rounded-2xl border border-outline-variant/30">
                <span className="text-xs font-extrabold text-on-surface-variant uppercase tracking-wider">
                  Total Amount
                </span>
                <span className="text-price-display font-price-display text-primary text-3xl font-black">
                  MWK {totalMWK.toLocaleString()}
                </span>
              </div>

              {hasUnavailable && (
                <p className="text-xs text-red-600 text-center font-semibold">
                  Remove unavailable items before checking out.
                </p>
              )}

              <button
                onClick={onCheckout}
                disabled={hasUnavailable || availableItems.length === 0}
                className="w-full bg-primary text-on-primary py-4 rounded-2xl font-bold text-base hover:brightness-110 active:scale-98 transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
              >
                <span>Proceed to Checkout</span>
                <span className="material-symbols-outlined text-[22px]">arrow_forward</span>
              </button>

              <div className="flex justify-center items-center gap-3 pt-1">
                <img src="/airtel.jpg" alt="Airtel" className="h-5 object-contain" />
                <span className="text-outline-variant text-xs">•</span>
                <img src="/tnm.jpg" alt="Mpamba" className="h-5 object-contain" />
                <span className="text-outline-variant text-xs">•</span>
                <span className="text-[11px] text-on-surface-variant font-medium">Instant Mobile Payment</span>
              </div>

              <div className="text-center pt-1">
                <button
                  onClick={onClearCart}
                  className="text-xs text-on-surface-variant hover:text-error hover:underline font-bold"
                >
                  Clear Entire Cart
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
