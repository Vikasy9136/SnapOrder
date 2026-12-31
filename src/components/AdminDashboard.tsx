import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  Link2,
  List,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  MessageCircle,
  Palette,
  Pause,
  Pencil,
  Phone,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';
import { StoreAvatar } from './StoreAvatar';
import { ImageUploadCameraField } from './ImageUploadCameraField';
import { SlugAvailabilityInput } from './SlugAvailabilityInput';
import { sanitizeSlugTyping, type SlugAvailabilityStatus } from '../utils/slugCheck';
import {
  getDefaultThemeForBusinessType,
  THEME_TEMPLATES,
  type ThemeCardStyle,
} from '../data/themes';
import type {
  AdminTab,
  AuthUser,
  BusinessType,
  Campaign,
  NoticePriority,
  Order,
  PortalRoute,
  Product,
  QrCodeRecord,
  ReferralRecord,
  ReferralRewardType,
  ReferralSettings,
  ReferralStatus,
  SalesAgent,
  Shop,
  SiteSettings,
  StoreEmailAuditLog,
  StoreImprovementNotice,
  StoreReview,
  SubscriptionPayment,
  SubscriptionPlan,
  SubscriptionPlanRecord,
  SupportTicket,
  SupportTicketStatus,
  TableQrRecord,
} from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import type { OnboardingEmailResult } from '../services/emailService';
import type { AdminEmailOverrideResult } from '../services/supportService';
import {
  buildGmailComposeUrl,
  buildWelcomeCredentialsText,
  buildWelcomeWhatsAppUrl,
  formatFullShopAddress,
  generateTempPassword,
  normalizeIndianMobile,
  normalizePincode,
  validateAdminNewStoreForm,
  type WelcomeKitDetails,
} from '../utils/adminOnboarding';
import { upsertShopOwnerUser } from '../utils/auth';
import {
  formatINR,
  getSlugValidationError,
  getUpiValidationError,
  isValidPhone,
  normalizeSlug,
} from '../utils/commerce';
import { addDaysIso } from '../utils/subscriptions';
import { resolveShopTheme } from '../utils/theme';
import { AdminAccountsTab } from './admin/AdminAccountsTab';
import { AdminApprovalsTab } from './admin/AdminApprovalsTab';
import { AdminBillingTab } from './admin/AdminBillingTab';
import { AdminOverviewTab } from './admin/AdminOverviewTab';
import { AdminQualityReviewsTab } from './admin/AdminQualityReviewsTab';
import { AdminQrInventoryTab } from './admin/AdminQrInventoryTab';
import { AdminReferralsTab } from './admin/AdminReferralsTab';
import { AdminSalesAgentsTab } from './admin/AdminSalesAgentsTab';
import { AdminSiteSettingsTab } from './admin/AdminSiteSettingsTab';
import { AdminSupportDeskTab } from './admin/AdminSupportDeskTab';
import { AdminThemesTab } from './admin/AdminThemesTab';
import { CampaignsManager } from './admin/CampaignsManager';
import { MiniStorePreview } from './admin/MiniStorePreview';
import { AdminBrandSettingsTab } from './admin/AdminBrandSettingsTab';
import { AdminManageStorePanel } from './admin/AdminManageStorePanel';
import { SetupGuideDrawer, SetupGuideTab } from './admin/SetupGuideTab';
import { UpdateStoreEmailModal } from './admin/UpdateStoreEmailModal';
import { AdminLinkQrModal, AdminQrUnlinkConfirmModal } from './admin/AdminQrLinkModal';
import { GpsLocationDetector } from './GpsLocationDetector';
import { TableQrManager } from './TableQrManager';
import { adminUpdateQrCode } from '../services/qrCodeService';
import {
  buildActiveQrByStoreMap,
  filterAdminStoreCards,
  formatStoreLocationSummary,
  formatStoreSubscriptionSummary,
  getStoreCategoryBadgeLabel,
  getStoreDisplayStatus,
  type AdminStoreQuickFilter,
} from '../utils/adminStores';
import { useToast } from './Toast';
import { validateBanReason } from '../utils/governance';
import { DEFAULT_REFERRAL_SETTINGS } from '../utils/referrals';
import { type SetupGuideCategory } from '../utils/setupGuide';
import { SnapOrderLogo } from './SnapOrderLogo';
import { RealtimeLiveBadge } from './RealtimeLiveBadge';
import type { RealtimeStatus } from '../utils/realtime';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { AppearanceControls } from './AppearanceControls';
import type { TranslationKey } from '../utils/i18n';

