import React, { useMemo, useState } from 'react';
import { Search, ShoppingBag } from 'lucide-react';
import type { Order, OrderStatus, Shop } from '../../types';
import { formatINR } from '../../utils/commerce';
import { SearchableSelect } from '../SearchableSelect';

interface AdminOrdersTabProps {
  shops: Shop[];
  orders: Order[];
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
}

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({
  shops,
  orders,
  onUpdateOrderStatus,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');

  const shopById = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...orders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((o) => {
        if (shopFilter !== 'all' && o.shopId !== shopFilter) return false;
        if (statusFilter !== 'all' && o.status !== statusFilter) return false;
        if (!q) return true;
        const shopName = shopById.get(o.shopId)?.name.toLowerCase() || '';
        return (
          o.orderCode.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          shopName.includes(q)
        );
      });
  }, [orders, searchQuery, shopFilter, statusFilter, shopById]);

  const filteredGMV = useMemo(
    () => filtered.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.totalAmount, 0),
    [filtered]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Cross-Tenant Orders Monitor
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Track and update live orders across all registered stores in real time.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-3.5 py-2 tabular-nums">
          {filtered.length} orders · {formatINR(filteredGMV)}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <label htmlFor="admin-orders-search" className="sr-only">
            Search orders
          </label>
          <input
            id="admin-orders-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order code, customer, phone, or store..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#FF6B00]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchableSelect
            id="admin-orders-shop"
            ariaLabel="Filter by store"
            options={[
              { value: 'all', label: `All Stores (${shops.length})` },
              ...shops.map((s) => ({
                value: s.id,
                label: s.name,
                subtitle: `/${s.slug}`,
                keywords: [s.phoneWhatsApp || '', s.ownerEmail || '', s.id],
              })),
            ]}
            value={shopFilter}
            onChange={(val) => setShopFilter(val || 'all')}
            placeholder={`All Stores (${shops.length})`}
            searchPlaceholder="Search store by name, phone, or ID..."
            emptyText="No stores found"
            className="min-w-[165px]"
          />

          <label htmlFor="admin-orders-status" className="sr-only">Filter by status</label>
          <select
            id="admin-orders-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
            className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:border-[#FF6B00] cursor-pointer"
          >
            <option value="all">All Statuses</option>
            {ORDER_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Orders Table (Mobile Cards + Desktop Table) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center text-slate-500 text-sm">
            <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            No orders match your current filters.
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((o) => {
                const st = shopById.get(o.shopId);
                return (
                  <div key={`m-${o.id}`} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {o.orderCode}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {new Date(o.createdAt).toLocaleString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: st?.themeColor || '#FF6B00' }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{st?.name || 'Deleted store'}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatINR(o.totalAmount)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {o.items.reduce((sum, it) => sum + it.quantity, 0)} items ·{' '}
                          <span className="uppercase">{o.paymentMethod}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">{o.customerName}</span>
                        <span className="font-mono text-[11px] text-slate-500 ml-1.5">
                          {o.customerPhone}
                        </span>
                      </div>
                      <span className="capitalize text-[11px] text-slate-500 shrink-0">
                        {o.fulfillmentType.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label htmlFor={`m-admin-ord-status-${o.id}`} className="text-[11px] font-semibold text-slate-500">
                        Order Status
                      </label>
                      <select
                        id={`m-admin-ord-status-${o.id}`}
                        value={o.status}
                        onChange={(e) => onUpdateOrderStatus(o.id, e.target.value as OrderStatus)}
                        className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-[#FF6B00] cursor-pointer"
                      >
                        {ORDER_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Order &amp; Time</th>
                    <th className="py-3 px-4">Store</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Fulfillment / Pay</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((o) => {
                    const st = shopById.get(o.shopId);
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-bold text-slate-900">{o.orderCode}</div>
                          <div className="text-[11px] text-slate-500">
                            {new Date(o.createdAt).toLocaleString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: st?.themeColor || '#FF6B00' }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold text-slate-800">
                              {st?.name || 'Deleted store'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-xs font-semibold text-slate-900">{o.customerName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{o.customerPhone}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 capitalize">
                          <div>{o.fulfillmentType.replace('_', ' ')}</div>
                          <div className="text-[11px] text-slate-400 uppercase">{o.paymentMethod}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatINR(o.totalAmount)}
                          <div className="text-[10px] font-normal text-slate-400">
                            {o.items.reduce((sum, it) => sum + it.quantity, 0)} items
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <label htmlFor={`admin-ord-status-${o.id}`} className="sr-only">
                            Update status for {o.orderCode}
                          </label>
                          <select
                            id={`admin-ord-status-${o.id}`}
                            value={o.status}
                            onChange={(e) => onUpdateOrderStatus(o.id, e.target.value as OrderStatus)}
                            className="text-xs font-semibold bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-[#FF6B00] cursor-pointer"
                          >
                            {ORDER_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
