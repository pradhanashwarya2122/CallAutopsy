// Landing page.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CSS from './landing.css?inline';
import IMG_LUNGS from '../../assets/bg-lungs.webp';
import { CONTACT_EMAIL, CONTACT_LINK, CONTACT_NAME } from '../../lib/contact';
import { clamp, NAV, STUDIES } from './content';
import { Bg, Trace } from './shared';
import { Hero } from './Hero';
import { Check, Everything, Problem, Stream, Taxonomy } from './Sections';
import { Walk } from './Walk';
import { Battle, Evidence } from './Evidence';

export default function Landing() {
  const nav = useNavigate();
  const [fi, setFi] = useState(2);
  const [active, setActive] = useState('');
  const root = useRef(null);

  useLayoutEffect(() => { root.current.classList.add('js'); }, []);

  // Scroll motion: word-mask headings, position-based reveals, active nav link, progress bar, parallax.
  useEffect(() => {
    const el = root.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.querySelectorAll('h2[data-rv]').forEach((h) => {
      if (h.dataset.sp) return;
      h.dataset.sp = '1';
      const words = h.textContent.trim().split(/\s+/);
      h.textContent = '';
      words.forEach((w, k) => {
        const o = document.createElement('span'); o.className = 'w';
        const n = document.createElement('span'); n.textContent = w; n.style.transitionDelay = `${k * 60}ms`;
        o.appendChild(n); h.appendChild(o);
        if (k < words.length - 1) h.appendChild(document.createTextNode(' '));
      });
    });
    el.querySelectorAll('[data-stag]').forEach((g) => [...g.children].forEach((c, k) => c.style.setProperty('--d', `${k * 80}ms`)));
    let pending = [...el.querySelectorAll('[data-rv],[data-stag],[data-trace]')];
    const so = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); }), { rootMargin: '-40% 0px -55% 0px' });
    NAV.forEach((n) => { const t = document.getElementById(n.id); if (t) so.observe(t); });
    let raf = 0;
    const tick = () => {
      raf = 0;
      const h = document.documentElement;
      const vh = window.innerHeight;
      el.style.setProperty('--p', String(h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)));
      el.classList.toggle('sc', h.scrollTop > 24);
      pending = pending.filter((n) => { if (n.getBoundingClientRect().top < vh * 0.92) { n.classList.add('in'); return false; } return true; });
      if (!reduce) el.querySelectorAll('.bgart').forEach((b) => { b.style.setProperty('--py', `${clamp(-b.parentElement.getBoundingClientRect().top * 0.05, -40, 40)}px`); });
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick); };
    tick();
    const t = setTimeout(tick, 350);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(tick);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { so.disconnect(); clearTimeout(t); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);
  const enter = () => nav('/app');
  const check = () => nav('/bot');
  const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const pick = (i) => { setFi(i); document.getElementById('product')?.scrollIntoView({ behavior: 'smooth' }); };

  return (
    <div className="lp" ref={root}>
      <style>{CSS}</style>

      <header className="nav">
        <button className="brand" onClick={top} aria-label="CallAutopsy, back to top">
          <b>CallAutopsy</b>
          <span>Find out why a voice-bot call went wrong.</span>
        </button>
        <nav className="links" aria-label="Sections">
          {NAV.map((n) => <a key={n.id} href={`#${n.id}`} className={active === n.id ? 'on' : ''}>{n.label}</a>)}
          <button className="cta" onClick={check}>Check a call <i className="ar" aria-hidden="true">→</i></button>
        </nav>
      </header>

      <Hero enter={enter} check={check} />
      <Problem />
      <Check check={check} />
      <Trace seed={7} />
      <Walk fi={fi} setFi={setFi} enter={enter} />
      <Taxonomy pick={pick} />
      <Trace seed={23} />
      <Evidence />
      <Battle />
      <Stream />
      <Everything />

      <section className="sec" id="case-studies">
      <Bg src={IMG_LUNGS} cls="r" style={{ top: 0, right: 0, width: 'min(28vw,340px)' }} />
        <p className="lab" data-rv>Case studies</p>
        <h2 data-rv>Three cases you can reproduce.</h2>
        <p className="lede" data-rv>Each one can be run in the live demo. The figures are from real runs.</p>
        <div className="cs" data-stag>
          {STUDIES.map((s) => (
            <div key={s.t}>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              <span className="m">{s.m}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="band" id="contact">
        <p>Interested in CallAutopsy?<small>Write to {CONTACT_NAME} at <a href={CONTACT_LINK}>{CONTACT_EMAIL}</a>.</small></p>
        <button className="cta" onClick={check}>Check a call <i className="ar" aria-hidden="true">→</i></button>
      </section>

      <footer className="foot">
        <span>CallAutopsy</span>
        <span>Figures are measurements from the live pipeline, 30 Sep 2026</span>
        <span><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link> · <a href={CONTACT_LINK}>Contact</a></span>
      </footer>
    </div>
  );
}
