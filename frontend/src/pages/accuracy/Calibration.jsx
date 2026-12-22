import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { faultLabel } from '../../lib/faults';
import { REFERENCE } from '../../lib/reference';
import { api, ApiError } from '../../lib/api';
import SampleSelect from '../../components/SampleSelect';
import { useSampleLibrary } from '../../hooks/useSampleLibrary';
import { Spark } from './MadeUpAnswers';
import { fmtPct } from './format';
import { usd } from './CostAtScale';

const LABELS = ['bad_stt', 'hallucination', 'tts_glitch', 'timeout', 'user_hangup', 'network_drop', 'exception', 'ok'];

// Measured benchmark shown next to the workspace's own numbers, so an empty workspace still has real values to read.
function CalibrationReference() {
  const r = REFERENCE.faults;
  const rows = r.rows.map((x) => ({ ...x, right: x.predicted.filter((p) => p === x.injected).length }));
  const deterministic = rows.filter((x) => x.injected !== 'hallucination');
  const okDet = deterministic.reduce((a, x) => a + x.right, 0);
  const nDet = deterministic.reduce((a, x) => a + x.predicted.length, 0);
  return (
    <div className="pc-section pc-panel">
      <h3 className="pc-h">Measured reference</h3>
      <p className="pc-sub" style={{ marginBottom: 12 }}>
        Each failure type was injected into {r.sample.length} different demo calls through the live pipeline ({REFERENCE.measuredOn}), and the diagnosis was compared with the fault that was injected.
        {' '}The six rule-based faults were diagnosed correctly {okDet} of {nDet} times.
        {' '}{REFERENCE.clean.ok} of {REFERENCE.clean.n} healthy demo calls were called healthy
        {REFERENCE.clean.other.length ? ` (the other one, ${REFERENCE.clean.other.map((o) => `${o.id} → ${o.predicted}`).join(', ')}, is a deliberately noisy clip)` : ''}.
      </p>
      <table className="pc-table">
        <thead><tr><th>Injected</th><th>Diagnosed correctly</th><th>Diagnosed as</th></tr></thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.injected}>
              <td title={x.injected}>{faultLabel(x.injected)}</td>
              <td className="mono">{x.right} of {x.predicted.length}</td>
              <td>{x.predicted.map((p, i) => <span key={i} className={`pc-tag ${p === x.injected ? 'green' : 'red'}`} style={{ marginRight: 6 }} title={p}>{faultLabel(p)}</span>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pc-sub" style={{ marginTop: 12, fontSize: 12 }}>
        Hallucination is the weak spot: making the model invent things also made two of the three replies slow enough to be called a timeout first (the classifier checks time before content), and one reply was simply not wrong. That verdict depends on the model misbehaving on cue.
      </p>
    </div>
  );
}

export function Calibration() {
  const [data, setData] = useState(null);
  const [trend, setTrend] = useState(null);
  const [mistakes, setMistakes] = useState(null);
  const [error, setError] = useState('');
  const { serverSamples: library, error: samplesError, reload: reloadSamples, missing: missingSamples } = useSampleLibrary();
  const samples = library ?? [];
  const [sampleId, setSampleId] = useState('');
  const [scope, setScope] = useState('one');
  const [starting, setStarting] = useState(false);
  const [note, setNote] = useState('');
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      const [d, t, m] = await Promise.all([api.calibration(), api.calibrationTrend(), api.calibrationMistakes()]);
      setData(d); setTrend(t.trend); setMistakes(m.mistakes); setError('');
      if (d.running) timer.current = setTimeout(load, 3000);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load calibration data. Check your connection and try again.');
    }
  }, []);

  useEffect(() => {
    load();
    return () => clearTimeout(timer.current);
  }, [load]);
  useEffect(() => { if (samples.length && !sampleId) setSampleId(samples[0].id); }, [samples, sampleId]);

  const coreIds = samples.filter((x) => x.group === 'core').slice(0, 3).map((x) => x.id);
  const jobs = scope === 'core' ? coreIds.length * 8 : 8;
  const startRun = async () => {
    setStarting(true); setNote('');
    try {
      const r = await api.calibrationRun(scope === 'core' ? coreIds : [sampleId]);
      setNote(`Running ${r.total} analyses in the background (per call: one clean, one per failure type). Results appear below as they finish.`);
      clearTimeout(timer.current);
      timer.current = setTimeout(load, 2500);
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Could not start the run.');
    } finally { setStarting(false); }
  };

  const trendAcc = trend?.map((b) => (b.total ? (b.correct / b.total) * 100 : 0)) ?? [];
  const overall = data ? data.accuracy * 100 : 0;
  const cell = (row, col) => {
    if (!data) return null;
    const m = data.confusionMatrix.find((r) => r.injected_fault === row && r.predicted_category === col);
    return m?.n ?? 0;
  };
  const perLabelEntries = data ? Object.entries(data.perLabel) : [];
  const smallSample = data && data.total > 0 && data.faultRuns < 14;

  return (
    <div className="pc-body" style={{ marginTop: 0 }}>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        How often the classifier names the right failure, measured against the failures you injected on purpose and the clean control calls made by "Generate calibration data" (so false alarms show up too). Your own uploads and recordings are not scored here: nobody knows in advance what should be diagnosed for them. These are your own calls only.
      </p>

      {error && <p className="pc-sub" role="alert" style={{ color: 'var(--red)', marginBottom: 14 }}>{error}</p>}

      <div className="pc-panel pc-section">
        <p className="pc-h">Generate calibration data</p>
        <p className="pc-sub" style={{ marginBottom: 10 }}>
          Runs one clean call and each of the 7 failure types on the demo call you choose. One call gives a single example per failure type, so percentages stay coarse; three calls give a sturdier sample.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="pc-chip-row" role="group" aria-label="How many calls" style={{ display: 'flex', gap: 8 }}>
            <button type="button" className={`pc-chip ${scope === 'one' ? 'on' : ''}`} onClick={() => setScope('one')}>One call · 8 analyses</button>
            <button type="button" className={`pc-chip ${scope === 'core' ? 'on' : ''}`} onClick={() => setScope('core')} disabled={coreIds.length < 3}>Three core calls · 24 analyses</button>
          </div>
          {samplesError && <span className="pc-sub" role="alert" style={{ color: 'var(--red)' }}>{samplesError} <button type="button" className="pc-chip" onClick={reloadSamples}>Try again</button></span>}
          {scope === 'one' && <SampleSelect samples={samples} value={sampleId} onChange={setSampleId} label="Demo call for calibration" style={{ minWidth: 300 }} />}
          <button onClick={startRun} disabled={starting || data?.running || (scope === 'one' ? !sampleId : coreIds.length < 3)} className="pc-btn">
            {data?.running ? 'Running…' : starting ? 'Starting…' : `Run ${jobs} analyses`}
          </button>
        </div>
        {missingSamples > 0 && <p className="pc-sub" role="status" style={{ color: 'var(--amber, #8a5a00)', marginTop: 8 }}>This server lacks {missingSamples} demo calls that the app ships with (it runs an older build), so calibration can use only the rest. Redeploy the backend to get all 19.</p>}
        <p className="pc-sub" style={{ marginTop: 8, fontSize: 12 }}>Costs roughly {usd(jobs * 0.004, 2)} and counts against your daily limit.</p>
        {note && <p className="pc-sub" style={{ marginTop: 10 }}>{note}</p>}
      </div>

      <div className="pc-grid g3 pc-section">
        <div className="pc-meta-card">
          <p className="k">Overall accuracy</p>
          <p className="v">{data && data.total ? `${overall.toFixed(0)}%` : '—'}</p>
          <p className="h">{data ? (data.total ? `${data.correct} correct of ${data.total} scored calls${data.faultRuns != null ? ` (${data.faultRuns} with an injected failure, ${data.cleanRuns ?? 0} clean)` : ''}` : 'no scored calls yet — see the measured reference below') : 'loading…'}</p>
        </div>
        <div className="pc-meta-card">
          <p className="k">Accuracy last 24h</p>
          {trend && trend.length ? (
            <>
              <div style={{ marginTop: 8 }}><Spark values={trendAcc} color="#12935f" /></div>
              <p className="h" style={{ marginTop: 6 }}>
                {trendAcc.length} hourly buckets · latest {trendAcc[trendAcc.length - 1]?.toFixed(0)}%
              </p>
            </>
          ) : (
            <>
              <p className="v" style={{ color: 'var(--mute)' }}>—</p>
              <p className="h">no scored calls in the last 24h</p>
            </>
          )}
        </div>
        <div className="pc-meta-card">
          <p className="k">Injected failures scored</p>
          <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', fontSize: 13 }}>
            {LABELS.filter((l) => l !== 'ok').map((l) => {
              const row = data ? LABELS.map((c) => cell(l, c) ?? 0).reduce((a, b) => a + b, 0) : 0;
              if (!row) return null;
              const right = cell(l, l) ?? 0;
              return (
                <li key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                  <span title={l}>{faultLabel(l)}</span>
                  <b>{right} of {row} right</b>
                </li>
              );
            })}
            {(!data || !data.faultRuns) && <li style={{ color: 'var(--mute)' }}>—</li>}
          </ul>
        </div>
      </div>

      {smallSample && (
        <p className="pc-sub" role="note" style={{ marginBottom: 14, color: 'var(--amber, #8a5a00)' }}>
          Only {data.faultRuns} injected failures are scored so far, so a single call moves a label's percentage by a large step. Read the counts (for example 1 of 1) rather than the percentages, or run the three-call set.
        </p>
      )}

      <div className="pc-section pc-panel">
        <h3 className="pc-h">Per-label metrics</h3>
        {!data || !perLabelEntries.length ? (
          <p className="pc-sub">No scored calls yet. Use "Generate calibration data" above, or run demo calls with "Simulate a failure" in the Simulator. The measured reference below shows what a full run looks like.</p>
        ) : (
          <table className="pc-table">
            <thead>
              <tr><th>Label</th><th>Right</th><th>Missed</th><th>Wrongly called</th><th style={{ width: '28%' }}>Precision</th><th style={{ width: '28%' }}>Recall</th></tr>
            </thead>
            <tbody>
              {perLabelEntries.map(([label, m]) => (
                <tr key={label}>
                  <td title={label}>{faultLabel(label)}</td>
                  <td className="mono" title="true positives">{m.tp}</td>
                  <td className="mono" title="false negatives: injected but diagnosed as something else">{m.fn}</td>
                  <td className="mono" title="false positives: diagnosed as this label when it was something else">{m.fp}</td>
                  {[['precision', `${m.tp} of ${m.tp + m.fp}`], ['recall', `${m.tp} of ${m.tp + m.fn}`]].map(([k, frac]) => (
                    <td key={k}>
                      {m[k] == null ? <span className="mono" style={{ color: 'var(--mute)' }}>— <span style={{ fontSize: 11 }}>{k === 'precision' ? 'never predicted' : 'never injected'}</span></span> : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono" style={{ width: 92 }}>{fmtPct(m[k])} <span style={{ color: 'var(--mute)', fontSize: 11 }}>({frac})</span></span>
                          <div className="pc-bar" style={{ flex: 1 }}><i style={{ width: `${m[k] * 100}%` }} /></div>
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {data && data.total > 0 && (
        <div className="pc-section pc-panel">
          <h3 className="pc-h">Confusion matrix</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="pc-table" style={{ minWidth: 700 }}>
              <thead>
                <tr>
                  <th>actual ↓ / predicted →</th>
                  {LABELS.map((c) => <th key={c} title={c}>{faultLabel(c)}</th>)}
                </tr>
              </thead>
              <tbody>
                {LABELS.map((r) => (
                  <tr key={r}>
                    <td className="mono" style={{ color: 'var(--mute)' }}>{faultLabel(r)}</td>
                    {LABELS.map((c) => {
                      const n = cell(r, c);
                      const diag = r === c;
                      return (
                        <td key={c} className={`mono ${n ? (diag ? 'pc-cell-good' : 'pc-cell-bad') : ''}`} style={n ? {} : { color: '#c9c1ad' }}>
                          {n || '·'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="pc-section pc-panel">
        <h3 className="pc-h">Recent misclassifications</h3>
        {!mistakes ? (
          <p className="pc-sub">Loading…</p>
        ) : mistakes.length === 0 ? (
          <p className="pc-sub">{data && data.total ? 'No mismatches on record.' : 'Nothing to show until you have some scored calls.'}</p>
        ) : (
          <table className="pc-table">
            <thead>
              <tr><th>Call</th><th>When</th><th>Ground truth</th><th>Predicted</th><th>Confidence</th><th>STT</th></tr>
            </thead>
            <tbody>
              {mistakes.map((m) => (
                <tr key={m.id}>
                  <td className="mono"><Link to={`/calls/${m.id}`} style={{ color: 'var(--ink)' }}>{m.id.slice(0, 8)}</Link></td>
                  <td className="mono">{new Date(m.started_at).toISOString().slice(11, 19)}</td>
                  <td><span className="pc-tag amber" title={m.injected_fault}>{faultLabel(m.injected_fault)}</span></td>
                  <td><span className="pc-tag red" title={m.predicted_category}>{faultLabel(m.predicted_category)}</span></td>
                  <td className="mono">{Number(m.classifier_confidence ?? 0).toFixed(2)}</td>
                  <td className="mono">{m.stt_provider_used ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <CalibrationReference />
    </div>
  );
}
