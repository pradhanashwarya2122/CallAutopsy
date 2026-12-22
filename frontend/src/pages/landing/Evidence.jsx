import IMG_SPINE from '../../assets/bg-spine.webp';
import { EVIDENCE, USE_CASES } from './content';
import { Bg, useSeen } from './shared';
import IMG_LARYNX from '../../assets/bg-larynx.webp';
import { AB } from '../../lib/landingData.js';

export function Evidence() {
  const [ref, seen] = useSeen();
  return (
    <section className="sec" id="evidence" ref={ref}>
      <Bg src={IMG_SPINE} cls="l t" style={{ top: 0, left: 0, height: '100%', width: 'min(19vw,260px)', objectFit: 'cover', objectPosition: 'left top', opacity: 0.4 }} />
      <div className="cols">
        <div>
          <p className="lab" data-rv>Evidence</p>
          <h2 data-rv>It shows its work.</h2>
          <p className="lede" data-rv>A label alone is not a diagnosis. This is the chain behind one recorded timeout, from a real run on 30 Sep 2026.</p>
          <div className={`chain ${seen ? 'seen' : ''}`}>
            <div className="ln" />
            {EVIDENCE.map(([a, b], i) => (
              <div key={a} className={`ev ${i === EVIDENCE.length - 1 ? 'last' : ''}`} style={{ transitionDelay: `${i * 0.35}s` }}>
                <small>{a}</small><p>{b}</p>
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="lab" data-rv>Before and after</p>
          <h2 data-rv>From one recording to one answer.</h2>
          <div className="ba2" data-stag>
            <div className="bef">
              <h5>Before</h5>
              <ul>
                <li><b>1</b>recording</li>
                <li><b>1</b>total time</li>
                <li><b>1</b>invoice line</li>
                <li><b>0</b>causes</li>
                <li className="q"><b>?</b></li>
              </ul>
            </div>
            <div className="aft">
              <h5>After</h5>
              <div className="one">1 call</div>
              <div className="cod">LLM timeout</div>
              <p className="m">13.350 s against an 8 s limit</p>
              <p className="m">rule confidence 0.95</p>
              <p className="m">$0.003960</p>
              <div className="tags"><span>[ Evidence ]</span><span>[ Cause ]</span><span>[ Suggested fix ]</span></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Battle() {
  const [ref, seen] = useSeen();
  const pct = (a, b) => [Math.round((a / Math.max(a, b)) * 100), Math.round((b / Math.max(a, b)) * 100)];
  const rows = [
    ['Failed calls', [`${AB.a.failed} of ${AB.runs}`, `${AB.b.failed} of ${AB.runs}`], [AB.a.failed ? 100 : 2, AB.b.failed ? 100 : 2]],
    ['Pipeline time', [`${AB.a.latency.toFixed(1)}s`, `${AB.b.latency.toFixed(1)}s`], pct(AB.a.latency, AB.b.latency)],
    ['Cost per call', [`$${AB.a.cost.toFixed(4)}`, `$${AB.b.cost.toFixed(4)}`], pct(AB.a.cost, AB.b.cost)],
  ];
  const faster = Math.round((1 - AB.a.latency / AB.b.latency) * 100);
  const cheaper = Math.round((1 - AB.a.cost / AB.b.cost) * 100);
  return (
    <section className={`sec alt ${seen ? 'seen' : ''}`} id="use-cases" ref={ref}>
      <Bg src={IMG_LARYNX} cls="r" style={{ top: 0, right: 0, width: 'min(40vw,520px)' }} />
      <p className="lab" data-rv>Compare</p>
      <h2 data-rv>Same call. Two stacks. A verdict with rules.</h2>
      <p className="lede" data-rv>A real comparison: {AB.runs} runs per side on one demo call, measured 30 Sep 2026.</p>
      <div className="bt">
        <span className="h" />
        <span className="h">Config A: Deepgram + gpt-4o-mini</span>
        <span className="h">Config B: Whisper + gpt-4o</span>
        {rows.map(([k, v, w]) => [
          <span className="k" key={k}>{k}</span>,
          <div className="b" key={k + 'a'}><i style={{ '--w': `${w[0]}%` }} /><em style={w[0] < 25 ? { color: 'var(--ink)', textShadow: 'none', left: `calc(${w[0]}% + 8px)` } : undefined}>{v[0]}</em></div>,
          <div className="b r" key={k + 'b'}><i style={{ '--w': `${w[1]}%` }} /><em style={w[1] < 25 ? { color: 'var(--ink)', textShadow: 'none', left: `calc(${w[1]}% + 8px)` } : undefined}>{v[1]}</em></div>,
        ])}
      </div>
      <div className="trade" data-rv>
        <small>Verdict</small>
        <div className="tw"><span><strong>{faster}%</strong>faster with A</span><span><strong>{cheaper}%</strong>cheaper with A</span></div>
        <p>{AB.headline} Config B also failed one of its three calls (a timeout). The rules did not count that: one failure in three is below the gap they require, and three runs is a quick check, not proof.</p>
      </div>
      <div className="uc" data-stag>
        {USE_CASES.map((u) => <div key={u.t}><h3>{u.t}</h3><p>{u.d}</p></div>)}
      </div>
    </section>
  );
}
