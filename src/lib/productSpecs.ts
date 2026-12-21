import { Product, ProductCategory, ProductSpecs } from '../types';

export const PRODUCT_CATEGORIES = [
  'Supplement',
  'Herbal Remedy',
  'Herbal Tea',
  'Oils & Balms',
  'Skin & Beauty',
  'Wellness Pack',
  'Uncategorized',
] as const;

const DEFAULT_DETAIL_LABELS = ['Ingredients', 'Pack Size', 'Form', 'How to Use', 'Storage'];

export const CATEGORY_SPEC_SUGGESTIONS: Record<ProductCategory, string[]> = {
  Supplement: DEFAULT_DETAIL_LABELS,
  'Herbal Remedy': DEFAULT_DETAIL_LABELS,
  'Herbal Tea': ['Ingredients', 'Pack Size', 'How to Prepare', 'Storage'],
  'Oils & Balms': ['Ingredients', 'Volume', 'How to Use', 'Storage'],
  'Skin & Beauty': ['Ingredients', 'Size', 'Skin Type', 'How to Use'],
  'Wellness Pack': ['Contents', 'Pack Size', 'How to Use'],
  Uncategorized: [],
};

export function suggestedSpecLabels(category: ProductCategory): string[] {
  return CATEGORY_SPEC_SUGGESTIONS[category] ?? DEFAULT_DETAIL_LABELS;
}

export interface SpecEntry {
  id: string;
  label: string;
  value: string;
}

export function specsToEntries(specs: ProductSpecs = {}): SpecEntry[] {
  return Object.entries(specs).map(([label, value], index) => ({
    id: `${label}-${index}`,
    label,
    value: String(value ?? ''),
  }));
}

export function entriesToSpecs(entries: SpecEntry[]): ProductSpecs {
  return entries.reduce<ProductSpecs>((result, entry) => {
    const label = entry.label.trim();
    const value = entry.value.trim();
    if (label && value) result[label] = value;
    return result;
  }, {});
}

export function getProductSpecs(product: Product): ProductSpecs {
  if (product.specs && Object.keys(product.specs).length > 0) return product.specs;
  if (product.specifications && Object.keys(product.specifications).length > 0) return product.specifications;
  return {};
}

export function getProductSpecSummary(product: Product, limit = 3): string[] {
  // Cards have little room, so skip long values such as full ingredient lists.
  return Object.entries(getProductSpecs(product))
    .filter(([, value]) => String(value ?? '').trim() && String(value).length <= 40)
    .slice(0, limit)
    .map(([label, value]) => `${label}: ${value}`);
}

export function specValue(specs: ProductSpecs, labels: string[]): string {
  const normalized = labels.map((label) => label.trim().toLowerCase());
  const match = Object.entries(specs).find(([label, value]) =>
    normalized.includes(label.trim().toLowerCase()) && String(value ?? '').trim()
  );
  return String(match?.[1] ?? '').trim();
}

export function categoryPathLabel(category: ProductCategory | string): string {
  return category || 'Products';
}
