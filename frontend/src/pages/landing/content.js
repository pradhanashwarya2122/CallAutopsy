// Everything the landing page says and the measured figures it shows. Per-fault values in F are medians of injected runs, 2026-09-30.

// Landing page. Every figure is measured on the live pipeline: the per-fault values in F are medians of injected runs
// (n is shown on the card), the A/B and recorded-run figures come from lib/landingData.js, measured 2026-09-30.

export const NAV = [
  { id: 'check', label: 'Check a call' },
  { id: 'product', label: 'Simulator' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'use-cases', label: 'Compare' },
  { id: 'everything', label: 'Features' },
];

export const STG = ['STT', 'LLM', 'TTS'];
export const PROV = ['Deepgram', 'OpenAI', 'OpenAI'];

// Median of the injected runs in the workspace's call history (Postgres, 2026-09-30); n = runs behind each value.
//   s   stage where the cause sits (0 STT, 1 LLM, 2 TTS)            st   median stage times [STT, LLM, TTS] in seconds
//   l   seconds until the failing stage finished                     lat  median pipeline time, STT + LLM + TTS
//   c   the detector's fixed confidence (0-100). It is the value of the rule that fired, not a probability.
//   after  whether the stages after the failing one still ran
export const F = [
  { k: 'bad_stt', n: 'Bad STT', s: 0, c: 90, cost: 0.00225, st: [0.84, 0.82, 1.53], l: 0.84, lat: 3.43, N: 38, after: 'ran', p: 'Corrupt 100% of the audio frames', w: 'Transcript no longer matches the audio', x: 'STT confidence below its threshold', ev: ['Average STT confidence fell below the provider threshold', 'The transcript drifted from what was said', 'LLM and TTS still ran on the damaged transcript'], r: 'Add domain vocabulary to the STT model, or ask the caller to repeat when confidence is low.' },
  { k: 'hallucination', n: 'Hallucination', s: 1, c: 85, cost: 0.009659, st: [0.4, 1.72, 2.98], l: 2.12, lat: 5.22, N: 17, after: 'ran', p: 'Aggressive prompt, temperature 0.9', w: 'Reply states things the question never supported', x: 'reply not supported by the question', ev: ['A second model judged the reply unsupported by the question', 'Caught in 17 of 33 injected runs: the model does not always invent', 'Checked after the time rule, so a slow reply is called a timeout first'], r: 'Add grounding validation before the reply is voiced.' },
  { k: 'timeout', n: 'Timeout', s: 1, c: 95, cost: 0.004572, st: [0.85, 12.03, 1.79], l: 12.88, lat: 15.02, N: 30, after: 'ran', p: 'LLM delayed 3 s past its 8 s limit', w: 'LLM passed its 8 s limit', x: 'stage past its limit', ev: ['The LLM stage ran 12.0 s; its limit is 8 s', 'STT finished in 0.85 s, so it is cleared', 'TTS still ran afterwards (1.8 s)'], r: 'Stream the reply and play a filler line while the model thinks.' },
  { k: 'tts_glitch', n: 'TTS glitch', s: 2, c: 80, cost: 0.003685, st: [0.82, 1.14, 1.4], l: 3.36, lat: 3.59, N: 22, after: 'ran', p: 'Keep 30% of the reply text', w: 'Synthesized audio does not match the reply', x: 'audio length does not fit the text', ev: ['The synthesized audio length did not match the reply text', 'STT and LLM finished normally', 'TTS ran 1.4 s'], r: 'Check the audio length against the text and retry synthesis once.' },
  { k: 'network_drop', n: 'Network drop', s: 0, c: 100, cost: 0.000165, st: [0, 0, 0], l: 0, lat: 0, N: 24, after: 'skip', p: 'Connection dropped at the STT stage', w: 'Connection closed before the stage could answer', x: 'websocket closed', ev: ['A websocket close event was received', 'The STT stage ended in an error at once', 'LLM and TTS were never reached'], r: 'Retry with backoff and fail over to a second region.' },
  { k: 'user_hangup', n: 'User hangup', s: 0, c: 100, cost: 0.000174, st: [0, 0, 0], l: 0, lat: 0, N: 24, after: 'skip', p: 'Caller cancels at the STT stage', w: 'Caller left before the call could finish', x: 'caller cancelled', ev: ['A user cancellation signal was received', 'The STT stage stopped at once', 'LLM and TTS never ran'], r: 'Shorten the time to first audio and add a filler phrase while the model thinks.' },
  { k: 'exception', n: 'Exception', s: 0, c: 95, cost: 0.000183, st: [0, 0, 0], l: 0, lat: 0, N: 29, after: 'skip', p: 'Null payload at the STT stage', w: 'Unhandled error inside the stage', x: 'unhandled error', ev: ['An unhandled error was caught in the stage', 'The STT stage ended in an error', 'LLM and TTS never ran'], r: 'Catch stage errors, log the payload and return a safe reply.' },
];

