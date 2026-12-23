import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLoginGate } from './components/admin/AdminLoginGate';
import { AuthPage } from './components/AuthPage';
import { CustomerOrdersPage } from './components/CustomerOrdersPage';
import {
  CustomerStorefront,
  type SplitOrderSubmitInput,
} from './components/CustomerStorefront';
import { DeleteDataPage } from './components/DeleteDataPage';
import {
  GetStartedPage,
  type CompleteOnboardingPayload,
  type CompleteOnboardingResult,
} from './components/GetStartedPage';
import { LandingPage } from './components/LandingPage';
import { LegalAndDeveloperPage } from './components/LegalPages';
import { DashboardSkeleton, StorefrontSkeleton } from './components/LoadingSkeleton';
import { OwnerDashboard } from './components/OwnerDashboard';
import { OfflineIndicator } from './components/PWAControls';
import { ShopOwnerLogin } from './components/ShopOwnerLogin';
import { SnapOrderLogo } from './components/SnapOrderLogo';
import { ToastProvider, useToast } from './components/Toast';
import { UnsubscribePage } from './components/UnsubscribePage';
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
  SubscriptionPayment,
  SubscriptionPlanRecord,
  SupportTicket,
  SupportTicketStatus,
} from './types';
import {
  sendOnboardingWelcomeEmail,
  sendStoreEmailUpdatedNotifications,
} from './services/emailService';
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
    return { view: 'get_started', planId, billing, themeId };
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

  // Secret configured admin route (default /mai-hi-hun)
  if (path === `/${ADMIN_PATH}` || path === `/${ADMIN_PATH}/login`) {
    const rawTab = params.get('tab');
    const validTabs: AdminTab[] = [
      'overview',
      'stores',
      'themes',
      'billing',
      'campaigns',
      'support',
      'settings',
      'accounts',
    ];
    const tab = validTabs.includes(rawTab as AdminTab) ? (rawTab as AdminTab) : 'overview';
    return { view: 'admin', tab };
  }

  if (path === '/dashboard') {
    const shopSlug = params.get('shop') || 'sharma-kirana';
    const tab = (params.get('tab') as DashboardTab) || 'orders';
    return { view: 'dashboard', shopSlug, tab };
  }

  // Legacy /s/:shopSlug support
  const legacyStoreMatch = path.match(/^\/s\/([a-z0-9-]+)$/i);
  if (legacyStoreMatch) {
    return { view: 'storefront', shopSlug: legacyStoreMatch[1].toLowerCase(), tableNumber };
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

  // /:shopSlug/orders (customer order tracking)
  const storeOrdersMatch = path.match(/^\/([a-z0-9-]+)\/orders$/i);
  if (storeOrdersMatch) {
    return {
      view: 'customer_orders',
      shopSlug: storeOrdersMatch[1].toLowerCase(),
      groupOrderId: params.get('group') || undefined,
      phone: params.get('phone') || undefined,
    };
  }

  // /:shopSlug (customer storefront)
  const storeMatch = path.match(/^\/([a-z0-9-]+)$/i);
  if (storeMatch) {
    return { view: 'storefront', shopSlug: storeMatch[1].toLowerCase(), tableNumber };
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
    case 'storefront': {
      const q = route.tableNumber ? `?table=${encodeURIComponent(route.tableNumber)}` : '';
      return `/${route.shopSlug}${q}`;
    }
    case 'customer_orders': {
      const base = route.shopSlug ? `/${route.shopSlug}/orders` : '/orders';
      const sp = new URLSearchParams();
      if (route.groupOrderId) sp.set('group', route.groupOrderId);
      if (route.phone) sp.set('phone', route.phone);
      const q = sp.toString();
      return q ? `${base}?${q}` : base;
    }
    case 'not_found':
      return route.path || '/404';
  }
}

