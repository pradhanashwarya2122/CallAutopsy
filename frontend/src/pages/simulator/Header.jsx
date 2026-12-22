import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getWorkspaceId, isValidWorkspaceId, switchWorkspace } from '../../lib/workspace';
import { currentWorkspace, getProfile } from '../../lib/session';
import { Skeleton } from '../../components/Skeleton';
import { formatUsd } from './helpers';

export function WorkspaceChip() {
  const id = getWorkspaceId();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [other, setOther] = useState('');
  const [err, setErr] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErr('Copy failed. Select the key and copy it manually.');
    }
  };
  const useKey = () => {
    if (!isValidWorkspaceId(other)) { setErr('That is not a valid workspace key.'); return; }
    if (window.confirm('Switch to that workspace? Save your current key first if you want to come back.')) switchWorkspace(other);
  };
  const fresh = () => {
    if (window.confirm('Start a new empty workspace? Your current calls stay saved under your current key.')) switchWorkspace(null);
  };

  if (getProfile()) return <span className="ap-ws"><Link className="ap-ws-btn" style={{ textDecoration: 'none' }} to="/account">{currentWorkspace()?.name ?? 'Account'}</Link></span>;
  return (
    <span className="ap-ws" ref={ref}>
      <button type="button" className="ap-ws-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Your private workspace">
        My workspace · {id.slice(0, 6)}
      </button>
      {open && (
        <div className="ap-pop" role="dialog" aria-label="Workspace">
          <p><b>Your calls are private to this browser.</b> Clearing site data loses them, and anyone who has this key can see them. <Link to="/account">Create a free account</Link> to protect and keep them.</p>
          <input className="ap-input" readOnly value={id} onFocus={(e) => e.target.select()} aria-label="Workspace key" />
          <div className="row">
            <button type="button" className="ap-btn" onClick={copy}>{copied ? 'Copied' : 'Copy key'}</button>
            <button type="button" className="ap-btn danger" onClick={fresh}>Start fresh</button>
          </div>
          <hr />
          <p>Open a workspace from another device:</p>
          <input className="ap-input" placeholder="Paste a workspace key" value={other} onChange={(e) => { setOther(e.target.value); setErr(''); }} aria-label="Workspace key to switch to" />
          <div className="row"><button type="button" className="ap-btn ghost" onClick={useKey} disabled={!other.trim()}>Switch</button></div>
          {err && <p className="ap-msg err" role="alert">{err}</p>}
        </div>
      )}
    </span>
  );
}

export function StatsRibbon({ summary }) {
  if (!summary) return <Skeleton className="h-6 w-72" />;
  const finished = summary.total_calls - summary.in_flight;
  const breached = finished >= 5 && summary.failure_rate > summary.sla_target_rate;
  const left = Math.max(0, summary.daily_limit - summary.daily_used);
  return (
    <>
      {finished >= 5 && (
        <span className={`ap-pill ${breached ? 'bad' : ''}`}>{breached ? `Failure rate above ${summary.sla_target_rate}% target` : 'Within failure target'}</span>
      )}
      <span className="ap-stat" style={{ '--dot': '#b3141d' }}>Calls<b>{summary.total_calls}</b></span>
      <span className="ap-stat" style={{ '--dot': '#e2372b' }}>Failed<b>{summary.failures}{finished > 0 ? ` (${summary.failure_rate.toFixed(0)}%)` : ''}</b></span>
      <span className="ap-stat" style={{ '--dot': '#1d1d1f' }}>Avg time<b>{finished > 0 ? `${summary.avg_latency_s.toFixed(1)}s` : '—'}</b></span>
      <span className="ap-stat" style={{ '--dot': '#b9b1a3' }}>Spent<b>{formatUsd(summary.total_cost_usd)}</b></span>
      <span className="ap-ribbon-note">{left} of {summary.daily_limit} analyses left today</span>
    </>
  );
}
