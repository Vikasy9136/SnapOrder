import type { Order } from '../types';
import { getIstDateParts } from './storeHours';

/**
 * Generates a unique UUID v4 idempotency key for every checkout attempt so
 * double-clicks or flaky network retries never create duplicate orders.
 */
export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getIstQueueDate(now: Date = new Date()): string {
  return getIstDateParts(now).dateStr;
}

export function formatQueueCode(queuePosition?: number): string {
  if (!queuePosition || queuePosition < 1) return '';
  return `#Q-${String(Math.floor(queuePosition)).padStart(2, '0')}`;
}

export function computeNextQueuePosition(
  orders: Pick<Order, 'shopId' | 'queueDate' | 'queuePosition' | 'createdAt'>[],
  shopId: string,
  now: Date = new Date()
): number {
  const today = getIstQueueDate(now);
  let maxPos = 0;
  let todayCount = 0;
  for (const o of orders) {
    if (o.shopId !== shopId) continue;
    const orderDate = o.queueDate || getIstQueueDate(new Date(o.createdAt));
    if (orderDate !== today) continue;
    todayCount += 1;
    if (o.queuePosition && o.queuePosition > maxPos) {
      maxPos = o.queuePosition;
    }
  }
  return Math.max(maxPos, todayCount) + 1;
}

export function estimateWaitMinutes(
  activeQueueAhead: number,
  basePrepMinutes: number = 15,
  busyModeExtraMins: number = 0
): number {
  const safeBase = Math.max(5, Math.floor(basePrepMinutes || 15));
  const safeExtra = Math.max(0, Math.floor(busyModeExtraMins || 0));
  const safeAhead = Math.max(0, Math.floor(activeQueueAhead));
  return safeBase + safeAhead * 5 + safeExtra;
}

export function sortOrdersByQueueAndTime(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => {
    const dateA = a.queueDate || a.createdAt.slice(0, 10);
    const dateB = b.queueDate || b.createdAt.slice(0, 10);
    if (dateA !== dateB) {
      return dateB.localeCompare(dateA);
    }
    if (a.queuePosition && b.queuePosition && a.queuePosition !== b.queuePosition) {
      return a.queuePosition - b.queuePosition;
    }
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  // Never retry validation, closed-store, auth, or duplicate errors
  if (
    msg.includes('out of stock') ||
    msg.includes('minimum order') ||
    msg.includes('empty') ||
    msg.includes('not accepting') ||
    msg.includes('closed') ||
    msg.includes('valid 10-digit') ||
    msg.includes('not found') ||
    msg.includes('utr')
  ) {
    return false;
  }
  return (
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('failed to send') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('429')
  );
}

export interface SubmissionQueueOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  delayFn?: (ms: number) => Promise<void>;
}

/**
 * Serializes order submissions so bursts never flood Supabase, and retries
 * transient network failures with exponential backoff while preserving idempotency.
 */
export class OrderSubmissionQueue {
  private tail: Promise<void> = Promise.resolve();
  private maxRetries: number;
  private baseDelayMs: number;
  private delayFn: (ms: number) => Promise<void>;
  private pendingCount = 0;

  constructor(options: SubmissionQueueOptions = {}) {
    this.maxRetries = options.maxRetries ?? 2;
    this.baseDelayMs = options.baseDelayMs ?? 350;
    this.delayFn =
      options.delayFn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  getPendingCount(): number {
    return this.pendingCount;
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    this.pendingCount += 1;
    const run = async (): Promise<T> => {
      let attempt = 0;
      while (true) {
        try {
          return await task();
        } catch (err) {
          if (attempt >= this.maxRetries || !isRetryableNetworkError(err)) {
            throw err;
          }
          const delay = this.baseDelayMs * Math.pow(2, attempt);
          attempt += 1;
          await this.delayFn(delay);
        }
      }
    };

    const resultPromise = this.tail.then(run, run);
    this.tail = resultPromise
      .then(
        () => undefined,
        () => undefined
      )
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
    return resultPromise;
  }
}

export const orderSubmissionQueue = new OrderSubmissionQueue();
