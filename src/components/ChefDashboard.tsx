import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Info,
  LogOut,
  Printer,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import { subscribeToShopOrders } from '../services/api';
import {
  fetchStoreOrdersForStaff,
  updateOrderKitchenFields,
} from '../services/staffService';
import type {
  KotPrintMode,
  KotSettings,
  Order,
  OrderStatus,
  PortalRoute,
  Shop,
  StoreStaff,
} from '../types';
import { formatQueueCode, sortOrdersByQueueAndTime } from '../utils/orderQueue';
import {
  loadKotSettings,
  printKotTicket,
  saveKotSettings,
} from '../utils/printKOT';
import { playNewOrderChime } from '../utils/sound';
import {
  formatElapsedTime,
  PREP_TIME_OPTIONS,
  recalculateQueueEtas,
  saveStaffSession,
} from '../utils/staffLogic';
import { AppearanceControls } from './AppearanceControls';
import { formatTableBadgeLabel, isTableOrder } from '../utils/tableOrdering';
import { useToast } from './Toast';

interface ChefDashboardProps {
  shop: Shop;
  orders: Order[];
  activeStaff: StoreStaff | null;
  canSwitchToOwner?: boolean;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onOrderUpdated?: (order: Order) => void;
  onIncomingOrder?: (order: Order) => void;
  onNavigate: (route: PortalRoute) => void;
}

const PRINT_MODE_OPTIONS: { id: KotPrintMode; label: string; desc: string }[] = [
  { id: 'thermal_58', label: 'Thermal 58mm', desc: 'Narrow 2-inch roll' },
  { id: 'thermal_80', label: 'Thermal 80mm', desc: 'Standard 3-inch roll' },
  { id: 'normal_a4', label: 'Normal A4 / A5', desc: 'Office printer receipt' },
];

