interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export const STORES_LIST_TTL_MS = 60_000; // 60s
export const MENU_CACHE_TTL_MS = 120_000; // 120s

const STORAGE_PREFIX = 'snaporder_cache_v1:';
const memoryCache = new Map<string, CacheEntry<unknown>>();

function readSessionStorage<T>(key: string): CacheEntry<T> | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSessionStorage<T>(key: string, entry: CacheEntry<T>): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore quota/privacy mode failures
  }
}

function removeSessionStorage(key: string): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    // Ignore
  }
}

export function getCached<T>(key: string, now: number = Date.now()): T | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) {
    if (mem.expiresAt > now) return mem.value;
    memoryCache.delete(key);
    removeSessionStorage(key);
    return null;
  }
  const stored = readSessionStorage<T>(key);
  if (stored) {
    if (stored.expiresAt > now) {
      memoryCache.set(key, stored);
      return stored.value;
    }
    removeSessionStorage(key);
  }
  return null;
}

export function setCached<T>(
  key: string,
  value: T,
  ttlMs: number = STORES_LIST_TTL_MS,
  now: number = Date.now()
): void {
  const entry: CacheEntry<T> = {
    value,
    expiresAt: now + Math.max(0, ttlMs),
  };
  memoryCache.set(key, entry);
  writeSessionStorage(key, entry);
}

export function invalidateCache(key: string): void {
  memoryCache.delete(key);
  removeSessionStorage(key);
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const fullPrefix = STORAGE_PREFIX + prefix;
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore
  }
}

export function clearAllCache(): void {
  memoryCache.clear();
  invalidateCachePrefix('');
}

const inflightRequests = new Map<string, Promise<unknown>>();

/**
 * Serves cached data immediately if still fresh, deduplicates concurrent in-flight
 * read requests, and caches the fetched value with the provided TTL.
 */
export async function getOrFetchCached<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== null) return hit;

  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher()
    .then((result) => {
      setCached(key, result, ttlMs);
      return result;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}
