import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Printer,
  QrCode,
  Search,
  Sparkles,
  Store,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import type { QrCodeRecord, QrCodeStatus, Shop } from '../../types';
import {
  adminDeleteQrCode,
  adminUpdateQrCode,
  bulkGenerateQrCodes,
} from '../../services/qrCodeService';
import {
  buildQrCsvContent,
  buildQrRedirectUrl,
  describeQrAssignment,
  filterQrCodes,
} from '../../utils/qrInventory';
import { exportQrBatchPdf } from '../../utils/qrPdfExport';
import {
  buildStandeeFooterLines,
  STANDEE_ACCEPTED_PAYMENTS,
  STANDEE_ACTION_BADGE,
  STANDEE_ACTION_TITLE,
  type QrSheetLayout,
  type QrStandeeMode,
  type QrStandeeTheme,
} from '../../utils/qrStandee';
import { QRCodeImage } from '../QRCodeCanvas';
import { useToast } from '../Toast';
import { usePlatformSettings } from '../../contexts/PlatformSettingsContext';
import { DEFAULT_APP_LOGO_URL } from '../../utils/platformSettings';
import { AdminLinkQrModal, AdminQrUnlinkConfirmModal } from './AdminQrLinkModal';
import { SearchableSelect } from '../SearchableSelect';

interface AdminQrInventoryTabProps {
  qrCodes: QrCodeRecord[];
  shops: Shop[];
  adminUserId?: string | null;
  migrationMissing?: boolean;
  siteBaseUrl?: string;
  onQrCodesChange: (next: QrCodeRecord[]) => void;
  onRefresh?: () => Promise<void> | void;
}

const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const MAX_CUSTOM_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

