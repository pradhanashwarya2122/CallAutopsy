import { Router, type Response } from 'express';
import { emailReady } from '../alerts/email.js';
import { deliver, isSlackWebhook } from '../alerts/notify.js';
import { encrypt } from '../auth/secrets.js';
import { requireAccount, requireOwner, requireWorkspace } from '../auth/workspace.js';
import { APP_URL } from '../config.js';
import { busyCalls, deleteCalls, wipeWorkspaceData } from '../data/deletion.js';
import { query } from '../db/client.js';
import { DEFAULT_RETENTION_DAYS } from '../limits.js';
import { rateLimited } from './calls.js';

export const settingsRouter = Router();
const bad = (res: Response, status: number, error: string, message: string) => res.status(status).json({ error, message });
const RETENTION = new Set([0, 7, 30, 90, 180, 365]);

const read = async (ws: string) => {
  const s = (await query('SELECT * FROM workspace_settings WHERE owner_id=$1', [ws])).rows[0];
  return {
    retention_days: s?.retention_days ?? null, default_retention_days: DEFAULT_RETENTION_DAYS,
    slack_connected: !!s?.slack_webhook, alert_slack: !!s?.alert_slack, alert_email: !!s?.alert_email, weekly_summary: !!s?.weekly_summary, email_ready: emailReady(),
  };
};
settingsRouter.get('/settings', requireWorkspace, async (_req, res) => res.json(await read(res.locals.workspaceId)));

settingsRouter.put('/settings/retention', requireWorkspace, requireOwner, async (req, res) => {
  const days = req.body?.days;
  if (!RETENTION.has(days)) return bad(res, 400, 'bad_retention', 'Choose one of the listed options.');
  await query('INSERT INTO workspace_settings (owner_id, retention_days) VALUES ($1,$2) ON CONFLICT (owner_id) DO UPDATE SET retention_days=$2', [res.locals.workspaceId, days]);
  res.json(await read(res.locals.workspaceId));
});

settingsRouter.put('/settings/alerts', requireAccount, requireOwner, async (req, res) => {
  const ws = res.locals.workspaceId;
  const b = req.body ?? {};
  await query('INSERT INTO workspace_settings (owner_id) VALUES ($1) ON CONFLICT DO NOTHING', [ws]);
  if (typeof b.slackWebhook === 'string') {
    const u = b.slackWebhook.trim();
    if (u && !isSlackWebhook(u)) return bad(res, 400, 'bad_slack', 'That is not a Slack webhook. It should start with https://hooks.slack.com/services/');
    await query('UPDATE workspace_settings SET slack_webhook=$2, alert_slack=$3 WHERE owner_id=$1', [ws, u ? await encrypt(u) : null, !!u]);
  }
  for (const [key, col] of [['alertSlack', 'alert_slack'], ['alertEmail', 'alert_email'], ['weeklySummary', 'weekly_summary']] as const) {
    if (typeof b[key] === 'boolean') await query(`UPDATE workspace_settings SET ${col}=$2 WHERE owner_id=$1`, [ws, b[key]]);
  }
  res.json(await read(ws));
});

settingsRouter.post('/settings/alerts/test', requireAccount, requireOwner, async (_req, res) => {
  const ws = res.locals.workspaceId;
  if (rateLimited(`alert-test:${ws}`, 15_000)) return bad(res, 429, 'rate_limited', 'Wait a few seconds before sending another test.');
  const s = await read(ws);
  const sent = await deliver(ws, { kind: 'test', subject: 'Test alert from CallAutopsy', text: 'Alerts are working. You will get a message like this when a call goes badly.', link: { label: 'Open CallAutopsy', url: `${APP_URL}/bot` } }, { slack: s.slack_connected, email: s.email_ready && (s.alert_email || s.weekly_summary) });
  res.json(sent);
});

settingsRouter.delete('/calls/:id', requireWorkspace, async (req, res) => {
  const { rows } = await query(`SELECT id, status IN ('queued','in_progress') AND updated_at > now() - interval '15 minutes' AS busy FROM calls WHERE id=$1 AND owner_id=$2`, [req.params.id, res.locals.workspaceId]);
  if (!rows.length) return bad(res, 404, 'not_found', 'That call does not exist.');
  if (rows[0].busy) return bad(res, 409, 'busy', 'This call is still being checked. Delete it when it has finished.');
  await deleteCalls([rows[0].id]);
  res.json({ ok: true });
});

// Every call, recording, report, company fact and alert in the workspace. There is no undo.
settingsRouter.delete('/data', requireWorkspace, requireOwner, async (req, res) => {
  if (req.body?.confirm !== 'DELETE') return bad(res, 400, 'confirm', 'Type DELETE to confirm.');
  if (await busyCalls(res.locals.workspaceId)) return bad(res, 409, 'busy', 'A call is still being checked. Try again in a few minutes.');
  await wipeWorkspaceData(res.locals.workspaceId);
  res.json({ ok: true });
});
