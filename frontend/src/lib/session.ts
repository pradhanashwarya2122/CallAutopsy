import { BASE } from './base';
import { getWorkspaceId, newWorkspaceId, setWorkspaceId } from './workspace';

// The signed-in account, if any. The site also works without one: then the browser's own workspace id is all there is.
const KEY = 'callautopsy.session';
export interface Workspace { id: string; name: string; role: 'owner' | 'member' }
export interface User { id: string; email: string; name: string | null; email_verified: boolean }
export interface Profile { user: User; workspaces: Workspace[]; email_ready: boolean }

let token: string | null = null;
let profile: Profile | null = null;
let ticket: { value: string; at: number } | null = null;
try { token = localStorage.getItem(KEY); } catch { /* storage blocked: stay signed out */ }

export const getToken = () => token;
export const getProfile = () => profile;
export const getTicket = () => ticket?.value ?? null;
export const currentWorkspace = () => profile?.workspaces.find((w) => w.id === getWorkspaceId()) ?? null;

const get = (path: string) => fetch(BASE + path, { signal: AbortSignal.timeout(6000), headers: { Authorization: `Bearer ${token}`, 'X-Workspace-Id': getWorkspaceId() } });

async function refreshTicket() {
  if (!token || !currentWorkspace()) return;
  const r = await get('/auth/ticket').catch(() => null);
  if (r?.ok) ticket = { value: (await r.json()).ticket, at: Date.now() };
}

// Runs before the first render. Without a session there is nothing to wait for.
export async function startSession() {
  if (!token) return;
  try {
    const r = await get('/auth/me');
    if (r.status === 401) { forget(); return; }
    if (!r.ok) return;
    profile = await r.json();
    if (profile && !currentWorkspace() && profile.workspaces[0]) setWorkspaceId(profile.workspaces[0].id);
    await refreshTicket();
    const keepFresh = () => { if (document.visibilityState === 'visible' && Date.now() - (ticket?.at ?? 0) > 2 * 3_600_000) void refreshTicket(); };
    setInterval(keepFresh, 600_000);
    document.addEventListener('visibilitychange', keepFresh);
  } catch { /* server unreachable: the pages show that themselves */ }
}

function forget() {
  token = null; profile = null; ticket = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  setWorkspaceId(newWorkspaceId()); // the account's workspace needs the account from now on
}

// After signing in. A full page load makes every request and live connection start again as this account.
export function signedIn(r: { token: string; workspaces?: Workspace[]; workspaceId?: string }, to = '/bot') {
  token = r.token;
  try { localStorage.setItem(KEY, r.token); } catch { /* lasts for this tab only */ }
  const list = r.workspaces ?? [];
  const want = r.workspaceId ?? (list.some((w) => w.id === getWorkspaceId()) ? null : list[0]?.id);
  if (want) setWorkspaceId(want);
  window.location.assign(to);
}
export function signedOut(to = '/') { forget(); window.location.assign(to); }
export function openWorkspace(id: string) { setWorkspaceId(id); window.location.assign('/bot'); }

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue !== token) window.location.reload(); });