// The animation replays a failure in at most ANIM_MAX seconds; a longer real failure (a 13 s timeout) is sped up and labelled.
const ANIM_MAX = 4.5;

export const animOf = (f) => Math.max(0.6, Math.min(f.l, ANIM_MAX));
export const spanOf = (f) => Math.max(3, Math.ceil(f.lat));

export const WALK = [
  { t: 'Inject a failure', d: 'Pick one of seven faults to inject.' },
  { t: 'Run a voice call', d: 'Audio moves through STT, LLM and TTS.' },
  { t: 'Watch it break', d: 'The failing stage shows up in the timings.' },
  { t: 'Read the autopsy', d: 'Cause, evidence, cost and a suggested fix.' },
];

export const EVIDENCE = [
  ['Audio', '“Hi. I’m calling because I was charged twice for the same order.” A 15 s demo call, timeout injected.'],
  ['Transcript', 'Deepgram heard 33 words at 0.999 average confidence, so speech-to-text is cleared.'],
  ['LLM stage', 'gpt-4o-mini took 13.350 s. The stage limit is 8 s.'],
  ['TTS stage', 'Text-to-speech still ran (4.191 s), so the failure shows only in the timings.'],
  ['Verdict', 'Timeout in the LLM stage. Rule confidence 0.95: a fixed value, not a probability.'],
];

export const USE_CASES = [
  { t: 'Compare speech-to-text', d: 'Deepgram vs Whisper on the same clip, with or without a fault.' },
  { t: 'Compare AI models', d: 'gpt-4o-mini vs gpt-4o, with failures and cost per call side by side.' },
  { t: 'Regression check', d: 'Run the same demo call again after a config change.' },
  { t: 'Resilience testing', d: 'See which injected fault hurts your stack most.' },
];

export const STUDIES = [
  { t: 'Fast and cheap vs premium', d: 'Deepgram with gpt-4o-mini against Whisper with gpt-4o. Run 3 calls per side, read the verdict, and decide if the premium stack earns its price.', m: '3 runs per side: 4.1 s vs 5.7 s, $0.0036 vs $0.0050' },
  { t: 'Hallucination is the hard one', d: 'Force fabricated answers and see how often the classifier catches them. It depends on the model actually inventing something, and on the reply not being slow first.', m: 'caught in 17 of 33 injected runs' },
  { t: 'Timeout autopsy', d: 'Delay a stage past its limit and use the timings to see which stage gave out first.', m: 'LLM 12.0 s against an 8 s limit (median of 30 runs)' },
];

// What the bot-call check listens for (backend/src/botcheck).
export const NINE = [
  ['Misheard the caller', 'Wrong number, name or date.'],
  ['Made up an answer', 'A price or policy your own facts contradict.'],
  ['Did the wrong thing', 'Cancelled when asked to pause.'],
  ['Went silent', 'Timed to a tenth of a second.'],
  ['Stuck in a loop', 'The same question, again and again.'],
  ['Talked over the caller', 'Kept going when the caller spoke up.'],
  ['Cut off, dropped, or given up on', 'Half a reply, a lost line, a caller who left.'],
];

export const FEATURES = [
  ['Company facts', 'Paste your policies, prices and FAQ. Answers are checked against them, with both shown side by side.', '/bot?tab=facts'],
  ['Automatic import', 'Connect Twilio, Vapi or Retell and every finished call is checked by itself.', '/bot?tab=import'],
  ['API', 'Send a file or a link from your own system and read the report back.', '/bot?tab=import'],
  ['Alerts', 'A Slack or email message when a call goes badly, and a summary every Monday.', '/ops'],
  ['Teams', 'Invite colleagues to a shared workspace, as owners or members.', '/account'],
  ['Your data, your call', 'Calls expire after 90 days by default. Delete one, or everything, whenever you like.', '/privacy'],
  ['Outage drills', 'Knock the main speech service offline and watch the backup take over.', '/ops?tab=queue'],
  ['Suggested fixes', 'When the same failure keeps coming back, get one concrete change to try.', '/ops?tab=healing'],
  ['Measured accuracy', 'Known faults go in, and you see how often the simulator names the right one.', '/analyze'],
];

export const hex = (n) => ((n * 2654435761) >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 8);
export const money = (v) => '$' + v.toFixed(6);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
export const LANES = { bot: [[0.9, 3.8], [6.7, 12.1, 'bad'], [14.7, 18.9]], caller: [[3.9, 6.3], [12.5, 14.6], [19.4, 20.7]] };
