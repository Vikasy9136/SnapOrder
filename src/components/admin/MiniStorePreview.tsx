import React from 'react';
import { ShoppingBag, Store } from 'lucide-react';
import type { ResolvedShopTheme } from '../../utils/theme';

interface MiniStorePreviewProps {
  storeName: string;
  tagline: string;
  theme: ResolvedShopTheme;
  compact?: boolean;
}

const SAMPLE_ITEMS = [
  { id: '1', name: 'Signature House Pack', unit: '500 g', price: '₹240' },
  { id: '2', name: 'Daily Fresh Classic', unit: '1 pc', price: '₹160' },
  { id: '3', name: 'Family Value Combo', unit: 'Set of 3', price: '₹420' },
];

export const MiniStorePreview: React.FC<MiniStorePreviewProps> = ({
  storeName,
  tagline,
  theme,
  compact = false,
}) => {
  const radiusCard =
    theme.borderRadius === 'sharp'
      ? 'rounded-sm'
      : theme.borderRadius === 'soft'
        ? 'rounded-xl'
        : 'rounded-lg';
  const radiusBtn =
    theme.borderRadius === 'sharp'
      ? 'rounded-sm'
      : theme.borderRadius === 'soft'
        ? 'rounded-lg'
        : 'rounded-md';

  const displayName = storeName.trim() || 'Your Store Name';
  const displayHeadline = theme.bannerHeadline || tagline.trim() || 'Fresh catalog ready for QR ordering';

  return (
    <div
      className="border border-slate-200 rounded-xl overflow-hidden"
      style={{ backgroundColor: theme.backgroundColor, color: theme.textColor }}
      data-testid="mini-store-preview"
    >
      {/* Simulated Browser / Mobile Header */}
      <div
        className="h-9 px-3 border-b border-black/5 flex items-center justify-between gap-2"
        style={{ backgroundColor: theme.surfaceColor }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {theme.logoUrl ? (
            <img
              src={theme.logoUrl}
              alt={`${displayName} logo`}
              referrerPolicy="no-referrer"
              className={`w-5 h-5 ${radiusBtn} object-cover bg-white border border-black/10 shrink-0`}
            />
          ) : (
            <span
              className={`w-5 h-5 ${radiusBtn} flex items-center justify-center text-white text-[10px] font-bold shrink-0`}
              style={{ backgroundColor: theme.primaryColor }}
              aria-hidden="true"
            >
              {displayName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="text-[11px] font-bold truncate">{displayName}</span>
        </div>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-white shrink-0 ${radiusBtn}`}
          style={{ backgroundColor: theme.primaryColor }}
        >
          <ShoppingBag className="w-2.5 h-2.5" aria-hidden="true" />
          2
        </span>
      </div>

      <div className={`${compact ? 'p-2.5 space-y-2.5' : 'p-3.5 space-y-3'}`}>
        {/* Hero variants */}
        {theme.heroStyle === 'minimal' ? (
          <div
            className={`p-3 border border-black/10 ${radiusCard}`}
            style={{ backgroundColor: theme.surfaceColor }}
          >
            <div className="text-[10px] font-semibold" style={{ color: theme.primaryColor }}>
              Open now · Direct UPI
            </div>
            <div className="text-xs font-bold mt-0.5 truncate">{displayName}</div>
            <div className="text-[10px] opacity-70 truncate mt-0.5">{displayHeadline}</div>
          </div>
        ) : theme.heroStyle === 'split' ? (
          <div
            className={`overflow-hidden border border-black/10 grid grid-cols-5 ${radiusCard}`}
            style={{ backgroundColor: theme.surfaceColor }}
          >
            <div className="col-span-3 p-3 flex flex-col justify-center">
              <div className="text-[9px] font-semibold" style={{ color: theme.accentColor }}>
                Order Direct
              </div>
              <div className="text-xs font-bold leading-tight mt-0.5 truncate">{displayName}</div>
              <div className="text-[10px] opacity-70 line-clamp-2 mt-0.5">{displayHeadline}</div>
            </div>
            <div
              className="col-span-2 relative min-h-[72px] flex items-center justify-center"
              style={{
                background: `linear-gradient(135deg, ${theme.primaryColor} 0%, ${theme.accentColor} 100%)`,
              }}
            >
              {theme.bannerUrl ? (
                <img
                  src={theme.bannerUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <Store className="w-5 h-5 text-white/80" aria-hidden="true" />
              )}
            </div>
          </div>
        ) : (
          <div
            className={`relative overflow-hidden ${radiusCard} ${compact ? 'h-20' : 'h-24'} flex items-end`}
            style={{
              background:
                theme.heroStyle === 'gradient'
                  ? `linear-gradient(135deg, ${theme.primaryColor} 0%, ${theme.accentColor} 100%)`
                  : theme.primaryColor,
            }}
          >
            {theme.bannerUrl && (
              <img
                src={theme.bannerUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/10" />
            <div className="relative p-2.5 text-white min-w-0 w-full">
              <div className="text-xs font-bold truncate">{displayName}</div>
              <div className="text-[10px] text-white/85 truncate">{displayHeadline}</div>
            </div>
          </div>
        )}

        {/* Active category bar hint */}
        <div className="flex items-center gap-1.5 text-[10px] font-semibold">
          <span
            className={`px-2 py-0.5 text-white ${radiusBtn}`}
            style={{ backgroundColor: theme.primaryColor }}
          >
            All
          </span>
          <span className={`px-2 py-0.5 border border-black/10 opacity-75 ${radiusBtn}`} style={{ backgroundColor: theme.surfaceColor }}>
            Bestsellers
          </span>
          <span className={`px-2 py-0.5 border border-black/10 opacity-75 ${radiusBtn}`} style={{ backgroundColor: theme.surfaceColor }}>
            Combos
          </span>
        </div>

        {/* Product cards in grid or list */}
        {theme.cardStyle === 'grid' ? (
          <div className="grid grid-cols-3 gap-2">
            {SAMPLE_ITEMS.map((item) => (
              <div
                key={item.id}
                className={`border border-black/10 overflow-hidden ${radiusCard} flex flex-col`}
                style={{ backgroundColor: theme.surfaceColor }}
              >
                <div
                  className="h-10 w-full"
                  style={{
                    background: `linear-gradient(135deg, ${theme.primaryColor}22 0%, ${theme.accentColor}28 100%)`,
                  }}
                />
                <div className="p-1.5 space-y-1">
                  <div className="text-[9px] font-bold leading-tight truncate">{item.name}</div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] font-mono tabular-nums font-semibold">
                      {item.price}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[8px] font-bold text-white ${radiusBtn}`}
                      style={{ backgroundColor: theme.primaryColor }}
                    >
                      + Add
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1.5">
            {SAMPLE_ITEMS.slice(0, compact ? 2 : 3).map((item) => (
              <div
                key={item.id}
                className={`border border-black/10 p-2 ${radiusCard} flex items-center justify-between gap-2`}
                style={{ backgroundColor: theme.surfaceColor }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-8 h-8 shrink-0 ${radiusBtn}`}
                    style={{
                      background: `linear-gradient(135deg, ${theme.primaryColor}28 0%, ${theme.accentColor}30 100%)`,
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold truncate">{item.name}</div>
                    <div className="text-[9px] opacity-65">{item.unit}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-mono tabular-nums font-semibold">
                    {item.price}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[9px] font-bold text-white ${radiusBtn}`}
                    style={{ backgroundColor: theme.primaryColor }}
                  >
                    Add
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
