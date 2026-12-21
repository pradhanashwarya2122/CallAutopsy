import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { sendEmail, emailReady } from '../alerts/email.js';
import { hashPassword, makeTicket, newToken, sha256, verifyPassword } from '../auth/secrets.js';
import { identity, requireAccount, requireOwner, sessionUser } from '../auth/workspace.js';
import { APP_URL } from '../config.js';
import { busyCalls, wipeWorkspaceData } from '../data/deletion.js';
import { pool, query } from '../db/client.js';
import { disconnectWorkspace } from '../websocket/broadcaster.js';

export const accountRouter = Router();
const SESSION_DAYS = 30;
const bad = (res: Response, status: number, error: string, message: string) => { res.status(status).json({ error, message }); };
const cleanEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const passwordProblem = (p: unknown) => (typeof p !== 'string' || p.length < 10 ? 'Use at least 10 characters for the password.' : p.length > 200 ? 'That password is too long.' : null);

// Guessing passwords: at most `max` tries per key in 15 minutes, counted in memory for this one server.
const tries = new Map<string, number[]>();
function tooMany(key: string, max: number): boolean {
  const now = Date.now();
  const recent = (tries.get(key) ?? []).filter((t) => now - t < 900_000);
  if (tries.size > 10_000) for (const [k, v] of tries) if (!v.some((t) => now - t < 900_000)) tries.delete(k);
  if (recent.length >= max) return true;
  recent.push(now); tries.set(key, recent);
  return false;
}
const limited = (req: Request, res: Response, email = '') => {
  if (!tooMany(`ip:${req.ip}`, 40) && !(email && tooMany(`mail:${req.ip}:${email}`, 8))) return false;
  bad(res, 429, 'too_many_tries', 'Too many attempts. Wait 15 minutes and try again.');
  return true;
};

async function startSession(userId: string): Promise<string> {
  const token = newToken('ca_sess_');
  await query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2, now() + make_interval(days => ${SESSION_DAYS}))`, [sha256(token), userId]);
  await query('DELETE FROM sessions WHERE expires_at < now()');
  return token;
}
async function profile(userId: string) {
  const [u, w] = await Promise.all([
    query('SELECT id, email, name, email_verified_at IS NOT NULL AS email_verified FROM users WHERE id=$1', [userId]),
    query('SELECT w.id, w.name, m.role FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=$1 ORDER BY m.created_at', [userId]),
  ]);
  return { user: u.rows[0], workspaces: w.rows, email_ready: emailReady() };
}
// Makes the account the owner of a workspace: a new one, or the browser's own anonymous one with the calls already in it.
async function claim(userId: string, ws: string, name: string): Promise<boolean> {
  const { rows } = await query('INSERT INTO workspaces (id, name) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id', [ws, name]);
  if (!rows.length) return false;
  await query(`INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [ws, userId]);
  disconnectWorkspace(ws); // live connections opened with only the id have to identify themselves again
  return true;
}
async function emailLink(userId: string, email: string, purpose: 'verify' | 'reset'): Promise<boolean> {
  if (!emailReady()) return false;
  const token = newToken('');
  await query('DELETE FROM email_tokens WHERE user_id=$1 AND purpose=$2', [userId, purpose]);
  await query(`INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3, now() + interval '${purpose === 'reset' ? '1 hour' : '3 days'}')`, [sha256(token), userId, purpose]);
  // The token sits after # so it never reaches a server log.
  return purpose === 'reset'
    ? sendEmail([email], 'Reset your CallAutopsy password', 'Use the button to choose a new password. It works for one hour.\nIf you did not ask for this, ignore this email.', { label: 'Choose a new password', url: `${APP_URL}/account#reset=${token}` })
    : sendEmail([email], 'Confirm your email for CallAutopsy', 'Confirm this address to receive alerts and weekly summaries.', { label: 'Confirm email', url: `${APP_URL}/account#verify=${token}` });
}
const takeToken = async (token: unknown, purpose: string): Promise<string | null> => (typeof token !== 'string' ? null
  : (await query('DELETE FROM email_tokens WHERE token_hash=$1 AND purpose=$2 AND expires_at > now() RETURNING user_id', [sha256(token), purpose])).rows[0]?.user_id ?? null);

