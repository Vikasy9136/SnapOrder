import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useRealtimeTable } from '../hooks/useRealtimeTable';
import type { RealtimeStatus } from '../utils/realtime';
import {
  DEFAULT_PLATFORM_SETTINGS,
  OFFICIAL_BRAND_TAGLINE,
  OFFICIAL_SEO_DESCRIPTION,
  mapPlatformSettingsRow,
  normalizePlatformSettings,
  toPlatformSettingsDbPayload,
  type PlatformSettings,
} from '../utils/platformSettings';

const STORAGE_CACHE_KEY = 'snaporder_platform_settings_v1';

interface PlatformSettingsContextValue {
  settings: PlatformSettings;
  loading: boolean;
  tableMissing: boolean;
  realtimeStatus: RealtimeStatus;
  refresh: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  saveSettings: (
    next: PlatformSettings
  ) => Promise<{ ok: boolean; settings: PlatformSettings; tableMissing?: boolean; error?: string }>;
}

const PlatformSettingsContext = createContext<PlatformSettingsContextValue>({
  settings: DEFAULT_PLATFORM_SETTINGS,
  loading: false,
  tableMissing: false,
  realtimeStatus: 'offline',
  refresh: async () => {},
  refreshSettings: async () => {},
  saveSettings: async (next) => ({ ok: true, settings: normalizePlatformSettings(next) }),
});

