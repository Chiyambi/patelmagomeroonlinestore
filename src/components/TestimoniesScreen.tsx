import React, { useState } from 'react';
import { Product, Testimony } from '../types';
import { submitTestimony, TESTIMONY_LIMITS, useTestimonies } from '../lib/content';
import { friendlyError } from '../lib/friendlyError';
import { EmptyState, LoadingBlock, PageHeader, Stars } from './ContentBits';
import { HealthDisclaimer } from './HealthDisclaimer';
import { VideoEmbed } from './VideoEmbed';

export const TestimonyCard: React.FC<{ testimony: Testimony; productName?: string }> = ({ testimony, productName }) => (
  <figure className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 p-6 flex flex-col shadow-sm">
    <Stars rating={testimony.rating} className="mb-3" />
    {testimony.videoUrl && <VideoEmbed url={testimony.videoUrl} title={`Testimony from ${testimony.name}`} className="mb-4" />}
    <blockquote className="text-on-surface leading-relaxed flex-1 whitespace-pre-line">“{testimony.message}”</blockquote>
    <figcaption className="mt-4 pt-4 border-t border-outline-variant/30">
      <span className="font-bold text-on-background">{testimony.name}</span>
      {testimony.location && <span className="text-on-surface-variant"> · {testimony.location}</span>}
      {productName && <span className="block text-xs font-bold text-primary mt-1">{productName}</span>}
    </figcaption>
  </figure>
);

export const TestimonyForm: React.FC<{ products: Product[]; defaultProductId?: string; onSubmitted?: () => void }> = ({
  products,
  defaultProductId,
  onSubmitted,
}) => {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState(5);
  const [productId, setProductId] = useState(defaultProductId || '');
  const [videoUrl, setVideoUrl] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'sent'>('idle');
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setStatus('saving');
    try {
      await submitTestimony({ name, location, message, rating, productId: productId || null, videoUrl });
      setStatus('sent');
      setName('');
      setLocation('');
      setMessage('');
      setRating(5);
      setVideoUrl('');
      onSubmitted?.();
    } catch (err) {
      setStatus('idle');
      setError(friendlyError(err));
    }
  };

  if (status === 'sent') {
    return (
      <div className="bg-primary-fixed/50 border border-primary/30 rounded-2xl p-6 text-center">
        <span className="material-symbols-outlined text-4xl text-primary">check_circle</span>
        <h3 className="text-lg font-bold text-on-background mt-2">Thank you for sharing</h3>
        <p className="text-on-surface-variant mt-1">Our team will read your testimony and publish it after review.</p>
        <button type="button" onClick={() => setStatus('idle')} className="mt-4 text-primary font-bold hover:underline">
          Share another
        </button>
      </div>
    );
  }

  const inputClass = 'w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <form onSubmit={handleSubmit} className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 space-y-4">
      <div>
        <h3 className="text-lg font-bold text-on-background">Share your experience</h3>
        <p className="text-sm text-on-surface-variant mt-1">
          Tell other customers how you found the product and our service. Testimonies are checked before they appear. We don't publish claims that a product cured an illness.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-sm font-bold text-on-surface mb-1">Your name</span>
          <input required maxLength={TESTIMONY_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="name" />
        </label>
        <label className="block">
          <span className="block text-sm font-bold text-on-surface mb-1">Town or district (optional)</span>
          <input maxLength={TESTIMONY_LIMITS.location} value={location} onChange={(e) => setLocation(e.target.value)} className={inputClass} />
        </label>
      </div>
      {products.length > 0 && (
        <label className="block">
          <span className="block text-sm font-bold text-on-surface mb-1">Product (optional)</span>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className={inputClass}>
            <option value="">General / our service</option>
            {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
        </label>
      )}
      <fieldset>
        <legend className="block text-sm font-bold text-on-surface mb-1">Rating</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRating(value)}
              className="text-amber-500 p-1 rounded hover:bg-amber-50"
              aria-label={`${value} star${value > 1 ? 's' : ''}`}
              aria-pressed={rating === value}
            >
              <span className="material-symbols-outlined text-[28px]" data-weight={value <= rating ? 'fill' : '0'}>star</span>
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="block text-sm font-bold text-on-surface mb-1">Your experience</span>
        <textarea
          required
          rows={4}
          maxLength={TESTIMONY_LIMITS.message}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={inputClass}
        />
        <span className="block text-right text-xs text-on-surface-variant mt-1">{message.length}/{TESTIMONY_LIMITS.message}</span>
      </label>
      <label className="block">
        <span className="block text-sm font-bold text-on-surface mb-1">Video link (optional)</span>
        <input
          type="url"
          inputMode="url"
          maxLength={500}
          value={videoUrl}
          onChange={(e) => setVideoUrl(e.target.value)}
          placeholder="https://www.youtube.com/… or TikTok / Facebook link"
          className={inputClass}
        />
      </label>
      {error && <p className="text-sm font-bold text-error" role="alert">{error}</p>}
      <button
        type="submit"
        disabled={status === 'saving'}
        className="w-full sm:w-auto bg-primary text-on-primary px-6 py-3 rounded-xl font-bold hover:brightness-110 disabled:opacity-60"
      >
        {status === 'saving' ? 'Sending…' : 'Submit testimony'}
      </button>
    </form>
  );
};

export const TestimoniesScreen: React.FC<{ products: Product[] }> = ({ products }) => {
  const { items: allItems, isLoading, error } = useTestimonies();
  const [productFilter, setProductFilter] = useState('');
  const productNames = new Map(products.map((product) => [product.id, product.name]));
  const productsWithTestimonies = products.filter((product) => allItems.some((item) => item.productId === product.id));
  const items = productFilter ? allItems.filter((item) => item.productId === productFilter) : allItems;

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader
        eyebrow="Health & Wellness"
        title="Customer testimonies"
        description="What our customers say about our products and service."
        crumbs={[{ label: 'Health & Wellness', to: '/wellness' }, { label: 'Testimonies' }]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <section className="lg:col-span-2" aria-label="Testimonies">
          {productsWithTestimonies.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-3 mb-3 scroll-hide">
              {[{ id: '', name: 'All' }, ...productsWithTestimonies].map((product) => (
                <button
                  key={product.id || 'all'}
                  type="button"
                  onClick={() => setProductFilter(product.id)}
                  className={`shrink-0 px-4 py-2 rounded-full text-sm font-bold border ${
                    productFilter === product.id ? 'bg-primary text-on-primary border-primary' : 'bg-surface-container-lowest border-outline-variant hover:border-primary'
                  }`}
                >
                  {product.name}
                </button>
              ))}
            </div>
          )}
          {isLoading ? <LoadingBlock /> : error ? (
            <EmptyState icon="cloud_off" title="We couldn't load testimonies">Please refresh the page to try again.</EmptyState>
          ) : items.length === 0 ? (
            <EmptyState icon="forum" title="No testimonies yet">Be the first to share your experience.</EmptyState>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter">
              {items.map((testimony) => (
                <TestimonyCard
                  key={testimony.id}
                  testimony={testimony}
                  productName={testimony.productId ? productNames.get(testimony.productId) : undefined}
                />
              ))}
            </div>
          )}
          <p className="text-xs text-on-surface-variant mt-6">
            Testimonies are individual customers' personal experiences. Results vary from person to person.
          </p>
        </section>

        <aside className="space-y-6">
          <TestimonyForm products={products} />
          <HealthDisclaimer />
        </aside>
      </div>
    </main>
  );
};
