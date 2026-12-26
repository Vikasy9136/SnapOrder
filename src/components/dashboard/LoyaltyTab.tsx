import React, { useState } from 'react';
import { Check, Gift } from 'lucide-react';
import type { LoyaltyAccount, LoyaltySettings, Shop } from '../../types';
import { calculateLoyalty, formatINR } from '../../utils/commerce';

interface LoyaltyTabProps {
  shop: Shop;
  loyaltyAccounts: LoyaltyAccount[];
  onSaveLoyalty: (settings: LoyaltySettings) => void;
}

export const LoyaltyTab: React.FC<LoyaltyTabProps> = ({
  shop,
  loyaltyAccounts,
  onSaveLoyalty,
}) => {
  const [form, setForm] = useState<LoyaltySettings>(shop.loyaltySettings);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveLoyalty({
      enabled: form.enabled,
      pointsPer100: Math.max(0, Number(form.pointsPer100) || 0),
      pointValueInr: Math.max(0.25, Number(form.pointValueInr) || 1),
      minPointsToRedeem: Math.max(0, Math.floor(Number(form.minPointsToRedeem) || 0)),
      maxRedeemPercent: Math.min(100, Math.max(5, Math.floor(Number(form.maxRedeemPercent) || 20))),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const samplePreview = calculateLoyalty(500, 0, 120, 50, form);

  const totalOutstanding = loyaltyAccounts.reduce((s, a) => s + a.pointsBalance, 0);
  const totalRedeemed = loyaltyAccounts.reduce((s, a) => s + a.lifetimeRedeemed, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Customer Loyalty Program</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Reward repeat shoppers with points per order. Customers look up their balance by phone number and redeem right at checkout.
        </p>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Enrolled Customers</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {loyaltyAccounts.length}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Outstanding Points</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {totalOutstanding} pts
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Worth {formatINR(totalOutstanding * shop.loyaltySettings.pointValueInr)}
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
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">Points &amp; Redemption Rules</h3>
              <p className="text-xs text-slate-500 mt-0.5">Changes apply immediately to checkout</p>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="loyalty-earn" className="block text-xs font-semibold text-slate-700 mb-1">
                Points Earned per ₹100 Spent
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
                Minimum Points to Redeem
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
              <label htmlFor="loyalty-cap" className="block text-xs font-semibold text-slate-700 mb-1">
                Max Bill Discount via Points (%)
              </label>
              <input
                id="loyalty-cap"
                type="number"
                min={5}
                max={100}
                value={form.maxRedeemPercent}
                onChange={(e) => setForm((prev) => ({ ...prev, maxRedeemPercent: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF6B00]"
              />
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

        {/* Live Checkout Preview */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-slate-900">
              <Gift className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
              <h3 className="text-base font-bold">Checkout Example (₹500 Cart)</h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Simulating a customer with 120 pts redeeming 50 pts.
            </p>
            {form.enabled ? (
              <dl className="mt-5 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Order subtotal</dt>
                  <dd className="font-mono tabular-nums text-slate-900">₹500</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Max redeemable on ₹500</dt>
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
                  <dt>New points earned on this order</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-800">
                    +{samplePreview.pointsToEarn} pts
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-5 text-sm text-slate-500">
                Loyalty rewards are currently paused. Toggle Enabled above to let customers earn and redeem points.
              </p>
            )}
          </div>
          <p className="mt-6 text-xs text-slate-500 border-t border-slate-100 pt-3">
            {loyaltyAccounts.length > 0 ? (
              <>
                Top enrolled member:{' '}
                <span className="font-mono text-slate-800">{loyaltyAccounts[0].customerPhone}</span>{' '}
                ({loyaltyAccounts[0].pointsBalance} pts).
              </>
            ) : (
              'Once customers place an order, their phone number and points balance appear automatically in the ledger below.'
            )}
          </p>
        </div>
      </div>

      {/* Customer Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Customer Points Ledger</h3>
        </div>
        {loyaltyAccounts.length === 0 ? (
          <div className="py-10 px-4 text-center text-sm text-slate-500">
            No customer loyalty accounts yet. Points are credited automatically on every new order.
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {loyaltyAccounts.map((acc) => (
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
                  {loyaltyAccounts.map((acc) => (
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
