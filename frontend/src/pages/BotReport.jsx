import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageChrome from '../components/PageChrome';
import { useAction } from '../components/ui';
import { useLiveCallFeed } from '../hooks/useLiveCallFeed';
import { api } from '../lib/api';
import { clock, issueLabel } from '../lib/faults';
import '../styles/bot.css';

const GOAL = { yes: 'Caller got it', partly: 'Partly', no: 'Caller did not get it', unclear: 'Unclear' };
const headline = (r) => (r.verdict === 'problem' ? issueLabel(r.category) : r.verdict === 'incomplete' ? 'Only partly checked' : r.issues.length ? 'Fine, with a small issue' : r.verdict === 'minor' ? 'No clear mistake, but worth a listen' : 'A good call');

export default function BotReport() {
  const { id } = useParams();
  const nav = useNavigate();
  const [call, setCall] = useState(null);
  const [missing, setMissing] = useState('');
  const { lastEvent } = useLiveCallFeed({ max: 5 });
  const { busy, run, note } = useAction();
  const load = useCallback(() => api.botCall(id).then((r) => { setCall(r.call); setMissing(''); }).catch((e) => setMissing(e.status === 404 ? 'This call does not exist, or it belongs to another workspace.' : 'The report could not be loaded. Check your connection.')), [id]);
  useEffect(() => { setCall(null); load(); }, [load]);
  useEffect(() => { if (lastEvent?.callId === id) load(); }, [lastEvent, id, load]);
  const waiting = call && (call.status === 'queued' || call.status === 'in_progress');
  useEffect(() => { if (!waiting) return undefined; const t = setInterval(load, 2500); return () => clearInterval(t); }, [waiting, load]);

  const again = (body, ok) => run(async () => setCall((await api.recheck(id, body)).call), ok);
  const remove = async () => { if (window.confirm('Delete this call, its recording and its report? This cannot be undone.') && await run(() => api.deleteCall(id))) nav('/bot'); };
  const r = call?.report;
  return (
    <PageChrome active="Bot" title={call?.title || (missing ? 'Call not found' : 'Call')} tagline={null}>
      <p style={{ margin: '-14px 0 20px' }}><Link className="bt-link" to="/bot">‹ All calls</Link></p>
      {missing && !call && <div className="pc-panel bt-stack"><p style={{ margin: 0 }}>{missing}</p><div><button className="pc-btn ghost" onClick={load}>Try again</button></div></div>}
      {!call && !missing && <div className="pc-panel bt-wait"><span className="bt-spin" /></div>}
      {waiting && <div className="pc-panel bt-wait" role="status"><span className="bt-spin" /><p className="pc-h" style={{ margin: 0 }}>{call.status === 'queued' ? 'Waiting to start' : 'Listening to the call'}</p><p className="pc-sub" style={{ margin: 0 }}>Usually under half a minute. You can leave this page; the report will be waiting.</p></div>}
      {call && !waiting && !r && <div className="pc-panel bt-stack"><p className="pc-h" style={{ margin: 0 }}>This call could not be checked</p><p style={{ margin: 0 }}>{call.error_message ?? 'Something went wrong.'}</p><div className="bt-row"><Link className="pc-btn" style={{ textDecoration: 'none' }} to="/bot">Check another call</Link><button className="pc-btn ghost" disabled={busy} onClick={remove}>Delete</button></div>{note}</div>}
      {r && <Report call={call} r={r} />}
      {r && (
        <div className="pc-section bt-stack">
          {note}
          <div className="bt-row">
            <button className="pc-btn ghost small" disabled={busy} onClick={() => again({}, 'Checked again.')}>{busy ? 'Working…' : 'Check again'}</button>
            {r.checks.speakers !== 'single' && <button className="pc-btn ghost small" disabled={busy} onClick={() => again({ swap: true }, 'Bot and caller swapped.')}>Bot and caller are mixed up</button>}
            <button className="bt-link red" disabled={busy} onClick={remove}>Delete call</button>
          </div>
        </div>
      )}
    </PageChrome>
  );
}

