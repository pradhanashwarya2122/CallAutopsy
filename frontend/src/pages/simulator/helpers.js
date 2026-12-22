import { ApiError } from '../../lib/api';

export const RING = { stt: '#0a84ff', llm: '#34c759', tts: '#af52de', analysis: '#ff9f0a' };
export const STAGE_ORDER = ['stt', 'llm', 'tts'];
export const COST_ORDER = ['stt', 'llm', 'tts', 'analysis'];
export const STAGE_NAME = { stt: 'Speech-to-text', llm: 'AI reply', tts: 'Text-to-speech', analysis: 'Call analysis' };
const CAUSE_STAGE = { bad_stt: 'stt', hallucination: 'llm', tts_glitch: 'tts' };

const CAUSE_META = {
  bad_stt: { label: 'Bad transcription', tone: 'amber', text: 'Speech-to-text output diverged from what was actually said.' },
  hallucination: { label: 'Hallucination', tone: 'red', text: 'The model stated details that were not grounded in what the caller said.' },
  tts_glitch: { label: 'TTS glitch', tone: 'red', text: 'The synthesized reply was truncated or contained artifacts.' },
  timeout: { label: 'Timeout', tone: 'amber', text: 'A pipeline stage exceeded its latency budget.' },
  user_hangup: { label: 'User hangup', tone: 'amber', text: 'The caller disconnected before the response completed.' },
  network_drop: { label: 'Network drop', tone: 'amber', text: 'The connection was lost mid-call.' },
  exception: { label: 'Exception', tone: 'red', text: 'An unhandled error interrupted the pipeline.' },
  unknown: { label: 'Unclassified failure', tone: 'red', text: 'The call failed but the classifier could not pin down why.' },
};

export const metaFor = (cause) =>
  CAUSE_META[cause] || { label: String(cause || 'Failure').replace(/_/g, ' '), tone: 'red', text: 'Failure detected in this call.' };

export const formatUsd = (n) => {
  const v = Number(n || 0);
  if (v === 0) return '$0.00';
  return v < 0.0001 ? '<$0.0001' : `$${v.toFixed(4)}`;
};

export const formatClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const validDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const whenShort = (iso) => {
  const d = validDate(iso);
  if (!d) return '—';
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const whenFull = (iso) => {
  const d = validDate(iso);
  return d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' }) : '—';
};

export const friendlyError = (e) =>
  e instanceof ApiError ? e.message : 'Could not reach the server. Check your connection and try again.';

// The stage that broke: the first stage that errored/timed out, else the stage the classifier blames.
export function stageOfFailure(detail) {
  if (!detail || !detail.cause_of_death) return null;
  const bad = detail.stages.find((s) => STAGE_ORDER.includes(s.stage) && s.status !== 'ok');
  return bad ? bad.stage : CAUSE_STAGE[detail.cause_of_death] || null;
}

export const prettyIntent = (x) => String(x || '').replace(/_/g, ' ');
