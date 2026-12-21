import express, { Router, type Request, type Response } from 'express';
import { decrypt, encrypt, newToken } from '../auth/secrets.js';
import { requireAccount, requireOwner } from '../auth/workspace.js';
import { safeEqual } from '../auth/secrets.js';
import { createBotCall, Refused } from '../botcheck/create.js';
import { API_URL } from '../config.js';
import { query } from '../db/client.js';
import { CREDENTIALS, PROVIDERS, readEvent, twilioSignature, verifyRetell, type Provider } from '../imports/providers.js';

export const importsRouter = Router();
const isProvider = (v: string): v is Provider => (PROVIDERS as string[]).includes(v);
const bad = (res: Response, status: number, error: string, message: string) => res.status(status).json({ error, message });

importsRouter.get('/integrations', requireAccount, requireOwner, async (_req, res) => {
  const { rows } = await query('SELECT provider, hook_token, created_at, last_event_at, last_error, imported_count FROM integrations WHERE workspace_id=$1', [res.locals.workspaceId]);
  res.json({ integrations: rows.map(({ hook_token, ...r }) => ({ ...r, webhook_url: `${API_URL}/hooks/${r.provider}/${hook_token}` })) });
});
importsRouter.put('/integrations/:provider', requireAccount, requireOwner, async (req, res) => {
  const p = String(req.params.provider);
  if (!isProvider(p)) return bad(res, 404, 'not_found', 'Unknown provider.');
  const creds: Record<string, string> = {};
  for (const f of CREDENTIALS[p]) {
    const v = String(req.body?.[f.key] ?? '').trim();
    if (!f.pattern.test(v)) return bad(res, 400, 'bad_credentials', `That does not look like a valid ${f.label}.`);
    creds[f.key] = v;
  }
  // Reconnecting keeps the webhook address, so nothing has to change on the provider's side.
  await query(
    `INSERT INTO integrations (workspace_id, provider, hook_token, credentials) VALUES ($1,$2,$3,$4)
     ON CONFLICT (workspace_id, provider) DO UPDATE SET credentials=$4, last_error=NULL`,
    [res.locals.workspaceId, p, newToken(''), await encrypt(JSON.stringify(creds))]);
  res.json({ ok: true });
});
importsRouter.delete('/integrations/:provider', requireAccount, requireOwner, async (req, res) => {
  await query('DELETE FROM integrations WHERE workspace_id=$1 AND provider=$2', [res.locals.workspaceId, req.params.provider]);
  res.json({ ok: true });
});

// Called by the provider when a call ends. Answers right away; downloading and checking happen in the background.
export async function receiveHook(req: Request, res: Response) {
  const provider = String(req.params.provider);
  const token = String(req.params.token);
  const it = isProvider(provider) ? (await query('SELECT id, workspace_id, credentials FROM integrations WHERE provider=$1 AND hook_token=$2', [provider, token])).rows[0] : null;
  if (!it) return res.status(404).json({ error: 'not_found' });
  const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const creds = JSON.parse(await decrypt(it.credentials));
  let body: any;
  try { body = provider === 'twilio' ? Object.fromEntries(new URLSearchParams(raw.toString('utf8'))) : JSON.parse(raw.toString('utf8')); } catch { return res.status(400).json({ error: 'bad_body' }); }

  const signed = provider === 'twilio' ? safeEqual(twilioSignature(creds.authToken, `${API_URL}${req.originalUrl}`, body), req.header('x-twilio-signature') ?? '')
    : provider === 'retell' ? verifyRetell(creds.apiKey, raw, req.header('x-retell-signature') ?? '')
    : true; // Vapi does not sign; the address itself is the secret, and the recording is fetched from Vapi with the customer's key
  if (!signed) {
    await query('UPDATE integrations SET last_error=$2 WHERE id=$1', [it.id, 'A message arrived with a wrong signature. Check that the saved key belongs to the same account.']);
    return res.status(401).json({ error: 'bad_signature' });
  }
  const event = readEvent(provider as Provider, body, creds.accountSid);
  if (!event) return res.json({ ok: true, ignored: true });
  try {
    const r = await createBotCall({
      ws: it.workspace_id, title: event.title, via: provider, key: `${provider}:${event.externalId}`,
      options: { language: 'en', botSpeaker: 'auto' }, source: { provider: provider as Provider, url: event.url, externalId: event.externalId },
    });
    if (!r.duplicate) await query('UPDATE integrations SET last_event_at=now(), last_error=NULL, imported_count=imported_count+1 WHERE id=$1', [it.id]);
    res.json({ ok: true });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    await query('UPDATE integrations SET last_event_at=now(), last_error=$2 WHERE id=$1', [it.id, e.message]);
    res.json({ ok: true, skipped: e.code }); // a failure status would only make the provider send it again
  }
}
export const hookBody = express.raw({ type: () => true, limit: '2mb' });
