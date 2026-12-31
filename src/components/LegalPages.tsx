import React, { useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Code2,
  Database,
  Globe,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Shield,
  Smartphone,
  UserCheck,
  X,
} from 'lucide-react';
import type { PortalRoute, SiteSettings } from '../types';
import {
  buildSupportWhatsAppUrl,
  DEFAULT_SITE_CONTACT,
  resolveSiteSettings,
} from '../utils/siteSettings';
import { SnapOrderLogo } from './SnapOrderLogo';
import { BrandFooterCredit } from './BrandFooterCredit';

export type LegalPageKind = 'developer' | 'privacy' | 'terms' | 'refund-policy' | 'contact';

interface InfoPageProps {
  page: LegalPageKind;
  siteSettings?: SiteSettings;
  onNavigate: (route: PortalRoute) => void;
}

const DOC_OUTLINE: Partial<Record<LegalPageKind, { id: string; label: string }[]>> = {
  privacy: [
    { id: 'priv-1', label: '1. Data We Collect' },
    { id: 'priv-2', label: '2. Purpose of Use' },
    { id: 'priv-3', label: '3. Third-Party Processors' },
    { id: 'priv-4', label: '4. Retention & Security' },
    { id: 'priv-5', label: '5. Your DPDP Rights' },
    { id: 'priv-6', label: '6. Grievance Officer' },
  ],
  terms: [
    { id: 'terms-1', label: '1. SaaS Provider Role' },
    { id: 'terms-2', label: '2. Owner Responsibilities' },
    { id: 'terms-3', label: '3. Subscriptions & Renewal' },
    { id: 'terms-4', label: '4. Prohibited Goods' },
    { id: 'terms-5', label: '5. IP & Liability' },
    { id: 'terms-6', label: '6. Governing Law' },
  ],
  'refund-policy': [
    { id: 'ref-1', label: '1. SaaS Subscriptions' },
    { id: 'ref-2', label: '2. Customer UPI & COD' },
    { id: 'ref-3', label: '3. Request a Refund' },
  ],
};

