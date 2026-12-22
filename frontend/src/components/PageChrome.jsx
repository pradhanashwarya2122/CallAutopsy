import { Link } from 'react-router-dom';
import { CONTACT_LINK } from '../lib/contact';
import CSS from '../styles/page.css?inline';
import { BrandMark, HeadArt, MainNav, Pulse } from './Brand';

// The frame around every app page except the Simulator: menu, title, footer and shared styles. Pages with their own title leave it out.


export default function PageChrome({ active, eyebrow = '', title = '', tagline = '', children }) {
  return (
    <div className="pc-root">
      <style>{CSS}</style>

      <div className="pc-topbar">
        <Link to="/" className="pc-brand" style={{ textDecoration: 'none' }}>
          <BrandMark /> CallAutopsy
        </Link>
        <MainNav className="pc-nav" active={active} />
      </div>

      {title && <header className="pc-head ca-head">
        <HeadArt page={active} />
        {eyebrow && <div className="pc-eyebrow">{eyebrow}</div>}
        <h1 className="pc-title">{title}</h1>
        {tagline && <p className="pc-tagline">{tagline}</p>}
        <Pulse />
      </header>}

      <div className="pc-body">{children}</div>
      <footer className="pc-foot"><Link to="/">About</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><a href={CONTACT_LINK}>Contact</a></footer>
    </div>
  );
}
