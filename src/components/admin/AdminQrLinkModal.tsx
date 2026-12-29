import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Keyboard,
  Link2,
  Loader2,
  QrCode,
  Store,
  Unlink,
  X,
} from 'lucide-react';
import type { QrCodeRecord, Shop } from '../../types';
import {
  adminLinkQrByCode,
  resolveQrCode,
  type ResolveQrResult,
} from '../../services/qrCodeService';
import { extractQrCodeFromScan, normalizeQrCode } from '../../utils/qrInventory';
import { QrScannerModal } from '../QrScannerModal';
import { SearchableSelect, type SearchableSelectOption } from '../SearchableSelect';

interface AdminLinkQrModalProps {
  open: boolean;
  initialCode?: string;
  initialStoreId?: string;
  qrCodes: QrCodeRecord[];
  shops: Shop[];
  adminUserId?: string | null;
  onClose: () => void;
  onLinked: (qr: QrCodeRecord, wasReassign: boolean) => void;
}

export const AdminLinkQrModal: React.FC<AdminLinkQrModalProps> = ({
  open,
  initialCode = '',
  initialStoreId = '',
  qrCodes,
  shops,
  adminUserId,
  onClose,
  onLinked,
}) => {
  const [qrInput, setQrInput] = useState(initialCode);
  const [manualEntryOpen, setManualEntryOpen] = useState(Boolean(initialCode));
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [confirmReassign, setConfirmReassign] = useState(false);
  const [validating, setValidating] = useState(false);
  const [resolvedStatus, setResolvedStatus] = useState<ResolveQrResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQrInput(initialCode);
    setManualEntryOpen(false);
    setSelectedStoreId(initialStoreId || shops[0]?.id || '');
    setTableNumber('');
    setConfirmReassign(false);
    setResolvedStatus(null);
    setValidating(false);
    setError(null);
    setScannerOpen(false);
  }, [open, initialCode, initialStoreId, shops]);

  const normalizedInput = useMemo(
    () => extractQrCodeFromScan(qrInput) || normalizeQrCode(qrInput),
    [qrInput]
  );

  // Validate scanned/entered QR code in real time against live database
  useEffect(() => {
    if (!open) return;
    if (!normalizedInput || normalizedInput.length < 3) {
      setResolvedStatus(null);
      setValidating(false);
      return;
    }

    let cancelled = false;
    setValidating(true);
    const timer = window.setTimeout(() => {
      void resolveQrCode(normalizedInput, shops)
        .then((res) => {
          if (!cancelled) {
            setResolvedStatus(res);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResolvedStatus(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setValidating(false);
          }
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, normalizedInput, shops]);

  const matchedLocalQr = useMemo(() => {
    if (!normalizedInput) return null;
    return (
      qrCodes.find((q) => normalizeQrCode(q.code) === normalizedInput) ||
      qrCodes.find((q) => normalizeQrCode(q.code).toLowerCase() === normalizedInput.toLowerCase()) ||
      null
    );
  }, [normalizedInput, qrCodes]);

  const effectiveStatus = resolvedStatus?.status || matchedLocalQr?.status || null;
  const effectiveFound = resolvedStatus ? resolvedStatus.found : Boolean(matchedLocalQr);
  const effectiveStoreName = resolvedStatus?.storeName || matchedLocalQr?.storeName || '';
  const effectiveStoreSlug = resolvedStatus?.storeSlug || matchedLocalQr?.storeSlug || '';
  const effectiveTable = resolvedStatus?.tableNumber || matchedLocalQr?.tableNumber || '';
  const displayCode = resolvedStatus?.code || matchedLocalQr?.code || normalizedInput;

  const storeOptions: SearchableSelectOption[] = useMemo(
    () =>
      shops.map((shop) => ({
        value: shop.id,
        label: shop.name,
        subtitle: `/${shop.slug}${shop.city ? ` · ${shop.city}` : ''}`,
        keywords: [shop.phoneWhatsApp || '', shop.ownerEmail || '', shop.city || '', shop.id],
      })),
    [shops]
  );

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedStoreId) || null,
    [shops, selectedStoreId]
  );

  const isReassigningOtherStore = Boolean(
    effectiveStatus === 'active' &&
      selectedShop &&
      ((effectiveStoreSlug && effectiveStoreSlug !== selectedShop.slug) ||
        (matchedLocalQr?.storeId && matchedLocalQr.storeId !== selectedShop.id))
  );

  useEffect(() => {
    if (effectiveTable && !tableNumber) {
      setTableNumber(effectiveTable);
    }
    setConfirmReassign(false);
  }, [displayCode, selectedStoreId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!normalizedInput) {
      setError('Scan a pre-printed QR standee (or use "Enter code manually").');
      return;
    }
    if (resolvedStatus && !resolvedStatus.found) {
      setError(`QR code "${displayCode}" was not found in the database.`);
      return;
    }
    if (!selectedStoreId) {
      setError('Select a store to link this QR code.');
      return;
    }
    if (isReassigningOtherStore && !confirmReassign) {
      setError('Please confirm reassigning this active QR code to the new store.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminLinkQrByCode({
        rawCode: displayCode,
        storeId: selectedStoreId,
        tableNumber: tableNumber.trim() || null,
        adminUserId: adminUserId || null,
        existingItems: qrCodes,
        shops,
      });
      if (!res.ok || !res.qr) {
        setError(res.error || 'Could not link QR code to store.');
        return;
      }
      onLinked(res.qr, effectiveStatus === 'active');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Link QR Code to Store"
      >
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFF5EB] border border-[#FED7AA] flex items-center justify-center shrink-0">
                <Link2 className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Link QR to Store</h3>
                <p className="text-[11px] text-slate-500">
                  Scan a physical standee with your camera to link or reassign it as Super Admin.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close link QR modal"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 overflow-y-auto">
            {/* Step 1: Camera Scan ONLY (No Dropdown!) + optional desktop manual fallback */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">1. Scan Pre-Printed QR Code</span>
                <button
                  type="button"
                  onClick={() => setManualEntryOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <Keyboard className="w-3 h-3" aria-hidden="true" />
                  {manualEntryOpen ? 'Hide manual entry' : 'Enter code manually'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-3 text-sm font-bold shadow-sm cursor-pointer transition-colors"
              >
                <Camera className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                {normalizedInput ? 'Scan Different QR Code' : 'Scan QR Code'}
              </button>

              {manualEntryOpen && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                  <label
                    htmlFor="admin-link-qr-manual"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Desktop fallback — type exact 8-character code (or paste /q/ URL):
                  </label>
                  <div className="relative">
                    <QrCode
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-link-qr-manual"
                      type="text"
                      value={qrInput}
                      onChange={(e) => {
                        setQrInput(e.target.value);
                        setError(null);
                      }}
                      placeholder="e.g. aB7k9mQ2"
                      maxLength={80}
                      autoComplete="off"
                      className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                    {qrInput && (
                      <button
                        type="button"
                        aria-label="Clear QR code"
                        onClick={() => {
                          setQrInput('');
                          setResolvedStatus(null);
                          setError(null);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Live Scanned QR Confirmation Card */}
              {normalizedInput && (
                <div
                  className={`rounded-xl border p-3.5 text-xs space-y-1 ${
                    validating
                      ? 'border-slate-200 bg-slate-50 text-slate-700'
                      : !effectiveFound
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : effectiveStatus === 'unassigned'
                      ? 'border-emerald-200 bg-emerald-50 text-[#065F46]'
                      : effectiveStatus === 'active'
                      ? 'border-amber-200 bg-amber-50 text-amber-950'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {validating ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      ) : !effectiveFound || effectiveStatus === 'blocked' ? (
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : effectiveStatus === 'unassigned' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                      )}
                      <span className="font-mono text-sm font-extrabold truncate">
                        {displayCode}
                      </span>
                    </div>
                    <span className="rounded-md bg-white/80 border border-black/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0">
                      {validating
                        ? 'Checking…'
                        : !effectiveFound
                        ? 'Not Found'
                        : effectiveStatus === 'unassigned'
                        ? 'Unassigned'
                        : effectiveStatus === 'active'
                        ? 'Already Linked'
                        : 'Blocked'}
                    </span>
                  </div>

                  <p className="text-[11px] leading-relaxed pl-6">
                    {validating && 'Checking QR code status in database...'}
                    {!validating &&
                      !effectiveFound &&
                      'This code does not exist in your QR inventory. Generate it first or scan a valid standee.'}
                    {!validating &&
                      effectiveFound &&
                      effectiveStatus === 'unassigned' &&
                      'Verified in database — unassigned and ready to link to the selected store.'}
                    {!validating &&
                      effectiveFound &&
                      effectiveStatus === 'active' &&
                      `Currently linked to ${effectiveStoreName || 'another store'}${
                        effectiveStoreSlug ? ` (/${effectiveStoreSlug})` : ''
                      }${effectiveTable ? ` · ${effectiveTable}` : ''}.`}
                    {!validating &&
                      effectiveFound &&
                      effectiveStatus === 'blocked' &&
                      'Currently blocked. Linking as Super Admin will reactivate it for the selected store.'}
                  </p>
                </div>
              )}
            </div>

            {/* Step 2: Store Selection using reusable SearchableSelect (>5 searchable, <=5 native) */}
            <div className="space-y-1.5">
              <label
                htmlFor="admin-link-store-select"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
              >
                <Store className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                2. Select Store / Shop
              </label>
              <SearchableSelect
                id="admin-link-store-select"
                options={storeOptions}
                value={selectedStoreId}
                onChange={(val) => {
                  setSelectedStoreId(val);
                  setError(null);
                }}
                placeholder="Choose a store..."
                searchPlaceholder="Search store by name, phone, slug, or ID..."
                emptyText="No stores found"
                clearable
              />
            </div>

            {/* Step 3: Optional Table Number */}
            <div>
              <label
                htmlFor="admin-link-table-number"
                className="block text-xs font-bold text-slate-800 mb-1"
              >
                3. Table / Counter Label (optional)
              </label>
              <input
                id="admin-link-table-number"
                type="text"
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                placeholder="e.g. Counter 1 or Table 4"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-[#0C831F]"
              />
            </div>

            {/* Confirmation required when reassigning an already-active QR to another store */}
            {isReassigningOtherStore && selectedShop && (
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmReassign}
                  onChange={(e) => {
                    setConfirmReassign(e.target.checked);
                    setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[#FF6B00] shrink-0"
                />
                <span className="text-[11px] leading-relaxed text-amber-950">
                  I confirm reassigning <strong className="font-mono">{displayCode}</strong> from{' '}
                  <strong>{effectiveStoreName || 'its current store'}</strong> to{' '}
                  <strong>{selectedShop.name}</strong>. Scans will immediately open the new store.
                </span>
              </label>
            )}

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {error}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                validating ||
                !selectedStoreId ||
                !normalizedInput ||
                Boolean(resolvedStatus && !resolvedStatus.found)
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Linking...
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {isReassigningOtherStore ? 'Confirm & Reassign QR' : 'Link QR to Store'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setQrInput(code);
          setError(null);
        }}
      />
    </>
  );
};

interface AdminQrUnlinkConfirmModalProps {
  record: QrCodeRecord | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const AdminQrUnlinkConfirmModal: React.FC<AdminQrUnlinkConfirmModalProps> = ({
  record,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  if (!record) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm Unlink QR Code"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            <Unlink className="w-5 h-5 text-amber-700" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-slate-900">Unlink QR Code?</h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              This will detach{' '}
              <span className="font-mono font-bold text-slate-900">{record.code}</span> from{' '}
              <strong>{record.storeName || 'the linked store'}</strong>
              {record.tableNumber ? ` (${record.tableNumber})` : ''} and reset its status to{' '}
              <strong>Unassigned</strong> so an Admin or Reseller can link it to another shop.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Unlinking...
              </>
            ) : (
              <>
                <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                Yes, Unlink QR
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
