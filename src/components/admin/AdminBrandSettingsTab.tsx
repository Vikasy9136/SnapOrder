import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Instagram,
  Linkedin,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Palette,
  Phone,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Youtube,
} from 'lucide-react';
import { usePlatformSettings } from '../../contexts/PlatformSettingsContext';
import { deletePlatformAssetFile, uploadPlatformAssetFile } from '../../lib/mediaUpload';
import {
  DEFAULT_PLATFORM_SETTINGS,
  splitBrandWordmark,
  type PlatformSettings,
} from '../../utils/platformSettings';
import { useToast } from '../Toast';

export const AdminBrandSettingsTab: React.FC = () => {
  const { settings, tableMissing, refreshSettings, saveSettings } = usePlatformSettings();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const updateField = <K extends keyof PlatformSettings>(
    key: K,
    value: PlatformSettings[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateSocial = (key: keyof PlatformSettings['socialLinks'], value: string) => {
    setDraft((prev) => ({
      ...prev,
      socialLinks: {
        ...prev.socialLinks,
        [key]: value,
      },
    }));
  };

  const handleUploadLogo = async (file: File) => {
    setUploadingLogo(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadPlatformAssetFile(file);
      const nextDraft: PlatformSettings = { ...draft, logoUrl: uploaded.url };
      setDraft(nextDraft);
      const saved = await saveSettings(nextDraft);
      if (saved.ok) {
        await refreshSettings();
        showToast({
          title: 'Logo uploaded & applied',
          description: 'Your new brand logo is now live across the platform and favicon.',
          variant: 'success',
        });
      } else {
        showToast({
          title: 'Logo uploaded',
          description: saved.error || 'Click Save Changes to apply globally.',
          variant: 'info',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Logo upload failed. Try pasting an https:// URL.';
      setErrorMsg(msg);
      showToast({ title: 'Upload failed', description: msg, variant: 'error' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    const previousUrl = draft.logoUrl;
    setUploadingLogo(true);
    setErrorMsg('');
    try {
      const nextDraft: PlatformSettings = { ...draft, logoUrl: '' };
      setDraft(nextDraft);
      const saved = await saveSettings(nextDraft);
      if (previousUrl) {
        await deletePlatformAssetFile(previousUrl);
      }
      if (saved.ok) {
        await refreshSettings();
        showToast({
          title: 'Logo removed',
          description: `Reverted to the clean ${nextDraft.brandName} text wordmark.`,
          variant: 'success',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not remove logo.';
      setErrorMsg(msg);
      showToast({ title: 'Remove failed', description: msg, variant: 'error' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.brandName.trim()) {
      setErrorMsg('App Name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    const res = await saveSettings(draft);
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save platform brand settings.');
      showToast({
        title: 'Save failed',
        description: res.error || 'Check Super Admin permissions in Supabase.',
        variant: 'error',
      });
      return;
    }

    if (res.tableMissing) {
      showToast({
        title: 'Saved locally (SQL pending)',
        description: res.error,
        variant: 'info',
      });
      return;
    }

    await refreshSettings();
    showToast({
      title: 'Brand settings updated',
      description: `${res.settings.brandName} is now live across the platform, footers, logins, receipts & QR sheets.`,
      variant: 'success',
    });
  };

  const [wordFirst, wordSecond] = splitBrandWordmark(draft.brandName);
  const activeSocials = [
    { key: 'instagram' as const, label: 'Instagram', url: draft.socialLinks.instagram, Icon: Instagram },
    { key: 'youtube' as const, label: 'YouTube', url: draft.socialLinks.youtube, Icon: Youtube },
    { key: 'whatsapp_channel' as const, label: 'WhatsApp', url: draft.socialLinks.whatsapp_channel, Icon: MessageCircle },
    { key: 'linkedin' as const, label: 'LinkedIn', url: draft.socialLinks.linkedin, Icon: Linkedin },
  ].filter((s) => Boolean(s.url?.trim()));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Brand &amp; Contact Settings
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            One place to update your brand name, logo, support details, social links, colors, and footer developer credit globally.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft(DEFAULT_PLATFORM_SETTINGS)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset Defaults
        </button>
      </div>

      {tableMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Setup Note:</strong> Table <span className="font-mono">public.platform_settings</span> isn&apos;t created yet. Run{' '}
          <span className="font-mono">supabase/migrations/20261225_platform_settings.sql</span> in Supabase SQL Editor to persist changes globally across all devices.
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Editable Form */}
        <form onSubmit={handleSubmit} className="xl:col-span-7 space-y-5">
          {/* Identity & Colors */}
          <section className="saas-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Palette className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
              Brand Identity &amp; Colors
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ps-brand-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Brand Name *
                </label>
                <input
                  id="ps-brand-name"
                  type="text"
                  required
                  value={draft.brandName}
                  onChange={(e) => updateField('brandName', e.target.value)}
                  placeholder="SnapOrder"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-brand-tagline" className="block text-xs font-semibold text-slate-700 mb-1">
                  Brand Tagline
                </label>
                <input
                  id="ps-brand-tagline"
                  type="text"
                  value={draft.brandTagline}
                  onChange={(e) => updateField('brandTagline', e.target.value)}
                  placeholder="Smart QR Menu & Local Ordering"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ps-logo-url" className="block text-xs font-semibold text-slate-700 mb-1">
                App Logo (PNG / JPG / WebP / SVG — Max 5MB)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="ps-logo-url"
                  type="text"
                  value={draft.logoUrl}
                  onChange={(e) => updateField('logoUrl', e.target.value)}
                  placeholder="https://... or leave blank for text wordmark"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleUploadLogo(file);
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {uploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  Upload Logo
                </button>
                {draft.logoUrl && (
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => void handleRemoveLogo()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove Logo
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Uploads go to <span className="font-mono">platform-assets</span> and auto-save as your global logo and browser favicon.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ps-primary-color" className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ps-primary-color"
                    type="color"
                    value={draft.primaryColor}
                    onChange={(e) => updateField('primaryColor', e.target.value.toUpperCase())}
                    className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={draft.primaryColor}
                    onChange={(e) => updateField('primaryColor', e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="ps-secondary-color" className="block text-xs font-semibold text-slate-700 mb-1">
                  Secondary Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ps-secondary-color"
                    type="color"
                    value={draft.secondaryColor}
                    onChange={(e) => updateField('secondaryColor', e.target.value.toUpperCase())}
                    className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
                  />
                  <input
                    type="text"
                    value={draft.secondaryColor}
                    onChange={(e) => updateField('secondaryColor', e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-[#0C831F]"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Support Contact Details */}
          <section className="saas-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0C831F]" aria-hidden="true" />
              Support &amp; Contact Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ps-support-email" className="block text-xs font-semibold text-slate-700 mb-1">
                  Support Email
                </label>
                <input
                  id="ps-support-email"
                  type="email"
                  value={draft.supportEmail}
                  onChange={(e) => updateField('supportEmail', e.target.value)}
                  placeholder="vikashometv91@gmail.com"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-support-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  Support Phone
                </label>
                <input
                  id="ps-support-phone"
                  type="text"
                  value={draft.supportPhone}
                  onChange={(e) => updateField('supportPhone', e.target.value)}
                  placeholder="+91 98765 00000"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-support-wa" className="block text-xs font-semibold text-slate-700 mb-1">
                  Support WhatsApp
                </label>
                <input
                  id="ps-support-wa"
                  type="text"
                  value={draft.supportWhatsapp}
                  onChange={(e) => updateField('supportWhatsapp', e.target.value)}
                  placeholder="+91 98765 00000"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-website-url" className="block text-xs font-semibold text-slate-700 mb-1">
                  Website URL
                </label>
                <input
                  id="ps-website-url"
                  type="text"
                  value={draft.websiteUrl}
                  onChange={(e) => updateField('websiteUrl', e.target.value)}
                  placeholder="https://snaporder.ai.studio"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ps-office-address" className="block text-xs font-semibold text-slate-700 mb-1">
                Office Address
              </label>
              <input
                id="ps-office-address"
                type="text"
                value={draft.officeAddress}
                onChange={(e) => updateField('officeAddress', e.target.value)}
                placeholder="City, State, India"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
              />
            </div>
          </section>

          {/* Social Links & Developer Credit */}
          <section className="saas-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-700" aria-hidden="true" />
              Social Links &amp; Footer Developer Credit
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ps-ig" className="block text-xs font-semibold text-slate-700 mb-1">
                  Instagram URL
                </label>
                <input
                  id="ps-ig"
                  type="text"
                  value={draft.socialLinks.instagram || ''}
                  onChange={(e) => updateSocial('instagram', e.target.value)}
                  placeholder="https://instagram.com/..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-yt" className="block text-xs font-semibold text-slate-700 mb-1">
                  YouTube URL
                </label>
                <input
                  id="ps-yt"
                  type="text"
                  value={draft.socialLinks.youtube || ''}
                  onChange={(e) => updateSocial('youtube', e.target.value)}
                  placeholder="https://youtube.com/@..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-wac" className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp Channel URL
                </label>
                <input
                  id="ps-wac"
                  type="text"
                  value={draft.socialLinks.whatsapp_channel || ''}
                  onChange={(e) => updateSocial('whatsapp_channel', e.target.value)}
                  placeholder="https://whatsapp.com/channel/..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-li" className="block text-xs font-semibold text-slate-700 mb-1">
                  LinkedIn URL
                </label>
                <input
                  id="ps-li"
                  type="text"
                  value={draft.socialLinks.linkedin || ''}
                  onChange={(e) => updateSocial('linkedin', e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ps-dev-credit" className="block text-xs font-semibold text-slate-700 mb-1">
                  Developer Credit Text
                </label>
                <input
                  id="ps-dev-credit"
                  type="text"
                  value={draft.developerCreditText}
                  onChange={(e) => updateField('developerCreditText', e.target.value)}
                  placeholder="Developed by Vikas Yadav"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label htmlFor="ps-dev-url" className="block text-xs font-semibold text-slate-700 mb-1">
                  Developer Credit Link (optional)
                </label>
                <input
                  id="ps-dev-url"
                  type="text"
                  value={draft.developerCreditUrl}
                  onChange={(e) => updateField('developerCreditUrl', e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: draft.primaryColor || '#FF6B00' }}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              Save Brand Settings
            </button>
          </div>
        </form>

        {/* Live Preview Card */}
        <aside className="xl:col-span-5 xl:sticky xl:top-20 space-y-4">
          <div className="saas-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Live Footer &amp; Contact Preview
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0C831F]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Live Sync
              </span>
            </div>

            <div className="p-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {draft.logoUrl ? (
                  <img
                    src={draft.logoUrl}
                    alt={draft.brandName}
                    className="w-8 h-8 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                  />
                ) : (
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-extrabold text-white shrink-0"
                    style={{ backgroundColor: draft.primaryColor || '#FF6B00' }}
                  >
                    {(draft.brandName || 'S').trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="text-sm font-bold font-display leading-none text-[#0B1220] truncate">
                  {wordFirst}
                  {wordSecond && (
                    <span style={{ color: draft.primaryColor || '#FF6B00' }}>{wordSecond}</span>
                  )}
                </span>
              </div>
              <span
                className="inline-flex items-center rounded-full px-3 py-1.5 text-[11px] font-bold text-white shrink-0"
                style={{ backgroundColor: draft.primaryColor || '#FF6B00' }}
              >
                Order Now
              </span>
            </div>

            <div className="p-5 bg-[#F9FAFB] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {draft.brandTagline || 'Smart QR Menu & Local Ordering'}
                  </div>
                  <div className="text-[11px] text-slate-500">Navbar logo, accent &amp; footer preview</div>
                </div>
                <span
                  className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold text-white shrink-0"
                  style={{ backgroundColor: draft.secondaryColor || '#0C831F' }}
                >
                  Open
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600">
                {draft.supportEmail && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: draft.primaryColor }} aria-hidden="true" />
                    <span className="truncate">{draft.supportEmail}</span>
                  </div>
                )}
                {draft.supportPhone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: draft.secondaryColor }} aria-hidden="true" />
                    <span>{draft.supportPhone}</span>
                  </div>
                )}
                {draft.supportWhatsapp && (
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-3.5 h-3.5 shrink-0 text-[#0C831F]" aria-hidden="true" />
                    <span>WhatsApp: {draft.supportWhatsapp}</span>
                  </div>
                )}
                {draft.officeAddress && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>{draft.officeAddress}</span>
                  </div>
                )}
              </div>

              {activeSocials.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {activeSocials.map(({ key, label, Icon }) => (
                    <span
                      key={key}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <Icon className="w-3 h-3" aria-hidden="true" />
                      {label}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>© 2026 {draft.brandName || 'SnapOrder'}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  {draft.developerCreditText || 'Developed by Vikas Yadav'}
                  {draft.developerCreditUrl && <ExternalLink className="w-3 h-3" aria-hidden="true" />}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Storefront &amp; Login Footer Line
            </div>
            <div className="text-xs text-slate-600">
              Powered by <strong className="text-slate-900">{draft.brandName || 'SnapOrder'}</strong> •{' '}
              <span style={{ color: draft.primaryColor }} className="font-semibold">
                {draft.developerCreditText || 'Developed by Vikas Yadav'}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 pt-1">
              Browser Tab Title: <span className="font-mono text-slate-600">{draft.brandName || 'SnapOrder'} — {draft.brandTagline || 'Smart QR Menu & Local Ordering'}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
