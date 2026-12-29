import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ImageOff,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { searchFreeProductImages } from '../../services/productImageService';
import type { FoodType } from '../../types';
import {
  getWebImageProviderLabel,
  type WebImageCandidate,
  type WebImageProvider,
} from '../../utils/webImageFinder';

interface WebImagePickerProps {
  initialQuery: string;
  foodType?: FoodType;
  selectedUrl?: string;
  onSelect: (candidate: WebImageCandidate) => void;
  onClose?: () => void;
  autoSearch?: boolean;
  compact?: boolean;
}

const ThumbnailTile: React.FC<{
  item: WebImageCandidate;
  selected: boolean;
  onSelect: (item: WebImageCandidate) => void;
}> = ({ item, selected, onSelect }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [item.thumb_url]);

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      aria-label={`Select photo: ${item.alt}`}
      className={`group relative flex flex-col overflow-hidden rounded-xl border-2 text-left transition-all cursor-pointer bg-white focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/40 ${
        selected
          ? 'border-[#0C831F] ring-2 ring-[#0C831F]/20 shadow-sm'
          : 'border-slate-200 hover:border-[#FF6B00]'
      }`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {!failed ? (
          <img
            src={item.thumb_url}
            alt={item.alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400">
            <ImageOff className="h-5 w-5" aria-hidden="true" />
            <span className="text-[10px] font-medium">Preview unavailable</span>
          </div>
        )}

        {selected && (
          <span className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0C831F] text-white shadow">
            <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="px-2 py-1.5 bg-white">
        <div className="truncate text-[10px] font-semibold text-slate-700 leading-tight">
          {item.alt}
        </div>
        <div className="truncate text-[9px] text-slate-400 leading-tight mt-0.5">
          by {item.photographer}
        </div>
      </div>
    </button>
  );
};

export const WebImagePicker: React.FC<WebImagePickerProps> = ({
  initialQuery,
  foodType,
  selectedUrl,
  onSelect,
  onClose,
  autoSearch = true,
  compact = false,
}) => {
  const [keyword, setKeyword] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<WebImageCandidate[]>([]);
  const [provider, setProvider] = useState<WebImageProvider>('none');
  const [message, setMessage] = useState<string>('');
  const [searchedOnce, setSearchedOnce] = useState(false);

  const runSearch = useCallback(
    async (queryToRun: string) => {
      const clean = queryToRun.trim();
      if (clean.length < 2) {
        setMessage('Enter at least 2 characters to search free web photos.');
        setResults([]);
        return;
      }
      setLoading(true);
      setMessage('');
      setSearchedOnce(true);
      try {
        const res = await searchFreeProductImages({ query: clean, foodType });
        setResults(res.results);
        setProvider(res.provider);
        setMessage(res.message || '');
      } finally {
        setLoading(false);
      }
    },
    [foodType]
  );

  useEffect(() => {
    setKeyword(initialQuery);
    if (autoSearch && initialQuery.trim().length >= 2) {
      void runSearch(initialQuery);
    }
  }, [initialQuery, autoSearch, runSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(keyword);
  };

  return (
    <div
      className={`rounded-xl border border-orange-200 bg-orange-50/40 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900">
              Free Web Photo Finder
            </span>
            {provider !== 'none' && results.length > 0 && (
              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {getWebImageProviderLabel(provider)}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Tap any photo below to select it. Refine keywords if needed (e.g. &quot;Indian Curd Bowl&quot;).
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo finder"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-900 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Refine Search Form */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="e.g. Paneer Butter Masala, Indian Curd Bowl..."
            aria-label="Refine free web photo search"
            className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
          />
        </div>
        <button
          type="submit"
          disabled={loading || keyword.trim().length < 2}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Searching...
            </>
          ) : (
            <>
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              Find
            </>
          )}
        </button>
      </form>

      {/* 2x3 Thumbnail Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5" aria-label="Loading photo results">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-200/80" />
              <div className="p-2 space-y-1">
                <div className="h-2.5 w-3/4 rounded bg-slate-200" />
                <div className="h-2 w-1/2 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : results.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5" role="list" aria-label="Free web photo options">
          {results.map((item) => (
            <ThumbnailTile
              key={item.id}
              item={item}
              selected={selectedUrl === item.full_url || selectedUrl === item.thumb_url}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : searchedOnce ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center space-y-2">
          <ImageOff className="w-6 h-6 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="text-xs font-semibold text-slate-700">
            {message || 'No free photos found for this keyword.'}
          </p>
          <p className="text-[11px] text-slate-500">
            Try shorter words (like &quot;Dosa&quot;, &quot;Curd Bowl&quot;, &quot;Milk&quot;) or upload your own photo.
          </p>
        </div>
      ) : null}

      {results.length > 0 && message && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-snug">
          {message}
        </p>
      )}
    </div>
  );
};
