import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Gift,
  LogOut,
  Menu,
  QrCode,
  ShieldCheck,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { AuthUser, Campaign, Order, PortalRoute, Product, Shop } from '../types';
import { getActiveCampaigns } from '../utils/campaigns';
import { formatINR } from '../utils/commerce';
import { CampaignSlider } from './CampaignSlider';
import { PWAInstallButton } from './PWAControls';

interface LandingPageProps {
  shops: Shop[];
  products: Product[];
  orders: Order[];
  campaigns: Campaign[];
  currentUser: AuthUser | null;
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  shops,
  products,
  orders,
  campaigns,
  currentUser,
  onSignOut,
  onNavigate,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'retail' | 'restaurant'>('all');

  const activeCampaigns = useMemo(() => getActiveCampaigns(campaigns), [campaigns]);
  const activeShops = useMemo(() => shops.filter((s) => s.status === 'active'), [shops]);
  const heroShops = useMemo(() => {
    const withPhotos = activeShops.filter((s) => Boolean(s.heroImageUrl));
    const withoutPhotos = activeShops.filter((s) => !s.heroImageUrl);
    return [...withPhotos, ...withoutPhotos].slice(0, 2);
  }, [activeShops]);
  const filteredStores = useMemo(
    () =>
      activeShops.filter((s) => typeFilter === 'all' || s.businessType === typeFilter),
    [activeShops, typeFilter]
  );

