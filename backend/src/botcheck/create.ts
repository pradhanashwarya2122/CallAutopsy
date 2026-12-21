import { randomUUID } from 'node:crypto';
import { query } from '../db/client.js';
import { budgetGuard } from '../cost/budget.js';
import { dailyLimit, dailyUsage } from '../limits.js';
import { saveInputAudio, StorageFull } from '../storage/audioStore.js';
import type { RecordingSource } from '../imports/providers.js';
import { enqueueBotCall, type BotOptions } from './run.js';

export class Refused extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

interface NewCall { ws: string; title: string; options: BotOptions; via: string; key?: string | null; audio?: { buf: Buffer; ext: string }; source?: RecordingSource; exampleId?: string }

// The one way a bot call enters the system: browser upload, API, link or webhook.
export async function createBotCall(c: NewCall): Promise<{ callId: string; duplicate: boolean }> {
  const key = c.key ? `${c.ws}:${c.key}` : null;
  const existing = async () => (key ? (await query('SELECT id FROM calls WHERE idempotency_key=$1', [key])).rows[0]?.id as string | undefined : undefined);
  const before = await existing();
  if (before) return { callId: before, duplicate: true };

  const limit = await dailyLimit(c.ws);
  if ((await dailyUsage(c.ws)) >= limit) throw new Refused(429, 'daily_limit', `Daily limit of ${limit} calls reached. It frees up over the next 24 hours.`);
  if (!(await budgetGuard()).ok) throw new Refused(402, 'budget_cap', 'The service has reached its spending limit for now. Try again later.');

  const callId = randomUUID();
  const { rows } = await query(
    `INSERT INTO calls (id, started_at, status, input_source, sample_id, idempotency_key, owner_id, kind, title, bot_options)
     VALUES ($1, now(), 'queued', $2, $3, $4, $5, 'bot_call', $6, $7) ON CONFLICT DO NOTHING RETURNING id`,
    [callId, c.via, c.exampleId ?? null, key, c.ws, c.title.slice(0, 120), JSON.stringify(c.options)],
  );
  if (!rows.length) return { callId: (await existing())!, duplicate: true };
  try {
    if (c.audio) await saveInputAudio(callId, c.audio.buf, c.audio.ext);
    await enqueueBotCall({ callId, source: c.source });
  } catch (e) {
    await query('DELETE FROM calls WHERE id=$1', [callId]);
    if (e instanceof StorageFull) throw new Refused(507, 'storage_full', 'Recording storage is full. Delete some old calls and try again.');
    throw e;
  }
  return { callId, duplicate: false };
}
