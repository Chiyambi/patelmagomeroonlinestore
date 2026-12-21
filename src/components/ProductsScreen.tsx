import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Product } from '../types';
import { getProductSpecs } from '../lib/productSpecs';
import { useStoreSettings } from '../lib/storeSettings';
import { ProductCard } from './ProductCard';
import { HealthDisclaimer } from './HealthDisclaimer';

interface ProductsScreenProps {
  products: Product[];
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  searchQuery: string;
  initialBrandFilter?: string;
}

const PAGE_SIZE = 12;

export const ProductsScreen: React.FC<ProductsScreenProps> = ({
  products,
  onSelectProduct,
  onAddToCart,
  searchQuery,
  initialBrandFilter,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings } = useStoreSettings();
  const categoryFilter = searchParams.get('category') || '';
  const [selectedBrands, setSelectedBrands] = useState<string[]>(initialBrandFilter ? [initialBrandFilter] : []);
  const [minPrice, setMinPrice] = useState<number | ''>('');
  const [maxPrice, setMaxPrice] = useState<number | ''>('');
  const [sortBy, setSortBy] = useState('best-selling');
  const [currentPage, setCurrentPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter((c): c is string => Boolean(c) && c !== 'Uncategorized'))).sort(),
    [products]
  );
  const brands = useMemo(
    () => Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort(),
    [products]
  );

  const setCategory = (category: string) => {
    const next = new URLSearchParams(searchParams);
    if (category) next.set('category', category);
    else next.delete('category');
    setSearchParams(next);
  };

  const handleClearAll = () => {
    setSelectedBrands([]);
    setMinPrice('');
    setMaxPrice('');
    setCategory('');
  };

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter && p.category !== categoryFilter) return false;
        if (query) {
          const haystack = [
            p.name,
            p.brand,
            p.category || '',
            p.description || '',
            ...Object.entries(getProductSpecs(p)).map(([label, value]) => `${label} ${value}`),
          ].join(' ').toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
        if (minPrice !== '' && p.price < Number(minPrice)) return false;
        if (maxPrice !== '' && p.price > Number(maxPrice)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'low-to-high') return a.price - b.price;
        if (sortBy === 'high-to-low') return b.price - a.price;
        if (sortBy === 'newest') return (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0);
        return (b.salesCount || 0) - (a.salesCount || 0);
      });
  }, [products, searchQuery, selectedBrands, minPrice, maxPrice, sortBy, categoryFilter]);

  const pageCount = Math.ceil(filteredProducts.length / PAGE_SIZE);
  const visibleProducts = filteredProducts.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedBrands, minPrice, maxPrice, sortBy, categoryFilter]);

  useEffect(() => {
    if (pageCount > 0 && currentPage > pageCount) setCurrentPage(pageCount);
  }, [currentPage, pageCount]);

  const activeFilterCount = selectedBrands.length + (minPrice !== '' ? 1 : 0) + (maxPrice !== '' ? 1 : 0) + (categoryFilter ? 1 : 0);
  const title = categoryFilter || 'All Products';

  return (
    <main className="max-w-7xl mx-auto px-margin-mobile md:px-margin-desktop py-stack-md">
      <nav className="flex items-center gap-2 text-on-surface-variant text-sm font-bold mb-6" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-primary transition-colors">Home</Link>
        <span className="material-symbols-outlined text-[16px]">chevron_right</span>
        <span className="text-primary">Products</span>
      </nav>

      {/* Category pills */}
      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scroll-hide">
          {['', ...categories].map((category) => (
            <button
              key={category || 'all'}
              type="button"
              onClick={() => setCategory(category)}
              className={`shrink-0 px-4 py-2 rounded-full text-sm font-bold border transition-colors ${
                categoryFilter === category
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:border-primary'
              }`}
            >
              {category || 'All'}
            </button>
          ))}
        </div>
      )}

      <div className="lg:hidden flex items-center justify-between gap-3 mb-4 bg-surface-container-lowest p-3 rounded-2xl border border-outline-variant/40 shadow-sm">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
          className="flex items-center gap-2 bg-primary-container/20 text-primary px-4 py-2 rounded-xl font-bold text-sm"
          aria-expanded={mobileFiltersOpen}
        >
          <span className="material-symbols-outlined text-[18px]">filter_list</span>
          <span>{mobileFiltersOpen ? 'Hide Filters' : 'Filter'}</span>
          {activeFilterCount > 0 && <span className="w-2 h-2 rounded-full bg-primary"></span>}
        </button>
        <span className="text-xs text-on-surface-variant font-medium">{filteredProducts.length} products</span>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <aside className={`w-full lg:w-64 flex-shrink-0 ${mobileFiltersOpen ? 'block' : 'hidden lg:block'}`}>
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/40 lg:sticky lg:top-24 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold flex items-center gap-2 text-on-surface">
                <span className="material-symbols-outlined text-primary">filter_list</span>
                Filters
              </h2>
              <button type="button" onClick={handleClearAll} className="text-xs font-bold text-primary hover:underline">
                Clear All
              </button>
            </div>

            {brands.length > 1 && (
              <div className="mb-6 border-t border-outline-variant/20 pt-4">
                <h3 className="mb-2 text-on-surface-variant uppercase tracking-wider text-xs font-bold">Brand</h3>
                <div className="space-y-2">
                  {brands.map((brand) => (
                    <label key={brand} className="flex items-center gap-3 cursor-pointer group">
                      <input
                        type="checkbox"
                        checked={selectedBrands.includes(brand)}
                        onChange={() => setSelectedBrands((prev) => prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand])}
                        className="h-5 w-5 accent-primary cursor-pointer"
                      />
                      <span className="group-hover:text-primary transition-colors text-on-surface">{brand}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-outline-variant/20 pt-4">
              <h3 className="mb-2 text-on-surface-variant uppercase tracking-wider text-xs font-bold">
                Price ({settings.currencyCode})
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value ? Number(e.target.value) : '')}
                  className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded-lg p-2 focus:ring-2 focus:ring-primary focus:outline-none"
                  placeholder="Min"
                  aria-label="Minimum price"
                />
                <span className="text-outline-variant">–</span>
                <input
                  type="number"
                  min="0"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value ? Number(e.target.value) : '')}
                  className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded-lg p-2 focus:ring-2 focus:ring-primary focus:outline-none"
                  placeholder="Max"
                  aria-label="Maximum price"
                />
              </div>
            </div>
          </div>
        </aside>

        <section className="flex-grow min-w-0">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
            <div>
              <h1 className="text-3xl text-on-background font-bold">{title}</h1>
              <p className="text-on-surface-variant">
                {searchQuery.trim() ? `${filteredProducts.length} results for “${searchQuery.trim()}”` : `${filteredProducts.length} products`}
              </p>
            </div>
            <label className="flex items-center gap-2 bg-surface-container-lowest p-2 rounded-xl border border-outline-variant shadow-sm">
              <span className="text-sm font-bold text-on-surface-variant ml-2 whitespace-nowrap">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent border-none font-medium cursor-pointer pr-2 text-on-surface focus:outline-none"
              >
                <option value="best-selling">Best Selling</option>
                <option value="low-to-high">Price (Low to High)</option>
                <option value="high-to-low">Price (High to Low)</option>
                <option value="newest">Newest</option>
              </select>
            </label>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-surface-container-lowest p-12 text-center rounded-2xl border border-outline-variant/30">
              <span className="material-symbols-outlined text-5xl text-outline mb-2">search_off</span>
              <h2 className="text-xl font-bold text-on-surface mb-2">
                {products.length === 0 ? 'Products are coming soon' : 'No products match your search'}
              </h2>
              <p className="text-on-surface-variant mb-6">
                {products.length === 0 ? 'Check back shortly, or contact us on WhatsApp to order.' : 'Try clearing your filters or searching for something else.'}
              </p>
              {products.length > 0 && (
                <button type="button" onClick={handleClearAll} className="bg-primary text-on-primary px-6 py-2.5 rounded-lg font-bold hover:brightness-110">
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter">
              {visibleProducts.map((product) => (
                <ProductCard key={product.id} product={product} onSelectProduct={onSelectProduct} onAddToCart={onAddToCart} />
              ))}
            </div>
          )}

          {pageCount > 1 && (
            <div className="mt-8 flex justify-center items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                className="p-2 rounded-lg border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-30"
                disabled={currentPage === 1}
                aria-label="Previous page"
              >
                <span className="material-symbols-outlined">chevron_left</span>
              </button>
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => (
                <button
                  type="button"
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-10 h-10 rounded-lg border border-outline-variant transition-colors font-medium ${currentPage === page ? 'bg-primary text-on-primary shadow-sm' : 'hover:bg-surface-container-low'}`}
                  aria-current={currentPage === page ? 'page' : undefined}
                >
                  {page}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
                className="p-2 rounded-lg border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-30"
                disabled={currentPage === pageCount}
                aria-label="Next page"
              >
                <span className="material-symbols-outlined">chevron_right</span>
              </button>
            </div>
          )}

          <HealthDisclaimer className="mt-10" />
        </section>
      </div>
    </main>
  );
};
