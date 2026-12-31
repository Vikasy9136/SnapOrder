import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Gift,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Minus,
  Navigation,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  Truck,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  CartItem,
  FulfillmentType,
  LoyaltyAccount,
  OfferTemplate,
  Order,
  PaymentMethod,
  PortalRoute,
  Product,
  Promotion,
  Shop,
  StoreBanner,
} from '../types';
import { resolveQRDesignForShop } from '../utils/campaigns';
import {
  calculateDelivery,
  calculateLoyalty,
  describeDeliveryPricingSummary,
  formatINR,
  formatLoyaltyRuleSummary,
  getStorefrontUrl,
  normalizePhone,
} from '../utils/commerce';
import {
  findProductVariant,
  formatOrderItemDisplayName,
  getCartItemDisplayLabel,
  getCartItemKey,
  getCartItemUnitPrice,
  getDefaultVariant,
  hasProductVariants,
  isVariantAvailable,
} from '../utils/variants';
import {
  findNearbyMatchingProducts,
  formatDistanceLabel,
  getShopDistanceKm,
  hasValidCoords,
  reverseGeocodeCoords,
  type CustomerLocation,
} from '../utils/geo';
import {
  formatQueueCode,
  generateIdempotencyKey,
  orderSubmissionQueue,
} from '../utils/orderQueue';
import { formatStockWithUnit, getAvailableSellableUnits, getProductStockQuantity, getProductUnitType } from '../utils/unitStock';
import { RestaurantMenuView } from './RestaurantMenuView';
import {
  buildStoreUpiUri,
  groupCartByStore,
  isCombinedMultiStoreCart,
  isStoreUpiConfigured,
  loadLastCustomerPhone,
  saveLastCustomerPhone,
  tagCartItemWithStore,
} from '../utils/splitOrders';
import { getLoyaltyAccount } from '../utils/storage';
import { getStoreOpenStatus } from '../utils/storeHours';
import { getPaymentStatusMeta, validateUtrNumber } from '../utils/subscriptions';
import { useRealtimeOrder, useRealtimeOrdersByIds, useRealtimeTable } from '../hooks/useRealtimeTable';
import {
  getOrderLiveBannerMeta,
  isOrderPaymentRejected,
  mergeRealtimeRecord,
} from '../utils/realtime';
import { RealtimeLiveBadge } from './RealtimeLiveBadge';
import {
  buildTableList,
  clearStoredTableNumber,
  formatTableBadgeLabel,
  getStoredTableNumber,
  isTableOrder,
  resolveEnableTableOrdering,
  sanitizeTableNumber,
  setStoredTableNumber,
} from '../utils/tableOrdering';
import { getThemeButtonRadiusClass, getThemeRadiusClass, isSafeHttpOrRelativeUrl, resolveShopTheme } from '../utils/theme';
import {
  filterActiveBanners,
  formatOfferBadge,
  isOfferCurrentlyValid,
  isSafeBannerLink,
} from '../utils/adminStoreAnalytics';
import { fetchStoreBanners } from '../services/adminStoreService';
import { fetchPromotions, mapPromotionRow } from '../services/promotionsService';
import {
  fetchCustomerLoyaltyBalanceInSupabase,
  mapLoyaltySettingsRow,
} from '../services/api';
import {
  filterActivePromotions,
  findApplicablePromoByCode,
  legacyBannerToPromotion,
  legacyOfferToPromotion,
  validateAndCalculatePromoDiscount,
} from '../utils/promotions';
import { PromotionsCarousel } from './PromotionsCarousel';
import { useToast } from './Toast';
import { matchesProductSearch, STOREFRONT_SEARCH_PLACEHOLDER } from '../utils/searchSynonyms';
import { DietaryMark, ProductImage } from './ProductImage';
import { BrandFooterCredit } from './BrandFooterCredit';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { AppearanceControls } from './AppearanceControls';
import { PWAInstallButton } from './PWAControls';
import { QRCodeCard, QRCodeImage } from './QRCodeCanvas';
import { CallWaiterWidget } from './CallWaiterWidget';
import { StoreRatingBadge, StoreReviewsDrawer } from './StoreReviews';
import { getShopRatingDisplay } from '../utils/governance';
import { isValidEmail } from '../utils/auth';
import { downloadOrderReceiptPdf } from '../utils/receiptPdf';
import { sendOrderReceiptPdfEmail } from '../services/receiptEmailService';
import type { StoreReview } from '../types';

export interface SplitOrderSubmitInput {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  deliveryLat?: number;
  deliveryLng?: number;
  fulfillmentType: FulfillmentType;
  paymentByStore: Record<string, PaymentMethod>;
  cart: CartItem[];
  notes?: string;
}

interface NearbyAlternativesBoxProps {
  targetProduct?: Pick<Product, 'name' | 'category'>;
  searchQuery?: string;
  currentShopId: string;
  allShops: Shop[];
  allProducts: Product[];
  customerLocation?: CustomerLocation | null;
  onAddNearby: (targetShop: Shop, targetProduct: Product) => void;
  onNavigate: (route: PortalRoute) => void;
  compact?: boolean;
}

