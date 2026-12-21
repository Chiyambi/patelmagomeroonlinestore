import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useWellnessTopics } from '../lib/content';
import { EmptyState, LoadingBlock, PageHeader, PlainText } from './ContentBits';
import { HealthDisclaimer } from './HealthDisclaimer';

/** Health & Wellness: general educational topics. Deliberately not linked to products. */
export const WellnessScreen: React.FC = () => {
  const { items, isLoading, error } = useWellnessTopics();

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader
        eyebrow="Health & Wellness"
        title="Look after your health"
        description="Everyday guidance on eating well, resting and staying healthy, and knowing when to see a doctor."
        crumbs={[{ label: 'Health & Wellness' }]}
      />

      <HealthDisclaimer className="mb-8" />

      {isLoading ? <LoadingBlock /> : error ? (
        <EmptyState icon="cloud_off" title="We couldn't load the topics">Please refresh the page to try again.</EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon="spa" title="Wellness topics are coming soon" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter">
          {items.map((topic) => (
            <Link
              key={topic.id}
              to={`/wellness/${topic.slug}`}
              className="group bg-surface-container-lowest rounded-2xl border border-outline-variant/40 overflow-hidden hover:shadow-lg hover:border-primary/40 transition-all flex flex-col"
            >
              {topic.imageUrl ? (
                <img src={topic.imageUrl} alt="" loading="lazy" className="w-full h-44 object-cover bg-surface-container" />
              ) : (
                <div className="h-28 bg-primary-fixed/60 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[44px] text-primary">{topic.icon || 'spa'}</span>
                </div>
              )}
              <div className="p-5 flex flex-col flex-1">
                <h2 className="text-lg font-bold text-on-background group-hover:text-primary transition-colors">{topic.title}</h2>
                <p className="text-sm text-on-surface-variant mt-1 flex-1">{topic.summary}</p>
                <span className="mt-4 text-sm font-bold text-primary flex items-center gap-1">
                  Read more <span className="material-symbols-outlined text-[18px] group-hover:translate-x-1 transition-transform">arrow_forward</span>
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      <section className="mt-12 bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-on-background">Hear from our customers</h2>
          <p className="text-on-surface-variant">Read customers' experiences with our products, or share your own.</p>
        </div>
        <Link to="/testimonies" className="bg-primary text-on-primary px-5 py-3 rounded-xl font-bold hover:brightness-110 shrink-0">
          Read testimonies
        </Link>
      </section>
    </main>
  );
};

export const WellnessTopicScreen: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { items, isLoading } = useWellnessTopics();
  const topic = items.find((item) => item.slug === slug);
  const others = items.filter((item) => item.slug !== slug).slice(0, 3);

  if (isLoading) return <LoadingBlock />;

  if (!topic) {
    return (
      <main className="max-w-3xl mx-auto px-margin-mobile md:px-margin-desktop py-16">
        <EmptyState icon="spa" title="This topic isn't available">
          <Link to="/wellness" className="text-primary font-bold hover:underline">See all wellness topics</Link>
        </EmptyState>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader
        eyebrow="Health & Wellness"
        title={topic.title}
        description={topic.summary}
        crumbs={[{ label: 'Health & Wellness', to: '/wellness' }, { label: topic.title }]}
      />
      {topic.imageUrl && <img src={topic.imageUrl} alt="" className="w-full max-h-80 object-cover rounded-2xl mb-6" />}
      <article className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 p-6 sm:p-8 text-on-surface text-base sm:text-lg">
        <PlainText text={topic.body} />
      </article>
      <HealthDisclaimer className="mt-6" />

      {others.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold text-on-background mb-3">More topics</h2>
          <ul className="grid gap-2">
            {others.map((other) => (
              <li key={other.id}>
                <Link to={`/wellness/${other.slug}`} className="flex items-center justify-between gap-3 bg-surface-container-lowest border border-outline-variant/40 rounded-xl px-4 py-3 font-bold hover:border-primary hover:text-primary">
                  {other.title}
                  <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
};
