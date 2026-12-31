import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Languages, Loader2, Moon, Search, Sun, X } from 'lucide-react';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import {
  filterIndianLanguages,
  INDIAN_LANGUAGES,
  type AppLanguage,
} from '../utils/i18n';

interface ThemeToggleButtonProps {
  compact?: boolean;
  onDarkHeader?: boolean;
  className?: string;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  compact = false,
  onDarkHeader = false,
  className = '',
}) => {
  const { isDark, toggleTheme, t } = useAppPreferences();
  const label = isDark ? t('theme.switchToLight') : t('theme.switchToDark');

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-testid="theme-toggle-btn"
      data-theme-state={isDark ? 'dark' : 'light'}
      data-no-translate="true"
      className={`inline-flex items-center justify-center gap-1.5 rounded-full border transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
        compact ? 'h-8 px-2 text-[11px] font-semibold' : 'h-9 px-2.5 sm:px-3 text-xs font-semibold'
      } ${
        onDarkHeader
          ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
          : isDark
            ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700 hover:border-slate-600'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
      } ${className}`}
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0 transition-transform duration-200" aria-hidden="true" />
      ) : (
        <Moon
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
            onDarkHeader ? 'text-white' : 'text-slate-700'
          }`}
          aria-hidden="true"
        />
      )}
      {!compact && (
        <span className="hidden sm:inline">
          {isDark ? t('theme.light') : t('theme.dark')}
        </span>
      )}
    </button>
  );
};

interface LanguageSwitcherProps {
  compact?: boolean;
  onDarkHeader?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  compact = false,
  onDarkHeader = false,
  align = 'right',
  className = '',
}) => {
  const { language, languageMeta, setLanguage, isDark, isTranslating, t } = useAppPreferences();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => filterIndianLanguages(search), [search]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setSearch('');
      // Focus search input gently on non-touch/desktop viewports
      const timer = window.setTimeout(() => {
        if (window.innerWidth >= 640) {
          searchRef.current?.focus();
        }
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const handleSelect = (code: AppLanguage) => {
    setLanguage(code);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('lang.select')}: ${languageMeta.name}`}
        title={`${t('lang.select')}: ${languageMeta.nativeName} (${languageMeta.name})`}
        data-testid="language-switcher-btn"
        data-active-lang={language}
        data-no-translate="true"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'h-8 px-2 text-[11px] font-semibold' : 'h-9 px-2.5 sm:px-3 text-xs font-semibold'
        } ${
          onDarkHeader
            ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
            : isDark
              ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 hover:border-slate-600'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
        }`}
      >
        {isTranslating ? (
          <Loader2
            className={`w-3.5 h-3.5 shrink-0 animate-spin ${
              onDarkHeader ? 'text-white' : 'text-[#FF6B00]'
            }`}
            aria-hidden="true"
          />
        ) : (
          <Languages
            className={`w-3.5 h-3.5 shrink-0 ${
              onDarkHeader ? 'text-white' : 'text-[#FF6B00]'
            }`}
            aria-hidden="true"
          />
        )}
        <span className="font-semibold leading-none">{languageMeta.shortLabel}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('lang.indianLanguages')}
          data-testid="language-switcher-popover"
          data-no-translate="true"
          dir="ltr"
          className={`duklo-lang-popover absolute z-50 mt-2 w-[280px] sm:w-[310px] rounded-2xl border shadow-2xl overflow-hidden ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${
            isDark
              ? 'bg-slate-900 border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <div
            className={`px-3 pt-3 pb-2 border-b ${
              isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-100 bg-slate-50/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#FF6B00]">
                {t('lang.indianLanguages')}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close language picker"
                className={`p-1 rounded-md cursor-pointer ${
                  isDark ? 'text-slate-400 hover:bg-slate-800 hover:text-white' : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('lang.searchPlaceholder')}
                className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none focus:ring-2 focus:ring-[#FF6B00]/30 focus:border-[#FF6B00] ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-400'
                    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
                }`}
              />
            </div>
          </div>

          <ul
            role="listbox"
            aria-label={t('lang.select')}
            className="max-h-72 overflow-y-auto p-1.5 space-y-0.5"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-5 text-center text-xs text-slate-400">
                {t('lang.noResults')}
              </li>
            ) : (
              filtered.map((item) => {
                const active = item.code === language;
                return (
                  <li key={item.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => handleSelect(item.code)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-[#FF6B00]/20 text-orange-200 border border-[#FF6B00]/40'
                            : 'bg-[#FFF5EB] text-[#9A3412] border border-[#FED7AA]'
                          : isDark
                            ? 'text-slate-200 hover:bg-slate-800 border border-transparent'
                            : 'text-slate-800 hover:bg-slate-100 border border-transparent'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            dir={item.dir}
                            className="text-sm font-bold leading-snug truncate"
                          >
                            {item.nativeName}
                          </span>
                          <span
                            className={`text-[11px] font-medium truncate ${
                              active
                                ? isDark
                                  ? 'text-orange-300/90'
                                  : 'text-[#C2410C]'
                                : isDark
                                  ? 'text-slate-400'
                                  : 'text-slate-500'
                            }`}
                          >
                            {item.name}
                          </span>
                        </div>
                        <div
                          className={`text-[10px] truncate ${
                            isDark ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          {item.region}
                          {item.dir === 'rtl' ? ' · RTL' : ''}
                        </div>
                      </div>
                      {active ? (
                        <Check className="w-4 h-4 text-[#FF6B00] shrink-0" aria-hidden="true" />
                      ) : (
                        <span
                          className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                            isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {item.code}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          <div
            className={`px-3 py-1.5 border-t text-[10px] text-center ${
              isDark ? 'border-slate-800 text-slate-500' : 'border-slate-100 text-slate-400'
            }`}
          >
            {INDIAN_LANGUAGES.length} languages · English + 22 Scheduled Indian Languages
          </div>
        </div>
      )}
    </div>
  );
};

interface AppearanceControlsProps {
  compact?: boolean;
  onDarkHeader?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export const AppearanceControls: React.FC<AppearanceControlsProps> = ({
  compact = false,
  onDarkHeader = false,
  align = 'right',
  className = '',
}) => (
  <div className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}>
    <LanguageSwitcher compact={compact} onDarkHeader={onDarkHeader} align={align} />
    <ThemeToggleButton compact={compact} onDarkHeader={onDarkHeader} />
  </div>
);
