// Addresses used in links and webhooks. On Railway the public domain is provided automatically.
const production = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;
export const APP_URL = (process.env.APP_URL || (production ? 'https://callautopsy.pages.dev' : 'http://localhost:5173')).replace(/\/$/, '');
export const API_URL = (process.env.PUBLIC_API_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${process.env.PORT || 3000}`)).replace(/\/$/, '');

// Which websites may call the API from a browser. An explicit list wins; in production the default is this app's own site and its
// preview deployments; locally anything goes.
export function corsOrigin(): true | (string | RegExp)[] {
  const list = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  if (list.length) return list;
  if (!production) return true;
  const host = new URL(APP_URL).host.replace(/\./g, '\\.');
  return [APP_URL, new RegExp(`^https://[a-z0-9-]+\\.${host}$`)];
}
