import { useCallback, useEffect, useState } from 'react';
import {
  getRemainingCooldownSeconds,
  RESET_COOLDOWN_SECONDS,
} from '../utils/authRedirect';

const STORAGE_KEY = 'snaporder_pw_reset_cooldown_until_v1';

function readStoredCooldownUntil(): number | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredCooldownUntil(untilMs: number | null): void {
  try {
    if (!untilMs) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_KEY, String(untilMs));
    }
  } catch {
    // ignore restricted storage contexts
  }
}

export function useResetCooldown() {
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(() =>
    typeof window !== 'undefined' ? readStoredCooldownUntil() : null
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    typeof window !== 'undefined'
      ? getRemainingCooldownSeconds(readStoredCooldownUntil())
      : 0
  );

  useEffect(() => {
    const next = getRemainingCooldownSeconds(cooldownUntil);
    setRemainingSeconds(next);
    if (next <= 0) {
      if (cooldownUntil !== null) {
        writeStoredCooldownUntil(null);
        setCooldownUntil(null);
      }
      return;
    }
    const timer = window.setInterval(() => {
      const left = getRemainingCooldownSeconds(cooldownUntil);
      setRemainingSeconds(left);
      if (left <= 0) {
        writeStoredCooldownUntil(null);
        setCooldownUntil(null);
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const startCooldown = useCallback((seconds = RESET_COOLDOWN_SECONDS) => {
    const safeSec = Math.max(1, Math.min(seconds, 3600));
    const untilMs = Date.now() + safeSec * 1000;
    writeStoredCooldownUntil(untilMs);
    setCooldownUntil(untilMs);
    setRemainingSeconds(safeSec);
  }, []);

  return {
    remainingSeconds,
    isCoolingDown: remainingSeconds > 0,
    startCooldown,
  };
}
