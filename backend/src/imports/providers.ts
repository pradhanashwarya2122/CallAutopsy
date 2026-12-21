import { createHmac } from 'node:crypto';
import { decrypt, safeEqual } from '../auth/secrets.js';
import { query } from '../db/client.js';
import { DownloadError, downloadAudio } from '../net/safeFetch.js';

export type Provider = 'twilio' | 'vapi' | 'retell';
export const PROVIDERS: Provider[] = ['twilio', 'vapi', 'retell'];
export interface RecordingSource { url?: string; provider?: Provider; externalId?: string }

// What each provider needs from the customer, in the order the form shows it.
export const CREDENTIALS: Record<Provider, { key: string; pattern: RegExp; label: string }[]> = {
  twilio: [{ key: 'accountSid', pattern: /^AC[0-9a-f]{32}$/i, label: 'Account SID (starts with AC)' }, { key: 'authToken', pattern: /^[0-9a-f]{32}$/i, label: 'Auth Token (32 characters)' }],
  vapi: [{ key: 'apiKey', pattern: /^[\w-]{20,200}$/, label: 'private API key' }],
  retell: [{ key: 'apiKey', pattern: /^[\w-]{10,200}$/, label: 'API key' }],
};

export interface Incoming { externalId: string; url?: string; title: string }

// Twilio signs the exact webhook address plus every form field, sorted by name.
export function twilioSignature(token: string, url: string, params: Record<string, string>): string {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha1', token).update(data, 'utf8').digest('base64');
}
// Retell signs the raw body plus a timestamp in milliseconds; more than five minutes old is refused.
export function verifyRetell(key: string, raw: Buffer, header: string, now = Date.now()): boolean {
  const m = /^v=(\d+),d=([0-9a-f]+)$/i.exec(header);
  if (!m || Math.abs(now - Number(m[1])) > 5 * 60_000) return false;
  return safeEqual(createHmac('sha256', key).update(raw).update(m[1]).digest('hex'), m[2].toLowerCase());
}

// Turns a provider's webhook into "this call has a recording", or null for events that are not about a finished recording.
export function readEvent(provider: Provider, body: any, accountSid?: string): Incoming | null {
  if (provider === 'twilio') {
    if (body?.RecordingStatus && body.RecordingStatus !== 'completed') return null;
    if (!/^RE[0-9a-f]{32}$/i.test(body?.RecordingSid ?? '') || (accountSid && body.AccountSid !== accountSid)) return null;
    // Built from the ids, never from the address in the request, because the account's credentials are sent there.
    return { externalId: body.RecordingSid, url: `https://api.twilio.com/2010-04-01/Accounts/${body.AccountSid}/Recordings/${body.RecordingSid}`, title: `Twilio call ${String(body.CallSid ?? body.RecordingSid).slice(-6)}` };
  }
  if (provider === 'vapi') {
    const m = body?.message;
    if (m?.type !== 'end-of-call-report' || !/^[\w-]{8,64}$/.test(m.call?.id ?? '')) return null;
    return { externalId: m.call.id, title: `Vapi call ${String(m.call.id).slice(-6)}` };
  }
  const c = body?.call;
  if (!['call_ended', 'call_analyzed'].includes(body?.event) || !/^[\w-]{6,80}$/.test(c?.call_id ?? '')) return null;
  const url = c.scrubbed_recording_multi_channel_url || c.recording_multi_channel_url || c.scrubbed_recording_url || c.recording_url;
  return typeof url === 'string' && url ? { externalId: c.call_id, url, title: `Retell call ${String(c.call_id).slice(-6)}` } : null;
}

const extOf = (type: string, buf: Buffer): string => {
  if (buf.toString('ascii', 0, 4) === 'RIFF') return 'wav';
  if (buf.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  if (buf.toString('ascii', 0, 4) === 'fLaC') return 'flac';
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'm4a';
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  if (buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return 'mp3';
  throw new DownloadError(/html|json|text/.test(type) ? 'That link opens a web page, not an audio file. Use a direct link to the recording.' : 'That file is not a supported audio format.');
};

export async function fetchRecording(ws: string, s: RecordingSource, maxBytes: number): Promise<{ buf: Buffer; ext: string }> {
  const get = async (url: string, headers?: Record<string, string>) => {
    const r = await downloadAudio(url, { maxBytes, headers });
    return { buf: r.buf, ext: extOf(r.contentType, r.buf) };
  };
  if (!s.provider) return get(s.url!);
  if (s.provider === 'retell') return get(s.url!); // the link is already signed
  const { rows } = await query('SELECT credentials FROM integrations WHERE workspace_id=$1 AND provider=$2', [ws, s.provider]);
  if (!rows[0]) throw new DownloadError('This import was disconnected before the recording was downloaded.');
  const c = JSON.parse(await decrypt(rows[0].credentials));
  // Two channels first (one person on each gives far better results), then the ordinary mix.
  const tries: [string, Record<string, string>][] = s.provider === 'twilio'
    ? ['.wav?RequestedChannels=2', '.wav'].map((x) => [s.url! + x, { Authorization: `Basic ${Buffer.from(`${c.accountSid}:${c.authToken}`).toString('base64')}` }])
    : ['stereo-recording', 'mono-recording'].map((x) => [`https://api.vapi.ai/call/${encodeURIComponent(s.externalId!)}/${x}`, { Authorization: `Bearer ${c.apiKey}` }]);
  try { return await get(...tries[0]); } catch { return get(...tries[1]); }
}