export const LegalAndDeveloperPage: React.FC<InfoPageProps> = ({
  page,
  siteSettings,
  onNavigate,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [inquiryName, setInquiryName] = useState('');
  const [inquiryEmail, setInquiryEmail] = useState('');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquiryConsent, setInquiryConsent] = useState(false);
  const [inquirySubmitted, setInquirySubmitted] = useState(false);
  const { contact } = resolveSiteSettings(siteSettings);
  const whatsappUrl = buildSupportWhatsAppUrl(contact.whatsappNumber);
  const hasCustomGrievance =
    contact.grievanceOfficerName !== DEFAULT_SITE_CONTACT.grievanceOfficerName ||
    contact.officeAddress !== DEFAULT_SITE_CONTACT.officeAddress;
  const hasCustomWhatsApp =
    contact.whatsappNumber !== DEFAULT_SITE_CONTACT.whatsappNumber;

  const navLinks: { label: string; route: PortalRoute; active?: boolean }[] = [
    { label: 'Privacy Policy', route: { view: 'privacy' }, active: page === 'privacy' },
    { label: 'Terms', route: { view: 'terms' }, active: page === 'terms' },
    {
      label: 'Refund Policy',
      route: { view: 'refund-policy' },
      active: page === 'refund-policy',
    },
    { label: 'Contact', route: { view: 'contact' }, active: page === 'contact' },
    { label: 'Developer', route: { view: 'developer' }, active: page === 'developer' },
  ];

  const handleGo = (route: PortalRoute) => {
    setMenuOpen(false);
    onNavigate(route);
  };

  const outline = DOC_OUTLINE[page];

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827] flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleGo({ view: 'landing' })}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#111827] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <SnapOrderLogo size="sm" />
          </button>

          <nav
            className="hidden md:flex items-center gap-5 text-sm font-medium text-[#4B5563]"
            aria-label="Legal and support navigation"
          >
            {navLinks.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleGo(item.route)}
                className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  item.active ? 'text-[#FF6B00] font-semibold' : 'hover:text-[#111827]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleGo({ view: 'auth', mode: 'login' })}
              className="hidden md:inline-flex rounded-full btn-brand-orange px-4 py-2 text-xs font-semibold shadow-sm whitespace-nowrap cursor-pointer"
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
            <button
              type="button"
              onClick={() => handleGo({ view: 'landing' })}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Home
            </button>
            {navLinks.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleGo(item.route)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                  item.active
                    ? 'bg-[#FFF7ED] text-[#CC5500]'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleGo({ view: 'auth', mode: 'login' })}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#FF6B00] hover:bg-[#FFF7ED] cursor-pointer"
            >
              Sign In
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className={outline ? 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-start' : 'max-w-4xl mx-auto'}>
          {outline && (
            <aside className="hidden lg:block lg:col-span-3 sticky top-24 saas-card p-5 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                On this page
              </div>
              <ul className="space-y-1.5 text-xs">
                {outline.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      className="block py-1 text-[#4B5563] hover:text-[#FF6B00] font-medium transition-colors"
                    >
                      {sec.label}
                    </a>
                  </li>
                ))}
              </ul>
            </aside>
          )}
          <div className={outline ? 'lg:col-span-9 min-w-0' : ''}>
        {page === 'privacy' && (
          <article className="saas-card p-6 sm:p-10 space-y-7">
            <header className="border-b border-slate-100 pb-5">
              <p className="text-xs font-semibold text-[#FF6B00] mb-2">
                Effective December 2026 · DPDP Act, 2023 Aligned
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] font-display">
                Privacy Policy
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                This Privacy Policy explains how Duklo collects, uses, stores, protects, and
                shares personal data in alignment with India&apos;s Digital Personal Data Protection
                (DPDP) Act, 2023 and the Information Technology (Reasonable Security Practices and
                Procedures and Sensitive Personal Data or Information) Rules.
              </p>
            </header>

            <section id="priv-1" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">1. Personal Data We Collect</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-slate-900">Customers (Order Placement):</strong> Name,
                  10-digit mobile phone number, delivery address (for home delivery) or table number
                  (for dine-in), ordered items, payment mode, optional 12-digit UPI UTR reference
                  number, and loyalty point balances.
                </li>
                <li>
                  <strong className="text-slate-900">Shop &amp; Restaurant Owners:</strong> Owner
                  name, registered email address, store name/slug, business category, address,
                  WhatsApp contact number, merchant UPI ID, catalog items, and subscription billing
                  records (plan tier, expiry date, payment reference IDs).
                </li>
                <li>
                  <strong className="text-slate-900">Technical &amp; Usage Metadata:</strong>{' '}
                  Basic browser storage keys (<span className="font-mono text-xs">localStorage</span>)
                  and PWA cache assets needed to keep storefronts responsive offline.
                </li>
              </ul>
            </section>

            <section id="priv-2" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">2. Purpose of Processing</h2>
              <p>We process personal data solely on the basis of user consent and legitimate order fulfillment purposes:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Routing customer orders directly to the selected shop or restaurant owner.</li>
                <li>Calculating delivery charges, order totals, and store-specific loyalty rewards.</li>
                <li>Allowing merchants to manually verify direct UPI payments via optional UTR references.</li>
                <li>Generating user-initiated WhatsApp order confirmation and status update links.</li>
                <li>Managing merchant accounts, authentication, and SaaS subscription invoices.</li>
                <li>Improving platform security, preventing abuse, and fulfilling legal obligations.</li>
              </ul>
            </section>

            <section id="priv-3" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                3. Third-Party Data Processors &amp; Disclosures
              </h2>
              <p>Duklo works with the following trusted infrastructure providers:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-slate-900">Supabase:</strong> Cloud PostgreSQL database,
                  authentication, realtime order updates, and media storage.
                </li>
                <li>
                  <strong className="text-slate-900">Razorpay:</strong> Processes SaaS subscription
                  plan payments from shop owners only. Duklo never stores card numbers, CVVs, or
                  net-banking passwords.
                </li>
                <li>
                  <strong className="text-slate-900">WhatsApp (<span className="font-mono text-xs">wa.me</span>):</strong>{' '}
                  Order confirmations and updates open user-initiated links in WhatsApp governed by
                  WhatsApp&apos;s own privacy policy.
                </li>
                <li>
                  <strong className="text-slate-900">Google AdSense &amp; Cookies Notice:</strong>{' '}
                  If enabled in the future, advertising cookies apply exclusively on the main
                  Duklo SaaS landing/informational pages and are{' '}
                  <strong className="text-slate-900">never</strong> displayed on customer store
                  catalogs or checkout drawers.
                </li>
              </ul>
            </section>

            <section id="priv-4" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">4. Data Retention &amp; Security</h2>
              <p>
                Order records and subscription invoices are retained only for as long as needed to
                support store operations, warranty/dispute resolution, and applicable Indian tax or
                statutory obligations. All traffic is transmitted over HTTPS with strict security
                headers, row-level access controls, and hashed credentials.
              </p>
            </section>

            <section id="priv-5" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                5. Your Rights (Access, Correction &amp; Erasure)
              </h2>
              <p>
                Under India&apos;s DPDP Act, you have the right to request access to your personal
                data, ask for correction of inaccurate details, withdraw consent, or request
                deletion of your account or order records by contacting our Grievance Officer below.
              </p>
              <div className="pt-2 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleGo({ view: 'delete-data' })}
                  className="rounded-full bg-[#FF6B00] px-4 py-2 text-xs font-bold text-white hover:bg-[#E65A00] cursor-pointer"
                >
                  Request Data Deletion →
                </button>
                <button
                  type="button"
                  onClick={() => handleGo({ view: 'unsubscribe' })}
                  className="rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Manage Email Preferences
                </button>
              </div>
            </section>

            <section id="priv-6" className="scroll-mt-24 rounded-xl border border-[#FED7AA] bg-[#FFF7ED]/70 p-5 space-y-2 text-sm">
              <h2 className="text-base font-bold text-[#111827]">
                6. Grievance Officer &amp; Privacy Contact
              </h2>
              {!hasCustomGrievance && (
                <p className="text-xs text-slate-500">
                  Update these placeholder details with your registered entity information before
                  going live.
                </p>
              )}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-slate-700">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Grievance Officer Name</dt>
                  <dd className="font-semibold text-slate-900">{contact.grievanceOfficerName}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Privacy Email</dt>
                  <dd className="font-mono text-xs text-slate-900">
                    <a href={`mailto:${contact.privacyEmail}`} className="hover:text-[#FF6B00] hover:underline">
                      {contact.privacyEmail}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Registered Address</dt>
                  <dd className="text-slate-800">{contact.officeAddress}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Response Timeline</dt>
                  <dd className="text-slate-800">{contact.grievanceSla}</dd>
                </div>
              </dl>
            </section>
          </article>
        )}

        {page === 'terms' && (
          <article className="saas-card p-6 sm:p-10 space-y-7">
            <header className="border-b border-slate-100 pb-5">
              <p className="text-xs font-semibold text-[#FF6B00] mb-2">Effective December 2026</p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] font-display">
                Terms &amp; Conditions
              </h1>
              <p className="mt-2 text-sm text-[#4B5563] leading-relaxed">
                These Terms govern access to and use of the Duklo SaaS platform by shop owners,
                restaurants, administrators, and end customers in India.
              </p>
            </header>

            <section id="terms-1" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                1. SaaS Technology Provider Disclaimer
              </h2>
              <p>
                <strong className="text-slate-900">
                  Duklo is strictly a software-as-a-service (SaaS) technology provider.
                </strong>{' '}
                Duklo is <strong className="text-slate-900">not</strong> a seller, merchant,
                marketplace, food business operator (FBO), payment aggregator, or delivery service.
                All orders placed through a store link form a direct contract solely between the
                Customer and the respective Shop or Restaurant Owner.
              </p>
            </section>

            <section id="terms-2" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                2. Shop &amp; Restaurant Owner Responsibilities
              </h2>
              <p>Each merchant independently owns and bears sole legal responsibility for:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Maintaining all applicable statutory registrations and licenses including{' '}
                  <strong className="text-slate-900">FSSAI</strong> (for food businesses),{' '}
                  <strong className="text-slate-900">GST</strong>, Shop &amp; Establishment, and
                  local municipal trade licenses.
                </li>
                <li>Product quality, freshness, allergen disclosures, hygiene, and packaging.</li>
                <li>Accurate pricing, stock availability, tax invoices, and delivery timelines.</li>
                <li>
                  Verifying direct UPI payments (including optional UTR numbers) before preparing or
                  dispatching orders, and honoring configured loyalty reward points.
                </li>
                <li>Handling all customer complaints, returns, replacements, and refunds.</li>
              </ul>
            </section>

            <section id="terms-3" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                3. SaaS Subscription Validity &amp; Renewal
              </h2>
              <p>
                Merchant dashboard access and premium storefront features depend on an active Trial,
                Monthly, or Yearly subscription plan. Plan validity extends from the confirmed
                payment date for the selected duration. Expired accounts may be paused until
                renewed through the dashboard billing screen.
              </p>
            </section>

            <section id="terms-4" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                4. Prohibited Goods &amp; Account Suspension
              </h2>
              <p>
                Merchants must not list illegal, counterfeit, restricted, or hazardous goods, abuse
                WhatsApp links for spam, or impersonate another business or Duklo system route.
                Duklo reserves the right to suspend or terminate violating storefronts without
                prior notice.
              </p>
            </section>

            <section id="terms-5" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                5. Intellectual Property &amp; Limitation of Liability
              </h2>
              <p>
                All platform code, design templates, QR rendering logic, and Duklo trademarks
                belong to Duklo. Merchants retain rights to their own store names, logos, and
                product images. To the maximum extent permitted under Indian law, Duklo shall
                not be liable for indirect, incidental, or consequential losses, food safety issues,
                delivery delays, or disputed direct UPI/COD transactions.
              </p>
            </section>

            <section id="terms-6" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                6. Governing Law &amp; Jurisdiction
              </h2>
              <p>
                These Terms are governed by and construed in accordance with the laws of India. Any
                disputes arising under these Terms shall be subject to the exclusive jurisdiction of
                the competent courts in India. Legal inquiries may be sent to{' '}
                <a
                  href={`mailto:${contact.legalEmail}`}
                  className="font-mono text-xs text-slate-900 hover:text-[#FF6B00] hover:underline"
                >
                  {contact.legalEmail}
                </a>
                .
              </p>
            </section>
          </article>
        )}

        {page === 'refund-policy' && (
          <article className="saas-card p-6 sm:p-10 space-y-7">
            <header className="border-b border-slate-100 pb-5">
              <p className="text-xs font-semibold text-[#FF6B00] mb-2">
                Effective December 2026 · Razorpay Verification Ready
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] font-display">
                Refund &amp; Cancellation Policy
              </h1>
              <p className="mt-2 text-sm text-[#4B5563] leading-relaxed">
                This policy clearly separates Duklo SaaS subscription billing (paid by store
                owners) from direct customer-to-store orders (COD or zero-commission UPI).
              </p>
            </header>

            <section id="ref-1" className="scroll-mt-24 space-y-3 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">
                1. SaaS Subscription Plans (Store Owners)
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong className="text-slate-900">Cancellation:</strong> Store owners may cancel
                  their upcoming renewal at any time before the end of the current billing cycle by
                  contacting support or choosing not to renew in the Subscription tab. Your store
                  remains active until the end of the already paid period.
                </li>
                <li>
                  <strong className="text-slate-900">Billing Cycle:</strong> Plans are prepaid for
                  the duration displayed at checkout (Free Trial, Monthly 30-day cycle, or Yearly
                  365-day cycle). Partial-month refunds are generally not issued once a billing
                  period has commenced.
                </li>
                <li>
                  <strong className="text-slate-900">Refund Eligibility &amp; Duplicates:</strong>{' '}
                  Full refunds are approved for duplicate charges, accidental debits caused by
                  technical errors, or unactivated subscriptions reported within{' '}
                  <strong className="text-slate-900">7 days</strong> of the transaction.
                </li>
                <li>
                  <strong className="text-slate-900">Refund Timeline:</strong> Approved refunds are
                  initiated back to the original payment method via Razorpay within{' '}
                  <strong className="text-slate-900">2 business days</strong> and typically reflect
                  in <strong className="text-slate-900">5–7 business days</strong> depending on your
                  bank or UPI provider.
                </li>
              </ul>
            </section>

            <section id="ref-2" className="scroll-mt-24 rounded-xl border border-[#FED7AA] bg-[#FFF7ED]/70 p-5 space-y-2 text-sm text-[#7C2D12] leading-relaxed">
              <h2 className="text-base font-bold text-[#111827]">
                2. Customer-to-Shop Orders (Direct UPI &amp; COD)
              </h2>
              <p>
                Duklo provides zero-commission ordering software and{' '}
                <strong>does not hold, escrow, or settle customer order funds</strong>. All Cash on
                Delivery (COD) and direct UPI payments go straight to the respective shop or
                restaurant owner&apos;s bank/UPI account.
              </p>
              <p>
                For order cancellations, missing items, quality concerns, or order refunds, please
                contact the store owner directly using the WhatsApp button or phone number on your
                order confirmation screen. Duklo cannot reverse direct UPI transfers made to a
                merchant.
              </p>
            </section>

            <section id="ref-3" className="scroll-mt-24 space-y-2 text-sm text-[#4B5563] leading-relaxed">
              <h2 className="text-lg font-bold text-[#111827]">3. How to Request a SaaS Refund</h2>
              <p>
                Email{' '}
                <a
                  href={`mailto:${contact.billingEmail}`}
                  className="font-mono text-xs text-slate-900 hover:text-[#FF6B00] hover:underline"
                >
                  {contact.billingEmail}
                </a>{' '}
                with your store slug, Razorpay Payment ID, transaction date, and reason for the
                refund request. Our billing team responds within 24–48 business hours.
              </p>
            </section>
          </article>
        )}

        {page === 'contact' && (
          <article className="space-y-7">
            <header className="saas-card p-6 sm:p-8">
              <p className="text-xs font-semibold text-[#FF6B00] mb-2">
                Merchant Support &amp; Grievance Redressal
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {contact.supportHeadline}
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                {contact.supportDescription}
              </p>
            </header>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                <Mail className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">Support &amp; Billing Email</h2>
                <p className="font-mono text-sm text-slate-800">
                  <a
                    href={`mailto:${contact.supportEmail}`}
                    className="hover:text-[#FF6B00] hover:underline"
                  >
                    {contact.supportEmail}
                  </a>
                </p>
                <p className="text-xs text-slate-500">
                  Billing &amp; refunds:{' '}
                  <a
                    href={`mailto:${contact.billingEmail}`}
                    className="font-mono hover:text-[#FF6B00] hover:underline"
                  >
                    {contact.billingEmail}
                  </a>
                </p>
                <p className="text-xs text-slate-500">
                  Partner &amp; business inquiries:{' '}
                  <a
                    href="mailto:duklo.app+partner@gmail.com"
                    className="font-mono hover:text-[#FF6B00] hover:underline"
                  >
                    duklo.app+partner@gmail.com
                  </a>
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                <MessageCircle className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">WhatsApp Support</h2>
                <p className="font-mono text-sm text-slate-800">{contact.whatsappNumber}</p>
                {hasCustomWhatsApp && whatsappUrl ? (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C831F] hover:underline"
                  >
                    Chat on WhatsApp →
                  </a>
                ) : (
                  <p className="text-xs text-slate-500">
                    Replace with your live business WhatsApp number before publishing.
                  </p>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                <Clock className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">Business Hours (IST)</h2>
                <p className="text-sm text-slate-800">{contact.businessHours}</p>
                <p className="text-xs text-slate-500">{contact.businessHoursNote}</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                <MapPin className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">Registered Office</h2>
                <p className="text-sm text-slate-800">{contact.officeAddress}</p>
                <p className="text-xs text-slate-500">{contact.officeRegionNote}</p>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-slate-900">Grievance Officer Redressal</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                For complaints regarding personal data, DPDP Act rights, or platform misuse, contact
                our designated Grievance Officer:
              </p>
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-sm border-t border-slate-100">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Name</dt>
                  <dd className="font-semibold text-slate-900">{contact.grievanceOfficerName}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Email</dt>
                  <dd className="font-mono text-xs text-slate-900">
                    <a
                      href={`mailto:${contact.privacyEmail}`}
                      className="hover:text-[#FF6B00] hover:underline"
                    >
                      {contact.privacyEmail}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Resolution SLA</dt>
                  <dd className="text-slate-800">{contact.grievanceSla}</dd>
                </div>
              </dl>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Send a Support Inquiry</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Submit a message directly to our support team (opens a pre-filled email draft or
                  records confirmation).
                </p>
              </div>
              {inquirySubmitted ? (
                <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs text-[#065F46] space-y-2">
                  <p className="font-bold">Thank you — your inquiry draft is ready.</p>
                  <p>
                    You can also reach us anytime at{' '}
                    <a
                      href={`mailto:${contact.supportEmail}?subject=${encodeURIComponent(`Duklo Support: ${inquiryName}`)}&body=${encodeURIComponent(inquiryMessage)}`}
                      className="font-mono font-semibold underline"
                    >
                      {contact.supportEmail}
                    </a>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setInquirySubmitted(false);
                      setInquiryMessage('');
                      setInquiryConsent(false);
                    }}
                    className="font-semibold text-[#0C831F] hover:underline cursor-pointer"
                  >
                    Send another message
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inquiryConsent) return;
                    setInquirySubmitted(true);
                  }}
                  className="space-y-3.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="inq-name" className="block text-xs font-semibold text-slate-700 mb-1">
                        Your Name *
                      </label>
                      <input
                        id="inq-name"
                        type="text"
                        required
                        value={inquiryName}
                        onChange={(e) => setInquiryName(e.target.value)}
                        placeholder="e.g. Rajesh Sharma"
                        className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                      />
                    </div>
                    <div>
                      <label htmlFor="inq-email" className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address *
                      </label>
                      <input
                        id="inq-email"
                        type="email"
                        required
                        value={inquiryEmail}
                        onChange={(e) => setInquiryEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="inq-msg" className="block text-xs font-semibold text-slate-700 mb-1">
                      How can we help? *
                    </label>
                    <textarea
                      id="inq-msg"
                      rows={3}
                      required
                      value={inquiryMessage}
                      onChange={(e) => setInquiryMessage(e.target.value)}
                      placeholder="Describe your store setup, billing, or privacy question..."
                      className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                    />
                  </div>
                  <label className="flex items-start gap-2.5 rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-3 cursor-pointer">
                    <input
                      id="inq-consent"
                      type="checkbox"
                      required
                      checked={inquiryConsent}
                      onChange={(e) => setInquiryConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                    />
                    <span className="text-[11px] leading-relaxed text-[#4B5563]">
                      I consent to Duklo using my name and email address to respond to this
                      support inquiry in accordance with the{' '}
                      <button
                        type="button"
                        onClick={() => handleGo({ view: 'privacy' })}
                        className="font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                      >
                        Privacy Policy
                      </button>
                      . <span className="text-red-600">*</span>
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={!inquiryConsent}
                    className="rounded-full btn-brand-orange px-6 py-2.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    Submit Support Inquiry
                  </button>
                </form>
              )}
            </section>
          </article>
        )}

        {page === 'developer' && (
          <article className="space-y-8">
            <header>
              <p className="text-xs font-semibold text-[#FF6B00] mb-2">Platform &amp; Engineering</p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Developer Details
              </h1>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                Duklo is engineered as a fast, multi-tenant Progressive Web App built for Indian
                neighborhood retail stores, kirana shops, cafes, and dine-in restaurants.
              </p>
            </header>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Code2 className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Application Stack</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  React 19, TypeScript, Tailwind CSS v4, Vite, Recharts for sales analytics, Lucide
                  icons, and client-side QR code generation via{' '}
                  <span className="font-mono text-xs">qrcode</span>.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Database className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">
                  Database &amp; Supabase Ready
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Ships with <span className="font-mono text-xs">supabase_schema.sql</span> defining{' '}
                  <span className="font-mono text-xs">shops</span>,{' '}
                  <span className="font-mono text-xs">products</span>,{' '}
                  <span className="font-mono text-xs">orders</span>,{' '}
                  <span className="font-mono text-xs">subscription_plans</span>,{' '}
                  <span className="font-mono text-xs">subscription_payments</span>, and strict RLS
                  policies.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Smartphone className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Progressive Web App</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Installable on Android, iOS, and desktop via Web App Manifest, offline service
                  worker caching, maskable launcher icons, and in-app install prompts.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <Shield className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Security &amp; Payments</h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Direct zero-commission Shop UPI links with optional 12-digit UTR checks, server-side
                  Razorpay HMAC-SHA256 verification template, and hardened production HTTP headers.
                </p>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Developer &amp; Support Contact</h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Product Name</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    Duklo Multi-Tenant Commerce
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Support Email</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-slate-800">
                    <Mail className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                    <a
                      href={`mailto:${contact.supportEmail}`}
                      className="hover:text-[#FF6B00] hover:underline"
                    >
                      {contact.supportEmail}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Architecture</dt>
                  <dd className="mt-0.5 text-slate-800">Multi-tenant slug &amp; subdomain ready</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Platform Region</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1.5 text-slate-800">
                    <Globe className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                    India (INR · UPI · WhatsApp)
                  </dd>
                </div>
              </dl>
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleGo({ view: 'contact' })}
                  className="text-xs font-semibold text-[#FF6B00] hover:underline cursor-pointer"
                >
                  Open full Contact &amp; Grievance Redressal page →
                </button>
              </div>
            </section>
          </article>
        )}
          </div>
        </div>
      </main>

      <footer className="bg-white border-t border-[#E5E7EB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B7280]">
          <div className="flex flex-wrap items-center gap-3">
            <SnapOrderLogo size="sm" />
            <span className="hidden sm:inline text-slate-300">|</span>
            <BrandFooterCredit className="text-left" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={() => handleGo({ view: 'privacy' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => handleGo({ view: 'terms' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => handleGo({ view: 'refund-policy' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Refund Policy
            </button>
            <button
              type="button"
              onClick={() => handleGo({ view: 'contact' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Contact Us
            </button>
            <button
              type="button"
              onClick={() => handleGo({ view: 'delete-data' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Delete Data
            </button>
            <button
              type="button"
              onClick={() => handleGo({ view: 'unsubscribe' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Unsubscribe
            </button>
            <button
              type="button"
              onClick={() => handleGo({ view: 'developer' })}
              className="hover:text-slate-900 cursor-pointer"
            >
              Developer
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
