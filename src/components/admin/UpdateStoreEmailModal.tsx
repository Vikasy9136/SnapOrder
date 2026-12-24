import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { OnboardingEmailResult } from '../../services/emailService';
import type { AdminEmailOverrideResult } from '../../services/supportService';
import type { AuthUser, Shop } from '../../types';
import {
  buildGmailComposeUrl,
  generateTempPassword,
} from '../../utils/adminOnboarding';
import { validateAdminEmailChangeForm } from '../../utils/support';
import { buildWaMeUrl } from '../../utils/whatsapp';

interface UpdateStoreEmailModalProps {
  shop: Shop;
  currentEmail: string;
  existingShops: Shop[];
  existingUsers: AuthUser[];
  initialNewEmail?: string;
  initialReason?: string;
  onConfirm: (params: {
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
  onClose: () => void;
}

export const UpdateStoreEmailModal: React.FC<UpdateStoreEmailModalProps> = ({
  shop,
  currentEmail,
  existingShops,
  existingUsers,
  initialNewEmail = '',
  initialReason = '',
  onConfirm,
  onClose,
}) => {
  const [newEmail, setNewEmail] = useState(initialNewEmail);
  const [reason, setReason] = useState(initialReason);
  const [resetPassword, setResetPassword] = useState(false);
  const [tempPassword, setTempPassword] = useState(() => generateTempPassword());
  const [showTempPassword, setShowTempPassword] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [previewTarget, setPreviewTarget] = useState<'new' | 'old' | null>(null);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{
    newEmail: string;
    oldEmail: string;
    resetPassword: boolean;
    tempPassword?: string;
    reason: string;
    overrideResult: AdminEmailOverrideResult;
    newEmailResult?: OnboardingEmailResult;
    oldEmailResult?: OnboardingEmailResult | null;
  } | null>(null);

  const validation = useMemo(
    () =>
      validateAdminEmailChangeForm({
        storeId: shop.id,
        currentEmail,
        newEmail,
        existingShops,
        existingUsers,
      }),
    [shop.id, currentEmail, newEmail, existingShops, existingUsers]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!validation.valid) {
      setError(validation.error || 'Enter a valid unique email address.');
      return;
    }
    const cleanNewEmail = newEmail.trim().toLowerCase();
    const cleanReason = reason.trim();
    setSubmitting(true);
    try {
      const outcome = await onConfirm({
        shop,
        oldEmail: currentEmail,
        newEmail: cleanNewEmail,
        reason: cleanReason || 'Updated by Super Admin',
        resetPassword,
        tempPassword: resetPassword ? tempPassword : undefined,
      });
      if (!outcome.overrideResult.ok) {
        setError(outcome.overrideResult.error || 'Could not update store owner email.');
        return;
      }
      setResult({
        newEmail: cleanNewEmail,
        oldEmail: currentEmail,
        resetPassword,
        tempPassword: resetPassword ? tempPassword : undefined,
        reason: cleanReason || 'Updated by Super Admin',
        ...outcome,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update store owner email.');
    } finally {
      setSubmitting(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app';

  const summaryCopyText = result
    ? [
        `SnapOrder Email Updated — ${shop.name} (/${shop.slug})`,
        `Previous Email: ${result.oldEmail || 'unassigned'}`,
        `New Login Email: ${result.newEmail}`,
        `Login URL: ${origin}/${shop.slug}/login`,
        result.tempPassword ? `Temporary Password: ${result.tempPassword}` : '',
        result.resetPassword
          ? 'Security Note: You will be asked to set a new password immediately on your next login.'
          : '',
        `Reason: ${result.reason}`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryCopyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-store-email-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 id="update-store-email-title" className="text-lg font-bold text-slate-900">
              {result ? 'Owner Email Updated' : 'Edit Email / Update Credentials'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {shop.name} · <span className="font-mono">/{shop.slug}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="mt-5 space-y-4" data-testid="update-email-success">
            <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <div className="text-sm font-bold text-[#065F46]">
                    Owner email updated for {shop.name}
                  </div>
                  <p className="text-xs text-[#065F46] mt-0.5 leading-relaxed">
                    {result.overrideResult.notice}
                  </p>
                </div>

                <ul className="space-y-1 text-xs font-semibold">
                  <li
                    className={
                      result.overrideResult.authUpdated ? 'text-[#065F46]' : 'text-amber-800'
                    }
                  >
                    {result.overrideResult.authUpdated
                      ? `✅ Auth Email Overridden for ${shop.name}`
                      : `⚠️ Auth Email not synced (preview/undeployed Edge Function)`}
                  </li>
                  <li className="text-[#065F46]">
                    ✅ Old email replaced in DB (strictly store <span className="font-mono">/{shop.slug}</span>)
                  </li>
                  <li
                    className={
                      result.overrideResult.emailSent || result.newEmailResult?.sent
                        ? 'text-[#065F46]'
                        : 'text-amber-800'
                    }
                  >
                    {result.overrideResult.emailSent || result.newEmailResult?.sent
                      ? `✅ Confirmation Emails Sent${
                          result.overrideResult.oldEmailSent === false && result.oldEmail
                            ? ' (new email sent; old email notice pending)'
                            : ''
                        }`
                      : `⚠️ Email delivery not active: ${
                          result.overrideResult.emailError ||
                          result.newEmailResult?.note ||
                          'Use Gmail compose below to notify the owner.'
                        }`}
                  </li>
                </ul>

                <div className="pt-0.5 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    {result.overrideResult.authUpdated ? 'Supabase Auth Synced' : 'Audit Logged'}
                  </span>
                  {result.resetPassword && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      <KeyRound className="w-3 h-3" aria-hidden="true" />
                      Password Reset Forced
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F9FAFB] p-3.5 text-xs space-y-1.5">
              <div>
                <span className="text-slate-500">Previous Email: </span>
                <span className="font-mono text-slate-800">
                  {result.oldEmail || 'unassigned'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">New Email: </span>
                <span className="font-mono font-bold text-[#0C831F]">{result.newEmail}</span>
              </div>
              {result.tempPassword && (
                <div>
                  <span className="text-slate-500">Temp Password: </span>
                  <span className="font-mono font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded">
                    {result.tempPassword}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-500">Reason: </span>
                <span className="text-slate-700">{result.reason}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={buildWaMeUrl(
                  shop.phoneWhatsApp,
                  `✅ *SnapOrder Login Email Updated*\n\nStore: *${shop.name}* (/${shop.slug})\nNew Email: ${result.newEmail}\nLogin: ${origin}/${shop.slug}/login${result.tempPassword ? `\nTemp Password: ${result.tempPassword}\n_You will be asked to set a new password on next login._` : ''}`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096918] px-3.5 py-2.5 text-xs font-bold text-white"
              >
                <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                Send on WhatsApp
              </a>
              <a
                href={buildGmailComposeUrl({
                  to: result.newEmail,
                  subject:
                    result.newEmailResult?.rendered.subject ||
                    `Login email updated — ${shop.name}`,
                  body: result.newEmailResult?.rendered.text || summaryCopyText,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] px-3.5 py-2.5 text-xs font-bold text-white"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                Open New Email in Gmail
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#0C831F]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copied ? 'Copied' : 'Copy Details'}
                </button>
                {result.newEmailResult?.rendered && (
                  <button
                    type="button"
                    onClick={() => setPreviewTarget((t) => (t === 'new' ? null : 'new'))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    New Email
                  </button>
                )}
                {result.oldEmailResult?.rendered && (
                  <button
                    type="button"
                    onClick={() => setPreviewTarget((t) => (t === 'old' ? null : 'old'))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                    Security Alert
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>

            {previewTarget && (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                  {previewTarget === 'new'
                    ? `Confirmation Email → ${result.newEmail}`
                    : `Security Alert → ${result.oldEmail}`}
                </div>
                <iframe
                  title="Email Notification Preview"
                  sandbox=""
                  srcDoc={
                    previewTarget === 'new'
                      ? result.newEmailResult?.rendered.html
                      : result.oldEmailResult?.rendered.html
                  }
                  className="w-full h-[320px] bg-white border-0"
                />
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700"
              >
                {error}
              </div>
            )}

            <div className="rounded-xl bg-[#FFF5EB] border border-[#FED7AA] px-3.5 py-3 text-xs space-y-1.5">
              <div>
                <div className="text-[#9A3412] font-semibold uppercase tracking-wide text-[10px]">
                  Current Owner Email (Read-Only)
                </div>
                <div className="mt-0.5 font-mono font-bold text-[#111827] break-all">
                  {currentEmail || 'No email assigned yet'}
                </div>
              </div>
              <div className="pt-1.5 border-t border-[#FED7AA]/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#9A3412] font-medium">
                  Store ID: <span className="font-mono">{shop.id.slice(0, 8)}…</span>
                </span>
                {shop.ownerId ? (
                  <span className="font-semibold text-[#065F46]">
                    Auth UUID linked: <span className="font-mono">{shop.ownerId.slice(0, 8)}…</span>
                  </span>
                ) : (
                  <span className="font-semibold text-amber-800">
                    Legacy store (no Auth UUID linked)
                  </span>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="override-new-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                New Owner Email *
              </label>
              <input
                id="override-new-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="new-owner@yourstore.in"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
              />
              {newEmail && !validation.valid && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{validation.error}</p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F9FAFB] p-3.5 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  id="override-reset-password"
                  type="checkbox"
                  checked={resetPassword}
                  onChange={(e) => setResetPassword(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#FF6B00] rounded shrink-0"
                />
                <span className="text-xs font-semibold text-slate-800 leading-snug">
                  Also reset temporary password &amp; force password change on next login
                  <span className="block font-normal text-[11px] text-slate-500 mt-0.5">
                    Sets <code className="font-mono">must_change_password = true</code> and sends the new temporary password to the updated email.
                  </span>
                </span>
              </label>

              {resetPassword && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="relative flex-1">
                    <input
                      type={showTempPassword ? 'text' : 'password'}
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      className="w-full rounded-lg border border-emerald-200 bg-[#ECFDF5]/60 pl-3 pr-9 py-2 text-xs font-mono font-bold focus:outline-none focus:border-[#0C831F]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPassword((v) => !v)}
                      aria-label={showTempPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showTempPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTempPassword(generateTempPassword())}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Regenerate
                  </button>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="override-reason"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Reason / Admin Note
              </label>
              <textarea
                id="override-reason"
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Requested by owner via Support Ticket #SUP-104"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !validation.valid}
                className="rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                {submitting ? 'Updating Email...' : 'Override & Update Email'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
