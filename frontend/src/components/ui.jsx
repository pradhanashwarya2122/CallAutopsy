import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProfile } from '../lib/session';
import { issueLabel } from '../lib/faults';

export function CopyField({ value, label }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* the field can be selected by hand */ } };
  return (
    <div className="bt-copy">
      <input className="pc-input" readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} />
      <button type="button" className="pc-btn ghost" onClick={copy}>{done ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

// Runs a request, keeps its error or success message, and blocks double clicks.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const run = useCallback(async (fn, okText) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (okText) setMsg({ ok: true, text: okText }); return r ?? true; }
    catch (e) { setMsg({ ok: false, text: e?.name === 'ApiError' ? e.message : 'No answer from the server. Check your connection and try again.' }); return null; }
    finally { setBusy(false); }
  }, []);
  return { busy, run, setMsg, note: msg && <p className={`bt-msg ${msg.ok ? 'ok' : ''}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p> };
}

export function NeedsAccount({ what }) {
  return (
    <div className="pc-panel bt-stack" style={{ justifyItems: 'start' }}>
      <p className="pc-h" style={{ margin: 0 }}>{what} need{what.endsWith('s') ? '' : 's'} an account</p>
      <p className="pc-sub" style={{ margin: 0 }}>It is free, and the calls in this browser come with you.</p>
      <Link className="pc-btn" style={{ textDecoration: 'none' }} to="/account">Create account or sign in</Link>
    </div>
  );
}
export const signedInUser = () => getProfile()?.user ?? null;

export function VerdictTag({ call }) {
  if (call.status === 'queued' || call.status === 'in_progress') return <span className="pc-tag blue">Checking…</span>;
  if (call.status === 'error') return <span className="pc-tag amber">Could not check</span>;
  if (call.verdict === 'problem') return <span className="pc-tag red">{issueLabel(call.category)}</span>;
  if (call.verdict === 'incomplete') return <span className="pc-tag amber">Partly checked</span>;
  if (call.verdict === 'minor') return <span className="pc-tag amber">{call.issue_count ? 'Minor issue' : 'Worth a listen'}</span>;
  return <span className="pc-tag green">Good call</span>;
}