export const AdminQrInventoryTab: React.FC<AdminQrInventoryTabProps> = ({
  qrCodes,
  shops,
  adminUserId,
  migrationMissing = false,
  siteBaseUrl,
  onQrCodesChange,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const { settings: brandSettings } = usePlatformSettings();
  const customLogoInputRef = useRef<HTMLInputElement | null>(null);

  // Bulk generate form (no SO- prefix; internal batch metadata only)
  const [quantity, setQuantity] = useState('9');
  const [batchName, setBatchName] = useState(() => {
    const now = new Date();
    const month = now.toLocaleString('en-US', { month: 'short' });
    return `Batch-${month}-${now.getFullYear()}`;
  });
  const [generating, setGenerating] = useState(false);
  const [mixedCaseWarning, setMixedCaseWarning] = useState(false);

  // Standee Print Studio options
  const [standeeMode, setStandeeMode] = useState<QrStandeeMode>('standard');
  const [standeeTheme, setStandeeTheme] = useState<QrStandeeTheme>('brand');
  const [layout, setLayout] = useState<QrSheetLayout>('standee_9');
  const [customShopId, setCustomShopId] = useState('');
  const [customStoreName, setCustomStoreName] = useState('');
  const [customStoreLogoDataUrl, setCustomStoreLogoDataUrl] = useState<string | null>(null);
  const [customLogoName, setCustomLogoName] = useState('');
  const [brandLogoFailed, setBrandLogoFailed] = useState(false);
  const [defaultLogoFailed, setDefaultLogoFailed] = useState(false);

  // Filters & export
  const [statusFilter, setStatusFilter] = useState<'all' | QrCodeStatus>('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sheetPreviewOpen, setSheetPreviewOpen] = useState(false);

  // Admin link / override / unlink confirmation modals
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkModalInitialCode, setLinkModalInitialCode] = useState('');
  const [unlinkTarget, setUnlinkTarget] = useState<QrCodeRecord | null>(null);
  const [unlinkingBusy, setUnlinkingBusy] = useState(false);
  const [editing, setEditing] = useState<QrCodeRecord | null>(null);
  const [editStoreId, setEditStoreId] = useState('');
  const [editTable, setEditTable] = useState('');
  const [editStatus, setEditStatus] = useState<QrCodeStatus>('unassigned');
  const [confirmEditReassign, setConfirmEditReassign] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const selectedCustomShop = useMemo(
    () => shops.find((s) => s.id === customShopId) || null,
    [shops, customShopId]
  );

  const effectiveCustomStoreLogo = useMemo(
    () => customStoreLogoDataUrl || selectedCustomShop?.themeConfig?.logoUrl || null,
    [customStoreLogoDataUrl, selectedCustomShop]
  );

  const standeeFooter = useMemo(
    () =>
      buildStandeeFooterLines({
        appName: brandSettings.brandName,
        supportPhone: brandSettings.supportPhone,
      }),
    [brandSettings.brandName, brandSettings.supportPhone]
  );

  const counts = useMemo(() => {
    let unassigned = 0;
    let active = 0;
    let blocked = 0;
    for (const q of qrCodes) {
      if (q.status === 'active') active += 1;
      else if (q.status === 'blocked') blocked += 1;
      else unassigned += 1;
    }
    return { total: qrCodes.length, unassigned, active, blocked };
  }, [qrCodes]);

  const batchNames = useMemo(() => {
    const set = new Set<string>();
    for (const q of qrCodes) {
      if (q.batchName) set.add(q.batchName);
    }
    return Array.from(set).sort();
  }, [qrCodes]);

  const filtered = useMemo(
    () => filterQrCodes(qrCodes, { status: statusFilter, batch: batchFilter, query: searchQuery }),
    [qrCodes, statusFilter, batchFilter, searchQuery]
  );

  const handleSelectCustomShop = (shopId: string) => {
    setCustomShopId(shopId);
    const match = shops.find((s) => s.id === shopId);
    if (match) {
      setCustomStoreName(match.name);
      setCustomStoreLogoDataUrl(null);
      setCustomLogoName('');
    }
  };

  const handleCustomLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      showToast({
        title: 'Invalid image format',
        description: 'Please upload a PNG, JPG, WebP, or SVG logo.',
        variant: 'error',
      });
      return;
    }
    if (file.size > MAX_CUSTOM_LOGO_BYTES) {
      showToast({
        title: 'File too large',
        description: 'Store logo must be 2 MB or smaller.',
        variant: 'error',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomStoreLogoDataUrl(reader.result);
        setCustomLogoName(file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.min(500, Math.floor(Number(quantity) || 9)));
    setGenerating(true);
    try {
      const res = await bulkGenerateQrCodes({
        quantity: qty,
        batchName: batchName.trim() || undefined,
        existingItems: qrCodes,
        shops,
      });
      if (res.mixedCaseMigrationMissing) {
        setMixedCaseWarning(true);
      }
      if (res.error) {
        showToast({ title: 'Batch generation failed', description: res.error, variant: 'error' });
        return;
      }
      if (!res.mixedCaseMigrationMissing) {
        setMixedCaseWarning(false);
      }
      onQrCodesChange([...res.created, ...qrCodes]);
      if (batchName.trim()) {
        setBatchFilter(batchName.trim());
      }
      const previewList = res.created.slice(0, 3).map((r) => r.code).join(', ');
      showToast({
        title: `Generated ${res.created.length} unique QR codes`,
        description: previewList ? `${previewList}${res.created.length > 3 ? '…' : ''}` : undefined,
        variant: 'success',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleExportPdf = async () => {
    const target = filtered.length > 0 ? filtered : qrCodes;
    if (target.length === 0) {
      showToast({ title: 'Generate QR codes first', variant: 'info' });
      return;
    }
    if (standeeMode === 'custom' && !customStoreName.trim() && !target.some((q) => q.storeName)) {
      showToast({
        title: 'Store name required',
        description: 'Select a store or type a Store Name for Custom Branded standees.',
        variant: 'info',
      });
      return;
    }
    setExportingPdf(true);
    try {
      const filename = await exportQrBatchPdf({
        items: target,
        siteBaseUrl,
        layout,
        mode: standeeMode,
        theme: standeeTheme,
        customStoreName: standeeMode === 'custom' ? customStoreName.trim() : undefined,
        customStoreLogoUrl: standeeMode === 'custom' ? effectiveCustomStoreLogo : null,
      });
      showToast({
        title: 'Print-ready A4 PDF exported',
        description: `${target.length} standee cards saved as ${filename}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'PDF export failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCsv = () => {
    const target = filtered.length > 0 ? filtered : qrCodes;
    if (target.length === 0) {
      showToast({ title: 'No QR codes to export', variant: 'info' });
      return;
    }
    const csv = buildQrCsvContent(target, siteBaseUrl);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${batchFilter !== 'all' ? batchFilter.toLowerCase().replace(/[^a-z0-9-]+/g, '-') : 'qr-codes'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ title: `Exported ${target.length} rows to CSV`, variant: 'success' });
  };

  const openLinkModal = (initialCode = '') => {
    setLinkModalInitialCode(initialCode);
    setLinkModalOpen(true);
  };

  const handleLinkedFromModal = (qr: QrCodeRecord, wasReassign: boolean) => {
    const exists = qrCodes.some((q) => q.id === qr.id || q.code === qr.code);
    onQrCodesChange(
      exists ? qrCodes.map((q) => (q.id === qr.id || q.code === qr.code ? qr : q)) : [qr, ...qrCodes]
    );
    showToast({
      title: wasReassign ? `${qr.code} reassigned` : `${qr.code} linked to store`,
      description: qr.storeName
        ? `Linked to ${qr.storeName}${qr.tableNumber ? ` (${qr.tableNumber})` : ''} by Admin.`
        : 'Linked by Super Admin.',
      variant: 'success',
    });
  };

  const openEditModal = (record: QrCodeRecord) => {
    setEditing(record);
    setEditStoreId(record.storeId || shops[0]?.id || '');
    setEditTable(record.tableNumber || '');
    setEditStatus(record.status);
    setConfirmEditReassign(false);
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editStatus === 'active' && !editStoreId) {
      showToast({ title: 'Please select a store to link', variant: 'error' });
      return;
    }
    const isReassigning =
      editing.status === 'active' &&
      editStatus === 'active' &&
      Boolean(editing.storeId) &&
      editStoreId !== editing.storeId;
    if (isReassigning && !confirmEditReassign) {
      showToast({
        title: 'Confirm reassignment first',
        description: 'Check the confirmation box before moving this active QR to another store.',
        variant: 'info',
      });
      return;
    }
    setSavingEdit(true);
    try {
      const res = await adminUpdateQrCode({
        record: editing,
        storeId: editStatus === 'unassigned' ? null : editStoreId || null,
        status: editStatus,
        tableNumber: editStatus === 'unassigned' ? null : editTable.trim() || null,
        adminUserId: adminUserId || null,
        shops,
      });
      if (!res.ok || !res.qr) {
        showToast({ title: 'Update failed', description: res.error, variant: 'error' });
        return;
      }
      onQrCodesChange(qrCodes.map((q) => (q.id === res.qr!.id ? res.qr! : q)));
      setEditing(null);
      showToast({
        title: `${res.qr.code} updated`,
        description:
          res.qr.status === 'active'
            ? `Linked to ${res.qr.storeName || 'store'} by Admin`
            : `Status set to ${res.qr.status}`,
        variant: 'success',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmUnlink = async () => {
    if (!unlinkTarget) return;
    setUnlinkingBusy(true);
    try {
      const res = await adminUpdateQrCode({
        record: unlinkTarget,
        storeId: null,
        status: 'unassigned',
        tableNumber: null,
        adminUserId: adminUserId || null,
        shops,
      });
      if (!res.ok || !res.qr) {
        showToast({ title: 'Unlink failed', description: res.error, variant: 'error' });
        return;
      }
      onQrCodesChange(qrCodes.map((q) => (q.id === res.qr!.id ? res.qr! : q)));
      showToast({ title: `${unlinkTarget.code} unlinked to Unassigned`, variant: 'success' });
      setUnlinkTarget(null);
    } finally {
      setUnlinkingBusy(false);
    }
  };

  const handleQuickAction = async (
    record: QrCodeRecord,
    action: 'unlink' | 'block' | 'unblock' | 'delete'
  ) => {
    if (action === 'unlink') {
      setUnlinkTarget(record);
      return;
    }
    if (action === 'delete') {
      const res = await adminDeleteQrCode(record.id);
      if (!res.ok) {
        showToast({ title: 'Delete failed', description: res.error, variant: 'error' });
        return;
      }
      onQrCodesChange(qrCodes.filter((q) => q.id !== record.id));
      showToast({ title: `Removed ${record.code}`, variant: 'info' });
      return;
    }

    const nextStatus: QrCodeStatus =
      action === 'block'
        ? 'blocked'
        : record.storeId
        ? 'active'
        : 'unassigned';
    const res = await adminUpdateQrCode({
      record,
      storeId: record.storeId || null,
      status: nextStatus,
      tableNumber: record.tableNumber || null,
      adminUserId: adminUserId || null,
      shops,
    });
    if (!res.ok || !res.qr) {
      showToast({ title: 'Action failed', description: res.error, variant: 'error' });
      return;
    }
    onQrCodesChange(qrCodes.map((q) => (q.id === res.qr!.id ? res.qr! : q)));
    showToast({
      title: action === 'block' ? `${record.code} blocked` : `${record.code} restored`,
      variant: action === 'block' ? 'info' : 'success',
    });
  };

  const copyUrl = async (code: string) => {
    const url = buildQrRedirectUrl(code, siteBaseUrl);
    try {
      await navigator.clipboard.writeText(url);
      showToast({ title: 'Copied QR link', description: url, variant: 'success' });
    } catch {
      showToast({ title: 'Copy failed', description: url, variant: 'info' });
    }
  };

  const primaryHex = brandSettings.primaryColor || '#FF6B00';
  const secondaryHex = brandSettings.secondaryColor || '#0C831F';
  const headerColor = standeeTheme === 'dark_matte' ? '#0F172A' : primaryHex;
  const bracketColor = standeeTheme === 'dark_matte' ? primaryHex : secondaryHex;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#111827]">
            QR Inventory &amp; Standee Print Studio
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Generate random 8-character mixed-case QR IDs (no ambiguous characters) and export print-ready A4 standee sheets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => openLinkModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            Link QR to Store
          </button>
          {onRefresh && (
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Refresh Inventory
            </button>
          )}
        </div>
      </div>

      {migrationMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Database setup pending:</strong> Run{' '}
          <span className="font-mono">supabase/migrations/20261224_preprinted_qr_codes.sql</span> and{' '}
          <span className="font-mono">supabase/migrations/20261225_mixed_case_qr_codes.sql</span>{' '}
          in Supabase SQL Editor to enable live DB persistence and mixed-case QR codes. Using local preview storage for now.
        </div>
      )}

      {!migrationMissing && mixedCaseWarning && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Mixed-case migration needed:</strong> Run{' '}
          <span className="font-mono">supabase/migrations/20261225_mixed_case_qr_codes.sql</span>{' '}
          in Supabase SQL Editor so newly generated codes keep mixed-case 8-char format (e.g.{' '}
          <span className="font-mono font-bold">aB7k9mQ2</span>) instead of legacy uppercase/prefix format.
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Total QR Codes</div>
          <div className="text-2xl font-extrabold text-[#111827] tabular-nums mt-1">
            {counts.total}
          </div>
        </div>
        <div className="rounded-2xl bg-[#FFF5EB] border border-[#FED7AA] p-4">
          <div className="text-xs font-semibold text-[#C2410C]">Unassigned (Ready)</div>
          <div className="text-2xl font-extrabold text-[#FF6B00] tabular-nums mt-1">
            {counts.unassigned}
          </div>
        </div>
        <div className="rounded-2xl bg-[#ECFDF5] border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-[#065F46]">Active &amp; Locked</div>
          <div className="text-2xl font-extrabold text-[#0C831F] tabular-nums mt-1">
            {counts.active}
          </div>
        </div>
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
          <div className="text-xs font-semibold text-rose-700">Blocked / Disabled</div>
          <div className="text-2xl font-extrabold text-rose-600 tabular-nums mt-1">
            {counts.blocked}
          </div>
        </div>
      </div>

      {/* Bulk Generate Batch Card (Secure 8-char Random Mixed-Case, NO prefix) */}
      <form
        onSubmit={handleBulkGenerate}
        className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-[#111827]">
              Generate Random Mixed-Case QR Batch
            </h3>
          </div>
          <span className="rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-mono font-bold text-slate-700">
            Format: 8-char (e.g. aB7k9mQ2)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="qr-qty" className="block text-xs font-semibold text-slate-700 mb-1">
              Quantity (1–500)
            </label>
            <input
              id="qr-qty"
              type="number"
              min={1}
              max={500}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <div>
            <label htmlFor="qr-batch" className="block text-xs font-semibold text-slate-700 mb-1">
              Internal Batch Label (admin only)
            </label>
            <input
              id="qr-batch"
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="e.g. Batch-Dec-2026"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2 text-sm font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Generating...
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" aria-hidden="true" />
                Generate Unique Batch
              </>
            )}
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          Cryptographically random 8-character codes exclude confusing characters (<span className="font-mono font-semibold text-slate-700">0, O, o, l, 1, I</span>) and redirect via{' '}
          <span className="font-mono text-slate-700">{buildQrRedirectUrl('aB7k9mQ2', siteBaseUrl)}</span>.
          Internal batch labels stay strictly inside this table and are never printed on standees.
        </p>
      </form>

      {/* Standee Print Studio Options */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
            <h3 className="text-sm font-extrabold text-[#111827]">Standee Design &amp; Print Mode</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStandeeTheme('brand')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                standeeTheme === 'brand'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/50"
                style={{ backgroundColor: primaryHex }}
              />
              Brand Header
            </button>
            <button
              type="button"
              onClick={() => setStandeeTheme('dark_matte')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                standeeTheme === 'dark_matte'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#0F172A] border border-white/50" />
              Dark Tech Matte
            </button>
          </div>
        </div>

        {/* Two Standee Modes Toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setStandeeMode('standard')}
            className={`text-left rounded-xl border-2 p-3.5 transition-colors cursor-pointer ${
              standeeMode === 'standard'
                ? 'border-[#FF6B00] bg-[#FFF5EB]'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">
                Standard Kit (Pre-Printed Batch)
              </span>
              <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                Blank Box
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Includes a clean dashed <strong>STORE NAME</strong> write-in box so resellers or shopkeepers can write the shop name with a permanent marker.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStandeeMode('custom')}
            className={`text-left rounded-xl border-2 p-3.5 transition-colors cursor-pointer ${
              standeeMode === 'custom'
                ? 'border-[#0C831F] bg-[#ECFDF5]'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                Custom Branded Standee
              </span>
              <span className="rounded bg-white border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-[#0C831F]">
                Paid Add-on
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Prints the shop&apos;s name (and optional store logo) boldly inside the Store Name banner for a custom store standee.
            </p>
          </button>
        </div>

        {/* Custom Branded Inputs */}
        {standeeMode === 'custom' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5 items-end">
            <div>
              <label htmlFor="custom-shop-select" className="block text-[11px] font-bold text-slate-700 mb-1">
                Select Existing Store (optional)
              </label>
              <SearchableSelect
                id="custom-shop-select"
                options={shops.map((s) => ({
                  value: s.id,
                  label: s.name,
                  subtitle: `/${s.slug}`,
                  keywords: [s.phoneWhatsApp || '', s.ownerEmail || '', s.city || '', s.id],
                }))}
                value={customShopId}
                onChange={(val) => handleSelectCustomShop(val)}
                placeholder="Type custom name instead..."
                searchPlaceholder="Search store by name, phone, or ID..."
                emptyText="No stores found"
                clearable
              />
            </div>
            <div>
              <label htmlFor="custom-store-name" className="block text-[11px] font-bold text-slate-700 mb-1">
                Printed Store Name *
              </label>
              <input
                id="custom-store-name"
                type="text"
                value={customStoreName}
                onChange={(e) => setCustomStoreName(e.target.value)}
                placeholder="e.g. Gupta Grocery Store"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0C831F]"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={customLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleCustomLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => customLogoInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer truncate"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {customLogoName ? customLogoName : effectiveCustomStoreLogo ? 'Replace Store Logo' : 'Upload Store Logo'}
                </span>
              </button>
              {customStoreLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomStoreLogoDataUrl(null);
                    setCustomLogoName('');
                  }}
                  title="Remove uploaded logo"
                  className="p-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Filter & Export Bar */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${counts.total})` },
                { id: 'unassigned', label: `Unassigned (${counts.unassigned})` },
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'blocked', label: `Blocked (${counts.blocked})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                  statusFilter === pill.id
                    ? pill.id === 'active'
                      ? 'bg-[#0C831F] text-white border-[#0C831F]'
                      : pill.id === 'unassigned'
                      ? 'bg-[#FF6B00] text-white border-[#FF6B00]'
                      : pill.id === 'blocked'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Print layout"
              value={layout}
              onChange={(e) => setLayout(e.target.value as QrSheetLayout)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#FF6B00]"
            >
              <option value="standee_9">A4: 3×3 (9 Standees / page)</option>
              <option value="standee_4">A4: 2×2 (4 Large Standees / page)</option>
              <option value="sticker_16">A4: 4×4 (16 Stickers / page)</option>
            </select>
            <button
              type="button"
              onClick={() => setSheetPreviewOpen(true)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Preview Sheet
            </button>
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf || filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Export 300-DPI PDF
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search code, store name, slug, table, or internal batch..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <SearchableSelect
            ariaLabel="Filter by batch"
            options={[
              { value: 'all', label: 'All Batches (Internal)' },
              ...batchNames.map((b) => ({ value: b, label: b })),
            ]}
            value={batchFilter}
            onChange={(val) => setBatchFilter(val || 'all')}
            placeholder="All Batches (Internal)"
            searchPlaceholder="Search batch name..."
            emptyText="No batches found"
            className="sm:w-56 shrink-0"
          />
        </div>

        {/* Inventory — Mobile Cards + Desktop Table */}
        <div className="md:hidden divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-slate-500">
              No QR codes found. Generate a new batch above to get started.
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded border border-slate-200 bg-white p-0.5 shrink-0">
                      <QRCodeImage
                        value={buildQrRedirectUrl(item.code, siteBaseUrl)}
                        size={36}
                        alt={item.code}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono font-bold tracking-wide text-sm text-slate-900 truncate">
                        {item.code}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyUrl(item.code)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#FF6B00] cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        /q/{item.code}
                      </button>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {item.status === 'active' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-[#0C831F]">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Active
                      </span>
                    )}
                    {item.status === 'unassigned' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#FFF5EB] border border-[#FED7AA] px-2 py-0.5 text-[11px] font-bold text-[#C2410C]">
                        Unassigned
                      </span>
                    )}
                    {item.status === 'blocked' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                        <Ban className="w-3 h-3" aria-hidden="true" /> Blocked
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-2">
                  <div className="min-w-0">
                    {item.storeName ? (
                      <>
                        <div className="font-semibold text-slate-900 truncate">{item.storeName}</div>
                        <div className="font-mono text-slate-500 truncate">
                          /{item.storeSlug}
                          {item.tableNumber ? ` · ${item.tableNumber}` : ''}
                        </div>
                      </>
                    ) : (
                      <span className="text-slate-400">Not linked to a store</span>
                    )}
                  </div>
                  {item.batchName && (
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 shrink-0">
                      {item.batchName}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      item.status === 'unassigned'
                        ? openLinkModal(item.code)
                        : openEditModal(item)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <Link2 className="w-3 h-3 text-[#FF6B00]" aria-hidden="true" />
                    {item.status === 'active' ? 'Edit / Reassign' : 'Link QR'}
                  </button>
                  {item.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => void handleQuickAction(item, 'unlink')}
                      title="Unlink back to Unassigned"
                      className="p-1.5 rounded-md border border-amber-200 bg-amber-50 text-amber-800 cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {item.status !== 'blocked' ? (
                    <button
                      type="button"
                      onClick={() => void handleQuickAction(item, 'block')}
                      title="Block QR code"
                      className="p-1.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleQuickAction(item, 'unblock')}
                      className="px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-[#0C831F] text-[11px] font-semibold cursor-pointer"
                    >
                      Restore
                    </button>
                  )}
                  <a
                    href={buildQrRedirectUrl(item.code, siteBaseUrl)}
                    target="_blank"
                    rel="noreferrer"
                    title="Open /q/:code link"
                    className="p-1.5 rounded-md border border-slate-200 text-slate-500"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  {item.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => void handleQuickAction(item, 'delete')}
                      title="Delete QR code"
                      className="p-1.5 rounded-md border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-3">QR Code</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Linked Store &amp; Table</th>
                <th className="py-3 px-3">Batch (Internal)</th>
                <th className="py-3 px-3 text-right">Admin Override Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-500">
                    No QR codes found. Generate a new batch above to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded border border-slate-200 bg-white p-0.5 shrink-0">
                          <QRCodeImage
                            value={buildQrRedirectUrl(item.code, siteBaseUrl)}
                            size={32}
                            alt={item.code}
                          />
                        </div>
                        <div>
                          <div className="font-mono font-bold tracking-wide text-slate-900">{item.code}</div>
                          <button
                            type="button"
                            onClick={() => void copyUrl(item.code)}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#FF6B00] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            /q/{item.code}
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {item.status === 'active' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-[#0C831F]">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Active
                        </span>
                      )}
                      {item.status === 'unassigned' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#FFF5EB] border border-[#FED7AA] px-2 py-0.5 text-[11px] font-bold text-[#C2410C]">
                          Unassigned
                        </span>
                      )}
                      {item.status === 'blocked' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                          <Ban className="w-3 h-3" aria-hidden="true" /> Blocked
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {item.storeName ? (
                        <div>
                          <div className="font-semibold text-slate-900">{item.storeName}</div>
                          <div className="text-[11px] text-slate-500 font-mono flex flex-wrap items-center gap-1.5">
                            <span>
                              /{item.storeSlug}
                              {item.tableNumber ? ` · ${item.tableNumber}` : ''}
                            </span>
                            {describeQrAssignment(item) && (
                              <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.2 font-sans text-[10px] font-semibold text-slate-600">
                                By {describeQrAssignment(item)}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">— Not linked —</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {item.batchName || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            item.status === 'unassigned'
                              ? openLinkModal(item.code)
                              : openEditModal(item)
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3 text-[#FF6B00]" aria-hidden="true" />
                          {item.status === 'active' ? 'Edit / Reassign' : 'Link QR to Store'}
                        </button>
                        {item.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleQuickAction(item, 'unlink')}
                            title="Unlink back to Unassigned"
                            className="p-1.5 rounded-md border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {item.status !== 'blocked' ? (
                          <button
                            type="button"
                            onClick={() => void handleQuickAction(item, 'block')}
                            title="Block QR code"
                            className="p-1.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleQuickAction(item, 'unblock')}
                            title="Restore QR code"
                            className="px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-[#0C831F] text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                          >
                            Restore
                          </button>
                        )}
                        <a
                          href={buildQrRedirectUrl(item.code, siteBaseUrl)}
                          target="_blank"
                          rel="noreferrer"
                          title="Open /q/:code link"
                          className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                        {item.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleQuickAction(item, 'delete')}
                            title="Delete QR code"
                            className="p-1.5 rounded-md border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Override Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Admin QR Override"
        >
          <form
            onSubmit={handleSaveOverride}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Admin Override: <span className="font-mono text-[#FF6B00]">{editing.code}</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Super Admin can link, reassign, unlink, edit table number, or block any QR.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as QrCodeStatus)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="active">Active (Linked to Store)</option>
                  <option value="unassigned">Unassigned (Reset &amp; Unlink)</option>
                  <option value="blocked">Blocked (Deactivated)</option>
                </select>
              </div>

              {editStatus !== 'unassigned' && (
                <>
                  <div>
                    <label htmlFor="admin-override-store-select" className="block text-xs font-semibold text-slate-700 mb-1">
                      Store / Restaurant
                    </label>
                    <SearchableSelect
                      id="admin-override-store-select"
                      options={shops.map((s) => ({
                        value: s.id,
                        label: s.name,
                        subtitle: `/${s.slug}`,
                        keywords: [s.phoneWhatsApp || '', s.ownerEmail || '', s.city || '', s.id],
                      }))}
                      value={editStoreId}
                      onChange={(val) => setEditStoreId(val)}
                      placeholder="Select store..."
                      searchPlaceholder="Search store by name, phone, or ID..."
                      emptyText="No stores found"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Table Number (optional)
                    </label>
                    <input
                      type="text"
                      value={editTable}
                      onChange={(e) => setEditTable(e.target.value)}
                      placeholder="e.g. Table 1"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  {editing.status === 'active' &&
                    editStatus === 'active' &&
                    Boolean(editing.storeId) &&
                    editStoreId &&
                    editStoreId !== editing.storeId && (
                      <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmEditReassign}
                          onChange={(e) => setConfirmEditReassign(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[#FF6B00] shrink-0"
                        />
                        <span className="text-[11px] leading-relaxed text-amber-950">
                          Confirm reassigning <strong className="font-mono">{editing.code}</strong>{' '}
                          from <strong>{editing.storeName || 'previous store'}</strong> to{' '}
                          <strong>
                            {shops.find((s) => s.id === editStoreId)?.name || 'new store'}
                          </strong>
                          .
                        </span>
                      </label>
                    )}
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-[#0C831F] hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save Override'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable A4 Sheet Preview Modal (mirrors exact PDF output: zero developer credit, zero batch name) */}
      {sheetPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Printable QR Sheet Preview"
        >
          <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="bg-white px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  A4 Standee Preview ({standeeMode === 'custom' ? 'Custom Branded' : 'Standard Kit'} · {filtered.length} codes)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Clean print cut-marks enabled · Developer credit and batch labels are excluded from printed cards.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-emerald-800 text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Download A4 PDF
                </button>
                <button
                  type="button"
                  onClick={() => setSheetPreviewOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-5">
              <div
                className={`grid gap-4 ${
                  layout === 'standee_4'
                    ? 'grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto'
                    : layout === 'sticker_16'
                    ? 'grid-cols-2 sm:grid-cols-4'
                    : 'grid-cols-1 sm:grid-cols-3'
                }`}
              >
                {filtered.slice(0, 36).map((item) => {
                  const printedStoreName =
                    standeeMode === 'custom' ? customStoreName.trim() || item.storeName || '' : '';
                  const usingCustomLogo = Boolean(brandSettings.logoUrl) && !brandLogoFailed;
                  const activeHeaderLogo = usingCustomLogo
                    ? brandSettings.logoUrl
                    : !defaultLogoFailed
                    ? DEFAULT_APP_LOGO_URL
                    : '';
                  const showLogo = Boolean(activeHeaderLogo);

                  return (
                    <div
                      key={item.id}
                      className="p-1.5 border border-dashed border-slate-400 rounded-sm bg-white/60"
                    >
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col text-center shadow-xs h-full">
                        {/* Top Header Band */}
                        <div
                          className="w-full px-3 py-2.5 flex items-center justify-center gap-2.5 text-white relative"
                          style={{
                            backgroundColor: headerColor,
                            borderBottom: standeeTheme === 'dark_matte' ? `3px solid ${primaryHex}` : undefined,
                          }}
                        >
                          {showLogo && (
                            <div className="w-8 h-8 rounded-lg bg-white p-0.5 shrink-0 flex items-center justify-center shadow-xs">
                              <img
                                src={activeHeaderLogo}
                                alt={brandSettings.brandName}
                                className="w-full h-full object-contain"
                                onError={() => {
                                  if (usingCustomLogo) setBrandLogoFailed(true);
                                  else setDefaultLogoFailed(true);
                                }}
                              />
                            </div>
                          )}
                          <div className={showLogo ? 'text-left min-w-0' : 'text-center min-w-0'}>
                            <div className="text-xs font-extrabold leading-tight truncate">
                              {brandSettings.brandName}
                            </div>
                            <div className="text-[9px] text-slate-100/90 leading-tight truncate">
                              {brandSettings.brandTagline || 'Smart QR Menu & Ordering'}
                            </div>
                          </div>
                        </div>

                        <div className="p-2.5 flex flex-col items-center gap-2 flex-1">
                          {/* White Rounded Store Name Strip */}
                          {standeeMode === 'custom' && printedStoreName ? (
                            <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 flex items-center justify-center gap-2 min-h-[38px]">
                              {effectiveCustomStoreLogo && (
                                <img
                                  src={effectiveCustomStoreLogo}
                                  alt={printedStoreName}
                                  className="w-6 h-6 rounded object-contain bg-white p-0.5 border border-slate-200 shrink-0"
                                />
                              )}
                              <span className="text-xs font-extrabold text-slate-900 truncate">
                                {printedStoreName}
                              </span>
                            </div>
                          ) : (
                            <div className="w-full rounded-lg border border-dashed border-slate-400 bg-white px-2 pt-1 pb-2 min-h-[38px] text-left">
                              <span className="block text-[8px] font-bold tracking-wider text-slate-500 uppercase">
                                STORE NAME
                              </span>
                            </div>
                          )}

                          {/* Action Banner */}
                          <div className="flex flex-col items-center gap-1 pt-0.5">
                            <span className="text-[11px] font-extrabold tracking-wide text-slate-900">
                              {STANDEE_ACTION_TITLE}
                            </span>
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[7.5px] font-extrabold tracking-wider text-white whitespace-nowrap"
                              style={{ backgroundColor: secondaryHex }}
                            >
                              {STANDEE_ACTION_BADGE}
                            </span>
                          </div>

                          {/* Corner-bracketed High-Contrast QR */}
                          <div className="relative p-2 rounded-lg bg-white border border-slate-100 my-0.5">
                            <span
                              className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 rounded-tl"
                              style={{ borderColor: bracketColor }}
                            />
                            <span
                              className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 rounded-tr"
                              style={{ borderColor: bracketColor }}
                            />
                            <span
                              className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 rounded-bl"
                              style={{ borderColor: bracketColor }}
                            />
                            <span
                              className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 rounded-br"
                              style={{ borderColor: bracketColor }}
                            />
                            <QRCodeImage
                              value={buildQrRedirectUrl(item.code, siteBaseUrl)}
                              size={layout === 'standee_4' ? 150 : layout === 'sticker_16' ? 88 : 114}
                              alt={item.code}
                            />
                          </div>

                          {/* Prominent Pill Badge with ONLY the 8-char alphanumeric ID */}
                          <span
                            className="rounded-full bg-slate-50 border px-3.5 py-0.5 font-mono text-xs font-extrabold tracking-wider text-slate-900"
                            style={{ borderColor: headerColor }}
                          >
                            {item.code}
                          </span>

                          {/* Accepted Payments Row */}
                          <div className="text-[8px] font-bold text-slate-600 tracking-tight pt-0.5">
                            {STANDEE_ACCEPTED_PAYMENTS}
                          </div>
                        </div>

                        {/* Clean Mini-Footer: ONLY support_phone (if set) + "Powered by " + app_name */}
                        <div className="border-t border-slate-200 px-2 py-1.5 bg-slate-50/60">
                          {standeeFooter.phoneLine && (
                            <div className="text-[8px] font-bold text-slate-700 leading-tight">
                              {standeeFooter.phoneLine}
                            </div>
                          )}
                          <div className="text-[7.5px] font-semibold text-slate-500 leading-tight">
                            {standeeFooter.poweredByLine}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {filtered.length > 36 && (
                <p className="text-center text-xs text-slate-500 mt-4">
                  Showing first 36 previews. Download the A4 PDF to include all {filtered.length} QR standees.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin Link QR to Store Modal (manual entry / camera scan / searchable store picker) */}
      <AdminLinkQrModal
        open={linkModalOpen}
        initialCode={linkModalInitialCode}
        qrCodes={qrCodes}
        shops={shops}
        adminUserId={adminUserId}
        onClose={() => setLinkModalOpen(false)}
        onLinked={handleLinkedFromModal}
      />

      {/* Admin Unlink Confirmation Modal */}
      <AdminQrUnlinkConfirmModal
        record={unlinkTarget}
        busy={unlinkingBusy}
        onCancel={() => setUnlinkTarget(null)}
        onConfirm={() => void handleConfirmUnlink()}
      />
    </div>
  );
};
