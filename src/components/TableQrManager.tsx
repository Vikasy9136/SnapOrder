import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Unlink,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Shop, TableQrAssignedRole, TableQrRecord } from '../types';
import {
  activatePrePrintedTableQr,
  adminDeleteTableQr,
  adminUpdateTableQr,
  bulkGeneratePrePrintedTableQrs,
  generateCustomTableQrs,
} from '../services/tableQrService';
import {
  buildTableQrRedirectUrl,
  canActivatePrePrintedTableQr,
  canGenerateCustomTableQr,
  canGeneratePrePrintedTableQr,
  canModifyOrDeleteTableQr,
  extractTableQrCodeFromScan,
  filterRestaurantStores,
  filterTableQrRecords,
  parseTableLabelsInput,
} from '../utils/tableQr';
import { exportTableQrBatchPdf, type QrSheetLayout, type QrStandeeTheme } from '../utils/qrPdfExport';
import {
  buildStandeeFooterLines,
  STANDEE_ACTION_BADGE,
  STANDEE_ACTION_TITLE,
  STANDEE_SCAN_HINT,
  STANDEE_TAGLINE_COMPACT,
} from '../utils/qrStandee';
import { QRCodeImage } from './QRCodeCanvas';
import { UpiPaymentStrip } from './UpiPaymentStrip';
import { QrScannerModal } from './QrScannerModal';
import { SearchableSelect } from './SearchableSelect';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { DEFAULT_FULL_LOGO_URL } from '../utils/platformSettings';
import { useToast } from './Toast';

interface TableQrManagerProps {
  role: TableQrAssignedRole;
  shops: Shop[];
  records: TableQrRecord[];
  onRecordsChange: (next: TableQrRecord[]) => void;
  actorUserId?: string | null;
  lockedStore?: Shop;
  siteBaseUrl?: string;
  migrationMissing?: boolean;
}