// ---------- sign up, sign in ----------
accountRouter.post('/auth/signup', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!EMAIL.test(email) || email.length > 200) return bad(res, 400, 'bad_email', 'Enter a valid email address.');
  const p = passwordProblem(req.body?.password);
  if (p) return bad(res, 400, 'weak_password', p);
  if (limited(req, res)) return;
  const name = String(req.body?.name ?? '').trim().slice(0, 80) || null;
  const hash = await hashPassword(req.body.password);
  const { rows } = await query('INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id', [email, name, hash]);
  if (!rows.length) return bad(res, 409, 'email_taken', 'There is already an account with that email. Sign in instead.');
  const wsName = String(req.body?.workspaceName ?? '').trim().slice(0, 80) || 'My workspace';
  const anon = identity(req).kind === 'anonymous' ? identity(req).workspaceId : null;

  if (!(anon && await claim(rows[0].id, anon, wsName))) await claim(rows[0].id, randomUUID(), wsName);
  await emailLink(rows[0].id, email, 'verify').catch(() => false);
  res.status(201).json({ token: await startSession(rows[0].id), ...(await profile(rows[0].id)) });
});

accountRouter.post('/auth/login', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (limited(req, res, email)) return;
  const u = (await query('SELECT id, password_hash FROM users WHERE email=$1', [email])).rows[0];
  if (!(await verifyPassword(String(req.body?.password ?? '').slice(0, 200), u?.password_hash))) return bad(res, 401, 'bad_login', 'That email and password do not match.');
  const anon = identity(req).kind === 'anonymous' ? identity(req).workspaceId : null;
  if (req.body?.keepCalls === true && anon) await claim(u.id, anon, 'From this browser');
  res.json({ token: await startSession(u.id), ...(await profile(u.id)) });
});

accountRouter.post('/auth/logout', async (req, res) => {
  const m = /^Bearer (ca_sess_\S+)$/.exec(req.header('authorization') ?? '');
  if (m) await query('DELETE FROM sessions WHERE token_hash=$1', [sha256(m[1])]);
  res.json({ ok: true });
});

const signedIn = async (req: Request, res: Response): Promise<string | null> => {
  const id = await sessionUser(req);
  if (!id) bad(res, 401, 'login_required', 'Sign in first.');
  return id;
};
accountRouter.get('/auth/me', async (req, res) => { const u = await signedIn(req, res); if (u) res.json(await profile(u)); });
// For audio and live updates, which cannot send the session.
accountRouter.get('/auth/ticket', requireAccount, async (req, res) => { res.json({ ticket: await makeTicket(res.locals.workspaceId, identity(req).userId!) }); });

