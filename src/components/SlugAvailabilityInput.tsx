import React, { useEffect, useState } from 'react';
import { buildDisplayStoreUrl, getDisplayHost } from '../utils/url';
import { CheckCircle2, Loader2, Sparkles, XCircle } from 'lucide-react';
import type { Shop } from '../types';
import {
  checkStoreSlugAvailability,
  evaluateLocalSlugAvailability,
  fetchAvailableSlugSuggestions,
  sanitizeSlugTyping,
  type SlugAvailabilityStatus,
} from '../utils/slugCheck';

interface SlugAvailabilityInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (sanitizedSlug: string) => void;
  storeName?: string;
  city?: string;
  currentStoreId?: string | null;
  localShops: Pick<Shop, 'id' | 'slug'>[];
  onStatusChange?: (status: SlugAvailabilityStatus) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

export const SlugAvailabilityInput: React.FC<SlugAvailabilityInputProps> = ({
  id = 'store-slug-input',
  label = 'Store URL Slug *',
  value,
  onChange,
  storeName,
  city,
  currentStoreId,
  localShops,
  onStatusChange,
  placeholder = 'sharma-kirana-store',
  required = true,
  disabled = false,
}) => {
  const [status, setStatus] = useState<SlugAvailabilityStatus>('idle');
  const [message, setMessage] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  const seedName = (storeName || value || '').trim();

  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setStatus('idle');
      setMessage('');
      onStatusChange?.('invalid');
      return;
    }

    const localPreview = evaluateLocalSlugAvailability(trimmed, localShops, currentStoreId);
    if (localPreview.status === 'reserved' || localPreview.status === 'invalid') {
      setStatus(localPreview.status);
      setMessage(localPreview.message);
      onStatusChange?.(localPreview.status);
      return;
    }

    setStatus('checking');
    setMessage('Checking availability...');
    onStatusChange?.('checking');

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkStoreSlugAvailability({
        slug: trimmed,
        currentStoreId,
        localShops,
      }).then((result) => {
        if (cancelled) return;
        setStatus(result.status);
        setMessage(result.message);
        onStatusChange?.(result.status);
      });
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, currentStoreId, localShops]);

  // Smart Supabase-verified available slug suggestions (3–4 clickable chips)
  useEffect(() => {
    if (!seedName || seedName.length < 2) {
      setSuggestions([]);
      setLoadingSuggestions(false);
      return;
    }
    const showForStatus =
      status === 'taken' || status === 'reserved' || status === 'invalid' || status === 'idle' || status === 'available';
    if (!showForStatus) return;

    let cancelled = false;
    setLoadingSuggestions(true);
    const timer = window.setTimeout(() => {
      void fetchAvailableSlugSuggestions({
        storeName: seedName,
        city,
        currentSlug: value,
        currentStoreId,
        localShops,
        limit: 4,
      })
        .then((list) => {
          if (!cancelled) setSuggestions(list);
        })
        .finally(() => {
          if (!cancelled) setLoadingSuggestions(false);
        });
    }, status === 'taken' || status === 'reserved' ? 120 : 420);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [seedName, city, value, status, currentStoreId, localShops]);

  const handlePickSuggestion = (suggested: string) => {
    onChange(suggested);
    setStatus('available');
    setMessage(`✓ Available (${buildDisplayStoreUrl(suggested)})`);
    onStatusChange?.('available');
  };

  const borderClass =
    status === 'available'
      ? 'border-emerald-400 focus-within:border-emerald-500'
      : status === 'taken' || status === 'reserved' || status === 'invalid'
        ? 'border-red-300 bg-red-50/30 focus-within:border-red-500'
        : 'border-slate-200 focus-within:border-[#FF6B00]';

  const shouldShowSuggestions =
    !disabled &&
    (status === 'taken' ||
      status === 'reserved' ||
      status === 'invalid' ||
      (Boolean(storeName && storeName.trim().length >= 3) && suggestions.length > 0));

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-bold text-slate-700">
        {label}
      </label>
      <div
        className={`flex items-center rounded-xl border bg-white overflow-hidden transition-colors ${borderClass}`}
      >
        <span className="px-2.5 py-2 bg-slate-50 border-r border-slate-200 text-xs font-mono text-slate-500 shrink-0 select-none">
          {getDisplayHost() ? `${getDisplayHost()}/` : '/'}
        </span>
        <input
          id={id}
          type="text"
          required={required}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(sanitizeSlugTyping(e.target.value))}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-transparent focus:outline-none disabled:opacity-60"
        />
      </div>

      {status === 'checking' && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF6B00]" aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      {status === 'available' && (
        <div className="inline-flex items-center gap-1.5 rounded-md bg-[#ECFDF5] border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-[#065F46]">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      {(status === 'taken' || status === 'reserved' || status === 'invalid') && (
        <div className="inline-flex items-center gap-1.5 rounded-md bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-bold text-red-700">
          <XCircle className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      {shouldShowSuggestions && (loadingSuggestions && suggestions.length === 0 ? (
        <div className="text-[11px] text-slate-400">Finding available slug suggestions...</div>
      ) : suggestions.length > 0 ? (
        <div className="pt-1 space-y-1">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <Sparkles className="w-3 h-3 text-[#FF6B00]" aria-hidden="true" />
            Available suggestions:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handlePickSuggestion(chip)}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-[#ECFDF5] hover:bg-emerald-100 text-[#065F46] px-2.5 py-1 text-[11px] font-mono font-bold transition-colors cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      ) : null)}
    </div>
  );
};
