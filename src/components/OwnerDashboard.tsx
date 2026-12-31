import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SearchableSelect } from './SearchableSelect';
import { StoreAvatar } from './StoreAvatar';
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  ClipboardList,
  CreditCard,
  ExternalLink,
  Gift,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Package,
  QrCode,
  Settings,
  Star,
  Truck,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  DashboardTab,
  DeliverySettings,
  LoyaltyAccount,
  LoyaltySettings,
  OfferTemplate,
  Order,
  OrderStatus,
  PortalRoute,
  Product,
  ReferralRecord,
  ReferralSettings,
  Shop,
  StoreImprovementNotice,
  StoreReview,
  SubscriptionPayment,
  SubscriptionPlanRecord,
  SupportTicket,
  TableQrRecord,
} from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import { subscribeToShopOrders } from '../services/api';
import { playNewOrderChime } from '../utils/sound';
import {
  enqueueSoundboxAnnouncement,
  isSoundboxAudioUnlocked,
  resolveSoundboxPrefs,
  saveStoredSoundboxPrefs,
  subscribeSoundboxUnlock,
  type SoundboxLanguage,
  unlockSoundboxAudio,
} from '../utils/soundbox';
import {
  disableWakeLock,
  enableWakeLock,
  isPushSupported,
  isWakeLockActive,
  isWakeLockSupported,
  loadSoundboxActiveMode,
  registerPushNotifications,
  saveSoundboxActiveMode,
  subscribeWakeLockState,
  unregisterPushNotifications,
} from '../utils/soundboxAlerts';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { AppearanceControls } from './AppearanceControls';
import type { TranslationKey } from '../utils/i18n';
import { resolveEnableTableOrdering } from '../utils/tableOrdering';
import { isRestaurantShop } from '../utils/tableQr';
import { useToast } from './Toast';
import { filterActiveBanners, isSafeBannerLink } from '../utils/adminStoreAnalytics';
import { AnalyticsTab } from './dashboard/AnalyticsTab';
import { LiveTablesTab } from './dashboard/LiveTablesTab';
import { LoyaltyTab } from './dashboard/LoyaltyTab';
import { ReferAndEarnTab } from './dashboard/ReferAndEarnTab';
import { DEFAULT_REFERRAL_SETTINGS } from '../utils/referrals';
import {
  DeliveryRulesTab,
  OffersTab,
  QRGeneratorTab,
  StoreSettingsTab,
} from './dashboard/OperationsTabs';
import { OrdersBoardTab } from './dashboard/OrdersBoardTab';
import { ProductsTab } from './dashboard/ProductsTab';
import { StockAnalyticsTab } from './dashboard/StockAnalyticsTab';
import { ImprovementNoticeBanner, ReviewsTab } from './dashboard/ReviewsTab';
import { StaffManagementTab } from './dashboard/StaffManagementTab';
import { SubscriptionTab } from './dashboard/SubscriptionTab';
import { SupportFeedbackTab } from './dashboard/SupportFeedbackTab';
import { getOpenNoticesForStore } from '../utils/governance';
import { ForcePasswordChangeGate } from './ForcePasswordChangeGate';
import { SnapOrderLogo } from './SnapOrderLogo';
import { BrandFooterCredit } from './BrandFooterCredit';
import { PWAInstallButton } from './PWAControls';
import { RealtimeLiveBadge } from './RealtimeLiveBadge';
import { aggregateRealtimeStatus, type RealtimeStatus } from '../utils/realtime';

