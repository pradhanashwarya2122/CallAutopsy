import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { query } from '../db/client.js';

// Signs links and encrypts stored credentials. APP_SECRET is best (a database leak alone then reveals nothing); without it one is
// generated once and kept in the database, so the app works with no setup and survives restarts.
let cached: Buffer | null = null;
export async function appSecret(): Promise<Buffer> {
  if (cached) return cached;
  let raw = process.env.APP_SECRET;
  if (!raw) {
    await query(`INSERT INTO app_secrets (name, value) VALUES ('app', $1) ON CONFLICT (name) DO NOTHING`, [randomBytes(32).toString('hex')]);
    raw = (await query(`SELECT value FROM app_secrets WHERE name='app'`)).rows[0].value as string;
  }
  return (cached = createHash('sha256').update(raw).digest());
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function encrypt(plain: string): Promise<string> {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', await appSecret(), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}

export async function decrypt(sealed: string): Promise<string> {
  const raw = Buffer.from(sealed, 'base64');
  const d = createDecipheriv('aes-256-gcm', await appSecret(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

const N = 32768;
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, no) => {
  scrypt(password.normalize('NFKC'), salt, 32, { N, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k)));
});
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}
const DUMMY = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
// With no stored hash the same work is still done, so response time does not reveal which emails have accounts.
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, salt, key] = (stored ?? DUMMY).split('$');
  const got = await derive(password, Buffer.from(salt, 'base64'));
  return timingSafeEqual(got, Buffer.from(key, 'base64')) && !!stored;
}

// <audio src>, PDF links and WebSockets cannot send headers, so they carry a short-lived signed ticket instead of the session.
export async function makeTicket(workspaceId: string, userId: string, ttlMs = 6 * 3_600_000): Promise<string> {
  const body = `${workspaceId}.${userId}.${Date.now() + ttlMs}`;
  return `${body}.${createHmac('sha256', await appSecret()).update(body).digest('base64url')}`;
}
export async function readTicket(ticket: string): Promise<{ workspaceId: string; userId: string } | null> {
  const p = ticket.split('.');
  if (p.length !== 4) return null;
  const expect = createHmac('sha256', await appSecret()).update(p.slice(0, 3).join('.')).digest('base64url');
  if (!safeEqual(expect, p[3]) || !(Number(p[2]) > Date.now())) return null;
  return { workspaceId: p[0], userId: p[1] };
}
