import React, { useState } from 'react';
import { Faq, Product, SuccessStory, Testimony, WellnessTopic } from '../../types';
import {
  addTestimonyAsAdmin,
  deleteFaq,
  deleteSuccessStory,
  deleteTestimony,
  deleteWellnessTopic,
  saveFaq,
  saveSuccessStory,
  saveWellnessTopic,
  setTestimonyApproved,
  slugify,
  updateTestimony,
  uploadContentImage,
  useFaqs,
  useSuccessStories,
  useTestimonies,
  useWellnessTopics,
} from '../../lib/content';
import { friendlyError } from '../../lib/friendlyError';
import { Stars } from '../ContentBits';
import { VideoEmbed, parseVideoUrl } from '../VideoEmbed';

type Section = 'testimonies' | 'stories' | 'wellness' | 'faqs';

interface ContentManagerProps {
  products: Product[];
  onNotify?: (message: string) => void;
}

const inputClass = 'w-full bg-surface-container-low border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';
const labelClass = 'block text-xs font-bold text-on-surface mb-1';
const cardClass = 'bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-5 shadow-sm';

/**
 * Words that suggest a testimony or article claims to treat a serious illness.
 * Used only to warn the admin before publishing; it does not block anything.
 */
const RISKY_CLAIM_PATTERN = /\b(cure[sd]?|curing|heal(?:s|ed)?|cancer|tumou?r|hiv|aids|diabetes|stroke|hypertension|kidney stones?|asthma|alzheimer|reverse[sd]? ageing|reverse[sd]? aging|no side effects?|stop(?:ped)? (?:my )?(?:medicine|medication|treatment|arvs?))\b/i;

export const ClaimWarning: React.FC<{ text: string }> = ({ text }) =>
  RISKY_CLAIM_PATTERN.test(text) ? (
    <p className="mt-2 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs font-medium text-amber-900">
      <span className="material-symbols-outlined text-[18px] shrink-0">warning</span>
      This text seems to say a product treats or cures an illness. Publishing claims like this is against the law for food
      supplements and can lead people to stop real treatment. Please edit it to describe the person's experience only.
    </p>
  ) : null;

function ImagePicker({ value, onChange, onNotify }: { value?: string; onChange: (url?: string) => void; onNotify?: (message: string) => void }) {
  const [uploading, setUploading] = useState(false);
  return (
    <div>
      <span className={labelClass}>Image (optional)</span>
      <div className="flex items-center gap-3">
        {value && <img src={value} alt="" className="w-16 h-16 rounded-lg object-cover border border-outline-variant" />}
        <label className="cursor-pointer rounded-lg bg-surface-container border border-outline-variant px-3 py-2 text-xs font-bold hover:bg-surface-container-high">
          {uploading ? 'Uploading…' : value ? 'Change image' : 'Upload image'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={uploading}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setUploading(true);
              try {
                onChange(await uploadContentImage(file));
              } catch (error) {
                onNotify?.(`⚠️ ${friendlyError(error)}`);
              } finally {
                setUploading(false);
              }
            }}
          />
        </label>
        {value && (
          <button type="button" onClick={() => onChange(undefined)} className="text-xs font-bold text-error hover:underline">Remove</button>
        )}
      </div>
    </div>
  );
}

function VideoField({ value, onChange }: { value?: string; onChange: (url: string) => void }) {
  const info = value?.trim() ? parseVideoUrl(value) : null;
  return (
    <label className="block">
      <span className={labelClass}>Video link (optional)</span>
      <input
        type="url"
        maxLength={500}
        className={inputClass}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Paste a YouTube, TikTok or Facebook link"
      />
      <span className="text-[11px] text-on-surface-variant">
        {!value?.trim()
          ? 'Use the full link from the browser (not a shortened one) so the video plays on the page.'
          : !info
            ? 'This must be a full link starting with https://'
            : info.kind === 'embed'
              ? `${info.platform} video will play on the page.`
              : `This will show as a "Watch on ${info.platform}" button. Use the full video link to play it on the page.`}
      </span>
      {info && <div className="mt-2 max-w-sm"><VideoEmbed url={value} title="Video preview" /></div>}
    </label>
  );
}

