import React, { useEffect, useMemo, useState } from 'react';
import { getBaseUrl } from '../../utils/url';
import { SearchableSelect } from '../SearchableSelect';
import {
  BookOpen,
  Check,
  Copy,
  Info,
  MessageCircle,
  Printer,
  RotateCcw,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Shop } from '../../types';
import { CREATE_RESELLER_FN } from '../../services/governanceService';
import {
  buildSetupGuideWhatsAppMessage,
  buildSetupGuideWhatsAppUrl,
  CHROME_KIOSK_FLAG,
  CHROME_TARGET_EXAMPLE,
  computeChecklistProgress,
  loadChecklistState,
  RESTAURANT_CHECKLIST_STEPS,
  RETAIL_CHECKLIST_STEPS,
  saveChecklistState,
  THERMAL_PRINTER_STEPS,
  type SetupGuideCategory,
} from '../../utils/setupGuide';

interface SetupGuideTabProps {
  shops?: Shop[];
  initialCategory?: SetupGuideCategory;
  preselectedShopSlug?: string;
  preselectedShopName?: string;
  preselectedPhone?: string;
  compact?: boolean;
  /** Strictly true only inside the Super Admin Console (/mai-hi-hun). */
  isAdminView?: boolean;
}

const CATEGORY_TABS: {
  id: SetupGuideCategory;
  label: string;
  shortLabel: string;
  Icon: React.ElementType;
}[] = [
  { id: 'restaurant', label: 'Restaurant / Cafe', shortLabel: 'Restaurant', Icon: UtensilsCrossed },
  { id: 'retail', label: 'Retail Shop', shortLabel: 'Retail', Icon: Store },
  { id: 'printer', label: 'Thermal Auto-Print', shortLabel: 'Printer', Icon: Printer },
];

