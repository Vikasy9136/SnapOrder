import React, { useEffect, useMemo, useState } from 'react';
import { Check, LayoutGrid, List, Palette, Save } from 'lucide-react';
import { SearchableSelect } from '../SearchableSelect';
import { ImageUploadCameraField } from '../ImageUploadCameraField';
import {
  getThemesByCategory,
  THEME_CATEGORY_LABELS,
  THEME_TEMPLATES,
  type StoreThemeTemplate,
  type ThemeCardStyle,
  type ThemeCategory,
} from '../../data/themes';
import type { Shop } from '../../types';
import { resolveShopTheme } from '../../utils/theme';
import { MiniStorePreview } from './MiniStorePreview';

interface AdminThemesTabProps {
  shops: Shop[];
  onUpdateShop: (shop: Shop) => void;
}

const CATEGORIES: Array<ThemeCategory | 'all'> = [
  'all',
  'retail',
  'restaurant',
  'bakery',
  'medical',
  'lifestyle',
];

export const AdminThemesTab: React.FC<AdminThemesTabProps> = ({ shops, onUpdateShop }) => {
  const [selectedShopId, setSelectedShopId] = useState<string>(shops[0]?.id || '');
  const [categoryFilter, setCategoryFilter] = useState<ThemeCategory | 'all'>('all');
  const [savedNotice, setSavedNotice] = useState('');

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) || shops[0],
    [shops, selectedShopId]
  );

  const [themeId, setThemeId] = useState<string>('');
  const [primaryColor, setPrimaryColor] = useState<string>('#0C831F');
  const [accentColor, setAccentColor] = useState<string>('#16A34A');
  const [bannerUrl, setBannerUrl] = useState<string>('');
  const [logoUrl, setLogoUrl] = useState<string>('');
  const [bannerHeadline, setBannerHeadline] = useState<string>('');
  const [cardStyle, setCardStyle] = useState<ThemeCardStyle>('grid');

  useEffect(() => {
    if (!selectedShop) return;
    if (selectedShop.id !== selectedShopId) setSelectedShopId(selectedShop.id);
    const resolved = resolveShopTheme(selectedShop);
    setThemeId(resolved.id);
    setPrimaryColor(resolved.primaryColor);
    setAccentColor(resolved.accentColor);
    setBannerUrl(selectedShop.themeConfig?.bannerUrl || selectedShop.heroImageUrl || '');
    setLogoUrl(selectedShop.themeConfig?.logoUrl || '');
    setBannerHeadline(selectedShop.themeConfig?.bannerHeadline || '');
    setCardStyle(resolved.cardStyle);
    setSavedNotice('');
  }, [selectedShop?.id]);

  const visibleTemplates = useMemo(() => getThemesByCategory(categoryFilter), [categoryFilter]);

  const previewTheme = useMemo(
    () =>
      resolveShopTheme({
        businessType: selectedShop?.businessType || 'retail',
        themeColor: primaryColor,
        heroImageUrl: bannerUrl.trim() || undefined,
        themeId,
        themeConfig: {
          ...(selectedShop?.themeConfig || {}),
          primaryColor,
          accentColor,
          bannerUrl: bannerUrl.trim() || undefined,
          logoUrl: logoUrl.trim() || undefined,
          bannerHeadline: bannerHeadline.trim() || undefined,
          cardStyle,
        },
      }),
    [selectedShop, themeId, primaryColor, accentColor, bannerUrl, logoUrl, bannerHeadline, cardStyle]
  );

  const applyTemplate = (tpl: StoreThemeTemplate) => {
    setThemeId(tpl.id);
    setPrimaryColor(tpl.primaryColor);
    setAccentColor(tpl.accentColor);
    setCardStyle(tpl.cardStyle);
    setSavedNotice('');
  };

  const handleSaveTheme = () => {
    if (!selectedShop) return;
    onUpdateShop({
      ...selectedShop,
      themeColor: primaryColor,
      themeId,
      heroImageUrl: bannerUrl.trim() || undefined,
      themeConfig: {
        ...(selectedShop.themeConfig || {}),
        primaryColor,
        accentColor,
        bannerUrl: bannerUrl.trim() || undefined,
        logoUrl: logoUrl.trim() || undefined,
        bannerHeadline: bannerHeadline.trim() || undefined,
        cardStyle,
      },
    });
    setSavedNotice(`Applied "${previewTheme.name}" to ${selectedShop.name}.`);
  };

  if (shops.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <Palette className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
        <h2 className="text-lg font-bold text-slate-900">No stores available yet</h2>
        <p className="text-sm text-slate-500">
          Add a store in Stores &amp; Tenants first to assign a storefront theme template.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Theme Template Engine
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {THEME_TEMPLATES.length} ready-made storefront templates across 5 business categories with live preview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchableSelect
            id="theme-store-select"
            ariaLabel="Select store to customize"
            options={shops.map((s) => ({
              value: s.id,
              label: s.name,
              subtitle: `/${s.slug}`,
              keywords: [s.phoneWhatsApp || '', s.ownerEmail || '', s.id],
            }))}
            value={selectedShop?.id || ''}
            onChange={(val) => setSelectedShopId(val)}
            placeholder="Select store..."
            searchPlaceholder="Search store by name, phone, or ID..."
            emptyText="No stores found"
            className="min-w-[200px]"
          />
          <button
            type="button"
            onClick={handleSaveTheme}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            Save Theme to Store
          </button>
        </div>
      </div>

      {savedNotice && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {savedNotice}
        </div>
      )}

      {/* Category Filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Theme categories">
        {CATEGORIES.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat === 'all' ? `All (${THEME_TEMPLATES.length})` : THEME_CATEGORY_LABELS[cat]}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Template Cards + Customization Overrides */}
        <div className="xl:col-span-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {visibleTemplates.map((tpl) => {
              const selected = themeId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  aria-pressed={selected}
                  className={`text-left bg-white rounded-xl border p-3 transition-colors cursor-pointer space-y-2.5 ${
                    selected
                      ? 'border-[#FF6B00] ring-2 ring-[#FF6B00]/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Miniature visual swatch */}
                  <div
                    className="h-16 rounded-lg overflow-hidden border border-black/5 flex flex-col justify-between p-2"
                    style={{ backgroundColor: tpl.backgroundColor }}
                  >
                    <div
                      className="h-6 rounded-md w-full flex items-center justify-between px-2"
                      style={{
                        background:
                          tpl.heroStyle === 'minimal'
                            ? tpl.surfaceColor
                            : `linear-gradient(135deg, ${tpl.primaryColor} 0%, ${tpl.accentColor} 100%)`,
                      }}
                    >
                      <span
                        className="w-8 h-1.5 rounded-sm"
                        style={{
                          backgroundColor: tpl.heroStyle === 'minimal' ? tpl.primaryColor : '#FFFFFFCC',
                        }}
                      />
                      <span
                        className="w-3 h-3 rounded-sm"
                        style={{
                          backgroundColor: tpl.heroStyle === 'minimal' ? tpl.accentColor : '#FFFFFF55',
                        }}
                      />
                    </div>
                    <div className={tpl.cardStyle === 'grid' ? 'grid grid-cols-3 gap-1' : 'space-y-1'}>
                      {tpl.cardStyle === 'grid' ? (
                        <>
                          <span className="h-4 rounded-sm bg-white border border-black/5" />
                          <span className="h-4 rounded-sm bg-white border border-black/5" />
                          <span className="h-4 rounded-sm bg-white border border-black/5" />
                        </>
                      ) : (
                        <>
                          <span className="block h-2 rounded-sm bg-white border border-black/5" />
                          <span className="block h-2 rounded-sm bg-white border border-black/5" />
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">{tpl.name}</span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {THEME_CATEGORY_LABELS[tpl.category]} · {tpl.cardStyle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Customization Overrides */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Custom Overrides for {selectedShop?.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Fine-tune brand colors, hero banner, headline, and card layout without modifying the base template.
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setCardStyle('grid')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                    cardStyle === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setCardStyle('list')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                    cardStyle === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                  List
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="override-primary" className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="override-primary"
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="w-10 h-9 rounded-lg border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    aria-label="Primary hex color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="override-accent" className="block text-xs font-semibold text-slate-700 mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="override-accent"
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-10 h-9 rounded-lg border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    aria-label="Accent hex color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <ImageUploadCameraField
                inputId="override-logo-url"
                label="Store Logo"
                helperText="Upload a logo or click a live camera photo"
                value={logoUrl}
                onChange={setLogoUrl}
                folder="logos"
                ownerSlug={selectedShop?.slug || 'store'}
                shape="square"
              />
              <ImageUploadCameraField
                inputId="override-banner-url"
                label="Custom Banner Image"
                helperText="Wide cover photo shown at the top of the storefront"
                value={bannerUrl}
                onChange={setBannerUrl}
                folder="heroes"
                ownerSlug={selectedShop?.slug || 'store'}
                shape="banner"
              />
              <div>
                <label htmlFor="override-banner-headline" className="block text-xs font-semibold text-slate-700 mb-1">
                  Banner Headline Override
                </label>
                <input
                  id="override-banner-headline"
                  type="text"
                  value={bannerHeadline}
                  onChange={(e) => setBannerHeadline(e.target.value)}
                  placeholder="e.g. Fresh groceries in 25 minutes"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Mini Storefront Preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-24 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Live Storefront Preview</h3>
            <span className="text-xs text-slate-500">
              {previewTheme.name} · {previewTheme.heroStyle} · {previewTheme.cardStyle}
            </span>
          </div>
          <MiniStorePreview
            storeName={selectedShop?.name || 'Duklo Store'}
            tagline={selectedShop?.tagline || ''}
            theme={previewTheme}
          />
          <p className="text-xs text-slate-500">
            Changes apply dynamically to <span className="font-mono">/{selectedShop?.slug}</span> and{' '}
            <span className="font-mono">/{selectedShop?.slug}/login</span> once saved.
          </p>
        </div>
      </div>
    </div>
  );
};
