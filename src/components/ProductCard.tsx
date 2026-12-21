import React from 'react';
import { Product } from '../types';
import { WhatsAppIcon } from './WhatsAppIcon';
import { getProductSpecSummary } from '../lib/productSpecs';
import { useStoreSettings } from '../lib/storeSettings';

interface ProductCardProps {
  product: Product;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  imageHeight?: string;
}

export function whatsappLink(whatsapp: string, message: string): string | null {
  const digits = whatsapp.replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;
}

export const StockLabel: React.FC<{ quantity: number }> = ({ quantity }) => {
  if (quantity <= 0) return <span className="text-[11px] font-bold text-error">Out of Stock</span>;
  if (quantity <= 3) return <span className="text-[11px] font-bold text-amber-700">Only {quantity} left</span>;
  return <span className="text-[11px] font-bold text-emerald-700">In Stock</span>;
};

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelectProduct, onAddToCart, imageHeight = 'h-56' }) => {
  const { settings } = useStoreSettings();
  const quantity = Number(product.stockQuantity ?? 0);
  const isOut = quantity <= 0;
  const waLink = whatsappLink(
    settings.whatsapp,
    `Hello ${settings.businessName}, I'm interested in ${product.name} (${product.formattedPrice}). Is it available?`
  );

  return (
    <article className="group bg-surface-container-lowest rounded-2xl border border-outline-variant/50 overflow-hidden hover:shadow-lg transition-all duration-300 flex flex-col">
      <button
        type="button"
        onClick={() => onSelectProduct(product)}
        className={`relative ${imageHeight} overflow-hidden bg-white`}
        aria-label={`View ${product.name}`}
      >
        <img
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          alt={product.name}
          src={product.image}
          loading="lazy"
        />
        {product.badge && (
          <span className="absolute top-3 left-3 bg-secondary text-on-secondary text-[11px] font-black px-2.5 py-1 rounded-full shadow-sm">
            {product.badge}
          </span>
        )}
      </button>

      <div className="p-4 flex flex-col flex-1">
        {product.category && product.category !== 'Uncategorized' && (
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary mb-1">{product.category}</span>
        )}
        <h3 className="font-bold text-on-background leading-snug mb-1">
          <button type="button" onClick={() => onSelectProduct(product)} className="text-left hover:text-primary transition-colors">
            {product.name}
          </button>
        </h3>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {getProductSpecSummary(product, 2).map((summary) => (
            <span key={summary} className="text-[11px] bg-surface-container px-2 py-0.5 rounded text-on-surface-variant font-medium">
              {summary}
            </span>
          ))}
        </div>

        <div className="mt-auto">
          <p className="text-xl text-primary font-bold">{product.formattedPrice}</p>
          <div className="mb-3"><StockLabel quantity={quantity} /></div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onAddToCart(product)}
              disabled={isOut}
              className="w-full bg-primary text-on-primary py-2.5 rounded-lg font-bold hover:brightness-110 transition-all active:scale-95 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isOut ? 'Out of Stock' : 'Add to Cart'}
            </button>
            <div className={`grid gap-2 ${waLink ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={() => onSelectProduct(product)}
                className="bg-surface-container-low text-on-surface border border-outline-variant px-3 py-2 rounded-lg font-bold hover:bg-surface-container-high transition-all active:scale-95 text-sm"
              >
                View Details
              </button>
              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-green-600 text-white px-3 py-2 rounded-lg hover:bg-green-700 transition-all active:scale-95 text-sm flex items-center justify-center"
                  title="Ask on WhatsApp"
                  aria-label={`Ask about ${product.name} on WhatsApp`}
                >
                  <WhatsAppIcon className="w-5 h-5 fill-current" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};
