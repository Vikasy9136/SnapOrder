import React, { useEffect, useState } from 'react';
import { Check, Gift, Info, Sparkles } from 'lucide-react';
import type { LoyaltyAccount, LoyaltySettings, Shop } from '../../types';
import { calculateLoyalty, formatINR, formatLoyaltyRuleSummary } from '../../utils/commerce';
import { useRealtimeTable } from '../../hooks/useRealtimeTable';
import { mapLoyaltyAccountRow } from '../../services/api';

interface LoyaltyTabProps {
  shop: Shop;
  loyaltyAccounts: LoyaltyAccount[];
  onSaveLoyalty: (settings: LoyaltySettings) => void;
}

const SIMULATOR_PRESETS = [150, 300, 500, 1000, 2000];

export const LoyaltyTab: React.FC<LoyaltyTabProps> = ({
  shop,
  loyaltyAccounts,
  onSaveLoyalty,
}) => {
  const [form, setForm] = useState<LoyaltySettings>(() => ({
    minOrderToEarn: 0,
    minOrderToRedeem: 0,
    maxRedeemInrPerOrder: 0,
    maxPointsPerOrder: 0,
    ...shop.loyaltySettings,
  }));
  const [savedNotice, setSavedNotice] = useState(false);
  const [simCartAmount, setSimCartAmount] = useState(500);
  const [simBalance, setSimBalance] = useState(200);
  const [liveAccounts, setLiveAccounts] = useState<LoyaltyAccount[]>(loyaltyAccounts);

  // Sync form when switching stores or receiving remote settings updates
  useEffect(() => {
    setForm({
      minOrderToEarn: 0,
      minOrderToRedeem: 0,
      maxRedeemInrPerOrder: 0,
      maxPointsPerOrder: 0,
      ...shop.loyaltySettings,
    });
  }, [shop.id, shop.loyaltySettings]);

  // Keep ledger synced with parent props & live Supabase updates
  useEffect(() => {
    setLiveAccounts(loyaltyAccounts);
  }, [loyaltyAccounts]);

  useRealtimeTable<Record<string, unknown>>({
    table: 'loyalty_accounts',
    channelKey: `owner-loyalty-${shop.id}`,
    filter: `shop_id=eq.${shop.id}`,
    enabled: Boolean(shop.id),
    onInsert: (row) => {
      const mapped = mapLoyaltyAccountRow(row);
      setLiveAccounts((prev) => [
        mapped,
        ...prev.filter((a) => a.customerPhone !== mapped.customerPhone),
      ]);
    },
    onUpdate: (row) => {
      const mapped = mapLoyaltyAccountRow(row);
      setLiveAccounts((prev) => {
        const exists = prev.some((a) => a.customerPhone === mapped.customerPhone);
        return exists
          ? prev.map((a) => (a.customerPhone === mapped.customerPhone ? mapped : a))
          : [mapped, ...prev];
      });
    },
    onDelete: (oldRow) => {
      const phone = String(oldRow?.customer_phone || '');
      if (!phone) return;
      setLiveAccounts((prev) => prev.filter((a) => a.customerPhone !== phone));
    },
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveLoyalty({
      enabled: form.enabled,
      pointsPer100: Math.max(0, Number(form.pointsPer100) || 0),
      pointValueInr: Math.max(0.25, Number(form.pointValueInr) || 1),
      minPointsToRedeem: Math.max(0, Math.floor(Number(form.minPointsToRedeem) || 0)),
      maxRedeemPercent: Math.min(100, Math.max(0, Math.floor(Number(form.maxRedeemPercent) || 0))),
      minOrderToEarn: Math.max(0, Number(form.minOrderToEarn) || 0),
      minOrderToRedeem: Math.max(0, Number(form.minOrderToRedeem) || 0),
      maxRedeemInrPerOrder: Math.max(0, Number(form.maxRedeemInrPerOrder) || 0),
      maxPointsPerOrder: Math.max(0, Math.floor(Number(form.maxPointsPerOrder) || 0)),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const samplePreview = calculateLoyalty(simCartAmount, 0, simBalance, simBalance, form);
  const summaryLabel = formatLoyaltyRuleSummary(form);

  const sortedAccounts = [...liveAccounts].sort((a, b) => b.pointsBalance - a.pointsBalance);
  const totalOutstanding = sortedAccounts.reduce((s, a) => s + a.pointsBalance, 0);
  const totalRedeemed = sortedAccounts.reduce((s, a) => s + a.lifetimeRedeemed, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Customer Loyalty Program</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Set exact earning rates, minimum order thresholds, and maximum redeemable limits per order. Changes apply live at checkout.
        </p>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Enrolled Customers</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {sortedAccounts.length}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Outstanding Points</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {totalOutstanding} pts
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Worth {formatINR(totalOutstanding * (shop.loyaltySettings.pointValueInr || 1))}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Lifetime Redeemed</div>
          <div className="mt-1 text-2xl font-bold text-[#0C831F] tabular-nums">
            {totalRedeemed} pts
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Rule Configuration Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">Points &amp; Order-Up-To Rules</h3>
              <p className="text-xs text-slate-500 mt-0.5">{summaryLabel}</p>
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[#FF6B00] rounded cursor-pointer"
              />
              Enabled
            </label>
          </div>

          {/* Earning Rules */}
          <div className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              How Customers Earn Points
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="loyalty-earn" className="block text-xs font-semibold text-slate-700 mb-1">
                  Points per ₹100 Spent
                </label>
                <input
                  id="loyalty-earn"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={form.pointsPer100}
                  onChange={(e) => setForm((prev) => ({ ...prev, pointsPer100: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="loyalty-min-order-earn" className="block text-xs font-semibold text-slate-700 mb-1">
                  Min Order to Earn (₹)
                </label>
                <input
                  id="loyalty-min-order-earn"
                  type="number"
                  min={0}
                  step={10}
                  value={form.minOrderToEarn ?? 0}
                  onChange={(e) => setForm((prev) => ({ ...prev, minOrderToEarn: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
                <span className="text-[10px] text-slate-400">0 = earn on any order</span>
              </div>

              <div>
                <label htmlFor="loyalty-max-earn" className="block text-xs font-semibold text-slate-700 mb-1">
                  Max Points / Order
                </label>
                <input
                  id="loyalty-max-earn"
                  type="number"
                  min={0}
                  step={5}
                  value={form.maxPointsPerOrder ?? 0}
                  onChange={(e) => setForm((prev) => ({ ...prev, maxPointsPerOrder: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
                <span className="text-[10px] text-slate-400">0 = no limit</span>
              </div>
            </div>
          </div>

          {/* Redemption Rules */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              How Customers Redeem (Order Up-To Limits)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="loyalty-value" className="block text-xs font-semibold text-slate-700 mb-1">
                  1 Point Value (in ₹)
                </label>
                <input
                  id="loyalty-value"
                  type="number"
                  min={0.25}
                  max={50}
                  step={0.25}
                  value={form.pointValueInr}
                  onChange={(e) => setForm((prev) => ({ ...prev, pointValueInr: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="loyalty-min" className="block text-xs font-semibold text-slate-700 mb-1">
                  Min Points to Redeem
                </label>
                <input
                  id="loyalty-min"
                  type="number"
                  min={0}
                  max={1000}
                  value={form.minPointsToRedeem}
                  onChange={(e) => setForm((prev) => ({ ...prev, minPointsToRedeem: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="loyalty-min-order-redeem" className="block text-xs font-semibold text-slate-700 mb-1">
                  Min Order to Redeem (₹)
                </label>
                <input
                  id="loyalty-min-order-redeem"
                  type="number"
                  min={0}
                  step={10}
                  value={form.minOrderToRedeem ?? 0}
                  onChange={(e) => setForm((prev) => ({ ...prev, minOrderToRedeem: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
                <span className="text-[10px] text-slate-400">0 = redeem on any order</span>
              </div>

              <div>
                <label htmlFor="loyalty-cap" className="block text-xs font-semibold text-slate-700 mb-1">
                  Max Bill Discount via Points (%)
                </label>
                <input
                  id="loyalty-cap"
                  type="number"
                  min={0}
                  max={100}
                  value={form.maxRedeemPercent}
                  onChange={(e) => setForm((prev) => ({ ...prev, maxRedeemPercent: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="loyalty-max-inr" className="block text-xs font-semibold text-slate-700 mb-1">
                  Max Discount Cap per Order (₹) — Optional &ldquo;Up To&rdquo; Limit
                </label>
                <input
                  id="loyalty-max-inr"
                  type="number"
                  min={0}
                  step={10}
                  value={form.maxRedeemInrPerOrder ?? 0}
                  onChange={(e) => setForm((prev) => ({ ...prev, maxRedeemInrPerOrder: Number(e.target.value) }))}
                  placeholder="e.g. 100 (0 = no flat rupee cap)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
                />
                <p className="mt-1 text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Info className="w-3 h-3 text-slate-400 shrink-0" />
                  When both % and ₹ caps are set, the stricter limit applies per order.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 flex items-center gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E65A00] transition-colors cursor-pointer"
            >
              Save Loyalty Rules
            </button>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C831F]">
                <Check className="w-4 h-4" /> Saved
              </span>
            )}
          </div>
        </form>

        {/* Interactive Order Simulator */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-slate-900">
              <Gift className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
              <h3 className="text-base font-bold">Live Checkout Simulator</h3>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {SIMULATOR_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setSimCartAmount(amt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      simCartAmount === amt
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Test Cart (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={simCartAmount}
                    onChange={(e) => setSimCartAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:border-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Customer Pts
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={simBalance}
                    onChange={(e) => setSimBalance(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:border-slate-500"
                  />
                </div>
              </div>
            </div>

            {form.enabled ? (
              <dl className="space-y-2.5 text-sm pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Order subtotal</dt>
                  <dd className="font-mono tabular-nums text-slate-900">{formatINR(simCartAmount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Order cap allowed</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {formatINR(samplePreview.maxDiscountCapInr || 0)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Max redeemable pts</dt>
                  <dd className="font-mono tabular-nums text-slate-900">{samplePreview.maxRedeemablePoints} pts</dd>
                </div>
                <div className="flex justify-between text-[#0C831F]">
                  <dt>Discount ({samplePreview.redeemedPoints} pts)</dt>
                  <dd className="font-mono tabular-nums">-{formatINR(samplePreview.discountInr)}</dd>
                </div>
                <div className="flex justify-between pt-2.5 border-t border-slate-100 font-bold text-slate-900">
                  <dt>Customer pays</dt>
                  <dd className="font-mono tabular-nums">{formatINR(samplePreview.finalPayable)}</dd>
                </div>
                <div className="flex justify-between text-xs text-slate-500 pt-1">
                  <dt>New points earned</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-800">
                    +{samplePreview.pointsToEarn} pts
                  </dd>
                </div>
                {samplePreview.redeemBlockedReason && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-800">
                    {samplePreview.redeemBlockedReason}
                  </div>
                )}
                {samplePreview.earnBlockedReason && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                    {samplePreview.earnBlockedReason}
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                Loyalty rewards are currently paused. Toggle Enabled above to let customers earn and redeem points.
              </p>
            )}
          </div>

          <p className="text-xs text-slate-500 border-t border-slate-100 pt-3 flex items-start gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {sortedAccounts.length > 0 ? (
                <>
                  Top member:{' '}
                  <span className="font-mono text-slate-800">{sortedAccounts[0].customerPhone}</span>{' '}
                  ({sortedAccounts[0].pointsBalance} pts).
                </>
              ) : (
                'Customer points credit and deduct automatically when orders are placed or cancelled.'
              )}
            </span>
          </p>
        </div>
      </div>

      {/* Customer Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Customer Points Ledger</h3>
          <span className="text-[11px] text-slate-500">Auto-updates in real time</span>
        </div>
        {sortedAccounts.length === 0 ? (
          <div className="py-10 px-4 text-center text-sm text-slate-500">
            No customer loyalty accounts yet. Points are credited automatically on every new order.
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {sortedAccounts.map((acc) => (
                <div key={`m-${acc.shopId}-${acc.customerPhone}`} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{acc.customerName}</div>
                    <div className="text-xs font-mono text-slate-500">{acc.customerPhone}</div>
                    <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                      Earned {acc.lifetimeEarned} · Redeemed {acc.lifetimeRedeemed}
                    </div>
                  </div>
                  <div className="text-right font-mono font-bold text-sm text-[#0C831F] tabular-nums shrink-0">
                    {acc.pointsBalance} pts
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-5">Customer</th>
                    <th className="py-2.5 px-5">Phone</th>
                    <th className="py-2.5 px-5 text-right">Earned</th>
                    <th className="py-2.5 px-5 text-right">Redeemed</th>
                    <th className="py-2.5 px-5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedAccounts.map((acc) => (
                    <tr key={`${acc.shopId}-${acc.customerPhone}`}>
                      <td className="py-3 px-5 font-medium text-slate-900">{acc.customerName}</td>
                      <td className="py-3 px-5 font-mono text-xs text-slate-600">{acc.customerPhone}</td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-700">
                        {acc.lifetimeEarned}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-700">
                        {acc.lifetimeRedeemed}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-bold text-[#0C831F]">
                        {acc.pointsBalance} pts
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