accountRouter.post('/auth/password', async (req, res) => {
  const id = await signedIn(req, res);
  if (!id || limited(req, res, id)) return;
  const p = passwordProblem(req.body?.password);
  if (p) return bad(res, 400, 'weak_password', p);
  const u = (await query('SELECT password_hash FROM users WHERE id=$1', [id])).rows[0];
  if (!(await verifyPassword(String(req.body?.current ?? ''), u?.password_hash))) return bad(res, 401, 'bad_login', 'The current password is not right.');
  await query('UPDATE users SET password_hash=$2 WHERE id=$1', [id, await hashPassword(req.body.password)]);
  await query('DELETE FROM sessions WHERE user_id=$1', [id]); // signs out every other device
  res.json({ token: await startSession(id) });
});
accountRouter.post('/auth/forgot', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (limited(req, res, `forgot:${email}`)) return;
  if (!emailReady()) return bad(res, 503, 'email_not_set_up', 'Password reset by email is not set up on this server yet.');
  const u = (await query('SELECT id FROM users WHERE email=$1', [email])).rows[0];
  if (u) void emailLink(u.id, email, 'reset').catch(() => {}); // not awaited: the answer is the same, and as fast, either way
  res.json({ ok: true });
});
accountRouter.post('/auth/reset', async (req, res) => {
  if (limited(req, res)) return;
  const p = passwordProblem(req.body?.password);
  if (p) return bad(res, 400, 'weak_password', p);
  const id = await takeToken(req.body?.token, 'reset');
  if (!id) return bad(res, 400, 'bad_token', 'This link has expired or was already used. Ask for a new one.');
  await query('UPDATE users SET password_hash=$2, email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$1', [id, await hashPassword(req.body.password)]);
  await query('DELETE FROM sessions WHERE user_id=$1', [id]);
  res.json({ token: await startSession(id), ...(await profile(id)) });
});
accountRouter.post('/auth/verify', async (req, res) => {
  if (limited(req, res)) return;
  const id = await takeToken(req.body?.token, 'verify');
  if (!id) return bad(res, 400, 'bad_token', 'This link has expired or was already used.');
  await query('UPDATE users SET email_verified_at=now() WHERE id=$1', [id]);
  res.json({ ok: true });
});
accountRouter.post('/auth/verify/send', async (req, res) => {
  const id = await signedIn(req, res);
  if (!id || limited(req, res, `verify:${id}`)) return;
  if (!emailReady()) return bad(res, 503, 'email_not_set_up', 'Email is not set up on this server yet.');
  const u = (await query('SELECT email FROM users WHERE id=$1', [id])).rows[0];
  if (!(await emailLink(id, u.email, 'verify'))) return bad(res, 502, 'email_failed', 'The email could not be sent. Try again later.');
  res.json({ ok: true });
});

// Deletes the account, and every workspace that would be left with nobody in it.
accountRouter.delete('/auth/account', async (req, res) => {
  const id = await signedIn(req, res);
  if (!id || limited(req, res, id)) return;
  const u = (await query('SELECT password_hash FROM users WHERE id=$1', [id])).rows[0];
  if (!(await verifyPassword(String(req.body?.password ?? ''), u?.password_hash))) return bad(res, 401, 'bad_login', 'The password is not right.');
  const { rows } = await query(
    `SELECT w.id, w.name, (SELECT COUNT(*)::int FROM memberships x WHERE x.workspace_id=w.id AND x.user_id<>$1) AS others,
            (SELECT COUNT(*)::int FROM memberships x WHERE x.workspace_id=w.id AND x.user_id<>$1 AND x.role='owner') AS owners
     FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=$1`, [id]);
  const stuck = rows.find((w) => w.others > 0 && w.owners === 0);
  if (stuck) return bad(res, 409, 'last_owner', `You are the only owner of "${stuck.name}". Make someone else an owner first, or remove the other members.`);
  const mine = rows.filter((w) => w.others === 0);
  for (const w of mine) if (await busyCalls(w.id)) return bad(res, 409, 'busy', 'A call is still being checked. Try again in a few minutes.');
  for (const w of mine) await wipeWorkspace(w.id);
  await query('DELETE FROM users WHERE id=$1', [id]);
  res.json({ ok: true });
});
async function wipeWorkspace(ws: string) {
  await wipeWorkspaceData(ws);
  await query('DELETE FROM workspace_settings WHERE owner_id=$1', [ws]);
  await query('DELETE FROM workspaces WHERE id=$1', [ws]);
  disconnectWorkspace(ws);
}

