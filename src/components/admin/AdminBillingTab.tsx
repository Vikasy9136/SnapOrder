import React, { useMemo, useState } from 'react';
import { CreditCard, Pencil, Plus, Power, Receipt, X } from 'lucide-react';
import type {
  BillingCycle,
  Shop,
  SubscriptionPayment,
  SubscriptionPlanRecord,
} from '../../types';
import { formatINR } from '../../utils/commerce';
import {
  computeSubscriptionRevenueSummary,
  findShopPlan,
  formatBillingCycle,
  getRemainingPlanDays,
  isPlanExpired,
} from '../../utils/subscriptions';

interface AdminBillingTabProps {
  shops: Shop[];
  plans: SubscriptionPlanRecord[];
  payments: SubscriptionPayment[];
  onSavePlan: (plan: SubscriptionPlanRecord) => void;
}

interface PlanFormState {
  id?: string;
  name: string;
  description: string;
  priceInr: number;
  billingCycle: BillingCycle;
  durationDays: number;
  maxProducts: number;
  maxStaff: number;
  customThemesAllowed: boolean;
  featuresText: string;
  isActive: boolean;
}

const EMPTY_PLAN_FORM: PlanFormState = {
  name: '',
  description: '',
  priceInr: 499,
  billingCycle: 'monthly',
  durationDays: 30,
  maxProducts: 250,
  maxStaff: 5,
  customThemesAllowed: true,
  featuresText: 'Up to 250 catalog items\nUp to 5 staff logins\nCustom theme overrides\nDirect Shop UPI QR',
  isActive: true,
};

