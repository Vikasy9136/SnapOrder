import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Clock,
  LogOut,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { subscribeToShopOrders } from '../services/api';
import {
  fetchStoreOrdersForStaff,
  fetchWaiterRequests,
  subscribeToWaiterRequests,
  toggleWaiterOnDuty,
  updateWaiterRequestStatus,
} from '../services/staffService';
import { clearTableSession, subscribeToStoreTableSessions } from '../services/tableQrService';
import type { Order, OrderStatus, PortalRoute, Shop, StoreStaff, TableQrRecord, WaiterRequest } from '../types';
import { formatQueueCode } from '../utils/orderQueue';
import { playNewOrderChime } from '../utils/sound';
import {
  formatElapsedTime,
  formatWaiterQueueCode,
  saveStaffSession,
  sortWaiterRequestsFifo,
} from '../utils/staffLogic';
import { formatTableBadgeLabel, isTableOrder } from '../utils/tableOrdering';
import {
  computeTableBillSummary,
  formatTableDisplayLabel,
  formatTableDuration,
  getActiveOrdersForTable,
  getWaiterAssignedTables,
} from '../utils/waiterAssignment';
import { useToast } from './Toast';
import { AppearanceControls } from './AppearanceControls';

interface WaiterDashboardProps {
  shop: Shop;
  orders: Order[];
  activeStaff: StoreStaff | null;
  tableQrCodes?: TableQrRecord[];
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
  canSwitchToOwner?: boolean;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onOrderUpdated?: (order: Order) => void;
  onNavigate: (route: PortalRoute) => void;
}

