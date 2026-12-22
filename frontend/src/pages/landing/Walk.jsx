import { useEffect, useState } from 'react';
import IMG_BRAIN from '../../assets/bg-brain.webp';
import { F, hex, money, PROV, STG, WALK } from './content';
import { Bg, useReduced, useSeen } from './shared';

export function Walk({ fi, setFi, enter }) {
  const reduced = useReduced();
  const [ref, seen] = useSeen();
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(true);
  const f = F[fi];
  useEffect(() => {
    if (!auto || !seen || reduced) return;
    const id = setInterval(() => setStep((s) => (s + 1) % 4), 3600);
    return () => clearInterval(id);
  }, [auto, seen, reduced]);

  const go = (s) => { setAuto(false); setStep(s); };
  const status = ['Setting up', 'Running', 'Failed', 'Done'][step];
  const bar = (j) => {
    const dies = j === f.s, live = j <= f.s;
    return (
      <div className="row" key={j}>
        <span>{STG[j]}</span>
        <div className="pb"><i className={dies ? 'bad' : ''} style={{ '--to': !live ? '0%' : dies ? '62%' : '100%', '--dur': '1.2s', '--dl': `${j * 0.9}s` }} /></div>
        <em>{step === 1 ? (!live ? 'waiting' : dies ? 'stalling' : 'ok') : ''}</em>
      </div>
    );
  };

  return (
    <section className="sec alt" id="product" ref={ref}>
      <Bg src={IMG_BRAIN} cls="r" style={{ top: 0, right: 0, width: 'min(34vw,430px)' }} />
      <div id="how-it-works" />
      <p className="lab" data-rv>Simulator</p>
      <h2 data-rv>Inject. Run. Diagnose. Compare.</h2>
      <p className="lede" data-rv>No recording yet? Break a call on purpose, and watch the report come together from measured values.</p>
      <div className="cols">
        <div>
          <div className="chips" role="group" aria-label="Fault to inject">
            {F.map((x, i) => (
              <button key={x.k} className={`chip ${i === fi ? 'on' : ''}`} onClick={() => { setFi(i); go(1); }}>{x.n}</button>
            ))}
          </div>
          {WALK.map((w, i) => (
            <button key={w.t} className={`stp ${i === step ? 'on' : ''}`} onClick={() => go(i)}>
              <span className="n">0{i + 1}</span>
              <span><h4>{w.t}</h4><p>{w.d}</p></span>
            </button>
          ))}
        </div>

        <div className="rep" aria-live="polite" data-rv>
          <div className="bar"><span>case #{hex(fi + 7)}</span><i>{status}</i></div>
          <div className="body" key={`${step}-${fi}`}>
            {step === 0 && (
              <>
                <h5>Fault</h5>
                <p className="big">{f.n}</p>
                <h5>Default setting</h5>
                <p className="big" style={{ fontSize: 19, marginBottom: 18 }}>{f.p}</p>
                <h5>Target stage</h5>
                <p className="big">{STG[f.s]} · {PROV[f.s]}</p>
                <button className="cta" onClick={() => go(1)}>Replay this fault</button>
              </>
            )}
            {(step === 1 || step === 2) && (
              <>
                <h5>{step === 1 ? 'Call in progress' : 'Failure flagged'}</h5>
                {step === 1 ? [0, 1, 2].map(bar) : (
                  <>
                    {[0, 1, 2].map((j) => (
                      <div className="row" key={j} style={{ color: j === f.s ? '#B5261C' : j < f.s ? 'var(--ok)' : 'var(--mut)' }}>
                        <span>{STG[j]}</span>
                        <span>{j < f.s ? '✓ passed' : j === f.s ? `✕ ${f.n.toLowerCase()}` : f.after === 'ran' ? '• ran anyway' : '— not reached'}</span>
                        <em>{j < f.s || (j > f.s && f.after === 'ran') ? `${f.st[j].toFixed(2)}s` : ''}</em>
                      </div>
                    ))}
                    <p className="rec" style={{ borderColor: 'var(--red)', background: '#fce4e0' }}>Flagged at {STG[f.s]}: {f.w.toLowerCase()}.</p>
                  </>
                )}
              </>
            )}
            {step === 3 && (
              <>
                <h5>Cause</h5>
                <p className="big" style={{ color: '#B5261C' }}>{f.n}</p>
                <div className="kv">
                  <div><h5>Rule confidence</h5><b>{(f.c / 100).toFixed(2)}</b></div>
                  <div><h5>Cost</h5><b>{money(f.cost)}</b></div>
                  <div><h5>Pipeline time</h5><b>{f.lat.toFixed(2)}s</b></div>
                </div>
                <h5>Evidence · median of {f.N} injected runs</h5>
                <ul>{f.ev.map((e) => <li key={e}>{e}</li>)}</ul>
                <div className="rec"><b style={{ fontWeight: 600 }}>Suggested fix. </b>{f.r}</div>
              </>
            )}
          </div>
        </div>
      </div>
      <p style={{ marginTop: 28 }}><button className="cta" onClick={enter}>Open the simulator <i className="ar" aria-hidden="true">→</i></button></p>
    </section>
  );
}
