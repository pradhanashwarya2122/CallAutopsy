import { Link } from 'react-router-dom';

/* ============================================================
   Shared case-file chrome for Analyze / A/B / Ops.
   Uses the same visual language as Dashboard.jsx so nav, headers,
   panels, tags, buttons look identical across all pages.
   ============================================================ */

const NAV = [
  // `key` is what pages pass as `active`; `label` is what visitors read.
  { key: 'Dashboard', label: 'Diagnose', to: '/app' },
  { key: 'A/B',       label: 'Compare',  to: '/ab' },
  { key: 'Analyze',   label: 'Accuracy', to: '/analyze' },
  { key: 'Ops',       label: 'Monitor',  to: '/ops' },
];

const CSS = `
.pc-root{
  --paper:#f5f5f7; --panel:#fff; --line:rgba(0,0,0,.08); --line-2:rgba(0,0,0,.14); --ink:#1d1d1f; --mute:#6e6e73;
  --accent:#0071e3; --accent-bg:#e8f1fd;
  --red:#d70015; --red-bg:#fdecee; --red-line:#f5b5bc;
  --green:#1d8a3a; --green-bg:#e9f6ec;
  --amber:#b25000; --amber-bg:#fdf1e3;
  --sans:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter','Segoe UI',system-ui,sans-serif;
  --display:-apple-system,BlinkMacSystemFont,'SF Pro Display','Inter','Segoe UI',system-ui,sans-serif;
  --mono:'SF Mono',ui-monospace,'JetBrains Mono',Menlo,Consolas,monospace;
  --serif:var(--display);
  --shadow:0 1px 2px rgba(0,0,0,.04),0 6px 20px rgba(0,0,0,.05);
  --shadow-lg:0 2px 6px rgba(0,0,0,.05),0 18px 44px rgba(0,0,0,.08);
  --ease:cubic-bezier(.25,.1,.25,1);
  position:fixed; inset:0; z-index:1000; overflow-x:hidden; overflow-y:auto;
  color:var(--ink); font-family:var(--sans); font-size:15px; line-height:1.47;
  -webkit-font-smoothing:antialiased; min-height:100%; background:var(--paper);
  --pl:20px; --pr:20px; padding:0 var(--pr) 64px var(--pl);
}
.pc-root *{box-sizing:border-box}
.pc-root button{font-family:inherit;cursor:pointer}
.pc-root .mono{font-family:var(--mono);font-feature-settings:'tnum'}
.pc-root :focus-visible{outline:3px solid rgba(0,113,227,.45);outline-offset:2px;border-radius:8px}
@media (min-width:1024px){ .pc-root{--pl:max(40px,calc((100vw - 1180px)/2)); --pr:max(40px,calc((100vw - 1180px)/2))} }

/* nav */
.pc-topbar{position:sticky;top:0;z-index:60;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;
  margin:0 calc(-1 * var(--pr)) 0 calc(-1 * var(--pl));padding:10px var(--pr) 10px var(--pl);min-height:56px;
  background:rgba(251,251,253,.8);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);
  border-bottom:1px solid var(--line)}
.pc-brand{display:flex;align-items:center;gap:9px;font-family:var(--display);font-size:17px;font-weight:600;letter-spacing:-.02em;color:var(--ink);white-space:nowrap;background:none;border:0;padding:0}
.pc-brand i{width:22px;height:22px;border-radius:7px;background:linear-gradient(135deg,#ff453a,#ff9f0a);box-shadow:inset 0 0 0 1px rgba(0,0,0,.06)}
.pc-nav{display:flex;align-items:center;gap:2px;flex-wrap:wrap}
.pc-nav a,.pc-nav .on{font-size:14px;font-weight:500;padding:7px 14px;border-radius:980px;color:var(--ink);text-decoration:none;transition:background .2s var(--ease),color .2s var(--ease)}
.pc-nav a{color:#424245}
.pc-nav a:hover{background:rgba(0,0,0,.05);color:var(--ink)}
.pc-nav .on{background:rgba(0,0,0,.07)}
.pc-nav .pc-landing{display:inline-flex;align-items:center;gap:6px;margin-left:8px;color:var(--accent)}
.pc-nav .pc-landing:hover{background:var(--accent-bg);color:var(--accent)}

/* page header */
.pc-head{margin:44px 0 0;padding:0;border:0;background:none;box-shadow:none}
.pc-eyebrow{font-size:13px;font-weight:600;color:var(--accent);letter-spacing:0;text-transform:none}
.pc-title{font-family:var(--display);font-weight:700;font-size:clamp(34px,4.4vw,48px);line-height:1.06;letter-spacing:-.035em;margin:8px 0 0;color:var(--ink)}
.pc-title em{font-style:normal;color:var(--mute);font-weight:700}
.pc-tagline{margin:12px 0 0;font-size:19px;line-height:1.42;color:var(--mute);max-width:44em;letter-spacing:-.01em}

.pc-body{margin-top:32px;position:relative;z-index:1;animation:pc-in .5s var(--ease) both}
/* movement only: content must never be invisible while it waits for an animation */
@keyframes pc-in{from{transform:translateY(6px)}to{transform:none}}

/* cards */
.pc-panel{background:var(--panel);border:0;border-radius:18px;padding:22px 24px;min-width:0;box-shadow:var(--shadow)}
.pc-h{font-family:var(--display);font-size:19px;font-weight:600;letter-spacing:-.02em;text-transform:none;color:var(--ink);margin:0 0 12px}
.pc-sub{color:var(--mute);font-size:14px;line-height:1.5}

/* pills / tags */
.pc-pill{display:inline-flex;align-items:center;gap:6px;border:0;border-radius:980px;padding:4px 10px;font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--mute);background:rgba(0,0,0,.05)}
.pc-pill.bad{color:var(--red);background:var(--red-bg)}
.pc-pill.ok{color:var(--green);background:var(--green-bg)}
.pc-tag{display:inline-block;font-family:var(--sans);font-size:12.5px;font-weight:500;padding:3px 10px;border-radius:980px}
.pc-tag.red{background:var(--red-bg);color:var(--red)}
.pc-tag.amber{background:var(--amber-bg);color:var(--amber)}
.pc-tag.green{background:var(--green-bg);color:var(--green)}
.pc-tag.blue{background:var(--accent-bg);color:var(--accent)}
.pc-tag.violet{background:#f1ecfd;color:#6e3ad6}

/* buttons */
.pc-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--accent);color:#fff;border:0;border-radius:980px;padding:10px 20px;font-family:var(--sans);font-size:15px;font-weight:500;letter-spacing:-.01em;transition:background .2s var(--ease),transform .15s var(--ease),opacity .2s}
.pc-btn:hover:not(:disabled){background:#0077ed}
.pc-btn:active:not(:disabled){transform:scale(.97)}
.pc-btn:disabled{opacity:.4;cursor:not-allowed}
.pc-btn.ghost{background:rgba(0,0,0,.05);color:var(--ink)}
.pc-btn.ghost:hover:not(:disabled){background:rgba(0,0,0,.09)}
.pc-btn.danger{background:#ff3b30}
.pc-btn.danger:hover:not(:disabled){background:#e0352b}
.pc-btn.small{padding:7px 14px;font-size:13px}

/* chips: segmented and selectable */
.pc-chip{font-family:var(--sans);font-size:13px;font-weight:500;padding:7px 14px;border-radius:980px;border:0;background:rgba(0,0,0,.05);color:var(--ink);transition:background .2s var(--ease),color .2s var(--ease),transform .15s var(--ease)}
.pc-chip:hover{background:rgba(0,0,0,.09)}
.pc-chip:active{transform:scale(.97)}
.pc-chip.on{background:var(--ink);color:#fff}
.pc-chip.on.red{background:#ff3b30;color:#fff}

/* tables */
.pc-table{width:100%;border-collapse:collapse;font-size:14px}
.pc-table thead th{text-align:left;font-family:var(--sans);font-size:12px;font-weight:600;letter-spacing:0;text-transform:none;color:var(--mute);padding:10px 14px;background:none;border-bottom:1px solid var(--line)}
.pc-table tbody td{padding:12px 14px;border-bottom:1px solid var(--line)}
.pc-table tbody tr:last-child td{border-bottom:0}
.pc-table tbody tr:nth-child(even){background:none}
.pc-table tbody tr:hover{background:rgba(0,0,0,.025)}
.pc-table .mono{font-family:var(--mono);font-size:13px}

/* inputs, selects, range */
.pc-input,.pc-root select{width:100%;background:#fff;border:1px solid var(--line-2);border-radius:12px;padding:10px 14px;font-family:var(--sans);font-size:15px;color:var(--ink);transition:border-color .2s,box-shadow .2s}
.pc-root select{appearance:none;-webkit-appearance:none;padding-right:38px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236e6e73' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 14px center}
.pc-input:focus,.pc-root select:focus{outline:0;border-color:var(--accent);box-shadow:0 0 0 4px rgba(0,113,227,.15)}
.pc-range{-webkit-appearance:none;appearance:none;width:100%;height:4px;border-radius:2px;background:linear-gradient(to right,var(--accent) var(--pct,50%),rgba(0,0,0,.1) var(--pct,50%));outline:none}
.pc-range::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 2px 6px rgba(0,0,0,.2);border:0}
.pc-range::-moz-range-thumb{width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.2);border:0}

/* tabs as a segmented control */
.pc-tabs{display:inline-flex;gap:2px;padding:3px;margin:0 0 24px;border:0;border-radius:11px;background:rgba(0,0,0,.06)}
.pc-tabs button{background:none;border:0;border-radius:8px;padding:7px 18px;font-family:var(--sans);font-size:14px;font-weight:500;color:var(--ink);margin:0;transition:background .2s var(--ease),box-shadow .2s var(--ease)}
.pc-tabs button:hover{color:var(--ink)}
.pc-tabs button.on{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.04);border-radius:8px}

/* status dots */
.pc-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#aeaeb2}
.pc-dot.ok{background:#30d158}
.pc-dot.bad{background:#ff3b30}
.pc-dot.amber{background:#ff9f0a}

/* stat cards */
.pc-meta-card{border:0;background:var(--panel);border-radius:18px;padding:20px 22px;box-shadow:var(--shadow)}
.pc-meta-card .k{font-family:var(--sans);font-size:13px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--mute);margin:0}
.pc-meta-card .v{font-family:var(--display);font-size:36px;font-weight:700;letter-spacing:-.03em;line-height:1.1;margin:6px 0 4px;color:var(--ink)}
.pc-meta-card .h{font-size:13px;color:var(--mute)}

/* grids */
.pc-grid{display:grid;gap:16px}
.pc-grid.g2{grid-template-columns:1fr}
.pc-grid.g3{grid-template-columns:1fr}
.pc-grid.g4{grid-template-columns:repeat(2,1fr)}
@media(min-width:768px){
  .pc-grid.g2{grid-template-columns:repeat(2,1fr)}
  .pc-grid.g3{grid-template-columns:repeat(3,1fr)}
  .pc-grid.g4{grid-template-columns:repeat(4,1fr)}
}

/* bars */
.pc-bar{height:6px;background:rgba(0,0,0,.07);border-radius:3px;overflow:hidden}
.pc-bar i{display:block;height:100%;border-radius:3px;background:var(--accent);transition:width .5s var(--ease)}
.pc-bar i.red{background:#ff3b30}
.pc-bar i.green{background:#30d158}

/* winner */
.pc-winner{position:relative;box-shadow:0 0 0 2px var(--green),var(--shadow-lg)}
.pc-winner::after{content:'Winner';position:absolute;top:-11px;right:18px;background:var(--green);color:#fff;font-family:var(--sans);font-size:11px;font-weight:600;padding:3px 10px;border-radius:980px}

.pc-section{margin-top:24px}
.pc-section:first-child{margin-top:0}

.pc-cell-good{background:var(--green-bg);color:var(--green);font-weight:600}
.pc-cell-bad{background:var(--red-bg);color:var(--red);font-weight:600}

@media (max-width:640px){
  .pc-nav{width:100%;flex-wrap:nowrap;justify-content:space-between;gap:0;overflow-x:auto;scrollbar-width:none}
  .pc-nav::-webkit-scrollbar{display:none}
  .pc-nav a,.pc-nav .on{padding:8px 6px;font-size:13px;flex:none}
  .pc-nav .pc-landing{margin-left:0}
  .pc-panel{padding:18px}
  .pc-head{margin-top:28px}
  .pc-tagline{font-size:17px}
}
/* Older markup sets small ALL-CAPS mono labels inline; render them as calm sentence-case labels. */
.pc-root [style*="text-transform: uppercase"]{text-transform:none!important;letter-spacing:0!important;font-family:var(--sans)!important;font-size:13px!important;font-weight:500}
@media (prefers-reduced-motion:reduce){.pc-root *{animation:none!important;transition:none!important}}
`;

export default function PageChrome({ active, eyebrow, title, titleEm, tagline, children }) {
  return (
    <div className="pc-root">
      <style>{CSS}</style>

      <div className="pc-topbar">
        <Link to="/" className="pc-brand" style={{ textDecoration: 'none' }}>
          <i /> CallAutopsy
        </Link>
        <nav className="pc-nav" aria-label="Primary">
          {NAV.map((n) => (
            active === n.key
              ? <span key={n.to} className="on" aria-current="page">{n.label}</span>
              : <Link key={n.to} to={n.to}>{n.label}</Link>
          ))}
          <Link to="/" className="pc-landing">
            About
          </Link>
        </nav>
      </div>

      <header className="pc-head">
        <div className="pc-eyebrow">{eyebrow || 'Case File'}</div>
        <h1 className="pc-title">
          {title}
          {titleEm && <> <em>{titleEm}</em></>}
        </h1>
        {tagline && <p className="pc-tagline">{tagline}</p>}
      </header>

      <div className="pc-body">{children}</div>
    </div>
  );
}
