import React, { useMemo, useState } from 'react';
import { buildStoreUrl } from '../utils/url';
import {
  ArrowRight,
  BarChart3,
  CakeSlice,
  Check,
  CheckCircle2,
  Gift,
  Instagram,
  Languages,
  Linkedin,
  LocateFixed,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Milk,
  Phone,
  Pill,
  Play,
  QrCode,
  Search,
  ShoppingBasket,
  Sparkles,
  Store,
  UtensilsCrossed,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import {
  getThemesByCategory,
  THEME_CATEGORY_LABELS,
  type ThemeCategory,
} from '../data/themes';
import type {
  AuthUser,
  Campaign,
  Order,
  PortalRoute,
  Product,
  Shop,
  SiteSettings,
  SubscriptionPlanRecord,
} from '../types';
import { getActiveCampaigns } from '../utils/campaigns';
import { formatINR } from '../utils/commerce';
import {
  buildLocationLabel,
  clearCustomerLocation,
  filterShopsByLocationRadius,
  formatDistanceLabel,
  geocodeLocationQuery,
  isValidIndianPincode,
  loadCustomerLocation,
  reverseGeocodeCoords,
  saveCustomerLocation,
  sortShopsByDistance,
  type CustomerLocation,
} from '../utils/geo';
import { parseDemoVideoEmbed, resolveSiteSettings } from '../utils/siteSettings';
import { getStoreOpenStatus } from '../utils/storeHours';
import {
  computePricingDisplay,
  resolveDefaultTrialPlan,
  type PricingBillingCycle,
} from '../utils/subscriptions';
import { resolveEnableTableOrdering } from '../utils/tableOrdering';
import { CampaignSlider } from './CampaignSlider';
import { DemoVideoPlayer } from './DemoVideoPlayer';
import { PWAInstallButton } from './PWAControls';
import { QRCodeImage } from './QRCodeCanvas';
import { SnapOrderLogo } from './SnapOrderLogo';
import { StoreAvatar } from './StoreAvatar';
import { StoreLoginFinderModal } from './StoreLoginFinderModal';
import { StoreRatingBadge } from './StoreReviews';
import { getShopRatingDisplay, isStorePubliclyAvailable } from '../utils/governance';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE, OFFICIAL_SHORT_TAGLINE } from '../utils/platformSettings';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { AppearanceControls } from './AppearanceControls';
import type { TranslationKey } from '../utils/i18n';
import {
  MARKETPLACE_SEARCH_PLACEHOLDER,
  matchesProductSearch,
  NATIVE_SEARCH_EXAMPLES,
} from '../utils/searchSynonyms';
import type { StoreReview } from '../types';

interface LandingPageProps {
  shops: Shop[];
  products: Product[];
  orders: Order[];
  campaigns: Campaign[];
  subscriptionPlans: SubscriptionPlanRecord[];
  siteSettings?: SiteSettings;
  currentUser: AuthUser | null;
  customerLocation?: CustomerLocation | null;
  onUpdateCustomerLocation?: (loc: CustomerLocation | null) => void;
  reviews?: StoreReview[];
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
}

type CategoryFilterKey = 'all' | 'grocery' | 'restaurant' | 'bakery' | 'dairy' | 'pharmacy';

const CATEGORY_PILLS: Array<{
  key: CategoryFilterKey;
  label: string;
  labelKey: TranslationKey;
  Icon: React.ElementType;
  businessType?: 'retail' | 'restaurant';
}> = [
  { key: 'grocery', label: 'Grocery', labelKey: 'category.grocery', Icon: ShoppingBasket, businessType: 'retail' },
  { key: 'restaurant', label: 'Restaurant', labelKey: 'category.restaurant', Icon: UtensilsCrossed, businessType: 'restaurant' },
  { key: 'bakery', label: 'Bakery', labelKey: 'category.bakery', Icon: CakeSlice, businessType: 'restaurant' },
  { key: 'dairy', label: 'Dairy', labelKey: 'category.dairy', Icon: Milk, businessType: 'retail' },
  { key: 'pharmacy', label: 'Pharmacy', labelKey: 'category.pharmacy', Icon: Pill, businessType: 'retail' },
];

const THEME_SHOWCASE_TABS: Array<ThemeCategory> = [
  'retail',
  'restaurant',
  'bakery',
  'medical',
  'lifestyle',
];

