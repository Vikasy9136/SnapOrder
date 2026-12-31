import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CakeSlice,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  Mail,
  MessageCircle,
  Milk,
  Palette,
  Pill,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Store,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import { THEME_CATEGORY_LABELS } from '../data/themes';
import type { OnboardingEmailResult } from '../services/emailService';
import { lookupReferralCode, type ReferralLookupResult } from '../services/referralService';
import type { PortalRoute, ReferralSettings, Shop, SiteSettings, SubscriptionPlanRecord } from '../types';
import { DEFAULT_REFERRAL_SETTINGS, formatReferralRewardValue, normalizeReferralCode } from '../utils/referrals';
import { formatINR, normalizeSlug } from '../utils/commerce';
import {
  buildNewShopRecord,
  checkSlugAvailability,
  DEFAULT_TRIAL_DAYS,
  inferCategoryFromThemeId,
  ONBOARDING_CATEGORIES,
  resolveOnboardingTheme,
  type OnboardingCategoryId,
  type OnboardingFieldErrors,
  validateOnboardingForm,
} from '../utils/onboarding';
import { buildSupportWhatsAppUrl, resolveSiteSettings } from '../utils/siteSettings';
import {
  computePricingDisplay,
  resolveDefaultTrialPlan,
  type PricingBillingCycle,
} from '../utils/subscriptions';
import { buildWaMeUrl } from '../utils/whatsapp';
import { SnapOrderLogo } from './SnapOrderLogo';
import { AppearanceControls } from './AppearanceControls';
import { ImageUploadCameraField } from './ImageUploadCameraField';
import { isSafeHttpOrRelativeUrl } from '../utils/theme';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { OFFICIAL_BRAND_TAGLINE } from '../utils/platformSettings';

export interface CompleteOnboardingPayload {
  shop: Shop;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
  selectedPlan?: SubscriptionPlanRecord;
  billingCycle: PricingBillingCycle;
  referralCode?: string;
  referrerStoreId?: string;
}

export interface CompleteOnboardingResult {
  ok: boolean;
  shop?: Shop;
  error?: string;
  authNotice?: string;
  emailResult?: OnboardingEmailResult;
}

interface GetStartedPageProps {
  shops: Shop[];
  subscriptionPlans: SubscriptionPlanRecord[];
  siteSettings?: SiteSettings;
  referralSettings?: ReferralSettings;
  initialPlanId?: string;
  initialBilling?: PricingBillingCycle;
  initialThemeId?: string;
  initialReferralCode?: string;
  onCompleteOnboarding: (
    payload: CompleteOnboardingPayload
  ) => Promise<CompleteOnboardingResult>;
  onNavigate: (route: PortalRoute) => void;
}

const CATEGORY_ICONS: Record<OnboardingCategoryId, React.ElementType> = {
  kirana: ShoppingBasket,
  restaurant: UtensilsCrossed,
  bakery: CakeSlice,
  dairy: Milk,
  pharmacy: Pill,
  lifestyle: ShoppingBag,
};

