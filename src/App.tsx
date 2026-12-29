import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  CustomerStorefront,
  type SplitOrderSubmitInput,
} from './components/CustomerStorefront';
import { LandingPage } from './components/LandingPage';
import { DashboardSkeleton, StorefrontSkeleton } from './components/LoadingSkeleton';
import { OfflineIndicator } from './components/PWAControls';
import { SnapOrderLogo } from './components/SnapOrderLogo';
import { ToastProvider, useToast } from './components/Toast';
import {
  getPlatformSettingsSnapshot,
  usePlatformSettings,
} from './contexts/PlatformSettingsContext';
import type {
  CompleteOnboardingPayload,
  CompleteOnboardingResult,
} from './components/GetStartedPage';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AdminLoginGate = lazy(() =>
  import('./components/admin/AdminLoginGate').then((m) => ({ default: m.AdminLoginGate }))
);
const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const CustomerOrdersPage = lazy(() =>
  import('./components/CustomerOrdersPage').then((m) => ({ default: m.CustomerOrdersPage }))
);
const ChefDashboard = lazy(() =>
  import('./components/ChefDashboard').then((m) => ({ default: m.ChefDashboard }))
);
const WaiterDashboard = lazy(() =>
  import('./components/WaiterDashboard').then((m) => ({ default: m.WaiterDashboard }))
);
const StaffLoginPage = lazy(() =>
  import('./components/StaffLoginPage').then((m) => ({ default: m.StaffLoginPage }))
);
const DeleteDataPage = lazy(() =>
  import('./components/DeleteDataPage').then((m) => ({ default: m.DeleteDataPage }))
);
const GetStartedPage = lazy(() =>
  import('./components/GetStartedPage').then((m) => ({ default: m.GetStartedPage }))
);
const LegalAndDeveloperPage = lazy(() =>
  import('./components/LegalPages').then((m) => ({ default: m.LegalAndDeveloperPage }))
);
const OwnerDashboard = lazy(() =>
  import('./components/OwnerDashboard').then((m) => ({ default: m.OwnerDashboard }))
);
const ShopOwnerLogin = lazy(() =>
  import('./components/ShopOwnerLogin').then((m) => ({ default: m.ShopOwnerLogin }))
);
const UnsubscribePage = lazy(() =>
  import('./components/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage }))
);
const SalesAgentPortal = lazy(() =>
  import('./components/SalesAgentPortal').then((m) => ({ default: m.SalesAgentPortal }))
);
const QrRedirectPage = lazy(() =>
  import('./components/QrRedirectPage').then((m) => ({ default: m.QrRedirectPage }))
);
import { SEED_DATABASE } from './data/seedData';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  clearShopMustChangePasswordInSupabase,
  computeSafeOrderTotals,
  createCampaignInSupabase,
  createProductInSupabase,
  createShopInSupabase,
  deleteCampaignInSupabase,
  deleteProductInSupabase,
  deleteShopInSupabase,
  fetchAdminSnapshot,
  fetchOwnerShopData,
  fetchPublicDirectory,
  fetchSiteSettingsFromSupabase,
  fetchStorefrontBySlug,
  fetchSubscriptionPaymentsFromSupabase,
  fetchSubscriptionPlansFromSupabase,
  mapProductRow,
  mapShopRow,
  placeOrderInSupabase,
  recordSubscriptionPaymentInSupabase,
  saveOfferInSupabase,
  saveSiteSettingsInSupabase,
  submitOrderUtrInSupabase,
  updateCampaignInSupabase,
  updateOrderPaymentStatusInSupabase,
  updateOrderStatusInSupabase,
  updateProductInSupabase,
  updateShopProfileInSupabase,
  upsertSubscriptionPlanInSupabase,
} from './services/api';
import { deductOrRestoreOrderStock } from './services/stockService';
import {
  assignShopOwnerByEmail,
  fetchSupabasePortalUsers,
  getCurrentSupabaseUser,
  hydrateSupabaseAuthUser,
  provisionOwnerAccountAsAdmin,
  signOutFromSupabase,
  subscribeToSupabaseAuth,
  updateSupabasePasswordWithGateClear,
} from './services/authService';
import type {
  AdminTab,
  AuthMode,
  AuthUser,
  Campaign,
  CartItem,
  DashboardTab,
  FulfillmentType,
  OfferTemplate,
  Order,
  OrderPaymentStatus,
  OrderStatus,
  PaymentMethod,
  PortalRoute,
  Product,
  Shop,
  SiteSettings,
  SnapOrderDatabase,
  StoreEmailAuditLog,
  StoreStaff,
  SubscriptionPayment,
  SubscriptionPlanRecord,
  SupportTicket,
  SupportTicketStatus,
} from './types';
import {
  sendOnboardingWelcomeEmail,
  renderStoreEmailUpdatedPreviews,
  sendStoreEmailUpdatedNotifications,
} from './services/emailService';
import { buildShopOnboardingEmail } from './utils/emailTemplates';
import {
  createSupportTicketInSupabase,
  fetchStoreEmailAuditLogsFromSupabase,
  fetchSupportTicketsFromSupabase,
  invokeAdminUpdateStoreEmail,
  loadLocalEmailAuditLogs,
  loadLocalSupportTickets,
  updateSupportTicketInSupabase,
} from './services/supportService';
import {
  createImprovementNotice,
  deleteStoreReview,
  fetchImprovementNotices,
  fetchSalesAgents,
  fetchStoreReviews,
  invokeAdminCreateStore,
  invokeCreateReseller,
  invokeResendResellerEmail,
  mapAgentRow,
  removeSalesAgentLocal,
  submitStoreReview,
  updateImprovementNoticeStatus,
  updateSalesAgent,
} from './services/governanceService';
import { invokeAdminPermanentDelete } from './services/adminDeleteService';
import {
  adminUpdateReferralStatus,
  fetchReferrals,
  fetchReferralSettings,
  mapReferralRow,
  mapSettingsRow,
  markReferralEligibleOnPaid,
  recordReferralSignup,
  saveReferralSettings,
} from './services/referralService';
import { DEFAULT_REFERRAL_SETTINGS, generateStoreReferralCode, normalizeReferralCode } from './utils/referrals';
import { fetchQrCodes, mapQrRow } from './services/qrCodeService';
import { fetchTableQrCodes, mapTableQrRow } from './services/tableQrService';
import { autoAssignWaiterOnTableOrder } from './services/staffService';
import { useRealtimeTable } from './hooks/useRealtimeTable';
import { aggregateRealtimeStatus, mergeRealtimeRecord } from './utils/realtime';
import { triggerNewOrderPushAlert } from './services/pushService';
import { generateTempPassword } from './utils/adminOnboarding';
import { isStoreBanned, isStorePendingApproval, isStoreRejected } from './utils/governance';
import {
  cachePortalRoleHint,
  clearCachedPortalRoleState,
  evaluatePortalRouteGuard,
  resolveDashboardRouteForRole,
  shouldAutoRedirectOnStartup,
} from './utils/pwaAuth';
import { DukloStartupSplash } from './components/DukloStartupSplash';
import type {
  NoticePriority,
  QrCodeRecord,
  ReferralRecord,
  ReferralRewardType,
  ReferralSettings,
  ReferralStatus,
  SalesAgent,
  StoreImprovementNotice,
  StoreReview,
  TableQrRecord,
} from './types';
import {
  hashPassword,
  loadSessionUser,
  loadUsers,
  resetUsers,
  saveSessionUser,
  saveUsers,
  updateUserPasswordAndClearGate,
  upsertShopOwnerUser,
} from './utils/auth';
import { parseAuthCallbackState } from './utils/authRedirect';
import { ADMIN_PATH, generateOrderCode, normalizePhone } from './utils/commerce';
import {
  clearCustomerLocation,
  getShopDistanceKm,
  loadCustomerLocation,
  saveCustomerLocation,
  type CustomerLocation,
} from './utils/geo';
import { resolveSiteSettings } from './utils/siteSettings';
import {
  computeNextQueuePosition,
  estimateWaitMinutes,
  generateIdempotencyKey,
  getIstQueueDate,
} from './utils/orderQueue';
import {
  buildSubOrderCode,
  generateGroupOrderId,
  groupCartByStore,
  loadSharedCart,
  saveLastCustomerPhone,
  saveSharedCart,
} from './utils/splitOrders';
import { loadDatabase, resetDatabase, saveDatabase } from './utils/storage';
import { loadStaffSession } from './utils/staffLogic';

