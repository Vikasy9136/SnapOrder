import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  ClipboardList,
  ExternalLink,
  Gift,
  LogOut,
  Megaphone,
  Menu,
  Package,
  QrCode,
  Settings,
  Truck,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  DashboardTab,
  DeliverySettings,
  LoyaltyAccount,
  LoyaltySettings,
  OfferTemplate,
  Order,
  OrderStatus,
  PortalRoute,
  Product,
  Shop,
} from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import { subscribeToShopOrders } from '../services/api';
import { playNewOrderChime } from '../utils/sound';
import { useToast } from './Toast';
import { AnalyticsTab } from './dashboard/AnalyticsTab';
import { LoyaltyTab } from './dashboard/LoyaltyTab';
import {
  DeliveryRulesTab,
  OffersTab,
  QRGeneratorTab,
  StoreSettingsTab,
} from './dashboard/OperationsTabs';
import { OrdersBoardTab } from './dashboard/OrdersBoardTab';
import { ProductsTab } from './dashboard/ProductsTab';

interface OwnerDashboardProps {
  shops: Shop[];
  activeShop: Shop;
  initialTab?: DashboardTab;
  products: Product[];
  orders: Order[];
  offers: OfferTemplate[];
  loyaltyAccounts: LoyaltyAccount[];
  currentUser: AuthUser | null;
  onSignOut: () => void;
  onNavigate: (route: PortalRoute) => void;
  onUpdateShop: (shop: Shop) => void;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onIncomingOrder?: (order: Order) => void;
  onOrderUpdated?: (order: Order) => void;
  onSaveOffer: (offer: OfferTemplate) => void;
}