export const ChefDashboard: React.FC<ChefDashboardProps> = ({
  shop,
  orders: initialOrders,
  activeStaff,
  canSwitchToOwner = false,
  onUpdateOrderStatus,
  onOrderUpdated,
  onIncomingOrder,
  onNavigate,
}) => {
  const { showToast } = useToast();
  const [localOrders, setLocalOrders] = useState<Order[]>(initialOrders);
  const [kotSettings, setKotSettings] = useState<KotSettings>(() => loadKotSettings(shop.id));
  const [showPrintSettings, setShowPrintSettings] = useState(false);
  const [mobileLane, setMobileLane] = useState<'new' | 'preparing' | 'ready'>('new');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const kotSettingsRef = useRef(kotSettings);

  useEffect(() => {
    kotSettingsRef.current = kotSettings;
    saveKotSettings(shop.id, kotSettings);
  }, [kotSettings, shop.id]);

  // Sync incoming parent orders cleanly
  useEffect(() => {
    setLocalOrders((prev) => {
      const byId = new Map<string, Order>();
      for (const o of prev) byId.set(o.id, o);
      for (const o of initialOrders) byId.set(o.id, o);
      return Array.from(byId.values());
    });
  }, [initialOrders]);

  // Live elapsed timer tick
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const refreshFromDb = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setRefreshing(true);
    try {
      const fetched = await fetchStoreOrdersForStaff(shop.id);
      if (fetched.length > 0) {
        setLocalOrders(fetched);
      }
    } finally {
      setRefreshing(false);
    }
  }, [shop.id]);

  useEffect(() => {
    void refreshFromDb();
  }, [refreshFromDb]);

  // Live Supabase Realtime subscription with sound chime + Auto-Print KOT
  useEffect(() => {
    if (!isSupabaseConfigured || !shop.id) return;
    return subscribeToShopOrders(
      shop.id,
      (incoming) => {
        setLocalOrders((prev) =>
          prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]
        );
        onIncomingOrder?.(incoming);
        playNewOrderChime();
        showToast({
          title: `New KOT ${formatQueueCode(incoming.queuePosition) || ''}`,
          description: `#${incoming.orderCode} · ${
            isTableOrder(incoming)
              ? formatTableBadgeLabel(incoming.tableNumber || '')
              : incoming.fulfillmentType === 'self_pickup'
                ? 'Pickup'
                : 'Delivery'
          }`,
          variant: 'order',
          durationMs: 6000,
        });
        if (kotSettingsRef.current.autoPrintOnNewOrder) {
          const ok = printKotTicket(incoming, shop, kotSettingsRef.current.mode);
          if (ok) {
            void updateOrderKitchenFields(incoming.id, { kotPrinted: true }).catch(() => {});
          }
        }
      },
      (updated) => {
        setLocalOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        onOrderUpdated?.(updated);
      }
    );
  }, [shop, onIncomingOrder, onOrderUpdated, showToast]);

  const queueSorted = useMemo(() => sortOrdersByQueueAndTime(localOrders), [localOrders]);
  const newQueue = useMemo(() => queueSorted.filter((o) => o.status === 'new'), [queueSorted]);
  const preparingQueue = useMemo(
    () => queueSorted.filter((o) => o.status === 'preparing'),
    [queueSorted]
  );
  const readyQueue = useMemo(
    () => queueSorted.filter((o) => o.status === 'out_for_delivery'),
    [queueSorted]
  );

  const liveEtaMap = useMemo(
    () =>
      recalculateQueueEtas(
        localOrders,
        shop.id,
        shop.deliverySettings.estimatedTimeMinutes || 15,
        shop.busyModeExtraMins || 0
      ),
    [localOrders, shop.id, shop.deliverySettings.estimatedTimeMinutes, shop.busyModeExtraMins]
  );

  const handleAdjustPrepTime = async (order: Order, nextPrepMins: number) => {
    const safePrep = Math.max(5, Math.min(120, nextPrepMins));
    const projectedOrders = localOrders.map((o) =>
      o.id === order.id ? { ...o, prepTimeMins: safePrep } : o
    );
    const nextEtas = recalculateQueueEtas(
      projectedOrders,
      shop.id,
      shop.deliverySettings.estimatedTimeMinutes || 15,
      shop.busyModeExtraMins || 0
    );

    const updatedOrders = projectedOrders.map((o) => {
      const nextEta = nextEtas.get(o.id);
      return nextEta !== undefined ? { ...o, estimatedWaitMins: nextEta } : o;
    });
    setLocalOrders(updatedOrders);
    const changedTarget = updatedOrders.find((o) => o.id === order.id);
    if (changedTarget) onOrderUpdated?.(changedTarget);

    try {
      await Promise.all(
        updatedOrders
          .filter((o) => o.status === 'new' || o.status === 'preparing')
          .map((o) =>
            updateOrderKitchenFields(o.id, {
              ...(o.id === order.id ? { prepTimeMins: safePrep } : {}),
              estimatedWaitMins: o.estimatedWaitMins,
            })
          )
      );
      showToast({
        title: `Prep time set to ${safePrep}m`,
        description: 'Live queue ETAs updated for upcoming orders.',
        variant: 'success',
      });
    } catch {
      // local state already updated
    }
  };

  const handleStatusMove = (order: Order, nextStatus: OrderStatus) => {
    const updated: Order = { ...order, status: nextStatus };
    setLocalOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
    onUpdateOrderStatus(order.id, nextStatus);
    onOrderUpdated?.(updated);
    showToast({
      title:
        nextStatus === 'preparing'
          ? `${order.orderCode} started cooking`
          : `${order.orderCode} marked Ready!`,
      description:
        nextStatus === 'out_for_delivery'
          ? 'Waiter panel & customer tracker notified.'
          : undefined,
      variant: 'success',
    });
  };

  const handlePrintKot = (order: Order) => {
    const ok = printKotTicket(order, shop, kotSettings.mode);
    if (ok) {
      const updated = { ...order, kotPrinted: true };
      setLocalOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
      onOrderUpdated?.(updated);
      void updateOrderKitchenFields(order.id, { kotPrinted: true }).catch(() => {});
      showToast({ title: `KOT sent to print (${order.orderCode})`, variant: 'info' });
    } else {
      showToast({ title: 'Could not open print preview', variant: 'error' });
    }
  };

  const handleSignOut = () => {
    saveStaffSession(null);
    onNavigate({ view: 'staff_login', shopSlug: shop.slug });
  };

  const renderTicket = (order: Order, lane: 'new' | 'preparing' | 'ready') => {
    const queueCode = formatQueueCode(order.queuePosition) || '#Q-01';
    const currentPrep = order.prepTimeMins || shop.deliverySettings.estimatedTimeMinutes || 15;
    const liveEta = liveEtaMap.get(order.id) ?? order.estimatedWaitMins ?? currentPrep;
    const dineIn = isTableOrder(order);

    return (
      <article
        key={order.id}
        className={`rounded-2xl border bg-white p-4 shadow-xs space-y-3 ${
          lane === 'new'
            ? 'border-orange-300 ring-1 ring-orange-100'
            : lane === 'preparing'
              ? 'border-amber-200'
              : 'border-emerald-300'
        }`}
      >
        {/* Top Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-base font-extrabold text-[#111827] bg-slate-100 rounded-lg px-2 py-0.5">
                {queueCode}
              </span>
              <span className="font-mono text-xs font-semibold text-slate-500">
                #{order.orderCode}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                  dineIn
                    ? 'bg-[#FFF5EB] text-[#C2410C] border border-[#FED7AA]'
                    : order.fulfillmentType === 'self_pickup'
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {dineIn
                  ? formatTableBadgeLabel(order.tableNumber || '')
                  : order.fulfillmentType === 'self_pickup'
                    ? 'Pickup'
                    : 'Delivery'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" aria-hidden="true" />
                {formatElapsedTime(order.createdAt, nowMs)}
              </span>
              {lane !== 'ready' && (
                <span className="font-bold text-[#CC5500]">ETA ~{liveEta}m</span>
              )}
              {order.kotPrinted && (
                <span className="text-[#0C831F] font-semibold">KOT Printed</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handlePrintKot(order)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shrink-0 cursor-pointer"
            title="Reprint KOT ticket"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Reprint KOT
          </button>
        </div>

        {/* Items */}
        <ul className="divide-y divide-slate-100 border-y border-slate-100 py-1.5">
          {order.items.map((item, idx) => (
            <li key={`${order.id}-it-${idx}`} className="py-1.5 flex items-start gap-2.5">
              <span className="font-mono text-sm font-extrabold text-[#FF6B00] shrink-0 w-7">
                {item.quantity}×
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#111827] leading-snug">
                  {item.name}
                </div>
                {item.unit && <div className="text-[11px] text-slate-500">{item.unit}</div>}
              </div>
            </li>
          ))}
        </ul>

        {/* Special Cooking Notes */}
        {order.notes && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950 font-semibold">
            Note: {order.notes}
          </div>
        )}

        {/* Prep Time Selector */}
        {lane !== 'ready' && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Prep Time ({currentPrep}m)
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void handleAdjustPrepTime(order, currentPrep + 5)}
                className="rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 px-2 py-1 text-[11px] font-bold text-[#CC5500] cursor-pointer"
              >
                +5m
              </button>
              {PREP_TIME_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => void handleAdjustPrepTime(order, mins)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-mono font-bold cursor-pointer ${
                    currentPrep === mins
                      ? 'bg-[#111827] border-[#111827] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 1-Tap Action Button */}
        {lane === 'new' && (
          <button
            type="button"
            onClick={() => handleStatusMove(order, 'preparing')}
            className="w-full h-11 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Flame className="w-4 h-4" aria-hidden="true" />
            Accept &amp; Start Preparing
          </button>
        )}
        {lane === 'preparing' && (
          <button
            type="button"
            onClick={() => handleStatusMove(order, 'out_for_delivery')}
            className="w-full h-11 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            Mark Ready
          </button>
        )}
        {lane === 'ready' && (
          <div className="rounded-xl bg-[#ECFDF5] border border-emerald-200 px-3 py-2 text-center text-xs font-bold text-[#065F46]">
            Ready for Pickup / Waiter Serve
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#111827] flex flex-col">
      {/* High-contrast Kitchen Top Bar */}
      <header className="sticky top-0 z-30 bg-[#111827] text-white shadow-md">
        <div className="max-w-[1440px] mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF6B00] flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold truncate">
                {shop.name} · Kitchen Display (KDS)
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {activeStaff ? `Chef: ${activeStaff.name}` : 'Kitchen Staff Mode'} ·{' '}
                <span className="text-emerald-400 font-semibold">Live Queue Sync</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact onDarkHeader />
            <button
              type="button"
              onClick={() => setShowPrintSettings((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold cursor-pointer ${
                kotSettings.autoPrintOnNewOrder
                  ? 'bg-[#0C831F] border-[#0C831F] text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">KOT Print</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshFromDb()}
              aria-label="Refresh kitchen orders"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            {canSwitchToOwner && (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'dashboard', shopSlug: shop.slug, tab: 'staff' })}
                className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Owner
              </button>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out of Chef KDS"
              className="p-2 rounded-lg bg-slate-800 hover:bg-red-900/60 text-slate-200 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Expandable KOT Printer Settings Bar */}
      {showPrintSettings && (
        <div className="bg-white border-b border-slate-200 px-4 py-4">
          <div className="max-w-[1440px] mx-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#111827]">KOT Printer Configuration</h2>
                <p className="text-xs text-slate-500">
                  Choose thermal roll width or normal A4/A5 receipt printing.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-[#111827] cursor-pointer">
                <input
                  type="checkbox"
                  checked={kotSettings.autoPrintOnNewOrder}
                  onChange={(e) =>
                    setKotSettings((p) => ({ ...p, autoPrintOnNewOrder: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#0C831F]"
                />
                Auto-Print KOT on New Order
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PRINT_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKotSettings((p) => ({ ...p, mode: opt.id }))}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    kotSettings.mode === opt.id
                      ? 'border-[#FF6B00] bg-[#FFF5EB]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-[#111827]">{opt.label}</div>
                  <div className="text-[11px] text-slate-500">{opt.desc}</div>
                </button>
              ))}
            </div>

            <p className="inline-flex items-start gap-1.5 text-[11px] text-slate-500">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                Note: Silent 1-click printing without the browser print dialog requires launching Chrome with the{' '}
                <code className="font-mono bg-slate-100 px-1 rounded">--kiosk-printing</code> flag or using a local thermal print bridge.
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Mobile Lane Switcher */}
      <div className="lg:hidden sticky top-16 z-20 bg-white border-b border-slate-200 px-3 py-2 flex gap-1.5">
        {(
          [
            { id: 'new', label: `New Queue (${newQueue.length})` },
            { id: 'preparing', label: `Preparing (${preparingQueue.length})` },
            { id: 'ready', label: `Ready (${readyQueue.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileLane(tab.id)}
            className={`flex-1 py-2 px-2 rounded-lg text-[11px] font-bold cursor-pointer ${
              mobileLane === tab.id
                ? 'bg-[#111827] text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3-Lane Live KDS Board */}
      <main className="max-w-[1440px] w-full mx-auto p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1">
        {/* New Queue */}
        <section className={`space-y-3 ${mobileLane === 'new' ? 'block' : 'hidden lg:block'}`}>
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-extrabold text-[#111827]">New Queue</h2>
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FF6B00] text-white">
              {newQueue.length}
            </span>
          </div>
          {newQueue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-xs text-slate-500">
              No new tickets waiting right now.
            </div>
          ) : (
            newQueue.map((o) => renderTicket(o, 'new'))
          )}
        </section>

        {/* Preparing */}
        <section className={`space-y-3 ${mobileLane === 'preparing' ? 'block' : 'hidden lg:block'}`}>
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-extrabold text-[#111827]">Preparing</h2>
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500 text-white">
              {preparingQueue.length}
            </span>
          </div>
          {preparingQueue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-xs text-slate-500">
              Kitchen is clear — start cooking a ticket from New Queue.
            </div>
          ) : (
            preparingQueue.map((o) => renderTicket(o, 'preparing'))
          )}
        </section>

        {/* Ready */}
        <section className={`space-y-3 ${mobileLane === 'ready' ? 'block' : 'hidden lg:block'}`}>
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-extrabold text-[#111827]">Ready for Pickup / Serve</h2>
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#0C831F] text-white">
              {readyQueue.length}
            </span>
          </div>
          {readyQueue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-xs text-slate-500">
              Orders marked Ready appear here and immediately notify waiters.
            </div>
          ) : (
            readyQueue.map((o) => renderTicket(o, 'ready'))
          )}
        </section>
      </main>
    </div>
  );
};
