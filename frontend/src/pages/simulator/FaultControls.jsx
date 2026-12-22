import { STAGE_NAME, STAGE_ORDER } from './helpers';
import { ChevDown } from './icons';
import { faultLabel } from '../../lib/faults';

const FAULTS = [
  { value: 'none', label: 'Off (analyze my audio as-is)' },
  { value: 'bad_stt', label: 'Garble the audio before transcription' },
  { value: 'hallucination', label: 'Push the model to invent facts' },
  { value: 'tts_glitch', label: 'Cut the spoken reply short' },
  { value: 'timeout', label: 'Make a stage run too slowly' },
  { value: 'user_hangup', label: 'Caller hangs up mid-call' },
  { value: 'network_drop', label: 'Drop the network mid-call' },
  { value: 'exception', label: 'Crash a stage with an error' },
];

const STAGE_FAULTS = ['timeout', 'user_hangup', 'network_drop', 'exception'];
export const DEFAULT_FAULT = { type: 'none', stage: 'llm', corruptionPct: 60, intensity: 'aggressive', temperature: 0.9, truncatePct: 30, extraDelayMs: 3000 };

function Slider({ label, min, max, step, value, suffix = '', color, onChange }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <label className="ap-slider">
      <span className="lb">{label}</span>
      <input
        className="ap-range"
        type="range" min={min} max={max} step={step} value={value}
        style={{ '--pct': `${p}%`, '--c': color }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="v">{value}{suffix}</span>
    </label>
  );
}

function StageSelect({ value, onChange }) {
  return (
    <div className="ap-select">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Stage to break">
        {STAGE_ORDER.map((k) => <option key={k} value={k}>{`At: ${STAGE_NAME[k]}`}</option>)}
      </select>
      <ChevDown size={16} />
    </div>
  );
}

export function FaultFold({ value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const t = value.type;
  return (
    <details className="ap-fold">
      <summary>Simulate a failure <span className={t === 'none' ? 'off' : 'on'}>{t === 'none' ? 'Off' : faultLabel(t)}</span></summary>
      <p className="hint">Breaks your next analysis on purpose so you can see how CallAutopsy diagnoses it. It applies to one analysis, then switches itself off.</p>
      <div className="ap-select">
        <select
          value={t}
          onChange={(e) => set({ type: e.target.value, stage: e.target.value === 'timeout' ? 'llm' : 'stt' })}
          aria-label="Failure to simulate"
        >
          {FAULTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        <ChevDown size={16} />
      </div>
      {STAGE_FAULTS.includes(t) && <StageSelect value={value.stage} onChange={(stage) => set({ stage })} />}
      {t === 'bad_stt' && <Slider label="Corruption" min={10} max={100} step={5} value={value.corruptionPct} suffix="%" color="#e2372b" onChange={(v) => set({ corruptionPct: v })} />}
      {t === 'tts_glitch' && <Slider label="Reply kept" min={10} max={90} step={5} value={value.truncatePct} suffix="%" color="#6a5cd6" onChange={(v) => set({ truncatePct: v })} />}
      {t === 'timeout' && <Slider label="Extra delay" min={500} max={8000} step={500} value={value.extraDelayMs} suffix="ms" color="#b3141d" onChange={(v) => set({ extraDelayMs: v })} />}
      {t === 'hallucination' && <Slider label="Temperature" min={0} max={2} step={0.1} value={value.temperature} color="#f08a24" onChange={(v) => set({ temperature: Number(v.toFixed(1)) })} />}
      {t === 'hallucination' && (
        <div className="ap-select">
          <select value={value.intensity} onChange={(e) => set({ intensity: e.target.value })} aria-label="Hallucination intensity">
            <option value="mild">Mild: prefers confident answers</option>
            <option value="aggressive">Aggressive: invents specifics</option>
          </select>
          <ChevDown size={16} />
        </div>
      )}
    </details>
  );
}
