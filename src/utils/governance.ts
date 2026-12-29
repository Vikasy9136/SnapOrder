import type {
  NoticePriority,
  SalesAgent,
  Shop,
  StoreImprovementNotice,
  StoreReview,
} from '../types';
import { isValidEmail } from './auth';
import { normalizeIndianMobile } from './adminOnboarding';
import { buildWaMeUrl } from './whatsapp';

export const REVIEW_POSITIVE_TAGS = [
  'Fresh Food',
  'Fast Delivery',
  'Good Packaging',
  'Friendly Staff',
  'Great Value',
] as const;

export const REVIEW_NEGATIVE_TAGS = [
  'Late',
  'Wrong Item',
  'Cold Food',
  'Missing Item',
  'Poor Packaging',
] as const;

export const REVIEW_QUICK_TAGS: readonly string[] = [
  ...REVIEW_POSITIVE_TAGS,
  ...REVIEW_NEGATIVE_TAGS,
];

export const NEEDS_ATTENTION_RATING_THRESHOLD = 3.5;

export interface AgentPerformance {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

export interface RatingBreakdown {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
}

export interface StoreRatingSummary {
  avgRating: number;
  reviewCount: number;
  breakdown: RatingBreakdown;
}

export function generateReferralCode(existingCodes: string[]): string {
  const existingSet = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  let num = existingCodes.length + 1;
  while (num < 10000) {
    const candidate = `SO-AGT-${String(num).padStart(2, '0')}`;
    if (!existingSet.has(candidate)) return candidate;
    num += 1;
  }
  return `SO-AGT-${Date.now().toString().slice(-4)}`;
}

export function computeAgentPerformance(agentId: string, shops: Shop[]): AgentPerformance {
  let total = 0;
  let pending = 0;
  let approved = 0;
  let rejected = 0;
  for (const shop of shops) {
    if (shop.onboardedByAgentId !== agentId) continue;
    total += 1;
    const status = shop.approvalStatus || 'approved';
    if (status === 'pending_approval') pending += 1;
    else if (status === 'rejected') rejected += 1;
    else approved += 1;
  }
  return { total, pending, approved, rejected };
}

/**
 * Single Sales Partner Visibility Rule:
 * - When there is only 1 active (non-banned) Sales Partner, automatically show ALL stores
 *   (including stores created directly by Admin) so the sole partner can manage/activate/support them.
 * - When there are >1 active Sales Partners, show only stores assigned to or onboarded by that partner.
 */
export function getVisibleStoresForAgent(
  agent: SalesAgent | null | undefined,
  shops: Shop[],
  allAgents: SalesAgent[]
): { stores: Shop[]; isSoleActivePartner: boolean } {
  if (!agent) return { stores: [], isSoleActivePartner: false };
  const activePartners = allAgents.filter((a) => a.isActive && !a.isBanned);
  const isSoleActivePartner =
    activePartners.length === 1 && activePartners[0].id === agent.id;

  if (isSoleActivePartner) {
    return { stores: shops, isSoleActivePartner: true };
  }

  return {
    stores: shops.filter((s) => s.onboardedByAgentId === agent.id),
    isSoleActivePartner: false,
  };
}

export function isStorePendingApproval(shop?: Shop | null): boolean {
  return shop?.approvalStatus === 'pending_approval';
}

export function isStoreRejected(shop?: Shop | null): boolean {
  return shop?.approvalStatus === 'rejected';
}

export function isStoreBanned(shop?: Shop | null): boolean {
  return shop?.isBanned === true;
}

export function isStorePubliclyAvailable(shop?: Shop | null): boolean {
  if (!shop) return false;
  if (shop.isBanned === true) return false;
  if (shop.approvalStatus === 'pending_approval' || shop.approvalStatus === 'rejected') {
    return false;
  }
  return true;
}

export function computeStoreRatingSummary(reviews: StoreReview[]): StoreRatingSummary {
  const breakdown: RatingBreakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  if (reviews.length === 0) {
    return { avgRating: 0, reviewCount: 0, breakdown };
  }
  let sum = 0;
  for (const r of reviews) {
    const clamped = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    breakdown[clamped] += 1;
    sum += clamped;
  }
  const avgRating = Math.round((sum / reviews.length) * 10) / 10;
  return { avgRating, reviewCount: reviews.length, breakdown };
}

export function getShopRatingDisplay(
  shop: Shop,
  reviews: StoreReview[]
): { avgRating: number; reviewCount: number } {
  const storeReviews = reviews.filter((r) => r.storeId === shop.id);
  if (storeReviews.length > 0) {
    const summary = computeStoreRatingSummary(storeReviews);
    return { avgRating: summary.avgRating, reviewCount: summary.reviewCount };
  }
  return {
    avgRating: typeof shop.avgRating === 'number' && shop.avgRating > 0 ? shop.avgRating : 0,
    reviewCount: typeof shop.reviewCount === 'number' && shop.reviewCount > 0 ? shop.reviewCount : 0,
  };
}

export function sortShopsByLowestRating(
  shops: Shop[],
  reviews: StoreReview[]
): Array<{ shop: Shop; avgRating: number; reviewCount: number }> {
  const enriched = shops.map((shop) => {
    const stats = getShopRatingDisplay(shop, reviews);
    return { shop, ...stats };
  });
  return enriched.sort((a, b) => {
    const aHas = a.reviewCount > 0;
    const bHas = b.reviewCount > 0;
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (a.avgRating !== b.avgRating) return a.avgRating - b.avgRating;
    return b.reviewCount - a.reviewCount;
  });
}

export function filterNeedsAttentionStores(
  entries: Array<{ shop: Shop; avgRating: number; reviewCount: number }>,
  threshold = NEEDS_ATTENTION_RATING_THRESHOLD
): Array<{ shop: Shop; avgRating: number; reviewCount: number }> {
  return entries.filter((e) => e.reviewCount > 0 && e.avgRating < threshold);
}

export function validateReviewSubmission(input: {
  orderId: string;
  rating: number;
  comment?: string;
}): { valid: boolean; error?: string } {
  if (!input.orderId.trim()) {
    return { valid: false, error: 'Order reference is missing.' };
  }
  if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) {
    return { valid: false, error: 'Please select a rating between 1 and 5 stars.' };
  }
  if ((input.comment || '').trim().length > 600) {
    return { valid: false, error: 'Comment must be 600 characters or fewer.' };
  }
  return { valid: true };
}