interface AdminDashboardProps {
  shops: Shop[];
  products?: Product[];
  orders: Order[];
  campaigns: Campaign[];
  subscriptionPlans: SubscriptionPlanRecord[];
  subscriptionPayments: SubscriptionPayment[];
  users: AuthUser[];
  currentUser: AuthUser;
  initialTab?: AdminTab;
  accountsLoading?: boolean;
  accountsRpcMissing?: boolean;
  accountsError?: string;
  onRefreshAccounts?: () => Promise<void>;
  onAssignShopOwner?: (shopId: string, ownerEmail: string) => Promise<{ error?: string }>;
  onSignOut: () => void;
  onAddShop: (
    shop: Shop,
    ownerEmailToAssign?: string,
    onboardingMeta?: {
      ownerName: string;
      ownerEmail: string;
      tempPassword: string;
      categoryLabel: string;
      registeredAddress: string;
      mobileNumber: string;
    }
  ) => Promise<{
    ok: boolean;
    shop?: Shop;
    emailResult?: OnboardingEmailResult;
    authNotice?: string;
    authCreated?: boolean;
    authError?: string;
    emailError?: string;
    smtpUserConfigured?: boolean;
    smtpPassConfigured?: boolean;
    error?: string;
  }> | void;
  onUpdateShop: (shop: Shop) => void;
  onDeleteShop: (shopId: string) => Promise<void> | void;
  onSaveSubscriptionPlan: (plan: SubscriptionPlanRecord) => void;
  onUsersChange: (users: AuthUser[]) => void;
  onCurrentUserChange: (user: AuthUser) => void;
  onAddCampaign: (campaign: Campaign) => void;
  onUpdateCampaign: (campaign: Campaign) => void;
  onDeleteCampaign: (campaignId: string) => void;
  siteSettings?: SiteSettings;
  onSaveSiteSettings?: (settings: SiteSettings) => Promise<void> | void;
  onResetDemoData: () => void;
  onNavigate: (route: PortalRoute) => void;
  supportTickets?: SupportTicket[];
  emailAuditLogs?: StoreEmailAuditLog[];
  onUpdateSupportTicket?: (
    ticketId: string,
    patch: { status: SupportTicketStatus; adminReply: string }
  ) => Promise<void>;
  onOverrideStoreEmail?: (params: {
    shop: Shop;
    oldEmail: string;
    newEmail: string;
    reason: string;
    resetPassword: boolean;
    tempPassword?: string;
  }) => Promise<{
    overrideResult: AdminEmailOverrideResult;
    newEmailResult?: OnboardingEmailResult;
    oldEmailResult?: OnboardingEmailResult | null;
  }>;
  salesAgents?: SalesAgent[];
  qrCodes?: QrCodeRecord[];
  qrMigrationMissing?: boolean;
  onQrCodesChange?: (next: QrCodeRecord[]) => void;
  onRefreshQrCodes?: () => Promise<void> | void;
  tableQrCodes?: TableQrRecord[];
  tableQrMigrationMissing?: boolean;
  onTableQrCodesChange?: (next: TableQrRecord[]) => void;
  storeReviews?: StoreReview[];
  improvementNotices?: StoreImprovementNotice[];
  onCreateAgent?: (params: {
    name: string;
    email: string;
    phone: string;
    referralCode: string;
    password: string;
  }) => Promise<SalesAgent>;
  onUpdateAgent?: (agent: SalesAgent, newPassword?: string) => Promise<SalesAgent>;
  onDeleteAgent?: (agent: SalesAgent) => Promise<void>;
  onResendInviteEmail?: (
    agent: SalesAgent
  ) => Promise<{ emailSent?: boolean; emailError?: string; staleResendError?: boolean } | void>;
  referralSettings?: ReferralSettings;
  referrals?: ReferralRecord[];
  onSaveReferralSettings?: (next: ReferralSettings) => Promise<{ ok: boolean; error?: string }>;
  onUpdateReferral?: (params: {
    referralId: string;
    status: ReferralStatus;
    rewardType?: ReferralRewardType;
    adminNote?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onApproveStore?: (shop: Shop) => Promise<{
    ok: boolean;
    tempPassword?: string;
    emailSent?: boolean;
    emailError?: string;
    error?: string;
  }>;
  onRejectStore?: (shop: Shop, reason: string) => Promise<void>;
  onDeleteReview?: (reviewId: string) => Promise<void>;
  onSendNotice?: (params: {
    storeId: string;
    title: string;
    message: string;
    priority: NoticePriority;
    createdBy: string;
  }) => Promise<StoreImprovementNotice>;
  onResendWelcomeEmail?: (
    shop: Shop,
    options?: { tempPassword?: string }
  ) => Promise<{
    emailSent: boolean;
    note: string;
    emailError?: string;
    smtpUserConfigured?: boolean;
    smtpPassConfigured?: boolean;
  }>;
  realtimeStatus?: RealtimeStatus;
}

interface ShopFormState {
  id?: string;
  name: string;
  slug: string;
  tagline: string;
  businessType: BusinessType;
  plan: SubscriptionPlan;
  planId: string;
  phoneWhatsApp: string;
  upiId: string;
  address: string;
  streetAddress: string;
  area: string;
  city: string;
  pincode: string;
  latitude?: number;
  longitude?: number;
  themeId: string;
  themeColor: string;
  accentColor: string;
  bannerUrl: string;
  logoUrl: string;
  bannerHeadline: string;
  cardStyle: ThemeCardStyle;
  tableCount: number;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
  consentChecked: boolean;
}

const EMPTY_FORM: ShopFormState = {
  name: '',
  slug: '',
  tagline: '',
  businessType: 'retail',
  plan: 'trial',
  planId: '',
  phoneWhatsApp: '',
  upiId: '',
  address: '',
  streetAddress: '',
  area: '',
  city: '',
  pincode: '',
  latitude: undefined,
  longitude: undefined,
  themeId: 'retail-fresh-market',
  themeColor: '#0C831F',
  accentColor: '#16A34A',
  bannerUrl: '',
  logoUrl: '',
  bannerHeadline: '',
  cardStyle: 'grid',
  tableCount: 0,
  ownerName: '',
  ownerEmail: '',
  ownerPassword: '',
  consentChecked: false,
};

const NAV_ITEMS: { id: AdminTab; label: string; labelKey: TranslationKey; Icon: React.ElementType }[] = [
  { id: 'overview', label: 'Overview', labelKey: 'admin.overview', Icon: LayoutDashboard },
  { id: 'approvals', label: 'Approvals', labelKey: 'admin.approvals', Icon: ClipboardCheck },
  { id: 'stores', label: 'Stores & Tenants', labelKey: 'admin.stores', Icon: Store },
  { id: 'sales_agents', label: 'Sales Team & Agents', labelKey: 'admin.salesTeam', Icon: Users },
  { id: 'qr_inventory', label: 'QR Inventory & Bulk Print', labelKey: 'admin.qrInventory', Icon: QrCode },
  { id: 'referrals', label: 'Referrals & Rewards', labelKey: 'admin.referrals', Icon: Gift },
  { id: 'quality', label: 'Reviews & Quality', labelKey: 'admin.quality', Icon: Star },
  { id: 'themes', label: 'Themes', labelKey: 'admin.themes', Icon: Palette },
  { id: 'billing', label: 'Plans & Billing', labelKey: 'admin.billing', Icon: CreditCard },
  { id: 'campaigns', label: 'Campaigns', labelKey: 'admin.campaigns', Icon: Megaphone },
  { id: 'support', label: 'Support Desk', labelKey: 'admin.support', Icon: LifeBuoy },
  { id: 'setup_guide', label: 'Setup & Printer Guide', labelKey: 'admin.setupGuide', Icon: BookOpen },
  { id: 'brand_settings', label: 'Brand & Contact', labelKey: 'admin.brandSettings', Icon: Palette },
  { id: 'settings', label: 'Site & Contact', labelKey: 'admin.siteSettings', Icon: Settings },
  { id: 'accounts', label: 'Admin & Access', labelKey: 'admin.accounts', Icon: ShieldCheck },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  shops,
  products = [],
  orders,
  campaigns,
  subscriptionPlans,
  subscriptionPayments,
  users,
  currentUser,
  initialTab = 'overview',
  accountsLoading = false,
  accountsRpcMissing = false,
  accountsError = '',
  onRefreshAccounts,
  onAssignShopOwner,
  onSignOut,
  onAddShop,
  onUpdateShop,
  onDeleteShop,
  onSaveSubscriptionPlan,
  onUsersChange,
  onCurrentUserChange,
  onAddCampaign,
  onUpdateCampaign,
  onDeleteCampaign,
  siteSettings,
  onSaveSiteSettings,
  onResetDemoData,
  onNavigate,
  supportTickets = [],
  emailAuditLogs = [],
  onUpdateSupportTicket,
  onOverrideStoreEmail,
  salesAgents = [],
  qrCodes = [],
  qrMigrationMissing = false,
  onQrCodesChange,
  onRefreshQrCodes,
  tableQrCodes = [],
  tableQrMigrationMissing = false,
  onTableQrCodesChange,
  storeReviews = [],
  improvementNotices = [],
  onCreateAgent,
  onUpdateAgent,
  onDeleteAgent,
  onResendInviteEmail,
  referralSettings = DEFAULT_REFERRAL_SETTINGS,
  referrals = [],
  onSaveReferralSettings,
  onUpdateReferral,
  onApproveStore,
  onRejectStore,
  onDeleteReview,
  onSendNotice,
  onResendWelcomeEmail,
  realtimeStatus = 'live',
}) => {
  const { showToast } = useToast();
  const { t } = useAppPreferences();
  const [adminTab, setAdminTab] = useState<AdminTab>(initialTab);
  const [managedShopId, setManagedShopId] = useState<string | null>(null);
  const managedShop = useMemo(
    () => (managedShopId ? shops.find((s) => s.id === managedShopId) || null : null),
    [managedShopId, shops]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [storeQuickFilter, setStoreQuickFilter] = useState<AdminStoreQuickFilter>('all');
  const [qrLinkTargetShopId, setQrLinkTargetShopId] = useState<string | null>(null);
  const [qrUnlinkTarget, setQrUnlinkTarget] = useState<QrCodeRecord | null>(null);
  const [qrUnlinkBusy, setQrUnlinkBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingShop, setDeletingShop] = useState(false);
  const [tableQrModalShopId, setTableQrModalShopId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [form, setForm] = useState<ShopFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [formTouched, setFormTouched] = useState(false);
  const [showTempPassword, setShowTempPassword] = useState(true);
  const [creatingStore, setCreatingStore] = useState(false);
  const [slugStatus, setSlugStatus] = useState<SlugAvailabilityStatus>('available');
  const [welcomeKit, setWelcomeKit] = useState<{
    details: WelcomeKitDetails;
    shop?: Shop;
    emailResult?: OnboardingEmailResult;
    authNotice?: string;
    authCreated?: boolean;
    authError?: string;
    emailError?: string;
    smtpUserConfigured?: boolean;
    smtpPassConfigured?: boolean;
  } | null>(null);
  const [retryingWelcomeEmail, setRetryingWelcomeEmail] = useState(false);
  const [emailPreviewOpen, setEmailPreviewOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'creds' | 'password' | 'email' | null>(null);
  const [emailModalTarget, setEmailModalTarget] = useState<{
    shop: Shop;
    currentEmail: string;
    initialNewEmail?: string;
    initialReason?: string;
  } | null>(null);
  const [guideDrawer, setGuideDrawer] = useState<{
    open: boolean;
    category: SetupGuideCategory;
    shopSlug?: string;
    shopName?: string;
    phone?: string;
  }>({ open: false, category: 'restaurant' });
  const [banStoreTarget, setBanStoreTarget] = useState<Shop | null>(null);
  const [banStoreReason, setBanStoreReason] = useState('');
  const [banStoreError, setBanStoreError] = useState('');
  const [resendingWelcomeId, setResendingWelcomeId] = useState<string | null>(null);
  const pendingApprovalCount = useMemo(
    () => shops.filter((s) => s.approvalStatus === 'pending_approval').length,
    [shops]
  );

  useEffect(() => {
    setAdminTab(initialTab);
  }, [initialTab]);

  const selectTab = (tab: AdminTab) => {
    setAdminTab(tab);
    if (tab !== 'stores') {
      setManagedShopId(null);
    }
    setMobileMenuOpen(false);
    onNavigate({ view: 'admin', tab });
  };

  const ownerBySlug = useMemo(() => {
    const map = new Map<string, AuthUser>();
    for (const s of shops) {
      const byId = s.ownerId ? users.find((u) => u.id === s.ownerId) : undefined;
      if (byId) {
        map.set(s.slug, byId);
        continue;
      }
      const bySlug = users.find((u) => u.role === 'owner' && u.shopSlug === s.slug);
      if (bySlug) {
        map.set(s.slug, bySlug);
      }
    }
    return map;
  }, [users, shops]);

  const orderCountByShop = useMemo(() => {
    const map = new Map<string, { count: number; revenue: number }>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const cur = map.get(o.shopId) || { count: 0, revenue: 0 };
      cur.count += 1;
      cur.revenue += o.totalAmount;
      map.set(o.shopId, cur);
    }
    return map;
  }, [orders]);

  const activeQrByStore = useMemo(() => buildActiveQrByStoreMap(qrCodes), [qrCodes]);

  const filteredShops = useMemo(
    () =>
      filterAdminStoreCards(shops, {
        query: searchQuery,
        filter: storeQuickFilter,
        activeQrByStore,
        ownerBySlug,
      }),
    [shops, searchQuery, storeQuickFilter, activeQrByStore, ownerBySlug]
  );

  const storeFilterCounts = useMemo(() => {
    let active = 0;
    let noQr = 0;
    let restaurant = 0;
    let kirana = 0;
    for (const s of shops) {
      if (getStoreDisplayStatus(s).key === 'active') active += 1;
      if (!activeQrByStore.has(s.id)) noQr += 1;
      if (s.businessType === 'restaurant') restaurant += 1;
      else kirana += 1;
    }
    return { all: shops.length, active, no_qr: noQr, restaurant, kirana };
  }, [shops, activeQrByStore]);

  const handleStoreCardQrLinked = (qr: QrCodeRecord, wasReassign: boolean) => {
    if (onQrCodesChange) {
      const exists = qrCodes.some((q) => q.id === qr.id || q.code === qr.code);
      onQrCodesChange(
        exists ? qrCodes.map((q) => (q.id === qr.id || q.code === qr.code ? qr : q)) : [qr, ...qrCodes]
      );
    }
    void onRefreshQrCodes?.();
    showToast({
      title: wasReassign ? `${qr.code} reassigned` : `${qr.code} linked`,
      description: qr.storeName ? `Assigned to ${qr.storeName}.` : undefined,
      variant: 'success',
    });
  };

  const handleConfirmStoreCardQrUnlink = async () => {
    if (!qrUnlinkTarget) return;
    setQrUnlinkBusy(true);
    try {
      const res = await adminUpdateQrCode({
        record: qrUnlinkTarget,
        storeId: null,
        status: 'unassigned',
        tableNumber: null,
        adminUserId: currentUser.id || null,
        shops,
      });
      if (!res.ok || !res.qr) {
        showToast({ title: 'Could not unlink QR', description: res.error, variant: 'error' });
        return;
      }
      if (onQrCodesChange) {
        onQrCodesChange(qrCodes.map((q) => (q.id === res.qr!.id ? res.qr! : q)));
      }
      void onRefreshQrCodes?.();
      showToast({ title: `${qrUnlinkTarget.code} unlinked`, description: 'QR code is now ready to reuse.', variant: 'success' });
      setQrUnlinkTarget(null);
    } finally {
      setQrUnlinkBusy(false);
    }
  };

  const activeStores = shops.filter((s) => s.status === 'active').length;
  const activeCampaignCount = campaigns.filter((c) => c.isActive).length;

  const openCreateModal = () => {
    const defaultPlan =
      subscriptionPlans.find((p) => p.billingCycle === 'trial' && p.isActive) ||
      subscriptionPlans[0];
    setForm({
      ...EMPTY_FORM,
      plan: defaultPlan?.billingCycle || 'trial',
      planId: defaultPlan?.id || '',
      ownerPassword: generateTempPassword(),
      consentChecked: false,
    });
    setFormError('');
    setFormTouched(false);
    setSlugStatus('invalid');
    setShowTempPassword(true);
    setWelcomeKit(null);
    setEmailPreviewOpen(false);
    setCopiedKey(null);
    setModalOpen(true);
  };

  const openEditModal = (shop: Shop) => {
    const owner = ownerBySlug.get(shop.slug);
    const resolvedTheme = resolveShopTheme(shop);
    setForm({
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      tagline: shop.tagline,
      businessType: shop.businessType,
      plan: shop.plan,
      planId: shop.planId || '',
      phoneWhatsApp: shop.phoneWhatsApp,
      upiId: shop.upiId,
      address: shop.address,
      streetAddress: shop.address,
      area: shop.area || '',
      city: shop.city || '',
      pincode: shop.pincode || '',
      latitude: shop.latitude,
      longitude: shop.longitude,
      themeId: resolvedTheme.id,
      themeColor: resolvedTheme.primaryColor,
      accentColor: resolvedTheme.accentColor,
      bannerUrl: shop.themeConfig?.bannerUrl || shop.heroImageUrl || '',
      logoUrl: shop.themeConfig?.logoUrl || '',
      bannerHeadline: shop.themeConfig?.bannerHeadline || '',
      cardStyle: resolvedTheme.cardStyle,
      tableCount: shop.tableCount,
      ownerName: owner?.name || '',
      ownerEmail: owner?.email || shop.ownerEmail || '',
      ownerPassword: '',
      consentChecked: true,
    });
    setFormError('');
    setFormTouched(false);
    setSlugStatus('available');
    setWelcomeKit(null);
    setEmailPreviewOpen(false);
    setModalOpen(true);
  };

  const createValidation = useMemo(
    () =>
      form.id
        ? { valid: true, fieldErrors: {} as ReturnType<typeof validateAdminNewStoreForm>['fieldErrors'] }
        : validateAdminNewStoreForm(
            {
              name: form.name,
              slug: form.slug,
              businessType: form.businessType,
              phoneWhatsApp: form.phoneWhatsApp,
              upiId: form.upiId,
              streetAddress: form.streetAddress,
              area: form.area,
              city: form.city,
              pincode: form.pincode,
              ownerName: form.ownerName,
              ownerEmail: form.ownerEmail,
              tempPassword: form.ownerPassword,
              consentChecked: form.consentChecked,
            },
            shops,
            users
          ),
    [form, shops, users]
  );

  const showFieldError = (key: keyof typeof createValidation.fieldErrors): string | undefined => {
    if (form.id) return undefined;
    const msg = createValidation.fieldErrors[key];
    if (!msg) return undefined;
    if (formTouched) return msg;
    const rawMap: Record<string, string> = {
      name: form.name,
      slug: form.slug,
      phoneWhatsApp: form.phoneWhatsApp,
      upiId: form.upiId,
      streetAddress: form.streetAddress,
      area: form.area,
      city: form.city,
      pincode: form.pincode,
      ownerName: form.ownerName,
      ownerEmail: form.ownerEmail,
      tempPassword: form.ownerPassword,
    };
    return key === 'consentChecked' ? undefined : rawMap[key] ? msg : undefined;
  };

  const copyTextWithFeedback = async (value: string, key: 'creds' | 'password' | 'email') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormTouched(true);

    const cleanName = form.name.trim();
    const cleanSlug = normalizeSlug(form.slug || cleanName);

    if (!form.id && !createValidation.valid) {
      const firstErr = Object.values(createValidation.fieldErrors).find(Boolean);
      setFormError(firstErr || 'Please fix the highlighted fields before creating the store.');
      return;
    }

    if (!cleanName) {
      setFormError('Store name is required.');
      return;
    }
    const slugError = getSlugValidationError(cleanSlug);
    if (slugError) {
      setFormError(slugError);
      return;
    }
    const duplicate = shops.find((s) => s.slug === cleanSlug && s.id !== form.id);
    if (duplicate) {
      setFormError(`The slug "${cleanSlug}" is already assigned to ${duplicate.name}.`);
      return;
    }
    if (slugStatus !== 'available') {
      setFormError(
        slugStatus === 'checking'
          ? 'Please wait while we check slug availability.'
          : 'Please choose an available Store URL Slug before saving.'
      );
      return;
    }
    const cleanPhone = normalizeIndianMobile(form.phoneWhatsApp);
    if (!isValidPhone(cleanPhone)) {
      setFormError('Enter a valid 10-digit WhatsApp phone number.');
      return;
    }
    const upiError = getUpiValidationError(form.upiId, Boolean(form.id));
    if (upiError) {
      setFormError(upiError);
      return;
    }

    const existingShop = form.id ? shops.find((s) => s.id === form.id) : undefined;
    const ownerEmailTrimmed = form.ownerEmail.trim().toLowerCase();
    const ownerNameTrimmed = form.ownerName.trim();
    const ownerPasswordTrimmed = form.ownerPassword.trim();

    if (form.id) {
      if (!existingShop) return;
      let nextUsers: AuthUser[] | null = null;
      if (!isSupabaseConfigured) {
        if (ownerEmailTrimmed || ownerPasswordTrimmed) {
          const ownerResult = upsertShopOwnerUser(users, {
            name: ownerNameTrimmed || `${cleanName} Owner`,
            email: ownerEmailTrimmed,
            password: ownerPasswordTrimmed || undefined,
            shopSlug: cleanSlug,
            previousShopSlug: existingShop.slug,
          });
          if (ownerResult.error || !ownerResult.users) {
            setFormError(ownerResult.error || 'Could not save owner login credentials.');
            return;
          }
          nextUsers = ownerResult.users;
        } else if (existingShop.slug !== cleanSlug) {
          const existingOwner = ownerBySlug.get(existingShop.slug);
          if (existingOwner) {
            nextUsers = users.map((u) =>
              u.id === existingOwner.id ? { ...u, shopSlug: cleanSlug } : u
            );
          }
        }
      }

      const selectedPlanRec = subscriptionPlans.find((p) => p.id === form.planId);
      onUpdateShop({
        ...existingShop,
        name: cleanName,
        slug: cleanSlug,
        tagline: form.tagline.trim(),
        businessType: form.businessType,
        plan: selectedPlanRec?.billingCycle || form.plan,
        planId: selectedPlanRec?.id || form.planId || undefined,
        ownerEmail: ownerEmailTrimmed || existingShop.ownerEmail,
        ownerPhone: cleanPhone,
        phoneWhatsApp: cleanPhone,
        upiId: form.upiId.trim(),
        address: form.address.trim(),
        area: form.area.trim() || existingShop.area,
        city: form.city.trim() || existingShop.city,
        pincode: form.pincode.trim() || existingShop.pincode,
        latitude: form.latitude,
        longitude: form.longitude,
        themeColor: form.themeColor,
        themeId: form.themeId,
        heroImageUrl: form.bannerUrl.trim() || undefined,
        themeConfig: {
          ...(existingShop.themeConfig || {}),
          primaryColor: form.themeColor,
          accentColor: form.accentColor,
          bannerUrl: form.bannerUrl.trim() || undefined,
          logoUrl: form.logoUrl.trim() || undefined,
          bannerHeadline: form.bannerHeadline.trim() || undefined,
          cardStyle: form.cardStyle,
        },
        tableCount: form.businessType === 'restaurant' ? Math.max(1, form.tableCount || 6) : 0,
        deliverySettings: {
          ...existingShop.deliverySettings,
          dineInEnabled:
            form.businessType === 'restaurant'
              ? existingShop.deliverySettings.dineInEnabled || true
              : false,
        },
      });
      if (isSupabaseConfigured && onAssignShopOwner) {
        const prevOwnerEmail = ownerBySlug.get(existingShop.slug)?.email || '';
        if (ownerEmailTrimmed !== prevOwnerEmail.toLowerCase()) {
          const assignRes = await onAssignShopOwner(existingShop.id, ownerEmailTrimmed);
          if (assignRes.error) {
            setFormError(assignRes.error);
            return;
          }
        }
      }
      if (nextUsers) {
        onUsersChange(nextUsers);
      }
      setModalOpen(false);
      return;
    }

    // Create mode: strict onboarding flow with mandatory fields + temp password + welcome kit
    const fullAddress = formatFullShopAddress({
      streetAddress: form.streetAddress,
      area: form.area,
      city: form.city,
      pincode: normalizePincode(form.pincode),
    });
    const categoryLabel = form.businessType === 'restaurant' ? 'Restaurant / Cafe' : 'Retail Shop';
    const selectedPlanRec = subscriptionPlans.find((p) => p.id === form.planId);
    const newShop: Shop = {
      id: `shop-${Date.now()}`,
      slug: cleanSlug,
      name: cleanName,
      tagline:
        form.tagline.trim() ||
        (form.businessType === 'restaurant'
          ? 'Freshly prepared meals & direct table ordering'
          : 'Neighborhood essentials delivered fast'),
      businessType: form.businessType,
      themeColor: form.themeColor,
      themeId: form.themeId,
      heroImageUrl: form.bannerUrl.trim() || undefined,
      themeConfig: {
        primaryColor: form.themeColor,
        accentColor: form.accentColor,
        bannerUrl: form.bannerUrl.trim() || undefined,
        logoUrl: form.logoUrl.trim() || undefined,
        bannerHeadline: form.bannerHeadline.trim() || undefined,
        cardStyle: form.cardStyle,
      },
      ownerEmail: ownerEmailTrimmed,
      ownerPhone: cleanPhone,
      phoneWhatsApp: cleanPhone,
      upiId: form.upiId.trim() || `${cleanSlug}@upi`,
      address: fullAddress,
      area: form.area.trim(),
      city: form.city.trim(),
      pincode: normalizePincode(form.pincode),
      latitude: form.latitude,
      longitude: form.longitude,
      mustChangePassword: true,
      isOpen: true,
      status: 'active',
      plan: selectedPlanRec?.billingCycle || form.plan,
      planId: selectedPlanRec?.id || undefined,
      planExpiresAt: addDaysIso(selectedPlanRec?.durationDays || 14),
      enableTableOrdering: form.businessType === 'restaurant',
      tableCount: form.businessType === 'restaurant' ? Math.max(1, form.tableCount || 6) : 0,
      deliverySettings: {
        minOrderAmount: form.businessType === 'restaurant' ? 200 : 150,
        freeDeliveryAbove: 500,
        deliveryFeeBelowThreshold: 30,
        homeDeliveryEnabled: true,
        selfPickupEnabled: true,
        dineInEnabled: form.businessType === 'restaurant',
        estimatedTimeMinutes: 25,
      },
      loyaltySettings: {
        enabled: true,
        pointsPer100: 5,
        pointValueInr: 1,
        minPointsToRedeem: 20,
        maxRedeemPercent: 20,
      },
      createdAt: new Date().toISOString(),
    };

    if (!isSupabaseConfigured) {
      const ownerResult = upsertShopOwnerUser(users, {
        name: ownerNameTrimmed,
        email: ownerEmailTrimmed,
        password: ownerPasswordTrimmed,
        shopSlug: cleanSlug,
        mustChangePassword: true,
      });
      if (ownerResult.error || !ownerResult.users) {
        setFormError(ownerResult.error || 'Could not create owner login credentials.');
        return;
      }
      onUsersChange(ownerResult.users);
    }

    setCreatingStore(true);
    try {
      const createRes = await onAddShop(newShop, ownerEmailTrimmed, {
        ownerName: ownerNameTrimmed,
        ownerEmail: ownerEmailTrimmed,
        tempPassword: ownerPasswordTrimmed,
        categoryLabel,
        registeredAddress: fullAddress,
        mobileNumber: cleanPhone,
      });

      if (createRes && !createRes.ok) {
        setFormError(createRes.error || 'Could not create store.');
        return;
      }

      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app';
      const savedSlug = createRes?.shop?.slug || cleanSlug;
      setWelcomeKit({
        details: {
          shopName: cleanName,
          shopSlug: savedSlug,
          categoryLabel,
          ownerName: ownerNameTrimmed,
          ownerEmail: ownerEmailTrimmed,
          mobileNumber: cleanPhone,
          registeredAddress: fullAddress,
          tempPassword: ownerPasswordTrimmed,
          storefrontUrl: `${origin}/${savedSlug}`,
          ownerLoginUrl: `${origin}/${savedSlug}/login`,
        },
        shop: createRes?.shop || newShop,
        emailResult: createRes?.emailResult,
        authNotice: createRes?.authNotice,
        authCreated: createRes?.authCreated,
        authError: createRes?.authError,
        emailError: createRes?.emailError,
        smtpUserConfigured: createRes?.smtpUserConfigured,
        smtpPassConfigured: createRes?.smtpPassConfigured,
      });
    } finally {
      setCreatingStore(false);
    }
  };

  const toggleStatus = (shop: Shop) => {
    onUpdateShop({ ...shop, status: shop.status === 'active' ? 'paused' : 'active' });
  };

  const handlePlanChange = (shop: Shop, plan: SubscriptionPlan) => {
    const rec = subscriptionPlans.find((p) => p.billingCycle === plan && p.isActive);
    onUpdateShop({
      ...shop,
      plan,
      planId: rec?.id || shop.planId,
      planExpiresAt: addDaysIso(rec?.durationDays || (plan === 'yearly' ? 365 : plan === 'monthly' ? 30 : 14)),
    });
  };

  const getBadgeCount = (id: AdminTab): number | null => {
    if (id === 'approvals') return pendingApprovalCount > 0 ? pendingApprovalCount : null;
    if (id === 'stores') return shops.length;
    if (id === 'sales_agents') return salesAgents.length;
    if (id === 'qr_inventory') return qrCodes.length > 0 ? qrCodes.length : null;
    if (id === 'referrals') {
      const pending = referrals.filter((r) => r.status === 'pending' || r.status === 'eligible').length;
      return pending > 0 ? pending : null;
    }
    if (id === 'quality') {
      const low = shops.filter((s) => (s.reviewCount || 0) > 0 && (s.avgRating || 0) < 3.5).length;
      return low > 0 ? low : null;
    }
    if (id === 'themes') return THEME_TEMPLATES.length;
    if (id === 'billing') return subscriptionPlans.filter((p) => p.isActive).length;
    if (id === 'campaigns') return activeCampaignCount;
    if (id === 'support') return supportTickets.filter((t) => t.status === 'Open').length;
    if (id === 'accounts') {
      if (isSupabaseConfigured) {
        return users.some((u) => u.id === currentUser.id) ? users.length : Math.max(1, users.length);
      }
      return users.length;
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'landing' })}
              className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{t('nav.home')}</span>
            </button>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
              </span>
              <h1 className="text-sm sm:text-base font-bold text-[#111827] font-display truncate">
                <span className="sm:hidden">{t('admin.console')}</span>
                <span className="hidden sm:inline">{t('admin.superConsole')}</span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <AppearanceControls compact />
            <RealtimeLiveBadge status={realtimeStatus} />
            {!isSupabaseConfigured && (
              confirmReset ? (
                <div className="hidden md:inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemoData();
                      setConfirmReset(false);
                    }}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset Data
                </button>
              )
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1 rounded-full btn-brand-orange px-3 sm:px-5 py-1.5 sm:py-2 text-xs font-semibold shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              <span className="sm:hidden">{t('nav.add')}</span>
              <span className="hidden sm:inline">{t('nav.addStore')}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label={t('nav.logout')}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.logout')}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-[1600px] w-full mx-auto flex min-h-0">
        {/* Desktop Dark Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0F172A] text-slate-200 border-r border-slate-800">
          <div className="p-4 flex-1 flex flex-col">
            <div className="px-2 pb-4 mb-2 border-b border-white/10">
              <SnapOrderLogo size="sm" inverted />
              <div className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t('admin.platformConsole')}
              </div>
            </div>
            <nav className="space-y-1" aria-label="Admin sections">
              {NAV_ITEMS.map(({ id, labelKey, Icon }) => {
                const active = adminTab === id;
                const badge = getBadgeCount(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTab(id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FF6B00] text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0 truncate">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t(labelKey)}</span>
                    </span>
                    {badge !== null && (
                      <span
                        className={`text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full ${
                          active ? 'bg-white/25 text-white' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="mt-auto pt-4 border-t border-white/10 space-y-3">
              <div className="px-2">
                <div className="text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">
                  Signed In · Super Admin
                </div>
                <div className="mt-1 text-sm font-bold text-white truncate">{currentUser.name}</div>
                <div className="text-xs font-mono text-slate-400 truncate">{currentUser.email}</div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-red-500/20 hover:text-red-200 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Logout
              </button>
              <div className="px-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-slate-400">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'privacy' })}
                  className="hover:text-white cursor-pointer"
                >
                  Privacy
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'terms' })}
                  className="hover:text-white cursor-pointer"
                >
                  Terms
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'refund-policy' })}
                  className="hover:text-white cursor-pointer"
                >
                  Refund
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'contact' })}
                  className="hover:text-white cursor-pointer"
                >
                  Contact
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-72 max-w-[82vw] bg-[#0F172A] text-slate-100 h-full flex flex-col p-4 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <SnapOrderLogo size="sm" inverted />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close admin menu"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="mt-4 space-y-1 flex-1">
                {NAV_ITEMS.map(({ id, labelKey, Icon }) => {
                  const active = adminTab === id;
                  const badge = getBadgeCount(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold cursor-pointer ${
                        active ? 'bg-[#FF6B00] text-white' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        <span>{t(labelKey)}</span>
                      </span>
                      {badge !== null && (
                        <span className={`text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full ${active ? 'bg-white/25' : 'bg-white/10'}`}>
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
                <div className="my-3 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate({ view: 'landing' });
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  Back to Home
                </button>
                {!isSupabaseConfigured && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onResetDemoData();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    Reset Demo Data
                  </button>
                )}
              </nav>
              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <div className="px-2">
                  <div className="text-xs font-semibold text-white truncate">{currentUser.name}</div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">{currentUser.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-white/10 hover:bg-red-500/20 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Logout
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {pendingApprovalCount > 0 && adminTab !== 'approvals' && (
            <div className="mb-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-amber-950">
                <Clock className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
                <span>
                  {pendingApprovalCount} store submission{pendingApprovalCount > 1 ? 's' : ''} from Sales Agents waiting for your approval.
                </span>
              </div>
              <button
                type="button"
                onClick={() => selectTab('approvals')}
                className="rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] text-white px-4 py-2 text-xs font-bold shrink-0 cursor-pointer"
              >
                Review Pending Approvals ({pendingApprovalCount})
              </button>
            </div>
          )}

          {adminTab === 'overview' && (
            <AdminOverviewTab
              shops={shops}
              orders={orders}
              campaigns={campaigns}
              onSwitchTab={selectTab}
            />
          )}

          {adminTab === 'approvals' && (
            <AdminApprovalsTab
              shops={shops}
              agents={salesAgents}
              onApproveStore={
                onApproveStore ||
                (async () => ({ ok: false, error: 'Approval handler unavailable.' }))
              }
              onRejectStore={onRejectStore || (async () => {})}
              onResendWelcomeEmail={onResendWelcomeEmail}
            />
          )}

          {adminTab === 'sales_agents' && (
            <AdminSalesAgentsTab
              agents={salesAgents}
              shops={shops}
              onCreateAgent={
                onCreateAgent ||
                (async () => {
                  throw new Error('Create agent handler unavailable.');
                })
              }
              onUpdateAgent={
                onUpdateAgent ||
                (async (a) => a)
              }
              onDeleteAgent={onDeleteAgent}
              onResendInviteEmail={onResendInviteEmail}
            />
          )}

          {adminTab === 'qr_inventory' && (
            <AdminQrInventoryTab
              qrCodes={qrCodes}
              shops={shops}
              adminUserId={currentUser.id}
              migrationMissing={qrMigrationMissing}
              siteBaseUrl={
                (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SITE_URL
              }
              onQrCodesChange={onQrCodesChange || (() => {})}
              onRefresh={onRefreshQrCodes}
              tableQrCodes={tableQrCodes}
              tableQrMigrationMissing={tableQrMigrationMissing}
              onTableQrCodesChange={onTableQrCodesChange}
            />
          )}

          {adminTab === 'referrals' && (
            <AdminReferralsTab
              shops={shops}
              settings={referralSettings}
              referrals={referrals}
              onSaveSettings={
                onSaveReferralSettings ||
                (async () => ({ ok: false, error: 'Referral settings handler unavailable.' }))
              }
              onUpdateReferral={
                onUpdateReferral ||
                (async () => ({ ok: false, error: 'Referral update handler unavailable.' }))
              }
            />
          )}

          {adminTab === 'quality' && (
            <AdminQualityReviewsTab
              shops={shops}
              reviews={storeReviews}
              notices={improvementNotices}
              adminEmail={currentUser.email}
              onDeleteReview={onDeleteReview || (async () => {})}
              onSendNotice={
                onSendNotice ||
                (async () => {
                  throw new Error('Send notice handler unavailable.');
                })
              }
            />
          )}

          {adminTab === 'campaigns' && (
            <CampaignsManager
              shops={shops}
              products={products}
              campaigns={campaigns}
              onAddCampaign={onAddCampaign}
              onUpdateCampaign={onUpdateCampaign}
              onDeleteCampaign={onDeleteCampaign}
              onNavigate={onNavigate}
            />
          )}

          {adminTab === 'themes' && (
            <AdminThemesTab shops={shops} onUpdateShop={onUpdateShop} />
          )}

          {adminTab === 'billing' && (
            <AdminBillingTab
              shops={shops}
              plans={subscriptionPlans}
              payments={subscriptionPayments}
              onSavePlan={onSaveSubscriptionPlan}
              onUpdateShop={onUpdateShop}
            />
          )}

          {adminTab === 'support' && (
            <AdminSupportDeskTab
              shops={shops}
              tickets={supportTickets}
              auditLogs={emailAuditLogs}
              onUpdateTicket={
                onUpdateSupportTicket || (async () => {})
              }
              onApproveEmailChange={(ticket) => {
                const matched = shops.find(
                  (s) => s.id === ticket.storeId || s.slug === ticket.storeSlug
                );
                if (!matched) return;
                const currentOwnerEmail =
                  ownerBySlug.get(matched.slug)?.email || matched.ownerEmail || ticket.ownerEmail;
                setEmailModalTarget({
                  shop: matched,
                  currentEmail: currentOwnerEmail,
                  initialNewEmail: ticket.requestedNewEmail || '',
                  initialReason: `Approved from Support Ticket #${ticket.ticketCode}`,
                });
              }}
            />
          )}

          {adminTab === 'setup_guide' && <SetupGuideTab shops={shops} isAdminView />}

          {adminTab === 'brand_settings' && <AdminBrandSettingsTab />}

          {adminTab === 'settings' && (
            <AdminSiteSettingsTab
              siteSettings={siteSettings}
              onSaveSiteSettings={
                onSaveSiteSettings || (() => Promise.resolve())
              }
              onNavigate={onNavigate}
            />
          )}

          {adminTab === 'accounts' && (
            <AdminAccountsTab
              users={users}
              currentUser={currentUser}
              accountsLoading={accountsLoading}
              accountsRpcMissing={accountsRpcMissing}
              accountsError={accountsError}
              onRefreshAccounts={onRefreshAccounts}
              onUsersChange={onUsersChange}
              onCurrentUserChange={onCurrentUserChange}
              onSignOut={onSignOut}
            />
          )}

          {adminTab === 'stores' && managedShop && (
            <AdminManageStorePanel
              shop={managedShop}
              orders={orders}
              subscriptionPlans={subscriptionPlans}
              onBack={() => setManagedShopId(null)}
              onUpdateShop={onUpdateShop}
              onOpenStorefront={(slug) => onNavigate({ view: 'storefront', shopSlug: slug })}
              onNotify={(title, description, variant) =>
                showToast({ title, description, variant: variant || 'info' })
              }
            />
          )}

          {adminTab === 'stores' && !managedShop && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
                    Stores &amp; Tenants
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                    {activeStores} active · {shops.length - activeStores} inactive · {storeFilterCounts.no_qr} without QR linked
                  </p>
                </div>
              </div>

              {/* Clean Search & Quick Filter Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <label htmlFor="admin-shop-search" className="sr-only">
                    Search stores by name, phone, or QR ID
                  </label>
                  <input
                    id="admin-shop-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search store name, phone, or QR ID..."
                    className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-[#FF6B00]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear store search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Store quick filters">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'active', label: 'Active' },
                      { id: 'no_qr', label: 'No QR' },
                      { id: 'restaurant', label: 'Restaurant' },
                      { id: 'kirana', label: 'Kirana' },
                    ] as const
                  ).map((chip) => {
                    const isSelected = storeQuickFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setStoreQuickFilter(chip.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                          isSelected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {chip.label} ({storeFilterCounts[chip.id]})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Responsive Card Grid Layout */}
              {filteredShops.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white py-14 px-6 text-center space-y-2">
                  <Store className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-800">
                    No stores match your filter
                  </p>
                  <p className="text-xs text-slate-500">
                    Try clearing your search or switching filter tabs, or add a new store.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredShops.map((shop) => {
                    const stats = orderCountByShop.get(shop.id) || { count: 0, revenue: 0 };
                    const owner = ownerBySlug.get(shop.slug);
                    const linkedQrs = activeQrByStore.get(shop.id) || [];
                    const primaryQr = linkedQrs[0] || null;
                    const categoryLabel = getStoreCategoryBadgeLabel(shop);
                    const statusInfo = getStoreDisplayStatus(shop);
                    const subSummary = formatStoreSubscriptionSummary(shop);
                    const locationSummary = formatStoreLocationSummary(shop);

                    const statusBadgeClass =
                      statusInfo.key === 'active'
                        ? 'bg-[#ECFDF5] text-[#065F46] border-emerald-200'
                        : statusInfo.key === 'pending'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : statusInfo.key === 'banned' || statusInfo.key === 'rejected'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200';

                    return (
                      <article
                        key={shop.id}
                        className="rounded-2xl bg-white border border-slate-200 hover:border-slate-300 transition-colors p-4 flex flex-col gap-3.5"
                      >
                        {/* Header: Logo, Store Name, Category, Status Pill */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <StoreAvatar
                              shop={shop}
                              sizeClass="w-11 h-11"
                              roundedClass="rounded-xl"
                              textClass="text-sm"
                            />
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-slate-900 truncate">
                                {shop.name}
                              </h3>
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                                <span className="font-medium text-slate-700">{categoryLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono truncate">/{shop.slug}</span>
                              </div>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 ${statusBadgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                        </div>

                        {/* Owner, Phone, City/Address */}
                        <div className="space-y-1.5 text-xs text-slate-600">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-slate-800">
                              {owner?.name || shop.ownerEmail || 'Owner not linked'}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 shrink-0">
                              <Phone className="w-3 h-3 text-slate-400" aria-hidden="true" />
                              {shop.phoneWhatsApp || shop.ownerPhone || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">{locationSummary}</span>
                          </div>
                        </div>

                        {/* Quick Stats Strip (flat hairline divider, zero nested cards) */}
                        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-xs">
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">Linked QR</div>
                            {primaryQr ? (
                              <div className="font-mono font-bold text-[#065F46] truncate mt-0.5" title={linkedQrs.map((q) => q.code).join(', ')}>
                                {primaryQr.code}
                                {linkedQrs.length > 1 ? ` +${linkedQrs.length - 1}` : ''}
                              </div>
                            ) : (
                              <div className="text-[11px] font-semibold text-amber-700 mt-0.5 truncate">
                                No QR Linked
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">Orders</div>
                            <div className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                              {stats.count}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">Plan</div>
                            <div
                              className={`text-[11px] font-semibold truncate mt-0.5 ${
                                subSummary.isExpired ? 'text-red-600' : 'text-slate-900'
                              }`}
                            >
                              {subSummary.label}
                            </div>
                          </div>
                        </div>

                        {/* Assign / Reassign Sales Partner */}
                        {salesAgents.length > 0 && (
                          <div className="pt-2.5 border-t border-slate-100 space-y-1">
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Sales Partner
                            </label>
                            <SearchableSelect
                              value={shop.onboardedByAgentId || ''}
                              onChange={(nextAgentId) => {
                                onUpdateShop({
                                  ...shop,
                                  onboardedByAgentId: nextAgentId || undefined,
                                });
                                const partnerName =
                                  salesAgents.find((a) => a.id === nextAgentId)?.name || 'Unassigned';
                                showToast({
                                  title: 'Sales Partner Updated',
                                  description: `${shop.name} assigned to ${partnerName}.`,
                                  variant: 'success',
                                });
                              }}
                              options={[
                                { value: '', label: 'Unassigned' },
                                ...salesAgents.map((a) => ({
                                  value: a.id,
                                  label: a.name,
                                  subtitle: a.referralCode || a.email,
                                })),
                              ]}
                              placeholder="Assign sales partner..."
                              searchPlaceholder="Search partner..."
                            />
                          </div>
                        )}

                        {/* Compact Secondary Admin Utilities */}
                        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onNavigate({ view: 'storefront', shopSlug: shop.slug })}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              aria-label={`Open ${shop.name} storefront`}
                              title="Open Storefront"
                            >
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(shop)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              aria-label={`Edit ${shop.name}`}
                              title="Edit Store"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEmailModalTarget({
                                  shop,
                                  currentEmail: owner?.email || shop.ownerEmail || '',
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#FF6B00] hover:bg-[#FFF5EB] cursor-pointer"
                              aria-label={`Edit email for ${shop.name}`}
                              title="Update Owner Email"
                            >
                              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setGuideDrawer({
                                  open: true,
                                  category: shop.businessType === 'restaurant' ? 'restaurant' : 'retail',
                                  shopSlug: shop.slug,
                                  shopName: shop.name,
                                  phone: shop.phoneWhatsApp || '',
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#FF6B00] hover:bg-[#FFF5EB] cursor-pointer"
                              aria-label={`View setup guide for ${shop.name}`}
                              title="Setup & Printer Steps"
                            >
                              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={resendingWelcomeId === shop.id}
                              onClick={async () => {
                                if (!onResendWelcomeEmail) return;
                                setResendingWelcomeId(shop.id);
                                try {
                                  await onResendWelcomeEmail(shop);
                                } finally {
                                  setResendingWelcomeId(null);
                                }
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#0C831F] hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                              aria-label={`Resend welcome email for ${shop.name}`}
                              title="Resend Welcome Email"
                            >
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            {shop.businessType === 'restaurant' && (
                              <button
                                type="button"
                                onClick={() => setTableQrModalShopId(shop.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#FED7AA] bg-[#FFF5EB] hover:bg-orange-100 text-[#C2410C] px-2 py-1 text-[11px] font-bold cursor-pointer"
                                title="Manage Restaurant Table QR Codes"
                              >
                                <QrCode className="w-3 h-3" aria-hidden="true" />
                                Table QRs
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            {shop.isBanned ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateShop({
                                    ...shop,
                                    isBanned: false,
                                    banReason: '',
                                    status: 'active',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[#0C831F] hover:bg-emerald-50 cursor-pointer"
                              >
                                Unban
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setBanStoreTarget(shop);
                                  setBanStoreReason(shop.banReason || '');
                                  setBanStoreError('');
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                aria-label={`Ban ${shop.name}`}
                                title="Ban / Suspend Store"
                              >
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleStatus(shop)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              aria-label={`${shop.status === 'active' ? 'Pause' : 'Activate'} ${shop.name}`}
                              title={shop.status === 'active' ? 'Pause Store' : 'Activate Store'}
                            >
                              {shop.status === 'active' ? (
                                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Card Footer: Required 3 Primary Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 mt-auto">
                          <button
                            type="button"
                            onClick={() => setManagedShopId(shop.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <Store className="w-3.5 h-3.5" aria-hidden="true" />
                            View / Manage
                          </button>
                          {primaryQr ? (
                            <button
                              type="button"
                              onClick={() => setQrUnlinkTarget(primaryQr)}
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 px-2.5 py-2 text-xs font-semibold text-amber-800 whitespace-nowrap cursor-pointer transition-colors"
                              title={`Unlink QR ${primaryQr.code}`}
                            >
                              <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                              Unlink QR
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setQrLinkTargetShopId(shop.id)}
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-2 text-xs font-semibold text-[#065F46] whitespace-nowrap cursor-pointer transition-colors"
                            >
                              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Link QR
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(shop.id)}
                            aria-label={`Delete Store ${shop.name}`}
                            title="Delete Store"
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-white hover:bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Delete</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Tenant Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shop-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <h2 id="shop-modal-title" className="text-lg font-bold text-slate-900">
                {welcomeKit
                  ? 'Store Created — Welcome Kit'
                  : form.id
                    ? 'Edit Store'
                    : 'Add New Store / Restaurant'}
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const isRest = form.businessType === 'restaurant';
                    setGuideDrawer({
                      open: true,
                      category: isRest ? 'restaurant' : 'retail',
                      shopSlug: welcomeKit?.details.shopSlug || form.slug || '',
                      shopName: welcomeKit?.details.shopName || form.name || '',
                      phone:
                        welcomeKit?.details.mobileNumber || form.phoneWhatsApp || '',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-[#FFF5EB] px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-[#C2410C] hover:bg-[#FFEDD5] cursor-pointer whitespace-nowrap"
                  data-testid="open-setup-guide-modal-btn"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">View Setup &amp; Printer Steps</span>
                  <span className="sm:hidden">Setup Guide</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEmailPreviewOpen(false);
                  }}
                  aria-label="Close modal"
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {welcomeKit ? (
              <div className="mt-5 space-y-5" data-testid="admin-welcome-kit">
                <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-[#065F46]">
                      {welcomeKit.details.shopName} is live!
                    </h3>
                    <p className="text-xs text-[#065F46] mt-0.5 leading-relaxed">
                      {welcomeKit.emailResult?.note ||
                        'Branded Welcome Email & onboarding credentials are ready below.'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          welcomeKit.authCreated
                            ? 'bg-[#0C831F] text-white'
                            : welcomeKit.authError
                              ? 'bg-red-100 text-red-800 border border-red-200'
                              : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {welcomeKit.authCreated
                          ? 'Auth Account Created'
                          : welcomeKit.authError
                            ? `Auth Error: ${welcomeKit.authError.slice(0, 60)}`
                            : 'Auth Setup Ready'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          welcomeKit.emailResult?.sent
                            ? 'bg-[#0C831F] text-white'
                            : 'bg-red-100 text-red-800 border border-red-200'
                        }`}
                      >
                        <Mail className="w-3 h-3" aria-hidden="true" />
                        {welcomeKit.emailResult?.sent
                          ? `✅ Welcome Email Sent to ${welcomeKit.details.ownerEmail}`
                          : 'Welcome Email Not Sent'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                        <KeyRound className="w-3 h-3" aria-hidden="true" />
                        Password Change Forced on 1st Login
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setGuideDrawer({
                          open: true,
                          category:
                            form.businessType === 'restaurant'
                              ? 'restaurant'
                              : 'retail',
                          shopSlug: welcomeKit.details.shopSlug,
                          shopName: welcomeKit.details.shopName,
                          phone: welcomeKit.details.mobileNumber,
                        })
                      }
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white border border-emerald-200 hover:border-[#FF6B00] hover:bg-[#FFF5EB] px-3 py-1.5 text-xs font-bold text-[#111827] cursor-pointer transition-colors"
                      data-testid="open-setup-guide-welcome-btn"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                      <span>View Setup &amp; Printer Steps</span>
                    </button>
                  </div>
                </div>

                {!welcomeKit.emailResult?.sent && (
                  <div
                    role="alert"
                    className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900 space-y-2"
                    data-testid="welcome-email-error-box"
                  >
                    <div className="font-bold text-red-800">
                      Welcome Email Error (exact server response):
                    </div>
                    <p className="font-mono text-[11px] leading-relaxed break-words bg-white/80 border border-red-100 rounded-lg px-2.5 py-2 text-red-800">
                      {welcomeKit.emailError ||
                        welcomeKit.emailResult?.note ||
                        'Email delivery did not complete. Check Supabase Edge Function logs for [SMTP_ERROR].'}
                    </p>
                    {(typeof welcomeKit.smtpUserConfigured === 'boolean' ||
                      typeof welcomeKit.smtpPassConfigured === 'boolean') && (
                      <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                        <span
                          className={`rounded-full px-2 py-0.5 border ${
                            welcomeKit.smtpUserConfigured
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-red-100 border-red-300 text-red-900'
                          }`}
                        >
                          SMTP_USER: {welcomeKit.smtpUserConfigured ? 'Configured' : 'Missing'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 border ${
                            welcomeKit.smtpPassConfigured
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-red-100 border-red-300 text-red-900'
                          }`}
                        >
                          SMTP_PASS: {welcomeKit.smtpPassConfigured ? 'Configured' : 'Missing'}
                        </span>
                      </div>
                    )}
                    {onResendWelcomeEmail && welcomeKit.shop && (
                      <div className="pt-0.5">
                        <button
                          type="button"
                          disabled={retryingWelcomeEmail}
                          onClick={async () => {
                            if (!welcomeKit.shop) return;
                            setRetryingWelcomeEmail(true);
                            try {
                              const retryRes = await onResendWelcomeEmail(welcomeKit.shop, {
                                tempPassword: welcomeKit.details.tempPassword,
                              });
                              setWelcomeKit((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      emailError: retryRes.emailSent
                                        ? undefined
                                        : retryRes.emailError || retryRes.note,
                                      smtpUserConfigured:
                                        retryRes.smtpUserConfigured ?? prev.smtpUserConfigured,
                                      smtpPassConfigured:
                                        retryRes.smtpPassConfigured ?? prev.smtpPassConfigured,
                                      emailResult: prev.emailResult
                                        ? {
                                            ...prev.emailResult,
                                            sent: retryRes.emailSent,
                                            note: retryRes.note,
                                          }
                                        : undefined,
                                    }
                                  : prev
                              );
                            } finally {
                              setRetryingWelcomeEmail(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] disabled:opacity-60 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                          data-testid="retry-welcome-email-btn"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${retryingWelcomeEmail ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          {retryingWelcomeEmail
                            ? 'Retrying Welcome Email...'
                            : '🔄 Retry Send Welcome Email'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {welcomeKit.authNotice && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
                    {welcomeKit.authNotice}
                  </div>
                )}

                {/* One-time Credentials Box */}
                <div className="rounded-2xl border border-slate-200 bg-[#F9FAFB] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      One-Time Onboarding Credentials
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        copyTextWithFeedback(
                          buildWelcomeCredentialsText(welcomeKit.details),
                          'creds'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedKey === 'creds' ? (
                        <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === 'creds' ? 'Copied!' : 'Copy Credentials'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">Live Store URL</span>
                      <a
                        href={welcomeKit.details.storefrontUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono font-semibold text-[#FF6B00] hover:underline break-all"
                      >
                        {welcomeKit.details.storefrontUrl}
                      </a>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Owner Login URL</span>
                      <a
                        href={welcomeKit.details.ownerLoginUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono font-semibold text-slate-900 hover:underline break-all"
                      >
                        {welcomeKit.details.ownerLoginUrl}
                      </a>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Owner Email</span>
                      <span className="font-mono font-semibold text-slate-900 break-all">
                        {welcomeKit.details.ownerEmail}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Temporary Password</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                          {showTempPassword
                            ? welcomeKit.details.tempPassword
                            : '•••••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowTempPassword((v) => !v)}
                          aria-label={showTempPassword ? 'Hide password' : 'Show password'}
                          className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showTempPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyTextWithFeedback(welcomeKit.details.tempPassword, 'password')
                          }
                          aria-label="Copy temporary password"
                          className="p-1 text-slate-500 hover:text-[#0C831F] cursor-pointer"
                        >
                          {copiedKey === 'password' ? (
                            <Check className="w-3.5 h-3.5 text-[#0C831F]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons: WhatsApp + Email Preview / Copy / Gmail */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={buildWelcomeWhatsAppUrl(welcomeKit.details)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096918] px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Send Welcome Details on WhatsApp</span>
                  </a>
                  <a
                    href={buildGmailComposeUrl({
                      to: welcomeKit.details.ownerEmail,
                      subject:
                        welcomeKit.emailResult?.rendered.subject ||
                        `Welcome to Duklo — ${welcomeKit.details.shopName} is live!`,
                      body:
                        welcomeKit.emailResult?.rendered.text ||
                        buildWelcomeCredentialsText(welcomeKit.details),
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition-colors"
                  >
                    <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Open in Gmail</span>
                  </a>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    {welcomeKit.emailResult?.rendered && (
                      <button
                        type="button"
                        onClick={() => setEmailPreviewOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        {emailPreviewOpen ? 'Hide Email Preview' : 'Preview Email'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        copyTextWithFeedback(
                          welcomeKit.emailResult?.rendered.text ||
                            buildWelcomeCredentialsText(welcomeKit.details),
                          'email'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedKey === 'email' ? (
                        <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedKey === 'email' ? 'Email Body Copied' : 'Copy Email Body'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setEmailPreviewOpen(false);
                    }}
                    className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Done
                  </button>
                </div>

                {emailPreviewOpen && welcomeKit.emailResult?.rendered.html && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700 flex items-center justify-between gap-2">
                      <span className="truncate">
                        Subject: {welcomeKit.emailResult.rendered.subject}
                      </span>
                      <span className="text-slate-500 shrink-0">Sandboxed Preview</span>
                    </div>
                    <iframe
                      title="Welcome Email Preview"
                      sandbox=""
                      srcDoc={welcomeKit.emailResult.rendered.html}
                      className="w-full h-[420px] bg-white border-0"
                    />
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="shop-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Store Name *
                  </label>
                  <input
                    id="shop-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: prev.id ? prev.slug : sanitizeSlugTyping(nextName),
                      }));
                    }}
                    placeholder="e.g. Gupta Sweets"
                    className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00] ${
                      showFieldError('name') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                    }`}
                  />
                  {showFieldError('name') && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">{showFieldError('name')}</p>
                  )}
                </div>

                <div>
                  <SlugAvailabilityInput
                    id="shop-slug"
                    label="Store URL Slug *"
                    value={form.slug}
                    storeName={form.name}
                    city={form.city}
                    onChange={(nextSlug) => setForm((prev) => ({ ...prev, slug: nextSlug }))}
                    currentStoreId={form.id || null}
                    localShops={shops}
                    onStatusChange={setSlugStatus}
                    placeholder="gupta-sweets"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="shop-tagline" className="block text-xs font-semibold text-slate-700 mb-1">
                  Tagline
                </label>
                <input
                  id="shop-tagline"
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm((prev) => ({ ...prev, tagline: e.target.value }))}
                  placeholder="Fresh mithai, namkeen & party boxes"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="shop-type" className="block text-xs font-semibold text-slate-700 mb-1">
                    Business Type
                  </label>
                  <select
                    id="shop-type"
                    value={form.businessType}
                    onChange={(e) => {
                      const nextType = e.target.value as BusinessType;
                      const defTheme = getDefaultThemeForBusinessType(nextType);
                      setForm((prev) => ({
                        ...prev,
                        businessType: nextType,
                        themeId: prev.id ? prev.themeId : defTheme.id,
                        themeColor: prev.id ? prev.themeColor : defTheme.primaryColor,
                        accentColor: prev.id ? prev.accentColor : defTheme.accentColor,
                        tableCount: nextType === 'restaurant' ? Math.max(4, prev.tableCount || 6) : 0,
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                  >
                    <option value="retail">Retail Shop</option>
                    <option value="restaurant">Restaurant / Cafe</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="shop-plan" className="block text-xs font-semibold text-slate-700 mb-1">
                    Subscription Plan
                  </label>
                  <SearchableSelect
                    id="shop-plan"
                    value={form.planId || form.plan}
                    onChange={(val) => {
                      const matched = subscriptionPlans.find((p) => p.id === val);
                      if (matched) {
                        setForm((prev) => ({
                          ...prev,
                          planId: matched.id,
                          plan: matched.billingCycle,
                        }));
                      } else {
                        setForm((prev) => ({
                          ...prev,
                          planId: '',
                          plan: val as SubscriptionPlan,
                        }));
                      }
                    }}
                    placeholder="Select subscription plan"
                    searchPlaceholder="Search plan by name or billing cycle..."
                    options={
                      subscriptionPlans.length > 0
                        ? subscriptionPlans.map((p) => ({
                            value: p.id,
                            label: p.name,
                            subtitle: `${formatINR(p.priceInr)} / ${p.billingCycle}`,
                            keywords: [p.billingCycle, p.id],
                          }))
                        : [
                            { value: 'trial', label: 'Trial' },
                            { value: 'monthly', label: 'Monthly' },
                            { value: 'yearly', label: 'Yearly' },
                          ]
                    }
                    triggerClassName="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>

                <div>
                  <label htmlFor="shop-color" className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Theme Color
                  </label>
                  <input
                    id="shop-color"
                    type="color"
                    value={form.themeColor}
                    onChange={(e) => setForm((prev) => ({ ...prev, themeColor: e.target.value }))}
                    className="w-full h-9 rounded-lg border border-slate-200 px-1 py-1 bg-white cursor-pointer"
                  />
                </div>
              </div>

              {/* Theme Template Picker + Live Mini Preview */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Storefront Theme &amp; Layout
                  </h3>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, cardStyle: 'grid' }))}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                        form.cardStyle === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <LayoutGrid className="w-3 h-3" aria-hidden="true" />
                      Grid
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, cardStyle: 'list' }))}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                        form.cardStyle === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <List className="w-3 h-3" aria-hidden="true" />
                      List
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {THEME_TEMPLATES.slice(0, 8).map((tpl) => {
                    const selected = form.themeId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            themeId: tpl.id,
                            themeColor: tpl.primaryColor,
                            accentColor: tpl.accentColor,
                            cardStyle: tpl.cardStyle,
                          }))
                        }
                        className={`shrink-0 w-28 rounded-lg border p-2 text-left cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#FF6B00] ring-2 ring-[#FF6B00]/20 bg-[#FFF7ED]'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div
                          className="h-5 rounded-md mb-1.5"
                          style={{
                            background: `linear-gradient(135deg, ${tpl.primaryColor} 0%, ${tpl.accentColor} 100%)`,
                          }}
                        />
                        <div className="text-[10px] font-bold text-slate-900 truncate">{tpl.name}</div>
                        <div className="text-[9px] text-slate-500 capitalize">
                          {tpl.category} · {tpl.cardStyle}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-3">
                  <ImageUploadCameraField
                    inputId="shop-logo-url"
                    label="Store Logo"
                    helperText="Square logo (400×400 px recommended, PNG/JPG/WebP, max 2 MB)"
                    value={form.logoUrl}
                    onChange={(nextUrl) => setForm((p) => ({ ...p, logoUrl: nextUrl }))}
                    folder="logos"
                    ownerSlug={form.id || form.slug || form.name || 'new-store'}
                    shape="square"
                    maxBytes={2 * 1024 * 1024}
                    compact
                  />
                  <ImageUploadCameraField
                    inputId="shop-banner-url"
                    label="Store Banner / Hero Image"
                    helperText="Wide banner (1200×400 px recommended, PNG/JPG/WebP, max 5 MB)"
                    value={form.bannerUrl}
                    onChange={(nextUrl) => setForm((p) => ({ ...p, bannerUrl: nextUrl }))}
                    folder="banners"
                    ownerSlug={form.id || form.slug || form.name || 'new-store'}
                    shape="banner"
                    maxBytes={5 * 1024 * 1024}
                    compact
                  />
                  <div>
                    <label htmlFor="shop-banner-headline" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Banner Headline
                    </label>
                    <input
                      id="shop-banner-headline"
                      type="text"
                      value={form.bannerHeadline}
                      onChange={(e) => setForm((p) => ({ ...p, bannerHeadline: e.target.value }))}
                      placeholder="Optional hero headline"
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                </div>

                <MiniStorePreview
                  compact
                  storeName={form.name}
                  tagline={form.tagline}
                  theme={resolveShopTheme({
                    businessType: form.businessType,
                    themeColor: form.themeColor,
                    themeId: form.themeId,
                    heroImageUrl: form.bannerUrl.trim() || undefined,
                    themeConfig: {
                      primaryColor: form.themeColor,
                      accentColor: form.accentColor,
                      bannerUrl: form.bannerUrl.trim() || undefined,
                      logoUrl: form.logoUrl.trim() || undefined,
                      bannerHeadline: form.bannerHeadline.trim() || undefined,
                      cardStyle: form.cardStyle,
                    },
                  })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="shop-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile / WhatsApp Number *
                  </label>
                  <input
                    id="shop-phone"
                    type="tel"
                    required
                    value={form.phoneWhatsApp}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        phoneWhatsApp: e.target.value,
                      }))
                    }
                    onBlur={() =>
                      setForm((prev) => ({
                        ...prev,
                        phoneWhatsApp: normalizeIndianMobile(prev.phoneWhatsApp),
                      }))
                    }
                    placeholder="9876543210 (or +91...)"
                    className={`w-full rounded-lg border px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00] ${
                      showFieldError('phoneWhatsApp') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                    }`}
                  />
                  {showFieldError('phoneWhatsApp') && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {showFieldError('phoneWhatsApp')}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="shop-upi" className="block text-xs font-semibold text-slate-700 mb-1">
                    UPI ID
                  </label>
                  <input
                    id="shop-upi"
                    type="text"
                    value={form.upiId}
                    onChange={(e) => setForm((prev) => ({ ...prev, upiId: e.target.value }))}
                    placeholder="store@okaxis"
                    className={`w-full rounded-lg border px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00] ${
                      showFieldError('upiId') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                    }`}
                  />
                  {showFieldError('upiId') && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {showFieldError('upiId')}
                    </p>
                  )}
                </div>
              </div>

              {form.id ? (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <GpsLocationDetector
                    compact
                    latitude={form.latitude}
                    longitude={form.longitude}
                    onDetected={(res) =>
                      setForm((prev) => ({
                        ...prev,
                        latitude: typeof res.latitude === 'number' ? res.latitude : prev.latitude,
                        longitude: typeof res.longitude === 'number' ? res.longitude : prev.longitude,
                        address: res.fullAddress || prev.address,
                        streetAddress: res.fullAddress || prev.streetAddress,
                        area: res.area || prev.area,
                        city: res.city || prev.city,
                        pincode: res.pincode || prev.pincode,
                      }))
                    }
                  />
                  <div>
                    <label htmlFor="shop-address" className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Address / Street &amp; Landmark
                    </label>
                    <input
                      id="shop-address"
                      type="text"
                      value={form.address}
                      onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                      placeholder="Shop 5, Sector 18 Market"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="shop-edit-area" className="block text-xs font-semibold text-slate-700 mb-1">
                        Area / Locality
                      </label>
                      <input
                        id="shop-edit-area"
                        type="text"
                        value={form.area}
                        onChange={(e) => setForm((prev) => ({ ...prev, area: e.target.value }))}
                        placeholder="Indiranagar"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                      />
                    </div>
                    <div>
                      <label htmlFor="shop-edit-city" className="block text-xs font-semibold text-slate-700 mb-1">
                        City
                      </label>
                      <input
                        id="shop-edit-city"
                        type="text"
                        value={form.city}
                        onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                        placeholder="Bengaluru"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                      />
                    </div>
                    <div>
                      <label htmlFor="shop-edit-pincode" className="block text-xs font-semibold text-slate-700 mb-1">
                        Pincode
                      </label>
                      <input
                        id="shop-edit-pincode"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={form.pincode}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, pincode: normalizePincode(e.target.value) }))
                        }
                        placeholder="560038"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Full Shop Address &amp; GPS Location *
                  </h3>
                  <GpsLocationDetector
                    compact
                    latitude={form.latitude}
                    longitude={form.longitude}
                    onDetected={(res) =>
                      setForm((prev) => ({
                        ...prev,
                        latitude: typeof res.latitude === 'number' ? res.latitude : prev.latitude,
                        longitude: typeof res.longitude === 'number' ? res.longitude : prev.longitude,
                        streetAddress: res.fullAddress || prev.streetAddress,
                        area: res.area || prev.area,
                        city: res.city || prev.city,
                        pincode: res.pincode || prev.pincode,
                      }))
                    }
                  />
                  <div>
                    <label htmlFor="shop-street" className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Address / Street &amp; Landmark *
                    </label>
                    <input
                      id="shop-street"
                      type="text"
                      required
                      value={form.streetAddress}
                      onChange={(e) => setForm((prev) => ({ ...prev, streetAddress: e.target.value }))}
                      placeholder="Shop 12, Sector 18 Market"
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00] ${
                        showFieldError('streetAddress') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                      }`}
                    />
                    {showFieldError('streetAddress') && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {showFieldError('streetAddress')}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="shop-area" className="block text-xs font-semibold text-slate-700 mb-1">
                        Area / Locality *
                      </label>
                      <input
                        id="shop-area"
                        type="text"
                        required
                        value={form.area}
                        onChange={(e) => setForm((prev) => ({ ...prev, area: e.target.value }))}
                        placeholder="Indiranagar"
                        className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00] ${
                          showFieldError('area') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                        }`}
                      />
                      {showFieldError('area') && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {showFieldError('area')}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="shop-city" className="block text-xs font-semibold text-slate-700 mb-1">
                        City *
                      </label>
                      <input
                        id="shop-city"
                        type="text"
                        required
                        value={form.city}
                        onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                        placeholder="Bengaluru"
                        className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00] ${
                          showFieldError('city') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                        }`}
                      />
                      {showFieldError('city') && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {showFieldError('city')}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="shop-pincode" className="block text-xs font-semibold text-slate-700 mb-1">
                        Pincode *
                      </label>
                      <input
                        id="shop-pincode"
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={6}
                        value={form.pincode}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, pincode: normalizePincode(e.target.value) }))
                        }
                        placeholder="560038"
                        className={`w-full rounded-lg border px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00] ${
                          showFieldError('pincode') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                        }`}
                      />
                      {showFieldError('pincode') && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {showFieldError('pincode')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {form.businessType === 'restaurant' && (
                <div>
                  <label htmlFor="shop-tables" className="block text-xs font-semibold text-slate-700 mb-1">
                    Number of Dine-In Tables
                  </label>
                  <input
                    id="shop-tables"
                    type="number"
                    min={1}
                    max={50}
                    value={form.tableCount}
                    onChange={(e) => setForm((prev) => ({ ...prev, tableCount: Number(e.target.value) }))}
                    className="w-32 rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {form.id
                      ? isSupabaseConfigured
                        ? 'Assign Store Owner (Supabase Auth)'
                        : 'Owner Login Credentials'
                      : 'Owner Account & Temporary Password *'}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {form.id
                      ? isSupabaseConfigured
                        ? 'Enter the email of an existing Supabase Auth user to link them as this store owner.'
                        : 'Update owner name, email, or reset password.'
                      : 'A strong temporary password is generated automatically. The owner will be forced to change it on first login.'}
                  </p>
                </div>

                {form.id && isSupabaseConfigured ? (
                  <div>
                    <label htmlFor="owner-email" className="block text-xs font-semibold text-slate-700 mb-1">
                      Owner Account Email
                    </label>
                    <input
                      id="owner-email"
                      type="email"
                      list="supabase-owner-emails"
                      value={form.ownerEmail}
                      onChange={(e) => setForm((prev) => ({ ...prev, ownerEmail: e.target.value }))}
                      placeholder="owner@yourstore.com"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                    />
                    <datalist id="supabase-owner-emails">
                      {users.map((u) => (
                        <option key={u.id} value={u.email}>
                          {u.name}
                        </option>
                      ))}
                    </datalist>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="owner-name" className="block text-xs font-semibold text-slate-700 mb-1">
                          Owner Full Name {!form.id && '*'}
                        </label>
                        <input
                          id="owner-name"
                          type="text"
                          required={!form.id}
                          value={form.ownerName}
                          onChange={(e) => setForm((prev) => ({ ...prev, ownerName: e.target.value }))}
                          placeholder="e.g. Vikram Gupta"
                          className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00] ${
                            showFieldError('ownerName') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                          }`}
                        />
                        {showFieldError('ownerName') && (
                          <p className="mt-1 text-[11px] font-medium text-red-600">
                            {showFieldError('ownerName')}
                          </p>
                        )}
                      </div>
                      <div>
                        <label htmlFor="owner-email" className="block text-xs font-semibold text-slate-700 mb-1">
                          Owner Email {!form.id && '*'}
                        </label>
                        <input
                          id="owner-email"
                          type="email"
                          required={!form.id}
                          value={form.ownerEmail}
                          onChange={(e) => setForm((prev) => ({ ...prev, ownerEmail: e.target.value }))}
                          placeholder="owner@yourstore.in"
                          className={`w-full rounded-lg border px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00] ${
                            showFieldError('ownerEmail') ? 'border-red-300 bg-red-50/40' : 'border-slate-200'
                          }`}
                        />
                        {showFieldError('ownerEmail') && (
                          <p className="mt-1 text-[11px] font-medium text-red-600">
                            {showFieldError('ownerEmail')}
                          </p>
                        )}
                      </div>
                    </div>

                    {form.id ? (
                      <div>
                        <label htmlFor="owner-password" className="block text-xs font-semibold text-slate-700 mb-1">
                          {ownerBySlug.has(shops.find((s) => s.id === form.id)?.slug || '')
                            ? 'Reset Password (optional)'
                            : 'Owner Password'}
                        </label>
                        <input
                          id="owner-password"
                          type="password"
                          value={form.ownerPassword}
                          onChange={(e) => setForm((prev) => ({ ...prev, ownerPassword: e.target.value }))}
                          placeholder="Leave blank to keep current password"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                        />
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="owner-password" className="block text-xs font-semibold text-slate-700 mb-1">
                          Temporary Password (Auto-Generated) *
                        </label>
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <input
                              id="owner-password"
                              type={showTempPassword ? 'text' : 'password'}
                              required
                              value={form.ownerPassword}
                              onChange={(e) =>
                                setForm((prev) => ({ ...prev, ownerPassword: e.target.value }))
                              }
                              className={`w-full rounded-lg border pl-3 pr-10 py-2 text-sm font-mono font-semibold focus:outline-none focus:border-[#FF6B00] ${
                                showFieldError('tempPassword')
                                  ? 'border-red-300 bg-red-50/40'
                                  : 'border-emerald-200 bg-[#ECFDF5]/60'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowTempPassword((v) => !v)}
                              aria-label={showTempPassword ? 'Hide temporary password' : 'Show temporary password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              {showTempPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({ ...prev, ownerPassword: generateTempPassword() }))
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            Regenerate
                          </button>
                        </div>
                        {showFieldError('tempPassword') ? (
                          <p className="mt-1 text-[11px] font-medium text-red-600">
                            {showFieldError('tempPassword')}
                          </p>
                        ) : (
                          <p className="mt-1 text-[11px] text-[#065F46]">
                            <span className="font-semibold">must_change_password = true</span> — owner must replace this immediately after first sign-in.
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3 cursor-pointer">
                <input
                  id="admin-owner-consent"
                  type="checkbox"
                  required
                  checked={form.consentChecked}
                  onChange={(e) => setForm((prev) => ({ ...prev, consentChecked: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                />
                <span className="text-[11px] leading-relaxed text-[#4B5563]">
                  I confirm the store owner has consented to Duklo storing their name, email,
                  and WhatsApp number for store onboarding, order alerts, and account security per
                  the{' '}
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#FF6B00] hover:underline"
                  >
                    Privacy Policy
                  </a>
                  .
                </span>
              </label>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    creatingStore ||
                    slugStatus !== 'available' ||
                    (!form.id && !createValidation.valid)
                  }
                  className="rounded-lg bg-[#FF6B00] px-5 py-2 text-sm font-semibold text-white hover:bg-[#E65A00] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {form.id
                    ? 'Save Changes'
                    : creatingStore
                      ? 'Creating Store...'
                      : 'Create Store'}
                </button>
              </div>
              </form>
            )}
          </div>
        </div>
      )}

      {emailModalTarget && (
        <UpdateStoreEmailModal
          shop={emailModalTarget.shop}
          currentEmail={emailModalTarget.currentEmail}
          existingShops={shops}
          existingUsers={users}
          initialNewEmail={emailModalTarget.initialNewEmail}
          initialReason={emailModalTarget.initialReason}
          onConfirm={
            onOverrideStoreEmail ||
            (async () => ({
              overrideResult: {
                ok: false,
                mode: 'local_fallback',
                authUpdated: false,
                error: 'Email override handler is unavailable.',
              },
            }))
          }
          onClose={() => setEmailModalTarget(null)}
        />
      )}

      <SetupGuideDrawer
        open={guideDrawer.open}
        onClose={() => setGuideDrawer((prev) => ({ ...prev, open: false }))}
        shops={shops}
        initialCategory={guideDrawer.category}
        preselectedShopSlug={guideDrawer.shopSlug}
        preselectedShopName={guideDrawer.shopName}
        preselectedPhone={guideDrawer.phone}
      />

      {banStoreTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-bold text-red-700 flex items-center gap-2">
              <Ban className="w-5 h-5" />
              Ban / Suspend Store — {banStoreTarget.name}
            </h3>
            <p className="text-xs text-slate-600">
              Ordering will be immediately hidden on <span className="font-mono">/{banStoreTarget.slug}</span> and the store will be removed from the Nearby Marketplace.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ban Reason (Mandatory) *
              </label>
              <textarea
                rows={3}
                value={banStoreReason}
                onChange={(e) => setBanStoreReason(e.target.value)}
                placeholder="e.g. Repeated policy violations / unfulfilled orders."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
              {banStoreError && <p className="text-xs font-semibold text-red-600 mt-1">{banStoreError}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanStoreTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const check = validateBanReason(banStoreReason);
                  if (!check.valid) {
                    setBanStoreError(check.error || 'Enter a valid reason.');
                    return;
                  }
                  onUpdateShop({
                    ...banStoreTarget,
                    isBanned: true,
                    banReason: banStoreReason.trim(),
                    status: 'paused',
                  });
                  setBanStoreTarget(null);
                  setBanStoreReason('');
                  setBanStoreError('');
                }}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Confirm Ban
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Store Confirmation Modal */}
      {confirmDeleteId && (() => {
        const target = shops.find((s) => s.id === confirmDeleteId);
        if (!target) return null;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-store-modal-title"
          >
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 sm:p-6 space-y-4">
              <h3
                id="delete-store-modal-title"
                className="text-base font-bold text-red-700 flex items-center gap-2"
              >
                <Trash2 className="w-5 h-5" />
                Delete Store — {target.name}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will permanently delete the shop, unlink its QR codes (making them reusable), and remove the owner&apos;s login/Auth account so their email can be reused.
              </p>
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11px] text-red-800">
                <strong>Store:</strong> {target.name} (<span className="font-mono">/{target.slug}</span>)
                {target.ownerEmail ? (
                  <>
                    <br />
                    <strong>Owner Auth Email:</strong> {target.ownerEmail}
                  </>
                ) : null}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingShop}
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingShop}
                  onClick={() => {
                    setDeletingShop(true);
                    void Promise.resolve(onDeleteShop(target.id))
                      .then(() => setConfirmDeleteId(null))
                      .finally(() => setDeletingShop(false));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {deletingShop && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {deletingShop ? 'Deleting...' : 'Delete Store Permanently'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      <AdminLinkQrModal
        open={Boolean(qrLinkTargetShopId)}
        initialStoreId={qrLinkTargetShopId || ''}
        qrCodes={qrCodes}
        shops={shops}
        adminUserId={currentUser.id}
        onClose={() => setQrLinkTargetShopId(null)}
        onLinked={handleStoreCardQrLinked}
      />

      <AdminQrUnlinkConfirmModal
        record={qrUnlinkTarget}
        busy={qrUnlinkBusy}
        onCancel={() => setQrUnlinkTarget(null)}
        onConfirm={() => void handleConfirmStoreCardQrUnlink()}
      />

      {tableQrModalShopId && (() => {
        const target = shops.find((s) => s.id === tableQrModalShopId);
        if (!target || target.businessType !== 'restaurant') return null;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Table QR Codes for ${target.name}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setTableQrModalShopId(null);
            }}
          >
            <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70 shrink-0">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Table QR Codes — {target.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Restaurant / Cafe Dine-In Table QR management
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTableQrModalShopId(null)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70 cursor-pointer"
                  aria-label="Close Table QR modal"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5">
                <TableQrManager
                  role="admin"
                  shops={[target]}
                  lockedStore={target}
                  records={tableQrCodes}
                  onRecordsChange={onTableQrCodesChange || (() => {})}
                  actorUserId={currentUser.id}
                  migrationMissing={tableQrMigrationMissing}
                />
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
