import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminTab,
  AuthUser,
  BusinessType,
  Campaign,
  Order,
  OrderStatus,
  PortalRoute,
  Shop,
  SubscriptionPlan,
} from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import { upsertShopOwnerUser } from '../utils/auth';
import { formatINR, getSlugValidationError, normalizeSlug } from '../utils/commerce';
import { AdminAccountsTab } from './admin/AdminAccountsTab';
import { AdminOrdersTab } from './admin/AdminOrdersTab';
import { AdminOverviewTab } from './admin/AdminOverviewTab';
import { CampaignsManager } from './admin/CampaignsManager';

interface AdminDashboardProps {
  shops: Shop[];
  orders: Order[];
  campaigns: Campaign[];
  users: AuthUser[];
  currentUser: AuthUser;
  initialTab?: AdminTab;
  accountsLoading?: boolean;
  accountsRpcMissing?: boolean;
  accountsError?: string;
  onRefreshAccounts?: () => Promise<void>;
  onAssignShopOwner?: (shopId: string, ownerEmail: string) => Promise<{ error?: string }>;
  onSignOut: () => void;
  onAddShop: (shop: Shop, ownerEmailToAssign?: string) => void;
  onUpdateShop: (shop: Shop) => void;
  onDeleteShop: (shopId: string) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onUsersChange: (users: AuthUser[]) => void;
  onCurrentUserChange: (user: AuthUser) => void;
  onAddCampaign: (campaign: Campaign) => void;
  onUpdateCampaign: (campaign: Campaign) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onResetDemoData: () => void;
  onNavigate: (route: PortalRoute) => void;
}

interface ShopFormState {
  id?: string;
  name: string;
  slug: string;
  tagline: string;
  businessType: BusinessType;
  plan: SubscriptionPlan;
  phoneWhatsApp: string;
  upiId: string;
  address: string;
  themeColor: string;
  tableCount: number;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
}

const EMPTY_FORM: ShopFormState = {
  name: '',
  slug: '',
  tagline: '',
  businessType: 'retail',
  plan: 'trial',
  phoneWhatsApp: '',
  upiId: '',
  address: '',
  themeColor: '#0C831F',
  tableCount: 0,
  ownerName: '',
  ownerEmail: '',
  ownerPassword: '',
};

