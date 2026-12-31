import type { AppLanguage } from './i18n';

export const TRANSLATION_CACHE_PREFIX = 'duklo_tr_v1:';
const MAX_CACHE_ENTRIES_PER_LANG = 1200;
const MAX_BATCH_ITEMS = 22;
const MAX_BATCH_CHARS = 1200;
const OBSERVER_DEBOUNCE_MS = 130;

const API_LANG_CODE_MAP: Record<AppLanguage, string> = {
  en: 'en',
  hi: 'hi',
  bn: 'bn',
  te: 'te',
  mr: 'mr',
  ta: 'ta',
  ur: 'ur',
  gu: 'gu',
  kn: 'kn',
  ml: 'ml',
  or: 'or',
  pa: 'pa',
  as: 'as',
  mai: 'mai',
  sat: 'sat',
  ks: 'ur', // Graceful fallback for Kashmiri when endpoint omits ks
  ne: 'ne',
  kok: 'gom', // Goan Konkani code supported by Google Translate
  sd: 'sd',
  doi: 'doi',
  mni: 'mni-Mtei', // Meitei Mayek script
  brx: 'hi', // Graceful fallback for Bodo when endpoint omits brx
  sa: 'sa',
};

export function getTranslatorApiCode(lang: AppLanguage): string {
  return API_LANG_CODE_MAP[lang] || 'en';
}

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'SVG',
  'PATH',
  'CIRCLE',
  'RECT',
  'LINE',
  'POLYGON',
  'POLYLINE',
  'CANVAS',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'IFRAME',
]);

const SKIP_EXACT_TOKENS = new Set([
  'duklo',
  'upi',
  'qr',
  'gpay',
  'phonepe',
  'paytm',
  'bhim',
  'whatsapp',
  'utr',
  'kot',
  'kds',
  'pwa',
  'saas',
  'pdf',
  'csv',
  'png',
  'id',
  'url',
  'en',
  'on',
  'off',
  'ok',
  'rtl',
  'ltr',
  'am',
  'pm',
]);

const PROTECTED_TERMS: Array<{ pattern: RegExp; token: string; value: string }> = [
  { pattern: /\bDuklo\b/gi, token: '99001122', value: 'Duklo' },
  { pattern: /\bWhatsApp\b/gi, token: '99001123', value: 'WhatsApp' },
  { pattern: /\bGPay\b/gi, token: '99001124', value: 'GPay' },
  { pattern: /\bPhonePe\b/gi, token: '99001125', value: 'PhonePe' },
  { pattern: /\bPaytm\b/gi, token: '99001126', value: 'Paytm' },
  { pattern: /\bBHIM\b/g, token: '99001127', value: 'BHIM' },
  { pattern: /\bUPI\b/g, token: '99001128', value: 'UPI' },
  { pattern: /\bQR\b/g, token: '99001129', value: 'QR' },
];

const INDIC_DIGIT_MAP: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4', '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
  '੦': '0', '੧': '1', '੨': '2', '੩': '3', '੪': '4', '੫': '5', '੬': '6', '੭': '7', '੮': '8', '੯': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '୦': '0', '୧': '1', '୨': '2', '୩': '3', '୪': '4', '୫': '5', '୬': '6', '୭': '7', '୮': '8', '୯': '9',
  '౦': '0', '౧': '1', '౨': '2', '౩': '3', '౪': '4', '౫': '5', '౬': '6', '౭': '7', '౮': '8', '౯': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
  '൦': '0', '൧': '1', '൨': '2', '൩': '3', '൪': '4', '൫': '5', '൬': '6', '൭': '7', '൮': '8', '൯': '9',
  '௦': '0', '௧': '1', '௨': '2', '௩': '3', '௪': '4', '௫': '5', '௬': '6', '௭': '7', '௮': '8', '௯': '9',
};

function normalizeDigits(str: string): string {
  return str.replace(/[^\x00-\x7F]/g, (ch) => INDIC_DIGIT_MAP[ch] ?? ch);
}

export function maskProtectedBrandTerms(text: string): string {
  let out = text;
  for (const term of PROTECTED_TERMS) {
    out = out.replace(term.pattern, term.token);
  }
  return out;
}

