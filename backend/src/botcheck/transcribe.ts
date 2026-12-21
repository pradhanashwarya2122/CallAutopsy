import { createClient } from '@deepgram/sdk';
import 'dotenv/config';
import { transcribeWithWhisper } from '../pipeline/stt/whisper.js';
import { sttCost } from '../cost/pricing.js';
import { readPcm16 } from '../analysis/audioIO.js';
import { extractFramesAsync } from '../analysis/prosody.js';
import { diarize } from '../analysis/diarize.js';
import type { Word } from './types.js';

export interface CallTranscript { words: Word[]; duration: number; speakers: 'channels' | 'voices' | 'single'; provider: 'deepgram' | 'whisper'; costUsd: number; notes: string[] }

const deepgram = process.env.DEEPGRAM_API_KEY ? createClient(process.env.DEEPGRAM_API_KEY) : null;
const TIMEOUT_MS = 180_000;
const timed = <T>(p: Promise<T>, label: string): Promise<T> => {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<T>((_, no) => { t = setTimeout(() => no(new Error(`${label} timed out`)), TIMEOUT_MS); })]).finally(() => clearTimeout(t));
};

// How many channels the file declares: WAV from its header, MP3 from its first frame. Anything else is treated as one.
export function channelCount(buf: Buffer): number {
  if (buf.length > 24 && buf.toString('ascii', 0, 4) === 'RIFF') {
    for (let pos = 12; pos + 12 <= buf.length;) {
      if (buf.toString('ascii', pos, pos + 4) === 'fmt ') return buf.readUInt16LE(pos + 10);
      const size = buf.readUInt32LE(pos + 4);
      pos += 8 + size + (size % 2);
    }
    return 1;
  }
  let i = 0;
  if (buf.toString('ascii', 0, 3) === 'ID3' && buf.length > 10) i = 10 + ((buf[6] & 0x7f) << 21 | (buf[7] & 0x7f) << 14 | (buf[8] & 0x7f) << 7 | (buf[9] & 0x7f));
  for (const stop = Math.min(buf.length - 4, i + 65536); i < stop; i += 1) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe6) === 0xe2 && (buf[i + 2] & 0xf0) !== 0xf0 && (buf[i + 2] & 0x0c) !== 0x0c) return buf[i + 3] >> 6 === 3 ? 1 : 2;
  }
  return 1;
}

const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
export function similarity(a: string, b: string): number {
  const x = tokens(a); const y = tokens(b);
  if (!x.length || !y.length) return 0;
  const left = new Map<string, number>();
  for (const t of x) left.set(t, (left.get(t) ?? 0) + 1);
  let same = 0;
  for (const t of y) { const n = left.get(t) ?? 0; if (n > 0) { same += 1; left.set(t, n - 1); } }
  return (2 * same) / (x.length + y.length);
}

const wordsOf = (alt: any, voice?: number): (Word & { confidence: number; raw?: number })[] => (alt?.words ?? []).map((w: any) => ({
  text: w.punctuated_word || w.word, start: Number(w.start) || 0, end: Number(w.end) || 0, voice: voice ?? 0, confidence: w.confidence ?? 0, raw: typeof w.speaker === 'number' ? w.speaker : undefined,
}));

