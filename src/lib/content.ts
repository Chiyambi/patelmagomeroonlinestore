import { useCallback, useEffect, useState } from 'react';
import { Faq, SuccessStory, Testimony, WellnessTopic } from '../types';
import { supabase } from './supabase';
import { validateUploadFile } from './uploadValidation';

/*
 * Content managed by the store owner from the admin dashboard:
 * success stories, wellness topics, testimonies and FAQs.
 * Database columns are snake_case; the app uses camelCase.
 */

type Row = Record<string, any>;

const fromStoryRow = (row: Row): SuccessStory => ({
  id: row.id,
  title: row.title || '',
  personName: row.person_name || '',
  location: row.location || undefined,
  story: row.story || '',
  imageUrl: row.image_url || undefined,
  videoUrl: row.video_url || undefined,
  isPublished: row.is_published !== false,
  sortOrder: Number(row.sort_order ?? 0),
  createdAt: row.created_at,
});

/** Accepts only https links, so nothing like javascript: can be stored. */
export function cleanVideoUrl(value?: string | null): string | null {
  const trimmed = (value || '').trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:') throw new Error();
    return url.toString().slice(0, 500);
  } catch {
    throw new Error('Video link must be a full web address starting with https://');
  }
}

const toStoryRow = (item: Partial<SuccessStory>): Row => ({
  title: item.title?.trim(),
  person_name: item.personName?.trim(),
  location: item.location?.trim() || null,
  story: item.story?.trim(),
  image_url: item.imageUrl || null,
  video_url: cleanVideoUrl(item.videoUrl),
  is_published: item.isPublished ?? true,
  sort_order: item.sortOrder ?? 0,
});

const fromTopicRow = (row: Row): WellnessTopic => ({
  id: row.id,
  slug: row.slug || '',
  title: row.title || '',
  summary: row.summary || '',
  body: row.body || '',
  icon: row.icon || undefined,
  imageUrl: row.image_url || undefined,
  isPublished: row.is_published !== false,
  sortOrder: Number(row.sort_order ?? 0),
  createdAt: row.created_at,
});

const toTopicRow = (item: Partial<WellnessTopic>): Row => ({
  slug: slugify(item.slug || item.title || ''),
  title: item.title?.trim(),
  summary: item.summary?.trim(),
  body: item.body?.trim(),
  icon: item.icon?.trim() || null,
  image_url: item.imageUrl || null,
  is_published: item.isPublished ?? true,
  sort_order: item.sortOrder ?? 0,
});

const fromTestimonyRow = (row: Row): Testimony => ({
  id: row.id,
  name: row.name || '',
  location: row.location || undefined,
  message: row.message || '',
  rating: Number(row.rating ?? 5),
  productId: row.product_id || null,
  isApproved: row.is_approved === true,
  videoUrl: row.video_url || undefined,
  addedByAdmin: row.added_by_admin === true,
  createdAt: row.created_at,
});

const fromFaqRow = (row: Row): Faq => ({
  id: row.id,
  question: row.question || '',
  answer: row.answer || '',
  isPublished: row.is_published !== false,
  sortOrder: Number(row.sort_order ?? 0),
});

const toFaqRow = (item: Partial<Faq>): Row => ({
  question: item.question?.trim(),
  answer: item.answer?.trim(),
  is_published: item.isPublished ?? true,
  sort_order: item.sortOrder ?? 0,
});

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

// ──────────────────────────────────────────────
// Generic loader hook
// ──────────────────────────────────────────────

function useContentList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      setItems(await load());
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load content.');
    } finally {
      setIsLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, isLoading, error, reload };
}

