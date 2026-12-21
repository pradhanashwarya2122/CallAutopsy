import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageChrome from '../components/PageChrome';
import { CopyField, useAction } from '../components/ui';
import { api } from '../lib/api';
import { currentWorkspace, getProfile, openWorkspace, signedIn, signedOut } from '../lib/session';
import { switchWorkspace } from '../lib/workspace';
import '../styles/bot.css';

// Links in emails carry their token after #, which browsers never send to a server.
const hashToken = (name) => new URLSearchParams(window.location.hash.slice(1)).get(name);
const clearHash = () => window.history.replaceState(null, '', window.location.pathname);

export default function Account() {
  const [reset] = useState(() => hashToken('reset'));
  const [verify] = useState(() => hashToken('verify'));
  const [invite] = useState(() => hashToken('invite'));
  const p = getProfile();
  if (reset) return <PageChrome active="Account" title="Choose a new password"><Reset token={reset} /></PageChrome>;
  return (
    <PageChrome active="Account" title={p ? 'Account' : 'Keep your calls safe'} tagline={p ? null : 'An account protects your calls, lets your team in, and switches on imports and alerts. Free.'}>
      <div className="bt-stack">
        {verify && <Verify token={verify} />}
        {p ? <>{invite && <Accept token={invite} />}<Signed p={p} /></> : <SignIn invite={invite} />}
      </div>
    </PageChrome>
  );
}

function Verify({ token }) {
  const { run, note } = useAction();
  useEffect(() => { clearHash(); run(() => api.verifyEmail(token), 'Your email is confirmed.'); }, []);
  return note;
}
function Reset({ token }) {
  const [password, setPassword] = useState('');
  const { busy, run, note } = useAction();
  const go = async (e) => { e.preventDefault(); const r = await run(() => api.resetPassword({ token, password })); if (r) signedIn(r); };
  return <form className="pc-panel bt-form bt-narrow" onSubmit={go}><label>New password<input className="pc-input" type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label><p className="pc-sub" style={{ margin: 0 }}>At least 10 characters.</p><button className="pc-btn" disabled={busy}>Save and sign in</button>{note}</form>;
}
function Accept({ token }) {
  const [inv, setInv] = useState(null);
  const { busy, run, note } = useAction();
  useEffect(() => { run(async () => setInv(await api.lookInvite(token))); }, []);
  const go = async () => { const r = await run(() => api.acceptInvite(token)); if (r) openWorkspace(r.workspaceId); };
  return <div className="pc-panel bt-stack">{inv && <><p className="pc-h" style={{ margin: 0 }}>Join “{inv.workspace}”</p><p className="pc-sub" style={{ margin: 0 }}>This invitation is for {inv.email}.</p><div className="bt-row"><button className="pc-btn" disabled={busy} onClick={go}>Accept</button><button className="pc-btn ghost" onClick={() => { clearHash(); window.location.reload(); }}>Not now</button></div></>}{note}</div>;
}

function SignIn({ invite }) {
  const [sp] = useSearchParams();
  const locked = sp.get('locked');
  const [mode, setMode] = useState(locked ? 'in' : 'up');
  const [f, setF] = useState({ email: '', password: '', workspaceName: '' });
  const [keep, setKeep] = useState(true);
  const [mine, setMine] = useState(0);
  const [inv, setInv] = useState(null);
  const { busy, run, note, setMsg } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => {
    if (invite) api.lookInvite(invite).then((r) => { setInv(r); setF((x) => ({ ...x, email: r.email })); }).catch((e) => setMsg({ ok: false, text: e.message }));
    if (!locked) Promise.all([api.botCalls(), api.mySummary()]).then(([b, s]) => setMine(b.calls.length + s.total_calls)).catch(() => {});
  }, []);
  const go = async (e) => {
    e.preventDefault();
    if (mode === 'forgot') { await run(() => api.forgot(f.email), 'If there is an account with that email, a link is on its way.'); return; }
    const r = await run(() => (mode === 'up' ? api.signUp(f) : api.signIn({ ...f, keepCalls: keep && mine > 0 })));
    if (r) signedIn(r, invite ? `/account#invite=${invite}` : sp.get('next')?.match(/^\/(?!\/)[\w/?=&-]*$/)?.[0] ?? '/bot');
  };
  return (
    <form className="pc-panel bt-form bt-narrow" onSubmit={go}>
      {inv && <p className="bt-msg note">You are invited to “{inv.workspace}”. {mode === 'up' ? 'Create an account' : 'Sign in'} with {inv.email} to join.</p>}
      {locked && <p className="bt-msg note">This browser was looking at a workspace that needs an account. Sign in to open it, or <button type="button" className="bt-link" onClick={() => { clearHash(); window.history.replaceState(null, '', '/account'); switchWorkspace(null); }}>start with an empty one</button>.</p>}
      {mode !== 'forgot' && <div className="pc-tabs" style={{ margin: 0, justifySelf: 'start' }}>{[['up', 'Create account'], ['in', 'Sign in']].map(([m, l]) => <button key={m} type="button" className={mode === m ? 'on' : ''} onClick={() => { setMode(m); setMsg(null); }}>{l}</button>)}</div>}
      {mode === 'up' && !inv && <label>Company or team name<input className="pc-input" maxLength={80} autoComplete="organization" value={f.workspaceName} onChange={set('workspaceName')} /></label>}
      <label>Email<input className="pc-input" type="email" required autoComplete="email" value={f.email} onChange={set('email')} /></label>
      {mode !== 'forgot' && <label>Password<input className="pc-input" type="password" required minLength={mode === 'up' ? 10 : undefined} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} />{mode === 'up' && <span className="pc-sub">At least 10 characters.</span>}</label>}
      {mode === 'in' && mine > 0 && <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Move the {mine === 1 ? 'call' : `${mine} calls`} in this browser into my account</label>}
      <button className="pc-btn" disabled={busy}>{busy ? 'One moment…' : mode === 'up' ? 'Create account' : mode === 'in' ? 'Sign in' : 'Send reset link'}</button>
      {note}
      {mode === 'up' && <p className="pc-sub" style={{ margin: 0 }}>By creating an account you agree to the <Link className="bt-link" to="/terms">terms</Link> and the <Link className="bt-link" to="/privacy">privacy policy</Link>.{mine > 0 && ' The calls in this browser come with you.'}</p>}
      {mode === 'in' && <button type="button" className="bt-link" style={{ justifySelf: 'start' }} onClick={() => { setMode('forgot'); setMsg(null); }}>Forgot your password?</button>}
      {mode === 'forgot' && <button type="button" className="bt-link" style={{ justifySelf: 'start' }} onClick={() => { setMode('in'); setMsg(null); }}>Back to sign in</button>}
    </form>
  );
}

