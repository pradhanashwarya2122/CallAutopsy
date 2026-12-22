import { useEffect, useState } from 'react';
import { animOf, clamp, ease, F, hex, money, spanOf, STG } from './content';
import HERO_IMG from '../../assets/hero-pipeline.webp';
import { useReduced } from './shared';

const NODES = [[645, 254], [646, 411], [620, 562]]; // stage nodes in the figure's 1536x1024 space
const SEGS = ['M645,254C600,290 590,340 646,411', 'M646,411C662,470 626,520 620,562', 'M620,562C612,620 620,680 617,741'];
const GL = { ok: '✓', run: '', fail: '✕', wait: '', skip: '' };

const trace = (T, runEnd, failed) => {
  const e = failed ? clamp(1 - (T - runEnd) / 300, 0, 1) : 1;
  let p = '';
  for (let k = 0; k < 56; k++) {
    const a = e * (5 + 11 * Math.abs(Math.sin(k * 0.5 + T / 260)));
    p += `${k ? 'L' : 'M'}${((k * 140) / 55).toFixed(1)},${(18 + Math.sin(k * 1.7 + T / 90) * a).toFixed(1)}`;
  }
  return p;
};

function derive(T, f) {
  const animS = animOf(f);
  const rate = f.l / animS; // real seconds per animated second (1 unless the failure is long)
  const simT = clamp(((T - 300) / 1000) * rate, 0, f.l);
  const starts = [0, f.st[0], f.st[0] + f.st[1]];
  const runEnd = 300 + animS * 1000;
  const failed = T >= runEnd;
  const durs = starts.map((s0, j) => (j < f.s ? f.st[j] : j === f.s ? f.l - s0 : 0));
  const w = starts.map((s0, j) => (j > f.s && f.after === 'ran' ? (failed ? f.st[j] : 0) : clamp(simT - s0, 0, durs[j])));
  const st = starts.map((s0, j) => {
    if (j > f.s) return failed ? (f.after === 'ran' ? 'ok' : 'skip') : 'wait';
    if (j === f.s) return failed ? 'fail' : simT >= s0 ? 'run' : 'wait';
    return simT < s0 ? 'wait' : simT >= s0 + durs[j] ? 'ok' : 'run';
  });
  const p = w.map((x, j) => (j > f.s ? 0 : durs[j] ? (x / durs[j]) * (j === f.s ? 0.62 : 1) : 0));
  return { simT, starts, runEnd, failed, w, st, p, rate, animS };
}