function useRunner(onNotify?: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>, success: string, after?: () => void | Promise<void>) => {
    setBusy(true);
    try {
      await action();
      onNotify?.(success);
      await after?.();
      return true;
    } catch (error) {
      onNotify?.(`⚠️ ${friendlyError(error)}`);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function confirmDelete(what: string): boolean {
  return window.confirm(`Delete this ${what}? This cannot be undone.`);
}

// ──────────────────────────────────────────────
// Testimonies
// ──────────────────────────────────────────────

const TestimoniesPanel: React.FC<ContentManagerProps> = ({ products, onNotify }) => {
  const { items, isLoading, reload } = useTestimonies(true);
  const { busy, run } = useRunner(onNotify);
  const [filter, setFilter] = useState<'pending' | 'approved'>('pending');
  const [editing, setEditing] = useState<Testimony | null>(null);
  const emptyNew = { name: '', location: '', message: '', rating: 5, productId: null as string | null, videoUrl: '' };
  const [adding, setAdding] = useState<typeof emptyNew | null>(null);
  const productNames = new Map(products.map((product) => [product.id, product.name]));
  const pending = items.filter((item) => !item.isApproved);
  const shown = items.filter((item) => (filter === 'pending' ? !item.isApproved : item.isApproved));

  return (
    <div className="space-y-4">
      {adding ? (
        <form
          className={`${cardClass} space-y-3`}
          onSubmit={async (event) => {
            event.preventDefault();
            await run(() => addTestimonyAsAdmin(adding), 'Testimony added and published.', async () => { setAdding(null); setFilter('approved'); await reload(); });
          }}
        >
          <h4 className="font-bold text-on-surface">Add a testimony</h4>
          <p className="text-xs text-on-surface-variant">For testimonies you received on WhatsApp, by phone or as a video. Only add real customers' words, with their permission.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label><span className={labelClass}>Customer name</span><input required maxLength={80} className={inputClass} value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} /></label>
            <label><span className={labelClass}>Location</span><input maxLength={80} className={inputClass} value={adding.location} onChange={(e) => setAdding({ ...adding, location: e.target.value })} /></label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label>
              <span className={labelClass}>Product</span>
              <select className={inputClass} value={adding.productId || ''} onChange={(e) => setAdding({ ...adding, productId: e.target.value || null })}>
                <option value="">General / service</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
            </label>
            <label>
              <span className={labelClass}>Rating</span>
              <select className={inputClass} value={adding.rating} onChange={(e) => setAdding({ ...adding, rating: Number(e.target.value) })}>
                {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} star{value > 1 ? 's' : ''}</option>)}
              </select>
            </label>
          </div>
          <label className="block">
            <span className={labelClass}>What they said</span>
            <textarea required rows={4} maxLength={1200} className={inputClass} value={adding.message} onChange={(e) => setAdding({ ...adding, message: e.target.value })} />
            <ClaimWarning text={adding.message} />
          </label>
          <VideoField value={adding.videoUrl} onChange={(videoUrl) => setAdding({ ...adding, videoUrl })} />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="bg-primary text-on-primary px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50">Publish testimony</button>
            <button type="button" onClick={() => setAdding(null)} className="border border-outline-variant px-4 py-2 rounded-lg text-xs font-bold">Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(emptyNew)} className="bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
          <span className="material-symbols-outlined text-base">add</span>
          Add testimony
        </button>
      )}

      <div className="flex gap-2">
        {(['pending', 'approved'] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${filter === value ? 'bg-primary text-on-primary' : 'bg-surface-container border border-outline-variant/50'}`}
          >
            {value === 'pending' ? `Waiting for review (${pending.length})` : `Published (${items.length - pending.length})`}
          </button>
        ))}
      </div>

      {isLoading ? <p className="text-sm text-on-surface-variant">Loading…</p> : shown.length === 0 ? (
        <p className="text-sm text-on-surface-variant">{filter === 'pending' ? 'No testimonies are waiting for review.' : 'No published testimonies yet.'}</p>
      ) : (
        shown.map((item) =>
          editing?.id === item.id ? (
            <form
              key={item.id}
              className={`${cardClass} space-y-3`}
              onSubmit={async (event) => {
                event.preventDefault();
                await run(() => updateTestimony(editing), 'Testimony updated.', async () => { setEditing(null); await reload(); });
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label><span className={labelClass}>Name</span><input required className={inputClass} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
                <label><span className={labelClass}>Location</span><input className={inputClass} value={editing.location || ''} onChange={(e) => setEditing({ ...editing, location: e.target.value })} /></label>
              </div>
              <label className="block">
                <span className={labelClass}>Product</span>
                <select className={inputClass} value={editing.productId || ''} onChange={(e) => setEditing({ ...editing, productId: e.target.value || null })}>
                  <option value="">General / service</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>Message</span>
                <textarea required rows={4} maxLength={1200} className={inputClass} value={editing.message} onChange={(e) => setEditing({ ...editing, message: e.target.value })} />
                <ClaimWarning text={editing.message} />
              </label>
              <VideoField value={editing.videoUrl} onChange={(videoUrl) => setEditing({ ...editing, videoUrl })} />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="bg-primary text-on-primary px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50">Save</button>
                <button type="button" onClick={() => setEditing(null)} className="border border-outline-variant px-4 py-2 rounded-lg text-xs font-bold">Cancel</button>
              </div>
            </form>
          ) : (
            <div key={item.id} className={cardClass}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-on-surface">{item.name}{item.location ? <span className="font-normal text-on-surface-variant"> · {item.location}</span> : null}</p>
                  <p className="text-xs text-on-surface-variant">
                    {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}
                    {item.productId ? ` · ${productNames.get(item.productId) || 'Removed product'}` : ' · General'}
                  </p>
                </div>
                <Stars rating={item.rating} />
              </div>
              <p className="mt-3 text-sm text-on-surface whitespace-pre-line">{item.message}</p>
              {item.videoUrl && (
                <a href={item.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline break-all">
                  <span className="material-symbols-outlined text-[16px]">play_circle</span>{item.videoUrl}
                </a>
              )}
              {!item.isApproved && <ClaimWarning text={item.message} />}
              <div className="mt-4 flex flex-wrap gap-2">
                {item.isApproved ? (
                  <button type="button" disabled={busy} onClick={() => run(() => setTestimonyApproved(item.id, false), 'Testimony hidden from the website.', reload)} className="bg-surface-container border border-outline-variant px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50">Hide</button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => run(() => setTestimonyApproved(item.id, true), 'Testimony published.', reload)} className="bg-primary text-on-primary px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50">Approve &amp; publish</button>
                )}
                <button type="button" onClick={() => setEditing(item)} className="bg-surface-container border border-outline-variant px-3 py-1.5 rounded-lg text-xs font-bold">Edit</button>
                <button type="button" disabled={busy} onClick={() => confirmDelete('testimony') && run(() => deleteTestimony(item.id), 'Testimony deleted.', reload)} className="text-error px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-red-50 disabled:opacity-50">Delete</button>
              </div>
            </div>
          )
        )
      )}
    </div>
  );
};

// ──────────────────────────────────────────────
// Generic list + form panel for stories, topics and FAQs
// ──────────────────────────────────────────────

function ListPanel<T extends { id: string; isPublished: boolean; sortOrder: number }>({
  noun,
  items,
  isLoading,
  empty,
  summary,
  renderForm,
  onSave,
  onDelete,
  reload,
  onNotify,
}: {
  noun: string;
  items: T[];
  isLoading: boolean;
  empty: Partial<T>;
  summary: (item: T) => { title: string; subtitle?: string };
  renderForm: (draft: Partial<T>, setDraft: (draft: Partial<T>) => void) => React.ReactNode;
  onSave: (draft: Partial<T>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  reload: () => Promise<void>;
  onNotify?: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Partial<T> | null>(null);
  const { busy, run } = useRunner(onNotify);

  const startNew = () => setDraft({ ...empty, sortOrder: (items[items.length - 1]?.sortOrder ?? 0) + 1 } as Partial<T>);

  return (
    <div className="space-y-4">
      {draft ? (
        <form
          className={`${cardClass} space-y-4`}
          onSubmit={async (event) => {
            event.preventDefault();
            await run(() => onSave(draft), `${noun} saved.`, async () => { setDraft(null); await reload(); });
          }}
        >
          <h4 className="font-bold text-on-surface">{draft.id ? `Edit ${noun.toLowerCase()}` : `New ${noun.toLowerCase()}`}</h4>
          {renderForm(draft, setDraft)}
          <div className="grid grid-cols-2 gap-3 max-w-sm">
            <label>
              <span className={labelClass}>Order on page</span>
              <input type="number" className={inputClass} value={draft.sortOrder ?? 0} onChange={(e) => setDraft({ ...draft, sortOrder: Number(e.target.value) })} />
            </label>
            <label className="flex items-end gap-2 pb-2.5 text-sm font-bold">
              <input type="checkbox" className="h-5 w-5 accent-primary" checked={draft.isPublished ?? true} onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })} />
              Show on website
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="bg-primary text-on-primary px-5 py-2.5 rounded-lg text-sm font-bold disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setDraft(null)} className="border border-outline-variant px-5 py-2.5 rounded-lg text-sm font-bold">Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={startNew} className="bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
          <span className="material-symbols-outlined text-base">add</span>
          Add {noun.toLowerCase()}
        </button>
      )}

      {isLoading ? <p className="text-sm text-on-surface-variant">Loading…</p> : items.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Nothing here yet.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/30 bg-surface-container-lowest rounded-2xl border border-outline-variant/30">
          {items.map((item) => {
            const { title, subtitle } = summary(item);
            return (
              <li key={item.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-bold text-on-surface truncate">
                    {title}
                    {!item.isPublished && <span className="ml-2 text-[10px] uppercase bg-surface-container px-1.5 py-0.5 rounded text-on-surface-variant">Hidden</span>}
                  </p>
                  {subtitle && <p className="text-xs text-on-surface-variant truncate">{subtitle}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => setDraft(item)} className="p-1.5 rounded text-primary hover:bg-primary/10" aria-label={`Edit ${title}`}>
                    <span className="material-symbols-outlined text-[18px]">edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => confirmDelete(noun.toLowerCase()) && run(() => onDelete(item.id), `${noun} deleted.`, reload)}
                    className="p-1.5 rounded text-error hover:bg-red-50 disabled:opacity-50"
                    aria-label={`Delete ${title}`}
                  >
                    <span className="material-symbols-outlined text-[18px]">delete</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const StoriesPanel: React.FC<{ onNotify?: (message: string) => void }> = ({ onNotify }) => {
  const { items, isLoading, reload } = useSuccessStories(true);
  return (
    <ListPanel<SuccessStory>
      noun="Success story"
      items={items}
      isLoading={isLoading}
      reload={reload}
      onNotify={onNotify}
      empty={{ title: '', personName: '', story: '', isPublished: true }}
      summary={(item) => ({ title: item.title, subtitle: `${item.personName}${item.location ? ` · ${item.location}` : ''}${item.videoUrl ? ' · video' : ''}` })}
      onSave={saveSuccessStory}
      onDelete={deleteSuccessStory}
      renderForm={(draft, setDraft) => (
        <>
          <label className="block"><span className={labelClass}>Headline</span><input required maxLength={160} className={inputClass} value={draft.title || ''} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. From one shop to three districts" /></label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label><span className={labelClass}>Person or business name</span><input required maxLength={120} className={inputClass} value={draft.personName || ''} onChange={(e) => setDraft({ ...draft, personName: e.target.value })} /></label>
            <label><span className={labelClass}>Location (optional)</span><input className={inputClass} value={draft.location || ''} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></label>
          </div>
          <label className="block">
            <span className={labelClass}>Story</span>
            <textarea required rows={6} maxLength={8000} className={inputClass} value={draft.story || ''} onChange={(e) => setDraft({ ...draft, story: e.target.value })} />
            <span className="text-[11px] text-on-surface-variant">Leave a blank line between paragraphs.</span>
            <ClaimWarning text={draft.story || ''} />
          </label>
          <VideoField value={draft.videoUrl} onChange={(videoUrl) => setDraft({ ...draft, videoUrl })} />
          <ImagePicker value={draft.imageUrl} onChange={(imageUrl) => setDraft({ ...draft, imageUrl })} onNotify={onNotify} />
          <p className="text-[11px] text-on-surface-variant">If there's a video, it's shown instead of the image.</p>
        </>
      )}
    />
  );
};

const WellnessPanel: React.FC<{ onNotify?: (message: string) => void }> = ({ onNotify }) => {
  const { items, isLoading, reload } = useWellnessTopics(true);
  return (
    <ListPanel<WellnessTopic>
      noun="Wellness topic"
      items={items}
      isLoading={isLoading}
      reload={reload}
      onNotify={onNotify}
      empty={{ title: '', slug: '', summary: '', body: '', icon: 'spa', isPublished: true }}
      summary={(item) => ({ title: item.title, subtitle: `/wellness/${item.slug}` })}
      onSave={saveWellnessTopic}
      onDelete={deleteWellnessTopic}
      renderForm={(draft, setDraft) => (
        <>
          <p className="rounded-lg bg-surface-container p-3 text-xs text-on-surface-variant">
            Wellness topics are general health information. Don't link them to products or say a product treats a condition.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label>
              <span className={labelClass}>Title</span>
              <input
                required
                maxLength={160}
                className={inputClass}
                value={draft.title || ''}
                onChange={(e) => setDraft({ ...draft, title: e.target.value, slug: draft.id ? draft.slug : slugify(e.target.value) })}
              />
            </label>
            <label>
              <span className={labelClass}>Web address</span>
              <input required className={inputClass} value={draft.slug || ''} onChange={(e) => setDraft({ ...draft, slug: slugify(e.target.value) })} />
            </label>
          </div>
          <label className="block"><span className={labelClass}>Short summary</span><input maxLength={240} className={inputClass} value={draft.summary || ''} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} /></label>
          <label className="block">
            <span className={labelClass}>Article</span>
            <textarea rows={8} className={inputClass} value={draft.body || ''} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
            <span className="text-[11px] text-on-surface-variant">Leave a blank line between paragraphs. Start lines with "- " to make a bullet list.</span>
            <ClaimWarning text={`${draft.title || ''} ${draft.summary || ''} ${draft.body || ''}`} />
          </label>
          <label className="block max-w-xs">
            <span className={labelClass}>Icon name (optional)</span>
            <input className={inputClass} value={draft.icon || ''} onChange={(e) => setDraft({ ...draft, icon: e.target.value })} placeholder="spa, eco, bolt, nutrition…" />
          </label>
          <ImagePicker value={draft.imageUrl} onChange={(imageUrl) => setDraft({ ...draft, imageUrl })} onNotify={onNotify} />
        </>
      )}
    />
  );
};

const FaqsPanel: React.FC<{ onNotify?: (message: string) => void }> = ({ onNotify }) => {
  const { items, isLoading, reload } = useFaqs(true);
  return (
    <ListPanel<Faq>
      noun="FAQ"
      items={items}
      isLoading={isLoading}
      reload={reload}
      onNotify={onNotify}
      empty={{ question: '', answer: '', isPublished: true }}
      summary={(item) => ({ title: item.question, subtitle: item.answer })}
      onSave={saveFaq}
      onDelete={deleteFaq}
      renderForm={(draft, setDraft) => (
        <>
          <label className="block"><span className={labelClass}>Question</span><input required maxLength={300} className={inputClass} value={draft.question || ''} onChange={(e) => setDraft({ ...draft, question: e.target.value })} /></label>
          <label className="block">
            <span className={labelClass}>Answer</span>
            <textarea required rows={5} maxLength={4000} className={inputClass} value={draft.answer || ''} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} />
            <ClaimWarning text={draft.answer || ''} />
          </label>
        </>
      )}
    />
  );
};

export const ContentManager: React.FC<ContentManagerProps> = ({ products, onNotify }) => {
  const [section, setSection] = useState<Section>('testimonies');
  const sections: Array<{ id: Section; label: string; icon: string }> = [
    { id: 'testimonies', label: 'Testimonies', icon: 'forum' },
    { id: 'stories', label: 'Success Stories', icon: 'emoji_events' },
    { id: 'wellness', label: 'Wellness Topics', icon: 'spa' },
    { id: 'faqs', label: 'FAQs', icon: 'help' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {sections.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold ${
              section === item.id ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container-lowest border border-outline-variant/50 text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </div>
      {section === 'testimonies' && <TestimoniesPanel products={products} onNotify={onNotify} />}
      {section === 'stories' && <StoriesPanel onNotify={onNotify} />}
      {section === 'wellness' && <WellnessPanel onNotify={onNotify} />}
      {section === 'faqs' && <FaqsPanel onNotify={onNotify} />}
    </div>
  );
};
