import React, { useEffect, useMemo, useState } from 'react';
import { buildDisplayStoreUrl } from '../utils/url';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Fingerprint,
  Keyboard,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Presentation,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Store,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BusinessType,
  PortalRoute,
  QrCodeRecord,
  SalesAgent,
  Shop,
  SubscriptionPlan,
  SubscriptionPlanRecord,
  TableQrRecord,
} from '../types';
import {
  authenticateSalesAgent,
  restoreSalesAgentSession,
  signOutSalesAgent,
} from '../services/governanceService';
import { activatePreprintedQr, resolveQrCode, type ResolveQrResult } from '../services/qrCodeService';
import { extractQrCodeFromScan, normalizeQrCode } from '../utils/qrInventory';
import { QrScannerModal } from './QrScannerModal';
import { GpsLocationDetector } from './GpsLocationDetector';
import { SellerStoreDetailsModal } from './SellerStoreDetailsModal';
import { PasskeySecurityCard } from './PasskeySecurityCard';
import { isPasskeySupported, promptPasskeyQuickSignIn } from '../utils/passkey';
import { getDefaultThemeForBusinessType } from '../data/themes';
import {
  formatFullShopAddress,
  generateTempPassword,
  normalizeIndianMobile,
  normalizePincode,
  validateAdminNewStoreForm,
} from '../utils/adminOnboarding';
import { SlugAvailabilityInput } from './SlugAvailabilityInput';
import { getShopInitials, sanitizeSlugTyping, type SlugAvailabilityStatus } from '../utils/slugCheck';
import { resolveStrictStoreMedia } from '../utils/storeMedia';
import { computeAgentPerformance, getVisibleStoresForAgent } from '../utils/governance';
import { SetupGuideTab } from './admin/SetupGuideTab';
import { SnapOrderLogo } from './SnapOrderLogo';
import { ImageUploadCameraField } from './ImageUploadCameraField';
import { RealtimeLiveBadge } from './RealtimeLiveBadge';
import type { RealtimeStatus } from '../utils/realtime';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE } from '../utils/platformSettings';
import { AppearanceControls } from './AppearanceControls';

interface SalesAgentPortalProps {
  agents: SalesAgent[];
  shops: Shop[];
  qrCodes?: QrCodeRecord[];
  onQrCodesChange?: (next: QrCodeRecord[]) => void;
  tableQrCodes?: TableQrRecord[];
  tableQrMigrationMissing?: boolean;
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
  subscriptionPlans: SubscriptionPlanRecord[];
  onSubmitStoreForApproval: (shop: Shop, agent: SalesAgent) => Promise<{ ok: boolean; error?: string }>;
  onResubmitStore: (shop: Shop) => Promise<void>;
  onUpdateShop?: (shop: Shop) => void;
  onNavigate: (route: PortalRoute) => void;
  realtimeStatus?: RealtimeStatus;
}

type PortalTab = 'pitch' | 'submit' | 'leads' | 'guide' | 'security';

