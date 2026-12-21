import React from 'react';
import { useFaqs } from '../lib/content';
import { useStoreSettings } from '../lib/storeSettings';
import { EmptyState, LoadingBlock, PageHeader, PlainText } from './ContentBits';
import { whatsappLink } from './ProductCard';

export const FaqsScreen: React.FC = () => {
  const { items, isLoading, error } = useFaqs();
  const { settings } = useStoreSettings();
  const waLink = whatsappLink(settings.whatsapp, `Hello ${settings.businessName}, I have a question.`);

  return (
    <main className="max-w-3xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader
        eyebrow="Help"
        title="Frequently asked questions"
        description="Answers about ordering, payment, delivery and our products."
        crumbs={[{ label: 'FAQs' }]}
      />

      {isLoading ? <LoadingBlock /> : error ? (
        <EmptyState icon="cloud_off" title="We couldn't load the FAQs">Please refresh the page to try again.</EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon="help" title="No questions yet" />
      ) : (
        <div className="space-y-3">
          {items.map((faq, index) => (
            <details
              key={faq.id}
              open={index === 0}
              className="group bg-surface-container-lowest border border-outline-variant/40 rounded-2xl open:border-primary/40 open:shadow-sm"
            >
              <summary className="flex items-center justify-between gap-4 cursor-pointer list-none p-5 font-bold text-on-background [&::-webkit-details-marker]:hidden">
                {faq.question}
                <span className="material-symbols-outlined text-primary shrink-0 transition-transform group-open:rotate-180">expand_more</span>
              </summary>
              <div className="px-5 pb-5 text-on-surface-variant">
                <PlainText text={faq.answer} />
              </div>
            </details>
          ))}
        </div>
      )}

      <section className="mt-10 bg-primary text-on-primary rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Still have a question?</h2>
          <p className="opacity-90">Our team is happy to help.</p>
        </div>
        {waLink ? (
          <a href={waLink} target="_blank" rel="noopener noreferrer" className="bg-white text-primary px-5 py-3 rounded-xl font-bold shrink-0 hover:bg-primary-fixed">
            Ask on WhatsApp
          </a>
        ) : settings.email ? (
          <a href={`mailto:${settings.email}`} className="bg-white text-primary px-5 py-3 rounded-xl font-bold shrink-0 hover:bg-primary-fixed">
            Email us
          </a>
        ) : null}
      </section>
    </main>
  );
};
