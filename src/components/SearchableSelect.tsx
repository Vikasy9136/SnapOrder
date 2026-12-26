import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  DEFAULT_SEARCHABLE_THRESHOLD,
  filterSelectOptions,
  getNextHighlightedIndex,
  shouldShowSelectSearch,
  type SearchableSelectOption,
} from '../utils/searchableSelect';

export type { SearchableSelectOption };

export interface SearchableSelectProps {
  id?: string;
  ariaLabel?: string;
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  clearable?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** Threshold above which search box automatically activates (default: 5) */
  searchThreshold?: number;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
}

/**
 * Reusable selection component enforcing the app-wide UX rule:
 * - <= 5 items: clean native `<select>` dropdown
 * - > 5 items: accessible searchable Combobox with real-time filter, keyboard navigation,
 *   clear button, and "No results found" state.
 */
export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  ariaLabel,
  options,
  value,
  onChange,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Search by name, phone, or ID...',
  emptyText = 'No results found',
  clearable = false,
  disabled = false,
  required = false,
  searchThreshold = DEFAULT_SEARCHABLE_THRESHOLD,
  className = '',
  triggerClassName = '',
  menuClassName = '',
}) => {
  const autoId = useId();
  const controlId = id || autoId;
  const listboxId = `${controlId}-listbox`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const isSearchable = shouldShowSelectSearch(options.length, searchThreshold);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(
    () => filterSelectOptions(options, query),
    [options, query]
  );

  // Focus search box when opening Combobox
  useEffect(() => {
    if (!open || !isSearchable) return;
    setQuery('');
    const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : getNextHighlightedIndex(-1, 'first', options));
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open, isSearchable, options, value]);

  // Keep highlighted row scrolled into view during arrow navigation
  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const el = optionRefs.current[highlightedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlightedIndex]);

  // Close when clicking outside or pressing Escape globally
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open]);

  // Rule 1A: 5 or fewer items -> clean standard native dropdown
  if (!isSearchable) {
    return (
      <div className={`relative ${className}`}>
        <select
          id={controlId}
          aria-label={ariaLabel}
          value={value}
          disabled={disabled}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          className={
            triggerClassName ||
            'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:border-[#FF6B00] disabled:opacity-50'
          }
        >
          {(clearable || !value) && <option value="">{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.subtitle ? `${opt.label} (${opt.subtitle})` : opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  // Rule 1B: More than 5 items -> full searchable Combobox
  const handleSelectOption = (opt: SearchableSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => getNextHighlightedIndex(prev, 'next', filteredOptions));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => getNextHighlightedIndex(prev, 'prev', filteredOptions));
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(getNextHighlightedIndex(-1, 'first', filteredOptions));
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(getNextHighlightedIndex(-1, 'last', filteredOptions));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const activeOpt = filteredOptions[highlightedIndex];
      if (activeOpt && !activeOpt.disabled) {
        handleSelectOption(activeOpt);
      }
    }
  };

  const showClearBtn = clearable && Boolean(value) && !disabled;

  return (
    <div
      ref={containerRef}
      className={`relative ${className}`}
      onKeyDown={handleKeyDown}
    >
      {/* Hidden input keeps native form required validation honest */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only pointer-events-none"
        />
      )}

      <div className="relative flex items-center">
        <button
          id={controlId}
          type="button"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          disabled={disabled}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          className={
            triggerClassName ||
            `w-full flex items-center justify-between gap-2 rounded-lg border bg-white py-2 pl-3 ${
              showClearBtn ? 'pr-12' : 'pr-8'
            } text-left text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:border-[#FF6B00] disabled:opacity-50 cursor-pointer ${
              open ? 'border-[#FF6B00] ring-2 ring-[#FF6B00]/15' : 'border-slate-200 hover:border-slate-300'
            }`
          }
        >
          <span className="min-w-0 flex-1 truncate">
            {selectedOption ? (
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="truncate font-semibold text-slate-900">{selectedOption.label}</span>
                {selectedOption.subtitle && (
                  <span className="hidden sm:inline text-[11px] font-mono text-slate-500 truncate">
                    {selectedOption.subtitle}
                  </span>
                )}
              </span>
            ) : (
              <span className="text-slate-400 font-normal">{placeholder}</span>
            )}
          </span>
        </button>

        <span className="pointer-events-none absolute right-2.5 flex items-center gap-1">
          {showClearBtn && (
            <button
              type="button"
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setQuery('');
              }}
              className="pointer-events-auto p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </div>

      {open && (
        <div
          className={`absolute left-0 right-0 z-50 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden min-w-[220px] ${menuClassName}`}
        >
          {/* Real-time Search Input */}
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const nextQ = e.target.value;
                  setQuery(nextQ);
                  const nextFiltered = filterSelectOptions(options, nextQ);
                  setHighlightedIndex(getNextHighlightedIndex(-1, 'first', nextFiltered));
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                aria-controls={listboxId}
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#FF6B00]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('');
                    setHighlightedIndex(getNextHighlightedIndex(-1, 'first', options));
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Options List */}
          <div
            id={listboxId}
            role="listbox"
            className="max-h-60 overflow-y-auto py-1 divide-y divide-slate-50"
          >
            {clearable && !query && (
              <button
                type="button"
                role="option"
                aria-selected={value === ''}
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full px-3 py-2 text-left text-xs transition-colors cursor-pointer flex items-center justify-between ${
                  value === '' ? 'bg-[#FFF5EB] text-[#C2410C] font-semibold' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{placeholder}</span>
                {value === '' && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-500">{emptyText}</div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelectOption(opt)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                      opt.disabled
                        ? 'opacity-45 cursor-not-allowed'
                        : 'cursor-pointer'
                    } ${
                      isSelected
                        ? 'bg-[#ECFDF5] text-[#065F46]'
                        : isHighlighted
                        ? 'bg-slate-100 text-slate-900'
                        : 'bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{opt.label}</div>
                      {opt.subtitle && (
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {opt.subtitle}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
