import type { PortalRoute } from '../types';

export type PortalRole = 'admin' | 'reseller' | 'owner';

const CACHED_ROLE_KEY = 'duklo_last_role_hint_v1';

/**
 * Normalizes a server-verified `app_metadata.role` string into a strict Duklo portal role.
 * Never reads `user_metadata`.
 */
export function normalizePortalRole(rawRole?: string | null): PortalRole | null {
  const clean = String(rawRole || '')
    .trim()
    .toLowerCase();
  if (clean === 'admin' || clean === 'super_admin') return 'admin';
  if (clean === 'reseller' || clean === 'sales_partner' || clean === 'sales_agent') {
    return 'reseller';
  }
  if (clean === 'owner' || clean === 'store' || clean === 'store_owner') return 'owner';
  return null;
}

/**
 * Returns the canonical dashboard route for an authenticated role.
 */
export function resolveDashboardRouteForRole(
  role: PortalRole,
  ownerShopSlug?: string | null
): PortalRoute {
  if (role === 'admin') {
    return { view: 'admin' };
  }
  if (role === 'reseller') {
    return { view: 'sales_portal' };
  }
  const safeSlug = String(ownerShopSlug || '').trim().toLowerCase() || 'sharma-kirana';
  return { view: 'dashboard', shopSlug: safeSlug, tab: 'orders' };
}

/**
 * Determines whether startup auto-login should immediately jump from the current route
 * to the user's role-based dashboard. Public QR scans, customer storefronts, legal pages,
 * and staff screens are intentionally left untouched.
 */
export function shouldAutoRedirectOnStartup(route: PortalRoute): boolean {
  return route.view === 'landing' || route.view === 'auth' || route.view === 'owner_login';
}

/**
 * Strict role-based route guard ensuring no role can manually open another role's dashboard.
 */
export function evaluatePortalRouteGuard(params: {
  route: PortalRoute;
  role: PortalRole | null;
  ownerShopSlug?: string | null;
  targetShopOwnerMatches?: boolean;
}): { allowed: boolean; redirectTo?: PortalRoute; reason?: string } {
  const { route, role, ownerShopSlug, targetShopOwnerMatches = false } = params;

  if (route.view === 'admin') {
    if (role === 'admin') return { allowed: true };
    if (role === 'reseller') {
      return {
        allowed: false,
        redirectTo: resolveDashboardRouteForRole('reseller'),
        reason: 'Sales Partners cannot open the Super Admin Console.',
      };
    }
    if (role === 'owner') {
      return {
        allowed: false,
        redirectTo: resolveDashboardRouteForRole('owner', ownerShopSlug),
        reason: 'Store Owners cannot open the Super Admin Console.',
      };
    }
    return {
      allowed: false,
      redirectTo: { view: 'auth', mode: 'login', redirectTo: 'admin' },
      reason: 'Sign in with a Super Admin account to continue.',
    };
  }

  if (route.view === 'sales_portal') {
    if (!role) {
      // Allow unauthenticated users to see the /sales login form
      return { allowed: true };
    }
    if (role === 'reseller') return { allowed: true };
    return {
      allowed: false,
      redirectTo: resolveDashboardRouteForRole(role, ownerShopSlug),
      reason:
        role === 'admin'
          ? 'Super Admins manage sales partners inside /mai-hi-hun.'
          : 'Store Owners cannot open the Sales Partner Portal.',
    };
  }

  if (route.view === 'dashboard') {
    if (role === 'admin') {
      return {
        allowed: false,
        redirectTo: { view: 'admin', tab: 'stores' },
        reason: 'Super Admins manage stores inside the Admin Console.',
      };
    }
    if (role === 'reseller') {
      return {
        allowed: false,
        redirectTo: resolveDashboardRouteForRole('reseller'),
        reason: 'Sales Partners cannot open a Store Owner order dashboard.',
      };
    }
    if (role === 'owner' && (ownerShopSlug === route.shopSlug || targetShopOwnerMatches)) {
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: {
        view: 'owner_login',
        shopSlug: route.shopSlug || ownerShopSlug || 'sharma-kirana',
        upgradePlanId: route.upgradePlanId,
        billing: route.billing,
      },
      reason: 'Sign in as the assigned owner for this store.',
    };
  }

  return { allowed: true };
}

export function isStandalonePwaLaunch(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const mediaStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches;
    const iosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone
    );
    return Boolean(mediaStandalone || iosStandalone);
  } catch {
    return false;
  }
}

export function cachePortalRoleHint(role: PortalRole | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (!role) {
      window.localStorage.removeItem(CACHED_ROLE_KEY);
    } else {
      window.localStorage.setItem(CACHED_ROLE_KEY, role);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearCachedPortalRoleState(): void {
  cachePortalRoleHint(null);
}
