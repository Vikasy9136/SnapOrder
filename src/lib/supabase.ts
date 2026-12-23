import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_MEDIA_BUCKET = 'snaporder-media';

function readEnvVar(key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const raw = metaEnv?.[key] ?? (typeof process !== 'undefined' ? process.env?.[key] : undefined);
  return typeof raw === 'string' ? raw.trim() : '';
}

function isPlaceholderValue(value: string): boolean {
  if (!value) return true;
  const lower = value.toLowerCase();
  return (
    lower.startsWith('your_') ||
    lower.startsWith('my_') ||
    lower.includes('example.supabase.co') ||
    lower === 'undefined' ||
    lower === 'null'
  );
}

const supabaseUrl = readEnvVar('VITE_SUPABASE_URL');
const supabaseAnonKey = readEnvVar('VITE_SUPABASE_ANON_KEY');

export const isSupabaseConfigured: boolean =
  !isPlaceholderValue(supabaseUrl) &&
  !isPlaceholderValue(supabaseAnonKey) &&
  /^https?:\/\//i.test(supabaseUrl);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

/**
 * Isolated non-persisted client used when a Super Admin creates a new owner
 * auth account so the Admin's own active browser session is never overwritten.
 */
export function createEphemeralSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'snaporder_ephemeral_signup',
    },
  });
}
