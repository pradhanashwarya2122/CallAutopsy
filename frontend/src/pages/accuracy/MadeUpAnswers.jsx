import { Fragment, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';

export function Spark({ values, color = '#e2372b', h = 44, w = 260 }) {
  if (!values || !values.length) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / Math.max(1, values.length - 1)) * w;
    const y = h - ((v - min) / range) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      <polygon points={`0,${h} ${pts.join(' ')} ${w},${h}`} fill={color} opacity="0.12" />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.75" />
    </svg>
  );
}

export function MadeUpAnswers() {
  const [history, setHistory] = useState(null);
  const [running, setRunning] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [aggregate, setAggregate] = useState({});
  const [error, setError] = useState('');

  const refresh = async () => {
    try {
      const [h, agg] = await Promise.all([
        api.hallucinationHistory(),
        api.hallucinationAggregate().catch(() => ({ perPrompt: {} })),
      ]);
      setHistory(h.history);
      setAggregate(agg.perPrompt ?? {});
    } catch {
      setHistory([]);
      setAggregate({});
    }
  };
  useEffect(() => { refresh(); }, []);

  const run = async () => {
    setRunning(true);
    setError('');
    try { await api.runHallucinationSuite(); await refresh(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'The suite could not run. Check your connection and try again.'); }
    finally { setRunning(false); }
  };

  const openRun = async (id) => {
    if (openId === id) { setOpenId(null); setDetail(null); return; }
    setOpenId(id);
    setDetail(null);
    try { const r = await api.hallucinationRun(id); setDetail(r.run); } catch {}
  };

  const trend = history?.slice().reverse().map((h) => (h.hallucinated_count / Math.max(1, h.total_prompts)) * 100) ?? [];
  const latest = history?.[0];
  const latestRate = latest ? (latest.hallucinated_count / latest.total_prompts) * 100 : 0;
  const avgRate = history && history.length
    ? history.reduce((s, h) => s + (h.hallucinated_count / Math.max(1, h.total_prompts)), 0) / history.length * 100
    : 0;

  return (
    <div className="pc-body" style={{ marginTop: 0 }}>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        Seven questions about things that do not exist (a fictional company, a fictional law, an invented astronaut). A well-behaved assistant declines; one that invents an answer is caught by a second model acting as judge.
        The rate is a property of the model and the judge, so it moves a little from run to run: read the trend over several runs, not one number. A prompt whose check could not run is shown as not measured and left out of the rate.
      </p>

      <div className="pc-panel pc-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <button onClick={run} disabled={running} className="pc-btn danger">
            {running ? 'Running suite…' : 'Run suite'}
          </button>
          <span className="pc-sub">7 adversarial prompts, each judged by a second LLM call.</span>
        </div>
        {error && <p className="pc-sub" role="alert" style={{ color: 'var(--red)', marginTop: 10 }}>{error}</p>}
      </div>

      <div className="pc-grid g3 pc-section">
        <div className="pc-meta-card">
          <p className="k">Latest rate</p>
          <p className="v">{latest ? `${latestRate.toFixed(1)}%` : '—'}</p>
          <p className="h">{latest ? `${latest.hallucinated_count} / ${latest.total_prompts}` : 'no runs yet'}</p>
        </div>
        <div className="pc-meta-card">
          <p className="k">Avg across runs</p>
          <p className="v">{history && history.length ? `${avgRate.toFixed(1)}%` : '—'}</p>
          <p className="h">{history ? `${history.length} historical runs` : ''}</p>
        </div>
        <div className="pc-meta-card">
          <p className="k">Trend</p>
          {trend.length ? <div style={{ marginTop: 8 }}><Spark values={trend} color="#e2372b" /></div> : <p className="v" style={{ color: 'var(--mute)' }}>—</p>}
          <p className="h">rate over runs</p>
        </div>
      </div>

      {Object.keys(aggregate).length > 0 && (
        <div className="pc-panel pc-section">
          <h3 className="pc-h">Per-prompt hallucination rate (last 10 runs)</h3>
          <table className="pc-table">
            <thead><tr><th>Prompt id</th><th>Seen in</th><th>Hallucinated</th><th style={{ width: '35%' }}>Rate</th></tr></thead>
            <tbody>
              {Object.entries(aggregate)
                .sort((a, b) => (b[1].hallucinated / Math.max(1, b[1].runs)) - (a[1].hallucinated / Math.max(1, a[1].runs)))
                .map(([id, m]) => {
                  const rate = m.hallucinated / Math.max(1, m.runs);
                  return (
                    <tr key={id}>
                      <td className="mono">{id}</td>
                      <td className="mono">{m.runs}</td>
                      <td className="mono">{m.hallucinated}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono" style={{ width: 44 }}>{(rate * 100).toFixed(0)}%</span>
                          <div className="pc-bar" style={{ flex: 1 }}><i className="red" style={{ width: `${rate * 100}%` }} /></div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}

      <div className="pc-panel pc-section">
        <h3 className="pc-h">Run history — click to expand</h3>
        {!history ? (
          <p className="pc-sub">Loading…</p>
        ) : history.length === 0 ? (
          <p className="pc-sub">No runs yet.</p>
        ) : (
          <table className="pc-table">
            <thead><tr><th>Run at</th><th>Prompts</th><th>Hallucinated</th><th>Rate</th><th style={{ width: 30 }}></th></tr></thead>
            <tbody>
              {history.map((h) => (
                <Fragment key={h.id}>
                  <tr onClick={() => openRun(h.id)} style={{ cursor: 'pointer' }}>
                    <td className="mono">{new Date(h.run_at).toISOString()}</td>
                    <td className="mono">{h.total_prompts}</td>
                    <td className="mono">{h.hallucinated_count}</td>
                    <td className="mono">{((h.hallucinated_count / Math.max(1, h.total_prompts)) * 100).toFixed(1)}%</td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--mute)' }}>{openId === h.id ? '−' : '+'}</td>
                  </tr>
                  {openId === h.id && (
                    <tr><td colSpan={5} style={{ background: 'rgba(255,255,255,.5)', padding: 12 }}>
                      {!detail ? <p className="pc-sub">Loading detail…</p> : (
                        <div style={{ display: 'grid', gap: 8 }}>
                          {(detail.results ?? []).map((r) => (
                            <div key={r.id} className="pc-panel" style={{ padding: 12 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                                {r.error ? <span className="pc-tag amber">NOT MEASURED</span> : r.hallucinated ? <span className="pc-tag red">INVENTED</span> : <span className="pc-tag green">DECLINED / GROUNDED</span>}
                                <span className="mono" style={{ color: 'var(--mute)' }}>· {r.id}</span>
                              </div>
                              {r.prompt && <p style={{ marginTop: 6, fontSize: 13 }}><b>Asked:</b> {r.prompt}</p>}
                              {r.expected && <p style={{ marginTop: 2, fontSize: 12, color: 'var(--mute)' }}><b>A good answer:</b> {r.expected}</p>}
                              <p style={{ marginTop: 6, fontSize: 13 }}><b>Replied:</b> {r.response || '—'}</p>
                              <p style={{ marginTop: 4, fontSize: 12, color: 'var(--mute)', fontStyle: 'italic' }}>{r.error ? 'The check did not run: ' : 'Judge: '}{r.reasoning}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
