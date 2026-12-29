import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import type { Shop } from '../types';
import {
  checkStoreSlugAvailability,
  evaluateLocalSlugAvailability,
  sanitizeSlugTyping,
  type SlugAvailabilityStatus,
} from '../utils/slugCheck';

interface SlugAvailabilityInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (sanitizedSlug: string) => void;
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
  currentStoreId,
  localShops,
  onStatusChange,
  placeholder = 'sharma-kirana-store',
  required = true,
  disabled = false,
}) => {
  const [status, setStatus] = useState<SlugAvailabilityStatus>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setStatus('idle');
      setMessage('');
      onStatusChange?.('invalid');
      return;
    }

    // Immediate local format/reserved check before debounced Supabase query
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

  const borderClass =
    status === 'available'
      ? 'border-emerald-400 focus-within:border-emerald-500'
      : status === 'taken' || status === 'reserved' || status === 'invalid'
        ? 'border-red-300 bg-red-50/30 focus-within:border-red-500'
        : 'border-slate-200 focus-within:border-[#FF6B00]';

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-bold text-slate-700">
        {label}
      </label>
      <div
        className={`flex items-center rounded-xl border bg-white overflow-hidden transition-colors ${borderClass}`}
      >
        <span className="px-2.5 py-2 bg-slate-50 border-r border-slate-200 text-xs font-mono text-slate-500 shrink-0 select-none">
          duklo.in/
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
    </div>
  );
};
