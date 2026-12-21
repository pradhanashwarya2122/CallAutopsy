import { redactDeep } from '../redaction/piiRedactor.js';
import { judge, type Fact, type Judgement, type JudgeLlm } from './judge.js';
import { measure, toTurns } from './measure.js';
import type { CallTranscript } from './transcribe.js';
import type { BotReport, Issue, IssueType, Side, Turn } from './types.js';

export type BotSpeaker = 'auto' | 'first' | 'second' | 'left' | 'right';

// Which problem leads the report when several are equally serious: causes before consequences (a bot that talks over the caller then misses the request).
const ORDER: IssueType[] = ['invented_answer', 'repeated', 'misheard', 'talked_over', 'wrong_action', 'reply_cut_off', 'dead_air', 'connection_drop', 'caller_gave_up'];

function chosenVoice(turns: Turn[], choice: BotSpeaker, speakers: string): number | null {
  if (choice === 'auto') return null;
  if (speakers === 'channels' && (choice === 'left' || choice === 'right')) return choice === 'left' ? 0 : 1;
  const order = [...new Set(turns.map((t) => t.voice))];
  if (choice === 'first' || choice === 'left') return order[0] ?? null;
  return order[1] ?? null;
}

export async function buildReport(t: CallTranscript, facts: Fact[], choice: BotSpeaker, llm?: JudgeLlm | null): Promise<{ report: BotReport; llmCostUsd: number }> {
  return finish(toTurns(t.words), t, facts, choice, llm);
}

// Runs the checks again on a stored transcript: after the company facts change, or when bot and caller were mixed up. Nothing is
// transcribed again.
export async function recheck(old: BotReport, facts: Fact[], choice: BotSpeaker, llm?: JudgeLlm | null) {
  const notes = old.checks.notes.filter((n) => !n.startsWith('AI ') && !n.startsWith('The caller did not get') && !n.startsWith('Only one voice'));
  return finish(old.turns, { duration: old.stats.duration_s, speakers: old.checks.speakers, provider: old.stt_provider as any, costUsd: old.stt_cost_usd, notes }, facts, choice, llm);
}

async function finish(source: Turn[], t: Pick<CallTranscript, 'duration' | 'speakers' | 'provider' | 'costUsd' | 'notes'>, facts: Fact[], choice: BotSpeaker, llm?: JudgeLlm | null): Promise<{ report: BotReport; llmCostUsd: number }> {
  const notes = [...t.notes];
  let turns = source.map((x) => ({ ...x, who: 'unknown' as Side }));
  const single = new Set(turns.map((x) => x.voice)).size < 2;
  let ai: 'ok' | 'failed' = 'ok';
  let j: Judgement = { botVoice: null, summary: '', goal: null, goal_met: 'unclear', issues: [], dropped: 0, costUsd: 0 };

  if (single) notes.push('Only one voice was found. This check needs a recording with both the bot and the caller.');
  else {
    const known = chosenVoice(turns, choice, t.speakers);
    try {
      j = await judge(turns, facts, known, llm);
    } catch (e) {
      console.error('[botcheck] judge:', (e as Error).message);
      ai = 'failed';
      notes.push('AI checks could not run, so only timing problems were looked for. Run the check again in a minute.');
      j.botVoice = known;
    }
    const bot = j.botVoice ?? turns[0].voice; // bots nearly always speak first
    turns = turns.map((x) => ({ ...x, who: x.voice === bot ? 'bot' : 'caller' }));
    j.botVoice = bot;
  }

  const m = single ? { issues: [] as Issue[], replyTimes: [] as number[] } : measure(turns, t.duration, t.speakers === 'channels');
  const rank = (i: Issue) => (i.severity === 'serious' ? 0 : 100) + ORDER.indexOf(i.type);
  const issues = [...m.issues, ...j.issues].sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  const verdict: BotReport['verdict'] = issues.some((i) => i.severity === 'serious') ? 'problem' : single || ai === 'failed' ? 'incomplete' : issues.length || j.goal_met === 'no' ? 'minor' : 'healthy';
  if (verdict === 'minor' && !issues.length) notes.push('The caller did not get what they wanted, but no specific mistake by the bot was found. Worth a listen.');
  const talk = (who: Side) => turns.filter((x) => x.who === who).reduce((n, x) => n + (x.end - x.start), 0);
  const sorted = [...m.replyTimes].sort((a, b) => a - b);
  const r1 = (n: number) => Math.round(n * 10) / 10;

  return {
    llmCostUsd: j.costUsd,
    report: redactDeep({
      version: 1 as const,
      verdict,
      category: verdict === 'problem' ? issues[0].type : verdict === 'incomplete' ? 'incomplete' as const : 'ok' as const,
      summary: j.summary || (single ? 'This recording has only one voice, so the bot could not be checked.' : ''),
      goal: j.goal, goal_met: j.goal_met, issues, turns,
      stats: { duration_s: r1(t.duration), bot_talk_s: r1(talk('bot')), caller_talk_s: r1(talk('caller')), replies: sorted.length, median_reply_s: sorted.length ? r1(sorted[Math.floor(sorted.length / 2)]) : null, slowest_reply_s: sorted.length ? r1(sorted[sorted.length - 1]) : null },
      checks: { speakers: t.speakers, ai, facts: facts.length, notes },
      bot_voice: j.botVoice, stt_provider: t.provider, stt_cost_usd: t.costUsd,
    }),
  };
}
