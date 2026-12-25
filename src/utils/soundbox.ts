export type SoundboxLanguage =
  | 'hi-IN'
  | 'en-IN'
  | 'mr-IN'
  | 'gu-IN'
  | 'ta-IN'
  | 'te-IN'
  | 'kn-IN'
  | 'bn-IN';

export interface SoundboxLanguageOption {
  code: SoundboxLanguage;
  label: string;
  nativeLabel: string;
}

export const SOUNDBOX_LANGUAGES: readonly SoundboxLanguageOption[] = [
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी (Hindi)' },
  { code: 'en-IN', label: 'English (India)', nativeLabel: 'English (India)' },
  { code: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी (Marathi)' },
  { code: 'gu-IN', label: 'Gujarati', nativeLabel: 'ગુજરાતી (Gujarati)' },
  { code: 'ta-IN', label: 'Tamil', nativeLabel: 'தமிழ் (Tamil)' },
  { code: 'te-IN', label: 'Telugu', nativeLabel: 'తెలుగు (Telugu)' },
  { code: 'kn-IN', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ (Kannada)' },
  { code: 'bn-IN', label: 'Bengali', nativeLabel: 'বাংলা (Bengali)' },
] as const;

export const DEFAULT_SOUNDBOX_LANGUAGE: SoundboxLanguage = 'hi-IN';

const VALID_LANG_SET = new Set<string>(SOUNDBOX_LANGUAGES.map((l) => l.code));

export function normalizeSoundboxLanguage(raw?: string | null): SoundboxLanguage {
  const clean = (raw || '').trim();
  if (VALID_LANG_SET.has(clean)) {
    return clean as SoundboxLanguage;
  }
  return DEFAULT_SOUNDBOX_LANGUAGE;
}

/**
 * Formats the exact spoken announcement phrase for incoming UPI payments
 * across 8 supported Indian languages.
 */
export function buildSoundboxAnnouncement(params: {
  language: SoundboxLanguage;
  amount: number;
  storeName: string;
  appName?: string;
  isTest?: boolean;
}): string {
  const lang = normalizeSoundboxLanguage(params.language);
  const amt = Math.max(0, Math.round(Number(params.amount) || 0));
  const fallbackApp = (params.appName || 'SnapOrder').trim().slice(0, 40) || 'SnapOrder';
  const store = (params.storeName || fallbackApp).trim().slice(0, 60);

  if (params.isTest) {
    switch (lang) {
      case 'hi-IN':
        return `${store} पर ${amt} रुपये प्राप्त हुए।`;
      case 'en-IN':
        return `${amt} rupees received on ${store}.`;
      case 'mr-IN':
        return `${store} ला ${amt} रुपये प्राप्त झाले.`;
      case 'gu-IN':
        return `${store} પર ${amt} રૂપિયા મળ્યા છે.`;
      case 'ta-IN':
        return `${store} இல் ${amt} ரூபாய் பெறப்பட்டது.`;
      case 'te-IN':
        return `${store} లో ${amt} రూపాయలు స్వీకరించబడ్డాయి.`;
      case 'kn-IN':
        return `${store} ನಲ್ಲಿ ${amt} ರೂಪಾಯಿ ಸ್ವೀಕರಿಸಲಾಗಿದೆ.`;
      case 'bn-IN':
        return `${store}-এ ${amt} টাকা প্রাপ্ত হয়েছে।`;
    }
  }

  switch (lang) {
    case 'hi-IN':
      return `${amt} रुपये ${store} को प्राप्त हुए। कृपया UTR सत्यापित करें।`;
    case 'en-IN':
      return `Received ${amt} rupees on ${store}. Please verify UTR.`;
    case 'mr-IN':
      return `${store} ला ${amt} रुपये प्राप्त झाले. कृपया UTR तपासा.`;
    case 'gu-IN':
      return `${store} પર ${amt} રૂપિયા મળ્યા છે. કૃપા કરીને UTR ચકાસો.`;
    case 'ta-IN':
      return `${store} இல் ${amt} ரூபாய் பெறப்பட்டது.`;
    case 'te-IN':
      return `${store} లో ${amt} రూపాయలు స్వీకరించబడ్డాయి.`;
    case 'kn-IN':
      return `${store} ನಲ್ಲಿ ${amt} ರೂಪಾಯಿ ಸ್ವೀಕರಿಸಲಾಗಿದೆ.`;
    case 'bn-IN':
      return `${store}-এ ${amt} টাকা প্রাপ্ত হয়েছে।`;
  }
}

export interface SoundboxPrefs {
  enabled: boolean;
  language: SoundboxLanguage;
}

const PREFS_KEY_PREFIX = 'snaporder_soundbox_prefs_';

export function getStoredSoundboxPrefs(shopId: string): SoundboxPrefs | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${PREFS_KEY_PREFIX}${shopId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { enabled?: unknown; language?: unknown };
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      language: normalizeSoundboxLanguage(
        typeof parsed.language === 'string' ? parsed.language : undefined
      ),
    };
  } catch {
    return null;
  }
}

