// Plain-English names for the failure types, shared by every page so a
// first-time visitor never has to decode ids like "bad_stt".
export const FAULT_INFO = {
  none:         { label: 'No failure',          hint: 'Run the call as it is.' },
  ok:           { label: 'Healthy',             hint: 'Nothing went wrong.' },
  bad_stt:      { label: 'Garbled audio',       hint: 'Speech-to-text hears the caller wrong.' },
  hallucination:{ label: 'Made-up answer',      hint: 'The AI reply invents facts.' },
  tts_glitch:   { label: 'Broken voice reply',  hint: 'Text-to-speech cuts off or mangles the reply.' },
  timeout:      { label: 'Too slow',            hint: 'A step takes longer than its time limit.' },
  user_hangup:  { label: 'Caller hangs up',     hint: 'The caller leaves mid-call.' },
  network_drop: { label: 'Connection drops',    hint: 'The connection is lost mid-call.' },
  exception:    { label: 'Code crash',          hint: 'An unexpected error in the bot’s code.' },
  clean_runs:   { label: 'Healthy calls',       hint: 'Include calls with no failure.' },
};

export const faultLabel = (id) => FAULT_INFO[id]?.label ?? id;
export const faultHint = (id) => FAULT_INFO[id]?.hint ?? '';

// "Deepgram speech-to-text · gpt-4o-mini" instead of raw JSON.
export function describeConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return '';
  const parts = [];
  const stt = cfg.preferredSttProvider ?? cfg.sttProvider;
  if (stt) parts.push(`${stt === 'whisper' ? 'OpenAI Whisper' : stt === 'deepgram' ? 'Deepgram' : stt} speech-to-text`);
  if (cfg.llmModel) parts.push(`${cfg.llmModel} replies`);
  if (cfg.ttsModel) parts.push(`${cfg.ttsModel} voice`);
  return parts.join(' · ') || 'Default setup';
}
