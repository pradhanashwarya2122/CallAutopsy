import { Link } from 'react-router-dom';
import { NAV } from '../lib/nav';
import brain from '../assets/bg-brain.webp';
import larynx from '../assets/bg-larynx.webp';
import lungs from '../assets/bg-lungs.webp';
import spine from '../assets/bg-spine.webp';
import airway from '../assets/head-airway.webp';
import '../styles/autopsy.css';

/* The autopsy look shared by every app page: the mark, the menu, the drawing behind the title and the pulse under it. */

export const BrandMark = () => (
  <svg className="ca-mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="#b3141d" /><path d="M3.5 12.5h4l2-6 3.4 11 2.1-5h5.5" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

// A top menu on wide screens, a tab bar at the thumb on phones.
export const MainNav = ({ active, className }) => (
  <nav className={`ca-nav ${className}`} aria-label="Primary">
    {NAV.map((n) => {
      const inner = <><svg viewBox="0 0 24 24" aria-hidden="true"><path d={n.icon} /></svg>{n.label}</>;
      return active === n.key ? <span key={n.to} className="on" aria-current="page">{inner}</span> : <Link key={n.to} to={n.to}>{inner}</Link>;
    })}
  </nav>
);

const ART = { Bot: airway, Simulator: brain, Compare: larynx, Accuracy: spine, Monitor: lungs };
export const HeadArt = ({ page }) => (ART[page] ? <img className={`ca-art ${page === 'Accuracy' ? 'thin' : ''}`} src={ART[page]} alt="" aria-hidden="true" /> : null);

export const Pulse = () => (
  <svg className="ca-pulse" viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M0 20H90l8-9 9 9h26l7 6 12-24 13 36 9-18h70l8-9 9 9h26l7 6 12-24 13 36 9-18h70l8-9 9 9h26l7 6 12-24 13 36 9-18H1200" /></svg>
);