export const AdminBillingTab: React.FC<AdminBillingTabProps> = ({
  shops,
  plans,
  payments,
  onSavePlan,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PlanFormState>(EMPTY_PLAN_FORM);
  const [formError, setFormError] = useState('');

  const revenue = useMemo(() => computeSubscriptionRevenueSummary(payments), [payments]);
  const activePlansCount = plans.filter((p) => p.isActive).length;

  const openCreatePlan = () => {
    setForm(EMPTY_PLAN_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditPlan = (plan: SubscriptionPlanRecord) => {
    setForm({
      id: plan.id,
      name: plan.name,
      description: plan.description,
      priceInr: plan.priceInr,
      billingCycle: plan.billingCycle,
      durationDays: plan.durationDays,
      maxProducts: plan.maxProducts,
      maxStaff: plan.maxStaff ?? (plan.billingCycle === 'trial' ? 1 : plan.name.toLowerCase().includes('pro') ? 20 : 5),
      customThemesAllowed: plan.customThemesAllowed,
      featuresText: plan.features.join('\n'),
      isActive: plan.isActive,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Plan name is required.');
      return;
    }
    if (form.priceInr < 0 || !Number.isFinite(form.priceInr)) {
      setFormError('Enter a valid price in INR (0 or greater).');
      return;
    }
    if (form.durationDays < 1) {
      setFormError('Duration must be at least 1 day.');
      return;
    }

    const existing = form.id ? plans.find((p) => p.id === form.id) : undefined;
    const features = form.featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const record: SubscriptionPlanRecord = {
      id: form.id || `plan-${Date.now()}`,
      name: form.name.trim(),
      description: form.description.trim(),
      priceInr: Math.round(form.priceInr),
      billingCycle: form.billingCycle,
      durationDays: Math.floor(form.durationDays),
      maxProducts: Math.max(1, Math.floor(form.maxProducts || 50)),
      maxStaff: Math.max(1, Math.floor(form.maxStaff || 1)),
      customThemesAllowed: form.customThemesAllowed,
      features,
      isActive: form.isActive,
      sortOrder: existing ? existing.sortOrder : plans.length,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    onSavePlan(record);
    setModalOpen(false);
  };

  const togglePlanActive = (plan: SubscriptionPlanRecord) => {
    onSavePlan({ ...plan, isActive: !plan.isActive });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Plans &amp; Billing
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Create dynamic SaaS pricing tiers, track store expiry dates, and review subscription invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreatePlan}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          New Plan
        </button>
      </div>

      {/* Billing Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500">Collected Billing</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatINR(revenue.totalCollected)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {revenue.liveCount} live · {revenue.simulatedCount} sandbox
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500">Dynamic Plans</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#0C831F]">
            {activePlansCount}{' '}
            <span className="text-sm font-medium text-slate-400">/ {plans.length}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Visible to store owners</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold text-slate-500">Invoices Recorded</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {payments.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {revenue.pendingCount} pending verification
          </div>
        </div>
      </div>

      {/* Dynamic Plans Grid */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Subscription Plans</h3>
        {plans.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            No subscription plans configured yet. Click New Plan to create your first tier.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const subscriberCount = shops.filter(
                (s) => s.planId === plan.id || (!s.planId && s.plan === plan.billingCycle)
              ).length;
              return (
                <article
                  key={plan.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                    plan.isActive ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-75'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-base font-bold text-slate-900">{plan.name}</h4>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {plan.isActive ? 'Active' : 'Disabled'} · {plan.durationDays} days · {subscriberCount} stores
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                          {formatINR(plan.priceInr)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatBillingCycle(plan.billingCycle)}
                        </div>
                      </div>
                    </div>

                    {plan.description && (
                      <p className="text-xs text-slate-600 leading-relaxed">{plan.description}</p>
                    )}

                    <div className="pt-2 border-t border-slate-100 text-xs text-slate-700 space-y-1">
                      <div className="tabular-nums">Max products: {plan.maxProducts}</div>
                      <div className="tabular-nums">
                        Max staff: {plan.maxStaff ?? (plan.billingCycle === 'trial' ? 1 : plan.name.toLowerCase().includes('pro') ? 20 : 5)}
                      </div>
                      <div>Custom themes: {plan.customThemesAllowed ? 'Included' : 'Standard only'}</div>
                      {plan.features.length > 0 && (
                        <ul className="pt-1 space-y-1 text-slate-600">
                          {plan.features.map((f, idx) => (
                            <li key={`${plan.id}-f-${idx}`} className="truncate">
                              · {f}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEditPlan(plan)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      Edit Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePlanActive(plan)}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        plan.isActive
                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      {plan.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Store Subscription Expiry Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Store Subscription Status</h3>
            <p className="text-xs text-slate-500">Current assigned tier and renewal countdown per tenant</p>
          </div>
          <CreditCard className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Store</th>
                <th className="py-2.5 px-4">Current Plan</th>
                <th className="py-2.5 px-4">Expiry Date</th>
                <th className="py-2.5 px-4 text-right">Remaining</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {shops.map((shop) => {
                const plan = findShopPlan(shop, plans);
                const daysLeft = getRemainingPlanDays(shop.planExpiresAt);
                const expired = isPlanExpired(shop.planExpiresAt);
                return (
                  <tr key={shop.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {shop.name}{' '}
                      <span className="font-mono font-normal text-slate-400">/{shop.slug}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {plan ? plan.name : shop.plan.toUpperCase()}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {shop.planExpiresAt
                        ? new Date(shop.planExpiresAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Not set'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {daysLeft === null ? '—' : `${daysLeft}d`}
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      <span className={expired ? 'text-red-700' : daysLeft !== null && daysLeft <= 7 ? 'text-amber-700' : 'text-[#0C831F]'}>
                        {expired ? 'Expired' : daysLeft !== null && daysLeft <= 7 ? 'Expiring Soon' : 'Active'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Invoices Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Invoices &amp; Razorpay Payments</h3>
            <p className="text-xs text-slate-500">Live and sandbox subscription transactions</p>
          </div>
          <Receipt className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Store</th>
                <th className="py-2.5 px-4">Plan</th>
                <th className="py-2.5 px-4">Payment ID</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No subscription payments recorded yet.
                  </td>
                </tr>
              ) : (
                payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {new Date(pay.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{pay.shopName}</td>
                    <td className="py-3 px-4 text-slate-700">{pay.planName}</td>
                    <td className="py-3 px-4 font-mono text-slate-500">
                      {pay.razorpayPaymentId || pay.id}
                    </td>
                    <td className="py-3 px-4 font-semibold capitalize">
                      <span
                        className={
                          pay.status === 'paid'
                            ? 'text-[#0C831F]'
                            : pay.status === 'simulated'
                              ? 'text-indigo-700'
                              : pay.status === 'failed'
                                ? 'text-red-700'
                                : 'text-amber-700'
                        }
                      >
                        {pay.status === 'simulated' ? 'Sandbox Paid' : pay.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatINR(pay.amountInr)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create / Edit Plan Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 id="plan-modal-title" className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close plan modal"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="plan-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Plan Name *
                </label>
                <input
                  id="plan-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Growth Yearly"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div>
                <label htmlFor="plan-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <input
                  id="plan-desc"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Short pitch shown on store subscription page"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="plan-price" className="block text-xs font-semibold text-slate-700 mb-1">
                    Price (INR)
                  </label>
                  <input
                    id="plan-price"
                    type="number"
                    min={0}
                    value={form.priceInr}
                    onChange={(e) => setForm((p) => ({ ...p, priceInr: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label htmlFor="plan-cycle" className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Cycle
                  </label>
                  <select
                    id="plan-cycle"
                    value={form.billingCycle}
                    onChange={(e) => {
                      const next = e.target.value as BillingCycle;
                      setForm((p) => ({
                        ...p,
                        billingCycle: next,
                        durationDays: next === 'yearly' ? 365 : next === 'trial' ? 14 : 30,
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="trial">Trial</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="plan-days" className="block text-xs font-semibold text-slate-700 mb-1">
                    Duration (days)
                  </label>
                  <input
                    id="plan-days"
                    type="number"
                    min={1}
                    value={form.durationDays}
                    onChange={(e) => setForm((p) => ({ ...p, durationDays: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-max-products" className="block text-xs font-semibold text-slate-700 mb-1">
                    Max Catalog Products
                  </label>
                  <input
                    id="plan-max-products"
                    type="number"
                    min={1}
                    value={form.maxProducts}
                    onChange={(e) => setForm((p) => ({ ...p, maxProducts: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label htmlFor="plan-max-staff" className="block text-xs font-semibold text-slate-700 mb-1">
                    Max Staff Members
                  </label>
                  <input
                    id="plan-max-staff"
                    type="number"
                    min={1}
                    value={form.maxStaff}
                    onChange={(e) => setForm((p) => ({ ...p, maxStaff: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.customThemesAllowed}
                      onChange={(e) => setForm((p) => ({ ...p, customThemesAllowed: e.target.checked }))}
                      className="rounded border-slate-300 text-[#0C831F] focus:ring-[#FF6B00]"
                    />
                    Allow custom theme overrides
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                      className="rounded border-slate-300 text-[#0C831F] focus:ring-[#FF6B00]"
                    />
                    Active and selectable by owners
                  </label>
              </div>

              <div>
                <label htmlFor="plan-features" className="block text-xs font-semibold text-slate-700 mb-1">
                  Features (one per line)
                </label>
                <textarea
                  id="plan-features"
                  rows={4}
                  value={form.featuresText}
                  onChange={(e) => setForm((p) => ({ ...p, featuresText: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF6B00] px-5 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
                >
                  {form.id ? 'Save Plan' : 'Create Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
