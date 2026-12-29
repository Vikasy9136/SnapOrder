import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  UserCheck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Order, Shop, StoreStaff, TableQrRecord } from '../../types';
import {
  fetchStoreStaff,
  subscribeToStoreStaff,
} from '../../services/staffService';
import {
  assignWaiterToTable,
  clearTableSession,
  subscribeToStoreTableSessions,
} from '../../services/tableQrService';
import {
  computeTableBillSummary,
  countAssignedOccupiedTables,
  formatTableDisplayLabel,
  formatTableDuration,
  getActiveOrdersForTable,
  normalizeTableKey,
} from '../../utils/waiterAssignment';
import { useToast } from '../Toast';

interface LiveTablesTabProps {
  shop: Shop;
  orders: Order[];
  tableQrCodes: TableQrRecord[];
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
  onGoToStaff?: () => void;
}

interface UnifiedTableCard {
  key: string;
  tableNumber: string;
  displayLabel: string;
  qrRecord?: TableQrRecord;
  isOccupied: boolean;
  occupiedSince?: string | null;
  assignedWaiterId?: string | null;
  assignedWaiter?: StoreStaff | null;
  activeOrders: Order[];
  bill: ReturnType<typeof computeTableBillSummary>;
}

const ORDER_STATUS_BADGE: Record<string, string> = {
  new: 'bg-amber-100 text-amber-900 border-amber-200',
  accepted: 'bg-blue-100 text-blue-900 border-blue-200',
  preparing: 'bg-orange-100 text-[#C2410C] border-orange-200',
  out_for_delivery: 'bg-emerald-100 text-[#065F46] border-emerald-200',
  delivered: 'bg-slate-100 text-slate-700 border-slate-200',
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  new: 'New',
  accepted: 'Accepted',
  preparing: 'Cooking',
  out_for_delivery: 'Ready to Serve',
  delivered: 'Served',
};

