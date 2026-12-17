/**
 * Pre-boot cleanup: removes stale/legacy Supabase auth tokens from localStorage
 * before the React app mounts. This prevents "legacy api keys are disabled" and
 * "missing sub claim" errors after API key rotations without requiring users to
 * manually clear cache.
 *
 * This file runs synchronously at import time — must be the FIRST import in main.tsx.
 */

const STORAGE_PREFIX = 'sb-';
const STORAGE_SUFFIX = '-auth-token';
const CURRENT_PROJECT_REF = (() => {
  try { return new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]; } catch { return ''; }
})();
const CURRENT_AUTH_KEY = `sb-${CURRENT_PROJECT_REF}${STORAGE_SUFFIX}`;

// Tokens issued before this epoch are always discarded (update when rotating Supabase keys).
// Format: Unix timestamp in milliseconds. Set to the moment the new key went live.
const MIN_ISSUED_AT_MS = 0; // 0 = disabled; set to e.g. Date.parse('2026-04-01') after a key rotation

function isLegacyOrInvalidToken(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw);
    const token = parsed?.access_token;
    if (!token || typeof token !== 'string') return true;

    const parts = token.split('.');
    if (parts.length !== 3) return true;

    const payload = parts[1];
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')));

    // Must have sub claim and authenticated role
    if (!decoded?.sub) return true;
    if (decoded?.role !== 'authenticated') return true;

    // Token expired (60s grace period)
    if (decoded.exp && decoded.exp * 1000 < Date.now() - 60_000) return true;

    // Token issued before the minimum allowed epoch (catches legacy-key tokens)
    if (MIN_ISSUED_AT_MS > 0 && decoded.iat && decoded.iat * 1000 < MIN_ISSUED_AT_MS) return true;

    return false;
  } catch {
    return true;
  }
}

/**
 * Nuke all Service Workers and caches so the next reload fetches a fresh bundle
 * with the correct API key baked in.
 */
async function nukeServiceWorkersAndCaches() {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((r) => r.unregister()));
      console.warn('[pre-boot] Service Workers desregistrados:', registrations.length);
    }
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
      console.warn('[pre-boot] Caches limpos:', names.length);
    }
  } catch (e) {
    console.warn('[pre-boot] Erro ao limpar SW/caches:', e);
  }
}

try {
  let needsNuke = false;

  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(STORAGE_PREFIX) || !key.endsWith(STORAGE_SUFFIX)) continue;

    if (key !== CURRENT_AUTH_KEY) {
      console.warn(`[pre-boot] Removendo sessão de backend antigo: ${key}`);
      localStorage.removeItem(key);
      needsNuke = true;
      continue;
    }

    const value = localStorage.getItem(key);
    if (value && isLegacyOrInvalidToken(value)) {
      console.warn(`[pre-boot] Removendo token inválido/legado: ${key}`);
      localStorage.removeItem(key);
      needsNuke = true;
    }
  }

  // Only nuke SW + caches when we actually removed a stale token.
  // Doing this on every fresh tab/session was unregistering push SW and
  // forcing reloads that contributed to perceived "constant logouts".
  if (needsNuke) {
    nukeServiceWorkersAndCaches();
  }
} catch (e) {
  console.warn('[pre-boot] Erro ao limpar tokens:', e);
}