export const LandingPage: React.FC<LandingPageProps> = ({
  shops,
  products,
  orders,
  campaigns,
  subscriptionPlans,
  siteSettings,
  currentUser,
  customerLocation: customerLocationProp,
  onUpdateCustomerLocation,
  reviews = [],
  onSignOut,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const { t } = useAppPreferences();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [marketplaceSearch, setMarketplaceSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterKey>('all');
  const [radiusFilterKm, setRadiusFilterKm] = useState<number | 'all'>('all');
  const [localLocation, setLocalLocation] = useState<CustomerLocation | null>(() =>
    loadCustomerLocation()
  );
  const activeLocation =
    customerLocationProp !== undefined ? customerLocationProp : localLocation;
  const setActiveLocation = (loc: CustomerLocation | null) => {
    setLocalLocation(loc);
    if (loc) saveCustomerLocation(loc);
    else clearCustomerLocation();
    onUpdateCustomerLocation?.(loc);
  };
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [pendingRadiusKm, setPendingRadiusKm] = useState<number | 'all' | null>(null);
  const [manualArea, setManualArea] = useState(activeLocation?.area || '');
  const [manualCity, setManualCity] = useState(activeLocation?.city || '');
  const [manualPincode, setManualPincode] = useState(activeLocation?.pincode || '');
  const [locError, setLocError] = useState('');
  const [detectingGps, setDetectingGps] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  const [themeCategory, setThemeCategory] = useState<ThemeCategory>('retail');
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState<PricingBillingCycle>('monthly');
  const [loginFinderOpen, setLoginFinderOpen] = useState(false);
  const [selectedUpgradePlan, setSelectedUpgradePlan] = useState<{
    id: string;
    name: string;
    billing: PricingBillingCycle;
  } | null>(null);

  const applySavedLocationAndClose = (loc: CustomerLocation) => {
    setActiveLocation(loc);
    if (pendingRadiusKm !== null) {
      setRadiusFilterKm(pendingRadiusKm);
      setPendingRadiusKm(null);
    }
    setLocationModalOpen(false);
  };

  const handleDetectCustomerGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocError('Browser GPS is not available. Please enter your Area, City, or Pincode manually.');
      return;
    }
    setLocError('');
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const initialLoc: CustomerLocation = {
          latitude: lat,
          longitude: lng,
          area: manualArea.trim() || undefined,
          city: manualCity.trim() || undefined,
          pincode: manualPincode.trim() || undefined,
          label: buildLocationLabel({
            area: manualArea.trim() || 'Current Location',
            city: manualCity.trim() || undefined,
            pincode: manualPincode.trim() || undefined,
            latitude: lat,
            longitude: lng,
          }),
          updatedAt: new Date().toISOString(),
        };
        applySavedLocationAndClose(initialLoc);
        setDetectingGps(false);

        // Enrich with human-readable Area/City name via free Nominatim reverse lookup
        void reverseGeocodeCoords(lat, lng).then((resolved) => {
          if (!resolved) return;
          const nextArea = manualArea.trim() || resolved.area;
          const nextCity = manualCity.trim() || resolved.city;
          const nextPin = manualPincode.trim() || resolved.pincode;
          if (!nextArea && !nextCity && !nextPin) return;
          setActiveLocation({
            latitude: lat,
            longitude: lng,
            area: nextArea || undefined,
            city: nextCity || undefined,
            pincode: nextPin || undefined,
            label: buildLocationLabel({
              area: nextArea,
              city: nextCity,
              pincode: nextPin,
              latitude: lat,
              longitude: lng,
            }),
            updatedAt: new Date().toISOString(),
          });
        });
      },
      (err) => {
        setDetectingGps(false);
        setLocError(
          err.message || 'Location permission denied. Enter your Area, City, or Pincode manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveManualLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocError('');
    const areaTrim = manualArea.trim();
    const cityTrim = manualCity.trim();
    const pinTrim = manualPincode.trim();
    if (!areaTrim && !cityTrim && !pinTrim) {
      setLocError('Please enter your Area/Locality, City, or a 6-digit Pincode.');
      return;
    }
    if (pinTrim && !isValidIndianPincode(pinTrim)) {
      setLocError('Please enter a valid 6-digit Indian pincode.');
      return;
    }
    setSavingLocation(true);
    try {
      const geo = await geocodeLocationQuery({
        area: areaTrim || undefined,
        city: cityTrim || undefined,
        pincode: pinTrim || undefined,
      });
      const resolvedArea = areaTrim || geo?.area;
      const resolvedCity = cityTrim || geo?.city;
      const resolvedPin = pinTrim || geo?.pincode;
      applySavedLocationAndClose({
        latitude: geo?.latitude,
        longitude: geo?.longitude,
        area: resolvedArea || undefined,
        city: resolvedCity || undefined,
        pincode: resolvedPin || undefined,
        label: buildLocationLabel({
          area: resolvedArea,
          city: resolvedCity,
          pincode: resolvedPin,
          latitude: geo?.latitude,
          longitude: geo?.longitude,
        }),
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setSavingLocation(false);
    }
  };

  const resolvedSite = useMemo(() => resolveSiteSettings(siteSettings), [siteSettings]);
  const parsedDemoVideo = useMemo(
    () => parseDemoVideoEmbed(resolvedSite.demoVideo.url),
    [resolvedSite.demoVideo.url]
  );

  const activeCampaigns = useMemo(() => getActiveCampaigns(campaigns), [campaigns]);
  const activeShops = useMemo(
    () => shops.filter((s) => s.status === 'active' && isStorePubliclyAvailable(s)),
    [shops]
  );
  const activePlans = useMemo(
    () =>
      [...subscriptionPlans]
        .filter((p) => p.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [subscriptionPlans]
  );

  const storeBuckets = useMemo(() => {
    const byCategory = (() => {
      if (categoryFilter === 'all') return activeShops;
      if (categoryFilter === 'grocery') {
        return activeShops.filter(
          (s) =>
            s.businessType === 'retail' ||
            /kirana|grocery|daily|mart|super/i.test(`${s.name} ${s.tagline}`)
        );
      }
      if (categoryFilter === 'restaurant') {
        return activeShops.filter((s) => s.businessType === 'restaurant');
      }
      if (categoryFilter === 'bakery') {
        const specific = activeShops.filter((s) =>
          /bake|bakery|cake|chai|cafe|coffee|sweet/i.test(`${s.name} ${s.tagline}`)
        );
        return specific.length > 0
          ? specific
          : activeShops.filter((s) => s.businessType === 'restaurant');
      }
      if (categoryFilter === 'dairy') {
        const specific = activeShops.filter((s) =>
          /dairy|milk|daily|kirana|fresh/i.test(`${s.name} ${s.tagline}`)
        );
        return specific.length > 0
          ? specific
          : activeShops.filter((s) => s.businessType === 'retail');
      }
      if (categoryFilter === 'pharmacy') {
        return activeShops.filter((s) =>
          /pharma|medical|clinic|health|chemist/i.test(`${s.name} ${s.tagline}`)
        );
      }
      return activeShops;
    })();

    const now = new Date();
    const trimmedSearch = marketplaceSearch.trim();
    const searchLower = trimmedSearch.toLowerCase();
    const shopMatchesSearch = (shop: Shop) => {
      if (!trimmedSearch) return true;
      if (
        shop.name.toLowerCase().includes(searchLower) ||
        shop.slug.toLowerCase().includes(searchLower) ||
        (shop.tagline || '').toLowerCase().includes(searchLower) ||
        (shop.area || '').toLowerCase().includes(searchLower) ||
        (shop.city || '').toLowerCase().includes(searchLower) ||
        (shop.address || '').toLowerCase().includes(searchLower)
      ) {
        return true;
      }
      return products.some(
        (p) => p.shopId === shop.id && matchesProductSearch(p, trimmedSearch)
      );
    };

    const withDistance = sortShopsByDistance(byCategory, activeLocation)
      .filter((entry) => shopMatchesSearch(entry.shop))
      .map((entry) => ({
        ...entry,
        openStatus: getStoreOpenStatus(entry.shop, now),
      }))
      .sort((a, b) => {
        if (a.openStatus.isOpenNow !== b.openStatus.isOpenNow) {
          return a.openStatus.isOpenNow ? -1 : 1;
        }
        return 0;
      });

    return filterShopsByLocationRadius(withDistance, radiusFilterKm, activeLocation);
  }, [activeShops, categoryFilter, activeLocation, radiusFilterKm, marketplaceSearch, products]);

  const sortedAndFilteredStores = storeBuckets.matched;
  const fallbackNearbyStores = useMemo(
    () => [...storeBuckets.unlocated, ...storeBuckets.outsideRadius],
    [storeBuckets.unlocated, storeBuckets.outsideRadius]
  );

  const matchingMarketplaceProducts = useMemo(() => {
    const q = marketplaceSearch.trim();
    if (!q) return [];
    const activeMap = new Map(activeShops.map((s) => [s.id, s]));
    const hits: Array<{ product: Product; shop: Shop }> = [];
    for (const p of products) {
      const shop = activeMap.get(p.shopId);
      if (!shop) continue;
      if (matchesProductSearch(p, q)) {
        hits.push({ product: p, shop });
      }
      if (hits.length >= 8) break;
    }
    return hits;
  }, [marketplaceSearch, activeShops, products]);

  const metricsByShop = useMemo(() => {
    const map = new Map<string, { products: number; orders: number }>();
    for (const p of products) {
      const cur = map.get(p.shopId) || { products: 0, orders: 0 };
      cur.products += 1;
      map.set(p.shopId, cur);
    }
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const cur = map.get(o.shopId) || { products: 0, orders: 0 };
      cur.orders += 1;
      map.set(o.shopId, cur);
    }
    return map;
  }, [products, orders]);

  const firstShop = activeShops[0] || shops[0];
  const showcaseThemes = useMemo(() => getThemesByCategory(themeCategory), [themeCategory]);
  const freeTrialPlan = useMemo(
    () => resolveDefaultTrialPlan(subscriptionPlans),
    [subscriptionPlans]
  );

  const go = (route: PortalRoute) => {
    setMobileMenuOpen(false);
    onNavigate(route);
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCategoryClick = (key: CategoryFilterKey) => {
    setCategoryFilter((prev) => (prev === key ? 'all' : key));
    const el = document.getElementById('live-stores');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleLaunchStore = (opts?: { planId?: string; themeId?: string }) => {
    if (currentUser?.role === 'owner' && currentUser.shopSlug && !opts?.planId && !opts?.themeId) {
      go({ view: 'dashboard', shopSlug: currentUser.shopSlug, tab: 'orders' });
    } else {
      go({
        view: 'get_started',
        planId: opts?.planId || freeTrialPlan?.id,
        billing: billingCycle,
        themeId: opts?.themeId,
      });
    }
  };

  const handlePaidPlanClick = (plan: SubscriptionPlanRecord) => {
    if (currentUser?.role === 'owner' && currentUser.shopSlug) {
      go({
        view: 'dashboard',
        shopSlug: currentUser.shopSlug,
        tab: 'subscription',
        upgradePlanId: plan.id,
        billing: billingCycle,
      });
      return;
    }
    setSelectedUpgradePlan({ id: plan.id, name: plan.name, billing: billingCycle });
    setLoginFinderOpen(true);
  };

  const handleExistingOwnerUpgrade = () => {
    if (currentUser?.role === 'owner' && currentUser.shopSlug) {
      go({ view: 'dashboard', shopSlug: currentUser.shopSlug, tab: 'subscription' });
    } else {
      setSelectedUpgradePlan(null);
      setLoginFinderOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111827] flex flex-col overflow-x-clip">
      {/* 1. Top Slim Announcement Bar */}
      <div className="bg-[#F9FAFB] border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 py-2 text-center text-[11px] sm:text-xs font-medium text-[#4B5563] flex items-center justify-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" aria-hidden="true" />
          <span className="truncate sm:whitespace-normal">
            {t('announcement.bar')}
          </span>
        </div>
      </div>

      {/* 2. Sticky Main Navbar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => go({ view: 'landing' })}
            className="cursor-pointer shrink-0 flex flex-col items-start leading-tight"
            aria-label={`${brandSettings.brandName} ${t('nav.home')}`}
          >
            <SnapOrderLogo size="md" />
            <span className="hidden xl:block text-[10px] font-medium text-[#6B7280] pl-12 -mt-1 truncate max-w-[200px]">
              {OFFICIAL_SHORT_TAGLINE}
            </span>
          </button>

          <nav
            className="hidden lg:flex items-center gap-3.5 xl:gap-5 text-[13px] xl:text-sm font-medium text-[#4B5563] min-w-0"
            aria-label="Primary navigation"
          >
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.features')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('themes')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.themes')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.howItWorks')}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('pricing')}
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.pricing')}
            </button>
            <button
              type="button"
              onClick={() =>
                firstShop
                  ? go({ view: 'storefront', shopSlug: firstShop.slug })
                  : scrollToSection('live-stores')
              }
              className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.liveDemo')}
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact />
            <div className="hidden 2xl:block">
              <PWAInstallButton />
            </div>
            {currentUser ? (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLaunchStore()}
                  className="inline-flex items-center gap-1.5 rounded-full btn-brand-orange px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{currentUser.name.split(' ')[0]} · {t('nav.console')}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-2 text-xs font-semibold text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('nav.logout')}</span>
                </button>
              </div>
            ) : (
                <>
                  <button
                    type="button"
                    onClick={() => go({ view: 'auth', mode: 'login' })}
                    className="hidden sm:inline-flex text-[13px] font-semibold text-[#4B5563] hover:text-[#111827] px-2 py-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t('nav.signIn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLaunchStore()}
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-full btn-brand-orange px-3.5 xl:px-4 py-2 text-xs xl:text-sm font-semibold shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{t('nav.launchStore')}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 rounded-lg text-[#111827] hover:bg-slate-100 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Hamburger Drawer */}
        {mobileMenuOpen && (
          <nav
            className="lg:hidden bg-white border-t border-[#E5E7EB] px-4 py-4 space-y-1 shadow-xl"
            aria-label="Mobile navigation"
          >
            {[
              { label: t('nav.features'), id: 'features' },
              { label: t('nav.themes'), id: 'themes' },
              { label: t('nav.howItWorks'), id: 'how-it-works' },
              { label: t('nav.pricing'), id: 'pricing' },
              { label: t('nav.liveStores'), id: 'live-stores' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold text-[#111827] hover:bg-[#FFF5EB] hover:text-[#FF6B00] cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <div className="my-2 border-t border-[#F3F4F6]" />
            <button
              type="button"
              onClick={() => handleLaunchStore()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full btn-brand-orange px-4 py-2.5 text-sm font-semibold shadow-sm cursor-pointer mb-1.5"
            >
              <span>{t('nav.launchStore')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'auth', mode: 'login' })}
              className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold text-[#111827] hover:bg-[#FFF5EB] hover:text-[#FF6B00] cursor-pointer"
            >
              {currentUser ? `${currentUser.email}` : t('nav.storeOwnerSignIn')}
            </button>
            {currentUser && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2 text-left px-3 py-2.5 rounded-xl text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                {t('nav.signOut')}
              </button>
            )}
            <div className="my-2 border-t border-[#F3F4F6]" />
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 px-3 pt-1 text-xs font-medium text-[#6B7280]">
              <button type="button" onClick={() => go({ view: 'privacy' })} className="hover:text-[#111827] cursor-pointer">{t('nav.privacy')}</button>
              <button type="button" onClick={() => go({ view: 'terms' })} className="hover:text-[#111827] cursor-pointer">{t('nav.terms')}</button>
              <button type="button" onClick={() => go({ view: 'refund-policy' })} className="hover:text-[#111827] cursor-pointer">{t('nav.refunds')}</button>
              <button type="button" onClick={() => go({ view: 'contact' })} className="hover:text-[#111827] cursor-pointer">{t('nav.contact')}</button>
            </div>
            <div className="pt-3 px-3">
              <PWAInstallButton />
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* 3. Split Hero Section with Warm Peach Glow & Multi-Device Showcase */}
        <section className="hero-peach-glow border-b border-[#F3F4F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
              {/* Left Column — Copy & CTAs */}
              <div className="lg:col-span-5 space-y-5">
                <div className="space-y-3">
                  <SnapOrderLogo variant="full" size="md" />
                  <h1 className="font-extrabold tracking-tight text-[#111827] leading-[1.04]">
                    {t('hero.titleLine1')}
                    <br />
                    {t('hero.titleLine2')}
                  </h1>
                  <p className="text-xl sm:text-2xl font-bold font-display text-[#0C831F] dark:text-[#4ADE80] leading-snug tracking-tight">
                    {brandSettings.brandTagline || OFFICIAL_BRAND_TAGLINE}
                  </p>
                </div>

                <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed max-w-lg">
                  {t('hero.subtitle')}
                </p>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleLaunchStore()}
                    className="inline-flex items-center justify-center gap-2 rounded-full btn-brand-orange px-6 py-3.5 text-sm font-bold shadow-md shadow-orange-500/20 whitespace-nowrap cursor-pointer"
                  >
                    {t('hero.createFree')}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoModalOpen(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-5 py-3.5 text-sm font-semibold text-[#111827] hover:bg-[#F9FAFB] shadow-sm whitespace-nowrap cursor-pointer"
                  >
                    <span className="w-5 h-5 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#FF6B00] flex items-center justify-center">
                      <Play className="w-2.5 h-2.5 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                    {t('hero.watchDemo')}
                  </button>
                </div>

                <div className="pt-1">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF7ED] border border-[#FED7AA] px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#9A3412]">
                    <Zap className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" aria-hidden="true" />
                    <span>{t('hero.badge')}</span>
                  </div>
                </div>
              </div>

              {/* Right Column — Layered Multi-Device Floating Showcase */}
              <div className="lg:col-span-7 relative">
                {/* Desktop & Tablet Layered Composition */}
                <div className="relative mx-auto max-w-[680px] min-h-[320px] sm:min-h-[430px] flex items-center justify-center gap-2 sm:gap-0">
                  {/* Device 3: Tablet Mockup (Owner Dashboard Kanban — behind center-right) */}
                  <div className="hidden sm:block absolute top-2 right-0 w-[68%] rounded-2xl bg-white border border-[#E5E7EB] saas-shadow-lg overflow-hidden z-10">
                    <div className="h-8 bg-[#F9FAFB] border-b border-[#E5E7EB] px-3 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-red-300" />
                        <span className="w-2 h-2 rounded-full bg-amber-300" />
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span className="ml-2 text-[10px] font-bold text-[#111827]">
                          Live Orders Board
                        </span>
                      </div>
                      <span className="text-[9px] font-semibold text-[#065F46] bg-[#ECFDF5] px-2 py-0.5 rounded-full">
                        Realtime Sync
                      </span>
                    </div>
                    <div className="p-3 grid grid-cols-4 gap-2 bg-[#F9FAFB]">
                      {[
                        { title: 'New', dot: 'bg-[#FF6B00]', amt: '₹470', id: '#SO-1082', tag: 'UPI Paid' },
                        { title: 'Preparing', dot: 'bg-amber-500', amt: '₹620', id: '#SO-1081', tag: 'Kitchen' },
                        { title: 'Delivery', dot: 'bg-blue-500', amt: '₹340', id: '#SO-1079', tag: 'Rider Out' },
                        { title: 'Delivered', dot: 'bg-[#0C831F]', amt: '₹890', id: '#SO-1076', tag: 'Done' },
                      ].map((col) => (
                        <div key={col.title} className="space-y-1.5">
                          <div className="flex items-center gap-1 text-[9px] font-bold text-[#4B5563]">
                            <span className={`w-1.5 h-1.5 rounded-full ${col.dot}`} />
                            {col.title}
                          </div>
                          <div className="rounded-lg bg-white border border-[#E5E7EB] p-2 space-y-1">
                            <div className="font-mono text-[8px] font-semibold text-[#6B7280]">
                              {col.id}
                            </div>
                            <div className="font-mono text-[10px] font-bold text-[#111827] tabular-nums">
                              {col.amt}
                            </div>
                            <span className="inline-block text-[8px] font-semibold px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46]">
                              {col.tag}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Floating Live Order Notification Card */}
                  <div className="hidden sm:flex items-center gap-2.5 absolute -top-3 right-6 z-30 rounded-xl bg-white border border-[#E5E7EB] px-3.5 py-2 saas-shadow-lg">
                    <span className="w-7 h-7 rounded-lg bg-[#ECFDF5] text-[#0C831F] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="leading-tight">
                      <div className="text-[10px] font-bold text-[#111827] font-mono">
                        Order #SO-1082 · ₹470
                      </div>
                      <div className="text-[9px] font-semibold text-[#065F46]">
                        Dynamic UPI: Paid
                      </div>
                    </div>
                  </div>

                  {/* Device 1: Acrylic Table QR Standee (Left Foreground/Mid) */}
                  <div className="relative sm:absolute sm:left-0 sm:top-10 z-20 flex-1 max-w-[162px] sm:max-w-none sm:w-[196px] rounded-2xl bg-white border border-[#E5E7EB] saas-shadow-lg overflow-hidden shrink-0">
                    <div className="p-2.5 sm:p-3.5 text-center space-y-2">
                      <div className="text-[9px] sm:text-[10px] font-extrabold tracking-[0.14em] text-[#FF6B00] uppercase">
                        Scan to Order
                      </div>
                      <div className="text-[11px] sm:text-xs font-bold text-[#111827] leading-tight">
                        Sharma Kirana &amp; Daily Needs
                      </div>
                      <div className="mx-auto w-[92px] h-[92px] sm:w-[108px] sm:h-[108px] rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-1.5 flex items-center justify-center">
                        <QRCodeImage
                          value={buildStoreUrl('sharma-kirana')}
                          size={80}
                          alt={`Sample ${brandSettings.brandName} QR Standee`}
                        />
                      </div>
                      <div className="flex items-center justify-center gap-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] text-[#065F46] px-1.5 sm:px-2 py-0.5 text-[8px] sm:text-[9px] font-bold">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                          UPI
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-1.5 sm:px-2 py-0.5 text-[8px] sm:text-[9px] font-bold">
                          <MessageCircle className="w-2.5 h-2.5" aria-hidden="true" />
                          WhatsApp
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 bg-[#FF6B00] w-full" />
                  </div>

                  {/* Device 2: Smartphone Mockup (Customer Storefront — Front Center) */}
                  <div className="relative sm:absolute sm:left-[14%] sm:bottom-1 z-30 flex-1 max-w-[174px] sm:max-w-none sm:w-[208px] rounded-[24px] sm:rounded-[28px] bg-[#111827] p-1.5 sm:p-2 saas-shadow-lg shrink-0">
                    <div className="rounded-[22px] bg-white overflow-hidden">
                      <div className="h-5 bg-white flex items-center justify-center">
                        <div className="w-12 h-1.5 rounded-full bg-slate-200" />
                      </div>
                      <div className="px-3 pb-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-[11px] font-bold text-[#111827] leading-tight">
                              Sharma Kirana
                            </div>
                            <div className="text-[8px] text-[#0C831F] font-semibold">
                              Open · 20 min delivery
                            </div>
                          </div>
                          <span className="text-[8px] font-bold bg-[#FFF7ED] text-[#FF6B00] border border-[#FED7AA] px-1.5 py-0.5 rounded-full">
                            0% Fee
                          </span>
                        </div>
                        <div className="flex gap-1 text-[8px] font-semibold">
                          <span className="px-2 py-0.5 rounded-full bg-[#0C831F] text-white">All</span>
                          <span className="px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#4B5563]">Staples</span>
                          <span className="px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#4B5563]">Dairy</span>
                        </div>
                        <div className="space-y-1.5">
                          {[
                            { name: 'Basmati Rice 5kg', price: '₹390', qty: '1' },
                            { name: 'Amul Gold Milk 1L', price: '₹80', qty: '1' },
                          ].map((item) => (
                            <div
                              key={item.name}
                              className="flex items-center justify-between rounded-xl border border-[#E5E7EB] p-2 bg-[#FAFAFA]"
                            >
                              <div className="min-w-0">
                                <div className="text-[9px] font-bold text-[#111827] truncate">
                                  {item.name}
                                </div>
                                <div className="font-mono text-[9px] font-bold text-[#4B5563] tabular-nums">
                                  {item.price}
                                </div>
                              </div>
                              <span className="rounded-md bg-[#0C831F] text-white text-[9px] font-bold px-2 py-0.5">
                                {item.qty}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="rounded-xl bg-[#0C831F] text-white px-2.5 py-2 flex items-center justify-between text-[9px] font-bold">
                          <span className="font-mono tabular-nums">2 items · ₹470</span>
                          <span>View Cart →</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Device 4: Store Growth & Zero-Commission Analytics Card (Bottom Right) */}
                  <div className="hidden sm:block absolute bottom-1 right-0 w-[48%] rounded-2xl bg-white border border-[#E5E7EB] saas-shadow-lg overflow-hidden z-20 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-bold text-[#111827]">
                          Store Revenue Insights
                        </div>
                        <div className="text-[8px] text-[#6B7280]">
                          Last 7 days · Direct UPI
                        </div>
                      </div>
                      <span className="rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-mono text-[8px] font-bold px-2 py-0.5 tabular-nums">
                        0% Fee
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] p-1.5">
                        <div className="text-[7px] text-[#6B7280]">Sales</div>
                        <div className="font-mono text-[10px] font-bold text-[#111827] tabular-nums">
                          ₹48.2K
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] p-1.5">
                        <div className="text-[7px] text-[#6B7280]">Orders</div>
                        <div className="font-mono text-[10px] font-bold text-[#FF6B00] tabular-nums">
                          164
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] p-1.5">
                        <div className="text-[7px] text-[#6B7280]">UPI Paid</div>
                        <div className="font-mono text-[10px] font-bold text-[#0C831F] tabular-nums">
                          94%
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#FFFBF7] border border-[#FED7AA]/60 p-2">
                      <div className="flex items-end gap-1.5 h-12">
                        {[38, 52, 46, 70, 62, 85, 96].map((h, i) => (
                          <div
                            key={i}
                            className="flex-1 rounded-t-sm"
                            style={{
                              height: `${h}%`,
                              backgroundColor:
                                i >= 5 ? '#FF6B00' : i === 3 ? '#0C831F' : '#FDBA74',
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Bottom Trust & Category Filter Strip */}
        <section className="bg-white border-b border-[#F3F4F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <p className="text-xs sm:text-sm font-bold text-[#111827]">
              Trusted by <span className="text-[#FF6B00]">5,000+</span> Kiranas, Cafes, Bakeries
              &amp; Restaurants across India
            </p>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {CATEGORY_PILLS.map(({ key, labelKey, Icon }) => {
                const active = categoryFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCategoryClick(key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FF6B00] border-[#FF6B00] text-white shadow-sm'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#4B5563] hover:border-[#FED7AA] hover:bg-[#FFF7ED] hover:text-[#9A3412]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {t(labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Campaign Slider (Preserved Existing Feature) */}
        <CampaignSlider campaigns={activeCampaigns} onNavigate={onNavigate} />

        {/* Hinglish / Native Indian Language Smart Search Callout */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10">
          <div className="rounded-2xl border border-[#FED7AA] bg-gradient-to-r from-[#FFF5EB] via-white to-[#ECFDF5] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5 max-w-2xl">
              <div className="w-11 h-11 rounded-xl bg-[#FF6B00] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Languages className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#0C831F]">
                  Smart Bilingual Search · Zero Extra Typing
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-[#111827] leading-snug">
                  Apni Bhasha Mein Search Karein{' '}
                  <span className="text-[#FF6B00] font-semibold">/ Search in English, Hindi &amp; Hinglish</span>
                </h2>
                <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
                  Customers can easily search products using everyday local names like Doodh, Aloo, Dahi, Pyaaz, or Chawal — making shopping effortless for everyone.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {NATIVE_SEARCH_EXAMPLES.map((ex) => (
                <button
                  key={ex.local}
                  type="button"
                  onClick={() => {
                    setMarketplaceSearch(ex.local);
                    scrollToSection('live-stores');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111827] hover:border-[#FF6B00] hover:bg-[#FFF5EB] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span className="text-[#FF6B00] font-bold">{ex.local}</span>
                  <span className="text-slate-400" aria-hidden="true">→</span>
                  <span className="text-[#0C831F] font-semibold">{ex.english}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Live Store Directory (Smart Nearby Marketplace) */}
        <section id="live-stores" className="scroll-mt-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00] mb-1">
                Live Directory · Nearby Marketplace
              </p>
              <h2 className="font-bold tracking-tight text-[#111827]">
                Explore Live {brandSettings.brandName} Stores
              </h2>
              <p className="mt-1 text-sm text-[#4B5563]">
                {activeLocation
                  ? `Showing stores sorted nearest to ${activeLocation.label}.`
                  : 'Open any store directly or set your location to discover the closest stores.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setManualArea(activeLocation?.area || '');
                  setManualCity(activeLocation?.city || '');
                  setManualPincode(activeLocation?.pincode || '');
                  setPendingRadiusKm(null);
                  setLocError('');
                  setLocationModalOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer max-w-full ${
                  activeLocation
                    ? 'bg-[#FFF5EB] border-[#FED7AA] text-[#111827] hover:bg-[#FFEDD5]'
                    : 'bg-white border-[#E5E7EB] text-[#111827] hover:border-[#FF6B00]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[220px] sm:max-w-xs">
                  {activeLocation ? activeLocation.label : 'Detect Location'}
                </span>
              </button>
              {categoryFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className="text-xs font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                >
                  All categories ({activeShops.length})
                </button>
              )}
            </div>
          </div>

          {/* Global Marketplace Smart Search (Stores + Hinglish/English Products) */}
          <div className="mb-4 space-y-3">
            <div className="relative max-w-2xl">
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <label htmlFor="marketplace-smart-search" className="sr-only">
                Search stores or products in English, Hindi, or Hinglish
              </label>
              <input
                id="marketplace-smart-search"
                type="text"
                value={marketplaceSearch}
                onChange={(e) => setMarketplaceSearch(e.target.value)}
                placeholder={MARKETPLACE_SEARCH_PLACEHOLDER}
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/20 focus:border-[#FF6B00]"
              />
              {marketplaceSearch && (
                <button
                  type="button"
                  onClick={() => setMarketplaceSearch('')}
                  aria-label="Clear search"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {matchingMarketplaceProducts.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5]/60 p-3 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#065F46]">
                  Matching Products ({matchingMarketplaceProducts.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {matchingMarketplaceProducts.map(({ product, shop }) => (
                    <button
                      key={`${shop.id}-${product.id}`}
                      type="button"
                      onClick={() => go({ view: 'storefront', shopSlug: shop.slug })}
                      className="rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-left hover:border-[#FF6B00] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-[#111827] truncate">{product.name}</div>
                      <div className="text-[11px] text-[#6B7280] flex items-center justify-between gap-2 mt-0.5">
                        <span className="truncate">{shop.name}</span>
                        <span className="font-mono font-bold text-[#0C831F] shrink-0">
                          {formatINR(product.price)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Radius Filter Bar */}
          <div className="sticky top-16 z-20 -mx-4 px-4 sm:mx-0 sm:px-0 py-2.5 mb-5 bg-white/95 backdrop-blur-sm border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {([
                { value: 'all', label: 'All Stores' },
                { value: 2, label: 'Within 2 km' },
                { value: 5, label: 'Within 5 km' },
                { value: 10, label: 'Within 10 km' },
                { value: 25, label: 'Within 25 km' },
              ] as const).map((chip) => {
                const selected = radiusFilterKm === chip.value && (chip.value === 'all' || Boolean(activeLocation));
                return (
                  <button
                    key={String(chip.value)}
                    type="button"
                    onClick={() => {
                      if (chip.value !== 'all' && !activeLocation) {
                        setPendingRadiusKm(chip.value);
                        setManualArea('');
                        setManualCity('');
                        setManualPincode('');
                        setLocError('');
                        setLocationModalOpen(true);
                        return;
                      }
                      setRadiusFilterKm(chip.value);
                    }}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#111827] border-[#111827] text-white'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#4B5563] hover:border-[#FED7AA] hover:text-[#111827]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px] font-medium text-[#6B7280]">
              <span className="tabular-nums">
                {radiusFilterKm !== 'all' && activeLocation
                  ? `${sortedAndFilteredStores.length} match${sortedAndFilteredStores.length === 1 ? '' : 'es'} within ${radiusFilterKm} km`
                  : `${sortedAndFilteredStores.length} live store${sortedAndFilteredStores.length === 1 ? '' : 's'}`}
              </span>
              {activeLocation && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveLocation(null);
                    setRadiusFilterKm('all');
                    setPendingRadiusKm(null);
                  }}
                  className="font-semibold text-[#FF6B00] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Clear location
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {sortedAndFilteredStores.length === 0 ? (
              <div className="md:col-span-2 lg:col-span-3 rounded-2xl border border-dashed border-[#E5E7EB] bg-[#F9FAFB] p-8 sm:p-10 flex flex-col items-center justify-center text-center">
                <Store className="w-8 h-8 text-slate-300 mb-3" aria-hidden="true" />
                <p className="text-sm font-bold text-[#111827]">
                  {activeShops.length === 0
                    ? 'No active stores yet'
                    : radiusFilterKm !== 'all' && activeLocation
                      ? `No stores found within ${radiusFilterKm} km of ${activeLocation.label}`
                      : `No active ${categoryFilter} stores found`}
                </p>
                <p className="text-xs text-[#6B7280] mt-1 max-w-md">
                  {radiusFilterKm !== 'all' && activeLocation
                    ? storeBuckets.unlocated.length > 0
                      ? `${storeBuckets.unlocated.length} live store${storeBuckets.unlocated.length === 1 ? '' : 's'} below haven't pinned GPS coordinates yet — expand radius or browse all stores.`
                      : `Expand your radius or view all active stores across ${brandSettings.brandName}.`
                    : `Pick another category or check back shortly — new local stores launch daily on ${brandSettings.brandName}.`}
                </p>
                {(radiusFilterKm !== 'all' || categoryFilter !== 'all') && activeShops.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {radiusFilterKm !== 'all' && radiusFilterKm < 25 && (
                      <button
                        type="button"
                        onClick={() => setRadiusFilterKm(25)}
                        className="rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-bold text-[#111827] hover:border-[#FF6B00] cursor-pointer"
                      >
                        Try Within 25 km
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRadiusFilterKm('all');
                        setCategoryFilter('all');
                      }}
                      className="rounded-full bg-[#FF6B00] px-5 py-2 text-xs font-bold text-white hover:bg-[#E65A00] cursor-pointer"
                    >
                      Show All Stores
                    </button>
                  </div>
                )}
              </div>
            ) : (
              sortedAndFilteredStores.map(({ shop, distanceKm, deliversHere, openStatus }) => {
                const counts = metricsByShop.get(shop.id) || { products: 0, orders: 0 };
                const isRestaurant = shop.businessType === 'restaurant';
                const hasTableOrdering = resolveEnableTableOrdering(shop);
                return (
                  <article
                    key={shop.id}
                    className="saas-card rounded-2xl p-5 sm:p-6 flex flex-col hover:border-[#FED7AA] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <StoreAvatar
                        shop={shop}
                        sizeClass="w-11 h-11"
                        roundedClass="rounded-xl"
                        textClass="text-sm"
                      />
                      {distanceKm !== null ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                            deliversHere
                              ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {formatDistanceLabel(distanceKm)}
                          {deliversHere ? ' · Delivers' : ''}
                        </span>
                      ) : shop.area || shop.city ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 truncate max-w-[165px]">
                          <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {[shop.area, shop.city].filter(Boolean).join(', ')}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium text-[#6B7280]">
                      <span className="truncate">
                        {isRestaurant ? 'Restaurant' : 'Retail'} · /{shop.slug}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${openStatus.badgeClasses}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${openStatus.dotClass}`} aria-hidden="true" />
                        {openStatus.badgeLabel}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold text-[#111827] truncate">{shop.name}</h3>
                    <div className="mt-1">
                      <StoreRatingBadge
                        compact
                        avgRating={getShopRatingDisplay(shop, reviews).avgRating}
                        reviewCount={getShopRatingDisplay(shop, reviews).reviewCount}
                      />
                    </div>
                    <p className="mt-1.5 text-sm text-[#4B5563] leading-relaxed flex-1 line-clamp-2">
                      {shop.tagline}
                    </p>
                    <div className="mt-3 text-xs font-mono text-[#6B7280] tabular-nums">
                      {counts.products} items · {counts.orders} orders · {shop.plan} plan
                    </div>
                    <div className="mt-5 pt-4 border-t border-[#F3F4F6] grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => go({ view: 'dashboard', shopSlug: shop.slug, tab: 'orders' })}
                        className="inline-flex items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] whitespace-nowrap cursor-pointer"
                      >
                        Dashboard
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          go({
                            view: 'storefront',
                            shopSlug: shop.slug,
                            tableNumber: hasTableOrdering ? '1' : undefined,
                          })
                        }
                        className="inline-flex items-center justify-center rounded-full px-3 py-2 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
                        style={{ backgroundColor: shop.themeColor }}
                      >
                        {hasTableOrdering ? 'Table Menu' : 'Open Store'}
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {radiusFilterKm !== 'all' && activeLocation && fallbackNearbyStores.length > 0 && (
            <div className="mt-8 pt-6 border-t border-slate-200/80 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#111827]">
                    Other Live Stores on {brandSettings.brandName} ({fallbackNearbyStores.length})
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Beyond {radiusFilterKm} km or GPS pin not yet added by the store owner.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRadiusFilterKm('all')}
                  className="text-xs font-bold text-[#FF6B00] hover:underline cursor-pointer"
                >
                  View all together
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {fallbackNearbyStores.map(({ shop, distanceKm, openStatus }) => {
                  const isRestaurant = shop.businessType === 'restaurant';
                  const hasTableOrdering = resolveEnableTableOrdering(shop);
                  return (
                    <article
                      key={`other-${shop.id}`}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <StoreAvatar
                          shop={shop}
                          sizeClass="w-10 h-10"
                          roundedClass="rounded-xl"
                          textClass="text-xs"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#111827] truncate">{shop.name}</div>
                          <div className="text-[11px] text-[#6B7280] flex flex-wrap items-center gap-1.5">
                            <span>{distanceKm !== null ? formatDistanceLabel(distanceKm) : shop.city || shop.area || 'Location not pinned'}</span>
                            <span>·</span>
                            <span className={openStatus.isOpenNow ? 'text-[#0C831F] font-semibold' : 'text-slate-500'}>
                              {openStatus.badgeLabel}
                            </span>
                            <span>·</span>
                            <span>{isRestaurant ? 'Restaurant' : 'Retail'}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          go({
                            view: 'storefront',
                            shopSlug: shop.slug,
                            tableNumber: hasTableOrdering ? '1' : undefined,
                          })
                        }
                        className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
                        style={{ backgroundColor: shop.themeColor }}
                      >
                        {hasTableOrdering ? 'Menu' : 'Open'}
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Customer Location Modal */}
        {locationModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Set your delivery location"
          >
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[#111827]">Set Your Location</h3>
                  <p className="text-xs text-[#4B5563] mt-0.5">
                    {pendingRadiusKm && pendingRadiusKm !== 'all'
                      ? `Choose your location to filter stores within ${pendingRadiusKm} km dynamically.`
                      : 'Discover nearby stores sorted by real distance and check delivery availability.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingRadiusKm(null);
                    setLocationModalOpen(false);
                  }}
                  aria-label="Close location modal"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleDetectCustomerGps}
                disabled={detectingGps || savingLocation}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] px-4 py-3 text-sm font-bold text-white hover:bg-[#E65A00] transition-colors cursor-pointer disabled:opacity-60"
              >
                <LocateFixed className="w-4 h-4" aria-hidden="true" />
                {detectingGps ? 'Detecting GPS location...' : 'Use Current GPS Location'}
              </button>

              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>OR ENTER MANUALLY</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <form onSubmit={(e) => void handleSaveManualLocation(e)} className="space-y-3">
                {locError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {locError}
                  </div>
                )}
                <div>
                  <label htmlFor="cust-area" className="block text-xs font-semibold text-slate-700 mb-1">
                    Area / Locality
                  </label>
                  <input
                    id="cust-area"
                    type="text"
                    value={manualArea}
                    onChange={(e) => setManualArea(e.target.value)}
                    placeholder="e.g. Indiranagar, Sector 62, MG Road"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cust-city" className="block text-xs font-semibold text-slate-700 mb-1">
                      City
                    </label>
                    <input
                      id="cust-city"
                      type="text"
                      value={manualCity}
                      onChange={(e) => setManualCity(e.target.value)}
                      placeholder="e.g. Noida, Bengaluru"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-pin" className="block text-xs font-semibold text-slate-700 mb-1">
                      Pincode (6 digits)
                    </label>
                    <input
                      id="cust-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={manualPincode}
                      onChange={(e) => setManualPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="560038"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  {activeLocation && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveLocation(null);
                        setRadiusFilterKm('all');
                        setPendingRadiusKm(null);
                        setLocationModalOpen(false);
                      }}
                      className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingLocation || detectingGps}
                    className="flex-1 rounded-xl bg-[#111827] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0C831F] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingLocation ? 'Finding location...' : 'Save Location'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Features Section */}
        <section id="features" className="scroll-mt-16 bg-[#F9FAFB] border-y border-[#E5E7EB] py-14 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00] mb-1">
                Everything Included
              </p>
              <h2 className="font-bold tracking-tight text-[#111827]">
                Built for Indian shops, zero marketplace commissions
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  Icon: BarChart3,
                  color: '#FF6B00',
                  bg: '#FFF7ED',
                  title: 'Live Sales & Demand Analytics',
                  body: 'Track daily GMV, popular dishes or SKUs, UPI vs COD splits, and order trends in real time from your dashboard.',
                },
                {
                  Icon: Gift,
                  color: '#0C831F',
                  bg: '#ECFDF5',
                  title: 'Built-In Loyalty Rewards',
                  body: 'Reward repeat buyers with automatic points per ₹100 spent, rupee redemption caps, and instant checkout discounts.',
                },
                {
                  Icon: QrCode,
                  color: '#111827',
                  bg: '#F3F4F6',
                  title: 'Print-Ready QR Standees & Direct UPI',
                  body: 'Download high-res branded counter or table QR posters, plus locked-amount UPI QR checkout with 12-digit UTR checks.',
                },
              ].map(({ Icon, color, bg, title, body }) => (
                <article key={title} className="saas-card rounded-2xl p-6 space-y-3">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center"
                    style={{ backgroundColor: bg, color }}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-[#111827]">{title}</h3>
                  <p className="text-sm text-[#4B5563] leading-relaxed">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Category-Wise Theme Showcase */}
        <section id="themes" className="scroll-mt-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00] mb-1">
                Theme Engine
              </p>
              <h2 className="font-bold tracking-tight text-[#111827]">
                Category-wise storefront templates
              </h2>
              <p className="mt-1 text-sm text-[#4B5563]">
                Switch palettes, hero styles, and grid/list layouts in one click from your store
                settings.
              </p>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {THEME_SHOWCASE_TABS.map((cat) => {
                const active = themeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setThemeCategory(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#111827] text-white border-[#111827]'
                        : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    {THEME_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {showcaseThemes.map((tpl) => (
              <article key={tpl.id} className="saas-card rounded-2xl overflow-hidden flex flex-col">
                <div
                  className="p-4 h-36 flex flex-col justify-between"
                  style={{
                    background: `linear-gradient(135deg, ${tpl.primaryColor} 0%, ${tpl.accentColor} 100%)`,
                  }}
                >
                  <div className="flex items-center justify-between text-[10px] font-bold text-white/90 uppercase tracking-wider">
                    <span>{tpl.heroStyle} hero</span>
                    <span>{tpl.cardStyle} cards</span>
                  </div>
                  <div className="rounded-xl bg-white/95 p-2.5 flex items-center justify-between shadow-sm">
                    <div className="space-y-1">
                      <div className="h-2 w-20 rounded-full bg-slate-200" />
                      <div className="h-2 w-12 rounded-full bg-slate-100" />
                    </div>
                    <span
                      className="rounded-md px-2 py-1 text-[9px] font-bold text-white"
                      style={{ backgroundColor: tpl.primaryColor }}
                    >
                      + Add
                    </span>
                  </div>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#111827]">{tpl.name}</h3>
                      <p className="text-xs text-[#6B7280] capitalize mt-0.5">
                        {THEME_CATEGORY_LABELS[tpl.category]} · {tpl.borderRadius} radius
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="w-4 h-4 rounded-full border border-black/10"
                        style={{ backgroundColor: tpl.primaryColor }}
                        title={tpl.primaryColor}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-black/10"
                        style={{ backgroundColor: tpl.accentColor }}
                        title={tpl.accentColor}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunchStore({ themeId: tpl.id })}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 text-xs font-bold text-[#111827] hover:border-[#FF6B00] hover:bg-[#FFF5EB] hover:text-[#FF6B00] transition-colors cursor-pointer"
                  >
                    Use This Theme
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* How It Works (3 Steps) */}
        <section id="how-it-works" className="scroll-mt-16 bg-[#FFF5EB]/60 border-y border-[#FED7AA]/60 py-14 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-xl mx-auto">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00] mb-1">
                How It Works
              </p>
              <h2 className="font-bold tracking-tight text-[#111827]">
                From counter to online store in 3 steps
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: '01',
                  title: 'Create Your Store',
                  desc: 'Pick your store slug, category theme template, UPI ID, and delivery fee rules in under a minute.',
                },
                {
                  step: '02',
                  title: 'Print & Place Your QR',
                  desc: 'Download your branded table or counter QR standee from QR Studio and share your link on WhatsApp.',
                },
                {
                  step: '03',
                  title: 'Receive Direct Orders',
                  desc: 'Orders hit your live Kanban board with sound alerts, 1-tap UPI UTR verification, and WhatsApp updates.',
                },
              ].map((s) => (
                <div key={s.step} className="saas-card rounded-2xl p-6 space-y-3">
                  <span className="inline-flex items-center justify-center rounded-full bg-[#FFF7ED] border border-[#FED7AA] px-3 py-1 font-mono text-xs font-bold text-[#FF6B00]">
                    Step {s.step}
                  </span>
                  <h3 className="text-lg font-bold text-[#111827]">{s.title}</h3>
                  <p className="text-sm text-[#4B5563] leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Dynamic Subscription Pricing Plans */}
        <section id="pricing" className="scroll-mt-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="text-center max-w-2xl mx-auto mb-9 space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00] mb-1">
                Transparent SaaS Pricing
              </p>
              <h2 className="font-bold tracking-tight text-[#111827]">
                Keep 100% of your sales. Zero commission.
              </h2>
              <p className="mt-2 text-sm text-[#4B5563]">
                Start with a 14-day free trial. Synced live with our plans catalog &amp; Razorpay
                checkout.
              </p>
            </div>

            {/* Monthly / Yearly Billing Toggle */}
            <div className="inline-flex items-center gap-3 pt-1">
              <div
                className="inline-flex items-center rounded-full bg-[#F3F4F6] border border-[#E5E7EB] p-1"
                role="group"
                aria-label="Choose billing period"
              >
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  aria-pressed={billingCycle === 'monthly'}
                  className={`rounded-full px-5 py-2 text-xs font-bold transition-all cursor-pointer ${
                    billingCycle === 'monthly'
                      ? 'bg-white text-[#111827] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  aria-pressed={billingCycle === 'yearly'}
                  className={`rounded-full px-5 py-2 text-xs font-bold transition-all inline-flex items-center gap-2 cursor-pointer ${
                    billingCycle === 'yearly'
                      ? 'bg-[#111827] text-white shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  <span>Yearly</span>
                  <span className="rounded-full bg-[#0C831F] text-white text-[10px] font-extrabold px-2 py-0.5 animate-pulse">
                    Save 20%
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {activePlans.map((plan, idx) => {
              const featured =
                plan.billingCycle === 'monthly' || (activePlans.length === 3 && idx === 1);
              const pricing = computePricingDisplay(plan, billingCycle);
              return (
                <article
                  key={plan.id}
                  className={`rounded-2xl p-6 flex flex-col justify-between gap-6 border transition-shadow ${
                    featured
                      ? 'bg-white border-[#FF6B00] ring-2 ring-[#FF6B00]/15 shadow-lg shadow-orange-500/10'
                      : 'saas-card hover:border-[#FED7AA]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-[#111827]">{plan.name}</h3>
                        <p className="text-xs text-[#6B7280] mt-0.5">{plan.description}</p>
                      </div>
                      {featured && (
                        <span className="rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#FF6B00] text-[10px] font-bold px-2.5 py-1 whitespace-nowrap">
                          Most Popular
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-3xl font-extrabold font-mono tabular-nums text-[#111827]">
                          {formatINR(pricing.displayPriceInr)}
                        </span>
                        <span className="text-xs font-semibold text-[#6B7280]">
                          {pricing.periodLabel}
                        </span>
                        {pricing.originalPriceInr && (
                          <span className="text-xs font-mono text-[#9CA3AF] line-through tabular-nums">
                            {formatINR(pricing.originalPriceInr)}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {pricing.isTrial ? (
                          <span className="inline-flex items-center rounded-full bg-[#FFF7ED] border border-[#FED7AA] px-2.5 py-0.5 text-[10px] font-bold text-[#9A3412]">
                            {pricing.durationDays}-Day Free Trial
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-[#F3F4F6] border border-[#E5E7EB] px-2.5 py-0.5 text-[10px] font-bold text-[#374151]">
                            Upgrade in Dashboard
                          </span>
                        )}
                        {pricing.savingsLabel && (
                          <span className="inline-flex items-center rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 text-[10px] font-bold text-[#065F46]">
                            {pricing.savingsLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6B7280]">{pricing.billingNote}</p>
                    </div>

                    <div className="text-[11px] font-semibold text-[#374151] bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <span>Up to {plan.maxProducts.toLocaleString('en-IN')} products</span>
                      <span className="text-[#0C831F]">Unlimited orders</span>
                    </div>

                    <ul className="space-y-2.5 pt-2 border-t border-[#F3F4F6] text-xs text-[#4B5563]">
                      {plan.features.length > 0 ? (
                        plan.features.map((f, i) => (
                          <li key={`${plan.id}-feat-${i}`} className="flex items-start gap-2">
                            <Check
                              className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{f}</span>
                          </li>
                        ))
                      ) : (
                        <>
                          <li className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                            <span>Up to {plan.maxProducts} catalog products</span>
                          </li>
                          <li className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                            <span>
                              {plan.customThemesAllowed
                                ? 'Custom theme & banner overrides'
                                : 'Ready-made category theme templates'}
                            </span>
                          </li>
                        </>
                      )}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      pricing.isTrial
                        ? handleLaunchStore({ planId: plan.id })
                        : handlePaidPlanClick(plan)
                    }
                    className={`w-full rounded-full py-3 text-sm font-bold cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 ${
                      pricing.isTrial || featured
                        ? pricing.isTrial
                          ? 'btn-brand-orange'
                          : 'bg-[#111827] text-white hover:bg-slate-800'
                        : 'bg-[#111827] text-white hover:bg-slate-800'
                    }`}
                  >
                    <span>
                      {pricing.isTrial
                        ? 'Get Started'
                        : currentUser?.role === 'owner'
                          ? 'Upgrade Plan'
                          : 'Choose Plan'}
                    </span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>

          <div className="mt-8 text-center">
            <p className="text-sm text-[#4B5563]">
              Already have a store?{' '}
              <button
                type="button"
                onClick={handleExistingOwnerUpgrade}
                className="font-bold text-[#FF6B00] hover:text-[#E65A00] underline underline-offset-4 cursor-pointer"
              >
                Log in to upgrade
              </button>
            </p>
          </div>
        </section>
      </main>

      {/* Dynamic Global Brand & Developer Credit Footer */}
      <footer className="bg-[#F9FAFB] border-t border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-5 space-y-2.5">
              <SnapOrderLogo size="sm" variant="full" />
              <p className="text-xs text-[#6B7280] max-w-sm leading-relaxed">
                {brandSettings.brandTagline || OFFICIAL_BRAND_TAGLINE}
              </p>
              {(brandSettings.socialLinks.instagram ||
                brandSettings.socialLinks.youtube ||
                brandSettings.socialLinks.whatsapp_channel ||
                brandSettings.socialLinks.linkedin) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {brandSettings.socialLinks.instagram && (
                    <a
                      href={brandSettings.socialLinks.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Instagram"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4B5563] hover:text-[#111827] hover:border-[#FF6B00]"
                    >
                      <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
                      Instagram
                    </a>
                  )}
                  {brandSettings.socialLinks.youtube && (
                    <a
                      href={brandSettings.socialLinks.youtube}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="YouTube"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4B5563] hover:text-[#111827] hover:border-[#FF6B00]"
                    >
                      <Youtube className="w-3.5 h-3.5" aria-hidden="true" />
                      YouTube
                    </a>
                  )}
                  {brandSettings.socialLinks.whatsapp_channel && (
                    <a
                      href={brandSettings.socialLinks.whatsapp_channel}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="WhatsApp Channel"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4B5563] hover:text-[#0C831F] hover:border-[#0C831F]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      WhatsApp
                    </a>
                  )}
                  {brandSettings.socialLinks.linkedin && (
                    <a
                      href={brandSettings.socialLinks.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="LinkedIn"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#4B5563] hover:text-[#111827] hover:border-[#FF6B00]"
                    >
                      <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
                      LinkedIn
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="md:col-span-4 space-y-1.5 text-xs text-[#6B7280]">
              <div className="font-bold text-[#111827] text-[11px] uppercase tracking-wider mb-1">
                Support &amp; Contact
              </div>
              {brandSettings.supportEmail && (
                <a
                  href={`mailto:${brandSettings.supportEmail}`}
                  className="flex items-center gap-2 hover:text-[#111827]"
                >
                  <Mail className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" aria-hidden="true" />
                  <span className="truncate">{brandSettings.supportEmail}</span>
                </a>
              )}
              <a
                href="mailto:duklo.app+partner@gmail.com"
                className="flex items-center gap-2 hover:text-[#111827]"
              >
                <Mail className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                <span className="truncate">Partners: duklo.app+partner@gmail.com</span>
              </a>
              <a
                href="mailto:duklo.app+billing@gmail.com"
                className="flex items-center gap-2 hover:text-[#111827]"
              >
                <Mail className="w-3.5 h-3.5 text-[#6B7280] shrink-0" aria-hidden="true" />
                <span className="truncate">Billing: duklo.app+billing@gmail.com</span>
              </a>
              {brandSettings.supportPhone && (
                <a
                  href={`tel:${brandSettings.supportPhone.replace(/\s+/g, '')}`}
                  className="flex items-center gap-2 hover:text-[#111827]"
                >
                  <Phone className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                  <span>{brandSettings.supportPhone}</span>
                </a>
              )}
              {brandSettings.supportWhatsapp && (
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                  <span>WhatsApp: {brandSettings.supportWhatsapp}</span>
                </div>
              )}
              {brandSettings.officeAddress && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" aria-hidden="true" />
                  <span>{brandSettings.officeAddress}</span>
                </div>
              )}
            </div>

            <div className="md:col-span-3 flex flex-wrap md:flex-col items-start gap-x-4 gap-y-2 text-xs text-[#6B7280]">
              <div className="font-bold text-[#111827] text-[11px] uppercase tracking-wider w-full">
                Legal &amp; Info
              </div>
              <button type="button" onClick={() => go({ view: 'privacy' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Privacy Policy
              </button>
              <button type="button" onClick={() => go({ view: 'terms' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Terms &amp; Conditions
              </button>
              <button type="button" onClick={() => go({ view: 'refund-policy' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Refund Policy
              </button>
              <button type="button" onClick={() => go({ view: 'contact' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Contact Us
              </button>
              <button type="button" onClick={() => go({ view: 'delete-data' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Delete Data
              </button>
              <button type="button" onClick={() => go({ view: 'unsubscribe' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Unsubscribe
              </button>
              <button type="button" onClick={() => go({ view: 'developer' })} className="hover:text-[#111827] font-medium cursor-pointer">
                Developer
              </button>
            </div>
          </div>

          <div className="pt-5 border-t border-[#E5E7EB] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
            <span>© 2026 {brandSettings.brandName} · Zero-commission QR commerce</span>
            <span className="font-semibold text-[#111827]">
              {brandSettings.developerCreditUrl ? (
                <a
                  href={brandSettings.developerCreditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                  style={{ color: brandSettings.primaryColor || '#FF6B00' }}
                >
                  {brandSettings.developerCreditText}
                </a>
              ) : (
                brandSettings.developerCreditText
              )}
            </span>
          </div>
        </div>
      </footer>

      {/* Interactive 1-Min Demo Preview Modal */}
      {demoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${brandSettings.brandName} 1-Minute Product Walkthrough`}
          onClick={() => setDemoModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`bg-white rounded-2xl border border-[#E5E7EB] shadow-2xl w-full p-5 sm:p-6 space-y-4 ${
              parsedDemoVideo.kind !== 'none' ? 'max-w-3xl' : 'max-w-lg'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#FF6B00]">
                  {parsedDemoVideo.kind !== 'none' ? 'Product Demo Video' : 'Quick Walkthrough'}
                </p>
                <h3 className="text-xl font-bold text-[#111827] mt-0.5">
                  {resolvedSite.demoVideo.title}
                </h3>
                {parsedDemoVideo.kind !== 'none' && resolvedSite.demoVideo.description && (
                  <p className="mt-1 text-xs sm:text-sm text-[#4B5563]">
                    {resolvedSite.demoVideo.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDemoModalOpen(false)}
                aria-label="Close demo preview"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {parsedDemoVideo.kind !== 'none' ? (
              <DemoVideoPlayer
                url={resolvedSite.demoVideo.url}
                title={resolvedSite.demoVideo.title}
                autoPlay
              />
            ) : (
              <ol className="space-y-3 text-sm text-[#4B5563]">
                <li className="flex gap-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <span className="font-mono text-xs font-bold text-[#FF6B00] shrink-0">01</span>
                  <span>
                    <strong className="text-[#111827]">Create Store:</strong> Pick a clean slug like{' '}
                    <span className="font-mono text-xs">/sharma-kirana</span>, choose a category
                    theme, and add your UPI ID.
                  </span>
                </li>
                <li className="flex gap-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <span className="font-mono text-xs font-bold text-[#0C831F] shrink-0">02</span>
                  <span>
                    <strong className="text-[#111827]">Customer Scans &amp; Pays:</strong> Zero login.
                    They add items, unlock free delivery, pay via dynamic UPI QR, and share UTR.
                  </span>
                </li>
                <li className="flex gap-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <span className="font-mono text-xs font-bold text-[#111827] shrink-0">03</span>
                  <span>
                    <strong className="text-[#111827]">Verify &amp; Deliver:</strong> Orders ring live
                    on your Kanban board. Verify UPI in 1 tap and send WhatsApp updates instantly.
                  </span>
                </li>
              </ol>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDemoModalOpen(false)}
                className="rounded-full border border-[#E5E7EB] px-4 py-2 text-xs font-semibold text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setDemoModalOpen(false);
                  handleLaunchStore();
                }}
                className="rounded-full btn-brand-orange px-5 py-2 text-xs font-bold cursor-pointer"
              >
                Launch Your Store →
              </button>
            </div>
          </div>
        </div>
      )}

      {loginFinderOpen && (
        <StoreLoginFinderModal
          shops={shops}
          selectedPlan={selectedUpgradePlan || undefined}
          onStartFreeTrial={() => handleLaunchStore({ planId: freeTrialPlan?.id })}
          onClose={() => {
            setLoginFinderOpen(false);
            setSelectedUpgradePlan(null);
          }}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};