export const LiveTablesTab: React.FC<LiveTablesTabProps> = ({
  shop,
  orders,
  tableQrCodes,
  onTableQrCodesChange,
  onGoToStaff,
}) => {
  const { showToast } = useToast();
  const [staffList, setStaffList] = useState<StoreStaff[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedTableKey, setSelectedTableKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Auto-update occupied timers every 30s without page refresh
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const loadStaff = useCallback(async () => {
    try {
      const list = await fetchStoreStaff(shop.id);
      setStaffList(list);
    } catch {
      // ignore transient error
    }
  }, [shop.id]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  // Real-time staff & table session updates via Supabase Postgres Changes
  useEffect(() => {
    const unsubStaff = subscribeToStoreStaff(shop.id, () => {
      void loadStaff();
    });
    const unsubTables = subscribeToStoreTableSessions(shop.id, (updatedRow) => {
      if (!onTableQrCodesChange) return;
      const exists = tableQrCodes.some((t) => t.id === updatedRow.id);
      const next = exists
        ? tableQrCodes.map((t) => (t.id === updatedRow.id ? { ...t, ...updatedRow } : t))
        : [updatedRow, ...tableQrCodes];
      onTableQrCodesChange(next);
    });
    return () => {
      unsubStaff();
      unsubTables();
    };
  }, [shop.id, loadStaff, tableQrCodes, onTableQrCodesChange]);

  const activeWaiters = useMemo(
    () => staffList.filter((s) => s.isActive && (s.role === 'waiter' || s.role === 'captain')),
    [staffList]
  );

  const staffById = useMemo(
    () => new Map(staffList.map((s) => [s.id, s])),
    [staffList]
  );

  const storeQrTables = useMemo(
    () => tableQrCodes.filter((t) => t.storeId === shop.id && t.status === 'active'),
    [tableQrCodes, shop.id]
  );

  // Merge configured restaurant tables (tableLabels / tableCount) + active table QR rows
  const tableCards = useMemo<UnifiedTableCard[]>(() => {
    const map = new Map<string, { tableNumber: string; qrRecord?: TableQrRecord }>();

    if (Array.isArray(shop.tableLabels) && shop.tableLabels.length > 0) {
      for (const lbl of shop.tableLabels) {
        const key = normalizeTableKey(lbl);
        if (key && !map.has(key)) map.set(key, { tableNumber: lbl });
      }
    } else {
      const count = Math.max(0, Math.min(shop.tableCount || 0, 60));
      for (let i = 1; i <= count; i++) {
        map.set(String(i), { tableNumber: `Table ${i}` });
      }
    }

    for (const qr of storeQrTables) {
      const label = qr.tableNumber || qr.qrCode;
      const key = normalizeTableKey(label);
      if (!key) continue;
      const prev = map.get(key);
      map.set(key, { tableNumber: prev?.tableNumber || label, qrRecord: qr });
    }

    // Also include any table that has an active dine-in order even if not in tableCount
    for (const ord of orders) {
      if (ord.shopId !== shop.id) continue;
      if (ord.fulfillmentType !== 'dine_in' && !ord.tableNumber) continue;
      if (ord.status === 'cancelled') continue;
      const key = normalizeTableKey(ord.tableNumber);
      if (key && !map.has(key)) {
        map.set(key, { tableNumber: ord.tableNumber || key });
      }
    }

    const sorted = Array.from(map.entries()).sort(([a], [b]) => {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return a.localeCompare(b);
    });

    return sorted.map(([key, info]) => {
      const qr = info.qrRecord;
      const explicitlyVacant = qr?.currentStatus === 'vacant';
      const explicitlyOccupied = qr?.currentStatus === 'occupied';
      const activeOrders = getActiveOrdersForTable({
        tableNumber: info.tableNumber,
        orders: orders.filter((o) => o.shopId === shop.id),
        occupiedSince: explicitlyOccupied ? qr?.occupiedSince : undefined,
      });

      // Treat table as occupied if session says 'occupied', OR if there are unserved live orders when session wasn't cleared
      const hasLiveUnservedOrder = activeOrders.some((o) => o.status !== 'delivered');
      const isOccupied = explicitlyOccupied || (!explicitlyVacant && hasLiveUnservedOrder);
      const occupiedSince = isOccupied
        ? qr?.occupiedSince || activeOrders[0]?.createdAt || new Date().toISOString()
        : null;
      const assignedWaiterId = isOccupied ? qr?.assignedWaiterId || null : null;
      const assignedWaiter = assignedWaiterId ? staffById.get(assignedWaiterId) || null : null;

      return {
        key,
        tableNumber: info.tableNumber,
        displayLabel: formatTableDisplayLabel(info.tableNumber),
        qrRecord: qr,
        isOccupied,
        occupiedSince,
        assignedWaiterId,
        assignedWaiter,
        activeOrders: isOccupied ? activeOrders : [],
        bill: isOccupied ? computeTableBillSummary(activeOrders) : computeTableBillSummary([]),
      };
    });
  }, [shop.tableLabels, shop.tableCount, shop.id, storeQrTables, orders, staffById]);

  const selectedTable = useMemo(
    () => (selectedTableKey ? tableCards.find((t) => t.key === selectedTableKey) || null : null),
    [selectedTableKey, tableCards]
  );

  const occupiedCount = tableCards.filter((t) => t.isOccupied).length;
  const vacantCount = tableCards.length - occupiedCount;
  const rushUnassignedCount = tableCards.filter((t) => t.isOccupied && !t.assignedWaiterId).length;
  const totalRunningRevenue = tableCards.reduce((sum, t) => sum + t.bill.total, 0);

  const handleAssignWaiter = async (card: UnifiedTableCard, waiterId: string | null) => {
    setSaving(true);
    try {
      const res = await assignWaiterToTable({
        storeId: shop.id,
        tableId: card.qrRecord?.id,
        tableNumber: card.tableNumber,
        waiterId: waiterId || null,
        occupiedSince: card.occupiedSince || new Date().toISOString(),
        localTables: tableQrCodes,
      });
      onTableQrCodesChange?.(res.tables);
      const waiterName = waiterId ? staffById.get(waiterId)?.name || 'Waiter' : 'Unassigned';
      showToast({
        title: waiterId
          ? `${waiterName} assigned to ${card.displayLabel}`
          : `${card.displayLabel} marked unassigned`,
        variant: waiterId ? 'success' : 'info',
      });
    } catch {
      showToast({ title: 'Could not update waiter assignment', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleClearTable = async (card: UnifiedTableCard) => {
    setSaving(true);
    try {
      const res = await clearTableSession({
        storeId: shop.id,
        tableId: card.qrRecord?.id,
        tableNumber: card.tableNumber,
        localTables: tableQrCodes,
      });
      onTableQrCodesChange?.(res.tables);
      setSelectedTableKey(null);
      showToast({
        title: `${card.displayLabel} cleared & marked Vacant`,
        description: 'Table and assigned waiter are now free.',
        variant: 'success',
      });
    } catch {
      showToast({ title: 'Could not clear table', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#111827] font-display flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-[#FF6B00]" aria-hidden="true" />
            Live Dine-In Tables
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Real-time table status, occupancy timers, assigned waiters &amp; running bills for {shop.name}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadStaff()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh
          </button>
          {onGoToStaff && (
            <button
              type="button"
              onClick={onGoToStaff}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Manage Waiters ({activeWaiters.length})
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Vacant</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5 font-mono">{vacantCount}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-[#ECFDF5] p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">Occupied</div>
          <div className="text-2xl font-extrabold text-[#0C831F] mt-0.5 font-mono">{occupiedCount}</div>
        </div>
        <div
          className={`rounded-2xl border p-3.5 ${
            rushUnassignedCount > 0
              ? 'border-amber-300 bg-amber-50 animate-pulse'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">No Waiter</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-0.5 font-mono">
            {rushUnassignedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Running Bills</div>
          <div className="text-2xl font-extrabold text-[#111827] mt-0.5 font-mono">
            ₹{totalRunningRevenue}
          </div>
        </div>
      </div>

      {/* Visual Table Grid */}
      {tableCards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
          <UtensilsCrossed className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-800">No dine-in tables configured yet</h2>
          <p className="text-xs text-slate-500">
            Set your table count in Store Settings or add Table QR codes inside the QR Codes tab.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {tableCards.map((card) => {
            const isRush = card.isOccupied && !card.assignedWaiterId;

            if (!card.isOccupied) {
              // Calm neutral Vacant card
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setSelectedTableKey(card.key)}
                  className="rounded-2xl border border-slate-200 bg-white hover:border-slate-300 p-4 text-left flex flex-col justify-between min-h-[126px] transition-colors cursor-pointer"
                >
                  <div className="text-base font-extrabold text-slate-800">
                    {card.displayLabel}
                  </div>
                  <div className="text-xs font-medium text-slate-400">Vacant</div>
                </button>
              );
            }

            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setSelectedTableKey(card.key)}
                className={`rounded-2xl border p-4 text-left flex flex-col justify-between min-h-[138px] transition-all shadow-xs cursor-pointer ${
                  isRush
                    ? 'border-amber-400 bg-amber-50/90 hover:border-red-400 ring-2 ring-amber-200'
                    : 'border-emerald-300 bg-[#ECFDF5] hover:border-[#0C831F]'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-base font-extrabold text-[#111827] leading-tight">
                      {card.displayLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-mono font-bold shrink-0 ${
                        isRush
                          ? 'bg-red-100 text-red-800'
                          : 'bg-white/90 text-[#065F46] border border-emerald-200'
                      }`}
                    >
                      <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                      {formatTableDuration(card.occupiedSince, nowMs)}
                    </span>
                  </div>

                  {isRush ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-red-600 text-white px-2 py-0.5 text-[10px] font-bold animate-pulse">
                      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                      No Waiter Assigned
                    </span>
                  ) : (
                    <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#065F46] truncate max-w-full">
                      <UserCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {card.assignedWaiter?.name || 'Waiter Assigned'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-2.5 mt-2 border-t border-black/5 flex items-center justify-between gap-1">
                  <span className="inline-flex items-center font-mono text-sm font-extrabold text-[#111827]">
                    <IndianRupee className="w-3.5 h-3.5" aria-hidden="true" />
                    {card.bill.total}
                  </span>
                  {isRush ? (
                    <span className="text-[10px] font-extrabold text-amber-900 underline">
                      Assign Waiter
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-emerald-800">
                      {card.bill.itemCount} item{card.bill.itemCount === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Table Details Modal */}
      {selectedTable && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="live-table-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTableKey(null);
          }}
        >
          <div className="bg-white w-full sm:max-w-xl max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 bg-slate-50/70 shrink-0">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="live-table-detail-title"
                    className="text-lg font-extrabold text-[#111827]"
                  >
                    {selectedTable.displayLabel}
                  </h2>
                  {selectedTable.isOccupied ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        selectedTable.assignedWaiterId
                          ? 'bg-[#ECFDF5] text-[#065F46]'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      Occupied · {formatTableDuration(selectedTable.occupiedSince, nowMs)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-slate-200 text-slate-700 px-2.5 py-0.5 text-[11px] font-bold">
                      Vacant
                    </span>
                  )}
                </div>
                {selectedTable.occupiedSince && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Seated since{' '}
                    {new Date(selectedTable.occupiedSince).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTableKey(null)}
                aria-label="Close table details"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Waiter Assignment Control (allows assigning even busy waiters during rush) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="assign-waiter-select"
                    className="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1.5"
                  >
                    <UserCheck className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                    {selectedTable.isOccupied ? 'Assigned Waiter (Change / Reassign)' : 'Seat Guests & Assign Waiter'}
                  </label>
                  {selectedTable.isOccupied && !selectedTable.assignedWaiterId && (
                    <span className="text-[10px] font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                      No Waiter Assigned
                    </span>
                  )}
                </div>
                {activeWaiters.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No active waiters found. Add waiters inside <strong>Staff &amp; Roles</strong> to assign tables.
                  </p>
                ) : (
                  <select
                    id="assign-waiter-select"
                    disabled={saving}
                    value={selectedTable.assignedWaiterId || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      void handleAssignWaiter(selectedTable, val);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="">-- Select a Waiter --</option>
                    {activeWaiters.map((w) => {
                      const busyCount = countAssignedOccupiedTables(w.id, storeQrTables);
                      return (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.isOnDuty === false ? 'Off Duty · ' : ''}
                          {busyCount === 0 ? 'Free' : `${busyCount} table${busyCount === 1 ? '' : 's'}`})
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {/* Ordered Items List */}
              {selectedTable.isOccupied && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Ordered Items ({selectedTable.bill.itemCount})
                  </h3>
                  {selectedTable.activeOrders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 text-center">
                      Table is marked occupied, no orders placed yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedTable.activeOrders.map((ord) => (
                        <div
                          key={ord.id}
                          className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-800">
                              #{ord.orderCode}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  ORDER_STATUS_BADGE[ord.status] || 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {ORDER_STATUS_LABEL[ord.status] || ord.status}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  ord.paymentStatus === 'paid'
                                    ? 'bg-[#ECFDF5] text-[#065F46]'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {ord.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                              </span>
                            </div>
                          </div>
                          <ul className="space-y-1 text-xs text-slate-700">
                            {ord.items.map((it, idx) => (
                              <li key={`${ord.id}-${idx}`} className="flex justify-between gap-2">
                                <span className="font-semibold">
                                  {it.quantity}× {it.name}
                                </span>
                                <span className="font-mono text-slate-600">
                                  ₹{Math.round(it.price * it.quantity)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bill Summary */}
              {selectedTable.isOccupied && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">₹{selectedTable.bill.subtotal}</span>
                  </div>
                  {selectedTable.bill.discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount / Loyalty</span>
                      <span className="font-mono">-₹{selectedTable.bill.discount}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-extrabold text-[#111827]">
                    <span>Total Bill</span>
                    <span className="font-mono">₹{selectedTable.bill.total}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 capitalize">
                    Payment status: <strong>{selectedTable.bill.paymentStatus}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Action */}
            <div className="px-5 py-3.5 border-t border-slate-100 bg-white flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedTableKey(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              {selectedTable.isOccupied && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClearTable(selectedTable)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Clear / Mark Table Vacant
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
