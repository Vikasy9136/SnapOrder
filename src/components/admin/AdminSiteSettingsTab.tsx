import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { uploadVideoFile } from '../../lib/mediaUpload';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { PortalRoute, SiteContactSettings, SiteSettings } from '../../types';
import {
  DEFAULT_DEMO_VIDEO,
  DEFAULT_SITE_CONTACT,
  isValidEmailOrEmpty,
  isValidVideoUrl,
  parseDemoVideoEmbed,
} from '../../utils/siteSettings';
import { DemoVideoPlayer } from '../DemoVideoPlayer';
import { useToast } from '../Toast';

interface AdminSiteSettingsTabProps {
  siteSettings?: SiteSettings;
  onSaveSiteSettings: (settings: SiteSettings) => Promise<void> | void;
  onNavigate: (route: PortalRoute) => void;
}

const EMPTY_CONTACT: SiteContactSettings = {
  supportEmail: '',
  billingEmail: '',
  privacyEmail: '',
  legalEmail: '',
  whatsappNumber: '',
  businessHours: '',
  businessHoursNote: '',
  officeAddress: '',
  officeRegionNote: '',
  grievanceOfficerName: '',
  grievanceSla: '',
  supportHeadline: '',
  supportDescription: '',
};

export const AdminSiteSettingsTab: React.FC<AdminSiteSettingsTabProps> = ({
  siteSettings,
  onSaveSiteSettings,
  onNavigate,
}) => {
  const { showToast } = useToast();
  const [contact, setContact] = useState<SiteContactSettings>({
    ...EMPTY_CONTACT,
    ...(siteSettings?.contact || {}),
  });
  const [videoUrl, setVideoUrl] = useState(siteSettings?.demoVideo?.url || '');
  const [videoTitle, setVideoTitle] = useState(siteSettings?.demoVideo?.title || '');
  const [videoDesc, setVideoDesc] = useState(siteSettings?.demoVideo?.description || '');
  const [videoSourceType, setVideoSourceType] = useState<'upload' | 'url' | ''>(
    siteSettings?.demoVideo?.sourceType || ''
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setContact({ ...EMPTY_CONTACT, ...(siteSettings?.contact || {}) });
    setVideoUrl(siteSettings?.demoVideo?.url || '');
    setVideoTitle(siteSettings?.demoVideo?.title || '');
    setVideoDesc(siteSettings?.demoVideo?.description || '');
    setVideoSourceType(siteSettings?.demoVideo?.sourceType || '');
  }, [siteSettings]);

  const setField = (key: keyof SiteContactSettings, value: string) => {
    setSavedNotice(false);
    setContact((prev) => ({ ...prev, [key]: value }));
  };

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setSavedNotice(false);
    setUploading(true);
    try {
      const result = await uploadVideoFile(file, 'demo-videos', 'platform');
      setVideoUrl(result.url);
      setVideoSourceType('upload');
      showToast({
        title: 'Demo video uploaded',
        description: 'Click Save Changes below to publish it to the landing page popup.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video upload failed.';
      setError(msg);
      showToast({ title: 'Upload failed', description: msg, variant: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveVideo = () => {
    setVideoUrl('');
    setVideoSourceType('');
    setSavedNotice(false);
  };

  const handleResetContactToDefaults = () => {
    setContact({ ...EMPTY_CONTACT });
    setSavedNotice(false);
    setError('');
    showToast({
      title: 'Contact fields cleared',
      description: 'Click Save Changes to revert /contact to built-in static defaults.',
      variant: 'info',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice(false);

    if (
      !isValidEmailOrEmpty(contact.supportEmail) ||
      !isValidEmailOrEmpty(contact.billingEmail) ||
      !isValidEmailOrEmpty(contact.privacyEmail) ||
      !isValidEmailOrEmpty(contact.legalEmail)
    ) {
      setError('Please enter valid email addresses (or leave a field blank to use the default).');
      return;
    }

    const trimmedUrl = videoUrl.trim();
    if (trimmedUrl && !isValidVideoUrl(trimmedUrl)) {
      setError('Enter a valid https:// video URL, YouTube link, or Vimeo link.');
      return;
    }

    const payload: SiteSettings = {
      contact: {
        supportEmail: contact.supportEmail.trim(),
        billingEmail: contact.billingEmail.trim(),
        privacyEmail: contact.privacyEmail.trim(),
        legalEmail: contact.legalEmail.trim(),
        whatsappNumber: contact.whatsappNumber.trim(),
        businessHours: contact.businessHours.trim(),
        businessHoursNote: contact.businessHoursNote.trim(),
        officeAddress: contact.officeAddress.trim(),
        officeRegionNote: contact.officeRegionNote.trim(),
        grievanceOfficerName: contact.grievanceOfficerName.trim(),
        grievanceSla: contact.grievanceSla.trim(),
        supportHeadline: contact.supportHeadline.trim(),
        supportDescription: contact.supportDescription.trim(),
      },
      demoVideo: {
        url: trimmedUrl,
        title: videoTitle.trim(),
        description: videoDesc.trim(),
        sourceType: trimmedUrl
          ? videoSourceType === 'upload'
            ? 'upload'
            : 'url'
          : '',
        updatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };

    setSaving(true);
    try {
      await onSaveSiteSettings(payload);
      setSavedNotice(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save site settings.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const parsedPreview = parseDemoVideoEmbed(videoUrl);

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
            Site &amp; Contact Settings
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Update live Contact Us details and upload a Demo Video for the landing page pop-up.
            Any blank field automatically falls back to the built-in default.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'contact' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            Preview /contact
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E65A00] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-[#ECFDF5] px-4 py-3 text-xs font-semibold text-[#065F46] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0" aria-hidden="true" />
          Changes saved! Your Contact Us, legal emails, and Demo Video popup are now live.
        </div>
      )}

      {/* SECTION 1: Demo Video (Landing Page Popup) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#FF6B00] flex items-center justify-center shrink-0">
              <Video className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Landing Page Demo Video</h3>
              <p className="text-xs text-slate-500">
                Plays inside the &ldquo;Watch 1-Min Demo&rdquo; pop-up modal. Leave empty to show
                the default 3-step walkthrough.
              </p>
            </div>
          </div>
          {videoUrl && (
            <button
              type="button"
              onClick={handleRemoveVideo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 self-start sm:self-auto cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Remove Video
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {/* Direct Video Upload */}
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] p-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Upload Video File (MP4, WebM, MOV)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {isSupabaseConfigured
                      ? 'Uploads directly to Supabase Storage (max 50MB).'
                      : 'Supabase Storage not connected — paste a YouTube, Vimeo, or MP4 URL below.'}
                  </div>
                </div>
                <label className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#111827] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer shrink-0">
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {uploading ? 'Uploading...' : 'Choose Video'}
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/ogg"
                    disabled={uploading}
                    onChange={(e) => void handleVideoFileChange(e)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {/* Or paste Video URL / YouTube / Vimeo */}
            <div>
              <label
                htmlFor="demo-video-url"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Or Paste Video URL (MP4 / YouTube / Vimeo)
              </label>
              <div className="relative">
                <Link2
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="demo-video-url"
                  type="url"
                  value={videoUrl}
                  onChange={(e) => {
                    setVideoUrl(e.target.value);
                    setVideoSourceType(e.target.value.trim() ? 'url' : '');
                    setSavedNotice(false);
                  }}
                  placeholder="https://youtube.com/watch?v=... or https://.../demo.mp4"
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="demo-video-title"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Pop-up Title
                </label>
                <input
                  id="demo-video-title"
                  type="text"
                  value={videoTitle}
                  onChange={(e) => {
                    setVideoTitle(e.target.value);
                    setSavedNotice(false);
                  }}
                  placeholder={DEFAULT_DEMO_VIDEO.title}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
              <div>
                <label
                  htmlFor="demo-video-desc"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Short Caption (Optional)
                </label>
                <input
                  id="demo-video-desc"
                  type="text"
                  value={videoDesc}
                  onChange={(e) => {
                    setVideoDesc(e.target.value);
                    setSavedNotice(false);
                  }}
                  placeholder={DEFAULT_DEMO_VIDEO.description}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                />
              </div>
            </div>
          </div>

          {/* Live Video Preview */}
          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-semibold text-slate-700">Live Pop-up Preview</div>
            {parsedPreview.kind !== 'none' ? (
              <DemoVideoPlayer
                url={videoUrl}
                title={videoTitle || DEFAULT_DEMO_VIDEO.title}
              />
            ) : (
              <div className="aspect-video rounded-xl border border-dashed border-slate-300 bg-[#F9FAFB] flex flex-col items-center justify-center p-5 text-center">
                <Video className="w-7 h-7 text-slate-300 mb-2" aria-hidden="true" />
                <div className="text-xs font-semibold text-slate-700">No video configured</div>
                <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                  The landing page pop-up will display the default 3-step quick walkthrough until
                  you upload a video or paste a link.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: Dynamic Contact Us & Legal Details */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#FF6B00] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Contact Us &amp; Legal Info
              </h3>
              <p className="text-xs text-slate-500">
                Updates reflect live on <span className="font-mono">/contact</span>, Privacy
                Policy, Terms, Refund Policy, and Developer pages. Leave blank to keep default
                values.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetContactToDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 self-start sm:self-auto cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Clear to Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="contact-support-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Support Email
            </label>
            <input
              id="contact-support-email"
              type="email"
              value={contact.supportEmail}
              onChange={(e) => setField('supportEmail', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.supportEmail}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-billing-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Billing &amp; Refunds Email
            </label>
            <input
              id="contact-billing-email"
              type="email"
              value={contact.billingEmail}
              onChange={(e) => setField('billingEmail', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.billingEmail}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-privacy-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Privacy / Grievance Email
            </label>
            <input
              id="contact-privacy-email"
              type="email"
              value={contact.privacyEmail}
              onChange={(e) => setField('privacyEmail', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.privacyEmail}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-legal-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Legal Inquiries Email
            </label>
            <input
              id="contact-legal-email"
              type="email"
              value={contact.legalEmail}
              onChange={(e) => setField('legalEmail', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.legalEmail}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-whatsapp"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              WhatsApp Support Number
            </label>
            <input
              id="contact-whatsapp"
              type="text"
              value={contact.whatsappNumber}
              onChange={(e) => setField('whatsappNumber', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.whatsappNumber}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-hours"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Business Hours (IST)
            </label>
            <input
              id="contact-hours"
              type="text"
              value={contact.businessHours}
              onChange={(e) => setField('businessHours', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.businessHours}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-hours-note"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Hours Note
            </label>
            <input
              id="contact-hours-note"
              type="text"
              value={contact.businessHoursNote}
              onChange={(e) => setField('businessHoursNote', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.businessHoursNote}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-region-note"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Office Region Note
            </label>
            <input
              id="contact-region-note"
              type="text"
              value={contact.officeRegionNote}
              onChange={(e) => setField('officeRegionNote', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.officeRegionNote}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="contact-address"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Registered Office Address
            </label>
            <input
              id="contact-address"
              type="text"
              value={contact.officeAddress}
              onChange={(e) => setField('officeAddress', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.officeAddress}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-grievance-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Grievance Officer Name
            </label>
            <input
              id="contact-grievance-name"
              type="text"
              value={contact.grievanceOfficerName}
              onChange={(e) => setField('grievanceOfficerName', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.grievanceOfficerName}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div>
            <label
              htmlFor="contact-grievance-sla"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Resolution SLA
            </label>
            <input
              id="contact-grievance-sla"
              type="text"
              value={contact.grievanceSla}
              onChange={(e) => setField('grievanceSla', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.grievanceSla}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="contact-headline"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Contact Page Headline (Optional)
            </label>
            <input
              id="contact-headline"
              type="text"
              value={contact.supportHeadline}
              onChange={(e) => setField('supportHeadline', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.supportHeadline}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="contact-desc"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Contact Page Intro Description (Optional)
            </label>
            <textarea
              id="contact-desc"
              rows={2}
              value={contact.supportDescription}
              onChange={(e) => setField('supportDescription', e.target.value)}
              placeholder={DEFAULT_SITE_CONTACT.supportDescription}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B00]"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E65A00] disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            {saving ? 'Saving...' : 'Save Site & Contact Settings'}
          </button>
        </div>
      </section>
    </form>
  );
};
