import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  APP_THEME_STORAGE_KEY,
  applyAppThemeToDom,
  getNextToggleTheme,
  getSystemPrefersDark,
  loadStoredAppThemeMode,
  normalizeAppThemeMode,
  resolveAppTheme,
  saveStoredAppThemeMode,
  type AppThemeMode,
  type ResolvedAppTheme,
} from '../utils/appTheme';
import {
  APP_LANGUAGE_STORAGE_KEY,
  applyAppLanguageToDom,
  getLanguageMeta,
  loadStoredAppLanguage,
  normalizeAppLanguage,
  saveStoredAppLanguage,
  translate,
  type AppLanguage,
  type LanguageOption,
  type TranslationKey,
} from '../utils/i18n';
import {
  setGlobalPageLanguage,
  subscribeTranslationBusy,
} from '../utils/pageTranslator';

interface AppPreferencesContextValue {
  themeMode: AppThemeMode;
  resolvedTheme: ResolvedAppTheme;
  isDark: boolean;
  setThemeMode: (mode: AppThemeMode) => void;
  toggleTheme: () => void;
  language: AppLanguage;
  languageMeta: LanguageOption;
  setLanguage: (lang: AppLanguage) => void;
  isTranslating: boolean;
  t: (key: TranslationKey, fallback?: string) => string;
}

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(null);

export const AppPreferencesProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [themeMode, setThemeModeState] = useState<AppThemeMode>(() =>
    loadStoredAppThemeMode()
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemPrefersDark()
  );
  const [language, setLanguageState] = useState<AppLanguage>(() =>
    loadStoredAppLanguage()
  );
  const [isTranslating, setIsTranslating] = useState(false);

  const resolvedTheme = useMemo(
    () => resolveAppTheme(themeMode, systemPrefersDark),
    [themeMode, systemPrefersDark]
  );

  const languageMeta = useMemo(() => getLanguageMeta(language), [language]);

  // Apply theme to <html> immediately and keep <meta name="theme-color"> synced
  useEffect(() => {
    applyAppThemeToDom(resolvedTheme);
  }, [resolvedTheme]);

  // Subscribe to background translation batch status
  useEffect(() => subscribeTranslationBusy(setIsTranslating), []);

  // Apply language, text direction (RTL for Urdu/Kashmiri/Sindhi), lazy fonts & full-site translator
  useEffect(() => {
    applyAppLanguageToDom(language);
    setGlobalPageLanguage(language);
  }, [language]);

  // React to OS dark-mode preference changes dynamically when mode === 'system'
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  // Cross-tab live sync for theme and language preferences
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === APP_THEME_STORAGE_KEY && e.newValue) {
        setThemeModeState(normalizeAppThemeMode(e.newValue));
      } else if (e.key === APP_LANGUAGE_STORAGE_KEY && e.newValue) {
        setLanguageState(normalizeAppLanguage(e.newValue));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setThemeMode = useCallback((mode: AppThemeMode) => {
    const clean = normalizeAppThemeMode(mode);
    setThemeModeState(clean);
    saveStoredAppThemeMode(clean);
  }, []);

  const toggleTheme = useCallback(() => {
    const next = getNextToggleTheme(resolvedTheme);
    setThemeModeState(next);
    saveStoredAppThemeMode(next);
  }, [resolvedTheme]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    const clean = normalizeAppLanguage(lang);
    setLanguageState(clean);
    saveStoredAppLanguage(clean);
  }, []);

  const t = useCallback(
    (key: TranslationKey, fallback?: string) => translate(key, language, fallback),
    [language]
  );

  const value = useMemo<AppPreferencesContextValue>(
    () => ({
      themeMode,
      resolvedTheme,
      isDark: resolvedTheme === 'dark',
      setThemeMode,
      toggleTheme,
      language,
      languageMeta,
      setLanguage,
      isTranslating,
      t,
    }),
    [themeMode, resolvedTheme, setThemeMode, toggleTheme, language, languageMeta, setLanguage, isTranslating, t]
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      {children}
    </AppPreferencesContext.Provider>
  );
};

export function useAppPreferences(): AppPreferencesContextValue {
  const ctx = useContext(AppPreferencesContext);
  if (!ctx) {
    // Graceful fallback outside provider (e.g. isolated component render / test)
    return {
      themeMode: 'light',
      resolvedTheme: 'light',
      isDark: false,
      setThemeMode: () => {},
      toggleTheme: () => {},
      language: 'en',
      languageMeta: getLanguageMeta('en'),
      setLanguage: () => {},
      isTranslating: false,
      t: (key, fallback) => translate(key, 'en', fallback),
    };
  }
  return ctx;
}