async function selectAll(table: string, publicOnly: boolean, publicFlag: string, orderBy: Array<[string, boolean]>): Promise<Row[]> {
  let query = supabase.from(table).select('*');
  if (publicOnly) query = query.eq(publicFlag, true);
  for (const [column, ascending] of orderBy) query = query.order(column, { ascending });
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

// ──────────────────────────────────────────────
// Success stories
// ──────────────────────────────────────────────

export async function fetchSuccessStories(publicOnly = true): Promise<SuccessStory[]> {
  const rows = await selectAll('success_stories', publicOnly, 'is_published', [['sort_order', true], ['created_at', false]]);
  return rows.map(fromStoryRow);
}
const loadPublicStories = () => fetchSuccessStories(true);
const loadAllStories = () => fetchSuccessStories(false);
export const useSuccessStories = (includeDrafts = false) =>
  useContentList(includeDrafts ? loadAllStories : loadPublicStories);

export async function saveSuccessStory(item: Partial<SuccessStory>): Promise<void> {
  const row = toStoryRow(item);
  const { error } = item.id
    ? await supabase.from('success_stories').update(row).eq('id', item.id)
    : await supabase.from('success_stories').insert(row);
  if (error) throw error;
}

export async function deleteSuccessStory(id: string): Promise<void> {
  const { error } = await supabase.from('success_stories').delete().eq('id', id);
  if (error) throw error;
}

// ──────────────────────────────────────────────
// Wellness topics
// ──────────────────────────────────────────────

export async function fetchWellnessTopics(publicOnly = true): Promise<WellnessTopic[]> {
  const rows = await selectAll('wellness_topics', publicOnly, 'is_published', [['sort_order', true], ['title', true]]);
  return rows.map(fromTopicRow);
}
const loadPublicTopics = () => fetchWellnessTopics(true);
const loadAllTopics = () => fetchWellnessTopics(false);
export const useWellnessTopics = (includeDrafts = false) =>
  useContentList(includeDrafts ? loadAllTopics : loadPublicTopics);

export async function saveWellnessTopic(item: Partial<WellnessTopic>): Promise<void> {
  const row = toTopicRow(item);
  if (!row.slug) throw new Error('Please give the topic a title.');
  const { error } = item.id
    ? await supabase.from('wellness_topics').update(row).eq('id', item.id)
    : await supabase.from('wellness_topics').insert(row);
  if (error) throw error;
}

export async function deleteWellnessTopic(id: string): Promise<void> {
  const { error } = await supabase.from('wellness_topics').delete().eq('id', id);
  if (error) throw error;
}

// ──────────────────────────────────────────────
// Testimonies (customers submit; admin approves before they show)
// ──────────────────────────────────────────────

export async function fetchTestimonies(approvedOnly = true): Promise<Testimony[]> {
  const rows = await selectAll('testimonies', approvedOnly, 'is_approved', [['created_at', false]]);
  return rows.map(fromTestimonyRow);
}
const loadApprovedTestimonies = () => fetchTestimonies(true);
const loadAllTestimonies = () => fetchTestimonies(false);
export const useTestimonies = (includePending = false) =>
  useContentList(includePending ? loadAllTestimonies : loadApprovedTestimonies);

export const TESTIMONY_LIMITS = { name: 80, location: 80, message: 1200 };

export async function submitTestimony(input: { name: string; location?: string; message: string; rating: number; productId?: string | null; videoUrl?: string }): Promise<void> {
  const name = input.name.trim().slice(0, TESTIMONY_LIMITS.name);
  const message = input.message.trim().slice(0, TESTIMONY_LIMITS.message);
  if (!name || !message) throw new Error('Please enter your name and your experience.');
  // No .select() here: the public may insert but cannot read unapproved rows back.
  const { error } = await supabase.from('testimonies').insert({
    name,
    location: input.location?.trim().slice(0, TESTIMONY_LIMITS.location) || null,
    message,
    rating: Math.min(5, Math.max(1, Math.round(input.rating || 5))),
    product_id: input.productId || null,
    video_url: cleanVideoUrl(input.videoUrl),
    is_approved: false,
  });
  if (error) throw error;
}

/** Admin adds a testimony directly (e.g. one received on WhatsApp or a video). */
export async function addTestimonyAsAdmin(item: Omit<Testimony, 'id' | 'isApproved' | 'createdAt' | 'addedByAdmin'> & { isApproved?: boolean }): Promise<void> {
  const { error } = await supabase.from('testimonies').insert({
    name: item.name.trim(),
    location: item.location?.trim() || null,
    message: item.message.trim(),
    rating: item.rating,
    product_id: item.productId || null,
    video_url: cleanVideoUrl(item.videoUrl),
    is_approved: item.isApproved ?? true,
    added_by_admin: true,
  });
  if (error) throw error;
}

export async function setTestimonyApproved(id: string, isApproved: boolean): Promise<void> {
  const { error } = await supabase.from('testimonies').update({ is_approved: isApproved }).eq('id', id);
  if (error) throw error;
}

export async function updateTestimony(item: Testimony): Promise<void> {
  const { error } = await supabase.from('testimonies').update({
    name: item.name.trim(),
    location: item.location?.trim() || null,
    message: item.message.trim(),
    rating: item.rating,
    product_id: item.productId || null,
    video_url: cleanVideoUrl(item.videoUrl),
  }).eq('id', item.id);
  if (error) throw error;
}

export async function deleteTestimony(id: string): Promise<void> {
  const { error } = await supabase.from('testimonies').delete().eq('id', id);
  if (error) throw error;
}

// ──────────────────────────────────────────────
// FAQs
// ──────────────────────────────────────────────

export async function fetchFaqs(publicOnly = true): Promise<Faq[]> {
  const rows = await selectAll('faqs', publicOnly, 'is_published', [['sort_order', true], ['created_at', true]]);
  return rows.map(fromFaqRow);
}
const loadPublicFaqs = () => fetchFaqs(true);
const loadAllFaqs = () => fetchFaqs(false);
export const useFaqs = (includeDrafts = false) => useContentList(includeDrafts ? loadAllFaqs : loadPublicFaqs);

export async function saveFaq(item: Partial<Faq>): Promise<void> {
  const row = toFaqRow(item);
  const { error } = item.id
    ? await supabase.from('faqs').update(row).eq('id', item.id)
    : await supabase.from('faqs').insert(row);
  if (error) throw error;
}

export async function deleteFaq(id: string): Promise<void> {
  const { error } = await supabase.from('faqs').delete().eq('id', id);
  if (error) throw error;
}

// ──────────────────────────────────────────────
// Content image upload (admin only — stored in the product-images bucket)
// ──────────────────────────────────────────────

const CONTENT_IMAGE_BUCKET = import.meta.env.VITE_PRODUCT_IMAGES_BUCKET || 'product-images';

export async function uploadContentImage(file: File): Promise<string> {
  const validation = validateUploadFile(file, {
    maxSizeBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  });
  if (!validation.valid) throw new Error(validation.error);
  const safeName = file.name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9._-]/g, '');
  const objectName = `content/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;
  const { error } = await supabase.storage.from(CONTENT_IMAGE_BUCKET).upload(objectName, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  return supabase.storage.from(CONTENT_IMAGE_BUCKET).getPublicUrl(objectName).data.publicUrl;
}
