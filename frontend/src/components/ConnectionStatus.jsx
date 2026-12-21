import { useEffect, useState } from 'react';
import { api, BASE, connectivity } from '../lib/api';

/*
  Small floating banner in the bottom-right (clear of the nav) that shows a plain-English backend
  status. Never exposes the raw API URL — interviewers see a mental model
  ("Live", "Warming up", "Backend offline"), not a hostname.
*/
export default function ConnectionStatus() {
  const [tone, setTone] = useState('checking');
  const [hidden, setHidden] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');

  // One-time probe + subscribe to connectivity state
  useEffect(() => {
    let cancelled = false;
    let hideTimer;
    // A healthy, fast connection is not news: only speak up when the first check is slow or fails.
    const slowTimer = setTimeout(() => setSlow(true), 2500);

    const probe = async () => {
      try {
        const r = await fetch(BASE + '/health', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        const body = await r.json().catch(() => ({}));
        if (cancelled) return;
        clearTimeout(slowTimer);
        if (r.ok && body?.ready) {
          setTone('ok');
          hideTimer = setTimeout(() => setHidden(true), 4000);
        } else if (r.ok) {
          setTone('warming');
        } else {
          setTone('down');
          setError(`Backend returned ${r.status}`);
        }
      } catch (e) {
        if (cancelled) return;
        setTone('down');
        setError(e?.name === 'TimeoutError' ? 'Backend timed out' : 'Backend not reachable');
      }
    };
    probe();

    const listener = () => {
      if (connectivity.online) {
        setTone((t) => (t === 'down' ? 'ok' : t));
        setError('');
      } else {
        setTone('down');
        setError(connectivity.lastError ?? 'Backend not reachable');
      }
    };
    connectivity.listeners.add(listener);

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      if (hideTimer) clearTimeout(hideTimer);
      connectivity.listeners.delete(listener);
    };
  }, []);

  if (hidden || (!slow && (tone === 'checking' || tone === 'ok'))) return null;

  const palette = {
    checking: { dot: '#aeaeb2', label: 'Connecting…',        sub: 'Waking up the analysis server' },
    warming:  { dot: '#ff9f0a', label: 'Almost ready',        sub: 'The server is starting up. Try again in a few seconds.' },
    ok:       { dot: '#30d158', label: 'Ready',               sub: 'Connected to the analysis server' },
    down:     { dot: '#ff3b30', label: 'Server unavailable',  sub: error || 'The analysis server is not responding. Try again shortly.' },
  }[tone];

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed', bottom: 16, right: 16, zIndex: 9999,
        background: 'rgba(255,255,255,0.86)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)',
        border: '0.5px solid rgba(0,0,0,0.1)',
        color: '#1d1d1f', borderRadius: 14, padding: '11px 14px', maxWidth: 320,
        fontFamily: 'var(--sans)', fontSize: 13,
        boxShadow: '0 10px 30px rgba(0,0,0,.12)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
        <span style={{ width: 8, height: 8, borderRadius: 999, background: palette.dot }} />
        <b style={{ fontWeight: 600 }}>{palette.label}</b>
        <button
          onClick={() => setHidden(true)}
          style={{ marginLeft: 'auto', background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', fontSize: 14, padding: 0 }}
          aria-label="Dismiss"
        >×</button>
      </div>
      <div style={{ opacity: 0.75 }}>{palette.sub}</div>
    </div>
  );
}