function readCachedSettings(): PlatformSettings {
  if (typeof window === 'undefined') return DEFAULT_PLATFORM_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return DEFAULT_PLATFORM_SETTINGS;
    return normalizePlatformSettings(JSON.parse(raw) as Partial<PlatformSettings>);
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

function writeCachedSettings(settings: PlatformSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

// Module-level snapshot so non-React helpers (PDF receipts, print HTML, soundbox)
// automatically pick up the active global brand settings.
let currentPlatformSettingsSnapshot: PlatformSettings = DEFAULT_PLATFORM_SETTINGS;

export function getPlatformSettingsSnapshot(): PlatformSettings {
  return currentPlatformSettingsSnapshot;
}

function updateFaviconLink(selector: string, href: string, type?: string): void {
  const existing = document.querySelector(selector) as HTMLLinkElement | null;
  if (existing) {
    existing.href = href;
    if (type) existing.type = type;
  }
}

function syncDocumentBrandMeta(settings: PlatformSettings): void {
  if (typeof document === 'undefined') return;
  const tagline = (settings.brandTagline || OFFICIAL_BRAND_TAGLINE).trim();
  const fullTitle = `${settings.brandName} — ${tagline}`;
  const isDefaultBrand = settings.brandName.trim().toLowerCase() === 'duklo';
  const seoDesc =
    isDefaultBrand && tagline === OFFICIAL_BRAND_TAGLINE
      ? OFFICIAL_SEO_DESCRIPTION
      : `${settings.brandName} is a 0% commission Smart QR Ordering platform — ${tagline}`;
  document.title = fullTitle;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', seoDesc);
  setMeta('meta[property="og:title"]', fullTitle);
  setMeta('meta[property="og:description"]', seoDesc);
  setMeta('meta[name="twitter:title"]', fullTitle);
  setMeta('meta[name="twitter:description"]', seoDesc);

  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) {
    appleTitle.setAttribute('content', settings.brandName.slice(0, 12));
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta && settings.primaryColor) {
    themeMeta.setAttribute('content', settings.primaryColor);
  }

  // Dynamic favicon synchronization
  if (settings.logoUrl) {
    const cleanUrl = settings.logoUrl;
    const isSvg = cleanUrl.toLowerCase().includes('.svg');
    const mime = isSvg ? 'image/svg+xml' : 'image/png';
    updateFaviconLink('link[rel="icon"][sizes="32x32"]', cleanUrl, mime);
    updateFaviconLink('link[rel="icon"][sizes="16x16"]', cleanUrl, mime);
    updateFaviconLink('link[rel="icon"][type="image/svg+xml"]', cleanUrl, mime);
    updateFaviconLink('link[rel="apple-touch-icon"]', cleanUrl);
  } else {
    updateFaviconLink('link[rel="icon"][sizes="32x32"]', '/favicon-32x32.png', 'image/png');
    updateFaviconLink('link[rel="icon"][sizes="16x16"]', '/favicon-16x16.png', 'image/png');
    updateFaviconLink('link[rel="icon"][type="image/svg+xml"]', '/icon.svg', 'image/svg+xml');
    updateFaviconLink('link[rel="apple-touch-icon"]', '/apple-touch-icon.png');
  }

  document.documentElement.style.setProperty('--brand-primary', settings.primaryColor);
  document.documentElement.style.setProperty('--brand-secondary', settings.secondaryColor);
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    (msg.includes('platform_settings') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export const PlatformSettingsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [settings, setSettings] = useState<PlatformSettings>(() => {
    const cached = readCachedSettings();
    currentPlatformSettingsSnapshot = cached;
    return cached;
  });
  const [loading, setLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);

  const applySettings = useCallback((next: PlatformSettings) => {
    const normalized = normalizePlatformSettings(next);
    currentPlatformSettingsSnapshot = normalized;
    setSettings(normalized);
    writeCachedSettings(normalized);
    syncDocumentBrandMeta(normalized);
  }, []);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('platform_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) {
          setTableMissing(true);
        }
        return;
      }
      setTableMissing(false);
      if (data) {
        applySettings(mapPlatformSettingsRow(data as Record<string, unknown>));
      }
    } catch {
      // Keep cached/default settings silently offline
    } finally {
      setLoading(false);
    }
  }, [applySettings]);

  useEffect(() => {
    syncDocumentBrandMeta(settings);
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to live Realtime updates on platform_settings (id = 1) with clean reconnect recovery
  const realtimeStatus = useRealtimeTable<Record<string, unknown>>({
    table: 'platform_settings',
    event: '*',
    filter: 'id=eq.1',
    channelKey: 'platform-settings-live',
    onInsert: (row) => applySettings(mapPlatformSettingsRow(row)),
    onUpdate: (row) => applySettings(mapPlatformSettingsRow(row)),
    onReconnect: () => {
      void refresh();
    },
  });

  const saveSettings = useCallback(
    async (
      next: PlatformSettings
    ): Promise<{ ok: boolean; settings: PlatformSettings; tableMissing?: boolean; error?: string }> => {
      const clean = normalizePlatformSettings(next);
      if (!isSupabaseConfigured || !supabase) {
        applySettings(clean);
        return { ok: true, settings: clean };
      }

      const payload = toPlatformSettingsDbPayload(clean);
      const { data, error } = await supabase
        .from('platform_settings')
        .upsert(payload, { onConflict: 'id' })
        .select('*')
        .single();

      if (error) {
        if (isMissingTableError(error)) {
          setTableMissing(true);
          applySettings(clean);
          return {
            ok: true,
            tableMissing: true,
            settings: clean,
            error: 'Run 20261225_platform_settings.sql in Supabase SQL Editor to persist globally.',
          };
        }
        return { ok: false, settings: clean, error: error.message || 'Could not save brand settings.' };
      }

      setTableMissing(false);
      const saved = data ? mapPlatformSettingsRow(data as Record<string, unknown>) : clean;
      applySettings(saved);
      return { ok: true, settings: saved };
    },
    [applySettings]
  );

  const value = useMemo(
    () => ({
      settings,
      loading,
      tableMissing,
      realtimeStatus,
      refresh,
      refreshSettings: refresh,
      saveSettings,
    }),
    [settings, loading, tableMissing, realtimeStatus, refresh, saveSettings]
  );

  return (
    <PlatformSettingsContext.Provider value={value}>
      {children}
    </PlatformSettingsContext.Provider>
  );
};

export function usePlatformSettings(): PlatformSettingsContextValue {
  return useContext(PlatformSettingsContext);
}
