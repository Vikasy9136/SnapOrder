import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, MessageCircle } from 'lucide-react';
import type { Order, OrderStatus, Shop } from '../../types';
import {
  buildOrderCustomerWhatsAppMessage,
  buildWhatsAppLink,
  formatINR,
  getNextOrderStatus,
  getOrderStatusLabel,
} from '../../utils/commerce';

interface OrdersBoardTabProps {
  shop: Shop;
  orders: Order[];
  realtimeActive?: boolean;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
}

const BOARD_COLUMNS: OrderStatus[] = ['new', 'preparing', 'out_for_delivery', 'delivered'];

export const OrdersBoardTab: React.FC<OrdersBoardTabProps> = ({
  shop,
  orders,
  realtimeActive = false,
  onUpdateOrderStatus,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');

  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders]
  );

  const visibleOrders = useMemo(
    () =>
      statusFilter === 'all'
        ? sortedOrders
        : sortedOrders.filter((o) => o.status === statusFilter),
    [sortedOrders, statusFilter]
  );

  const renderOrderCard = (order: Order) => {
    const nextStatus = getNextOrderStatus(order.status);
    const isDineIn = order.fulfillmentType === 'dine_in';
    const waUrl = buildWhatsAppLink(
      order.customerPhone,
      buildOrderCustomerWhatsAppMessage(order, shop)
    );
    const timeLabel = new Date(order.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    return (
      <article
        key={order.id}
        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-xs font-semibold text-slate-900">
              {order.orderCode}
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{order.customerName}</div>
            <div className="text-xs text-slate-500">
              {isDineIn
                ? `Table ${order.tableNumber || 'N/A'} · Dine-In`
                : order.fulfillmentType === 'self_pickup'
                  ? 'Self-Pickup'
                  : 'Home Delivery'}{' '}
              · {timeLabel}
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {formatINR(order.totalAmount)}
            </div>
            <div className="text-[11px] font-medium text-slate-500">
              {order.paymentMethod === 'upi' ? 'Shop UPI' : 'COD'}
            </div>
          </div>
        </div>

        <ul className="border-t border-slate-100 pt-2.5 space-y-1 text-xs text-slate-700">
          {order.items.map((item, idx) => (
            <li key={`${order.id}-${item.productId}-${idx}`} className="flex justify-between gap-2">
              <span className="truncate">
                {item.quantity}x {item.name}
              </span>
              <span className="font-mono tabular-nums text-slate-500 shrink-0">
                {formatINR(item.price * item.quantity)}
              </span>
            </li>
          ))}
        </ul>

        {(order.loyaltyPointsRedeemed > 0 || order.loyaltyPointsEarned > 0) && (
          <div className="text-[11px] text-[#0B6E4F] font-medium">
            {order.loyaltyPointsRedeemed > 0 && `Redeemed ${order.loyaltyPointsRedeemed} pts (-${formatINR(order.loyaltyDiscount)}) · `}
            Earned +{order.loyaltyPointsEarned} pts
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
          {nextStatus ? (
            <button
              type="button"
              onClick={() => onUpdateOrderStatus(order.id, nextStatus)}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {getOrderStatusLabel(nextStatus, isDineIn)}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold text-[#0B6E4F] py-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Completed
            </span>
          )}
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap"
            aria-label={`Send WhatsApp update to ${order.customerName}`}
            title="Send WhatsApp Update"
          >
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">WhatsApp</span>
          </a>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">Live Orders Board</h2>
            {realtimeActive && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0B6E4F]">
                <span className="w-2 h-2 rounded-full bg-[#0B6E4F] animate-pulse" aria-hidden="true" />
                Live Sync
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Track incoming storefront orders and send 1-tap WhatsApp updates to customers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'kanban' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {BOARD_COLUMNS.map((colStatus) => {
            const colOrders = sortedOrders.filter((o) => o.status === colStatus);
            const colTitle =
              colStatus === 'out_for_delivery' && shop.businessType === 'restaurant'
                ? 'Out / Ready'
                : getOrderStatusLabel(colStatus, false);
            return (
              <section key={colStatus} className="space-y-3">
                <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-200">
                  <h3 className="text-xs font-bold text-slate-800">{colTitle}</h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {colOrders.length}
                  </span>
                </div>
                {colOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                    No orders
                  </div>
                ) : (
                  <div className="space-y-3">{colOrders.map(renderOrderCard)}</div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {(['all', ...BOARD_COLUMNS] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'all' ? `All (${sortedOrders.length})` : getOrderStatusLabel(st)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleOrders.map(renderOrderCard)}
          </div>
        </div>
      )}
    </div>
  );
};