  const metricsByShop = useMemo(() => {
    const map = new Map<string, { products: number; orders: number }>();
    for (const p of products) {
      const cur = map.get(p.shopId) || { products: 0, orders: 0 };
      cur.products += 1;
      map.set(p.shopId, cur);
    }
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const cur = map.get(o.shopId) || { products: 0, orders: 0 };
      cur.orders += 1;
      map.set(o.shopId, cur);
    }
    return map;
  }, [products, orders]);

  const totalLiveOrders = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled').length,
    [orders]
  );
  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + o.totalAmount, 0),
    [orders]
  );

  const firstShop = heroShops[0] || activeShops[0] || shops[0];
  const go = (route: PortalRoute) => {
    setMobileMenuOpen(false);
    onNavigate(route);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      {/* Sticky Top Bar (Desktop 3-Zone + Mobile Hamburger Drawer) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <button
            type="button"
            onClick={() => go({ view: 'landing' })}
            className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SnapOrder
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#live-stores" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Live Stores
            </a>
            <button
              type="button"
              onClick={() => go({ view: 'admin' })}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Admin Console
            </button>
            {firstShop && (
              <button
                type="button"
                onClick={() => go({ view: 'dashboard', shopSlug: firstShop.slug, tab: 'orders' })}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Owner Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => go({ view: 'developer' })}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Developer
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            {currentUser ? (
              <button
                type="button"
                onClick={() =>
                  currentUser.role === 'admin'
                    ? go({ view: 'admin' })
                    : go({
                        view: 'dashboard',
                        shopSlug: currentUser.shopSlug || firstShop?.slug,
                        tab: 'orders',
                      })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#095a40] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {currentUser.name.split(' ')[0]} · Dashboard
              </button>
            ) : (
              <button
                type="button"
                onClick={() => go({ view: 'auth', mode: 'login' })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6E4F] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#095a40] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Hamburger Drawer */}
        {mobileMenuOpen && (
          <nav
            className="md:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-1 shadow-lg"
            aria-label="Mobile navigation"
          >
            <a
              href="#live-stores"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2.5 rounded-lg text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              Live Stores ({activeShops.length})
            </a>
            <button
              type="button"
              onClick={() => go({ view: 'admin' })}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Super Admin Console
            </button>
            {activeShops.slice(0, 4).map((shop) => (
              <button
                key={shop.id}
                type="button"
                onClick={() =>
                  go({
                    view: 'storefront',
                    shopSlug: shop.slug,
                    tableNumber: shop.businessType === 'restaurant' ? '1' : undefined,
                  })
                }
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer truncate"
              >
                {shop.name}
              </button>
            ))}
            <div className="my-2 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => go({ view: 'auth', mode: 'login' })}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#0B6E4F] hover:bg-emerald-50 cursor-pointer"
            >
              {currentUser ? `Account (${currentUser.email})` : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'auth', mode: 'forgot' })}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Reset Password
            </button>
            {currentUser && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2 text-left px-3 py-2.5 rounded-lg text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign Out
              </button>
            )}
            <div className="my-2 border-t border-slate-100" />
            <div className="flex flex-wrap gap-2 px-3 pt-1">
              <button
                type="button"
                onClick={() => go({ view: 'developer' })}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Developer Details
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => go({ view: 'privacy' })}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Privacy Policy
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => go({ view: 'terms' })}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Terms
              </button>
            </div>
            <div className="pt-3 px-3 sm:hidden">
              <PWAInstallButton />
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Split Section (dynamically showcases top active stores) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 sm:pt-12 sm:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-[#0B6E4F] tracking-wide mb-3">
                Multi-tenant QR ordering for retail shops and restaurants
              </p>
              <h1 className="font-bold tracking-tight text-slate-900">
                Turn every counter and table into a{' '}
                <span className="whitespace-nowrap">commission-free</span> storefront
              </h1>
              <p className="mt-4 text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl">
                Launch branded mobile catalogs, decorative QR standees, dynamic delivery rules, loyalty points, live sales analytics, and WhatsApp order flows. Zero login needed for customers.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#live-stores"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0B6E4F] px-5 py-3 text-sm font-semibold text-white hover:bg-[#095a40] transition-colors whitespace-nowrap shrink-0"
                >
                  Browse Live Stores
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                {firstShop && (
                  <button
                    type="button"
                    onClick={() => go({ view: 'storefront', shopSlug: firstShop.slug })}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open {firstShop.name}
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
              {heroShops.length === 0 ? (
                <div className="sm:col-span-2 rounded-2xl border border-dashed border-slate-300 bg-white p-8 flex flex-col items-center justify-center text-center min-h-[240px]">
                  <Store className="w-8 h-8 text-slate-300 mb-3" aria-hidden="true" />
                  <h2 className="text-lg font-bold text-slate-900">No active stores yet</h2>
                  <p className="mt-1 text-sm text-slate-600 max-w-sm">
                    Add your first retail shop or restaurant from the Super Admin Console to showcase it live here.
                  </p>
                  <button
                    type="button"
                    onClick={() => go({ view: 'admin' })}
                    className="mt-4 rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Open Admin Console
                  </button>
                </div>
              ) : (
                heroShops.map((shop) => {
                  const counts = metricsByShop.get(shop.id) || { products: 0, orders: 0 };
                  return (
                    <button
                      key={shop.id}
                      type="button"
                      onClick={() =>
                        go({
                          view: 'storefront',
                          shopSlug: shop.slug,
                          tableNumber: shop.businessType === 'restaurant' ? '1' : undefined,
                        })
                      }
                      className="text-left relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[220px] sm:min-h-[250px] lg:h-full group cursor-pointer"
                    >
                      {shop.heroImageUrl ? (
                        <img
                          src={shop.heroImageUrl}
                          alt={shop.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div
                          className="absolute inset-0 flex items-center justify-center pb-14"
                          style={{
                            background: `linear-gradient(135deg, ${shop.themeColor} 0%, #0f172a 100%)`,
                          }}
                          aria-hidden="true"
                        >
                          <div className="w-20 h-20 rounded-2xl border border-white/25 bg-white/10 flex items-center justify-center text-white text-3xl font-extrabold font-display">
                            {shop.name.slice(0, 1).toUpperCase()}
                          </div>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent flex flex-col justify-end p-5">
                        <span className="text-xs font-medium text-white/85 capitalize">
                          {shop.businessType} · {shop.isOpen ? 'Open now' : 'Closed'}
                        </span>
                        <h2 className="text-lg font-bold text-white mt-0.5">{shop.name}</h2>
                        <p className="text-xs text-white/85 mt-1 tabular-nums">
                          {counts.products} items · {counts.orders} orders
                          {shop.deliverySettings.freeDeliveryAbove > 0
                            ? ` · Free delivery ${formatINR(shop.deliverySettings.freeDeliveryAbove)}+`
                            : ''}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Full-width Live KPI Strip */}
          <div className="mt-8 sm:mt-10 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Active Tenants</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                {activeShops.length} / {shops.length}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Total Live Orders</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                {totalLiveOrders}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">GMV Processed</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                {formatINR(totalRevenue)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500">Active Campaigns</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold text-[#0B6E4F] tabular-nums">
                {activeCampaigns.length} Live
              </div>
            </div>
          </div>
        </section>

        {/* Admin-Managed Paid & Subscription Campaign Banner Slider */}
        <CampaignSlider campaigns={activeCampaigns} onNavigate={onNavigate} />

        {/* Dynamic Live Store Directory */}
        <section id="live-stores" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-bold tracking-tight text-slate-900">
                Live Store Directory
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Every active store added by the Super Admin appears here automatically with live order &amp; catalog counts.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
              {(['all', 'retail', 'restaurant'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'all' ? 'All' : t === 'retail' ? 'Retail' : 'Restaurants'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Super Admin Console Entry Card */}
            <article className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="mt-4 text-xs font-medium text-slate-500">
                Platform Management · {shops.length} Total Stores
              </div>
              <h3 className="mt-1 text-lg font-bold text-slate-900">Super Admin Console</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed flex-1">
                Create stores, assign owner login credentials, toggle active or paused status, manage plans, and publish paid homepage banner campaigns.
              </p>
              <div className="mt-6 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => go({ view: 'admin' })}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Open Super Admin Panel
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </article>

            {/* Every Active Store Rendered Dynamically */}
            {filteredStores.length === 0 ? (
              <div className="md:col-span-1 lg:col-span-2 bg-white border border-dashed border-slate-300 rounded-xl p-8 flex flex-col items-center justify-center text-center">
                <p className="text-sm font-semibold text-slate-800">
                  No active {typeFilter === 'all' ? '' : typeFilter} stores found.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Add or activate stores inside the Super Admin Console.
                </p>
              </div>
            ) : (
              filteredStores.map((shop) => {
                const counts = metricsByShop.get(shop.id) || { products: 0, orders: 0 };
                const isRestaurant = shop.businessType === 'restaurant';
                return (
                  <article key={shop.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center"
                      style={{
                        backgroundColor: `${shop.themeColor}1A`,
                        color: shop.themeColor,
                      }}
                    >
                      {isRestaurant ? (
                        <UtensilsCrossed className="w-5 h-5" aria-hidden="true" />
                      ) : (
                        <Store className="w-5 h-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="mt-4 text-xs font-medium text-slate-500 truncate">
                      {isRestaurant ? 'Restaurant' : 'Retail'} · /{shop.slug} · {shop.isOpen ? 'Open' : 'Closed'}
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-slate-900 truncate">{shop.name}</h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed flex-1 line-clamp-2">
                      {shop.tagline}
                    </p>
                    <div className="mt-3 text-xs font-mono text-slate-500 tabular-nums">
                      {counts.products} items · {counts.orders} orders · {shop.plan} plan
                    </div>
                    <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => go({ view: 'dashboard', shopSlug: shop.slug, tab: 'orders' })}
                        className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Owner Dashboard
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          go({
                            view: 'storefront',
                            shopSlug: shop.slug,
                            tableNumber: isRestaurant ? '1' : undefined,
                          })
                        }
                        className="inline-flex items-center justify-center rounded-lg px-3 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
                        style={{ backgroundColor: shop.themeColor }}
                      >
                        {isRestaurant ? 'Open Table Menu' : 'Customer Store'}
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Feature Highlights Strip */}
          <div className="mt-12 pt-10 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <BarChart3 className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
              <h3 className="mt-3 text-base font-bold text-slate-900">Sales &amp; Demand Analytics</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Track daily sales revenue, top-selling products or dishes, and order volume trends calculated live from placed orders.
              </p>
            </div>
            <div>
              <Gift className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
              <h3 className="mt-3 text-base font-bold text-slate-900">Built-In Loyalty Rewards</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Configure points earned per ₹100 spent, rupee redemption value, and max discount cap. Customers redeem points right at checkout.
              </p>
            </div>
            <div>
              <QrCode className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
              <h3 className="mt-3 text-base font-bold text-slate-900">Decorative Branded QR Standees</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Customize welcome lines, shop logos, diamond dot patterns, and table posters downloadable in high-resolution PNG format.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>© 2026 SnapOrder · Multi-tenant QR ordering PWA</span>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => go({ view: 'auth', mode: 'login' })}
              className="hover:text-slate-900 font-medium cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'auth', mode: 'forgot' })}
              className="hover:text-slate-900 font-medium cursor-pointer"
            >
              Reset Password
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'developer' })}
              className="hover:text-slate-900 font-medium cursor-pointer"
            >
              Developer Details
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'privacy' })}
              className="hover:text-slate-900 font-medium cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'terms' })}
              className="hover:text-slate-900 font-medium cursor-pointer"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
