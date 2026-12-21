// Accounts, teams, keys, bot calls, facts, deletion, expiry, imports and alerts against the real app, Postgres and Redis.
// No paid provider is called: the bot-call worker is not started, so queued calls simply stay queued.
process.env.DATABASE_URL ??= 'postgres://ca:ca@127.0.0.1:5432/callautopsy';
process.env.REDIS_URL ??= 'redis://127.0.0.1:6379';
process.env.OPENAI_API_KEY ??= 'test-key-not-used';
process.env.MAX_ANALYSES_PER_IP_PER_HOUR = '1000';
process.env.STORAGE_DRIVER = 'db';
process.env.PUBLIC_API_URL = 'https://api.test.example';
delete process.env.RESEND_API_KEY;

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import WebSocket from 'ws';

const { createServer } = await import('../../src/server.js');
const { attachWebSocket, broadcast } = await import('../../src/websocket/broadcaster.js');
const { query, pool } = await import('../../src/db/client.js');
const { migrate } = await import('../../src/db/migrate.js');
const { botQueue } = await import('../../src/botcheck/run.js');
const { expireOldCalls } = await import('../../src/data/deletion.js');
const { saveInputAudio, currentDriver } = await import('../../src/storage/audioStore.js');
const { weeklyText } = await import('../../src/alerts/notify.js');

