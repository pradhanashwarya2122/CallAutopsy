import { decrypt } from '../auth/secrets.js';
import { APP_URL } from '../config.js';
import { query } from '../db/client.js';
import type { BotReport } from '../botcheck/types.js';
import { sendEmail } from './email.js';

export const PROBLEM_LABEL: Record<string, string> = {
  misheard: 'Misheard the caller', invented_answer: 'Made up an answer', wrong_action: 'Did the wrong thing', dead_air: 'Went silent', repeated: 'Stuck in a loop',
  talked_over: 'Talked over the caller', reply_cut_off: 'Reply cut off', connection_drop: 'Call dropped', caller_gave_up: 'Caller gave up',
};
const MAX_PER_HOUR = 6; // a bad deploy should produce a few messages, not hundreds

// Slack treats <...> and & as markup, and transcripts are other people's words.
const slackSafe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const isSlackWebhook = (u: string) => /^https:\/\/hooks\.slack\.com\/(services|workflows|triggers)\/[\w/-]+$/.test(u);

async function postSlack(url: string, text: string): Promise<boolean> {
  try {
    return (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), redirect: 'error', signal: AbortSignal.timeout(10_000) })).ok;
  } catch { return false; }
}

interface Message { kind: 'bad_call' | 'failure_rate' | 'weekly' | 'test'; subject: string; text: string; link: { label: string; url: string } }

// Sends to every channel the workspace switched on, records each attempt, and says whether anything arrived.
export async function deliver(ws: string, m: Message, force?: { slack?: boolean; email?: boolean }): Promise<{ slack: boolean | null; email: boolean | null }> {
  const s = (await query('SELECT * FROM workspace_settings WHERE owner_id=$1', [ws])).rows[0];
  const out: { slack: boolean | null; email: boolean | null } = { slack: null, email: null };
  if (!s) return out;
  if (s.slack_webhook && (force ? force.slack : s.alert_slack)) out.slack = await postSlack(await decrypt(s.slack_webhook), `*${slackSafe(m.subject)}*\n${slackSafe(m.text)}\n<${m.link.url}|${m.link.label}>`);
  if (force ? force.email : m.kind === 'weekly' || s.alert_email) {
    // Only confirmed addresses of current members, so nobody can point these at a stranger's inbox.
    const { rows } = await query('SELECT u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=$1 AND u.email_verified_at IS NOT NULL', [ws]);
    out.email = await sendEmail(rows.map((r) => r.email), m.subject, m.text, m.link);
  }
  for (const [channel, ok] of Object.entries(out)) if (ok !== null) await query('INSERT INTO alert_log (owner_id, kind, channel, ok) VALUES ($1,$2,$3,$4)', [ws, m.kind, channel, ok]);
  return out;
}

export async function notifyBadCall(ws: string, call: { id: string; title: string | null; report: BotReport }) {
  const { rows } = await query(`SELECT COUNT(DISTINCT at)::int AS n FROM alert_log WHERE owner_id=$1 AND kind='bad_call' AND at > now() - interval '1 hour'`, [ws]);
  if (rows[0].n >= MAX_PER_HOUR) return;
  const top = call.report.issues[0];
  await deliver(ws, {
    kind: 'bad_call', subject: `Bad call: ${PROBLEM_LABEL[top.type] ?? top.type}`,
    text: `${call.title ?? 'A call'}: ${top.what}${top.fix ? `\nWhat to change: ${top.fix}` : ''}`,
    link: { label: 'Open the report', url: `${APP_URL}/bot/${call.id}` },
  });
}

export async function notifyFailureRate(ws: string, observed: number, threshold: number, total: number, minutes: number): Promise<boolean> {
  const r = await deliver(ws, {
    kind: 'failure_rate', subject: `${observed.toFixed(0)}% of recent calls had problems`,
    text: `${total} calls in the last ${minutes} minutes. Your limit is ${threshold}%.`, link: { label: 'Open Monitor', url: `${APP_URL}/ops` },
  });
  return !!(r.slack || r.email);
}

export async function weeklyText(ws: string): Promise<Pick<Message, 'subject' | 'text'> | null> {
  const { rows } = await query(
    `SELECT COUNT(*) FILTER (WHERE started_at > now() - interval '7 days')::int AS total,
            COUNT(*) FILTER (WHERE started_at > now() - interval '7 days' AND status='failed')::int AS bad,
            COUNT(*) FILTER (WHERE started_at <= now() - interval '7 days')::int AS before,
            COUNT(*) FILTER (WHERE started_at <= now() - interval '7 days' AND status='failed')::int AS before_bad
     FROM calls WHERE owner_id=$1 AND kind='bot_call' AND status IN ('completed','failed') AND started_at > now() - interval '14 days'`, [ws]);
  const w = rows[0];
  if (!w.total) return null;
  const top = (await query(`SELECT predicted_category AS c, COUNT(*)::int AS n FROM calls WHERE owner_id=$1 AND kind='bot_call' AND status='failed' AND started_at > now() - interval '7 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 3`, [ws])).rows;
  const pct = Math.round((w.bad / w.total) * 100);
  const lines = [`${w.total} calls checked, ${w.bad} with a serious problem (${pct}%).`];
  if (w.before) lines.push(`The week before: ${Math.round((w.before_bad / w.before) * 100)}%.`);
  if (top.length) lines.push(`Most common: ${top.map((t) => `${PROBLEM_LABEL[t.c] ?? t.c} (${t.n})`).join(', ')}.`);
  return { subject: `Your voice bot this week: ${pct}% bad calls`, text: lines.join('\n') };
}

// Mondays from 09:00 UTC. The UPDATE claims each workspace, so two servers never send the same summary twice.
export async function sendWeeklySummaries() {
  const { rows } = await query(
    `UPDATE workspace_settings s SET last_weekly_at=now() FROM (SELECT owner_id, last_weekly_at AS prev FROM workspace_settings WHERE weekly_summary FOR UPDATE SKIP LOCKED) o
     WHERE s.owner_id=o.owner_id AND EXTRACT(ISODOW FROM now() AT TIME ZONE 'UTC')=1 AND EXTRACT(HOUR FROM now() AT TIME ZONE 'UTC')>=9
       AND (s.last_weekly_at IS NULL OR s.last_weekly_at < now() - interval '5 days')
     RETURNING s.owner_id, o.prev, s.slack_webhook IS NOT NULL AS slack`);
  for (const r of rows) {
    try {
      const m = await weeklyText(r.owner_id);
      if (!m) continue;
      const sent = await deliver(r.owner_id, { ...m, kind: 'weekly', link: { label: 'See all calls', url: `${APP_URL}/bot` } }, { slack: r.slack, email: true });
      if (!sent.slack && !sent.email) await query('UPDATE workspace_settings SET last_weekly_at=$2 WHERE owner_id=$1', [r.owner_id, r.prev]); // nothing arrived: try again
    } catch (e) { console.error('[weekly]', (e as Error).message); }
  }
}