const NAV_ITEMS: { id: DashboardTab; label: string; Icon: React.ElementType }[] = [
  { id: 'orders', label: 'Orders', Icon: ClipboardList },
  { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
  { id: 'products', label: 'Catalog', Icon: Package },
  { id: 'delivery', label: 'Delivery', Icon: Truck },
  { id: 'loyalty', label: 'Loyalty', Icon: Gift },
  { id: 'qr', label: 'QR Codes', Icon: QrCode },
  { id: 'offers', label: 'Offers', Icon: Megaphone },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  shops,
  activeShop,
  initialTab = 'orders',
  products,
  orders,
  offers,
  loyaltyAccounts,
  currentUser,
  onSignOut,
  onNavigate,
  onUpdateShop,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onIncomingOrder,
  onOrderUpdated,
  onSaveOffer,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { showToast } = useToast();
  const newOrderCount = orders.filter((o) => o.status === 'new').length;
  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Supabase Realtime subscription for instant incoming orders
  useEffect(() => {
    if (!isSupabaseConfigured || !activeShop.id) return;
    const unsubscribe = subscribeToShopOrders(
      activeShop.id,
      (incoming) => {
        onIncomingOrder?.(incoming);
        playNewOrderChime();
        showToast({
          title: 'New Order Received!',
          description: `${incoming.orderCode} · ${incoming.customerName} (₹${Math.round(incoming.totalAmount)})`,
          variant: 'order',
          durationMs: 6500,
        });
      },
      (updated) => {
        onOrderUpdated?.(updated);
      }
    );
    return unsubscribe;
  }, [activeShop.id, onIncomingOrder, onOrderUpdated, showToast]);

  const handleSaveDelivery = (deliverySettings: DeliverySettings) => {
    onUpdateShop({ ...activeShop, deliverySettings });
  };

  const handleSaveLoyalty = (loyaltySettings: LoyaltySettings) => {
    onUpdateShop({ ...activeShop, loyaltySettings });
  };

  const selectTab = (id: DashboardTab) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
    onNavigate({ view: 'dashboard', shopSlug: activeShop.slug, tab: id });
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open dashboard menu"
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
            {!isAdmin ? (
              <span className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[180px] sm:max-w-[260px]">
                {activeShop.name}
              </span>
            ) : (
              <>
                <label htmlFor="owner-shop-switch" className="sr-only">Switch active store</label>
                <select
                  id="owner-shop-switch"
                  value={activeShop.slug}
                  onChange={(e) =>
                    onNavigate({ view: 'dashboard', shopSlug: e.target.value, tab: activeTab })
                  }
                  className="text-xs sm:text-sm font-bold text-slate-900 bg-transparent border border-slate-200 rounded-lg px-2 py-1.5 max-w-[165px] sm:max-w-[260px] truncate cursor-pointer focus:outline-none focus:border-[#0B6E4F]"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.name} ({s.businessType})
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden md:inline text-xs font-semibold ${
                activeShop.isOpen ? 'text-[#0B6E4F]' : 'text-slate-500'
              }`}
            >
              {activeShop.isOpen ? 'Open for Orders' : 'Closed'}
            </span>
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  view: 'storefront',
                  shopSlug: activeShop.slug,
                  tableNumber: activeShop.businessType === 'restaurant' ? '1' : undefined,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg px-3 sm:px-3.5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: activeShop.themeColor }}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">View Storefront</span>
              <span className="sm:hidden">Store</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Hamburger Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-black/50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation menu"
        >
          <div className="w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
            <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">SnapOrder</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close dashboard menu"
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTab(id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {label}
                    </span>
                    {id === 'orders' && newOrderCount > 0 && (
                      <span className="font-mono text-xs">{newOrderCount}</span>
                    )}
                  </button>
                );
              })}
              <div className="my-3 border-t border-slate-200" />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'landing' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Back to Home
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'developer' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Developer Details
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'privacy' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ view: 'terms' });
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
            </nav>
            <div className="p-3 border-t border-slate-200">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out ({currentUser.name.split(' ')[0]})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate({ view: 'auth', mode: 'login', redirectTo: 'dashboard' });
                  }}
                  className="w-full rounded-lg bg-[#0B6E4F] px-3 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <div className="max-w-[1440px] w-full mx-auto flex-1 flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden lg:flex lg:flex-col w-60 shrink-0 bg-white border-r border-slate-200 p-4 justify-between">
          <nav className="space-y-1 sticky top-20" aria-label="Owner Dashboard Sections">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectTab(id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {label}
                  </span>
                  {id === 'orders' && newOrderCount > 0 && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-white/90' : 'text-[#C83E2B]'
                      }`}
                    >
                      {newOrderCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="pt-4 mt-6 border-t border-slate-200 space-y-2 text-xs">
            {currentUser ? (
              <div className="space-y-2">
                <div className="px-2">
                  <div className="font-semibold text-slate-900 truncate">{currentUser.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate({ view: 'auth', mode: 'login', redirectTo: 'dashboard' })}
                className="w-full rounded-lg border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Sign In
              </button>
            )}
            <div className="flex flex-wrap gap-2 px-2 pt-1 text-[11px] text-slate-400">
              <button type="button" onClick={() => onNavigate({ view: 'privacy' })} className="hover:text-slate-700 cursor-pointer">Privacy</button>
              <span>·</span>
              <button type="button" onClick={() => onNavigate({ view: 'terms' })} className="hover:text-slate-700 cursor-pointer">Terms</button>
              <span>·</span>
              <button type="button" onClick={() => onNavigate({ view: 'developer' })} className="hover:text-slate-700 cursor-pointer">Dev</button>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          {activeTab === 'orders' && (
            <OrdersBoardTab
              shop={activeShop}
              orders={orders}
              realtimeActive={isSupabaseConfigured}
              onUpdateOrderStatus={onUpdateOrderStatus}
            />
          )}
          {activeTab === 'analytics' && <AnalyticsTab shop={activeShop} orders={orders} />}
          {activeTab === 'products' && (
            <ProductsTab
              shop={activeShop}
              products={products}
              onAddProduct={onAddProduct}
              onUpdateProduct={onUpdateProduct}
              onDeleteProduct={onDeleteProduct}
            />
          )}
          {activeTab === 'delivery' && (
            <DeliveryRulesTab shop={activeShop} onSaveDelivery={handleSaveDelivery} />
          )}
          {activeTab === 'loyalty' && (
            <LoyaltyTab
              shop={activeShop}
              loyaltyAccounts={loyaltyAccounts}
              onSaveLoyalty={handleSaveLoyalty}
            />
          )}
          {activeTab === 'qr' && (
            <QRGeneratorTab shop={activeShop} onUpdateShop={onUpdateShop} />
          )}
          {activeTab === 'offers' && (
            <OffersTab shop={activeShop} offers={offers} onSaveOffer={onSaveOffer} />
          )}
          {activeTab === 'settings' && (
            <StoreSettingsTab shop={activeShop} onUpdateShop={onUpdateShop} />
          )}
        </main>
      </div>
    </div>
  );
};
