import React, { useEffect, useState } from 'react';
import { History, Loader2, X } from 'lucide-react';
import { fetchStoreStockLogs } from '../../services/stockService';
import type { Product, StockLog, StockLogReason } from '../../types';

interface StockHistoryModalProps {
  open: boolean;
  storeId: string;
  products: Product[];
  onClose: () => void;
}

const REASON_META: Record<StockLogReason, { label: string; badgeClass: string }> = {
  online_order: {
    label: 'Online Order',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  online_order_delivered: {
    label: 'Delivered Order',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  order_cancelled_restore: {
    label: 'Order Cancelled',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  order_returned_restore: {
    label: 'Returned / Restocked',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  offline_sale: {
    label: 'Offline Sale',
    badgeClass: 'bg-orange-50 text-[#C2410C] border-orange-200',
  },
  restock: {
    label: 'Restock',
    badgeClass: 'bg-emerald-50 text-[#0C831F] border-emerald-200',
  },
  manual_adjustment: {
    label: 'Adjustment',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function formatIst(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const StockHistoryModal: React.FC<StockHistoryModalProps> = ({
  open,
  storeId,
  products,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState<StockLog[]>([]);
  const [fromDb, setFromDb] = useState(true);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const byId = new Map(products.map((p) => [p.id, p]));
    setLoading(true);
    void fetchStoreStockLogs(storeId, byId)
      .then((res) => {
        if (!active) return;
        setLogs(res.logs);
        setFromDb(res.fromDb);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, storeId, products]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Stock History"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <div>
              <h3 className="text-base font-bold text-slate-900">Stock History</h3>
              <p className="text-[11px] text-slate-500">
                Recent online deductions, offline sales, cancellations &amp; restocks
                {!fromDb ? ' (local preview log)' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock history"
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading stock history...
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No stock changes recorded yet. Try <strong>-1 Offline</strong> or <strong>+ Add Stock</strong> on any item.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {logs.map((entry) => {
                const meta = REASON_META[entry.reason] || REASON_META.manual_adjustment;
                const isPlus = entry.changeQty > 0;
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 bg-white hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {entry.productName || 'Catalog Item'}
                        </span>
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{entry.note}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono text-xs font-bold tabular-nums ${
                          isPlus ? 'text-[#0C831F]' : 'text-rose-600'
                        }`}
                      >
                        {isPlus ? `+${entry.changeQty}` : entry.changeQty}
                      </span>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">
                        {formatIst(entry.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
