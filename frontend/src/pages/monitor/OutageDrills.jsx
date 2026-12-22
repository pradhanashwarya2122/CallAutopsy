import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useLiveCallFeed } from '../../hooks/useLiveCallFeed';
import { errText } from './errText';
import { faultHint, faultLabel } from '../../lib/faults';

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

export function OutageDrills() {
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
