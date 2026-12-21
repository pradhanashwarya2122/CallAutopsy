// Every number here was measured on the real pipeline on 2026-09-30.
//   AB       : one live A/B run of the same call, 3 runs per side, decided by backend/src/abTesting/verdict.ts.
//   RECORDED : the demo calls as they ran live (backend/bench/results/regression-live.json).
// Change a value only by re-running the benchmark that produced it.

export const AB = {
  sample: 'call-1-clean-baseline',
  runs: 3,
  a: { name: 'Config A', stack: 'Deepgram + gpt-4o-mini', failed: 0, latency: 4.1, cost: 0.0036, wer: 0 },
  b: { name: 'Config B', stack: 'Whisper + gpt-4o', failed: 1, latency: 5.7, cost: 0.005, wer: 0 },
  headline: 'Config A is faster and cheaper, with no quality difference.',
  rows: [
    { label: 'Failed calls', a: '0 of 3', b: '1 of 3', counts: false, why: 'One failure in three runs is under the half-of-the-runs gap the rules require, so it is not counted.' },
    { label: 'Word error rate', a: '0%', b: '0%', counts: false, why: 'Both transcripts matched the script. The gap has to reach 3 points to count.' },
    { label: 'Pipeline time', a: '4.1 s', b: '5.7 s', counts: 'A', why: 'Every completed run of A beat every completed run of B.' },
    { label: 'Cost per call', a: '$0.0036', b: '$0.0050', counts: 'A', why: 'Every run of A cost less than every run of B.' },
  ],
  rules: [
    'A gap only counts if it is big enough to matter: 10% for time and cost, 3 points of word error, half the runs for failures.',
    'The runs must not overlap: the slowest run of the winner has to beat the fastest run of the loser.',
    'Each side needs at least 2 finished calls. Fewer gives "not enough runs".',
    'Quality outranks speed and cost. If each side wins a different quality measure, the answer is "no single winner".',
    'Time and cost come from completed calls only, so a call that died early cannot look cheap.',
  ],
};

// The 19 demo calls (15 recorded + 4 short clips) as they ran through the live pipeline on 2026-09-30
// (backend/bench/results/regression-live.json): [call, diagnosis, STT provider, seconds start to finish, cost in USD].
export const RECORDED = [["call-1", "ok", "deepgram", 6.8, 0.00313], ["call-2", "ok", "deepgram", 12.6, 0.00282], ["call-3", "ok", "deepgram", 6.6, 0.00404], ["call-4", "ok", "deepgram", 8.1, 0.00589], ["call-5", "ok", "deepgram", 12.6, 0.00447], ["stress-01", "ok", "deepgram", 6.5, 0.00334], ["stress-02", "ok", "deepgram", 6.6, 0.0045], ["stress-03", "ok", "deepgram", 6.6, 0.00487], ["stress-04", "ok", "deepgram", 6.6, 0.0038], ["stress-05", "ok", "deepgram", 6.6, 0.00477], ["stress-06", "ok", "deepgram", 6.7, 0.00481], ["stress-07", "ok", "deepgram", 8.2, 0.00554], ["stress-08", "ok", "deepgram", 6.6, 0.00434], ["stress-09", "ok", "deepgram", 8.1, 0.00625], ["stress-10", "ok", "deepgram", 8.2, 0.00674], ["refund-request", "ok", "deepgram", 5.1, 0.00277], ["book-table", "ok", "deepgram", 5, 0.00151], ["weather-today", "ok", "deepgram", 3.5, 0.00206], ["noisy-line", "bad_stt", "deepgram", 5, 0.00182]];