export function Hero({ enter, check }) {
  const reduced = useReduced();
  const [i, setI] = useState(2);
  const [T, setT] = useState(0);
  const f = F[i % F.length];
  const total = 300 + animOf(f) * 1000 + 500 + 2600 + 2200;
  useEffect(() => {
    if (reduced) { setI(2); setT(1e5); return; }
    let raf;
    const t0 = performance.now();
    const loop = (now) => {
      const el = now - t0;
      if (el >= total) { setI((v) => v + 1); setT(0); return; }
      setT(el);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [i, reduced, total]);

  const d = derive(T, f);
  const aT = T - d.runEnd - 500;            // autopsy clock
  const evN = clamp(Math.floor(aT / 700) + 1, 0, 3);
  const vT = aT - 2100;                     // verdict clock
  const vp = ease(vT / 900);
  const verdict = vT > 0;
  const hit = T >= d.runEnd && T < d.runEnd + 450;
  const status = !d.failed ? 'Running' : aT < 0 ? 'Failure found' : !verdict ? 'Analyzing' : 'Done';
  const pc = !d.failed ? '' : verdict ? 'ok' : 'bad';
  const [fx, fy] = NODES[f.s];
  const cause = f.n.slice(0, Math.ceil(f.n.length * clamp(vT / 500, 0, 1)));

  return (
    <section className="hero" id="top">
      <div className="art" aria-hidden="true">
        <img src={HERO_IMG} alt="" />
        <svg className="ov" viewBox="0 0 1536 1024">
          <defs>
            <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f6f3eb" stopOpacity="0" />
              <stop offset=".25" stopColor="#f6f3eb" stopOpacity=".78" />
              <stop offset="1" stopColor="#f6f3eb" stopOpacity=".92" />
            </linearGradient>
          </defs>
          <rect className="wash" x="450" y={fy + 16} width="360" height={1010 - fy} fill="url(#wash)" style={{ opacity: d.failed ? 1 : 0 }} />
          {SEGS.map((s, j) => (
            <g key={j}>
              <path className="sg base" d={s} />
              {d.p[j] > 0.002 && (
                <>
                  <path className="sg halo" d={s} pathLength="1" strokeDasharray="1 2" strokeDashoffset={1 - d.p[j]} />
                  <path className={`sg on ${j === f.s && d.failed ? 'bad' : j < f.s ? 'ok' : ''}`} d={s} pathLength="1" strokeDasharray="1 2" strokeDashoffset={1 - d.p[j]} />
                </>
              )}
            </g>
          ))}
          {d.failed && <path className="lead" d={`M${fx + 24},${fy}H1010`} />}
          {NODES.map(([x, y], j) => (
            <g key={j} transform={`translate(${x} ${y})`}>
              <g className={`nd ${d.st[j]}`}>
                {d.st[j] === 'run' && <circle className="pulse" r="16" />}
                {d.st[j] === 'fail' && <><circle className="ping" r="16" /><circle className="ping p2" r="16" /></>}
                <circle className="core" r="15" />
                <text y="5" textAnchor="middle">{GL[d.st[j]]}</text>
                <g transform="translate(26 -11)"><rect width="56" height="22" /><text x="28" y="15" textAnchor="middle">{STG[j]}</text></g>
              </g>
            </g>
          ))}
          {d.failed && (
            <g transform={`translate(${fx} ${fy})`}><path className="lock" d="M-38,-20V-38H-20M20,-38H38V-20M38,20V38H20M-20,38H-38V20" /></g>
          )}
        </svg>
      </div>

      <div className="copy">
        <h1><span className="ln"><span>Your voice agent failed.</span></span><span className="ln"><em>Find out exactly why.</em></span></h1>
        <p className="sub">Voice bots mishear, make things up and go quiet, and nothing in the logs tells you. Upload a recorded call and hear the exact moment it went wrong, with what to change.</p>
        <div className="btns">
          <button className="cta" onClick={check}>Check my bot's call <i className="ar" aria-hidden="true">→</i></button>
          <button className="cta ghost" onClick={enter}>Try the simulator</button>
        </div>
        <div className="facts">
          <div><b>9</b><span>kinds of mistake found</span></div>
          <div><b>7</b><span>failures to rehearse</span></div>
          <div><b>&lt;$0.01</b><span>measured cost per call</span></div>
        </div>
      </div>

      <aside className={`case ${d.failed ? 'bad' : ''} ${hit ? 'hit' : ''}`} aria-label="Animated example of a failed call being diagnosed">
        <div className="ch"><b>Case {hex(i + 7)}</b><span className={`sts ${pc}`}>{status}</span></div>
        <div className="cbody">
          <div className="clock">
            <span>{d.simT.toFixed(3)}<small>s</small></span>
            <svg className={`scope ${d.failed ? 'dead' : ''}`} viewBox="0 0 140 36" aria-hidden="true"><path d={trace(T, d.runEnd, d.failed)} /></svg>
          </div>
          <div className="trk">
            {[0, 1, 2].map((j) => (
              <div key={j} className={`tk ${d.st[j]}`}>
                <span className="tn">{STG[j]}</span>
                <div className="tb"><i style={{ left: `${(d.starts[j] / spanOf(f)) * 100}%`, width: `${(d.w[j] / spanOf(f)) * 100}%` }} /></div>
                <span className="ts">{d.st[j] === 'ok' ? `${f.st[j].toFixed(3)}s` : d.st[j] === 'fail' ? 'dead' : d.st[j] === 'skip' ? 'skipped' : d.st[j] === 'run' ? '…' : ''}</span>
              </div>
            ))}
            <div className="axis"><span /><div>{[0, 0.25, 0.5, 0.75].map((q) => <em key={q} style={{ left: `${q * 100}%` }}>{Math.round(q * spanOf(f))}s</em>)}</div><span /></div>
          </div>
          <div className="evd">
            <h6>Evidence</h6>
            {d.failed && <span key={verdict ? 'v' : 'f'} className="stamp">{verdict ? 'Cause found' : 'Flagged'}</span>}
            {f.ev.map((e, k) => <p key={e} className={k < evN ? 'on' : ''}><b>E{k + 1}</b>{e}</p>)}
          </div>
          <div className={`vd ${verdict ? 'on' : ''}`}>
            <div className="cod"><small>Cause of failure</small><b>{cause}</b></div>
            <div className="meter">{Array.from({ length: 10 }).map((_, k) => <i key={k} className={k < Math.round((f.c * vp) / 10) ? 'on' : ''} />)}</div>
            <div className="lf"><span>Rule confidence</span><i /><b>{((f.c * vp) / 100).toFixed(2)}</b></div>
            <div className="lf"><span>Cost</span><i /><b>{money(f.cost * vp)}</b></div>
            <div className="lf"><span>Pipeline time</span><i /><b>{(f.lat * vp).toFixed(2)}s</b></div>
          </div>
        </div>
        <div className="cfoot"><span>{f.k} · median of {f.N} runs</span><span>{d.rate > 1.05 ? `replayed ${d.rate.toFixed(1)}× faster` : 'measured values'}</span></div>
      </aside>
    </section>
  );
}
