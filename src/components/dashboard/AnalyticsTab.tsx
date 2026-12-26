import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Order, Shop } from '../../types';
import {
  computeAnalyticsSummary,
  computeDailySalesSeries,
  computePopularProducts,
  formatINR,
} from '../../utils/commerce';

interface AnalyticsTabProps {
  shop: Shop;
  orders: Order[];
}

export const AnalyticsTab: React.FC<AnalyticsTabProps> = ({ shop, orders }) => {
  const [days, setDays] = useState<7 | 14 | 30>(14);

  const summary = useMemo(() => computeAnalyticsSummary(orders, days), [orders, days]);
  const dailySeries = useMemo(() => computeDailySalesSeries(orders, days), [orders, days]);
  const popularProducts = useMemo(() => computePopularProducts(orders, 6), [orders]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Sales &amp; Order Analytics</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Live revenue, product demand, and order volume computed from saved orders.
          </p>
        </div>
        <div
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start"
          role="group"
          aria-label="Analytics timeframe"
        >
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                days === d
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last {d} days
            </button>
          ))}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Sales Revenue</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.totalRevenue)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Last {days} days</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Orders</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.totalOrders}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Excluding cancelled</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Average Order Value</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.avgOrderValue)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {summary.upiSharePercent}% paid via UPI
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Loyalty Points</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            +{summary.loyaltyPointsIssued}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {summary.loyaltyPointsRedeemed} pts redeemed
          </div>
        </div>
      </div>

      {/* Daily Sales Revenue Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Daily Sales Revenue</h3>
            <p className="text-xs text-slate-500 mt-0.5">Total order value collected per day (INR)</p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            Peak:{' '}
            {formatINR(
              dailySeries.reduce((max, p) => Math.max(max, p.revenue), 0)
            )}
          </span>
        </div>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailySeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={shop.themeColor} stopOpacity={0.22} />
                  <stop offset="95%" stopColor={shop.themeColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#6B7280' }}
                axisLine={{ stroke: '#E5E7EB' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => `₹${v}`}
                tick={{ fontSize: 11, fill: '#6B7280' }}
                axisLine={false}
                tickLine={false}
                width={58}
              />
              <Tooltip
                formatter={(value) => [formatINR(Number(value ?? 0)), 'Revenue']}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E5E7EB',
                  borderRadius: '8px',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke={shop.themeColor}
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#revGradient)"
                activeDot={{ r: 5, strokeWidth: 0, fill: shop.themeColor }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Two-Column Secondary Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Order Volume Trends */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h3 className="text-base font-bold text-slate-900">Order Volume Trends</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Daily order count over the last {days} days</p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailySeries} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={{ stroke: '#E5E7EB' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [Number(value ?? 0), 'Orders']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E7EB',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="orders"
                  stroke="#111827"
                  strokeWidth={2.25}
                  dot={{ r: 3, fill: '#111827' }}
                  activeDot={{ r: 5, fill: shop.themeColor }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Most Popular Products / Dishes */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h3 className="text-base font-bold text-slate-900">
            Most Popular {shop.businessType === 'restaurant' ? 'Dishes' : 'Products'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Ranked by total units ordered</p>
          {popularProducts.length === 0 ? (
            <div className="h-[250px] flex items-center justify-center text-sm text-slate-500">
              No order items yet. Place a test order from the storefront to populate trends.
            </div>
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={popularProducts}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#6B7280' }}
                    axisLine={{ stroke: '#E5E7EB' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={152}
                    tick={{ fontSize: 11, fill: '#374151' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19).trim()}…` : v)}
                  />
                  <Tooltip
                    formatter={(value, _name, props) => [
                      `${value} units · ${formatINR(props?.payload?.revenue || 0)}`,
                      'Sold',
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5E7EB',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="quantity" fill={shop.themeColor} radius={[0, 6, 6, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Top Selling Table */}
      {popularProducts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Item Performance Breakdown</h3>
          </div>
          <div className="md:hidden divide-y divide-slate-100">
            {popularProducts.map((item) => (
              <div key={`m-${item.productId}`} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{item.name}</div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {item.quantity} sold
                  </div>
                </div>
                <div className="text-sm font-mono font-bold text-slate-900 tabular-nums shrink-0">
                  {formatINR(item.revenue)}
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Item</th>
                  <th className="py-2.5 px-5 text-right">Units Sold</th>
                  <th className="py-2.5 px-5 text-right">Revenue Generated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {popularProducts.map((item) => (
                  <tr key={item.productId}>
                    <td className="py-3 px-5 font-medium text-slate-900">{item.name}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-700">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatINR(item.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
