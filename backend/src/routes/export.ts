import { Router } from 'express';
import { streamIncidentReport } from '../pdf/exportReport.js';
import { query } from '../db/client.js';
import { ownsCall, workspaceId } from '../auth/workspace.js';

export const exportRouter = Router();

exportRouter.get('/calls/:id/export.pdf', async (req, res) => {
  if (!(await ownsCall(req.params.id, workspaceId(req)))) return res.status(404).json({ error: 'not_found' });
  if ((await query('SELECT kind FROM calls WHERE id=$1', [req.params.id])).rows[0]?.kind !== 'pipeline') return res.status(404).json({ error: 'not_found' }); // bot calls have their own report page
  await streamIncidentReport(req.params.id, res);
});