function Report({ call, r }) {
  const audio = useRef(null);
  const [now, setNow] = useState(-1);
  const [noAudio, setNoAudio] = useState(false);
  const [src] = useState(() => api.audioUrl(call.id, 'input'));
  const total = Math.max(r.stats.duration_s, r.turns.at(-1)?.end ?? 0, 1);
  const at = (s) => `${Math.min(100, (s / total) * 100)}%`;
  const play = (s) => { const a = audio.current; if (!a) return; a.currentTime = Math.max(0, s); setNow(s); a.play().catch(() => {}); };
  const seek = (e) => { const b = e.currentTarget.getBoundingClientRect(); play(((e.clientX - b.left) / b.width) * total); };
  const flagged = new Set(r.issues.map((i) => i.turn));
  const single = r.checks.speakers === 'single';
  const name = { bot: 'Bot', caller: 'Caller', unknown: 'Voice' };
  return (
    <div className="bt-stack">
      <section className="pc-panel">
        <div className="bt-verdict">
          <h2>{headline(r)}</h2>
          <span className={`ca-stamp ${r.issues.length ? '' : 'ok'}`}>{r.issues.length ? 'Cause found' : 'Healthy'}</span>
        </div>
        {r.summary && <p style={{ margin: '8px 0 0', fontSize: 16, maxWidth: '68ch' }}>{r.summary}</p>}
        <div className="bt-lanes">
          <span /><div className="bt-marks">{r.issues.map((i, n) => <button key={n} className={i.severity} style={{ left: at(i.at) }} title={`${issueLabel(i.type)} at ${clock(i.at)}`} aria-label={`Play problem ${n + 1}: ${issueLabel(i.type)}`} onClick={() => play(i.at - 1)}>{n + 1}</button>)}</div>
          {(single ? ['unknown'] : ['bot', 'caller']).map((who) => [
            <span key={`${who}-l`}>{name[who]}</span>,
            <div key={who} className={`bt-lane ${who}`} onClick={seek}>{r.turns.filter((t) => t.who === who).map((t, k) => <i key={k} style={{ left: at(t.start), width: at(t.end - t.start) }} />)}</div>,
          ])}
          {now >= 0 && <div className="bt-head"><i style={{ left: at(now) }} /></div>}
        </div>
        {noAudio ? <p className="pc-sub">The recording is not available any more.</p> : <audio ref={audio} className="bt-audio" controls preload="metadata" src={src} onTimeUpdate={(e) => setNow(e.target.currentTime)} onError={() => setNoAudio(true)} />}
        <dl className="bt-stats" style={{ marginTop: 14 }}>
          {r.goal && <div><dt>Caller wanted</dt><dd>{r.goal}</dd></div>}
          {r.goal && <div><dt>Result</dt><dd>{GOAL[r.goal_met]}</dd></div>}
          {r.stats.median_reply_s != null && <div><dt>Bot usually answers in</dt><dd>{r.stats.median_reply_s}s</dd></div>}
          {r.stats.slowest_reply_s != null && <div><dt>Slowest</dt><dd>{r.stats.slowest_reply_s}s</dd></div>}
        </dl>
      </section>
      <div className="bt-report">
        <section className="pc-panel">
          <p className="pc-h">{r.issues.length ? 'What went wrong' : 'What was checked'}</p>
          {!r.issues.length && <p className="pc-sub">{r.verdict === 'incomplete' ? 'See the notes below.' : 'Mishearing, made-up answers, wrong actions, silences, loops, talking over the caller, cut-off replies and dropped calls. Nothing found.'}</p>}
          {r.issues.map((i, n) => (
            <article className="bt-issue" key={n}>
              <h3><span className={`bt-num ${i.severity}`}>{n + 1}</span>{issueLabel(i.type)}<button className="bt-play" onClick={() => play(i.at - 1)}>▶ {clock(i.at)}</button></h3>
              <p>{i.what}</p>
              {i.quote && <q>{i.quote}</q>}
              {(i.fact || i.fix) && <dl>{i.fact && <><dt>Your facts say</dt><dd>{i.fact}</dd></>}{i.fix && <><dt>Change</dt><dd>{i.fix}</dd></>}</dl>}
            </article>
          ))}
          {(r.checks.notes.length > 0 || !r.checks.facts) && (
            <div className="pc-sub" style={{ marginTop: 16, display: 'grid', gap: 6, fontSize: 13.5 }}>
              {r.checks.notes.map((x) => <span key={x}>{x}</span>)}
              {!r.checks.facts && call.input_source !== 'sample' && <span>Answers were not compared with your policies. <Link className="bt-link" style={{ fontSize: 13.5 }} to="/bot?tab=facts">Add company facts</Link></span>}
            </div>
          )}
        </section>
        <section className="pc-panel">
          <p className="pc-h">What was said</p>
          <ul className="bt-talk">
            {r.turns.map((t, n) => (
              <li key={n} className={`${t.who} ${flagged.has(n) ? 'flag' : ''} ${now >= t.start && now < t.end ? 'now' : ''}`}>
                <button onClick={() => play(t.start)}><small>{name[t.who]} · {clock(t.start)}</small>{t.text}</button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="pc-sub" style={{ margin: 0, fontSize: 13 }}>Silences, repeats and overlaps are timed from the recording. The other findings are an AI's judgement, kept only when the quote is really in the transcript. Listen before you act on them.</p>
    </div>
  );
}
