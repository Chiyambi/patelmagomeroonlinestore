import React from 'react';
import { Link } from 'react-router-dom';
import { useStoreSettings } from '../lib/storeSettings';
import { useSuccessStories } from '../lib/content';
import { EmptyState, LoadingBlock, PageHeader, PlainText } from './ContentBits';
import { SuccessStoryCard } from './SuccessStoriesScreen';
import { whatsappLink } from './ProductCard';

/** "Business" page: about the store, how to reach it, and a preview of success stories. */
export const BusinessScreen: React.FC = () => {
  const { settings } = useStoreSettings();
  const { items: stories, isLoading } = useSuccessStories();
  const waLink = whatsappLink(settings.whatsapp, `Hello ${settings.businessName}, I have a question.`);

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader eyebrow="Our business" title={`About ${settings.businessName}`} crumbs={[{ label: 'Business' }]} />

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-12">
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-2xl border border-outline-variant/40 p-6 sm:p-8 text-on-surface">
          <PlainText text={settings.aboutText || settings.heroDescription} className="text-base sm:text-lg" />
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/products" className="bg-primary text-on-primary px-5 py-3 rounded-xl font-bold hover:brightness-110">
              Shop products
            </Link>
            <Link to="/faqs" className="bg-surface-container border border-outline-variant px-5 py-3 rounded-xl font-bold hover:bg-surface-container-high">
              Read FAQs
            </Link>
          </div>
        </div>

        <aside className="bg-primary text-on-primary rounded-2xl p-6 sm:p-8 flex flex-col gap-4">
          <h2 className="text-xl font-bold">Contact us</h2>
          <address className="not-italic leading-relaxed opacity-95">
            {settings.addressLines.map((line) => <React.Fragment key={line}>{line}<br /></React.Fragment>)}
          </address>
          {settings.phone && (
            <a href={`tel:${settings.phone.replace(/\s/g, '')}`} className="flex items-center gap-2 font-bold hover:underline">
              <span className="material-symbols-outlined">call</span>{settings.phone}
            </a>
          )}
          {settings.email && (
            <a href={`mailto:${settings.email}`} className="flex items-center gap-2 font-bold hover:underline break-all">
              <span className="material-symbols-outlined">mail</span>{settings.email}
            </a>
          )}
          {waLink && (
            <a href={waLink} target="_blank" rel="noopener noreferrer" className="mt-auto bg-white text-primary text-center px-4 py-3 rounded-xl font-bold hover:bg-primary-fixed">
              Chat on WhatsApp
            </a>
          )}
          {settings.mapsUrl && (
            <a href={settings.mapsUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-bold underline">
              Get directions
            </a>
          )}
        </aside>
      </section>

      <section className="bg-secondary-container/60 border border-secondary/20 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center gap-5">
        <span className="material-symbols-outlined text-5xl text-secondary">diversity_3</span>
        <div className="flex-1">
          <h2 className="text-xl font-bold text-on-surface">Join and share with friends</h2>
          <p className="text-on-surface-variant mt-1">
            Register for free to get your own referral link. When friends order with your link or code, it is recorded on your account so the business knows you referred them.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/register" className="bg-primary text-on-primary px-5 py-3 rounded-xl font-bold hover:brightness-110">Register</Link>
          <Link to="/account" className="bg-surface-container-lowest border border-outline-variant px-5 py-3 rounded-xl font-bold hover:bg-surface-container">My account</Link>
        </div>
      </section>

      <section>
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <h2 className="text-2xl font-bold text-on-background">Success stories</h2>
            <p className="text-on-surface-variant">How we have grown and the people we work with.</p>
          </div>
          {stories.length > 3 && (
            <Link to="/success-stories" className="text-primary font-bold hover:underline shrink-0">See all</Link>
          )}
        </div>
        {isLoading ? <LoadingBlock /> : stories.length === 0 ? (
          <EmptyState icon="emoji_events" title="Success stories are coming soon" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
            {stories.slice(0, 3).map((story) => <SuccessStoryCard key={story.id} story={story} />)}
          </div>
        )}
      </section>
    </main>
  );
};