function parseCurrentRoute(): PortalRoute {
  // Clean up any legacy hash links gracefully (e.g. #/s/sharma-kirana -> /s/sharma-kirana)
  const rawHash = window.location.hash.replace(/^#/, '');
  const useHash = rawHash.startsWith('/');
  const combined = useHash
    ? rawHash
    : `${window.location.pathname}${window.location.search}`;
  const [pathPartRaw, queryPart] = combined.split('?');
  const path = (pathPartRaw || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(queryPart || window.location.search || '');
  const tableNumber = params.get('table') || undefined;

  if (path === '/') return { view: 'landing' };

  if (path === '/get-started') {
    const planId = params.get('plan') || undefined;
    const rawBilling = params.get('billing');
    const billing: 'monthly' | 'yearly' | undefined =
      rawBilling === 'yearly' ? 'yearly' : rawBilling === 'monthly' ? 'monthly' : undefined;
    const themeId = params.get('theme') || undefined;
    const rawRef = params.get('ref');
    const referralCode = rawRef ? normalizeReferralCode(rawRef) || undefined : undefined;
    return { view: 'get_started', planId, billing, themeId, referralCode };
  }

  if (path === '/auth') {
    const rawMode = params.get('mode');
    const mode: AuthMode =
      rawMode === 'forgot' || rawMode === 'reset' ? rawMode : 'login';
    const redirectTo = (params.get('redirect') as 'admin' | 'dashboard') || undefined;
    return { view: 'auth', mode, redirectTo };
  }
  if (path === '/developer') return { view: 'developer' };
  if (path === '/privacy') return { view: 'privacy' };
  if (path === '/terms') return { view: 'terms' };
  if (path === '/refund-policy') return { view: 'refund-policy' };
  if (path === '/contact') return { view: 'contact' };
  if (path === '/unsubscribe') return { view: 'unsubscribe' };
  if (path === '/delete-data') return { view: 'delete-data' };
  if (path === '/orders') {
    return {
      view: 'customer_orders',
      groupOrderId: params.get('group') || undefined,
      phone: params.get('phone') || undefined,
    };
  }
  // Explicitly hide & block default /admin paths with a normal 404 view
  if (path === '/admin' || path === '/admin/login' || path.startsWith('/admin/')) {
    return { view: 'not_found', path };
  }

  if (path === '/sales' || path === '/sales-portal') {
    return { view: 'sales_portal' };
  }

  // Secret configured admin route (default /mai-hi-hun)
  if (path === `/${ADMIN_PATH}` || path === `/${ADMIN_PATH}/login`) {
    const rawTab = params.get('tab');
    const validTabs: AdminTab[] = [
      'overview',
      'approvals',
      'stores',
      'sales_agents',
      'qr_inventory',
      'referrals',
      'quality',
      'themes',
      'billing',
      'campaigns',
      'support',
      'setup_guide',
      'settings',
      'accounts',
    ];
    const tab = validTabs.includes(rawTab as AdminTab) ? (rawTab as AdminTab) : 'overview';
    return { view: 'admin', tab };
  }

  if (path === '/dashboard/referrals') {
    return { view: 'dashboard', tab: 'referrals' };
  }

  if (path === '/dashboard') {
    const shopSlug = params.get('shop') || 'sharma-kirana';
    const tab = (params.get('tab') as DashboardTab) || 'orders';
    return { view: 'dashboard', shopSlug, tab };
  }

  // Legacy /s/:shopSlug support
  const legacyStoreMatch = path.match(/^\/s\/([a-z0-9-]+)$/i);
  if (legacyStoreMatch) {
    return {
      view: 'storefront',
      shopSlug: legacyStoreMatch[1].toLowerCase(),
      tableNumber,
      productId: params.get('product') || undefined,
      category: params.get('category') || undefined,
      promoCode: params.get('promo') ? params.get('promo')!.toUpperCase() : undefined,
    };
  }

  // Pre-printed unique QR smart redirect (/q/:code)
  const qrRedirectMatch = path.match(/^\/q\/([a-z0-9-]+)$/i);
  if (qrRedirectMatch) {
    return { view: 'qr_redirect', code: qrRedirectMatch[1].toUpperCase() };
  }

  // /:shopSlug/login
  const ownerLoginMatch = path.match(/^\/([a-z0-9-]+)\/login$/i);
  if (ownerLoginMatch) {
    const upgradePlanId = params.get('upgrade') || undefined;
    const rawBilling = params.get('billing');
    const billing: 'monthly' | 'yearly' | undefined =
      rawBilling === 'yearly' ? 'yearly' : rawBilling === 'monthly' ? 'monthly' : undefined;
    return {
      view: 'owner_login',
      shopSlug: ownerLoginMatch[1].toLowerCase(),
      upgradePlanId,
      billing,
    };
  }

  // /:shopSlug/dashboard
  const ownerDashMatch = path.match(/^\/([a-z0-9-]+)\/dashboard$/i);
  if (ownerDashMatch) {
    const tab = (params.get('tab') as DashboardTab) || 'orders';
    const upgradePlanId = params.get('upgrade') || undefined;
    const rawBilling = params.get('billing');
    const billing: 'monthly' | 'yearly' | undefined =
      rawBilling === 'yearly' ? 'yearly' : rawBilling === 'monthly' ? 'monthly' : undefined;
    return {
      view: 'dashboard',
      shopSlug: ownerDashMatch[1].toLowerCase(),
      tab,
      upgradePlanId,
      billing,
    };
  }

  // /:shopSlug/staff (Staff PIN login)
  const staffLoginMatch = path.match(/^\/([a-z0-9-]+)\/staff$/i);
  if (staffLoginMatch) {
    return { view: 'staff_login', shopSlug: staffLoginMatch[1].toLowerCase() };
  }

  // /:shopSlug/chef (Chef Kitchen Display System)
  const chefKdsMatch = path.match(/^\/([a-z0-9-]+)\/chef$/i);
  if (chefKdsMatch) {
    return { view: 'chef_kds', shopSlug: chefKdsMatch[1].toLowerCase() };
  }

  // /:shopSlug/waiter (Waiter Dashboard)
  const waiterPanelMatch = path.match(/^\/([a-z0-9-]+)\/waiter$/i);
  if (waiterPanelMatch) {
    return { view: 'waiter_panel', shopSlug: waiterPanelMatch[1].toLowerCase() };
  }

  // /:shopSlug/orders (customer order tracking)
  const storeOrdersMatch = path.match(/^\/([a-z0-9-]+)\/orders$/i);
  if (storeOrdersMatch) {
    return {
      view: 'customer_orders',
      shopSlug: storeOrdersMatch[1].toLowerCase(),
      groupOrderId: params.get('group') || undefined,
      phone: params.get('phone') || undefined,
      tableNumber: params.get('table') || undefined,
    };
  }

  // /:shopSlug (customer storefront)
  const storeMatch = path.match(/^\/([a-z0-9-]+)$/i);
  if (storeMatch) {
    return {
      view: 'storefront',
      shopSlug: storeMatch[1].toLowerCase(),
      tableNumber,
      productId: params.get('product') || undefined,
      category: params.get('category') || undefined,
      promoCode: params.get('promo') ? params.get('promo')!.toUpperCase() : undefined,
    };
  }

  return { view: 'not_found', path };
}

function routeToPath(route: PortalRoute): string {
  switch (route.view) {
    case 'landing':
      return '/';
    case 'get_started': {
      const sp = new URLSearchParams();
      if (route.planId) sp.set('plan', route.planId);
      if (route.billing) sp.set('billing', route.billing);
      if (route.themeId) sp.set('theme', route.themeId);
      if (route.referralCode) sp.set('ref', normalizeReferralCode(route.referralCode));
      const q = sp.toString();
      return q ? `/get-started?${q}` : '/get-started';
    }
    case 'auth': {
      const sp = new URLSearchParams();
      if (route.mode) sp.set('mode', route.mode);
      if (route.redirectTo) sp.set('redirect', route.redirectTo);
      const q = sp.toString();
      return q ? `/auth?${q}` : '/auth';
    }
    case 'developer':
      return '/developer';
    case 'privacy':
      return '/privacy';
    case 'terms':
      return '/terms';
    case 'refund-policy':
      return '/refund-policy';
    case 'contact':
      return '/contact';
    case 'unsubscribe':
      return '/unsubscribe';
    case 'delete-data':
      return '/delete-data';
    case 'admin': {
      const q = route.tab && route.tab !== 'overview' ? `?tab=${encodeURIComponent(route.tab)}` : '';
      return `/${ADMIN_PATH}${q}`;
    }
    case 'sales_portal':
      return '/sales';
    case 'owner_login': {
      const sp = new URLSearchParams();
      if (route.upgradePlanId) sp.set('upgrade', route.upgradePlanId);
      if (route.billing) sp.set('billing', route.billing);
      const q = sp.toString();
      return q ? `/${route.shopSlug}/login?${q}` : `/${route.shopSlug}/login`;
    }
    case 'dashboard': {
      const slug = route.shopSlug || 'sharma-kirana';
      const sp = new URLSearchParams();
      if (route.tab && route.tab !== 'orders') sp.set('tab', route.tab);
      if (route.upgradePlanId) sp.set('upgrade', route.upgradePlanId);
      if (route.billing) sp.set('billing', route.billing);
      const q = sp.toString();
      return q ? `/${slug}/dashboard?${q}` : `/${slug}/dashboard`;
    }
    case 'staff_login':
      return `/${route.shopSlug}/staff`;
    case 'chef_kds':
      return `/${route.shopSlug}/chef`;
    case 'waiter_panel':
      return `/${route.shopSlug}/waiter`;
    case 'storefront': {
      const sp = new URLSearchParams();
      if (route.tableNumber) sp.set('table', route.tableNumber);
      if (route.productId) sp.set('product', route.productId);
      if (route.category) sp.set('category', route.category);
      if (route.promoCode) sp.set('promo', route.promoCode.toUpperCase());
      const q = sp.toString();
      return q ? `/${route.shopSlug}?${q}` : `/${route.shopSlug}`;
    }
    case 'customer_orders': {
      const base = route.shopSlug ? `/${route.shopSlug}/orders` : '/orders';
      const sp = new URLSearchParams();
      if (route.groupOrderId) sp.set('group', route.groupOrderId);
      if (route.phone) sp.set('phone', route.phone);
      if (route.tableNumber) sp.set('table', route.tableNumber);
      const q = sp.toString();
      return q ? `${base}?${q}` : base;
    }
    case 'qr_redirect':
      return `/q/${encodeURIComponent(route.code)}`;
    case 'not_found':
      return route.path || '/404';
  }
}

function AppContent() {
  const { settings: brandSettings, realtimeStatus: brandRealtimeStatus } = usePlatformSettings();
  const [db, setDb] = useState<SnapOrderDatabase>(() => loadDatabase());
  const [users, setUsers] = useState<AuthUser[]>(() =>
    isSupabaseConfigured ? [] : loadUsers()
  );
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsRpcMissing, setAccountsRpcMissing] = useState(false);
  const [accountsError, setAccountsError] = useState('');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() =>
    isSupabaseConfigured ? null : loadSessionUser()
  );
  const [initialAuthCallback] = useState(() =>
    typeof window !== 'undefined'
      ? parseAuthCallbackState(window.location.search, window.location.hash)
      : { isRecovery: false }
  );
  const [authCallbackError, setAuthCallbackError] = useState<string>(
    initialAuthCallback.errorMessage || ''
  );
  const [route, setRoute] = useState<PortalRoute>(() => {
    const parsed = parseCurrentRoute();
    const redirectParam =
      typeof window !== 'undefined'
        ? (new URLSearchParams(window.location.search).get('redirect') as
            | 'admin'
            | 'dashboard'
            | null) || undefined
        : undefined;
    if (initialAuthCallback.errorMessage) {
      return { view: 'auth', mode: 'forgot', redirectTo: redirectParam };
    }
    if (initialAuthCallback.isRecovery) {
      return { view: 'auth', mode: 'reset', redirectTo: redirectParam };
    }
    return parsed;
  });
  const [isHydrating, setIsHydrating] = useState<boolean>(isSupabaseConfigured);
  const [customerLocation, setCustomerLocation] = useState<CustomerLocation | null>(() =>
    loadCustomerLocation()
  );
  const [sharedCart, setSharedCart] = useState<CartItem[]>(() => loadSharedCart());
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>(() =>
    isSupabaseConfigured ? [] : loadLocalSupportTickets()
  );
  const [emailAuditLogs, setEmailAuditLogs] = useState<StoreEmailAuditLog[]>(() =>
    isSupabaseConfigured ? [] : loadLocalEmailAuditLogs()
  );
  const [activeStaff, setActiveStaff] = useState<StoreStaff | null>(null);
  const [salesAgents, setSalesAgents] = useState<SalesAgent[]>([]);
  const [qrCodes, setQrCodes] = useState<QrCodeRecord[]>([]);
  const [qrMigrationMissing, setQrMigrationMissing] = useState(false);
  const [tableQrCodes, setTableQrCodes] = useState<TableQrRecord[]>([]);
  const [tableQrMigrationMissing, setTableQrMigrationMissing] = useState(false);
  const [storeReviews, setStoreReviews] = useState<StoreReview[]>([]);
  const [improvementNotices, setImprovementNotices] = useState<StoreImprovementNotice[]>([]);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings>(DEFAULT_REFERRAL_SETTINGS);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const { showToast } = useToast();

  const shopsRef = useRef<Shop[]>(db.shops);
  const routeRef = useRef<PortalRoute>(route);
  const didStartupRedirectRef = useRef(false);
  useEffect(() => {
    shopsRef.current = db.shops;
  }, [db.shops]);
  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  const refreshQrCodes = useCallback(async () => {
    const res = await fetchQrCodes(shopsRef.current);
    setQrCodes(res.items);
    setQrMigrationMissing(res.migrationMissing);
  }, []);

  const refreshTableQrCodes = useCallback(async () => {
    const res = await fetchTableQrCodes(shopsRef.current);
    setTableQrCodes(res.items);
    setTableQrMigrationMissing(res.migrationMissing);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchStoreReviews().then((r) => {
      if (active) setStoreReviews(r);
    });
    void fetchReferralSettings().then((s) => {
      if (active) setReferralSettings(s);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (route.view !== 'admin' && route.view !== 'dashboard') return;
    if (isSupabaseConfigured && !currentUser?.id) return;
    let active = true;
    void fetchReferrals().then((rows) => {
      if (active) setReferrals(rows);
    });
    return () => {
      active = false;
    };
  }, [route.view, currentUser?.id]);

  // Gate sales agent records strictly to Admin & Sales Portal routes (and authenticated sessions)
  useEffect(() => {
    if (route.view !== 'admin' && route.view !== 'sales_portal') return;
    if (isSupabaseConfigured && !currentUser?.id) return;
    let active = true;
    void fetchSalesAgents().then((a) => {
      if (active) setSalesAgents(a);
    });
    return () => {
      active = false;
    };
  }, [route.view, currentUser?.id]);

  // Gate improvement notices to Admin & Owner Dashboard routes (and authenticated sessions)
  useEffect(() => {
    if (route.view !== 'admin' && route.view !== 'dashboard') return;
    if (isSupabaseConfigured && !currentUser?.id) return;
    let active = true;
    void fetchImprovementNotices().then((n) => {
      if (active) setImprovementNotices(n);
    });
    return () => {
      active = false;
    };
  }, [route.view, currentUser?.id]);

  // Gate QR inventory loading strictly to Admin & Sales Portal routes (and authenticated sessions)
  useEffect(() => {
    if (route.view !== 'admin' && route.view !== 'sales_portal') return;
    if (isSupabaseConfigured && !currentUser?.id) return;
    void refreshQrCodes();
  }, [refreshQrCodes, route.view, currentUser?.id]);

  // Gate Table QR loading to Admin, Sales Portal, and Owner Dashboard routes (and authenticated sessions)
  useEffect(() => {
    if (route.view !== 'admin' && route.view !== 'sales_portal' && route.view !== 'dashboard') {
      return;
    }
    if (isSupabaseConfigured && !currentUser?.id) return;
    void refreshTableQrCodes();
  }, [refreshTableQrCodes, route.view, currentUser?.id]);

  // Real-time: stores (`shops`) across all views (preserves joined delivery/loyalty settings on UPDATE)
  const shopsLiveStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'shops',
    channelKey: 'app-shops',
    onInsert: (row) => {
      const mapped = mapShopRow(row);
      if (!mapped.id) return;
      setDb((prev) => ({
        ...prev,
        shops: mergeRealtimeRecord(prev.shops, 'INSERT', mapped),
      }));
    },
    onUpdate: (row) => {
      const mapped = mapShopRow(row);
      if (!mapped.id) return;
      setDb((prev) => {
        const existing = prev.shops.find((s) => s.id === mapped.id);
        const mergedShop: Shop = existing
          ? {
              ...mapped,
              deliverySettings:
                row.delivery_settings === undefined
                  ? existing.deliverySettings
                  : mapped.deliverySettings,
              loyaltySettings:
                row.loyalty_settings === undefined
                  ? existing.loyaltySettings
                  : mapped.loyaltySettings,
            }
          : mapped;
        return {
          ...prev,
          shops: mergeRealtimeRecord(prev.shops, 'UPDATE', mergedShop),
        };
      });
    },
    onDelete: (oldRow) => {
      const oldId = typeof oldRow.id === 'string' ? oldRow.id : '';
      if (!oldId) return;
      setDb((prev) => ({
        ...prev,
        shops: mergeRealtimeRecord(prev.shops, 'DELETE', null, oldId),
      }));
    },
  });

  // Real-time: live products (`products`) across storefronts, catalogs, and Stock & Analytics
  useRealtimeTable<Record<string, unknown>>({
    table: 'products',
    channelKey: 'app-products',
    onInsert: (row) => {
      const mapped = mapProductRow(row);
      if (!mapped.id) return;
      setDb((prev) => ({
        ...prev,
        products: mergeRealtimeRecord(prev.products, 'INSERT', mapped),
      }));
    },
    onUpdate: (row) => {
      const mapped = mapProductRow(row);
      if (!mapped.id) return;
      setDb((prev) => ({
        ...prev,
        products: mergeRealtimeRecord(prev.products, 'UPDATE', mapped),
      }));
    },
    onDelete: (oldRow) => {
      const oldId = typeof oldRow.id === 'string' ? oldRow.id : '';
      if (!oldId) return;
      setDb((prev) => ({
        ...prev,
        products: mergeRealtimeRecord(prev.products, 'DELETE', null, oldId),
      }));
    },
  });

  // Real-time: global referral program settings (`id=eq.1`)
  const refSettingsLiveStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'referral_settings',
    filter: 'id=eq.1',
    channelKey: 'app-referral-settings',
    onInsert: (row) => setReferralSettings(mapSettingsRow(row)),
    onUpdate: (row) => setReferralSettings(mapSettingsRow(row)),
    onReconnect: () => {
      void fetchReferralSettings().then((s) => setReferralSettings(s));
    },
  });

  // Real-time: QR inventory for Admin & Sales Partner dashboards
  const qrRealtimeEnabled = route.view === 'admin' || route.view === 'sales_portal';
  const qrCodesLiveStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'qr_codes',
    enabled: qrRealtimeEnabled,
    channelKey: 'app-qr-codes',
    onInsert: (row) => {
      const shopsById = new Map(shopsRef.current.map((s) => [s.id, s]));
      const mapped = mapQrRow(row, shopsById);
      if (!mapped.id) return;
      setQrCodes((prev) => mergeRealtimeRecord(prev, 'INSERT', mapped));
    },
    onUpdate: (row) => {
      const shopsById = new Map(shopsRef.current.map((s) => [s.id, s]));
      const mapped = mapQrRow(row, shopsById);
      if (!mapped.id) return;
      setQrCodes((prev) => mergeRealtimeRecord(prev, 'UPDATE', mapped));
    },
    onDelete: (oldRow) => {
      const oldId = typeof oldRow.id === 'string' ? oldRow.id : '';
      if (!oldId) return;
      setQrCodes((prev) => mergeRealtimeRecord(prev, 'DELETE', null, oldId));
    },
    onReconnect: () => {
      void refreshQrCodes();
    },
  });

  // Real-time: restaurant Table QR codes across Admin, Sales Partner, and Restaurant Owner dashboards
  const tableQrRealtimeEnabled =
    route.view === 'admin' || route.view === 'sales_portal' || route.view === 'dashboard';
  const tableQrCodesLiveStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'table_qr_codes',
    enabled: tableQrRealtimeEnabled,
    channelKey: 'app-table-qr-codes',
    onInsert: (row) => {
      const shopsById = new Map(shopsRef.current.map((s) => [s.id, s]));
      const mapped = mapTableQrRow(row, shopsById);
      if (!mapped.id) return;
      setTableQrCodes((prev) => mergeRealtimeRecord(prev, 'INSERT', mapped));
    },
    onUpdate: (row) => {
      const shopsById = new Map(shopsRef.current.map((s) => [s.id, s]));
      const mapped = mapTableQrRow(row, shopsById);
      if (!mapped.id) return;
      setTableQrCodes((prev) => mergeRealtimeRecord(prev, 'UPDATE', mapped));
    },
    onDelete: (oldRow) => {
      const oldId = typeof oldRow.id === 'string' ? oldRow.id : '';
      if (!oldId) return;
      setTableQrCodes((prev) => mergeRealtimeRecord(prev, 'DELETE', null, oldId));
    },
    onReconnect: () => {
      void refreshTableQrCodes();
    },
  });

  // Real-time: referrals tracking for Admin & Store Owner dashboards
  const referralsRealtimeEnabled = route.view === 'admin' || route.view === 'dashboard';
  const referralsLiveStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'referrals',
    enabled: referralsRealtimeEnabled,
    channelKey: 'app-referrals',
    onInsert: (row) => {
      const mapped = mapReferralRow(row);
      if (!mapped.id) return;
      setReferrals((prev) => mergeRealtimeRecord(prev, 'INSERT', mapped));
    },
    onUpdate: (row) => {
      const mapped = mapReferralRow(row);
      if (!mapped.id) return;
      setReferrals((prev) => mergeRealtimeRecord(prev, 'UPDATE', mapped));
    },
    onDelete: (oldRow) => {
      const oldId = typeof oldRow.id === 'string' ? oldRow.id : '';
      if (!oldId) return;
      setReferrals((prev) => mergeRealtimeRecord(prev, 'DELETE', null, oldId));
    },
    onReconnect: () => {
      void fetchReferrals().then((rows) => setReferrals(rows));
    },
  });

  // Real-time: sales agents / resellers for Admin & Sales Partner dashboards
  const agentsRealtimeEnabled = route.view === 'admin' || route.view === 'sales_portal';
  const agentsLiveStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'sales_agents',
    enabled: agentsRealtimeEnabled,
    channelKey: 'app-sales-agents',
    onInsert: (row) => {
      const mapped = mapAgentRow(row);
      if (!mapped.id) return;
      setSalesAgents((prev) => mergeRealtimeRecord(prev, 'INSERT', mapped));
    },
    onUpdate: (row) => {
      const mapped = mapAgentRow(row);
      if (!mapped.id) return;
      setSalesAgents((prev) => mergeRealtimeRecord(prev, 'UPDATE', mapped));
    },
    onDelete: (oldRow) => {
      const oldId = typeof oldRow.id === 'string' ? oldRow.id : '';
      if (!oldId) return;
      setSalesAgents((prev) => mergeRealtimeRecord(prev, 'DELETE', null, oldId));
    },
    onReconnect: () => {
      void fetchSalesAgents().then((a) => setSalesAgents(a));
    },
  });

  const globalRealtimeStatus = aggregateRealtimeStatus([
    brandRealtimeStatus,
    shopsLiveStatus,
    refSettingsLiveStatus,
    ...(qrRealtimeEnabled ? [qrCodesLiveStatus] : []),
    ...(tableQrRealtimeEnabled ? [tableQrCodesLiveStatus] : []),
    ...(referralsRealtimeEnabled ? [referralsLiveStatus] : []),
    ...(agentsRealtimeEnabled ? [agentsLiveStatus] : []),
  ]);

  useEffect(() => {
    saveSharedCart(sharedCart);
  }, [sharedCart]);

  const handleUpdateCustomerLocation = useCallback((loc: CustomerLocation | null) => {
    setCustomerLocation(loc);
    if (loc) {
      saveCustomerLocation(loc);
    } else {
      clearCustomerLocation();
    }
  }, []);

  // Clean expired/invalid recovery error hashes from the URL bar once captured
  useEffect(() => {
    if (!initialAuthCallback.errorMessage || typeof window === 'undefined') return;
    const redirectParam = new URLSearchParams(window.location.search).get('redirect');
    const cleanRoute: PortalRoute = {
      view: 'auth',
      mode: 'forgot',
      redirectTo:
        redirectParam === 'admin' || redirectParam === 'dashboard' ? redirectParam : undefined,
    };
    window.history.replaceState({}, '', routeToPath(cleanRoute));
  }, [initialAuthCallback.errorMessage]);

  // Keep localStorage synced cleanly as fallback cache
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  useEffect(() => {
    if (!isSupabaseConfigured) saveUsers(users);
  }, [users]);

  useEffect(() => {
    if (!isSupabaseConfigured) saveSessionUser(currentUser);
  }, [currentUser]);

  // Initial Supabase public directory hydration when configured
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    (async () => {
      try {
        const [snapshot, remotePlans, remoteSettings] = await Promise.all([
          fetchPublicDirectory(),
          fetchSubscriptionPlansFromSupabase(),
          fetchSiteSettingsFromSupabase(),
        ]);
        if (!active) return;
        setDb((prev) => ({
          shops: snapshot.shops,
          products: snapshot.products,
          campaigns: snapshot.campaigns,
          orders: [],
          offers: [],
          loyaltyAccounts: [],
          subscriptionPlans:
            remotePlans.length > 0
              ? remotePlans
              : prev.subscriptionPlans.length > 0
                ? prev.subscriptionPlans
                : SEED_DATABASE.subscriptionPlans,
          subscriptionPayments: prev.subscriptionPayments,
          siteSettings: remoteSettings || prev.siteSettings,
        }));
        const sbUser = await getCurrentSupabaseUser(snapshot.shops);
        if (active && sbUser) {
          setCurrentUser(sbUser);
          cachePortalRoleHint(sbUser.role);
          // Persistent PWA startup auto-login redirect (runs once on boot, skips QR scans & recovery links)
          if (
            !didStartupRedirectRef.current &&
            !initialAuthCallback.isRecovery &&
            !initialAuthCallback.errorMessage &&
            shouldAutoRedirectOnStartup(routeRef.current)
          ) {
            didStartupRedirectRef.current = true;
            const targetRoute = resolveDashboardRouteForRole(sbUser.role, sbUser.shopSlug);
            const targetPath = routeToPath(targetRoute);
            if (`${window.location.pathname}${window.location.search}` !== targetPath) {
              window.history.replaceState({}, '', targetPath);
            }
            setRoute(targetRoute);
          }
        } else if (active) {
          clearCachedPortalRoleState();
        }
      } catch (err) {
        if (!active) return;
        showToast({
          title: 'Using cached local data',
          description:
            err instanceof Error
              ? err.message
              : 'Could not reach Supabase right now.',
          variant: 'error',
        });
      } finally {
        if (active) setIsHydrating(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast]);

  // Keep currentUser synced with live Supabase Auth events (sign in, sign out, recovery)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const unsubscribe = subscribeToSupabaseAuth((event, sbUser) => {
      if (event === 'SIGNED_OUT') {
        setCurrentUser(null);
        return;
      }
      if (!sbUser) {
        // Ignore INITIAL_SESSION with null so instant local onboarding preview sessions stay active
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        const currentParams =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const rawRedirect = currentParams?.get('redirect');
        const redirectTo =
          rawRedirect === 'admin' || rawRedirect === 'dashboard' ? rawRedirect : undefined;
        setAuthCallbackError('');
        const nextRoute: PortalRoute = { view: 'auth', mode: 'reset', redirectTo };
        window.history.replaceState({}, '', routeToPath(nextRoute));
        setRoute(nextRoute);
      }
      void hydrateSupabaseAuthUser(sbUser, shopsRef.current).then((hydrated) => {
        setCurrentUser(hydrated);
      });
    });
    return unsubscribe;
  }, []);

  // Route-scoped live Supabase refreshes
  const activeRouteShopSlug =
    route.view === 'storefront' || route.view === 'dashboard' ? route.shopSlug : undefined;

  useEffect(() => {
    if (!isSupabaseConfigured || isHydrating || !activeRouteShopSlug) return;
    let active = true;

    if (route.view === 'storefront') {
      (async () => {
        try {
          const payload = await fetchStorefrontBySlug(activeRouteShopSlug);
          if (!active || !payload) return;
          setDb((prev) => ({
            ...prev,
            shops: prev.shops.some((s) => s.id === payload.shop.id)
              ? prev.shops.map((s) => (s.id === payload.shop.id ? payload.shop : s))
              : [payload.shop, ...prev.shops],
            products: [
              ...prev.products.filter((p) => p.shopId !== payload.shop.id),
              ...payload.products,
            ],
            offers: [
              ...prev.offers.filter((o) => o.shopId !== payload.shop.id),
              ...payload.offers,
            ],
          }));
        } catch (err) {
          if (!active) return;
          showToast({
            title: 'Storefront sync issue',
            description: err instanceof Error ? err.message : 'Showing cached catalog.',
            variant: 'error',
          });
        }
      })();
    }

    if (route.view === 'dashboard') {
      const targetShop = db.shops.find((s) => s.slug === activeRouteShopSlug);
      const isRemoteShopUuid = Boolean(
        targetShop?.id &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetShop.id)
      );
      const canAccess =
        currentUser?.role === 'owner' &&
        (currentUser.shopSlug === activeRouteShopSlug ||
          Boolean(targetShop?.ownerId && targetShop.ownerId === currentUser.id));
      if (targetShop && canAccess && isRemoteShopUuid) {
        (async () => {
          try {
            const [ownerData, remotePlans, remotePayments] = await Promise.all([
              fetchOwnerShopData(targetShop.id),
              fetchSubscriptionPlansFromSupabase(),
              fetchSubscriptionPaymentsFromSupabase(targetShop.id),
            ]);
            if (!active) return;
            setDb((prev) => ({
              ...prev,
              products: [
                ...prev.products.filter((p) => p.shopId !== targetShop.id),
                ...ownerData.products,
              ],
              orders: [
                ...prev.orders.filter((o) => o.shopId !== targetShop.id),
                ...ownerData.orders,
              ],
              offers: [
                ...prev.offers.filter((o) => o.shopId !== targetShop.id),
                ...ownerData.offers,
              ],
              loyaltyAccounts: [
                ...prev.loyaltyAccounts.filter((a) => a.shopId !== targetShop.id),
                ...ownerData.loyaltyAccounts,
              ],
              subscriptionPlans:
                remotePlans.length > 0
                  ? remotePlans
                  : prev.subscriptionPlans.length > 0
                    ? prev.subscriptionPlans
                    : SEED_DATABASE.subscriptionPlans,
              subscriptionPayments:
                remotePayments.length > 0
                  ? [
                      ...prev.subscriptionPayments.filter((p) => p.shopId !== targetShop.id),
                      ...remotePayments,
                    ]
                  : prev.subscriptionPayments,
            }));
          } catch (err) {
            if (!active) return;
            showToast({
              title: 'Dashboard sync issue',
              description: err instanceof Error ? err.message : 'Showing cached store records.',
              variant: 'error',
            });
          }
        })();
      }
    }

    return () => {
      active = false;
    };
  }, [route.view, activeRouteShopSlug, isHydrating, currentUser?.role, currentUser?.shopSlug, showToast]);

  const refreshAdminAccounts = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setAccountsLoading(true);
    setAccountsError('');
    try {
      const res = await fetchSupabasePortalUsers();
      setAccountsRpcMissing(Boolean(res.rpcMissing));
      if (res.error) {
        setAccountsError(res.error);
      } else {
        setUsers(res.users);
      }
      // Refresh shops owner_id mapping too when accounts change
      const adminSnap = await fetchAdminSnapshot();
      setDb((prev) => ({
        ...prev,
        shops: adminSnap.shops,
        orders: adminSnap.orders,
        campaigns: adminSnap.campaigns,
      }));
    } catch (err) {
      setAccountsError(
        err instanceof Error ? err.message : 'Failed to refresh accounts.'
      );
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  // Admin cross-tenant refresh + live Supabase Auth user directory
  useEffect(() => {
    if (!isSupabaseConfigured || isHydrating || route.view !== 'admin' || currentUser?.role !== 'admin') return;
    let active = true;
    setAccountsLoading(true);
    setAccountsError('');
    (async () => {
      try {
        const [snapshot, accountsRes, remotePlans, remotePayments, remoteTickets, remoteAudits] =
          await Promise.all([
            fetchAdminSnapshot(),
            fetchSupabasePortalUsers(),
            fetchSubscriptionPlansFromSupabase(),
            fetchSubscriptionPaymentsFromSupabase(),
            fetchSupportTicketsFromSupabase().catch(() => [] as SupportTicket[]),
            fetchStoreEmailAuditLogsFromSupabase().catch(() => [] as StoreEmailAuditLog[]),
          ]);
        if (!active) return;
        setDb((prev) => ({
          ...prev,
          shops: snapshot.shops,
          orders: snapshot.orders,
          campaigns: snapshot.campaigns,
          subscriptionPlans:
            remotePlans.length > 0
              ? remotePlans
              : prev.subscriptionPlans.length > 0
                ? prev.subscriptionPlans
                : SEED_DATABASE.subscriptionPlans,
          subscriptionPayments:
            remotePayments.length > 0 ? remotePayments : prev.subscriptionPayments,
        }));
        setSupportTickets(remoteTickets);
        setEmailAuditLogs(remoteAudits);
        setAccountsRpcMissing(Boolean(accountsRes.rpcMissing));
        if (accountsRes.error) {
          setAccountsError(accountsRes.error);
        } else {
          setUsers(accountsRes.users);
        }
      } catch (err) {
        if (!active) return;
        showToast({
          title: 'Admin sync issue',
          description: err instanceof Error ? err.message : 'Showing cached platform records.',
          variant: 'error',
        });
      } finally {
        if (active) setAccountsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [route.view, isHydrating, currentUser?.role, showToast]);

  useEffect(() => {
    const onPopState = () => setRoute(parseCurrentRoute());
    window.addEventListener('popstate', onPopState);
    // Normalize any legacy hash URL on boot to clean History API pathname
    if (window.location.hash.startsWith('#/')) {
      const parsed = parseCurrentRoute();
      window.history.replaceState({}, '', routeToPath(parsed));
    }
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Strict role-based route guards for Admin (/mai-hi-hun), Sales Partner (/sales), and Store Dashboard (/:slug/dashboard)
  useEffect(() => {
    if (isHydrating) return;
    if (route.view !== 'admin' && route.view !== 'sales_portal' && route.view !== 'dashboard') {
      return;
    }

    const activeShop =
      route.view === 'dashboard'
        ? db.shops.find((s) => s.slug === (route.shopSlug || db.shops[0]?.slug))
        : undefined;
    if (route.view === 'dashboard' && !activeShop) return;

    const guard = evaluatePortalRouteGuard({
      route,
      role: currentUser?.role || null,
      ownerShopSlug: currentUser?.shopSlug || null,
      targetShopOwnerMatches: Boolean(
        activeShop?.ownerId && currentUser?.id && activeShop.ownerId === currentUser.id
      ),
    });

    if (!guard.allowed && guard.redirectTo) {
      // Allow unauthenticated users on /mai-hi-hun to view the dedicated AdminLoginGate inline
      if (route.view === 'admin' && !currentUser) return;
      const nextPath = routeToPath(guard.redirectTo);
      if (`${window.location.pathname}${window.location.search}` !== nextPath) {
        window.history.replaceState({}, '', nextPath);
      }
      setRoute(guard.redirectTo);
      if (currentUser && guard.reason) {
        showToast({
          title: 'Access restricted',
          description: guard.reason,
          variant: 'info',
        });
      }
    }
  }, [isHydrating, route, db.shops, currentUser, showToast]);

  const navigate = useCallback((nextRoute: PortalRoute) => {
    const nextPath = routeToPath(nextRoute);
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleAuthSuccess = (
    user: AuthUser,
    nextUsers?: AuthUser[],
    _redirectTo?: 'admin' | 'dashboard'
  ) => {
    if (nextUsers) setUsers(nextUsers);
    setCurrentUser(user);
    cachePortalRoleHint(user.role);
    navigate(resolveDashboardRouteForRole(user.role, user.shopSlug));
  };

  const handleSignOut = () => {
    clearCachedPortalRoleState();
    const wasSales = currentUser?.role === 'reseller' || route.view === 'sales_portal';
    if (isSupabaseConfigured) {
      void signOutFromSupabase();
    }
    setCurrentUser(null);
    if (wasSales) {
      navigate({ view: 'sales_portal' });
    } else {
      navigate({ view: 'auth', mode: 'login' });
    }
  };

  const handleAssignShopOwner = useCallback(
    async (shopId: string, ownerEmail: string): Promise<{ error?: string }> => {
      if (!isSupabaseConfigured) return {};
      const res = await assignShopOwnerByEmail(shopId, ownerEmail);
      if (res.error) return { error: res.error };
      setDb((prev) => ({
        ...prev,
        shops: prev.shops.map((s) =>
          s.id === shopId ? { ...s, ownerId: res.ownerId || undefined } : s
        ),
      }));
      await refreshAdminAccounts();
      showToast({
        title: ownerEmail.trim() ? 'Store owner linked' : 'Store owner unlinked',
        variant: 'success',
      });
      return {};
    },
    [refreshAdminAccounts, showToast]
  );

  const handleCompleteOnboarding = useCallback(
    async (payload: CompleteOnboardingPayload): Promise<CompleteOnboardingResult> => {
      const supportEmail = resolveSiteSettings(db.siteSettings).contact.supportEmail;
      let savedShop: Shop = payload.shop;
      let authNotice: string | undefined;
      let nextSessionUser: AuthUser | null = null;

      if (isSupabaseConfigured && supabase) {
        try {
          const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
            email: payload.ownerEmail,
            password: payload.ownerPassword,
            options: {
              data: { name: payload.ownerName },
            },
          });

          if (signUpErr) {
            authNotice = `${signUpErr.message} Your store has been created in instant local preview mode so you can explore the dashboard right away.`;
          } else if (signUpData.user && signUpData.session) {
            const withOwner: Shop = { ...payload.shop, ownerId: signUpData.user.id };
            try {
              savedShop = await createShopInSupabase(withOwner);
            } catch (dbErr) {
              savedShop = withOwner;
              authNotice =
                dbErr instanceof Error
                  ? `Account created, store saved locally for now (${dbErr.message}).`
                  : 'Account created, store saved locally for preview.';
            }
            nextSessionUser = await hydrateSupabaseAuthUser(signUpData.user, [savedShop]);
            nextSessionUser = { ...nextSessionUser, shopSlug: savedShop.slug };
          } else {
            // Email confirmation required before Supabase returns a session
            authNotice =
              'Confirmation email sent! Please verify your email to enable full cloud sync. Your store is ready to preview locally right now.';
          }
        } catch (err) {
          authNotice =
            err instanceof Error
              ? `Cloud signup unavailable right now (${err.message}). Your store is ready in local preview mode.`
              : 'Your store is ready in local preview mode.';
        }
      }

      if (!nextSessionUser) {
        const localOwner = upsertShopOwnerUser(users, {
          name: payload.ownerName,
          email: payload.ownerEmail,
          password: payload.ownerPassword,
          shopSlug: savedShop.slug,
        });
        if (localOwner.error || !localOwner.user || !localOwner.users) {
          return { ok: false, error: localOwner.error || 'Could not create owner login.' };
        }
        setUsers(localOwner.users);
        nextSessionUser = localOwner.user;
      }

      if (!savedShop.referralCode) {
        savedShop = {
          ...savedShop,
          referralCode: generateStoreReferralCode(db.shops.map((s) => s.referralCode || '')),
        };
      }

      if (payload.referralCode) {
        const refRes = await recordReferralSignup({
          refereeStoreId: savedShop.id,
          referralCode: payload.referralCode,
          referrerStoreId: payload.referrerStoreId,
          settings: referralSettings,
        });
        if (refRes.ok && refRes.referral) {
          savedShop = { ...savedShop, referredByStoreId: refRes.referral.referrerStoreId };
          setReferrals((prev) => [
            refRes.referral!,
            ...prev.filter((r) => r.id !== refRes.referral!.id),
          ]);
        }
      }

      setDb((prev) => ({
        ...prev,
        shops: prev.shops.some((s) => s.slug === savedShop.slug)
          ? prev.shops.map((s) => (s.slug === savedShop.slug ? savedShop : s))
          : [savedShop, ...prev.shops],
      }));
      setCurrentUser(nextSessionUser);

      const emailResult = await sendOnboardingWelcomeEmail({
        ownerEmail: payload.ownerEmail,
        ownerName: payload.ownerName,
        shopName: savedShop.name,
        shopSlug: savedShop.slug,
        supportEmail,
      });

      showToast({
        title: `${savedShop.name} created!`,
        description: `14-day free trial active at /${savedShop.slug}`,
        variant: 'success',
      });

      return {
        ok: true,
        shop: savedShop,
        authNotice,
        emailResult,
      };
    },
    [db.shops, db.siteSettings, referralSettings, users, showToast]
  );

  const handleAddShop = async (
    shop: Shop,
    ownerEmailToAssign?: string,
    onboardingMeta?: {
      ownerName: string;
      ownerEmail: string;
      tempPassword: string;
      categoryLabel: string;
      registeredAddress: string;
      mobileNumber: string;
    }
  ) => {
    const supportEmail =
      resolveSiteSettings(db.siteSettings).contact.supportEmail || 'vikashometv91@gmail.com';
    let finalShop: Shop = { ...shop, approvalStatus: shop.approvalStatus || 'approved', isBanned: false };
    let authNotice: string | undefined;
    let authCreated = false;
    let authError: string | undefined;
    let emailError: string | null | undefined;
    let edgeEmailSent = false;
    let edgeInvoked = false;
    let smtpUserConfigured: boolean | undefined;
    let smtpPassConfigured: boolean | undefined;

    if (isSupabaseConfigured) {
      try {
        // Attempt atomic server-side Edge Function (creates Auth user + DB store + sends Gmail SMTP Welcome Email)
        const edgeRes = await invokeAdminCreateStore({
          mode: 'create',
          ownerName: onboardingMeta?.ownerName || shop.name,
          ownerEmail: onboardingMeta?.ownerEmail || shop.ownerEmail || '',
          tempPassword: onboardingMeta?.tempPassword,
          categoryLabel:
            onboardingMeta?.categoryLabel ||
            (shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop'),
          registeredAddress: onboardingMeta?.registeredAddress || shop.address,
          mobileNumber: onboardingMeta?.mobileNumber || shop.phoneWhatsApp,
          shop: finalShop,
        });

        if (edgeRes.success && edgeRes.store) {
          edgeInvoked = true;
          authCreated = Boolean(edgeRes.authCreated || edgeRes.authAlreadyExists);
          edgeEmailSent = Boolean(edgeRes.emailSent);
          emailError = edgeRes.emailError ?? null;
          smtpUserConfigured = edgeRes.smtpUserConfigured;
          smtpPassConfigured = edgeRes.smtpPassConfigured;
          finalShop = {
            ...finalShop,
            id: String(edgeRes.store.id || finalShop.id),
            ownerId: edgeRes.authUserId || finalShop.ownerId,
            ownerEmail: onboardingMeta?.ownerEmail || finalShop.ownerEmail,
            ownerPhone: onboardingMeta?.mobileNumber || finalShop.ownerPhone,
            mustChangePassword: true,
            approvalStatus: 'approved',
          };
          authNotice = edgeRes.authAlreadyExists
            ? 'Linked existing Supabase Auth user to this store.'
            : 'Auth account created in Supabase.';
          setDb((prev) => ({ ...prev, shops: [finalShop, ...prev.shops] }));
        } else {
          // Explicit error if Edge Function responded with a real auth/validation conflict (e.g. duplicate email)
          if (edgeRes.invoked && edgeRes.error && /already exists/i.test(edgeRes.error)) {
            showToast({
              title: 'Auth email already exists',
              description: edgeRes.error,
              variant: 'error',
            });
            return { ok: false, error: edgeRes.error, authError: edgeRes.error };
          }
          // Fallback to direct DB insert when Edge Function is not yet deployed
          authError = edgeRes.error;
          emailError = edgeRes.emailError || edgeRes.error || null;
          let saved = await createShopInSupabase(finalShop);
          if (onboardingMeta?.ownerEmail && onboardingMeta.tempPassword) {
            const provRes = await provisionOwnerAccountAsAdmin({
              name: onboardingMeta.ownerName,
              email: onboardingMeta.ownerEmail,
              password: onboardingMeta.tempPassword,
              shopSlug: saved.slug,
            });
            if (provRes.error) {
              authError = provRes.error;
              authNotice = `Supabase owner account could not be auto-created (${provRes.error}).`;
            } else if (provRes.alreadyExists) {
              authCreated = true;
              authNotice = 'An auth account with this email already exists in Supabase.';
            } else if (provRes.created) {
              authCreated = true;
              authNotice = 'Owner auth account created in Supabase.';
            }
          }
          if (ownerEmailToAssign?.trim()) {
            const assignRes = await assignShopOwnerByEmail(saved.id, ownerEmailToAssign);
            if (!assignRes.error) {
              saved = { ...saved, ownerId: assignRes.ownerId || undefined };
              void refreshAdminAccounts();
            }
          }
          finalShop = {
            ...saved,
            ownerEmail: shop.ownerEmail || saved.ownerEmail,
            ownerPhone: shop.ownerPhone || saved.ownerPhone,
            mustChangePassword: true,
            approvalStatus: 'approved',
          };
          setDb((prev) => ({ ...prev, shops: [finalShop, ...prev.shops] }));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Please try again.';
        showToast({
          title: 'Could not create store',
          description: msg,
          variant: 'error',
        });
        return { ok: false, error: msg, authError: msg };
      }
    } else {
      authCreated = true;
      setDb((prev) => ({ ...prev, shops: [finalShop, ...prev.shops] }));
    }

    let emailResult;
    if (onboardingMeta) {
      const baseOrigin = (
        typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app'
      ).replace(/\/+$/, '');
      const rendered = buildShopOnboardingEmail(
        {
          ownerName: onboardingMeta.ownerName,
          shopName: finalShop.name,
          category: onboardingMeta.categoryLabel,
          registeredAddress: onboardingMeta.registeredAddress,
          mobileNumber: onboardingMeta.mobileNumber,
          ownerEmail: onboardingMeta.ownerEmail,
          tempPassword: onboardingMeta.tempPassword,
          storefrontUrl: `${baseOrigin}/${finalShop.slug}`,
          ownerLoginUrl: `${baseOrigin}/${finalShop.slug}/login`,
          supportEmail,
        },
        { siteUrl: baseOrigin }
      );

      if (edgeInvoked) {
        // Use exact result from smooth-endpoint without calling undeployed send-email
        emailResult = {
          sent: edgeEmailSent,
          mode: 'edge_function' as const,
          rendered,
          note: edgeEmailSent
            ? `Welcome email sent to ${onboardingMeta.ownerEmail}.`
            : emailError || 'SMTP delivery failed without an error message.',
        };
      } else {
        emailResult = await sendOnboardingWelcomeEmail({
          ownerEmail: onboardingMeta.ownerEmail,
          ownerName: onboardingMeta.ownerName,
          shopName: finalShop.name,
          shopSlug: finalShop.slug,
          category: onboardingMeta.categoryLabel,
          registeredAddress: onboardingMeta.registeredAddress,
          mobileNumber: onboardingMeta.mobileNumber,
          tempPassword: onboardingMeta.tempPassword,
          supportEmail,
        });
        if (emailError && !emailResult.sent) {
          emailResult = { ...emailResult, note: emailError };
        }
      }
    }

    showToast({
      title: `${finalShop.name} created!`,
      description: emailResult?.sent
        ? `Welcome email sent to ${onboardingMeta?.ownerEmail}.`
        : emailError || 'Store created — check email error in the modal or share via WhatsApp.',
      variant: emailResult?.sent ? 'success' : 'info',
    });

    return {
      ok: true,
      shop: finalShop,
      emailResult,
      authNotice,
      authCreated,
      authError,
      emailError: emailError || undefined,
      smtpUserConfigured,
      smtpPassConfigured,
    };
  };

  /* ---------------- Governance Handlers (Sales Agents, Approvals, Reviews, Notices) ---------------- */

  const handleCreateAgent = async (params: {
    name: string;
    email: string;
    phone: string;
    referralCode: string;
    password: string;
  }): Promise<SalesAgent> => {
    const res = await invokeCreateReseller(params);
    if (!res.success || !res.agent) {
      const msg = res.error || 'Could not create reseller account.';
      showToast({ title: 'Reseller creation failed', description: msg, variant: 'error' });
      throw new Error(msg);
    }
    const created = res.agent;
    setSalesAgents((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
    if (res.emailSent) {
      showToast({
        title: 'Reseller created & welcome email sent!',
        description: `${created.name} (${created.email}) can now sign in at /sales.`,
        variant: 'success',
      });
    } else {
      showToast({
        title: 'Reseller created — welcome email NOT sent',
        description:
          res.emailError ||
          'Check SMTP_USER and SMTP_PASS (Gmail SMTP) secrets in Supabase Edge Functions, then click Resend Welcome Email.',
        variant: 'warning',
      });
    }
    return created;
  };

  const handleResendAgentInviteEmail = async (
    agent: SalesAgent
  ): Promise<{ emailSent: boolean; emailError?: string; staleResendError?: boolean }> => {
    const res = await invokeResendResellerEmail(agent);
    if (res.emailSent) {
      showToast({
        title: 'Welcome email sent!',
        description: `Sent fresh login/reset invite to ${agent.email}.`,
        variant: 'success',
      });
    } else {
      showToast({
        title: 'Welcome email could not be sent',
        description:
          res.emailError ||
          'Verify SMTP_USER and SMTP_PASS (Gmail SMTP) secrets in Supabase Edge Functions.',
        variant: 'warning',
      });
    }
    return {
      emailSent: res.emailSent,
      emailError: res.emailError,
      staleResendError: res.staleResendError,
    };
  };

  const handleDeleteAgent = async (agent: SalesAgent): Promise<void> => {
    const res = await invokeAdminPermanentDelete({
      targetType: 'reseller',
      recordId: agent.id,
      authUserId: agent.authUserId,
      fallbackEmail: agent.email,
    });
    if (!res.success) {
      showToast({
        title: 'Could not delete reseller',
        description: res.error || res.warning || 'Please try again.',
        variant: 'error',
      });
      return;
    }
    removeSalesAgentLocal(agent.id);
    setSalesAgents((prev) => prev.filter((a) => a.id !== agent.id));
    if (res.warning || (isSupabaseConfigured && !res.authDeleted)) {
      showToast({
        title: 'Reseller deleted with warning',
        description:
          res.warning ||
          'Database record removed, but Supabase Auth account could not be verified as deleted.',
        variant: 'warning',
      });
    } else {
      showToast({
        title: 'Reseller permanently deleted',
        description: `${agent.name} and their login account were removed.`,
        variant: 'success',
      });
    }
  };

  const handleSaveReferralSettings = async (
    next: ReferralSettings
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await saveReferralSettings(next);
    setReferralSettings(res.settings);
    if (res.ok) {
      showToast({ title: 'Referral settings saved', variant: 'success' });
    } else {
      showToast({
        title: 'Saved locally (cloud sync warning)',
        description: res.error || 'Run the referrals migration in Supabase SQL Editor.',
        variant: 'warning',
      });
    }
    return { ok: res.ok, error: res.error };
  };

  const handleUpdateReferral = async (params: {
    referralId: string;
    status: ReferralStatus;
    rewardType?: ReferralRewardType;
    adminNote?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const res = await adminUpdateReferralStatus(params);
    if (res.referral) {
      setReferrals((prev) => prev.map((r) => (r.id === res.referral!.id ? res.referral! : r)));
    }
    if (res.ok) {
      showToast({ title: 'Referral updated', variant: 'success' });
    } else {
      showToast({
        title: 'Could not update referral',
        description: res.error || 'Please try again.',
        variant: 'error',
      });
    }
    return { ok: res.ok, error: res.error };
  };

  const handleUpdateAgent = async (agent: SalesAgent, newPassword?: string): Promise<SalesAgent> => {
    const updated = await updateSalesAgent(agent, newPassword);
    setSalesAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    showToast({ title: 'Sales agent updated', variant: 'success' });
    return updated;
  };

  const handleSubmitStoreForApproval = async (
    shop: Shop,
    agent: SalesAgent
  ): Promise<{ ok: boolean; error?: string }> => {
    const pendingShop: Shop = {
      ...shop,
      approvalStatus: 'pending_approval',
      onboardedByAgentId: agent.id,
      status: 'paused',
      isOpen: false,
      isBanned: false,
    };
    try {
      const saved = isSupabaseConfigured ? await createShopInSupabase(pendingShop) : pendingShop;
      setDb((prev) => ({ ...prev, shops: [saved, ...prev.shops] }));
      void handleUpdateAgent({ ...agent, totalLeads: (agent.totalLeads || 0) + 1 });
      showToast({
        title: 'Store submitted for approval!',
        description: `${saved.name} is now queued for Super Admin review.`,
        variant: 'success',
      });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission failed.';
      showToast({ title: 'Could not submit store', description: msg, variant: 'error' });
      return { ok: false, error: msg };
    }
  };

  const handleResubmitStore = async (shop: Shop) => {
    const updated: Shop = {
      ...shop,
      approvalStatus: 'pending_approval',
      rejectionReason: '',
    };
    handleUpdateShop(updated);
    showToast({
      title: 'Resubmitted for approval',
      description: `${shop.name} is back in the Super Admin queue.`,
      variant: 'success',
    });
  };

  const handleApproveStore = async (shop: Shop) => {
    const tempPassword = generateTempPassword();
    let emailSent = false;
    let emailError: string | undefined;
    let edgeInvoked = false;
    let ownerId = shop.ownerId;

    if (isSupabaseConfigured && shop.ownerEmail) {
      const edgeRes = await invokeAdminCreateStore({
        mode: 'approve',
        existingStoreId: shop.id,
        linkExistingAuthUser: true,
        ownerName: shop.name,
        ownerEmail: shop.ownerEmail,
        tempPassword,
        categoryLabel: shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop',
        registeredAddress: shop.address,
        mobileNumber: shop.phoneWhatsApp || shop.ownerPhone || '',
        shop,
      });
      edgeInvoked = edgeRes.invoked;
      if (edgeRes.success) {
        emailSent = Boolean(edgeRes.emailSent);
        emailError = edgeRes.emailError || undefined;
        ownerId = edgeRes.authUserId || ownerId;
      } else {
        emailError = edgeRes.emailError || edgeRes.error;
      }
    }

    const approvedShop: Shop = {
      ...shop,
      ownerId,
      approvalStatus: 'approved',
      rejectionReason: '',
      approvedAt: new Date().toISOString(),
      status: 'active',
      isOpen: true,
      mustChangePassword: true,
    };
    handleUpdateShop(approvedShop);

    if (!edgeInvoked && !emailSent && shop.ownerEmail) {
      const fallbackMail = await sendOnboardingWelcomeEmail({
        ownerEmail: shop.ownerEmail,
        ownerName: shop.name,
        shopName: shop.name,
        shopSlug: shop.slug,
        category: shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop',
        registeredAddress: shop.address,
        mobileNumber: shop.phoneWhatsApp || shop.ownerPhone || '',
        tempPassword,
      });
      emailSent = fallbackMail.sent;
      if (!emailError && !fallbackMail.sent) emailError = fallbackMail.note;
    }

    showToast({
      title: `${shop.name} Approved & Live!`,
      description: emailSent
        ? `Welcome email sent to ${shop.ownerEmail}.`
        : emailError || 'Store activated — share credentials via WhatsApp.',
      variant: emailSent ? 'success' : 'info',
    });

    return { ok: true, tempPassword, emailSent, emailError };
  };

  const handleRejectStore = async (shop: Shop, reason: string) => {
    const updated: Shop = {
      ...shop,
      approvalStatus: 'rejected',
      rejectionReason: reason,
      status: 'paused',
      isOpen: false,
    };
    handleUpdateShop(updated);
    showToast({
      title: `${shop.name} rejected`,
      description: 'The Sales Agent will see your reason and can resubmit.',
      variant: 'info',
    });
  };

  const handleResendWelcomeEmail = async (
    shop: Shop,
    options?: { tempPassword?: string }
  ) => {
    if (!shop.ownerEmail) {
      showToast({
        title: 'No owner email set',
        description: 'Add an owner email first before resending.',
        variant: 'error',
      });
      return { emailSent: false, note: 'Missing owner email.', emailError: 'Missing owner email.' };
    }
    const edgeRes = await invokeAdminCreateStore({
      mode: 'resend_welcome',
      existingStoreId: shop.id,
      ownerName: shop.name,
      ownerEmail: shop.ownerEmail,
      tempPassword: options?.tempPassword,
      categoryLabel: shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop',
      registeredAddress: shop.address,
      mobileNumber: shop.phoneWhatsApp || shop.ownerPhone || '',
      shop,
    });
    if (edgeRes.emailSent) {
      showToast({
        title: 'Welcome email sent!',
        description: `Sent to ${shop.ownerEmail}.`,
        variant: 'success',
      });
      return {
        emailSent: true,
        note: `Sent to ${shop.ownerEmail}`,
        emailError: undefined,
        smtpUserConfigured: edgeRes.smtpUserConfigured,
        smtpPassConfigured: edgeRes.smtpPassConfigured,
      };
    }

    if (edgeRes.invoked) {
      const exactErr =
        edgeRes.emailError || edgeRes.error || 'SMTP send failed without an error message.';
      showToast({
        title: 'Welcome email failed',
        description: exactErr,
        variant: 'error',
      });
      return {
        emailSent: false,
        note: exactErr,
        emailError: exactErr,
        smtpUserConfigured: edgeRes.smtpUserConfigured,
        smtpPassConfigured: edgeRes.smtpPassConfigured,
      };
    }

    const fallback = await sendOnboardingWelcomeEmail({
      ownerEmail: shop.ownerEmail,
      ownerName: shop.name,
      shopName: shop.name,
      shopSlug: shop.slug,
      category: shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop',
      registeredAddress: shop.address,
      mobileNumber: shop.phoneWhatsApp || shop.ownerPhone || '',
      tempPassword: options?.tempPassword,
    });
    showToast({
      title: fallback.sent ? 'Welcome email sent!' : 'Email not configured yet',
      description: edgeRes.emailError || fallback.note || 'Configure Gmail SMTP secrets to send live.',
      variant: fallback.sent ? 'success' : 'info',
    });
    return {
      emailSent: fallback.sent,
      note: edgeRes.emailError || fallback.note || '',
      emailError: edgeRes.emailError || fallback.note || undefined,
    };
  };

  const handleSubmitReview = async (payload: {
    storeId: string;
    orderId: string;
    customerName: string;
    customerPhone: string;
    rating: number;
    comment: string;
    tags: string[];
  }) => {
    const res = await submitStoreReview(payload);
    if (res.review) {
      setStoreReviews((prev) => [res.review!, ...prev]);
      showToast({
        title: 'Review submitted!',
        description: 'Thank you for rating your order.',
        variant: 'success',
      });
    }
    return res;
  };

  const handleDeleteReview = async (reviewId: string) => {
    await deleteStoreReview(reviewId);
    setStoreReviews((prev) => prev.filter((r) => r.id !== reviewId));
    showToast({ title: 'Review removed', variant: 'info' });
  };

  const handleSendNotice = async (params: {
    storeId: string;
    title: string;
    message: string;
    priority: NoticePriority;
    createdBy: string;
  }) => {
    const created = await createImprovementNotice(params);
    setImprovementNotices((prev) => [created, ...prev]);
    showToast({
      title: 'Notice sent to store owner',
      description: 'It will appear as a top banner in their Owner Dashboard.',
      variant: 'success',
    });
    return created;
  };

  const handleAcknowledgeNotice = (noticeId: string) => {
    void updateImprovementNoticeStatus(noticeId, 'acknowledged');
    setImprovementNotices((prev) =>
      prev.map((n) => (n.id === noticeId ? { ...n, status: 'acknowledged' } : n))
    );
    showToast({
      title: 'Notice acknowledged',
      description: 'Marked as Working On It.',
      variant: 'success',
    });
  };

  const handleCompleteForcedPasswordChange = useCallback(
    async (params: {
      shopId: string;
      currentPassword: string;
      newPassword: string;
    }): Promise<{ error?: string }> => {
      if (!currentUser) {
        return { error: 'Please sign in again to update your password.' };
      }

      if (isSupabaseConfigured) {
        const updatedShops = db.shops.map((s) =>
          s.id === params.shopId ? { ...s, mustChangePassword: false } : s
        );
        const res = await updateSupabasePasswordWithGateClear({
          email: currentUser.email,
          currentPassword: params.currentPassword,
          newPassword: params.newPassword,
          shops: updatedShops,
        });
        if (res.error || !res.user) {
          return { error: res.error || 'Could not update your password.' };
        }
        try {
          await clearShopMustChangePasswordInSupabase(params.shopId);
        } catch {
          // User metadata is already cleared; keep going smoothly
        }
        setDb((prev) => ({
          ...prev,
          shops: prev.shops.map((s) =>
            s.id === params.shopId ? { ...s, mustChangePassword: false } : s
          ),
        }));
        setCurrentUser({ ...res.user, mustChangePassword: false });
      } else {
        const localRes = updateUserPasswordAndClearGate(
          users,
          currentUser.id,
          params.currentPassword,
          params.newPassword
        );
        if (localRes.error || !localRes.user || !localRes.users) {
          return { error: localRes.error || 'Could not update your password.' };
        }
        setUsers(localRes.users);
        setDb((prev) => ({
          ...prev,
          shops: prev.shops.map((s) =>
            s.id === params.shopId ? { ...s, mustChangePassword: false } : s
          ),
        }));
        setCurrentUser(localRes.user);
      }

      showToast({
        title: 'Password updated!',
        description: `Welcome to your ${getPlatformSettingsSnapshot().brandName || 'Duklo'} dashboard.`,
        variant: 'success',
      });
      return {};
    },
    [currentUser, db.shops, users, showToast]
  );

  const handleUpdateShop = (updated: Shop) => {
    const prevSnapshot = db.shops.find((s) => s.id === updated.id);
    setDb((prev) => ({
      ...prev,
      shops: prev.shops.map((s) => (s.id === updated.id ? updated : s)),
      campaigns: prev.campaigns.map((c) =>
        c.shopId === updated.id
          ? { ...c, shopSlug: updated.slug, shopName: updated.name }
          : c
      ),
    }));
    if (isSupabaseConfigured) {
      void updateShopProfileInSupabase(updated)
        .then(() => {
          showToast({ title: 'Store changes saved', variant: 'success' });
        })
        .catch((err) => {
          if (prevSnapshot) {
            setDb((prev) => ({
              ...prev,
              shops: prev.shops.map((s) => (s.id === updated.id ? prevSnapshot : s)),
            }));
          }
          showToast({
            title: 'Failed to save store settings',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  // Load owner's support tickets when viewing Owner Dashboard
  useEffect(() => {
    if (!isSupabaseConfigured || isHydrating || route.view !== 'dashboard') return;
    const targetShop = db.shops.find((s) => s.slug === route.shopSlug);
    if (!targetShop) return;
    let active = true;
    void fetchSupportTicketsFromSupabase(targetShop.id)
      .then((list) => {
        if (active) setSupportTickets(list);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, [isHydrating, route.view, route.view === 'dashboard' ? route.shopSlug : '', db.shops]);

  const handleCreateSupportTicket = useCallback(
    async (ticket: SupportTicket) => {
      try {
        const res = await createSupportTicketInSupabase(ticket);
        setSupportTickets((prev) => [res.ticket, ...prev]);
        showToast({
          title: `Ticket #${res.ticket.ticketCode} submitted`,
          description: 'Track replies anytime in Support & Feedback.',
          variant: 'success',
        });
        return { ok: true, ticket: res.ticket, mode: res.mode };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not submit ticket.';
        showToast({ title: 'Ticket failed', description: msg, variant: 'error' });
        return { ok: false, error: msg };
      }
    },
    [showToast]
  );

  const handleUpdateSupportTicket = useCallback(
    async (ticketId: string, patch: { status: SupportTicketStatus; adminReply: string }) => {
      try {
        const res = await updateSupportTicketInSupabase(ticketId, patch);
        setSupportTickets((prev) =>
          prev.map((t) =>
            t.id === ticketId
              ? res.ticket || {
                  ...t,
                  status: patch.status,
                  adminReply: patch.adminReply,
                  updatedAt: new Date().toISOString(),
                }
              : t
          )
        );
        showToast({ title: 'Ticket updated', variant: 'success' });
      } catch (err) {
        showToast({
          title: 'Failed to update ticket',
          description: err instanceof Error ? err.message : 'Please try again.',
          variant: 'error',
        });
      }
    },
    [showToast]
  );

  const handleOverrideStoreEmail = useCallback(
    async (params: {
      shop: Shop;
      oldEmail: string;
      newEmail: string;
      reason: string;
      resetPassword: boolean;
      tempPassword?: string;
    }) => {
      const overrideResult = await invokeAdminUpdateStoreEmail({
        storeId: params.shop.id,
        ownerUserId: params.shop.ownerId,
        storeName: params.shop.name,
        storeSlug: params.shop.slug,
        oldEmail: params.oldEmail,
        newEmail: params.newEmail,
        reason: params.reason,
        resetPassword: params.resetPassword,
        tempPassword: params.tempPassword,
        updatedBy: currentUser?.email || 'admin',
      });

      if (!overrideResult.ok) {
        showToast({
          title: 'Email update failed',
          description: overrideResult.error || 'Please try again.',
          variant: 'error',
        });
        return { overrideResult };
      }

      setDb((prev) => ({
        ...prev,
        shops: prev.shops.map((s) =>
          s.id === params.shop.id
            ? {
                ...s,
                ownerEmail: params.newEmail,
                ...(params.resetPassword ? { mustChangePassword: true } : {}),
              }
            : s
        ),
      }));

      setUsers((prev) =>
        prev.map((u) => {
          // Strictly target ONLY the linked owner UUID (or owner of this exact slug in local mode)
          const matchesOwner = params.shop.ownerId
            ? u.id === params.shop.ownerId
            : u.role === 'owner' && u.shopSlug === params.shop.slug;
          if (!matchesOwner) return u;
          return {
            ...u,
            email: params.newEmail,
            ...(params.resetPassword && params.tempPassword && !isSupabaseConfigured
              ? {
                  passwordHash: hashPassword(params.tempPassword),
                  mustChangePassword: true,
                }
              : params.resetPassword
                ? { mustChangePassword: true }
                : {}),
          };
        })
      );

      if (overrideResult.auditLog) {
        setEmailAuditLogs((prev) => [overrideResult.auditLog!, ...prev]);
      }

      const supportEmail =
        resolveSiteSettings(db.siteSettings).contact.supportEmail || 'vikashometv91@gmail.com';
      const emailNotifications = overrideResult.emailSent
        ? renderStoreEmailUpdatedPreviews({
            shopName: params.shop.name,
            shopSlug: params.shop.slug,
            oldEmail: params.oldEmail,
            newEmail: params.newEmail,
            tempPassword: params.resetPassword
              ? overrideResult.tempPassword || params.tempPassword
              : undefined,
            reason: params.reason,
            supportEmail,
          })
        : await sendStoreEmailUpdatedNotifications({
            shopName: params.shop.name,
            shopSlug: params.shop.slug,
            oldEmail: params.oldEmail,
            newEmail: params.newEmail,
            tempPassword: params.resetPassword
              ? overrideResult.tempPassword || params.tempPassword
              : undefined,
            reason: params.reason,
            supportEmail,
          });

      showToast({
        title: `Email updated for ${params.shop.name}`,
        description: overrideResult.authUpdated
          ? overrideResult.emailSent
            ? 'Auth login, store record, audit log, and confirmation emails synced.'
            : 'Auth login, store record, and audit log synced.'
          : 'Store record updated & logged.',
        variant: 'success',
      });

      return {
        overrideResult,
        newEmailResult: emailNotifications.newEmailResult,
        oldEmailResult: emailNotifications.oldEmailResult,
      };
    },
    [currentUser?.email, db.siteSettings, showToast]
  );

  const handleDeleteShop = async (shopId: string): Promise<void> => {
    const target = db.shops.find((s) => s.id === shopId);
    if (!target) return;

    const removeFromLocalState = () => {
      setDb((prev) => ({
        ...prev,
        shops: prev.shops.filter((s) => s.id !== shopId),
        products: prev.products.filter((p) => p.shopId !== shopId),
        orders: prev.orders.filter((o) => o.shopId !== shopId),
        offers: prev.offers.filter((o) => o.shopId !== shopId),
        loyaltyAccounts: prev.loyaltyAccounts.filter((a) => a.shopId !== shopId),
        campaigns: prev.campaigns.filter((c) => c.shopId !== shopId),
      }));
      setReferrals((prev) =>
        prev.filter((r) => r.referrerStoreId !== shopId && r.refereeStoreId !== shopId)
      );
      setQrCodes((prev) =>
        prev.map((qr) =>
          qr.storeId === shopId
            ? {
                ...qr,
                storeId: null,
                storeSlug: undefined,
                storeName: undefined,
                tableNumber: null,
                status: 'unassigned',
                assignedAt: null,
              }
            : qr
        )
      );
      setUsers((prev) =>
        prev.filter((u) => !(u.role === 'owner' && u.shopSlug === target.slug))
      );
      if (currentUser?.role === 'owner' && currentUser.shopSlug === target.slug) {
        setCurrentUser(null);
      }
    };

    if (!isSupabaseConfigured) {
      removeFromLocalState();
      showToast({
        title: 'Store deleted (local mode)',
        description: `${target.name} removed locally and linked QR codes unlinked.`,
        variant: 'success',
      });
      return;
    }

    const res = await invokeAdminPermanentDelete({
      targetType: 'store',
      recordId: target.id,
      authUserId: target.ownerId,
      fallbackEmail: target.ownerEmail,
    });

    if (!res.success && !res.dbDeleted) {
      // Fall back to direct shop deletion if Edge Function is not yet deployed
      try {
        await deleteShopInSupabase(shopId);
        removeFromLocalState();
        showToast({
          title: 'Store deleted — Auth warning',
          description:
            res.error ||
            'Shop removed from DB, but deploy the admin-delete-user Edge Function to also delete the owner Auth login.',
          variant: 'warning',
        });
      } catch (err) {
        showToast({
          title: 'Could not delete store',
          description: res.error || (err instanceof Error ? err.message : 'Please try again.'),
          variant: 'error',
        });
      }
      return;
    }

    removeFromLocalState();
    if (res.warning || !res.authDeleted) {
      showToast({
        title: 'Store deleted with warning',
        description:
          res.warning ||
          'Database record deleted and QR codes unlinked, but owner Auth account deletion returned a warning.',
        variant: 'warning',
      });
    } else {
      showToast({
        title: 'Store permanently deleted',
        description: `${target.name}, owner login, and ${res.unlinkedQrCount || 0} QR link(s) cleared cleanly.`,
        variant: 'success',
      });
    }
  };

  const handleAddProduct = (product: Product) => {
    setDb((prev) => ({ ...prev, products: [product, ...prev.products] }));
    if (isSupabaseConfigured) {
      void createProductInSupabase(product)
        .then((saved) => {
          setDb((prev) => ({
            ...prev,
            products: prev.products.map((p) => (p.id === product.id ? saved : p)),
          }));
          showToast({ title: `${saved.name} added`, variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({
            ...prev,
            products: prev.products.filter((p) => p.id !== product.id),
          }));
          showToast({
            title: 'Could not add item',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleUpdateProduct = (updated: Product) => {
    const prevProduct = db.products.find((p) => p.id === updated.id);
    setDb((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (isSupabaseConfigured) {
      void updateProductInSupabase(updated)
        .then(() => {
          showToast({ title: 'Item updated', variant: 'success' });
        })
        .catch((err) => {
          if (prevProduct) {
            setDb((prev) => ({
              ...prev,
              products: prev.products.map((p) => (p.id === updated.id ? prevProduct : p)),
            }));
          }
          showToast({
            title: 'Could not update item',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleSyncProduct = (synced: Product) => {
    setDb((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === synced.id ? synced : p)),
    }));
  };

  const handleDeleteProduct = (productId: string) => {
    const prevProducts = db.products;
    setDb((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
    }));
    if (isSupabaseConfigured) {
      void deleteProductInSupabase(productId)
        .then(() => {
          showToast({ title: 'Item removed', variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, products: prevProducts }));
          showToast({
            title: 'Could not delete item',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    const prevOrders = db.orders;
    const prevProducts = db.products;
    const targetOrder = db.orders.find((o) => o.id === orderId);
    const shouldDeductOnDelivery =
      status === 'delivered' &&
      Boolean(targetOrder) &&
      targetOrder!.status !== 'delivered' &&
      !targetOrder!.stockDeducted;
    const shouldRestoreStock =
      status === 'cancelled' &&
      Boolean(targetOrder) &&
      targetOrder!.status !== 'cancelled' &&
      Boolean(targetOrder!.stockDeducted) &&
      !targetOrder!.stockRestored;

    setDb((prev) => {
      const nextOrders = prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status,
              ...(shouldDeductOnDelivery ? { stockDeducted: true } : {}),
              ...(shouldRestoreStock ? { stockRestored: true } : {}),
            }
          : o
      );
      if ((!shouldDeductOnDelivery && !shouldRestoreStock) || !targetOrder) {
        return { ...prev, orders: nextOrders };
      }

      const qtyMap = new Map<string, number>();
      for (const item of targetOrder.items) {
        qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.quantity);
      }

      const nextProducts = prev.products.map((p) => {
        const delta = qtyMap.get(p.id);
        if (!delta || !p.trackStock) return p;
        const currentQty = Math.max(0, Math.floor(Number(p.stockQty ?? 0)));
        if (shouldDeductOnDelivery) {
          const nextQty = Math.max(0, currentQty - delta);
          return {
            ...p,
            stockQty: nextQty,
            isAvailable: nextQty === 0 ? false : p.isAvailable ?? p.inStock,
            inStock: nextQty === 0 ? false : p.inStock,
          };
        }
        const nextQty = currentQty + delta;
        return {
          ...p,
          stockQty: nextQty,
          isAvailable: nextQty > 0,
          inStock: nextQty > 0,
        };
      });
      return { ...prev, orders: nextOrders, products: nextProducts };
    });

    if (isSupabaseConfigured) {
      void updateOrderStatusInSupabase(orderId, status)
        .then(async () => {
          if (shouldDeductOnDelivery) {
            const rpcRes = await deductOrRestoreOrderStock(orderId, false);
            if (targetOrder && rpcRes.ok && !rpcRes.skipped) {
              showToast({
                title: 'Order delivered & stock updated',
                description:
                  rpcRes.updatedProducts && rpcRes.updatedProducts > 0
                    ? `Deducted stock for ${rpcRes.updatedProducts} tracked item(s).`
                    : 'Inventory updated.',
                variant: 'success',
              });
            } else {
              showToast({ title: 'Order marked Delivered', variant: 'success' });
            }
          } else if (shouldRestoreStock) {
            await deductOrRestoreOrderStock(orderId, true);
            showToast({
              title: 'Order cancelled & stock restored',
              description: 'Previously deducted quantities have been added back.',
              variant: 'info',
            });
          } else {
            showToast({ title: 'Order status updated', variant: 'success' });
          }
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, orders: prevOrders, products: prevProducts }));
          showToast({
            title: 'Could not update order',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    } else if (shouldDeductOnDelivery) {
      showToast({
        title: 'Order delivered & stock deducted',
        variant: 'success',
      });
    } else if (shouldRestoreStock) {
      showToast({ title: 'Order cancelled & stock restored', variant: 'info' });
    }
  };

  const handleVerifyOrderPayment = (orderId: string) => {
    const prevOrders = db.orders;
    const target = db.orders.find((o) => o.id === orderId);
    const nextOrderStatus: OrderStatus | undefined =
      target && target.status === 'new' ? 'preparing' : undefined;

    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: 'paid' as OrderPaymentStatus,
              paymentRejectionNote: undefined,
              ...(nextOrderStatus ? { status: nextOrderStatus } : {}),
            }
          : o
      ),
    }));
    if (isSupabaseConfigured) {
      void updateOrderPaymentStatusInSupabase(orderId, 'paid', {
        nextOrderStatus,
      })
        .then((saved) => {
          if (saved) {
            setDb((prev) => ({
              ...prev,
              orders: prev.orders.map((o) => (o.id === orderId ? saved : o)),
            }));
          }
          showToast({
            title: 'Payment verified & marked Paid',
            description: nextOrderStatus
              ? 'Order moved straight to Kitchen / Ready to Pack.'
              : undefined,
            variant: 'success',
          });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, orders: prevOrders }));
          showToast({
            title: 'Could not verify payment',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    } else {
      showToast({
        title: 'Payment verified & marked Paid',
        description: nextOrderStatus ? 'Order moved straight to Kitchen / Ready to Pack.' : undefined,
        variant: 'success',
      });
    }
  };

  const handleRejectOrderPayment = (orderId: string, note?: string) => {
    const cleanNote = note?.trim() || 'UTR could not be matched. Please verify and share screenshot.';
    const prevOrders = db.orders;
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: 'rejected' as OrderPaymentStatus,
              paymentRejectionNote: cleanNote,
            }
          : o
      ),
    }));
    if (isSupabaseConfigured) {
      void updateOrderPaymentStatusInSupabase(orderId, 'rejected', {
        rejectionNote: cleanNote,
      })
        .then(() => {
          showToast({
            title: 'Payment marked as Rejected',
            description: 'Use Call or WhatsApp on the order card to follow up with the customer.',
            variant: 'info',
          });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, orders: prevOrders }));
          showToast({
            title: 'Could not reject payment',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    } else {
      showToast({
        title: 'Payment marked as Rejected',
        description: 'Use Call or WhatsApp on the order card to follow up with the customer.',
        variant: 'info',
      });
    }
  };

  const handleSaveSubscriptionPlan = (plan: SubscriptionPlanRecord) => {
    const prevPlans = db.subscriptionPlans;
    setDb((prev) => {
      const exists = prev.subscriptionPlans.some((p) => p.id === plan.id);
      return {
        ...prev,
        subscriptionPlans: exists
          ? prev.subscriptionPlans.map((p) => (p.id === plan.id ? plan : p))
          : [...prev.subscriptionPlans, plan],
      };
    });
    if (isSupabaseConfigured) {
      void upsertSubscriptionPlanInSupabase(plan)
        .then((saved) => {
          setDb((prev) => ({
            ...prev,
            subscriptionPlans: prev.subscriptionPlans.map((p) =>
              p.id === plan.id ? saved : p
            ),
          }));
          showToast({ title: `${saved.name} saved`, variant: 'success' });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : '';
          if (
            msg.toLowerCase().includes('subscription_plans') ||
            msg.toLowerCase().includes('does not exist') ||
            msg.toLowerCase().includes('schema cache')
          ) {
            showToast({
              title: 'Saved locally — Supabase migration pending',
              description: 'Run the updated supabase_schema.sql to sync plans to the database.',
              variant: 'info',
            });
          } else {
            setDb((prev) => ({ ...prev, subscriptionPlans: prevPlans }));
            showToast({
              title: 'Could not save plan',
              description: msg || 'Please try again.',
              variant: 'error',
            });
          }
        });
    } else {
      showToast({ title: `${plan.name} saved`, variant: 'success' });
    }
  };

  const handleCompleteSubscription = (
    shopId: string,
    plan: SubscriptionPlanRecord,
    payment: SubscriptionPayment
  ) => {
    const resolvedBillingCycle: 'monthly' | 'yearly' | undefined =
      plan.billingCycle === 'yearly'
        ? 'yearly'
        : plan.billingCycle === 'monthly'
          ? 'monthly'
          : undefined;
    setDb((prev) => ({
      ...prev,
      shops: prev.shops.map((s) =>
        s.id === shopId
          ? {
              ...s,
              plan: plan.billingCycle,
              planId: plan.id,
              billingCycle: resolvedBillingCycle,
              planExpiresAt: payment.periodEnd,
              status: 'active',
            }
          : s
      ),
      subscriptionPayments: [payment, ...prev.subscriptionPayments],
    }));

    const target = db.shops.find((s) => s.id === shopId);
    const isRemoteShopUuid = Boolean(
      target?.id &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.id)
    );
    if (isSupabaseConfigured && target && isRemoteShopUuid) {
      const updatedShop: Shop = {
        ...target,
        plan: plan.billingCycle,
        planId: plan.id,
        billingCycle: resolvedBillingCycle,
        planExpiresAt: payment.periodEnd,
        status: 'active',
      };
      void Promise.allSettled([
        updateShopProfileInSupabase(updatedShop),
        recordSubscriptionPaymentInSupabase(payment),
        payment.status === 'paid' && plan.priceInr > 0
          ? markReferralEligibleOnPaid(shopId)
          : Promise.resolve(),
      ]);
      if (payment.status === 'paid' && plan.priceInr > 0) {
        setReferrals((prev) =>
          prev.map((r) =>
            r.refereeStoreId === shopId && r.status === 'pending'
              ? { ...r, status: 'eligible', updatedAt: new Date().toISOString() }
              : r
          )
        );
      }
    }
  };

  const handleIncomingOrder = useCallback((incoming: Order) => {
    setDb((prev) => {
      if (prev.orders.some((o) => o.id === incoming.id)) return prev;
      return { ...prev, orders: [incoming, ...prev.orders] };
    });
  }, []);

  const handleOrderUpdated = useCallback((updated: Order) => {
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
    }));
  }, []);

  const handleOrderDeleted = useCallback((orderId: string) => {
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.filter((o) => o.id !== orderId),
    }));
  }, []);

  const handleSaveOffer = (offer: OfferTemplate) => {
    const prevOffers = db.offers;
    setDb((prev) => {
      const exists = prev.offers.some((o) => o.id === offer.id);
      return {
        ...prev,
        offers: exists
          ? prev.offers.map((o) => (o.id === offer.id ? offer : o))
          : [offer, ...prev.offers],
      };
    });
    if (isSupabaseConfigured) {
      void saveOfferInSupabase(offer)
        .then((saved) => {
          setDb((prev) => ({
            ...prev,
            offers: prev.offers.map((o) => (o.id === offer.id ? saved : o)),
          }));
          showToast({ title: 'Offer template saved', variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, offers: prevOffers }));
          showToast({
            title: 'Could not save offer',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleAddCampaign = (campaign: Campaign) => {
    setDb((prev) => ({
      ...prev,
      campaigns: [...prev.campaigns, campaign],
    }));
    if (isSupabaseConfigured) {
      void createCampaignInSupabase(campaign)
        .then((saved) => {
          setDb((prev) => ({
            ...prev,
            campaigns: prev.campaigns.map((c) => (c.id === campaign.id ? saved : c)),
          }));
          showToast({ title: 'Campaign published', variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({
            ...prev,
            campaigns: prev.campaigns.filter((c) => c.id !== campaign.id),
          }));
          showToast({
            title: 'Could not publish campaign',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleUpdateCampaign = (updated: Campaign) => {
    const prevCampaigns = db.campaigns;
    setDb((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((c) => (c.id === updated.id ? updated : c)),
    }));
    if (isSupabaseConfigured) {
      void updateCampaignInSupabase(updated)
        .then(() => {
          showToast({ title: 'Campaign updated', variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, campaigns: prevCampaigns }));
          showToast({
            title: 'Could not update campaign',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleDeleteCampaign = (campaignId: string) => {
    const prevCampaigns = db.campaigns;
    setDb((prev) => ({
      ...prev,
      campaigns: prev.campaigns.filter((c) => c.id !== campaignId),
    }));
    if (isSupabaseConfigured) {
      void deleteCampaignInSupabase(campaignId)
        .then(() => {
          showToast({ title: 'Campaign deleted', variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, campaigns: prevCampaigns }));
          showToast({
            title: 'Could not delete campaign',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handlePlaceOrder = async (payload: {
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
  }): Promise<Order> => {
    const shop = db.shops.find((s) => s.id === payload.shopId) || db.shops[0];
    const shopOrderCount = db.orders.filter((o) => o.shopId === shop.id).length;
    const normPhone = normalizePhone(payload.customerPhone);
    const initialPaymentStatus: OrderPaymentStatus =
      payload.paymentMethod === 'upi' ? 'pending_verification' : 'cod_pending';
    const idempotencyKey = payload.idempotencyKey || generateIdempotencyKey();

    // Prevent duplicate local/in-flight orders matching the same idempotency key
    const existingDuplicate = db.orders.find(
      (o) => o.idempotencyKey && o.idempotencyKey === idempotencyKey
    );
    if (existingDuplicate) {
      return existingDuplicate;
    }

    // Duplicate 12-digit UTR protection (checked locally before DB insert & enforced by unique partial index)
    if (payload.paymentMethod === 'upi') {
      const normalizedUtr = (payload.utrNumber || '').trim().replace(/[\s-]+/g, '');
      if (!/^\d{12}$/.test(normalizedUtr)) {
        throw new Error('Please enter the valid 12-digit UTR number from your UPI app');
      }
      if (!isSupabaseConfigured && db.orders.some((o) => o.utrNumber === normalizedUtr)) {
        throw new Error(
          'This 12-digit UTR number has already been used for another order. Please check and enter a unique transaction UTR.'
        );
      }
    }

    const orderDistanceKm = getShopDistanceKm(shop, customerLocation);

    // Live Supabase path with server-side authoritative price, fee & loyalty recalculation
    if (isSupabaseConfigured) {
      let savedOrder: Order;
      try {
        savedOrder = await placeOrderInSupabase({
          shopId: shop.id,
          shopSlug: shop.slug,
          existingOrderCount: shopOrderCount,
          idempotencyKey,
          customerName: payload.customerName,
          customerPhone: normPhone,
          customerAddress: payload.customerAddress,
          deliveryLat: payload.deliveryLat,
          deliveryLng: payload.deliveryLng,
          tableNumber:
            payload.fulfillmentType === 'dine_in' ? payload.tableNumber?.trim() || undefined : undefined,
          fulfillmentType: payload.fulfillmentType,
          paymentMethod: payload.paymentMethod,
          utrNumber: payload.utrNumber,
          requestedItems: payload.items.map(({ product, quantity, variantId }) => ({
            productId: product.id,
            quantity,
            ...(variantId ? { variantId } : {}),
          })),
          distanceKm: orderDistanceKm,
          requestedRedeemPoints: payload.loyaltyPointsRedeemed,
          promoCode: payload.promoCode,
          discountAmount: payload.discountAmount,
          notes: payload.notes,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to place your order right now.';
        console.error('[handlePlaceOrder] Supabase order insert failed:', err);
        showToast({
          title: 'Order could not be placed',
          description: message,
          variant: 'error',
        });
        throw err;
      }

      // Trigger background Web Push notification for merchant Soundbox devices
      triggerNewOrderPushAlert({
        storeId: shop.id,
        orderId: savedOrder.id,
        orderCode: savedOrder.orderCode,
      });

      // Smart Fair Waiter Auto-Assignment strictly for Restaurant Dine-In Table QR Orders (non-blocking rush fallback)
      const dineInTableNumber =
        payload.fulfillmentType === 'dine_in' ? payload.tableNumber?.trim() || '' : '';
      if (
        shop.businessType === 'restaurant' &&
        payload.fulfillmentType === 'dine_in' &&
        Boolean(dineInTableNumber)
      ) {
        void autoAssignWaiterOnTableOrder({
          storeId: shop.id,
          fulfillmentType: payload.fulfillmentType,
          tableNumber: dineInTableNumber,
          orderId: savedOrder.id,
          localTables: tableQrCodes,
        }).then((res) => {
          setTableQrCodes(res.updatedTables);
        });
      }

      // Stock is NOT deducted on order placement — only when marked 'delivered'
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.some((o) => o.id === savedOrder.id)
          ? prev.orders
          : [savedOrder, ...prev.orders],
      }));
      showToast({
        title: `Order ${savedOrder.orderCode} placed`,
        description: savedOrder.queuePosition
          ? `Queue #Q-${String(savedOrder.queuePosition).padStart(2, '0')} · Est. ~${savedOrder.estimatedWaitMins || 20} mins`
          : undefined,
        variant: 'success',
      });
      return savedOrder;
    }

    // Local demo fallback path (also runs safety recalculation against local catalog)
    const existingAcct = db.loyaltyAccounts.find(
      (a) => a.shopId === shop.id && normalizePhone(a.customerPhone) === normPhone
    );
    const safeTotals = computeSafeOrderTotals({
      authoritativeProducts: db.products.filter((p) => p.shopId === shop.id),
      requestedItems: payload.items.map(({ product, quantity, variantId }) => ({
        productId: product.id,
        quantity,
        ...(variantId ? { variantId } : {}),
      })),
      deliverySettings: shop.deliverySettings,
      loyaltySettings: shop.loyaltySettings,
      fulfillmentType: payload.fulfillmentType,
      distanceKm: orderDistanceKm,
      availableLoyaltyPoints: existingAcct?.pointsBalance || 0,
      requestedRedeemPoints: payload.loyaltyPointsRedeemed,
    });

    const now = new Date();
    const nowIso = now.toISOString();
    const orderCode = generateOrderCode(shop.slug, shopOrderCount);
    const queueDate = getIstQueueDate(now);
    const queuePosition = computeNextQueuePosition(db.orders, shop.id, now);
    const estimatedWaitMins = estimateWaitMinutes(
      queuePosition - 1,
      shop.deliverySettings.estimatedTimeMinutes,
      shop.busyModeExtraMins || 0
    );
    const newOrder: Order = {
      id: `ord-${Date.now()}`,
      orderCode,
      shopId: shop.id,
      customerName: payload.customerName,
      customerPhone: normPhone,
      customerAddress: payload.customerAddress,
      deliveryLat: payload.deliveryLat,
      deliveryLng: payload.deliveryLng,
      tableNumber:
        payload.fulfillmentType === 'dine_in' ? payload.tableNumber?.trim() || undefined : undefined,
      fulfillmentType: payload.fulfillmentType,
      paymentMethod: payload.paymentMethod,
      paymentStatus: initialPaymentStatus,
      utrNumber: payload.paymentMethod === 'upi' ? payload.utrNumber : undefined,
      status: 'new',
      items: safeTotals.items,
      subtotal: safeTotals.subtotal,
      deliveryFee: safeTotals.deliveryFee,
      loyaltyPointsRedeemed: safeTotals.loyaltyPointsRedeemed,
      loyaltyDiscount: safeTotals.loyaltyDiscount,
      loyaltyPointsEarned: safeTotals.loyaltyPointsEarned,
      totalAmount: safeTotals.totalAmount,
      notes: payload.notes,
      idempotencyKey,
      queuePosition,
      estimatedWaitMins,
      queueDate,
      createdAt: nowIso,
    };

    setDb((prev) => {
      const accounts = [...prev.loyaltyAccounts];
      const idx = accounts.findIndex(
        (a) => a.shopId === shop.id && normalizePhone(a.customerPhone) === normPhone
      );
      const netDelta = safeTotals.loyaltyPointsEarned - safeTotals.loyaltyPointsRedeemed;

      const newTxs = [];
      if (safeTotals.loyaltyPointsRedeemed > 0) {
        newTxs.push({
          id: `tx-r-${Date.now()}`,
          orderCode,
          pointsDelta: -safeTotals.loyaltyPointsRedeemed,
          reason: `Redeemed on order ${orderCode}`,
          createdAt: nowIso,
        });
      }
      if (safeTotals.loyaltyPointsEarned > 0) {
        newTxs.push({
          id: `tx-e-${Date.now() + 1}`,
          orderCode,
          pointsDelta: safeTotals.loyaltyPointsEarned,
          reason: `Earned on order ${orderCode}`,
          createdAt: nowIso,
        });
      }

      if (idx >= 0) {
        const cur = accounts[idx];
        accounts[idx] = {
          ...cur,
          customerName: payload.customerName,
          pointsBalance: Math.max(0, cur.pointsBalance + netDelta),
          lifetimeEarned: cur.lifetimeEarned + safeTotals.loyaltyPointsEarned,
          lifetimeRedeemed: cur.lifetimeRedeemed + safeTotals.loyaltyPointsRedeemed,
          transactions: [...newTxs, ...cur.transactions],
          updatedAt: nowIso,
        };
      } else if (safeTotals.loyaltyPointsEarned > 0) {
        accounts.unshift({
          shopId: shop.id,
          customerPhone: normPhone,
          customerName: payload.customerName,
          pointsBalance: safeTotals.loyaltyPointsEarned,
          lifetimeEarned: safeTotals.loyaltyPointsEarned,
          lifetimeRedeemed: 0,
          transactions: newTxs,
          updatedAt: nowIso,
        });
      }

      const updatedProducts = prev.products.map((prod) => {
        if (!prod.trackStock || prod.shopId !== shop.id) return prod;
        const ordered = safeTotals.items.filter((it) => it.productId === prod.id);
        if (ordered.length === 0) return prod;
        const totalOrderedQty = ordered.reduce((sum, it) => sum + it.quantity, 0);
        const unitVal = typeof prod.unitValue === 'number' && prod.unitValue > 0 ? prod.unitValue : 1;
        const currentQty =
          typeof prod.stockQuantity === 'number' ? prod.stockQuantity : Number(prod.stockQty ?? 0);
        const nextQty = Math.max(0, Math.round((currentQty - totalOrderedQty * unitVal) * 1000) / 1000);
        const nextAvailable = nextQty >= unitVal - 1e-9 && nextQty > 0;
        return {
          ...prod,
          stockQuantity: nextQty,
          stockQty: Math.floor(nextQty),
          inStock: nextAvailable,
          isInStock: nextAvailable,
          isAvailable: nextAvailable,
        };
      });

      return {
        ...prev,
        products: updatedProducts,
        orders: [newOrder, ...prev.orders],
        loyaltyAccounts: accounts,
      };
    });

    showToast({
      title: `Order ${newOrder.orderCode} placed`,
      variant: 'success',
    });
    return newOrder;
  };

  const handlePlaceSplitOrder = async (input: SplitOrderSubmitInput): Promise<Order[]> => {
    const normPhone = normalizePhone(input.customerPhone);
    saveLastCustomerPhone(normPhone);
    const groups = groupCartByStore(
      input.cart,
      db.shops,
      customerLocation,
      input.fulfillmentType === 'self_pickup' ? 'self_pickup' : 'home_delivery'
    );
    if (groups.length === 0) {
      throw new Error('Your cart is empty.');
    }

    const groupOrderId = generateGroupOrderId(db.orders.length);
    const createdOrders: Order[] = [];

    for (let idx = 0; idx < groups.length; idx++) {
      const group = groups[idx];
      const shop = db.shops.find((s) => s.id === group.storeId);
      if (!shop) continue;
      const subOrderCode = buildSubOrderCode(groupOrderId, idx);
      const pm: PaymentMethod = input.paymentByStore[group.storeId] || 'upi';
      const initialPaymentStatus: OrderPaymentStatus =
        pm === 'upi' ? 'pending_verification' : 'cod_pending';

      const groupDistanceKm = getShopDistanceKm(shop, customerLocation);
      if (isSupabaseConfigured) {
        let savedOrder: Order;
        try {
          savedOrder = await placeOrderInSupabase({
            shopId: shop.id,
            shopSlug: shop.slug,
            existingOrderCount: db.orders.filter((o) => o.shopId === shop.id).length,
            customOrderCode: subOrderCode,
            groupOrderId,
            idempotencyKey: generateIdempotencyKey(),
            customerName: input.customerName,
            customerPhone: normPhone,
            customerAddress: input.customerAddress,
            deliveryLat: input.deliveryLat,
            deliveryLng: input.deliveryLng,
            fulfillmentType: input.fulfillmentType,
            paymentMethod: pm,
            allowPendingUtr: true,
            requestedItems: group.items.map(({ product, quantity, variantId }) => ({
              productId: product.id,
              quantity,
              ...(variantId ? { variantId } : {}),
            })),
            distanceKm: groupDistanceKm,
            requestedRedeemPoints: 0,
            notes: input.notes,
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unable to place your combined order right now.';
          console.error('[handlePlaceSplitOrder] Supabase sub-order insert failed:', err);
          showToast({
            title: `Order failed for ${shop.name}`,
            description: message,
            variant: 'error',
          });
          throw err;
        }
        triggerNewOrderPushAlert({
          storeId: shop.id,
          orderId: savedOrder.id,
          orderCode: savedOrder.orderCode,
        });
        createdOrders.push(savedOrder);
      } else {
        const safeTotals = computeSafeOrderTotals({
          authoritativeProducts: db.products.filter((p) => p.shopId === shop.id),
          requestedItems: group.items.map(({ product, quantity, variantId }) => ({
            productId: product.id,
            quantity,
            ...(variantId ? { variantId } : {}),
          })),
          deliverySettings: shop.deliverySettings,
          loyaltySettings: shop.loyaltySettings,
          fulfillmentType: input.fulfillmentType,
          distanceKm: groupDistanceKm,
          availableLoyaltyPoints: 0,
          requestedRedeemPoints: 0,
        });
        createdOrders.push({
          id: `ord-${Date.now()}-${idx}`,
          orderCode: subOrderCode,
          groupOrderId,
          shopId: shop.id,
          customerName: input.customerName,
          customerPhone: normPhone,
          customerAddress: input.customerAddress,
          deliveryLat: input.deliveryLat,
          deliveryLng: input.deliveryLng,
          fulfillmentType: input.fulfillmentType,
          paymentMethod: pm,
          paymentStatus: initialPaymentStatus,
          status: 'new',
          items: safeTotals.items,
          subtotal: safeTotals.subtotal,
          deliveryFee: safeTotals.deliveryFee,
          loyaltyPointsRedeemed: 0,
          loyaltyDiscount: 0,
          loyaltyPointsEarned: safeTotals.loyaltyPointsEarned,
          totalAmount: safeTotals.totalAmount,
          notes: input.notes,
          createdAt: new Date().toISOString(),
        });
      }
    }

    if (createdOrders.length === 0) {
      throw new Error('Could not create orders for the selected stores.');
    }

    setDb((prev) => ({
      ...prev,
      orders: [
        ...createdOrders.filter((co) => !prev.orders.some((o) => o.id === co.id)),
        ...prev.orders,
      ],
    }));
    showToast({
      title: `Combined Order #${groupOrderId} placed`,
      description: `Split cleanly across ${createdOrders.length} stores.`,
      variant: 'success',
    });
    return createdOrders;
  };

  const handleSubmitOrderUtr = async (
    orderId: string,
    utrNumber: string
  ): Promise<Order | void> => {
    const cleanUtr = utrNumber.trim();
    if (!/^\d{12}$/.test(cleanUtr)) {
      throw new Error('Enter a valid 12-digit UTR number.');
    }
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? { ...o, utrNumber: cleanUtr, paymentStatus: 'pending_verification' }
          : o
      ),
    }));
    if (isSupabaseConfigured) {
      try {
        const updated = await submitOrderUtrInSupabase(orderId, cleanUtr);
        if (updated) {
          setDb((prev) => ({
            ...prev,
            orders: prev.orders.map((o) => (o.id === orderId ? updated : o)),
          }));
          showToast({ title: 'UPI UTR proof saved', variant: 'success' });
          return updated;
        }
      } catch {
        showToast({
          title: 'UTR saved locally',
          description: 'Your payment reference will sync automatically when online.',
          variant: 'info',
        });
        return;
      }
    }
    showToast({ title: 'UPI UTR proof submitted', variant: 'success' });
  };

  const handleSaveSiteSettings = async (settings: SiteSettings) => {
    if (isSupabaseConfigured) {
      try {
        const saved = await saveSiteSettingsInSupabase(settings);
        setDb((prev) => ({ ...prev, siteSettings: saved }));
        showToast({
          title: 'Site & contact settings saved',
          description: 'Live on /contact, legal pages, and the demo video popup.',
          variant: 'success',
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save site settings.';
        showToast({
          title: 'Could not save to Supabase',
          description: msg,
          variant: 'error',
        });
        throw err;
      }
    }
    setDb((prev) => ({ ...prev, siteSettings: settings }));
    showToast({
      title: 'Site & contact settings saved',
      description: 'Updated on /contact, legal pages, and the demo video popup.',
      variant: 'success',
    });
  };

  const handleResetDemo = () => {
    setDb(resetDatabase());
    const freshUsers = resetUsers();
    setUsers(freshUsers);
    if (currentUser) {
      const match = freshUsers.find((u) => u.id === currentUser.id) || null;
      setCurrentUser(match);
    }
    showToast({ title: 'Demo data reset', variant: 'info' });
  };

  if (isHydrating && isSupabaseConfigured) {
    if (route.view === 'storefront') return <StorefrontSkeleton />;
    return <DukloStartupSplash label="Checking your Duklo session..." />;
  }

  return (
    <>
      {route.view === 'landing' && (
        <LandingPage
          shops={db.shops}
          products={db.products}
          orders={db.orders}
          campaigns={db.campaigns}
          subscriptionPlans={db.subscriptionPlans}
          siteSettings={db.siteSettings}
          currentUser={currentUser}
          customerLocation={customerLocation}
          onUpdateCustomerLocation={handleUpdateCustomerLocation}
          reviews={storeReviews}
          onSignOut={handleSignOut}
          onNavigate={navigate}
        />
      )}

      <Suspense fallback={<DashboardSkeleton label="Loading..." />}>
      {route.view === 'qr_redirect' && (
        <QrRedirectPage code={route.code} shops={db.shops} onNavigate={navigate} />
      )}

      {route.view === 'sales_portal' && (
        <SalesAgentPortal
          agents={salesAgents}
          shops={db.shops}
          qrCodes={qrCodes}
          onQrCodesChange={setQrCodes}
          tableQrCodes={tableQrCodes}
          tableQrMigrationMissing={tableQrMigrationMissing}
          onTableQrCodesChange={setTableQrCodes}
          subscriptionPlans={db.subscriptionPlans}
          onSubmitStoreForApproval={handleSubmitStoreForApproval}
          onResubmitStore={handleResubmitStore}
          onUpdateShop={handleUpdateShop}
          onNavigate={navigate}
          realtimeStatus={globalRealtimeStatus}
        />
      )}

      {route.view === 'get_started' && (
        <GetStartedPage
          shops={db.shops}
          subscriptionPlans={db.subscriptionPlans}
          siteSettings={db.siteSettings}
          referralSettings={referralSettings}
          initialPlanId={route.planId}
          initialBilling={route.billing}
          initialThemeId={route.themeId}
          initialReferralCode={route.referralCode}
          onCompleteOnboarding={handleCompleteOnboarding}
          onNavigate={navigate}
        />
      )}

      {route.view === 'auth' && (
        <AuthPage
          key={route.mode || 'login'}
          initialMode={route.mode}
          initialError={route.mode === 'forgot' ? authCallbackError : ''}
          redirectTo={route.redirectTo}
          users={users}
          shops={db.shops}
          currentUser={currentUser}
          onAuthSuccess={(user, nextUsers, redirectTarget) => {
            setAuthCallbackError('');
            handleAuthSuccess(user, nextUsers, redirectTarget);
          }}
          onSignOut={handleSignOut}
          onNavigate={(nextRoute) => {
            setAuthCallbackError('');
            navigate(nextRoute);
          }}
        />
      )}

      {(route.view === 'developer' ||
        route.view === 'privacy' ||
        route.view === 'terms' ||
        route.view === 'refund-policy' ||
        route.view === 'contact') && (
        <LegalAndDeveloperPage
          page={route.view}
          siteSettings={db.siteSettings}
          onNavigate={navigate}
        />
      )}

      {route.view === 'unsubscribe' && <UnsubscribePage onNavigate={navigate} />}

      {route.view === 'delete-data' && <DeleteDataPage onNavigate={navigate} />}

      {route.view === 'admin' && (
        currentUser?.role === 'admin' ? (
          <AdminDashboard
            shops={db.shops}
            products={db.products}
            orders={db.orders}
            campaigns={db.campaigns}
            subscriptionPlans={db.subscriptionPlans}
            subscriptionPayments={db.subscriptionPayments}
            users={users}
            currentUser={currentUser}
            initialTab={route.tab}
            accountsLoading={accountsLoading}
            accountsRpcMissing={accountsRpcMissing}
            accountsError={accountsError}
            onRefreshAccounts={refreshAdminAccounts}
            onAssignShopOwner={handleAssignShopOwner}
            onSignOut={handleSignOut}
            onAddShop={handleAddShop}
            onUpdateShop={handleUpdateShop}
            onDeleteShop={handleDeleteShop}
            onSaveSubscriptionPlan={handleSaveSubscriptionPlan}
            onUsersChange={setUsers}
            onCurrentUserChange={setCurrentUser}
            onAddCampaign={handleAddCampaign}
            onUpdateCampaign={handleUpdateCampaign}
            onDeleteCampaign={handleDeleteCampaign}
            siteSettings={db.siteSettings}
            onSaveSiteSettings={handleSaveSiteSettings}
            onResetDemoData={handleResetDemo}
            onNavigate={navigate}
            supportTickets={supportTickets}
            emailAuditLogs={emailAuditLogs}
            onUpdateSupportTicket={handleUpdateSupportTicket}
            onOverrideStoreEmail={handleOverrideStoreEmail}
            salesAgents={salesAgents}
            qrCodes={qrCodes}
            qrMigrationMissing={qrMigrationMissing}
            onQrCodesChange={setQrCodes}
            onRefreshQrCodes={refreshQrCodes}
            tableQrCodes={tableQrCodes}
            tableQrMigrationMissing={tableQrMigrationMissing}
            onTableQrCodesChange={setTableQrCodes}
            storeReviews={storeReviews}
            improvementNotices={improvementNotices}
            onCreateAgent={handleCreateAgent}
            onUpdateAgent={handleUpdateAgent}
            onDeleteAgent={handleDeleteAgent}
            onResendInviteEmail={handleResendAgentInviteEmail}
            referralSettings={referralSettings}
            referrals={referrals}
            onSaveReferralSettings={handleSaveReferralSettings}
            onUpdateReferral={handleUpdateReferral}
            onApproveStore={handleApproveStore}
            onRejectStore={handleRejectStore}
            onDeleteReview={handleDeleteReview}
            onSendNotice={handleSendNotice}
            onResendWelcomeEmail={handleResendWelcomeEmail}
            realtimeStatus={globalRealtimeStatus}
          />
        ) : (
          <AdminLoginGate
            users={users}
            currentUser={currentUser}
            onAdminAuthSuccess={(user, nextUsers) => {
              if (nextUsers) setUsers(nextUsers);
              setCurrentUser(user);
              navigate({ view: 'admin', tab: route.tab || 'overview' });
            }}
            onSignOut={handleSignOut}
            onNavigate={navigate}
          />
        )
      )}

      {route.view === 'owner_login' && (() => {
        const targetShop = db.shops.find((s) => s.slug === route.shopSlug);
        if (!targetShop) {
          return (
            <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">Store not found</h1>
              <p className="mt-2 text-sm text-[#4B5563]">
                No store is registered under <span className="font-mono">/{route.shopSlug}</span>.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Back to {brandSettings.brandName}
              </button>
            </div>
          );
        }
        if (isStorePendingApproval(targetShop) || isStoreRejected(targetShop)) {
          return (
            <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">
                Store activation pending approval
              </h1>
              <p className="mt-2 max-w-md text-sm text-[#4B5563]">
                <strong>{targetShop.name}</strong> owner login is paused until {brandSettings.brandName} Super Admin reviews and approves this store.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Back to {brandSettings.brandName}
              </button>
            </div>
          );
        }
        return (
          <ShopOwnerLogin
            shop={targetShop}
            users={users}
            currentUser={currentUser}
            onAuthSuccess={(user, nextUsers) => {
              if (nextUsers) setUsers(nextUsers);
              setCurrentUser(user);
              if (route.upgradePlanId) {
                navigate({
                  view: 'dashboard',
                  shopSlug: targetShop.slug,
                  tab: 'subscription',
                  upgradePlanId: route.upgradePlanId,
                  billing: route.billing,
                });
              } else {
                navigate({ view: 'dashboard', shopSlug: targetShop.slug, tab: 'orders' });
              }
            }}
            onSignOut={handleSignOut}
            onNavigate={navigate}
          />
        );
      })()}

      {route.view === 'dashboard' && (() => {
        const requestedSlug = route.shopSlug || db.shops[0]?.slug;
        const activeShop = db.shops.find((s) => s.slug === requestedSlug);
        if (!activeShop) {
          return (
            <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">Store not found</h1>
              <p className="mt-2 text-sm text-[#4B5563]">
                No store is registered under <span className="font-mono">/{requestedSlug || ''}</span>.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Back to {brandSettings.brandName}
              </button>
            </div>
          );
        }
        const canAccess =
          currentUser?.role === 'owner' &&
          (currentUser.shopSlug === activeShop.slug ||
            Boolean(activeShop.ownerId && activeShop.ownerId === currentUser.id));

        if (!canAccess) {
          return <DashboardSkeleton label="Redirecting to your panel..." />;
        }

        return (
          <OwnerDashboard
            key={activeShop.id}
            shops={db.shops}
            activeShop={activeShop}
            initialTab={route.tab}
            upgradePlanId={route.upgradePlanId}
            billing={route.billing}
            products={db.products.filter((p) => p.shopId === activeShop.id)}
            orders={db.orders.filter((o) => o.shopId === activeShop.id)}
            offers={db.offers.filter((o) => o.shopId === activeShop.id)}
            loyaltyAccounts={db.loyaltyAccounts.filter((a) => a.shopId === activeShop.id)}
            subscriptionPlans={db.subscriptionPlans}
            subscriptionPayments={db.subscriptionPayments}
            currentUser={currentUser}
            onSignOut={handleSignOut}
            onNavigate={navigate}
            onUpdateShop={handleUpdateShop}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onSyncProduct={handleSyncProduct}
            onDeleteProduct={handleDeleteProduct}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onVerifyOrderPayment={handleVerifyOrderPayment}
            onRejectOrderPayment={handleRejectOrderPayment}
            onCompleteSubscription={handleCompleteSubscription}
            onIncomingOrder={handleIncomingOrder}
            onOrderUpdated={handleOrderUpdated}
            onOrderDeleted={handleOrderDeleted}
            onSaveOffer={handleSaveOffer}
            onCompleteForcedPasswordChange={handleCompleteForcedPasswordChange}
            supportTickets={supportTickets.filter(
              (t) => t.storeId === activeShop.id || t.storeSlug === activeShop.slug
            )}
            supportWhatsAppNumber={resolveSiteSettings(db.siteSettings).contact.whatsappNumber}
            onCreateSupportTicket={handleCreateSupportTicket}
            reviews={storeReviews.filter((r) => r.storeId === activeShop.id)}
            improvementNotices={improvementNotices.filter((n) => n.storeId === activeShop.id)}
            onAcknowledgeNotice={handleAcknowledgeNotice}
            referralSettings={referralSettings}
            referrals={referrals.filter((r) => r.referrerStoreId === activeShop.id)}
            tableQrCodes={tableQrCodes}
            tableQrMigrationMissing={tableQrMigrationMissing}
            onTableQrCodesChange={setTableQrCodes}
          />
        );
      })()}

      {route.view === 'storefront' && (() => {
        const shop = db.shops.find((s) => s.slug === route.shopSlug);
        if (!shop) {
          return (
            <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">Store not found</h1>
              <p className="mt-2 text-sm text-[#4B5563]">
                No store is registered under <span className="font-mono">/{route.shopSlug}</span>.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Back to {brandSettings.brandName}
              </button>
            </div>
          );
        }
        if (isStoreBanned(shop)) {
          return (
            <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">
                This store is currently unavailable
              </h1>
              <p className="mt-2 max-w-md text-sm text-[#4B5563]">
                Ordering for <strong>{shop.name}</strong> has been temporarily suspended by {brandSettings.brandName}.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Browse Other Nearby Stores
              </button>
            </div>
          );
        }
        if (isStorePendingApproval(shop) || isStoreRejected(shop)) {
          return (
            <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">
                Store activation pending approval
              </h1>
              <p className="mt-2 max-w-md text-sm text-[#4B5563]">
                <strong>{shop.name}</strong> is being verified by {brandSettings.brandName} Admin and will go live shortly.
              </p>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Explore Live Stores
              </button>
            </div>
          );
        }
        return (
          <CustomerStorefront
            key={`${shop.id}-${route.tableNumber || 'std'}`}
            shop={shop}
            products={db.products.filter((p) => p.shopId === shop.id)}
            allShops={db.shops.filter((s) => !isStoreBanned(s) && !isStorePendingApproval(s) && !isStoreRejected(s))}
            allProducts={db.products}
            customerLocation={customerLocation}
            sharedCart={sharedCart}
            onChangeSharedCart={setSharedCart}
            loyaltyAccounts={db.loyaltyAccounts}
            offers={db.offers.filter((o) => o.shopId === shop.id)}
            reviews={storeReviews.filter((r) => r.storeId === shop.id)}
            tableNumberFromUrl={route.tableNumber}
            initialProductId={route.productId}
            initialCategory={route.category}
            initialPromoCode={route.promoCode}
            onPlaceOrder={handlePlaceOrder}
            onPlaceSplitOrder={handlePlaceSplitOrder}
            onSubmitOrderUtr={handleSubmitOrderUtr}
            onNavigate={navigate}
          />
        );
      })()}

      {route.view === 'staff_login' && (() => {
        const shop = db.shops.find((s) => s.slug === route.shopSlug);
        if (!shop) {
          return (
            <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
              <SnapOrderLogo size="md" />
              <h1 className="mt-6 text-2xl font-bold text-[#111827]">Store not found</h1>
              <button
                type="button"
                onClick={() => navigate({ view: 'landing' })}
                className="mt-6 rounded-full btn-brand-orange px-6 py-2.5 text-sm font-bold cursor-pointer"
              >
                Back to {brandSettings.brandName}
              </button>
            </div>
          );
        }
        return (
          <StaffLoginPage
            shop={shop}
            onStaffAuthenticated={(member) => setActiveStaff(member)}
            onNavigate={navigate}
          />
        );
      })()}

      {route.view === 'chef_kds' && (() => {
        const shop = db.shops.find((s) => s.slug === route.shopSlug);
        if (!shop) return <DashboardSkeleton label="Store not found..." />;
        const sessionStaff =
          activeStaff?.storeId === shop.id ? activeStaff : loadStaffSession(shop.id);
        const isOwnerOrAdmin =
          currentUser?.role === 'admin' ||
          (currentUser?.role === 'owner' &&
            (currentUser.shopSlug === shop.slug ||
              Boolean(shop.ownerId && shop.ownerId === currentUser.id)));
        if (!sessionStaff && !isOwnerOrAdmin) {
          return (
            <StaffLoginPage
              shop={shop}
              onStaffAuthenticated={(member) => setActiveStaff(member)}
              onNavigate={navigate}
            />
          );
        }
        return (
          <ChefDashboard
            shop={shop}
            orders={db.orders.filter((o) => o.shopId === shop.id)}
            activeStaff={sessionStaff}
            canSwitchToOwner={isOwnerOrAdmin}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onOrderUpdated={handleOrderUpdated}
            onIncomingOrder={handleIncomingOrder}
            onNavigate={navigate}
          />
        );
      })()}

      {route.view === 'waiter_panel' && (() => {
        const shop = db.shops.find((s) => s.slug === route.shopSlug);
        if (!shop) return <DashboardSkeleton label="Store not found..." />;
        const sessionStaff =
          activeStaff?.storeId === shop.id ? activeStaff : loadStaffSession(shop.id);
        const isOwnerOrAdmin =
          currentUser?.role === 'admin' ||
          (currentUser?.role === 'owner' &&
            (currentUser.shopSlug === shop.slug ||
              Boolean(shop.ownerId && shop.ownerId === currentUser.id)));
        if (!sessionStaff && !isOwnerOrAdmin) {
          return (
            <StaffLoginPage
              shop={shop}
              onStaffAuthenticated={(member) => setActiveStaff(member)}
              onNavigate={navigate}
            />
          );
        }
        return (
          <WaiterDashboard
            shop={shop}
            orders={db.orders.filter((o) => o.shopId === shop.id)}
            activeStaff={sessionStaff}
            tableQrCodes={tableQrCodes}
            onTableQrCodesChange={setTableQrCodes}
            canSwitchToOwner={isOwnerOrAdmin}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onOrderUpdated={handleOrderUpdated}
            onNavigate={navigate}
          />
        );
      })()}

      {route.view === 'customer_orders' && (
        <CustomerOrdersPage
          shopSlug={route.shopSlug}
          initialGroupOrderId={route.groupOrderId}
          initialPhone={route.phone}
          initialTableNumber={route.tableNumber}
          shops={db.shops}
          localOrders={db.orders}
          onSubmitOrderUtr={handleSubmitOrderUtr}
          reviews={storeReviews}
          onSubmitReview={handleSubmitReview}
          onNavigate={navigate}
        />
      )}
      </Suspense>

      {route.view === 'not_found' && (
        <div className="min-h-screen auth-peach-glow flex flex-col items-center justify-center p-6 text-center">
          <SnapOrderLogo size="md" />
          <p className="mt-6 font-mono text-5xl font-extrabold text-[#FF6B00] tracking-tight">
            404
          </p>
          <h1 className="mt-3 text-2xl sm:text-3xl font-bold text-[#111827]">
            Page not found
          </h1>
          <p className="mt-2 max-w-md text-sm text-[#4B5563] leading-relaxed">
            The page you are looking for does not exist or may have been moved.
          </p>
          <button
            type="button"
            onClick={() => navigate({ view: 'landing' })}
            className="mt-7 rounded-full btn-brand-orange px-6 py-3 text-sm font-bold cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      )}

      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
