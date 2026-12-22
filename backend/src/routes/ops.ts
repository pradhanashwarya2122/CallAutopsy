import { Router } from 'express';
import { requireAdmin } from '../auth/adminGuard.js';
import { pool } from '../db/client.js';
import { redisConnection } from '../queue/connection.js';
import { callQueue } from '../queue/retryQueue.js';
import { dlq } from '../queue/dlq.js';
import { budgetGuard, getCaps, getSessionSpend, getTodaySpend } from '../cost/budget.js';
import { currentDriver } from '../storage/audioStore.js';

export const opsRouter = Router();

// Wrap any promise with a hard timeout so /health can never hang the pod.
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms)),
  ]);
}

async function checkDependencies() {
  const attempt = async (label: string, ms: number, run: () => Promise<unknown>) => {
    try { await withTimeout(run(), ms, label); return 'ok'; } catch (e) { return (e as Error).message; }
  };
  const [db, redis] = await Promise.all([
    attempt('db', 3000, () => pool.query('SELECT 1')),
    attempt('redis', 2000, () => redisConnection.ping()),
  ]);
  return { checks: { storage: currentDriver(), db, redis }, ready: db === 'ok' && redis === 'ok' };
}

// Liveness: 200 whenever the process answers, because Railway stops the container on anything else. The body still says what is down.
opsRouter.get('/health', async (_req, res) => {
  res.json({ ok: true, ts: new Date().toISOString(), ...(await checkDependencies()) });
});

// Readiness: 503 when the database or Redis is down.
opsRouter.get('/health/ready', async (_req, res) => {
  const { checks, ready } = await checkDependencies();
  res.status(ready ? 200 : 503).json({ ok: ready, ts: new Date().toISOString(), checks });
});

opsRouter.get('/queue/stats', async (_req, res) => {
  try {
    const counts = await callQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
    const dlqCount = await dlq.count();
    res.json({
      call_queue: counts,
      dlq: { size: dlqCount },
    });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

opsRouter.get('/queue/dlq', requireAdmin, async (_req, res) => {
  try {
    const jobs = await dlq.getJobs(['completed', 'failed', 'waiting'], 0, 20);
    res.json({
      jobs: jobs.map((j) => ({
        id: j.id,
        name: j.name,
        failedReason: j.failedReason ?? j.data?.error,
        deadLetteredAt: j.data?.deadLetteredAt,
        attemptsMade: j.attemptsMade,
      })),
    });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

opsRouter.get('/budget', requireAdmin, async (_req, res) => {
  const caps = getCaps();
  const sessionSpent = getSessionSpend();
  const todaySpent = await getTodaySpend();
  const guard = await budgetGuard();
  res.json({
    sessionSpentUsd: sessionSpent,
    todaySpentUsd: todaySpent,
    ...caps,
    within: guard.ok,
    reason: guard.ok ? null : (guard as any).reason,
  });
});
