import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  History,
  ImagePlus,
  Loader2,
  PackageCheck,
  PackageX,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { Product, ProductUnitType, Shop } from '../../types';
import {
  adjustProductStockInSupabase,
  setProductExactStockInSupabase,
} from '../../services/stockService';
import { getStockStatus } from '../../utils/productHelpers';
import {
  UNIT_TYPE_OPTIONS,
  computeStockAnalytics,
  computeStockProgressPercent,
  formatStockNumber,
  formatStockWithUnit,
  getAvailableSellableUnits,
  getProductFoodType,
  getProductStockQuantity,
  getProductUnitType,
  getProductUnitValue,
  getQuickAddStepsForProduct,
  getUnitTypeMeta,
  roundStockNumber,
} from '../../utils/unitStock';
import { DietaryMark, ProductImage } from '../ProductImage';
import { SearchableSelect } from '../SearchableSelect';
import { useToast } from '../Toast';
import { StockHistoryModal } from './StockHistoryModal';
import { WebImagePicker } from './WebImagePicker';

interface StockAnalyticsTabProps {
  shop: Shop;
  products: Product[];
  onUpdateProduct: (product: Product) => void;
  onSyncProduct?: (product: Product) => void;
}

type StatusFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

export const StockAnalyticsTab: React.FC<StockAnalyticsTabProps> = ({
  shop,
  products,
  onUpdateProduct,
  onSyncProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [unitFilter, setUnitFilter] = useState<'all' | ProductUnitType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [customAddById, setCustomAddById] = useState<Record<string, string>>({});
  const [exactEditId, setExactEditId] = useState<string | null>(null);
  const [exactEditValue, setExactEditValue] = useState<string>('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [photoFinderProductId, setPhotoFinderProductId] = useState<string | null>(null);

  const missingImageProducts = useMemo(
    () => products.filter((p) => !p.imageUrl || !p.imageUrl.trim()),
    [products]
  );

  const activePhotoFinderProduct = useMemo(
    () =>
      photoFinderProductId
        ? products.find((p) => p.id === photoFinderProductId) || null
        : null,
    [photoFinderProductId, products]
  );

  const { showToast } = useToast();
  const isRestaurant = shop.businessType === 'restaurant';

  const analytics = useMemo(() => computeStockAnalytics(products), [products]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category || 'General'));
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter !== 'All' && (p.category || 'General') !== categoryFilter) {
          return false;
        }
        if (unitFilter !== 'all' && getProductUnitType(p) !== unitFilter) {
          return false;
        }
        if (statusFilter !== 'all') {
          const st = getStockStatus(p);
          if (statusFilter === 'out_of_stock' && st.kind !== 'out_of_stock') return false;
          if (statusFilter === 'low_stock' && st.kind !== 'low_stock') return false;
          if (statusFilter === 'in_stock' && st.kind !== 'in_stock' && st.kind !== 'untracked') {
            return false;
          }
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          getProductUnitType(p).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (kind: string) =>
          kind === 'out_of_stock' ? 0 : kind === 'low_stock' ? 1 : kind === 'in_stock' ? 2 : 3;
        const sa = getStockStatus(a);
        const sb = getStockStatus(b);
        if (rank(sa.kind) !== rank(sb.kind)) return rank(sa.kind) - rank(sb.kind);
        return a.name.localeCompare(b.name);
      });
  }, [products, searchQuery, statusFilter, unitFilter, categoryFilter]);

  const syncUpdatedProduct = (updated: Product) => {
    if (onSyncProduct) {
      onSyncProduct(updated);
    } else {
      onUpdateProduct(updated);
    }
  };

  const handleAddStockDelta = async (product: Product, rawDelta: number) => {
    const unitType = getProductUnitType(product);
    const meta = getUnitTypeMeta(unitType);
    const delta = meta.allowsDecimals
      ? roundStockNumber(rawDelta)
      : Math.floor(rawDelta);
    if (!Number.isFinite(delta) || delta === 0) return;

    setBusyProductId(product.id);
    try {
      const targetProd = product.trackStock ? product : { ...product, trackStock: true };
      const res = await adjustProductStockInSupabase({
        product: targetProd,
        changeQty: delta,
        reason: delta > 0 ? 'restock' : 'offline_sale',
        note: `${delta > 0 ? 'Added' : 'Removed'} ${formatStockWithUnit(Math.abs(delta), unitType)} via Stock & Analytics`,
      });
      syncUpdatedProduct(res.product);
      setCustomAddById((prev) => ({ ...prev, [product.id]: '' }));
      showToast({
        title: `${product.name} updated`,
        description: `Live stock is now ${formatStockWithUnit(getProductStockQuantity(res.product), unitType)}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Could not update stock',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBusyProductId(null);
    }
  };

  const handleSaveExactStock = async (product: Product) => {
    const unitType = getProductUnitType(product);
    const meta = getUnitTypeMeta(unitType);
    const parsed = Number(exactEditValue);
    if (!Number.isFinite(parsed) || parsed < 0) {
      showToast({
        title: 'Enter a valid quantity',
        description: `Please enter 0 or more (${meta.pluralLabel}).`,
        variant: 'error',
      });
      return;
    }
    const exactQty = meta.allowsDecimals
      ? roundStockNumber(parsed)
      : Math.floor(parsed);

    setBusyProductId(product.id);
    try {
      const res = await setProductExactStockInSupabase({
        product,
        exactQty,
        note: `Set exact stock to ${formatStockWithUnit(exactQty, unitType)}`,
      });
      syncUpdatedProduct(res.product);
      setExactEditId(null);
      setExactEditValue('');
      showToast({
        title: 'Stock saved',
        description: `${product.name} is now ${formatStockWithUnit(exactQty, unitType)}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Failed to set exact stock',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBusyProductId(null);
    }
  };

  const handleToggleAvailability = async (product: Product) => {
    const currentlyAvailable =
      typeof product.isInStock === 'boolean'
        ? product.isInStock
        : typeof product.isAvailable === 'boolean'
          ? product.isAvailable
          : product.inStock;
    const nextAvailable = !currentlyAvailable;
    setBusyProductId(product.id);
    try {
      onUpdateProduct({
        ...product,
        inStock: nextAvailable,
        isInStock: nextAvailable,
        isAvailable: nextAvailable,
      });
      showToast({
        title: nextAvailable ? `${product.name} marked In Stock` : `${product.name} marked Out of Stock`,
        description: 'Storefront updates automatically in real-time.',
        variant: nextAvailable ? 'success' : 'info',
      });
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Stock &amp; Analytics</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time unit-based inventory across {shop.name}. Add, adjust, or pause stock in 1 tap.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
        >
          <History className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          Stock Log History
        </button>
      </div>

      {/* Subtle Missing Photos Helper */}
      {missingImageProducts.length > 0 && (
        <div className="rounded-xl border border-orange-200 bg-orange-50/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white border border-orange-200 flex items-center justify-center shrink-0">
              <ImagePlus className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900">
                {missingImageProducts.length} {missingImageProducts.length === 1 ? 'item is' : 'items are'} missing a product photo
              </div>
              <div className="text-[11px] text-slate-600">
                Quickly pick free, royalty-free web photos in 1 tap.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPhotoFinderProductId(missingImageProducts[0].id)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] px-3.5 py-2 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
            Find photos for items without images
          </button>
        </div>
      )}

      {/* Top Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Total Products</span>
            <Boxes className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {analytics.totalProducts}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {analytics.trackedCount} tracked · {analytics.untrackedCount} manual
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-emerald-800">
            <span>In Stock</span>
            <PackageCheck className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0C831F] font-mono tabular-nums">
            {analytics.inStockCount}
          </div>
          <div className="mt-1 text-[11px] text-emerald-700">Live &amp; ready to order</div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-amber-800">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {analytics.lowStockCount}
          </div>
          <div className="mt-1 text-[11px] text-amber-700">Needs restocking soon</div>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-rose-800">
            <span>Out of Stock</span>
            <PackageX className="w-4 h-4 text-rose-600" aria-hidden="true" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-rose-700 font-mono tabular-nums">
            {analytics.outOfStockCount}
          </div>
          <div className="mt-1 text-[11px] text-rose-700">Hidden or marked unavailable</div>
        </div>
      </div>

      {/* Unit & Category Breakdown Pills */}
      {analytics.unitBreakdown.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Unit Breakdown
            </span>
            {unitFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setUnitFilter('all')}
                className="text-[11px] font-semibold text-[#FF6B00] hover:underline cursor-pointer"
              >
                Show all units
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {analytics.unitBreakdown.map((u) => {
              const active = unitFilter === u.unitType;
              return (
                <button
                  key={u.unitType}
                  type="button"
                  onClick={() => setUnitFilter(active ? 'all' : u.unitType)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#FF6B00] bg-[#FFF7ED] text-[#CC5500]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="capitalize">{u.label}</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200/80 text-slate-600">
                    {u.count}
                  </span>
                  {u.totalQty > 0 && (
                    <span className="text-[11px] font-mono text-slate-500">
                      ({formatStockWithUnit(u.totalQty, u.unitType)})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search, Quick Filter Chips & Unit/Category Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-5">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products, brands, or units..."
              aria-label="Search stock items"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-8 py-2 text-sm focus:bg-white focus:outline-none focus:border-[#FF6B00]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by unit type"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value as 'all' | ProductUnitType)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="all">All Units</option>
              {UNIT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            {categories.length > 5 ? (
              <SearchableSelect
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={categories.map((c) => ({ value: c, label: c === 'All' ? 'All Categories' : c }))}
                placeholder="All Categories"
                searchPlaceholder="Search category..."
                emptyText="No matching categories"
              />
            ) : (
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:outline-none focus:border-[#FF6B00]"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${analytics.totalProducts})` },
              { id: 'low_stock', label: `Low Stock (${analytics.lowStockCount})` },
              { id: 'out_of_stock', label: `Out of Stock (${analytics.outOfStockCount})` },
              { id: 'in_stock', label: `In Stock (${analytics.inStockCount})` },
            ] as const
          ).map((chip) => {
            const active = statusFilter === chip.id;
            const activeClass =
              chip.id === 'low_stock'
                ? 'bg-amber-600 text-white border-amber-600'
                : chip.id === 'out_of_stock'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : chip.id === 'in_stock'
                    ? 'bg-[#0C831F] text-white border-[#0C831F]'
                    : 'bg-slate-900 text-white border-slate-900';
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? activeClass
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Card-Based Stock Management Grid */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white py-14 px-6 text-center">
          <Boxes className="w-8 h-8 text-slate-300 mx-auto mb-2.5" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-700">No products match your filters</p>
          <p className="text-xs text-slate-500 mt-1">
            Try clearing your search or switching unit/status filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
              setUnitFilter('all');
              setCategoryFilter('All');
            }}
            className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((product) => {
            const status = getStockStatus(product);
            const unitType = getProductUnitType(product);
            const unitMeta = getUnitTypeMeta(unitType);
            const unitValue = getProductUnitValue(product);
            const currentQty = getProductStockQuantity(product);
            const threshold = Math.max(0, roundStockNumber(Number(product.lowStockThreshold ?? 5)));
            const progressPct = product.trackStock
              ? computeStockProgressPercent(currentQty, threshold, unitValue)
              : status.kind === 'out_of_stock'
                ? 0
                : 100;
            const sellableUnits = getAvailableSellableUnits(product);
            const quickSteps = getQuickAddStepsForProduct(product);
            const isBusy = busyProductId === product.id;
            const isEditingExact = exactEditId === product.id;
            const customAddVal = customAddById[product.id] ?? '';
            const foodType = getProductFoodType(product);
            const isAvailable =
              typeof product.isInStock === 'boolean'
                ? product.isInStock
                : typeof product.isAvailable === 'boolean'
                  ? product.isAvailable
                  : product.inStock;

            const statusBadgeClass =
              status.kind === 'out_of_stock'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : status.kind === 'low_stock'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-[#0C831F] border-emerald-200';
            const barClass =
              status.kind === 'out_of_stock'
                ? 'bg-rose-500'
                : status.kind === 'low_stock'
                  ? 'bg-amber-500'
                  : 'bg-[#0C831F]';

            return (
              <article
                key={product.id}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-3.5 hover:border-slate-300 transition-colors"
              >
                {/* Card Header: Photo + Name + Category + Veg/Non-Veg/Egg */}
                <div className="flex items-start gap-3">
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0 group">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      category={product.category}
                    />
                    {(!product.imageUrl || !product.imageUrl.trim()) && (
                      <button
                        type="button"
                        onClick={() => setPhotoFinderProductId(product.id)}
                        title={`Find free photo for ${product.name}`}
                        aria-label={`Find free photo for ${product.name}`}
                        className="absolute inset-0 bg-black/35 hover:bg-black/50 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isRestaurant && <DietaryMark dietary={foodType} size="sm" />}
                      <h3 className="text-sm font-bold text-slate-900 truncate">{product.name}</h3>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {product.category}
                      </span>
                      <span className="inline-flex items-center rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                        {product.unit}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 whitespace-nowrap ${statusBadgeClass}`}
                  >
                    {status.kind === 'out_of_stock'
                      ? 'Out of Stock'
                      : status.kind === 'low_stock'
                        ? 'Low Stock'
                        : 'In Stock'}
                  </span>
                </div>

                {/* Current Stock Prominent Display + Progress Bar */}
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">Current Stock</span>
                    <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                      {product.trackStock
                        ? formatStockWithUnit(currentQty, unitType)
                        : isAvailable
                          ? 'Manual · Available'
                          : 'Manual · Unavailable'}
                    </span>
                  </div>
                  {product.trackStock && (
                    <>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          Alert at {formatStockWithUnit(threshold, unitType)}
                        </span>
                        {unitValue !== 1 && Number.isFinite(sellableUnits) && (
                          <span className="font-medium text-slate-600">
                            {sellableUnits} {sellableUnits === 1 ? 'pack' : 'packs'} ({formatStockNumber(unitValue)} {unitMeta.shortLabel} ea)
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Quick "+ Add Stock" Controls */}
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {quickSteps.map((step) => (
                      <button
                        key={step.label}
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAddStockDelta(product, step.delta)}
                        className="inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 text-xs font-bold text-[#0C831F] disabled:opacity-50 cursor-pointer transition-colors min-h-[34px]"
                      >
                        {step.label}
                      </button>
                    ))}
                  </div>

                  {/* Custom Add Input */}
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min={unitMeta.allowsDecimals ? '0.1' : '1'}
                        step={unitMeta.allowsDecimals ? '0.1' : '1'}
                        value={customAddVal}
                        onChange={(e) =>
                          setCustomAddById((prev) => ({ ...prev, [product.id]: e.target.value }))
                        }
                        placeholder={`Add custom (${unitMeta.shortLabel})`}
                        aria-label={`Custom stock to add for ${product.name}`}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 pr-10 py-1.5 text-xs font-mono focus:outline-none focus:border-[#0C831F] min-h-[34px]"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                        {unitMeta.shortLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || !customAddVal || Number(customAddVal) <= 0}
                      onClick={() => void handleAddStockDelta(product, Number(customAddVal))}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0C831F] hover:bg-[#096c19] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-45 cursor-pointer transition-colors min-h-[34px] whitespace-nowrap"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      Add
                    </button>
                  </div>
                </div>

                {/* Inline "Set Exact Stock" editor */}
                {isEditingExact && (
                  <div className="rounded-lg border border-[#FED7AA] bg-[#FFF7ED] p-2.5 space-y-2">
                    <label className="block text-[11px] font-bold text-[#9A3412]">
                      Set Exact Stock ({unitMeta.pluralLabel})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={unitMeta.allowsDecimals ? '0.01' : '1'}
                        value={exactEditValue}
                        onChange={(e) => setExactEditValue(e.target.value)}
                        autoFocus
                        className="flex-1 rounded-md border border-orange-200 bg-white px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveExactStock(product)}
                        className="rounded-md bg-[#FF6B00] hover:bg-[#E65A00] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExactEditId(null);
                          setExactEditValue('');
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Card Footer: Set Exact Stock + Out of Stock Toggle */}
                <div className="mt-auto pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      if (isEditingExact) {
                        setExactEditId(null);
                        setExactEditValue('');
                      } else {
                        setExactEditId(product.id);
                        setExactEditValue(String(currentQty));
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer min-h-[34px]"
                  >
                    <SlidersHorizontal className="w-3 h-3 text-slate-500" aria-hidden="true" />
                    Set Exact Stock
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleAvailability(product)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer min-h-[34px] transition-colors ${
                      isAvailable
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'border-emerald-200 bg-emerald-50 text-[#0C831F] hover:bg-emerald-100'
                    }`}
                  >
                    {isAvailable ? (
                      <>
                        <PackageX className="w-3 h-3" aria-hidden="true" />
                        Mark Out of Stock
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Mark Available
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <StockHistoryModal
        open={historyOpen}
        storeId={shop.id}
        products={products}
        onClose={() => setHistoryOpen(false)}
      />

      {/* Bulk Missing-Photo Free Web Image Finder Modal */}
      {activePhotoFinderProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Find free photos for items without images"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Find Free Photos
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  Selecting photo for{' '}
                  <span className="font-semibold text-slate-800">
                    {activePhotoFinderProduct.name}
                  </span>
                  {missingImageProducts.length > 0 && (
                    <span> · {missingImageProducts.length} remaining without image</span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoFinderProductId(null)}
                aria-label="Close bulk photo finder"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {missingImageProducts.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {missingImageProducts.map((item) => {
                  const active = item.id === activePhotoFinderProduct.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPhotoFinderProductId(item.id)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#FF6B00] border-[#FF6B00] text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
            )}

            <WebImagePicker
              key={activePhotoFinderProduct.id}
              initialQuery={activePhotoFinderProduct.name}
              foodType={getProductFoodType(activePhotoFinderProduct)}
              selectedUrl={activePhotoFinderProduct.imageUrl}
              onSelect={(candidate) => {
                const updated: Product = {
                  ...activePhotoFinderProduct,
                  imageUrl: candidate.full_url,
                };
                onUpdateProduct(updated);
                showToast({
                  title: `Photo saved for ${activePhotoFinderProduct.name}`,
                  description: `Photo by ${candidate.photographer}`,
                  variant: 'success',
                });
                const nextMissing = missingImageProducts.find(
                  (p) => p.id !== activePhotoFinderProduct.id
                );
                setPhotoFinderProductId(nextMissing ? nextMissing.id : null);
              }}
            />

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  const idx = missingImageProducts.findIndex(
                    (p) => p.id === activePhotoFinderProduct.id
                  );
                  if (missingImageProducts.length <= 1) {
                    setPhotoFinderProductId(null);
                  } else {
                    const next = missingImageProducts[(idx + 1) % missingImageProducts.length];
                    setPhotoFinderProductId(next.id);
                  }
                }}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Skip this item →
              </button>
              <button
                type="button"
                onClick={() => setPhotoFinderProductId(null)}
                className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
