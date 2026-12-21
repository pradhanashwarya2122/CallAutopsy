import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { identity, requireWorkspace } from '../auth/workspace.js';
import { ipAllows } from '../abuse.js';
import { createBotCall, Refused } from '../botcheck/create.js';
import { EXAMPLES, findExample } from '../botcheck/examples.js';
import type { BotSpeaker } from '../botcheck/report.js';
import { recheck } from '../botcheck/report.js';
import { factsFor, saveReport, type BotOptions } from '../botcheck/run.js';
import { addSessionSpend, budgetGuard } from '../cost/budget.js';
import { query } from '../db/client.js';
import { dailyLimit, dailyUsage, MAX_BOT_CALL_BYTES } from '../limits.js';
import { redactPII } from '../redaction/piiRedactor.js';
import { audioExt, rateLimited } from './calls.js';

export const botCallsRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BOT_CALL_BYTES, files: 1 } });
const SPEAKERS = new Set<BotSpeaker>(['auto', 'first', 'second', 'left', 'right']);
const bad = (res: Response, error: string, message: string, status = 400) => res.status(status).json({ error, message });

const LIST = `id, title, status, started_at, ended_at, input_source, error_message, predicted_category AS category,
  bot_report->>'verdict' AS verdict, bot_report->>'summary' AS summary, bot_report->'stats'->'duration_s' AS duration_s,
  jsonb_array_length(COALESCE(bot_report->'issues','[]'::jsonb)) AS issue_count`;

botCallsRouter.get('/bot-examples', (_req, res) => res.json({ examples: EXAMPLES.map(({ id, title, about, group }) => ({ id, title, about, group })) }));

// /bot-calls is what the website uses; /v1/calls is the same thing for API keys.
botCallsRouter.post(['/bot-calls', '/v1/calls'], requireWorkspace, upload.single('audio'), async (req, res) => {
  const ws: string = res.locals.workspaceId;
  const who = identity(req);
  const b = req.body ?? {};
  const options: BotOptions = { language: b.language === 'multi' ? 'multi' : 'en', botSpeaker: SPEAKERS.has(b.botSpeaker) ? b.botSpeaker : 'auto' };
  const example = findExample(b.exampleId);
  const link = typeof b.recordingUrl === 'string' ? b.recordingUrl.trim() : '';
  let audio: { buf: Buffer; ext: string } | undefined;

  if (req.file) {
    const ext = audioExt(req.file.originalname, req.file.mimetype);
    if (!ext) return bad(res, 'unsupported_audio', 'Upload an audio file: wav, mp3, m4a, ogg, webm or flac.', 415);
    if (!req.file.size) return bad(res, 'empty_audio', 'That recording is empty.');
    audio = { buf: req.file.buffer, ext };
  } else if (link) {
    if (who.kind !== 'key' && who.kind !== 'session') return bad(res, 'account_required', 'Create a free account to check calls from a link.', 401);
    if (!/^https:\/\//i.test(link) || link.length > 2000) return bad(res, 'bad_link', 'The recording link must start with https://');
  } else if (!example) return bad(res, 'no_audio', 'Send an audio file (field "audio") or a "recordingUrl".');

  // Browsers are limited per network; API keys belong to an account and have the daily limit.
  if (who.kind !== 'key') {
    if (rateLimited(`bot:${ws}`, 3000)) return bad(res, 'rate_limited', 'One moment, then try again.', 429);
    if (!ipAllows(req, res, 1)) return;
  }
  const key = req.header('idempotency-key') || b.externalId;
  const title = redactPII(String(b.title || example?.title || req.file?.originalname?.replace(/\.[^.]+$/, '') || 'Call from a link').trim());
  try {
    const r = await createBotCall({ ws, title, options, via: example ? 'sample' : who.kind === 'key' ? 'api' : link ? 'link' : 'upload', key: key ? `api:${String(key).slice(0, 200)}` : null, audio, source: link ? { url: link } : undefined, exampleId: example?.id });
    res.status(r.duplicate ? 200 : 202).json(r);
  } catch (e) {
    if (e instanceof Refused) return bad(res, e.code, e.message, e.status);
    throw e;
  }
});

botCallsRouter.get(['/bot-calls', '/v1/calls'], requireWorkspace, async (req, res) => {
  const ws: string = res.locals.workspaceId;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const before = typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before)) ? req.query.before : null;
  const [{ rows }, { rows: [s] }, used, max] = await Promise.all([
    query(`SELECT ${LIST} FROM calls WHERE owner_id=$1 AND kind='bot_call' AND ($2::timestamptz IS NULL OR started_at < $2) ORDER BY started_at DESC LIMIT ${limit}`, [ws, before]),
    query(`SELECT COUNT(*) FILTER (WHERE status IN ('completed','failed'))::int AS checked, COUNT(*) FILTER (WHERE status='failed')::int AS bad FROM calls WHERE owner_id=$1 AND kind='bot_call'`, [ws]),
    dailyUsage(ws), dailyLimit(ws),
  ]);
  res.json({ calls: rows, checked: s.checked, bad: s.bad, daily_used: used, daily_limit: max, max_upload_bytes: MAX_BOT_CALL_BYTES });
});

