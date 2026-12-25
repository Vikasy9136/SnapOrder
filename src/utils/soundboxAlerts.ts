import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface PushSubscriptionPayload {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SoundboxAlertResult {
  ok: boolean;
  message?: string;
  reason?: 'unsupported' | 'denied' | 'missing_vapid' | 'unauthenticated' | 'error';
}

/* ------------------ Pure Helpers (unit-testable) ------------------ */

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');

  const rawData =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');

  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export function extractPushSubscriptionPayload(
  subJson: PushSubscriptionJSON | null | undefined
): PushSubscriptionPayload | null {
  if (!subJson) return null;
  const endpoint = typeof subJson.endpoint === 'string' ? subJson.endpoint.trim() : '';
  const p256dh =
    subJson.keys && typeof subJson.keys.p256dh === 'string' ? subJson.keys.p256dh.trim() : '';
  const auth =
    subJson.keys && typeof subJson.keys.auth === 'string' ? subJson.keys.auth.trim() : '';
  if (!endpoint || !p256dh || !auth) return null;
  return { endpoint, p256dh, auth };
}

export function getVapidPublicKey(): string {
  try {
    const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_VAPID_PUBLIC_KEY;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

/* ------------------ Screen Wake Lock API ------------------ */

type WakeLockSentinelLike = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
};

let activeWakeLock: WakeLockSentinelLike | null = null;
let wakeLockDesired = false;
let visibilityListenerAttached = false;
const wakeLockListeners = new Set<(active: boolean) => void>();

function notifyWakeLockState(active: boolean): void {
  for (const fn of wakeLockListeners) {
    try {
      fn(active);
    } catch {
      // ignore listener errors
    }
  }
}

export function isWakeLockSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as Navigator & { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function'
  );
}

export function isWakeLockActive(): boolean {
  return Boolean(activeWakeLock && !activeWakeLock.released);
}

export function subscribeWakeLockState(listener: (active: boolean) => void): () => void {
  wakeLockListeners.add(listener);
  return () => {
    wakeLockListeners.delete(listener);
  };
}

async function acquireWakeLockInternal(): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  if (activeWakeLock && !activeWakeLock.released) return true;
  try {
    const nav = navigator as Navigator & {
      wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    const sentinel = await nav.wakeLock.request('screen');
    activeWakeLock = sentinel;
    notifyWakeLockState(true);
    sentinel.addEventListener?.('release', () => {
      if (activeWakeLock === sentinel) {
        activeWakeLock = null;
        notifyWakeLockState(false);
      }
    });
    return true;
  } catch {
    notifyWakeLockState(false);
    return false;
  }
}

function ensureVisibilityListener(): void {
  if (visibilityListenerAttached || typeof document === 'undefined') return;
  visibilityListenerAttached = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeLockDesired && !isWakeLockActive()) {
      void acquireWakeLockInternal();
    }
  });
}

export async function enableWakeLock(): Promise<SoundboxAlertResult> {
  if (!isWakeLockSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Screen Wake Lock is not supported in this browser.',
    };
  }
  wakeLockDesired = true;
  ensureVisibilityListener();
  const acquired = await acquireWakeLockInternal();
  if (!acquired) {
    return {
      ok: false,
      reason: 'error',
      message: 'Could not keep screen awake. Keep this tab active and check battery saver settings.',
    };
  }
  return { ok: true, message: 'Counter screen will stay awake while dashboard is open.' };
}

export async function disableWakeLock(): Promise<void> {
  wakeLockDesired = false;
  const current = activeWakeLock;
  activeWakeLock = null;
  if (current && !current.released) {
    try {
      await current.release();
    } catch {
      // ignore release failure
    }
  }
  notifyWakeLockState(false);
}

/* ------------------ Web Push Subscription Manager ------------------ */

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function registerPushNotifications(
  vapidPublicKey?: string,
  storeId?: string
): Promise<SoundboxAlertResult> {
  if (!isPushSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Web Push notifications are not supported on this browser/device.',
    };
  }

  const key = (vapidPublicKey || getVapidPublicKey()).trim();
  if (!key) {
    return {
      ok: false,
      reason: 'missing_vapid',
      message: 'Push alerts need VITE_VAPID_PUBLIC_KEY configured (Wake Lock stays active!).',
    };
  }

  try {
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return {
        ok: false,
        reason: 'denied',
        message: 'Notification permission was blocked. Enable notifications in browser settings.',
      };
    }

    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      });
    }

    const payload = extractPushSubscriptionPayload(subscription.toJSON());
    if (!payload) {
      return {
        ok: false,
        reason: 'error',
        message: 'Browser returned an incomplete push subscription.',
      };
    }

    if (storeId && isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('store_push_subscriptions').upsert(
        {
          store_id: storeId,
          endpoint: payload.endpoint,
          p256dh: payload.p256dh,
          auth: payload.auth,
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 220) : null,
        },
        { onConflict: 'endpoint' }
      );

      if (error) {
        console.error('[PUSH_SUBSCRIPTION_SAVE_ERROR]', error);
        return {
          ok: false,
          reason: 'error',
          message: `Subscription created locally, but could not save to server: ${error.message}`,
        };
      }
    }

    return {
      ok: true,
      message: 'Background push order alerts enabled for this device.',
    };
  } catch (err) {
    console.error('[PUSH_REGISTER_ERROR]', err);
    return {
      ok: false,
      reason: 'error',
      message: err instanceof Error ? err.message : 'Failed to enable push notifications.',
    };
  }
}

export async function unregisterPushNotifications(storeId?: string): Promise<void> {
  if (!isPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    const subscription = await registration?.pushManager.getSubscription();
    const endpoint = subscription?.endpoint || '';
    if (subscription) {
      await subscription.unsubscribe();
    }
    if (endpoint && isSupabaseConfigured && supabase) {
      let query = supabase.from('store_push_subscriptions').delete().eq('endpoint', endpoint);
      if (storeId) {
        query = query.eq('store_id', storeId);
      }
      await query;
    }
  } catch {
    // Best-effort unsubscribe
  }
}

const ACTIVE_MODE_PREFIX = 'snaporder_soundbox_active_mode_';

export function loadSoundboxActiveMode(storeId: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(`${ACTIVE_MODE_PREFIX}${storeId}`) === '1';
  } catch {
    return false;
  }
}

export function saveSoundboxActiveMode(storeId: string, enabled: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (enabled) {
      window.localStorage.setItem(`${ACTIVE_MODE_PREFIX}${storeId}`, '1');
    } else {
      window.localStorage.removeItem(`${ACTIVE_MODE_PREFIX}${storeId}`);
    }
  } catch {
    // ignore storage quota errors
  }
}