export const GetStartedPage: React.FC<GetStartedPageProps> = ({
  shops,
  subscriptionPlans,
  siteSettings,
  referralSettings = DEFAULT_REFERRAL_SETTINGS,
  initialPlanId,
  initialBilling = 'monthly',
  initialThemeId,
  initialReferralCode,
  onCompleteOnboarding,
  onNavigate,
}) => {
  const { settings: brandSettings } = usePlatformSettings();
  const activePlans = useMemo(
    () =>
      [...subscriptionPlans]
        .filter((p) => p.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [subscriptionPlans]
  );

  const trialPlan = useMemo(
    () => resolveDefaultTrialPlan(activePlans),
    [activePlans]
  );

  const paidPlans = useMemo(
    () => activePlans.filter((p) => p.billingCycle !== 'trial' && p.priceInr > 0),
    [activePlans]
  );

  const trialDays = Math.max(1, trialPlan?.durationDays || DEFAULT_TRIAL_DAYS);
  const billingCycle: PricingBillingCycle = initialBilling;
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [shopName, setShopName] = useState('');
  const [shopSlug, setShopSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [categoryId, setCategoryId] = useState<OnboardingCategoryId>(() =>
    inferCategoryFromThemeId(initialThemeId)
  );
  const [preferredThemeId, setPreferredThemeId] = useState<string | undefined>(initialThemeId);
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [referralCode, setReferralCode] = useState(() =>
    normalizeReferralCode(initialReferralCode || '')
  );
  const [referralStatus, setReferralStatus] = useState<ReferralLookupResult | null>(null);
  const [checkingReferral, setCheckingReferral] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  React.useEffect(() => {
    const clean = normalizeReferralCode(referralCode);
    if (!clean) {
      setReferralStatus(null);
      setCheckingReferral(false);
      return;
    }
    let cancelled = false;
    setCheckingReferral(true);
    const timer = window.setTimeout(() => {
      void lookupReferralCode({
        code: clean,
        shops,
        settings: referralSettings,
        currentShopSlug: shopSlug,
        currentShopName: shopName,
      })
        .then((res) => {
          if (!cancelled) setReferralStatus(res);
        })
        .finally(() => {
          if (!cancelled) setCheckingReferral(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [referralCode, referralSettings, shopName, shopSlug, shops]);

  const [successData, setSuccessData] = useState<{
    shop: Shop;
    authNotice?: string;
    emailResult?: OnboardingEmailResult;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'store' | 'dash' | null>(null);
  const [showEmailPreview, setShowEmailPreview] = useState(false);

  // Retain initialPlanId prop awareness for future deep-link notices without bypassing the free trial
  const requestedUpgradePlan = useMemo(
    () => (initialPlanId ? paidPlans.find((p) => p.id === initialPlanId) : undefined),
    [initialPlanId, paidPlans]
  );

  const assignedTheme = useMemo(
    () => resolveOnboardingTheme(categoryId, preferredThemeId),
    [categoryId, preferredThemeId]
  );

  const slugStatus = useMemo(
    () => (shopSlug.trim() ? checkSlugAvailability(shopSlug, shops) : null),
    [shopSlug, shops]
  );

  const resolvedContact = useMemo(
    () => resolveSiteSettings(siteSettings).contact,
    [siteSettings]
  );

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app';

  const handleShopNameChange = (val: string) => {
    setShopName(val);
    if (!slugTouched) {
      setShopSlug(normalizeSlug(val));
    }
    if (fieldErrors.shopName) {
      setFieldErrors((prev) => ({ ...prev, shopName: undefined }));
    }
  };

  const handleSlugChange = (val: string) => {
    setSlugTouched(true);
    setShopSlug(normalizeSlug(val.replace(/\s+/g, '-')));
    if (fieldErrors.shopSlug) {
      setFieldErrors((prev) => ({ ...prev, shopSlug: undefined }));
    }
  };

  const handleCategoryChange = (nextCat: OnboardingCategoryId) => {
    setCategoryId(nextCat);
    setPreferredThemeId(undefined);
  };

  const handleCopy = async (text: string, field: 'store' | 'dash') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      // clipboard blocked in restricted context
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const input = {
      ownerName,
      email,
      phone,
      password,
      shopName,
      shopSlug,
      categoryId,
      themeId: preferredThemeId,
      consentAccepted,
    };

    const validation = validateOnboardingForm(input, shops);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setSubmitError('Please fix the highlighted fields to launch your store.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const baseNewShop = buildNewShopRecord({
        input: { ...input, shopSlug: validation.slug },
        selectedPlan: trialPlan,
        billingCycle,
      });
      const newShop: Shop = {
        ...baseNewShop,
        heroImageUrl: bannerUrl.trim() || undefined,
        themeConfig: {
          ...(baseNewShop.themeConfig || {}),
          logoUrl: logoUrl.trim() || undefined,
          bannerUrl: bannerUrl.trim() || undefined,
        },
      };

      const cleanRef = normalizeReferralCode(referralCode);
      const res = await onCompleteOnboarding({
        shop: newShop,
        ownerName: ownerName.trim(),
        ownerEmail: email.trim().toLowerCase(),
        ownerPassword: password,
        selectedPlan: trialPlan,
        billingCycle,
        referralCode: cleanRef && referralStatus?.valid ? cleanRef : undefined,
        referrerStoreId: referralStatus?.valid ? referralStatus.storeId : undefined,
      });

      if (!res.ok || !res.shop) {
        setSubmitError(res.error || 'Could not create your store right now. Please try again.');
        return;
      }

      setSuccessData({
        shop: res.shop,
        authNotice: res.authNotice,
        emailResult: res.emailResult,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Something went wrong while creating your store.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (successData) {
    const storeUrl = `${origin}/${successData.shop.slug}`;
    const dashUrl = `${origin}/${successData.shop.slug}/dashboard`;
    const supportWaMessage = `Hi ${brandSettings.brandName} Support! I just created my store "${successData.shop.name}" (/${successData.shop.slug}) and would love quick setup help.`;
    const supportWaUrl =
      buildSupportWhatsAppUrl(resolvedContact.whatsappNumber, supportWaMessage) ||
      buildWaMeUrl('919876543210', supportWaMessage);
    const activeTrialDays = trialDays;

    return (
      <div className="min-h-screen auth-peach-glow flex flex-col">
        <header className="bg-white/90 backdrop-blur-md border-b border-[#E5E7EB]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="cursor-pointer"
              aria-label={`Back to ${brandSettings.brandName} Home`}
            >
              <SnapOrderLogo size="md" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
            >
              Back to Home
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
          <div className="w-full max-w-2xl bg-white rounded-3xl border border-[#E5E7EB] shadow-xl p-6 sm:p-10 space-y-7">
            <div className="text-center space-y-3">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#0C831F] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] border border-[#FED7AA] px-3 py-1 text-xs font-bold text-[#9A3412]">
                <Sparkles className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                {activeTrialDays}-Day Free Trial Activated
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#111827] tracking-tight">
                {successData.shop.name} is live!
              </h1>
              <p className="text-sm text-[#4B5563] max-w-md mx-auto leading-relaxed">
                Your store theme, UPI checkout, QR standee generator, and live orders board are
                ready to use immediately.
              </p>
            </div>

            {successData.authNotice && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 leading-relaxed">
                {successData.authNotice}
              </div>
            )}

            <div className="space-y-3">
              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                    Live Customer Storefront URL
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[#0C831F] truncate">
                    {storeUrl}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(storeUrl, 'store')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedField === 'store' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({ view: 'storefront', shopSlug: successData.shop.slug })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0C831F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0A6E19] cursor-pointer"
                  >
                    Open
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF5EB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                    Owner Dashboard URL
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[#111827] truncate">
                    {dashUrl}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(dashUrl, 'dash')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#FED7AA] bg-white px-3.5 py-2 text-xs font-semibold text-[#9A3412] hover:bg-orange-50 cursor-pointer shrink-0"
                >
                  {copiedField === 'dash' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy URL
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() =>
                  onNavigate({
                    view: 'dashboard',
                    shopSlug: successData.shop.slug,
                    tab: 'orders',
                  })
                }
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full btn-brand-orange px-6 py-3.5 text-sm font-bold shadow-md shadow-orange-500/20 cursor-pointer"
              >
                Go to My Dashboard
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <a
                href={supportWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0C831F] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#0A6E19] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Need Setup Help?
              </a>
            </div>

            {successData.emailResult && (
              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
                    <Mail className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                    <span>
                      {successData.emailResult.sent
                        ? 'Welcome email sent'
                        : 'Onboarding welcome email ready'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEmailPreview((v) => !v)}
                    className="text-xs font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                  >
                    {showEmailPreview ? 'Hide Email Summary' : 'View Email Summary'}
                  </button>
                </div>
                {successData.emailResult.note && (
                  <p className="text-[11px] text-[#6B7280]">{successData.emailResult.note}</p>
                )}
                {showEmailPreview && (
                  <div className="mt-2 rounded-xl bg-white border border-[#E5E7EB] p-3 text-xs text-[#374151] whitespace-pre-line font-mono">
                    {`Subject: ${successData.emailResult.rendered.subject}\n\n${successData.emailResult.rendered.text}`}
                  </div>
                )}
              </div>
            )}

            <p className="text-center text-xs text-[#6B7280]">
              Support email:{' '}
              <a
                href={`mailto:${resolvedContact.supportEmail}`}
                className="font-semibold text-[#111827] hover:text-[#FF6B00]"
              >
                {resolvedContact.supportEmail}
              </a>
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen auth-peach-glow flex flex-col">
      <header className="relative z-30 bg-white/95 backdrop-blur-md border-b border-[#E5E7EB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Back to {brandSettings.brandName}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ view: 'landing' })}
            className="cursor-pointer"
            aria-label={`${brandSettings.brandName} Home`}
          >
            <SnapOrderLogo size="sm" />
          </button>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <AppearanceControls compact />
            <button
              type="button"
              onClick={() => onNavigate({ view: 'auth', mode: 'login' })}
              className="text-xs sm:text-sm font-semibold text-[#FF6B00] hover:text-[#E65A00] whitespace-nowrap cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Onboarding Form */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#E5E7EB] shadow-xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 text-xs font-bold text-[#065F46]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                  {trialDays}-Day Free Trial · Zero Commission
                </div>
              </div>
              <p className="text-xs font-medium text-[#6B7280]">
                {brandSettings.brandName} — {brandSettings.brandTagline || OFFICIAL_BRAND_TAGLINE}
              </p>
              <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-[#111827] tracking-tight">
                Launch your online store
              </h1>
              <p className="mt-1.5 text-sm text-[#4B5563]">
                Start on our free trial first. When you&apos;re happy with your store, upgrade to any paid plan right from your dashboard.
              </p>
            </div>

            {/* Read-Only Starting Free Trial Plan */}
            <div className="rounded-2xl bg-[#FFF5EB] border border-[#FED7AA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                  Starting Plan · Free Trial Only
                </div>
                <div className="mt-0.5 text-base font-extrabold text-[#111827]">
                  {trialPlan?.name || 'Starter Trial'}
                </div>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Try every core feature for {trialDays} days. No card required today.
                </p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <div className="text-2xl font-extrabold font-mono text-[#0C831F] tabular-nums">
                  ₹0
                </div>
                <div className="text-[11px] font-semibold text-[#4B5563]">
                  for {trialDays} days
                </div>
              </div>
            </div>

            {requestedUpgradePlan && (
              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] px-4 py-3 text-xs text-[#4B5563] leading-relaxed">
                You&apos;ll start on <strong className="text-[#111827]">{trialPlan?.name || 'Starter Trial'}</strong> first. After launching, you can upgrade to <strong className="text-[#111827]">{requestedUpgradePlan.name}</strong> anytime from <strong>Dashboard → Subscription</strong> once your payment is verified.
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
              >
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="onb-owner-name"
                    className="block text-xs font-bold text-[#111827] mb-1.5"
                  >
                    Owner Full Name *
                  </label>
                  <input
                    id="onb-owner-name"
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => {
                      setOwnerName(e.target.value);
                      if (fieldErrors.ownerName) {
                        setFieldErrors((p) => ({ ...p, ownerName: undefined }));
                      }
                    }}
                    placeholder="e.g. Rajesh Sharma"
                    className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                  />
                  {fieldErrors.ownerName && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.ownerName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="onb-phone"
                    className="block text-xs font-bold text-[#111827] mb-1.5"
                  >
                    Mobile / WhatsApp Number *
                  </label>
                  <div className="flex rounded-xl border border-[#E5E7EB] overflow-hidden focus-within:border-[#FF6B00] focus-within:ring-2 focus-within:ring-[#FF6B00]/15">
                    <span className="inline-flex items-center px-3 bg-[#F9FAFB] border-r border-[#E5E7EB] text-xs font-mono font-semibold text-[#4B5563]">
                      +91
                    </span>
                    <input
                      id="onb-phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={12}
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value.replace(/[^\d\s]/g, ''));
                        if (fieldErrors.phone) {
                          setFieldErrors((p) => ({ ...p, phone: undefined }));
                        }
                      }}
                      placeholder="98765 43210"
                      className="flex-1 px-3 py-2.5 text-sm font-mono focus:outline-none"
                    />
                  </div>
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="onb-email"
                    className="block text-xs font-bold text-[#111827] mb-1.5"
                  >
                    Email Address *
                  </label>
                  <input
                    id="onb-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((p) => ({ ...p, email: undefined }));
                      }
                    }}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                  />
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="onb-password"
                    className="block text-xs font-bold text-[#111827] mb-1.5"
                  >
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      id="onb-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((p) => ({ ...p, password: undefined }));
                        }
                      }}
                      placeholder="Min. 6 characters"
                      className="w-full rounded-xl border border-[#E5E7EB] pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.password}</p>
                  )}
                </div>
              </div>

              <div className="border-t border-[#F3F4F6] pt-5 space-y-4">
                <div>
                  <label
                    htmlFor="onb-shop-name"
                    className="block text-xs font-bold text-[#111827] mb-1.5"
                  >
                    Store / Restaurant Name *
                  </label>
                  <input
                    id="onb-shop-name"
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => handleShopNameChange(e.target.value)}
                    placeholder="e.g. Gupta Fresh Mart"
                    className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                  />
                  {fieldErrors.shopName && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.shopName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="onb-shop-slug"
                    className="block text-xs font-bold text-[#111827] mb-1.5"
                  >
                    Store URL Slug *
                  </label>
                  <div className="flex rounded-xl border border-[#E5E7EB] overflow-hidden focus-within:border-[#FF6B00] focus-within:ring-2 focus-within:ring-[#FF6B00]/15">
                    <span className="inline-flex items-center px-3 bg-[#F9FAFB] border-r border-[#E5E7EB] text-xs font-mono text-[#6B7280] whitespace-nowrap">
                      snaporder.app/
                    </span>
                    <input
                      id="onb-shop-slug"
                      type="text"
                      required
                      value={shopSlug}
                      onChange={(e) => handleSlugChange(e.target.value)}
                      placeholder="gupta-fresh-mart"
                      className="flex-1 min-w-0 px-3 py-2.5 text-sm font-mono focus:outline-none"
                    />
                  </div>
                  {slugStatus && (
                    <p
                      className={`mt-1.5 text-xs font-medium flex items-center gap-1.5 ${
                        slugStatus.available ? 'text-[#0C831F]' : 'text-red-600'
                      }`}
                    >
                      {slugStatus.available ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>/{slugStatus.slug} is available!</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{slugStatus.reason}</span>
                        </>
                      )}
                    </p>
                  )}
                  {!slugStatus && fieldErrors.shopSlug && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.shopSlug}</p>
                  )}
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#111827] mb-2">
                    Business Category (auto-assigns theme) *
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ONBOARDING_CATEGORIES.map((cat) => {
                      const Icon = CATEGORY_ICONS[cat.id];
                      const active = categoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleCategoryChange(cat.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left flex items-center gap-2 text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-[#FFF5EB] border-[#FF6B00] text-[#9A3412] ring-1 ring-[#FF6B00]/20'
                              : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB]'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-[#FF6B00]' : 'text-[#6B7280]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="leading-tight">{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Optional Referral Code Input */}
              {referralSettings.isEnabled && (
                <div className="rounded-2xl border border-[#FED7AA] bg-[#FFFBF7] p-4 space-y-2">
                  <label
                    htmlFor="onb-referral-code"
                    className="flex items-center gap-1.5 text-xs font-bold text-[#9A3412]"
                  >
                    <Gift className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                    Have a Referral Code? (Optional)
                  </label>
                  <input
                    id="onb-referral-code"
                    type="text"
                    maxLength={8}
                    value={referralCode}
                    onChange={(e) => setReferralCode(normalizeReferralCode(e.target.value))}
                    placeholder="e.g. DK7K9M"
                    className="w-full rounded-xl border border-[#FED7AA] bg-white px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
                  />
                  {checkingReferral && (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" /> Checking referral code...
                    </p>
                  )}
                  {!checkingReferral && referralCode && referralStatus && (
                    <p
                      className={`text-xs font-semibold flex items-center gap-1.5 ${
                        referralStatus.valid ? 'text-[#0C831F]' : 'text-red-600'
                      }`}
                    >
                      {referralStatus.valid ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Valid! Referred by <strong>{referralStatus.storeName}</strong>
                            {referralStatus.refereeRewardAmount
                              ? ` · Earn ${formatReferralRewardValue(
                                  referralStatus.refereeRewardAmount,
                                  referralStatus.rewardUnit || referralSettings.rewardUnit
                                )} reward`
                              : ''}
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{referralStatus.reason || 'Referral code not found.'}</span>
                        </>
                      )}
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB]/80 p-4 space-y-3.5">
                <div>
                  <div className="text-xs font-bold text-[#111827]">
                    Store Logo &amp; Banner <span className="font-normal text-[#6B7280]">(Optional)</span>
                  </div>
                  <p className="text-[11px] text-[#6B7280] mt-0.5">
                    Upload a photo or click a live camera picture now — or add them anytime later.
                  </p>
                </div>
                <ImageUploadCameraField
                  inputId="onb-logo-url"
                  label="Store Logo"
                  value={logoUrl}
                  onChange={setLogoUrl}
                  folder="logos"
                  ownerSlug={shopSlug || shopName || 'new-store'}
                  shape="square"
                  compact
                />
                <ImageUploadCameraField
                  inputId="onb-banner-url"
                  label="Store Banner / Cover Photo"
                  value={bannerUrl}
                  onChange={setBannerUrl}
                  folder="heroes"
                  ownerSlug={shopSlug || shopName || 'new-store'}
                  shape="banner"
                  compact
                />
              </div>

              <div className="pt-1">
                <label className="flex items-start gap-2.5 text-xs text-[#4B5563] cursor-pointer">
                  <input
                    id="onb-consent"
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => {
                      setConsentAccepted(e.target.checked);
                      if (fieldErrors.consentAccepted) {
                        setFieldErrors((p) => ({ ...p, consentAccepted: undefined }));
                      }
                    }}
                    className="mt-0.5 rounded border-slate-300 text-[#FF6B00] focus:ring-[#FF6B00]"
                  />
                  <span className="leading-relaxed">
                    I agree to {brandSettings.brandName}&apos;s{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'privacy' })}
                      className="font-semibold text-[#111827] underline hover:text-[#FF6B00] cursor-pointer"
                    >
                      Privacy Policy
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'terms' })}
                      className="font-semibold text-[#111827] underline hover:text-[#FF6B00] cursor-pointer"
                    >
                      Terms &amp; Conditions
                    </button>{' '}
                    and consent to processing my store &amp; contact details under India&apos;s DPDP Act.
                  </span>
                </label>
                {fieldErrors.consentAccepted && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.consentAccepted}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full btn-brand-orange px-6 py-3.5 text-sm font-bold shadow-md shadow-orange-500/20 disabled:opacity-65 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Creating your store...
                  </>
                ) : (
                  <>
                    Start {trialDays}-Day Free Trial
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Right: Live Plan & Theme Preview Summary */}
          <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
            <div className="bg-white rounded-3xl border border-[#E5E7EB] shadow-lg overflow-hidden">
              <div
                className="relative p-5 text-white space-y-3 overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${assignedTheme.primaryColor} 0%, ${assignedTheme.accentColor} 100%)`,
                }}
              >
                {bannerUrl && isSafeHttpOrRelativeUrl(bannerUrl) && (
                  <img
                    src={bannerUrl}
                    alt={`${shopName.trim() || 'Store'} banner preview`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-40"
                  />
                )}
                <div className="relative z-10 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-white/90">
                  <span className="inline-flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                    Auto-Assigned Theme
                  </span>
                  <span>{assignedTheme.cardStyle} layout</span>
                </div>
                <div className="relative z-10 flex items-center gap-3">
                  {logoUrl && isSafeHttpOrRelativeUrl(logoUrl) && (
                    <img
                      src={logoUrl}
                      alt={`${shopName.trim() || 'Store'} logo preview`}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-xl object-cover bg-white border border-white/50 shrink-0 shadow-sm"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-lg font-extrabold tracking-tight truncate">
                      {shopName.trim() || 'Your Store Name'}
                    </div>
                    <div className="text-xs text-white/90 mt-0.5 font-mono truncate">
                      /{shopSlug || 'your-store-slug'}
                    </div>
                  </div>
                </div>
                <div className="relative z-10 rounded-xl bg-white/95 text-[#111827] px-3 py-2 flex items-center justify-between text-xs shadow-sm">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Store className="w-3.5 h-3.5" style={{ color: assignedTheme.primaryColor }} />
                    {assignedTheme.name}
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    {THEME_CATEGORY_LABELS[assignedTheme.category]}
                  </span>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#0C831F]">
                      Included Today
                    </div>
                    <h2 className="text-lg font-bold text-[#111827] mt-0.5">
                      {trialPlan?.name || 'Starter Trial'}
                    </h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Today due: <strong className="text-[#0C831F]">₹0</strong> ·{' '}
                      {trialDays}-Day Free Trial
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-2xl font-extrabold font-mono text-[#0C831F] tabular-nums">
                      ₹0
                    </div>
                    <div className="text-[11px] text-[#6B7280]">/ {trialDays} days</div>
                  </div>
                </div>

                <ul className="space-y-2 pt-3 border-t border-[#F3F4F6] text-xs text-[#374151]">
                  {(trialPlan?.features && trialPlan.features.length > 0
                    ? trialPlan.features
                    : [
                        `Up to ${trialPlan?.maxProducts ?? 25} catalog items`,
                        'Unlimited orders · 0% commission',
                        'Direct Shop UPI QR checkout',
                        'WhatsApp order alerts & QR standees',
                      ]
                  ).map((feat, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check
                        className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                {paidPlans.length > 0 && (
                  <div className="pt-4 border-t border-[#F3F4F6] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#4B5563]">
                        Upgrade Anytime from Dashboard
                      </span>
                    </div>
                    <div className="space-y-2">
                      {paidPlans.map((plan) => {
                        const pd = computePricingDisplay(plan, billingCycle);
                        return (
                          <div
                            key={plan.id}
                            className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-[#111827] truncate">{plan.name}</div>
                              <div className="text-[11px] text-[#6B7280]">
                                Up to {plan.maxProducts} items
                                {plan.customThemesAllowed ? ' · Custom themes' : ''}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-mono font-bold text-[#111827] tabular-nums">
                                {formatINR(pd.displayPriceInr)}
                              </span>
                              <span className="text-[11px] text-[#6B7280]">{pd.periodLabel}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-[#FFF5EB] border border-[#FED7AA] p-3 text-[11px] text-[#9A3412] leading-relaxed">
                  No card required today. Happy with your store? Upgrade from{' '}
                  <strong>Dashboard → Subscription</strong> and your chosen plan activates right after payment verification.
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};
