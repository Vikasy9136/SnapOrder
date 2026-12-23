import React, { useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { uploadMediaFile } from '../../lib/mediaUpload';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { DietaryType, Product, Shop } from '../../types';
import { formatINR } from '../../utils/commerce';
import { DietaryMark, ProductImage } from '../ProductImage';
import { useToast } from '../Toast';

interface ProductsTabProps {
  shop: Shop;
  products: Product[];
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
}

interface ProductFormState {
  id?: string;
  name: string;
  category: string;
  description: string;
  price: string;
  unit: string;
  imageUrl: string;
  dietary: DietaryType;
  inStock: boolean;
  isBestseller: boolean;
}

export const ProductsTab: React.FC<ProductsTabProps> = ({
  shop,
  products,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
}) => {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const { showToast } = useToast();
  const [form, setForm] = useState<ProductFormState>({
    name: '',
    category: shop.businessType === 'restaurant' ? 'Signature Curries' : 'Staples & Rice',
    description: '',
    price: '',
    unit: shop.businessType === 'restaurant' ? 'Serves 1' : '1 kg',
    imageUrl: '',
    dietary: shop.businessType === 'restaurant' ? 'veg' : 'na',
    inStock: true,
    isBestseller: false,
  });

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set)];
  }, [products]);

  const filtered = useMemo(
    () =>
      categoryFilter === 'All'
        ? products
        : products.filter((p) => p.category === categoryFilter),
    [products, categoryFilter]
  );

  const openNew = () => {
    setForm({
      name: '',
      category: categories[1] || (shop.businessType === 'restaurant' ? 'Mains' : 'Groceries'),
      description: '',
      price: '',
      unit: shop.businessType === 'restaurant' ? 'Serves 1' : '1 pc',
      imageUrl: '',
      dietary: shop.businessType === 'restaurant' ? 'veg' : 'na',
      inStock: true,
      isBestseller: false,
    });
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    setForm({
      id: product.id,
      name: product.name,
      category: product.category,
      description: product.description,
      price: String(product.price),
      unit: product.unit,
      imageUrl: product.imageUrl || '',
      dietary: product.dietary,
      inStock: product.inStock,
      isBestseller: !!product.isBestseller,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Math.max(0, Number(form.price) || 0);
    if (!form.name.trim() || numericPrice <= 0) return;

    if (form.id) {
      const existing = products.find((p) => p.id === form.id);
      if (!existing) return;
      onUpdateProduct({
        ...existing,
        name: form.name.trim(),
        category: form.category.trim() || 'General',
        description: form.description.trim(),
        price: numericPrice,
        unit: form.unit.trim() || '1 pc',
        imageUrl: form.imageUrl.trim() || undefined,
        dietary: form.dietary,
        inStock: form.inStock,
        isBestseller: form.isBestseller,
      });
    } else {
      onAddProduct({
        id: `p-${Date.now()}`,
        shopId: shop.id,
        name: form.name.trim(),
        category: form.category.trim() || 'General',
        description: form.description.trim(),
        price: numericPrice,
        unit: form.unit.trim() || '1 pc',
        imageUrl: form.imageUrl.trim() || undefined,
        dietary: form.dietary,
        inStock: form.inStock,
        isBestseller: form.isBestseller,
      });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {shop.businessType === 'restaurant' ? 'Menu Manager' : 'Product Catalog'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Add items, edit prices, or flip stock status in one tap. Changes reflect immediately in your storefront.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] transition-colors self-start sm:self-auto whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add {shop.businessType === 'restaurant' ? 'Dish' : 'Product'}
        </button>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
              categoryFilter === cat
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Products Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4">Availability</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((product) => (
                <tr key={product.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-50">
                        <ProductImage
                          src={product.imageUrl}
                          alt={product.name}
                          category={product.category}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {shop.businessType === 'restaurant' && <DietaryMark dietary={product.dietary} />}
                          <span className="font-semibold text-slate-900 truncate">{product.name}</span>
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-xs">{product.unit}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{product.category}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {formatINR(product.price)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onUpdateProduct({ ...product, inStock: !product.inStock })}
                      className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                        product.inStock
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {product.inStock ? 'In Stock' : 'Out of Stock'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(product)}
                        className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        aria-label={`Edit ${product.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProduct(product.id)}
                        className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                        aria-label={`Delete ${product.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Item' : 'Add New Item'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Name *
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    id="prod-cat"
                    type="text"
                    required
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700 mb-1">
                    Price (₹) *
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min={1}
                    required
                    value={form.price}
                    onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                    Unit / Portion
                  </label>
                  <input
                    id="prod-unit"
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                {shop.businessType === 'restaurant' && (
                  <div>
                    <label htmlFor="prod-diet" className="block text-xs font-semibold text-slate-700 mb-1">
                      Dietary Type
                    </label>
                    <select
                      id="prod-diet"
                      value={form.dietary}
                      onChange={(e) => setForm((p) => ({ ...p, dietary: e.target.value as DietaryType }))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="non_veg">Non-Vegetarian</option>
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  id="prod-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="prod-img" className="block text-xs font-semibold text-slate-700">
                    Image URL (optional)
                  </label>
                  {isSupabaseConfigured && (
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0C831F] hover:underline cursor-pointer">
                      {uploadingImage ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Upload className="w-3 h-3" aria-hidden="true" />
                          Upload to Storage
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingImage}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setUploadingImage(true);
                          try {
                            const res = await uploadMediaFile(file, 'products', shop.slug);
                            setForm((p) => ({ ...p, imageUrl: res.url }));
                            showToast({ title: 'Product image uploaded', variant: 'success' });
                          } catch (err) {
                            showToast({
                              title: 'Upload failed',
                              description:
                                err instanceof Error
                                  ? err.message
                                  : 'You can paste an image URL instead.',
                              variant: 'error',
                            });
                          } finally {
                            setUploadingImage(false);
                          }
                        }}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
                <input
                  id="prod-img"
                  type="text"
                  value={form.imageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder={isSupabaseConfigured ? 'Upload above or paste image URL...' : 'https://... or /src/assets/images/...'}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div className="flex items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.inStock}
                    onChange={(e) => setForm((p) => ({ ...p, inStock: e.target.checked }))}
                    className="accent-[#FF6B00]"
                  />
                  In Stock
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isBestseller}
                    onChange={(e) => setForm((p) => ({ ...p, isBestseller: e.target.checked }))}
                    className="accent-[#FF6B00]"
                  />
                  Bestseller
                </label>
              </div>
              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF6B00] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
                >
                  Save Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
