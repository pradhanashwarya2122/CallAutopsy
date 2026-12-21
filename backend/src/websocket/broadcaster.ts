import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { isClaimed, isWorkspaceId, roleIn } from '../auth/workspace.js';
import { readTicket } from '../auth/secrets.js';

let wss: WebSocketServer | null = null;
const socketOwner = new WeakMap<WebSocket, string>();

// WebSocket is mounted at /ws. Browsers cannot set headers on a WebSocket, so the
// client identifies its workspace with ?ws=<uuid>, or with a signed
// ?ticket= once the workspace belongs to an account. Events for a call are delivered
// only to sockets of that call's owner; ownerless (system) events go to everyone.
export function attachWebSocket(server: Server) {
  wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false });

  wss.on('connection', (ws, req) => {
    const params = new URL(req.url ?? '', 'http://localhost').searchParams;
    void workspaceOf(params.get('ticket'), params.get('ws')).then((id) => { if (id) socketOwner.set(ws, id); }).catch(() => {});

    ws.send(JSON.stringify({ type: 'hello', ts: Date.now() }));

    // Keep intermediaries from killing idle connections (Cloudflare / Railway
    // both drop WebSockets after ~100s of silence otherwise).
    const ping = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.ping(); } catch {}
      }
    }, 25_000);

    ws.on('close', () => clearInterval(ping));
    ws.on('error', () => {}); // swallow — client will reconnect
  });
}

async function workspaceOf(ticket: string | null, id: string | null): Promise<string | null> {
  if (ticket) {
    const t = await readTicket(ticket);
    return t && (await roleIn(t.workspaceId, t.userId)) ? t.workspaceId : null;
  }
  return isWorkspaceId(id) && !(await isClaimed(id.toLowerCase())) ? id.toLowerCase() : null;
}

// After a workspace changes hands or a member leaves, everyone reconnects and is checked again.
export function disconnectWorkspace(id: string) {
  wss?.clients.forEach((c) => { if (socketOwner.get(c) === id) c.close(); });
}

export function broadcast(event: any, ownerId?: string | null) {
  if (!wss) return;
  const payload = JSON.stringify(ownerId ? { ...event, owned: true } : event);
  wss.clients.forEach((c) => {
    if (c.readyState !== WebSocket.OPEN) return;
    if (ownerId && socketOwner.get(c) !== ownerId.toLowerCase()) return;
    try { c.send(payload); } catch {}
  });
}