export const WaiterDashboard: React.FC<WaiterDashboardProps> = ({
  shop,
  orders: initialOrders,
  activeStaff,
  tableQrCodes = [],
  onTableQrCodesChange,
  canSwitchToOwner = false,
  onUpdateOrderStatus,
  onOrderUpdated,
  onNavigate,
}) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'my_tables' | 'calls' | 'serve'>('my_tables');
  const [requests, setRequests] = useState<WaiterRequest[]>([]);
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [isOnDuty, setIsOnDuty] = useState(activeStaff?.isOnDuty !== false);

  const waiterName = activeStaff?.name || 'Waiter';

  useEffect(() => {
    setOrders((prev) => {
      const byId = new Map<string, Order>();
      for (const o of prev) byId.set(o.id, o);
      for (const o of initialOrders) byId.set(o.id, o);
      return Array.from(byId.values());
    });
  }, [initialOrders]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [reqs, remoteOrders] = await Promise.all([
        fetchWaiterRequests(shop.id),
        isSupabaseConfigured ? fetchStoreOrdersForStaff(shop.id) : Promise.resolve([]),
      ]);
      setRequests(reqs);
      if (remoteOrders.length > 0) setOrders(remoteOrders);
    } finally {
      setRefreshing(false);
    }
  }, [shop.id]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Realtime Waiter Requests
  useEffect(() => {
    return subscribeToWaiterRequests(
      shop.id,
      (inserted) => {
        setRequests((prev) =>
          prev.some((r) => r.id === inserted.id) ? prev : [...prev, inserted]
        );
        playNewOrderChime();
        showToast({
          title: `Table Call: ${formatTableBadgeLabel(inserted.tableNumber)}`,
          description: inserted.requestItems.join(', '),
          variant: 'order',
          durationMs: 6000,
        });
      },
      (updated) => {
        setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      }
    );
  }, [shop.id, showToast]);

  // Realtime Ready Orders from Chef
  useEffect(() => {
    if (!isSupabaseConfigured || !shop.id) return;
    return subscribeToShopOrders(
      shop.id,
      (incoming) => {
        setOrders((prev) =>
          prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]
        );
      },
      (updated) => {
        setOrders((prev) => {
          const previous = prev.find((o) => o.id === updated.id);
          if (previous && previous.status !== 'out_for_delivery' && updated.status === 'out_for_delivery') {
            playNewOrderChime();
            showToast({
              title: `Order Ready to Serve!`,
              description: `${formatQueueCode(updated.queuePosition) || updated.orderCode} · ${
                isTableOrder(updated) ? formatTableBadgeLabel(updated.tableNumber || '') : 'Pickup'
              }`,
              variant: 'success',
              durationMs: 6000,
            });
          }
          return prev.map((o) => (o.id === updated.id ? updated : o));
        });
        onOrderUpdated?.(updated);
      }
    );
  }, [shop.id, onOrderUpdated, showToast]);

  // Realtime Table Session assignments
  useEffect(() => {
    if (!onTableQrCodesChange) return;
    return subscribeToStoreTableSessions(shop.id, (updatedRow) => {
      const exists = tableQrCodes.some((t) => t.id === updatedRow.id);
      const next = exists
        ? tableQrCodes.map((t) => (t.id === updatedRow.id ? { ...t, ...updatedRow } : t))
        : [updatedRow, ...tableQrCodes];
      onTableQrCodesChange(next);
    });
  }, [shop.id, tableQrCodes, onTableQrCodesChange]);

  const myAssignedTables = useMemo(
    () =>
      activeStaff
        ? getWaiterAssignedTables(
            activeStaff.id,
            tableQrCodes.filter((t) => t.storeId === shop.id)
          )
        : [],
    [activeStaff, tableQrCodes, shop.id]
  );

  const activeCalls = useMemo(
    () =>
      sortWaiterRequestsFifo(
        requests.filter((r) => r.status === 'pending' || r.status === 'accepted')
      ),
    [requests]
  );

  const readyToServeOrders = useMemo(
    () => orders.filter((o) => o.status === 'out_for_delivery'),
    [orders]
  );

  const handleToggleDuty = async () => {
    if (!activeStaff) return;
    const next = !isOnDuty;
    setIsOnDuty(next);
    const updated = await toggleWaiterOnDuty(activeStaff, next);
    saveStaffSession(updated);
    showToast({
      title: next ? 'You are now On Duty' : 'You are now Off Duty',
      description: next ? 'New dine-in tables can be assigned to you.' : 'You will not receive new auto-assigned tables.',
      variant: 'info',
    });
  };

  const handleFreeTable = async (tbl: TableQrRecord) => {
    const res = await clearTableSession({
      storeId: shop.id,
      tableId: tbl.id,
      tableNumber: tbl.tableNumber || tbl.qrCode,
      localTables: tableQrCodes,
    });
    onTableQrCodesChange?.(res.tables);
    showToast({
      title: `${formatTableDisplayLabel(tbl.tableNumber || tbl.qrCode)} freed`,
      description: 'Marked Vacant for the next guests.',
      variant: 'success',
    });
  };

  const handleAcceptCall = async (req: WaiterRequest) => {
    try {
      const updated = await updateWaiterRequestStatus(req.id, 'accepted', {
        id: activeStaff?.id || '',
        name: waiterName,
      });
      setRequests((prev) =>
        prev.map((r) =>
          r.id === req.id
            ? updated || { ...r, status: 'accepted', assignedStaffName: waiterName }
            : r
        )
      );
      showToast({
        title: `Accepted ${formatTableBadgeLabel(req.tableNumber)}`,
        description: `Customer sees "${waiterName}" is on the way.`,
        variant: 'success',
      });
    } catch {
      showToast({ title: 'Could not accept request', variant: 'error' });
    }
  };

  const handleCompleteCall = async (req: WaiterRequest) => {
    try {
      const updated = await updateWaiterRequestStatus(req.id, 'completed');
      setRequests((prev) =>
        prev.map((r) => (r.id === req.id ? updated || { ...r, status: 'completed' } : r))
      );
      showToast({
        title: `${formatTableBadgeLabel(req.tableNumber)} completed`,
        variant: 'info',
      });
    } catch {
      showToast({ title: 'Could not complete request', variant: 'error' });
    }
  };

  const handleMarkServed = (order: Order) => {
    const updated: Order = { ...order, status: 'delivered' };
    setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
    onUpdateOrderStatus(order.id, 'delivered');
    onOrderUpdated?.(updated);
    showToast({
      title: `${order.orderCode} marked Served!`,
      variant: 'success',
    });
  };

  const handleSignOut = () => {
    saveStaffSession(null);
    onNavigate({ view: 'staff_login', shopSlug: shop.slug });
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827] flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#0C831F] text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold truncate">
                {shop.name} · Waiter Panel
              </div>
              <div className="text-[11px] text-emerald-100 truncate">
                Staff: {waiterName} · Live FIFO Sync
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact onDarkHeader />
            {activeStaff && (
              <button
                type="button"
                onClick={() => void handleToggleDuty()}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  isOnDuty ? 'bg-white text-[#065F46]' : 'bg-white/20 text-white'
                }`}
              >
                {isOnDuty ? 'On Duty' : 'Off Duty'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshAll()}
              aria-label="Refresh waiter panel"
              className="p-2 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            {canSwitchToOwner && (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'dashboard', shopSlug: shop.slug, tab: 'staff' })}
                className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Owner
              </button>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out of Waiter Panel"
              className="p-2 rounded-lg bg-white/15 hover:bg-red-600 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Three Clean Tabs */}
      <div className="bg-white border-b border-slate-200 px-4 py-3 sticky top-16 z-20">
        <div className="max-w-5xl mx-auto grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('my_tables')}
            className={`h-11 rounded-xl text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'my_tables'
                ? 'bg-[#111827] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <UtensilsCrossed className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">My Tables ({myAssignedTables.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            className={`h-11 rounded-xl text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'calls'
                ? 'bg-[#FF6B00] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Calls ({activeCalls.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('serve')}
            className={`h-11 rounded-xl text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'serve'
                ? 'bg-[#0C831F] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Ready ({readyToServeOrders.length})</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto p-4 space-y-4 flex-1">
        {activeTab === 'my_tables' && (
          <section className="space-y-3">
            {myAssignedTables.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
                <UtensilsCrossed className="w-8 h-8 text-slate-300 mx-auto" />
                <h2 className="text-sm font-bold text-[#111827]">No tables assigned to you right now</h2>
                <p className="text-xs text-slate-500">
                  Stay On Duty — newly scanned dine-in tables will automatically appear here in real time.
                </p>
              </div>
            ) : (
              myAssignedTables.map((tbl) => {
                const tableLabel = tbl.tableNumber || tbl.qrCode;
                const tableOrders = getActiveOrdersForTable({
                  tableNumber: tableLabel,
                  orders,
                  occupiedSince: tbl.occupiedSince,
                });
                const bill = computeTableBillSummary(tableOrders);
                const readyOrder = tableOrders.find((o) => o.status === 'out_for_delivery');

                return (
                  <article
                    key={tbl.id}
                    className="rounded-2xl border border-emerald-200 bg-white p-4 sm:p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-extrabold text-[#111827]">
                          {formatTableDisplayLabel(tableLabel)}
                        </h3>
                        <div className="text-xs font-mono text-slate-500 inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          Occupied {formatTableDuration(tbl.occupiedSince, nowMs)}
                        </div>
                      </div>
                      <span className="rounded-full bg-[#ECFDF5] border border-emerald-200 px-3 py-1 font-mono text-sm font-extrabold text-[#065F46]">
                        ₹{bill.total}
                      </span>
                    </div>

                    {tableOrders.length > 0 ? (
                      <ul className="space-y-1.5 text-xs text-slate-700 border-t border-slate-100 pt-2.5">
                        {tableOrders.flatMap((o) =>
                          o.items.map((it, idx) => (
                            <li key={`${o.id}-${idx}`} className="flex justify-between gap-2">
                              <span className="font-semibold">
                                {it.quantity}× {it.name}
                              </span>
                              <span className="font-mono text-slate-500">₹{Math.round(it.price * it.quantity)}</span>
                            </li>
                          ))
                        )}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500 border-t border-slate-100 pt-2">
                        Guests seated — waiting for first order.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2">
                      {readyOrder && (
                        <button
                          type="button"
                          onClick={() => handleMarkServed(readyOrder)}
                          className="flex-1 h-11 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Mark Served
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleFreeTable(tbl)}
                        className="flex-1 h-11 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        Request Bill / Free Table
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {activeTab === 'calls' && (
          <section className="space-y-3">
            {activeCalls.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
                <Bell className="w-8 h-8 text-slate-300 mx-auto" />
                <h2 className="text-sm font-bold text-[#111827]">No active table calls</h2>
                <p className="text-xs text-slate-500">
                  When a dine-in guest taps Call Waiter, it rings here in FIFO order.
                </p>
              </div>
            ) : (
              activeCalls.map((req, idx) => (
                <article
                  key={req.id}
                  className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-xs space-y-3 ${
                    req.status === 'pending'
                      ? 'border-[#FED7AA] ring-1 ring-orange-100'
                      : 'border-emerald-300 bg-emerald-50/30'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold bg-[#111827] text-white rounded-lg px-2 py-0.5">
                          {formatWaiterQueueCode(idx + 1)}
                        </span>
                        <span className="rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-3 py-0.5 text-xs font-extrabold text-[#C2410C]">
                          {formatTableBadgeLabel(req.tableNumber)}
                        </span>
                        {req.status === 'accepted' && (
                          <span className="rounded-full bg-[#ECFDF5] border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-[#065F46]">
                            Accepted by {req.assignedStaffName || waiterName}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        Waiting {formatElapsedTime(req.createdAt, nowMs)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {req.requestItems.map((label, i) => (
                      <span
                        key={`${req.id}-i-${i}`}
                        className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs font-bold text-[#111827]"
                      >
                        {label}
                      </span>
                    ))}
                  </div>

                  {req.customNote && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950 font-semibold">
                      Note: {req.customNote}
                    </div>
                  )}

                  {req.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => void handleAcceptCall(req)}
                      className="w-full h-11 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white text-sm font-bold cursor-pointer"
                    >
                      Accept &amp; Going to {formatTableBadgeLabel(req.tableNumber)}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCompleteCall(req)}
                      className="w-full h-11 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Mark Completed
                    </button>
                  )}
                </article>
              ))
            )}
          </section>
        )}

        {activeTab === 'serve' && (
          <section className="space-y-3">
            {readyToServeOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
                <UtensilsCrossed className="w-8 h-8 text-slate-300 mx-auto" />
                <h2 className="text-sm font-bold text-[#111827]">No orders ready to serve yet</h2>
                <p className="text-xs text-slate-500">
                  When the Chef marks an order Ready, it pops right up here for table service.
                </p>
              </div>
            ) : (
              readyToServeOrders.map((order) => (
                <article
                  key={order.id}
                  className="rounded-2xl border border-emerald-300 bg-white p-4 sm:p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold bg-slate-100 px-2 py-0.5 rounded-lg">
                        {formatQueueCode(order.queuePosition) || '#Q-01'}
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        #{order.orderCode}
                      </span>
                      <span className="rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-3 py-0.5 text-xs font-extrabold text-[#C2410C]">
                        {isTableOrder(order)
                          ? formatTableBadgeLabel(order.tableNumber || '')
                          : order.fulfillmentType === 'self_pickup'
                            ? 'Pickup Counter'
                            : 'Delivery'}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-[#0C831F]">Ready by Chef</span>
                  </div>

                  <ul className="space-y-1 text-xs text-slate-700 border-t border-slate-100 pt-2">
                    {order.items.map((it, i) => (
                      <li key={`${order.id}-sv-${i}`} className="font-semibold">
                        {it.quantity}× {it.name}
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => handleMarkServed(order)}
                    className="w-full h-11 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Mark Served
                  </button>
                </article>
              ))
            )}
          </section>
        )}
      </main>
    </div>
  );
};
