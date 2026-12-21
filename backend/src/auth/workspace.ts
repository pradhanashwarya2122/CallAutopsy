import type { NextFunction, Request, Response } from 'express';
import { query } from '../db/client.js';
import { readTicket, sha256 } from './secrets.js';

// Who is asking, and for which workspace.
//
// - anonymous: the browser made up a UUID and sends it as X-Workspace-Id. Nothing else protects it: anyone with the id sees the data.
// - session:   signed in. The same header picks one of the account's workspaces, and membership is checked on every request.
// - key:       an API key, tied to one workspace and accepted only under /v1.
// - ticket:    a short-lived signed link for audio, PDFs and the WebSocket, which cannot send headers.
//
// Once a workspace belongs to an account its id alone opens nothing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LINKABLE = /^\/calls\/[^/]+\/(audio\/[^/]+|export\.pdf)$/; // the only paths that accept a ticket in the URL

export type Role = 'owner' | 'member';
export interface Identity { workspaceId: string | null; kind: 'anonymous' | 'session' | 'key' | 'ticket'; userId?: string; role?: Role }

const idOf = (req: Request): Identity | undefined => (req as any).identity;
export const identity = (req: Request): Identity => idOf(req) ?? { workspaceId: null, kind: 'anonymous' };

export async function isClaimed(ws: string): Promise<boolean> {
  return (await query('SELECT 1 FROM workspaces WHERE id=$1', [ws])).rows.length > 0;
}
export async function roleIn(ws: string, userId: string): Promise<Role | null> {
  return ((await query('SELECT role FROM memberships WHERE workspace_id=$1 AND user_id=$2', [ws, userId])).rows[0]?.role as Role) ?? null;
}
export async function sessionUser(req: Request): Promise<string | null> {
  const m = /^Bearer (ca_sess_\S+)$/.exec(req.header('authorization') ?? '');
  if (!m) return null;
  return (await query('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at > now()', [sha256(m[1])])).rows[0]?.user_id ?? null;
}

// Header for fetch(); ?ws= only on GET, for links that cannot set headers. State-changing requests never take the id from the URL,
// so it does not end up in access logs, referrers or shareable links for those.
export function requestedWorkspace(req: Request): string | null {
  const raw = req.header('x-workspace-id') ?? (req.method === 'GET' && typeof req.query.ws === 'string' ? req.query.ws : '');
  return UUID.test(raw) ? raw.toLowerCase() : null;
}

export async function identify(req: Request, res: Response, next: NextFunction) {
  const set = (i: Identity) => { (req as any).identity = i; next(); };
  const auth = req.header('authorization') ?? '';
  const signingIn = /^\/(auth|invites)\//.test(req.path); // must work whatever stale id or session the browser still holds

  const key = /^Bearer (ca_live_\S+)$/.exec(auth);
  if (key) {
    const { rows } = await query('UPDATE api_keys SET last_used_at=now() WHERE key_hash=$1 RETURNING workspace_id', [sha256(key[1])]);
    if (!rows.length) return res.status(401).json({ error: 'bad_api_key', message: 'That API key is not valid or was deleted.' });
    if (!req.path.startsWith('/v1/')) return res.status(403).json({ error: 'key_scope', message: 'API keys work on /v1 endpoints only.' });
    return set({ workspaceId: rows[0].workspace_id, kind: 'key' });
  }

  const ws = requestedWorkspace(req);

  if (req.method === 'GET' && typeof req.query.ticket === 'string' && LINKABLE.test(req.path)) {
    const t = await readTicket(req.query.ticket);
    const role = t && (await roleIn(t.workspaceId, t.userId));
    if (!t || !role) return res.status(401).json({ error: 'link_expired', message: 'This link has expired. Reload the page.' });
    return set({ workspaceId: t.workspaceId, kind: 'ticket', userId: t.userId, role });
  }

  const userId = await sessionUser(req);
  if (auth.startsWith('Bearer ca_sess_') && !userId && !signingIn) return res.status(401).json({ error: 'session_expired', message: 'You have been signed out. Sign in again.' });
  if (!ws) return set({ workspaceId: null, kind: userId ? 'session' : 'anonymous', userId: userId ?? undefined });
  if (userId) {
    const role = await roleIn(ws, userId);
    if (role) return set({ workspaceId: ws, kind: 'session', userId, role });
  }
  if (await isClaimed(ws)) {
    if (signingIn) return set({ workspaceId: null, kind: userId ? 'session' : 'anonymous', userId: userId ?? undefined });
    return userId
      ? res.status(403).json({ error: 'not_a_member', message: 'You are not a member of this workspace.' })
      : res.status(401).json({ error: 'login_required', message: 'This workspace belongs to an account. Sign in to open it.' });
  }
  set({ workspaceId: ws, kind: 'anonymous', userId: userId ?? undefined });
}

export const workspaceId = (req: Request): string | null => identity(req).workspaceId;

export function requireWorkspace(req: Request, res: Response, next: NextFunction) {
  const id = workspaceId(req);
  if (!id) return res.status(400).json({ error: 'workspace_required', message: 'Send a valid X-Workspace-Id header (UUID).' });
  res.locals.workspaceId = id;
  next();
}

// Signed in and a member of the workspace in the header.
export function requireAccount(req: Request, res: Response, next: NextFunction) {
  const i = identity(req);
  if (i.kind !== 'session' || !i.role || !i.workspaceId) return res.status(401).json({ error: 'account_required', message: 'Create a free account to use this.' });
  res.locals.workspaceId = i.workspaceId;
  next();
}
// Team, keys, imports, expiry and bulk deletion. In an anonymous workspace the one browser that holds it is its owner.
export function requireOwner(req: Request, res: Response, next: NextFunction) {
  const i = identity(req);
  if (i.kind === 'session' && i.role && i.role !== 'owner') return res.status(403).json({ error: 'owner_only', message: 'Only a workspace owner can do this.' });
  next();
}

export function isWorkspaceId(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v);
}

// Calls with no owner are system-generated (chaos, A/B, seeded demo) and readable by anyone.
export async function ownsCall(callId: string, ws: string | null): Promise<boolean> {
  const { rows } = await query('SELECT 1 FROM calls WHERE id=$1 AND (owner_id IS NULL OR owner_id=$2)', [callId, ws]);
  return rows.length > 0;
}
