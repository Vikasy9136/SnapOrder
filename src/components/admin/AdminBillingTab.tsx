import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CreditCard,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Power,
  Receipt,
  Search,
  Settings2,
  X,
} from 'lucide-react';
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
import { StoreAvatar } from '../StoreAvatar';

interface AdminBillingTabProps {
  shops: Shop[];
  plans: SubscriptionPlanRecord[];
  payments: SubscriptionPayment[];
  onSavePlan: (plan: SubscriptionPlanRecord) => void;
  onUpdateShop?: (shop: Shop) => void;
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

type SubscriptionStatusFilter = 'all' | 'active' | 'expiring' | 'expired' | 'no_expiry';

const EMPTY_PLAN_FORM: PlanFormState = {
  name: '',
  description: '',
  priceInr: 499,
  billingCycle: 'monthly',
  durationDays: 30,
  maxProducts: 250,
  maxStaff: 5,
  customThemesAllowed: true,
  featuresText:
    'Up to 250 catalog items\nUp to 5 staff logins\nCustom theme overrides\nDirect Shop UPI QR',
  isActive: true,
};

function getSubscriptionHealth(shop: Shop): {
  key: Exclude<SubscriptionStatusFilter, 'all'>;
  label: string;
  badgeClass: string;
  daysLeft: number | null;
} {
  const daysLeft = getRemainingPlanDays(shop.planExpiresAt);
  const expired = isPlanExpired(shop.planExpiresAt);
  if (expired) {
    return {
      key: 'expired',
      label: 'Expired',
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
      daysLeft,
    };
  }
  if (daysLeft === null) {
    return {
      key: 'no_expiry',
      label: shop.status === 'active' ? 'Active' : 'Paused',
      badgeClass:
        shop.status === 'active'
          ? 'bg-slate-100 text-slate-700 border-slate-200'
          : 'bg-amber-50 text-amber-800 border-amber-200',
      daysLeft: null,
    };
  }
  if (daysLeft <= 7) {
    return {
      key: 'expiring',
      label: 'Expiring Soon',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      daysLeft,
    };
  }
  return {
    key: 'active',
    label: 'Active',
    badgeClass: 'bg-emerald-50 text-[#0C831F] border-emerald-200',
    daysLeft,
  };
}

function addDaysFromNowOrExpiry(currentIso: string | undefined, days: number): string {
  const now = Date.now();
  const baseMs = currentIso ? new Date(currentIso).getTime() : NaN;
  const startMs = Number.isFinite(baseMs) && baseMs > now ? baseMs : now;
  const next = new Date(startMs + days * 24 * 60 * 60 * 1000);
  next.setHours(23, 59, 59, 999);
  return next.toISOString();
}

function formatDateShort(iso?: string): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not set';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function toDateInputValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export const AdminBillingTab: React.FC<AdminBillingTabProps> = ({
  shops,
  plans,
  payments,
  onSavePlan,
  onUpdateShop,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<PlanFormState>(EMPTY_PLAN_FORM);
  const [formError, setFormError] = useState('');

  // Store Subscription Status filters & manage modal
  const [subSearch, setSubSearch] = useState('');
  const [subFilter, setSubFilter] = useState<SubscriptionStatusFilter>('all');
  const [managingShopId, setManagingShopId] = useState<string | null>(null);
  const [managePlanId, setManagePlanId] = useState('');
  const [manageExpiryDate, setManageExpiryDate] = useState('');
  const [manageStatus, setManageStatus] = useState<Shop['status']>('active');

  const revenue = useMemo(() => computeSubscriptionRevenueSummary(payments), [payments]);
  const activePlansCount = plans.filter((p) => p.isActive).length;

  const shopById = useMemo(() => {
    const map = new Map<string, Shop>();
    for (const s of shops) map.set(s.id, s);
    return map;
  }, [shops]);

  const managingShop = managingShopId ? shopById.get(managingShopId) || null : null;

