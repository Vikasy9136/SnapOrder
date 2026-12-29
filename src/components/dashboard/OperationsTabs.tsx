import React, { useEffect, useState } from 'react';
import { AlertCircle, CalendarClock, Check, Clock, Copy, Loader2, LocateFixed, MapPin, MessageCircle, Play, Plus, Printer, RotateCcw, Share2, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { uploadMediaFile } from '../../lib/mediaUpload';
import { isSupabaseConfigured } from '../../lib/supabase';
import { ImageUploadCameraField } from '../ImageUploadCameraField';
import type {
  AuthUser,
  DayKey,
  DeliveryDistanceSlab,
  DeliveryPricingMode,
  DeliverySettings,
  OfferTemplate,
  OfferTemplateType,
  OperatingHours,
  Order,
  Product,
  QRDesignConfig,
  QRFrameStyle,
  QRIconName,
  QRLogoStyle,
  QRPatternStyle,
  Shop,
  TableQrRecord,
} from '../../types';
import { PromotionsManagerSection } from '../PromotionsManagerSection';
import { TableQrManager } from '../TableQrManager';
import { PasskeySecurityCard } from '../PasskeySecurityCard';
import { getDefaultQRDesign, resolveQRDesignForShop } from '../../utils/campaigns';
import {
  buildOfferWhatsAppMessage,
  buildWhatsAppLink,
  calculateDelivery,
  formatINR,
  getStorefrontUrl,
  getUpiValidationError,
  isValidPhone,
  normalizeDeliverySlabs,
} from '../../utils/commerce';
import {
  DEFAULT_DELIVERY_RADIUS_KM,
  isValidIndianPincode,
} from '../../utils/geo';
import {
  enqueueSoundboxAnnouncement,
  resolveSoundboxPrefs,
  saveStoredSoundboxPrefs,
  SOUNDBOX_LANGUAGES,
  type SoundboxLanguage,
  unlockSoundboxAudio,
} from '../../utils/soundbox';
import {
  addDaysToDateStr,
  copyMondayHoursToAll,
  DAY_KEYS,
  DAY_LABELS,
  getIstDateParts,
  getStoreOpenStatus,
  normalizeOperatingHours,
} from '../../utils/storeHours';
import {
  buildTableList,
  formatCustomTableLabels,
  MAX_TABLES,
  parseCustomTableLabels,
  resolveEnableTableOrdering,
} from '../../utils/tableOrdering';
import { QR_ICON_OPTIONS, QR_STYLE_PRESETS, QRCodeCard, QRIconGlyph } from '../QRCodeCanvas';
import { WhatsAppPromoSender } from './WhatsAppPromoSender';

/* ------------------ Delivery Rule Engine ------------------ */
const DEFAULT_SAMPLE_SLABS: DeliveryDistanceSlab[] = [
  { id: 'slab-1', minKm: 0, maxKm: 2, fee: 20 },
  { id: 'slab-2', minKm: 2.1, maxKm: 5, fee: 40 },
  { id: 'slab-3', minKm: 5.1, maxKm: 10, fee: 70 },
];

export const DeliveryRulesTab: React.FC<{
  shop: Shop;
  onSaveDelivery: (settings: DeliverySettings) => void;
}> = ({ shop, onSaveDelivery }) => {
  const [form, setForm] = useState<DeliverySettings>(() => ({
    ...shop.deliverySettings,
    pricingMode: shop.deliverySettings.pricingMode || 'flat',
    deliverySlabs:
      shop.deliverySettings.deliverySlabs && shop.deliverySettings.deliverySlabs.length > 0
        ? shop.deliverySettings.deliverySlabs
        : [],
    baseDeliveryFee: shop.deliverySettings.baseDeliveryFee ?? 20,
    perKmCharge: shop.deliverySettings.perKmCharge ?? 10,
    baseIncludedKm: shop.deliverySettings.baseIncludedKm ?? 2,
    maxDeliveryKm: shop.deliverySettings.maxDeliveryKm ?? shop.deliveryRadiusKm ?? 10,
  }));
  const [previewKm, setPreviewKm] = useState(3);
  const [previewOrder, setPreviewOrder] = useState(350);
  const [saved, setSaved] = useState(false);
  const tableOrderingEnabled = resolveEnableTableOrdering(shop);
  const pricingMode: DeliveryPricingMode = form.pricingMode || 'flat';
  const slabs = form.deliverySlabs || [];

  const handleSelectMode = (mode: DeliveryPricingMode) => {
    setForm((prev) => ({
      ...prev,
      pricingMode: mode,
      deliverySlabs:
        mode === 'slabs' && (!prev.deliverySlabs || prev.deliverySlabs.length === 0)
          ? DEFAULT_SAMPLE_SLABS.map((s) => ({ ...s }))
          : prev.deliverySlabs,
    }));
  };

  const handleAddSlab = () => {
    const last = slabs[slabs.length - 1];
    const nextMin = last ? Math.round((last.maxKm + 0.1) * 10) / 10 : 0;
    const nextMax = last ? Math.round((last.maxKm + 3) * 10) / 10 : 2;
    const nextFee = last ? last.fee + 20 : 20;
    setForm((prev) => ({
      ...prev,
      deliverySlabs: [
        ...(prev.deliverySlabs || []),
        { id: `slab-${Date.now()}`, minKm: nextMin, maxKm: nextMax, fee: nextFee },
      ],
    }));
  };

  const handleUpdateSlab = (id: string, patch: Partial<DeliveryDistanceSlab>) => {
    setForm((prev) => ({
      ...prev,
      deliverySlabs: (prev.deliverySlabs || []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleRemoveSlab = (id: string) => {
    setForm((prev) => ({
      ...prev,
      deliverySlabs: (prev.deliverySlabs || []).filter((s) => s.id !== id),
    }));
  };

  const previewCalc = calculateDelivery(previewOrder, form, 'home_delivery', previewKm);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSlabs = pricingMode === 'slabs' ? normalizeDeliverySlabs(slabs) : normalizeDeliverySlabs(slabs);
    onSaveDelivery({
      ...form,
      pricingMode,
      deliverySlabs: cleanedSlabs,
      baseDeliveryFee: Math.max(0, Number(form.baseDeliveryFee) || 0),
      perKmCharge: Math.max(0, Number(form.perKmCharge) || 0),
      baseIncludedKm: Math.max(0, Number(form.baseIncludedKm) || 0),
      maxDeliveryKm:
        Number(form.maxDeliveryKm) > 0 ? Math.max(0.5, Number(form.maxDeliveryKm)) : undefined,
      dineInEnabled: tableOrderingEnabled ? form.dineInEnabled : false,
      minOrderAmount: Math.max(0, Number(form.minOrderAmount) || 0),
      freeDeliveryAbove: Math.max(0, Number(form.freeDeliveryAbove) || 0),
      deliveryFeeBelowThreshold: Math.max(0, Number(form.deliveryFeeBelowThreshold) || 0),
      estimatedTimeMinutes: Math.max(5, Number(form.estimatedTimeMinutes) || 25),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Custom Delivery Rule Engine</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Set flat fees, dynamic KM-wise distance slabs, or per-KM rates — plus free delivery above any order value.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Pricing Mode Switcher */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-800">Delivery Charge Calculation Mode</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'flat', title: 'Flat Fee', desc: 'Single fee below threshold' },
                { id: 'slabs', title: 'KM-wise Slabs', desc: '0–2 km, 2–5 km, etc.' },
                { id: 'per_km', title: 'Base + Per-KM', desc: 'Base rate + ₹/extra km' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectMode(opt.id)}
                className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  pricingMode === opt.id
                    ? 'border-[#FF6B00] bg-[#FFF7ED]'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className={`text-xs font-bold ${pricingMode === opt.id ? 'text-[#CC5500]' : 'text-slate-900'}`}>
                  {opt.title}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Common Core Rules */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="del-min" className="block text-xs font-semibold text-slate-700 mb-1">
              Minimum Order Amount (₹)
            </label>
            <input
              id="del-min"
              type="number"
              min={0}
              value={form.minOrderAmount}
              onChange={(e) => setForm((p) => ({ ...p, minOrderAmount: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <div>
            <label htmlFor="del-free" className="block text-xs font-semibold text-slate-700 mb-1">
              Free Delivery Above Order (₹)
            </label>
            <input
              id="del-free"
              type="number"
              min={0}
              value={form.freeDeliveryAbove}
              onChange={(e) => setForm((p) => ({ ...p, freeDeliveryAbove: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {pricingMode === 'flat'
                ? 'Orders at or above this amount get ₹0 delivery. Set 0 for always free.'
                : 'Any order at or above this amount gets FREE delivery regardless of distance (0 = no global waiver).'}
            </p>
          </div>
          {pricingMode === 'flat' && (
            <div>
              <label htmlFor="del-fee" className="block text-xs font-semibold text-slate-700 mb-1">
                Delivery Fee Below Threshold (₹)
              </label>
              <input
                id="del-fee"
                type="number"
                min={0}
                value={form.deliveryFeeBelowThreshold}
                onChange={(e) => setForm((p) => ({ ...p, deliveryFeeBelowThreshold: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          )}
          <div>
            <label htmlFor="del-max-km" className="block text-xs font-semibold text-slate-700 mb-1">
              Max Delivery Distance (km)
            </label>
            <input
              id="del-max-km"
              type="number"
              min={0}
              step="0.5"
              value={form.maxDeliveryKm ?? ''}
              placeholder="e.g. 10"
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  maxDeliveryKm: e.target.value === '' ? undefined : Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <div>
            <label htmlFor="del-eta" className="block text-xs font-semibold text-slate-700 mb-1">
              Estimated Time (minutes)
            </label>
            <input
              id="del-eta"
              type="number"
              min={5}
              value={form.estimatedTimeMinutes}
              onChange={(e) => setForm((p) => ({ ...p, estimatedTimeMinutes: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
        </div>

        {/* KM-wise Slabs Editor */}
        {pricingMode === 'slabs' && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-800">KM-wise Distance Slabs</div>
                <div className="text-[11px] text-slate-500">
                  Set charge per distance range. Optional “Free Above ₹” overrides global free delivery for that slab.
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddSlab}
                className="inline-flex items-center gap-1 rounded-lg border border-[#FF6B00]/40 bg-[#FFF7ED] px-3 py-1.5 text-xs font-semibold text-[#CC5500] hover:bg-[#FFEDD5] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Slab
              </button>
            </div>

            <div className="space-y-2">
              {slabs.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  No slabs yet. Click “Add Slab” to define distance-based delivery fees.
                </p>
              ) : (
                slabs.map((slab) => (
                  <div
                    key={slab.id}
                    className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_1.2fr_auto] gap-2 items-end bg-slate-50 border border-slate-200 rounded-xl p-3"
                  >
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        From (km)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        value={slab.minKm}
                        onChange={(e) => handleUpdateSlab(slab.id, { minKm: Number(e.target.value) })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        To (km)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        value={slab.maxKm}
                        onChange={(e) => handleUpdateSlab(slab.id, { maxKm: Number(e.target.value) })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        Charge (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={slab.fee}
                        onChange={(e) => handleUpdateSlab(slab.id, { fee: Number(e.target.value) })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        Free Above ₹ (opt.)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={slab.freeAboveOrder ?? ''}
                        placeholder="Global"
                        onChange={(e) =>
                          handleUpdateSlab(slab.id, {
                            freeAboveOrder: e.target.value === '' ? undefined : Number(e.target.value),
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSlab(slab.id)}
                      aria-label="Remove distance slab"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Base + Per-KM Editor */}
        {pricingMode === 'per_km' && (
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="del-base-fee" className="block text-xs font-semibold text-slate-700 mb-1">
                Base Fee (₹)
              </label>
              <input
                id="del-base-fee"
                type="number"
                min={0}
                value={form.baseDeliveryFee ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, baseDeliveryFee: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="del-incl-km" className="block text-xs font-semibold text-slate-700 mb-1">
                Included Distance (km)
              </label>
              <input
                id="del-incl-km"
                type="number"
                min={0}
                step="0.5"
                value={form.baseIncludedKm ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, baseIncludedKm: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="del-per-km" className="block text-xs font-semibold text-slate-700 mb-1">
                Extra Per-KM Charge (₹/km)
              </label>
              <input
                id="del-per-km"
                type="number"
                min={0}
                value={form.perKmCharge ?? 0}
                onChange={(e) => setForm((p) => ({ ...p, perKmCharge: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </div>
        )}

        {/* Live Fee Calculator Preview */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
          <div className="text-xs font-bold text-[#065F46]">Live Delivery Fee Preview</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <label className="text-[11px] font-medium text-slate-700">
              Test Distance (km)
              <input
                type="number"
                min={0}
                step="0.5"
                value={previewKm}
                onChange={(e) => setPreviewKm(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-700">
              Test Order Subtotal (₹)
              <input
                type="number"
                min={0}
                step="50"
                value={previewOrder}
                onChange={(e) => setPreviewOrder(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </label>
            <div className="bg-white border border-emerald-200 rounded-lg px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Customer Pays
              </div>
              <div
                className={`text-sm font-bold font-mono tabular-nums ${
                  previewCalc.isOutsideDeliveryRange
                    ? 'text-red-600'
                    : previewCalc.deliveryFee === 0
                      ? 'text-[#0C831F]'
                      : 'text-slate-900'
                }`}
              >
                {previewCalc.isOutsideDeliveryRange
                  ? 'Out of Range'
                  : previewCalc.deliveryFee === 0
                    ? 'FREE Delivery'
                    : formatINR(previewCalc.deliveryFee)}
              </div>
              {previewCalc.appliedRuleLabel && (
                <div className="text-[10px] text-slate-500 truncate">
                  {previewCalc.appliedRuleLabel}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="text-xs font-bold text-slate-800">Fulfillment Modes</div>
          <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
            <div>
              <div className="text-sm font-semibold text-slate-900">Home Delivery</div>
              <div className="text-xs text-slate-500">Applies free delivery threshold &amp; fee rules above</div>
            </div>
            <input
              type="checkbox"
              checked={form.homeDeliveryEnabled}
              onChange={(e) => setForm((p) => ({ ...p, homeDeliveryEnabled: e.target.checked }))}
              className="w-4 h-4 accent-[#FF6B00]"
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
            <div>
              <div className="text-sm font-semibold text-slate-900">Self-Pickup</div>
              <div className="text-xs text-slate-500">Always zero delivery fee at the store counter</div>
            </div>
            <input
              type="checkbox"
              checked={form.selfPickupEnabled}
              onChange={(e) => setForm((p) => ({ ...p, selfPickupEnabled: e.target.checked }))}
              className="w-4 h-4 accent-[#FF6B00]"
            />
          </label>
          {tableOrderingEnabled && (
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <div>
                <div className="text-sm font-semibold text-slate-900">Dine-In (Table Ordering)</div>
                <div className="text-xs text-slate-500">Reads ?table=X automatically from restaurant table QRs</div>
              </div>
              <input
                type="checkbox"
                checked={form.dineInEnabled}
                onChange={(e) => setForm((p) => ({ ...p, dineInEnabled: e.target.checked }))}
                className="w-4 h-4 accent-[#FF6B00]"
              />
            </label>
          )}
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            className="rounded-lg bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
          >
            Save Delivery Rules
          </button>
          {saved && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C831F]">
              <Check className="w-4 h-4" /> Updated live
            </span>
          )}
        </div>
      </form>
    </div>
  );
};

/* ------------------ Interactive Custom QR Design Studio ------------------ */
export const QRGeneratorTab: React.FC<{
  shop: Shop;
  onUpdateShop: (shop: Shop) => void;
  tableQrCodes?: TableQrRecord[];
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
  tableQrMigrationMissing?: boolean;
  actorUserId?: string | null;
}> = ({
  shop,
  onUpdateShop,
  tableQrCodes = [],
  onTableQrCodesChange,
  tableQrMigrationMissing = false,
  actorUserId,
}) => {
  const tableOrderingEnabled = resolveEnableTableOrdering(shop);
  const [tables, setTables] = useState(
    tableOrderingEnabled ? Math.max(1, shop.tableCount || 6) : 0
  );
  const [customLabelsInput, setCustomLabelsInput] = useState(() =>
    formatCustomTableLabels(shop.tableLabels)
  );
  const dynamicLogoUrl = shop.themeConfig?.logoUrl?.trim() || undefined;
  const [design, setDesign] = useState<QRDesignConfig>(() => resolveQRDesignForShop(shop));
  const [saved, setSaved] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const MAX_LOGO_BYTES = 500 * 1024;

  // Keep QR Studio preview synced when switching stores or when the store logo updates
  useEffect(() => {
    setDesign(resolveQRDesignForShop(shop));
    setTables(tableOrderingEnabled ? Math.max(1, shop.tableCount || 6) : 0);
    setCustomLabelsInput(formatCustomTableLabels(shop.tableLabels));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop.id, dynamicLogoUrl]);

  const parsedCustomLabels = tableOrderingEnabled
    ? parseCustomTableLabels(customLabelsInput)
    : [];
  const tableList = tableOrderingEnabled
    ? buildTableList(tables, parsedCustomLabels)
    : [];

  const handleTablesUpdate = (nextCount: number) => {
    const safe = Math.min(MAX_TABLES, Math.max(0, Math.floor(Number.isFinite(nextCount) ? nextCount : 0)));
    setTables(safe);
    onUpdateShop({ ...shop, tableCount: safe });
  };

  const handleApplyCustomLabels = () => {
    const cleaned = parseCustomTableLabels(customLabelsInput);
    setCustomLabelsInput(formatCustomTableLabels(cleaned));
    onUpdateShop({
      ...shop,
      tableLabels: cleaned,
      tableCount: cleaned.length > 0 ? cleaned.length : Math.max(1, tables || 6),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleClearCustomLabels = () => {
    setCustomLabelsInput('');
    onUpdateShop({ ...shop, tableLabels: [] });
  };

  const applyPreset = (presetId: string) => {
    const preset = QR_STYLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDesign((prev) => ({
      ...prev,
      presetId: preset.id,
      fgColor: preset.fgColor,
      bgColor: preset.bgColor,
      frameColor: preset.frameColor,
      accentColor: preset.accentColor,
      patternStyle: preset.patternStyle,
    }));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('Please choose a valid image file (PNG, JPG, WebP, or SVG).');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      const sizeKb = Math.round(file.size / 1024);
      setLogoError(
        `Logo image is too large (${sizeKb}KB). Please upload an image under 500KB so browser storage stays fast.`
      );
      return;
    }
    setLogoError(null);

    if (isSupabaseConfigured) {
      setUploadingLogo(true);
      try {
        const res = await uploadMediaFile(file, 'logos', shop.slug, MAX_LOGO_BYTES);
        setDesign((prev) => ({
          ...prev,
          logoStyle: 'image',
          logoImageUrl: res.url,
          showCenterLogo: true,
        }));
      } catch (err) {
        setLogoError(
          err instanceof Error ? err.message : 'Logo upload failed. Please try another file.'
        );
      } finally {
        setUploadingLogo(false);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDesign((prev) => ({
          ...prev,
          logoStyle: 'image',
          logoImageUrl: reader.result as string,
          showCenterLogo: true,
        }));
      }
    };
    reader.onerror = () => {
      setLogoError('Could not read the selected image. Please try another file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDesign = () => {
    onUpdateShop({ ...shop, qrDesign: design });
    setSaved(true);
    setTimeout(() => setSaved(false), 2400);
  };

  const handleResetDesign = () => {
    const def = getDefaultQRDesign(shop);
    setDesign(def);
    onUpdateShop({ ...shop, qrDesign: def });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const patternOptions: Array<{ id: QRPatternStyle; label: string }> = [
    { id: 'square', label: 'Square' },
    { id: 'rounded', label: 'Rounded' },
    { id: 'dots', label: 'Dots' },
    { id: 'diamond', label: 'Diamond' },
  ];

  const frameOptions: Array<{ id: QRFrameStyle; label: string }> = [
    { id: 'clean', label: 'Clean' },
    { id: 'poster', label: 'Poster' },
    { id: 'badge', label: 'Bold Badge' },
    { id: 'standee', label: tableOrderingEnabled ? 'Table Standee' : 'Counter Standee' },
  ];

  const logoModes: Array<{ id: QRLogoStyle; label: string }> = [
    { id: 'image', label: dynamicLogoUrl ? 'Store Logo' : 'Upload Logo' },
    { id: 'icon', label: 'Shop Icon' },
    { id: 'monogram', label: 'Monogram' },
  ];

  return (
    <div className="space-y-8">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {tableOrderingEnabled ? 'Custom QR & Table Studio' : 'Store Counter QR Studio'}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {tableOrderingEnabled
              ? 'Design branded QR codes for your storefront counter and every dine-in table.'
              : 'Design a clean counter QR standee so customers scan and order online instantly.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            {tableOrderingEnabled ? 'Print All Tables' : 'Print Poster'}
          </button>
        </div>
      </div>

      {/* Interactive Designer Split */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Preview */}
        <div className="lg:col-span-5 bg-slate-100/80 border border-slate-200 rounded-2xl p-6 flex flex-col items-center">
          <div className="text-xs font-semibold text-slate-500 mb-3 self-start">
            {tableOrderingEnabled ? 'Live Preview · Storefront QR' : 'Live Preview · Counter QR Standee'}
          </div>
          <div className="w-full max-w-[330px]">
            <QRCodeCard
              value={getStorefrontUrl(shop.slug)}
              label={shop.name}
              sublabel={
                tableOrderingEnabled
                  ? 'Menu · Dine-In · Delivery'
                  : 'Scan to Order Online'
              }
              upiId={shop.upiId}
              design={design}
              size={196}
              downloadName={`${shop.slug}-custom-qr.png`}
            />
          </div>
        </div>

        {/* Customization Controls */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          {/* Presets */}
          <div>
            <div className="text-xs font-bold text-slate-800 mb-2.5">Decorative Theme Presets</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {QR_STYLE_PRESETS.map((preset) => {
                const active = design.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1 mb-1.5">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-200 shrink-0"
                        style={{ backgroundColor: preset.fgColor }}
                        aria-hidden="true"
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-200 shrink-0"
                        style={{ backgroundColor: preset.accentColor }}
                        aria-hidden="true"
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-200 shrink-0"
                        style={{ backgroundColor: preset.bgColor }}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-[11px] font-semibold text-slate-900 leading-tight truncate">
                      {preset.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shop Logo / Emblem Above & Inside QR */}
          <div className="space-y-3 pt-1 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2">
              <div>
                <div className="text-xs font-bold text-slate-800">
                  Shop Logo &amp; Emblem (Above &amp; Inside QR)
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Updates both the standee medallion above and the icon inside the QR code.
                </p>
              </div>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg gap-1 self-start shrink-0">
                {logoModes.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      setDesign((p) => ({
                        ...p,
                        logoStyle: mode.id,
                        logoImageUrl:
                          mode.id === 'image' ? p.logoImageUrl || dynamicLogoUrl : p.logoImageUrl,
                        showCenterLogo: mode.id === 'image' ? true : p.showCenterLogo,
                      }))
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      (design.logoStyle || 'icon') === mode.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {(design.logoStyle || 'icon') === 'icon' && (
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {QR_ICON_OPTIONS.map((opt) => {
                  const selected = (design.iconName || 'store') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDesign((p) => ({ ...p, iconName: opt.id as QRIconName }))}
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 px-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <QRIconGlyph name={opt.id} className="w-4 h-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {design.logoStyle === 'image' && (
              <div className="space-y-2.5">
                {dynamicLogoUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-[#ECFDF5] px-3 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={dynamicLogoUrl}
                        alt={`${shop.name} store logo`}
                        className="w-9 h-9 rounded-full object-cover border border-white shadow-sm shrink-0 bg-white"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#065F46] truncate">
                          {design.logoImageUrl === dynamicLogoUrl
                            ? 'Using your live Store Logo'
                            : 'Dynamic Store Logo available'}
                        </div>
                        <div className="text-[11px] text-[#047857] truncate">
                          Shown above and inside the center of every QR code.
                        </div>
                      </div>
                    </div>
                    {design.logoImageUrl !== dynamicLogoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoError(null);
                          setDesign((p) => ({
                            ...p,
                            logoStyle: 'image',
                            logoImageUrl: dynamicLogoUrl,
                            showCenterLogo: true,
                          }));
                        }}
                        className="rounded-lg bg-[#0C831F] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#096918] whitespace-nowrap cursor-pointer"
                      >
                        Use Store Logo
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                    {uploadingLogo ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {uploadingLogo
                      ? 'Uploading logo...'
                      : dynamicLogoUrl
                        ? 'Upload Custom QR Logo (max 500KB)'
                        : 'Choose Logo Image (max 500KB)'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingLogo}
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                  {design.logoImageUrl && design.logoImageUrl !== dynamicLogoUrl && (
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <img
                        src={design.logoImageUrl}
                        alt="Uploaded QR logo preview"
                        className="w-8 h-8 rounded-full object-cover border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setLogoError(null);
                          setDesign((p) => ({
                            ...p,
                            logoImageUrl: dynamicLogoUrl,
                            logoStyle: dynamicLogoUrl ? 'image' : 'icon',
                          }));
                        }}
                        className="text-red-600 hover:underline font-medium cursor-pointer"
                      >
                        {dynamicLogoUrl ? 'Use Store Logo Instead' : 'Remove'}
                      </button>
                    </div>
                  )}
                </div>
                {logoError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
                    <span>{logoError}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pattern & Frame Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-bold text-slate-800 mb-2">Decorative QR Pattern</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                {patternOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDesign((p) => ({ ...p, patternStyle: opt.id, presetId: 'custom' }))}
                    className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      design.patternStyle === opt.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-800 mb-2">Standee Frame Style</div>
              <div className="grid grid-cols-2 gap-1.5">
                {frameOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDesign((p) => ({ ...p, frameStyle: opt.id }))}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      design.frameStyle === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Colors (4 controls including Ornament Accent) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="qr-fg-color" className="block text-xs font-semibold text-slate-700 mb-1">
                QR Color
              </label>
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
                <input
                  id="qr-fg-color"
                  type="color"
                  value={design.fgColor}
                  onChange={(e) => setDesign((p) => ({ ...p, fgColor: e.target.value, presetId: 'custom' }))}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                />
                <span className="text-[10px] font-mono text-slate-600 truncate">{design.fgColor}</span>
              </div>
            </div>
            <div>
              <label htmlFor="qr-accent-color" className="block text-xs font-semibold text-slate-700 mb-1">
                Ornament Gold
              </label>
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
                <input
                  id="qr-accent-color"
                  type="color"
                  value={design.accentColor || design.fgColor}
                  onChange={(e) => setDesign((p) => ({ ...p, accentColor: e.target.value, presetId: 'custom' }))}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                />
                <span className="text-[10px] font-mono text-slate-600 truncate">
                  {design.accentColor || design.fgColor}
                </span>
              </div>
            </div>
            <div>
              <label htmlFor="qr-bg-color" className="block text-xs font-semibold text-slate-700 mb-1">
                Background
              </label>
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
                <input
                  id="qr-bg-color"
                  type="color"
                  value={design.bgColor}
                  onChange={(e) => setDesign((p) => ({ ...p, bgColor: e.target.value, presetId: 'custom' }))}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                />
                <span className="text-[10px] font-mono text-slate-600 truncate">{design.bgColor}</span>
              </div>
            </div>
            <div>
              <label htmlFor="qr-frame-color" className="block text-xs font-semibold text-slate-700 mb-1">
                Frame Color
              </label>
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
                <input
                  id="qr-frame-color"
                  type="color"
                  value={design.frameColor}
                  onChange={(e) => setDesign((p) => ({ ...p, frameColor: e.target.value, presetId: 'custom' }))}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                />
                <span className="text-[10px] font-mono text-slate-600 truncate">{design.frameColor}</span>
              </div>
            </div>
          </div>

          {/* Copy above & below QR */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="qr-welcome-line" className="block text-xs font-semibold text-slate-700 mb-1">
                Top Characters / Tagline
              </label>
              <input
                id="qr-welcome-line"
                type="text"
                maxLength={42}
                value={design.welcomeLine || ''}
                onChange={(e) => setDesign((p) => ({ ...p, welcomeLine: e.target.value }))}
                placeholder="★ WELCOME TO OUR TABLE ★"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="qr-header-text" className="block text-xs font-semibold text-slate-700 mb-1">
                Ribbon Callout Text
              </label>
              <input
                id="qr-header-text"
                type="text"
                maxLength={32}
                value={design.headerText}
                onChange={(e) => setDesign((p) => ({ ...p, headerText: e.target.value }))}
                placeholder="SCAN TO ORDER"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="qr-cta-text" className="block text-xs font-semibold text-slate-700 mb-1">
                Footer Call-To-Action
              </label>
              <input
                id="qr-cta-text"
                type="text"
                maxLength={42}
                value={design.ctaText}
                onChange={(e) => setDesign((p) => ({ ...p, ctaText: e.target.value }))}
                placeholder="Fast Delivery · 0% Fee UPI"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </div>

          {/* Display Toggles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={design.showDecorations !== false}
                onChange={(e) => setDesign((p) => ({ ...p, showDecorations: e.target.checked }))}
                className="w-3.5 h-3.5 accent-[#FF6B00]"
              />
              Ornaments
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={design.showCenterLogo}
                onChange={(e) => setDesign((p) => ({ ...p, showCenterLogo: e.target.checked }))}
                className="w-3.5 h-3.5 accent-[#FF6B00]"
              />
              Center Logo / Icon
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={design.showStoreName}
                onChange={(e) => setDesign((p) => ({ ...p, showStoreName: e.target.checked }))}
                className="w-3.5 h-3.5 accent-[#FF6B00]"
              />
              Shop Name
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={design.showUpiNote}
                onChange={(e) => setDesign((p) => ({ ...p, showUpiNote: e.target.checked }))}
                className="w-3.5 h-3.5 accent-[#FF6B00]"
              />
              UPI Note
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSaveDesign}
                className="rounded-lg bg-[#FF6B00] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
              >
                Save Design to Store
              </button>
              <button
                type="button"
                onClick={handleResetDesign}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset
              </button>
            </div>
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C831F]">
                <Check className="w-4 h-4" />
                {tableOrderingEnabled ? 'Applied to storefront & all tables' : 'Applied to your counter QR standee'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Storefront Counter QR + Conditional Table-Wise QR Generator */}
      <div className="space-y-4">
        {tableOrderingEnabled ? (
          <>
            <div className="no-print rounded-2xl border border-[#FED7AA] bg-[#FFF5EB] p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#111827]">Table-Wise QR Generator</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Generate unique QR cards that auto-fill the customer&apos;s table number at checkout.
                  </p>
                </div>
                <div className="text-xs font-semibold text-[#0C831F] shrink-0">
                  {tableList.length} {tableList.length === 1 ? 'Table' : 'Tables'} Ready
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-3">
                  <label htmlFor="qr-table-count" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Number of Tables (1–{MAX_TABLES})
                  </label>
                  <input
                    id="qr-table-count"
                    type="number"
                    min={1}
                    max={MAX_TABLES}
                    disabled={parsedCustomLabels.length > 0}
                    value={tables}
                    onChange={(e) => handleTablesUpdate(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono tabular-nums focus:outline-none focus:border-[#FF6B00] disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label htmlFor="qr-custom-labels" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Custom Table Labels (optional, comma-separated)
                  </label>
                  <input
                    id="qr-custom-labels"
                    type="text"
                    value={customLabelsInput}
                    onChange={(e) => setCustomLabelsInput(e.target.value)}
                    placeholder="e.g. T1, AC-2, Roof-1"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div className="sm:col-span-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleApplyCustomLabels}
                    className="flex-1 rounded-lg bg-[#111827] px-3 py-2 text-xs font-semibold text-white hover:bg-[#FF6B00] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Apply Labels
                  </button>
                  {customLabelsInput.trim() && (
                    <button
                      type="button"
                      onClick={handleClearCustomLabels}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Printable QR Posters ({tableList.length + 1})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Includes your single store QR plus one auto-filling QR card per table.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <QRCodeCard
                value={getStorefrontUrl(shop.slug)}
                label={shop.name}
                sublabel="Single Store QR · Scan to Order Online"
                upiId={shop.upiId}
                design={design}
                downloadName={`${shop.slug}-storefront-qr.png`}
              />
              {tableList.map((tableLabel) => (
                <QRCodeCard
                  key={tableLabel}
                  value={getStorefrontUrl(shop.slug, tableLabel)}
                  label={`TABLE #${tableLabel} — Scan to Order`}
                  sublabel={`${shop.name} · Dine-In Auto-Fill`}
                  upiId={shop.upiId}
                  design={design}
                  downloadName={`${shop.slug}-table-${tableLabel}-qr.png`}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="no-print">
              <h3 className="text-base font-bold text-slate-900">Store Counter QR Standee</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Place this at your billing counter or storefront window so customers scan and order online.
              </p>
            </div>
            <div className="max-w-sm">
              <QRCodeCard
                value={getStorefrontUrl(shop.slug)}
                label={shop.name}
                sublabel="Scan to Order Online"
                upiId={shop.upiId}
                design={design}
                downloadName={`${shop.slug}-counter-qr.png`}
              />
            </div>
          </>
        )}
      </div>

      {/* Restaurant/Cafe ONLY: Custom Table QR Code Standees (never shown for Kirana/Retail) */}
      {shop.businessType === 'restaurant' && (
        <div className="no-print">
          <TableQrManager
            role="owner"
            shops={[shop]}
            lockedStore={shop}
            records={tableQrCodes}
            onRecordsChange={onTableQrCodesChange || (() => {})}
            actorUserId={actorUserId}
            migrationMissing={tableQrMigrationMissing}
          />
        </div>
      )}
    </div>
  );
};

/* ------------------ Offers & WhatsApp Marketing ------------------ */
const TEMPLATE_PRESETS: Record<OfferTemplateType, { title: string; body: string }> = {
  festival: {
    title: 'Festival Discount',
    body: 'Festive offer at {SHOP_NAME}! Get {DISCOUNT} off your order with code {CODE}. Order directly: {LINK}',
  },
  weekend_combo: {
    title: 'Weekend Combo',
    body: 'Weekend special from {SHOP_NAME}: enjoy {DISCOUNT} off combos using code {CODE}. Browse now: {LINK}',
  },
  free_delivery: {
    title: 'Free Delivery Alert',
    body: 'Order now from {SHOP_NAME} and unlock FREE doorstep delivery on qualifying orders! Use {CODE}: {LINK}',
  },
  new_stock: {
    title: 'New Stock Arrival',
    body: 'Fresh stock just arrived at {SHOP_NAME}! Enjoy {DISCOUNT} off today with code {CODE}. Shop here: {LINK}',
  },
};

export const OffersTab: React.FC<{
  shop: Shop;
  offers: OfferTemplate[];
  orders?: Order[];
  products?: Product[];
  onSaveOffer: (offer: OfferTemplate) => void;
}> = ({ shop, offers, orders = [], products = [], onSaveOffer }) => {
  const [selectedType, setSelectedType] = useState<OfferTemplateType>('festival');
  const [discountPercent, setDiscountPercent] = useState(15);
  const [promoCode, setPromoCode] = useState('SAVE15');
  const [messageBody, setMessageBody] = useState(TEMPLATE_PRESETS.festival.body);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const storeUrl = getStorefrontUrl(shop.slug);
  const previewMessage = buildOfferWhatsAppMessage(
    shop.name,
    storeUrl,
    messageBody,
    discountPercent,
    promoCode
  );

  const handleSelectPreset = (type: OfferTemplateType) => {
    setSelectedType(type);
    const existing = offers.find((o) => o.templateType === type);
    if (existing) {
      setDiscountPercent(existing.discountPercent);
      setPromoCode(existing.promoCode);
      setMessageBody(existing.messageBody);
    } else {
      setMessageBody(TEMPLATE_PRESETS[type].body);
    }
  };

  const handleSave = () => {
    const existing = offers.find((o) => o.templateType === selectedType);
    onSaveOffer({
      id: existing?.id || `off-${Date.now()}`,
      shopId: shop.id,
      templateType: selectedType,
      title: TEMPLATE_PRESETS[selectedType].title,
      discountPercent,
      promoCode: promoCode.trim().toUpperCase(),
      messageBody,
      isActive: true,
    });
    setCopiedId('saved');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewMessage);
      setCopiedId('copied');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="space-y-6">
      <PromotionsManagerSection
        scope="store"
        fixedShop={shop}
        products={products}
        heading="Live Store Banners, Ads & Offers"
        subheading="Create banners, featured ads, or promo codes. Choose a product, category, or offer — button text & links auto-generate and sync live."
      />

      <div>
        <h2 className="text-xl font-bold text-slate-900">Offers &amp; WhatsApp Marketing</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Pick a pre-built campaign template, set your discount and promo code, and share directly on WhatsApp with your storefront link attached.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(TEMPLATE_PRESETS) as OfferTemplateType[]).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => handleSelectPreset(type)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              selectedType === type
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {TEMPLATE_PRESETS[type].title}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="offer-discount" className="block text-xs font-semibold text-slate-700 mb-1">
                Discount (%)
              </label>
              <input
                id="offer-discount"
                type="number"
                min={0}
                max={90}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="offer-code" className="block text-xs font-semibold text-slate-700 mb-1">
                Promo Code
              </label>
              <input
                id="offer-code"
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="offer-body" className="block text-xs font-semibold text-slate-700 mb-1">
              Message Template
            </label>
            <textarea
              id="offer-body"
              rows={4}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Variables: {'{SHOP_NAME}'}, {'{DISCOUNT}'}, {'{CODE}'}, {'{LINK}'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {copiedId === 'saved' ? 'Saved Template' : 'Save Template'}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              {copiedId === 'copied' ? 'Copied Message' : 'Copy Text'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-xs font-bold text-slate-700 mb-3">WhatsApp Preview</div>
            <div className="rounded-xl bg-[#ECFDF5] border border-emerald-200 p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {previewMessage}
            </div>
          </div>
          <a
            href={buildWhatsAppLink('', previewMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            Share on WhatsApp
          </a>
        </div>
      </div>

      {/* Dynamic WhatsApp Promo Sender for Existing Customers */}
      <WhatsAppPromoSender shop={shop} orders={orders} />
    </div>
  );
};

/* ------------------ Store Settings ------------------ */
export const StoreSettingsTab: React.FC<{
  shop: Shop;
  onUpdateShop: (shop: Shop) => void;
  currentUser?: AuthUser | null;
}> = ({ shop, onUpdateShop, currentUser }) => {
  const [name, setName] = useState(shop.name);
  const [tagline, setTagline] = useState(shop.tagline);
  const [themeColor, setThemeColor] = useState(shop.themeColor);
  const [logoUrl, setLogoUrl] = useState(shop.themeConfig?.logoUrl || '');
  const [bannerUrl, setBannerUrl] = useState(
    shop.themeConfig?.bannerUrl || shop.heroImageUrl || ''
  );
  React.useEffect(() => {
    setLogoUrl(shop.themeConfig?.logoUrl || '');
    setBannerUrl(shop.themeConfig?.bannerUrl || shop.heroImageUrl || '');
  }, [shop.id]);
  const [phoneWhatsApp, setPhoneWhatsApp] = useState(shop.phoneWhatsApp);
  const [upiId, setUpiId] = useState(shop.upiId);
  const [address, setAddress] = useState(shop.address);
  const [area, setArea] = useState(shop.area || '');
  const [city, setCity] = useState(shop.city || '');
  const [pincode, setPincode] = useState(shop.pincode || '');
  const [deliveryRadiusKm, setDeliveryRadiusKm] = useState(
    shop.deliveryRadiusKm || DEFAULT_DELIVERY_RADIUS_KM
  );
  const [latitudeInput, setLatitudeInput] = useState(
    typeof shop.latitude === 'number' ? String(shop.latitude) : ''
  );
  const [longitudeInput, setLongitudeInput] = useState(
    typeof shop.longitude === 'number' ? String(shop.longitude) : ''
  );
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState('');
  const [isOpen, setIsOpen] = useState(shop.isOpen);
  const [operatingHours, setOperatingHours] = useState<OperatingHours>(() =>
    normalizeOperatingHours(shop.operatingHours)
  );
  const [isTemporarilyClosed, setIsTemporarilyClosed] = useState(
    Boolean(shop.isTemporarilyClosed)
  );
  const [closureStartDate, setClosureStartDate] = useState(shop.closureStartDate || '');
  const [closureEndDate, setClosureEndDate] = useState(shop.closureEndDate || '');
  const [closureReason, setClosureReason] = useState(shop.closureReason || '');
  const [reopenTimeNote, setReopenTimeNote] = useState(shop.reopenTimeNote || '');
  const [enableTableOrdering, setEnableTableOrdering] = useState(() =>
    resolveEnableTableOrdering(shop)
  );
  const initialSoundbox = resolveSoundboxPrefs(shop);
  const [soundboxEnabled, setSoundboxEnabled] = useState(initialSoundbox.enabled);
  const [soundboxLanguage, setSoundboxLanguage] = useState<SoundboxLanguage>(
    initialSoundbox.language
  );
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState('');

  const liveStatusPreview = getStoreOpenStatus({
    status: shop.status,
    isOpen,
    operatingHours,
    isTemporarilyClosed,
    closureStartDate: closureStartDate || undefined,
    closureEndDate: closureEndDate || undefined,
    closureReason: closureReason || undefined,
    reopenTimeNote: reopenTimeNote || undefined,
  });

  const updateDayHours = (
    day: DayKey,
    patch: Partial<{ open: string; close: string; isClosed: boolean }>
  ) => {
    setOperatingHours((prev) => ({
      ...prev,
      [day]: { ...prev[day], ...patch },
    }));
  };

  const handleScheduleClosedTomorrow = () => {
    const todayIst = getIstDateParts().dateStr;
    const tomorrow = addDaysToDateStr(todayIst, 1);
    setClosureStartDate(tomorrow);
    setClosureEndDate(tomorrow);
    if (!closureReason.trim()) {
      setClosureReason('Closed tomorrow');
    }
  };

  const handleReopenNow = () => {
    setIsOpen(true);
    setIsTemporarilyClosed(false);
    setClosureStartDate('');
    setClosureEndDate('');
    setClosureReason('');
    setReopenTimeNote('');
    onUpdateShop({
      ...shop,
      isOpen: true,
      isTemporarilyClosed: false,
      closureStartDate: undefined,
      closureEndDate: undefined,
      closureReason: '',
      reopenTimeNote: '',
      operatingHours,
    });
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('GPS geolocation is not supported on this browser.');
      return;
    }
    setGpsStatus('loading');
    setGpsMessage('Detecting store coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatitudeInput(String(lat));
        setLongitudeInput(String(lng));
        setGpsStatus('ok');
        setGpsMessage(`GPS captured: ${lat}, ${lng}. Click Save Store Settings to apply.`);
      },
      (err) => {
        setGpsStatus('error');
        setGpsMessage(
          err.message || 'Location permission denied. Enter Latitude/Longitude or Area/Pincode manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleToggleTableOrdering = () => {
    const next = !enableTableOrdering;
    setEnableTableOrdering(next);
    onUpdateShop({
      ...shop,
      enableTableOrdering: next,
      tableCount: next ? Math.max(1, shop.tableCount || 6) : shop.tableCount,
      deliverySettings: {
        ...shop.deliverySettings,
        dineInEnabled: next,
      },
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (phoneWhatsApp.trim() && !isValidPhone(phoneWhatsApp)) {
      setFormError('Enter a valid 10-digit WhatsApp phone number.');
      return;
    }
    const upiError = getUpiValidationError(upiId, true);
    if (upiError) {
      setFormError(upiError);
      return;
    }
    if (pincode.trim() && !isValidIndianPincode(pincode)) {
      setFormError('Enter a valid 6-digit Indian pincode (or leave blank).');
      return;
    }
    const parsedLat = latitudeInput.trim() ? Number(latitudeInput.trim()) : undefined;
    const parsedLng = longitudeInput.trim() ? Number(longitudeInput.trim()) : undefined;
    if (
      (parsedLat !== undefined && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== undefined && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180))
    ) {
      setFormError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    onUpdateShop({
      ...shop,
      name: name.trim() || shop.name,
      tagline: tagline.trim(),
      themeColor,
      heroImageUrl: bannerUrl.trim() || undefined,
      themeConfig: {
        ...(shop.themeConfig || {}),
        primaryColor: shop.themeConfig?.primaryColor || themeColor,
        logoUrl: logoUrl.trim() || undefined,
        bannerUrl: bannerUrl.trim() || undefined,
      },
      phoneWhatsApp: phoneWhatsApp.trim(),
      upiId: upiId.trim(),
      address: address.trim(),
      area: area.trim(),
      city: city.trim(),
      pincode: pincode.trim(),
      latitude: parsedLat,
      longitude: parsedLng,
      deliveryRadiusKm: Math.max(0.5, Number(deliveryRadiusKm) || DEFAULT_DELIVERY_RADIUS_KM),
      isOpen,
      operatingHours,
      isTemporarilyClosed,
      closureStartDate: closureStartDate || undefined,
      closureEndDate: closureEndDate || undefined,
      closureReason: closureReason.trim(),
      reopenTimeNote: reopenTimeNote.trim(),
      enableTableOrdering,
      tableCount: enableTableOrdering ? Math.max(1, shop.tableCount || 6) : shop.tableCount,
      soundboxEnabled,
      soundboxLanguage,
      deliverySettings: {
        ...shop.deliverySettings,
        dineInEnabled: enableTableOrdering ? shop.deliverySettings.dineInEnabled : false,
      },
    });
    saveStoredSoundboxPrefs(shop.id, { enabled: soundboxEnabled, language: soundboxLanguage });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Store Settings</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Branding, WhatsApp order alerts, direct UPI ID, ordering mode, and live store Open/Closed status.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {formError}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50">
          <div>
            <div className="text-sm font-bold text-slate-900">
              Store is currently {isOpen ? 'Open' : 'Closed'}
            </div>
            <div className="text-xs text-slate-500">
              When closed, customers can browse the catalog but cannot place new orders.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !isOpen;
              setIsOpen(next);
              onUpdateShop({ ...shop, isOpen: next });
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              isOpen
                ? 'bg-[#FF6B00] text-white hover:bg-[#E65A00]'
                : 'bg-slate-800 text-white hover:bg-slate-700'
            }`}
          >
            {isOpen ? 'Mark Closed' : 'Mark Open'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-[#FED7AA] bg-[#FFF5EB]">
          <div>
            <div className="text-sm font-bold text-[#111827]">
              Table / Dine-In QR Ordering
            </div>
            <div className="text-xs text-slate-600">
              ON for Restaurants &amp; Cafes (enables table-wise QRs &amp; <span className="font-mono">?table=</span> auto-fill). Keep OFF for Retail, Kirana, Bakery, Dairy &amp; Pharmacy stores.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enableTableOrdering}
            onClick={handleToggleTableOrdering}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              enableTableOrdering
                ? 'bg-[#0C831F] text-white hover:bg-[#0a6b19]'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {enableTableOrdering ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* UPI Soundbox / Voice Alert Settings Card */}
        <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5]/60 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[#111827] flex items-center gap-1.5">
                {soundboxEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-500" aria-hidden="true" />
                )}
                Instant UPI Soundbox Voice Alert
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Announces incoming online UPI payments aloud with a chime in your preferred Indian language.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundboxEnabled}
              onClick={() => {
                const next = !soundboxEnabled;
                setSoundboxEnabled(next);
                saveStoredSoundboxPrefs(shop.id, { enabled: next, language: soundboxLanguage });
                if (next) void unlockSoundboxAudio();
                onUpdateShop({ ...shop, soundboxEnabled: next, soundboxLanguage });
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                soundboxEnabled
                  ? 'bg-[#0C831F] text-white hover:bg-[#0a6b19]'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {soundboxEnabled ? 'Soundbox: ON' : 'Soundbox: OFF'}
            </button>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-emerald-200/70">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="settings-soundbox-lang"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Announcement Language
              </label>
              <select
                id="settings-soundbox-lang"
                value={soundboxLanguage}
                onChange={(e) => {
                  const nextLang = e.target.value as SoundboxLanguage;
                  setSoundboxLanguage(nextLang);
                  saveStoredSoundboxPrefs(shop.id, { enabled: soundboxEnabled, language: nextLang });
                  onUpdateShop({ ...shop, soundboxEnabled, soundboxLanguage: nextLang });
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#FF6B00] cursor-pointer"
              >
                {SOUNDBOX_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:self-end">
              <button
                type="button"
                onClick={async () => {
                  await unlockSoundboxAudio();
                  enqueueSoundboxAnnouncement({
                    id: `settings-test-${Date.now()}`,
                    amount: 100,
                    storeName: name.trim() || shop.name,
                    language: soundboxLanguage,
                    isTest: true,
                  });
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#111827] hover:bg-[#FF6B00] text-white px-4 py-2 text-xs font-bold transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                Test Soundbox
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="st-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Store Name
            </label>
            <input
              id="st-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <div>
            <label htmlFor="st-color" className="block text-xs font-semibold text-slate-700 mb-1">
              Brand Accent Color
            </label>
            <input
              id="st-color"
              type="color"
              value={themeColor}
              onChange={(e) => setThemeColor(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-200 px-1 py-1 bg-white cursor-pointer"
            />
          </div>
        </div>

        <div>
          <label htmlFor="st-tagline" className="block text-xs font-semibold text-slate-700 mb-1">
            Tagline
          </label>
          <input
            id="st-tagline"
            type="text"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Store Logo &amp; Banner</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload an image from your device or click a live camera photo for your storefront.
            </p>
          </div>
          <ImageUploadCameraField
            inputId="st-logo-url"
            label="Store Logo"
            helperText="Square logo shown on your storefront header"
            value={logoUrl}
            onChange={setLogoUrl}
            folder="logos"
            ownerSlug={shop.slug}
            shape="square"
          />
          <ImageUploadCameraField
            inputId="st-banner-url"
            label="Store Banner / Cover Photo"
            helperText="Wide cover photo shown at the top of your storefront"
            value={bannerUrl}
            onChange={setBannerUrl}
            folder="heroes"
            ownerSlug={shop.slug}
            shape="banner"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="st-phone" className="block text-xs font-semibold text-slate-700 mb-1">
              Phone / WhatsApp Number
            </label>
            <input
              id="st-phone"
              type="tel"
              value={phoneWhatsApp}
              onChange={(e) => setPhoneWhatsApp(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <div>
            <label htmlFor="st-upi" className="block text-xs font-semibold text-slate-700 mb-1">
              Shop UPI ID (0% Commission)
            </label>
            <input
              id="st-upi"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="st-address" className="block text-xs font-semibold text-slate-700 mb-1">
            Store Address
          </label>
          <input
            id="st-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
          />
        </div>

        {/* Store Location & GPS Card (Powers Smart Nearby Marketplace) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#FF6B00] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold text-[#111827]">Store Location &amp; GPS</h3>
                <p className="text-xs text-slate-500">
                  Helps nearby customers discover your store and see out-of-stock alternatives in their radius.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleUseCurrentGps}
              disabled={gpsStatus === 'loading'}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#111827] px-3 py-2 text-xs font-semibold text-white hover:bg-[#FF6B00] transition-colors shrink-0 cursor-pointer disabled:opacity-60"
            >
              {gpsStatus === 'loading' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Use Current GPS Location
            </button>
          </div>

          {gpsMessage && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                gpsStatus === 'ok'
                  ? 'bg-[#ECFDF5] border-emerald-200 text-[#065F46]'
                  : gpsStatus === 'error'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              {gpsMessage}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="st-area" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Area / Locality
              </label>
              <input
                id="st-area"
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="e.g. Indiranagar"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="st-city" className="block text-[11px] font-semibold text-slate-700 mb-1">
                City
              </label>
              <input
                id="st-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bengaluru"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="st-pincode" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Pincode (6 digits)
              </label>
              <input
                id="st-pincode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="560038"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="st-radius" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Delivery Radius (km)
              </label>
              <input
                id="st-radius"
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={deliveryRadiusKm}
                onChange={(e) => setDeliveryRadiusKm(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="st-lat" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Latitude (optional)
              </label>
              <input
                id="st-lat"
                type="text"
                inputMode="decimal"
                value={latitudeInput}
                onChange={(e) => setLatitudeInput(e.target.value)}
                placeholder="12.971600"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label htmlFor="st-lng" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Longitude (optional)
              </label>
              <input
                id="st-lng"
                type="text"
                inputMode="decimal"
                value={longitudeInput}
                onChange={(e) => setLongitudeInput(e.target.value)}
                placeholder="77.594600"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </div>
        </div>

        {/* Store Timings & Holidays Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-[#FF6B00] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold text-[#111827]">Store Timings &amp; Holidays</h3>
                <p className="text-xs text-slate-500">
                  Evaluated automatically in IST time on customer devices — zero extra database writes.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${liveStatusPreview.badgeClasses}`}
            >
              <span className={`w-2 h-2 rounded-full ${liveStatusPreview.dotClass}`} aria-hidden="true" />
              {liveStatusPreview.shortLabel}
            </span>
          </div>

          {/* Quick Closure Controls */}
          <div className="rounded-xl border border-[#FED7AA] bg-[#FFF5EB]/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !isTemporarilyClosed;
                  setIsTemporarilyClosed(next);
                  onUpdateShop({ ...shop, isTemporarilyClosed: next, isOpen: next ? false : true });
                  setIsOpen(!next);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  isTemporarilyClosed
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-50'
                }`}
              >
                {isTemporarilyClosed ? 'Paused Today (Tap to Resume)' : 'Close Store Today'}
              </button>
              <button
                type="button"
                onClick={handleScheduleClosedTomorrow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#FED7AA] px-3 py-2 text-xs font-semibold text-[#C2410C] hover:bg-[#FFEDD5] cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                Closed Tomorrow
              </button>
              {(isTemporarilyClosed || closureStartDate || closureEndDate || !isOpen) && (
                <button
                  type="button"
                  onClick={handleReopenNow}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] px-3 py-2 text-xs font-bold text-white hover:bg-[#096918] cursor-pointer"
                >
                  Reopen Store Now
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-close-start" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Holiday / Closure From Date
                </label>
                <input
                  id="st-close-start"
                  type="date"
                  value={closureStartDate}
                  onChange={(e) => setClosureStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="st-close-end" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  To Date
                </label>
                <input
                  id="st-close-end"
                  type="date"
                  value={closureEndDate}
                  min={closureStartDate || undefined}
                  onChange={(e) => setClosureEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-close-reason" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Closure Reason (optional)
                </label>
                <input
                  id="st-close-reason"
                  type="text"
                  value={closureReason}
                  onChange={(e) => setClosureReason(e.target.value)}
                  placeholder="e.g. Closed for Diwali / Maintenance"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="st-reopen-note" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Reopen Time Note (optional)
                </label>
                <input
                  id="st-reopen-note"
                  type="text"
                  value={reopenTimeNote}
                  onChange={(e) => setReopenTimeNote(e.target.value)}
                  placeholder="e.g. Back tomorrow at 11 AM"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
          </div>

          {/* Weekly Mon–Sun Schedule Editor */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">Weekly Schedule (Mon–Sun)</span>
              <button
                type="button"
                onClick={() => setOperatingHours((prev) => copyMondayHoursToAll(prev))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                Copy Monday to all days
              </button>
            </div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {DAY_KEYS.map((day) => {
                const cfg = operatingHours[day];
                return (
                  <div
                    key={day}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 bg-white hover:bg-slate-50/70"
                  >
                    <label className="inline-flex items-center gap-2 min-w-[110px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!cfg.isClosed}
                        onChange={(e) => updateDayHours(day, { isClosed: !e.target.checked })}
                        className="h-4 w-4 accent-[#0C831F] rounded"
                      />
                      <span className="text-xs font-semibold text-slate-800">{DAY_LABELS[day]}</span>
                    </label>

                    {cfg.isClosed ? (
                      <span className="text-[11px] font-semibold text-red-600">Closed</span>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs">
                        <input
                          type="time"
                          aria-label={`${DAY_LABELS[day]} open time`}
                          value={cfg.open}
                          onChange={(e) => updateDayHours(day, { open: e.target.value })}
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                        />
                        <span className="text-slate-400">to</span>
                        <input
                          type="time"
                          aria-label={`${DAY_LABELS[day]} close time`}
                          value={cfg.close}
                          onChange={(e) => updateDayHours(day, { close: e.target.value })}
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            className="rounded-lg bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
          >
            Save Store Settings
          </button>
          {saved && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C831F]">
              <Check className="w-4 h-4" /> Saved
            </span>
          )}
        </div>
      </form>

      {currentUser && (
        <PasskeySecurityCard
          userId={currentUser.id}
          email={currentUser.email}
          role="owner"
          displayName={currentUser.name}
        />
      )}
    </div>
  );
};
