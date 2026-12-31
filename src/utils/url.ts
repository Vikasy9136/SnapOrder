/**
 * Central dynamic URL helper for Duklo.
 * Never hardcodes `.ai.studio`, `localhost`, or any static domain.
 *
 * Resolution order:
 * 1. `import.meta.env.VITE_APP_URL` (primary override)
 * 2. `import.meta.env.VITE_SITE_URL` (backward-compatible env alias)
 * 3. `window.location.origin` (active browser domain)
 * 4. `''` (empty string fallback for SSR/non-browser environments)
 */
const readConfiguredEnvUrl = (): string => {
  try {
    const env =
      typeof import.meta !== 'undefined'
        ? (import.meta as { env?: Record<string, string | undefined> }).env
        : undefined;
    const raw = (env?.VITE_APP_URL || env?.VITE_SITE_URL || '').trim();
    return raw ? raw.replace(/\/+$/, '') : '';
  } catch {
    return '';
  }
};

export const getBaseUrl = (): string => {
  const envUrl = readConfiguredEnvUrl();
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return '';
};

export const getDisplayHost = (baseUrl?: string): string => {
  const resolved = (baseUrl ?? getBaseUrl()).trim().replace(/\/+$/, '');
  if (!resolved) return '';
  return resolved.replace(/^https?:\/\//i, '');
};

export const buildAppUrl = (path = '', baseUrl?: string): string => {
  const base = (baseUrl ?? getBaseUrl()).trim().replace(/\/+$/, '');
  const cleanPath = String(path || '').trim();
  if (!cleanPath) return base;
  const normalizedPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
};

export const buildStoreUrl = (slug: string, baseUrl?: string): string => {
  const cleanSlug = encodeURIComponent(String(slug || '').trim().replace(/^\/+|\/+$/g, ''));
  return buildAppUrl(cleanSlug ? `/${cleanSlug}` : '', baseUrl);
};

export const buildDisplayStoreUrl = (slug: string, baseUrl?: string): string => {
  const host = getDisplayHost(baseUrl);
  const cleanSlug = String(slug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!host) return cleanSlug ? `/${cleanSlug}` : '';
  return cleanSlug ? `${host}/${cleanSlug}` : `${host}/`;
};
