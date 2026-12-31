export type AppThemeMode = 'light' | 'dark' | 'system';
export type ResolvedAppTheme = 'light' | 'dark';

export const APP_THEME_STORAGE_KEY = 'duklo_theme_mode';
export const DEFAULT_APP_THEME_MODE: AppThemeMode = 'light';

export const LIGHT_META_THEME_COLOR = '#FF6B00';
export const DARK_META_THEME_COLOR = '#0B1120';

export function normalizeAppThemeMode(raw?: string | null): AppThemeMode {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'dark' || clean === 'light' || clean === 'system') {
    return clean;
  }
  return DEFAULT_APP_THEME_MODE;
}

export function resolveAppTheme(
  mode: AppThemeMode,
  systemPrefersDark: boolean
): ResolvedAppTheme {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function getNextToggleTheme(current: ResolvedAppTheme): 'light' | 'dark' {
  return current === 'dark' ? 'light' : 'dark';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function loadStoredAppThemeMode(): AppThemeMode {
  if (typeof window === 'undefined') return DEFAULT_APP_THEME_MODE;
  try {
    const raw = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_THEME_MODE;
    return normalizeAppThemeMode(raw);
  } catch {
    return DEFAULT_APP_THEME_MODE;
  }
}

export function saveStoredAppThemeMode(mode: AppThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota/privacy failures.
  }
}

export function applyAppThemeToDom(resolved: ResolvedAppTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = resolved === 'dark';

  root.classList.toggle('dark', isDark);
  root.setAttribute('data-theme', resolved);
  root.style.colorScheme = resolved;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute(
      'content',
      isDark ? DARK_META_THEME_COLOR : LIGHT_META_THEME_COLOR
    );
  }
}
