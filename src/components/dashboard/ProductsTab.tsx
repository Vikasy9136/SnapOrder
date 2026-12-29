import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SearchableSelect } from '../SearchableSelect';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  History,
  Image as ImageIcon,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  contributeManualMasterImage,
  findProductImage,
  lookupCachedMasterImage,
  uploadStoreProductImage,
} from '../../services/productImageService';
import { adjustProductStockInSupabase } from '../../services/stockService';
import type { DietaryType, Product, ProductVariant, Shop } from '../../types';
import { formatINR } from '../../utils/commerce';
import {
  createVariantId,
  getProductPriceRange,
  getVariantPresetsForBusinessType,
  hasProductVariants,
  moveVariantInList,
  normalizeProductVariants,
  syncProductBaseFromVariants,
} from '../../utils/variants';
import {
  detectDietaryType,
  detectProductCategory,
  extractUnitFromProductName,
  filterAndSortInventoryProducts,
  generateProductDescription,
  getCategoryPresets,
  getStockStatus,
  getUnitPresetsForBusinessType,
  type StockFilterOption,
  type StockSortOption,
} from '../../utils/productHelpers';
import {
  blobToDataUrl,
  compressProductImage,
  formatBytesCompact,
  isLikelyMobileDevice,
  shouldDefaultShareToMaster,
  validateRawProductImageFile,
  type CompressedProductImage,
} from '../../utils/productImageUpload';
import { DietaryMark, ProductImage } from '../ProductImage';
import { useToast } from '../Toast';
import { CameraCaptureModal } from './CameraCaptureModal';
import { StockHistoryModal } from './StockHistoryModal';
import { WebImagePicker } from './WebImagePicker';
import type { ProductUnitType } from '../../types';
import {
  UNIT_TYPE_OPTIONS,
  foodTypeToDietary,
  formatSellingUnitBadge,
  formatStockNumber,
  formatStockWithUnit,
  getProductStockQuantity,
  getProductUnitType,
  getProductUnitValue,
  getUnitTypeMeta,
  inferUnitFromLabel,
  normalizeFoodType,
  roundStockNumber,
} from '../../utils/unitStock';

interface ProductsTabProps {
  shop: Shop;
  products: Product[];
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onSyncProduct?: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
}

interface ProductFormState {
  id?: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  price: string;
  unit: string;
  unitType: ProductUnitType;
  unitValue: string;
  imageUrl: string;
  dietary: DietaryType;
  inStock: boolean;
  trackStock: boolean;
  stockQty: string;
  lowStockThreshold: string;
  isBestseller: boolean;
  useVariants: boolean;
  variants: Array<{
    id: string;
    label: string;
    price: string;
    mrp: string;
    stockQty: string;
    inStock: boolean;
    isDefault: boolean;
  }>;
}

interface AutoImageStatus {
  kind: 'cached' | 'fetched' | 'not_found';
  message: string;
}

interface BulkStockModalState {
  product: Product;
  mode: 'offline_sale' | 'restock';
  qty: string;
  note: string;
}

