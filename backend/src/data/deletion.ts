import { pool, query } from '../db/client.js';
import { removeAudio } from '../storage/audioStore.js';
import { DEFAULT_RETENTION_DAYS } from '../limits.js';

// Recordings go first. If that fails the rows are still there, the caller sees an error, and trying again finishes the job;
// the other way round would leave audio behind that nothing points to.
export async function deleteCalls(ids: string[]) {
  for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(removeAudio));
  await rowsOf(ids);
}

async function rowsOf(ids: string[]) {
  if (!ids.length) return;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('DELETE FROM autopsy_reports WHERE call_id = ANY($1::uuid[])', [ids]);
    await c.query('DELETE FROM call_stages WHERE call_id = ANY($1::uuid[])', [ids]);
    await c.query('DELETE FROM calls WHERE id = ANY($1::uuid[])', [ids]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

// Work still running would write its result back after the delete.
export async function busyCalls(ws: string): Promise<number> {
  return (await query(`SELECT COUNT(*)::int AS n FROM calls WHERE owner_id=$1 AND status IN ('queued','in_progress') AND updated_at > now() - interval '15 minutes'`, [ws])).rows[0].n;
}

// Everything a workspace has produced or typed in. The workspace itself, its team and its keys stay. `spend` rows hold only
// amounts; they are kept without the workspace id so the daily cost cap still adds up.
export async function wipeWorkspaceData(ws: string) {
  const { rows } = await query('SELECT id FROM calls WHERE owner_id=$1', [ws]);
  const cost = (await query(`SELECT COALESCE(SUM(total_cost_usd),0)::float AS c FROM calls WHERE owner_id=$1 AND started_at >= date_trunc('day', now())`, [ws])).rows[0].c;
  await deleteCalls(rows.map((r) => r.id));
  if (cost > 0) await query(`INSERT INTO ai_spend (owner_id, kind, cost_usd) VALUES (NULL,'deleted_calls',$1)`, [cost]);
  await query('UPDATE ai_spend SET owner_id=NULL WHERE owner_id=$1', [ws]);
  for (const t of ['ab_runs', 'hallucination_suite_runs', 'healing_suggestions', 'sla_breaches', 'workspace_sla', 'company_facts', 'alert_log']) await query(`DELETE FROM ${t} WHERE owner_id=$1`, [ws]);
}

export async function expireOldCalls(): Promise<number> {
  const { rows } = await query(
    `SELECT c.id FROM calls c LEFT JOIN workspace_settings s ON s.owner_id=c.owner_id
     WHERE c.owner_id IS NOT NULL AND c.status NOT IN ('queued','in_progress') AND (
       (s.retention_days > 0 AND c.started_at < now() - make_interval(days => s.retention_days))
       OR (s.retention_days IS NULL AND c.auto_expires AND c.started_at < now() - make_interval(days => $1)))
     ORDER BY c.started_at LIMIT 500`, [DEFAULT_RETENTION_DAYS]);
  await deleteCalls(rows.map((r) => r.id));
  return rows.length;
}
