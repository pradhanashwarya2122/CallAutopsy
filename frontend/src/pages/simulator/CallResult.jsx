import { Link } from 'react-router-dom';
import { WaveformIcon } from '../../components/Icons';
import { Skeleton } from '../../components/Skeleton';
import { COST_ORDER, formatUsd, metaFor, RING, STAGE_NAME, STAGE_ORDER, stageOfFailure, whenFull } from './helpers';
import { ArrowRight, ChevL, ChevR, Tick, WarnTri, XCircle } from './icons';
import { api } from '../../lib/api';

export function CallDetails({ detail, state, cases, selectedId, onSelect }) {
  const idx = cases ? cases.findIndex((c) => c.id === selectedId) : -1;
  const newer = idx > 0 ? cases[idx - 1] : null;
  const older = idx >= 0 && cases && idx < cases.length - 1 ? cases[idx + 1] : null;
  const failed = detail?.status === 'failed';
  const running = detail && !detail.finished;
  return (
    <section className={`ap-panel ${detail && state === 'ready' ? 'lit' : ''}`} style={{ '--a1': '#b3141d', '--a2': '#6a5cd6' }}>
      <div className="ap-dhead">
        <h2 className="ap-h">Call details</h2>
        <div className="ap-pn">
          <button type="button" disabled={!newer} onClick={() => newer && onSelect(newer.id)}><ChevL size={14} /> Newer</button>
          <span style={{ width: 1, height: 16, background: 'var(--line)' }} />
          <button type="button" disabled={!older} onClick={() => older && onSelect(older.id)}>Older <ChevR size={14} /></button>
        </div>
      </div>
      {state === 'loading' || (!detail && state !== 'error') ? (
        <Skeleton className="h-14 w-full" />
      ) : state === 'error' || !detail ? (
        <div className="ap-empty"><WaveformIcon className="h-6 w-6" /><span>Could not load this call. It may have been removed, or the server is unreachable.</span></div>
      ) : (
        <div className="ap-facts">
          <div className="ap-fact"><small>Call ID</small><div title={detail.id}>{detail.id.slice(0, 13)}…</div></div>
          <div className="ap-fact"><small>Started</small><div>{whenFull(detail.created_at)}</div></div>
          <div className="ap-fact"><small>Duration</small><div style={{ color: '#1e6fd9' }}>{detail.duration_s == null ? '—' : `${detail.duration_s.toFixed(2)}s`}</div></div>
          <div className="ap-fact"><small>Cost</small><div style={{ color: '#5b4bc4' }}>{formatUsd(detail.cost_usd)}</div></div>
          <div className="ap-fact"><small>Status</small><div className={running ? 'busy' : failed ? 'bad' : detail.status === 'completed' ? 'ok' : ''}>{running ? 'Running' : failed ? 'Failed' : detail.status === 'completed' ? 'Success' : 'Aborted'}</div></div>
        </div>
      )}
    </section>
  );
}

export function Verdict({ detail, state, onRetry }) {
  if (state === 'loading') return <Skeleton className="h-28 w-full" />;
  if (state === 'error' || !detail) {
    return (
      <div className="ap-msg err" role="alert">
        Could not load the verdict for this call. <button type="button" className="ap-btn ghost" onClick={onRetry} style={{ marginLeft: 8 }}>Retry</button>
      </div>
    );
  }
  const links = (
    <div className="ap-links">
      <Link to={`/calls/${detail.id}`}>Full report <ArrowRight size={16} /></Link>
      <a href={api.pdfUrl(detail.id)} target="_blank" rel="noreferrer">Download PDF</a>
    </div>
  );
  if (!detail.finished) {
    return (
      <section className="ap-verdict busy" aria-live="polite">
        <span className="ap-spin" style={{ width: 34, height: 34, borderWidth: 4, margin: 0 }} />
        <div>
          <div className="k">In progress</div>
          <h3>Analyzing…</h3>
          <p>Running speech-to-text, then the reply, then text-to-speech. Each stage below fills in as it finishes.</p>
        </div>
      </section>
    );
  }
  if (detail.status === 'aborted') {
    return (
      <section className="ap-verdict busy">
        <WarnTri size={48} style={{ color: 'var(--amber)' }} />
        <div>
          <div className="k">Verdict</div>
          <h3>Aborted</h3>
          <p>The server restarted while this call was running, so it never finished. Analyze it again.</p>
        </div>
      </section>
    );
  }
  if (!detail.cause_of_death) {
    const notable = (detail.analysis?.findings || []).filter((f) => f.severity !== 'info');
    const difficulty = detail.analysis?.difficulty;
    return (
      <section className={`ap-verdict ${notable.length ? 'busy' : 'ok'}`}>
        {notable.length ? <WarnTri size={48} style={{ color: 'var(--amber)' }} /> : <Tick size={48} style={{ color: 'var(--green)' }} />}
        <div>
          <div className="k">Verdict</div>
          <h3>{notable.length ? 'Completed, with notes' : 'Healthy'}</h3>
          <p>
            {notable.length
              ? `The pipeline ran without a failure, but ${notable.length === 1 ? 'one thing stands out' : `${notable.length} things stand out`} in this call. See "What we noticed" below.`
              : 'No fault detected across speech-to-text, the reply and text-to-speech, and nothing unusual in the audio or the way the customer spoke.'}
          </p>
          {notable.length > 0 && <div className="meta">{notable.slice(0, 3).map((f) => <span key={f.id}><b>{f.title}</b></span>)}</div>}
          {difficulty && <div className="meta"><span>Call difficulty <b>{difficulty.label}</b></span></div>}
          {detail.injected_fault && <div className="meta"><span>Note: you simulated <b>{detail.injected_fault}</b>, but the classifier did not flag it.</span></div>}
          {links}
        </div>
      </section>
    );
  }
  const meta = metaFor(detail.cause_of_death);
  const stage = stageOfFailure(detail);
  const confidence = detail.confidence == null ? null : Math.round(detail.confidence <= 1 ? detail.confidence * 100 : detail.confidence);
  return (
    <section className="ap-verdict">
      <WarnTri size={48} style={{ color: 'var(--red)' }} />
      <div>
        <div className="k">Cause of death</div>
        <h3>{meta.label}</h3>
        <p>{detail.autopsy?.cause || meta.text}</p>
        <div className="meta">
          {confidence != null && <span>Confidence <b>{confidence}%</b></span>}
          {stage && <span>Failed at <b>{STAGE_NAME[stage]}</b></span>}
          {detail.injected_fault && <span>Simulated <b>{detail.injected_fault}</b></span>}
        </div>
        {detail.autopsy?.recommendation && <div className="rec"><small>What to do</small>{detail.autopsy.recommendation}</div>}
        {links}
      </div>
    </section>
  );
}

