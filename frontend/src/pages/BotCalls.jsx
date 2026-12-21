import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageChrome from '../components/PageChrome';
import { CopyField, NeedsAccount, signedInUser, useAction, VerdictTag } from '../components/ui';
import { useLiveCallFeed } from '../hooks/useLiveCallFeed';
import { api, BASE } from '../lib/api';
import { currentWorkspace } from '../lib/session';
import '../styles/bot.css';

const TABS = [['calls', 'Calls'], ['facts', 'Company facts'], ['import', 'Import & API']];
const day = (d) => new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function BotCalls() {
  const [sp, setSp] = useSearchParams();
  const tab = TABS.some(([id]) => id === sp.get('tab')) ? sp.get('tab') : 'calls';
  return (
    <PageChrome active="Bot" title="Check my bot's call" tagline="Upload a recording of your bot talking to a caller. See what it got wrong, hear the moment, and know what to change.">
      <div className="pc-tabs" role="tablist">
        {TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setSp(id === 'calls' ? {} : { tab: id }, { replace: true })}>{label}</button>)}
      </div>
      {tab === 'calls' ? <Calls /> : tab === 'facts' ? <Facts /> : <Import />}
    </PageChrome>
  );
}

function Calls() {
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [examples, setExamples] = useState([]);
  const [over, setOver] = useState(false);
  const [language, setLanguage] = useState('en');
  const input = useRef(null);
  const { busy, run, note, setMsg } = useAction();
  const { lastEvent } = useLiveCallFeed({ max: 5 });

  const load = useCallback(() => api.botCalls().then((r) => { setData((d) => ({ ...r, calls: [...r.calls, ...(d?.calls ?? []).filter((c) => c.started_at < (r.calls.at(-1)?.started_at ?? '') && r.calls.length >= 50)] })); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); api.botExamples().then((r) => setExamples(r.examples)).catch(() => {}); }, [load]);
  useEffect(() => { if (lastEvent?.type?.startsWith('bot.')) load(); }, [lastEvent, load]);
  const working = data?.calls.some((c) => c.status === 'queued' || c.status === 'in_progress');
  useEffect(() => { if (!working) return undefined; const t = setInterval(load, 4000); return () => clearInterval(t); }, [working, load]);

  const start = async (what) => { const r = await run(() => api.checkCall({ ...what, language })); if (r) nav(`/bot/${r.callId}`); };
  const pick = async (files) => {
    const list = [...(files ?? [])];
    if (!list.length || busy) return;
    const max = data?.max_upload_bytes ?? 25 * 1048576;
    const big = list.find((f) => f.size > max);
    if (big) return setMsg({ ok: false, text: `${big.name} is over ${Math.round(max / 1048576)} MB. Try an mp3 version.` });
    if (list.length === 1) return start({ file: list[0] });
    let done = 0;
    for (const file of list.slice(0, 20)) {
      if (done) await new Promise((r) => setTimeout(r, 3100)); // the server takes one upload every three seconds
      if (!(await run(() => api.checkCall({ file, language }), `Added ${done + 1} of ${Math.min(20, list.length)}.`))) break;
      done += 1; load();
    }
  };
  const more = async () => { const r = await run(() => api.botCalls(data.calls.at(-1).started_at)); if (r) setData((d) => ({ ...d, calls: [...d.calls, ...r.calls], end: r.calls.length < 50 })); };

  return (
    <div className="bt-stack">
      <section className={`bt-drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files); }}>
        <h2>Drop a call recording here</h2>
        <p className="pc-sub">wav, mp3, m4a, ogg, webm or flac, up to {Math.round((data?.max_upload_bytes ?? 26214400) / 1048576)} MB. Stereo recordings, with the bot and the caller on separate sides, give the best results.</p>
        <div className="bt-row" style={{ justifyContent: 'center' }}>
          <button className="pc-btn" disabled={busy} onClick={() => input.current.click()}>{busy ? 'Uploading…' : 'Choose a recording'}</button>
          <select aria-label="Language of the call" style={{ width: 'auto' }} value={language} onChange={(e) => setLanguage(e.target.value)}><option value="en">English</option><option value="multi">Another or mixed languages</option></select>
        </div>
        <input ref={input} type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
        <p className="pc-sub" style={{ fontSize: 13 }}>Only upload calls you are allowed to share. <Link className="bt-link" style={{ fontSize: 13, whiteSpace: 'nowrap' }} to="/privacy">What happens to them</Link></p>
        {note}
      </section>

      {examples.length > 0 && (
        <section className="pc-panel">
          <p className="pc-h">No recording at hand? Try one of these</p>
          {[...new Set(examples.map((x) => x.group))].map((g) => <div key={g} className="bt-group"><h3>{g}</h3><div className="bt-examples">{examples.filter((x) => x.group === g).map((x) => <button key={x.id} className="bt-example" disabled={busy} onClick={() => start({ exampleId: x.id })}><b>{x.title}</b><span>{x.about}</span></button>)}</div></div>)}
        </section>
      )}

      <section className="pc-panel">
        <div className="bt-row between" style={{ marginBottom: 6 }}>
          <p className="pc-h" style={{ margin: 0 }}>Your calls</p>
          {data?.checked > 0 && <span className="pc-sub">{data.bad} of {data.checked} went badly · {Math.max(0, data.daily_limit - data.daily_used)} checks left today</span>}
        </div>
        {failed && !data ? <p className="pc-sub">Your calls could not be loaded. <button className="bt-link" onClick={load}>Try again</button></p>
          : !data ? <p className="pc-sub">Loading…</p>
          : !data.calls.length ? <p className="pc-sub">Nothing yet. Checked calls appear here.</p> : (
            <>
              <ul className="bt-list">
                {data.calls.map((c) => (
                  <li key={c.id}><Link className="bt-call" to={`/bot/${c.id}`}><b>{c.title || 'Call'}</b><VerdictTag call={c} /><small>{c.error_message ?? c.summary ?? ' '}</small><time>{day(c.started_at)}</time></Link></li>
                ))}
              </ul>
              {data.calls.length >= 50 && !data.end && <button className="pc-btn ghost small" style={{ marginTop: 12 }} disabled={busy} onClick={more}>Show older calls</button>}
            </>
          )}
      </section>
    </div>
  );
}

function Facts() {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const { busy, run, note } = useAction();
  const load = () => run(async () => setData(await api.facts()));
  useEffect(() => { load(); }, []);
  const used = data?.facts.reduce((n, f) => n + f.content.length, 0) ?? 0;
  const save = async (e) => { e.preventDefault(); if (await run(() => api.saveFact(edit))) { setEdit(null); load(); } };
  const remove = async (f) => { if (window.confirm(`Delete "${f.title}"?`) && await run(() => api.deleteFact(f.id))) load(); };
  const readFile = async (file) => { if (!file) return; const content = await file.text(); setEdit((x) => ({ ...x, title: x.title || file.name.replace(/\.[^.]+$/, ''), content })); };
  return (
    <div className="bt-stack">
      <p className="pc-sub bt-text" style={{ margin: 0 }}>Paste what your bot is supposed to know: policies, prices, opening hours, your FAQ. When it says something different on a call, the report shows both side by side.</p>
      {edit ? (
        <form className="pc-panel bt-form" onSubmit={save}>
          <label>Name<input className="pc-input" required maxLength={120} placeholder="Refund policy" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
          <label>Text<textarea className="pc-input" required placeholder="Items can be returned within 30 days of delivery…" value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} /></label>
          <div className="bt-row"><button className="pc-btn" disabled={busy}>Save</button><button type="button" className="pc-btn ghost" onClick={() => setEdit(null)}>Cancel</button>
            <label className="bt-link" style={{ display: 'inline', cursor: 'pointer' }}>Fill from a text file<input type="file" accept=".txt,.md,.csv,text/plain" hidden onChange={(e) => readFile(e.target.files[0])} /></label></div>
          {note}
        </form>
      ) : <div className="bt-row"><button className="pc-btn" onClick={() => setEdit({ title: '', content: '' })}>Add facts</button>{note}</div>}
      {data?.facts.map((f) => (
        <div key={f.id} className="pc-panel">
          <div className="bt-row between"><p className="pc-h" style={{ margin: 0 }}>{f.title}</p><span className="bt-row"><button className="bt-link" onClick={() => { setEdit(f); window.scrollTo?.(0, 0); }}>Edit</button><button className="bt-link red" onClick={() => remove(f)}>Delete</button></span></div>
          <p className="pc-sub" style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical' }}>{f.content}</p>
        </div>
      ))}
      {data && (data.facts.length ? <p className="pc-sub">{used.toLocaleString()} of {data.max_chars.toLocaleString()} characters used. New calls use these right away; open an older report and choose “Check again” to apply them there.</p> : !edit && <p className="pc-sub">Without any, made-up answers are only caught when the caller objects.</p>)}
    </div>
  );
}

const PROVIDERS = [
  { id: 'twilio', name: 'Twilio', fields: [['accountSid', 'Account SID'], ['authToken', 'Auth Token']], steps: ['Record calls in two channels: set record to "record-from-answer-dual".', 'Use the address above as the recording status callback.'] },
  { id: 'vapi', name: 'Vapi', fields: [['apiKey', 'Private API key']], steps: ['In your assistant, open Advanced and paste the address above as the Server URL.', 'Make sure "end-of-call-report" is among the server messages, and recording is on.'] },
  { id: 'retell', name: 'Retell', fields: [['apiKey', 'API key (the one with the webhook badge)']], steps: ['In the Retell dashboard, open Webhooks and paste the address above.', 'Keep the "call_ended" event switched on.'] },
];

function Import() {
  const user = signedInUser();
  const owner = currentWorkspace()?.role === 'owner';
  const [list, setList] = useState(null);
  const load = useCallback(() => api.integrations().then((r) => setList(r.integrations)).catch(() => setList([])), []);
  useEffect(() => { if (user && owner) load(); }, [load]);
  if (!user) return <NeedsAccount what="Imports and API keys" />;
  if (!owner) return <div className="pc-panel"><p className="pc-sub" style={{ margin: 0 }}>Only a workspace owner can manage imports and API keys.</p></div>;
  return (
    <div className="bt-stack">
      <p className="pc-sub bt-text" style={{ margin: 0 }}>Connect your phone platform and every finished call is checked by itself.</p>
      {list && PROVIDERS.map((p) => <Provider key={p.id} p={p} it={list.find((i) => i.provider === p.id)} reload={load} />)}
      <Keys />
    </div>
  );
}

function Provider({ p, it, reload }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({});
  const { busy, run, note } = useAction();
  const save = async (e) => { e.preventDefault(); if (await run(() => api.connect(p.id, v))) { setOpen(false); setV({}); reload(); } };
  const off = async () => { if (window.confirm(`Disconnect ${p.name}? Calls already imported stay.`) && await run(() => api.disconnect(p.id))) reload(); };
  return (
    <section className="pc-panel bt-stack">
      <div className="bt-row between">
        <p className="pc-h" style={{ margin: 0 }}>{p.name}</p>
        {it ? <span className="pc-sub">{it.last_event_at ? `${it.imported_count} imported, last ${day(it.last_event_at)}` : 'Waiting for the first call'}</span> : !open && <button className="pc-btn ghost small" onClick={() => setOpen(true)}>Connect</button>}
      </div>
      {it?.last_error && <p className="bt-msg">{it.last_error}</p>}
      {it && !open && (
        <>
          <CopyField value={it.webhook_url} label={`${p.name} webhook address`} />
          <ol className="bt-steps">{p.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="bt-row"><button className="bt-link" onClick={() => setOpen(true)}>Change key</button><button className="bt-link red" disabled={busy} onClick={off}>Disconnect</button></div>
        </>
      )}
      {open && (
        <form className="bt-form bt-narrow" onSubmit={save} autoComplete="off">
          {p.fields.map(([k, label]) => <label key={k}>{label}<input className="pc-input" required type={k === 'accountSid' ? 'text' : 'password'} autoComplete="off" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>)}
          <p className="pc-sub" style={{ margin: 0 }}>Used to verify {p.name}'s messages and download recordings. Stored encrypted.</p>
          <div className="bt-row"><button className="pc-btn" disabled={busy}>Save</button><button type="button" className="pc-btn ghost" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      )}
      {note}
    </section>
  );
}

function Keys() {
  const [keys, setKeys] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [name, setName] = useState('');
  const { busy, run, note } = useAction();
  const load = () => api.apiKeys().then((r) => setKeys(r.keys)).catch(() => setKeys([]));
  useEffect(() => { load(); }, []);
  const make = async (e) => { e.preventDefault(); const r = await run(() => api.createKey(name)); if (r) { setFresh(r.key); setName(''); load(); } };
  const drop = async (k) => { if (window.confirm(`Delete "${k.name}"? Anything using it stops working.`) && await run(() => api.deleteKey(k.id))) load(); };
  return (
    <section className="pc-panel bt-stack">
      <p className="pc-h" style={{ margin: 0 }}>API keys</p>
      {fresh && <><p className="bt-msg note">Copy this key now. It is not shown again.</p><CopyField value={fresh} label="New API key" /></>}
      <div>{keys?.map((k) => <div className="bt-people" key={k.id}><span>{k.name} <span className="pc-sub mono" style={{ fontSize: 13 }}>{k.prefix}…</span> <span className="pc-sub">{k.last_used_at ? `used ${day(k.last_used_at)}` : 'never used'}</span></span><button className="bt-link red" onClick={() => drop(k)}>Delete</button></div>)}</div>
      <form className="bt-copy bt-narrow" onSubmit={make}><input className="pc-input" style={{ fontFamily: 'inherit', fontSize: 15 }} aria-label="Name for the new key" placeholder="Name, e.g. Production" value={name} onChange={(e) => setName(e.target.value)} /><button className="pc-btn" disabled={busy}>Create</button></form>
      {note}
      <details><summary>How to send a call</summary>
        <div className="bt-stack" style={{ marginTop: 12 }}>
          <code className="bt-code">{`# Send a file\ncurl ${BASE}/v1/calls \\\n  -H "Authorization: Bearer YOUR_KEY" \\\n  -F audio=@call.mp3\n\n# Or a link to the recording\ncurl ${BASE}/v1/calls \\\n  -H "Authorization: Bearer YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"recordingUrl":"https://…/call.mp3","externalId":"call-123"}'\n\n# Read the report\ncurl ${BASE}/v1/calls/CALL_ID -H "Authorization: Bearer YOUR_KEY"`}</code>
          <p className="pc-sub" style={{ margin: 0 }}>The report is ready when status is "completed" (fine) or "failed" (serious problem found). Sending the same externalId twice checks the call once.</p>
        </div>
      </details>
    </section>
  );
}
