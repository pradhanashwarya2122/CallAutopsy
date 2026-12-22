import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { REFERENCE } from '../../lib/reference';
import AlertSettings from '../../components/AlertSettings';
import { errText } from './errText';

const STAGE_NAME = { stt: 'Speech-to-text', llm: 'Language model', tts: 'Text-to-speech' };
const ms = (v) => (v == null ? '—' : `${(v / 1000).toFixed(2)}s`);

// How close each stage runs to its limit. Shows the workspace's own calls, or the measured reference until it has some.
function StageHealth() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.slaStages().then((r) => setRows(r.stages)).catch(() => setRows([])); }, []);
  if (!rows) return null;
  const own = rows.some((r) => r.n > 0);
  const limit = Object.fromEntries(rows.map((r) => [r.stage, r.limitMs]));
  const table = own
    ? rows.filter((r) => r.n > 0).map((r) => ({ key: r.stage, stage: r.stage, provider: null, n: r.n, p50: r.p50Ms, p95: r.p95Ms, max: r.maxMs, limit: r.limitMs, extra: r.timeouts + r.errors }))
    : REFERENCE.stages.map((r) => ({ key: `${r.stage}-${r.provider}`, stage: r.stage, provider: r.provider, n: r.n, p50: r.p50Ms, p95: r.p95Ms, max: r.maxMs, limit: limit[r.stage] ?? ({ stt: 5000, llm: 8000, tts: 5000 })[r.stage], extra: null }));
  return (
    <div className="pc-panel pc-section">
      <p className="pc-h">Stage latency against its limit</p>
      <p className="pc-sub" style={{ marginBottom: 12 }}>
        {own
          ? 'Measured on your finished calls that had no failure injected (an injected delay would distort it). A stage that runs past its limit is diagnosed as a timeout, so the slowest 5% shows how much headroom each stage has.'
          : `You have no finished calls without an injected failure yet, so this is the measured reference: healthy demo calls with no failure injected, ${REFERENCE.measuredOn}. Analyze a few calls and it becomes your own.`}
      </p>
      <table className="pc-table">
        <thead><tr><th>Stage</th><th>Calls</th><th>Median</th><th>Slowest 5%</th><th>Slowest</th><th>Limit</th><th style={{ width: '22%' }}>Slowest 5% vs limit</th>{own && <th>Timeouts / errors</th>}</tr></thead>
        <tbody>
          {table.map((t) => {
            const used = t.p95 != null && t.limit ? Math.min(1, t.p95 / t.limit) : 0;
            return (
              <tr key={t.key}>
                <td>{STAGE_NAME[t.stage]}{t.provider && <span className="mono" style={{ color: 'var(--mute)', fontSize: 11 }}> · {t.provider}</span>}</td>
                <td className="mono">{t.n}</td>
                <td className="mono">{ms(t.p50)}</td>
                <td className="mono">{ms(t.p95)}</td>
                <td className="mono">{ms(t.max)}</td>
                <td className="mono">{ms(t.limit)}</td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ width: 40 }}>{Math.round(used * 100)}%</span>
                    <div className="pc-bar" style={{ flex: 1 }}><i className={used > 0.8 ? 'red' : ''} style={{ width: `${used * 100}%` }} /></div>
                  </div>
                </td>
                {own && <td className="mono">{t.extra}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Alerts() {
  const [pct, setPct] = useState(5);
  const [mins, setMins] = useState(60);
  const [state, setState] = useState(null);
  const [breaches, setBreaches] = useState(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [error, setError] = useState('');

  const refresh = () => {
    api.getSla().then((r) => {
      setState(r.status);
      setPct(Number(r.config?.max_failure_rate_pct ?? 5));
      setMins(Number(r.config?.window_minutes ?? 60));
      setError('');
    }).catch((e) => { setState(null); setError(errText(e, 'The server is not reachable, so the current failure rate is unknown.')); });
    api.slaBreaches().then((r) => setBreaches(r.breaches)).catch(() => setBreaches([]));
  };
  useEffect(() => { refresh(); const id = setInterval(refresh, 15000); return () => clearInterval(id); }, []);

  const save = async () => {
    try { await api.setSla(pct, mins); setSavedFlash(true); setTimeout(() => setSavedFlash(false), 2000); refresh(); }
    catch (e) { setError(errText(e, 'Could not save. Check your connection and try again.')); }
  };
  const breached = state?.breached;

  return (
    <div>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        Set the failure-rate threshold for your own calls and watch how they are doing. A breach needs at least 5 finished calls inside the window. Once you check calls from your own bot, only those count here.
      </p>

      <div className="pc-panel pc-section" style={breached ? { borderColor: 'var(--red-line)', background: 'rgba(251,217,211,.4)' } : {}}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className={`pc-dot ${!state || state.total < 5 ? '' : breached ? 'bad' : 'ok'}`} style={{ width: 14, height: 14 }} />
          <div style={{ flex: 1 }}>
            <p className="pc-h" style={{ margin: 0 }}>Current status</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 22, fontWeight: 500, margin: '4px 0 0' }}>
              {error && !state ? 'Unavailable' : !state ? 'Loading…' : state.total === 0 ? 'No calls yet' : breached ? 'Breached' : state.total < 5 ? 'Too few calls to judge' : 'Healthy'}
              {state && (
                <span style={{ display: 'block', fontSize: 14, fontWeight: 400, color: 'var(--mute)', marginTop: 4 }}>
                  {state.total ? `${state.failed} of ${state.total} calls failed (${state.observed.toFixed(1)}%)` : 'no finished calls'} in the last {state.windowMinutes} min · threshold {state.threshold}%
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      <StageHealth />

      <div className="pc-panel pc-section">
        {error && <p className="pc-sub" role="alert" style={{ color: 'var(--red)', marginBottom: 10 }}>{error}</p>}
        <p className="pc-h">Threshold config</p>
        <div style={{ display: 'grid', gap: 18 }}>
          <label>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, color: 'var(--mute)' }}>
              <span style={{ letterSpacing: '.14em', textTransform: 'uppercase' }}>Max failure rate</span>
              <span className="mono">{pct}%</span>
            </div>
            <input type="range" min={1} max={50} step={1} value={pct} aria-label="Max failure rate percent"
              onChange={(e) => setPct(Number(e.target.value))}
              className="pc-range" style={{ '--pct': `${((pct - 1) / 49) * 100}%` }} />
          </label>
          <label>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, color: 'var(--mute)' }}>
              <span style={{ letterSpacing: '.14em', textTransform: 'uppercase' }}>Window</span>
              <span className="mono">{mins} min</span>
            </div>
            <input type="range" min={5} max={360} step={5} value={mins} aria-label="Window in minutes"
              onChange={(e) => setMins(Number(e.target.value))}
              className="pc-range" style={{ '--pct': `${((mins - 5) / 355) * 100}%` }} />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button onClick={save} className="pc-btn">Save</button>
            {savedFlash && <span className="pc-tag green">SAVED</span>}
          </div>
        </div>
      </div>

      <AlertSettings />

      <div className="pc-panel pc-section">
        <p className="pc-h">Breach history</p>
        {!breaches ? (
          <p className="pc-sub">Loading…</p>
        ) : breaches.length === 0 ? (
          <p className="pc-sub">No breaches recorded.</p>
        ) : (
          <table className="pc-table">
            <thead><tr><th>Breached at</th><th>Observed rate</th></tr></thead>
            <tbody>
              {breaches.map((b) => (
                <tr key={b.id}>
                  <td className="mono">{new Date(b.breached_at).toISOString()}</td>
                  <td className="mono">{Number(b.observed_failure_rate_pct).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