function Signed({ p }) {
  const ws = currentWorkspace();
  const mail = useAction();
  const out = async () => { await api.signOut().catch(() => {}); signedOut(); };
  return (
    <>
      <section className="pc-panel">
        <div className="bt-row between"><div><p className="pc-h" style={{ margin: 0 }}>{p.user.name || p.user.email}</p><p className="pc-sub" style={{ margin: 0 }}>{p.user.name ? p.user.email : p.user.email_verified ? 'Email confirmed' : 'Email not confirmed'}</p></div><button className="pc-btn ghost small" onClick={out}>Sign out</button></div>
        {!p.user.email_verified && p.email_ready && <p className="pc-sub" style={{ margin: '12px 0 0' }}>Confirm your email to receive alerts. <button className="bt-link" disabled={mail.busy} onClick={() => mail.run(() => api.sendVerify(), 'Sent. Check your inbox.')}>Send the link again</button></p>}
        {mail.note}
        <details style={{ marginTop: 16 }}><summary>Change password</summary><Password /></details>
      </section>
      <Workspaces p={p} ws={ws} />
      {ws && <Team ws={ws} />}
      <Data ws={ws} />
    </>
  );
}
function Password() {
  const [f, setF] = useState({ current: '', password: '' });
  const { busy, run, note } = useAction();
  const go = async (e) => { e.preventDefault(); const r = await run(() => api.changePassword(f)); if (r) signedIn({ token: r.token }, '/account'); };
  return <form className="bt-form bt-narrow" style={{ marginTop: 14 }} onSubmit={go}><label>Current password<input className="pc-input" type="password" required autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></label><label>New password<input className="pc-input" type="password" required minLength={10} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label><div><button className="pc-btn" disabled={busy}>Change password</button></div><p className="pc-sub" style={{ margin: 0 }}>Signs you out on your other devices.</p>{note}</form>;
}

function Workspaces({ p, ws }) {
  const [name, setName] = useState('');
  const { busy, run, note } = useAction();
  const rename = async () => { const n = window.prompt('New name', ws.name); if (n?.trim() && await run(() => api.renameWorkspace(n))) window.location.reload(); };
  const create = async (e) => { e.preventDefault(); const r = await run(() => api.createWorkspace(name)); if (r) openWorkspace(r.workspace.id); };
  return (
    <section className="pc-panel">
      <p className="pc-h">Workspaces</p>
      {p.workspaces.map((w) => <div className="bt-people" key={w.id}><span><b style={{ fontWeight: 600 }}>{w.name}</b> <span className="pc-sub">{w.role === 'owner' ? 'You own this' : 'Member'}</span></span>{w.id === ws?.id ? <span className="bt-row"><span className="pc-tag green">Open</span>{w.role === 'owner' && <button className="bt-link" onClick={rename}>Rename</button>}</span> : <button className="bt-link" onClick={() => openWorkspace(w.id)}>Switch to this</button>}</div>)}
      <details style={{ marginTop: 14 }}><summary>New workspace</summary><form className="bt-copy bt-narrow" style={{ marginTop: 12 }} onSubmit={create}><input className="pc-input" style={{ fontFamily: 'inherit', fontSize: 15 }} aria-label="Workspace name" required maxLength={80} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} /><button className="pc-btn" disabled={busy}>Create</button></form></details>
      {note}
    </section>
  );
}

