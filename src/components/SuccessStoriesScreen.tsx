import React, { useState } from 'react';
import { SuccessStory } from '../types';
import { useSuccessStories } from '../lib/content';
import { EmptyState, LoadingBlock, PageHeader, PlainText } from './ContentBits';
import { VideoEmbed } from './VideoEmbed';

export const SuccessStoryCard: React.FC<{ story: SuccessStory }> = ({ story }) => {
  const [expanded, setExpanded] = useState(false);
  const isLong = story.story.length > 320;
  const text = expanded || !isLong ? story.story : `${story.story.slice(0, 300).trimEnd()}…`;

  return (
    <article className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 overflow-hidden flex flex-col shadow-sm">
      {story.videoUrl ? (
        <div className="p-3 pb-0"><VideoEmbed url={story.videoUrl} title={story.title} /></div>
      ) : story.imageUrl ? (
        <img src={story.imageUrl} alt="" loading="lazy" className="w-full h-52 object-cover bg-surface-container" />
      ) : null}
      <div className="p-6 flex flex-col flex-1">
        <h3 className="text-lg font-bold text-on-background mb-1">{story.title}</h3>
        <p className="text-sm font-bold text-primary mb-4">
          {story.personName}{story.location ? ` · ${story.location}` : ''}
        </p>
        <PlainText text={text} className="text-on-surface-variant text-sm" />
        {isLong && (
          <button type="button" onClick={() => setExpanded(!expanded)} className="mt-3 self-start text-sm font-bold text-primary hover:underline">
            {expanded ? 'Show less' : 'Read more'}
          </button>
        )}
      </div>
    </article>
  );
};

export const SuccessStoriesScreen: React.FC = () => {
  const { items, isLoading, error } = useSuccessStories();

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <PageHeader
        eyebrow="Business"
        title="Success stories"
        description="Stories and videos from people who have built a business with us."
        crumbs={[{ label: 'Business', to: '/business' }, { label: 'Success Stories' }]}
      />
      {isLoading ? <LoadingBlock /> : error ? (
        <EmptyState icon="cloud_off" title="We couldn't load the stories">Please refresh the page to try again.</EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon="emoji_events" title="Success stories are coming soon">Check back soon.</EmptyState>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
          {items.map((story) => <SuccessStoryCard key={story.id} story={story} />)}
        </div>
      )}
    </main>
  );
};
