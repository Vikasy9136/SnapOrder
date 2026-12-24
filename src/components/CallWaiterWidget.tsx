import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Clock, Loader2, Plus, X } from 'lucide-react';
import {
  createWaiterRequest,
  fetchWaiterRequests,
  subscribeToWaiterRequests,
  updateWaiterRequestStatus,
} from '../services/staffService';
import type { Shop, WaiterRequest } from '../types';
import {
  estimateWaiterEtaMins,
  formatWaiterQueueCode,
  getWaiterQueuePositionForRequest,
  WAITER_QUICK_REQUESTS,
} from '../utils/staffLogic';
import { formatTableBadgeLabel, resolveEnableTableOrdering } from '../utils/tableOrdering';
import { useToast } from './Toast';

interface CallWaiterWidgetProps {
  shop: Shop;
  tableNumber: string;
}

export const CallWaiterWidget: React.FC<CallWaiterWidgetProps> = ({ shop, tableNumber }) => {
  const { showToast } = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [customNote, setCustomNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [allRequests, setAllRequests] = useState<WaiterRequest[]>([]);

  const enabled = resolveEnableTableOrdering(shop) && Boolean(tableNumber.trim());

  const loadRequests = useCallback(async () => {
    if (!enabled) return;
    try {
      const list = await fetchWaiterRequests(shop.id);
      setAllRequests(list);
    } catch {
      // silent fallback
    }
  }, [enabled, shop.id]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (!enabled) return;
    return subscribeToWaiterRequests(
      shop.id,
      (inserted) => {
        setAllRequests((prev) =>
          prev.some((r) => r.id === inserted.id) ? prev : [...prev, inserted]
        );
      },
      (updated) => {
        setAllRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      }
    );
  }, [enabled, shop.id]);

  // Active requests for this table
  const myActiveRequests = useMemo(() => {
    const cleanTable = tableNumber.trim().toLowerCase();
    return allRequests.filter(
      (r) =>
        r.storeId === shop.id &&
        r.tableNumber.trim().toLowerCase() === cleanTable &&
        (r.status === 'pending' || r.status === 'accepted')
    );
  }, [allRequests, shop.id, tableNumber]);

  const latestActive = myActiveRequests[myActiveRequests.length - 1] || null;

  if (!enabled) return null;

  const toggleItem = (label: string) => {
    setSelectedItems((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0 && !customNote.trim()) {
      showToast({
        title: 'Pick at least one request or type a note',
        variant: 'info',
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await createWaiterRequest({
        storeId: shop.id,
        tableNumber: tableNumber.trim(),
        requestItems: selectedItems.length > 0 ? selectedItems : ['Need Help'],
        customNote: customNote.trim(),
      });
      setAllRequests((prev) =>
        prev.some((r) => r.id === res.request.id) ? prev : [...prev, res.request]
      );
      setSelectedItems([]);
      setCustomNote('');
      setSheetOpen(false);
      showToast({
        title: `Waiter called (${formatWaiterQueueCode(res.request.queuePosition)})`,
        description: `Sent for ${formatTableBadgeLabel(tableNumber)}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Could not send request',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (req: WaiterRequest) => {
    try {
      const updated = await updateWaiterRequestStatus(req.id, 'cancelled');
      setAllRequests((prev) =>
        prev.map((r) => (r.id === req.id ? updated || { ...r, status: 'cancelled' } : r))
      );
      showToast({ title: 'Waiter request cancelled', variant: 'info' });
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Live Status Pill when active request exists */}
      {latestActive && (
        <div className="fixed bottom-20 right-4 z-40 max-w-[300px] sm:max-w-xs">
          <div
            className={`rounded-2xl border shadow-lg px-3.5 py-2.5 text-xs space-y-1.5 ${
              latestActive.status === 'accepted'
                ? 'bg-[#ECFDF5] border-emerald-300 text-[#065F46]'
                : 'bg-[#FFF5EB] border-[#FED7AA] text-[#9A3412]'
            }`}
          >
            {latestActive.status === 'pending' ? (
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#FF6B00]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-bold">
                    Request sent ({formatWaiterQueueCode(getWaiterQueuePositionForRequest(allRequests, latestActive))} in queue · ~{estimateWaiterEtaMins(getWaiterQueuePositionForRequest(allRequests, latestActive))} min)
                  </div>
                  <div className="text-[11px] opacity-85 truncate">
                    {latestActive.requestItems.join(', ')}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0C831F]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-bold">
                    Waiter {latestActive.assignedStaffName || ''} accepted &amp; coming to{' '}
                    {formatTableBadgeLabel(tableNumber)}
                  </div>
                  <div className="text-[11px] opacity-85 truncate">
                    {latestActive.requestItems.join(', ')}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add another
              </button>
              {latestActive.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => void handleCancel(latestActive)}
                  className="ml-auto font-bold text-red-700 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating 1-Tap Call Waiter Button */}
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        aria-label={`Call waiter for ${formatTableBadgeLabel(tableNumber)}`}
        className="fixed bottom-5 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#111827] hover:bg-black text-white px-4 py-3 shadow-xl text-xs font-bold border border-white/15 cursor-pointer transition-transform hover:scale-105"
      >
        <Bell className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
        <span>Call Waiter</span>
      </button>

      {/* Bottom Sheet */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Call Waiter request sheet"
        >
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#111827]">
                  Call Waiter · {formatTableBadgeLabel(tableNumber)}
                </h2>
                <p className="text-xs text-slate-500">
                  Tap what you need — our staff receives it live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Close call waiter sheet"
                className="p-2 rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSendRequest(e)} className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                {WAITER_QUICK_REQUESTS.map((item) => {
                  const selected = selectedItems.includes(item.label);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleItem(item.label)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#FF6B00] bg-[#FFF5EB] text-[#CC5500]'
                          : 'border-slate-200 bg-white text-[#111827] hover:bg-slate-50'
                      }`}
                    >
                      <span aria-hidden="true" className="text-base">
                        {item.emoji}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label htmlFor="waiter-custom-note" className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional note for waiter
                </label>
                <input
                  id="waiter-custom-note"
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="e.g. Less ice water, baby chair..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                Send Request to Waiter
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