// ---------- workspaces and team ----------
accountRouter.post('/workspaces', async (req, res) => {
  const id = await signedIn(req, res);
  if (!id) return;
  const name = String(req.body?.name ?? '').trim().slice(0, 80);
  if (!name) return bad(res, 400, 'bad_name', 'Give the workspace a name.');
  const n = (await query(`SELECT COUNT(*)::int AS n FROM memberships WHERE user_id=$1 AND role='owner'`, [id])).rows[0].n;
  if (n >= 10) return bad(res, 409, 'too_many', 'You can own up to 10 workspaces.');
  const ws = randomUUID();
  await claim(id, ws, name);
  res.status(201).json({ workspace: { id: ws, name, role: 'owner' } });
});
accountRouter.put('/workspace', requireAccount, requireOwner, async (req, res) => {
  const name = String(req.body?.name ?? '').trim().slice(0, 80);
  if (!name) return bad(res, 400, 'bad_name', 'Give the workspace a name.');
  await query('UPDATE workspaces SET name=$2 WHERE id=$1', [res.locals.workspaceId, name]);
  res.json({ ok: true });
});
accountRouter.get('/team', requireAccount, async (req, res) => {
  const ws = res.locals.workspaceId;
  const owner = identity(req).role === 'owner';
  const [m, i] = await Promise.all([
    query('SELECT u.id, u.email, u.name, m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=$1 ORDER BY m.created_at', [ws]),
    owner ? query('SELECT id, email, role, expires_at FROM invites WHERE workspace_id=$1 AND expires_at > now() ORDER BY created_at', [ws]) : { rows: [] },
  ]);
  res.json({ members: m.rows, invites: i.rows, you: identity(req).userId, role: identity(req).role });
});
accountRouter.post('/team/invites', requireAccount, requireOwner, async (req, res) => {
  const ws = res.locals.workspaceId;
  const email = cleanEmail(req.body?.email);
  const role = req.body?.role === 'owner' ? 'owner' : 'member';
  if (!EMAIL.test(email)) return bad(res, 400, 'bad_email', 'Enter a valid email address.');
  if ((await query('SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=$1 AND u.email=$2', [ws, email])).rows.length) return bad(res, 409, 'already_member', 'They are already in this workspace.');
  if ((await query('SELECT COUNT(*)::int AS n FROM invites WHERE workspace_id=$1 AND expires_at > now()', [ws])).rows[0].n >= 50) return bad(res, 429, 'too_many', 'There are already 50 open invitations.');
  if (tooMany(`invite:${ws}`, 20)) return bad(res, 429, 'too_many_tries', 'Too many invitations at once. Wait 15 minutes.');
  const token = newToken('');
  await query('DELETE FROM invites WHERE workspace_id=$1 AND email=$2', [ws, email]);
  await query(`INSERT INTO invites (workspace_id, email, role, token_hash, expires_at) VALUES ($1,$2,$3,$4, now() + interval '7 days')`, [ws, email, role, sha256(token)]);
  const link = `${APP_URL}/account#invite=${token}`;
  const name = (await query('SELECT name FROM workspaces WHERE id=$1', [ws])).rows[0].name;
  const emailed = await sendEmail([email], `Join "${name}" on CallAutopsy`, `You have been invited to the workspace "${name}". The link works for 7 days.`, { label: 'Accept invitation', url: link });
  res.status(201).json({ link, emailed });
});
accountRouter.delete('/team/invites/:id', requireAccount, requireOwner, async (req, res) => {
  await query('DELETE FROM invites WHERE id=$1 AND workspace_id=$2', [req.params.id, res.locals.workspaceId]);
  res.json({ ok: true });
});
accountRouter.post('/invites/look', async (req, res) => {
  if (limited(req, res)) return;
  const { rows } = await query('SELECT i.email, i.role, w.name AS workspace FROM invites i JOIN workspaces w ON w.id=i.workspace_id WHERE i.token_hash=$1 AND i.expires_at > now()', [sha256(String(req.body?.token ?? ''))]);
  if (!rows.length) return bad(res, 404, 'bad_token', 'This invitation has expired or was already used.');
  res.json(rows[0]);
});
accountRouter.post('/invites/accept', async (req, res) => {
  const id = await signedIn(req, res);
  if (!id) return;
  const { rows } = await query(
    `DELETE FROM invites i USING users u WHERE i.token_hash=$1 AND i.expires_at > now() AND u.id=$2 AND u.email=i.email RETURNING i.workspace_id, i.role`,
    [sha256(String(req.body?.token ?? '')), id]);
  if (!rows.length) return bad(res, 400, 'bad_token', 'This invitation has expired, or it was sent to a different email address.');
  await query('INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [rows[0].workspace_id, id, rows[0].role]);
  res.json({ workspaceId: rows[0].workspace_id, ...(await profile(id)) });
});

// Changing or removing a member. The rows are locked so two owners cannot remove each other at the same moment.
async function changeMember(ws: string, userId: string, role: 'owner' | 'member' | null): Promise<'ok' | 'last_owner' | 'not_found'> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query('SELECT user_id, role FROM memberships WHERE workspace_id=$1 FOR UPDATE', [ws]);
    const m = rows.find((r) => r.user_id === userId);
    const out = !m ? 'not_found' : m.role === 'owner' && role !== 'owner' && rows.filter((r) => r.role === 'owner').length < 2 ? 'last_owner' : 'ok';
    if (out === 'ok') {
      if (role) await c.query('UPDATE memberships SET role=$3 WHERE workspace_id=$1 AND user_id=$2', [ws, userId, role]);
      else await c.query('DELETE FROM memberships WHERE workspace_id=$1 AND user_id=$2', [ws, userId]);
    }
    await c.query('COMMIT');
    return out;
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
const answer = (res: Response, r: string) => (r === 'ok' ? res.json({ ok: true }) : r === 'last_owner' ? bad(res, 409, 'last_owner', 'A workspace needs at least one owner.') : bad(res, 404, 'not_found', 'They are not in this workspace.'));
accountRouter.put('/team/members/:id', requireAccount, requireOwner, async (req, res) => {
  answer(res, await changeMember(res.locals.workspaceId, String(req.params.id), req.body?.role === 'owner' ? 'owner' : 'member'));
});
accountRouter.delete('/team/members/:id', requireAccount, async (req, res) => {
  const me = identity(req);
  if (me.role !== 'owner' && me.userId !== req.params.id) return bad(res, 403, 'owner_only', 'Only a workspace owner can do this.');
  const r = await changeMember(res.locals.workspaceId, String(req.params.id), null);
  if (r === 'ok') disconnectWorkspace(res.locals.workspaceId);
  answer(res, r);
});

// ---------- API keys ----------
accountRouter.get('/api-keys', requireAccount, requireOwner, async (_req, res) => {
  const { rows } = await query('SELECT id, name, prefix, created_at, last_used_at FROM api_keys WHERE workspace_id=$1 ORDER BY created_at DESC', [res.locals.workspaceId]);
  res.json({ keys: rows });
});
accountRouter.post('/api-keys', requireAccount, requireOwner, async (req, res) => {
  const ws = res.locals.workspaceId;
  if ((await query('SELECT COUNT(*)::int AS n FROM api_keys WHERE workspace_id=$1', [ws])).rows[0].n >= 20) return bad(res, 409, 'too_many', 'You can have up to 20 keys. Delete one first.');
  const key = newToken('ca_live_');
  const name = String(req.body?.name ?? '').trim().slice(0, 60) || 'API key';
  await query('INSERT INTO api_keys (workspace_id, name, prefix, key_hash) VALUES ($1,$2,$3,$4)', [ws, name, key.slice(0, 14), sha256(key)]);
  res.status(201).json({ key }); // shown once; only its hash is stored
});
accountRouter.delete('/api-keys/:id', requireAccount, requireOwner, async (req, res) => {
  await query('DELETE FROM api_keys WHERE id=$1 AND workspace_id=$2', [req.params.id, res.locals.workspaceId]);
  res.json({ ok: true });
});