export const TableQrManager: React.FC<TableQrManagerProps> = ({
  role,
  shops,
  records,
  onRecordsChange,
  actorUserId,
  lockedStore,
  siteBaseUrl,
  migrationMissing = false,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const { showToast } = useToast();

  const restaurantShops = useMemo(
    () => (lockedStore ? (lockedStore.businessType === 'restaurant' ? [lockedStore] : []) : filterRestaurantStores(shops)),
    [shops, lockedStore]
  );

  const allowPrePrintedGen = canGeneratePrePrintedTableQr(role);
  const allowPrePrintedActivate = canActivatePrePrintedTableQr(role);
  const allowCustomGen = canGenerateCustomTableQr(role);
  const allowModifyDelete = canModifyOrDeleteTableQr(role);

  const [section, setSection] = useState<'pre_printed' | 'custom'>(
    allowPrePrintedGen || allowPrePrintedActivate ? 'pre_printed' : 'custom'
  );

  // Pre-printed kit state (Admin generate/print)
  const [kitCount, setKitCount] = useState('9');
  const [kitLayout, setKitLayout] = useState<QrSheetLayout>('standee_9');
  const [generatingKit, setGeneratingKit] = useState(false);
  const [exportingKit, setExportingKit] = useState(false);

  // Activate pre-printed via Camera Scan ONLY (Admin & Sales Partner)
  const [activateOpen, setActivateOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanCode, setScanCode] = useState('');
  const [activateStoreId, setActivateStoreId] = useState(restaurantShops[0]?.id || '');
  const [activateTableNo, setActivateTableNo] = useState('');
  const [activating, setActivating] = useState(false);
  const [activateError, setActivateError] = useState('');

  // Custom Table QR generator (Admin, Sales Partner, Restaurant Owner)
  const [customStoreId, setCustomStoreId] = useState(lockedStore?.id || restaurantShops[0]?.id || '');
  const [customCount, setCustomCount] = useState('4');
  const [customLabelsInput, setCustomLabelsInput] = useState('');
  const [customLayout, setCustomLayout] = useState<QrSheetLayout>('standee_9');
  const [customTheme, setCustomTheme] = useState<QrStandeeTheme>('brand');
  const [generatingCustom, setGeneratingCustom] = useState(false);

  // Admin Edit / Delete state
  const [editTarget, setEditTarget] = useState<TableQrRecord | null>(null);
  const [editStoreId, setEditStoreId] = useState('');
  const [editTableNo, setEditTableNo] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TableQrRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Tracker filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unassigned' | 'active'>('all');

  const restaurantOptions = useMemo(
    () =>
      restaurantShops.map((s) => ({
        value: s.id,
        label: s.name,
        subtitle: `/${s.slug}${s.city ? ` · ${s.city}` : ''}`,
      })),
    [restaurantShops]
  );

  const selectedCustomShop = useMemo(
    () => restaurantShops.find((s) => s.id === (lockedStore?.id || customStoreId)) || restaurantShops[0],
    [restaurantShops, customStoreId, lockedStore]
  );

  const previewLabels = useMemo(
    () => parseTableLabelsInput(customLabelsInput, Number(customCount) || 1),
    [customLabelsInput, customCount]
  );

  const scopedRecords = useMemo(() => {
    const allowedStoreIds = new Set(restaurantShops.map((s) => s.id));
    if (role === 'owner' && lockedStore) {
      return records.filter((r) => r.storeId === lockedStore.id);
    }
    if (role === 'sales_partner') {
      return records.filter(
        (r) =>
          (r.qrType === 'pre_printed' && r.status === 'unassigned') ||
          (r.storeId ? allowedStoreIds.has(r.storeId) : false)
      );
    }
    return records;
  }, [records, restaurantShops, role, lockedStore]);

  const filteredRecords = useMemo(
    () =>
      filterTableQrRecords(scopedRecords, {
        qrType: section,
        status: statusFilter,
        search,
      }),
    [scopedRecords, section, statusFilter, search]
  );

  const prePrintedUnassigned = useMemo(
    () => records.filter((r) => r.qrType === 'pre_printed' && r.status === 'unassigned'),
    [records]
  );

  // Restaurant-only guard
  if (lockedStore && lockedStore.businessType !== 'restaurant') {
    return null;
  }

  const handleGeneratePrePrintedKit = async () => {
    if (!allowPrePrintedGen) return;
    const count = Math.min(90, Math.max(1, Math.floor(Number(kitCount) || 9)));
    setGeneratingKit(true);
    try {
      const res = await bulkGeneratePrePrintedTableQrs(
        count,
        records.map((r) => r.qrCode),
        actorUserId
      );
      if (res.error || res.items.length === 0) {
        showToast({ title: 'Could not generate kit', description: res.error || 'Please try again.', variant: 'error' });
        return;
      }
      onRecordsChange([...res.items, ...records]);
      const filename = await exportTableQrBatchPdf({
        items: res.items,
        mode: 'pre_printed',
        layout: kitLayout,
        siteBaseUrl,
      });
      showToast({
        title: `Generated ${res.items.length} Pre-Printed Table QRs`,
        description: `Downloaded print-ready A4 PDF: ${filename}`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'PDF export failed',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setGeneratingKit(false);
    }
  };

  const handleExportExistingUnassigned = async () => {
    if (!allowPrePrintedGen || prePrintedUnassigned.length === 0) return;
    setExportingKit(true);
    try {
      const filename = await exportTableQrBatchPdf({
        items: prePrintedUnassigned.slice(0, 90),
        mode: 'pre_printed',
        layout: kitLayout,
        siteBaseUrl,
      });
      showToast({ title: 'Pre-Printed Table QR PDF ready', description: filename, variant: 'success' });
    } finally {
      setExportingKit(false);
    }
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowPrePrintedActivate) return;
    setActivateError('');
    const targetShop = restaurantShops.find((s) => s.id === activateStoreId);
    if (!scanCode.trim()) {
      setActivateError('Scan a Pre-Printed Table QR code using the camera first.');
      return;
    }
    if (!targetShop) {
      setActivateError('Select a Restaurant / Cafe store.');
      return;
    }
    if (!activateTableNo.trim()) {
      setActivateError('Enter a Table Number (e.g., Table 1, T-04, AC-2).');
      return;
    }
    setActivating(true);
    try {
      const res = await activatePrePrintedTableQr({
        rawCode: scanCode,
        shop: targetShop,
        tableNumber: activateTableNo,
        role: role === 'admin' ? 'admin' : 'sales_partner',
        actorUserId,
      });
      if (!res.ok || !res.record) {
        setActivateError(res.error || 'Could not activate Table QR.');
        return;
      }
      const exists = records.some((r) => r.id === res.record!.id || r.qrCode === res.record!.qrCode);
      onRecordsChange(
        exists
          ? records.map((r) => (r.id === res.record!.id || r.qrCode === res.record!.qrCode ? res.record! : r))
          : [res.record!, ...records]
      );
      showToast({
        title: 'Table QR Activated!',
        description: `${res.record.qrCode} linked to ${targetShop.name} · ${res.record.tableNumber}.`,
        variant: 'success',
      });
      setActivateOpen(false);
      setScanCode('');
      setActivateTableNo('');
    } finally {
      setActivating(false);
    }
  };

  const handleGenerateCustom = async () => {
    if (!allowCustomGen || !selectedCustomShop) {
      showToast({ title: 'Select a restaurant first', variant: 'warning' });
      return;
    }
    setGeneratingCustom(true);
    try {
      const res = await generateCustomTableQrs({
        shop: selectedCustomShop,
        tableLabels: previewLabels,
        existingCodes: records.map((r) => r.qrCode),
        role,
        actorUserId,
      });
      if (res.error || res.items.length === 0) {
        showToast({ title: 'Could not generate custom table QRs', description: res.error, variant: 'error' });
        return;
      }
      onRecordsChange([...res.items, ...records]);
      const filename = await exportTableQrBatchPdf({
        items: res.items,
        mode: 'custom',
        layout: customLayout,
        theme: customTheme,
        siteBaseUrl,
        restaurantNameOverride: selectedCustomShop.name,
      });
      showToast({
        title: `Generated ${res.items.length} Custom Table Standee${res.items.length > 1 ? 's' : ''}`,
        description: `Downloaded PDF: ${filename}`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'PDF export failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setGeneratingCustom(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!allowModifyDelete || !editTarget) return;
    setSavingEdit(true);
    try {
      const storeId = editStoreId || null;
      const res = await adminUpdateTableQr({
        record: editTarget,
        storeId,
        tableNumber: editTableNo.trim() || null,
        status: storeId ? 'active' : 'unassigned',
        shops: restaurantShops,
      });
      if (!res.ok || !res.record) {
        showToast({ title: 'Update failed', description: res.error, variant: 'error' });
        return;
      }
      onRecordsChange(records.map((r) => (r.id === res.record!.id ? res.record! : r)));
      showToast({ title: 'Table QR updated', variant: 'success' });
      setEditTarget(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUnlink = async (rec: TableQrRecord) => {
    if (!allowModifyDelete) return;
    const res = await adminUpdateTableQr({
      record: rec,
      storeId: null,
      tableNumber: null,
      status: 'unassigned',
      shops: restaurantShops,
    });
    if (!res.ok || !res.record) {
      showToast({ title: 'Unlink failed', description: res.error, variant: 'error' });
      return;
    }
    onRecordsChange(records.map((r) => (r.id === res.record!.id ? res.record! : r)));
    showToast({ title: `Unlinked ${rec.qrCode}`, variant: 'info' });
  };

  const handleConfirmDelete = async () => {
    if (!allowModifyDelete || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await adminDeleteTableQr(deleteTarget.id);
      if (!res.ok) {
        showToast({ title: 'Delete failed', description: res.error, variant: 'error' });
        return;
      }
      onRecordsChange(records.filter((r) => r.id !== deleteTarget.id));
      showToast({ title: `Deleted Table QR ${deleteTarget.qrCode}`, variant: 'success' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-orange-200 bg-white p-4 sm:p-6 space-y-5 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-2.5 py-0.5 text-[11px] font-bold text-[#C2410C] mb-1">
            <UtensilsCrossed className="w-3.5 h-3.5" aria-hidden="true" />
            Restaurants &amp; Cafes Only
          </div>
          <h3 className="text-lg font-extrabold text-slate-900">
            Table QR Code Printing
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {role === 'admin'
              ? 'Generate bulk Pre-Printed Table QR Kits, print custom Restaurant Table Standees, and manage all linked tables.'
              : role === 'sales_partner'
                ? 'Activate Pre-Printed Table QRs via camera scan or print custom Table Standees for your restaurant stores.'
                : 'Generate & print branded Table QR standees for your dine-in tables.'}
          </p>
        </div>

        {(allowPrePrintedGen || allowPrePrintedActivate) && allowCustomGen && (
          <div className="inline-flex rounded-xl bg-slate-100 p-1 shrink-0">
            <button
              type="button"
              onClick={() => setSection('pre_printed')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                section === 'pre_printed' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Pre-Printed Table Kit
            </button>
            <button
              type="button"
              onClick={() => setSection('custom')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                section === 'custom' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Custom Table Standee
            </button>
          </div>
        )}
      </div>

      {migrationMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          Run <code className="font-mono font-bold">supabase/migrations/20261229_table_qr_codes.sql</code> in Supabase SQL Editor to enable real-time multi-device sync for Table QRs.
        </div>
      )}

      {/* SECTION 1: PRE-PRINTED TABLE QR KIT */}
      {section === 'pre_printed' && (allowPrePrintedGen || allowPrePrintedActivate) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 space-y-4">
            {allowPrePrintedGen && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900">
                    Generate Blank Pre-Printed Table QR Kit (A4)
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {prePrintedUnassigned.length} unassigned ready
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Quantity (1–90)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={kitCount}
                      onChange={(e) => setKitCount(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      A4 Sheet Grid
                    </label>
                    <select
                      value={kitLayout}
                      onChange={(e) => setKitLayout(e.target.value as QrSheetLayout)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="standee_9">3×3 Grid (9 / sheet)</option>
                      <option value="standee_4">2×2 Standees (4 / sheet)</option>
                      <option value="sticker_16">4×4 Stickers (16 / sheet)</option>
                    </select>
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      disabled={generatingKit}
                      onClick={() => void handleGeneratePrePrintedKit()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] text-white px-3 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {generatingKit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      Generate &amp; PDF
                    </button>
                  </div>
                </div>
                {prePrintedUnassigned.length > 0 && (
                  <button
                    type="button"
                    disabled={exportingKit}
                    onClick={() => void handleExportExistingUnassigned()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    Re-Print {Math.min(90, prePrintedUnassigned.length)} Unassigned Kit Cards
                  </button>
                )}
              </div>
            )}

            {allowPrePrintedActivate && (
              <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-[#065F46]">
                    Activate Pre-Printed Table QR (Camera Scan Only)
                  </div>
                  <p className="text-xs text-emerald-800/90">
                    Scan the printed 8-character Table QR sticker and link it permanently to a restaurant &amp; table number.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={restaurantShops.length === 0}
                  onClick={() => {
                    setActivateStoreId(restaurantShops[0]?.id || '');
                    setScanCode('');
                    setActivateTableNo('');
                    setActivateError('');
                    setActivateOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-emerald-800 text-white px-4 py-2.5 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  Scan &amp; Link Table QR
                </button>
              </div>
            )}
          </div>

          {/* Sample Pre-Printed Card Preview */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col items-center text-center">
            <div className="text-[11px] font-bold text-slate-500 mb-2">Blank Standee Preview</div>
            <div className="qr-preserve-light w-48 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="bg-[#0C831F] text-white px-2.5 py-2 flex flex-col items-center gap-1">
                <div className="bg-white rounded-xl overflow-hidden h-12 w-12 flex items-center justify-center">
                  <img
                    src={brandSettings.logoUrl || DEFAULT_FULL_LOGO_URL}
                    alt={brandSettings.brandName}
                    className={`w-full h-full object-contain ${!brandSettings.logoUrl ? 'scale-[1.42]' : 'p-1'}`}
                  />
                </div>
                <span className="text-[9px] font-bold tracking-wider uppercase text-white/95">
                  Dine-In Table QR
                </span>
              </div>
              <div className="p-2.5 space-y-2">
                <div className="rounded-lg border border-dashed border-slate-400 px-2 py-1.5 text-left">
                  <div className="text-[9px] font-bold text-slate-400">RESTAURANT NAME</div>
                  <div className="border-t border-slate-200 mt-2 pt-1 text-[9px] font-bold text-[#FF6B00]">
                    TABLE NO.:
                  </div>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <div className="text-[10px] font-extrabold text-slate-900 tracking-wide">
                    {STANDEE_ACTION_TITLE}
                  </div>
                  <span className="rounded-full bg-[#0C831F] px-2 py-0.5 text-[6.5px] font-bold text-white leading-none">
                    {STANDEE_ACTION_BADGE}
                  </span>
                </div>
                <div className="flex justify-center">
                  <QRCodeImage value={buildTableQrRedirectUrl('aB3dEf9G', siteBaseUrl)} size={96} alt="Pre-printed Table QR preview" />
                </div>
                <div className="text-[7px] font-bold text-slate-600 leading-tight -mt-1">
                  {STANDEE_SCAN_HINT}
                </div>
                <div className="inline-block rounded-full border border-[#FF6B00] bg-slate-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                  aB3dEf9G
                </div>
                <UpiPaymentStrip compact />
              </div>
              <div className="border-t border-slate-200 bg-slate-50/70 px-2 py-1.5 text-center">
                {(() => {
                  const foot = buildStandeeFooterLines({
                    appName: brandSettings.brandName,
                    supportPhone: brandSettings.supportPhone,
                  });
                  return (
                    <>
                      {foot.phoneLine && (
                        <div className="text-[7.5px] font-bold text-slate-700 leading-tight">
                          {foot.phoneLine}
                        </div>
                      )}
                      <div className="text-[7px] font-semibold text-slate-600 leading-tight">
                        {foot.poweredByLine}
                      </div>
                      <div className="text-[6px] font-medium text-slate-500 leading-tight mt-0.5">
                        {STANDEE_TAGLINE_COMPACT}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: CUSTOM TABLE QR STANDEE */}
      {section === 'custom' && allowCustomGen && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
            {restaurantShops.length === 0 ? (
              <div className="text-xs text-slate-600 py-4 text-center">
                No Restaurant / Cafe stores available yet. Table QR codes are exclusively for Restaurant / Cafe stores.
              </div>
            ) : (
              <>
                {!lockedStore && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Select Restaurant / Cafe *
                    </label>
                    <SearchableSelect
                      value={customStoreId}
                      onChange={setCustomStoreId}
                      options={restaurantOptions}
                      placeholder="Search restaurant..."
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Number of Tables (1–60)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      disabled={Boolean(customLabelsInput.trim())}
                      value={customCount}
                      onChange={(e) => setCustomCount(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00] disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Standee Theme
                    </label>
                    <select
                      value={customTheme}
                      onChange={(e) => setCustomTheme(e.target.value as QrStandeeTheme)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="brand">Light Clean ({brandSettings.brandName})</option>
                      <option value="dark_matte">Dark Tech Matte</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      A4 Sheet Grid
                    </label>
                    <select
                      value={customLayout}
                      onChange={(e) => setCustomLayout(e.target.value as QrSheetLayout)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="standee_9">3×3 Grid (9 / sheet)</option>
                      <option value="standee_4">2×2 Standees (4 / sheet)</option>
                      <option value="sticker_16">4×4 Stickers (16 / sheet)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Custom Table Labels (optional, comma-separated)
                  </label>
                  <input
                    type="text"
                    value={customLabelsInput}
                    onChange={(e) => setCustomLabelsInput(e.target.value)}
                    placeholder="e.g. Table 1, T-04, AC-2, Rooftop 1"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Will generate <strong>{previewLabels.length}</strong> unique table QR{previewLabels.length > 1 ? 's' : ''}:{' '}
                    <span className="font-mono text-slate-700">
                      {previewLabels.slice(0, 6).join(', ')}
                      {previewLabels.length > 6 ? ` +${previewLabels.length - 6} more` : ''}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={generatingCustom || !selectedCustomShop}
                  onClick={() => void handleGenerateCustom()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {generatingCustom ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                  )}
                  Generate &amp; Print Custom Table Standee PDF
                </button>
              </>
            )}
          </div>

          {/* Live Custom Standee Preview */}
          {selectedCustomShop && (
            <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col items-center text-center">
              <div className="text-[11px] font-bold text-slate-500 mb-2">Live Custom Preview</div>
              <div className="qr-preserve-light w-48 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                <div
                  className={`px-2.5 py-2 flex flex-col items-center gap-1 text-white ${
                    customTheme === 'dark_matte' ? 'bg-slate-900 border-b-2 border-[#0C831F]' : 'bg-[#0C831F]'
                  }`}
                >
                  <div className="bg-white rounded-xl overflow-hidden h-12 w-12 flex items-center justify-center">
                    <img
                      src={brandSettings.logoUrl || DEFAULT_FULL_LOGO_URL}
                      alt={brandSettings.brandName}
                      className={`w-full h-full object-contain ${!brandSettings.logoUrl ? 'scale-[1.42]' : 'p-1'}`}
                    />
                  </div>
                  <span className="text-[9px] font-bold tracking-wider uppercase text-white/95">
                    Dine-In Table QR
                  </span>
                </div>
                <div className="p-2.5 space-y-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 space-y-1">
                    <div className="text-[11px] font-extrabold text-slate-900 truncate">
                      {selectedCustomShop.name}
                    </div>
                    <span className="inline-block rounded-full bg-[#FF6B00] text-white px-2.5 py-0.5 text-[10px] font-bold uppercase">
                      {previewLabels[0] || 'Table 1'}
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <div className="text-[10px] font-extrabold text-slate-900 tracking-wide">
                      {STANDEE_ACTION_TITLE}
                    </div>
                    <span className="rounded-full bg-[#0C831F] px-2 py-0.5 text-[6.5px] font-bold text-white leading-none">
                      {STANDEE_ACTION_BADGE}
                    </span>
                  </div>
                  <div className="flex justify-center">
                    <QRCodeImage value={buildTableQrRedirectUrl('kP9mNx4Q', siteBaseUrl)} size={96} alt="Custom Table QR preview" />
                  </div>
                  <div className="text-[7px] font-bold text-slate-600 leading-tight -mt-1">
                    {STANDEE_SCAN_HINT}
                  </div>
                  <div className="inline-block rounded-full border border-[#FF6B00] bg-slate-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                    kP9mNx4Q
                  </div>
                  <UpiPaymentStrip compact />
                </div>
                <div className="border-t border-slate-200 bg-slate-50/70 px-2 py-1.5 text-center">
                  {(() => {
                    const foot = buildStandeeFooterLines({
                      appName: brandSettings.brandName,
                      supportPhone: brandSettings.supportPhone,
                    });
                    return (
                      <>
                        {foot.phoneLine && (
                          <div className="text-[7.5px] font-bold text-slate-700 leading-tight">
                            {foot.phoneLine}
                          </div>
                        )}
                        <div className="text-[7px] font-semibold text-slate-600 leading-tight">
                          {foot.poweredByLine}
                        </div>
                        <div className="text-[6px] font-medium text-slate-500 leading-tight mt-0.5">
                          {STANDEE_TAGLINE_COMPACT}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tracker List */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, restaurant, or table..."
              className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'unassigned', 'active'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize cursor-pointer ${
                  statusFilter === s
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            <QrCode className="w-7 h-7 text-slate-300 mx-auto mb-1.5" aria-hidden="true" />
            No {section === 'pre_printed' ? 'pre-printed' : 'custom'} table QR codes found yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredRecords.slice(0, 45).map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-extrabold text-slate-900">
                      {rec.qrCode}
                    </div>
                    <div className="text-xs font-semibold text-slate-700 truncate">
                      {rec.storeName || 'Unassigned Blank Kit'}
                    </div>
                    {rec.tableNumber && (
                      <div className="text-[11px] font-bold text-[#FF6B00]">
                        {rec.tableNumber}
                      </div>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                      rec.status === 'active'
                        ? 'bg-[#ECFDF5] text-[#065F46]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {rec.status === 'active' ? 'Active' : 'Unassigned'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                  <span className="text-[10px] font-semibold text-slate-400">
                    {rec.qrType === 'pre_printed' ? 'Pre-Printed' : 'Custom'}
                    {rec.assignedByRole ? ` · by ${rec.assignedByRole.replace('_', ' ')}` : ''}
                  </span>

                  <div className="flex items-center gap-1">
                    {rec.status === 'active' && (
                      <button
                        type="button"
                        onClick={() =>
                          void exportTableQrBatchPdf({
                            items: [rec],
                            mode: rec.qrType,
                            layout: 'standee_4',
                            siteBaseUrl,
                            restaurantNameOverride: rec.storeName,
                          })
                        }
                        title="Download PDF"
                        aria-label={`Download PDF for ${rec.qrCode}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {allowModifyDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditTarget(rec);
                            setEditStoreId(rec.storeId || '');
                            setEditTableNo(rec.tableNumber || '');
                          }}
                          title="Edit / Reassign"
                          aria-label={`Edit ${rec.qrCode}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {rec.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleUnlink(rec)}
                            title="Unlink"
                            aria-label={`Unlink ${rec.qrCode}`}
                            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rec)}
                          title="Delete"
                          aria-label={`Delete ${rec.qrCode}`}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        Admin-only edit
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Camera-Only Pre-Printed Table QR Activation Modal */}
      {activateOpen && allowPrePrintedActivate && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleActivateSubmit}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h4 className="text-base font-bold text-slate-900">Scan &amp; Activate Table QR</h4>
              <button type="button" onClick={() => setActivateOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  1. Scan Pre-Printed Table QR (Camera Only) *
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    {scanCode ? 'Re-Scan QR' : 'Open Camera Scanner'}
                  </button>
                  {scanCode && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-[#ECFDF5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#065F46]">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {scanCode}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  2. Restaurant / Cafe Store *
                </label>
                <SearchableSelect
                  value={activateStoreId}
                  onChange={setActivateStoreId}
                  options={restaurantOptions}
                  placeholder="Select restaurant..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  3. Table Number / Label *
                </label>
                <input
                  type="text"
                  required
                  value={activateTableNo}
                  onChange={(e) => setActivateTableNo(e.target.value)}
                  placeholder="e.g. Table 1, T-04, AC-2"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              {activateError && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                  {activateError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActivateOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={activating || !scanCode}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {activating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Activate &amp; Lock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Camera Scanner Modal */}
      {scannerOpen && (
        <QrScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onDetected={(raw) => {
            const extracted = extractTableQrCodeFromScan(raw);
            setScanCode(extracted);
            setActivateError('');
            setScannerOpen(false);
          }}
        />
      )}

      {/* Admin Edit / Reassign Modal */}
      {allowModifyDelete && editTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5 space-y-4">
            <h4 className="text-base font-bold text-slate-900">
              Edit / Reassign Table QR — <span className="font-mono">{editTarget.qrCode}</span>
            </h4>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Restaurant Store</label>
                <SearchableSelect
                  value={editStoreId}
                  onChange={setEditStoreId}
                  options={[{ value: '', label: 'Unassigned (Clear Link)' }, ...restaurantOptions]}
                  placeholder="Search restaurant..."
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Table Number</label>
                <input
                  type="text"
                  value={editTableNo}
                  onChange={(e) => setEditTableNo(e.target.value)}
                  placeholder="e.g. Table 1"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveEdit()}
                className="rounded-lg bg-[#FF6B00] text-white px-4 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delete Confirmation Modal */}
      {allowModifyDelete && deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-xl p-5 space-y-4">
            <h4 className="text-base font-bold text-red-700">
              Delete Table QR {deleteTarget.qrCode}?
            </h4>
            <p className="text-xs text-slate-600">
              This permanently removes the record from Supabase. Customers scanning this printed sticker will no longer be redirected.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-red-600 text-white px-4 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
