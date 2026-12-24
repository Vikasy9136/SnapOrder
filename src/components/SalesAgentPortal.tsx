import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  LogOut,
  Plus,
  Presentation,
  RefreshCw,
  Store,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import type {
  BusinessType,
  PortalRoute,
  SalesAgent,
  Shop,
  SubscriptionPlan,
  SubscriptionPlanRecord,
} from '../types';
import { authenticateSalesAgent } from '../services/governanceService';
import { getDefaultThemeForBusinessType } from '../data/themes';
import {
  formatFullShopAddress,
  generateTempPassword,
  normalizeIndianMobile,
  normalizePincode,
  validateAdminNewStoreForm,
} from '../utils/adminOnboarding';
import { normalizeSlug } from '../utils/commerce';
import { computeAgentPerformance } from '../utils/governance';
import { SetupGuideTab } from './admin/SetupGuideTab';
import { SnapOrderLogo } from './SnapOrderLogo';

interface SalesAgentPortalProps {
  agents: SalesAgent[];
  shops: Shop[];
  subscriptionPlans: SubscriptionPlanRecord[];
  onSubmitStoreForApproval: (shop: Shop, agent: SalesAgent) => Promise<{ ok: boolean; error?: string }>;
  onResubmitStore: (shop: Shop) => Promise<void>;
  onNavigate: (route: PortalRoute) => void;
}

type PortalTab = 'pitch' | 'submit' | 'leads' | 'guide';

