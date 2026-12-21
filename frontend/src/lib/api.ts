import { BASE } from './base';
import { getTicket, getToken } from './session';
import { getWorkspaceId } from './workspace';

export { BASE };

// Links and sockets cannot send headers: a signed-in browser adds its short-lived ticket, an anonymous one its workspace id.
const linkAuth = () => (getTicket() ? `ticket=${encodeURIComponent(getTicket()!)}` : `ws=${getWorkspaceId()}`);
export function wsUrl(): string {
  const url = import.meta.env.VITE_WS_URL || BASE.replace(/^http/, 'ws') + '/ws';
  return `${url}${url.includes('?') ? '&' : '?'}${linkAuth()}`;
}
export const authHeaders = (): Record<string, string> => ({ 'X-Workspace-Id': getWorkspaceId(), ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) });

// This browser is pointed at a workspace it can no longer open: signed out elsewhere, removed, or it now belongs to an account.
function handleLockedOut(code: string) {
  if (['login_required', 'session_expired', 'not_a_member'].includes(code) && window.location.pathname !== '/account') window.location.assign(`/account?locked=1&next=${encodeURIComponent(window.location.pathname)}`);
}

// Session-scoped connectivity state so any component can render a banner.
export const connectivity = {
  online: true as boolean,
  lastError: null as string | null,
  listeners: new Set<() => void>(),
  emit() { this.listeners.forEach((fn) => fn()); },
};

// A non-2xx answer from the backend. `message` is safe to show to the user.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const send = (method: string, path: string, body: object = {}, timeoutMs?: number) => j(path, { method, body: JSON.stringify(body) }, timeoutMs);

async function j(path: string, init?: RequestInit, timeoutMs = 20_000) {
  const url = BASE + path;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(init?.headers || {}) },
    });
    clearTimeout(t);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      handleLockedOut(body?.error);
      throw new ApiError(res.status, body?.error ?? `http_${res.status}`, body?.message ?? `${res.status} ${res.statusText}`.trim());
    }
    if (!connectivity.online) {
      connectivity.online = true;
      connectivity.lastError = null;
      connectivity.emit();
    }
    return res.json();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // A 4xx means the backend answered (e.g. "not found"); only network errors and 5xx mean it is down.
    const backendAnswered = err instanceof ApiError && (err.status < 500 || !err.code.startsWith('http_'));
    if (!backendAnswered && connectivity.online) {
      connectivity.online = false;
      // Never expose the raw URL to the user — keep it as a mental model.
      connectivity.lastError = `Backend not responding (${msg.slice(0, 80)})`;
      connectivity.emit();
    }
    if (!backendAnswered) console.error('[api]', url, msg);
    throw err;
  }
}

// The classifier labels healthy calls 'ok'; the dashboard models that as "no cause of death".
const causeOf = (category: string | null | undefined) => (category && category !== 'ok' ? category : null);

