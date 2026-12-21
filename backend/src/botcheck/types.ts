export type Side = 'bot' | 'caller' | 'unknown';
export type IssueType =
  | 'misheard' | 'invented_answer' | 'wrong_action' | 'dead_air' | 'repeated'
  | 'talked_over' | 'reply_cut_off' | 'connection_drop' | 'caller_gave_up';

export interface Word { text: string; start: number; end: number; voice: number }
export interface Turn { voice: number; who: Side; start: number; end: number; text: string }

export interface Issue {
  type: IssueType;
  severity: 'serious' | 'minor';
  at: number;        // seconds into the recording
  turn: number;      // index into turns
  what: string;      // one plain sentence
  quote: string;     // exact words from that turn
  fact?: string;     // the company fact that says otherwise, word for word
  fix?: string;
  source: 'measured' | 'ai'; // timed from the audio, or judged by the model and checked against the transcript
}

export interface BotReport {
  version: 1;
  verdict: 'healthy' | 'minor' | 'problem' | 'incomplete';
  category: IssueType | 'ok' | 'incomplete';
  summary: string;
  goal: string | null;
  goal_met: 'yes' | 'partly' | 'no' | 'unclear';
  issues: Issue[];
  turns: Turn[];
  stats: { duration_s: number; bot_talk_s: number; caller_talk_s: number; replies: number; median_reply_s: number | null; slowest_reply_s: number | null };
  checks: { speakers: 'channels' | 'voices' | 'single'; ai: 'ok' | 'failed'; facts: number; notes: string[] };
  bot_voice: number | null;
  stt_provider: string;
  stt_cost_usd: number;
}