const findCall = async (req: Request, ws: string) => (await query(
  `SELECT id, title, status, started_at, ended_at, input_source, sample_id, error_message, predicted_category AS category, total_cost_usd::float AS cost_usd, bot_report AS report, bot_options AS options
   FROM calls WHERE id=$1 AND owner_id=$2 AND kind='bot_call'`, [req.params.id, ws])).rows[0];

botCallsRouter.get(['/bot-calls/:id', '/v1/calls/:id'], requireWorkspace, async (req, res) => {
  const call = await findCall(req, res.locals.workspaceId);
  if (!call) return bad(res, 'not_found', 'That call does not exist.', 404);
  res.json({ call });
});

// Runs the checks again without transcribing again: new company facts, or the bot and the caller were mixed up.
botCallsRouter.post('/bot-calls/:id/recheck', requireWorkspace, async (req, res) => {
  const ws: string = res.locals.workspaceId;
  const call = await findCall(req, ws);
  if (!call) return bad(res, 'not_found', 'That call does not exist.', 404);
  if (!call.report) return bad(res, 'not_ready', 'This call has not been checked yet.', 409);
  if (!(await budgetGuard()).ok) return bad(res, 'budget_cap', 'The service has reached its spending limit for now. Try again later.', 402);
  if (rateLimited(`recheck:${ws}`, 5000)) return bad(res, 'rate_limited', 'Give it a few seconds, then try again.', 429);
  if (!ipAllows(req, res, 1)) return;
  let botSpeaker: BotSpeaker = SPEAKERS.has(req.body?.botSpeaker) ? req.body.botSpeaker : call.options?.botSpeaker ?? 'auto';
  if (req.body?.swap === true) {
    const order = [...new Set((call.report.turns as { voice: number }[]).map((t) => t.voice))];
    const other = order.find((v) => v !== call.report.bot_voice);
    botSpeaker = call.report.checks.speakers === 'channels' ? (other === 0 ? 'left' : 'right') : other === order[0] ? 'first' : 'second';
  }
  const example = findExample(call.sample_id);
  const { report, llmCostUsd } = await recheck(call.report, example ? example.facts ?? [] : await factsFor(ws), botSpeaker);
  if (report.checks.ai === 'failed') return bad(res, 'check_failed', 'The check could not run just now. The previous report was kept.', 502);
  addSessionSpend(llmCostUsd);
  await saveReport(call.id, ws, report, llmCostUsd, { language: call.options?.language ?? 'en', botSpeaker });
  res.json({ call: await findCall(req, ws) });
});

// ---------- company facts ----------
const MAX_DOCS = 20;
const MAX_CHARS = 30_000; // all of it goes to the model with every call
const readFact = (b: any) => ({ title: String(b?.title ?? '').trim().slice(0, 120), content: String(b?.content ?? '').trim() });

botCallsRouter.get('/facts', requireWorkspace, async (_req, res) => {
  const { rows } = await query('SELECT id, title, content, updated_at FROM company_facts WHERE owner_id=$1 ORDER BY updated_at DESC', [res.locals.workspaceId]);
  res.json({ facts: rows, max_chars: MAX_CHARS });
});
botCallsRouter.post('/facts', requireWorkspace, async (req, res) => {
  const f = readFact(req.body);
  if (!f.title || !f.content) return bad(res, 'bad_fact', 'Give it a name and some text.');
  const { rows } = await query(
    `INSERT INTO company_facts (owner_id, title, content) SELECT $1::uuid,$2::text,$3::text
     WHERE (SELECT COUNT(*) < $4 AND COALESCE(SUM(length(content)),0) + length($3::text) <= $5 FROM company_facts WHERE owner_id=$1) RETURNING id, title, content, updated_at`,
    [res.locals.workspaceId, f.title, f.content, MAX_DOCS, MAX_CHARS]);
  if (!rows.length) return bad(res, 'too_many_facts', `You can save up to ${MAX_DOCS} entries and ${MAX_CHARS.toLocaleString('en-US')} characters in total. Shorten this or delete another.`, 413);
  res.status(201).json({ fact: rows[0] });
});
botCallsRouter.put('/facts/:id', requireWorkspace, async (req, res) => {
  const f = readFact(req.body);
  if (!f.title || !f.content) return bad(res, 'bad_fact', 'Give it a name and some text.');
  const ws = res.locals.workspaceId;
  if (!(await query('SELECT 1 FROM company_facts WHERE id=$1 AND owner_id=$2', [req.params.id, ws])).rows.length) return bad(res, 'not_found', 'That entry no longer exists.', 404);
  const { rows } = await query(
    `UPDATE company_facts SET title=$3, content=$4, updated_at=now() WHERE id=$1 AND owner_id=$2
     AND (SELECT COALESCE(SUM(length(content)),0) + length($4::text) <= $5 FROM company_facts WHERE owner_id=$2 AND id<>$1) RETURNING id, title, content, updated_at`,
    [req.params.id, ws, f.title, f.content, MAX_CHARS]);
  if (!rows.length) return bad(res, 'too_many_facts', `All entries together can be ${MAX_CHARS.toLocaleString('en-US')} characters. Shorten this or delete another.`, 413);
  res.json({ fact: rows[0] });
});
botCallsRouter.delete('/facts/:id', requireWorkspace, async (req, res) => {
  await query('DELETE FROM company_facts WHERE id=$1 AND owner_id=$2', [req.params.id, res.locals.workspaceId]);
  res.json({ ok: true });
});