export const SalesAgentPortal: React.FC<SalesAgentPortalProps> = ({
  agents,
  shops,
  subscriptionPlans,
  onSubmitStoreForApproval,
  onResubmitStore,
  onNavigate,
}) => {
  // Active sales session kept strictly in React memory (never plaintext credentials in storage)
  const [activeAgent, setActiveAgent] = useState<SalesAgent | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<PortalTab>('pitch');

  // New store submission form state
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [businessType, setBusinessType] = useState<BusinessType>('restaurant');
  const [plan, setPlan] = useState<SubscriptionPlan>('monthly');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [phoneWhatsApp, setPhoneWhatsApp] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const demoRestaurant = useMemo(
    () => shops.find((s) => s.businessType === 'restaurant' && !s.isBanned && s.approvalStatus !== 'pending_approval'),
    [shops]
  );
  const demoRetail = useMemo(
    () => shops.find((s) => s.businessType === 'retail' && !s.isBanned && s.approvalStatus !== 'pending_approval'),
    [shops]
  );

  const myShops = useMemo(
    () => (activeAgent ? shops.filter((s) => s.onboardedByAgentId === activeAgent.id) : []),
    [shops, activeAgent]
  );

  const perf = useMemo(
    () => (activeAgent ? computeAgentPerformance(activeAgent.id, shops) : null),
    [activeAgent, shops]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await authenticateSalesAgent(loginEmail, loginPassword, agents);
      if (res.error || !res.agent) {
        setLoginError(res.error || 'Unable to sign in.');
        return;
      }
      setActiveAgent(res.agent);
      setLoginPassword('');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSubmitStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAgent) return;
    setSubmitError('');
    setSubmitSuccess('');

    const validation = validateAdminNewStoreForm(
      {
        name,
        slug,
        businessType,
        ownerName: ownerName.trim() || name.trim(),
        ownerEmail,
        phoneWhatsApp,
        streetAddress: street,
        area,
        city,
        pincode,
        upiId,
        tempPassword: generateTempPassword(),
        consentChecked: true,
      },
      shops,
      []
    );
    if (!validation.valid) {
      const firstErr = Object.values(validation.fieldErrors).find(Boolean);
      setSubmitError(firstErr || 'Please complete all required store fields.');
      return;
    }

    const cleanSlug = normalizeSlug(slug || name);
    const cleanPhone = normalizeIndianMobile(phoneWhatsApp);
    const fullAddress = formatFullShopAddress({
      streetAddress: street,
      area,
      city,
      pincode,
    });
    const defaultTheme = getDefaultThemeForBusinessType(businessType);

    const newShop: Shop = {
      id: `shop-${Date.now()}`,
      slug: cleanSlug,
      name: name.trim(),
      tagline:
        businessType === 'restaurant'
          ? 'Fresh dine-in & takeaway ordering'
          : 'Everyday essentials delivered fast',
      businessType,
      themeColor: defaultTheme.primaryColor,
      themeId: defaultTheme.id,
      ownerEmail: ownerEmail.trim().toLowerCase(),
      ownerPhone: cleanPhone,
      phoneWhatsApp: cleanPhone,
      upiId: upiId.trim(),
      address: fullAddress,
      area: area.trim(),
      city: city.trim(),
      pincode: normalizePincode(pincode),
      isOpen: false,
      status: 'paused',
      plan,
      enableTableOrdering: businessType === 'restaurant',
      tableCount: businessType === 'restaurant' ? 8 : 0,
      approvalStatus: 'pending_approval',
      onboardedByAgentId: activeAgent.id,
      isBanned: false,
      banReason: '',
      rejectionReason: '',
      mustChangePassword: true,
      avgRating: 0,
      reviewCount: 0,
      deliverySettings: {
        minOrderAmount: 0,
        freeDeliveryAbove: 500,
        deliveryFeeBelowThreshold: 30,
        homeDeliveryEnabled: true,
        selfPickupEnabled: true,
        dineInEnabled: businessType === 'restaurant',
        estimatedTimeMinutes: 25,
      },
      loyaltySettings: {
        enabled: true,
        pointsPer100: 5,
        pointValueInr: 1,
        minPointsToRedeem: 20,
        maxRedeemPercent: 25,
      },
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      const res = await onSubmitStoreForApproval(newShop, activeAgent);
      if (!res.ok) {
        setSubmitError(res.error || 'Could not submit store for approval.');
        return;
      }
      setSubmitSuccess(
        `"${newShop.name}" submitted! It is pending Super Admin approval before going live.`
      );
      setName('');
      setSlug('');
      setSlugEdited(false);
      setOwnerName('');
      setOwnerEmail('');
      setPhoneWhatsApp('');
      setStreet('');
      setArea('');
      setCity('');
      setPincode('');
      setUpiId('');
      setTab('leads');
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Login Screen ---------------- */
  if (!activeAgent) {
    return (
      <div className="min-h-screen bg-[#FFF5EB] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#FED7AA] shadow-lg p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-2">
            <SnapOrderLogo size="md" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-3 py-1 text-[11px] font-bold text-[#C2410C]">
              <Briefcase className="w-3.5 h-3.5" />
              Sales Agent &amp; Reseller Portal
            </span>
            <h1 className="text-xl font-extrabold text-[#111827] pt-1">
              Sign in to Sales Portal
            </h1>
            <p className="text-xs text-slate-500">
              Demo live stores, pitch pricing plans, and submit new shops for Admin approval.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Agent Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="agent@snaporder.in"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your sales portal password"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00]"
              />
            </div>

            {loginError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {loggingIn ? 'Signing in...' : 'Sign In to /sales'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to SnapOrder Home
          </button>
        </div>
      </div>
    );
  }

  /* ---------------- Authenticated Portal ---------------- */
  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827]">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <SnapOrderLogo size="sm" />
            <div className="min-w-0 hidden sm:block border-l border-slate-200 pl-2.5">
              <div className="text-xs font-extrabold text-[#111827] truncate">
                {activeAgent.name}
              </div>
              <div className="text-[11px] font-mono text-[#FF6B00]">
                {activeAgent.referralCode}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => setActiveAgent(null)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 space-y-5">
        {/* Agent KPI Strip */}
        {perf && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
              <div className="text-[11px] font-bold text-slate-500">Total Submitted</div>
              <div className="text-2xl font-extrabold text-[#111827] tabular-nums">{perf.total}</div>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
              <div className="text-[11px] font-bold text-amber-800">Pending Approval</div>
              <div className="text-2xl font-extrabold text-amber-700 tabular-nums">{perf.pending}</div>
            </div>
            <div className="rounded-2xl bg-[#ECFDF5] border border-emerald-200 p-3.5">
              <div className="text-[11px] font-bold text-[#065F46]">Approved &amp; Live</div>
              <div className="text-2xl font-extrabold text-[#0C831F] tabular-nums">{perf.approved}</div>
            </div>
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5">
              <div className="text-[11px] font-bold text-red-700">Action Needed</div>
              <div className="text-2xl font-extrabold text-red-600 tabular-nums">{perf.rejected}</div>
            </div>
          </div>
        )}

        {/* Portal Nav Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'pitch' as const, label: 'Pitch & Demos', Icon: Presentation },
            { id: 'submit' as const, label: 'Submit New Store', Icon: Plus },
            { id: 'leads' as const, label: `My Stores (${myShops.length})`, Icon: Store },
            { id: 'guide' as const, label: 'Setup & Printer Guide', Icon: BookOpen },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-[#FF6B00] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Tab: Pitch & Demos */}
        {tab === 'pitch' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#FED7AA] bg-white p-5 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#FFF5EB] text-[#FF6B00] flex items-center justify-center">
                  <UtensilsCrossed className="w-5 h-5" />
                </div>
                <h2 className="text-base font-extrabold text-[#111827]">Restaurant / Cafe Live Demo</h2>
                <p className="text-xs text-slate-600">
                  Showcase table-wise QR menus, live Waiter Call, Chef KDS, and thermal KOT auto-printing.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    demoRestaurant
                      ? onNavigate({ view: 'storefront', shopSlug: demoRestaurant.slug, tableNumber: '1' })
                      : onNavigate({ view: 'landing' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2.5 text-xs font-bold cursor-pointer"
                >
                  Open Restaurant Demo <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-white p-5 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#0C831F] flex items-center justify-center">
                  <Store className="w-5 h-5" />
                </div>
                <h2 className="text-base font-extrabold text-[#111827]">Retail Shop Live Demo</h2>
                <p className="text-xs text-slate-600">
                  Showcase Kirana/Bakery catalog, direct UPI payments, nearby marketplace fallback, and WhatsApp alerts.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    demoRetail
                      ? onNavigate({ view: 'storefront', shopSlug: demoRetail.slug })
                      : onNavigate({ view: 'landing' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-2.5 text-xs font-bold cursor-pointer"
                >
                  Open Retail Demo <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Pricing Plans Comparison */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-base font-extrabold text-[#111827]">
                SnapOrder Pricing Plans (Pitch Comparison)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {subscriptionPlans.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-[#F9FAFB]"
                  >
                    <div>
                      <div className="text-sm font-extrabold text-[#111827]">{p.name}</div>
                      <div className="text-2xl font-extrabold text-[#FF6B00] mt-1 tabular-nums">
                        ₹{p.priceInr}
                        <span className="text-xs font-semibold text-slate-500">
                          /{p.billingCycle}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Up to {p.maxProducts} items · {p.maxStaff ?? 1} staff account(s)
                      </div>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {p.features.map((f) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F] shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab: Submit New Store */}
        {tab === 'submit' && (
          <form
            onSubmit={handleSubmitStore}
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-extrabold text-[#111827]">
                Submit New Store for Admin Approval
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Submitted stores stay paused under <span className="font-mono">Pending Approval</span> until verified and activated by Super Admin.
              </p>
            </div>

            {submitSuccess && (
              <div className="rounded-xl bg-[#ECFDF5] border border-emerald-200 px-4 py-3 text-xs font-bold text-[#065F46]">
                {submitSuccess}
              </div>
            )}
            {submitError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-bold text-red-700">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Store Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slugEdited) setSlug(normalizeSlug(e.target.value));
                  }}
                  placeholder="e.g. Spice Garden Cafe"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Store Slug *</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(normalizeSlug(e.target.value));
                  }}
                  placeholder="spice-garden-cafe"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Category *</label>
                <select
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="restaurant">Restaurant / Cafe / Dhaba</option>
                  <option value="retail">Retail Shop / Kirana / Bakery</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Selected Plan *</label>
                <select
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="trial">Free Trial (₹0)</option>
                  <option value="monthly">Monthly Plan</option>
                  <option value="yearly">Yearly Plan</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Owner Name</label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Suresh Patel"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Owner Email *</label>
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@shop.com"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  10-Digit WhatsApp Mobile *
                </label>
                <input
                  type="tel"
                  value={phoneWhatsApp}
                  onChange={(e) => setPhoneWhatsApp(e.target.value)}
                  placeholder="9876543210"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">UPI ID (Optional)</label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="shopname@upi"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Street / Shop No. *
                </label>
                <input
                  type="text"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Shop 12, Main Market Road"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Area *</label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Indiranagar"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">City *</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Pincode *</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="560038"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-6 py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Submitting...' : 'Submit Store for Admin Approval'}
            </button>
          </form>
        )}

        {/* Tab: My Submitted Stores */}
        {tab === 'leads' && (
          <div className="space-y-3">
            {myShops.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
                <Store className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700">No stores submitted yet</p>
                <button
                  type="button"
                  onClick={() => setTab('submit')}
                  className="mt-2 rounded-xl bg-[#FF6B00] text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  Submit Your First Store
                </button>
              </div>
            ) : (
              myShops.map((shop) => {
                const status = shop.approvalStatus || 'approved';
                return (
                  <article
                    key={shop.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-[#111827] truncate">
                          {shop.name}
                        </h3>
                        {status === 'pending_approval' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-bold">
                            <Clock className="w-3 h-3" /> Pending Admin Approval
                          </span>
                        )}
                        {status === 'approved' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] text-[#065F46] px-2.5 py-0.5 text-[11px] font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Approved &amp; Live
                          </span>
                        )}
                        {status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-2.5 py-0.5 text-[11px] font-bold">
                            <XCircle className="w-3 h-3" /> Rejected / Action Needed
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        /{shop.slug} · {shop.ownerEmail} · {shop.phoneWhatsApp}
                      </div>
                      {status === 'rejected' && shop.rejectionReason && (
                        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-xs text-red-800 mt-1">
                          <strong>Admin Note:</strong> {shop.rejectionReason}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => onNavigate({ view: 'storefront', shopSlug: shop.slug })}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0C831F] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          View Live <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                      {status === 'rejected' && (
                        <button
                          type="button"
                          onClick={() => void onResubmitStore(shop)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FF6B00] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Resubmit for Approval
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* Tab: Setup Guide */}
        {tab === 'guide' && <SetupGuideTab shops={myShops} compact />}
      </main>
    </div>
  );
};
