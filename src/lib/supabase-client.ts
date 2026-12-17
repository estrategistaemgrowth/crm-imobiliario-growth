import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL;
export const SUPABASE_PUBLISHABLE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const RELOAD_FLAG = 'pulse-api-key-recovery';
let apiKeyFailureCount = 0;
const REQUIRED_CONSECUTIVE_FAILURES = 3;

function isApiKeyError(message: string): boolean {
  const normalized = message.toLowerCase();
  // Only treat as API-key error if message explicitly mentions the key being
  // legacy/invalid/unregistered. Generic "apikey" appears in many unrelated
  // 401s (RLS, expired JWT, etc.) and was causing spurious logouts.
  return (
    normalized.includes('unregistered api key') ||
    normalized.includes('invalid api key') ||
    normalized.includes('legacy api key')
  );
}

function clearSupabaseState() {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith('sb-')) localStorage.removeItem(key);
  }
}

async function fetchWithApiKeyRecovery(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);

  if (response.status !== 401) {
    sessionStorage.removeItem(RELOAD_FLAG);
    apiKeyFailureCount = 0;
    return response;
  }

  try {
    const cloned = response.clone();
    const contentType = response.headers.get('content-type') ?? '';
    const body = contentType.includes('application/json') ? await cloned.json() : await cloned.text();
    const message = typeof body === 'string'
      ? body
      : String(body?.message ?? body?.error_description ?? body?.error ?? '');

    if (isApiKeyError(message)) {
      apiKeyFailureCount += 1;
      // Require several consecutive API-key failures before nuking session.
      // A single 401 (e.g. expired JWT mid-refresh) used to log users out.
      if (apiKeyFailureCount >= REQUIRED_CONSECUTIVE_FAILURES && !sessionStorage.getItem(RELOAD_FLAG)) {
        sessionStorage.setItem(RELOAD_FLAG, '1');
        clearSupabaseState();
        try {
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map(r => r.unregister()));
          }
          if ('caches' in window) {
            const names = await caches.keys();
            await Promise.all(names.map(n => caches.delete(n)));
          }
        } catch { /* best effort */ }
        window.location.reload();
      }
    }
  } catch {
    return response;
  }

  return response;
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    fetch: fetchWithApiKeyRecovery,
  },
});