let base = ''; let server: http.Server;
const run = randomUUID().slice(0, 8);
const PASS = 'a-long-test-password';
interface O { ws?: string; token?: string; body?: unknown; form?: FormData; headers?: Record<string, string>; raw?: string }
const api = async (method: string, url: string, o: O = {}) => {
  const r = await fetch(base + url, {
    method, body: o.form ?? o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)),
    headers: { ...(o.form || o.raw ? {} : { 'content-type': 'application/json' }), ...(o.ws ? { 'x-workspace-id': o.ws } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers },
  });
  const buf = Buffer.from(await r.arrayBuffer());
  let json: any = null; try { json = JSON.parse(buf.toString()); } catch { /* binary */ }
  return { status: r.status, json, buf, headers: r.headers };
};
const signup = async (name: string, ws?: string) => {
  const r = await api('POST', '/auth/signup', { ws, body: { email: `${name}-${run}@Example.com`, password: PASS } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { token: r.json.token as string, ws: r.json.workspaces[0].id as string, id: r.json.user.id as string, email: r.json.user.email as string };
};
const REPORT = { version: 1, verdict: 'problem', category: 'misheard', issues: [{ type: 'misheard', at: 1, turn: 0, what: 'x', quote: 'y', severity: 'serious' }], turns: [], stats: { duration_s: 10 }, checks: {} };
const insert = async (ws: string, o: { days?: number; status?: string; kind?: string; auto?: boolean | null } = {}) => {
  const id = randomUUID();
  await query(`INSERT INTO calls (id, owner_id, kind, status, started_at, ended_at, input_source, predicted_category, bot_report, auto_expires, title, updated_at)
               VALUES ($1,$2,$3,$4, now() - make_interval(days => $5), now(), 'upload', 'misheard', $6, $7, 'Test call', now())`,
  [id, ws, o.kind ?? 'bot_call', o.status ?? 'failed', o.days ?? 0, JSON.stringify(REPORT), o.auto === undefined ? true : o.auto]);
  return id;
};
const wav = () => { const b = Buffer.alloc(2044, 1); b.write('RIFF', 0); b.write('WAVEfmt ', 8); return b; };
const uploadForm = (name = 'call.wav') => { const f = new FormData(); f.append('audio', new Blob([wav()], { type: 'audio/wav' }), name); f.append('title', 'My call'); return f; };

before(async () => {
  assert.match(process.env.DATABASE_URL!, /127\.0\.0\.1|localhost/, 'these tests write data and must only run against a local database');
  await migrate(); await migrate(); // running twice must be harmless: it happens on every boot
  server = http.createServer(createServer()); attachWebSocket(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
after(async () => {
  await botQueue.obliterate({ force: true }).catch(() => {});
  await query('DELETE FROM calls WHERE owner_id IN (SELECT m.workspace_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.email LIKE $1)', [`%-${run}@example.com`]);
  await query('DELETE FROM workspaces WHERE id IN (SELECT m.workspace_id FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.email LIKE $1)', [`%-${run}@example.com`]);
  await query('DELETE FROM users WHERE email LIKE $1', [`%-${run}@example.com`]);
  await new Promise<void>((r) => server.close(() => r())); await pool.end();
});

test('signing up keeps the browser\'s calls and locks the workspace to the account', async () => {
  const anon = randomUUID(); const call = await insert(anon);
  await saveInputAudio(call, wav(), 'wav');
  assert.equal((await api('GET', `/bot-calls/${call}`, { ws: anon })).status, 200);
  const a = await signup('claim', anon);
  assert.equal(a.ws, anon);
  assert.equal(a.email, `claim-${run}@example.com`);
  assert.equal((await api('GET', `/bot-calls/${call}`, a)).status, 200);
  for (const [m, u] of [['GET', `/bot-calls/${call}`], ['GET', '/calls'], ['GET', '/settings'], ['DELETE', `/calls/${call}`], ['DELETE', '/data']]) assert.equal((await api(m, u, { ws: anon, body: m === 'GET' ? undefined : { confirm: 'DELETE' } })).status, 401, `${m} ${u}`);
  assert.equal((await api('GET', `/calls/${call}/audio/input?ws=${anon}`)).status, 401);
  assert.equal((await api('GET', `/bot-calls/${call}`, { ...(await signup('stranger')), ws: anon })).status, 403);
  // signing in again must work even though the browser still sends the locked id
  assert.equal((await api('POST', '/auth/login', { ws: anon, body: { email: a.email, password: PASS } })).status, 200);
});

test('tickets open audio for members only, and nothing else', async () => {
  const a = await signup('ticket'); const call = await insert(a.ws); await saveInputAudio(call, wav(), 'wav');
  const { ticket } = (await api('GET', '/auth/ticket', a)).json;
  const ok = await api('GET', `/calls/${call}/audio/input?ticket=${ticket}`);
  assert.equal(ok.status, 200); assert.deepEqual(ok.buf, wav());
  const part = await api('GET', `/calls/${call}/audio/input?ticket=${ticket}`, { headers: { range: 'bytes=10-19' } });
  assert.equal(part.status, 206); assert.equal(part.buf.length, 10); assert.equal(part.headers.get('content-range'), 'bytes 10-19/2044');
  assert.equal((await api('GET', `/calls/${call}/audio/input?ticket=${ticket}x`)).status, 401);
  assert.equal((await api('GET', `/bot-calls?ticket=${ticket}`)).status, 400);
  await query('DELETE FROM memberships WHERE user_id=$1', [a.id]);
  assert.equal((await api('GET', `/calls/${call}/audio/input?ticket=${ticket}`)).status, 401);
  await query(`INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [a.ws, a.id]);
});

test('live updates of a claimed workspace need a ticket', async () => {
  const a = await signup('socket'); const { ticket } = (await api('GET', '/auth/ticket', a)).json;
  const open = async (q: string) => { const s = new WebSocket(`${base.replace('http', 'ws')}/ws?${q}`); const got: any[] = []; s.on('message', (m) => got.push(JSON.parse(String(m)))); await new Promise((r) => s.on('open', r)); return { s, got }; };
  const [good, bad] = await Promise.all([open(`ticket=${ticket}`), open(`ws=${a.ws}`)]);
  await new Promise((r) => setTimeout(r, 200));
  broadcast({ type: 'bot.finished' }, a.ws);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(good.got.some((m) => m.type === 'bot.finished')); assert.ok(!bad.got.some((m) => m.type === 'bot.finished'));
  good.s.close(); bad.s.close();
});

test('passwords: weak ones, wrong ones, changes, sign-out and guessing', async () => {
  assert.equal((await api('POST', '/auth/signup', { body: { email: `x-${run}@example.com`, password: 'short' } })).status, 400);
  const a = await signup('pw');
  assert.equal((await api('POST', '/auth/signup', { body: { email: a.email.toUpperCase(), password: PASS } })).status, 409);
  assert.equal((await api('POST', '/auth/password', { ...a, body: { current: 'nope', password: 'another-long-one' } })).status, 401);
  const n = await api('POST', '/auth/password', { ...a, body: { current: PASS, password: 'another-long-one' } });
  assert.equal(n.status, 200);
  assert.equal((await api('GET', '/auth/me', a)).status, 401, 'old sessions end');
  await api('POST', '/auth/logout', { token: n.json.token });
  assert.equal((await api('GET', '/auth/me', { token: n.json.token })).status, 401);
  const codes = []; for (let i = 0; i < 9; i += 1) codes.push((await api('POST', '/auth/login', { body: { email: a.email, password: 'wrong-password' } })).status);
  assert.equal(codes[0], 401); assert.equal(codes[8], 429);
  assert.equal((await api('POST', '/auth/forgot', { body: { email: a.email } })).status, 503, 'says so when email is not set up');
  const stored = (await query('SELECT password_hash FROM users WHERE id=$1', [a.id])).rows[0].password_hash;
  assert.ok(stored.startsWith('scrypt$') && !stored.includes('another'));
});

test('teams: invitations, roles, last owner', async () => {
  const o = await signup('owner'); const m = await signup('mate');
  const inv = await api('POST', '/team/invites', { ...o, body: { email: m.email } });
  assert.equal(inv.status, 201); assert.equal(inv.json.emailed, false);
  const token = inv.json.link.split('#invite=')[1];
  assert.equal((await api('POST', '/invites/accept', { token: o.token, body: { token } })).status, 400, 'someone else cannot use it');
  assert.equal((await api('POST', '/invites/accept', { token: m.token, body: { token } })).status, 200);
  assert.equal((await api('POST', '/invites/accept', { token: m.token, body: { token } })).status, 400, 'works once');
  const mate = { token: m.token, ws: o.ws };
  assert.equal((await api('GET', '/bot-calls', mate)).status, 200);
  for (const [k, u] of [['POST', '/api-keys'], ['GET', '/api-keys'], ['POST', '/team/invites'], ['PUT', `/team/members/${m.id}`], ['DELETE', `/team/members/${o.id}`], ['DELETE', '/data'], ['PUT', '/settings/retention'], ['PUT', '/settings/alerts'], ['GET', '/integrations'], ['PUT', '/workspace']]) assert.equal((await api(k, u, { ...mate, body: k === 'GET' ? undefined : { role: 'owner', confirm: 'DELETE', days: 7, email: 'a@b.co', name: 'x' } })).status, 403, `${k} ${u}`);
  assert.equal((await api('DELETE', `/team/members/${o.id}`, o)).status, 409);
  assert.equal((await api('DELETE', '/auth/account', { ...o, body: { password: PASS } })).status, 409);
  assert.equal((await api('DELETE', `/team/members/${m.id}`, mate)).status, 200, 'anyone can leave');
  assert.equal((await api('GET', '/bot-calls', mate)).status, 403);
});

test('API keys: shown once, /v1 only, one workspace only', async () => {
  const a = await signup('keys'); const b = await signup('keys2'); const other = await insert(b.ws);
  const { key } = (await api('POST', '/api-keys', { ...a, body: { name: 'server' } })).json;
  const list = (await api('GET', '/api-keys', a)).json.keys;
  assert.ok(!JSON.stringify(list).includes(key));
  const sent = await api('POST', '/v1/calls', { token: key, form: uploadForm(), headers: { 'idempotency-key': 'one' } });
  assert.equal(sent.status, 202, JSON.stringify(sent.json));
  const again = await api('POST', '/v1/calls', { token: key, form: uploadForm(), headers: { 'idempotency-key': 'one' } });
  assert.deepEqual(again.json, { callId: sent.json.callId, duplicate: true });
  assert.equal((await api('GET', `/v1/calls/${sent.json.callId}`, { token: key })).json.call.status, 'queued');
  assert.equal((await api('GET', `/v1/calls/${other}`, { token: key, ws: b.ws })).status, 404, 'the header cannot redirect a key');
  for (const u of ['/api-keys', '/team', '/bot-calls', '/settings']) assert.equal((await api('GET', u, { token: key })).status, 403, u);
  assert.equal((await api('POST', '/v1/calls', { token: key, body: { recordingUrl: 'http://x.example/a.wav' } })).status, 400);
  await api('DELETE', `/api-keys/${list[0].id}`, a);
  assert.equal((await api('GET', '/v1/calls', { token: key })).status, 401);
});

test('bot calls: validation, privacy, and simulator lists stay separate', async () => {
  const ws = randomUUID(); const other = randomUUID();
  assert.equal((await api('POST', '/bot-calls', { ws, form: uploadForm('notes.txt') })).status, 202, 'the audio type is enough');
  assert.equal((await api('POST', '/bot-calls', { ws: other, body: {} })).status, 400);
  assert.equal((await api('POST', '/bot-calls', { ws: other, body: { recordingUrl: 'https://example.com/a.wav' } })).status, 401);
  const call = await insert(ws);
  assert.equal((await api('GET', `/bot-calls/${call}`, { ws: other })).status, 404);
  assert.equal((await api('POST', `/bot-calls/${call}/recheck`, { ws: other })).status, 404);
  assert.equal((await api('DELETE', `/calls/${call}`, { ws: other })).status, 404);
  const l = (await api('GET', '/bot-calls', { ws })).json;
  assert.equal(l.calls.length, 2); assert.equal(l.bad, 1); assert.equal(l.checked, 1);
  assert.equal((await api('GET', '/calls', { ws })).json.calls.length, 0);
  assert.equal((await api('GET', '/me/summary', { ws })).json.total_calls, 0);
  assert.equal((await api('GET', '/bot-examples')).json.examples.length, 10);
  const jobs = JSON.stringify((await botQueue.getJobs(['waiting', 'delayed'])).map((j) => j.data));
  assert.ok(!jobs.includes('audio'), 'recordings never go through the queue');
  await query('DELETE FROM calls WHERE owner_id=$1', [ws]);
});

test('company facts: private, editable, limited', async () => {
  const ws = randomUUID();
  const f = await api('POST', '/facts', { ws, body: { title: 'Returns', content: '30 days' } });
  assert.equal(f.status, 201);
  assert.equal((await api('POST', '/facts', { ws, body: { title: 'Big', content: 'x'.repeat(30_000) } })).status, 413);
  assert.equal((await api('PUT', `/facts/${f.json.fact.id}`, { ws: randomUUID(), body: { title: 'a', content: 'b' } })).status, 404);
  assert.equal((await api('PUT', `/facts/${f.json.fact.id}`, { ws, body: { title: 'Returns', content: 'x'.repeat(29_000) } })).status, 200);
  assert.equal((await api('GET', '/facts', { ws: randomUUID() })).json.facts.length, 0);
  await api('DELETE', `/facts/${f.json.fact.id}`, { ws });
  assert.equal((await api('GET', '/facts', { ws })).json.facts.length, 0);
});

test('deleting one call, or everything, removes the recording too', async () => {
  assert.equal(currentDriver(), 'db');
  const a = await signup('wipe'); const b = await signup('keepme');
  const [x, y, z] = [await insert(a.ws), await insert(a.ws, { kind: 'pipeline' }), await insert(b.ws)];
  for (const id of [x, y, z]) await saveInputAudio(id, wav(), 'wav');
  await query(`INSERT INTO autopsy_reports (call_id, report_text) VALUES ($1,'r')`, [y]);
  assert.equal((await api('DELETE', `/calls/${x}`, a)).status, 200);
  assert.equal((await query('SELECT 1 FROM audio_blobs WHERE call_id=$1', [x])).rows.length, 0);
  await api('POST', '/facts', { ...a, body: { title: 't', content: 'c' } });
  assert.equal((await api('DELETE', '/data', { ...a, body: {} })).status, 400);
  const busy = await insert(a.ws, { status: 'in_progress' });
  assert.equal((await api('DELETE', '/data', { ...a, body: { confirm: 'DELETE' } })).status, 409);
  await query(`UPDATE calls SET status='failed' WHERE id=$1`, [busy]);
  assert.equal((await api('DELETE', '/data', { ...a, body: { confirm: 'DELETE' } })).status, 200);
  assert.equal((await query('SELECT (SELECT COUNT(*) FROM calls WHERE owner_id=$1)::int + (SELECT COUNT(*) FROM company_facts WHERE owner_id=$1)::int AS n', [a.ws])).rows[0].n, 0);
  assert.equal((await query('SELECT COUNT(*)::int AS n FROM audio_blobs WHERE call_id = ANY($1)', [[x, y, z]])).rows[0].n, 1, 'another workspace is untouched');
  assert.equal((await api('DELETE', '/auth/account', { ...a, body: { password: 'wrong' } })).status, 401);
  assert.equal((await api('DELETE', '/auth/account', { ...a, body: { password: PASS } })).status, 200);
  assert.equal((await query('SELECT 1 FROM workspaces WHERE id=$1', [a.ws])).rows.length, 0);
  assert.equal((await api('GET', '/auth/me', a)).status, 401);
});

test('expiry: only what the workspace chose, and never calls from before the feature', async () => {
  const a = await signup('expire');
  const [old, legacy, recent] = [await insert(a.ws, { days: 100 }), await insert(a.ws, { days: 100, auto: null }), await insert(a.ws, { days: 10 })];
  const left = async () => (await query('SELECT id FROM calls WHERE owner_id=$1', [a.ws])).rows.map((r) => r.id);
  await expireOldCalls();
  assert.deepEqual(new Set(await left()), new Set([legacy, recent])); assert.ok(old);
  await api('PUT', '/settings/retention', { ...a, body: { days: 0 } }); await insert(a.ws, { days: 400 }); await expireOldCalls();
  assert.equal((await left()).length, 3);
  assert.equal((await api('PUT', '/settings/retention', { ...a, body: { days: 5 } })).status, 400);
  await api('PUT', '/settings/retention', { ...a, body: { days: 7 } }); await expireOldCalls();
  assert.equal((await left()).length, 0);
});

test('Twilio, Vapi and Retell webhooks: signatures, duplicates, hidden credentials', async () => {
  const a = await signup('hooks');
  const sid = `AC${'1'.repeat(32)}`; const tok = '2'.repeat(32);
  assert.equal((await api('PUT', '/integrations/twilio', { ...a, body: { accountSid: 'nope', authToken: tok } })).status, 400);
  await api('PUT', '/integrations/twilio', { ...a, body: { accountSid: sid, authToken: tok } });
  await api('PUT', '/integrations/retell', { ...a, body: { apiKey: 'retell-key-123' } });
  await api('PUT', '/integrations/vapi', { ...a, body: { apiKey: 'vapi-private-key-1234567890' } });
  const list = (await api('GET', '/integrations', a)).json.integrations;
  assert.ok(!JSON.stringify(list).includes(tok));
  assert.ok(!(await query('SELECT credentials FROM integrations WHERE workspace_id=$1 AND provider=$2', [a.ws, 'twilio'])).rows[0].credentials.includes(tok));
  const url = (p: string) => list.find((i: any) => i.provider === p).webhook_url as string;
  const path = (p: string) => url(p).replace('https://api.test.example', '');

  const form: Record<string, string> = { AccountSid: sid, CallSid: 'CA123456', RecordingSid: `RE${'3'.repeat(32)}`, RecordingStatus: 'completed' };
  const sig = createHmac('sha1', tok).update(url('twilio') + Object.keys(form).sort().map((k) => k + form[k]).join('')).digest('base64');
  const tw = (s: string) => api('POST', path('twilio'), { raw: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': s } });
  assert.equal((await tw('bad')).status, 401); assert.equal((await tw(sig)).status, 200); assert.equal((await tw(sig)).status, 200);

  const body = JSON.stringify({ event: 'call_ended', call: { call_id: 'call_abcdef', recording_url: 'https://example.com/r.wav' } }); const t = Date.now();
  const rt = (d: string) => api('POST', path('retell'), { raw: body, headers: { 'content-type': 'application/json', 'x-retell-signature': `v=${t},d=${d}` } });
  assert.equal((await rt('00')).status, 401); assert.equal((await rt(createHmac('sha256', 'retell-key-123').update(body + t).digest('hex'))).status, 200);
  assert.equal((await api('POST', path('vapi'), { body: { message: { type: 'end-of-call-report', call: { id: 'vapi-call-1' } } } })).status, 200);
  assert.equal((await api('POST', '/hooks/vapi/wrong-token', { body: {} })).status, 404);

  const { rows } = await query('SELECT input_source FROM calls WHERE owner_id=$1 ORDER BY 1', [a.ws]);
  assert.deepEqual(rows.map((r) => r.input_source), ['retell', 'twilio', 'vapi']);
  assert.equal((await api('GET', '/integrations', a)).json.integrations.find((i: any) => i.provider === 'twilio').imported_count, 1);
});

test('alert settings and the weekly summary text', async () => {
  const a = await signup('alerts');
  assert.equal((await api('PUT', '/settings/alerts', { ws: randomUUID(), body: {} })).status, 401);
  assert.equal((await api('PUT', '/settings/alerts', { ...a, body: { slackWebhook: 'https://evil.example/x' } })).status, 400);
  const s = await api('PUT', '/settings/alerts', { ...a, body: { slackWebhook: 'https://hooks.slack.com/services/T/B/secretpart', weeklySummary: true } });
  assert.deepEqual([s.json.slack_connected, s.json.alert_slack, s.json.weekly_summary, s.json.email_ready], [true, true, true, false]);
  assert.ok(!JSON.stringify(s.json).includes('secretpart'));
  assert.equal(await weeklyText(a.ws), null);
  await insert(a.ws); await insert(a.ws, { status: 'completed' }); await insert(a.ws, { days: 9 });
  const w = (await weeklyText(a.ws))!;
  assert.match(w.subject, /50% bad calls/); assert.match(w.text, /2 calls checked, 1 with/); assert.match(w.text, /week before: 100%/); assert.match(w.text, /Misheard the caller \(1\)/);
});