const NearbyAlternativesBox: React.FC<NearbyAlternativesBoxProps> = ({
  targetProduct,
  searchQuery,
  currentShopId,
  allShops,
  allProducts,
  customerLocation,
  onAddNearby,
  onNavigate,
  compact = false,
}) => {
  const { t } = useAppPreferences();
  const matches = useMemo(
    () =>
      findNearbyMatchingProducts({
        targetProduct,
        searchQuery,
        currentShopId,
        allShops,
        allProducts,
        customerLocation,
        maxResults: 3,
      }),
    [targetProduct, searchQuery, currentShopId, allShops, allProducts, customerLocation]
  );

  if (matches.length === 0) return null;

  return (
    <div
      className={`rounded-xl border border-[#FED7AA] bg-[#FFF5EB] ${
        compact ? 'p-2.5 mt-2' : 'p-3.5 mt-4 text-left max-w-xl mx-auto'
      } space-y-2`}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#C2410C]">
        <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('storefront.availableNearby')}</span>
      </div>
      <ul className="space-y-1.5">
        {matches.map(({ shop: nearbyShop, product: nearbyProd, distanceKm }) => (
          <li
            key={`${nearbyShop.id}-${nearbyProd.id}`}
            className={`rounded-lg bg-white border border-[#FED7AA]/70 px-2.5 py-2 ${
              compact ? 'space-y-1.5' : 'flex items-center justify-between gap-2'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-bold text-[#111827] truncate">
                  {nearbyProd.name}
                </span>
                {compact && (
                  <span className="font-mono text-xs font-bold text-[#111827] tabular-nums shrink-0">
                    {formatINR(nearbyProd.price)}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-1">
                <span className="font-medium text-slate-700">{nearbyShop.name}</span>
                {distanceKm !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#0C831F] font-semibold">
                      {formatDistanceLabel(distanceKm, '')}
                    </span>
                  </>
                )}
                {!compact && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-bold text-[#111827]">
                      {formatINR(nearbyProd.price)}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div
              className={`flex items-center ${
                compact ? 'justify-between gap-2' : 'gap-2 shrink-0'
              }`}
            >
              <button
                type="button"
                onClick={() => onNavigate({ view: 'storefront', shopSlug: nearbyShop.slug })}
                className={`text-[11px] font-semibold text-[#C2410C] hover:underline whitespace-nowrap cursor-pointer ${
                  compact ? '' : 'hidden sm:inline order-2'
                }`}
              >
                View Store →
              </button>
              <button
                type="button"
                onClick={() => onAddNearby(nearbyShop, nearbyProd)}
                className={`inline-flex items-center gap-1 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] text-white px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  compact ? '' : 'order-1'
                }`}
                aria-label={`Add ${nearbyProd.name} from ${nearbyShop.name} to cart`}
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                Add to Cart
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

interface CustomerStorefrontProps {
  shop: Shop;
  products: Product[];
  allShops?: Shop[];
  allProducts?: Product[];
  customerLocation?: CustomerLocation | null;
  sharedCart?: CartItem[];
  onChangeSharedCart?: (next: CartItem[]) => void;
  loyaltyAccounts: LoyaltyAccount[];
  reviews?: StoreReview[];
  offers?: OfferTemplate[];
  tableNumberFromUrl?: string;
  initialProductId?: string;
  initialCategory?: string;
  initialPromoCode?: string;
  onPlaceOrder: (payload: {
    shopId: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    deliveryLat?: number;
    deliveryLng?: number;
    tableNumber?: string;
    fulfillmentType: FulfillmentType;
    paymentMethod: PaymentMethod;
    utrNumber?: string;
    items: CartItem[];
    subtotal: number;
    deliveryFee: number;
    loyaltyPointsRedeemed: number;
    loyaltyDiscount: number;
    loyaltyPointsEarned: number;
    promoCode?: string;
    discountAmount?: number;
    totalAmount: number;
    notes?: string;
    idempotencyKey?: string;
  }) => Order | Promise<Order>;
  onPlaceSplitOrder?: (input: SplitOrderSubmitInput) => Promise<Order[]>;
  onSubmitOrderUtr?: (orderId: string, utrNumber: string) => Promise<Order | void>;
  onNavigate: (route: PortalRoute) => void;
}

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({
  shop,
  products,
  allShops = [],
  allProducts = [],
  customerLocation = null,
  sharedCart,
  onChangeSharedCart,
  loyaltyAccounts,
  reviews = [],
  offers = [],
  tableNumberFromUrl,
  initialProductId,
  initialCategory,
  initialPromoCode,
  onPlaceOrder,
  onPlaceSplitOrder,
  onSubmitOrderUtr,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const { showToast } = useToast();
  const { t } = useAppPreferences();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [selectedCategory, setSelectedCategory] = useState(initialCategory || 'All');
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const [vegOnly, setVegOnly] = useState(false);
  const [selectedVariantByProduct, setSelectedVariantByProduct] = useState<Record<string, string>>({});
  const [reviewsDrawerOpen, setReviewsDrawerOpen] = useState(false);
  const [liveBanners, setLiveBanners] = useState<StoreBanner[]>(
    () => shop.themeConfig?.promoBanners || []
  );
  const [dynamicPromotions, setDynamicPromotions] = useState<Promotion[]>([]);
  const [liveLoyaltySettings, setLiveLoyaltySettings] = useState(() => shop.loyaltySettings);
  const [remoteLoyaltyAccount, setRemoteLoyaltyAccount] = useState<LoyaltyAccount | null>(null);
  const [loyaltyLookupLoading, setLoyaltyLookupLoading] = useState(false);
  const [appliedPromoCode, setAppliedPromoCode] = useState<string>(
    initialPromoCode ? initialPromoCode.toUpperCase() : ''
  );
  const [promoInput, setPromoInput] = useState<string>(
    initialPromoCode ? initialPromoCode.toUpperCase() : ''
  );
  const [promoFeedback, setPromoFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [copiedPromoCode, setCopiedPromoCode] = useState<string | null>(null);
  const ratingStats = useMemo(() => getShopRatingDisplay(shop, reviews), [shop, reviews]);

  useEffect(() => {
    setLiveBanners(shop.themeConfig?.promoBanners || []);
    let cancelled = false;
    fetchStoreBanners(shop)
      .then((res) => {
        if (!cancelled) {
          setLiveBanners(res.banners);
        }
      })
      .catch(() => {
        // Keep embedded promoBanners fallback silently
      });
    return () => {
      cancelled = true;
    };
  }, [shop.id, shop.themeConfig?.promoBanners]);

  // Fetch dynamic promotions (platform + current store)
  const reloadPromotions = React.useCallback(() => {
    fetchPromotions({ storeId: shop.id, includePlatform: true })
      .then((res) => setDynamicPromotions(res.promotions))
      .catch(() => {});
  }, [shop.id]);

  useEffect(() => {
    reloadPromotions();
  }, [reloadPromotions]);

  // Keep loyalty rules live if store owner updates them while customer is browsing
  useEffect(() => {
    setLiveLoyaltySettings(shop.loyaltySettings);
  }, [shop.id, shop.loyaltySettings]);

  useRealtimeTable<Record<string, unknown>>({
    table: 'loyalty_settings',
    channelKey: `sf-loyalty-settings-${shop.id}`,
    filter: `shop_id=eq.${shop.id}`,
    enabled: Boolean(shop.id),
    onInsert: (row) => setLiveLoyaltySettings(mapLoyaltySettingsRow(row)),
    onUpdate: (row) => setLiveLoyaltySettings(mapLoyaltySettingsRow(row)),
  });

  // Live Supabase Realtime sync on public.promotions
  useRealtimeTable<Record<string, unknown>>({
    table: 'promotions',
    channelKey: `sf-promotions-${shop.id}`,
    enabled: true,
    onInsert: (row) => {
      const mapped = mapPromotionRow(row);
      if (mapped.scope !== 'platform' && mapped.storeId !== shop.id) return;
      setDynamicPromotions((prev) => [mapped, ...prev.filter((p) => p.id !== mapped.id)]);
    },
    onUpdate: (row) => {
      const mapped = mapPromotionRow(row);
      if (mapped.scope !== 'platform' && mapped.storeId !== shop.id) return;
      setDynamicPromotions((prev) => {
        const exists = prev.some((p) => p.id === mapped.id);
        return exists ? prev.map((p) => (p.id === mapped.id ? mapped : p)) : [mapped, ...prev];
      });
    },
    onDelete: (oldRow) => {
      const deletedId = String(oldRow?.id || '');
      if (!deletedId) return;
      setDynamicPromotions((prev) => prev.filter((p) => p.id !== deletedId));
    },
    onReconnect: reloadPromotions,
  });

  const topBanners = useMemo(
    () => filterActiveBanners(liveBanners, 'top'),
    [liveBanners]
  );
  const middleBanners = useMemo(
    () => filterActiveBanners(liveBanners, 'middle'),
    [liveBanners]
  );
  const activeOffers = useMemo(
    () => offers.filter((o) => isOfferCurrentlyValid(o)),
    [offers]
  );

  // Merge active dynamic promotions with legacy banners/offers (deduplicating promo codes)
  const storefrontPromotions = useMemo(() => {
    const activeDynamic = filterActivePromotions(dynamicPromotions, {
      storeId: shop.id,
      includePlatformForStore: true,
    });
    const knownCodes = new Set(
      activeDynamic
        .map((p) => (p.promoCode || '').trim().toUpperCase())
        .filter(Boolean)
    );
    const legacyBanners = [...topBanners, ...middleBanners].map((b) =>
      legacyBannerToPromotion(b, shop.slug)
    );
    const legacyOffers = activeOffers
      .filter((o) => !o.promoCode || !knownCodes.has(o.promoCode.trim().toUpperCase()))
      .map((o) => legacyOfferToPromotion(o, shop.slug));
    const merged = [...activeDynamic, ...legacyBanners, ...legacyOffers];
    return filterActivePromotions(merged, {
      storeId: shop.id,
      includePlatformForStore: true,
    });
  }, [dynamicPromotions, shop.id, shop.slug, topBanners, middleBanners, activeOffers]);

  const handleCopyPromoCode = (code: string) => {
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedPromoCode(code);
    window.setTimeout(() => setCopiedPromoCode((prev) => (prev === code ? null : prev)), 2000);
  };

  const focusProductById = React.useCallback((productId: string) => {
    if (!productId) return;
    setSelectedCategory('All');
    setSearchQuery('');
    setHighlightedProductId(productId);
    window.setTimeout(() => {
      const el = document.getElementById(`product-${productId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    window.setTimeout(() => {
      setHighlightedProductId((prev) => (prev === productId ? null : prev));
    }, 3500);
  }, []);

  const focusCategory = React.useCallback((categoryName: string) => {
    if (!categoryName) return;
    setSelectedCategory(categoryName);
    setSearchQuery('');
    window.setTimeout(() => {
      const el = document.getElementById('storefront-catalog');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  }, []);

  // Apply URL deep links (?product=, ?category=, ?promo=)
  useEffect(() => {
    if (initialCategory) {
      focusCategory(initialCategory);
    }
  }, [initialCategory, focusCategory]);

  useEffect(() => {
    if (initialProductId) {
      focusProductById(initialProductId);
    }
  }, [initialProductId, focusProductById]);

  useEffect(() => {
    if (initialPromoCode) {
      const upper = initialPromoCode.toUpperCase();
      setAppliedPromoCode(upper);
      setPromoInput(upper);
      showToast({
        title: `Promo code ${upper} ready`,
        description: 'Discount applies automatically once your cart meets the minimum amount.',
        variant: 'success',
      });
    }
  }, [initialPromoCode, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const openStatus = useMemo(() => getStoreOpenStatus(shop), [shop]);
  const openNearbyAlternatives = useMemo(() => {
    if (openStatus.isOpenNow || allShops.length <= 1) return [];
    const now = new Date();
    return allShops
      .filter((s) => s.id !== shop.id && getStoreOpenStatus(s, now).isOpenNow)
      .map((s) => ({
        shop: s,
        distanceKm: getShopDistanceKm(s, customerLocation),
      }))
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return 0;
      })
      .slice(0, 3);
  }, [openStatus.isOpenNow, allShops, shop.id, customerLocation]);
  const [localCart, setLocalCart] = useState<CartItem[]>([]);
  const cart = sharedCart !== undefined ? sharedCart : localCart;
  const setCart = (updater: CartItem[] | ((prev: CartItem[]) => CartItem[])) => {
    const next = typeof updater === 'function' ? updater(cart) : updater;
    if (onChangeSharedCart) {
      onChangeSharedCart(next);
    } else {
      setLocalCart(next);
    }
  };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [confirmedSplitOrders, setConfirmedSplitOrders] = useState<Order[]>([]);
  const [paymentByStore, setPaymentByStore] = useState<Record<string, PaymentMethod>>({});
  const [splitUtrDrafts, setSplitUtrDrafts] = useState<Record<string, string>>({});
  const [splitUtrErrors, setSplitUtrErrors] = useState<Record<string, string>>({});
  const [splitUtrSaving, setSplitUtrSaving] = useState<Record<string, boolean>>({});
  const [splitUtrSaved, setSplitUtrSaved] = useState<Record<string, boolean>>({});
  const [copiedUpiOrderId, setCopiedUpiOrderId] = useState<string | null>(null);
  const [nearbyAddedNotice, setNearbyAddedNotice] = useState<string>('');
  const [retryUtrOpenId, setRetryUtrOpenId] = useState<string | null>(null);

  const confirmedOrderLiveStatus = useRealtimeOrder(
    step === 'confirmed' && confirmedSplitOrders.length < 2 ? confirmedOrder?.id : null,
    {
      onOrderUpdate: (updated) => {
        setConfirmedOrder(updated);
        if (isOrderPaymentRejected(updated.paymentStatus)) {
          setSplitUtrSaved((p) => ({ ...p, [updated.id]: false }));
          setRetryUtrOpenId(updated.id);
        }
      },
    }
  );

  const splitOrderIds = useMemo(
    () => (step === 'confirmed' && confirmedSplitOrders.length >= 2 ? confirmedSplitOrders.map((o) => o.id) : []),
    [step, confirmedSplitOrders]
  );

  useRealtimeOrdersByIds(splitOrderIds, {
    onOrderUpdate: (updated) => {
      setConfirmedSplitOrders((prev) => mergeRealtimeRecord(prev, 'UPDATE', updated));
      if (isOrderPaymentRejected(updated.paymentStatus)) {
        setSplitUtrSaved((p) => ({ ...p, [updated.id]: false }));
        setRetryUtrOpenId(updated.id);
      }
    },
  });

  const tableOrderingEnabled = resolveEnableTableOrdering(shop);
  const dineInAllowed = tableOrderingEnabled && shop.deliverySettings.dineInEnabled;
  const sanitizedUrlTable = tableOrderingEnabled ? sanitizeTableNumber(tableNumberFromUrl) : '';
  const tableOptions = useMemo(
    () => (tableOrderingEnabled ? buildTableList(shop.tableCount, shop.tableLabels) : []),
    [tableOrderingEnabled, shop.tableCount, shop.tableLabels]
  );

  const [activeTableFromQr, setActiveTableFromQr] = useState<string>(() => {
    if (!tableOrderingEnabled) return '';
    if (sanitizedUrlTable) return sanitizedUrlTable;
    return getStoredTableNumber(shop.slug);
  });

  useEffect(() => {
    if (!tableOrderingEnabled) {
      clearStoredTableNumber(shop.slug);
      setActiveTableFromQr('');
      return;
    }
    if (sanitizedUrlTable) {
      setStoredTableNumber(shop.slug, sanitizedUrlTable);
      setActiveTableFromQr(sanitizedUrlTable);
    } else {
      const stored = getStoredTableNumber(shop.slug);
      setActiveTableFromQr(stored);
    }
  }, [shop.slug, sanitizedUrlTable, tableOrderingEnabled]);

  const computeDefaultFulfillment = (hasQrTable: boolean): FulfillmentType => {
    if (hasQrTable && dineInAllowed) return 'dine_in';
    if (shop.deliverySettings.homeDeliveryEnabled) return 'home_delivery';
    if (shop.deliverySettings.selfPickupEnabled) return 'self_pickup';
    return dineInAllowed ? 'dine_in' : 'self_pickup';
  };

  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>(() =>
    computeDefaultFulfillment(Boolean(activeTableFromQr))
  );
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState(() => loadLastCustomerPhone());
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState<number | undefined>(undefined);
  const [deliveryLng, setDeliveryLng] = useState<number | undefined>(undefined);
  const [locatingDelivery, setLocatingDelivery] = useState(false);
  const [deliveryGeoError, setDeliveryGeoError] = useState('');
  const [checkoutOrderRef, setCheckoutOrderRef] = useState(() =>
    `${shop.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'ORD'}-${String(Date.now()).slice(-4)}`
  );
  const drawerScrollRef = useRef<HTMLDivElement | null>(null);
  const [receiptEmailStatus, setReceiptEmailStatus] = useState<{
    sending: boolean;
    sent: boolean;
    targetEmail?: string;
    error?: string | null;
  } | null>(null);
  const [tableNumber, setTableNumber] = useState(() =>
    tableOrderingEnabled ? activeTableFromQr : ''
  );

  useEffect(() => {
    if (!tableOrderingEnabled) {
      setTableNumber('');
      setFulfillmentType((prev) =>
        prev === 'dine_in'
          ? shop.deliverySettings.homeDeliveryEnabled
            ? 'home_delivery'
            : 'self_pickup'
          : prev
      );
      return;
    }
    if (activeTableFromQr) {
      setTableNumber(activeTableFromQr);
      if (dineInAllowed) {
        setFulfillmentType('dine_in');
      }
    }
  }, [tableOrderingEnabled, activeTableFromQr, dineInAllowed, shop.deliverySettings.homeDeliveryEnabled]);

  const isTableLocked = tableOrderingEnabled && Boolean(activeTableFromQr);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [utrNumber, setUtrNumber] = useState('');
  const [utrError, setUtrError] = useState('');
  const [redeemEnabled, setRedeemEnabled] = useState(false);
  const [requestedPoints, setRequestedPoints] = useState(0);
  const [checkoutError, setCheckoutError] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);

  useEffect(() => {
    if (checkoutError && drawerScrollRef.current) {
      drawerScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [checkoutError]);

  const theme = useMemo(() => resolveShopTheme(shop), [shop]);
  const cardRadiusClass = getThemeRadiusClass(theme.borderRadius);
  const buttonRadiusClass = getThemeButtonRadiusClass(theme.borderRadius);
  const heroHeadline = theme.bannerHeadline || shop.tagline;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevTitle = document.title;
    const storeTitle = `${shop.name} — Order Online on ${brandSettings.brandName}`;
    const storeDesc =
      shop.tagline || `Order directly from ${shop.name} with zero commission and direct UPI checkout.`;
    const ogImg = shop.themeConfig?.bannerUrl || shop.heroImageUrl || '/brand/app-icon-512.png';

    document.title = storeTitle;
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    const prevOgTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
    const prevOgDesc = document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '';
    const prevOgImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';

    setMeta('meta[property="og:title"]', storeTitle);
    setMeta('meta[property="og:description"]', storeDesc);
    setMeta('meta[property="og:image"]', ogImg);

    return () => {
      document.title = prevTitle;
      if (prevOgTitle) setMeta('meta[property="og:title"]', prevOgTitle);
      if (prevOgDesc) setMeta('meta[property="og:description"]', prevOgDesc);
      if (prevOgImg) setMeta('meta[property="og:image"]', prevOgImg);
    };
  }, [shop.name, shop.tagline, shop.themeConfig?.bannerUrl, shop.heroImageUrl]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (vegOnly && p.dietary !== 'veg') return false;
      if (!debouncedSearchQuery.trim()) return true;
      return matchesProductSearch(p, debouncedSearchQuery);
    });
  }, [products, selectedCategory, vegOnly, debouncedSearchQuery]);

  const cartItemCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );
  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + getCartItemUnitPrice(item) * item.quantity, 0),
    [cart]
  );

  const shopDistanceKm = useMemo(
    () => getShopDistanceKm(shop, customerLocation),
    [shop, customerLocation]
  );

  const deliveryCalc = useMemo(
    () => calculateDelivery(subtotal, shop.deliverySettings, fulfillmentType, shopDistanceKm),
    [subtotal, shop.deliverySettings, fulfillmentType, shopDistanceKm]
  );

  const effectiveLoyaltySettings = liveLoyaltySettings || shop.loyaltySettings;

  // Live privacy-safe RPC lookup for customer's own balance by 10-digit phone
  useEffect(() => {
    const cleanPhone = normalizePhone(customerPhone);
    if (!effectiveLoyaltySettings.enabled || cleanPhone.length < 10) {
      setRemoteLoyaltyAccount(null);
      setLoyaltyLookupLoading(false);
      return;
    }
    let cancelled = false;
    setLoyaltyLookupLoading(true);
    const timer = window.setTimeout(() => {
      fetchCustomerLoyaltyBalanceInSupabase(shop.id, cleanPhone)
        .then((acc) => {
          if (!cancelled) {
            setRemoteLoyaltyAccount(acc);
          }
        })
        .catch(() => {
          if (!cancelled) setRemoteLoyaltyAccount(null);
        })
        .finally(() => {
          if (!cancelled) setLoyaltyLookupLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [shop.id, customerPhone, effectiveLoyaltySettings.enabled]);

  const localLoyaltyAccount = useMemo(
    () => getLoyaltyAccount(loyaltyAccounts, shop.id, customerPhone),
    [loyaltyAccounts, shop.id, customerPhone]
  );

  const loyaltyAccount = remoteLoyaltyAccount || localLoyaltyAccount;

  const availablePoints = loyaltyAccount?.pointsBalance || 0;
  const maxCheck = useMemo(
    () =>
      calculateLoyalty(
        subtotal,
        deliveryCalc.deliveryFee,
        availablePoints,
        availablePoints,
        effectiveLoyaltySettings
      ),
    [subtotal, deliveryCalc.deliveryFee, availablePoints, effectiveLoyaltySettings]
  );

  // Clamp requestedPoints dynamically whenever subtotal, balance, or store rules change
  useEffect(() => {
    if (redeemEnabled && maxCheck.maxRedeemablePoints === 0) {
      setRedeemEnabled(false);
      setRequestedPoints(0);
    } else if (redeemEnabled && requestedPoints > maxCheck.maxRedeemablePoints) {
      setRequestedPoints(maxCheck.maxRedeemablePoints);
    }
  }, [redeemEnabled, requestedPoints, maxCheck.maxRedeemablePoints]);

  const effectiveRequestedPoints = redeemEnabled
    ? requestedPoints > 0
      ? Math.min(requestedPoints, maxCheck.maxRedeemablePoints)
      : maxCheck.maxRedeemablePoints
    : 0;

  const loyaltyCalc = useMemo(
    () =>
      calculateLoyalty(
        subtotal,
        deliveryCalc.deliveryFee,
        availablePoints,
        effectiveRequestedPoints,
        effectiveLoyaltySettings
      ),
    [
      subtotal,
      deliveryCalc.deliveryFee,
      availablePoints,
      effectiveRequestedPoints,
      effectiveLoyaltySettings,
    ]
  );

  // Active promo code lookup & real-time discount validation
  const matchedAppliedPromo = useMemo(
    () => findApplicablePromoByCode(storefrontPromotions, appliedPromoCode),
    [storefrontPromotions, appliedPromoCode]
  );

  const promoEval = useMemo(() => {
    if (!appliedPromoCode) return null;
    if (!matchedAppliedPromo) {
      return {
        valid: false,
        code: appliedPromoCode,
        discountAmount: 0,
        reason: `Promo code ${appliedPromoCode} is not active for this store.`,
      };
    }
    return validateAndCalculatePromoDiscount(matchedAppliedPromo, subtotal);
  }, [appliedPromoCode, matchedAppliedPromo, subtotal]);

  const promoDiscount = promoEval?.valid ? promoEval.discountAmount : 0;
  const finalPayableWithPromo = Math.max(0, Math.round(loyaltyCalc.finalPayable - promoDiscount));

  const applyPromoCodeValue = React.useCallback(
    (rawCode: string, copyToClipboard = false) => {
      const code = (rawCode || '').trim().toUpperCase();
      if (!code) {
        setPromoFeedback({ type: 'error', text: 'Enter a promo code to apply.' });
        return;
      }
      if (copyToClipboard) {
        handleCopyPromoCode(code);
      }
      const match = findApplicablePromoByCode(storefrontPromotions, code);
      if (!match) {
        setPromoFeedback({ type: 'error', text: `Code "${code}" is invalid or expired.` });
        showToast({ title: 'Promo unavailable', description: `Code "${code}" is invalid or expired.`, variant: 'error' });
        return;
      }
      setAppliedPromoCode(code);
      setPromoInput(code);
      const check = validateAndCalculatePromoDiscount(match, subtotal);
      if (check.valid) {
        setPromoFeedback({ type: 'ok', text: `${code} applied! You save ₹${check.discountAmount}.` });
        showToast({
          title: `Promo ${code} applied`,
          description: `Saving ₹${check.discountAmount} on this order.`,
          variant: 'success',
        });
      } else {
        setPromoFeedback({ type: 'error', text: check.reason || `Code ${code} saved for checkout.` });
        showToast({
          title: `Promo ${code} saved`,
          description: check.reason || 'Add more items to unlock this discount.',
          variant: 'info',
        });
      }
    },
    [storefrontPromotions, subtotal, showToast]
  );

  const handlePromotionAction = React.useCallback(
    (promo: Promotion) => {
      if (promo.promoCode && (promo.type === 'promo_code' || promo.targetType === 'none' || promo.ctaLink.includes('?promo='))) {
        applyPromoCodeValue(promo.promoCode, true);
        return;
      }
      switch (promo.targetType) {
        case 'product':
          if (promo.targetId) {
            focusProductById(promo.targetId);
          } else if (promo.ctaLink.includes('product=')) {
            const match = promo.ctaLink.match(/[?&]product=([^&]+)/);
            if (match) focusProductById(decodeURIComponent(match[1]));
          }
          return;
        case 'category':
          if (promo.targetId) {
            focusCategory(promo.targetId);
          } else if (promo.ctaLink.includes('category=')) {
            const match = promo.ctaLink.match(/[?&]category=([^&]+)/);
            if (match) focusCategory(decodeURIComponent(match[1]));
          }
          return;
        case 'store': {
          const slug = (promo.targetId || promo.ctaLink.replace(/^\//, '').split('?')[0] || '').trim();
          if (slug) {
            onNavigate({ view: 'storefront', shopSlug: slug });
          }
          return;
        }
        case 'referral':
          onNavigate({ view: 'dashboard', tab: 'referrals' });
          return;
        case 'custom_url':
          if (promo.ctaLink && isSafeBannerLink(promo.ctaLink)) {
            if (promo.ctaLink.startsWith('http')) {
              window.open(promo.ctaLink, '_blank', 'noopener,noreferrer');
            } else {
              window.location.assign(promo.ctaLink);
            }
          }
          return;
        default:
          if (promo.promoCode) {
            applyPromoCodeValue(promo.promoCode, true);
          }
      }
    },
    [applyPromoCodeValue, focusProductById, focusCategory, onNavigate]
  );

  const catalogShops = useMemo(
    () => (allShops.length > 0 ? allShops : [shop]),
    [allShops, shop]
  );
  const isMultiStore = useMemo(() => isCombinedMultiStoreCart(cart), [cart]);
  const storeGroups = useMemo(
    () =>
      groupCartByStore(
        cart,
        catalogShops,
        customerLocation,
        fulfillmentType === 'self_pickup' ? 'self_pickup' : 'home_delivery'
      ),
    [cart, catalogShops, customerLocation, fulfillmentType]
  );
  const primaryCartShop = useMemo(() => {
    if (isMultiStore) return shop;
    const onlySid = cart[0]?.storeId || cart[0]?.product.shopId;
    return catalogShops.find((s) => s.id === onlySid) || shop;
  }, [isMultiStore, cart, catalogShops, shop]);
  const combinedSubtotal = useMemo(
    () => storeGroups.reduce((sum, g) => sum + g.subtotal, 0),
    [storeGroups]
  );
  const combinedDeliveryFee = useMemo(
    () => storeGroups.reduce((sum, g) => sum + g.deliveryCalc.deliveryFee, 0),
    [storeGroups]
  );
  const combinedGrandTotal = combinedSubtotal + combinedDeliveryFee;
  const allMultiGroupsMeetMin = useMemo(
    () => storeGroups.every((g) => g.deliveryCalc.meetsMinOrder),
    [storeGroups]
  );
  const hasOnlyOutOfStockSearchMatches = useMemo(
    () =>
      searchQuery.trim().length > 0 &&
      filteredProducts.length > 0 &&
      filteredProducts.every((p) => !p.inStock),
    [searchQuery, filteredProducts]
  );

  const getStorePaymentMethod = (storeId: string): PaymentMethod =>
    paymentByStore[storeId] || 'upi';

  const getActiveVariant = (product: Product) => {
    if (!hasProductVariants(product)) return null;
    const pickedId = selectedVariantByProduct[product.id];
    return findProductVariant(product, pickedId) || getDefaultVariant(product);
  };

  const getQty = (productId: string, variantId?: string) => {
    const key = getCartItemKey(productId, variantId);
    return cart.find((item) => getCartItemKey(item) === key)?.quantity || 0;
  };

  const addItemFromShop = (
    targetShop: Shop,
    product: Product,
    showNotice = false,
    variantId?: string
  ) => {
    const targetOpen = targetShop.id === shop.id ? openStatus.isOpenNow : getStoreOpenStatus(targetShop).isOpenNow;
    const chosenVariant = hasProductVariants(product)
      ? findProductVariant(product, variantId ?? selectedVariantByProduct[product.id])
      : null;
    const available = chosenVariant
      ? isVariantAvailable(product, chosenVariant)
      : product.inStock;
    if (!available || !targetOpen) return;

    const availUnits = chosenVariant
      ? product.trackStock && typeof chosenVariant.stockQty === 'number'
        ? Math.max(0, Math.floor(chosenVariant.stockQty))
        : Number.POSITIVE_INFINITY
      : getAvailableSellableUnits(product);

    const lineKey = getCartItemKey(product.id, chosenVariant?.id);
    const existingLine = cart.find((i) => getCartItemKey(i) === lineKey);
    if (product.trackStock && Number.isFinite(availUnits) && (existingLine?.quantity || 0) >= availUnits) {
      const unitInfo = product.unitType
        ? ` (${formatStockWithUnit(getProductStockQuantity(product), getProductUnitType(product))} available)`
        : '';
      setNearbyAddedNotice(`Max stock reached for ${product.name}${unitInfo}`);
      window.setTimeout(() => setNearbyAddedNotice(''), 2600);
      return;
    }

    setIdempotencyKey(generateIdempotencyKey());
    setCart((prev) => {
      const existing = prev.find((i) => getCartItemKey(i) === lineKey);
      if (existing) {
        return prev.map((i) =>
          getCartItemKey(i) === lineKey ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        tagCartItemWithStore(
          product,
          targetShop,
          1,
          chosenVariant
            ? {
                variantId: chosenVariant.id,
                variantLabel: chosenVariant.label,
                unitPrice: chosenVariant.price,
              }
            : undefined
        ),
      ];
    });
    if (showNotice) {
      setNearbyAddedNotice(
        `Added ${chosenVariant ? `${product.name} (${chosenVariant.label})` : product.name} from ${targetShop.name}`
      );
      window.setTimeout(() => setNearbyAddedNotice(''), 2600);
    }
  };

  const addToCart = (product: Product, variantId?: string) =>
    addItemFromShop(shop, product, false, variantId);

  const updateQty = (productId: string, delta: number, variantId?: string) => {
    const key = getCartItemKey(productId, variantId);
    if (delta > 0) {
      const line = cart.find((i) => getCartItemKey(i) === key);
      const prod = products.find((p) => p.id === productId) || allProducts.find((p) => p.id === productId);
      if (prod && prod.trackStock) {
        const chosenVariant = variantId ? findProductVariant(prod, variantId) : null;
        const maxUnits = chosenVariant
          ? typeof chosenVariant.stockQty === 'number'
            ? Math.max(0, Math.floor(chosenVariant.stockQty))
            : Number.POSITIVE_INFINITY
          : getAvailableSellableUnits(prod);
        if (Number.isFinite(maxUnits) && (line?.quantity || 0) + delta > maxUnits) {
          setNearbyAddedNotice(`Only ${maxUnits} available for ${prod.name}`);
          window.setTimeout(() => setNearbyAddedNotice(''), 2400);
          return;
        }
      }
    }
    setCart((prev) =>
      prev
        .map((i) => (getCartItemKey(i) === key ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setDeliveryGeoError('Location access is not supported by this browser. Please enter your address manually.');
      return;
    }
    setLocatingDelivery(true);
    setDeliveryGeoError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setDeliveryLat(lat);
        setDeliveryLng(lng);
        try {
          const rev = await reverseGeocodeCoords(lat, lng);
          if (rev && !customerAddress.trim()) {
            const parts = [rev.area, rev.city, rev.pincode].filter(Boolean);
            if (parts.length > 0) {
              setCustomerAddress(parts.join(', '));
            }
          }
        } catch {
          // Keep GPS coordinates even if reverse geocoding is unavailable
        } finally {
          setLocatingDelivery(false);
        }
      },
      (err) => {
        setLocatingDelivery(false);
        setDeliveryGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. You can still type your delivery address manually.'
            : 'Could not detect your GPS location right now. Please enter your address manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (placingOrder) return;
    setCheckoutError('');
    setUtrError('');
    if (cart.length === 0) {
      setCheckoutError('Your cart is empty.');
      return;
    }
    if (!customerName.trim()) {
      setCheckoutError('Please enter your name.');
      return;
    }
    if (normalizePhone(customerPhone).length < 10) {
      setCheckoutError('Please enter a valid 10-digit phone number.');
      return;
    }
    if (isMultiStore && onPlaceSplitOrder) {
      const multiFulfillment: FulfillmentType =
        fulfillmentType === 'self_pickup' ? 'self_pickup' : 'home_delivery';
      if (multiFulfillment === 'home_delivery' && !customerAddress.trim()) {
        setCheckoutError('Please enter your full delivery address (House/Flat No., Street, Landmark).');
        return;
      }
      if (!allMultiGroupsMeetMin) {
        setCheckoutError('One or more stores have not met their minimum delivery order amount.');
        return;
      }
      if (!privacyConsent) {
        setCheckoutError(
          'Please agree to share your order details with the selected stores and accept the Privacy Policy & Terms.'
        );
        return;
      }
      const cleanEmail = customerEmail.trim().toLowerCase();
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        setCheckoutError('Enter a valid email address or leave email blank.');
        return;
      }
      const includeCoords = multiFulfillment === 'home_delivery' && hasValidCoords(deliveryLat, deliveryLng);
      setPlacingOrder(true);
      try {
        const cleanPhone = normalizePhone(customerPhone);
        saveLastCustomerPhone(cleanPhone);
        const resolvedPayments: Record<string, PaymentMethod> = {};
        for (const g of storeGroups) {
          resolvedPayments[g.storeId] = getStorePaymentMethod(g.storeId);
        }
        const createdOrders = await onPlaceSplitOrder({
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          customerAddress:
            multiFulfillment === 'home_delivery' ? customerAddress.trim() : 'Self-Pickup',
          ...(includeCoords ? { deliveryLat, deliveryLng } : {}),
          fulfillmentType: multiFulfillment,
          paymentByStore: resolvedPayments,
          cart,
        });
        setConfirmedSplitOrders(createdOrders);
        setConfirmedOrder(createdOrders[0] || null);
        setCart([]);
        setSplitUtrDrafts({});
        setSplitUtrErrors({});
        setSplitUtrSaved({});
        setStep('confirmed');

        // Async non-blocking Receipt PDF email dispatch for each split sub-order
        setReceiptEmailStatus({ sending: true, sent: false, targetEmail: cleanEmail || undefined });
        void Promise.all(
          createdOrders.map((sub) => {
            const targetShop = allShops.find((s) => s.id === sub.shopId) || shop;
            return sendOrderReceiptPdfEmail({
              order: sub,
              shop: targetShop,
              customerEmail: cleanEmail || undefined,
              sendToOwner: true,
            });
          })
        ).then((results) => {
          const anySent = results.some((r) => r.sent);
          const firstErr = results.find((r) => r.error)?.error || null;
          setReceiptEmailStatus({
            sending: false,
            sent: anySent,
            targetEmail: cleanEmail || undefined,
            error: anySent ? null : firstErr,
          });
        });
      } catch (err) {
        console.error('[CustomerStorefront] Split order placement failed:', err);
        setCheckoutError(
          err instanceof Error ? err.message : 'Unable to place your combined order right now.'
        );
      } finally {
        setPlacingOrder(false);
      }
      return;
    }

    const effectiveFulfillment: FulfillmentType =
      !tableOrderingEnabled && fulfillmentType === 'dine_in'
        ? shop.deliverySettings.homeDeliveryEnabled
          ? 'home_delivery'
          : 'self_pickup'
        : fulfillmentType;
    const cleanTable = tableOrderingEnabled
      ? sanitizeTableNumber(isTableLocked ? activeTableFromQr : tableNumber)
      : '';

    if (effectiveFulfillment === 'home_delivery' && !customerAddress.trim()) {
      setCheckoutError('Please enter your full delivery address (House/Flat No., Street, Landmark).');
      return;
    }
    if (effectiveFulfillment === 'dine_in' && !cleanTable) {
      setCheckoutError('Please select or enter your table number.');
      return;
    }
    if (effectiveFulfillment === 'home_delivery' && deliveryCalc.isOutsideDeliveryRange) {
      setCheckoutError(
        deliveryCalc.appliedRuleLabel || 'Your location is outside this store’s delivery range. Switch to Self-Pickup.'
      );
      return;
    }
    if (!deliveryCalc.meetsMinOrder) {
      setCheckoutError(
        `Add ${formatINR(deliveryCalc.amountNeededForMinOrder)} more to meet the minimum order for Home Delivery.`
      );
      return;
    }
    if (!privacyConsent) {
      setCheckoutError(
        `Please agree to share your order details with ${primaryCartShop.name} and accept the Privacy Policy & Terms.`
      );
      return;
    }

    let normalizedUtr: string | undefined;
    if (paymentMethod === 'upi') {
      if (!hasStoreUpi) {
        setCheckoutError(
          `This store hasn't added their UPI ID yet. Please ask the store owner to update UPI ID in Store Settings, or choose Cash on Delivery.`
        );
        return;
      }
      const utrCheck = validateUtrNumber(utrNumber, { required: true });
      if (!utrCheck.valid || !utrCheck.normalized) {
        const msg =
          utrCheck.error || 'Please enter the valid 12-digit UTR number from your UPI app';
        setUtrError(msg);
        setCheckoutError(msg);
        return;
      }
      normalizedUtr = utrCheck.normalized;
    }

    const cleanEmail = customerEmail.trim().toLowerCase();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      setCheckoutError('Enter a valid email address or leave email blank.');
      return;
    }

    const includeDeliveryCoords =
      effectiveFulfillment === 'home_delivery' && hasValidCoords(deliveryLat, deliveryLng);

    setPlacingOrder(true);
    try {
      const cleanPhone = normalizePhone(customerPhone);
      saveLastCustomerPhone(cleanPhone);
      const order = await orderSubmissionQueue.enqueue(async () =>
        onPlaceOrder({
          shopId: primaryCartShop.id,
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          customerAddress:
            effectiveFulfillment === 'home_delivery'
              ? customerAddress.trim()
              : effectiveFulfillment === 'dine_in'
                ? `Table #${cleanTable}`
                : 'Self-Pickup',
          ...(includeDeliveryCoords ? { deliveryLat, deliveryLng } : {}),
          tableNumber: effectiveFulfillment === 'dine_in' ? cleanTable : undefined,
          fulfillmentType: effectiveFulfillment,
          paymentMethod,
          utrNumber: normalizedUtr,
          items: cart,
          subtotal,
          deliveryFee: deliveryCalc.deliveryFee,
          loyaltyPointsRedeemed: loyaltyCalc.redeemedPoints,
          loyaltyDiscount: loyaltyCalc.discountInr,
          loyaltyPointsEarned: loyaltyCalc.pointsToEarn,
          promoCode: promoEval?.valid ? promoEval.code : undefined,
          discountAmount: promoDiscount > 0 ? promoDiscount : undefined,
          totalAmount: finalPayableWithPromo,
          idempotencyKey,
        })
      );

      setConfirmedSplitOrders([]);
      setConfirmedOrder(cleanEmail ? { ...order, customerEmail: cleanEmail } : order);
      setCart([]);
      setUtrNumber('');
      setUtrError('');
      setRedeemEnabled(false);
      setRequestedPoints(0);
      setAppliedPromoCode('');
      setPromoInput('');
      setPromoFeedback(null);
      setIdempotencyKey(generateIdempotencyKey());
      setCheckoutOrderRef(
        `${primaryCartShop.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'ORD'}-${String(Date.now()).slice(-4)}`
      );

      // Async non-blocking Receipt PDF email dispatch (checkout stays instant)
      setReceiptEmailStatus({ sending: true, sent: false, targetEmail: cleanEmail || undefined });
      void sendOrderReceiptPdfEmail({
        order,
        shop: primaryCartShop,
        customerEmail: cleanEmail || undefined,
        sendToOwner: true,
      }).then((res) => {
        setReceiptEmailStatus({
          sending: false,
          sent: res.sent,
          targetEmail: cleanEmail || undefined,
          error: res.sent ? null : res.error,
        });
      });

      // Immediately redirect single-store order to live real-time Order Tracking screen
      setDrawerOpen(false);
      setStep('cart');
      onNavigate({
        view: 'customer_orders',
        shopSlug: primaryCartShop.slug,
        groupOrderId: order.orderCode,
        phone: cleanPhone,
        tableNumber: order.fulfillmentType === 'dine_in' ? order.tableNumber : undefined,
      });
    } catch (err) {
      console.error('[CustomerStorefront] Order placement failed:', err);
      setCheckoutError(
        err instanceof Error ? err.message : 'Unable to place your order right now. Please try again.'
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleSaveSplitUtr = async (order: Order) => {
    const raw = (splitUtrDrafts[order.id] ?? order.utrNumber ?? '').trim();
    const check = validateUtrNumber(raw);
    if (!check.valid || !check.normalized) {
      setSplitUtrErrors((p) => ({
        ...p,
        [order.id]: check.error || 'Enter a valid 12-digit UTR number.',
      }));
      return;
    }
    setSplitUtrErrors((p) => ({ ...p, [order.id]: '' }));
    setSplitUtrSaving((p) => ({ ...p, [order.id]: true }));
    try {
      if (onSubmitOrderUtr) {
        await onSubmitOrderUtr(order.id, check.normalized);
      }
      setConfirmedSplitOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                utrNumber: check.normalized,
                paymentStatus: 'pending_verification',
                paymentRejectionNote: undefined,
              }
            : o
        )
      );
      setConfirmedOrder((prev) =>
        prev && prev.id === order.id
          ? {
              ...prev,
              utrNumber: check.normalized,
              paymentStatus: 'pending_verification',
              paymentRejectionNote: undefined,
            }
          : prev
      );
      setRetryUtrOpenId((prev) => (prev === order.id ? null : prev));
      setSplitUtrSaved((p) => ({ ...p, [order.id]: true }));
    } catch (err) {
      setSplitUtrErrors((p) => ({
        ...p,
        [order.id]: err instanceof Error ? err.message : 'Could not save UTR proof.',
      }));
    } finally {
      setSplitUtrSaving((p) => ({ ...p, [order.id]: false }));
    }
  };

  const handleCopyStoreUpi = async (orderId: string, upiId: string) => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpiOrderId(orderId);
      window.setTimeout(() => setCopiedUpiOrderId(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const activeCheckoutShop = primaryCartShop || shop;
  const hasStoreUpi = isStoreUpiConfigured(activeCheckoutShop.upiId);
  const upiUri = hasStoreUpi
    ? buildStoreUpiUri({
        upiId: activeCheckoutShop.upiId,
        storeName: activeCheckoutShop.name,
        amount: finalPayableWithPromo,
        orderCode: checkoutOrderRef,
      })
    : '';

  const storeCssVars = {
    backgroundColor: theme.backgroundColor,
    color: theme.textColor,
    '--store-primary': theme.primaryColor,
    '--store-accent': theme.accentColor,
    '--store-bg': theme.backgroundColor,
    '--store-surface': theme.surfaceColor,
    '--store-text': theme.textColor,
  } as React.CSSProperties;

  return (
    <div
      data-storefront-root="true"
      className="min-h-screen pb-24"
      style={storeCssVars}
    >
      {/* Compact Sticky Store Header (mobile friendly <= 60px) */}
      <header
        className="sticky top-0 z-30 backdrop-blur border-b border-slate-200/80"
        style={{ backgroundColor: `${theme.surfaceColor}F2` }}
      >
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              aria-label={`Back to ${brandSettings.brandName} home`}
              className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {theme.logoUrl && (
              <img
                src={theme.logoUrl}
                alt={`${shop.name} logo`}
                className="w-8 h-8 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold truncate" style={{ color: theme.textColor }}>
                {shop.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {openStatus.shortLabel} · {shop.deliverySettings.estimatedTimeMinutes + (shop.busyModeExtraMins || 0)} min
                {shopDistanceKm !== null ? ` · ${formatDistanceLabel(shopDistanceKm)}` : ''}
                {isTableLocked ? ` · ${formatTableBadgeLabel(activeTableFromQr)}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact />
            <div className="hidden md:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  view: 'customer_orders',
                  shopSlug: shop.slug,
                  tableNumber: tableOrderingEnabled && isTableLocked ? activeTableFromQr : undefined,
                })
              }
              aria-label={t('nav.myOrders')}
              title={t('nav.myOrders')}
              className={`inline-flex items-center gap-1.5 ${buttonRadiusClass} border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.myOrders')}</span>
            </button>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              aria-label={t('nav.shareQr')}
              title={t('nav.shareQr')}
              className={`inline-flex items-center gap-1.5 ${buttonRadiusClass} border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span className="hidden md:inline">{t('nav.shareQr')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(
                  (confirmedSplitOrders.length >= 2 || confirmedOrder) && cart.length === 0
                    ? 'confirmed'
                    : 'cart'
                );
                setDrawerOpen(true);
              }}
              aria-label={`Open cart with ${cartItemCount} items`}
              className={`inline-flex items-center gap-1.5 sm:gap-2 ${buttonRadiusClass} px-3 sm:px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer`}
              style={{ backgroundColor: theme.primaryColor }}
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">{cartItemCount}</span>
              {subtotal > 0 && (
                <span className="hidden sm:inline font-mono tabular-nums">
                  · {formatINR(subtotal)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-6">
        {isTableLocked && (
          <div
            role="status"
            className="inline-flex items-center gap-2 rounded-full border border-[#FED7AA] bg-[#FFF5EB] px-4 py-2 text-xs sm:text-sm font-bold text-[#111827] shadow-xs"
          >
            <UtensilsCrossed className="w-4 h-4 text-[#FF6B00] shrink-0" aria-hidden="true" />
            <span>
              Ordering for <span className="text-[#FF6B00]">{formatTableBadgeLabel(activeTableFromQr)}</span> (Dine-In)
            </span>
          </div>
        )}

        {/* Dynamic Real-Time Promotions Carousel (Banners, Ads, Offers & Promo Codes) */}
        {storefrontPromotions.length > 0 && (
          <PromotionsCarousel
            promotions={storefrontPromotions}
            themeColor={theme.primaryColor}
            appliedPromoCode={promoEval?.valid ? promoEval.code : undefined}
            onAction={handlePromotionAction}
          />
        )}
        {/* Legacy fallback hidden when merged into PromotionsCarousel */}
        {false && topBanners.length > 0 && (
          <div className="space-y-3" aria-label="Store announcements">
            {topBanners.map((banner) => {
              const hasSafeImg = isSafeHttpOrRelativeUrl(banner.imageUrl);
              const hasSafeLink = isSafeBannerLink(banner.ctaLink);
              return (
                <div
                  key={banner.id}
                  className={`relative ${cardRadiusClass} overflow-hidden border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 text-white`}
                  style={{
                    background: `linear-gradient(120deg, ${theme.primaryColor} 0%, ${theme.accentColor} 100%)`,
                  }}
                >
                  {hasSafeImg && (
                    <img
                      src={banner.imageUrl}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover opacity-30"
                    />
                  )}
                  <div className="relative min-w-0 flex-1">
                    <div className="text-sm sm:text-base font-bold leading-snug drop-shadow-xs">
                      {banner.headline}
                    </div>
                    {banner.subtext && (
                      <p className="text-xs sm:text-sm text-white/90 mt-0.5 leading-snug">
                        {banner.subtext}
                      </p>
                    )}
                  </div>
                  {banner.ctaText && hasSafeLink && (
                    <a
                      href={banner.ctaLink}
                      target={banner.ctaLink!.startsWith('http') ? '_blank' : undefined}
                      rel={banner.ctaLink!.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className={`relative inline-flex items-center justify-center ${buttonRadiusClass} bg-white text-slate-900 hover:bg-slate-100 px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 shadow-xs`}
                    >
                      {banner.ctaText}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Storefront Hero Banner (Driven by active theme bannerStyle / heroStyle) */}
        {theme.bannerStyle === 'minimal' || theme.heroStyle === 'minimal' ? (
          <section
            className={`${cardRadiusClass} border border-slate-200 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
            style={{
              backgroundColor: theme.surfaceColor,
              borderLeftWidth: '5px',
              borderLeftColor: theme.primaryColor,
            }}
          >
            <div className="max-w-2xl">
              <div className="text-xs font-semibold" style={{ color: openStatus.isOpenNow ? '#0C831F' : '#B91C1C' }}>
                {openStatus.badgeLabel}
                {isTableLocked ? ` · Dine-In ${formatTableBadgeLabel(activeTableFromQr)}` : ''}
                {` · ${describeDeliveryPricingSummary(shop.deliverySettings)}`}
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                {theme.logoUrl && (
                  <img
                    src={theme.logoUrl}
                    alt={`${shop.name} logo`}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                  />
                )}
                <h1
                  className="text-2xl sm:text-3xl font-bold tracking-tight"
                  style={{ color: theme.textColor }}
                >
                  {shop.name}
                </h1>
              </div>
              <div className="mt-1.5">
                <StoreRatingBadge
                  avgRating={ratingStats.avgRating}
                  reviewCount={ratingStats.reviewCount}
                  onClick={() => setReviewsDrawerOpen(true)}
                />
              </div>
              <p className="mt-1 text-sm text-slate-600">{heroHeadline}</p>
            </div>
            {shop.loyaltySettings.enabled && (
              <div
                className={`${cardRadiusClass} border border-slate-200 px-4 py-2.5 shrink-0`}
                style={{ backgroundColor: `${theme.accentColor}14` }}
              >
                <div
                  className="flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: theme.primaryColor }}
                >
                  <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                  Earn {shop.loyaltySettings.pointsPer100} pts / ₹100
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  1 pt = {formatINR(shop.loyaltySettings.pointValueInr)} off at checkout
                </div>
              </div>
            )}
          </section>
        ) : theme.heroStyle === 'split' && theme.bannerStyle === 'classic' ? (
          <section
            className={`${cardRadiusClass} overflow-hidden border border-slate-200 grid grid-cols-1 md:grid-cols-12`}
            style={{ backgroundColor: theme.primaryColor }}
          >
            <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center text-white">
              <div className="text-xs font-medium text-white/90">
                {openStatus.badgeLabel}
                {isTableLocked ? ` · Dine-In ${formatTableBadgeLabel(activeTableFromQr)}` : ''}
                {` · ${describeDeliveryPricingSummary(shop.deliverySettings)}`}
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                {theme.logoUrl && (
                  <img
                    src={theme.logoUrl}
                    alt={`${shop.name} logo`}
                    className="w-11 h-11 rounded-xl object-cover border border-white/30 bg-white shrink-0"
                  />
                )}
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{shop.name}</h1>
              </div>
              <div className="mt-1.5">
                <StoreRatingBadge
                  avgRating={ratingStats.avgRating}
                  reviewCount={ratingStats.reviewCount}
                  onClick={() => setReviewsDrawerOpen(true)}
                />
              </div>
              <p className="mt-1.5 text-sm text-white/90 max-w-xl">{heroHeadline}</p>
              {shop.loyaltySettings.enabled && (
                <div className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-white/95">
                  <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Earn {shop.loyaltySettings.pointsPer100} pts / ₹100 · 1 pt ={' '}
                  {formatINR(shop.loyaltySettings.pointValueInr)}
                </div>
              )}
            </div>
            <div className="md:col-span-5 relative min-h-[160px] md:min-h-[210px] bg-slate-900">
              {theme.bannerUrl ? (
                <img
                  src={theme.bannerUrl}
                  alt={shop.name}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div
                  className="absolute inset-0"
                  style={{
                    background: `linear-gradient(135deg, ${theme.accentColor} 0%, ${theme.primaryColor} 100%)`,
                  }}
                />
              )}
            </div>
          </section>
        ) : (
          <section
            className={`relative ${cardRadiusClass} overflow-hidden border border-slate-200 min-h-[176px] sm:min-h-[214px] flex items-end`}
            style={{
              background:
                theme.bannerStyle === 'gradient'
                  ? `linear-gradient(135deg, ${theme.primaryColor} 0%, ${theme.accentColor} 100%)`
                  : theme.bannerStyle === 'bold'
                    ? '#0F172A'
                    : `linear-gradient(135deg, ${theme.primaryColor} 0%, #0F172A 100%)`,
            }}
          >
            {theme.bannerUrl && (
              <img
                src={theme.bannerUrl}
                alt={shop.name}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover ${
                  theme.bannerStyle === 'gradient' ? 'opacity-45' : ''
                }`}
              />
            )}
            <div
              className="absolute inset-0"
              style={{
                background:
                  theme.bannerStyle === 'gradient'
                    ? `linear-gradient(135deg, ${theme.primaryColor}CC 0%, ${theme.accentColor}BB 100%)`
                    : theme.bannerStyle === 'bold'
                      ? `linear-gradient(to top, rgba(15,23,42,0.94) 0%, rgba(15,23,42,0.68) 60%, ${theme.primaryColor}44 100%)`
                      : theme.heroStyle === 'full-bleed'
                        ? 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.2) 100%)'
                        : `linear-gradient(125deg, ${theme.primaryColor}E8 0%, rgba(15,23,42,0.86) 100%)`,
              }}
            />
            <div className="relative p-5 sm:p-7 w-full flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <div className="text-xs font-medium text-white/90">
                  {openStatus.badgeLabel}
                  {isTableLocked ? ` · Dine-In ${formatTableBadgeLabel(activeTableFromQr)}` : ''}
                  {` · ${describeDeliveryPricingSummary(shop.deliverySettings)}`}
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  {theme.logoUrl && (
                    <img
                      src={theme.logoUrl}
                      alt={`${shop.name} logo`}
                      className="w-11 h-11 rounded-xl object-cover border border-white/30 bg-white shrink-0"
                    />
                  )}
                  <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight drop-shadow-sm">
                    {shop.name}
                  </h1>
                </div>
                <div className="mt-1.5">
                  <StoreRatingBadge
                    avgRating={ratingStats.avgRating}
                    reviewCount={ratingStats.reviewCount}
                    onClick={() => setReviewsDrawerOpen(true)}
                  />
                </div>
                <p className="mt-1 text-sm text-white/90">{heroHeadline}</p>
              </div>
              {shop.loyaltySettings.enabled && (
                <div
                  className={`backdrop-blur-md border border-white/25 ${cardRadiusClass} px-4 py-2.5 text-white shrink-0`}
                  style={{ backgroundColor: `${theme.accentColor}38` }}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                    Earn {shop.loyaltySettings.pointsPer100} pts / ₹100
                  </div>
                  <div className="text-[11px] text-white/85 mt-0.5">
                    1 pt = {formatINR(shop.loyaltySettings.pointValueInr)} off at checkout
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Active Store Offers & Promo Codes */}
        {activeOffers.length > 0 && (
          <section className="space-y-2" aria-label="Store offers and promo codes">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
              <Tag className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
              <span>Available Offers</span>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
              {activeOffers.map((offer) => {
                const isCopied = copiedPromoCode === offer.promoCode;
                return (
                  <div
                    key={offer.id}
                    className={`min-w-[230px] max-w-[290px] shrink-0 ${cardRadiusClass} border border-dashed border-[#FED7AA] bg-[#FFF5EB] px-3.5 py-2.5 flex items-center justify-between gap-3`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#C2410C] uppercase tracking-wide">
                        {formatOfferBadge(offer)}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                        {offer.title}
                      </div>
                      {(offer.minOrderAmount || 0) > 0 && (
                        <div className="text-[10px] text-slate-600 mt-0.5">
                          Min order {formatINR(offer.minOrderAmount || 0)}
                        </div>
                      )}
                    </div>
                    {offer.promoCode && (
                      <button
                        type="button"
                        onClick={() => applyPromoCodeValue(offer.promoCode, true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2.5 py-1.5 text-[11px] font-mono font-bold text-[#C2410C] hover:bg-orange-50 shrink-0 cursor-pointer"
                        aria-label={`Apply promo code ${offer.promoCode}`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3 text-[#0C831F]" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            {offer.promoCode}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Legacy middleBanners merged into PromotionsCarousel */}
        {false && middleBanners.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3" aria-label="Featured promotions">
            {middleBanners.map((banner) => {
              const hasSafeImg = isSafeHttpOrRelativeUrl(banner.imageUrl);
              const hasSafeLink = isSafeBannerLink(banner.ctaLink);
              return (
                <div
                  key={banner.id}
                  className={`relative ${cardRadiusClass} overflow-hidden border border-slate-200 bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between gap-3 ${
                    middleBanners.length === 1 ? 'md:col-span-2' : ''
                  }`}
                >
                  {hasSafeImg ? (
                    <img
                      src={banner.imageUrl}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover opacity-45"
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{
                        background: `linear-gradient(125deg, ${theme.primaryColor} 0%, #0F172A 100%)`,
                      }}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-900/45 to-transparent" />
                  <div className="relative min-w-0 flex-1">
                    <div className="text-sm font-bold leading-snug">{banner.headline}</div>
                    {banner.subtext && (
                      <p className="text-xs text-white/85 mt-0.5 line-clamp-2">{banner.subtext}</p>
                    )}
                  </div>
                  {banner.ctaText && hasSafeLink && (
                    <a
                      href={banner.ctaLink}
                      target={banner.ctaLink!.startsWith('http') ? '_blank' : undefined}
                      rel={banner.ctaLink!.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className={`relative inline-flex items-center ${buttonRadiusClass} bg-white text-slate-900 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0`}
                    >
                      {banner.ctaText}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!openStatus.isOpenNow && (
          <div
            role="status"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-900 space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${openStatus.dotClass}`} aria-hidden="true" />
              <span>{openStatus.badgeLabel}</span>
            </div>
            <p className="text-xs text-red-800 leading-relaxed">
              {openStatus.bannerText} You can still browse the full menu below — live ordering is paused until the store reopens.
            </p>
            {openNearbyAlternatives.length > 0 && (
              <div className="pt-2 border-t border-red-200/70 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#065F46]">
                  Open Nearby Alternatives:
                </div>
                <div className="flex flex-wrap gap-2">
                  {openNearbyAlternatives.map(({ shop: alt, distanceKm }) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => onNavigate({ view: 'storefront', shopSlug: alt.slug })}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#065F46] hover:bg-[#ECFDF5] cursor-pointer"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0C831F]" aria-hidden="true" />
                      {alt.name}
                      {distanceKm !== null && (
                        <span className="font-mono text-[10px] text-slate-500">
                          · {formatDistanceLabel(distanceKm)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Zomato / Swiggy Style Menu for Restaurants, Standard Grid/List for Retail */}
        {shop.businessType === 'restaurant' ? (
          <section id="storefront-catalog">
            <RestaurantMenuView
              shopName={shop.name}
              products={products}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              primaryColor={theme.primaryColor}
              isStoreOpen={openStatus.isOpenNow}
              highlightedProductId={highlightedProductId}
              getActiveVariant={getActiveVariant}
              onSelectVariant={(productId, variantId) =>
                setSelectedVariantByProduct((prev) => ({ ...prev, [productId]: variantId }))
              }
              getQty={getQty}
              onAdd={(product, variantId) => addToCart(product, variantId)}
              onUpdateQty={updateQty}
              initialCategory={initialCategory}
              renderOutOfStockExtra={
                allShops.length > 1
                  ? (product) => (
                      <NearbyAlternativesBox
                        targetProduct={product}
                        currentShopId={shop.id}
                        allShops={allShops}
                        allProducts={allProducts}
                        customerLocation={customerLocation}
                        onAddNearby={(s, p) => addItemFromShop(s, p, true)}
                        onNavigate={onNavigate}
                        compact
                      />
                    )
                  : undefined
              }
              emptyStateExtra={
                debouncedSearchQuery.trim() && allShops.length > 1 ? (
                  <NearbyAlternativesBox
                    searchQuery={debouncedSearchQuery}
                    currentShopId={shop.id}
                    allShops={allShops}
                    allProducts={allProducts}
                    customerLocation={customerLocation}
                    onAddNearby={(s, p) => addItemFromShop(s, p, true)}
                    onNavigate={onNavigate}
                  />
                ) : null
              }
            />
          </section>
        ) : (
        <>
        {/* Search & Category Controls */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="store-search" className="sr-only">Search catalog</label>
              <input
                id="store-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={STOREFRONT_SEARCH_PLACEHOLDER}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Product categories">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-transparent'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                  style={active ? { backgroundColor: theme.primaryColor } : undefined}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </section>

        {/* Product Catalog (Dynamic Grid or List Layout from active theme) */}
        <section id="storefront-catalog">
          {filteredProducts.length === 0 ? (
            <div
              className={`border border-slate-200 ${cardRadiusClass} p-8 sm:p-12 text-center`}
              style={{ backgroundColor: theme.surfaceColor }}
            >
              <p className="text-sm font-medium text-slate-600">
                No items match your search or filter in {shop.name}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setVegOnly(false);
                }}
                className="mt-3 text-xs font-semibold hover:underline cursor-pointer"
                style={{ color: theme.primaryColor }}
              >
                Reset filters
              </button>
              {debouncedSearchQuery.trim() && allShops.length > 1 && (
                <NearbyAlternativesBox
                  searchQuery={debouncedSearchQuery}
                  currentShopId={shop.id}
                  allShops={allShops}
                  allProducts={allProducts}
                  customerLocation={customerLocation}
                  onAddNearby={(s, p) => addItemFromShop(s, p, true)}
                  onNavigate={onNavigate}
                />
              )}
            </div>
          ) : theme.cardStyle === 'list' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {filteredProducts.map((product) => {
                const activeVariant = getActiveVariant(product);
                const qty = getQty(product.id, activeVariant?.id);
                const displayPrice = activeVariant ? activeVariant.price : product.price;
                const displayUnit = activeVariant ? activeVariant.label : product.unit;
                const variantInStock = activeVariant
                  ? isVariantAvailable(product, activeVariant)
                  : product.inStock;
                const disabled = !variantInStock || !openStatus.isOpenNow;
                return (
                  <article
                    id={`product-${product.id}`}
                    key={product.id}
                    className={`border ${
                      highlightedProductId === product.id
                        ? 'border-emerald-600 ring-2 ring-emerald-500/40'
                        : 'border-slate-200'
                    } ${cardRadiusClass} p-3.5 transition-all`}
                    style={{ backgroundColor: theme.surfaceColor }}
                  >
                    <div className={`flex items-center gap-3.5 ${disabled ? 'opacity-75' : ''}`}>
                      <div
                        className={`w-24 h-24 sm:w-28 sm:h-24 shrink-0 ${buttonRadiusClass} bg-slate-100 overflow-hidden`}
                      >
                        <ProductImage
                          src={product.imageUrl}
                          alt={product.name}
                          category={product.category}
                        />
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="truncate">
                              {product.category} · {displayUnit}
                            </span>
                            {shop.businessType === 'restaurant' && (
                              <DietaryMark dietary={product.dietary} />
                            )}
                          </div>
                          <h2
                            className="mt-0.5 text-sm sm:text-base font-bold leading-snug truncate"
                            style={{ color: theme.textColor }}
                          >
                            {product.name}
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-600 line-clamp-1">
                            {product.description}
                          </p>
                          {hasProductVariants(product) && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {product.variants!.map((v) => {
                                const isSel = activeVariant?.id === v.id;
                                const vAvail = isVariantAvailable(product, v);
                                const vQty = getQty(product.id, v.id);
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() =>
                                      setSelectedVariantByProduct((prev) => ({
                                        ...prev,
                                        [product.id]: v.id,
                                      }))
                                    }
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                                      isSel
                                        ? 'border-[#FF6B00] bg-[#FFF7ED] text-[#CC5500]'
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

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className="text-sm sm:text-base font-bold font-mono tabular-nums"
                              style={{ color: theme.textColor }}
                            >
                              {formatINR(displayPrice)}
                            </span>
                            {activeVariant?.mrp && activeVariant.mrp > activeVariant.price && (
                              <span className="text-[11px] font-mono tabular-nums text-slate-400 line-through">
                                {formatINR(activeVariant.mrp)}
                              </span>
                            )}
                          </div>

                          {!variantInStock ? (
                            <span className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-2 py-0.5">
                              Out of stock
                            </span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => addToCart(product, activeVariant?.id)}
                              className={`inline-flex items-center gap-1 ${buttonRadiusClass} px-3.5 py-1.5 text-xs font-bold text-white transition-colors disabled:bg-slate-300 cursor-pointer disabled:cursor-not-allowed min-h-[34px]`}
                              style={!disabled ? { backgroundColor: theme.primaryColor } : undefined}
                              aria-label={`Add ${product.name} ${displayUnit} to cart`}
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              Add
                            </button>
                          ) : (
                            <div
                              className={`inline-flex items-center ${buttonRadiusClass} text-white overflow-hidden`}
                              style={{ backgroundColor: theme.primaryColor }}
                            >
                              <button
                                type="button"
                                onClick={() => updateQty(product.id, -1, activeVariant?.id)}
                                aria-label={`Remove one ${product.name} ${displayUnit}`}
                                className="px-2 py-1.5 hover:bg-black/15 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-2 text-xs font-bold font-mono tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQty(product.id, 1, activeVariant?.id)}
                                aria-label={`Add one more ${product.name} ${displayUnit}`}
                                className="px-2 py-1.5 hover:bg-black/15 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    {!product.inStock && allShops.length > 1 && (
                      <NearbyAlternativesBox
                        targetProduct={product}
                        currentShopId={shop.id}
                        allShops={allShops}
                        allProducts={allProducts}
                        customerLocation={customerLocation}
                        onAddNearby={(s, p) => addItemFromShop(s, p, true)}
                        onNavigate={onNavigate}
                        compact
                      />
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((product) => {
                const activeVariant = getActiveVariant(product);
                const qty = getQty(product.id, activeVariant?.id);
                const displayPrice = activeVariant ? activeVariant.price : product.price;
                const displayUnit = activeVariant ? activeVariant.label : product.unit;
                const variantInStock = activeVariant
                  ? isVariantAvailable(product, activeVariant)
                  : product.inStock;
                const disabled = !variantInStock || !openStatus.isOpenNow;
                return (
                  <article
                    id={`product-${product.id}`}
                    key={product.id}
                    className={`border ${
                      highlightedProductId === product.id
                        ? 'border-emerald-600 ring-2 ring-emerald-500/40'
                        : 'border-slate-200'
                    } ${cardRadiusClass} overflow-hidden flex flex-col transition-all duration-150 ${
                      disabled && variantInStock ? 'opacity-70' : variantInStock ? 'hover:-translate-y-0.5' : ''
                    }`}
                    style={{ backgroundColor: theme.surfaceColor }}
                  >
                    <div className={`relative aspect-[4/3] w-full bg-slate-100 overflow-hidden ${!variantInStock ? 'opacity-70 grayscale-[20%]' : ''}`}>
                      <ProductImage
                        src={product.imageUrl}
                        alt={product.name}
                        category={product.category}
                      />
                      {product.isBestseller && (
                        <span className="absolute top-2.5 left-2.5 rounded-full bg-[#FFF7ED]/95 border border-[#FED7AA] px-2.5 py-0.5 text-[10px] font-bold text-[#CC5500] shadow-xs">
                          Bestseller
                        </span>
                      )}
                      {!variantInStock && (
                        <span className="absolute top-2.5 right-2.5 rounded-full bg-red-600 text-white px-2.5 py-0.5 text-[10px] font-bold shadow-xs">
                          Out of Stock
                        </span>
                      )}
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">{product.category} · {displayUnit}</span>
                        {shop.businessType === 'restaurant' && (
                          <DietaryMark dietary={product.dietary} />
                        )}
                      </div>
                      <h2
                        className="mt-1 text-base font-bold leading-snug"
                        style={{ color: theme.textColor }}
                      >
                        {product.name}
                      </h2>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2 flex-1">
                        {product.description}
                      </p>

                      {hasProductVariants(product) && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {product.variants!.map((v) => {
                            const isSel = activeVariant?.id === v.id;
                            const vAvail = isVariantAvailable(product, v);
                            const vQty = getQty(product.id, v.id);
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() =>
                                  setSelectedVariantByProduct((prev) => ({
                                    ...prev,
                                    [product.id]: v.id,
                                  }))
                                }
                                className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                  isSel
                                    ? 'border-[#FF6B00] bg-[#FFF7ED] text-[#CC5500]'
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

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className="text-base font-bold font-mono tabular-nums"
                            style={{ color: theme.textColor }}
                          >
                            {formatINR(displayPrice)}
                          </span>
                          {activeVariant?.mrp && activeVariant.mrp > activeVariant.price && (
                            <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                              {formatINR(activeVariant.mrp)}
                            </span>
                          )}
                        </div>

                        {!variantInStock ? (
                          <span className="text-xs font-semibold text-red-600">Out of stock</span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => addToCart(product, activeVariant?.id)}
                            className={`inline-flex items-center gap-1 ${buttonRadiusClass} px-4 py-2 text-xs font-bold text-white transition-colors disabled:bg-slate-300 cursor-pointer disabled:cursor-not-allowed min-h-[36px]`}
                            style={!disabled ? { backgroundColor: theme.primaryColor } : undefined}
                            aria-label={`Add ${product.name} ${displayUnit} to cart`}
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            Add
                          </button>
                        ) : (
                          <div
                            className={`inline-flex items-center ${buttonRadiusClass} text-white overflow-hidden`}
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            <button
                              type="button"
                              onClick={() => updateQty(product.id, -1, activeVariant?.id)}
                              aria-label={`Remove one ${product.name} ${displayUnit}`}
                              className="px-2.5 py-2 hover:bg-black/15 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-bold font-mono tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(product.id, 1, activeVariant?.id)}
                              aria-label={`Add one more ${product.name} ${displayUnit}`}
                              className="px-2.5 py-2 hover:bg-black/15 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {!product.inStock && allShops.length > 1 && (
                        <NearbyAlternativesBox
                          targetProduct={product}
                          currentShopId={shop.id}
                          allShops={allShops}
                          allProducts={allProducts}
                          customerLocation={customerLocation}
                          onAddNearby={(s, p) => addItemFromShop(s, p, true)}
                          onNavigate={onNavigate}
                          compact
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {hasOnlyOutOfStockSearchMatches && allShops.length > 1 && (
            <NearbyAlternativesBox
              searchQuery={searchQuery}
              currentShopId={shop.id}
              allShops={allShops}
              allProducts={allProducts}
              customerLocation={customerLocation}
              onAddNearby={(s, p) => addItemFromShop(s, p, true)}
              onNavigate={onNavigate}
            />
          )}
        </section>
        </>
        )}

        {/* Store Footer Info */}
        <footer className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{shop.address}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'privacy' })}
              className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            >
              Privacy
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'terms' })}
              className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            >
              Terms
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'owner_login', shopSlug: shop.slug })}
              className="text-slate-400 hover:text-slate-700 underline underline-offset-2 transition-colors cursor-pointer"
            >
              Store Owner Login
            </button>
            <span aria-hidden="true">·</span>
            <BrandFooterCredit className="inline" />
          </div>
        </footer>
      </main>

      {nearbyAddedNotice && !drawerOpen && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 rounded-full bg-[#111827] text-white px-4 py-2 text-xs font-semibold shadow-lg whitespace-nowrap max-w-[92vw] truncate"
        >
          ✓ {nearbyAddedNotice}
        </div>
      )}

      {/* Mobile Floating Cart Bar (compact, emerald green high-contrast checkout CTA) */}
      {cartItemCount > 0 && !drawerOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-30 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              setStep('cart');
              setDrawerOpen(true);
            }}
            className="w-full h-13 rounded-2xl px-4 bg-[#0C831F] hover:bg-[#096c19] text-white shadow-xl shadow-emerald-950/20 flex items-center justify-between gap-3 font-semibold text-sm transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 tabular-nums">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-white/20 text-xs font-bold">
                {cartItemCount}
              </span>
              <span>
                {isMultiStore
                  ? `${storeGroups.length} stores · ${formatINR(combinedSubtotal)}`
                  : `${cartItemCount === 1 ? 'item' : 'items'} · ${formatINR(subtotal)}`}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              View Cart
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping cart and checkout"
        >
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 h-14 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-slate-900">
                {step === 'cart'
                  ? 'Your Cart'
                  : step === 'checkout'
                    ? 'Checkout'
                    : 'Order Confirmed'}
              </h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close cart drawer"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div ref={drawerScrollRef} className="flex-1 overflow-y-auto p-5 space-y-5">
              {step === 'cart' && (
                <>
                  {cart.length === 0 ? (
                    <div className="py-16 text-center text-sm text-slate-500">
                      Your cart is empty. Add items from the menu to place an order.
                    </div>
                  ) : isMultiStore ? (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-[#FED7AA] bg-[#FFF5EB] px-3.5 py-2.5 text-xs text-[#C2410C] font-semibold flex items-center gap-2">
                        <Store className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          Multi-Store Cart ({storeGroups.length} stores) — splits into linked orders with direct store-wise payment.
                        </span>
                      </div>

                      {/* Fulfillment Switcher */}
                      <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('home_delivery')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType !== 'self_pickup'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Home Delivery
                        </button>
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('self_pickup')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType === 'self_pickup'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Self-Pickup
                        </button>
                      </div>

                      {storeGroups.map((group) => (
                        <div
                          key={group.storeId}
                          className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                        >
                          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#111827] truncate">
                                {group.storeName}
                              </div>
                              {group.distanceKm !== null && (
                                <div className="text-[11px] text-slate-500">
                                  {formatDistanceLabel(group.distanceKm)}
                                </div>
                              )}
                            </div>
                            <span className="font-mono text-xs font-bold text-[#111827] tabular-nums shrink-0">
                              {formatINR(group.grandTotal)}
                            </span>
                          </div>

                          <ul className="divide-y divide-slate-100 px-3.5">
                            {group.items.map((item) => {
                              const lineKey = getCartItemKey(item);
                              const itemPrice = getCartItemUnitPrice(item);
                              const displayLabel = getCartItemDisplayLabel(item);
                              const displayTitle = formatOrderItemDisplayName({
                                name: item.product.name,
                                variantLabel: item.variantLabel,
                              });
                              return (
                                <li key={lineKey} className="py-2.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 truncate">
                                      {displayTitle}
                                    </div>
                                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                      {formatINR(itemPrice)} × {item.quantity} · {displayLabel}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                                      <button
                                        type="button"
                                        onClick={() => updateQty(item.product.id, -1, item.variantId)}
                                        aria-label={`Decrease quantity of ${displayTitle}`}
                                        className="px-2 py-1 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <span className="px-1.5 text-xs font-mono font-bold tabular-nums">
                                        {item.quantity}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => updateQty(item.product.id, 1, item.variantId)}
                                        aria-label={`Increase quantity of ${displayTitle}`}
                                        className="px-2 py-1 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCart((p) => p.filter((i) => getCartItemKey(i) !== lineKey))
                                      }
                                      aria-label={`Remove ${displayTitle}`}
                                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>

                          <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/60 flex justify-between text-[11px] text-slate-600">
                            <span>Subtotal {formatINR(group.subtotal)}</span>
                            <span className={group.deliveryCalc.deliveryFee === 0 ? 'text-[#0C831F] font-semibold' : ''}>
                              Delivery: {group.deliveryCalc.deliveryFee === 0 ? 'FREE' : formatINR(group.deliveryCalc.deliveryFee)}
                            </span>
                          </div>
                          {!group.deliveryCalc.meetsMinOrder && (
                            <p className="px-3.5 pb-2 text-[11px] text-amber-700 font-medium">
                              Add {formatINR(group.deliveryCalc.amountNeededForMinOrder)} more for {group.storeName} delivery.
                            </p>
                          )}
                        </div>
                      ))}

                      <dl className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Combined subtotal</dt>
                          <dd className="font-mono tabular-nums text-slate-900">{formatINR(combinedSubtotal)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Total delivery fees</dt>
                          <dd className={`font-mono tabular-nums ${combinedDeliveryFee === 0 ? 'text-[#0C831F] font-semibold' : 'text-slate-900'}`}>
                            {combinedDeliveryFee === 0 ? 'FREE' : formatINR(combinedDeliveryFee)}
                          </dd>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-slate-900 text-base">
                          <dt>Combined total</dt>
                          <dd className="font-mono tabular-nums">{formatINR(combinedGrandTotal)}</dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <>
                      {/* Dynamic Free Delivery Banner */}
                      {fulfillmentType === 'home_delivery' &&
                        (deliveryCalc.effectiveFreeDeliveryAbove || 0) > 0 &&
                        !deliveryCalc.isOutsideDeliveryRange && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                              <Truck className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                              {deliveryCalc.isFreeDelivery ? (
                                <span className="text-[#0C831F]">
                                  Yay! You unlocked FREE Delivery!
                                </span>
                              ) : (
                                <span>
                                  Add{' '}
                                  <strong className="font-mono tabular-nums">
                                    {formatINR(deliveryCalc.amountNeededForFreeDelivery)}
                                  </strong>{' '}
                                  more for FREE Delivery!
                                </span>
                              )}
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${deliveryCalc.freeDeliveryProgress}%`,
                                  backgroundColor: deliveryCalc.isFreeDelivery
                                    ? '#0C831F'
                                    : theme.primaryColor,
                                }}
                              />
                            </div>
                          </div>
                        )}

                      {/* Fulfillment Switcher */}
                      <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                        {shop.deliverySettings.homeDeliveryEnabled && (
                          <button
                            type="button"
                            onClick={() => setFulfillmentType('home_delivery')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                              fulfillmentType === 'home_delivery'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            Delivery
                          </button>
                        )}
                        {shop.deliverySettings.selfPickupEnabled && (
                          <button
                            type="button"
                            onClick={() => setFulfillmentType('self_pickup')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                              fulfillmentType === 'self_pickup'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            Pickup
                          </button>
                        )}
                        {dineInAllowed && (
                          <button
                            type="button"
                            onClick={() => setFulfillmentType('dine_in')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                              fulfillmentType === 'dine_in'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            Dine-In
                          </button>
                        )}
                      </div>

                      {/* Cart Items */}
                      <ul className="divide-y divide-slate-100">
                        {cart.map((item) => {
                          const lineKey = getCartItemKey(item);
                          const itemPrice = getCartItemUnitPrice(item);
                          const displayLabel = getCartItemDisplayLabel(item);
                          const displayTitle = formatOrderItemDisplayName({
                            name: item.product.name,
                            variantLabel: item.variantLabel,
                          });
                          return (
                            <li key={lineKey} className="py-3 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-slate-900 truncate">
                                  {displayTitle}
                                </div>
                                <div className="text-xs font-mono tabular-nums text-slate-500">
                                  {formatINR(itemPrice)} × {item.quantity} · {displayLabel}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.product.id, -1, item.variantId)}
                                    aria-label={`Decrease quantity of ${displayTitle}`}
                                    className="px-2 py-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="px-2 text-xs font-mono font-bold tabular-nums">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.product.id, 1, item.variantId)}
                                    aria-label={`Increase quantity of ${displayTitle}`}
                                    className="px-2 py-1.5 text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCart((p) => p.filter((i) => getCartItemKey(i) !== lineKey))
                                  }
                                  aria-label={`Remove ${displayTitle}`}
                                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      {/* Bill Summary */}
                      <dl className="pt-3 border-t border-slate-200 space-y-2 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Item subtotal</dt>
                          <dd className="font-mono tabular-nums text-slate-900">{formatINR(subtotal)}</dd>
                        </div>
                        <div className="flex justify-between items-start gap-2">
                          <dt className="text-slate-600">
                            <div>Delivery fee</div>
                            {deliveryCalc.appliedRuleLabel && (
                              <div className="text-[11px] text-slate-500">
                                {deliveryCalc.appliedRuleLabel}
                              </div>
                            )}
                          </dt>
                          <dd className={`font-mono tabular-nums shrink-0 ${deliveryCalc.isOutsideDeliveryRange ? 'text-red-600 font-semibold' : deliveryCalc.deliveryFee === 0 ? 'text-[#0C831F] font-semibold' : 'text-slate-900'}`}>
                            {deliveryCalc.isOutsideDeliveryRange
                              ? 'Out of range'
                              : deliveryCalc.deliveryFee === 0
                                ? 'FREE'
                                : formatINR(deliveryCalc.deliveryFee)}
                          </dd>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-slate-900 text-base">
                          <dt>To pay</dt>
                          <dd className="font-mono tabular-nums">
                            {formatINR(subtotal + deliveryCalc.deliveryFee)}
                          </dd>
                        </div>
                      </dl>

                      {fulfillmentType === 'home_delivery' && deliveryCalc.isOutsideDeliveryRange && (
                        <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                          {deliveryCalc.appliedRuleLabel || 'Outside delivery range.'} Please choose Self-Pickup to order.
                        </p>
                      )}

                      {!deliveryCalc.meetsMinOrder && (
                        <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Minimum order for Home Delivery is {formatINR(shop.deliverySettings.minOrderAmount)}. Add {formatINR(deliveryCalc.amountNeededForMinOrder)} more.
                        </p>
                      )}
                    </>
                  )}
                </>
              )}

              {step === 'checkout' && (
                <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
                  {checkoutError && (
                    <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-700">
                      {checkoutError}
                    </div>
                  )}

                  {isMultiStore ? (
                    <>
                      <div className="space-y-3">
                        <div className="text-xs font-bold text-[#111827]">
                          Split Checkout ({storeGroups.length} Stores) — Choose Payment Per Store
                        </div>
                        {storeGroups.map((group) => {
                          const selectedPm = getStorePaymentMethod(group.storeId);
                          return (
                            <div
                              key={group.storeId}
                              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-[#111827] truncate">
                                    {group.storeName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {group.items.length} item{group.items.length === 1 ? '' : 's'}
                                    {group.distanceKm !== null ? ` · ${formatDistanceLabel(group.distanceKm, '')}` : ''}
                                  </div>
                                </div>
                                <span className="font-mono text-xs font-bold text-[#111827] tabular-nums shrink-0">
                                  {formatINR(group.grandTotal)}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPaymentByStore((prev) => ({
                                      ...prev,
                                      [group.storeId]: 'upi',
                                    }))
                                  }
                                  className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                    selectedPm === 'upi'
                                      ? 'border-[#111827] bg-[#111827] text-white'
                                      : 'border-slate-200 bg-white text-slate-700'
                                  }`}
                                >
                                  Direct UPI
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPaymentByStore((prev) => ({
                                      ...prev,
                                      [group.storeId]: 'cod',
                                    }))
                                  }
                                  className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                    selectedPm === 'cod'
                                      ? 'border-[#0C831F] bg-[#0C831F] text-white'
                                      : 'border-slate-200 bg-white text-slate-700'
                                  }`}
                                >
                                  Cash on Delivery
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('home_delivery')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType !== 'self_pickup'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Home Delivery
                        </button>
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('self_pickup')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType === 'self_pickup'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Self-Pickup
                        </button>
                      </div>

                      <div>
                        <label htmlFor="chk-multi-name" className="block text-xs font-semibold text-slate-700 mb-1">
                          Full Name *
                        </label>
                        <input
                          id="chk-multi-name"
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="e.g. Ananya Verma"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                        />
                      </div>

                      <div>
                        <label htmlFor="chk-multi-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                          Phone Number * (10 digits)
                        </label>
                        <input
                          id="chk-multi-phone"
                          type="tel"
                          required
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="9876543210"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                        />
                      </div>

                      {fulfillmentType !== 'self_pickup' && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <label htmlFor="chk-multi-addr" className="block text-xs font-semibold text-slate-700">
                              Full Delivery Address * (shared across all stores)
                            </label>
                            <button
                              type="button"
                              disabled={locatingDelivery}
                              onClick={handleUseCurrentLocation}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-[#0C831F] disabled:opacity-60 cursor-pointer"
                            >
                              {locatingDelivery ? (
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Navigation className="w-3 h-3" aria-hidden="true" />
                              )}
                              {locatingDelivery ? 'Locating...' : 'Use My Current Location'}
                            </button>
                          </div>
                          <textarea
                            id="chk-multi-addr"
                            rows={2}
                            required
                            value={customerAddress}
                            onChange={(e) => setCustomerAddress(e.target.value)}
                            placeholder="House/Flat No., Building, Street, Area / Landmark"
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                          />
                          {hasValidCoords(deliveryLat, deliveryLng) && (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-[#065F46]">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                                GPS pin saved ({deliveryLat!.toFixed(4)}, {deliveryLng!.toFixed(4)})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeliveryLat(undefined);
                                  setDeliveryLng(undefined);
                                }}
                                className="font-bold text-slate-600 hover:text-red-600 cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                          {deliveryGeoError && (
                            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                              {deliveryGeoError}
                            </p>
                          )}
                        </div>
                      )}

                      <dl className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Combined subtotal</dt>
                          <dd className="font-mono tabular-nums">{formatINR(combinedSubtotal)}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Total delivery fees</dt>
                          <dd className="font-mono tabular-nums">
                            {combinedDeliveryFee === 0 ? 'FREE' : formatINR(combinedDeliveryFee)}
                          </dd>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-base text-slate-900">
                          <dt>Total Payable</dt>
                          <dd className="font-mono tabular-nums">{formatINR(combinedGrandTotal)}</dd>
                        </div>
                      </dl>

                      <label className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3 cursor-pointer">
                        <input
                          id="chk-privacy-consent-multi"
                          type="checkbox"
                          required
                          checked={privacyConsent}
                          onChange={(e) => {
                            setPrivacyConsent(e.target.checked);
                            if (checkoutError) setCheckoutError('');
                          }}
                          className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                        />
                        <span className="text-[11px] leading-relaxed text-[#4B5563]">
                          I agree to share my name, phone, and address with the selected stores to
                          fulfill these orders and accept the{' '}
                          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FF6B00] hover:underline">
                            Privacy Policy
                          </a>{' '}
                          &amp;{' '}
                          <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#FF6B00] hover:underline">
                            Terms
                          </a>
                          . <span className="text-red-600">*</span>
                        </span>
                      </label>
                    </>
                  ) : (
                    <>
                  {isTableLocked && dineInAllowed && fulfillmentType === 'dine_in' ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2 font-bold text-[#111827]">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" aria-hidden="true" />
                        <span>Ordering for {formatTableBadgeLabel(activeTableFromQr)} (Dine-In)</span>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#FED7AA] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        Locked
                      </span>
                    </div>
                  ) : (
                    <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                      {shop.deliverySettings.homeDeliveryEnabled && (
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('home_delivery')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType === 'home_delivery'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Delivery
                        </button>
                      )}
                      {shop.deliverySettings.selfPickupEnabled && (
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('self_pickup')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType === 'self_pickup'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Pickup
                        </button>
                      )}
                      {dineInAllowed && (
                        <button
                          type="button"
                          onClick={() => setFulfillmentType('dine_in')}
                          className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            fulfillmentType === 'dine_in'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Dine-In
                        </button>
                      )}
                    </div>
                  )}

                  <div>
                    <label htmlFor="chk-name" className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      id="chk-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ananya Verma"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="chk-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number * (for updates &amp; loyalty points)
                    </label>
                    <input
                      id="chk-phone"
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="9876543210"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-slate-500"
                    />
                    {effectiveLoyaltySettings.enabled && normalizePhone(customerPhone).length === 0 && (
                      <p className="mt-1 text-[11px] text-slate-400">
                        Enter your 10-digit phone number to look up or earn loyalty points ({effectiveLoyaltySettings.pointsPer100} pts per ₹100).
                      </p>
                    )}
                    {effectiveLoyaltySettings.enabled &&
                      normalizePhone(customerPhone).length >= 10 &&
                      loyaltyLookupLoading && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Checking your loyalty points balance…
                        </p>
                      )}
                  </div>

                  <div>
                    <label htmlFor="chk-email" className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address (optional — get Receipt PDF)
                    </label>
                    <input
                      id="chk-email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
                    />
                  </div>

                  {fulfillmentType === 'home_delivery' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label htmlFor="chk-addr" className="block text-xs font-semibold text-slate-700">
                          Full Delivery Address *
                        </label>
                        <button
                          type="button"
                          disabled={locatingDelivery}
                          onClick={handleUseCurrentLocation}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-[#0C831F] disabled:opacity-60 cursor-pointer"
                        >
                          {locatingDelivery ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Navigation className="w-3 h-3" aria-hidden="true" />
                          )}
                          {locatingDelivery ? 'Locating...' : 'Use My Current Location'}
                        </button>
                      </div>
                      <textarea
                        id="chk-addr"
                        rows={2}
                        required
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="House/Flat No., Building, Street, Area / Landmark"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
                      />
                      {hasValidCoords(deliveryLat, deliveryLng) && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-[#065F46]">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                            GPS location pinned ({deliveryLat!.toFixed(4)}, {deliveryLng!.toFixed(4)})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryLat(undefined);
                              setDeliveryLng(undefined);
                            }}
                            className="font-bold text-slate-600 hover:text-red-600 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                      {deliveryGeoError && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                          {deliveryGeoError}
                        </p>
                      )}
                    </div>
                  )}

                  {dineInAllowed && fulfillmentType === 'dine_in' && (
                    <div className="space-y-2">
                      <label htmlFor="chk-table" className="flex items-center justify-between text-xs font-semibold text-slate-700">
                        <span>Table Number *</span>
                        {isTableLocked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0C831F]">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Auto-filled from QR
                          </span>
                        )}
                      </label>
                      {isTableLocked ? (
                        <input
                          id="chk-table"
                          type="text"
                          required
                          readOnly
                          value={activeTableFromQr}
                          className="w-full rounded-lg border border-[#FED7AA] bg-[#FFF5EB] px-3 py-2 text-sm font-mono font-bold text-[#111827] cursor-not-allowed focus:outline-none"
                        />
                      ) : tableOptions.length > 0 ? (
                        <div className="space-y-2">
                          <select
                            id="chk-table"
                            required
                            value={tableOptions.includes(tableNumber) ? tableNumber : tableNumber ? '__custom__' : ''}
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                setTableNumber(e.target.value);
                              }
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                          >
                            <option value="">Select your table...</option>
                            {tableOptions.map((tbl) => (
                              <option key={tbl} value={tbl}>
                                Table #{tbl}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <input
                          id="chk-table"
                          type="text"
                          required
                          value={tableNumber}
                          onChange={(e) => setTableNumber(sanitizeTableNumber(e.target.value))}
                          placeholder="e.g. 4 or AC-2"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                        />
                      )}
                    </div>
                  )}

                  {/* Loyalty Points Redemption Box */}
                  {effectiveLoyaltySettings.enabled && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                            <Gift className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                            <span>Loyalty Rewards</span>
                          </div>
                          <div className="text-[10px] text-emerald-800/80 mt-0.5">
                            {formatLoyaltyRuleSummary(effectiveLoyaltySettings)}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#0C831F] tabular-nums shrink-0 text-right">
                          {availablePoints} pts
                          {availablePoints > 0 && (
                            <span className="block text-[10px] font-normal text-emerald-800">
                              worth {formatINR(Math.round(availablePoints * effectiveLoyaltySettings.pointValueInr))}
                            </span>
                          )}
                        </span>
                      </div>

                      {maxCheck.maxRedeemablePoints > 0 ? (
                        <>
                          <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                            <span>
                              Redeem up to {maxCheck.maxRedeemablePoints} pts (save{' '}
                              {formatINR(maxCheck.discountInr)})
                            </span>
                            <input
                              type="checkbox"
                              checked={redeemEnabled}
                              onChange={(e) => {
                                setRedeemEnabled(e.target.checked);
                                if (e.target.checked) setRequestedPoints(maxCheck.maxRedeemablePoints);
                              }}
                              className="w-4 h-4 accent-[#0C831F] cursor-pointer"
                            />
                          </label>
                          {redeemEnabled && (
                            <div className="flex items-center gap-2.5">
                              {maxCheck.maxRedeemablePoints > effectiveLoyaltySettings.minPointsToRedeem ? (
                                <input
                                  type="range"
                                  aria-label="Points to redeem"
                                  min={effectiveLoyaltySettings.minPointsToRedeem}
                                  max={maxCheck.maxRedeemablePoints}
                                  value={effectiveRequestedPoints}
                                  onChange={(e) => setRequestedPoints(Number(e.target.value))}
                                  className="flex-1 accent-[#0C831F]"
                                />
                              ) : (
                                <span className="flex-1 text-[11px] font-semibold text-emerald-800">
                                  Redeeming {effectiveRequestedPoints} pts (max allowed on this order)
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setRequestedPoints(maxCheck.maxRedeemablePoints)}
                                className="text-[10px] font-bold text-emerald-800 underline cursor-pointer shrink-0"
                              >
                                Max
                              </button>
                              <span className="font-mono text-xs font-bold text-slate-900 tabular-nums w-16 text-right shrink-0">
                                -{formatINR(loyaltyCalc.discountInr)}
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-[11px] text-emerald-800">
                          {maxCheck.redeemBlockedReason ||
                            (availablePoints > 0
                              ? `Minimum ${effectiveLoyaltySettings.minPointsToRedeem} pts required to redeem.`
                              : loyaltyCalc.earnBlockedReason ||
                                `You will earn +${loyaltyCalc.pointsToEarn} pts on this order!`)}
                        </p>
                      )}
                      {maxCheck.maxRedeemablePoints > 0 && loyaltyCalc.earnBlockedReason && (
                        <p className="text-[10px] text-emerald-900/75">{loyaltyCalc.earnBlockedReason}</p>
                      )}
                    </div>
                  )}

                  {/* Promo Code Apply Box */}
                  <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                        <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                        Promo / Offer Code
                      </span>
                      {appliedPromoCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromoCode('');
                            setPromoInput('');
                            setPromoFeedback(null);
                          }}
                          className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                        placeholder="Enter code (e.g. SAVE20)"
                        aria-label="Promo code"
                        className="flex-1 min-w-0 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-mono font-bold uppercase focus:border-emerald-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => applyPromoCodeValue(promoInput)}
                        className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-bold hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        Apply
                      </button>
                    </div>
                    {promoEval && (
                      <p
                        className={`text-[11px] font-semibold ${
                          promoEval.valid ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {promoEval.valid
                          ? `Applied ${promoEval.code}: saving ${formatINR(promoEval.discountAmount)}!`
                          : promoEval.reason}
                      </p>
                    )}
                    {!promoEval && promoFeedback && (
                      <p
                        className={`text-[11px] font-semibold ${
                          promoFeedback.type === 'ok' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {promoFeedback.text}
                      </p>
                    )}
                  </div>

                  {/* Payment Method */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800">Payment Method</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('upi')}
                        className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          paymentMethod === 'upi'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        Pay via Shop UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cod')}
                        className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          paymentMethod === 'cod'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        Cash on Delivery
                      </button>
                    </div>

                    {paymentMethod === 'upi' && (
                      hasStoreUpi ? (
                        <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-3">
                          <div className="flex flex-col sm:flex-row items-center gap-3.5">
                            <div className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs shrink-0">
                              <QRCodeImage
                                value={upiUri}
                                size={132}
                                bgColor="#FFFFFF"
                                color="#111827"
                                alt={`UPI Payment QR for ${activeCheckoutShop.name}`}
                              />
                            </div>
                            <div className="min-w-0 flex-1 w-full text-center sm:text-left text-xs space-y-1.5">
                              <div className="font-bold text-slate-900">
                                0% Commission Direct UPI
                              </div>
                              <div className="font-mono text-[11px] text-slate-600 truncate">
                                {activeCheckoutShop.upiId}
                              </div>
                              <div className="text-slate-700">
                                Scan to pay exact{' '}
                                <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                                  {formatINR(loyaltyCalc.finalPayable)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                                <a
                                  href={upiUri}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-[#0a6b19] text-white px-3.5 py-2 text-xs font-bold transition-colors"
                                >
                                  Pay via UPI App ↗
                                </a>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyStoreUpi('checkout', activeCheckoutShop.upiId)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-2 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  {copiedUpiOrderId === 'checkout' ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                      Copy UPI
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                          <div className="pt-2.5 border-t border-amber-200/80">
                            <label
                              htmlFor="chk-utr"
                              className="block text-[11px] font-bold text-slate-800 mb-1"
                            >
                              UTR / Reference Number (12 digits) <span className="text-red-600">*</span>
                            </label>
                            <input
                              id="chk-utr"
                              type="text"
                              required
                              inputMode="numeric"
                              maxLength={16}
                              value={utrNumber}
                              onChange={(e) => {
                                const cleaned = e.target.value.replace(/[\s-]+/g, '').replace(/\D/g, '').slice(0, 12);
                                setUtrNumber(cleaned);
                                if (utrError) setUtrError('');
                                if (checkoutError && /utr/i.test(checkoutError)) setCheckoutError('');
                              }}
                              placeholder="Enter 12-digit UTR (e.g. 412345678901)"
                              className={`w-full rounded-lg border bg-white px-3 py-2 text-xs font-mono tabular-nums focus:outline-none ${
                                utrError
                                  ? 'border-red-400 focus:border-red-500 ring-1 ring-red-200'
                                  : utrNumber.length === 12
                                    ? 'border-emerald-400 focus:border-emerald-500'
                                    : 'border-slate-300 focus:border-[#FF6B00]'
                              }`}
                            />
                            {utrError ? (
                              <p className="mt-1 text-[11px] font-semibold text-red-600">{utrError}</p>
                            ) : utrNumber.length === 12 ? (
                              <p className="mt-1 text-[11px] font-semibold text-[#0C831F]">
                                ✓ Valid 12-digit UTR entered. Ready to submit for instant owner verification.
                              </p>
                            ) : (
                              <p className="mt-1 text-[11px] text-slate-600">
                                Required for online UPI orders. Copy the 12-digit UTR / Ref ID from PhonePe, GPay, or Paytm after paying.
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5 text-xs text-amber-900">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <div className="font-bold">Store UPI ID Not Configured Yet</div>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
                                {activeCheckoutShop.name} hasn&apos;t added their UPI ID yet. Please ask the store owner to update their UPI ID in <strong>Store Settings</strong>, or pay with Cash on Delivery.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod('cod');
                              setCheckoutError('');
                            }}
                            className="inline-flex items-center justify-center rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            Switch to Cash on Delivery
                          </button>
                        </div>
                      )
                    )}
                  </div>

                  {/* Final Payable Summary */}
                  <dl className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Subtotal</dt>
                      <dd className="font-mono tabular-nums">{formatINR(subtotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Delivery</dt>
                      <dd className="font-mono tabular-nums">
                        {deliveryCalc.deliveryFee === 0 ? 'FREE' : formatINR(deliveryCalc.deliveryFee)}
                      </dd>
                    </div>
                    {loyaltyCalc.discountInr > 0 && (
                      <div className="flex justify-between text-[#0C831F] font-semibold">
                        <dt>Loyalty ({loyaltyCalc.redeemedPoints} pts)</dt>
                        <dd className="font-mono tabular-nums">-{formatINR(loyaltyCalc.discountInr)}</dd>
                      </div>
                    )}
                    {promoDiscount > 0 && promoEval?.code && (
                      <div className="flex justify-between text-[#0C831F] font-semibold">
                        <dt>Promo ({promoEval.code})</dt>
                        <dd className="font-mono tabular-nums">-{formatINR(promoDiscount)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-base text-slate-900">
                      <dt>Total Payable</dt>
                      <dd className="font-mono tabular-nums">{formatINR(finalPayableWithPromo)}</dd>
                    </div>
                    {loyaltyCalc.pointsToEarn > 0 && (
                      <div className="flex justify-between text-xs text-[#0C831F]">
                        <dt>Points you will earn</dt>
                        <dd className="font-mono tabular-nums font-semibold">+{loyaltyCalc.pointsToEarn} pts</dd>
                      </div>
                    )}
                  </dl>

                  {/* DPDP Explicit Consent Checkboxes */}
                  <div className="space-y-2.5 pt-3 border-t border-slate-100">
                    <label className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3 cursor-pointer">
                      <input
                        id="chk-privacy-consent"
                        type="checkbox"
                        required
                        checked={privacyConsent}
                        onChange={(e) => {
                          setPrivacyConsent(e.target.checked);
                          if (checkoutError) setCheckoutError('');
                        }}
                        className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                      />
                      <span className="text-[11px] leading-relaxed text-[#4B5563]">
                        I agree to share my name, phone, and address with{' '}
                        <strong className="text-[#111827]">{shop.name}</strong> to fulfill this
                        order and accept the{' '}
                        <a
                          href="/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#FF6B00] hover:underline"
                        >
                          Privacy Policy
                        </a>{' '}
                        &amp;{' '}
                        <a
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#FF6B00] hover:underline"
                        >
                          Terms
                        </a>
                        . <span className="text-red-600">*</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                      <input
                        id="chk-marketing-optin"
                        type="checkbox"
                        checked={marketingOptIn}
                        onChange={(e) => setMarketingOptIn(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#0C831F] rounded shrink-0"
                      />
                      <span className="text-[11px] leading-relaxed text-[#4B5563]">
                        Send me order updates, bills &amp; offers via email/WhatsApp (you can{' '}
                        <a
                          href="/unsubscribe"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#0C831F] hover:underline"
                        >
                          unsubscribe anytime
                        </a>
                        ).
                      </span>
                    </label>
                  </div>
                    </>
                  )}
                </form>
              )}

              {step === 'confirmed' && confirmedSplitOrders.length >= 2 && (
                <div className="py-2 space-y-4">
                  <div className="text-center space-y-1.5">
                    <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 text-[#0C831F] flex items-center justify-center">
                      <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-extrabold text-[#111827]">
                      Combined Order Placed!
                    </h3>
                    <p className="text-xs text-slate-600">
                      Group{' '}
                      <span className="font-mono font-bold text-[#111827]">
                        #{confirmedSplitOrders[0].groupOrderId || confirmedSplitOrders[0].orderCode}
                      </span>{' '}
                      · {confirmedSplitOrders.length} separate store orders created
                    </p>
                  </div>

                  <div className="space-y-3">
                    {confirmedSplitOrders.map((subOrder) => {
                      const targetStore =
                        catalogShops.find((s) => s.id === subOrder.shopId) || shop;
                      const subStoreHasUpi = isStoreUpiConfigured(targetStore.upiId);
                      const storeUpiUri = subStoreHasUpi
                        ? buildStoreUpiUri({
                            upiId: targetStore.upiId,
                            storeName: targetStore.name,
                            amount: subOrder.totalAmount,
                            orderCode: subOrder.orderCode,
                          })
                        : '';
                      const draftUtr = splitUtrDrafts[subOrder.id] ?? subOrder.utrNumber ?? '';

                      return (
                        <div
                          key={subOrder.id}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#111827] truncate">
                                {targetStore.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                Sub-Order #{subOrder.orderCode}
                              </div>
                            </div>
                            <span className="font-mono text-sm font-extrabold text-[#111827] tabular-nums shrink-0">
                              {formatINR(subOrder.totalAmount)}
                            </span>
                          </div>

                          <ul className="text-[11px] text-slate-600 space-y-0.5">
                            {subOrder.items.map((it, idx) => (
                              <li key={`${subOrder.id}-${idx}`} className="flex justify-between gap-2">
                                <span className="truncate">{it.quantity}× {it.name}</span>
                                <span className="font-mono tabular-nums">{formatINR(it.price * it.quantity)}</span>
                              </li>
                            ))}
                          </ul>

                          {subOrder.paymentMethod === 'upi' ? (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                              {subStoreHasUpi ? (
                                <div className="flex items-center gap-3">
                                  <div className="rounded-lg bg-white border border-slate-200 p-1 shrink-0">
                                    <QRCodeImage
                                      value={storeUpiUri}
                                      size={88}
                                      bgColor="#FFFFFF"
                                      color="#111827"
                                      alt={`UPI QR for ${targetStore.name}`}
                                    />
                                  </div>
                                  <div className="min-w-0 space-y-1.5 text-[11px]">
                                    <div className="font-bold text-[#111827]">
                                      Direct UPI · Pay {formatINR(subOrder.totalAmount)}
                                    </div>
                                    <div className="font-mono text-slate-600 truncate">
                                      {targetStore.upiId}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      <a
                                        href={storeUpiUri}
                                        className="inline-flex items-center gap-1 rounded-md bg-[#0C831F] hover:bg-[#0a6b19] px-2.5 py-1 text-[10px] font-bold text-white"
                                      >
                                        Pay via UPI App ↗
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyStoreUpi(subOrder.id, targetStore.upiId)}
                                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                      >
                                        {copiedUpiOrderId === subOrder.id ? (
                                          <>
                                            <Check className="w-3 h-3 text-[#0C831F]" />
                                            Copied
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="w-3 h-3" />
                                            Copy UPI
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                                  <strong>UPI ID not configured:</strong> Please ask {targetStore.name} to update their UPI ID in Store Settings.
                                </div>
                              )}

                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={12}
                                  value={draftUtr}
                                  onChange={(e) => {
                                    const cleaned = e.target.value.replace(/\D/g, '').slice(0, 12);
                                    setSplitUtrDrafts((p) => ({ ...p, [subOrder.id]: cleaned }));
                                    if (splitUtrErrors[subOrder.id]) {
                                      setSplitUtrErrors((p) => ({ ...p, [subOrder.id]: '' }));
                                    }
                                    if (splitUtrSaved[subOrder.id]) {
                                      setSplitUtrSaved((p) => ({ ...p, [subOrder.id]: false }));
                                    }
                                  }}
                                  placeholder="12-digit UTR number"
                                  aria-label={`UTR for ${targetStore.name}`}
                                  className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                                />
                                <button
                                  type="button"
                                  disabled={splitUtrSaving[subOrder.id]}
                                  onClick={() => void handleSaveSplitUtr(subOrder)}
                                  className="rounded-lg bg-[#111827] hover:bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
                                >
                                  {splitUtrSaving[subOrder.id] ? 'Saving...' : 'Submit Proof'}
                                </button>
                              </div>
                              {splitUtrErrors[subOrder.id] && (
                                <p className="text-[11px] font-medium text-red-600">
                                  {splitUtrErrors[subOrder.id]}
                                </p>
                              )}
                              {splitUtrSaved[subOrder.id] && (
                                <p className="text-[11px] font-semibold text-[#0C831F]">
                                  Payment proof submitted!
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-[#0C831F]">
                              Cash on Delivery: {formatINR(subOrder.totalAmount)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate({
                        view: 'customer_orders',
                        shopSlug: shop.slug,
                        groupOrderId: confirmedSplitOrders[0].groupOrderId,
                        phone: confirmedSplitOrders[0].customerPhone,
                      });
                    }}
                    className="w-full rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2.5 text-sm font-bold cursor-pointer"
                  >
                    Track My Orders
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setStep('cart');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Continue Browsing
                  </button>
                </div>
              )}

              {step === 'confirmed' && confirmedSplitOrders.length < 2 && confirmedOrder && (() => {
                const liveBanner = getOrderLiveBannerMeta(confirmedOrder);
                const isRejected = isOrderPaymentRejected(confirmedOrder.paymentStatus);
                const bannerClass =
                  liveBanner.tone === 'red'
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : liveBanner.tone === 'emerald'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : liveBanner.tone === 'amber'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : liveBanner.tone === 'orange'
                          ? 'bg-[#FFF5EB] border-[#FED7AA] text-[#9A3412]'
                          : 'bg-slate-50 border-slate-200 text-slate-800';
                const draftUtr = splitUtrDrafts[confirmedOrder.id] ?? '';
                const showRetryBox =
                  confirmedOrder.paymentMethod === 'upi' &&
                  (isRejected || retryUtrOpenId === confirmedOrder.id);

                return (
                <div className="py-6 text-center space-y-4">
                  <div className="flex justify-center">
                    <RealtimeLiveBadge status={confirmedOrderLiveStatus} />
                  </div>
                  <div
                    className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center ${
                      liveBanner.tone === 'red'
                        ? 'bg-red-50 text-red-600'
                        : 'bg-emerald-50 text-[#0C831F]'
                    }`}
                  >
                    {liveBanner.tone === 'red' ? (
                      <AlertTriangle className="w-8 h-8" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">{liveBanner.title}</h3>
                    <p className="text-sm text-slate-500 mt-1">
                      Order ID:{' '}
                      <span className="font-mono font-bold text-slate-900">
                        {confirmedOrder.orderCode}
                      </span>
                    </p>
                    {confirmedOrder.queuePosition && (
                      <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#FED7AA] bg-[#FFF5EB] px-4 py-1.5 text-xs font-bold text-[#C2410C]">
                        <span className="font-mono bg-[#FF6B00] text-white px-2 py-0.5 rounded-full">
                          {formatQueueCode(confirmedOrder.queuePosition)}
                        </span>
                        <span>
                          You&apos;re #{confirmedOrder.queuePosition} in queue · Est. wait ~
                          {confirmedOrder.estimatedWaitMins ||
                            shop.deliverySettings.estimatedTimeMinutes}{' '}
                          mins
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Live Order / Payment Status Banner */}
                  <div
                    role={liveBanner.tone === 'red' ? 'alert' : 'status'}
                    aria-live="polite"
                    className={`text-left rounded-xl border px-3.5 py-3 space-y-2 ${bannerClass}`}
                  >
                    <div className="text-xs font-bold">{liveBanner.title}</div>
                    <p className="text-xs opacity-90 leading-relaxed">{liveBanner.description}</p>
                    {liveBanner.showRetryUtr && (
                      <button
                        type="button"
                        onClick={() => {
                          setRetryUtrOpenId(confirmedOrder.id);
                          setSplitUtrDrafts((p) => ({ ...p, [confirmedOrder.id]: '' }));
                          window.setTimeout(() => {
                            document.getElementById(`confirm-utr-retry-${confirmedOrder.id}`)?.focus();
                          }, 40);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        Retry / Re-submit UTR
                      </button>
                    )}
                  </div>

                  {showRetryBox && (
                    <div className="text-left rounded-xl border border-red-300 bg-red-50/70 p-3 space-y-2">
                      <div className="text-xs font-bold text-red-800">
                        Re-submit Corrected 12-digit UTR
                      </div>
                      <div className="flex gap-2">
                        <input
                          id={`confirm-utr-retry-${confirmedOrder.id}`}
                          type="text"
                          inputMode="numeric"
                          maxLength={12}
                          value={draftUtr}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/\D/g, '').slice(0, 12);
                            setSplitUtrDrafts((p) => ({ ...p, [confirmedOrder.id]: cleaned }));
                            setSplitUtrErrors((p) => ({ ...p, [confirmedOrder.id]: '' }));
                          }}
                          placeholder="Enter 12-digit UTR"
                          className="flex-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-mono tabular-nums focus:outline-none focus:border-red-500"
                        />
                        <button
                          type="button"
                          disabled={splitUtrSaving[confirmedOrder.id]}
                          onClick={() => void handleSaveSplitUtr(confirmedOrder)}
                          className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          {splitUtrSaving[confirmedOrder.id] ? 'Saving...' : 'Submit'}
                        </button>
                      </div>
                      {splitUtrErrors[confirmedOrder.id] && (
                        <p className="text-[11px] font-semibold text-red-700">
                          {splitUtrErrors[confirmedOrder.id]}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="text-left rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Customer</span>
                      <span className="font-semibold text-slate-900">{confirmedOrder.customerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Mode</span>
                      <span className="font-semibold text-slate-900 capitalize">
                        {isTableOrder(confirmedOrder)
                          ? `Dine-In (${formatTableBadgeLabel(confirmedOrder.tableNumber || '')})`
                          : confirmedOrder.fulfillmentType === 'self_pickup'
                            ? 'Store Pickup'
                            : 'Home Delivery'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Total Amount</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatINR(confirmedOrder.totalAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500">Order Status</span>
                      <span className="font-semibold text-slate-900 capitalize">
                        {confirmedOrder.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500">Payment Status</span>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          getPaymentStatusMeta(confirmedOrder.paymentStatus).className
                        }`}
                      >
                        {getPaymentStatusMeta(confirmedOrder.paymentStatus).label}
                      </span>
                    </div>
                    {confirmedOrder.utrNumber && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">UPI UTR</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {confirmedOrder.utrNumber}
                        </span>
                      </div>
                    )}
                    {confirmedOrder.loyaltyPointsEarned > 0 && (
                      <div className="flex justify-between text-[#0C831F] font-semibold">
                        <span>Loyalty Points Earned</span>
                        <span className="font-mono tabular-nums">
                          +{confirmedOrder.loyaltyPointsEarned} pts
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => downloadOrderReceiptPdf(confirmedOrder, shop)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-bold text-[#111827] transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                    Download Receipt PDF
                  </button>

                  {receiptEmailStatus && (
                    <div
                      className={`rounded-xl border px-3 py-2 text-xs text-left leading-relaxed ${
                        receiptEmailStatus.sending
                          ? 'bg-slate-50 border-slate-200 text-slate-600'
                          : receiptEmailStatus.sent
                            ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {receiptEmailStatus.sending ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          Sending Receipt PDF email...
                        </span>
                      ) : receiptEmailStatus.sent ? (
                        <span className="font-semibold">
                          ✅ Receipt PDF sent
                          {receiptEmailStatus.targetEmail
                            ? ` to ${receiptEmailStatus.targetEmail}`
                            : ' to store owner'}
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-1 font-semibold">
                            <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Receipt PDF email not sent</span>
                          </div>
                          {receiptEmailStatus.error && (
                            <p className="text-[11px] font-mono break-words opacity-90">
                              {receiptEmailStatus.error}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate({
                        view: 'customer_orders',
                        shopSlug: shop.slug,
                        phone: confirmedOrder.customerPhone,
                        tableNumber:
                          confirmedOrder.fulfillmentType === 'dine_in'
                            ? confirmedOrder.tableNumber
                            : undefined,
                      });
                    }}
                    className="w-full rounded-xl border border-[#FED7AA] bg-[#FFF5EB] px-4 py-2.5 text-sm font-bold text-[#C2410C] hover:bg-[#ffedd5] cursor-pointer"
                  >
                    Track Live Status
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setStep('cart');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Continue Browsing
                  </button>
                </div>
                );
              })()}
            </div>

            {/* Sticky Drawer Footer */}
            {step === 'cart' && cart.length > 0 && (
              <div className="p-4 border-t border-slate-200 bg-white shrink-0">
                <button
                  type="button"
                  disabled={isMultiStore ? !allMultiGroupsMeetMin : !deliveryCalc.meetsMinOrder}
                  onClick={() => setStep('checkout')}
                  className="w-full h-12 rounded-xl text-sm font-bold text-white transition-colors disabled:bg-slate-300 cursor-pointer disabled:cursor-not-allowed"
                  style={
                    (isMultiStore ? allMultiGroupsMeetMin : deliveryCalc.meetsMinOrder)
                      ? { backgroundColor: theme.primaryColor }
                      : undefined
                  }
                >
                  {isMultiStore
                    ? `Proceed to Split Checkout · ${formatINR(combinedGrandTotal)}`
                    : `Proceed to Checkout · ${formatINR(subtotal + deliveryCalc.deliveryFee)}`}
                </button>
              </div>
            )}

            {step === 'checkout' && (
              <div className="p-4 border-t border-slate-200 bg-white flex gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={placingOrder}
                  onClick={() => setStep('cart')}
                  className="rounded-xl border border-slate-200 px-4 h-12 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={placingOrder}
                  className="flex-1 h-12 rounded-xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 disabled:opacity-75 cursor-pointer"
                  style={{ backgroundColor: theme.primaryColor }}
                >
                  {placingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Adding your order to the store queue...
                    </>
                  ) : isMultiStore ? (
                    <>Place Combined Order · {formatINR(combinedGrandTotal)}</>
                  ) : (
                    <>Place Order · {formatINR(finalPayableWithPromo)}</>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Share Store Custom QR Modal */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${shop.name} QR Code`}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 relative max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Share Store QR</h2>
                <p className="text-xs text-slate-500">
                  Scan or download to open {shop.name}
                  {isTableLocked ? ` (${formatTableBadgeLabel(activeTableFromQr)})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label="Close QR modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <QRCodeCard
              value={getStorefrontUrl(shop.slug, isTableLocked ? activeTableFromQr : undefined)}
              label={
                isTableLocked
                  ? `TABLE #${activeTableFromQr} — Scan to Order`
                  : shop.name
              }
              sublabel={
                isTableLocked
                  ? `${shop.name} · Dine-In Auto-Fill`
                  : tableOrderingEnabled
                    ? shop.tagline
                    : 'Scan to Order Online'
              }
              upiId={shop.upiId}
              design={resolveQRDesignForShop(shop)}
              size={180}
              downloadName={`${shop.slug}${isTableLocked ? `-table-${activeTableFromQr}` : ''}-qr.png`}
            />
          </div>
        </div>
      )}

      {/* Floating 1-Tap Call Waiter (strictly Dine-In & enable_table_ordering === true) */}
      {tableOrderingEnabled && isTableLocked && activeTableFromQr && (
        <CallWaiterWidget shop={shop} tableNumber={activeTableFromQr} />
      )}

      <StoreReviewsDrawer
        open={reviewsDrawerOpen}
        onClose={() => setReviewsDrawerOpen(false)}
        shopName={shop.name}
        reviews={reviews}
      />
    </div>
  );
};