const NAV_ITEMS: { id: AdminTab; label: string; Icon: React.ElementType }[] = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'stores', label: 'Stores & Tenants', Icon: Store },
  { id: 'orders', label: 'Orders Monitor', Icon: ClipboardList },
  { id: 'campaigns', label: 'Campaigns', Icon: Megaphone },
  { id: 'accounts', label: 'Admin & Accounts', Icon: ShieldCheck },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  shops,
  orders,
  campaigns,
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
  onUpdateOrderStatus,
  onUsersChange,
  onCurrentUserChange,
  onAddCampaign,
  onUpdateCampaign,
  onDeleteCampaign,
  onResetDemoData,
  onNavigate,
}) => {
  const [adminTab, setAdminTab] = useState<AdminTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | BusinessType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [form, setForm] = useState<ShopFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setAdminTab(initialTab);
  }, [initialTab]);

  const selectTab = (tab: AdminTab) => {
    setAdminTab(tab);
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

  const filteredShops = useMemo(() => {
    return shops.filter((s) => {
      if (typeFilter !== 'all' && s.businessType !== typeFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const ownerEmail = ownerBySlug.get(s.slug)?.email.toLowerCase() || '';
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        ownerEmail.includes(q)
      );
    });
  }, [shops, searchQuery, typeFilter, statusFilter, ownerBySlug]);

  const activeStores = shops.filter((s) => s.status === 'active').length;
  const openOrderCount = orders.filter((o) => o.status === 'new' || o.status === 'preparing').length;
  const activeCampaignCount = campaigns.filter((c) => c.isActive).length;

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (shop: Shop) => {
    const owner = ownerBySlug.get(shop.slug);
    setForm({
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      tagline: shop.tagline,
      businessType: shop.businessType,
      plan: shop.plan,
      phoneWhatsApp: shop.phoneWhatsApp,
      upiId: shop.upiId,
      address: shop.address,
      themeColor: shop.themeColor,
      tableCount: shop.tableCount,
      ownerName: owner?.name || '',
      ownerEmail: owner?.email || '',
      ownerPassword: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    const cleanSlug = normalizeSlug(form.slug || cleanName);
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
    if (form.phoneWhatsApp.replace(/\D/g, '').length < 10) {
      setFormError('Enter a valid 10-digit WhatsApp phone number.');
      return;
    }

    const existingShop = form.id ? shops.find((s) => s.id === form.id) : undefined;
    const ownerEmailTrimmed = form.ownerEmail.trim();
    const ownerNameTrimmed = form.ownerName.trim();
    const ownerPasswordTrimmed = form.ownerPassword.trim();

    // Only mutate local demo users when Supabase is NOT configured
    let nextUsers: AuthUser[] | null = null;
    if (!isSupabaseConfigured) {
      if (ownerEmailTrimmed || ownerPasswordTrimmed) {
        const ownerResult = upsertShopOwnerUser(users, {
          name: ownerNameTrimmed || `${cleanName} Owner`,
          email: ownerEmailTrimmed,
          password: ownerPasswordTrimmed || undefined,
          shopSlug: cleanSlug,
          previousShopSlug: existingShop?.slug,
        });
        if (ownerResult.error || !ownerResult.users) {
          setFormError(ownerResult.error || 'Could not save owner login credentials.');
          return;
        }
        nextUsers = ownerResult.users;
      } else if (existingShop && existingShop.slug !== cleanSlug) {
        const existingOwner = ownerBySlug.get(existingShop.slug);
        if (existingOwner) {
          nextUsers = users.map((u) =>
            u.id === existingOwner.id ? { ...u, shopSlug: cleanSlug } : u
          );
        }
      }
    }

    if (form.id) {
      if (!existingShop) return;
      onUpdateShop({
        ...existingShop,
        name: cleanName,
        slug: cleanSlug,
        tagline: form.tagline.trim(),
        businessType: form.businessType,
        plan: form.plan,
        phoneWhatsApp: form.phoneWhatsApp.trim(),
        upiId: form.upiId.trim(),
        address: form.address.trim(),
        themeColor: form.themeColor,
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
        if (ownerEmailTrimmed.toLowerCase() !== prevOwnerEmail.toLowerCase()) {
          const assignRes = await onAssignShopOwner(existingShop.id, ownerEmailTrimmed);
          if (assignRes.error) {
            setFormError(assignRes.error);
            return;
          }
        }
      }
    } else {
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
        phoneWhatsApp: form.phoneWhatsApp.trim(),
        upiId: form.upiId.trim() || `${cleanSlug}@upi`,
        address: form.address.trim() || 'Main Market Road',
        isOpen: true,
        status: 'active',
        plan: form.plan,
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
      onAddShop(newShop, isSupabaseConfigured ? ownerEmailTrimmed || undefined : undefined);
    }

    if (nextUsers) {
      onUsersChange(nextUsers);
    }
    setModalOpen(false);
  };

  const toggleStatus = (shop: Shop) => {
    onUpdateShop({ ...shop, status: shop.status === 'active' ? 'paused' : 'active' });
  };

  const handlePlanChange = (shop: Shop, plan: SubscriptionPlan) => {
    onUpdateShop({ ...shop, plan });
  };

  const getBadgeCount = (id: AdminTab): number | null => {
    if (id === 'stores') return shops.length;
    if (id === 'orders') return openOrderCount;
    if (id === 'campaigns') return activeCampaignCount;
    if (id === 'accounts') {
      if (isSupabaseConfigured) {
        return users.some((u) => u.id === currentUser.id) ? users.length : Math.max(1, users.length);
      }
      return users.length;
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#111827] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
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
              className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>SnapOrder</span>
            </button>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#0B6E4F] shrink-0" aria-hidden="true" />
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Super Admin Console
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#095a40] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Store
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-[1600px] w-full mx-auto flex min-h-0">
        {/* Desktop Dark Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0F172A] text-slate-200 border-r border-slate-800">
          <div className="p-4 flex-1 flex flex-col">
            <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Platform Console
            </div>
            <nav className="space-y-1" aria-label="Admin sections">
              {NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = adminTab === id;
                const badge = getBadgeCount(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTab(id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0B6E4F] text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0 truncate">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </span>
                    {badge !== null && (
                      <span
                        className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                          active ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-300'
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
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-white/10 hover:bg-red-500/20 hover:text-red-200 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
              <div className="px-2 flex items-center justify-between text-[11px] text-slate-400">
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
                  onClick={() => onNavigate({ view: 'developer' })}
                  className="hover:text-white cursor-pointer"
                >
                  Dev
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
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                  <span className="font-bold text-sm">Super Admin Console</span>
                </div>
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
                {NAV_ITEMS.map(({ id, label, Icon }) => {
                  const active = adminTab === id;
                  const badge = getBadgeCount(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTab(id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                        active ? 'bg-[#0B6E4F] text-white' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        <span>{label}</span>
                      </span>
                      {badge !== null && (
                        <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-white/10">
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
                  Sign Out
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {adminTab === 'overview' && (
            <AdminOverviewTab
              shops={shops}
              orders={orders}
              campaigns={campaigns}
              onSwitchTab={selectTab}
            />
          )}

          {adminTab === 'campaigns' && (
            <CampaignsManager
              shops={shops}
              campaigns={campaigns}
              onAddCampaign={onAddCampaign}
              onUpdateCampaign={onUpdateCampaign}
              onDeleteCampaign={onDeleteCampaign}
              onNavigate={onNavigate}
            />
          )}

          {adminTab === 'orders' && (
            <AdminOrdersTab
              shops={shops}
              orders={orders}
              onUpdateOrderStatus={onUpdateOrderStatus}
            />
          )}

          {adminTab === 'accounts' && (
            <AdminAccountsTab
              users={users}
              shops={shops}
              currentUser={currentUser}
              accountsLoading={accountsLoading}
              accountsRpcMissing={accountsRpcMissing}
              accountsError={accountsError}
              onRefreshAccounts={onRefreshAccounts}
              onUsersChange={onUsersChange}
              onCurrentUserChange={onCurrentUserChange}
            />
          )}

          {adminTab === 'stores' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
                    Stores &amp; Tenants
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    {activeStores} active · {shops.length - activeStores} paused · assign plans, owner logins, and status.
                  </p>
                </div>
              </div>

              {/* Filters */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <label htmlFor="admin-shop-search" className="sr-only">
                    Search shops by name, slug, or owner email
                  </label>
                  <input
                    id="admin-shop-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search store name, slug, or owner email..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30 focus:border-[#0B6E4F]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {(['all', 'retail', 'restaurant'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTypeFilter(t)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          typeFilter === t
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t === 'all' ? 'All Types' : t === 'retail' ? 'Retail' : 'Restaurants'}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Filter stores by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'paused')}
                    className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-800 cursor-pointer focus:outline-none focus:border-[#0B6E4F]"
                  >
                    <option value="all">All Status</option>
                    <option value="active">Active Only</option>
                    <option value="paused">Paused Only</option>
                  </select>
                </div>
              </div>

              {/* Tenant Directory Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Store &amp; Owner Login</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Plan</th>
                        <th className="py-3 px-4 text-right">Orders</th>
                        <th className="py-3 px-4 text-right">Revenue</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredShops.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-slate-500">
                            No stores match your filter. Add a new store to get started.
                          </td>
                        </tr>
                      ) : (
                        filteredShops.map((shop) => {
                          const stats = orderCountByShop.get(shop.id) || { count: 0, revenue: 0 };
                          const owner = ownerBySlug.get(shop.slug);
                          const isConfirmingDelete = confirmDeleteId === shop.id;
                          return (
                            <tr key={shop.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-3">
                                  <span
                                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                                    style={{ backgroundColor: shop.themeColor }}
                                    aria-hidden="true"
                                  >
                                    {shop.name.slice(0, 1).toUpperCase()}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 truncate">{shop.name}</div>
                                    <div className="text-xs font-mono text-slate-500 truncate">
                                      /{shop.slug} · {owner ? owner.email : 'No owner login'}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-slate-700 capitalize whitespace-nowrap">
                                {shop.businessType}
                              </td>
                              <td className="py-3.5 px-4">
                                <label className="sr-only" htmlFor={`plan-${shop.id}`}>
                                  Subscription plan for {shop.name}
                                </label>
                                <select
                                  id={`plan-${shop.id}`}
                                  value={shop.plan}
                                  onChange={(e) => handlePlanChange(shop, e.target.value as SubscriptionPlan)}
                                  className="text-xs font-semibold bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-[#0B6E4F] cursor-pointer"
                                >
                                  <option value="trial">Trial (₹0)</option>
                                  <option value="monthly">Monthly (₹499)</option>
                                  <option value="yearly">Yearly (₹399/mo)</option>
                                </select>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                                {stats.count}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                                {formatINR(stats.revenue)}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span
                                  className={`text-xs font-semibold ${
                                    shop.status === 'active' ? 'text-[#0B6E4F]' : 'text-amber-700'
                                  }`}
                                >
                                  {shop.status === 'active' ? 'Active' : 'Paused'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onNavigate({ view: 'dashboard', shopSlug: shop.slug, tab: 'orders' })}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                    title={`Open ${shop.name} owner dashboard`}
                                  >
                                    <Store className="w-3.5 h-3.5" aria-hidden="true" />
                                    Manage
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onNavigate({ view: 'storefront', shopSlug: shop.slug })}
                                    className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                                    aria-label={`Open ${shop.name} storefront`}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(shop)}
                                    className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                                    aria-label={`Edit ${shop.name}`}
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleStatus(shop)}
                                    className={`inline-flex items-center justify-center rounded-md border px-2 py-1.5 text-xs font-semibold cursor-pointer ${
                                      shop.status === 'active'
                                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    }`}
                                    aria-label={`${shop.status === 'active' ? 'Pause' : 'Activate'} ${shop.name}`}
                                  >
                                    {shop.status === 'active' ? (
                                      <Pause className="w-3.5 h-3.5" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  {isConfirmingDelete ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onDeleteShop(shop.id);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="rounded-md bg-red-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer whitespace-nowrap"
                                        aria-label={`Confirm delete ${shop.name}`}
                                      >
                                        Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(shop.id)}
                                      className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 cursor-pointer"
                                      aria-label={`Delete ${shop.name}`}
                                      title={`Delete ${shop.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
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
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <h2 id="shop-modal-title" className="text-lg font-bold text-slate-900">
                {form.id ? 'Edit Store' : 'Add New Store / Restaurant'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                        slug: prev.id ? prev.slug : normalizeSlug(nextName),
                      }));
                    }}
                    placeholder="e.g. Gupta Sweets"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
                  />
                </div>

                <div>
                  <label htmlFor="shop-slug" className="block text-xs font-semibold text-slate-700 mb-1">
                    URL Slug *
                  </label>
                  <input
                    id="shop-slug"
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm((prev) => ({ ...prev, slug: normalizeSlug(e.target.value) }))}
                    placeholder="gupta-sweets"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
                  />
                  <span className="block mt-1 text-[11px] font-mono text-slate-400">
                    /{form.slug || 'your-slug'}
                  </span>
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
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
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
                      setForm((prev) => ({
                        ...prev,
                        businessType: nextType,
                        themeColor: nextType === 'restaurant' ? '#C83E2B' : '#0C831F',
                        tableCount: nextType === 'restaurant' ? Math.max(4, prev.tableCount || 6) : 0,
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0B6E4F]"
                  >
                    <option value="retail">Retail Shop</option>
                    <option value="restaurant">Restaurant / Cafe</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="shop-plan" className="block text-xs font-semibold text-slate-700 mb-1">
                    Subscription Plan
                  </label>
                  <select
                    id="shop-plan"
                    value={form.plan}
                    onChange={(e) => setForm((prev) => ({ ...prev, plan: e.target.value as SubscriptionPlan }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0B6E4F]"
                  >
                    <option value="trial">Trial</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="shop-color" className="block text-xs font-semibold text-slate-700 mb-1">
                    Theme Color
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="shop-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp Number *
                  </label>
                  <input
                    id="shop-phone"
                    type="tel"
                    required
                    value={form.phoneWhatsApp}
                    onChange={(e) => setForm((prev) => ({ ...prev, phoneWhatsApp: e.target.value }))}
                    placeholder="9876543210"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
                  />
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
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="shop-address" className="block text-xs font-semibold text-slate-700 mb-1">
                  Address
                </label>
                <input
                  id="shop-address"
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                  placeholder="Shop 5, Sector 18 Market"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
                />
              </div>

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
                    className="w-32 rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
                  />
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {isSupabaseConfigured ? 'Assign Store Owner (Supabase Auth)' : 'Owner Login Credentials'}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isSupabaseConfigured
                      ? 'Enter the email of an existing Supabase Auth user to link them as this store owner (leave blank for unassigned).'
                      : 'Public registration is disabled. Assign an email & password so the store owner can sign in.'}
                  </p>
                </div>
                {isSupabaseConfigured ? (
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
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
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
                          Owner Name
                        </label>
                        <input
                          id="owner-name"
                          type="text"
                          value={form.ownerName}
                          onChange={(e) => setForm((prev) => ({ ...prev, ownerName: e.target.value }))}
                          placeholder="e.g. Vikram Gupta"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
                        />
                      </div>
                      <div>
                        <label htmlFor="owner-email" className="block text-xs font-semibold text-slate-700 mb-1">
                          Owner Email
                        </label>
                        <input
                          id="owner-email"
                          type="email"
                          value={form.ownerEmail}
                          onChange={(e) => setForm((prev) => ({ ...prev, ownerEmail: e.target.value }))}
                          placeholder="owner@yourstore.app"
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#0B6E4F]"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="owner-password" className="block text-xs font-semibold text-slate-700 mb-1">
                        {form.id && ownerBySlug.has(shops.find((s) => s.id === form.id)?.slug || '')
                          ? 'Reset Password (optional)'
                          : 'Owner Password'}
                      </label>
                      <input
                        id="owner-password"
                        type="password"
                        value={form.ownerPassword}
                        onChange={(e) => setForm((prev) => ({ ...prev, ownerPassword: e.target.value }))}
                        placeholder={
                          form.id && ownerBySlug.has(shops.find((s) => s.id === form.id)?.slug || '')
                            ? 'Leave blank to keep current password'
                            : 'Minimum 6 characters'
                        }
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#0B6E4F]"
                      />
                    </div>
                  </>
                )}
              </div>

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
                  className="rounded-lg bg-[#0B6E4F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#095a40] cursor-pointer"
                >
                  {form.id ? 'Save Changes' : 'Create Store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
