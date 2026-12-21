import { Queue, Worker, UnrecoverableError } from 'bullmq';
import { query } from '../db/client.js';
import { redisConnection } from '../queue/connection.js';
import { readAudio, saveInputAudio, StorageFull } from '../storage/audioStore.js';
import { findExample, readExample } from './examples.js';
import { addSessionSpend } from '../cost/budget.js';
import { broadcast } from '../websocket/broadcaster.js';
import { checkSla } from '../sla/monitor.js';
import { DownloadError } from '../net/safeFetch.js';
import { notifyBadCall } from '../alerts/notify.js';
import { MAX_BOT_CALL_BYTES } from '../limits.js';
import { fetchRecording, type RecordingSource } from '../imports/providers.js';
import { transcribeCall } from './transcribe.js';
import { buildReport, type BotSpeaker } from './report.js';
import type { Fact } from './judge.js';
import type { BotReport } from './types.js';

// Jobs carry ids and links only. The recording stays in storage, so deleting a call really deletes it.
interface Job { callId: string; source?: RecordingSource }
export interface BotOptions { language: 'en' | 'multi'; botSpeaker: BotSpeaker }

export const botQueue = new Queue('bot-calls', { connection: redisConnection });
botQueue.on('error', () => {}); // the shared Redis connection already logs its own problems

export async function enqueueBotCall(job: Job) {
  await botQueue.add('check', job, { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true });
}

export async function factsFor(ws: string): Promise<Fact[]> {
  return (await query('SELECT title, content FROM company_facts WHERE owner_id=$1 ORDER BY updated_at', [ws])).rows as Fact[];
}

export async function saveReport(callId: string, ws: string, report: BotReport, extraCost: number, options: BotOptions, totalCost?: number) {
  const { rows } = await query(
    `UPDATE calls SET bot_report=$2, predicted_category=$3, status=$4, ended_at=COALESCE(ended_at, now()), updated_at=now(), error_message=NULL, bot_options=$5,
            stt_provider_used=$6, total_cost_usd=COALESCE($7::numeric, COALESCE(total_cost_usd,0) + $8::numeric)
     WHERE id=$1 AND owner_id=$9 RETURNING title`,
    [callId, JSON.stringify(report), report.category, report.verdict === 'problem' ? 'failed' : 'completed', JSON.stringify(options), report.stt_provider, totalCost ?? null, extraCost, ws],
  );
  return rows[0] as { title: string | null } | undefined;
}

export async function processBotCall(job: Job) {
  const { rows } = await query(`UPDATE calls SET status='in_progress', updated_at=now() WHERE id=$1 AND kind='bot_call' RETURNING owner_id, sample_id, bot_options`, [job.callId]);
  const call = rows[0];
  if (!call) return; // deleted while it was waiting
  const ws: string = call.owner_id;
  broadcast({ type: 'bot.started', callId: job.callId }, ws);

  const example = findExample(call.sample_id);
  let audio = example ? await readExample(example.id) : (await readAudio(job.callId, 'input'))?.buf;
  if (!audio && job.source) {
    try {
      const got = await fetchRecording(ws, job.source, MAX_BOT_CALL_BYTES);
      audio = got.buf;
      await saveInputAudio(job.callId, got.buf, got.ext);
    } catch (e) {
      if (e instanceof StorageFull || (e instanceof DownloadError && !e.retryable)) throw new UnrecoverableError(e.message);
      throw e;
    }
  }
  if (!audio) throw new UnrecoverableError('The recording is no longer available.');

  const options: BotOptions = { language: call.bot_options?.language ?? 'en', botSpeaker: call.bot_options?.botSpeaker ?? 'auto' };
  const t = await transcribeCall(audio, 'wav', options.language);
  if (!t.words.length) throw new UnrecoverableError('No speech was found in this recording.');
  const { report, llmCostUsd } = await buildReport(t, example ? example.facts ?? [] : await factsFor(ws), options.botSpeaker);
  const cost = t.costUsd + llmCostUsd;
  addSessionSpend(cost);
  const saved = await saveReport(job.callId, ws, report, 0, options, cost);
  if (!saved) return;
  broadcast({ type: 'bot.finished', callId: job.callId, verdict: report.verdict }, ws);
  if (report.verdict === 'problem') await notifyBadCall(ws, { id: job.callId, title: saved.title, report }).catch((e) => console.error('[alerts]', e.message));
  await checkSla(ws).catch(() => {});
}

export function startBotWorker() {
  return new Worker('bot-calls', (job) => processBotCall(job.data as Job), { connection: redisConnection, concurrency: 3, lockDuration: 300_000 })
    .on('failed', async (job, err) => {
      if (!job || (!(err instanceof UnrecoverableError) && job.attemptsMade < (job.opts.attempts ?? 1))) return;
      const { callId, source } = job.data as Job;
      // Only messages written for people are shown; anything else could carry internals.
      const message = err instanceof UnrecoverableError || err instanceof DownloadError ? err.message : 'The check could not be completed. Try again in a few minutes.';
      console.error('[botcheck] gave up on', callId, err.message);
      const { rows } = await query(`UPDATE calls SET status='error', error_message=$2, ended_at=now(), updated_at=now() WHERE id=$1 RETURNING owner_id`, [callId, message]).catch(() => ({ rows: [] as any[] }));
      if (!rows[0]) return;
      if (source?.provider) await query('UPDATE integrations SET last_error=$3 WHERE workspace_id=$1 AND provider=$2', [rows[0].owner_id, source.provider, message]).catch(() => {});
      broadcast({ type: 'bot.finished', callId, verdict: 'error' }, rows[0].owner_id);
    })
    .on('error', () => {});
}