export const SetupGuideTab: React.FC<SetupGuideTabProps> = ({
  shops = [],
  initialCategory = 'restaurant',
  preselectedShopSlug = '',
  preselectedShopName = '',
  preselectedPhone = '',
  compact = false,
  isAdminView = false,
}) => {
  const [category, setCategory] = useState<SetupGuideCategory>(initialCategory);
  const [selectedSlug, setSelectedSlug] = useState<string>(preselectedShopSlug);
  const [targetPhone, setTargetPhone] = useState<string>(preselectedPhone);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedShop = useMemo(
    () => (selectedSlug ? shops.find((s) => s.slug === selectedSlug) : undefined),
    [shops, selectedSlug]
  );

  const checklistStoreKey = selectedSlug || 'global';
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() =>
    loadChecklistState(checklistStoreKey)
  );

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (preselectedShopSlug) {
      setSelectedSlug(preselectedShopSlug);
    }
  }, [preselectedShopSlug]);

  useEffect(() => {
    if (preselectedPhone) {
      setTargetPhone(preselectedPhone);
    }
  }, [preselectedPhone]);

  useEffect(() => {
    setCheckedMap(loadChecklistState(checklistStoreKey));
  }, [checklistStoreKey]);

  const handleSelectShop = (slug: string) => {
    setSelectedSlug(slug);
    const match = shops.find((s) => s.slug === slug);
    if (match?.phoneWhatsApp) {
      setTargetPhone(match.phoneWhatsApp);
    }
  };

  const toggleStep = (stepId: string) => {
    setCheckedMap((prev) => {
      const next = { ...prev, [stepId]: !prev[stepId] };
      saveChecklistState(checklistStoreKey, next);
      return next;
    });
  };

  const handleResetChecklist = () => {
    const steps =
      category === 'restaurant' ? RESTAURANT_CHECKLIST_STEPS : RETAIL_CHECKLIST_STEPS;
    setCheckedMap((prev) => {
      const next = { ...prev };
      for (const s of steps) delete next[s.id];
      saveChecklistState(checklistStoreKey, next);
      return next;
    });
  };

  const copyValue = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const activeSteps =
    category === 'restaurant' ? RESTAURANT_CHECKLIST_STEPS : RETAIL_CHECKLIST_STEPS;
  const progress = computeChecklistProgress(activeSteps, checkedMap);

  const shareOrigin = getBaseUrl();
  const shareShopName = selectedShop?.name || preselectedShopName || undefined;
  const shareShopSlug = selectedShop?.slug || preselectedShopSlug || undefined;

  const waUrl = useMemo(
    () =>
      buildSetupGuideWhatsAppUrl(targetPhone, category, {
        shopName: shareShopName,
        shopSlug: shareShopSlug,
        origin: shareOrigin,
      }),
    [targetPhone, category, shareShopName, shareShopSlug, shareOrigin]
  );

  const plainGuideText = useMemo(
    () =>
      buildSetupGuideWhatsAppMessage(category, {
        shopName: shareShopName,
        shopSlug: shareShopSlug,
        origin: shareOrigin,
      }),
    [category, shareShopName, shareShopSlug, shareOrigin]
  );

  return (
    <div className={`space-y-5 ${compact ? '' : 'max-w-5xl'}`}>
      {/* Header */}
      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#111827] font-display flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#FF6B00] shrink-0" aria-hidden="true" />
              Setup &amp; Printer Guide
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Interactive onboarding checklists and Windows Chrome silent auto-print steps to follow or share on WhatsApp.
            </p>
          </div>
          {shops.length > 0 && (
            <div className="w-full sm:w-64 shrink-0">
              <label htmlFor="guide-store-select" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Personalize for store (optional)
              </label>
              <SearchableSelect
                id="guide-store-select"
                options={shops.map((s) => ({
                  value: s.slug,
                  label: s.name,
                  subtitle: `/${s.slug}`,
                  keywords: [s.phoneWhatsApp || '', s.ownerEmail || '', s.id],
                }))}
                value={selectedSlug}
                onChange={(val) => handleSelectShop(val)}
                placeholder="General template"
                searchPlaceholder="Search store by name, phone, or ID..."
                emptyText="No stores found"
                clearable
              />
            </div>
          )}
        </div>
      )}

      {/* 3 Category Tabs */}
      <div
        role="tablist"
        aria-label="Setup guide categories"
        className="grid grid-cols-3 gap-1.5 sm:gap-2 p-1 rounded-2xl bg-slate-100 border border-slate-200"
      >
        {CATEGORY_TABS.map(({ id, label, shortLabel, Icon }) => {
          const active = category === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(id)}
              className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2 sm:px-3 py-2.5 text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-white text-[#CC5500] shadow-xs border border-[#FED7AA]'
                  : 'text-slate-600 hover:text-[#111827] border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline whitespace-nowrap">{label}</span>
              <span className="sm:hidden truncate">{shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive Checklist Content (Restaurant or Retail) */}
      {(category === 'restaurant' || category === 'retail') && (
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-4 bg-[#FFF5EB]/60 border-b border-[#FED7AA]/70 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#111827]">
                {category === 'restaurant'
                  ? 'Restaurant / Cafe Onboarding Checklist'
                  : 'Retail Shop / Kirana Onboarding Checklist'}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-mono font-bold text-[#0C831F] tabular-nums">
                  {progress.completed} / {progress.total} completed ({progress.percent}%)
                </span>
                {selectedShop && (
                  <span className="font-mono text-[11px] bg-white border border-slate-200 px-2 py-0.5 rounded-md text-slate-700">
                    /{selectedShop.slug}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetChecklist}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset
            </button>
          </div>

          {/* Progress Bar */}
          <div className="h-1.5 w-full bg-slate-100">
            <div
              className="h-full bg-[#0C831F] transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <ul className="divide-y divide-slate-100">
            {activeSteps.map((step, idx) => {
              const checked = Boolean(checkedMap[step.id]);
              return (
                <li
                  key={step.id}
                  className={`p-4 sm:px-5 transition-colors ${
                    checked ? 'bg-emerald-50/35' : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <label className="relative flex items-center mt-0.5 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStep(step.id)}
                        aria-label={`Mark step ${idx + 1} complete: ${step.title}`}
                        className="w-5 h-5 rounded-md accent-[#0C831F] cursor-pointer"
                      />
                    </label>
                    <div className="min-w-0 flex-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        className="text-left w-full cursor-pointer"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] font-extrabold text-[#FF6B00]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={`text-sm font-bold leading-snug ${
                              checked ? 'line-through text-slate-500' : 'text-[#111827]'
                            }`}
                          >
                            {step.title}
                          </span>
                        </div>
                      </button>
                      <p className="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
                      {step.hint && (
                        <p className="text-[11px] font-medium text-slate-500">{step.hint}</p>
                      )}
                      {step.linkToPrinterTab && (
                        <button
                          type="button"
                          onClick={() => setCategory('printer')}
                          className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-[#FFF5EB] hover:bg-[#FFEDD5] px-2.5 py-1 text-[11px] font-bold text-[#CC5500] cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                          Open Thermal Auto-Print Steps →
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Thermal Printer Silent Auto-Print Guide */}
      {category === 'printer' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF5EB] p-4 flex items-start gap-3">
            <Info className="w-5 h-5 text-[#FF6B00] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-[#9A3412] leading-relaxed">
              <strong>Important Browser Note:</strong> Mobile/Tablet browsers do not support{' '}
              <code className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-[#FED7AA]">
                {CHROME_KIOSK_FLAG}
              </code>
              ; on tablets, tap the 1-tap Print button or use a local print bridge.
            </div>
          </div>

          <div className="space-y-3">
            {THERMAL_PRINTER_STEPS.map((item) => (
              <article
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex items-start gap-3.5 shadow-xs"
              >
                <div className="w-8 h-8 rounded-xl bg-[#FF6B00] text-white font-mono text-sm font-extrabold flex items-center justify-center shrink-0">
                  {item.step}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#111827]">{item.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{item.detail}</p>

                  {item.code && (
                    <div className="space-y-2.5 pt-1">
                      {/* 1-Tap Flag Box */}
                      <div className="rounded-xl bg-[#111827] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
                        <code className="font-mono text-xs sm:text-sm font-bold text-emerald-400 break-all">
                          {item.code}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyValue(item.code!, 'flag')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C831F] hover:bg-[#096c19] text-white px-3 py-1.5 text-xs font-bold shrink-0 cursor-pointer"
                        >
                          {copiedKey === 'flag' ? (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {copiedKey === 'flag' ? 'Copied Flag!' : 'Copy Flag'}
                        </button>
                      </div>

                      {/* Full Target Path Example */}
                      {item.exampleCode && (
                        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Windows Target Box Example
                            </span>
                            <button
                              type="button"
                              onClick={() => void copyValue(item.exampleCode!, 'example')}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                            >
                              {copiedKey === 'example' ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {copiedKey === 'example' ? 'Copied' : 'Copy Example'}
                            </button>
                          </div>
                          <code className="block font-mono text-[11px] sm:text-xs text-slate-100 break-all leading-relaxed">
                            {item.exampleCode}
                          </code>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 1-Tap Share Guide on WhatsApp Card */}
      <section className="rounded-2xl border border-emerald-200 bg-[#ECFDF5] p-4 sm:p-5 space-y-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-[#065F46]">
            Send Printer &amp; Setup Guide on WhatsApp
          </h3>
          <p className="text-xs text-[#065F46]/85">
            Enter a restaurant owner or technician&apos;s WhatsApp number (optional — leave blank to pick a contact in WhatsApp).
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="tel"
            inputMode="tel"
            value={targetPhone}
            onChange={(e) => setTargetPhone(e.target.value)}
            aria-label="Recipient WhatsApp number"
            placeholder="Optional 10-digit WhatsApp number"
            className="flex-1 rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0C831F]"
          />
          <button
            type="button"
            onClick={() => void copyValue(plainGuideText, 'guide')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-[#065F46] px-4 py-2.5 text-xs font-bold shrink-0 cursor-pointer"
          >
            {copiedKey === 'guide' ? (
              <Check className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4" aria-hidden="true" />
            )}
            {copiedKey === 'guide' ? 'Copied Text!' : 'Copy Guide'}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096c19] text-white px-4 py-2.5 text-xs font-bold shrink-0 transition-colors"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            Send Printer &amp; Setup Guide on WhatsApp
          </a>
        </div>
      </section>

      {/* Supabase Auth + Email Secrets Deployment Checklist (Super Admin ONLY) */}
      {isAdminView && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-[#111827]">
              Supabase Auth + Email Secrets (Admin Onboarding Function)
            </h3>
            <p className="text-xs text-slate-600">
              Run these commands once in your terminal to activate live Supabase Auth account creation and branded Gmail SMTP Welcome Emails when adding stores or sales agents (no RESEND_API_KEY needed).
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="rounded-xl bg-[#111827] border border-slate-800 p-3 flex flex-wrap items-start justify-between gap-2">
              <code className="font-mono text-[11px] sm:text-xs text-emerald-400 break-all leading-relaxed flex-1">
                supabase secrets set SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=vikashometv91@gmail.com SMTP_PASS=your_16_char_app_password SITE_URL={shareOrigin || 'https://your-domain.com'}
              </code>
              <button
                type="button"
                onClick={() =>
                  void copyValue(
                    `supabase secrets set SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=vikashometv91@gmail.com SMTP_PASS=your_16_char_app_password SITE_URL=${shareOrigin || 'https://your-domain.com'}`,
                    'smtp-secrets'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-[#0C831F] hover:bg-[#096c19] text-white px-2.5 py-1.5 text-[11px] font-bold shrink-0 cursor-pointer"
              >
                {copiedKey === 'smtp-secrets' ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {copiedKey === 'smtp-secrets' ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-[11px] sm:text-xs text-slate-100 break-all">
                supabase functions deploy admin-create-store admin-update-store-email send-order-receipt-email {CREATE_RESELLER_FN}
              </code>
              <button
                type="button"
                onClick={() =>
                  void copyValue(
                    `supabase functions deploy admin-create-store admin-update-store-email send-order-receipt-email ${CREATE_RESELLER_FN}`,
                    'deploy-fn'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 px-2.5 py-1.5 text-[11px] font-bold shrink-0 cursor-pointer"
              >
                {copiedKey === 'deploy-fn' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {copiedKey === 'deploy-fn' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              If your Supabase Dashboard uses editor slugs, paste <code className="font-mono text-slate-700">supabase/functions/create-reseller/index.ts</code> into <code className="font-mono text-slate-700">{CREATE_RESELLER_FN}</code> and redeploy so reseller welcome emails use Gmail SMTP instead of <code className="font-mono text-slate-700">RESEND_API_KEY</code>.
            </p>
          </div>
        </section>
      )}
    </div>
  );
};

/* ---------------- Contextual Slide-Over Drawer ---------------- */
interface SetupGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  shops?: Shop[];
  initialCategory?: SetupGuideCategory;
  preselectedShopSlug?: string;
  preselectedShopName?: string;
  preselectedPhone?: string;
}

export const SetupGuideDrawer: React.FC<SetupGuideDrawerProps> = ({
  open,
  onClose,
  shops = [],
  initialCategory = 'restaurant',
  preselectedShopSlug = '',
  preselectedShopName = '',
  preselectedPhone = '',
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Setup & Printer Guide Drawer"
    >
      <div className="flex-1" onClick={onClose} />
      <aside className="w-full max-w-xl h-full bg-[#F9FAFB] shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-5 h-16 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-[#111827] flex items-center gap-2 truncate">
              <BookOpen className="w-4 h-4 text-[#FF6B00] shrink-0" aria-hidden="true" />
              Setup &amp; Printer Guide
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              Quick reference{preselectedShopName ? ` · ${preselectedShopName}` : ''} — your form stays open underneath.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide drawer"
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <SetupGuideTab
            shops={shops}
            initialCategory={initialCategory}
            preselectedShopSlug={preselectedShopSlug}
            preselectedShopName={preselectedShopName}
            preselectedPhone={preselectedPhone}
            compact
          />
        </div>
      </aside>
    </div>
  );
};
