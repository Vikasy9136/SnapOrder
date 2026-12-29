import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Minus, Plus, Search, Sparkles, X } from 'lucide-react';
import type { FoodType, Product, ProductVariant } from '../types';
import { formatINR } from '../utils/commerce';
import { getStockStatus } from '../utils/productHelpers';
import {
  formatStockWithUnit,
  getAvailableSellableUnits,
  getProductFoodType,
  getProductStockQuantity,
  getProductUnitType,
} from '../utils/unitStock';
import { hasProductVariants, isVariantAvailable } from '../utils/variants';
import { DietaryMark, ProductImage } from './ProductImage';

interface RestaurantMenuViewProps {
  shopName: string;
  products: Product[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  primaryColor: string;
  isStoreOpen: boolean;
  highlightedProductId?: string | null;
  getActiveVariant: (product: Product) => ProductVariant | null;
  onSelectVariant: (productId: string, variantId: string) => void;
  getQty: (productId: string, variantId?: string) => number;
  onAdd: (product: Product, variantId?: string) => void;
  onUpdateQty: (productId: string, delta: number, variantId?: string) => void;
  renderOutOfStockExtra?: (product: Product) => React.ReactNode;
  emptyStateExtra?: React.ReactNode;
  initialCategory?: string;
}

type FoodFilter = 'veg' | 'non_veg' | 'egg';

export const RestaurantMenuView: React.FC<RestaurantMenuViewProps> = ({
  shopName,
  products,
  searchQuery,
  onSearchChange,
  primaryColor,
  isStoreOpen,
  highlightedProductId,
  getActiveVariant,
  onSelectVariant,
  getQty,
  onAdd,
  onUpdateQty,
  renderOutOfStockExtra,
  emptyStateExtra,
  initialCategory,
}) => {
  const [foodFilter, setFoodFilter] = useState<FoodFilter | null>(null);
  const [activeCategoryChip, setActiveCategoryChip] = useState<string>(initialCategory || 'All');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialCategory) {
      setActiveCategoryChip(initialCategory);
      setCollapsedCategories((prev) => ({ ...prev, [initialCategory]: false }));
    }
  }, [initialCategory]);

  // Pre-filter by food type + search so category counts always match what's visible
  const matchingProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (foodFilter) {
        const ft = getProductFoodType(p);
        if (ft !== foodFilter) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.searchTags || []).some((t) => t.toLowerCase().includes(q)) ||
        (p.localNames || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [products, foodFilter, searchQuery]);

  // Food type counts across the full menu
  const foodCounts = useMemo(() => {
    let veg = 0;
    let nonVeg = 0;
    let egg = 0;
    for (const p of products) {
      const ft: FoodType = getProductFoodType(p);
      if (ft === 'veg') veg += 1;
      else if (ft === 'non_veg') nonVeg += 1;
      else if (ft === 'egg') egg += 1;
    }
    return { veg, nonVeg, egg };
  }, [products]);

  // Grouped collapsible sections in original menu order
  const groupedSections = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of matchingProducts) {
      const cat = p.category || 'Recommended';
      const list = map.get(cat) || [];
      list.push(p);
      map.set(cat, list);
    }
    return Array.from(map.entries()).map(([category, items]) => ({ category, items }));
  }, [matchingProducts]);

  const handleToggleFoodFilter = (next: FoodFilter) => {
    setFoodFilter((prev) => (prev === next ? null : next));
  };

  const handleCategoryChipClick = (category: string) => {
    setActiveCategoryChip(category);
    if (category === 'All') {
      setCollapsedCategories({});
      return;
    }
    setCollapsedCategories((prev) => ({ ...prev, [category]: false }));
    window.setTimeout(() => {
      const sectionEl = document.getElementById(
        `menu-cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      );
      if (sectionEl) {
        sectionEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 40);
  };

  const toggleCategoryCollapse = (category: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  return (
    <div className="space-y-4 pb-20">
      {/* Sticky Top Filter Bar (Zomato / Swiggy Style) */}
      <div className="sticky top-[60px] z-20 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 bg-[#F9FAFB]/95 backdrop-blur-md border-b border-slate-200/80 space-y-2.5">
        {/* Search Menu Bar */}
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <label htmlFor="restaurant-menu-search" className="sr-only">
            Search menu in {shopName}
          </label>
          <input
            id="restaurant-menu-search"
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={`Search dishes in ${shopName}...`}
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear menu search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Veg / Non-Veg / Egg FSSAI Toggle Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              {
                id: 'veg' as const,
                label: 'Veg',
                count: foodCounts.veg,
                activeCls: 'border-[#0C831F] bg-[#ECFDF5] text-[#0C831F] shadow-xs',
              },
              {
                id: 'non_veg' as const,
                label: 'Non-Veg',
                count: foodCounts.nonVeg,
                activeCls: 'border-[#B91C1C] bg-rose-50 text-[#B91C1C] shadow-xs',
              },
              {
                id: 'egg' as const,
                label: 'Egg',
                count: foodCounts.egg,
                activeCls: 'border-[#B45309] bg-amber-50 text-[#B45309] shadow-xs',
              },
            ]
          ).map((pill) => {
            const active = foodFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleFoodFilter(pill.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? pill.activeCls
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <DietaryMark dietary={pill.id} size="sm" />
                <span>{pill.label}</span>
                {pill.count > 0 && (
                  <span className="text-[10px] font-mono opacity-75">({pill.count})</span>
                )}
              </button>
            );
          })}

          {foodFilter && (
            <button
              type="button"
              onClick={() => setFoodFilter(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap px-1.5 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Horizontal Scrollable Category Chips */}
        {groupedSections.length > 1 && (
          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            role="tablist"
            aria-label="Menu categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategoryChip === 'All'}
              onClick={() => handleCategoryChipClick('All')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeCategoryChip === 'All'
                  ? 'text-white border-transparent'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
              style={activeCategoryChip === 'All' ? { backgroundColor: primaryColor } : undefined}
            >
              All ({matchingProducts.length})
            </button>
            {groupedSections.map(({ category, items }) => {
              const active = activeCategoryChip === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCategoryChipClick(category)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-transparent'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                  style={active ? { backgroundColor: primaryColor } : undefined}
                >
                  {category} ({items.length})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Category Sections */}
      {groupedSections.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            No dishes match your filter in {shopName}.
          </p>
          <button
            type="button"
            onClick={() => {
              setFoodFilter(null);
              setActiveCategoryChip('All');
              onSearchChange('');
            }}
            className="mt-3 text-xs font-bold hover:underline cursor-pointer"
            style={{ color: primaryColor }}
          >
            Reset menu filters
          </button>
          {emptyStateExtra}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedSections.map(({ category, items }) => {
            const isCollapsed = Boolean(collapsedCategories[category]);
            const anchorId = `menu-cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            return (
              <section
                key={category}
                id={anchorId}
                className="scroll-mt-[215px] rounded-2xl border border-slate-200 bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleCategoryCollapse(category)}
                  aria-expanded={!isCollapsed}
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                      {category}
                    </h2>
                    <span className="text-xs font-bold text-slate-500 font-mono tabular-nums">
                      ({items.length})
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isCollapsed ? '-rotate-90' : 'rotate-0'
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    {items.map((product) => {
                      const activeVariant = getActiveVariant(product);
                      const qty = getQty(product.id, activeVariant?.id);
                      const displayPrice = activeVariant ? activeVariant.price : product.price;
                      const displayUnit = activeVariant ? activeVariant.label : product.unit;
                      const variantInStock = activeVariant
                        ? isVariantAvailable(product, activeVariant)
                        : product.inStock;
                      const availUnits = getAvailableSellableUnits(product);
                      const maxReached =
                        product.trackStock && Number.isFinite(availUnits) && qty >= availUnits;
                      const disabled = !variantInStock || !isStoreOpen;
                      const foodType = getProductFoodType(product);
                      const stockStatus = product.trackStock ? getStockStatus(product) : null;

                      return (
                        <article
                          id={`product-${product.id}`}
                          key={product.id}
                          className={`p-4 sm:px-5 transition-colors ${
                            highlightedProductId === product.id ? 'bg-emerald-50/60' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            {/* Left Side: FSSAI mark, Bestseller, Dish Name, Price + Portion, Description */}
                            <div className={`min-w-0 flex-1 space-y-1.5 ${!variantInStock ? 'opacity-65' : ''}`}>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <DietaryMark dietary={foodType} size="md" />
                                {product.isBestseller && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-[#FFF7ED] border border-[#FED7AA] px-1.5 py-0.5 text-[10px] font-bold text-[#C2410C]">
                                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                    Bestseller
                                  </span>
                                )}
                                {stockStatus?.kind === 'low_stock' && variantInStock && (
                                  <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                    Only {formatStockWithUnit(getProductStockQuantity(product), getProductUnitType(product))} left
                                  </span>
                                )}
                              </div>

                              <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                                {product.name}
                              </h3>

                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-slate-900">
                                  {formatINR(displayPrice)}
                                </span>
                                {activeVariant?.mrp && activeVariant.mrp > activeVariant.price && (
                                  <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                                    {formatINR(activeVariant.mrp)}
                                  </span>
                                )}
                                {displayUnit && (
                                  <span className="text-[11px] font-semibold text-slate-500">
                                    · {displayUnit}
                                  </span>
                                )}
                              </div>

                              {product.description && (
                                <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 max-w-xl">
                                  {product.description}
                                </p>
                              )}

                              {/* Portion / Variant Selector Pills (Half / Full / Plate / etc.) */}
                              {hasProductVariants(product) && (
                                <div className="pt-1.5 flex flex-wrap gap-1.5">
                                  {product.variants!.map((v) => {
                                    const isSel = activeVariant?.id === v.id;
                                    const vAvail = isVariantAvailable(product, v);
                                    const vQty = getQty(product.id, v.id);
                                    return (
                                      <button
                                        key={v.id}
                                        type="button"
                                        onClick={() => onSelectVariant(product.id, v.id)}
                                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                          isSel
                                            ? 'border-[#0C831F] bg-[#ECFDF5] text-[#0C831F]'
                                            : vAvail
                                              ? 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                                              : 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                                        }`}
                                      >
                                        {v.label} · {formatINR(v.price)}
                                        {vQty > 0 ? ` (${vQty})` : ''}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Right Side: Rounded Dish Photo + Overlapping + ADD / - 1 + Stepper */}
                            <div className="flex flex-col items-center shrink-0 w-28 sm:w-32 pb-3">
                              <div className="relative w-28 h-28 sm:w-32 sm:h-32">
                                <div
                                  className={`w-full h-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-xs ${
                                    !variantInStock ? 'grayscale opacity-65' : ''
                                  }`}
                                >
                                  <ProductImage
                                    src={product.imageUrl}
                                    alt={product.name}
                                    category={product.category}
                                  />
                                </div>

                                {/* Overlapping ADD / Stepper button anchored to bottom edge of photo */}
                                <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 w-[92px] sm:w-[100px]">
                                  {!variantInStock ? (
                                    <div className="rounded-lg border border-slate-200 bg-white/95 px-1.5 py-1.5 text-center text-[10px] font-bold text-slate-500 shadow-sm leading-tight">
                                      Unavailable
                                    </div>
                                  ) : qty === 0 ? (
                                    <button
                                      type="button"
                                      disabled={disabled}
                                      onClick={() => onAdd(product, activeVariant?.id)}
                                      aria-label={`Add ${product.name} ${displayUnit} to cart`}
                                      className="w-full h-9 rounded-lg border border-emerald-600/35 bg-white hover:bg-emerald-50 text-[#0C831F] font-extrabold text-xs tracking-wide shadow-md shadow-black/10 inline-flex items-center justify-center gap-0.5 disabled:border-slate-200 disabled:text-slate-400 disabled:bg-slate-100 disabled:cursor-not-allowed cursor-pointer transition-colors"
                                    >
                                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                                      ADD
                                    </button>
                                  ) : (
                                    <div className="w-full h-9 rounded-lg bg-[#0C831F] text-white shadow-md shadow-emerald-950/20 flex items-center justify-between overflow-hidden">
                                      <button
                                        type="button"
                                        onClick={() => onUpdateQty(product.id, -1, activeVariant?.id)}
                                        aria-label={`Remove one ${product.name} ${displayUnit}`}
                                        className="h-full px-2.5 hover:bg-black/15 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                                      </button>
                                      <span className="text-xs font-extrabold font-mono tabular-nums">
                                        {qty}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={maxReached}
                                        onClick={() => onUpdateQty(product.id, 1, activeVariant?.id)}
                                        aria-label={`Add one more ${product.name} ${displayUnit}`}
                                        className="h-full px-2.5 hover:bg-black/15 inline-flex items-center justify-center disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                      >
                                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                              {!variantInStock && (
                                <span className="mt-4 text-[10px] font-semibold text-slate-500 text-center leading-tight">
                                  Currently Unavailable
                                </span>
                              )}
                            </div>
                          </div>

                          {!product.inStock && renderOutOfStockExtra && (
                            <div className="mt-3">{renderOutOfStockExtra(product)}</div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
