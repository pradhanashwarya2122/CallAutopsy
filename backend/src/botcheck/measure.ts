import { similarity } from './transcribe.js';
import type { Issue, Side, Turn, Word } from './types.js';

// Everything here is timed or counted from the recording. No model is involved, so the same call always gives the same answer.
export const LIMITS = { splitGap: 1.2, slow: 4, verySlow: 7, overlap: 0.6, keepTalking: 1.5, repeats: 3 };

const UNFINISHED = new Set(['the', 'a', 'an', 'and', 'but', 'or', 'to', 'of', 'for', 'with', 'my', 'your', 'i', 'by', 'from', 'at', 'in', 'on', 'so', 'because', 'if', "i'm", 'we', 'our', 'their', 'than', 'as', 'is', 'are', 'was', 'be', 'about', 'into']);
const s1 = (n: number) => `${n.toFixed(1)}s`;
const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;

// Runs of words by one voice. A pause splits a run even when the same person continues: "When will it be back? ... Hello?" is two.
export function toTurns(words: Word[], sides: Map<number, Side> = new Map()): Turn[] {
  const open = new Map<number, Turn>();
  const turns: Turn[] = [];
  let lastVoice: number | null = null;
  for (const w of [...words].sort((a, b) => a.start - b.start)) {
    const t = open.get(w.voice);
    const others = [...open.values()].some((o) => o.voice !== w.voice && t && o.start > t.start && o.end - o.start > 0.8 && o.end < w.start);
    if (t && w.start - t.end < LIMITS.splitGap && !others && (lastVoice === w.voice || w.start - t.end < 0.6)) {
      t.text += ` ${w.text}`; t.end = Math.max(t.end, w.end);
    } else {
      const n: Turn = { voice: w.voice, who: sides.get(w.voice) ?? 'unknown', start: w.start, end: w.end, text: w.text };
      open.set(w.voice, n); turns.push(n);
    }
    lastVoice = w.voice;
  }
  return turns.sort((a, b) => a.start - b.start);
}

export interface Measured { issues: Issue[]; replyTimes: number[] }

export function measure(turns: Turn[], duration: number, overlapVisible: boolean): Measured {
  const issues: Issue[] = [];
  const replyTimes: number[] = [];

  // Silence after the caller stops, until anyone speaks again. After the bot has spoken it is the caller's turn, so that is not the bot's delay.
  turns.forEach((t, i) => {
    if (t.who !== 'caller') return;
    const next = turns.slice(i + 1).find((x) => x.end > t.end);
    const until = next ? next.start : duration;
    if (turns.some((x) => x !== t && x.who === 'bot' && x.start <= t.end && x.end > t.end)) return; // the bot is already talking
    const gap = until - t.end;
    if (next?.who === 'bot' && gap >= 0) replyTimes.push(gap);
    if (gap < LIMITS.slow || (!next && gap < LIMITS.verySlow)) return;
    issues.push({
      type: 'dead_air', severity: gap >= LIMITS.verySlow || next?.who !== 'bot' ? 'serious' : 'minor', at: t.end, turn: i, source: 'measured', quote: t.text,
      what: !next ? `The bot never answered. The recording runs for another ${s1(gap)} with nobody speaking.`
        : next.who === 'caller' ? `The bot stayed silent for ${s1(gap)} until the caller spoke again.`
        : `The bot took ${s1(gap)} to answer. Callers expect a reply within about 2 seconds.`,
      fix: 'Check how long the speech, AI and lookup steps take, and have the bot say something like "One moment, I\'m checking" while it works.',
    });
  });

  // The recording stops in the middle of the caller's sentence: no closing punctuation, and a last word nobody ends a sentence on.
  const end = turns[turns.length - 1];
  if (end?.who === 'caller' && !/[.?!]["')]*$/.test(end.text.trim()) && UNFINISHED.has(end.text.trim().split(/\s+/).pop()!.toLowerCase().replace(/[^a-z']/g, ''))) issues.push({
    type: 'connection_drop', severity: 'serious', at: end.end, turn: turns.length - 1, quote: end.text, source: 'measured',
    what: "The call ended in the middle of the caller's sentence.",
    fix: 'Look at the phone provider\'s log for this call, and have the bot call back or send a text when a call drops.',
  });

  // The same sentence again and again. Exact position of every repeat is known, so the last one is the one shown.
  const lines = turns.flatMap((t, i) => (t.who !== 'bot' ? [] : (t.text.match(/[^.?!]+[.?!]*/g) ?? []).map((x) => x.trim()).filter((x) => wordCount(x) >= 4).map((text) => ({ text, i }))));
  const used = new Set<number>();
  let worst: { text: string; at: number[] } | null = null;
  lines.forEach((a, x) => {
    if (used.has(x)) return;
    const same = lines.map((b, y) => ({ b, y })).filter(({ b, y }) => y >= x && !used.has(y) && similarity(a.text, b.text) >= 0.85);
    same.forEach(({ y }) => used.add(y));
    if (same.length >= 2 && same.length > (worst?.at.length ?? 0)) worst = { text: a.text, at: same.map(({ b }) => b.i) };
  });
  if (worst) {
    const w = worst as { text: string; at: number[] };
    const last = w.at[w.at.length - 1];
    if (w.at.length >= LIMITS.repeats || w.at[1] - w.at[0] <= 2) issues.push({
      type: 'repeated', severity: w.at.length >= LIMITS.repeats ? 'serious' : 'minor', at: turns[last].start, turn: last, quote: w.text, source: 'measured',
      what: `The bot said the same thing ${w.at.length} times.`,
      fix: 'After two failed attempts, ask in a different way or hand over to a person.',
    });
  }

  // Both talking at once. Only recordings with one person per channel show this reliably.
  const over: { i: number; len: number; late: boolean }[] = [];
  if (overlapVisible) turns.forEach((b, i) => {
    if (b.who !== 'bot') return;
    for (const c of turns) {
      if (c.who !== 'caller' || wordCount(c.text) < 3) continue;
      const len = Math.min(b.end, c.end) - Math.max(b.start, c.start);
      if (len < LIMITS.overlap) continue;
      if (b.start > c.start && wordCount(b.text) >= 3) over.push({ i, len, late: true }); // the bot started while the caller was talking
      else if (b.start <= c.start && b.end - c.start >= LIMITS.keepTalking) over.push({ i, len, late: false }); // the caller spoke up and the bot carried on
    }
  });
  if (over.length) {
    const top = over.reduce((a, b) => (b.len > a.len ? b : a));
    const times = new Set(over.map((o) => o.i)).size;
    issues.push({
      type: 'talked_over', severity: times >= 2 || top.len >= 1.5 ? 'serious' : 'minor', at: turns[top.i].start, turn: top.i, quote: turns[top.i].text, source: 'measured',
      what: `${top.late ? 'The bot started talking while the caller was still speaking' : 'The bot kept talking when the caller spoke up'}, for ${s1(top.len)}${times > 1 ? `. It happened ${times} times` : ''}.`,
      fix: 'Turn on interruption handling (often called barge-in) so the bot stops as soon as the caller speaks, and wait a little longer before replying.',
    });
  }
  return { issues, replyTimes };
}