function Team({ ws }) {
  const [t, setT] = useState(null);
  const [email, setEmail] = useState('');
  const [link, setLink] = useState(null);
  const { busy, run, note } = useAction();
  const load = () => api.team().then(setT).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!t) return null;
  const owner = t.role === 'owner';
  const invite = async (e) => { e.preventDefault(); const r = await run(() => api.invite({ email })); if (r) { setLink({ ...r, email }); setEmail(''); load(); } };
  const remove = async (m) => {
    const me = m.id === t.you;
    if (!window.confirm(me ? `Leave "${ws.name}"?` : `Remove ${m.email}?`) || !(await run(() => api.removeMember(m.id)))) return;
    if (me) window.location.reload(); else load();
  };
  return (
    <section className="pc-panel bt-stack">
      <p className="pc-h" style={{ margin: 0 }}>Team in “{ws.name}”</p>
      <div>
        {t.members.map((m) => <div className="bt-people" key={m.id}><span>{m.email}{m.id === t.you && ' (you)'}</span><span className="bt-row">{owner && m.id !== t.you ? <select aria-label={`Role of ${m.email}`} style={{ width: 'auto', padding: '6px 34px 6px 12px', fontSize: 14 }} value={m.role} onChange={(e) => run(() => api.setRole(m.id, e.target.value)).then(load)}><option value="member">Member</option><option value="owner">Owner</option></select> : <span className="pc-sub">{m.role === 'owner' ? 'Owner' : 'Member'}</span>}{(owner || m.id === t.you) && t.members.length > 1 && <button className="bt-link red" onClick={() => remove(m)}>{m.id === t.you ? 'Leave' : 'Remove'}</button>}</span></div>)}
        {t.invites.map((i) => <div className="bt-people" key={i.id}><span>{i.email} <span className="pc-sub">invited</span></span><button className="bt-link red" onClick={() => run(() => api.cancelInvite(i.id)).then(load)}>Cancel</button></div>)}
      </div>
      {owner && <form className="bt-copy bt-narrow" onSubmit={invite}><input className="pc-input" style={{ fontFamily: 'inherit', fontSize: 15 }} type="email" required aria-label="Email to invite" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} /><button className="pc-btn" disabled={busy}>Invite</button></form>}
      {link && <><p className={`bt-msg ${link.emailed ? 'ok' : 'note'}`}>{link.emailed ? `Invitation sent to ${link.email}.` : `Send this link to ${link.email}. It works for 7 days, only with that email.`}</p>{!link.emailed && <CopyField value={link.link} label="Invitation link" />}</>}
      {owner ? <p className="pc-sub" style={{ margin: 0 }}>Members can check calls, edit facts and delete single calls. Owners also manage the team, keys, imports, alerts and deletion.</p> : null}
      {note}
    </section>
  );
}

function Data({ ws }) {
  const [s, setS] = useState(null);
  const [password, setPassword] = useState('');
  const { busy, run, note } = useAction();
  useEffect(() => { api.settings().then(setS).catch(() => {}); }, []);
  const owner = ws?.role === 'owner';
  const wipe = async () => { if (window.prompt(`This deletes every call, recording, report and company fact in "${ws.name}". It cannot be undone.\n\nType DELETE to confirm.`) === 'DELETE') run(() => api.deleteAllData(), 'Everything in this workspace has been deleted.'); };
  const close = async (e) => { e.preventDefault(); if (window.confirm('Delete your account, and every workspace that only you are in? This cannot be undone.') && await run(() => api.deleteAccount(password))) signedOut(); };
  return (
    <section className="pc-panel bt-stack">
      <p className="pc-h" style={{ margin: 0 }}>Your data</p>
      {s && ws && <label className="bt-field bt-narrow">Delete calls automatically
        <select disabled={!owner || busy} value={s.retention_days ?? 'default'} onChange={(e) => { const d = Number(e.target.value); if ([7, 30].includes(d) && !window.confirm(`Calls older than ${d} days will be deleted within 15 minutes. Continue?`)) return; run(async () => setS(await api.setRetention(d)), 'Saved.'); }}>
          {s.retention_days == null && <option value="default">After {s.default_retention_days} days (standard)</option>}
          {[7, 30, 90, 180, 365].map((d) => <option key={d} value={d}>After {d} days</option>)}<option value={0}>Never</option>
        </select></label>}
      {owner && <div><button className="pc-btn danger small" disabled={busy} onClick={wipe}>Delete all data in this workspace</button></div>}
      <details><summary>Delete my account</summary><form className="bt-copy bt-narrow" style={{ marginTop: 12 }} onSubmit={close}><input className="pc-input" style={{ fontFamily: 'inherit', fontSize: 15 }} type="password" required autoComplete="current-password" aria-label="Your password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} /><button className="pc-btn danger" disabled={busy}>Delete</button></form></details>
      {note}
    </section>
  );
}
