import type {
  AuthUser,
  Shop,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
  SupportTicketType,
} from '../types';
import { isValidEmail, normalizeEmail } from './auth';
import { buildWaMeUrl } from './whatsapp';

export const SUPPORT_TICKET_TYPES: readonly SupportTicketType[] = [
  'Email Change Request',
  'Technical Issue / Bug',
  'Payment / UPI Issue',
  'Feature Suggestion',
  'General Feedback',
  'Other',
];

export const SUPPORT_TICKET_PRIORITIES: readonly SupportTicketPriority[] = [
  'Low',
  'Normal',
  'Urgent',
];

export const SUPPORT_TICKET_STATUSES: readonly SupportTicketStatus[] = [
  'Open',
  'In Progress',
  'Resolved',
];

export type SupportDeskFilter =
  | 'All'
  | 'Email Requests'
  | 'Issues'
  | 'Suggestions'
  | 'Feedback'
  | 'Open'
  | 'In Progress'
  | 'Resolved';

export const SUPPORT_DESK_FILTERS: readonly SupportDeskFilter[] = [
  'All',
  'Email Requests',
  'Issues',
  'Suggestions',
  'Feedback',
  'Open',
  'In Progress',
  'Resolved',
];

export function generateSupportTicketCode(existingCodes: string[] = []): string {
  const existing = new Set(existingCodes.map((c) => c.toUpperCase()));
  for (let i = 0; i < 20; i++) {
    const num = 1000 + Math.floor(Math.random() * 9000);
    const code = `SUP-${num}`;
    if (!existing.has(code)) return code;
  }
  return `SUP-${String(Date.now()).slice(-4)}`;
}

export function validateSupportTicketForm(input: {
  type: SupportTicketType;
  subject: string;
  message: string;
  requestedNewEmail?: string;
  currentEmail?: string;
}): {
  valid: boolean;
  errors: Partial<Record<'subject' | 'message' | 'requestedNewEmail', string>>;
} {
  const errors: Partial<Record<'subject' | 'message' | 'requestedNewEmail', string>> = {};

  if (input.subject.trim().length < 4) {
    errors.subject = 'Enter a short subject (at least 4 characters).';
  }
  if (input.message.trim().length < 10) {
    errors.message = 'Please describe your request or feedback (at least 10 characters).';
  }

  if (input.type === 'Email Change Request') {
    const reqEmail = normalizeEmail(input.requestedNewEmail || '');
    const curEmail = normalizeEmail(input.currentEmail || '');
    if (!reqEmail) {
      errors.requestedNewEmail = 'Enter the new email address you want to switch to.';
    } else if (!isValidEmail(reqEmail)) {
      errors.requestedNewEmail = 'Enter a valid email address.';
    } else if (curEmail && reqEmail === curEmail) {
      errors.requestedNewEmail = 'Requested new email must be different from your current email.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateAdminEmailChangeForm(input: {
  storeId: string;
  currentEmail: string;
  newEmail: string;
  existingShops: Shop[];
  existingUsers: AuthUser[];
}): { valid: boolean; error?: string } {
  const cur = normalizeEmail(input.currentEmail);
  const next = normalizeEmail(input.newEmail);
  if (!next) {
    return { valid: false, error: 'New owner email is required.' };
  }
  if (!isValidEmail(next)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (cur && next === cur) {
    return { valid: false, error: 'New email must be different from the current owner email.' };
  }
  const dupShop = input.existingShops.find(
    (s) => s.id !== input.storeId && normalizeEmail(s.ownerEmail || '') === next
  );
  if (dupShop) {
    return {
      valid: false,
      error: `This email is already linked to "${dupShop.name}" (/${dupShop.slug}).`,
    };
  }
  const dupUser = input.existingUsers.find((u) => {
    if (normalizeEmail(u.email) !== next) return false;
    const isSameStoreOwner =
      input.existingShops.find((s) => s.id === input.storeId)?.ownerId === u.id ||
      input.existingShops.find((s) => s.id === input.storeId)?.slug === u.shopSlug;
    return !isSameStoreOwner;
  });
  if (dupUser) {
    return {
      valid: false,
      error: 'This email is already registered to another SnapOrder account.',
    };
  }
  return { valid: true };
}

export function filterSupportTickets(
  tickets: SupportTicket[],
  filter: SupportDeskFilter,
  query: string
): SupportTicket[] {
  const q = query.trim().toLowerCase();
  return tickets.filter((t) => {
    if (filter === 'Email Requests' && t.type !== 'Email Change Request') return false;
    if (
      filter === 'Issues' &&
      t.type !== 'Technical Issue / Bug' &&
      t.type !== 'Payment / UPI Issue'
    ) {
      return false;
    }
    if (filter === 'Suggestions' && t.type !== 'Feature Suggestion') return false;
    if (filter === 'Feedback' && t.type !== 'General Feedback') return false;
    if (filter === 'Open' && t.status !== 'Open') return false;
    if (filter === 'In Progress' && t.status !== 'In Progress') return false;
    if (filter === 'Resolved' && t.status !== 'Resolved') return false;

    if (!q) return true;
    return (
      t.ticketCode.toLowerCase().includes(q) ||
      t.storeName.toLowerCase().includes(q) ||
      t.storeSlug.toLowerCase().includes(q) ||
      t.ownerEmail.toLowerCase().includes(q) ||
      (t.requestedNewEmail || '').toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q)
    );
  });
}

export function buildSupportWhatsAppUrl(params: {
  supportNumber: string;
  storeName: string;
  storeSlug: string;
  ticketCode?: string;
  subject?: string;
}): string {
  const lines = [
    `Hi SnapOrder Support Team,`,
    '',
    `Store: *${params.storeName}* (/${params.storeSlug})`,
    params.ticketCode ? `Ticket ID: *#${params.ticketCode}*` : '',
    params.subject ? `Topic: ${params.subject}` : '',
    '',
    `I need assistance with my SnapOrder store.`,
  ].filter(Boolean);
  return buildWaMeUrl(params.supportNumber || '9876543210', lines.join('\n'));
}

export function getSupportStatusBadgeClasses(status: SupportTicketStatus): string {
  if (status === 'Resolved') {
    return 'bg-[#ECFDF5] text-[#065F46] border-emerald-200';
  }
  if (status === 'In Progress') {
    return 'bg-[#FFF5EB] text-[#C2410C] border-[#FED7AA]';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function getSupportPriorityBadgeClasses(priority: SupportTicketPriority): string {
  if (priority === 'Urgent') {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  if (priority === 'Low') {
    return 'bg-slate-50 text-slate-600 border-slate-200';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200';
}
