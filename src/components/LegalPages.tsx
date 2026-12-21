import React, { useState } from 'react';
import {
  ArrowLeft,
  Code2,
  Database,
  Globe,
  Mail,
  Menu,
  Shield,
  Smartphone,
  X,
} from 'lucide-react';
import type { PortalRoute } from '../types';

interface InfoPageProps {
  page: 'developer' | 'privacy' | 'terms';
  onNavigate: (route: PortalRoute) => void;
}

export const LegalAndDeveloperPage: React.FC<InfoPageProps> = ({ page, onNavigate }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks: { label: string; route: PortalRoute; active?: boolean }[] = [
    { label: 'Home', route: { view: 'landing' } },
    { label: 'Developer Details', route: { view: 'developer' }, active: page === 'developer' },
    { label: 'Privacy Policy', route: { view: 'privacy' }, active: page === 'privacy' },
    { label: 'Terms & Conditions', route: { view: 'terms' }, active: page === 'terms' },
    { label: 'Sign In', route: { view: 'auth', mode: 'login' } },
  ];

  const handleGo = (route: PortalRoute) => {
    setMenuOpen(false);
    onNavigate(route);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#111827] flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleGo({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>SnapOrder</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navLinks.slice(1, 4).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleGo(item.route)}
                className={`whitespace-nowrap cursor-pointer transition-colors ${
                  item.active ? 'text-[#0B6E4F] font-semibold' : 'hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleGo({ view: 'auth', mode: 'login' })}
              className="hidden md:inline-flex rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#095a40] whitespace-nowrap cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            className="md:hidden bg-white border-t border-slate-200 px-4 py-3 space-y-1"
            aria-label="Mobile menu"
          >
            {navLinks.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleGo(item.route)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                  item.active
                    ? 'bg-emerald-50 text-[#0B6E4F]'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {page === 'developer' && (
          <article className="space-y-8">
            <header>
              <p className="text-xs font-semibold text-[#0B6E4F] mb-2">Platform &amp; Engineering</p>
              <h1 className="font-bold tracking-tight text-slate-900">Developer Details</h1>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                SnapOrder is engineered as a fast, multi-tenant Progressive Web App built for Indian neighborhood retail stores, kirana shops, cafes, and dine-in restaurants.
              </p>
            </header>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Code2 className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Application Stack</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  React 19, TypeScript, Tailwind CSS v4, Vite, Recharts for sales analytics, Lucide icons, and client-side QR code generation via <span className="font-mono text-xs">qrcode</span>.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Database className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Database &amp; Supabase Ready</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Ships with <span className="font-mono text-xs">supabase_schema.sql</span> defining <span className="font-mono text-xs">shops</span>, <span className="font-mono text-xs">products</span>, <span className="font-mono text-xs">orders</span>, <span className="font-mono text-xs">offers</span>, <span className="font-mono text-xs">delivery_settings</span>, <span className="font-mono text-xs">loyalty_settings</span>, and row-level security policies.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Smartphone className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Progressive Web App</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Installable on Android, iOS, and desktop via Web App Manifest, offline service worker caching, maskable launcher icons, and in-app install prompts.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Shield className="w-5 h-5 text-[#0B6E4F]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Payments &amp; Privacy</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Direct peer-to-peer Shop UPI links and Cash on Delivery keep 0% commission with no card numbers stored on the platform.
                </p>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Developer &amp; Support Contact</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Product Name</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">SnapOrder Multi-Tenant Commerce</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Support Email</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-slate-800">
                    <Mail className="w-3.5 h-3.5 text-[#0B6E4F]" aria-hidden="true" />
                    support@snaporder.app
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Architecture</dt>
                  <dd className="mt-0.5 text-slate-800">Multi-tenant slug &amp; subdomain ready</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Platform Region</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1.5 text-slate-800">
                    <Globe className="w-3.5 h-3.5 text-[#0B6E4F]" aria-hidden="true" />
                    India (INR · UPI · WhatsApp)
                  </dd>
                </div>
              </dl>
            </section>
          </article>
        )}

        {page === 'privacy' && (
          <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
            <header className="border-b border-slate-100 pb-5">
              <p className="text-xs font-semibold text-[#0B6E4F] mb-2">Effective December 2026</p>
              <h1 className="font-bold tracking-tight text-slate-900">Privacy Policy</h1>
              <p className="mt-2 text-sm text-slate-600">
                How SnapOrder handles merchant account information, customer order details, loyalty points, and local device storage.
              </p>
            </header>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">1. Information We Collect</h2>
              <p>
                For merchants and administrators, we collect your name, email address, hashed password, store details, WhatsApp contact number, and merchant UPI ID. For customers placing an order, we collect only the name, phone number, and delivery address or table number needed to fulfill that order and maintain loyalty rewards.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">2. How Data Is Used</h2>
              <p>
                Order information is used strictly to fulfill deliveries, pickup requests, or dine-in table orders, send WhatsApp status updates requested by the user, calculate sales analytics for the store owner, and credit or redeem loyalty reward points.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">3. Payments &amp; Financial Security</h2>
              <p>
                SnapOrder does not process or store credit card, debit card, CVV, or net-banking credentials. UPI payments redirect directly to your preferred UPI app using the merchant&apos;s verified UPI ID.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">4. Local Storage &amp; Offline Caching</h2>
              <p>
                In this interactive edition, catalog data, orders, loyalty balances, and user sessions are stored locally in your browser&apos;s <span className="font-mono text-xs">localStorage</span> and service worker cache so the PWA remains responsive even with intermittent connectivity. You may clear this data anytime via your browser settings or the Admin Console reset action.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">5. Contact for Privacy Requests</h2>
              <p>
                To request account removal or data export, email <span className="font-mono text-xs text-slate-900">privacy@snaporder.app</span> with your registered store slug or phone number.
              </p>
            </section>
          </article>
        )}

        {page === 'terms' && (
          <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
            <header className="border-b border-slate-100 pb-5">
              <p className="text-xs font-semibold text-[#0B6E4F] mb-2">Effective December 2026</p>
              <h1 className="font-bold tracking-tight text-slate-900">Terms &amp; Conditions</h1>
              <p className="mt-2 text-sm text-slate-600">
                Terms governing use of the SnapOrder multi-tenant ordering platform for platform owners, merchants, and customers.
              </p>
            </header>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">1. Platform Role</h2>
              <p>
                SnapOrder provides software infrastructure enabling independent retail shops and restaurants to publish catalogs, print QR ordering posters, configure delivery fees and loyalty rules, and receive direct customer orders.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">2. Merchant Responsibilities</h2>
              <p>
                Merchants are responsible for accurate product pricing, tax compliance, stock availability, food safety (for restaurants), delivery timelines, honoring configured loyalty reward points, and verifying direct UPI payments before dispatch.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">3. Loyalty Rewards &amp; Promotions</h2>
              <p>
                Reward points are non-transferable, have no cash withdrawal value, and may only be redeemed against eligible future orders at the issuing store subject to that store&apos;s minimum point balance and maximum discount percentage rules.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">4. Subscriptions &amp; Account Suspension</h2>
              <p>
                Platform administrators may manage Trial, Monthly, or Yearly subscription plans and pause or reactivate storefronts that violate applicable laws, abuse messaging templates, or lapse in subscription status.
              </p>
            </section>

            <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
              <h2 className="text-lg font-bold text-slate-900">5. Governing Law &amp; Updates</h2>
              <p>
                These terms are governed by the laws of India. Continued use of SnapOrder after updates indicates acceptance of the revised terms. Questions can be sent to <span className="font-mono text-xs text-slate-900">legal@snaporder.app</span>.
              </p>
            </section>
          </article>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>© 2026 SnapOrder · All rights reserved</span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => handleGo({ view: 'developer' })} className="hover:text-slate-900 cursor-pointer">Developer</button>
            <button type="button" onClick={() => handleGo({ view: 'privacy' })} className="hover:text-slate-900 cursor-pointer">Privacy</button>
            <button type="button" onClick={() => handleGo({ view: 'terms' })} className="hover:text-slate-900 cursor-pointer">Terms</button>
          </div>
        </div>
      </footer>
    </div>
  );
};
