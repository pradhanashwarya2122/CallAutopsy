import { useEffect, useMemo, useRef, useState } from 'react';

export const useReduced = () => {
  const [r, s] = useState(false);
  useEffect(() => { s(window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  return r;
};

export const useSeen = () => {
  const ref = useRef(null);
  const [seen, set] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) { set(true); return; }
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { set(true); o.disconnect(); } }, { threshold: 0.2 });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, seen];
};

// Divider: a seeded audio trace that goes flat where the "signal" dies.
export function Trace({ seed }) {
  const d = useMemo(() => {
    let s = seed;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const n = 140, sp = Math.floor(n * (0.4 + r() * 0.45));
    let p = '';
    for (let i = 0; i < n; i++) {
      const env = i > sp ? 0.06 : 0.25 + 0.75 * Math.abs(Math.sin(i * 0.31 + seed));
      p += `${i ? 'L' : 'M'}${i * 10},${25 + (r() - 0.5) * env * 34 + (i === sp ? 20 : 0)} `;
    }
    return { p, sp, t: (0.6 + r() * 2.4).toFixed(2) };
  }, [seed]);
  return (
    <div className="trace" aria-hidden="true" data-trace>
      <svg viewBox="0 0 1400 50" preserveAspectRatio="none">
        <path d={d.p} />
        <line className="cut" x1={d.sp * 10} x2={d.sp * 10} y1="0" y2="50" />
      </svg>
      <span style={{ left: `${d.sp / 1.4}%` }}>signal lost at {d.t}s</span>
    </div>
  );
}

export const Bg = ({ src, cls = '', style }) => <img className={`bgart ${cls}`} src={src} alt="" aria-hidden="true" style={style} />;