export const SalesAgentPortal: React.FC<SalesAgentPortalProps> = ({
  agents,
  shops,
  qrCodes = [],
  onQrCodesChange,
  tableQrCodes = [],
  tableQrMigrationMissing = false,
  onTableQrCodesChange,
  subscriptionPlans,
  onSubmitStoreForApproval,
  onResubmitStore,
  onUpdateShop,
  onNavigate,
  realtimeStatus = 'live',
}) => {
  const { t } = useAppPreferences();
  const { settings: brandSettings } = usePlatformSettings();
  // Active sales session kept strictly in React memory (never plaintext credentials in storage)
  const [activeAgent, setActiveAgent] = useState<SalesAgent | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);

  useEffect(() => {
    setPasskeySupported(isPasskeySupported());
  }, []);

  // Restore an existing authenticated reseller session after reload
  useEffect(() => {
    let cancelled = false;
    void restoreSalesAgentSession().then((restored) => {
      if (!cancelled && restored) {
        setActiveAgent(restored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [tab, setTab] = useState<PortalTab>('pitch');

  // New store submission form state
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugStatus, setSlugStatus] = useState<SlugAvailabilityStatus>('invalid');
  const [businessType, setBusinessType] = useState<BusinessType>('restaurant');
  const [plan, setPlan] = useState<SubscriptionPlan>('monthly');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [phoneWhatsApp, setPhoneWhatsApp] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [latitude, setLatitude] = useState<number | undefined>(undefined);
  const [longitude, setLongitude] = useState<number | undefined>(undefined);
  const [detailShopId, setDetailShopId] = useState<string | null>(null);
  const [upiId, setUpiId] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [onboardingQrCode, setOnboardingQrCode] = useState('');
  const [onboardingQrTable, setOnboardingQrTable] = useState('');
  const [onboardingManualOpen, setOnboardingManualOpen] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // One-time QR activation modal state
  const [qrModalShop, setQrModalShop] = useState<Shop | null>(null);
  const [qrInputCode, setQrInputCode] = useState('');
  const [qrManualOpen, setQrManualOpen] = useState(false);
  const [qrInputTable, setQrInputTable] = useState('');
  const [qrModalError, setQrModalError] = useState('');
  const [qrModalLocked, setQrModalLocked] = useState(false);
  const [qrValidating, setQrValidating] = useState(false);
  const [qrResolved, setQrResolved] = useState<ResolveQrResult | null>(null);
  const [activatingQr, setActivatingQr] = useState(false);
  const [scannerTarget, setScannerTarget] = useState<'modal' | 'onboarding' | null>(null);

  // Live DB validation for scanned/entered QR in Reseller activation modal
  useEffect(() => {
    if (!qrModalShop) {
      setQrResolved(null);
      setQrValidating(false);
      return;
    }
    const clean = extractQrCodeFromScan(qrInputCode) || normalizeQrCode(qrInputCode);
    if (!clean || clean.length < 3) {
      setQrResolved(null);
      setQrValidating(false);
      return;
    }
    let cancelled = false;
    setQrValidating(true);
    const timer = window.setTimeout(() => {
      void resolveQrCode(clean, shops)
        .then((res) => {
          if (!cancelled) setQrResolved(res);
        })
        .catch(() => {
          if (!cancelled) setQrResolved(null);
        })
        .finally(() => {
          if (!cancelled) setQrValidating(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [qrModalShop, qrInputCode, shops]);

  const demoRestaurant = useMemo(
    () => shops.find((s) => s.businessType === 'restaurant' && !s.isBanned && s.approvalStatus !== 'pending_approval'),
    [shops]
  );
  const demoRetail = useMemo(
    () => shops.find((s) => s.businessType === 'retail' && !s.isBanned && s.approvalStatus !== 'pending_approval'),
    [shops]
  );

  const { stores: myShops, isSoleActivePartner } = useMemo(
    () =>
      activeAgent
        ? getVisibleStoresForAgent(activeAgent, shops, agents)
        : { stores: [], isSoleActivePartner: false },
    [shops, activeAgent, agents]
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

    if (slugStatus !== 'available') {
      setSubmitError(
        slugStatus === 'checking'
          ? 'Please wait while we check slug availability.'
          : 'Please choose an available Store URL Slug before submitting.'
      );
      return;
    }

    const cleanSlug = sanitizeSlugTyping(slug || name).replace(/-+$/, '');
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
      logoUrl: logoUrl.trim() || undefined,
      bannerUrl: bannerUrl.trim() || undefined,
      heroImageUrl: bannerUrl.trim() || undefined,
      themeConfig: {
        primaryColor: defaultTheme.primaryColor,
        accentColor: defaultTheme.accentColor,
        cardStyle: defaultTheme.cardStyle,
        logoUrl: logoUrl.trim() || undefined,
        bannerUrl: bannerUrl.trim() || undefined,
      },
      ownerEmail: ownerEmail.trim().toLowerCase(),
      ownerPhone: cleanPhone,
      phoneWhatsApp: cleanPhone,
      upiId: upiId.trim(),
      address: fullAddress,
      area: area.trim(),
      city: city.trim(),
      pincode: normalizePincode(pincode),
      latitude,
      longitude,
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
      let qrMsg = '';
      if (onboardingQrCode.trim()) {
        const qrRes = await activatePreprintedQr({
          rawCode: onboardingQrCode,
          storeId: newShop.id,
          tableNumber: onboardingQrTable.trim() || null,
          role: 'reseller',
          actorAgentId: activeAgent.id,
          shops: [newShop, ...shops],
        });
        if (qrRes.ok && qrRes.qr) {
          if (onQrCodesChange) {
            const exists = qrCodes.some((q) => q.id === qrRes.qr!.id || q.code === qrRes.qr!.code);
            onQrCodesChange(
              exists
                ? qrCodes.map((q) => (q.id === qrRes.qr!.id || q.code === qrRes.qr!.code ? qrRes.qr! : q))
                : [qrRes.qr!, ...qrCodes]
            );
          }
          qrMsg = ` Pre-printed QR ${qrRes.qr.code} is now Active & Locked!`;
        } else {
          qrMsg = ` (Note: QR activation skipped — ${qrRes.error || 'please activate from My Stores.'})`;
        }
      }

      setSubmitSuccess(
        `"${newShop.name}" submitted! It is pending Super Admin approval before going live.${qrMsg}`
      );
      setName('');
      setSlug('');
      setSlugEdited(false);
      setSlugStatus('invalid');
      setOwnerName('');
      setOwnerEmail('');
      setPhoneWhatsApp('');
      setStreet('');
      setArea('');
      setCity('');
      setPincode('');
      setLatitude(undefined);
      setLongitude(undefined);
      setUpiId('');
      setLogoUrl('');
      setBannerUrl('');
      setOnboardingQrCode('');
      setOnboardingQrTable('');
      setTab('leads');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateQrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrModalShop || !activeAgent) return;
    setQrModalError('');
    setQrModalLocked(false);

    if (!qrInputCode.trim()) {
      setQrModalError('Please enter or scan a valid pre-printed QR code (e.g. aB7k9mQ2).');
      return;
    }

    setActivatingQr(true);
    try {
      const res = await activatePreprintedQr({
        rawCode: qrInputCode,
        storeId: qrModalShop.id,
        tableNumber: qrInputTable.trim() || null,
        role: 'reseller',
        actorAgentId: activeAgent.id,
        shops,
      });
      if (!res.ok || !res.qr) {
        setQrModalLocked(Boolean(res.locked));
        setQrModalError(res.error || 'Could not activate QR code.');
        return;
      }
      if (onQrCodesChange) {
        const exists = qrCodes.some((q) => q.id === res.qr!.id || q.code === res.qr!.code);
        onQrCodesChange(
          exists
            ? qrCodes.map((q) => (q.id === res.qr!.id || q.code === res.qr!.code ? res.qr! : q))
            : [res.qr!, ...qrCodes]
        );
      }
      setQrModalShop(null);
      setQrInputCode('');
      setQrInputTable('');
      setSubmitSuccess(`QR ${res.qr.code} activated & locked to ${qrModalShop.name}.`);
    } finally {
      setActivatingQr(false);
    }
  };

  /* ---------------- Login Screen ---------------- */
  if (!activeAgent) {
    return (
      <div className="min-h-screen bg-[#FFF5EB] flex flex-col items-center justify-center p-4 relative">
        <div className="fixed top-4 right-4 z-40">
          <AppearanceControls compact />
        </div>
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#FED7AA] shadow-lg p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <SnapOrderLogo variant="full" size="md" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 text-[11px] font-bold text-[#065F46]">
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
                placeholder="duklo.app+partner@gmail.com"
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

            {passkeySupported && (
              <button
                type="button"
                disabled={passkeyBusy}
                onClick={async () => {
                  setLoginError('');
                  setPasskeyBusy(true);
                  const res = await promptPasskeyQuickSignIn(loginEmail);
                  setPasskeyBusy(false);
                  if (res.verifiedEmail) setLoginEmail(res.verifiedEmail);
                  if (!res.ok) setLoginError(res.message);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-2.5 text-xs font-bold text-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <Fingerprint className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                {passkeyBusy ? 'Checking Passkey...' : 'Sign in with Passkey'}
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Duklo Home
          </button>

          <p className="text-[11px] text-center text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
            Want to become a Duklo Sales Partner? Email{' '}
            <a
              href="mailto:duklo.app+partner@gmail.com"
              className="font-semibold text-[#0C831F] hover:underline"
            >
              duklo.app+partner@gmail.com
            </a>
          </p>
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
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact />
            <RealtimeLiveBadge status={realtimeStatus} />
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('nav.home')}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveAgent(null);
                setLoginPassword('');
                setLoginError('');
                void signOutSalesAgent();
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('nav.signOut')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 space-y-5">
        {/* Agent KPI Strip */}
        {perf && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
              <div className="text-[11px] font-bold text-slate-500">{t('sales.totalSubmitted')}</div>
              <div className="text-2xl font-extrabold text-[#111827] tabular-nums">{perf.total}</div>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
              <div className="text-[11px] font-bold text-amber-800">{t('sales.pendingApproval')}</div>
              <div className="text-2xl font-extrabold text-amber-700 tabular-nums">{perf.pending}</div>
            </div>
            <div className="rounded-2xl bg-[#ECFDF5] border border-emerald-200 p-3.5">
              <div className="text-[11px] font-bold text-[#065F46]">{t('sales.approvedLive')}</div>
              <div className="text-2xl font-extrabold text-[#0C831F] tabular-nums">{perf.approved}</div>
            </div>
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5">
              <div className="text-[11px] font-bold text-red-700">{t('sales.actionNeeded')}</div>
              <div className="text-2xl font-extrabold text-red-600 tabular-nums">{perf.rejected}</div>
            </div>
          </div>
        )}

        {/* Portal Nav Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'pitch' as const, label: t('sales.pitch'), Icon: Presentation },
            { id: 'submit' as const, label: t('sales.submitStore'), Icon: Plus },
            {
              id: 'leads' as const,
              label: isSoleActivePartner ? `All Stores (${myShops.length})` : `My Stores (${myShops.length})`,
              Icon: Store,
            },
            { id: 'guide' as const, label: 'Setup & Printer Guide', Icon: BookOpen },
            { id: 'security' as const, label: 'Security', Icon: ShieldCheck },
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
                Duklo Pricing Plans (Pitch Comparison)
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
                    if (!slugEdited) setSlug(sanitizeSlugTyping(e.target.value));
                  }}
                  placeholder="e.g. Spice Garden Cafe"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <SlugAvailabilityInput
                  id="agent-store-slug"
                  label="Store URL Slug *"
                  value={slug}
                  storeName={name}
                  city={city}
                  onChange={(nextSlug) => {
                    setSlugEdited(true);
                    setSlug(nextSlug);
                  }}
                  localShops={shops}
                  onStatusChange={setSlugStatus}
                  placeholder="spice-garden-cafe"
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
                <GpsLocationDetector
                  latitude={latitude}
                  longitude={longitude}
                  onDetected={(res) => {
                    if (typeof res.latitude === 'number') setLatitude(res.latitude);
                    if (typeof res.longitude === 'number') setLongitude(res.longitude);
                    if (res.fullAddress) setStreet(res.fullAddress);
                    if (res.area) setArea(res.area);
                    if (res.city) setCity(res.city);
                    if (res.pincode) setPincode(res.pincode);
                  }}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Full Address / Street &amp; Landmark *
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

              <div className="sm:col-span-2 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Store Logo &amp; Banner <span className="font-normal text-slate-500">(Optional)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Click a live photo of the shopfront or upload their logo/banner right from the field.
                  </p>
                </div>
                <ImageUploadCameraField
                  inputId="agent-logo-url"
                  label="Store Logo"
                  helperText="Square logo (400×400 px recommended, PNG/JPG/WebP, max 2 MB)"
                  value={logoUrl}
                  onChange={setLogoUrl}
                  folder="logos"
                  ownerSlug={slug || name || 'new-store'}
                  shape="square"
                  maxBytes={2 * 1024 * 1024}
                  compact
                />
                <ImageUploadCameraField
                  inputId="agent-banner-url"
                  label="Store Banner / Shopfront Photo"
                  helperText="Wide banner (1200×400 px recommended, PNG/JPG/WebP, max 5 MB)"
                  value={bannerUrl}
                  onChange={setBannerUrl}
                  folder="banners"
                  ownerSlug={slug || name || 'new-store'}
                  shape="banner"
                  maxBytes={5 * 1024 * 1024}
                  compact
                />
              </div>

              {/* Optional Pre-Printed QR Standee during Onboarding (Camera Scan primary) */}
              <div className="sm:col-span-2 rounded-xl border border-[#FED7AA] bg-[#FFF5EB]/60 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C2410C]">
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    Link Pre-Printed QR Standee (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() => setOnboardingManualOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <Keyboard className="w-3 h-3" aria-hidden="true" />
                    {onboardingManualOpen ? 'Hide manual entry' : 'Enter code manually'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setScannerTarget('onboarding')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 text-xs font-bold cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                  {onboardingQrCode ? `Scanned: ${onboardingQrCode} (Scan Different)` : 'Scan QR Code'}
                </button>

                <div className={`grid grid-cols-1 ${onboardingManualOpen ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                  {onboardingManualOpen && (
                    <input
                      type="text"
                      value={onboardingQrCode}
                      onChange={(e) => setOnboardingQrCode(normalizeQrCode(e.target.value))}
                      placeholder="Desktop fallback: e.g. aB7k9mQ2"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  )}
                  <input
                    type="text"
                    value={onboardingQrTable}
                    onChange={(e) => setOnboardingQrTable(e.target.value)}
                    placeholder="Optional Table Number (e.g. Table 1)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  One-time activation only: once linked, only Super Admin can change or unlink this QR.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || slugStatus !== 'available'}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-6 py-3 text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Submitting...' : 'Submit Store for Admin Approval'}
            </button>
          </form>
        )}

        {/* Tab: My / All Visible Stores */}
        {tab === 'leads' && (
          <div className="space-y-3">
            {isSoleActivePartner && (
              <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] px-4 py-2.5 text-xs text-[#065F46] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
                <span>
                  <strong>All Stores (Sole Active Partner):</strong> Showing every store in Duklo (including Admin-added stores) so you can support and activate QRs seamlessly.
                </span>
              </div>
            )}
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
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {myShops.map((shop) => {
                  const status = shop.approvalStatus || 'approved';
                  const isLiveActive = status === 'approved' && shop.status === 'active' && !shop.isBanned;
                  const linkedQrs = qrCodes.filter(
                    (q) => q.storeId === shop.id && q.status === 'active'
                  );
                  const strictMedia = resolveStrictStoreMedia(shop);
                  const safeLogo = strictMedia.logoUrl;
                  const safeBanner = strictMedia.bannerUrl;
                  const cityLabel = shop.city?.trim() || '';
                  const primaryQr = linkedQrs[0];

                  return (
                    <article
                      key={shop.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetailShopId(shop.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailShopId(shop.id);
                        }
                      }}
                      className="group rounded-2xl border border-slate-200 hover:border-[#FF6B00] hover:shadow-md transition-all bg-white overflow-hidden flex flex-col cursor-pointer text-left"
                    >
                      {/* Wide top banner cover strip (strictly bannerUrl only) */}
                      <div
                        className={`relative z-0 w-full rounded-t-xl overflow-hidden shrink-0 ${
                          safeBanner
                            ? 'h-28 sm:h-32 bg-slate-100'
                            : 'h-12 bg-gradient-to-r from-slate-50 via-orange-50/40 to-slate-50 border-b border-slate-100'
                        }`}
                      >
                        {safeBanner && (
                          <>
                            <img
                              src={safeBanner}
                              alt={`${shop.name} banner`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                            />
                            <div
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/20 to-transparent"
                              aria-hidden="true"
                            />
                          </>
                        )}
                        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
                          {status === 'pending_approval' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/95 text-amber-900 border border-amber-200 px-2 py-0.5 text-[10px] font-bold shadow-xs">
                              <Clock className="w-2.5 h-2.5" aria-hidden="true" /> Pending
                            </span>
                          )}
                          {status === 'approved' && isLiveActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5]/95 text-[#065F46] border border-emerald-200 px-2 py-0.5 text-[10px] font-bold shadow-xs">
                              <CheckCircle2 className="w-2.5 h-2.5 text-[#0C831F]" aria-hidden="true" /> Active
                            </span>
                          )}
                          {status === 'approved' && !isLiveActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100/95 text-slate-700 border border-slate-200 px-2 py-0.5 text-[10px] font-bold shadow-xs">
                              Inactive
                            </span>
                          )}
                          {status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100/95 text-red-700 border border-red-200 px-2 py-0.5 text-[10px] font-bold shadow-xs">
                              <XCircle className="w-2.5 h-2.5" aria-hidden="true" /> Rejected
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="relative z-10 p-4 pt-0 flex-1 flex flex-col">
                        {/* Store Logo Avatar overlapping cover cleanly above banner stacking layer */}
                        <div
                          className={`relative z-10 flex items-end justify-between gap-2 mb-2.5 ${
                            safeBanner ? '-mt-7' : 'pt-3'
                          }`}
                        >
                          <div
                            className={`w-14 h-14 rounded-xl border-2 border-white ring-1 ring-slate-200/80 shadow-md overflow-hidden flex items-center justify-center shrink-0 ${
                              safeLogo ? 'bg-white' : 'bg-slate-900 text-white'
                            }`}
                          >
                            {safeLogo ? (
                              <img
                                src={safeLogo}
                                alt={`${shop.name} logo`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain p-1 bg-white"
                              />
                            ) : (
                              <span className="text-base font-extrabold tracking-tight">
                                {getShopInitials(shop.name)}
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10px] font-bold mb-1">
                            {shop.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Kirana / Retail'}
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-[#111827] truncate leading-snug">
                          {shop.name}
                        </h3>
                        <p className="text-[11px] font-mono text-[#FF6B00] truncate mt-0.5">
                          {buildDisplayStoreUrl(shop.slug)}
                        </p>

                        <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                          {shop.ownerEmail && (
                            <div className="truncate" title={shop.ownerEmail}>
                              <span className="font-semibold text-slate-500">Owner:</span> {shop.ownerEmail}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            {shop.phoneWhatsApp && (
                              <span className="font-mono text-slate-700">{shop.phoneWhatsApp}</span>
                            )}
                            {cityLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{cityLabel}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Linked QR Code Badge */}
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {primaryQr ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#065F46]">
                              <QrCode className="w-3 h-3 text-[#0C831F]" aria-hidden="true" />
                              QR: <span className="font-mono">{primaryQr.code}</span>
                              {linkedQrs.length > 1 && (
                                <span className="text-emerald-700">+{linkedQrs.length - 1}</span>
                              )}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                              <QrCode className="w-3 h-3 text-slate-400" aria-hidden="true" />
                              No QR Linked
                            </span>
                          )}
                          {primaryQr && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400"
                              title="Locked — Contact Super Admin to change"
                            >
                              <Lock className="w-2.5 h-2.5" aria-hidden="true" /> Locked
                            </span>
                          )}
                        </div>

                        {status === 'rejected' && shop.rejectionReason && (
                          <div className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 text-[11px] text-red-800 mt-2.5 line-clamp-2">
                            <strong>Admin Note:</strong> {shop.rejectionReason}
                          </div>
                        )}

                        {/* Card Footer Actions */}
                        <div
                          className="mt-auto pt-3.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 mt-3.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setDetailShopId(shop.id)}
                            className="flex-1 inline-flex items-center justify-center rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            View Details
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setQrModalShop(shop);
                              setQrInputCode('');
                              setQrManualOpen(false);
                              setQrInputTable('');
                              setQrModalError('');
                              setQrModalLocked(false);
                              setQrResolved(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#FED7AA] bg-[#FFF5EB] hover:bg-orange-100 text-[#C2410C] px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <Link2 className="w-3 h-3" aria-hidden="true" />
                            {linkedQrs.length > 0 ? 'Add QR' : 'Link QR'}
                          </button>
                          {status === 'approved' && (
                            <button
                              type="button"
                              aria-label={`Open live store for ${shop.name}`}
                              onClick={() => onNavigate({ view: 'storefront', shopSlug: shop.slug })}
                              className="inline-flex items-center justify-center rounded-lg bg-[#0C831F] hover:bg-[#096c19] text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                          {status === 'rejected' && (
                            <button
                              type="button"
                              onClick={() => void onResubmitStore(shop)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#FF6B00] text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" aria-hidden="true" />
                              Resubmit
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Global Table QR tab intentionally removed — Table QRs live strictly inside Restaurant Store Details */}

        {/* Tab: Setup Guide (strictly non-admin: hides SMTP / Edge Function secrets) */}
        {tab === 'guide' && <SetupGuideTab shops={myShops} compact isAdminView={false} />}

        {/* Tab: Security (Passkey Biometric Setup) */}
        {tab === 'security' && (
          <PasskeySecurityCard
            userId={activeAgent.authUserId || activeAgent.id}
            email={activeAgent.email}
            role="reseller"
            displayName={activeAgent.name}
          />
        )}
      </main>

      {/* One-Time Pre-Printed QR Activation Modal */}
      {qrModalShop && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Activate Pre-Printed QR Code"
        >
          <form
            onSubmit={handleActivateQrSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Activate Pre-Printed QR
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Linking to <strong className="text-slate-700">{qrModalShop.name}</strong> (one-time lock)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalShop(null)}
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Primary Camera QR Scan button (No Dropdown!) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">1. Scan Standee QR Code *</span>
                  <button
                    type="button"
                    onClick={() => setQrManualOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <Keyboard className="w-3 h-3" aria-hidden="true" />
                    {qrManualOpen ? 'Hide manual entry' : 'Enter code manually'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setScannerTarget('modal')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-3 text-sm font-bold cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                  {qrInputCode ? 'Scan Different QR Code' : 'Scan QR Code'}
                </button>

                {qrManualOpen && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1">
                    <label
                      htmlFor="reseller-qr-manual"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      Desktop fallback — enter exact 8-character code:
                    </label>
                    <input
                      id="reseller-qr-manual"
                      type="text"
                      value={qrInputCode}
                      onChange={(e) => {
                        setQrInputCode(normalizeQrCode(e.target.value));
                        setQrModalError('');
                        setQrModalLocked(false);
                      }}
                      placeholder="e.g. aB7k9mQ2"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                )}

                {/* Real-time Validation Confirmation Card */}
                {qrInputCode && (
                  <div
                    className={`rounded-xl border p-3 text-xs space-y-1 ${
                      qrValidating
                        ? 'border-slate-200 bg-slate-50 text-slate-700'
                        : !qrResolved || !qrResolved.found
                        ? 'border-rose-200 bg-rose-50 text-rose-800'
                        : qrResolved.status === 'unassigned'
                        ? 'border-emerald-200 bg-emerald-50 text-[#065F46]'
                        : 'border-amber-200 bg-amber-50 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-extrabold text-sm inline-flex items-center gap-1.5">
                        {qrValidating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : qrResolved?.status === 'unassigned' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {qrResolved?.code || qrInputCode}
                      </span>
                      <span className="rounded bg-white/80 border border-black/10 px-2 py-0.5 text-[10px] font-bold uppercase">
                        {qrValidating
                          ? 'Checking…'
                          : !qrResolved || !qrResolved.found
                          ? 'Not Found'
                          : qrResolved.status === 'unassigned'
                          ? 'Ready'
                          : qrResolved.status === 'active'
                          ? 'Locked'
                          : 'Blocked'}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      {qrValidating && 'Validating QR code in database...'}
                      {!qrValidating && (!qrResolved || !qrResolved.found) && 'Code not found in inventory. Ask Super Admin to generate it first.'}
                      {!qrValidating && qrResolved?.status === 'unassigned' && `Verified & unassigned — ready to activate for ${qrModalShop.name}.`}
                      {!qrValidating && qrResolved?.status === 'active' && `Already linked to ${qrResolved.storeName || 'another store'}. Only Super Admin can reassign it.`}
                      {!qrValidating && qrResolved?.status === 'blocked' && 'This QR code is blocked. Contact Super Admin.'}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  2. Table Number (optional for restaurants)
                </label>
                <input
                  type="text"
                  value={qrInputTable}
                  onChange={(e) => setQrInputTable(e.target.value)}
                  placeholder="e.g. Table 1"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              {qrModalError && (
                <div
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold flex items-start gap-2 ${
                    qrModalLocked
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {qrModalLocked && <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />}
                  <span>{qrModalError}</span>
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Once activated, this standee code becomes permanently locked to{' '}
                <strong>{qrModalShop.name}</strong>. Only Super Admin can reassign or unlink an active QR.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setQrModalShop(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  activatingQr ||
                  qrValidating ||
                  !qrInputCode ||
                  Boolean(qrResolved && (!qrResolved.found || qrResolved.status !== 'unassigned'))
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {activatingQr ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Activating...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Activate &amp; Lock QR
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      <SellerStoreDetailsModal
        shop={myShops.find((s) => s.id === detailShopId) || null}
        allShops={shops}
        qrCodes={qrCodes}
        tableQrCodes={tableQrCodes}
        tableQrMigrationMissing={tableQrMigrationMissing}
        actorUserId={activeAgent.authUserId || activeAgent.id}
        onTableQrCodesChange={onTableQrCodesChange}
        onClose={() => setDetailShopId(null)}
        onOpenActivateQr={(targetShop) => {
          setQrModalShop(targetShop);
          setQrInputCode('');
          setQrManualOpen(false);
          setQrInputTable('');
          setQrModalError('');
          setQrModalLocked(false);
          setQrResolved(null);
        }}
        onSaveStoreDetails={onUpdateShop}
        onViewLive={(targetShop) => onNavigate({ view: 'storefront', shopSlug: targetShop.slug })}
      />

      <QrScannerModal
        open={scannerTarget !== null}
        onClose={() => setScannerTarget(null)}
        onDetected={(detectedCode) => {
          if (scannerTarget === 'onboarding') {
            setOnboardingQrCode(detectedCode);
          } else {
            setQrInputCode(detectedCode);
            setQrModalError('');
            setQrModalLocked(false);
          }
        }}
      />
    </div>
  );
};
