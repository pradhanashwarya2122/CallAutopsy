import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { F, FEATURES, LANES, NINE, STG } from './content';
import IMG_TAX from '../../assets/bg-taxonomy.webp';
import { Bg, useReduced } from './shared';
import IMG_AIRWAY from '../../assets/head-airway.webp';
import { RECORDED } from '../../lib/landingData.js';

export function Problem() {
  return (
    <section className="sec" id="problem">
      <p className="lab" data-rv>The problem</p>
      <h2 data-rv>A bad call looks just like a good one.</h2>
      <p className="lede" data-rv>Your phone system marks both as “completed”. Unless somebody listens, nobody knows.</p>
      <div className="why" data-stag>
        <div><h3>The logs stay quiet</h3><p>A bot that promises a refund you do not offer throws no error. It sounds confident, and the call ends normally.</p></div>
        <div><h3>Three systems, one blame</h3><p>One listens, one thinks, one speaks. When a call goes wrong, any of them could be the cause.</p></div>
        <div><h3>Nobody can listen to it all</h3><p>A few hundred calls a day is more than a team can sit through, so problems surface as complaints.</p></div>
      </div>
    </section>
  );
}

export function Check({ check }) {
  return (
    <section className="sec alt" id="check">
      <p className="lab" data-rv>Check a call</p>
      <h2 data-rv>Upload a call. Hear where it broke.</h2>
      <p className="lede" data-rv>Drop in a recording of your bot with a caller. You get the moment, the words, and what to change.</p>
      <div className="chk">
        <div className="card">
          <span className="tag">Made up an answer</span>
          <h3>It promised a refund that does not exist.</h3>
          <div className="lanes" role="img" aria-label="Timeline of the call: the made-up answer runs from 6.7 to 12.1 seconds">
            {['bot', 'caller'].map((who) => [
              <span key={who}>{who === 'bot' ? 'Bot' : 'Caller'}</span>,
              <div key={`${who}-l`} className={who}>{LANES[who].map(([from, to, bad]) => <i key={from} className={bad} style={{ left: `${(from / 21.3) * 100}%`, width: `${((to - from) / 21.3) * 100}%` }} />)}</div>,
            ])}
          </div>
          <dl className="said">
            <dt>Bot said</dt><dd>“Yes. We offer a lifetime refund on every item, plus a $50 bonus for the trouble.”</dd>
            <dt>Your facts say</dt><dd>Items can be returned within 30 days of delivery for a full refund.</dd>
            <dt>Change</dt><dd>Update the bot to state the 30-day return policy, and that no bonuses are offered.</dd>
          </dl>
          <p style={{ margin: '24px 0 0' }}><button className="cta" onClick={check}>Try this example <i className="ar" aria-hidden="true">→</i></button></p>
        </div>
        <ul className="nine">{NINE.map(([t, d]) => <li key={t}><b>{t}</b>{d}</li>)}</ul>
      </div>
    </section>
  );
}

export function Everything() {
  return (
    <section className="sec alt" id="everything">
      <p className="lab" data-rv>Features</p>
      <h2 data-rv>And what you need around it.</h2>
      <div className="all">{FEATURES.map(([t, d, to]) => <Link key={t} to={to}><h3>{t}</h3><p>{d}</p></Link>)}</div>
    </section>
  );
}

export function Taxonomy({ pick }) {
  return (
    <section className="sec" id="features">
      <Bg src={IMG_TAX} cls="r t" style={{ top: 16, right: 0, width: 'min(72vw,940px)', opacity: 0.4 }} />
      <p className="lab" data-rv>Failure types</p>
      <h2 data-rv>Seven ways a voice call dies.</h2>
      <p className="lede" data-rv>Each one has its own detector, checked in a fixed order. Pick one to load it into the walkthrough above. The bar is the detector’s fixed confidence, not a probability.</p>
      <div className="tax" data-stag>
        {F.map((x, i) => (
          <button key={x.k} onClick={() => pick(i)} aria-label={`Load ${x.n} into the walkthrough`}>
            <div className="top"><span>{x.k}</span><span>{STG[x.s]}</span></div>
            <h3>{x.n}</h3>
            <div className="x">{x.x}</div>
            <div className="cf" title={`rule confidence ${(x.c / 100).toFixed(2)}`}><i style={{ '--w': `${x.c}%` }} /></div>
          </button>
        ))}
        <div className="note">A faulty call gets one primary cause, picked by rule order.</div>
      </div>
    </section>
  );
}

export function Stream() {
  const reduced = useReduced();
  const [n, setN] = useState(6);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setN((v) => v + 1), 2200);
    return () => clearInterval(id);
  }, [reduced]);
  const rows = Array.from({ length: 6 }, (_, k) => ({ key: n - k, r: RECORDED[(n - k) % RECORDED.length] }));
  return (
    <section className="con">
      <Bg src={IMG_AIRWAY} style={{ top: -20, right: '2%', width: 'min(24vw,300px)' }} />
      <p className="lab" style={{ color: '#ff6b62' }}>Recorded runs</p>
      <h2 data-rv>Every call, one row.</h2>
      <div className="live"><b>replay of {RECORDED.length} real runs</b><span>30 Sep 2026 · demo calls, not customer data</span></div>
      {rows.map(({ key, r }) => (
        <div className="lg" key={key}>
          <span>{r[2]}</span><span>{r[0]}</span><span style={r[1] === 'ok' ? { color: '#8fd0a8' } : undefined}>{r[1] === 'ok' ? 'healthy' : r[1]} · ${r[4].toFixed(5)}</span><span>total</span><span>{r[3]}s</span>
        </div>
      ))}
    </section>
  );
}