interface OwnerDashboardProps {
  shops: Shop[];
  activeShop: Shop;
  initialTab?: DashboardTab;
  upgradePlanId?: string;
  billing?: 'monthly' | 'yearly';
  products: Product[];
  orders: Order[];
  offers: OfferTemplate[];
  loyaltyAccounts: LoyaltyAccount[];
  subscriptionPlans: SubscriptionPlanRecord[];
  subscriptionPayments: SubscriptionPayment[];
  currentUser: AuthUser | null;
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
  onUpdateShop: (shop: Shop) => void;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onSyncProduct?: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onVerifyOrderPayment: (orderId: string) => void;
  onRejectOrderPayment?: (orderId: string, note?: string) => void;
  onCompleteSubscription: (
    shopId: string,
    plan: SubscriptionPlanRecord,
    payment: SubscriptionPayment
  ) => void;
  onIncomingOrder?: (order: Order) => void;
  onOrderUpdated?: (order: Order) => void;
  onOrderDeleted?: (orderId: string) => void;
  onSaveOffer: (offer: OfferTemplate) => void;
  onCompleteForcedPasswordChange?: (params: {
    shopId: string;
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ error?: string }>;
  supportTickets?: SupportTicket[];
  supportWhatsAppNumber?: string;
  onCreateSupportTicket?: (ticket: SupportTicket) => Promise<{
    ok: boolean;
    ticket?: SupportTicket;
    error?: string;
    mode?: 'supabase' | 'local';
  }>;
  reviews?: StoreReview[];
  improvementNotices?: StoreImprovementNotice[];
  onAcknowledgeNotice?: (noticeId: string) => void;
  referralSettings?: ReferralSettings;
  referrals?: ReferralRecord[];
  tableQrCodes?: TableQrRecord[];
  tableQrMigrationMissing?: boolean;
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
}

const NAV_ITEMS: { id: DashboardTab; label: string; labelKey: TranslationKey; Icon: React.ElementType; restaurantOnly?: boolean }[] = [
  { id: 'orders', label: 'Orders', labelKey: 'tab.orders', Icon: ClipboardList },
  { id: 'live_tables', label: 'Live Tables', labelKey: 'tab.liveTables', Icon: UtensilsCrossed, restaurantOnly: true },
  { id: 'analytics', label: 'Analytics', labelKey: 'tab.analytics', Icon: BarChart3 },
  { id: 'products', label: 'Catalog', labelKey: 'tab.catalog', Icon: Package },
  { id: 'stock', label: 'Stock & Analytics', labelKey: 'tab.stock', Icon: Boxes },
  { id: 'staff', label: 'Staff & Roles', labelKey: 'tab.staff', Icon: Users },
  { id: 'reviews', label: 'Ratings & Reviews', labelKey: 'tab.reviews', Icon: Star },
  { id: 'delivery', label: 'Delivery', labelKey: 'tab.delivery', Icon: Truck },
  { id: 'loyalty', label: 'Loyalty', labelKey: 'tab.loyalty', Icon: Gift },
  { id: 'referrals', label: 'Refer & Earn', labelKey: 'tab.referrals', Icon: Gift },
  { id: 'qr', label: 'QR Codes', labelKey: 'tab.qr', Icon: QrCode },
  { id: 'offers', label: 'Offers', labelKey: 'tab.offers', Icon: Megaphone },
  { id: 'subscription', label: 'Subscription', labelKey: 'tab.subscription', Icon: CreditCard },
  { id: 'settings', label: 'Settings', labelKey: 'tab.settings', Icon: Settings },
  { id: 'support', label: 'Support & Feedback', labelKey: 'tab.support', Icon: LifeBuoy },
];

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  shops,
  activeShop,
  initialTab = 'orders',
  upgradePlanId,
  billing,
  products,
  orders,
  offers,
  loyaltyAccounts,
  subscriptionPlans,
  subscriptionPayments,
  currentUser,
  onSignOut,
  onNavigate,
  onUpdateShop,
  onAddProduct,
  onUpdateProduct,
  onSyncProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onVerifyOrderPayment,
  onRejectOrderPayment,
  onCompleteSubscription,
  onIncomingOrder,
  onOrderUpdated,
  onOrderDeleted,
  onSaveOffer,
  onCompleteForcedPasswordChange,
  supportTickets = [],
  supportWhatsAppNumber,
  onCreateSupportTicket,
  reviews = [],
  improvementNotices = [],
  onAcknowledgeNotice,
  referralSettings = DEFAULT_REFERRAL_SETTINGS,
  referrals = [],
  tableQrCodes = [],
  tableQrMigrationMissing = false,
  onTableQrCodesChange,
}) => {
  const { settings: brandSettings, realtimeStatus: brandLiveStatus } = usePlatformSettings();
  const [ordersLiveStatus, setOrdersLiveStatus] = useState<RealtimeStatus>(() =>
    isSupabaseConfigured ? 'connecting' : 'offline'
  );
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [soundboxUnlocked, setSoundboxUnlocked] = useState(() => isSoundboxAudioUnlocked());
  const [soundboxActiveMode, setSoundboxActiveMode] = useState(() =>
    loadSoundboxActiveMode(activeShop.id)
  );
  const [soundboxModeBusy, setSoundboxModeBusy] = useState(false);
  const [wakeLockOn, setWakeLockOn] = useState(() => isWakeLockActive());
  const announcedOrdersRef = useRef<Set<string>>(new Set());
  const ordersSnapshotRef = useRef<Order[]>(orders);
  ordersSnapshotRef.current = orders;
  const { showToast } = useToast();
  const { t } = useAppPreferences();
  const newOrderCount = orders.filter((o) => o.status === 'new').length;
  const isRestaurant = isRestaurantShop(activeShop);
  const unassignedOccupiedTableCount = useMemo(
    () =>
      isRestaurant
        ? tableQrCodes.filter(
            (t) =>
              t.storeId === activeShop.id &&
              t.currentStatus === 'occupied' &&
              !t.assignedWaiterId
          ).length
        : 0,
    [isRestaurant, tableQrCodes, activeShop.id]
  );
  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.restaurantOnly || isRestaurant),
    [isRestaurant]
  );
  const isAdmin = currentUser?.role === 'admin';
  const mustChangePassword =
    Boolean(currentUser) &&
    currentUser!.role === 'owner' &&
    (currentUser!.mustChangePassword === true || activeShop.mustChangePassword === true);

  const soundboxPrefs = resolveSoundboxPrefs(activeShop);
  const soundboxPrefsRef = useRef(soundboxPrefs);
  soundboxPrefsRef.current = soundboxPrefs;
  const shopNameRef = useRef(activeShop.name);
  shopNameRef.current = activeShop.name;
  const brandNameRef = useRef(brandSettings.brandName);
  brandNameRef.current = brandSettings.brandName;

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Subscribe to browser autoplay unlock state and unlock on owner's first tap/key
  useEffect(() => {
    const unsub = subscribeSoundboxUnlock(setSoundboxUnlocked);
    const handleFirstGesture = () => {
      if (!isSoundboxAudioUnlocked()) {
        void unlockSoundboxAudio();
      }
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true, once: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true, once: true });
    return () => {
      unsub();
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  // Sync Wake Lock state & restore active mode per store
  useEffect(() => {
    const unsubWake = subscribeWakeLockState(setWakeLockOn);
    const savedActive = loadSoundboxActiveMode(activeShop.id);
    setSoundboxActiveMode(savedActive);
    if (savedActive && isWakeLockSupported()) {
      void enableWakeLock();
    }
    return () => {
      unsubWake();
      void disableWakeLock();
    };
  }, [activeShop.id]);

  const handleToggleSoundboxActiveMode = useCallback(async () => {
    setSoundboxModeBusy(true);
    try {
      if (soundboxActiveMode) {
        await disableWakeLock();
        await unregisterPushNotifications(activeShop.id);
        saveSoundboxActiveMode(activeShop.id, false);
        setSoundboxActiveMode(false);
        showToast({
          title: 'Soundbox Active Mode OFF',
          description: 'Screen Wake Lock and background push alerts disabled on this device.',
          variant: 'info',
        });
        return;
      }

      await unlockSoundboxAudio();
      const wakeRes = await enableWakeLock();
      const pushRes = await registerPushNotifications(undefined, activeShop.id);

      const enabledAny = wakeRes.ok || pushRes.ok || isWakeLockSupported() || isPushSupported();
      saveSoundboxActiveMode(activeShop.id, enabledAny);
      setSoundboxActiveMode(enabledAny);

      const notes: string[] = [];
      notes.push(wakeRes.ok ? 'Screen stays awake' : wakeRes.message || 'Wake Lock unavailable');
      notes.push(pushRes.ok ? 'Push alerts ON' : pushRes.message || 'Push unavailable');

      showToast({
        title: pushRes.ok && wakeRes.ok ? 'Soundbox Active Mode ON' : 'Soundbox Mode Active (Partial)',
        description: notes.join(' · '),
        variant: pushRes.ok || wakeRes.ok ? 'success' : 'info',
        durationMs: 6500,
      });
    } finally {
      setSoundboxModeBusy(false);
    }
  }, [activeShop.id, soundboxActiveMode, showToast]);

  const announceOrderIfUpiPending = useCallback((order: Order) => {
    if (order.paymentMethod !== 'upi') return;
    if (order.paymentStatus && order.paymentStatus !== 'pending_verification') return;
    const dedupeKey = `${order.id}:${order.utrNumber || 'noutr'}`;
    if (announcedOrdersRef.current.has(dedupeKey)) return;
    announcedOrdersRef.current.add(dedupeKey);

    const prefs = soundboxPrefsRef.current;
    if (!prefs.enabled) return;
    enqueueSoundboxAnnouncement({
      id: dedupeKey,
      amount: order.totalAmount,
      storeName: shopNameRef.current,
      appName: brandNameRef.current,
      language: prefs.language,
    });
  }, []);

  const handleToggleSoundbox = useCallback(
    (enabled: boolean) => {
      saveStoredSoundboxPrefs(activeShop.id, {
        enabled,
        language: soundboxPrefs.language,
      });
      if (enabled) {
        void unlockSoundboxAudio();
      }
      onUpdateShop({ ...activeShop, soundboxEnabled: enabled });
    },
    [activeShop, onUpdateShop, soundboxPrefs.language]
  );

  const handleChangeSoundboxLanguage = useCallback(
    (language: SoundboxLanguage) => {
      saveStoredSoundboxPrefs(activeShop.id, {
        enabled: soundboxPrefs.enabled,
        language,
      });
      onUpdateShop({ ...activeShop, soundboxLanguage: language });
    },
    [activeShop, onUpdateShop, soundboxPrefs.enabled]
  );

  const handleTestSoundbox = useCallback(async () => {
    await unlockSoundboxAudio();
    enqueueSoundboxAnnouncement({
      id: `test-${Date.now()}`,
      amount: 100,
      storeName: activeShop.name,
      appName: brandSettings.brandName,
      language: soundboxPrefs.language,
      isTest: true,
    });
  }, [activeShop.name, brandSettings.brandName, soundboxPrefs.language]);

  // Supabase Realtime subscription for instant incoming orders, updates, deletes & Soundbox alerts
  useEffect(() => {
    if (!isSupabaseConfigured || !activeShop.id || mustChangePassword) return;
    const unsubscribe = subscribeToShopOrders(
      activeShop.id,
      (incoming) => {
        onIncomingOrder?.(incoming);
        if (incoming.paymentMethod === 'upi' && soundboxPrefsRef.current.enabled) {
          announceOrderIfUpiPending(incoming);
        } else {
          playNewOrderChime();
        }
        showToast({
          title:
            incoming.paymentMethod === 'upi'
              ? 'New UPI Order — Verify UTR!'
              : 'New Order Received!',
          description: `${incoming.orderCode} · ${incoming.customerName} (₹${Math.round(incoming.totalAmount)})${incoming.utrNumber ? ` · UTR ${incoming.utrNumber}` : ''}`,
          variant: 'order',
          durationMs: 7500,
        });
      },
      (updated) => {
        const previous = ordersSnapshotRef.current.find((o) => o.id === updated.id);
        onOrderUpdated?.(updated);
        if (updated.paymentMethod === 'upi' && updated.utrNumber) {
          if (previous && previous.utrNumber !== updated.utrNumber) {
            showToast({
              title: 'Customer Re-submitted UTR!',
              description: `${updated.orderCode} · ${updated.customerName} · UTR ${updated.utrNumber}`,
              variant: 'order',
              durationMs: 6500,
            });
          }
          announceOrderIfUpiPending(updated);
        }
        if (previous && previous.status !== 'cancelled' && updated.status === 'cancelled') {
          showToast({
            title: 'Order Cancelled',
            description: `${updated.orderCode} · ${updated.customerName} was cancelled.`,
            variant: 'warning',
            durationMs: 5500,
          });
        }
      },
      (deletedId) => {
        onOrderDeleted?.(deletedId);
      },
      (status) => {
        setOrdersLiveStatus(status);
      }
    );
    return unsubscribe;
  }, [
    activeShop.id,
    mustChangePassword,
    announceOrderIfUpiPending,
    onIncomingOrder,
    onOrderUpdated,
    onOrderDeleted,
    showToast,
  ]);

  const combinedLiveStatus = useMemo(
    () => aggregateRealtimeStatus([ordersLiveStatus, brandLiveStatus]),
    [ordersLiveStatus, brandLiveStatus]
  );

  const handleSaveDelivery = (deliverySettings: DeliverySettings) => {
    onUpdateShop({ ...activeShop, deliverySettings });
  };

  const handleSaveLoyalty = (loyaltySettings: LoyaltySettings) => {
    onUpdateShop({ ...activeShop, loyaltySettings });
  };

  const selectTab = (id: DashboardTab) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
    onNavigate({ view: 'dashboard', shopSlug: activeShop.slug, tab: id });
  };

  if (mustChangePassword && currentUser) {
    return (
      <ForcePasswordChangeGate
        shop={activeShop}
        currentUser={currentUser}
        onChangePassword={async ({ currentPassword, newPassword }) => {
          if (!onCompleteForcedPasswordChange) {
            return { error: 'Password update handler is unavailable.' };
          }
          return onCompleteForcedPasswordChange({
            shopId: activeShop.id,
            currentPassword,
            newPassword,
          });
        }}
        onSignOut={onSignOut}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827] flex flex-col">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open dashboard menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t('nav.home')}</span>
            </button>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            {!isAdmin ? (
              <div className="flex items-center gap-2 min-w-0">
                <StoreAvatar
                  shop={activeShop}
                  sizeClass="w-7 h-7"
                  roundedClass="rounded-lg"
                  textClass="text-xs"
                />
                <span className="text-xs sm:text-sm font-bold text-[#111827] font-display truncate max-w-[160px] sm:max-w-[260px]">
                  {activeShop.name}
                </span>
              </div>
            ) : (
              <>
              <SearchableSelect
                id="owner-shop-switch"
                ariaLabel="Switch active store"
                options={shops.map((s) => ({
                  value: s.slug,
                  label: s.name,
                  subtitle: `${s.businessType} · /${s.slug}`,
                  keywords: [s.phoneWhatsApp || '', s.city || '', s.id],
                }))}
                value={activeShop.slug}
                onChange={(nextSlug) =>
                  onNavigate({ view: 'dashboard', shopSlug: nextSlug, tab: activeTab })
                }
                placeholder="Switch store..."
                searchPlaceholder="Search store..."
                emptyText="No stores found"
                className="min-w-[112px] sm:min-w-[230px] max-w-[165px] sm:max-w-none"
              />
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact />
            <RealtimeLiveBadge status={combinedLiveStatus} />
            <button
              type="button"
              onClick={() => void handleToggleSoundboxActiveMode()}
              disabled={soundboxModeBusy}
              title={
                soundboxActiveMode
                  ? `Soundbox Active Mode ON${wakeLockOn ? ' (Screen Awake)' : ''} — Click to turn OFF`
                  : 'Keep screen awake & enable background Web Push alerts for new orders'
              }
              className={`inline-flex items-center gap-1 rounded-full border px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                soundboxActiveMode
                  ? 'bg-[#ECFDF5] border-[#0C831F]/40 text-[#065F46] hover:bg-emerald-100'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {soundboxActiveMode ? (
                <Volume2 className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden xl:inline">{t('owner.soundboxMode')}</span>
              <span className="hidden sm:inline xl:hidden">{t('owner.soundboxShort')}</span>
              <span className={soundboxActiveMode ? 'text-[#0C831F]' : 'text-slate-500'}>
                {soundboxActiveMode ? 'ON' : 'OFF'}
              </span>
            </button>
            <span className="hidden xl:inline-flex">
              <PWAInstallButton />
            </span>
            <button
              type="button"
              onClick={() => onUpdateShop({ ...activeShop, isOpen: !activeShop.isOpen })}
              title="Toggle store open or closed status"
              className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                activeShop.isOpen
                  ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46] hover:bg-emerald-100'
                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${activeShop.isOpen ? 'bg-[#0C831F]' : 'bg-slate-400'}`}
                aria-hidden="true"
              />
              {activeShop.isOpen ? t('nav.open') : t('nav.closed')}
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  view: 'storefront',
                  shopSlug: activeShop.slug,
                  tableNumber: resolveEnableTableOrdering(activeShop) ? '1' : undefined,
                })
              }
              className="inline-flex items-center gap-1 rounded-full px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: activeShop.themeColor }}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.viewLiveStore')}</span>
              <span className="sm:hidden">{t('nav.store')}</span>
            </button>
            {currentUser && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label={t('nav.logout')}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.logout')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Hamburger Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-black/50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation menu"
        >
          <div className="w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
            <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
              <SnapOrderLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close dashboard menu"
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNavItems.map(({ id, labelKey, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTab(id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold cursor-pointer ${
                      active
                        ? 'bg-[#FFF7ED] text-[#CC5500] border border-[#FED7AA]'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {t(labelKey)}
                    </span>
                    {id === 'orders' && newOrderCount > 0 && (
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FF6B00] text-white">
                        {newOrderCount}
                      </span>
                    )}
                    {id === 'live_tables' && unassignedOccupiedTableCount > 0 && (
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white animate-pulse">
                        {unassignedOccupiedTableCount}
                      </span>
                    )}
                  </button>
                );
              })}
              <div className="my-3 border-t border-slate-200" />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'landing' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Back to Home
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'developer' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Developer Details
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'privacy' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'terms' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
            </nav>
            <div className="p-3 border-t border-slate-200">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out ({currentUser.name.split(' ')[0]})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate({ view: 'auth', mode: 'login', redirectTo: 'dashboard' });
                  }}
                  className="w-full rounded-full btn-brand-orange px-3 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <div className="max-w-[1440px] w-full mx-auto flex-1 flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden lg:flex lg:flex-col w-60 shrink-0 bg-white border-r border-[#E5E7EB] p-4 justify-between">
          <div className="space-y-4 sticky top-20">
            <div className="px-2 pb-3 border-b border-slate-100">
              <SnapOrderLogo size="sm" />
              <div className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Owner Console
              </div>
            </div>
            <nav className="space-y-1" aria-label="Owner Dashboard Sections">
              {visibleNavItems.map(({ id, labelKey, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTab(id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FFF7ED] text-[#CC5500] border border-[#FED7AA]'
                        : 'text-[#4B5563] hover:text-[#111827] hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {t(labelKey)}
                    </span>
                    {id === 'orders' && newOrderCount > 0 && (
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                          active ? 'bg-[#FF6B00] text-white' : 'bg-[#FFF7ED] text-[#CC5500]'
                        }`}
                      >
                        {newOrderCount}
                      </span>
                    )}
                    {id === 'live_tables' && unassignedOccupiedTableCount > 0 && (
                      <span className="font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-red-600 text-white animate-pulse">
                        {unassignedOccupiedTableCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 mt-6 border-t border-slate-200 space-y-2 text-xs">
            {currentUser ? (
              <div className="space-y-2">
                <div className="px-2">
                  <div className="font-semibold text-slate-900 truncate">{currentUser.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'auth', mode: 'login', redirectTo: 'dashboard' })}
                className="w-full rounded-xl border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Sign In
              </button>
            )}
            <div className="flex flex-wrap gap-2 px-2 pt-1 text-[11px] text-slate-400">
              <button type="button" onClick={() => onNavigate({ view: 'privacy' })} className="hover:text-[#FF6B00] cursor-pointer">Privacy</button>
              <span>·</span>
              <button type="button" onClick={() => onNavigate({ view: 'terms' })} className="hover:text-[#FF6B00] cursor-pointer">Terms</button>
              <span>·</span>
              <button type="button" onClick={() => onNavigate({ view: 'contact' })} className="hover:text-[#FF6B00] cursor-pointer">Support</button>
            </div>
            <BrandFooterCredit className="text-left px-2 pt-1 text-[10px]" />
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          {filterActiveBanners(activeShop.themeConfig?.promoBanners).length > 0 && (
            <div className="mb-4 space-y-2">
              {filterActiveBanners(activeShop.themeConfig?.promoBanners).map((banner) => (
                <div
                  key={banner.id}
                  className="rounded-xl border border-[#FED7AA] bg-[#FFF5EB] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#9A3412]">{banner.headline}</span>
                    {banner.subtext && (
                      <span className="text-[#C2410C] ml-1.5">{banner.subtext}</span>
                    )}
                  </div>
                  {banner.ctaText && banner.ctaLink && isSafeBannerLink(banner.ctaLink) && (
                    <a
                      href={banner.ctaLink}
                      target={banner.ctaLink.startsWith('http') ? '_blank' : undefined}
                      rel="noopener noreferrer"
                      className="font-bold text-[#FF6B00] underline shrink-0"
                    >
                      {banner.ctaText}
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
          <ImprovementNoticeBanner
            notices={getOpenNoticesForStore(improvementNotices, activeShop.id)}
            onAcknowledge={(noticeId) => onAcknowledgeNotice?.(noticeId)}
          />
          {activeTab === 'orders' && (
            <OrdersBoardTab
              shop={activeShop}
              orders={orders}
              realtimeActive={isSupabaseConfigured}
              onUpdateOrderStatus={onUpdateOrderStatus}
              onVerifyOrderPayment={onVerifyOrderPayment}
              onRejectOrderPayment={onRejectOrderPayment}
              onUpdateShop={onUpdateShop}
              soundboxEnabled={soundboxPrefs.enabled}
              soundboxLanguage={soundboxPrefs.language}
              soundboxUnlocked={soundboxUnlocked}
              onToggleSoundbox={handleToggleSoundbox}
              onChangeSoundboxLanguage={handleChangeSoundboxLanguage}
              onTestSoundbox={handleTestSoundbox}
            />
          )}
          {activeTab === 'live_tables' && isRestaurant && (
            <LiveTablesTab
              shop={activeShop}
              orders={orders}
              tableQrCodes={tableQrCodes}
              onTableQrCodesChange={onTableQrCodesChange}
              onGoToStaff={() => selectTab('staff')}
            />
          )}
          {activeTab === 'analytics' && <AnalyticsTab shop={activeShop} orders={orders} />}
          {activeTab === 'products' && (
            <ProductsTab
              shop={activeShop}
              products={products}
              onAddProduct={onAddProduct}
              onUpdateProduct={onUpdateProduct}
              onSyncProduct={onSyncProduct}
              onDeleteProduct={onDeleteProduct}
            />
          )}
          {activeTab === 'stock' && (
            <StockAnalyticsTab
              shop={activeShop}
              products={products}
              onUpdateProduct={onUpdateProduct}
              onSyncProduct={onSyncProduct}
            />
          )}
          {activeTab === 'staff' && (
            <StaffManagementTab
              shop={activeShop}
              plans={subscriptionPlans}
              tableQrCodes={tableQrCodes}
              onGoToSubscription={() => selectTab('subscription')}
              onNavigate={onNavigate}
            />
          )}
          {activeTab === 'reviews' && (
            <ReviewsTab
              shopName={activeShop.name}
              reviews={reviews}
              notices={improvementNotices}
              onAcknowledgeNotice={(noticeId) => onAcknowledgeNotice?.(noticeId)}
            />
          )}
          {activeTab === 'delivery' && (
            <DeliveryRulesTab shop={activeShop} onSaveDelivery={handleSaveDelivery} />
          )}
          {activeTab === 'loyalty' && (
            <LoyaltyTab
              shop={activeShop}
              loyaltyAccounts={loyaltyAccounts}
              onSaveLoyalty={handleSaveLoyalty}
            />
          )}
          {activeTab === 'referrals' && (
            <ReferAndEarnTab
              shop={activeShop}
              shops={shops}
              settings={referralSettings}
              referrals={referrals}
            />
          )}
          {activeTab === 'qr' && (
            <QRGeneratorTab
              shop={activeShop}
              onUpdateShop={onUpdateShop}
              tableQrCodes={tableQrCodes}
              tableQrMigrationMissing={tableQrMigrationMissing}
              onTableQrCodesChange={onTableQrCodesChange}
              actorUserId={currentUser?.id}
            />
          )}
          {activeTab === 'offers' && (
            <OffersTab
              shop={activeShop}
              offers={offers}
              orders={orders}
              products={products}
              onSaveOffer={onSaveOffer}
            />
          )}
          {activeTab === 'subscription' && (
            <SubscriptionTab
              shop={activeShop}
              plans={subscriptionPlans}
              payments={subscriptionPayments}
              highlightedPlanId={upgradePlanId}
              initialBillingCycle={billing}
              onCompleteSubscription={onCompleteSubscription}
            />
          )}
          {activeTab === 'settings' && (
            <StoreSettingsTab
              shop={activeShop}
              onUpdateShop={onUpdateShop}
              currentUser={currentUser}
            />
          )}
          {activeTab === 'support' && (
            <SupportFeedbackTab
              shop={activeShop}
              currentUser={currentUser}
              tickets={supportTickets}
              supportWhatsAppNumber={supportWhatsAppNumber}
              onCreateTicket={
                onCreateSupportTicket ||
                (async () => ({ ok: false, error: 'Support service unavailable.' }))
              }
            />
          )}
        </main>
      </div>

      {activeTab !== 'support' && (
        <button
          type="button"
          onClick={() => selectTab('support')}
          aria-label="Open Support & Feedback"
          title="Support & Feedback"
          className="no-print fixed bottom-5 right-5 z-20 inline-flex items-center gap-2 rounded-full bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-3 shadow-lg shadow-orange-500/25 text-xs font-bold transition-transform hover:scale-105 cursor-pointer"
        >
          <LifeBuoy className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Help &amp; Support</span>
        </button>
      )}
    </div>
  );
};
