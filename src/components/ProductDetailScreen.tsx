import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Product } from '../types';
import { WhatsAppIcon } from './WhatsAppIcon';
import { getProductSpecs } from '../lib/productSpecs';
import { useStoreSettings } from '../lib/storeSettings';
import { useTestimonies } from '../lib/content';
import { whatsappLink } from './ProductCard';
import { TestimonyCard, TestimonyForm } from './TestimoniesScreen';
import { HealthDisclaimer } from './HealthDisclaimer';
import { PlainText, Stars } from './ContentBits';

interface ProductDetailScreenProps {
  product: Product | null;
  allProducts?: Product[];
  onAddToCart: (product: Product) => void;
  onOpenCheckout: (product: Product, paymentMethod?: string) => void;
}

type Tab = 'details' | 'usage' | 'testimonies';

const DEFAULT_USAGE_TEXT = 'Follow the directions on the pack. Do not take more than the recommended amount. Keep out of reach of children and store in a cool, dry place.';

export const ProductDetailScreen: React.FC<ProductDetailScreenProps> = ({
  product,
  allProducts = [],
  onAddToCart,
  onOpenCheckout,
}) => {
  const navigate = useNavigate();
  const { settings } = useStoreSettings();
  const { items: allTestimonies, reload: reloadTestimonies } = useTestimonies();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>('details');

  useEffect(() => {
    setActiveImageIndex(0);
    setActiveTab('details');
  }, [product?.id]);

  if (!product || product.is_active === false) {
    return (
      <main className="max-w-4xl mx-auto px-margin-mobile md:px-margin-desktop py-16 text-center">
        <div className="bg-surface-container-lowest rounded-3xl p-8 md:p-12 border border-outline-variant/40 space-y-5 shadow-sm">
          <div className="w-20 h-20 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto border border-amber-200">
            <span className="material-symbols-outlined text-5xl">inventory_2</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-on-surface">Product not available</h1>
          <p className="text-on-surface-variant max-w-md mx-auto">
            This product is sold out or no longer listed in our store.
          </p>
          <div className="pt-4 flex justify-center gap-3 flex-wrap">
            <Link to="/products" className="inline-flex items-center gap-2 bg-primary text-on-primary font-bold px-6 py-3 rounded-xl hover:brightness-110 shadow-md">
              <span className="material-symbols-outlined">storefront</span>
              Browse products
            </Link>
            <Link to="/" className="inline-flex items-center gap-2 bg-surface-container border border-outline-variant text-on-surface font-bold px-6 py-3 rounded-xl hover:bg-surface-container-high">
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const gallery = product.galleryImages && product.galleryImages.length > 0 ? product.galleryImages : [product.image];
  const stockQuantity = Number(product.stockQuantity ?? 0);
  const isOutOfStock = stockQuantity <= 0;
  const isLowStock = stockQuantity > 0 && stockQuantity <= 3;
  const details = Object.entries(getProductSpecs(product)).filter(([, value]) => String(value).trim());
  const quickDetails = details.filter(([, value]) => String(value).length <= 40).slice(0, 4);
  const usageText = product.warrantyText?.trim() || DEFAULT_USAGE_TEXT;
  const testimonies = allTestimonies.filter((item) => item.productId === product.id);
  const averageRating = testimonies.length
    ? Math.round(testimonies.reduce((sum, item) => sum + item.rating, 0) / testimonies.length)
    : 0;
  const quickPayMethods = settings.paymentMethods.filter((method) => method.enabled && method.id !== 'bank').slice(0, 2);
  const waLink = whatsappLink(settings.whatsapp, `Hello ${settings.businessName}, I would like to ask about ${product.name} (${product.formattedPrice}).`);

  const tabButton = (tab: Tab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === tab}
      onClick={() => setActiveTab(tab)}
      className={`pb-3 font-bold transition-colors ${activeTab === tab ? 'text-primary border-b-2 border-primary' : 'text-on-surface-variant hover:text-primary'}`}
    >
      {label}
    </button>
  );

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <div className="flex items-center gap-4 mb-6 flex-wrap">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-1 bg-surface-container-low border border-outline-variant hover:bg-surface-container-high px-3 py-1.5 rounded-lg text-sm font-bold text-on-surface"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          Back
        </button>
        <nav className="flex items-center gap-2 text-on-surface-variant text-sm font-bold min-w-0" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-primary">Home</Link>
          <span className="material-symbols-outlined text-[16px]">chevron_right</span>
          <Link to="/products" className="hover:text-primary">Products</Link>
          <span className="material-symbols-outlined text-[16px]">chevron_right</span>
          <span className="text-primary truncate">{product.name}</span>
        </nav>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter mb-8">
        {/* Gallery */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="relative w-full h-[340px] sm:h-[420px] md:h-[480px] rounded-2xl border border-outline-variant overflow-hidden shadow-sm bg-white">
            <img src={gallery[activeImageIndex] || gallery[0]} alt={product.name} className="absolute inset-0 w-full h-full object-contain" />
            {product.badge && (
              <span className="absolute top-4 left-4 bg-primary text-on-primary text-xs font-bold px-3 py-1 rounded-full shadow-sm">{product.badge}</span>
            )}
          </div>
          {gallery.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scroll-hide">
              {gallery.map((img, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`border-2 rounded-xl w-20 h-20 flex-shrink-0 bg-white overflow-hidden ${
                    activeImageIndex === idx ? 'ring-2 ring-primary border-primary' : 'border-outline-variant opacity-70 hover:opacity-100'
                  }`}
                  aria-label={`Show image ${idx + 1}`}
                >
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Info */}
        <div className="lg:col-span-5">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-5 sm:p-8 flex flex-col gap-4 shadow-sm">
            <div>
              <span className="text-primary text-xs uppercase tracking-widest font-extrabold block mb-1">
                {product.category && product.category !== 'Uncategorized' ? product.category : product.brand}
              </span>
              <h1 className="text-3xl text-on-background font-bold leading-tight">{product.name}</h1>
              {product.brand && <p className="text-on-surface-variant mt-1">by {product.brand}</p>}
              {testimonies.length > 0 && (
                <button type="button" onClick={() => setActiveTab('testimonies')} className="flex items-center gap-2 mt-2 hover:underline">
                  <Stars rating={averageRating} />
                  <span className="text-sm text-on-surface-variant font-medium">
                    {testimonies.length} customer testimon{testimonies.length === 1 ? 'y' : 'ies'}
                  </span>
                </button>
              )}
            </div>

            <div className="py-3 border-y border-outline-variant/30 flex justify-between items-center gap-3 flex-wrap">
              <span className="text-primary font-bold text-3xl">{product.formattedPrice}</span>
              <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full ${isOutOfStock ? 'bg-error-container text-on-error-container' : 'bg-primary-fixed text-on-primary-fixed'}`}>
                <span className={`w-2 h-2 rounded-full ${isOutOfStock ? 'bg-error' : 'bg-primary'}`}></span>
                {isOutOfStock ? 'Out of Stock' : 'In Stock'}
              </span>
            </div>
            {isLowStock && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                Only {stockQuantity} left. Order soon.
              </div>
            )}

            {product.description && <PlainText text={product.description} className="text-on-surface-variant" />}

            {quickDetails.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {quickDetails.map(([label, value]) => (
                  <div key={label} className="bg-surface-container-low p-3 rounded-lg">
                    <span className="text-xs text-on-surface-variant font-medium block">{label}</span>
                    <span className="text-sm font-bold text-on-surface">{value}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2.5 mt-1">
              <button
                type="button"
                onClick={() => onAddToCart(product)}
                disabled={isOutOfStock}
                className="w-full bg-primary text-on-primary py-3.5 rounded-xl font-bold hover:brightness-110 active:scale-95 transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined">add_shopping_cart</span>
                {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
              </button>

              {quickPayMethods.length > 0 && (
                <div className={`grid gap-2 ${quickPayMethods.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {quickPayMethods.map((method) => (
                    <button
                      type="button"
                      key={method.id}
                      onClick={() => onOpenCheckout(product, method.id)}
                      disabled={isOutOfStock}
                      className="bg-white text-on-surface border border-outline-variant py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-surface-container-low shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {method.logoUrl && <img src={method.logoUrl} alt="" className="h-4 object-contain" />}
                      Pay with {method.label}
                    </button>
                  ))}
                </div>
              )}

              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full bg-surface-container text-on-surface border border-outline-variant py-2.5 rounded-xl font-bold text-sm hover:bg-surface-container-high flex items-center justify-center gap-2"
                >
                  <WhatsAppIcon className="w-5 h-5 text-green-600 fill-current" />
                  Ask on WhatsApp
                </a>
              )}
            </div>

            <div className="pt-4 border-t border-outline-variant/30 grid grid-cols-3 gap-2 text-center text-[11px] text-on-surface-variant font-medium">
              <div className="flex flex-col items-center gap-1">
                <span className="material-symbols-outlined text-primary text-[20px]">verified</span>
                Genuine product
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="material-symbols-outlined text-primary text-[20px]">local_shipping</span>
                Delivery across Malawi
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="material-symbols-outlined text-primary text-[20px]">lock</span>
                Secure payment
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-5 sm:p-8 shadow-sm">
        <div className="flex overflow-x-auto whitespace-nowrap border-b border-outline-variant/40 gap-8 mb-6 scroll-hide" role="tablist">
          {tabButton('details', 'Product Details')}
          {tabButton('usage', 'How to Use & Safety')}
          {tabButton('testimonies', `Testimonies (${testimonies.length})`)}
        </div>

        {activeTab === 'details' && (
          details.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <tbody>
                  {details.map(([label, value], index) => (
                    <tr key={`${label}-${index}`} className="border-b border-outline-variant/20 last:border-0 align-top">
                      <th scope="row" className="py-3 pr-4 font-bold text-on-surface w-1/3">{label}</th>
                      <td className="py-3 text-on-surface-variant whitespace-pre-line">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-on-surface-variant">No further details have been added for this product.</p>
          )
        )}

        {activeTab === 'usage' && (
          <div className="space-y-5 text-on-surface-variant">
            <div className="bg-primary-fixed/40 p-5 rounded-xl border border-primary/20">
              <h2 className="font-bold text-primary mb-2 flex items-center gap-2">
                <span className="material-symbols-outlined">medication_liquid</span>
                Directions and safety
              </h2>
              <PlainText text={usageText} className="text-on-surface" />
            </div>
            <HealthDisclaimer />
            <div>
              <h3 className="font-bold text-on-surface mb-2">Delivery</h3>
              <p>{settings.deliveryPromise}. We deliver to {settings.deliveryZones.join(', ')}. We confirm the delivery date with you after payment.</p>
            </div>
          </div>
        )}

        {activeTab === 'testimonies' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-3 space-y-4">
              {testimonies.length === 0 ? (
                <p className="text-on-surface-variant">No testimonies for this product yet.</p>
              ) : (
                testimonies.map((testimony) => <TestimonyCard key={testimony.id} testimony={testimony} />)
              )}
              {testimonies.length > 0 && (
                <p className="text-xs text-on-surface-variant">Personal experiences of individual customers. Results vary.</p>
              )}
            </div>
            <div className="lg:col-span-2">
              <TestimonyForm products={allProducts} defaultProductId={product.id} onSubmitted={reloadTestimonies} />
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