export async function transcribeCall(audio: Buffer, ext: string, language: 'en' | 'multi' = 'en'): Promise<CallTranscript> {
  const notes: string[] = [];
  const stereo = channelCount(audio) >= 2;
  if (deepgram) {
    try {
      const { result, error } = await timed(deepgram.listen.prerecorded.transcribeFile(audio, {
        model: 'nova-3', language, smart_format: true, punctuate: true, diarize: true, ...(stereo ? { multichannel: true } : {}),
      }), 'Transcription');
      if (error) throw error;
      const channels = result?.results?.channels ?? [];
      const duration = Number(result?.metadata?.duration ?? 0);
      const costUsd = sttCost('deepgram', duration) * Math.max(1, channels.length);
      const texts = channels.map((c: any) => c.alternatives?.[0]?.transcript ?? '');
      // One person per channel. Many "stereo" files are one mixed recording copied to both sides, so identical channels do not count.
      if (channels.length >= 2 && tokens(texts[0]).length && tokens(texts[1]).length && similarity(texts[0], texts[1]) < 0.7) {
        return { words: [...wordsOf(channels[0].alternatives?.[0], 0), ...wordsOf(channels[1].alternatives?.[0], 1)].sort((a, b) => a.start - b.start), duration, speakers: 'channels', provider: 'deepgram', costUsd, notes };
      }
      const fullest = channels.reduce((best: any, c: any, i: number) => (tokens(texts[i]).length > tokens(best?.alternatives?.[0]?.transcript ?? '').length ? c : best), channels[0]);
      return { ...(await separate(wordsOf(fullest?.alternatives?.[0]), audio, notes)), duration, provider: 'deepgram', costUsd, notes };
    } catch (e) {
      notes.push('The main transcription service failed, so a backup was used.');
      console.error('[botcheck] deepgram:', (e as Error).message);
    }
  }
  const w = await timed(transcribeWithWhisper(audio, `audio.${/^[a-z0-9]{1,5}$/i.test(ext) ? ext : 'wav'}`), 'Transcription');
  const words = w.words.map((x) => ({ text: x.word, start: x.start ?? 0, end: x.end ?? 0, voice: 0, confidence: x.confidence }));
  return { ...(await separate(words, audio, notes)), duration: w.audioDurationSec, provider: 'whisper', costUsd: sttCost('whisper', w.audioDurationSec), notes };
}

// Voice labels often change a word or two early or late. People change at sentence ends, so a change in mid-sentence moves to the
// nearest sentence end within three words, unless there is a real pause at the change itself.
export function snapToSentences(words: Word[]) {
  const ends = (i: number) => i >= 0 && /[.?!]["')]*$/.test(words[i].text);
  for (let k = 1; k < words.length; k += 1) {
    if (words[k].voice === words[k - 1].voice || ends(k - 1) || words[k].start - words[k - 1].end > 0.5) continue;
    for (const d of [1, 2, 3]) {
      if (ends(k - 1 + d) && words.slice(k, k + d).every((w) => w.voice === words[k].voice)) { for (let x = k; x < k + d; x += 1) words[x].voice = words[k - 1].voice; break; }
      if (ends(k - 1 - d) && words.slice(k - d, k).every((w) => w.voice === words[k - 1].voice)) { for (let x = k - d; x < k; x += 1) words[x].voice = words[k].voice; break; }
    }
  }
}

// Two people on one track: the recognizer's speaker labels, cross-checked against voice pitch when the audio can be read.
async function separate(words: (Word & { confidence: number; raw?: number })[], audio: Buffer, notes: string[]): Promise<{ words: Word[]; speakers: 'voices' | 'single' }> {
  let frames = null;
  try { const pcm = readPcm16(audio); if (pcm) frames = await extractFramesAsync(pcm); } catch { /* unreadable audio: labels only */ }
  const d = diarize(words.map((w) => ({ word: w.text, confidence: w.confidence, start: w.start, end: w.end, speaker: w.raw })), frames);
  let last = 0;
  const out: Word[] = [];
  words.forEach((w, i) => {
    const a = d.words[i];
    if (a?.background) return;
    last = a?.speaker ?? last;
    out.push({ text: w.text, start: w.start, end: w.end, voice: last });
  });
  snapToSentences(out);
  const voices = new Set(out.map((w) => w.voice)).size;
  if (voices > 1) notes.push('Both people are on one audio track, so who said what is worked out from their voices and can occasionally be wrong. Talking over each other cannot be measured on one track. A two-channel (stereo) recording fixes both.');
  return { words: out, speakers: voices > 1 ? 'voices' : 'single' };
}
