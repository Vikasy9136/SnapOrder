import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  IndianRupee,
  Megaphone,
  ShieldCheck,
  ShoppingBag,
  Store,
} from 'lucide-react';
import type { AdminTab, Campaign, Order, Shop } from '../../types';
import { computeAdminOverview, PLAN_MONTHLY_INR } from '../../utils/adminMetrics';
import { formatINR } from '../../utils/commerce';

interface AdminOverviewTabProps {
  shops: Shop[];
  orders: Order[];
  campaigns: Campaign[];
  onSwitchTab: (tab: AdminTab) => void;
}

const STATUS_STYLE: Record<Order['status'], string> = {
  new: 'bg-[#FFF7ED] text-[#CC5500] border-[#FED7AA]',
  preparing: 'bg-amber-50 text-amber-800 border-amber-200',
  out_for_delivery: 'bg-blue-50 text-blue-700 border-blue-200',
  delivered: 'bg-[#ECFDF5] text-[#065F46] border-emerald-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
};

const STATUS_LABEL: Record<Order['status'], string> = {
  new: 'New',
  preparing: 'Preparing',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  shops,
  orders,
  campaigns,
  onSwitchTab,
}) => {
  const [rangeDays, setRangeDays] = useState<7 | 14>(7);
  const overview = useMemo(
    () => computeAdminOverview(shops, orders, campaigns, rangeDays),
    [shops, orders, campaigns, rangeDays]
  );

  const shopById = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const recentOrders = useMemo(
    () =>
      [...orders]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 6),
    [orders]
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Platform Overview
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Live metrics across all shops, restaurants, homepage campaigns, and orders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            {([7, 14] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  rangeDays === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Platform GMV</span>
            <span className="w-8 h-8 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
              <IndianRupee className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#111827] tabular-nums tracking-tight">
            {formatINR(overview.totalGMV)}
          </div>
          <div className="mt-1 text-xs text-[#6B7280] tabular-nums">
            Avg order {formatINR(overview.averageOrderValue)} · {overview.totalOrders} orders
          </div>
        </div>

        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Est. Monthly SaaS Revenue</span>
            <span className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-indigo-600" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#111827] tabular-nums tracking-tight">
            {formatINR(overview.estimatedMRR + overview.collectedAdRevenue)}
          </div>
          <div className="mt-1 text-xs text-[#6B7280] tabular-nums">
            MRR {formatINR(overview.estimatedMRR)} · Ads {formatINR(overview.collectedAdRevenue)}
          </div>
        </div>

        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Active Stores</span>
            <span className="w-8 h-8 rounded-xl bg-[#ECFDF5] border border-emerald-200 flex items-center justify-center shrink-0">
              <Store className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#0C831F] tabular-nums tracking-tight">
            {overview.activeStores}{' '}
            <span className="text-sm font-semibold text-[#6B7280]">/ {overview.totalStores}</span>
          </div>
          <div className="mt-1 text-xs text-[#6B7280] tabular-nums">
            {overview.retailCount} retail · {overview.restaurantCount} restaurants
          </div>
        </div>

        <div className="saas-card p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#4B5563]">Live Queue &amp; Campaigns</span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4 text-amber-600" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#111827] tabular-nums tracking-tight">
            {overview.pendingOrders}
          </div>
          <div className="mt-1 text-xs text-[#6B7280] tabular-nums">
            In-progress orders · {overview.activeCampaigns} live banners
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 saas-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Daily Platform GMV Trend</h3>
              <p className="text-xs text-slate-500">Completed &amp; active order value over the last {rangeDays} days</p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">{rangeDays} days</span>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.dailySeries} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="adminGmvFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF6B00" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#FF6B00" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7280' }} tickLine={false} axisLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value) || 0), 'GMV']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                    boxShadow: '0 10px 24px -10px rgba(17,24,39,0.12)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#FF6B00"
                  strokeWidth={2.5}
                  fill="url(#adminGmvFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 saas-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#111827]">Revenue by Store</h3>
              <p className="text-xs text-[#6B7280]">Top performing tenants by total order value</p>
            </div>
            <button
              type="button"
              onClick={() => onSwitchTab('stores')}
              className="text-xs font-semibold text-[#FF6B00] hover:text-[#E65A00] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              View all <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {overview.storePerformance.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
              Add a store to view revenue breakdown.
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={overview.storePerformance.slice(0, 6)}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={96}
                    tick={{ fontSize: 10, fill: '#334155' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatINR(Number(value) || 0), 'Revenue']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" radius={[0, 8, 8, 0]} barSize={22}>
                    {overview.storePerformance.slice(0, 6).map((entry, idx) => (
                      <Cell
                        key={entry.shopId}
                        fill={idx % 2 === 0 ? '#FF6B00' : '#0C831F'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Recent Orders + Plan Mix & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 saas-card overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#111827]">Recent Cross-Tenant Orders</h3>
              <p className="text-xs text-[#6B7280]">Latest orders placed across every storefront</p>
            </div>
            <button
              type="button"
              onClick={() => onSwitchTab('billing')}
              className="text-xs font-semibold text-[#FF6B00] hover:text-[#E65A00] hover:underline inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              Plans &amp; Billing <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No orders have been placed yet.
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {recentOrders.map((o) => {
                  const st = shopById.get(o.shopId);
                  return (
                    <div key={`m-${o.id}`} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">{o.orderCode}</span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATUS_STYLE[o.status]}`}>
                            {STATUS_LABEL[o.status]}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-slate-700 truncate">
                          {st?.name || 'Store'} · {o.customerName}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#111827] tabular-nums shrink-0">
                        {formatINR(o.totalAmount)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Order</th>
                      <th className="py-2.5 px-4">Store</th>
                      <th className="py-2.5 px-4">Customer</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {recentOrders.map((o) => {
                      const st = shopById.get(o.shopId);
                      return (
                        <tr key={o.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {o.orderCode}
                          </td>
                          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                            {st?.name || 'Store'}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            {o.customerName}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS_STYLE[o.status]}`}>
                              {STATUS_LABEL[o.status]}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                            {formatINR(o.totalAmount)}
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

        <div className="lg:col-span-4 space-y-4">
          <div className="saas-card p-5">
            <h3 className="text-sm font-bold text-[#111827]">Subscription Plan Mix</h3>
            <p className="text-xs text-[#6B7280] mt-0.5">Active recurring billing breakdown</p>
            <div className="mt-4 space-y-3">
              {overview.planBreakdown.map((slice) => {
                const pct =
                  overview.totalStores > 0
                    ? Math.round((slice.count / overview.totalStores) * 100)
                    : 0;
                return (
                  <div key={slice.plan} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {slice.label}{' '}
                        <span className="text-slate-400 font-normal">
                          ({formatINR(PLAN_MONTHLY_INR[slice.plan])}/mo)
                        </span>
                      </span>
                      <span className="font-mono text-slate-700 tabular-nums">
                        {slice.count} · {formatINR(slice.monthlyValue)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor:
                            slice.plan === 'yearly'
                              ? '#0C831F'
                              : slice.plan === 'monthly'
                                ? '#FF6B00'
                                : '#94A3B8',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-[#0F172A] text-white rounded-2xl p-5 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF9B54]">
              <Megaphone className="w-4 h-4" aria-hidden="true" />
              <span>Campaign Billing Snapshot</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white/10 p-3">
                <div className="text-slate-300">Collected</div>
                <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-300">
                  {formatINR(overview.collectedAdRevenue)}
                </div>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <div className="text-slate-300">Pending</div>
                <div className="mt-1 text-lg font-bold font-mono text-amber-300 tabular-nums">
                  {formatINR(overview.pendingAdRevenue)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSwitchTab('campaigns')}
              className="w-full rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] py-2.5 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Manage Homepage Campaigns
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
