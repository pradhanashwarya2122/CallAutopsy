import { faultLabel, faultHint } from '../lib/faults';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useLiveCallFeed } from '../hooks/useLiveCallFeed';
import PageChrome from '../components/PageChrome';
import { REFERENCE } from '../lib/reference';

/* ============================================================
   OPS — three tabs (SLA · Self-healing · Queue & chaos)
   Uses shared PageChrome + .pc-* classes for consistent look.
   ============================================================ */

function Tabs({ tabs, defaultTab }) {
  const [sp, setSp] = useSearchParams();
  const active = sp.get('tab') ?? defaultTab ?? tabs[0].id;
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  const setActive = (id) => {
    const next = new URLSearchParams(sp);
    next.set('tab', id);
    setSp(next, { replace: true });
  };
  return (
    <div>
      <div className="pc-tabs">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setActive(t.id)} className={t.id === current.id ? 'on' : ''}>
            {t.label}
          </button>
        ))}
      </div>
      <current.render />
    </div>
  );
}

/* ============================================================
   1. SLASettings
   ============================================================ */
const errText = (e, dflt) => (e instanceof ApiError ? e.message : dflt);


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

function SLASettings() {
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
        Set the failure-rate threshold for your own calls and watch how they are doing. A breach needs at least 5 finished calls inside the window.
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

      <div className="pc-panel pc-section">
        <p className="pc-h">Alerting</p>
        <p className="pc-sub" style={{ marginBottom: 12 }}>
          A breach is recorded once per 15 minutes. Discord alerting is an operator feature and is off on the public demo.
        </p>
      </div>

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

/* ============================================================
   2. Self-healing
   ============================================================ */
function Healing() {
  const [suggestions, setSuggestions] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [filter, setFilter] = useState(null);
  const [dismissed, setDismissed] = useState(new Set());
  const [threshold, setThreshold] = useState(3);
  const [note, setNote] = useState('');
  const [recent, setRecent] = useState([]);

  const refresh = async () => {
    try { const r = await api.healing(); setSuggestions(r.suggestions); setRecent(r.recent ?? []); if (r.threshold) setThreshold(r.threshold); setNote((n) => (n.startsWith('Could not') ? '' : n)); }
    catch (e) { setSuggestions([]); setNote(errText(e, 'Could not load suggestions.')); }
  };
  useEffect(() => { refresh(); }, []);

  const generate = async () => {
    setGenerating(true);
    setNote('');
    try {
      const r = await api.generateHealing();
      await refresh();
      setNote(r.created?.length ? `Added ${r.created.length} suggestion${r.created.length === 1 ? '' : 's'}.` : `Nothing to suggest yet: no failure type has happened ${r.threshold ?? threshold} or more times in the last 24 hours in your calls.`);
    } catch (e) { setNote(errText(e, 'Could not generate suggestions. Check your connection and try again.')); }
    finally { setGenerating(false); }
  };

  const faults = suggestions ? Array.from(new Set(suggestions.map((s) => s.fault_type))) : [];
  const visible = suggestions?.filter((s) => (!filter || s.fault_type === filter) && !dismissed.has(s.id)) ?? [];

  return (
    <div>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        When one failure type recurs in your calls (3 or more in 24 hours), an LLM looks at the pattern and proposes a concrete config change.
      </p>

      <div className="pc-panel pc-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button onClick={generate} disabled={generating} className="pc-btn">
            {generating ? 'Reasoning…' : 'Generate suggestions now'}
          </button>
          <span className="pc-sub">Looks at your failed calls from the last 24 hours, per failure type.</span>
        </div>
        {note && <p className="pc-sub" style={{ marginTop: 10 }}>{note}</p>}
      </div>

      <div className="pc-panel pc-section">
        <p className="pc-h">Failures in the last 24 hours</p>
        {recent.length === 0 ? <p className="pc-sub">None of your calls failed in the last 24 hours, so there is nothing to suggest a fix for.</p> : (
          <table className="pc-table">
            <thead><tr><th>Cause</th><th>Failed calls</th><th style={{ width: '40%' }}>Towards {threshold} (the trigger)</th></tr></thead>
            <tbody>
              {recent.map((x) => (
                <tr key={x.fault_type}>
                  <td><span className="pc-tag red">{x.fault_type}</span></td>
                  <td className="mono">{x.n}</td>
                  <td>{x.n >= threshold ? <span className="pc-tag green">ready for a suggestion</span> : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono" style={{ width: 40 }}>{x.n}/{threshold}</span>
                      <div className="pc-bar" style={{ flex: 1 }}><i style={{ width: `${(x.n / threshold) * 100}%` }} /></div>
                    </div>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {suggestions && suggestions.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <span className="pc-h" style={{ margin: 0 }}>Filter</span>
          <button onClick={() => setFilter(null)} className={`pc-chip ${!filter ? 'on' : ''}`}>
            all ({suggestions.length})
          </button>
          {faults.map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`pc-chip ${filter === f ? 'on' : ''}`}>
              {f} ({suggestions.filter((s) => s.fault_type === f).length})
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'grid', gap: 12 }}>
        {!suggestions ? (
          <p className="pc-sub">Loading…</p>
        ) : visible.length === 0 ? (
          <div className="pc-panel">
            <p className="pc-sub">
              {suggestions.length === 0
                ? `No suggestions yet. Run a few calls with "Simulate a failure" on the Diagnose page (${threshold}+ of the same type), then generate.`
                : 'All suggestions dismissed.'}
            </p>
          </div>
        ) : (
          visible.map((s) => (
            <div key={s.id} className="pc-panel">
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="pc-tag red">{s.fault_type}</span>
                  <span className="pc-sub">{s.occurrence_count} recent occurrences</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--mute)' }}>{new Date(s.generated_at).toISOString()}</span>
                  <button onClick={() => setDismissed((d) => new Set([...d, s.id]))} className="pc-btn ghost small">Dismiss</button>
                </div>
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{s.suggestion_text}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ============================================================
   3. Queue & chaos control room
   ============================================================ */
function QueueStatsPanel() {
  const [stats, setStats] = useState(null);
  const { lastEvent, connected } = useLiveCallFeed({ max: 8 });
  const tick = () => api.queueStats().then(setStats).catch(() => setStats({ error: true }));
  useEffect(() => {
    tick(); const id = setInterval(tick, 6000); return () => clearInterval(id);
  }, []);
  // Refresh instantly on any call event over the WebSocket
  useEffect(() => { if (lastEvent) tick(); }, [lastEvent]);
  if (!stats || stats.error) return (
    <div className="pc-panel"><p className="pc-h">Retry queue</p><p className="pc-sub">Queue backend unreachable.</p></div>
  );
  const q = stats.call_queue ?? {};
  const items = [
    ['waiting', q.waiting ?? 0, 'blue'],
    ['active', q.active ?? 0, 'green'],
    ['delayed', q.delayed ?? 0, 'amber'],
    ['failed', q.failed ?? 0, 'red'],
    ['dlq', stats.dlq?.size ?? 0, 'red'],
  ];
  return (
    <div className="pc-panel">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <p className="pc-h" style={{ margin: 0 }}>Retry queue (whole server)</p>
        <span className="mono" style={{ fontSize: 10, letterSpacing: '.14em', textTransform: 'uppercase', color: connected ? 'var(--green)' : 'var(--mute)' }}>
          {connected ? '● live' : '○ poll'}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, textAlign: 'center', marginTop: 12 }}>
        {items.map(([k, v, tone]) => (
          <div key={k}>
            <p className="mono" style={{ fontSize: 10, letterSpacing: '.16em', textTransform: 'uppercase', color: 'var(--mute)', margin: 0 }} title={k}>{QUEUE_LABEL[k] ?? k}</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 26, fontWeight: 500, margin: '6px 0 0', color: (v > 0 && (k === 'failed' || k === 'dlq')) ? 'var(--red)' : 'var(--ink)' }}>{v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function OutageToggle() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => api.outageState().then(setState).catch(() => setState({ enabled: false }));
  useEffect(() => { refresh(); const id = setInterval(refresh, 3000); return () => clearInterval(id); }, []);
  const [err, setErr] = useState('');
  const knock = async () => { setBusy(true); setErr(''); try { setState(await api.setOutage(true, 90)); } catch (e) { setErr(errText(e, 'Could not change the outage state.')); } finally { setBusy(false); } };
  const recover = async () => { setBusy(true); setErr(''); try { setState(await api.setOutage(false)); } catch (e) { setErr(errText(e, 'Could not change the outage state.')); } finally { setBusy(false); } };
  const down = !!state?.enabled;
  return (
    <div className="pc-panel" style={down ? { borderColor: 'var(--red-line)', background: 'rgba(251,217,211,.35)' } : {}}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span className={`pc-dot ${down ? 'bad' : 'ok'}`} style={{ width: 14, height: 14 }} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <p className="pc-h" style={{ margin: 0 }}>Deepgram (primary STT)</p>
          <p style={{ fontSize: 13.5, margin: '4px 0 0' }}>
            {down ? `Simulated outage for your calls: ${state.secondsRemaining}s remaining, your next call routes to Whisper.` : 'Operational. Knocking it offline only affects your own calls.'}
          </p>
          {err && <p className="pc-sub" role="alert" style={{ color: 'var(--red)', marginTop: 6 }}>{err}</p>}
        </div>
        {!down ? (
          <button onClick={knock} disabled={busy} className="pc-btn danger small">Knock offline (90s)</button>
        ) : (
          <button onClick={recover} disabled={busy} className="pc-btn small">Recover</button>
        )}
      </div>
    </div>
  );
}

const QUEUE_LABEL = { waiting: 'Waiting', active: 'Running', delayed: 'Retrying soon', failed: 'Failed', dlq: 'Gave up' };

const CHAOS_FAULTS = ['bad_stt', 'hallucination', 'tts_glitch', 'timeout', 'user_hangup', 'network_drop', 'exception'];

function ChaosPanel() {
  const [state, setState] = useState(null);
  const refresh = () => api.chaosState().then(setState).catch(() => setState({ enabled: false, callsPerMinute: 6, faultMix: [], includeCleanRuns: true }));
  useEffect(() => { refresh(); const id = setInterval(refresh, 5000); return () => clearInterval(id); }, []);
  const [err, setErr] = useState('');
  const send = async (patch) => { setErr(''); try { setState(await api.setChaos(patch)); } catch (e) { setErr(errText(e, 'Could not update chaos mode.')); } };
  const toggle = () => send({ enabled: !state?.enabled });
  const setRate = (rate) => send({ callsPerMinute: rate });
  const toggleFault = async (f) => {
    const cur = new Set(state?.faultMix ?? []);
    if (cur.has(f)) cur.delete(f); else cur.add(f);
    await send({ faultMix: Array.from(cur) });
  };
  const toggleClean = () => send({ includeCleanRuns: !state?.includeCleanRuns });
  if (!state) return null;

  return (
    <div className="pc-panel" style={state.enabled ? { borderColor: 'var(--ink)', borderWidth: 2, padding: '17px 19px' } : {}}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <p className="pc-h" style={{ margin: 0 }}>Chaos mode</p>
        <button onClick={toggle} className={`pc-chip ${state.enabled ? 'on' : ''}`} style={{ padding: '6px 14px' }}>
          {state.enabled ? 'On, firing calls' : 'Off'}
        </button>
      </div>
      <p className="pc-sub" style={{ marginBottom: 14 }}>Fires random demo calls, some with failures injected, into your own workspace. Each one counts against your daily limit, so it stops on its own when the limit is reached (and after 15 minutes).</p>
      <label style={{ display: 'block', marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12, color: 'var(--mute)' }}>
          <span style={{ letterSpacing: '.14em', textTransform: 'uppercase' }}>Calls per minute</span>
          <span className="mono">{state.callsPerMinute}</span>
        </div>
        <input type="range" min={1} max={12} step={1} value={state.callsPerMinute}
          onChange={(e) => setRate(Number(e.target.value))}
          className="pc-range" style={{ '--pct': `${((state.callsPerMinute - 1) / 11) * 100}%` }} />
      </label>
      {state.stoppedReason && <p className="pc-sub" role="status" style={{ marginBottom: 12 }}>Stopped: {state.stoppedReason}</p>}
      {err && <p className="pc-sub" role="alert" style={{ color: 'var(--red)', marginBottom: 12 }}>{err}</p>}
      <div>
        <p className="mono" style={{ fontSize: 10, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--mute)', margin: '0 0 8px' }}>Which failures to fire</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button onClick={toggleClean} className={`pc-chip ${state.includeCleanRuns ? 'on' : ''}`} title={faultHint('clean_runs')}>{faultLabel('clean_runs')}</button>
          {CHAOS_FAULTS.map((f) => {
            const on = state.faultMix?.includes(f);
            return <button key={f} onClick={() => toggleFault(f)} className={`pc-chip ${on ? 'on red' : ''}`} title={faultHint(f)}>{faultLabel(f)}</button>;
          })}
        </div>
      </div>
    </div>
  );
}

function ControlRoom() {
  return (
    <div>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        Live view of the shared server queue, plus rehearsal controls that only affect your own calls: knock the primary speech provider offline and generate traffic.
      </p>
      <div className="pc-section"><QueueStatsPanel /></div>
      <div className="pc-grid g2 pc-section">
        <OutageToggle />
        <ChaosPanel />
      </div>
    </div>
  );
}

/* ============================================================
   Page
   ============================================================ */
export default function Ops() {
  return (
    <PageChrome
      active="Ops"
      eyebrow="Monitor"
      title="Keep your calls healthy."
      tagline="Set an alert threshold, get suggested fixes for failures that keep recurring, and rehearse outages to watch the backup provider take over."
    >
      <Tabs
        tabs={[
          { id: 'sla',     label: 'Alerts',            render: () => <SLASettings /> },
          { id: 'healing', label: 'Suggested fixes',   render: () => <Healing /> },
          { id: 'queue',   label: 'Outage drills',  render: () => <ControlRoom /> },
        ]}
      />
    </PageChrome>
  );
}
