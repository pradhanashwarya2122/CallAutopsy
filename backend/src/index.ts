import http from 'http';
import { createServer } from './server.js';
import { attachWebSocket } from './websocket/broadcaster.js';
import { startCallWorker, callQueue, dropStoredAudio } from './queue/retryQueue.js';
import { botQueue, startBotWorker } from './botcheck/run.js';
import { sendWeeklySummaries } from './alerts/notify.js';
import { expireOldCalls } from './data/deletion.js';
import { pool, query } from './db/client.js';
import { redisConnection } from './queue/connection.js';
import { migrate } from './db/migrate.js';
import 'dotenv/config';

const app = createServer();
const server = http.createServer(app);
attachWebSocket(server);

const port = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
let worker: any = null;
let botWorker: ReturnType<typeof startBotWorker> | null = null;

// Every 15 minutes: delete expired calls, send Monday summaries, and close bot calls whose job was lost.
async function housekeeping() {
  try { const n = await expireOldCalls(); if (n) console.log(`[expiry] deleted ${n} old call(s)`); } catch (e) { console.error('[expiry]', (e as Error).message); }
  try { await sendWeeklySummaries(); } catch (e) { console.error('[weekly]', (e as Error).message); }
  try {
    await query(`UPDATE calls SET status='error', error_message='The check was interrupted. Upload the call again.', ended_at=now(), updated_at=now()
                 WHERE kind='bot_call' AND status IN ('queued','in_progress') AND updated_at < now() - interval '1 hour'`);
  } catch (e) { console.error('[stuck calls]', (e as Error).message); }
}
let shuttingDown = false;

// Bind explicitly to 0.0.0.0 so Railway's edge proxy can reach the container.
// The startup callback runs migrations and starts background workers AFTER
// the socket is bound — so the platform sees the port up immediately and
// the healthcheck doesn't fail while migrations run.
server.listen(port, HOST, () => {
  console.log(`[call-autopsy] listening on ${HOST}:${port}`);
  // Kick off async boot work but don't block the listen callback.
  (async () => {
    try { await migrate(); } catch (e) { console.error('[migrate]', (e as Error).message); }
    try {
      worker = startCallWorker();
      botWorker = startBotWorker();
      setInterval(housekeeping, 15 * 60_000).unref();
      void housekeeping();
      void dropStoredAudio().catch((e) => console.error('[queue cleanup]', e.message));
    } catch (e) {
      console.error('[boot] worker/sla start failed:', (e as Error).message);
    }
  })();
});

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] signal=${signal}, draining…`);

  await new Promise<void>((r) => server.close(() => r()));

  try {
    if (worker) await worker.close();
    if (botWorker) await botWorker.close();
    await callQueue.close();
    await botQueue.close();
  } catch (e) {
    console.error('[shutdown] worker close', (e as Error).message);
  }

  try {
    await query(
      `UPDATE calls SET status='aborted', ended_at=now(), updated_at=now()
       WHERE status IN ('queued','in_progress') AND kind <> 'bot_call'`, // bot calls stay in the queue and continue after a restart
    );
  } catch (e) {
    console.error('[shutdown] mark aborted', (e as Error).message);
  }

  try { await pool.end(); } catch {}
  try { redisConnection.disconnect(); } catch {}

  console.log('[shutdown] done');
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