function AppContent() {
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
  const { showToast } = useToast();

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

  const shopsRef = useRef<Shop[]>(db.shops);
  useEffect(() => {
    shopsRef.current = db.shops;
  }, [db.shops]);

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
        currentUser?.role === 'admin' ||
        (currentUser?.role === 'owner' &&
          (currentUser.shopSlug === activeRouteShopSlug ||
            Boolean(targetShop?.ownerId && targetShop.ownerId === currentUser.id)));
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

  // Clean URL redirect when an unauthenticated user or mismatched owner opens /:shopSlug/dashboard
  useEffect(() => {
    if (isHydrating || route.view !== 'dashboard') return;
    const requestedSlug = route.shopSlug || db.shops[0]?.slug;
    const activeShop = db.shops.find((s) => s.slug === requestedSlug);
    if (!activeShop) return;
    const canAccess =
      currentUser?.role === 'admin' ||
      (currentUser?.role === 'owner' &&
        (currentUser.shopSlug === activeShop.slug ||
          Boolean(activeShop.ownerId && activeShop.ownerId === currentUser.id)));
    if (!canAccess) {
      const nextLoginRoute: PortalRoute = {
        view: 'owner_login',
        shopSlug: activeShop.slug,
        upgradePlanId: route.upgradePlanId,
        billing: route.billing,
      };
      const loginPath = routeToPath(nextLoginRoute);
      if (`${window.location.pathname}${window.location.search}` !== loginPath) {
        window.history.replaceState({}, '', loginPath);
      }
      setRoute(nextLoginRoute);
    }
  }, [isHydrating, route, db.shops, currentUser]);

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
    if (user.role === 'admin') {
      navigate({ view: 'admin' });
    } else {
      navigate({
        view: 'dashboard',
        shopSlug: user.shopSlug || 'sharma-kirana',
        tab: 'orders',
      });
    }
  };

  const handleSignOut = () => {
    if (isSupabaseConfigured) {
      void signOutFromSupabase();
    }
    setCurrentUser(null);
    navigate({ view: 'landing' });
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
    [db.siteSettings, users, showToast]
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
      resolveSiteSettings(db.siteSettings).contact.supportEmail || 'snaporder.support@gmail.com';
    let finalShop: Shop = shop;
    let authNotice: string | undefined;

    if (isSupabaseConfigured) {
      try {
        let saved = await createShopInSupabase(shop);
        if (onboardingMeta?.ownerEmail && onboardingMeta.tempPassword) {
          const provRes = await provisionOwnerAccountAsAdmin({
            name: onboardingMeta.ownerName,
            email: onboardingMeta.ownerEmail,
            password: onboardingMeta.tempPassword,
            shopSlug: saved.slug,
          });
          if (provRes.error) {
            authNotice = `Supabase owner account could not be auto-created (${provRes.error}). Share these details and link the owner in Admin > Stores once signed up.`;
          } else if (provRes.alreadyExists) {
            authNotice =
              'An auth account with this email already exists in Supabase. It was linked where permitted.';
          } else if (provRes.created) {
            authNotice =
              'Owner auth account created in Supabase (if email confirmation is enabled, the owner should confirm their email before signing in).';
          }
        }

        if (ownerEmailToAssign?.trim()) {
          const assignRes = await assignShopOwnerByEmail(saved.id, ownerEmailToAssign);
          if (!assignRes.error) {
            saved = { ...saved, ownerId: assignRes.ownerId || undefined };
            void refreshAdminAccounts();
          } else if (!authNotice) {
            authNotice = `Store created, owner link pending: ${assignRes.error}`;
          }
        }

        finalShop = {
          ...saved,
          ownerEmail: shop.ownerEmail || saved.ownerEmail,
          ownerPhone: shop.ownerPhone || saved.ownerPhone,
          mustChangePassword: true,
        };
        setDb((prev) => ({ ...prev, shops: [finalShop, ...prev.shops] }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Please try again.';
        showToast({
          title: 'Could not create store',
          description: msg,
          variant: 'error',
        });
        return { ok: false, error: msg };
      }
    } else {
      setDb((prev) => ({ ...prev, shops: [shop, ...prev.shops] }));
    }

    let emailResult;
    if (onboardingMeta) {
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
    }

    showToast({
      title: `${finalShop.name} created!`,
      description: emailResult?.sent
        ? `Welcome email sent to ${onboardingMeta?.ownerEmail}.`
        : 'Welcome kit ready — share via WhatsApp, Gmail, or Copy.',
      variant: 'success',
    });

    return { ok: true, shop: finalShop, emailResult, authNotice };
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
        const res = await updateSupabasePasswordWithGateClear({
          email: currentUser.email,
          currentPassword: params.currentPassword,
          newPassword: params.newPassword,
          shops: db.shops,
        });
        if (res.error || !res.user) {
          return { error: res.error || 'Could not update your password.' };
        }
        try {
          await clearShopMustChangePasswordInSupabase(params.shopId);
        } catch {
          // User metadata is already cleared; keep going smoothly
        }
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
        setCurrentUser(localRes.user);
      }

      setDb((prev) => ({
        ...prev,
        shops: prev.shops.map((s) =>
          s.id === params.shopId ? { ...s, mustChangePassword: false } : s
        ),
      }));

      showToast({
        title: 'Password updated!',
        description: 'Welcome to your SnapOrder dashboard.',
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
          const matchesOwner =
            u.id === params.shop.ownerId ||
            (u.role === 'owner' && u.shopSlug === params.shop.slug) ||
            (params.oldEmail && u.email.toLowerCase() === params.oldEmail.toLowerCase());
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
        resolveSiteSettings(db.siteSettings).contact.supportEmail || 'snaporder.support@gmail.com';
      const emailNotifications = await sendStoreEmailUpdatedNotifications({
        shopName: params.shop.name,
        shopSlug: params.shop.slug,
        oldEmail: params.oldEmail,
        newEmail: params.newEmail,
        tempPassword: params.resetPassword ? params.tempPassword : undefined,
        reason: params.reason,
        supportEmail,
      });

      showToast({
        title: `Email updated for ${params.shop.name}`,
        description: overrideResult.authUpdated
          ? 'Auth login, store record, and audit log synced.'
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

  const handleDeleteShop = (shopId: string) => {
    const target = db.shops.find((s) => s.id === shopId);
    const snapshot = db;
    setDb((prev) => ({
      ...prev,
      shops: prev.shops.filter((s) => s.id !== shopId),
      products: prev.products.filter((p) => p.shopId !== shopId),
      orders: prev.orders.filter((o) => o.shopId !== shopId),
      offers: prev.offers.filter((o) => o.shopId !== shopId),
      loyaltyAccounts: prev.loyaltyAccounts.filter((a) => a.shopId !== shopId),
      campaigns: prev.campaigns.filter((c) => c.shopId !== shopId),
    }));
    if (target) {
      setUsers((prev) =>
        prev.filter((u) => !(u.role === 'owner' && u.shopSlug === target.slug))
      );
      if (currentUser?.role === 'owner' && currentUser.shopSlug === target.slug) {
        setCurrentUser(null);
      }
    }
    if (isSupabaseConfigured) {
      void deleteShopInSupabase(shopId)
        .then(() => {
          showToast({ title: 'Store deleted', variant: 'success' });
        })
        .catch((err) => {
          setDb(snapshot);
          showToast({
            title: 'Could not delete store',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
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
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
    }));
    if (isSupabaseConfigured) {
      void updateOrderStatusInSupabase(orderId, status)
        .then(() => {
          showToast({ title: 'Order status updated', variant: 'success' });
        })
        .catch((err) => {
          setDb((prev) => ({ ...prev, orders: prevOrders }));
          showToast({
            title: 'Could not update order',
            description: err instanceof Error ? err.message : 'Please try again.',
            variant: 'error',
          });
        });
    }
  };

  const handleVerifyOrderPayment = (orderId: string) => {
    const prevOrders = db.orders;
    setDb((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId ? { ...o, paymentStatus: 'verified' as OrderPaymentStatus } : o
      ),
    }));
    if (isSupabaseConfigured) {
      void updateOrderPaymentStatusInSupabase(orderId, 'verified')
        .then(() => {
          showToast({ title: 'UPI payment verified', variant: 'success' });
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
      showToast({ title: 'UPI payment verified', variant: 'success' });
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
      ]);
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

    // Live Supabase path with server-side authoritative price, fee & loyalty recalculation
    if (isSupabaseConfigured) {
      const savedOrder = await placeOrderInSupabase({
        shopId: shop.id,
        shopSlug: shop.slug,
        existingOrderCount: shopOrderCount,
        idempotencyKey,
        customerName: payload.customerName,
        customerPhone: normPhone,
        customerAddress: payload.customerAddress,
        tableNumber: payload.tableNumber,
        fulfillmentType: payload.fulfillmentType,
        paymentMethod: payload.paymentMethod,
        utrNumber: payload.utrNumber,
        requestedItems: payload.items.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
        requestedRedeemPoints: payload.loyaltyPointsRedeemed,
        notes: payload.notes,
      });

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
      requestedItems: payload.items.map(({ product, quantity }) => ({
        productId: product.id,
        quantity,
      })),
      deliverySettings: shop.deliverySettings,
      loyaltySettings: shop.loyaltySettings,
      fulfillmentType: payload.fulfillmentType,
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
      tableNumber: payload.tableNumber,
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

      return {
        ...prev,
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

      if (isSupabaseConfigured) {
        const savedOrder = await placeOrderInSupabase({
          shopId: shop.id,
          shopSlug: shop.slug,
          existingOrderCount: db.orders.filter((o) => o.shopId === shop.id).length,
          customOrderCode: subOrderCode,
          groupOrderId,
          idempotencyKey: generateIdempotencyKey(),
          customerName: input.customerName,
          customerPhone: normPhone,
          customerAddress: input.customerAddress,
          fulfillmentType: input.fulfillmentType,
          paymentMethod: pm,
          requestedItems: group.items.map(({ product, quantity }) => ({
            productId: product.id,
            quantity,
          })),
          requestedRedeemPoints: 0,
          notes: input.notes,
        });
        createdOrders.push(savedOrder);
      } else {
        const safeTotals = computeSafeOrderTotals({
          authoritativeProducts: db.products.filter((p) => p.shopId === shop.id),
          requestedItems: group.items.map(({ product, quantity }) => ({
            productId: product.id,
            quantity,
          })),
          deliverySettings: shop.deliverySettings,
          loyaltySettings: shop.loyaltySettings,
          fulfillmentType: input.fulfillmentType,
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
          description: 'Please also send the payment alert on WhatsApp to confirm faster.',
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
    if (route.view === 'admin' || route.view === 'dashboard') {
      return <DashboardSkeleton label="Connecting to Supabase..." />;
    }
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
          onSignOut={handleSignOut}
          onNavigate={navigate}
        />
      )}

      {route.view === 'get_started' && (
        <GetStartedPage
          shops={db.shops}
          subscriptionPlans={db.subscriptionPlans}
          siteSettings={db.siteSettings}
          initialPlanId={route.planId}
          initialBilling={route.billing}
          initialThemeId={route.themeId}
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
                Back to SnapOrder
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
                Back to SnapOrder
              </button>
            </div>
          );
        }
        const canAccess =
          currentUser?.role === 'admin' ||
          (currentUser?.role === 'owner' &&
            (currentUser.shopSlug === activeShop.slug ||
              Boolean(activeShop.ownerId && activeShop.ownerId === currentUser.id)));

        if (!canAccess) {
          return <DashboardSkeleton label="Redirecting to store login..." />;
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
            onDeleteProduct={handleDeleteProduct}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onVerifyOrderPayment={handleVerifyOrderPayment}
            onCompleteSubscription={handleCompleteSubscription}
            onIncomingOrder={handleIncomingOrder}
            onOrderUpdated={handleOrderUpdated}
            onSaveOffer={handleSaveOffer}
            onCompleteForcedPasswordChange={handleCompleteForcedPasswordChange}
            supportTickets={supportTickets.filter(
              (t) => t.storeId === activeShop.id || t.storeSlug === activeShop.slug
            )}
            supportWhatsAppNumber={resolveSiteSettings(db.siteSettings).contact.whatsappNumber}
            onCreateSupportTicket={handleCreateSupportTicket}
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
                Back to SnapOrder
              </button>
            </div>
          );
        }
        return (
          <CustomerStorefront
            key={`${shop.id}-${route.tableNumber || 'std'}`}
            shop={shop}
            products={db.products.filter((p) => p.shopId === shop.id)}
            allShops={db.shops}
            allProducts={db.products}
            customerLocation={customerLocation}
            sharedCart={sharedCart}
            onChangeSharedCart={setSharedCart}
            loyaltyAccounts={db.loyaltyAccounts}
            tableNumberFromUrl={route.tableNumber}
            onPlaceOrder={handlePlaceOrder}
            onPlaceSplitOrder={handlePlaceSplitOrder}
            onSubmitOrderUtr={handleSubmitOrderUtr}
            onNavigate={navigate}
          />
        );
      })()}

      {route.view === 'customer_orders' && (
        <CustomerOrdersPage
          shopSlug={route.shopSlug}
          initialGroupOrderId={route.groupOrderId}
          initialPhone={route.phone}
          shops={db.shops}
          localOrders={db.orders}
          onSubmitOrderUtr={handleSubmitOrderUtr}
          onNavigate={navigate}
        />
      )}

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