export function saveStoredSoundboxPrefs(shopId: string, prefs: SoundboxPrefs): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      `${PREFS_KEY_PREFIX}${shopId}`,
      JSON.stringify({
        enabled: Boolean(prefs.enabled),
        language: normalizeSoundboxLanguage(prefs.language),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function resolveSoundboxPrefs(shop: {
  id: string;
  soundboxEnabled?: boolean;
  soundboxLanguage?: string;
}): SoundboxPrefs {
  const local = getStoredSoundboxPrefs(shop.id);
  const enabled =
    typeof shop.soundboxEnabled === 'boolean'
      ? shop.soundboxEnabled
      : (local?.enabled ?? true);
  const language = shop.soundboxLanguage
    ? normalizeSoundboxLanguage(shop.soundboxLanguage)
    : (local?.language ?? DEFAULT_SOUNDBOX_LANGUAGE);
  return { enabled, language };
}

/* ------------------ Pure FIFO Announcement Queue (unit-testable) ------------------ */

export interface SoundboxJob {
  id: string;
  text: string;
  language: SoundboxLanguage;
}

export class SoundboxQueue {
  private readonly items: SoundboxJob[] = [];
  private active = false;
  private readonly runner: (job: SoundboxJob) => Promise<void>;

  constructor(runner: (job: SoundboxJob) => Promise<void>) {
    this.runner = runner;
  }

  get size(): number {
    return this.items.length;
  }

  get isSpeaking(): boolean {
    return this.active;
  }

  enqueue(job: SoundboxJob): void {
    this.items.push(job);
    void this.drain();
  }

  clear(): void {
    this.items.length = 0;
  }

  private async drain(): Promise<void> {
    if (this.active) return;
    this.active = true;
    try {
      while (this.items.length > 0) {
        const next = this.items.shift();
        if (!next) continue;
        try {
          await this.runner(next);
        } catch {
          // Continue draining queued alerts even if one fails
        }
      }
    } finally {
      this.active = false;
    }
  }
}

/* ------------------ Web Audio Chime + Web Speech API ------------------ */

let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;
const unlockListeners = new Set<(unlocked: boolean) => void>();

function notifyUnlockListeners(): void {
  for (const fn of unlockListeners) {
    try {
      fn(audioUnlocked);
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeSoundboxUnlock(listener: (unlocked: boolean) => void): () => void {
  unlockListeners.add(listener);
  return () => {
    unlockListeners.delete(listener);
  };
}

export function isSoundboxAudioUnlocked(): boolean {
  return audioUnlocked;
}

function getSoundboxAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio & Speech Synthesis on the owner's first tap/click.
 */
export async function unlockSoundboxAudio(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const ctx = getSoundboxAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx && ctx.state === 'running') {
      audioUnlocked = true;
      notifyUnlockListeners();
    }
    // Warm up speech synthesis voice list on browsers that lazy-load voices
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      if (!audioUnlocked) {
        audioUnlocked = true;
        notifyUnlockListeners();
      }
    }
    return audioUnlocked;
  } catch {
    return audioUnlocked;
  }
}

/**
 * Plays a crisp, PhonePe/Paytm-style double chime before the voice announcement.
 */
export function playSoundboxChime(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const ctx = getSoundboxAudioContext();
      if (!ctx) {
        resolve();
        return;
      }
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const tones = [
        { freq: 783.99, start: 0, duration: 0.13, peak: 0.16 }, // G5
        { freq: 1046.5, start: 0.11, duration: 0.24, peak: 0.18 }, // C6
        { freq: 1318.51, start: 0.23, duration: 0.34, peak: 0.14 }, // E6
      ];

      for (const tone of tones) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(tone.freq, now + tone.start);

        gain.gain.setValueAtTime(0.0001, now + tone.start);
        gain.gain.exponentialRampToValueAtTime(tone.peak, now + tone.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + tone.start);
        osc.stop(now + tone.start + tone.duration + 0.02);
      }

      window.setTimeout(resolve, 420);
    } catch {
      resolve();
    }
  });
}

function pickBestVoice(language: SoundboxLanguage): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const exact = voices.find((v) => v.lang.toLowerCase() === language.toLowerCase());
  if (exact) return exact;

  const prefix = language.split('-')[0].toLowerCase();
  const byPrefix = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (byPrefix) return byPrefix;

  const indianEnglish = voices.find((v) => v.lang.toLowerCase() === 'en-in');
  if (indianEnglish) return indianEnglish;

  return voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null;
}

function speakTextOnce(text: string, language: SoundboxLanguage): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(safetyTimer);
      resolve();
    };

    // Guard against browsers that occasionally drop `onend` events
    const safetyTimer = window.setTimeout(finish, 9000);

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language;
      utterance.rate = 0.95;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      const matchedVoice = pickBestVoice(language);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
        utterance.lang = matchedVoice.lang || language;
      }

      utterance.onend = () => {
        // Brief pause before next queued announcement
        window.setTimeout(finish, 260);
      };
      utterance.onerror = finish;

      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  });
}

const globalSoundboxQueue = new SoundboxQueue(async (job) => {
  await playSoundboxChime();
  await speakTextOnce(job.text, job.language);
});

export function enqueueSoundboxAnnouncement(params: {
  id: string;
  amount: number;
  storeName: string;
  appName?: string;
  language: SoundboxLanguage;
  isTest?: boolean;
}): string {
  const text = buildSoundboxAnnouncement(params);
  globalSoundboxQueue.enqueue({
    id: params.id,
    text,
    language: normalizeSoundboxLanguage(params.language),
  });
  return text;
}