export function unmaskProtectedBrandTerms(text: string): string {
  // Normalize only if one of our 8-digit tokens got converted to Indic digits
  let out = text;
  for (const term of PROTECTED_TERMS) {
    const exactRegex = new RegExp(term.token, 'g');
    out = out.replace(exactRegex, term.value);
  }
  if (/[^\x00-\x7F]{8}/.test(out)) {
    const normalized = normalizeDigits(out);
    if (PROTECTED_TERMS.some((t) => normalized.includes(t.token))) {
      // Replace any 8-digit native-numeral sequence matching a protected token
      out = out.replace(/[^\s.,!?;:()[\]{}"'/-]{8}/g, (segment) => {
        const segAscii = normalizeDigits(segment);
        for (const term of PROTECTED_TERMS) {
          if (segAscii === term.token) return term.value;
        }
        return segment;
      });
    }
  }
  return out;
}

/**
 * Returns true if the text should NOT be sent to the translator (numbers, prices,
 * URLs, emails, phone numbers, codes, pure symbols, or already non-Latin script).
 */
export function shouldSkipTranslationText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length < 2) return true;

  // Already contains non-Latin script (already translated natively via React t() or Indic content)
  if (/[\u0900-\u0DFF\u0600-\u06FF\u1C50-\u1C7F\uABC0-\uABFF]/.test(trimmed)) {
    return true;
  }

  // Must contain at least two Latin letters (or a single known word >=2 chars)
  if (!/[A-Za-z]{2,}/.test(trimmed)) {
    return true;
  }

  const lower = trimmed.toLowerCase();
  if (SKIP_EXACT_TOKENS.has(lower)) {
    return true;
  }

  // Skip emails, URLs, domain slugs, order codes, currency codes
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^(https?:\/\/|www\.|duklo\.in\/|\/[a-z0-9_-]+)/i.test(trimmed)) return true;
  if (/^#?[A-Z]{2,5}-\d{3,}$/i.test(trimmed)) return true;
  if (/^[₹$€£\d.,+\-\s/:()%·•]+$/.test(trimmed)) return true;
  if (/^[a-z0-9-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(trimmed) && !trimmed.includes(' ')) return true;
  if (/^[a-z0-9._-]+@[a-z]+$/i.test(trimmed)) return true; // UPI ID like store@upi

  // Avoid sending huge paragraphs (split naturally in DOM, cap single node)
  if (trimmed.length > 600) return true;

  return false;
}

export function splitLeadingTrailingWhitespace(raw: string): {
  lead: string;
  core: string;
  trail: string;
} {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
  if (!match) return { lead: '', core: raw, trail: '' };
  return { lead: match[1], core: match[2], trail: match[3] };
}

export function chunkStringsForBatch(
  strings: string[],
  maxItems = MAX_BATCH_ITEMS,
  maxChars = MAX_BATCH_CHARS
): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentChars = 0;

  for (const s of strings) {
    const clean = s.replace(/\r?\n+/g, ' ').trim();
    if (!clean) continue;
    if (
      current.length >= maxItems ||
      (current.length > 0 && currentChars + clean.length + 1 > maxChars)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(clean);
    currentChars += clean.length + 1;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/* ============================================================================
 * Browser Runtime: Cache, Batched Fetcher, WeakMap Node Tracking & Observer
 * ============================================================================ */

const memoryCaches = new Map<AppLanguage, Map<string, string>>();
const inFlightStrings = new Map<string, Promise<string>>();

function getLangCache(lang: AppLanguage): Map<string, string> {
  let cache = memoryCaches.get(lang);
  if (cache) return cache;
  cache = new Map<string, string>();
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${TRANSLATION_CACHE_PREFIX}${lang}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string') cache.set(k, v);
          }
        }
      }
    } catch {
      // Ignore corrupt cache entries.
    }
  }
  memoryCaches.set(lang, cache);
  return cache;
}

const persistTimers = new Map<AppLanguage, number>();

