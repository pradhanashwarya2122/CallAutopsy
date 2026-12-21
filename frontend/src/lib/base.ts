// ---------------------------------------------------------------
// API base resolution
//
// Priority:
//   1. VITE_API_BASE_URL (baked at build time by Vite)
//   2. Fallback: try the same origin the page was loaded from — this lets a
//      deploy work even if the Cloudflare build was missing the env var.
//   3. Last resort: http://localhost:3000 for dev
// ---------------------------------------------------------------
function resolveBase(): string {
  const fromEnv = import.meta.env.VITE_API_BASE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      console.warn(
        '[api] VITE_API_BASE_URL not set at build time — falling back to same-origin ' +
          window.location.origin +
          '. This only works if the backend is served from the same domain.',
      );
      return window.location.origin;
    }
  }
  return 'http://localhost:3000';
}

export const BASE = resolveBase();
