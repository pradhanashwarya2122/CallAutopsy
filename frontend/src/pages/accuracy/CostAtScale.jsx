import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { REFERENCE } from '../../lib/reference';
import { usd6 } from './format';

export const usd = (v, dp = 2) => `$${Number(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
const PRESETS = [100, 1000, 10000, 100000, 1000000];

export function CostAtScale() {
  const [volume, setVolume] = useState(10000);
  const [ratePct, setRatePct] = useState(5);
  const [reductionPct, setReductionPct] = useState(50);
  const [r, setR] = useState(null);
  const [error, setError] = useState('');

  // Recomputed as the inputs change: the maths is a few multiplications on measured costs, so there is nothing to wait for.
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      try { const res = await api.blastRadius(volume, ratePct); if (live) { setR(res); setError(''); } }
      catch (e) { if (live) setError(e instanceof ApiError ? e.message : 'Could not project. Check your connection and try again.'); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [volume, ratePct]);

  const savings = r ? r.monthlyImpactUsd * (reductionPct / 100) : 0;
  const stageRows = !r ? [] : r.stages.length ? r.stages : (() => {
    const total = REFERENCE.costStages.reduce((a, x) => a + x.avgCostUsd, 0);
    return REFERENCE.costStages.map((x) => ({ ...x, share: x.avgCostUsd / total, monthlyUsd: r.monthlyCalls * x.avgCostUsd }));
  })();
  const measured = r?.basis === 'your_calls';

  return (
    <div className="pc-body" style={{ marginTop: 0 }}>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        What a failure rate costs at your call volume. You choose the volume and the failure rate; what a call costs and where the money goes is measured on real calls.
        Your own failure rate is not used: most calls in a workspace are demo calls with failures injected on purpose, which says nothing about real traffic.
      </p>

      <div className="pc-panel pc-section">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14, alignItems: 'center' }}>
          <span className="pc-h" style={{ margin: 0 }}>Calls per day</span>
          {PRESETS.map((v) => (
            <button key={v} onClick={() => setVolume(v)} className={`pc-chip ${volume === v ? 'on' : ''}`}>{v.toLocaleString()}</button>
          ))}
          <input type="number" min={1} max={10000000} value={volume} aria-label="Calls per day"
            onChange={(e) => setVolume(Math.max(1, Math.min(10000000, Number(e.target.value) || 1)))} className="pc-input" style={{ width: 130, marginLeft: 'auto' }} />
        </div>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, color: 'var(--mute)' }}>
            <span style={{ letterSpacing: '.14em', textTransform: 'uppercase' }}>Assumed failure rate</span>
            <span className="mono">{ratePct}% of calls</span>
          </span>
          <input type="range" min={0.5} max={50} step={0.5} value={ratePct} aria-label="Assumed failure rate percent"
            onChange={(e) => setRatePct(Number(e.target.value))} className="pc-range" style={{ '--pct': `${((ratePct - 0.5) / 49.5) * 100}%` }} />
        </label>
      </div>

      {error && <p className="pc-sub" role="alert" style={{ color: 'var(--red)' }}>{error}</p>}

      {r && (
        <>
          <div className="pc-grid g3 pc-section">
            <div className="pc-meta-card">
              <p className="k">Monthly spend</p>
              <p className="v">{usd(r.monthlySpendUsd)}</p>
              <p className="h">{r.monthlyCalls.toLocaleString()} calls × {usd6(r.avgCallUsd)} per call</p>
            </div>
            <div className="pc-meta-card">
              <p className="k">Failed calls per month</p>
              <p className="v">{Math.round(r.monthlyFailures).toLocaleString()}</p>
              <p className="h">at {r.failureRatePct}%</p>
            </div>
            <div className="pc-meta-card">
              <p className="k">Money lost to failures</p>
              <p className="v" style={{ color: 'var(--red)' }}>{usd(r.monthlyImpactUsd)}</p>
              <p className="h">{usd(r.wastedOnFailuresUsd)} spent on the failed calls + {usd(r.retryCostUsd)} to redo each once</p>
            </div>
          </div>

          <p className="pc-sub" role="note" style={{ margin: '14px 0', fontSize: 12 }}>
            {measured
              ? `A healthy call costs the average of your healthy calls with no failure injected. Of your ${r.sampleSize} finished calls, ${r.failedInSample} failed and ${r.injectedInSample} had a failure injected on purpose; a failed call averaged ${usd6(r.avgFailedCallUsd)}.`
              : `You have no healthy calls of your own yet, so the cost of a healthy call uses the measured average of ${r.reference.n} real demo calls (${usd6(r.reference.avgCallUsd)}, range ${usd6(r.reference.minCallUsd)} to ${usd6(r.reference.maxCallUsd)}). Analyze a few calls and these become your own.`}
            {' '}A retry is assumed to cost as much as a healthy call. Nothing here counts lost customers or agent time.
          </p>

          <div className="pc-panel pc-section">
            <h3 className="pc-h">Where each call's money goes</h3>
            {r.stages.length === 0 && <p className="pc-sub" style={{ marginBottom: 10 }}>You have no healthy calls of your own yet, so this is the measured reference ({REFERENCE.measuredOn}, calls with no failure injected).</p>}
            {(

              <table className="pc-table">
                <thead><tr><th>Stage</th><th>Provider</th><th>Calls measured</th><th>Cost per call</th><th style={{ width: '30%' }}>Share</th><th>At this volume, per month</th></tr></thead>
                <tbody>
                  {stageRows.map((s) => (
                    <tr key={`${s.stage}-${s.provider}`}>
                      <td className="mono" style={{ textTransform: 'uppercase' }}>{s.stage}</td>
                      <td className="mono">{s.provider}</td>
                      <td className="mono">{s.n}</td>
                      <td className="mono">{usd6(s.avgCostUsd)}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono" style={{ width: 40 }}>{Math.round(s.share * 100)}%</span>
                          <div className="pc-bar" style={{ flex: 1 }}><i style={{ width: `${s.share * 100}%` }} /></div>
                        </div>
                      </td>
                      <td className="mono">{usd(s.monthlyUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {r.byFault.length > 0 && (
            <div className="pc-panel pc-section">
              <h3 className="pc-h">What a failed call cost, by cause (your calls)</h3>
              <table className="pc-table">
                <thead><tr><th>Cause</th><th>Failed calls</th><th>Average cost</th><th>Range</th></tr></thead>
                <tbody>
                  {r.byFault.map((f) => (
                    <tr key={f.faultType}>
                      <td><span className="pc-tag red">{f.faultType}</span></td>
                      <td className="mono">{f.n}</td>
                      <td className="mono">{usd6(f.avgCostUsd)}</td>
                      <td className="mono">{usd6(f.minCostUsd)} – {usd6(f.maxCostUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="pc-sub" style={{ marginTop: 10, fontSize: 12 }}>A failure that stops early (a dropped connection, a hang-up, an exception) spends almost nothing; one that fails late, after the model and the voice have run, spends nearly a full call.</p>
            </div>
          )}

          <div className="pc-panel pc-section">
            <h3 className="pc-h">What if we cut failures</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <label style={{ flex: 1, minWidth: 240 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, color: 'var(--mute)' }}>
                  <span style={{ letterSpacing: '.14em', textTransform: 'uppercase' }}>Failure reduction</span>
                  <span className="mono">{reductionPct}%</span>
                </span>
                <input type="range" min={0} max={100} step={5} value={reductionPct} aria-label="Failure reduction percent"
                  onChange={(e) => setReductionPct(Number(e.target.value))} className="pc-range" style={{ '--pct': `${reductionPct}%` }} />
              </label>
              <div style={{ textAlign: 'right' }}>
                <p style={{ fontFamily: 'var(--serif)', fontSize: 30, fontWeight: 500, margin: 0, color: 'var(--green)' }}>{usd(savings)}</p>
                <p className="pc-sub">saved per month · failure rate {(ratePct * (1 - reductionPct / 100)).toFixed(1)}%</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