function schedulePersistCache(lang: AppLanguage): void {
  if (typeof window === 'undefined') return;
  const existing = persistTimers.get(lang);
  if (existing) window.clearTimeout(existing);
  const timer = window.setTimeout(() => {
    persistTimers.delete(lang);
    const cache = memoryCaches.get(lang);
    if (!cache) return;
    try {
      const entries = Array.from(cache.entries());
      const trimmed =
        entries.length > MAX_CACHE_ENTRIES_PER_LANG
          ? entries.slice(entries.length - MAX_CACHE_ENTRIES_PER_LANG)
          : entries;
      window.localStorage.setItem(
        `${TRANSLATION_CACHE_PREFIX}${lang}`,
        JSON.stringify(Object.fromEntries(trimmed))
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, 600);
  persistTimers.set(lang, timer);
}

async function fetchGoogleTranslateBatch(
  texts: string[],
  lang: AppLanguage
): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const apiLang = getTranslatorApiCode(lang);
  if (apiLang === 'en') return texts;

  const masked = texts.map((t) => maskProtectedBrandTerms(t.replace(/\r?\n+/g, ' ').trim()));
  const joined = masked.join('\n');
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
    apiLang
  )}&dt=t&q=${encodeURIComponent(joined)}`;

  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) return null;
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;

  const combined = (data[0] as unknown[])
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('');
  const lines = combined.split('\n').map((line) => unmaskProtectedBrandTerms(line.trim()));

  if (lines.length !== texts.length) {
    return null;
  }
  return lines;
}

async function translateBatchSafe(
  texts: string[],
  lang: AppLanguage
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const cache = getLangCache(lang);
  const missing: string[] = [];

  for (const text of texts) {
    const key = text.replace(/\r?\n+/g, ' ').trim();
    if (!key) continue;
    const hit = cache.get(key);
    if (hit !== undefined) {
      result.set(key, hit);
    } else if (!missing.includes(key)) {
      missing.push(key);
    }
  }

  if (missing.length === 0) return result;

  const chunks = chunkStringsForBatch(missing);
  for (const chunk of chunks) {
    try {
      const translated = await fetchGoogleTranslateBatch(chunk, lang);
      if (translated && translated.length === chunk.length) {
        for (let i = 0; i < chunk.length; i += 1) {
          const src = chunk[i];
          const val = translated[i] || src;
          cache.set(src, val);
          result.set(src, val);
        }
        schedulePersistCache(lang);
      } else if (chunk.length > 1) {
        // Fallback: translate one by one so line shifts never corrupt UI labels
        await Promise.all(
          chunk.map(async (single) => {
            try {
              const singleRes = await fetchGoogleTranslateBatch([single], lang);
              const val = singleRes?.[0] || single;
              cache.set(single, val);
              result.set(single, val);
            } catch {
              result.set(single, single);
            }
          })
        );
        schedulePersistCache(lang);
      }
    } catch {
      // Fail gracefully without crashing UI
      for (const src of chunk) {
        result.set(src, src);
      }
    }
  }

  return result;
}

/* DOM Node State */
const originalTextMap = new WeakMap<Text, string>();
const appliedTextMap = new WeakMap<Text, string>();
const appliedLangMap = new WeakMap<Text, AppLanguage>();
const trackedTextNodes = new Set<Text>();

const ATTR_NAMES = ['placeholder', 'title'] as const;
type TranslatableAttr = (typeof ATTR_NAMES)[number];
const originalAttrMap = new WeakMap<Element, Partial<Record<TranslatableAttr, string>>>();
const appliedAttrMap = new WeakMap<Element, Partial<Record<TranslatableAttr, string>>>();
const trackedAttrElements = new Set<Element>();

let activeLang: AppLanguage = 'en';
let observer: MutationObserver | null = null;
let debounceTimer: number | null = null;
let isApplying = false;
let runGeneration = 0;

const busyListeners = new Set<(busy: boolean) => void>();
let busyCount = 0;

function setBusyDelta(delta: number): void {
  const prev = busyCount > 0;
  busyCount = Math.max(0, busyCount + delta);
  const next = busyCount > 0;
  if (prev !== next) {
    busyListeners.forEach((cb) => cb(next));
  }
}

export function subscribeTranslationBusy(cb: (busy: boolean) => void): () => void {
  busyListeners.add(cb);
  cb(busyCount > 0);
  return () => {
    busyListeners.delete(cb);
  };
}

function isSkippedElement(el: Element | null): boolean {
  if (!el) return true;
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.getAttribute('translate') === 'no') return true;
    if (curr.getAttribute('data-no-translate') === 'true') return true;
    if (curr.classList?.contains('notranslate')) return true;
    if (curr.classList?.contains('qr-preserve-light')) return true;
    if (curr.classList?.contains('duklo-lang-popover')) return true;
    curr = curr.parentElement;
  }
  return false;
}

function restoreAllToEnglish(): void {
  isApplying = true;
  try {
    for (const node of Array.from(trackedTextNodes)) {
      if (!node.isConnected) {
        trackedTextNodes.delete(node);
        continue;
      }
      const orig = originalTextMap.get(node);
      if (orig !== undefined && node.nodeValue === appliedTextMap.get(node)) {
        node.nodeValue = orig;
      }
      appliedLangMap.delete(node);
      appliedTextMap.delete(node);
    }

    for (const el of Array.from(trackedAttrElements)) {
      if (!el.isConnected) {
        trackedAttrElements.delete(el);
        continue;
      }
      const origAttrs = originalAttrMap.get(el);
      const lastAttrs = appliedAttrMap.get(el);
      if (!origAttrs || !lastAttrs) continue;
      for (const attr of ATTR_NAMES) {
        const origVal = origAttrs[attr];
        if (origVal !== undefined && el.getAttribute(attr) === lastAttrs[attr]) {
          el.setAttribute(attr, origVal);
        }
      }
      appliedAttrMap.delete(el);
    }
  } finally {
    isApplying = false;
  }
}

interface PendingTextTarget {
  node: Text;
  lead: string;
  core: string;
  trail: string;
}

interface PendingAttrTarget {
  el: Element;
  attr: TranslatableAttr;
  core: string;
}

function collectPendingTargets(lang: AppLanguage): {
  textTargets: PendingTextTarget[];
  attrTargets: PendingAttrTarget[];
  uniqueStrings: string[];
} {
  const textTargets: PendingTextTarget[] = [];
  const attrTargets: PendingAttrTarget[] = [];
  const uniqueSet = new Set<string>();

  if (typeof document === 'undefined' || !document.body) {
    return { textTargets, attrTargets, uniqueStrings: [] };
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || isSkippedElement(parent)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const rawVal = textNode.nodeValue ?? '';
    const lastApplied = appliedTextMap.get(textNode);
    const lastLang = appliedLangMap.get(textNode);

    // If React replaced the text node value since we translated it, update original source
    let origVal = originalTextMap.get(textNode);
    if (origVal === undefined || (lastApplied !== undefined && rawVal !== lastApplied)) {
      origVal = rawVal;
      originalTextMap.set(textNode, origVal);
      trackedTextNodes.add(textNode);
      appliedLangMap.delete(textNode);
    }

    if (lastLang !== lang) {
      const { lead, core, trail } = splitLeadingTrailingWhitespace(origVal);
      if (!shouldSkipTranslationText(core)) {
        const cleanKey = core.replace(/\r?\n+/g, ' ').trim();
        textTargets.push({ node: textNode, lead, core: cleanKey, trail });
        uniqueSet.add(cleanKey);
      }
    }

    current = walker.nextNode();
  }

  // Attributes (placeholders & titles on visible elements)
  const attrEls = document.body.querySelectorAll('[placeholder], [title]');
  attrEls.forEach((el) => {
    if (isSkippedElement(el)) return;
    let origMap = originalAttrMap.get(el);
    let lastMap = appliedAttrMap.get(el);

    for (const attr of ATTR_NAMES) {
      const rawAttr = el.getAttribute(attr);
      if (!rawAttr) continue;
      if (!origMap) {
        origMap = {};
        originalAttrMap.set(el, origMap);
        trackedAttrElements.add(el);
      }
      if (!lastMap) {
        lastMap = {};
        appliedAttrMap.set(el, lastMap);
      }
      if (origMap[attr] === undefined || (lastMap[attr] !== undefined && rawAttr !== lastMap[attr])) {
        origMap[attr] = rawAttr;
      }
      const source = origMap[attr]!;
      const cleanKey = source.replace(/\r?\n+/g, ' ').trim();
      if (!shouldSkipTranslationText(cleanKey)) {
        // Only enqueue if not already showing cached translation for this lang
        attrTargets.push({ el, attr, core: cleanKey });
        uniqueSet.add(cleanKey);
      }
    }
  });

  return { textTargets, attrTargets, uniqueStrings: Array.from(uniqueSet) };
}

function applyTranslationsToTargets(
  lang: AppLanguage,
  textTargets: PendingTextTarget[],
  attrTargets: PendingAttrTarget[],
  dict: Map<string, string>
): void {
  if (lang !== activeLang) return;
  isApplying = true;
  try {
    for (const target of textTargets) {
      if (!target.node.isConnected) continue;
      const translated = dict.get(target.core);
      if (!translated) continue;
      const nextVal = `${target.lead}${translated}${target.trail}`;
      if (target.node.nodeValue !== nextVal) {
        target.node.nodeValue = nextVal;
      }
      appliedTextMap.set(target.node, nextVal);
      appliedLangMap.set(target.node, lang);
    }

    for (const target of attrTargets) {
      if (!target.el.isConnected) continue;
      const translated = dict.get(target.core);
      if (!translated) continue;
      if (target.el.getAttribute(target.attr) !== translated) {
        target.el.setAttribute(target.attr, translated);
      }
      let lastMap = appliedAttrMap.get(target.el);
      if (!lastMap) {
        lastMap = {};
        appliedAttrMap.set(target.el, lastMap);
      }
      lastMap[target.attr] = translated;
    }
  } finally {
    isApplying = false;
  }
}

async function runTranslationPass(lang: AppLanguage, gen: number): Promise<void> {
  if (lang === 'en' || typeof document === 'undefined') return;
  const { textTargets, attrTargets, uniqueStrings } = collectPendingTargets(lang);
  if (uniqueStrings.length === 0) return;

  // Step 1: Apply cached items synchronously in 0ms
  const cache = getLangCache(lang);
  const immediateDict = new Map<string, string>();
  const uncached: string[] = [];
  for (const s of uniqueStrings) {
    const hit = cache.get(s);
    if (hit !== undefined) {
      immediateDict.set(s, hit);
    } else {
      uncached.push(s);
    }
  }
  if (immediateDict.size > 0 && gen === runGeneration) {
    applyTranslationsToTargets(lang, textTargets, attrTargets, immediateDict);
  }

  // Step 2: Fetch uncached strings in fast parallel batches (max 3 concurrent)
  if (uncached.length === 0) return;
  setBusyDelta(1);
  try {
    const dedupedUncached = uncached.filter((s) => !inFlightStrings.has(`${lang}:${s}`));
    const chunks = chunkStringsForBatch(dedupedUncached);

    for (let i = 0; i < chunks.length; i += 3) {
      if (gen !== runGeneration || lang !== activeLang) return;
      const slice = chunks.slice(i, i + 3);
      const batchDicts = await Promise.all(
        slice.map((chunk) => {
          const promise = translateBatchSafe(chunk, lang);
          for (const item of chunk) {
            inFlightStrings.set(
              `${lang}:${item}`,
              promise.then((m) => m.get(item) || item)
            );
          }
          promise.finally(() => {
            for (const item of chunk) {
              inFlightStrings.delete(`${lang}:${item}`);
            }
          });
          return promise;
        })
      );

      if (gen !== runGeneration || lang !== activeLang) return;
      const merged = new Map<string, string>();
      for (const d of batchDicts) {
        d.forEach((v, k) => merged.set(k, v));
      }
      applyTranslationsToTargets(lang, textTargets, attrTargets, merged);
    }
  } finally {
    setBusyDelta(-1);
  }
}

function schedulePass(): void {
  if (activeLang === 'en' || typeof window === 'undefined') return;
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
  }
  const gen = runGeneration;
  const lang = activeLang;
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    void runTranslationPass(lang, gen);
  }, OBSERVER_DEBOUNCE_MS);
}

function ensureObserver(): void {
  if (observer || typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
    return;
  }
  if (!document.body) return;
  observer = new MutationObserver((mutations) => {
    if (isApplying || activeLang === 'en') return;
    let shouldSchedule = false;
    for (const m of mutations) {
      if (m.type === 'childList' && m.addedNodes.length > 0) {
        shouldSchedule = true;
        break;
      }
      if (m.type === 'characterData') {
        shouldSchedule = true;
        break;
      }
      if (m.type === 'attributes') {
        shouldSchedule = true;
        break;
      }
    }
    if (shouldSchedule) schedulePass();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title'],
  });
}

function stopObserver(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  if (debounceTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

/**
 * Activates full-project translation for the selected language.
 * - Switching to 'en' immediately stops the observer and restores all original English text.
 * - Switching between Indian languages restores originals first, then applies cached + live translations.
 */
export function setGlobalPageLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  runGeneration += 1;
  const prevLang = activeLang;
  activeLang = lang;

  if (lang === 'en') {
    stopObserver();
    if (prevLang !== 'en') {
      restoreAllToEnglish();
    }
    return;
  }

  // Restore original English strings cleanly before translating into a different Indian language
  if (prevLang !== 'en' && prevLang !== lang) {
    restoreAllToEnglish();
  }

  ensureObserver();
  const gen = runGeneration;
  // Run immediately after React commits the current render tick
  window.setTimeout(() => {
    if (gen === runGeneration && activeLang === lang) {
      void runTranslationPass(lang, gen);
    }
  }, 40);
}