export const ProductsTab: React.FC<ProductsTabProps> = ({
  shop,
  products,
  onAddProduct,
  onUpdateProduct,
  onSyncProduct,
  onDeleteProduct,
}) => {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<StockFilterOption>('all');
  const [sortBy, setSortBy] = useState<StockSortOption>('low_first');
  const [modalOpen, setModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [bulkModal, setBulkModal] = useState<BulkStockModalState | null>(null);
  const [busyStockId, setBusyStockId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [findingImage, setFindingImage] = useState(false);
  const [webPickerOpen, setWebPickerOpen] = useState(false);
  const [autoImageStatus, setAutoImageStatus] = useState<AutoImageStatus | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [compressionMeta, setCompressionMeta] = useState<string | null>(null);
  const [shareToMaster, setShareToMaster] = useState<boolean>(() =>
    shouldDefaultShareToMaster(shop.businessType)
  );

  // Dedicated hidden file inputs: camera (capture="environment") vs gallery (no capture)
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const localPreviewRef = useRef<string | null>(null);
  const uploadSeqRef = useRef(0);
  const lastUploadWasManualRef = useRef(false);
  const contributedUrlRef = useRef<string | null>(null);

  // Manual override flags so 400ms auto-detection never fights user choices
  const manualCategoryRef = useRef(false);
  const manualUnitRef = useRef(false);
  const manualDescRef = useRef(false);
  const manualDietaryRef = useRef(false);
  const manualShareRef = useRef(false);

  const revokeLocalPreview = () => {
    if (localPreviewRef.current) {
      URL.revokeObjectURL(localPreviewRef.current);
      localPreviewRef.current = null;
    }
    setLocalPreviewUrl(null);
  };

  useEffect(() => {
    return () => {
      if (localPreviewRef.current) {
        URL.revokeObjectURL(localPreviewRef.current);
        localPreviewRef.current = null;
      }
    };
  }, []);

  const isMobile = useMemo(() => isLikelyMobileDevice(), []);

  const { showToast } = useToast();

  const defaultCategory =
    shop.businessType === 'restaurant' ? 'Main Course' : 'Staples & Grains';

  const [form, setForm] = useState<ProductFormState>({
    name: '',
    brand: '',
    category: defaultCategory,
    description: '',
    price: '',
    unit: shop.businessType === 'restaurant' ? 'Full Plate' : '1 pc',
    unitType: shop.businessType === 'restaurant' ? 'plate' : 'piece',
    unitValue: '1',
    imageUrl: '',
    dietary: shop.businessType === 'restaurant' ? 'veg' : 'na',
    inStock: true,
    trackStock: shop.businessType !== 'restaurant',
    stockQty: '10',
    lowStockThreshold: '5',
    isBestseller: false,
    useVariants: false,
    variants: [],
  });

  const isRestaurant = shop.businessType === 'restaurant';

  const unitPresets = useMemo(
    () => getUnitPresetsForBusinessType(shop.businessType),
    [shop.businessType]
  );

  const variantPresets = useMemo(
    () => getVariantPresetsForBusinessType(shop.businessType),
    [shop.businessType]
  );

  const existingCategories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return Array.from(set);
  }, [products]);

  const categoryFilterTabs = useMemo(
    () => ['All', ...existingCategories],
    [existingCategories]
  );

  const categoryOptions = useMemo(
    () => getCategoryPresets(shop.businessType, existingCategories),
    [shop.businessType, existingCategories]
  );

  const stockCounts = useMemo(() => {
    let low = 0;
    let out = 0;
    let inStock = 0;
    for (const p of products) {
      const s = getStockStatus(p);
      if (s.kind === 'low_stock') low += 1;
      else if (s.kind === 'out_of_stock') out += 1;
      else inStock += 1;
    }
    return { all: products.length, low, out, inStock };
  }, [products]);

  const filtered = useMemo(
    () =>
      filterAndSortInventoryProducts(products, {
        categoryFilter,
        stockFilter,
        sortBy,
      }),
    [products, categoryFilter, stockFilter, sortBy]
  );

  // Debounced (400ms) auto-category, auto-unit extraction, and auto-description
  useEffect(() => {
    if (!modalOpen || form.id) return;
    const name = form.name.trim();
    if (name.length < 3) return;

    const timer = window.setTimeout(() => {
      const detectedCat = !manualCategoryRef.current
        ? detectProductCategory(name, form.brand, shop.businessType)
        : null;
      const extractedUnit = !manualUnitRef.current
        ? extractUnitFromProductName(name)
        : null;

      const detectedDietary =
        shop.businessType === 'restaurant' && !manualDietaryRef.current
          ? detectDietaryType(name)
          : null;

      setForm((prev) => {
        const nextCat = detectedCat || prev.category;
        const nextUnit = extractedUnit || prev.unit;
        const inferredUnit = extractedUnit ? inferUnitFromLabel(extractedUnit) : null;
        const nextDietary = detectedDietary || prev.dietary;
        const nextDesc =
          !manualDescRef.current && nextCat
            ? generateProductDescription({
                name: prev.name,
                brand: prev.brand,
                category: nextCat,
                unit: nextUnit,
                businessType: shop.businessType,
              })
            : prev.description;

        if (
          nextCat === prev.category &&
          nextUnit === prev.unit &&
          nextDesc === prev.description &&
          nextDietary === prev.dietary
        ) {
          return prev;
        }
        return {
          ...prev,
          category: nextCat,
          unit: nextUnit,
          ...(inferredUnit
            ? {
                unitType: inferredUnit.unitType,
                unitValue: String(inferredUnit.unitValue),
              }
            : {}),
          dietary: nextDietary,
          description: nextDesc,
        };
      });
      if (!manualShareRef.current && detectedCat) {
        setShareToMaster(shouldDefaultShareToMaster(shop.businessType, detectedCat));
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [form.name, form.brand, form.id, modalOpen, shop.businessType]);

  const applyStockProductUpdate = (updated: Product) => {
    if (onSyncProduct) {
      onSyncProduct(updated);
    } else {
      onUpdateProduct(updated);
    }
  };

  const handleQuickStockChange = async (
    product: Product,
    changeQty: number,
    reason: 'offline_sale' | 'restock',
    note?: string
  ) => {
    setBusyStockId(product.id);
    try {
      const res = await adjustProductStockInSupabase({
        product,
        changeQty,
        reason,
        note,
      });
      applyStockProductUpdate(res.product);
      const status = getStockStatus(res.product);
      showToast({
        title:
          reason === 'offline_sale'
            ? `${product.name}: ${Math.abs(changeQty)} sold offline`
            : `${product.name}: +${changeQty} restocked`,
        description:
          status.kind === 'out_of_stock'
            ? 'Marked Out of Stock automatically on storefront.'
            : `Live stock is now ${res.product.stockQty ?? 0}.`,
        variant: status.kind === 'out_of_stock' ? 'info' : 'success',
      });
    } catch (err) {
      showToast({
        title: 'Stock update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBusyStockId(null);
    }
  };

  const openNew = () => {
    const initialCategory = categoryOptions[0] || defaultCategory;
    manualCategoryRef.current = false;
    manualUnitRef.current = false;
    manualDescRef.current = false;
    manualDietaryRef.current = false;
    manualShareRef.current = false;
    lastUploadWasManualRef.current = false;
    contributedUrlRef.current = null;
    uploadSeqRef.current += 1;
    revokeLocalPreview();
    setCompressionMeta(null);
    setUploadingImage(false);
    setShareToMaster(shouldDefaultShareToMaster(shop.businessType, initialCategory));
    setForm({
      name: '',
      brand: '',
      category: initialCategory,
      description: '',
      price: '',
      unit: shop.businessType === 'restaurant' ? 'Full Plate' : '1 pc',
      unitType: shop.businessType === 'restaurant' ? 'plate' : 'piece',
      unitValue: '1',
      imageUrl: '',
      dietary: shop.businessType === 'restaurant' ? 'veg' : 'na',
      inStock: true,
      trackStock: shop.businessType !== 'restaurant',
      stockQty: '10',
      lowStockThreshold: '5',
      isBestseller: false,
      useVariants: false,
      variants: [],
    });
    setAutoImageStatus(null);
    setWebPickerOpen(false);
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    manualCategoryRef.current = true;
    manualUnitRef.current = true;
    manualDescRef.current = Boolean(product.description?.trim());
    manualDietaryRef.current = true;
    manualShareRef.current = false;
    lastUploadWasManualRef.current = false;
    contributedUrlRef.current = null;
    uploadSeqRef.current += 1;
    revokeLocalPreview();
    setCompressionMeta(null);
    setUploadingImage(false);
    setWebPickerOpen(false);
    setShareToMaster(shouldDefaultShareToMaster(shop.businessType, product.category));
    const existingVariants = hasProductVariants(product)
      ? product.variants!.map((v) => ({
          id: v.id,
          label: v.label,
          price: String(v.price),
          mrp: v.mrp ? String(v.mrp) : '',
          stockQty: v.stockQty !== undefined ? String(v.stockQty) : '10',
          inStock: v.inStock,
          isDefault: Boolean(v.isDefault),
        }))
      : [];
    setForm({
      id: product.id,
      name: product.name,
      brand: product.brand || '',
      category: product.category,
      description: product.description,
      price: String(product.price),
      unit: product.unit,
      unitType: getProductUnitType(product),
      unitValue: String(getProductUnitValue(product)),
      imageUrl: product.imageUrl || '',
      dietary: foodTypeToDietary(normalizeFoodType(product.foodType, product.dietary)),
      inStock: product.inStock,
      trackStock: Boolean(product.trackStock),
      stockQty: String(getProductStockQuantity(product)),
      lowStockThreshold: String(Math.max(0, roundStockNumber(Number(product.lowStockThreshold ?? 5)))),
      isBestseller: !!product.isBestseller,
      useVariants: existingVariants.length > 0,
      variants: existingVariants,
    });
    setAutoImageStatus(null);
    setModalOpen(true);
  };

  const addVariantRow = (label = '', suggestedPrice = '') => {
    setForm((prev) => {
      const nextId = createVariantId(label || 'size', prev.variants.length);
      const isFirst = prev.variants.length === 0;
      return {
        ...prev,
        useVariants: true,
        variants: [
          ...prev.variants,
          {
            id: nextId,
            label,
            price: suggestedPrice || (isFirst ? prev.price : ''),
            mrp: '',
            stockQty: prev.stockQty || '10',
            inStock: true,
            isDefault: isFirst,
          },
        ],
      };
    });
  };

  const applyVariantTemplateGroup = (labels: string[]) => {
    setForm((prev) => {
      const existingLabels = new Set(prev.variants.map((v) => v.label.trim().toLowerCase()));
      const additions = labels
        .filter((lbl) => !existingLabels.has(lbl.toLowerCase()))
        .map((lbl, idx) => ({
          id: createVariantId(lbl, prev.variants.length + idx),
          label: lbl,
          price: idx === 0 && prev.variants.length === 0 ? prev.price : '',
          mrp: '',
          stockQty: prev.stockQty || '10',
          inStock: true,
          isDefault: prev.variants.length === 0 && idx === 0,
        }));
      return {
        ...prev,
        useVariants: true,
        variants: [...prev.variants, ...additions],
      };
    });
  };

  const updateVariantRow = (
    id: string,
    patch: Partial<ProductFormState['variants'][number]>
  ) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => {
        if (patch.isDefault) {
          return { ...v, isDefault: v.id === id };
        }
        return v.id === id ? { ...v, ...patch } : v;
      }),
    }));
  };

  const removeVariantRow = (id: string) => {
    setForm((prev) => {
      const next = prev.variants.filter((v) => v.id !== id);
      if (next.length > 0 && !next.some((v) => v.isDefault)) {
        next[0] = { ...next[0], isDefault: true };
      }
      return { ...prev, variants: next };
    });
  };

  const moveVariantRow = (id: string, direction: 'up' | 'down') => {
    setForm((prev) => {
      const idx = prev.variants.findIndex((v) => v.id === id);
      if (idx < 0) return prev;
      return { ...prev, variants: moveVariantInList(prev.variants, idx, direction) };
    });
  };

  const closeProductModal = () => {
    uploadSeqRef.current += 1;
    revokeLocalPreview();
    setUploadingImage(false);
    setCameraModalOpen(false);
    setModalOpen(false);
  };

  const uploadCompressedProductPhoto = async (
    compressed: CompressedProductImage,
    origin: 'camera' | 'gallery'
  ) => {
    const seq = uploadSeqRef.current + 1;
    uploadSeqRef.current = seq;

    // Show instant local preview before upload completes
    revokeLocalPreview();
    const previewUrl = URL.createObjectURL(compressed.file);
    localPreviewRef.current = previewUrl;
    setLocalPreviewUrl(previewUrl);
    setCompressionMeta(
      `${compressed.width}×${compressed.height} · ${formatBytesCompact(compressed.compressedSize)}`
    );
    setAutoImageStatus(null);
    setUploadingImage(true);

    try {
      if (!isSupabaseConfigured) {
        const dataUrl = await blobToDataUrl(compressed.file);
        if (uploadSeqRef.current !== seq) return;
        setForm((p) => ({ ...p, imageUrl: dataUrl }));
        revokeLocalPreview();
        lastUploadWasManualRef.current = false;
        setAutoImageStatus({
          kind: 'fetched',
          message: `Optimized (${formatBytesCompact(compressed.originalSize)} → ${formatBytesCompact(compressed.compressedSize)}). Saved for preview.`,
        });
        showToast({
          title: origin === 'camera' ? 'Photo captured & optimized' : 'Photo optimized',
          description: 'Connect Supabase Storage to save photos permanently online.',
          variant: 'info',
        });
        return;
      }

      const uploaded = await uploadStoreProductImage({
        file: compressed.file,
        storeId: shop.id,
        storeSlug: shop.slug,
        productName: form.name.trim() || 'product',
      });

      if (uploadSeqRef.current !== seq) return;

      setForm((p) => ({ ...p, imageUrl: uploaded.url }));
      revokeLocalPreview();
      lastUploadWasManualRef.current = true;

      if (shareToMaster && form.name.trim()) {
        const shared = await contributeManualMasterImage({
          productName: form.name,
          brand: form.brand,
          imageUrl: uploaded.url,
        });
        if (shared) {
          contributedUrlRef.current = uploaded.url;
        }
      }

      const savedMsg = `Uploaded (${formatBytesCompact(compressed.originalSize)} → ${formatBytesCompact(compressed.compressedSize)})`;
      setAutoImageStatus({
        kind: 'fetched',
        message: uploaded.fallbackUsed
          ? `${savedMsg}. Saved to backup media bucket.`
          : `${savedMsg} to product-images Storage.`,
      });
      showToast({
        title: origin === 'camera' ? 'Camera photo uploaded!' : 'Gallery photo uploaded!',
        description:
          compressed.originalSize > compressed.compressedSize
            ? `Compressed ${formatBytesCompact(compressed.originalSize)} → ${formatBytesCompact(compressed.compressedSize)}`
            : undefined,
        variant: 'success',
      });
    } catch (err) {
      if (uploadSeqRef.current !== seq) return;
      revokeLocalPreview();
      setCompressionMeta(null);
      showToast({
        title: 'Photo upload failed',
        description:
          err instanceof Error ? err.message : 'Please try again or paste an image URL.',
        variant: 'error',
      });
    } finally {
      if (uploadSeqRef.current === seq) {
        setUploadingImage(false);
      }
    }
  };

  const handleSelectedFile = async (file: File, origin: 'camera' | 'gallery') => {
    const validationError = validateRawProductImageFile(file);
    if (validationError) {
      showToast({ title: 'Invalid photo', description: validationError, variant: 'error' });
      return;
    }

    setUploadingImage(true);
    try {
      const compressed = await compressProductImage(file, {
        productName: form.name.trim() || 'product',
      });
      await uploadCompressedProductPhoto(compressed, origin);
    } catch (err) {
      setUploadingImage(false);
      showToast({
        title: 'Could not process photo',
        description: err instanceof Error ? err.message : 'Try capturing a JPG or PNG image.',
        variant: 'error',
      });
    }
  };

  const handleTriggerCamera = () => {
    if (uploadingImage || findingImage) return;
    if (isMobile) {
      cameraInputRef.current?.click();
    } else {
      setCameraModalOpen(true);
    }
  };

  const handleRemoveImage = () => {
    uploadSeqRef.current += 1;
    revokeLocalPreview();
    setUploadingImage(false);
    setCompressionMeta(null);
    setAutoImageStatus(null);
    lastUploadWasManualRef.current = false;
    contributedUrlRef.current = null;
    setForm((p) => ({ ...p, imageUrl: '' }));
  };

  const handleAutoWriteDescription = () => {
    if (!form.name.trim()) {
      showToast({
        title: 'Enter product name first',
        description: 'Type an item name to generate a description automatically.',
        variant: 'info',
      });
      return;
    }
    manualDescRef.current = false;
    const desc = generateProductDescription({
      name: form.name,
      brand: form.brand,
      category: form.category,
      unit: form.unit,
      businessType: shop.businessType,
    });
    setForm((prev) => ({ ...prev, description: desc }));
  };

  const handleCacheCheckOnBlur = async () => {
    if (form.imageUrl.trim() || form.name.trim().length < 3 || findingImage || uploadingImage) {
      return;
    }
    const cached = await lookupCachedMasterImage({
      productName: form.name,
      brand: form.brand,
    });
    if (cached.found && cached.imageUrl) {
      setForm((prev) =>
        prev.imageUrl.trim() ? prev : { ...prev, imageUrl: cached.imageUrl || '' }
      );
      setAutoImageStatus({
        kind: 'cached',
        message: 'Instant match loaded from Shared Library.',
      });
    }
  };

  const handleAutoFindImage = async () => {
    if (!form.name.trim()) {
      showToast({
        title: 'Enter product name first',
        description: 'Type the item name (and optional brand) to find a matching image.',
        variant: 'info',
      });
      return;
    }
    setFindingImage(true);
    setAutoImageStatus(null);
    try {
      const res = await findProductImage({
        productName: form.name,
        brand: form.brand,
        storeId: shop.id,
      });
      if (res.found && res.imageUrl) {
        revokeLocalPreview();
        setCompressionMeta(null);
        lastUploadWasManualRef.current = false;
        setForm((prev) => ({ ...prev, imageUrl: res.imageUrl || '' }));
        const sourceLabel =
          res.source === 'wikimedia' ? 'Wikimedia / Wikipedia' : 'Open Food Facts';
        setAutoImageStatus(
          res.cached
            ? { kind: 'cached', message: 'Instant match from Shared Master Library (cached).' }
            : {
                kind: 'fetched',
                message: `Matched via ${sourceLabel} & saved permanently to Storage.`,
              }
        );
        showToast({
          title: res.cached ? 'Matched from Shared Library!' : 'Product image found & cached!',
          variant: 'success',
        });
      } else {
        setAutoImageStatus({
          kind: 'not_found',
          message: res.message || 'No exact free match found. Please click or upload a photo.',
        });
      }
    } finally {
      setFindingImage(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    const normalizedVariants: ProductVariant[] = form.useVariants
      ? normalizeProductVariants(
          form.variants.map((v) => ({
            id: v.id,
            label: v.label,
            price: Number(v.price) || 0,
            mrp: v.mrp ? Number(v.mrp) : undefined,
            stockQty: form.trackStock ? Math.max(0, Math.floor(Number(v.stockQty) || 0)) : undefined,
            inStock: v.inStock,
            isDefault: v.isDefault,
          }))
        )
      : [];

    if (form.useVariants && normalizedVariants.length === 0) {
      showToast({
        title: 'Add at least one variant',
        description: 'Enter a size/unit label and valid price (greater than ₹0) or turn off variants.',
        variant: 'error',
      });
      return;
    }

    const syncedFromVariants =
      normalizedVariants.length > 0
        ? syncProductBaseFromVariants(normalizedVariants, form.trackStock)
        : null;

    const numericPrice = syncedFromVariants
      ? syncedFromVariants.price
      : Math.max(0, Number(form.price) || 0);
    if (numericPrice <= 0) return;

    const stockQuantity = syncedFromVariants
      ? roundStockNumber(syncedFromVariants.stockQty)
      : Math.max(0, roundStockNumber(Number(form.stockQty) || 0));
    const stockQty = Math.floor(stockQuantity);
    const lowStockThreshold = Math.max(0, roundStockNumber(Number(form.lowStockThreshold) || 5));
    const parsedUnitValue = Number(form.unitValue);
    const unitValue =
      Number.isFinite(parsedUnitValue) && parsedUnitValue > 0
        ? roundStockNumber(parsedUnitValue)
        : 1;
    const effectiveAvailable = syncedFromVariants
      ? syncedFromVariants.inStock && form.inStock
      : form.trackStock
        ? stockQuantity > 0 && form.inStock
        : form.inStock;
    const effectiveUnit = syncedFromVariants
      ? syncedFromVariants.unit
      : form.unit.trim() || formatSellingUnitBadge(form.unitType, unitValue);
    const foodType = normalizeFoodType(undefined, form.dietary);

    if (form.id) {
      const existing = products.find((p) => p.id === form.id);
      if (!existing) return;
      onUpdateProduct({
        ...existing,
        name: form.name.trim(),
        brand: form.brand.trim() || undefined,
        category: form.category.trim() || 'General',
        description: form.description.trim(),
        price: numericPrice,
        unit: effectiveUnit,
        unitType: form.unitType,
        unitValue,
        imageUrl: form.imageUrl.trim() || undefined,
        dietary: form.dietary,
        foodType,
        trackStock: form.trackStock,
        stockQty,
        stockQuantity,
        lowStockThreshold,
        inStock: effectiveAvailable,
        isInStock: effectiveAvailable,
        isAvailable: effectiveAvailable,
        isBestseller: form.isBestseller,
        variants: normalizedVariants,
      });
    } else {
      onAddProduct({
        id: `p-${Date.now()}`,
        shopId: shop.id,
        name: form.name.trim(),
        brand: form.brand.trim() || undefined,
        category: form.category.trim() || 'General',
        description: form.description.trim(),
        price: numericPrice,
        unit: effectiveUnit,
        unitType: form.unitType,
        unitValue,
        imageUrl: form.imageUrl.trim() || undefined,
        dietary: form.dietary,
        foodType,
        trackStock: form.trackStock,
        stockQty,
        stockQuantity,
        lowStockThreshold,
        inStock: effectiveAvailable,
        isInStock: effectiveAvailable,
        isAvailable: effectiveAvailable,
        isBestseller: form.isBestseller,
        variants: normalizedVariants,
      });
    }
    const trimmedImageUrl = form.imageUrl.trim();
    if (
      shareToMaster &&
      lastUploadWasManualRef.current &&
      trimmedImageUrl &&
      /^https:\/\//i.test(trimmedImageUrl) &&
      contributedUrlRef.current !== trimmedImageUrl
    ) {
      contributedUrlRef.current = trimmedImageUrl;
      void contributeManualMasterImage({
        productName: form.name.trim(),
        brand: form.brand.trim() || undefined,
        imageUrl: trimmedImageUrl,
      });
    }

    closeProductModal();
  };

  const unitSelectValue = unitPresets.includes(form.unit) ? form.unit : 'Custom...';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {shop.businessType === 'restaurant' ? 'Menu & Inventory Manager' : 'Catalog & Live Stock'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Track online &amp; offline stock in 1 tap, auto-match product photos, and keep storefronts accurate.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Stock History
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add {shop.businessType === 'restaurant' ? 'Dish' : 'Product'}
          </button>
        </div>
      </div>

      {/* Auto-Sort / Filter Stock Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${stockCounts.all})` },
              { id: 'low_stock', label: `Low Stock (${stockCounts.low})` },
              { id: 'out_of_stock', label: `Out of Stock (${stockCounts.out})` },
              { id: 'in_stock', label: `In Stock (${stockCounts.inStock})` },
            ] as const
          ).map((pill) => {
            const active = stockFilter === pill.id;
            const activeStyle =
              pill.id === 'low_stock'
                ? 'bg-amber-600 text-white border-amber-600'
                : pill.id === 'out_of_stock'
                ? 'bg-rose-600 text-white border-rose-600'
                : pill.id === 'in_stock'
                ? 'bg-[#0C831F] text-white border-[#0C831F]'
                : 'bg-slate-900 text-white border-slate-900';
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStockFilter(pill.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? activeStyle
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="stock-sort" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
            Sort:
          </label>
          <select
            id="stock-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as StockSortOption)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#FF6B00]"
          >
            <option value="low_first">Low Stock First (Urgent)</option>
            <option value="out_first">Out of Stock First</option>
            <option value="highest_first">Highest Stock</option>
            <option value="category">Category-wise</option>
            <option value="default">Default Order</option>
          </select>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {categoryFilterTabs.map((cat) => (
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

      {/* Products & Quick Inventory — Mobile Cards + Desktop Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-slate-500">
              No items match the selected stock or category filter.
            </div>
          ) : (
            filtered.map((product) => {
              const status = getStockStatus(product);
              const isBusy = busyStockId === product.id;
              const badgeClass =
                status.kind === 'out_of_stock'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : status.kind === 'low_stock'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-[#0C831F] border-emerald-200';
              const priceRange = getProductPriceRange(product);
              return (
                <div key={product.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-50">
                      <ProductImage
                        src={product.imageUrl}
                        alt={product.name}
                        category={product.category}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {shop.businessType === 'restaurant' && (
                              <DietaryMark dietary={product.dietary} />
                            )}
                            <span className="font-semibold text-sm text-slate-900 truncate">
                              {product.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {product.category} ·{' '}
                            {hasProductVariants(product)
                              ? `${product.variants!.length} variants: ${product.variants!.map((v) => v.label).join(', ')}`
                              : product.unit}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums text-xs font-bold text-slate-900 shrink-0">
                          {priceRange.hasRange
                            ? `${formatINR(priceRange.min)}–${formatINR(priceRange.max)}`
                            : formatINR(priceRange.min)}
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProduct({
                              ...product,
                              inStock: !product.inStock,
                              isAvailable: !product.inStock,
                            })
                          }
                          title="Click to toggle storefront availability"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${badgeClass}`}
                        >
                          {status.kind === 'low_stock' && (
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          )}
                          {status.label}
                        </button>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(product)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-600 cursor-pointer"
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
                      </div>
                    </div>
                  </div>

                  {/* 1-Tap Quick Stock Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 pl-15">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleQuickStockChange(
                          product,
                          -1,
                          'offline_sale',
                          'Quick -1 walk-in sale'
                        )
                      }
                      className="inline-flex items-center gap-0.5 rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-[#C2410C] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Minus className="w-3 h-3" aria-hidden="true" />
                      )}
                      -1 Offline
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setBulkModal({
                          product,
                          mode: 'offline_sale',
                          qty: '5',
                          note: '',
                        })
                      }
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      - Qty
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setBulkModal({
                          product,
                          mode: 'restock',
                          qty: '10',
                          note: '',
                        })
                      }
                      className="inline-flex items-center gap-0.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#0C831F] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      Add Stock
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4">Live Stock &amp; 1-Tap Controls</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-500">
                    No items match the selected stock or category filter.
                  </td>
                </tr>
              ) : (
                filtered.map((product) => {
                  const status = getStockStatus(product);
                  const isBusy = busyStockId === product.id;
                  const badgeClass =
                    status.kind === 'out_of_stock'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : status.kind === 'low_stock'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-[#0C831F] border-emerald-200';
                  return (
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
                              {shop.businessType === 'restaurant' && (
                                <DietaryMark dietary={product.dietary} />
                              )}
                              <span className="font-semibold text-slate-900 truncate">
                                {product.name}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 truncate max-w-xs">
                              {hasProductVariants(product)
                                ? `${product.variants!.length} variants: ${product.variants!.map((v) => v.label).join(', ')}`
                                : product.unit}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {(() => {
                          const r = getProductPriceRange(product);
                          return r.hasRange ? `${formatINR(r.min)}–${formatINR(r.max)}` : formatINR(r.min);
                        })()}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProduct({
                                  ...product,
                                  inStock: !product.inStock,
                                  isAvailable: !product.inStock,
                                })
                              }
                              title="Click to toggle storefront availability"
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${badgeClass}`}
                            >
                              {status.kind === 'low_stock' && (
                                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              )}
                              {status.label}
                            </button>
                          </div>
                          {/* 1-Tap Quick Stock Bar */}
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleQuickStockChange(
                                  product,
                                  -1,
                                  'offline_sale',
                                  'Quick -1 walk-in sale'
                                )
                              }
                              className="inline-flex items-center gap-0.5 rounded border border-orange-200 bg-orange-50 px-2 py-1 text-[11px] font-semibold text-[#C2410C] hover:bg-orange-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              title="Subtract 1 unit for an offline / walk-in sale"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Minus className="w-3 h-3" aria-hidden="true" />
                              )}
                              -1 Offline
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setBulkModal({
                                  product,
                                  mode: 'offline_sale',
                                  qty: '5',
                                  note: '',
                                })
                              }
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              title="Deduct bulk offline sale quantity"
                            >
                              - Qty
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setBulkModal({
                                  product,
                                  mode: 'restock',
                                  qty: '10',
                                  note: '',
                                })
                              }
                              className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-[#0C831F] hover:bg-emerald-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              title="Add new stock (auto re-enables item if out of stock)"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              Add Stock
                            </button>
                          </div>
                        </div>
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">
                {form.id
                  ? isRestaurant
                    ? 'Edit Dish'
                    : 'Edit Item'
                  : isRestaurant
                    ? 'Add New Dish'
                    : 'Add New Item'}
              </h3>
              <button
                type="button"
                onClick={closeProductModal}
                aria-label="Close modal"
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {isRestaurant && !form.id && (
                <div className="rounded-lg border border-orange-200 bg-[#FFF7ED] px-3 py-2 text-[11px] text-[#9A3412] leading-relaxed">
                  <strong>Restaurant quick tip:</strong> Add a dish once (e.g.,{' '}
                  <em>Paneer Butter Masala</em>), then turn on{' '}
                  <strong>Multiple Sizes / Portions</strong> below for Half Plate &amp; Full Plate
                  and arrange their order with ↑ / ↓ arrows. Stock tracking is turned{' '}
                  <strong>off by default</strong> so fresh dishes never auto-hide.
                </div>
              )}

              {/* Name + Brand */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRestaurant ? 'Dish Name *' : 'Item Name *'}
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    value={form.name}
                    placeholder={
                      isRestaurant
                        ? 'e.g. Paneer Butter Masala, Chicken Biryani'
                        : 'e.g. Taaza Milk 500ml'
                    }
                    onChange={(e) => {
                      setForm((p) => ({ ...p, name: e.target.value }));
                      if (autoImageStatus) setAutoImageStatus(null);
                    }}
                    onBlur={handleCacheCheckOnBlur}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label htmlFor="prod-brand" className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRestaurant ? 'Style / Brand (opt.)' : 'Brand (optional)'}
                  </label>
                  <input
                    id="prod-brand"
                    type="text"
                    value={form.brand}
                    placeholder={isRestaurant ? 'e.g. Tandoori, Jain' : 'e.g. Amul'}
                    onChange={(e) => {
                      setForm((p) => ({ ...p, brand: e.target.value }));
                      if (autoImageStatus) setAutoImageStatus(null);
                    }}
                    onBlur={handleCacheCheckOnBlur}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>

              {/* Product Photo Preview + 3 Input Options (Camera / Gallery / Auto-Find) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">Product Photo</span>
                  {compressionMeta && (
                    <span className="text-[11px] font-mono text-slate-500">{compressionMeta}</span>
                  )}
                </div>

                {/* Hidden dedicated file inputs */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploadingImage || findingImage}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleSelectedFile(file, 'camera');
                  }}
                  className="sr-only"
                  aria-label="Capture photo with rear camera"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  disabled={uploadingImage || findingImage}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleSelectedFile(file, 'gallery');
                  }}
                  className="sr-only"
                  aria-label="Upload product photo from gallery"
                />

                {/* Preview Box */}
                {(() => {
                  const previewSrc = localPreviewUrl || form.imageUrl.trim();
                  return (
                    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="relative w-20 h-20 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-50 flex items-center justify-center">
                        {previewSrc ? (
                          <ProductImage
                            src={previewSrc}
                            alt={form.name.trim() || 'Product preview'}
                            category={form.category}
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1 text-slate-400">
                            <Camera className="w-6 h-6" aria-hidden="true" />
                            <span className="text-[10px] font-medium">No photo</span>
                          </div>
                        )}
                        {uploadingImage && (
                          <div className="absolute inset-0 bg-white/80 flex flex-col items-center justify-center gap-1 text-[#FF6B00]">
                            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                            <span className="text-[9px] font-bold uppercase tracking-wide">
                              Saving
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-2">
                        {previewSrc ? (
                          <>
                            <p className="text-xs font-medium text-slate-700 leading-snug">
                              {uploadingImage
                                ? 'Compressing & uploading photo...'
                                : 'Ready for your storefront listing.'}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={uploadingImage || findingImage}
                                onClick={handleTriggerCamera}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                Retake Photo
                              </button>
                              <button
                                type="button"
                                onClick={handleRemoveImage}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                Remove
                              </button>
                            </div>
                          </>
                        ) : (
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            Click a fresh photo directly with your camera, upload from gallery, or
                            auto-find a free matched image below.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* 3 Clear Photo Input Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={uploadingImage || findingImage}
                    onClick={handleTriggerCamera}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Click Photo
                  </button>
                  <button
                    type="button"
                    disabled={uploadingImage || findingImage}
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[#0C831F]" aria-hidden="true" />
                    Upload from Gallery
                  </button>
                  <button
                    type="button"
                    disabled={uploadingImage || (!webPickerOpen && !form.name.trim())}
                    onClick={() => {
                      if (!form.name.trim() && !webPickerOpen) {
                        showToast({
                          title: 'Enter product name first',
                          description: 'Type the product or dish name to search free web photos.',
                          variant: 'info',
                        });
                        return;
                      }
                      setWebPickerOpen((v) => !v);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap ${
                      webPickerOpen
                        ? 'bg-slate-700 hover:bg-slate-800'
                        : 'bg-[#FF6B00] hover:bg-[#E65A00]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {webPickerOpen ? 'Hide Photo Finder' : 'Auto-Find Free Photo'}
                  </button>
                </div>

                {/* Inline Smart Web Image Picker (2x3 thumbnail grid + keyword refinement) */}
                {webPickerOpen && (
                  <WebImagePicker
                    initialQuery={form.name.trim()}
                    foodType={
                      isRestaurant ? normalizeFoodType(form.dietary) : 'none'
                    }
                    selectedUrl={form.imageUrl}
                    compact
                    onClose={() => setWebPickerOpen(false)}
                    onSelect={(candidate) => {
                      revokeLocalPreview();
                      setCompressionMeta(null);
                      lastUploadWasManualRef.current = false;
                      setForm((prev) => ({ ...prev, imageUrl: candidate.full_url }));
                      setAutoImageStatus({
                        kind: 'fetched',
                        message: `Selected free photo by ${candidate.photographer}.`,
                      });
                      setWebPickerOpen(false);
                      showToast({
                        title: 'Photo selected!',
                        description: `Photo by ${candidate.photographer}. Tap Save to publish.`,
                        variant: 'success',
                      });
                    }}
                  />
                )}

                {/* Live Webcam fallback link for mobile browsers that ignore capture="environment" */}
                {isMobile && (
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Opens rear camera directly</span>
                    <button
                      type="button"
                      disabled={uploadingImage || findingImage}
                      onClick={() => setCameraModalOpen(true)}
                      className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                    >
                      Use Live Camera Preview
                    </button>
                  </div>
                )}

                {autoImageStatus && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                      autoImageStatus.kind === 'cached'
                        ? 'border-emerald-200 bg-emerald-50 text-[#0C831F]'
                        : autoImageStatus.kind === 'fetched'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {autoImageStatus.kind === 'cached' ? (
                      <Zap className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    ) : autoImageStatus.kind === 'fetched' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    ) : null}
                    <span>{autoImageStatus.message}</span>
                  </div>
                )}

                {/* Optional Master Library sharing checkbox */}
                <label className="flex items-start gap-2 pt-0.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareToMaster}
                    onChange={(e) => {
                      manualShareRef.current = true;
                      setShareToMaster(e.target.checked);
                    }}
                    className="mt-0.5 accent-[#0C831F]"
                  />
                  <span>
                    Share this photo to Duklo Master Library{' '}
                    <span className="text-slate-400">
                      (helps other stores auto-match packaged items faster)
                    </span>
                  </span>
                </label>

                {/* Optional direct Image URL paste input */}
                <div>
                  <label
                    htmlFor="prod-img"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Or paste direct image URL (optional)
                  </label>
                  <input
                    id="prod-img"
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => {
                      revokeLocalPreview();
                      setCompressionMeta(null);
                      lastUploadWasManualRef.current = false;
                      setForm((p) => ({ ...p, imageUrl: e.target.value }));
                      if (autoImageStatus) setAutoImageStatus(null);
                    }}
                    placeholder="https://... or /src/assets/images/..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>

              {/* Smart Category Dropdown + Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                    Category (auto-detected)
                  </label>
                  <SearchableSelect
                    id="prod-cat"
                    options={[
                      ...categoryOptions.map((cat) => ({ value: cat, label: cat })),
                      ...(!categoryOptions.includes(form.category) && form.category.trim()
                        ? [{ value: form.category, label: form.category }]
                        : []),
                    ]}
                    value={form.category}
                    onChange={(nextCat) => {
                      manualCategoryRef.current = true;
                      setForm((p) => ({ ...p, category: nextCat }));
                      if (!manualShareRef.current) {
                        setShareToMaster(shouldDefaultShareToMaster(shop.businessType, nextCat));
                      }
                    }}
                    placeholder="Select category..."
                    searchPlaceholder="Search category..."
                    emptyText="No matching categories"
                  />
                </div>
                <div>
                  <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700 mb-1">
                    {form.useVariants ? 'Base Price (from default variant)' : 'Price (₹) *'}
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min={1}
                    required={!form.useVariants}
                    disabled={form.useVariants}
                    value={
                      form.useVariants
                        ? (form.variants.find((v) => v.isDefault)?.price || form.variants[0]?.price || form.price)
                        : form.price
                    }
                    placeholder={form.useVariants ? 'Set in variants below' : 'e.g. 120'}
                    onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00] disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </div>

              {/* Unit Type (Dynamic Stock Unit) + Per-Pack Value + Display Label */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">
                  {isRestaurant ? 'Measurement Unit & Serving Size' : 'Measurement Unit & Pack Size'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="prod-unit-type" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Unit Type *
                    </label>
                    <select
                      id="prod-unit-type"
                      value={form.unitType}
                      onChange={(e) => {
                        const nextType = e.target.value as ProductUnitType;
                        const meta = getUnitTypeMeta(nextType);
                        manualUnitRef.current = true;
                        setForm((p) => ({
                          ...p,
                          unitType: nextType,
                          unitValue: String(meta.defaultUnitValue),
                          unit: formatSellingUnitBadge(nextType, meta.defaultUnitValue),
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    >
                      {UNIT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="prod-unit-value" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Per Selling Unit ({getUnitTypeMeta(form.unitType).shortLabel})
                    </label>
                    <input
                      id="prod-unit-value"
                      type="number"
                      min={getUnitTypeMeta(form.unitType).allowsDecimals ? '0.05' : '1'}
                      step={getUnitTypeMeta(form.unitType).allowsDecimals ? '0.05' : '1'}
                      value={form.unitValue}
                      onChange={(e) => {
                        const valStr = e.target.value;
                        const parsed = Number(valStr);
                        manualUnitRef.current = true;
                        setForm((p) => ({
                          ...p,
                          unitValue: valStr,
                          unit:
                            Number.isFinite(parsed) && parsed > 0
                              ? formatSellingUnitBadge(p.unitType, parsed)
                              : p.unit,
                        }));
                      }}
                      placeholder="e.g. 500 or 1"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label htmlFor="prod-unit" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Display Label
                    </label>
                    <input
                      id="prod-unit"
                      type="text"
                      value={form.unit}
                      placeholder={isRestaurant ? 'e.g. Full Plate' : 'e.g. 500 ml'}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        manualUnitRef.current = true;
                        const inferred = inferUnitFromLabel(nextVal);
                        setForm((p) => ({
                          ...p,
                          unit: nextVal,
                          ...(nextVal.trim() ? { unitType: inferred.unitType, unitValue: String(inferred.unitValue) } : {}),
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {unitPresets
                    .filter((preset) => preset !== 'Custom...')
                    .slice(0, 8)
                    .map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          manualUnitRef.current = true;
                          const inferred = inferUnitFromLabel(preset);
                          setForm((p) => ({
                            ...p,
                            unit: preset,
                            unitType: inferred.unitType,
                            unitValue: String(inferred.unitValue),
                          }));
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                          unitSelectValue === preset
                            ? 'border-[#FF6B00] bg-[#FFF7ED] text-[#CC5500]'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                </div>
              </div>

              {/* Dynamic Product Variants (Half/Full Plate, 250g/500g/1kg, ml, pcs) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {isRestaurant
                        ? 'Portion Sizes & Variants (Half / Full / Plate / Pack)'
                        : 'Sizes / Weights / Variants'}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {isRestaurant
                        ? 'No need to add Half Plate & Full Plate as separate dishes. Use ↑ / ↓ arrows to arrange display order.'
                        : 'Add 250g/500g/1kg, ml, Half/Full Plate, or piece options and arrange order with ↑ / ↓.'}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={form.useVariants}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setForm((p) => ({
                          ...p,
                          useVariants: checked,
                          variants:
                            checked && p.variants.length === 0
                              ? [
                                  {
                                    id: createVariantId(p.unit || 'default', 0),
                                    label: p.unit.trim() || (isRestaurant ? 'Half Plate' : '250 g'),
                                    price: p.price,
                                    mrp: '',
                                    stockQty: p.stockQty || '10',
                                    inStock: true,
                                    isDefault: true,
                                  },
                                ]
                              : p.variants,
                        }));
                      }}
                      className="w-4 h-4 accent-[#FF6B00]"
                    />
                    Multiple
                  </label>
                </div>

                {form.useVariants && (
                  <div className="space-y-3 pt-1 border-t border-slate-200/80">
                    {/* Quick Template Presets */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          {isRestaurant ? 'Quick Dish Portion Presets' : 'Quick Add Presets'}
                        </span>
                        {form.variants.length > 1 && (
                          <span className="text-[10px] font-medium text-slate-500">
                            Customers see options top-to-bottom
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {variantPresets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyVariantTemplateGroup(preset.labels)}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#FF6B00] hover:text-[#CC5500] cursor-pointer"
                          >
                            + {preset.title}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Variant Rows */}
                    <div className="space-y-2">
                      {form.variants.map((v, idx) => (
                        <div
                          key={v.id}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2"
                        >
                          <div className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_1.4fr_0.9fr_0.8fr_auto] gap-2 items-center">
                            <span
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-[10px] font-mono font-bold text-slate-600"
                              title={`Display position ${idx + 1}`}
                            >
                              #{idx + 1}
                            </span>
                            <input
                              type="text"
                              value={v.label}
                              placeholder="e.g. Half Plate, Full Plate, 500 g"
                              onChange={(e) => updateVariantRow(v.id, { label: e.target.value })}
                              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                            />
                            <div className="flex items-center gap-1 sm:hidden justify-self-end">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveVariantRow(v.id, 'up')}
                                aria-label={`Move ${v.label || `variant ${idx + 1}`} up`}
                                className="p-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === form.variants.length - 1}
                                onClick={() => moveVariantRow(v.id, 'down')}
                                aria-label={`Move ${v.label || `variant ${idx + 1}`} down`}
                                className="p-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeVariantRow(v.id)}
                                aria-label={`Remove variant ${v.label}`}
                                className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <input
                              type="number"
                              min={1}
                              value={v.price}
                              placeholder="Price ₹"
                              onChange={(e) => updateVariantRow(v.id, { price: e.target.value })}
                              className="col-span-2 sm:col-span-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                            />
                            <input
                              type="number"
                              min={0}
                              value={v.mrp}
                              placeholder="MRP (opt.)"
                              onChange={(e) => updateVariantRow(v.id, { mrp: e.target.value })}
                              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                            />
                            <div className="hidden sm:flex items-center gap-1 justify-self-end">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveVariantRow(v.id, 'up')}
                                title="Move up"
                                aria-label={`Move ${v.label || `variant ${idx + 1}`} up`}
                                className="p-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === form.variants.length - 1}
                                onClick={() => moveVariantRow(v.id, 'down')}
                                title="Move down"
                                aria-label={`Move ${v.label || `variant ${idx + 1}`} down`}
                                className="p-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeVariantRow(v.id)}
                                aria-label={`Remove variant ${v.label}`}
                                className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                            <div className="flex items-center gap-3">
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="radio"
                                  name="default-variant"
                                  checked={v.isDefault}
                                  onChange={() => updateVariantRow(v.id, { isDefault: true })}
                                  className="accent-[#FF6B00]"
                                />
                                Default
                              </label>
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={v.inStock}
                                  onChange={(e) => updateVariantRow(v.id, { inStock: e.target.checked })}
                                  className="accent-[#0C831F]"
                                />
                                In Stock
                              </label>
                            </div>
                            {form.trackStock && (
                              <label className="inline-flex items-center gap-1.5">
                                Qty:
                                <input
                                  type="number"
                                  min={0}
                                  value={v.stockQty}
                                  onChange={(e) => updateVariantRow(v.id, { stockQty: e.target.value })}
                                  className="w-16 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-mono tabular-nums"
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => addVariantRow('', '')}
                      className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#FF6B00]/60 bg-white px-3 py-1.5 text-xs font-semibold text-[#CC5500] hover:bg-[#FFF7ED] cursor-pointer w-full justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Another Size / Variant
                    </button>
                  </div>
                )}
              </div>

              {isRestaurant && (
                <div>
                  <label htmlFor="prod-diet" className="block text-xs font-semibold text-slate-700 mb-1">
                    Food Type (auto-detected from dish name)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'veg', label: 'Veg', activeCls: 'border-[#0C831F] bg-emerald-50 text-[#0C831F]' },
                        { id: 'egg', label: 'Egg', activeCls: 'border-[#B45309] bg-amber-50 text-[#B45309]' },
                        { id: 'non_veg', label: 'Non-Veg', activeCls: 'border-[#B91C1C] bg-rose-50 text-[#B91C1C]' },
                      ] as const
                    ).map((opt) => {
                      const active = form.dietary === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            manualDietaryRef.current = true;
                            setForm((p) => ({ ...p, dietary: opt.id }));
                          }}
                          className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? opt.activeCls
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <DietaryMark dietary={opt.id} size="sm" />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Auto-Generated Description */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700">
                    Description
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoWriteDescription}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    Auto-Write Description
                  </button>
                </div>
                <textarea
                  id="prod-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => {
                    manualDescRef.current = true;
                    setForm((p) => ({ ...p, description: e.target.value }));
                  }}
                  placeholder="Auto-fills as you type, or write your own description..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              {/* Direct Image URL input moved into the Product Photo card above */}

              {/* Real-Time Unit-Based Stock Tracking */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.trackStock}
                    onChange={(e) => setForm((p) => ({ ...p, trackStock: e.target.checked }))}
                    className="accent-[#0C831F]"
                  />
                  Track live stock quantity (auto-deduct in {getUnitTypeMeta(form.unitType).pluralLabel} on orders)
                </label>
                {form.trackStock && (() => {
                  const unitMeta = getUnitTypeMeta(form.unitType);
                  const qtyNum = Math.max(0, Number(form.stockQty) || 0);
                  const unitValNum = Math.max(0.001, Number(form.unitValue) || 1);
                  const sellablePacks = Math.floor((qtyNum + 1e-9) / unitValNum);
                  return (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="prod-stock-qty" className="block text-[11px] font-semibold text-slate-600 mb-1">
                            {unitMeta.stockInputLabel}
                          </label>
                          <div className="relative">
                            <input
                              id="prod-stock-qty"
                              type="number"
                              min={0}
                              step={unitMeta.allowsDecimals ? '0.01' : '1'}
                              value={form.stockQty}
                              onChange={(e) => setForm((p) => ({ ...p, stockQty: e.target.value }))}
                              className="w-full rounded-lg border border-slate-200 bg-white px-3 pr-14 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:border-[#0C831F]"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                              {unitMeta.shortLabel}
                            </span>
                          </div>
                        </div>
                        <div>
                          <label htmlFor="prod-low-threshold" className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Low Stock Alert At ({unitMeta.pluralLabel})
                          </label>
                          <input
                            id="prod-low-threshold"
                            type="number"
                            min={0}
                            step={unitMeta.allowsDecimals ? '0.1' : '1'}
                            value={form.lowStockThreshold}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, lowStockThreshold: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Available:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatStockWithUnit(qtyNum, form.unitType)}
                        </strong>
                        {unitValNum !== 1 && (
                          <span>
                            {' '}
                            (= <strong className="font-mono">{sellablePacks}</strong> selling{' '}
                            {sellablePacks === 1 ? 'unit' : 'units'} of{' '}
                            {formatStockNumber(unitValNum)} {unitMeta.shortLabel})
                          </span>
                        )}
                      </p>
                    </div>
                  );
                })()}
              </div>

              <div className="flex items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.inStock}
                    onChange={(e) => setForm((p) => ({ ...p, inStock: e.target.checked }))}
                    className="accent-[#FF6B00]"
                  />
                  Available on Storefront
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
                  onClick={closeProductModal}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingImage}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E65A00] disabled:opacity-60 cursor-pointer"
                >
                  {uploadingImage ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Uploading Photo...
                    </>
                  ) : (
                    'Save Item'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Offline Sale / Restock Modal */}
      {bulkModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={bulkModal.mode === 'offline_sale' ? 'Bulk Offline Sale' : 'Add Stock'}
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {bulkModal.mode === 'offline_sale' ? 'Record Offline Sale' : 'Add / Restock Inventory'}
              </h3>
              <button
                type="button"
                onClick={() => setBulkModal(null)}
                className="p-1 rounded text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              <strong>{bulkModal.product.name}</strong> · Current stock:{' '}
              <span className="font-mono font-bold">
                {formatStockWithUnit(
                  getProductStockQuantity(bulkModal.product),
                  getProductUnitType(bulkModal.product)
                )}
              </span>
            </p>
            <div>
              <label htmlFor="bulk-qty" className="block text-xs font-semibold text-slate-700 mb-1">
                Quantity {bulkModal.mode === 'offline_sale' ? 'sold offline' : 'to add'} (
                {getUnitTypeMeta(getProductUnitType(bulkModal.product)).pluralLabel})
              </label>
              <input
                id="bulk-qty"
                type="number"
                min={getUnitTypeMeta(getProductUnitType(bulkModal.product)).allowsDecimals ? '0.1' : '1'}
                step={getUnitTypeMeta(getProductUnitType(bulkModal.product)).allowsDecimals ? '0.1' : '1'}
                value={bulkModal.qty}
                onChange={(e) => setBulkModal((m) => (m ? { ...m, qty: e.target.value } : null))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="bulk-note" className="block text-xs font-semibold text-slate-700 mb-1">
                Optional Note
              </label>
              <input
                id="bulk-note"
                type="text"
                value={bulkModal.note}
                placeholder={
                  bulkModal.mode === 'offline_sale'
                    ? 'e.g. Sold morning batch walk-in'
                    : 'e.g. Fresh distributor delivery'
                }
                onChange={(e) => setBulkModal((m) => (m ? { ...m, note: e.target.value } : null))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBulkModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const unitType = getProductUnitType(bulkModal.product);
                  const rawNum = Number(bulkModal.qty) || 0;
                  const n = getUnitTypeMeta(unitType).allowsDecimals
                    ? Math.max(0.01, roundStockNumber(rawNum))
                    : Math.max(1, Math.floor(rawNum));
                  const delta = bulkModal.mode === 'offline_sale' ? -n : n;
                  const target = bulkModal;
                  setBulkModal(null);
                  await handleQuickStockChange(
                    target.product,
                    delta,
                    target.mode,
                    target.note ||
                      (target.mode === 'offline_sale'
                        ? `Sold ${formatStockWithUnit(n, unitType)} offline`
                        : `Restocked +${formatStockWithUnit(n, unitType)}`)
                  );
                }}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold text-white cursor-pointer ${
                  bulkModal.mode === 'offline_sale'
                    ? 'bg-[#FF6B00] hover:bg-[#E65A00]'
                    : 'bg-[#0C831F] hover:bg-emerald-800'
                }`}
              >
                {bulkModal.mode === 'offline_sale' ? 'Deduct Stock' : 'Add Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      <StockHistoryModal
        open={historyOpen}
        storeId={shop.id}
        products={products}
        onClose={() => setHistoryOpen(false)}
      />

      <CameraCaptureModal
        open={cameraModalOpen}
        productName={form.name.trim() || 'product'}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(result) => void uploadCompressedProductPhoto(result, 'camera')}
        onFallbackFilePick={() => galleryInputRef.current?.click()}
      />
    </div>
  );
};
