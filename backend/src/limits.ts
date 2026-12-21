import { query } from './db/client.js';

export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES) || 5 * 1024 * 1024;
export const DAILY_CALL_LIMIT = Number(process.env.MAX_CALLS_PER_WORKSPACE_PER_DAY) || 25;

export async function dailyUsage(workspaceId: string): Promise<number> {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS n FROM calls WHERE owner_id=$1 AND started_at > now() - interval '24 hours'`,
    [workspaceId],
  );
  return rows[0]?.n ?? 0;
}

export async function remainingQuota(workspaceId: string): Promise<number> {
  return Math.max(0, (await dailyLimit(workspaceId)) - (await dailyUsage(workspaceId)));
}

// Bot-call checks: longer recordings, and a larger allowance for workspaces that belong to an account (automatic imports need it).
export const MAX_BOT_CALL_BYTES = Number(process.env.MAX_BOT_CALL_BYTES) || 25 * 1024 * 1024;
export const ACCOUNT_DAILY_LIMIT = Number(process.env.MAX_CALLS_PER_ACCOUNT_PER_DAY) || 100;
export const DEFAULT_RETENTION_DAYS = Number(process.env.DEFAULT_RETENTION_DAYS) || 90;

export async function dailyLimit(workspaceId: string): Promise<number> {
  return (await query('SELECT 1 FROM workspaces WHERE id=$1', [workspaceId])).rows.length ? ACCOUNT_DAILY_LIMIT : DAILY_CALL_LIMIT;
}
