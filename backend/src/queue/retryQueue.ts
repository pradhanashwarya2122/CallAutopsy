import { Queue, Worker } from 'bullmq';
import { redisConnection } from './connection.js';
import { runCall, type RunCallOpts } from '../pipeline/orchestrator.js';
import { addToDLQ, dlq } from './dlq.js';

export const CALL_QUEUE = 'call-runs';

// The queue transports audio as base64 so the job payload is JSON-safe.
// runCall itself expects a Buffer, so we swap on the way in / out.
export type EnqueuedCallJob = Omit<RunCallOpts, 'audio'> & { audioBase64: string };

export const callQueue = new Queue(CALL_QUEUE, { connection: redisConnection });

export function startCallWorker() {
  return new Worker(
    CALL_QUEUE,
    async (job) => {
      const data = job.data as EnqueuedCallJob;
      const { audioBase64, ...rest } = data;
      const audio = Buffer.from(audioBase64, 'base64');
      const { callId } = await runCall({ ...rest, audio });
      return { callId };
    },
    {
      connection: redisConnection,
      concurrency: 2,
      settings: {
        backoffStrategy: (attempts) => Math.min(30000, 1000 * 2 ** attempts),
      },
    },
  ).on('failed', async (job, err) => {
    if (job && (job.attemptsMade >= (job.opts.attempts ?? 3))) {
      const { audioBase64: _audio, ...rest } = job.data ?? {}; // recordings are never kept in the queue
      await addToDLQ(job.name, rest, err?.message ?? 'unknown');
    }
  });
}

// Finished jobs from before recordings stopped being kept still hold audio in Redis. Runs at every start; finds nothing after the first.
export async function dropStoredAudio() {
  await callQueue.clean(0, 1000, 'completed');
  await callQueue.clean(0, 1000, 'failed');
  for (const job of await dlq.getJobs(['waiting', 'completed', 'failed'], 0, 1000)) {
    if (!job?.data?.data?.audioBase64) continue;
    const { audioBase64: _audio, ...rest } = job.data.data;
    await job.updateData({ ...job.data, data: rest });
  }
}

export async function enqueueCall(data: EnqueuedCallJob) {
  const job = await callQueue.add('run', data, {
    attempts: 3,
    backoff: { type: 'custom' },
    removeOnComplete: true, // the job carries the recording, so nothing is left behind once it is done
    removeOnFail: true,
  });
  return job.id!;
}
