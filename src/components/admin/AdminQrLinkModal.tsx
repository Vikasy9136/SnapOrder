import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Link2,
  Loader2,
  QrCode,
  Search,
  Store,
  Unlink,
  X,
} from 'lucide-react';
import type { QrCodeRecord, Shop } from '../../types';
import { adminLinkQrByCode } from '../../services/qrCodeService';
import {
  extractQrCodeFromScan,
  filterShopsForQrLink,
  normalizeQrCode,
} from '../../utils/qrInventory';
import { QrScannerModal } from '../QrScannerModal';

interface AdminLinkQrModalProps {
  open: boolean;
  initialCode?: string;
  qrCodes: QrCodeRecord[];
  shops: Shop[];
  adminUserId?: string | null;
  onClose: () => void;
  onLinked: (qr: QrCodeRecord, wasReassign: boolean) => void;
}

export const AdminLinkQrModal: React.FC<AdminLinkQrModalProps> = ({
  open,
  initialCode = '',
  qrCodes,
  shops,
  adminUserId,
  onClose,
  onLinked,
}) => {
  const [qrInput, setQrInput] = useState(initialCode);
  const [storeSearch, setStoreSearch] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [confirmReassign, setConfirmReassign] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQrInput(initialCode);
    setStoreSearch('');
    setSelectedStoreId(shops[0]?.id || '');
    setTableNumber('');
    setConfirmReassign(false);
    setError(null);
    setScannerOpen(false);
  }, [open, initialCode, shops]);

  const normalizedInput = useMemo(
    () => extractQrCodeFromScan(qrInput) || normalizeQrCode(qrInput),
    [qrInput]
  );

  const matchedQr = useMemo(() => {
    if (!normalizedInput) return null;
    return (
      qrCodes.find((q) => normalizeQrCode(q.code) === normalizedInput) ||
      qrCodes.find((q) => normalizeQrCode(q.code).toLowerCase() === normalizedInput.toLowerCase()) ||
      null
    );
  }, [normalizedInput, qrCodes]);

  const unassignedOptions = useMemo(
    () => qrCodes.filter((q) => q.status === 'unassigned').slice(0, 100),
    [qrCodes]
  );

  const filteredShops = useMemo(
    () => filterShopsForQrLink(shops, storeSearch),
    [shops, storeSearch]
  );

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedStoreId) || null,
    [shops, selectedStoreId]
  );

  const isReassigningOtherStore = Boolean(
    matchedQr &&
      matchedQr.status === 'active' &&
      matchedQr.storeId &&
      selectedStoreId &&
      matchedQr.storeId !== selectedStoreId
  );

  useEffect(() => {
    if (matchedQr?.tableNumber && !tableNumber) {
      setTableNumber(matchedQr.tableNumber);
    }
    setConfirmReassign(false);
  }, [matchedQr?.id, selectedStoreId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!normalizedInput) {
      setError('Enter a valid QR code or scan it with the camera.');
      return;
    }
    if (!selectedStoreId) {
      setError('Search and select a store to link this QR code.');
      return;
    }
    if (isReassigningOtherStore && !confirmReassign) {
      setError('Please confirm reassigning this active QR code to the new store.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminLinkQrByCode({
        rawCode: normalizedInput,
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
      onLinked(res.qr, Boolean(matchedQr && matchedQr.status === 'active'));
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
                  Assign any pre-printed QR code directly as Super Admin.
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
            {/* Step 1: Enter / Scan / Pick QR Code */}
            <div className="space-y-2">
              <label
                htmlFor="admin-link-qr-code"
                className="block text-xs font-bold text-slate-800"
              >
                1. Pre-Printed QR Code
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <QrCode
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-link-qr-code"
                    type="text"
                    value={qrInput}
                    onChange={(e) => {
                      setQrInput(e.target.value);
                      setError(null);
                    }}
                    placeholder="Type code (e.g. aB7k9mQ2) or paste URL"
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    autoComplete="off"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  Scan QR
                </button>
              </div>

              {unassignedOptions.length > 0 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="admin-link-unassigned-pick"
                    className="text-[11px] font-semibold text-slate-500 whitespace-nowrap"
                  >
                    Quick pick:
                  </label>
                  <select
                    id="admin-link-unassigned-pick"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) {
                        setQrInput(e.target.value);
                        setError(null);
                      }
                    }}
                    className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-mono text-slate-700 focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="">Choose an unassigned QR ({unassignedOptions.length})...</option>
                    {unassignedOptions.map((q) => (
                      <option key={q.id} value={q.code}>
                        {q.code}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Live QR status banner */}
              {normalizedInput && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] flex items-start gap-2 ${
                    !matchedQr
                      ? 'border-slate-200 bg-slate-50 text-slate-700'
                      : matchedQr.status === 'unassigned'
                      ? 'border-emerald-200 bg-emerald-50 text-[#065F46]'
                      : matchedQr.status === 'active'
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {matchedQr?.status === 'unassigned' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : matchedQr?.status === 'active' || matchedQr?.status === 'blocked' ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <QrCode className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div>
                    <span className="font-mono font-bold">{matchedQr?.code || normalizedInput}</span>{' '}
                    {!matchedQr && '— not in local list; will verify directly in database.'}
                    {matchedQr?.status === 'unassigned' && '— Unassigned and ready to link.'}
                    {matchedQr?.status === 'active' &&
                      `— Currently linked to ${matchedQr.storeName || 'another store'}${
                        matchedQr.tableNumber ? ` (${matchedQr.tableNumber})` : ''
                      }. Linking here will reassign it as Super Admin.`}
                    {matchedQr?.status === 'blocked' &&
                      '— Currently blocked. Linking as Admin will reactivate it for the selected store.'}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Search & Select Store */}
            <div className="space-y-2">
              <label
                htmlFor="admin-link-store-search"
                className="block text-xs font-bold text-slate-800"
              >
                2. Select Store / Shop
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="admin-link-store-search"
                  type="text"
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                  placeholder="Search store name, /slug, city, or owner email..."
                  className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#0C831F]"
                />
              </div>

              <div
                className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100"
                role="radiogroup"
                aria-label="Stores"
              >
                {filteredShops.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No stores match &ldquo;{storeSearch}&rdquo;.
                  </div>
                ) : (
                  filteredShops.map((shop) => {
                    const isSelected = shop.id === selectedStoreId;
                    return (
                      <button
                        key={shop.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setSelectedStoreId(shop.id);
                          setError(null);
                        }}
                        className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : 'bg-white hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <Store
                            className={`w-4 h-4 shrink-0 ${
                              isSelected ? 'text-[#0C831F]' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{shop.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">
                              /{shop.slug}
                              {shop.city ? ` · ${shop.city}` : ''}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                            isSelected ? 'border-[#0C831F] bg-[#0C831F]' : 'border-slate-300'
                          }`}
                        >
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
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
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#0C831F]"
              />
            </div>

            {/* Confirmation required when reassigning an already-active QR to another store */}
            {isReassigningOtherStore && matchedQr && selectedShop && (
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
                  I confirm reassigning <strong className="font-mono">{matchedQr.code}</strong> from{' '}
                  <strong>{matchedQr.storeName || 'its current store'}</strong> to{' '}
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
              disabled={submitting || !selectedStoreId || !normalizedInput}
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