export function StageTimeline({ detail, state }) {
  if (state === 'loading' || !detail) {
    return (
      <section className="ap-panel">
        <h2 className="ap-h">Where the time and money went</h2>
        <div style={{ marginTop: 14 }}><Skeleton className="h-24 w-full" /></div>
      </section>
    );
  }
  const by = Object.fromEntries(detail.stages.map((s) => [s.stage, s]));
  const total = detail.stages.reduce((n, s) => n + s.latency_s, 0);
  const failStage = stageOfFailure(detail);
  const firstMissing = STAGE_ORDER.find((k) => !by[k]);
  return (
    <section className="ap-panel lit" style={{ '--a1': '#14a36f', '--a2': '#b3141d' }}>
      <h2 className="ap-h">Where the time and money went</h2>
      <div className="ap-stages">
        {STAGE_ORDER.map((k, i) => {
          const s = by[k];
          const bad = k === failStage;
          const label = !s
            ? (detail.finished ? 'Not reached' : k === firstMissing ? 'Running…' : 'Waiting')
            : s.status === 'timeout' ? 'Timed out'
            : s.status !== 'ok' ? 'Failed'
            : bad ? metaFor(detail.cause_of_death).label : 'Success';
          return (
            <div key={k} style={{ display: 'contents' }}>
              <div className={`ap-stage ${bad ? 'bad' : ''} ${s ? '' : 'pending'}`} style={{ '--sc': bad ? '#e2372b' : RING[k] }}>
                <div className="n">{STAGE_NAME[k] ?? k}</div>
                <div className="p">{s?.provider || STAGE_NAME[k]}</div>
                <div className="l">{s ? `${s.latency_s.toFixed(2)}s` : '—'}</div>
                <div className="c">{s ? formatUsd(s.cost_usd) : ' '}</div>
                {k === 'stt' && s && s.confidence != null && (
                  <div className="c" title="Average word confidence reported by the speech-to-text provider">Confidence {Math.round(s.confidence * 100)}%</div>
                )}
                <div className="s">
                  {s && !bad && <Tick size={15} />}
                  {bad && <XCircle size={15} />}
                  {!s && !detail.finished && k === firstMissing && <span className="ap-spin" style={{ margin: 0 }} />}
                  {label}
                </div>
                {s && total > 0 && (
                  <div className="bar" title={`${Math.round((s.latency_s / total) * 100)}% of call time`}>
                    <i style={{ width: `${Math.max(4, Math.round((s.latency_s / total) * 100))}%` }} />
                  </div>
                )}
              </div>
              {i < STAGE_ORDER.length - 1 && <ArrowRight size={18} className="ap-arrow" />}
            </div>
          );
        })}
      </div>
      {detail.failover && <p className="ap-note">Deepgram failed on this call, so it automatically fell back to Whisper for transcription.</p>}
    </section>
  );
}

export function CostBreakdown({ detail }) {
  if (!detail) return null;
  const total = detail.stages.reduce((n, s) => n + s.cost_usd, 0);
  if (total <= 0) return null;
  const ordered = [...detail.stages].sort((a, b) => COST_ORDER.indexOf(a.stage) - COST_ORDER.indexOf(b.stage));
  let acc = 0;
  const ring = `conic-gradient(${ordered.map((s) => {
    const from = acc;
    acc += (s.cost_usd / total) * 100;
    return `${RING[s.stage]} ${from}% ${acc}%`;
  }).join(', ')})`;
  return (
    <details className="ap-panel ap-fold" style={{ marginTop: 0 }}>
      <summary>Cost breakdown <span className="on" style={{ color: 'var(--ink)' }}>{formatUsd(total)}</span></summary>
      <div className="ap-cost">
        <div className="ap-donut" style={{ background: ring }} role="img" aria-label={`Total cost ${formatUsd(total)}`} />
        <div className="ap-legend">
          <div className="tot">{formatUsd(total)}</div>
          <div className="lb">Total cost</div>
          {ordered.map((s) => (
            <div key={s.stage} className="r">
              <i style={{ background: RING[s.stage] }} />
              <span style={{ textTransform: 'uppercase' }}>{s.stage}</span>
              <span>{Math.round((s.cost_usd / total) * 100)}%</span>
              <span>{formatUsd(s.cost_usd)}</span>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
