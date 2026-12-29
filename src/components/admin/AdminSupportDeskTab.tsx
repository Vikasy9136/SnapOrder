import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  History,
  LifeBuoy,
  Mail,
  MessageSquare,
  Search,
  Send,
} from 'lucide-react';
import type {
  Shop,
  StoreEmailAuditLog,
  SupportTicket,
  SupportTicketStatus,
} from '../../types';
import {
  filterSupportTickets,
  getSupportPriorityBadgeClasses,
  getSupportStatusBadgeClasses,
  SUPPORT_DESK_FILTERS,
  SUPPORT_TICKET_STATUSES,
  type SupportDeskFilter,
} from '../../utils/support';
import { AdminDeletionRequestsSection } from './AdminDeletionRequestsSection';

interface AdminSupportDeskTabProps {
  shops: Shop[];
  tickets: SupportTicket[];
  auditLogs: StoreEmailAuditLog[];
  onUpdateTicket: (
    ticketId: string,
    patch: { status: SupportTicketStatus; adminReply: string }
  ) => Promise<void>;
  onApproveEmailChange: (ticket: SupportTicket) => void;
}

export const AdminSupportDeskTab: React.FC<AdminSupportDeskTabProps> = ({
  shops,
  tickets,
  auditLogs,
  onUpdateTicket,
  onApproveEmailChange,
}) => {
  const [filter, setFilter] = useState<SupportDeskFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [subView, setSubView] = useState<'tickets' | 'audit'>('tickets');
  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [draftStatuses, setDraftStatuses] = useState<Record<string, SupportTicketStatus>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const filteredTickets = useMemo(
    () => filterSupportTickets(tickets, filter, searchQuery),
    [tickets, filter, searchQuery]
  );

  const stats = useMemo(
    () => ({
      total: tickets.length,
      open: tickets.filter((t) => t.status === 'Open').length,
      emailRequests: tickets.filter((t) => t.type === 'Email Change Request').length,
      resolved: tickets.filter((t) => t.status === 'Resolved').length,
    }),
    [tickets]
  );

  const shopById = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);

  const handleSaveReply = async (ticket: SupportTicket) => {
    const status = draftStatuses[ticket.id] ?? ticket.status;
    const adminReply = draftReplies[ticket.id] ?? ticket.adminReply;
    setSavingId(ticket.id);
    try {
      await onUpdateTicket(ticket.id, { status, adminReply });
      setSavedId(ticket.id);
      window.setTimeout(() => setSavedId((cur) => (cur === ticket.id ? null : cur)), 2000);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 font-display">
            Support Desk &amp; Email Requests
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Review merchant tickets, feedback, feature suggestions, and approve email change requests in 1 click.
          </p>
        </div>
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setSubView('tickets')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              subView === 'tickets'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LifeBuoy className="w-3.5 h-3.5" aria-hidden="true" />
            Tickets ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              subView === 'audit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            Email Audit ({auditLogs.length})
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Tickets
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-[#FED7AA] bg-[#FFF5EB] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#9A3412]">
            Open Queue
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono text-[#FF6B00] tabular-nums">
            {stats.open}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Email Requests
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
            {stats.emailRequests}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#065F46]">
            Resolved
          </div>
          <div className="mt-1 text-2xl font-extrabold font-mono text-[#0C831F] tabular-nums">
            {stats.resolved}
          </div>
        </div>
      </div>

      {subView === 'audit' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
            <History className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">Store Email Change Audit Log</h2>
          </div>
          <div className="md:hidden divide-y divide-slate-100">
            {auditLogs.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                No store email changes recorded yet.
              </div>
            ) : (
              auditLogs.map((log) => {
                const matchedShop = shopById.get(log.storeId);
                return (
                  <div key={log.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {log.storeName || matchedShop?.name || 'Store'}
                        </div>
                        {(log.storeSlug || matchedShop?.slug) && (
                          <div className="font-mono text-[11px] text-slate-400">
                            /{log.storeSlug || matchedShop?.slug}
                          </div>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                        {new Date(log.updatedAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-100 p-2.5 space-y-1 font-mono text-[11px] break-all">
                      <div className="text-slate-500">{log.oldEmail}</div>
                      <div className="font-semibold text-[#0C831F]">→ {log.newEmail}</div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                      <span>{log.reason || '—'}</span>
                      <span className="font-mono">By {log.updatedBy}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Store</th>
                  <th className="py-2.5 px-4 font-semibold">Previous Email</th>
                  <th className="py-2.5 px-4 font-semibold">New Email</th>
                  <th className="py-2.5 px-4 font-semibold">Reason</th>
                  <th className="py-2.5 px-4 font-semibold">Updated By</th>
                  <th className="py-2.5 px-4 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No store email changes recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => {
                    const matchedShop = shopById.get(log.storeId);
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {log.storeName || matchedShop?.name || 'Store'}
                          {(log.storeSlug || matchedShop?.slug) && (
                            <span className="block font-mono font-normal text-[11px] text-slate-400">
                              /{log.storeSlug || matchedShop?.slug}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{log.oldEmail}</td>
                        <td className="py-3 px-4 font-mono font-semibold text-[#0C831F]">
                          {log.newEmail}
                        </td>
                        <td className="py-3 px-4 text-slate-700 max-w-xs">{log.reason || '—'}</td>
                        <td className="py-3 px-4 font-mono text-slate-500">{log.updatedBy}</td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {new Date(log.updatedAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Search & Filter Chips */}
          <div className="space-y-3">
            <div className="relative max-w-md">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Ticket ID (#SUP-...), Store, or Email..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#FF6B00]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SUPPORT_DESK_FILTERS.map((chip) => {
                const active = filter === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setFilter(chip)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#FF6B00] text-white border-[#FF6B00]'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#FED7AA] hover:text-[#FF6B00]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ticket Cards */}
          <div className="space-y-3">
            {filteredTickets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-700">No support tickets match</p>
                <p className="text-xs text-slate-500 mt-1">
                  Try clearing your search or switching filter chips.
                </p>
              </div>
            ) : (
              filteredTickets.map((ticket) => {
                const currentStatus = draftStatuses[ticket.id] ?? ticket.status;
                const currentReply = draftReplies[ticket.id] ?? ticket.adminReply;
                const isEmailReq = ticket.type === 'Email Change Request';
                return (
                  <div
                    key={ticket.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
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
                        <h3 className="text-base font-bold text-slate-900">{ticket.subject}</h3>
                        <p className="text-xs text-slate-500">
                          <span className="font-semibold text-slate-700">{ticket.storeName}</span> (
                          <span className="font-mono">/{ticket.storeSlug}</span>) ·{' '}
                          <span className="font-mono">{ticket.ownerEmail || 'no-email'}</span> ·{' '}
                          {new Date(ticket.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </p>
                      </div>

                      {isEmailReq && ticket.requestedNewEmail && (
                        <button
                          type="button"
                          onClick={() => onApproveEmailChange(ticket)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096918] px-3.5 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          Approve &amp; Update Email
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-100">
                      {ticket.message}
                    </p>

                    {ticket.requestedNewEmail && (
                      <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2 text-xs text-[#065F46]">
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
                        View Attached Screenshot
                      </a>
                    )}

                    {/* Status & Admin Reply Controls */}
                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
                      <div className="sm:w-40 shrink-0">
                        <label
                          htmlFor={`status-${ticket.id}`}
                          className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                        >
                          Status
                        </label>
                        <select
                          id={`status-${ticket.id}`}
                          value={currentStatus}
                          onChange={(e) =>
                            setDraftStatuses((prev) => ({
                              ...prev,
                              [ticket.id]: e.target.value as SupportTicketStatus,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-[#FF6B00]"
                        >
                          {SUPPORT_TICKET_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex-1">
                        <label
                          htmlFor={`reply-${ticket.id}`}
                          className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                        >
                          Admin Reply (Visible in Owner Dashboard)
                        </label>
                        <input
                          id={`reply-${ticket.id}`}
                          type="text"
                          value={currentReply}
                          onChange={(e) =>
                            setDraftReplies((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                          }
                          placeholder="Write a helpful update or resolution note..."
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#FF6B00]"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={savingId === ticket.id}
                        onClick={() => void handleSaveReply(ticket)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6B00] hover:bg-[#E65A00] disabled:opacity-60 px-4 py-2 text-xs font-bold text-white whitespace-nowrap cursor-pointer shrink-0"
                      >
                        {savedId === ticket.id ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            {savingId === ticket.id ? 'Saving...' : 'Save Reply'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* DPDP Data Deletion Requests Queue */}
      <AdminDeletionRequestsSection />
    </div>
  );
};
