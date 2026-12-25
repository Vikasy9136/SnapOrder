import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  Plus,
  Printer,
  QrCode,
  Search,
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
  filterQrCodes,
  normalizeQrPrefix,
} from '../../utils/qrInventory';
import { exportQrBatchPdf, type QrSheetLayout } from '../../utils/qrPdfExport';
import { QRCodeImage } from '../QRCodeCanvas';
import { useToast } from '../Toast';
import { usePlatformSettings } from '../../contexts/PlatformSettingsContext';

interface AdminQrInventoryTabProps {
  qrCodes: QrCodeRecord[];
  shops: Shop[];
  migrationMissing?: boolean;
  siteBaseUrl?: string;
  onQrCodesChange: (next: QrCodeRecord[]) => void;
  onRefresh?: () => Promise<void> | void;
}

export const AdminQrInventoryTab: React.FC<AdminQrInventoryTabProps> = ({
  qrCodes,
  shops,
  migrationMissing = false,
  siteBaseUrl,
  onQrCodesChange,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const { settings: brandSettings } = usePlatformSettings();

  // Bulk generate form
  const [prefix, setPrefix] = useState('SO');
  const [quantity, setQuantity] = useState('10');
  const [batchName, setBatchName] = useState(() => {
    const now = new Date();
    const month = now.toLocaleString('en-US', { month: 'short' });
    return `Batch-${month}-${now.getFullYear()}`;
  });
  const [generating, setGenerating] = useState(false);

  // Filters & export
  const [statusFilter, setStatusFilter] = useState<'all' | QrCodeStatus>('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layout, setLayout] = useState<QrSheetLayout>('standee_9');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sheetPreviewOpen, setSheetPreviewOpen] = useState(false);

  // Admin override modal
  const [editing, setEditing] = useState<QrCodeRecord | null>(null);
  const [editStoreId, setEditStoreId] = useState('');
  const [editTable, setEditTable] = useState('');
  const [editStatus, setEditStatus] = useState<QrCodeStatus>('unassigned');
  const [savingEdit, setSavingEdit] = useState(false);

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

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.min(500, Math.floor(Number(quantity) || 10)));
    const cleanPrefix = normalizeQrPrefix(prefix);
    setGenerating(true);
    try {
      const res = await bulkGenerateQrCodes({
        prefix: cleanPrefix,
        quantity: qty,
        batchName: batchName.trim() || undefined,
        existingItems: qrCodes,
        shops,
      });
      if (res.error) {
        showToast({ title: 'Batch generation failed', description: res.error, variant: 'error' });
        return;
      }
      onQrCodesChange([...res.created, ...qrCodes]);
      if (batchName.trim()) {
        setBatchFilter(batchName.trim());
      }
      showToast({
        title: `Generated ${res.created.length} unique QR codes`,
        description: res.created.length > 0 ? `${res.created[0].code} → ${res.created[res.created.length - 1].code}` : undefined,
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
    setExportingPdf(true);
    try {
      await exportQrBatchPdf({
        items: target,
        siteBaseUrl,
        layout,
        title: batchFilter !== 'all' ? batchFilter : `${brandSettings.brandName} QR Batch`,
      });
      showToast({
        title: 'Print-ready A4 PDF exported',
        description: `${target.length} QR standee cards generated.`,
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
    a.download = `${batchFilter !== 'all' ? batchFilter.toLowerCase().replace(/[^a-z0-9-]+/g, '-') : 'snaporder-qr-codes'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ title: `Exported ${target.length} rows to CSV`, variant: 'success' });
  };

  const openEditModal = (record: QrCodeRecord) => {
    setEditing(record);
    setEditStoreId(record.storeId || shops[0]?.id || '');
    setEditTable(record.tableNumber || '');
    setEditStatus(record.status);
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editStatus === 'active' && !editStoreId) {
      showToast({ title: 'Please select a store to link', variant: 'error' });
      return;
    }
    setSavingEdit(true);
    try {
      const res = await adminUpdateQrCode({
        record: editing,
        storeId: editStatus === 'unassigned' ? null : editStoreId || null,
        status: editStatus,
        tableNumber: editStatus === 'unassigned' ? null : editTable.trim() || null,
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
            ? `Linked to ${res.qr.storeName || 'store'}`
            : `Status set to ${res.qr.status}`,
        variant: 'success',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleQuickAction = async (
    record: QrCodeRecord,
    action: 'unlink' | 'block' | 'unblock' | 'delete'
  ) => {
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
      action === 'block' ? 'blocked' : action === 'unblock' ? (record.storeId ? 'active' : 'unassigned') : 'unassigned';
    const res = await adminUpdateQrCode({
      record,
      storeId: action === 'unlink' ? null : record.storeId || null,
      status: nextStatus,
      tableNumber: action === 'unlink' ? null : record.tableNumber || null,
      shops,
    });
    if (!res.ok || !res.qr) {
      showToast({ title: 'Action failed', description: res.error, variant: 'error' });
      return;
    }
    onQrCodesChange(qrCodes.map((q) => (q.id === res.qr!.id ? res.qr! : q)));
    showToast({
      title:
        action === 'unlink'
          ? `${record.code} unlinked to Unassigned`
          : action === 'block'
          ? `${record.code} blocked`
          : `${record.code} restored`,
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#111827]">
            QR Inventory &amp; Bulk Print
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Generate unique pre-printed standee codes, export A4 PDF sheets for printing, and override any QR link.
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="self-start sm:self-auto rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Refresh Inventory
          </button>
        )}
      </div>

      {migrationMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Database setup pending:</strong> Run{' '}
          <span className="font-mono">supabase/migrations/20261224_preprinted_qr_codes.sql</span>{' '}
          in Supabase SQL Editor to enable live DB persistence and strict Reseller RLS locks. Using local preview storage for now.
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

      {/* Bulk Generate Batch Card */}
      <form
        onSubmit={handleBulkGenerate}
        className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <QrCode className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
          <h3 className="text-sm font-extrabold text-[#111827]">
            Bulk Generate Unique QR Batch
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="qr-prefix" className="block text-xs font-semibold text-slate-700 mb-1">
              Prefix
            </label>
            <input
              id="qr-prefix"
              type="text"
              maxLength={8}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              placeholder="SO"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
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
              Batch Name (optional)
            </label>
            <input
              id="qr-batch"
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="Batch-Dec-2026"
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
                Generate Batch
              </>
            )}
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          Every code redirects via{' '}
          <span className="font-mono text-slate-700">
            {buildQrRedirectUrl(`${normalizeQrPrefix(prefix)}-0001`, siteBaseUrl)}
          </span>
          . Existing auto-generated <span className="font-mono">/{'{storeSlug}'}</span> QRs keep working normally.
        </p>
      </form>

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
              <option value="standee_9">A4: 9 Standees / page</option>
              <option value="sticker_16">A4: 16 Stickers / page</option>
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
              Print / Export PDF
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
              placeholder="Search code, store name, slug, table, or batch..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
          <select
            aria-label="Filter by batch"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#FF6B00]"
          >
            <option value="all">All Batches</option>
            {batchNames.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {/* Inventory Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-3">QR Code</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Linked Store &amp; Table</th>
                <th className="py-3 px-3">Batch</th>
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
                          <div className="font-mono font-bold text-slate-900">{item.code}</div>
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
                          <div className="text-[11px] text-slate-500 font-mono">
                            /{item.storeSlug}
                            {item.tableNumber ? ` · ${item.tableNumber}` : ''}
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
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3 text-[#FF6B00]" aria-hidden="true" />
                          {item.status === 'active' ? 'Edit / Reassign' : 'Link Store'}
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Store / Restaurant
                    </label>
                    <select
                      value={editStoreId}
                      onChange={(e) => setEditStoreId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    >
                      <option value="">Select store...</option>
                      {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (/{s.slug})
                        </option>
                      ))}
                    </select>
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

      {/* Printable A4 Sheet Preview Modal */}
      {sheetPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Printable QR Sheet Preview"
        >
          <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-white px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                A4 Standee Preview ({filtered.length} codes)
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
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
                className={`grid gap-3 ${
                  layout === 'sticker_16' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {filtered.slice(0, 36).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#FED7AA] bg-white overflow-hidden flex flex-col items-center text-center shadow-xs"
                  >
                    <div
                      className="w-full text-white font-extrabold text-xs py-1.5"
                      style={{ backgroundColor: brandSettings.primaryColor || '#FF6B00' }}
                    >
                      {brandSettings.brandName}
                    </div>
                    <div className="p-3 flex flex-col items-center gap-2">
                      <span
                        className="text-[10px] font-bold tracking-wide uppercase"
                        style={{ color: brandSettings.secondaryColor || '#0C831F' }}
                      >
                        Scan to Order
                      </span>
                      <div className="p-1.5 rounded-lg border border-emerald-200 bg-white">
                        <QRCodeImage
                          value={buildQrRedirectUrl(item.code, siteBaseUrl)}
                          size={layout === 'sticker_16' ? 92 : 120}
                          alt={item.code}
                        />
                      </div>
                      <span className="rounded-md border border-[#0C831F] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#065F46]">
                        {item.code}
                      </span>
                      <span className="text-[10px] text-slate-500 truncate max-w-[140px]">
                        {item.tableNumber || item.batchName || 'Pre-Printed Standee'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {filtered.length > 36 && (
                <p className="text-center text-xs text-slate-500 mt-4">
                  Showing first 36 previews. Download the A4 PDF to include all {filtered.length} QR codes.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
