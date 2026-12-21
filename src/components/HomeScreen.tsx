import React from 'react';
import { Link } from 'react-router-dom';
import { Product } from '../types';
import { useStoreSettings } from '../lib/storeSettings';
import { useTestimonies, useWellnessTopics } from '../lib/content';
import { ProductCard, whatsappLink } from './ProductCard';
import { TestimonyCard } from './TestimoniesScreen';
import { HealthDisclaimer } from './HealthDisclaimer';

interface HomeScreenProps {
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  featuredProducts: Product[];
  products: Product[];
  onNotify?: (message: string) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onSelectProduct,
  onAddToCart,
  featuredProducts,
  products,
  onNotify,
}) => {
  const { settings } = useStoreSettings();
  const { items: testimonies } = useTestimonies();
  const { items: topics } = useWellnessTopics();
  const spotlightProduct = featuredProducts[0];
  const paymentMethods = settings.paymentMethods.filter((method) => method.enabled);
  const categories: string[] = Array.from(new Set<string>(products.map((p) => p.category).filter((c): c is string => Boolean(c) && c !== 'Uncategorized')));
  const waLink = whatsappLink(settings.whatsapp, `Hello ${settings.businessName}, I would like to place an order.`);
  const productNames = new Map(products.map((product) => [product.id, product.name]));

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      {/* Hero */}
      <section className="relative rounded-3xl overflow-hidden mb-8 bg-gradient-to-br from-primary via-primary-container to-on-primary-fixed-variant text-on-primary shadow-lg">
        <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-white/10" aria-hidden="true" />
        <div className="absolute right-24 bottom-[-6rem] w-80 h-80 rounded-full bg-white/5" aria-hidden="true" />
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center p-6 sm:p-10 lg:p-14">
          <div>
            {settings.heroBadge && (
              <span className="inline-block px-3 py-1 rounded-full bg-white/15 border border-white/25 font-bold text-xs mb-4 uppercase tracking-wider">
                {settings.heroBadge}
              </span>
            )}
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black leading-tight mb-4 tracking-tight">{settings.heroTitle}</h1>
            <p className="text-base lg:text-lg mb-8 opacity-90 leading-relaxed max-w-xl">{settings.heroDescription}</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                to="/products"
                className="bg-white text-primary px-7 py-3.5 rounded-xl font-bold hover:bg-primary-fixed active:scale-98 transition-all shadow-lg flex items-center justify-center gap-2 min-h-[48px]"
              >
                Shop products
                <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
              </Link>
              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-white/10 border border-white/30 px-6 py-3.5 rounded-xl font-bold hover:bg-white/20 transition-all min-h-[48px] flex items-center justify-center"
                >
                  Order on WhatsApp
                </a>
              )}
            </div>
          </div>
          <Link
            to={spotlightProduct ? `/product/${spotlightProduct.id}` : '/products'}
            className="block w-full max-w-sm sm:max-w-md mx-auto lg:mx-0 lg:justify-self-end rounded-3xl overflow-hidden shadow-2xl ring-4 ring-white/20 hover:-translate-y-1 transition-transform"
          >
            <img
              src="/impact-stemcells.webp"
              alt="Boxes of ImpactLife Impact Stemcells+ with fruit extracts including apple, grape, goji berry, pomegranate and mangosteen"
              width={959}
              height={1000}
              className="w-full h-auto object-cover"
            />
          </Link>
        </div>
      </section>

      {/* Trust bar */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-surface-container-lowest rounded-2xl p-4 sm:p-5 border border-outline-variant/30 mb-10 shadow-sm text-sm">
        {[
          { icon: 'eco', text: settings.warrantyText },
          { icon: 'local_shipping', text: settings.deliveryPromise },
          { icon: 'payments', text: paymentMethods.map((method) => method.label).join(' · ') },
        ].map((item) => (
          <div key={item.icon} className="flex items-center gap-3 font-bold text-on-surface sm:justify-center">
            <span className="material-symbols-outlined text-[22px] text-primary shrink-0">{item.icon}</span>
            <span>{item.text}</span>
          </div>
        ))}
      </section>

      {/* Categories */}
      {categories.length > 1 && (
        <section className="mb-10">
          <h2 className="text-2xl font-bold mb-4 text-on-background">Shop by category</h2>
          <div className="flex gap-3 overflow-x-auto pb-2 scroll-hide">
            {categories.map((category) => (
              <Link
                key={category}
                to={`/products?category=${encodeURIComponent(category)}`}
                className="shrink-0 bg-primary-fixed/50 hover:bg-primary hover:text-on-primary text-on-primary-fixed font-bold px-5 py-3 rounded-2xl transition-colors"
              >
                {category}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Featured products */}
      <section className="mb-12">
        <div className="flex justify-between items-end gap-4 mb-5">
          <div>
            <h2 className="text-2xl font-bold text-on-background">Featured products</h2>
            <p className="text-on-surface-variant">Popular choices from our store.</p>
          </div>
          <Link to="/products" className="text-primary font-bold hover:underline flex items-center gap-1 group shrink-0">
            View all
            <span className="material-symbols-outlined text-[18px] group-hover:translate-x-1 transition-transform">chevron_right</span>
          </Link>
        </div>
        {featuredProducts.length === 0 ? (
          <div className="bg-surface-container-lowest p-10 text-center rounded-2xl border border-outline-variant/30">
            <span className="material-symbols-outlined text-5xl text-outline">inventory_2</span>
            <p className="font-bold text-on-surface mt-2">Products are coming soon.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter">
            {featuredProducts.slice(0, 8).map((product) => (
              <ProductCard key={product.id} product={product} onSelectProduct={onSelectProduct} onAddToCart={onAddToCart} imageHeight="h-48" />
            ))}
          </div>
        )}
      </section>

      {/* Wellness topics */}
      {topics.length > 0 && (
        <section className="mb-12">
          <div className="flex justify-between items-end gap-4 mb-5">
            <div>
              <h2 className="text-2xl font-bold text-on-background">Health &amp; wellness</h2>
              <p className="text-on-surface-variant">Simple guidance for everyday health.</p>
            </div>
            <Link to="/wellness" className="text-primary font-bold hover:underline shrink-0">All topics</Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {topics.slice(0, 3).map((topic) => (
              <Link
                key={topic.id}
                to={`/wellness/${topic.slug}`}
                className="flex gap-4 items-start bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 hover:border-primary/50 hover:shadow-md transition-all"
              >
                <span className="material-symbols-outlined text-primary bg-primary-fixed/60 rounded-xl p-2.5">{topic.icon || 'spa'}</span>
                <span>
                  <span className="block font-bold text-on-background">{topic.title}</span>
                  <span className="block text-sm text-on-surface-variant">{topic.summary}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Testimonies */}
      {testimonies.length > 0 && (
        <section className="mb-12">
          <div className="flex justify-between items-end gap-4 mb-5">
            <div>
              <h2 className="text-2xl font-bold text-on-background">What customers say</h2>
              <p className="text-on-surface-variant">Experiences shared by our customers.</p>
            </div>
            <Link to="/testimonies" className="text-primary font-bold hover:underline shrink-0">All testimonies</Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter">
            {testimonies.slice(0, 3).map((testimony) => (
              <TestimonyCard
                key={testimony.id}
                testimony={testimony}
                productName={testimony.productId ? productNames.get(testimony.productId) : undefined}
              />
            ))}
          </div>
        </section>
      )}

      {/* Payment & delivery */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter mb-10">
        <div className="bg-secondary-container/50 border border-secondary-fixed-dim/40 rounded-2xl p-6 sm:p-8 flex flex-col items-start">
          <span className="bg-on-secondary-container text-white text-[10px] font-black px-2 py-1 rounded mb-3 uppercase tracking-wider">Easy payment</span>
          <h3 className="text-xl text-on-secondary-fixed mb-2 font-bold">{paymentMethods.map((method) => method.label).join(' / ')}</h3>
          <p className="text-on-secondary-fixed-variant mb-4 max-w-sm">Pay with mobile money or bank transfer, then upload your payment confirmation at checkout.</p>
          <div className="flex gap-3">
            {paymentMethods.filter((method) => method.logoUrl).map((method) => (
              <div key={method.id} className="w-24 h-14 bg-white rounded-xl border border-outline-variant/40 shadow-sm overflow-hidden">
                <img src={method.logoUrl} alt={method.label} className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-primary-fixed/60 border border-primary-fixed rounded-2xl p-6 sm:p-8 flex flex-col items-start">
          <span className="bg-on-primary-fixed-variant text-white text-[10px] font-black px-2 py-1 rounded mb-3 uppercase tracking-wider">Delivery</span>
          <h3 className="text-xl text-on-primary-fixed mb-2 font-bold">{settings.deliveryPromise}</h3>
          <p className="text-on-primary-fixed-variant mb-4 max-w-sm">We deliver to {settings.deliveryZones.slice(0, 4).join(', ')}{settings.deliveryZones.length > 4 ? ' and more' : ''}.</p>
          <button
            type="button"
            onClick={() => onNotify?.(`We deliver to: ${settings.deliveryZones.join(', ')}`)}
            className="text-on-primary-fixed font-bold flex items-center gap-1 border-b-2 border-on-primary-fixed hover:opacity-80"
          >
            See all delivery areas
            <span className="material-symbols-outlined text-[18px]">map</span>
          </button>
        </div>
      </section>

      <HealthDisclaimer />
    </main>
  );
};