export function validateAgentForm(input: {
  name: string;
  email: string;
  phone: string;
  password?: string;
  isEditing?: boolean;
  existingAgents: SalesAgent[];
  editingAgentId?: string;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (input.name.trim().length < 2) {
    errors.name = 'Enter the sales agent full name.';
  }
  const cleanEmail = input.email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    errors.email = 'Enter a valid email address.';
  } else if (
    input.existingAgents.some(
      (a) => a.id !== input.editingAgentId && a.email.trim().toLowerCase() === cleanEmail
    )
  ) {
    errors.email = 'Another sales agent already uses this email.';
  }
  const digits = normalizeIndianMobile(input.phone);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (!input.isEditing && (!input.password || input.password.trim().length < 6)) {
    errors.password = 'Set a login password of at least 6 characters.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateBanReason(reason: string): { valid: boolean; error?: string } {
  const trimmed = reason.trim();
  if (trimmed.length < 5) {
    return { valid: false, error: 'Enter a clear reason (at least 5 characters).' };
  }
  return { valid: true };
}

export function validateImprovementNotice(input: {
  title: string;
  message: string;
  priority: NoticePriority;
}): { valid: boolean; error?: string } {
  if (input.title.trim().length < 3) {
    return { valid: false, error: 'Notice title must be at least 3 characters.' };
  }
  if (input.message.trim().length < 10) {
    return { valid: false, error: 'Include clear feedback (at least 10 characters).' };
  }
  if (!['info', 'warning', 'critical'].includes(input.priority)) {
    return { valid: false, error: 'Select a valid priority level.' };
  }
  return { valid: true };
}

export function getOpenNoticesForStore(
  notices: StoreImprovementNotice[],
  storeId: string
): StoreImprovementNotice[] {
  return notices
    .filter((n) => n.storeId === storeId && n.status === 'open')
    .sort((a, b) => {
      const rank: Record<NoticePriority, number> = { critical: 0, warning: 1, info: 2 };
      if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

export const IMPROVEMENT_NOTICE_PRESETS: Array<{
  id: string;
  label: string;
  priority: NoticePriority;
  title: string;
  message: string;
}> = [
  {
    id: 'low_rating',
    label: 'Low Ratings Alert',
    priority: 'warning',
    title: 'Action Needed: Recent Low Customer Ratings',
    message:
      'Your store received several low ratings recently for packaging and delivery time. Please improve response time and order accuracy within 7 days to avoid suspension.',
  },
  {
    id: 'critical_suspend',
    label: 'Urgent Suspension Risk',
    priority: 'critical',
    title: 'Urgent Quality Warning — Suspension Risk',
    message:
      'Customer complaints about wrong/late orders have exceeded Duklo quality guidelines. Please resolve these issues immediately and acknowledge this notice.',
  },
  {
    id: 'plan_upgrade',
    label: 'Growth Plan Suggestion',
    priority: 'info',
    title: 'Tip: Unlock Multi-Staff & Faster Kitchen Flow',
    message:
      'Upgrading your Duklo plan unlocks additional staff accounts (Chef KDS + Waiter Panel) so your team can handle peak-hour orders faster and improve ratings.',
  },
];

export function buildApprovalWhatsAppUrl(params: {
  phone: string;
  shopName: string;
  shopSlug: string;
  ownerEmail: string;
  tempPassword?: string;
  origin?: string;
}): string {
  const base = (
    params.origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.ai.studio')
  ).replace(/\/+$/, '');
  const lines = [
    `Congratulations! Your Duklo store *${params.shopName}* is now APPROVED & LIVE!`,
    ``,
    `Live Store URL: ${base}/${params.shopSlug}`,
    `Owner Login: ${base}/${params.shopSlug}/login`,
    `Email: ${params.ownerEmail}`,
  ];
  if (params.tempPassword) {
    lines.push(`Temporary Password: ${params.tempPassword}`);
    lines.push(`(You will be prompted to set a new password on first login.)`);
  }
  lines.push('', 'Welcome to Duklo!');
  return buildWaMeUrl(params.phone, lines.join('\n'));
}

export function isStaleResendSecretError(errorMsg?: string | null): boolean {
  if (!errorMsg) return false;
  const text = errorMsg.toLowerCase();
  if (text.includes('no resend_api_key needed')) return false;
  return text.includes('resend_api_key') && (text.includes('missing') || text.includes('secret'));
}

export function formatResellerEmailError(
  errorMsg?: string | null,
  functionSlug = 'clever-function'
): string {
  const clean = (errorMsg || '').trim();
  if (isStaleResendSecretError(clean)) {
    return `Deployed "${functionSlug}" Edge Function is outdated (still asking for RESEND_API_KEY). Redeploy supabase/functions/create-reseller/index.ts to "${functionSlug}" to send via your existing Gmail SMTP secrets (SMTP_USER / SMTP_PASS) — or use WhatsApp/Copy Invite below.`;
  }
  return (
    clean ||
    'Verify SMTP_USER and SMTP_PASS (Gmail SMTP) secrets in Supabase Edge Functions, then try again.'
  );
}

export function buildResellerInviteMessage(params: {
  name: string;
  email: string;
  referralCode?: string;
  portalUrl?: string;
  tempPassword?: string;
}): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.ai.studio';
  const portalUrl = (params.portalUrl || `${origin}/sales`).trim();
  const lines = [
    `Welcome to Duklo, ${params.name.trim() || 'Partner'}!`,
    '',
    `Your Reseller / Sales Partner Portal account is ready.`,
    `Portal Login: ${portalUrl}`,
    `Registered Email: ${params.email.trim().toLowerCase()}`,
  ];
  if (params.referralCode?.trim()) {
    lines.push(`Partner Code: ${params.referralCode.trim().toUpperCase()}`);
  }
  if (params.tempPassword?.trim()) {
    lines.push(`Temporary Password: ${params.tempPassword.trim()}`);
    lines.push('(Please change your password after your first login.)');
  } else {
    lines.push(`Use your password or tap "Forgot Password" on the login page to set a new one.`);
  }
  lines.push('', 'Team Duklo');
  return lines.join('\n');
}

export function buildResellerWhatsAppUrl(params: {
  phone: string;
  name: string;
  email: string;
  referralCode?: string;
  portalUrl?: string;
  tempPassword?: string;
}): string {
  return buildWaMeUrl(params.phone, buildResellerInviteMessage(params));
}

export function buildResellerMailtoUrl(params: {
  name: string;
  email: string;
  referralCode?: string;
  portalUrl?: string;
  tempPassword?: string;
}): string {
  const subject = 'Welcome to Duklo — Your Reseller Portal Login';
  const body = buildResellerInviteMessage(params);
  const recipient = params.email.trim().toLowerCase();
  return `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function evaluateSalesAgentAccess(
  agent: SalesAgent | null | undefined
): { allowed: boolean; error?: string } {
  if (!agent) {
    return {
      allowed: false,
      error:
        'No sales agent account found for this email. Ask Super Admin to verify your account in Sales Team & Agents.',
    };
  }
  if (agent.isBanned) {
    return {
      allowed: false,
      error: `Account suspended${agent.banReason ? `: ${agent.banReason}` : '. Contact Duklo Admin.'}`,
    };
  }
  if (!agent.isActive) {
    return {
      allowed: false,
      error: 'This sales agent account is currently deactivated.',
    };
  }
  return { allowed: true };
}

export function mapResellerAuthError(rawMessage?: string | null): string {
  const clean = (rawMessage || '').trim();
  const lower = clean.toLowerCase();
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_grant') ||
    lower.includes('email or password')
  ) {
    return 'Incorrect email or password. Please double-check your login details.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address first, or ask Super Admin to resend your welcome invite.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many login attempts. Please wait a minute and try again.';
  }
  return clean || 'Unable to sign in right now. Please try again.';
}
