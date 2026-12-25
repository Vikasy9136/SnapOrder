import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  DEFAULT_PLATFORM_SETTINGS,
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
  refresh: () => Promise<void>;
  saveSettings: (
    next: PlatformSettings
  ) => Promise<{ ok: boolean; settings: PlatformSettings; tableMissing?: boolean; error?: string }>;
}

const PlatformSettingsContext = createContext<PlatformSettingsContextValue>({
  settings: DEFAULT_PLATFORM_SETTINGS,
  loading: false,
  tableMissing: false,
  refresh: async () => {},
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

// Module-level snapshot so non-React helpers (PDF receipts, print HTML generators)
// automatically pick up the active global brand settings.
let currentPlatformSettingsSnapshot: PlatformSettings = DEFAULT_PLATFORM_SETTINGS;

export function getPlatformSettingsSnapshot(): PlatformSettings {
  return currentPlatformSettingsSnapshot;
}

function syncDocumentBrandMeta(settings: PlatformSettings): void {
  if (typeof document === 'undefined') return;
  const fullTitle = `${settings.brandName} — ${settings.brandTagline}`;
  document.title = fullTitle;

  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && settings.brandTagline) {
    metaDesc.setAttribute('content', `${settings.brandName}: ${settings.brandTagline}`);
  }
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) {
    ogTitle.setAttribute('content', fullTitle);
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
        .select(
          'id, brand_name, brand_tagline, logo_url, support_email, support_phone, support_whatsapp, office_address, website_url, social_links, developer_credit_text, developer_credit_url, primary_color, secondary_color, updated_at'
        )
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
        .select(
          'id, brand_name, brand_tagline, logo_url, support_email, support_phone, support_whatsapp, office_address, website_url, social_links, developer_credit_text, developer_credit_url, primary_color, secondary_color, updated_at'
        )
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
    () => ({ settings, loading, tableMissing, refresh, saveSettings }),
    [settings, loading, tableMissing, refresh, saveSettings]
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
