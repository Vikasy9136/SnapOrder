import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MessageCircle,
  RotateCcw,
  Search,
  Send,
  Upload,
  Users,
} from 'lucide-react';
import { uploadMediaFile } from '../../lib/mediaUpload';
import type { Order, Shop } from '../../types';
import { formatINR, getStorefrontUrl } from '../../utils/commerce';
import {
  buildWaMeUrl,
  extractUniqueCustomers,
  isSafePromoImageUrl,
  renderPromoMessage,
  WHATSAPP_PROMO_TEMPLATES,
} from '../../utils/whatsapp';

interface WhatsAppPromoSenderProps {
  shop: Shop;
  orders: Order[];
}

type AudienceFilter = 'all' | 'repeat' | 'inactive15';

export const WhatsAppPromoSender: React.FC<WhatsAppPromoSenderProps> = ({ shop, orders }) => {
  const storeUrl = getStorefrontUrl(shop.slug);
  const allCustomers = useMemo(() => extractUniqueCustomers(orders), [orders]);

  const [filter, setFilter] = useState<AudienceFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedPhones, setSelectedPhones] = useState<Set<string>>(() => new Set());
  const [sentPhones, setSentPhones] = useState<Set<string>>(() => new Set());

  const [templateId, setTemplateId] = useState<string>(WHATSAPP_PROMO_TEMPLATES[0].id);
  const [discount, setDiscount] = useState<number>(WHATSAPP_PROMO_TEMPLATES[0].defaultDiscount);
  const [promoCode, setPromoCode] = useState<string>(WHATSAPP_PROMO_TEMPLATES[0].defaultCode);
  const [messageBody, setMessageBody] = useState<string>(WHATSAPP_PROMO_TEMPLATES[0].body);

  const defaultBanner = shop.themeConfig?.bannerUrl || shop.heroImageUrl || '';
  const [posterUrl, setPosterUrl] = useState<string>(defaultBanner);
  const [uploading, setUploading] = useState(false);
  const [posterFeedback, setPosterFeedback] = useState<string>('');
  const [posterError, setPosterError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCustomers.filter((c) => {
      if (filter === 'repeat' && !c.isRepeat) return false;
      if (filter === 'inactive15' && !c.isInactive15Days) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.displayPhone.toLowerCase().includes(q) ||
          c.phoneKey.includes(q)
        );
      }
      return true;
    });
  }, [allCustomers, filter, search]);

  const selectedCustomers = useMemo(
    () => allCustomers.filter((c) => selectedPhones.has(c.phoneKey)),
    [allCustomers, selectedPhones]
  );

  const previewSampleName = selectedCustomers[0]?.name || allCustomers[0]?.name || 'Ananya';
  const renderedPreview = useMemo(
    () =>
      renderPromoMessage(messageBody, {
        customerName: previewSampleName,
        shopName: shop.name,
        discount,
        promoCode,
        storeUrl,
      }),
    [messageBody, previewSampleName, shop.name, discount, promoCode, storeUrl]
  );

  const validPosterUrl = isSafePromoImageUrl(posterUrl) ? posterUrl.trim() : '';
  const bannerChoices = useMemo(() => {
    const list: { label: string; url: string }[] = [];
    if (shop.themeConfig?.bannerUrl && isSafePromoImageUrl(shop.themeConfig.bannerUrl)) {
      list.push({ label: 'Theme Banner', url: shop.themeConfig.bannerUrl });
    }
    if (
      shop.heroImageUrl &&
      isSafePromoImageUrl(shop.heroImageUrl) &&
      shop.heroImageUrl !== shop.themeConfig?.bannerUrl
    ) {
      list.push({ label: 'Store Hero', url: shop.heroImageUrl });
    }
    return list;
  }, [shop.themeConfig?.bannerUrl, shop.heroImageUrl]);

  const handleSelectTemplate = (id: string) => {
    const found = WHATSAPP_PROMO_TEMPLATES.find((t) => t.id === id);
    if (!found) return;
    setTemplateId(found.id);
    setDiscount(found.defaultDiscount);
    setPromoCode(found.defaultCode);
    setMessageBody(found.body);
  };

  const togglePhone = (phoneKey: string) => {
    setSelectedPhones((prev) => {
      const next = new Set(prev);
      if (next.has(phoneKey)) next.delete(phoneKey);
      else next.add(phoneKey);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedPhones((prev) => {
      const next = new Set(prev);
      filteredCustomers.forEach((c) => next.add(c.phoneKey));
      return next;
    });
  };

  const clearSelection = () => setSelectedPhones(new Set());

  const markSent = (phoneKey: string) => {
    setSentPhones((prev) => new Set(prev).add(phoneKey));
  };

  const handleUploadPoster = async (file: File) => {
    setPosterError('');
    setPosterFeedback('');
    setUploading(true);
    try {
      const res = await uploadMediaFile(file, 'campaigns', shop.slug);
      setPosterUrl(res.url);
      setPosterFeedback('Poster uploaded to Supabase Storage!');
    } catch (err) {
      setPosterError(
        err instanceof Error
          ? err.message
          : 'Upload failed. You can paste a direct image URL below.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleCopyImage = async () => {
    if (!validPosterUrl) return;
    setPosterError('');
    setPosterFeedback('');
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Clipboard image copy is not supported on this browser.');
      }
      const res = await fetch(validPosterUrl);
      if (!res.ok) throw new Error('Unable to fetch image.');
      const blob = await res.blob();
      const pngBlob = blob.type === 'image/png' ? blob : await convertBlobToPng(blob);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      setPosterFeedback('Image copied! Paste directly into your WhatsApp chat.');
    } catch {
      setPosterError('Could not copy image directly (CORS or browser restriction). Use Download Poster instead.');
    }
  };

  const handleDownloadPoster = async () => {
    if (!validPosterUrl) return;
    setPosterError('');
    setPosterFeedback('');
    try {
      const res = await fetch(validPosterUrl);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `${shop.slug}-promo-poster.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      setPosterFeedback('Poster downloaded!');
    } catch {
      const a = document.createElement('a');
      a.href = validPosterUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      setPosterFeedback('Opened poster in a new tab — save image to share.');
    }
  };

  const sentCount = allCustomers.filter((c) => sentPhones.has(c.phoneKey)).length;

  return (
    <section className="space-y-6 pt-6 border-t border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-[#0C831F]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-[#111827] font-display">
              WhatsApp Promo Sender (Existing Customers)
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[#4B5563] mt-0.5">
            Free <span className="font-mono text-xs">wa.me</span> campaign sender — pick past
            customers, customize a rich emoji template, attach a poster, and send 1-by-1 without
            duplicate spam.
          </p>
        </div>
        {sentCount > 0 && (
          <button
            type="button"
            onClick={() => setSentPhones(new Set())}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer self-start"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Sent ({sentCount})
          </button>
        )}
      </div>

      {/* 4 Ready-Made Promo Template Pills */}
      <div className="flex flex-wrap gap-2">
        {WHATSAPP_PROMO_TEMPLATES.map((tpl) => {
          const active = tpl.id === templateId;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleSelectTemplate(tpl.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FF6B00] text-white border-[#FF6B00] shadow-sm'
                  : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#FED7AA] hover:bg-[#FFF5EB]'
              }`}
            >
              {tpl.emoji} {tpl.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Editor + Poster Panel */}
        <div className="lg:col-span-7 space-y-5">
          <div className="saas-card p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="promo-discount" className="block text-xs font-semibold text-[#111827] mb-1">
                  Discount (%)
                </label>
                <input
                  id="promo-discount"
                  type="number"
                  min={0}
                  max={90}
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="promo-code" className="block text-xs font-semibold text-[#111827] mb-1">
                  Promo Code
                </label>
                <input
                  id="promo-code"
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="promo-message" className="block text-xs font-semibold text-[#111827] mb-1">
                Promo Message (editable before sending)
              </label>
              <textarea
                id="promo-message"
                rows={6}
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-sm leading-relaxed focus:outline-none focus:border-[#FF6B00]"
              />
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Placeholders: <span className="font-mono">{'{{customerName}}'}</span>,{' '}
                <span className="font-mono">{'{{shopName}}'}</span>,{' '}
                <span className="font-mono">{'{{discount}}'}</span>,{' '}
                <span className="font-mono">{'{{promoCode}}'}</span>,{' '}
                <span className="font-mono">{'{{storeUrl}}'}</span>
              </p>
            </div>
          </div>

          {/* Dynamic Offer Image / Poster */}
          <div className="saas-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-[#111827]">Offer Poster / Banner Image</h4>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadPoster(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#FED7AA] bg-[#FFF5EB] px-3 py-1.5 text-xs font-bold text-[#C2410C] hover:bg-orange-100 disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {uploading ? 'Uploading...' : 'Upload Poster'}
              </button>
            </div>

            <input
              type="url"
              value={posterUrl}
              onChange={(e) => setPosterUrl(e.target.value)}
              placeholder="Paste offer image URL (https://...) or upload above"
              className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
            />

            {bannerChoices.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {bannerChoices.map((b) => (
                  <button
                    key={b.url}
                    type="button"
                    onClick={() => setPosterUrl(b.url)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      posterUrl === b.url
                        ? 'border-[#FF6B00] bg-[#FFF5EB] text-[#C2410C]'
                        : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    Use {b.label}
                  </button>
                ))}
              </div>
            )}

            {validPosterUrl && (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-[#E5E7EB] overflow-hidden bg-slate-50 max-h-48">
                  <img
                    src={validPosterUrl}
                    alt="WhatsApp promo poster preview"
                    className="w-full h-44 object-cover"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyImage()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Image
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPoster()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download Poster
                  </button>
                  <span className="self-center text-[11px] text-[#6B7280]">
                    Paste or attach inside WhatsApp after opening the chat.
                  </span>
                </div>
              </div>
            )}

            {posterFeedback && (
              <p className="text-xs font-semibold text-[#0C831F]">{posterFeedback}</p>
            )}
            {posterError && <p className="text-xs font-medium text-red-600">{posterError}</p>}
          </div>
        </div>

        {/* Live WhatsApp Chat Bubble Preview */}
        <div className="lg:col-span-5">
          <div className="saas-card p-5 space-y-4 sticky top-20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#111827]">Live WhatsApp Preview</span>
              <span className="text-[11px] font-semibold text-[#0C831F]">
                For: {previewSampleName}
              </span>
            </div>

            <div className="rounded-2xl bg-[#EFEAE2] p-4 border border-stone-200 space-y-2">
              <div className="ml-auto max-w-[92%] rounded-2xl rounded-tr-sm bg-[#D9FDD3] shadow-sm overflow-hidden border border-emerald-200/70">
                {validPosterUrl && (
                  <img
                    src={validPosterUrl}
                    alt="Promo banner inside chat preview"
                    className="w-full h-36 object-cover"
                  />
                )}
                <div className="p-3 text-xs sm:text-[13px] text-[#111827] whitespace-pre-wrap leading-relaxed">
                  {renderedPreview}
                </div>
                <div className="mx-3 mb-2.5 rounded-lg bg-white/80 border border-emerald-200/60 px-2.5 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#111827] truncate">{shop.name}</div>
                    <div className="text-[10px] text-[#6B7280] truncate">{storeUrl}</div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-[#0C831F] shrink-0" aria-hidden="true" />
                </div>
              </div>
            </div>

            <a
              href={buildWaMeUrl('', renderedPreview)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0C831F] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0a6b19] transition-colors"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              Open in WhatsApp (Choose Contact)
            </a>
          </div>
        </div>
      </div>

      {/* Dynamic Existing Customers & Smart Queue */}
      <div className="saas-card overflow-hidden">
        <div className="p-5 border-b border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
              <h4 className="text-sm font-bold text-[#111827]">
                Past Customers ({filteredCustomers.length})
              </h4>
              {selectedCustomers.length > 0 && (
                <span className="rounded-full bg-[#FFF5EB] border border-[#FED7AA] px-2.5 py-0.5 text-[11px] font-bold text-[#C2410C]">
                  {selectedCustomers.length} selected
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={selectAllVisible}
                disabled={filteredCustomers.length === 0}
                className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-xs font-semibold text-[#111827] hover:bg-[#F9FAFB] disabled:opacity-50 cursor-pointer"
              >
                Select All Visible
              </button>
              {selectedCustomers.length > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-xs font-semibold text-[#4B5563] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer name or phone..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E7EB] text-xs sm:text-sm focus:outline-none focus:border-[#FF6B00]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Customers' },
                  { id: 'repeat', label: 'Repeat Customers' },
                  { id: 'inactive15', label: 'Inactive 15+ Days' },
                ] as { id: AudienceFilter; label: string }[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                    filter === chip.id
                      ? 'bg-[#111827] text-white border-[#111827]'
                      : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:bg-[#F9FAFB]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280]">
            {allCustomers.length === 0
              ? 'No past orders yet. Customers will appear here automatically after their first order.'
              : 'No customers match the current search or filter.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {filteredCustomers.map((c) => {
              const selected = selectedPhones.has(c.phoneKey);
              const sent = sentPhones.has(c.phoneKey);
              const personalMsg = renderPromoMessage(messageBody, {
                customerName: c.name,
                shopName: shop.name,
                discount,
                promoCode,
                storeUrl,
              });
              const waHref = buildWaMeUrl(c.displayPhone, personalMsg);

              return (
                <div
                  key={c.phoneKey}
                  className={`px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    sent ? 'bg-emerald-50/40' : selected ? 'bg-[#FFF5EB]/60' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <label className="flex items-start sm:items-center gap-3 min-w-0 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => togglePhone(c.phoneKey)}
                      className="mt-1 sm:mt-0 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#111827] truncate">{c.name}</span>
                        {c.isRepeat && (
                          <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-[#C2410C]">
                            Repeat
                          </span>
                        )}
                        {c.isInactive15Days && (
                          <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {c.daysSinceLastOrder}d ago
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#6B7280] flex flex-wrap gap-x-2">
                        <span className="font-mono">{c.displayPhone}</span>
                        <span>· {c.totalOrders} order{c.totalOrders === 1 ? '' : 's'}</span>
                        <span>· {formatINR(c.totalSpent)}</span>
                        <span>
                          · Last: {new Date(c.lastOrderAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                        </span>
                      </div>
                    </div>
                  </label>

                  <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markSent(c.phoneKey)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                        sent
                          ? 'bg-emerald-100 text-[#065F46] border border-emerald-300'
                          : 'bg-[#0C831F] text-white hover:bg-[#0a6b19]'
                      }`}
                    >
                      {sent ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Sent
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          Send on WhatsApp
                        </>
                      )}
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedCustomers.length > 0 && (
          <div className="px-5 py-3.5 bg-[#FFF5EB] border-t border-[#FED7AA] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#9A3412]">
              <Check className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
              {selectedCustomers.length} customer{selectedCustomers.length === 1 ? '' : 's'} queued ·{' '}
              {selectedCustomers.filter((c) => sentPhones.has(c.phoneKey)).length} sent this session
            </span>
            <span className="text-[#9A3412]/80">
              Click <strong>Send on WhatsApp</strong> on each row to open their pre-filled chat safely.
            </span>
          </div>
        )}
      </div>
    </section>
  );
};

async function convertBlobToPng(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 800;
      canvas.height = img.naturalHeight || 800;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((out) => {
        URL.revokeObjectURL(url);
        if (out) resolve(out);
        else reject(new Error('PNG conversion failed'));
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}
