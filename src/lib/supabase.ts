import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const envMeta = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
const initialUrl =
  (typeof envMeta.VITE_SUPABASE_URL === 'string' && envMeta.VITE_SUPABASE_URL.trim()) ||
  (typeof envMeta.NEXT_PUBLIC_SUPABASE_URL === 'string' && envMeta.NEXT_PUBLIC_SUPABASE_URL.trim()) ||
  '';
const initialPublishableKey =
  (typeof envMeta.VITE_SUPABASE_ANON_KEY === 'string' && envMeta.VITE_SUPABASE_ANON_KEY.trim()) ||
  (typeof envMeta.VITE_SUPABASE_PUBLISHABLE_KEY === 'string' &&
    envMeta.VITE_SUPABASE_PUBLISHABLE_KEY.trim()) ||
  (typeof envMeta.NEXT_PUBLIC_SUPABASE_ANON_KEY === 'string' &&
    envMeta.NEXT_PUBLIC_SUPABASE_ANON_KEY.trim()) ||
  (typeof envMeta.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY === 'string' &&
    envMeta.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim()) ||
  '';

function isValidPublicConfig(url: string, key: string): boolean {
  return Boolean(url && key && (url.startsWith('https://') || url.startsWith('http://')) && key.length > 20);
}

function buildClient(url: string, key: string): SupabaseClient {
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export let isSupabaseConfigured = isValidPublicConfig(initialUrl, initialPublishableKey);
export let supabase: SupabaseClient | null = isSupabaseConfigured
  ? buildClient(initialUrl, initialPublishableKey)
  : null;

let activeUrl = initialUrl;

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}

export function getActiveSupabaseUrl(): string {
  return activeUrl;
}

export function isSupabaseClientConfigured(): boolean {
  return isSupabaseConfigured && Boolean(supabase);
}

export function ensureSupabaseClient(url?: string | null, publishableKey?: string | null): SupabaseClient | null {
  if (supabase) return supabase;
  const cleanUrl = (url || '').trim();
  const cleanKey = (publishableKey || '').trim();
  if (!isValidPublicConfig(cleanUrl, cleanKey)) {
    return null;
  }
  activeUrl = cleanUrl;
  isSupabaseConfigured = true;
  supabase = buildClient(cleanUrl, cleanKey);
  return supabase;
}