  const subCounts = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let expired = 0;
    let noExpiry = 0;
    for (const s of shops) {
      const h = getSubscriptionHealth(s);
      if (h.key === 'expired') expired += 1;
      else if (h.key === 'expiring') expiring += 1;
      else if (h.key === 'no_expiry') noExpiry += 1;
      else active += 1;
    }
    return { all: shops.length, active, expiring, expired, noExpiry };
  }, [shops]);

  const filteredSubShops = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return shops.filter((s) => {
      if (subFilter !== 'all') {
        const health = getSubscriptionHealth(s);
        if (subFilter === 'active' && health.key !== 'active' && health.key !== 'no_expiry') {
          return false;
        }
        if (subFilter !== 'active' && health.key !== subFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q)
      );
    });
  }, [shops, subSearch, subFilter]);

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
      maxStaff:
        plan.maxStaff ??
        (plan.billingCycle === 'trial' ? 1 : plan.name.toLowerCase().includes('pro') ? 20 : 5),
      customThemesAllowed: plan.customThemesAllowed,
      featuresText: plan.features.join('\n'),
      isActive: plan.isActive,
    });
    setFormError('');
    setModalOpen(true);
  };

  const openManageSubscription = (shop: Shop) => {
    const matched = findShopPlan(shop, plans);
    setManagingShopId(shop.id);
    setManagePlanId(matched?.id || shop.planId || '');
    setManageExpiryDate(toDateInputValue(shop.planExpiresAt));
    setManageStatus(shop.status);
  };

  const handleQuickExtend = (shop: Shop, days: number) => {
    if (!onUpdateShop) return;
    onUpdateShop({
      ...shop,
      planExpiresAt: addDaysFromNowOrExpiry(shop.planExpiresAt, days),
      status: 'active',
    });
  };

  const handleSaveSubscription = (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingShop || !onUpdateShop) return;
    const selectedPlan = plans.find((p) => p.id === managePlanId);
    const nextExpiry = manageExpiryDate
      ? new Date(`${manageExpiryDate}T23:59:59.999`).toISOString()
      : undefined;

    onUpdateShop({
      ...managingShop,
      plan: selectedPlan?.billingCycle || managingShop.plan,
      planId: selectedPlan?.id || managePlanId || undefined,
      planExpiresAt: nextExpiry,
      status: manageStatus,
    });
    setManagingShopId(null);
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

  const filterChips: Array<{ id: SubscriptionStatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: subCounts.all },
    { id: 'active', label: 'Active', count: subCounts.active + subCounts.noExpiry },
    { id: 'expiring', label: 'Expiring ≤7d', count: subCounts.expiring },
    { id: 'expired', label: 'Expired', count: subCounts.expired },
    { id: 'no_expiry', label: 'No Expiry', count: subCounts.noExpiry },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Plans &amp; Billing
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Create dynamic SaaS pricing tiers, track store expiry dates, and manage renewals.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreatePlan}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] whitespace-nowrap cursor-pointer"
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
                          {plan.isActive ? 'Active' : 'Disabled'} · {plan.durationDays} days ·{' '}
                          {subscriberCount} stores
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
                        Max staff:{' '}
                        {plan.maxStaff ??
                          (plan.billingCycle === 'trial'
                            ? 1
                            : plan.name.toLowerCase().includes('pro')
                              ? 20
                              : 5)}
                      </div>
                      <div>
                        Custom themes: {plan.customThemesAllowed ? 'Included' : 'Standard only'}
                      </div>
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

      {/* Store Subscription Status (Responsive Cards on Mobile + Full Table on Desktop) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Store Subscription Status</h3>
              <p className="text-xs text-slate-500">
                Current assigned tier, renewal countdown, and quick extend actions
              </p>
            </div>
            <CreditCard className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          </div>

          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Search store name or slug..."
                className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {filterChips.map((chip) => {
                const active = subFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setSubFilter(chip.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {chip.label} <span className="opacity-75 font-mono">({chip.count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredSubShops.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500">
            No stores match this search or subscription filter.
          </div>
        ) : (
          <>
            {/* Mobile Card View (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredSubShops.map((shop) => {
                const plan = findShopPlan(shop, plans);
                const health = getSubscriptionHealth(shop);
                return (
                  <div key={shop.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <StoreAvatar
                          shop={shop}
                          sizeClass="w-10 h-10"
                          roundedClass="rounded-xl"
                          textClass="text-sm"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {shop.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            /{shop.slug}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 whitespace-nowrap ${health.badgeClass}`}
                      >
                        {health.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                          Plan
                        </div>
                        <div className="font-semibold text-slate-900 truncate mt-0.5">
                          {plan ? plan.name : shop.plan.toUpperCase()}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                          Expiry
                        </div>
                        <div className="font-mono text-[11px] text-slate-800 truncate mt-0.5">
                          {formatDateShort(shop.planExpiresAt)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                          Left
                        </div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                          {health.daysLeft === null ? '—' : `${health.daysLeft}d`}
                        </div>
                      </div>
                    </div>

                    {onUpdateShop && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuickExtend(shop, 30)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-[#0C831F] hover:bg-emerald-100 cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          +30 Days
                        </button>
                        <button
                          type="button"
                          onClick={() => openManageSubscription(shop)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {shop.planExpiresAt ? 'Manage' : 'Set Expiry'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Store</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Current Plan</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Expiry Date</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Remaining</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    {onUpdateShop && (
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSubShops.map((shop) => {
                    const plan = findShopPlan(shop, plans);
                    const health = getSubscriptionHealth(shop);
                    return (
                      <tr key={shop.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            <StoreAvatar
                              shop={shop}
                              sizeClass="w-8 h-8"
                              roundedClass="rounded-lg"
                              textClass="text-xs"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {shop.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400 truncate">
                                /{shop.slug}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap font-medium">
                          {plan ? plan.name : shop.plan.toUpperCase()}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateShort(shop.planExpiresAt)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {health.daysLeft === null ? '—' : `${health.daysLeft}d`}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${health.badgeClass}`}
                          >
                            {health.label}
                          </span>
                        </td>
                        {onUpdateShop && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleQuickExtend(shop, 30)}
                                title="Extend expiry by 30 days"
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#0C831F] hover:bg-emerald-100 cursor-pointer"
                              >
                                <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                                +30d
                              </button>
                              <button
                                type="button"
                                onClick={() => openManageSubscription(shop)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Settings2 className="w-3 h-3" aria-hidden="true" />
                                {shop.planExpiresAt ? 'Manage' : 'Set Expiry'}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Invoices Ledger (Responsive Cards on Mobile + Table on Desktop) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Invoices &amp; Razorpay Payments</h3>
            <p className="text-xs text-slate-500">Live and sandbox subscription transactions</p>
          </div>
          <Receipt className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        </div>

        {payments.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500">
            No subscription payments recorded yet.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {payments.map((pay) => {
                const matchedShop = shopById.get(pay.shopId);
                return (
                  <div key={pay.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <StoreAvatar
                          shop={matchedShop}
                          fallbackName={pay.shopName}
                          sizeClass="w-8 h-8"
                          roundedClass="rounded-lg"
                          textClass="text-xs"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {pay.shopName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {pay.planName} · {formatDateShort(pay.createdAt)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {formatINR(pay.amountInr)}
                        </div>
                        <div
                          className={`text-[10px] font-bold capitalize ${
                            pay.status === 'paid'
                              ? 'text-[#0C831F]'
                              : pay.status === 'simulated'
                                ? 'text-indigo-700'
                                : pay.status === 'failed'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                          }`}
                        >
                          {pay.status === 'simulated' ? 'Sandbox Paid' : pay.status}
                        </div>
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-100 rounded-md px-2.5 py-1.5 truncate">
                      ID: {pay.razorpayPaymentId || pay.id}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Store</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Plan</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Payment ID</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {payments.map((pay) => {
                    const matchedShop = shopById.get(pay.shopId);
                    return (
                      <tr key={pay.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateShort(pay.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <StoreAvatar
                              shop={matchedShop}
                              fallbackName={pay.shopName}
                              sizeClass="w-7 h-7"
                              roundedClass="rounded-md"
                              textClass="text-[11px]"
                            />
                            <span className="font-semibold text-slate-900">{pay.shopName}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {pay.planName}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {pay.razorpayPaymentId || pay.id}
                        </td>
                        <td className="py-3 px-4 font-semibold capitalize whitespace-nowrap">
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
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatINR(pay.amountInr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Manage Store Subscription Modal */}
      {managingShop && onUpdateShop && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-sub-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                <StoreAvatar
                  shop={managingShop}
                  sizeClass="w-10 h-10"
                  roundedClass="rounded-xl"
                  textClass="text-sm"
                />
                <div className="min-w-0">
                  <h2 id="manage-sub-title" className="text-base font-bold text-slate-900 truncate">
                    {managingShop.name}
                  </h2>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    /{managingShop.slug}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setManagingShopId(null)}
                aria-label="Close subscription modal"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscription} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="manage-sub-plan"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Assigned Plan
                </label>
                <select
                  id="manage-sub-plan"
                  value={managePlanId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setManagePlanId(nextId);
                    const picked = plans.find((p) => p.id === nextId);
                    if (picked && !manageExpiryDate) {
                      setManageExpiryDate(
                        toDateInputValue(addDaysFromNowOrExpiry(undefined, picked.durationDays))
                      );
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="">Keep current ({managingShop.plan.toUpperCase()})</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatINR(p.priceInr)} / {p.durationDays}d
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="manage-sub-expiry"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Expiry Date
                </label>
                <input
                  id="manage-sub-expiry"
                  type="date"
                  value={manageExpiryDate}
                  onChange={(e) => setManageExpiryDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '+14d Trial', days: 14 },
                    { label: '+30d', days: 30 },
                    { label: '+90d', days: 90 },
                    { label: '+1 Year', days: 365 },
                  ].map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => {
                        const baseIso = manageExpiryDate
                          ? new Date(`${manageExpiryDate}T23:59:59.999`).toISOString()
                          : undefined;
                        setManageExpiryDate(toDateInputValue(addDaysFromNowOrExpiry(baseIso, opt.days)));
                      }}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#FF6B00] hover:text-[#CC5500] cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                  {manageExpiryDate && (
                    <button
                      type="button"
                      onClick={() => setManageExpiryDate('')}
                      className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">Store Status</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setManageStatus('active')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold cursor-pointer ${
                      manageStatus === 'active'
                        ? 'bg-emerald-50 text-[#0C831F] border-emerald-300'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <PlayCircle className="w-4 h-4" aria-hidden="true" />
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setManageStatus('paused')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold cursor-pointer ${
                      manageStatus === 'paused'
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    <PauseCircle className="w-4 h-4" aria-hidden="true" />
                    Paused
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setManagingShopId(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF6B00] px-5 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] cursor-pointer"
                >
                  Save Subscription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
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
                    onChange={(e) =>
                      setForm((p) => ({ ...p, durationDays: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="plan-max-products"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Max Catalog Products
                  </label>
                  <input
                    id="plan-max-products"
                    type="number"
                    min={1}
                    value={form.maxProducts}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, maxProducts: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="plan-max-staff"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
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
                    onChange={(e) =>
                      setForm((p) => ({ ...p, customThemesAllowed: e.target.checked }))
                    }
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
                <label
                  htmlFor="plan-features"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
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
