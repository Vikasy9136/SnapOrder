import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  LifeBuoy,
  MessageCircle,
  MessageSquareText,
  Send,
  Trash2,
} from 'lucide-react';
import { uploadMediaFile } from '../../lib/mediaUpload';
import type {
  AuthUser,
  Shop,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketType,
} from '../../types';
import {
  buildSupportWhatsAppUrl,
  generateSupportTicketCode,
  getSupportPriorityBadgeClasses,
  getSupportStatusBadgeClasses,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_TYPES,
  validateSupportTicketForm,
} from '../../utils/support';

interface SupportFeedbackTabProps {
  shop: Shop;
  currentUser: AuthUser | null;
  tickets: SupportTicket[];
  supportWhatsAppNumber?: string;
  onCreateTicket: (ticket: SupportTicket) => Promise<{
    ok: boolean;
    ticket?: SupportTicket;
    error?: string;
    mode?: 'supabase' | 'local';
  }>;
}

export const SupportFeedbackTab: React.FC<SupportFeedbackTabProps> = ({
  shop,
  currentUser,
  tickets,
  supportWhatsAppNumber = '9876543210',
  onCreateTicket,
}) => {
  const [type, setType] = useState<SupportTicketType>('Technical Issue / Bug');
  const [priority, setPriority] = useState<SupportTicketPriority>('Normal');
  const [requestedNewEmail, setRequestedNewEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadNotice, setUploadNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [touched, setTouched] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<{
    ticketCode: string;
    subject: string;
    mode?: 'supabase' | 'local';
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentEmail = currentUser?.email || shop.ownerEmail || '';
  const ownerPhone = shop.phoneWhatsApp || shop.ownerPhone || '';

  const storeTickets = useMemo(
    () =>
      tickets
        .filter((t) => t.storeId === shop.id || t.storeSlug === shop.slug)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [tickets, shop.id, shop.slug]
  );

  const validation = useMemo(
    () =>
      validateSupportTicketForm({
        type,
        subject,
        message,
        requestedNewEmail,
        currentEmail,
      }),
    [type, subject, message, requestedNewEmail, currentEmail]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadNotice('');
    setUploadingImage(true);
    try {
      const result = await uploadMediaFile(file, 'support', shop.slug);
      setAttachmentUrl(result.url);
      setUploadNotice(
        result.mode === 'supabase'
          ? 'Screenshot uploaded successfully.'
          : 'Screenshot attached for this session.'
      );
    } catch (err) {
      setUploadNotice(
        err instanceof Error
          ? err.message
          : 'Could not upload screenshot. You can still submit your request without one.'
      );
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setTouched(true);
    setLastSubmitted(null);

    if (!validation.valid) {
      const firstErr = Object.values(validation.errors).find(Boolean);
      setFormError(firstErr || 'Please check the highlighted fields before submitting.');
      return;
    }

    const nowIso = new Date().toISOString();
    const ticketCode = generateSupportTicketCode(tickets.map((t) => t.ticketCode));
    const newTicket: SupportTicket = {
      id: `ticket-${Date.now()}`,
      ticketCode,
      storeId: shop.id,
      storeName: shop.name,
      storeSlug: shop.slug,
      ownerEmail: currentEmail,
      ownerPhone,
      type,
      priority,
      subject: subject.trim(),
      message: message.trim(),
      requestedNewEmail:
        type === 'Email Change Request' ? requestedNewEmail.trim().toLowerCase() : undefined,
      attachmentUrl: attachmentUrl || undefined,
      status: 'Open',
      adminReply: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setSubmitting(true);
    try {
      const res = await onCreateTicket(newTicket);
      if (!res.ok) {
        setFormError(res.error || 'Could not submit your request. Please try again.');
        return;
      }
      setLastSubmitted({
        ticketCode: res.ticket?.ticketCode || ticketCode,
        subject: newTicket.subject,
        mode: res.mode,
      });
      setSubject('');
      setMessage('');
      setRequestedNewEmail('');
      setAttachmentUrl('');
      setUploadNotice('');
      setTouched(false);
      setPriority('Normal');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unexpected error submitting ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const latestTicket = lastSubmitted || storeTickets[0];
  const whatsappUrl = buildSupportWhatsAppUrl({
    supportNumber: supportWhatsAppNumber,
    storeName: shop.name,
    storeSlug: shop.slug,
    ticketCode: latestTicket?.ticketCode,
    subject: latestTicket?.subject || subject || undefined,
  });

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] font-display flex items-center gap-2">
            <LifeBuoy className="w-6 h-6 text-[#FF6B00] shrink-0" aria-hidden="true" />
            Support, Issues &amp; Feedback
          </h1>
          <p className="text-sm text-[#4B5563] mt-0.5">
            Request an owner email change, report technical or UPI issues, or share feature ideas with the SnapOrder team.
          </p>
        </div>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0C831F] hover:bg-[#096918] px-4 py-2.5 text-xs font-bold text-white shadow-sm whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          Chat with SnapOrder Support on WhatsApp
        </a>
      </div>

      {/* Submission Card */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6 shadow-xs space-y-5">
        {/* Prefilled Read-Only Store Info */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[#FFF5EB] border border-[#FED7AA] p-3.5 text-xs">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
              Store Name &amp; URL
            </div>
            <div className="mt-0.5 font-bold text-[#111827] truncate">
              {shop.name}{' '}
              <span className="font-mono font-normal text-[#4B5563]">/{shop.slug}</span>
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
              Current Login Email
            </div>
            <div className="mt-0.5 font-mono font-semibold text-[#111827] truncate">
              {currentEmail || 'Not set'}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
              Registered Mobile
            </div>
            <div className="mt-0.5 font-mono font-semibold text-[#111827] truncate">
              {ownerPhone || 'Not set'}
            </div>
          </div>
        </div>

        {lastSubmitted && (
          <div
            role="status"
            className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-4 flex items-start gap-3 text-xs text-[#065F46]"
          >
            <CheckCircle2 className="w-5 h-5 text-[#0C831F] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-bold text-sm">
                Ticket #{lastSubmitted.ticketCode} submitted!
              </div>
              <p>
                We received your request ({lastSubmitted.subject}). You can track status updates and Admin replies right below.
                {lastSubmitted.mode === 'local' && ' Saved locally in preview mode.'}
              </p>
            </div>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="support-type"
                className="block text-xs font-semibold text-[#111827] mb-1"
              >
                Request Type *
              </label>
              <select
                id="support-type"
                value={type}
                onChange={(e) => setType(e.target.value as SupportTicketType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
              >
                {SUPPORT_TICKET_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="support-priority"
                className="block text-xs font-semibold text-[#111827] mb-1"
              >
                Priority
              </label>
              <select
                id="support-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
              >
                {SUPPORT_TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {type === 'Email Change Request' && (
            <div className="rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] p-3.5">
              <label
                htmlFor="support-requested-email"
                className="block text-xs font-bold text-[#065F46] mb-1"
              >
                Requested New Email Address *
              </label>
              <input
                id="support-requested-email"
                type="email"
                required
                value={requestedNewEmail}
                onChange={(e) => setRequestedNewEmail(e.target.value)}
                placeholder="new-owner-email@gmail.com"
                className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0C831F] focus:ring-2 focus:ring-[#0C831F]/15"
              />
              {touched && validation.errors.requestedNewEmail && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {validation.errors.requestedNewEmail}
                </p>
              )}
              <p className="mt-1 text-[11px] text-[#065F46]">
                Super Admin will verify and update both your login email and store record in 1 click.
              </p>
            </div>
          )}

          <div>
            <label
              htmlFor="support-subject"
              className="block text-xs font-semibold text-[#111827] mb-1"
            >
              Subject *
            </label>
            <input
              id="support-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={
                type === 'Email Change Request'
                  ? 'Request to update owner login email'
                  : type === 'Feature Suggestion'
                    ? 'Suggestion to improve SnapOrder'
                    : 'Briefly describe your issue or feedback'
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
            />
            {touched && validation.errors.subject && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {validation.errors.subject}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="support-message"
              className="block text-xs font-semibold text-[#111827] mb-1"
            >
              Detailed Message *
            </label>
            <textarea
              id="support-message"
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share details so our team can resolve your request quickly..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15"
            />
            {touched && validation.errors.message && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {validation.errors.message}
              </p>
            )}
          </div>

          {/* Optional Screenshot Attachment */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#111827]">
              Screenshot Attachment (Optional)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
                id="support-screenshot-input"
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
              >
                <ImagePlus className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                {uploadingImage ? 'Uploading...' : attachmentUrl ? 'Replace Screenshot' : 'Attach Screenshot'}
              </button>
              {attachmentUrl && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                  <img
                    src={attachmentUrl}
                    alt="Uploaded support screenshot"
                    className="w-7 h-7 rounded object-cover border border-slate-200"
                  />
                  <a
                    href={attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#FF6B00] hover:underline"
                  >
                    Preview
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachmentUrl('');
                      setUploadNotice('');
                    }}
                    aria-label="Remove screenshot"
                    className="p-1 text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            {uploadNotice && (
              <p className="text-[11px] text-slate-500">{uploadNotice}</p>
            )}
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              Our support team replies directly inside your dashboard and via email/WhatsApp for urgent issues.
            </p>
            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B00] hover:bg-[#E65A00] disabled:opacity-50 px-5 py-2.5 text-sm font-bold text-white shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              {submitting ? 'Submitting...' : 'Submit Request / Feedback'}
            </button>
          </div>
        </form>
      </div>

      {/* My Support Tickets List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#111827] font-display flex items-center gap-2">
            <MessageSquareText className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
            My Support Tickets ({storeTickets.length})
          </h2>
        </div>

        {storeTickets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <LifeBuoy className="w-8 h-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700">No support requests yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Tickets you submit above will appear here with live status updates and Admin replies.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {storeTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 space-y-2.5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#FF6B00]">
                      #{ticket.ticketCode}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getSupportStatusBadgeClasses(
                        ticket.status
                      )}`}
                    >
                      {ticket.status}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${getSupportPriorityBadgeClasses(
                        ticket.priority
                      )}`}
                    >
                      {ticket.priority}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {ticket.type}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(ticket.createdAt).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-[#111827]">{ticket.subject}</h3>
                <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {ticket.message}
                </p>

                {ticket.requestedNewEmail && (
                  <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1.5 text-xs text-[#065F46]">
                    <strong>Requested New Email:</strong>{' '}
                    <span className="font-mono font-bold">{ticket.requestedNewEmail}</span>
                  </div>
                )}

                {ticket.attachmentUrl && (
                  <a
                    href={ticket.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6B00] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    View Screenshot
                  </a>
                )}

                {ticket.adminReply && (
                  <div className="rounded-xl bg-[#FFF5EB] border border-[#FED7AA] p-3 text-xs space-y-1">
                    <div className="font-bold text-[#9A3412] uppercase tracking-wider text-[10px]">
                      SnapOrder Support Reply
                    </div>
                    <p className="text-[#111827] whitespace-pre-wrap leading-relaxed">
                      {ticket.adminReply}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