export const api = {
  getCall: (id: string) => j(`/calls/${id}`),
  // ---- Analyze / A-B / Ops: all data is the caller's own workspace; there are no demo fallbacks. ----
  calibration: () => j('/calibration'),
  calibrationTrend: () => j('/calibration/trend'),
  calibrationMistakes: () => j('/calibration/mistakes'),
  calibrationRun: (sampleIds: string[]) => j('/calibration/run', { method: 'POST', body: JSON.stringify({ sampleIds }) }),
  blastRadius: (callsPerDay: number, failureRatePct: number) => j('/blast-radius', { method: 'POST', body: JSON.stringify({ callsPerDay, failureRatePct }) }),
  slaStages: () => j('/sla/stages'),
  abList: () => j('/ab-tests'),
  getSla: () => j('/sla'),
  setSla: (maxFailureRatePct: number, windowMinutes: number) =>
    j('/sla', { method: 'PUT', body: JSON.stringify({ maxFailureRatePct, windowMinutes }) }),
  slaBreaches: () => j('/sla/breaches'),
  runAb: (input: { sampleId: string; configA: any; configB: any; faultType: string | null; iterations: number }) =>
    j('/ab-tests', { method: 'POST', body: JSON.stringify(input) }),
  getAb: (id: string) => j(`/ab-tests/${id}`),
  runHallucinationSuite: () => j('/hallucination-suite/run', { method: 'POST' }),
  hallucinationHistory: () => j('/hallucination-suite/history'),
  hallucinationRun: (id: string) => j(`/hallucination-suite/runs/${id}`),
  hallucinationAggregate: () => j('/hallucination-suite/aggregate'),
  healing: () => j('/healing-suggestions'),
  generateHealing: () => j('/healing-suggestions/generate', { method: 'POST' }),
  pdfUrl: (id: string) => `${BASE}/calls/${id}/export.pdf?${linkAuth()}`,
  audioUrl: (id: string, kind: 'input' | 'tts') => `${BASE}/calls/${id}/audio/${kind}?${linkAuth()}`,
  samples: () => j('/samples'),
  outageState: () => j('/admin/deepgram-outage'),
  setOutage: (enabled: boolean, durationSec = 60) =>
    j('/admin/deepgram-outage', { method: 'POST', body: JSON.stringify({ enabled, durationSec }) }),
  chaosState: () => j('/chaos'),
  setChaos: (patch: any) => j('/chaos', { method: 'POST', body: JSON.stringify(patch) }),
  queueStats: () => j('/queue/stats'),

  // ---- The customer's own bot ----
  botCalls: (before?: string) => j(`/bot-calls${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  botCall: (id: string) => j(`/bot-calls/${id}`),
  botExamples: () => j('/bot-examples'),
  recheck: (id: string, body: object = {}) => send('POST', `/bot-calls/${id}/recheck`, body, 90_000),
  async checkCall(input: { file?: File; exampleId?: string; recordingUrl?: string; language?: string }): Promise<{ callId: string }> {
    if (!input.file) return send('POST', '/bot-calls', input);
    const fd = new FormData();
    fd.append('audio', input.file, input.file.name);
    if (input.language) fd.append('language', input.language);
    const res = await fetch(BASE + '/bot-calls', { method: 'POST', headers: authHeaders(), body: fd });
    const body = await res.json().catch(() => null);
    if (!res.ok) { handleLockedOut(body?.error); throw new ApiError(res.status, body?.error ?? `http_${res.status}`, body?.message ?? `Upload failed (${res.status}).`); }
    return body;
  },
  facts: () => j('/facts'),
  saveFact: (f: { id?: string; title: string; content: string }) => (f.id ? send('PUT', `/facts/${f.id}`, f) : send('POST', '/facts', f)),
  deleteFact: (id: string) => send('DELETE', `/facts/${id}`),
  deleteCall: (id: string) => send('DELETE', `/calls/${id}`),
  deleteAllData: () => send('DELETE', '/data', { confirm: 'DELETE' }, 90_000),
  settings: () => j('/settings'),
  setRetention: (days: number) => send('PUT', '/settings/retention', { days }),
  setAlerts: (patch: object) => send('PUT', '/settings/alerts', patch),
  testAlert: () => send('POST', '/settings/alerts/test'),
  integrations: () => j('/integrations'),
  connect: (provider: string, creds: object) => send('PUT', `/integrations/${provider}`, creds),
  disconnect: (provider: string) => send('DELETE', `/integrations/${provider}`),
  apiKeys: () => j('/api-keys'),
  createKey: (name: string) => send('POST', '/api-keys', { name }),
  deleteKey: (id: string) => send('DELETE', `/api-keys/${id}`),
  // ---- Accounts and teams ----
  signUp: (b: object) => send('POST', '/auth/signup', b),
  signIn: (b: object) => send('POST', '/auth/login', b),
  signOut: () => send('POST', '/auth/logout'),
  changePassword: (b: object) => send('POST', '/auth/password', b),
  forgot: (email: string) => send('POST', '/auth/forgot', { email }),
  resetPassword: (b: object) => send('POST', '/auth/reset', b),
  verifyEmail: (token: string) => send('POST', '/auth/verify', { token }),
  sendVerify: () => send('POST', '/auth/verify/send'),
  deleteAccount: (password: string) => send('DELETE', '/auth/account', { password }, 90_000),
  createWorkspace: (name: string) => send('POST', '/workspaces', { name }),
  renameWorkspace: (name: string) => send('PUT', '/workspace', { name }),
  team: () => j('/team'),
  invite: (b: object) => send('POST', '/team/invites', b),
  cancelInvite: (id: string) => send('DELETE', `/team/invites/${id}`),
  lookInvite: (token: string) => send('POST', '/invites/look', { token }),
  acceptInvite: (token: string) => send('POST', '/invites/accept', { token }),
  setRole: (id: string, role: string) => send('PUT', `/team/members/${id}`, { role }),
  removeMember: (id: string) => send('DELETE', `/team/members/${id}`),

  // ---- Dashboard: per-workspace data. No demo fallbacks; an empty account shows an empty state. ----

  mySummary: () => j('/me/summary') as Promise<MySummary>,

  async myCalls(limit = 12): Promise<CaseRow[]> {
    const r = await j(`/calls?limit=${limit}`);
    return (r.calls ?? []).map((c: any): CaseRow => ({
      id: c.id,
      created_at: c.started_at,
      status: c.status,
      cause_of_death: c.status === 'failed' ? causeOf(c.predicted_category) ?? 'unknown' : null,
      stt_provider: c.stt_provider_used ?? null,
      failover: !!c.stt_failover_occurred,
      cost_usd: Number(c.total_cost_usd ?? 0),
      injected_fault: c.injected_fault ?? null,
      source: c.input_source,
      sample_id: c.sample_id ?? null,
      intent: c.intent ?? null,
      difficulty: c.difficulty ?? null,
    }));
  },

  async callDetail(id: string): Promise<CaseDetail> {
    const r = await j(`/calls/${id}`);
    const call = r.call ?? {};
    const stages: StageRow[] = (r.stages ?? []).map((s: any) => ({
      stage: s.stage,
      provider: s.provider ?? null,
      latency_s: (s.duration_ms ?? 0) / 1000,
      cost_usd: Number(s.cost_usd ?? 0),
      status: s.status,
      confidence: typeof s.raw_meta?.avgConfidence === 'number' ? s.raw_meta.avgConfidence : null,
    }));
    const started = call.started_at ? new Date(call.started_at).getTime() : NaN;
    const ended = call.ended_at ? new Date(call.ended_at).getTime() : NaN;
    const finished = call.status === 'completed' || call.status === 'failed' || call.status === 'aborted';
    return {
      id: call.id ?? id,
      created_at: call.started_at,
      status: call.status,
      finished,
      cause_of_death: call.status === 'failed' ? causeOf(call.predicted_category) ?? 'unknown' : null,
      confidence: call.classifier_confidence == null ? null : Number(call.classifier_confidence),
      duration_s: Number.isFinite(ended - started) ? (ended - started) / 1000 : null,
      cost_usd: call.total_cost_usd == null ? stages.reduce((n, s) => n + s.cost_usd, 0) : Number(call.total_cost_usd),
      transcript: call.redacted_transcript || null,
      stages,
      stt_provider: call.stt_provider_used ?? null,
      failover: !!call.stt_failover_occurred,
      injected_fault: call.injected_fault ?? null,
      source: call.input_source,
      sample_id: call.sample_id ?? null,
      has_reply_audio: stages.some((s) => s.stage === 'tts' && s.status === 'ok'),
      autopsy: parseAutopsy(r.autopsy?.report_text),
      analysis: call.analysis ?? null,
      intent: call.analysis?.understanding?.primary_intent?.label ?? null,
      difficulty: call.analysis?.difficulty?.label ?? null,
    };
  },

  async sampleList(): Promise<SampleRow[]> {
    const r = await j('/samples');
    return (r.samples ?? []).map((s: any): SampleRow => ({
      id: s.id,
      label: s.label ?? s.id,
      group: s.group ?? 'quick',
      category: s.category ?? null,
      speaker: s.speaker ?? null,
      environment: s.environment ?? null,
      tags: Array.isArray(s.tags) ? s.tags : [],
      level: typeof s.level === 'number' ? s.level : null,
      featured: !!s.featured,
      summary: s.summary ?? null,
      challenge: s.challenge ?? null,
      says: s.says ?? null,
      duration_s: typeof s.duration_s === 'number' ? s.duration_s : null,
      url: `${BASE}/samples/${encodeURIComponent(s.id)}`,
    }));
  },

  // Start an analysis from an uploaded/recorded file or a bundled sample. Resolves to the new call id.
  async analyze(input: { file?: Blob & { name?: string }; source?: 'upload' | 'recording'; sampleId?: string; fault?: FaultChoice }): Promise<{ callId: string }> {
    const fd = new FormData();
    if (input.file) { fd.append('audio', input.file, input.file.name || 'recording.webm'); fd.append('source', input.source ?? 'upload'); }
    else if (input.sampleId) fd.append('sampleId', input.sampleId);
    const f = input.fault;
    if (f && f.type !== 'none') {
      fd.append('faultType', f.type);
      fd.append('faultParams', JSON.stringify(faultParamsFor(f)));
    }
    const res = await fetch(BASE + '/calls', { method: 'POST', headers: authHeaders(), body: fd });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, body?.error ?? `http_${res.status}`, body?.message ?? `Upload failed (${res.status}).`);
    return body;
  },
};

// ---- Dashboard types + helpers ----

export interface MySummary {
  total_calls: number; failures: number; in_flight: number; failure_rate: number;
  avg_latency_s: number; total_cost_usd: number; sla_target_rate: number;
  daily_used: number; daily_limit: number; max_upload_bytes: number;
}
export interface CaseRow {
  id: string; created_at: string; status: string; cause_of_death: string | null;
  stt_provider: string | null; failover: boolean; cost_usd: number;
  injected_fault: string | null; source: string; sample_id: string | null;
  intent: string | null; difficulty: string | null;
}
export interface StageRow { stage: 'stt' | 'llm' | 'tts' | 'analysis'; provider: string | null; latency_s: number; cost_usd: number; status: string; confidence: number | null }
export interface Autopsy { cause?: string; chain?: string; factors?: string; recommendation?: string }
export interface CaseDetail extends Omit<CaseRow, 'cost_usd'> {
  finished: boolean; confidence: number | null; duration_s: number | null; cost_usd: number;
  transcript: string | null; stages: StageRow[]; has_reply_audio: boolean; autopsy: Autopsy | null;
  analysis: any | null;
}
export interface SampleRow {
  id: string; label: string; group: string; category: string | null; level: number | null; featured: boolean;
  speaker: string | null; environment: string | null; tags: string[];
  summary: string | null; challenge: string | null; says: string | null; duration_s: number | null; url: string;
}
export interface FaultChoice {
  type: 'none' | 'bad_stt' | 'hallucination' | 'tts_glitch' | 'timeout' | 'user_hangup' | 'network_drop' | 'exception';
  stage?: 'stt' | 'llm' | 'tts'; corruptionPct?: number; intensity?: 'mild' | 'aggressive'; temperature?: number; truncatePct?: number; extraDelayMs?: number;
}

function faultParamsFor(f: FaultChoice): Record<string, unknown> {
  switch (f.type) {
    case 'bad_stt': return { bad_stt: { corruptionPct: f.corruptionPct ?? 60, stride: 4 } };
    case 'hallucination': return { hallucination: { intensity: f.intensity ?? 'aggressive', temperature: f.temperature ?? 0.9 } };
    case 'tts_glitch': return { tts_glitch: { truncatePct: f.truncatePct ?? 30, injectNulls: true } };
    case 'timeout': return { timeout: { stage: f.stage ?? 'llm', extraDelayMs: f.extraDelayMs ?? 3000 } };
    case 'user_hangup': return { user_hangup: { stage: f.stage ?? 'stt' } };
    case 'network_drop': return { network_drop: { stage: f.stage ?? 'stt' } };
    case 'exception': return { exception: { stage: f.stage ?? 'stt' } };
    default: return {};
  }
}

// The backend writes the postmortem as four "## Heading" sections.
function parseAutopsy(text: string | null | undefined): Autopsy | null {
  if (!text) return null;
  const out: Autopsy = {};
  for (const chunk of text.split(/^##\s+/m).map((c) => c.trim()).filter(Boolean)) {
    const [head, ...rest] = chunk.split('\n');
    const body = rest.join('\n').trim();
    const h = head.trim().toLowerCase();
    if (h.startsWith('cause')) out.cause = body;
    else if (h.startsWith('chain')) out.chain = body;
    else if (h.startsWith('contributing')) out.factors = body;
    else if (h.startsWith('recommend')) out.recommendation = body;
  }
  return Object.keys(out).length ? out : null;
}
