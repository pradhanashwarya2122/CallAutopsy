import { BrowserRouter, Routes, Route, Link, NavLink, Navigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard.jsx';
import Analyze from './pages/Analyze.jsx';
import AB from './pages/AB.jsx';
import Ops from './pages/Ops.jsx';
import LandingHome from './pages/LandingHome.jsx';
import { CallDetail } from './pages/CallDetail';
import { Replay } from './pages/Replay';
import ConnectionStatus from './components/ConnectionStatus.jsx';
import { NAV } from './lib/nav.js';
import BotCalls from './pages/BotCalls.jsx';
import BotReport from './pages/BotReport.jsx';
import Account from './pages/Account.jsx';
import { Privacy, Terms } from './pages/Legal.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--paper)' }}>
      <header
        className="sticky top-0 z-10"
        style={{
          borderBottom: '1px solid var(--line)',
          background: 'rgba(253,251,247,0.8)',
          backdropFilter: 'saturate(180%) blur(20px)',
          WebkitBackdropFilter: 'saturate(180%) blur(20px)',
        }}
      >
        <div className="max-w-6xl mx-auto px-6 py-2.5 min-h-14 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Link to="/" className="flex items-center gap-2" title="About CallAutopsy" style={{ color: 'var(--ink)' }}>
            <span style={{ width: 22, height: 22, borderRadius: 7, background: 'linear-gradient(135deg,#ff453a,#ff9f0a)' }} />
            <span className="text-[17px] font-semibold tracking-tight">CallAutopsy</span>
          </Link>
          <nav className="flex gap-0.5 text-[13px] sm:text-sm w-full sm:w-auto sm:ml-auto justify-between items-center overflow-x-auto">
            {NAV.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/app'}
                className="shrink-0 px-1.5 sm:px-3.5 py-1.5 rounded-full font-medium transition-colors hover:bg-black/5"
                style={({ isActive }) => ({
                  color: isActive ? 'var(--ink)' : '#424245',
                  background: isActive ? 'rgba(0,0,0,0.07)' : undefined,
                })}
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="max-w-6xl mx-auto w-full px-6 py-10 flex-1">{children}</main>
      <footer className="py-6 mt-10" style={{ borderTop: '1px solid var(--line)' }}>
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between text-xs flex-wrap gap-2" style={{ color: 'var(--mut)' }}>
          <p>CallAutopsy · find which step of a voice-bot call broke</p>
          <p className="flex gap-4"><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
      <ConnectionStatus />
      <Routes>
        <Route path="/" element={<LandingHome />} />
        {/* These pages carry their own case-file chrome (own topbar + header) */}
        <Route path="/bot" element={<BotCalls />} />
        <Route path="/bot/:id" element={<BotReport />} />
        <Route path="/account" element={<Account />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/app" element={<Dashboard />} />
        <Route path="/analyze" element={<Analyze />} />
        <Route path="/ab" element={<AB />} />
        <Route path="/ops" element={<Ops />} />
        {/* Call detail / replay use the legacy Shell */}
        <Route path="/calls/:id" element={<Shell><CallDetail /></Shell>} />
        <Route path="/calls/:id/replay" element={<Shell><Replay /></Shell>} />

        {/* Old routes → redirect into the grouped pages */}
        <Route path="/calibration" element={<Navigate replace to="/analyze?tab=calibration" />} />
        <Route path="/blast-radius" element={<Navigate replace to="/analyze?tab=blast-radius" />} />
        <Route path="/hallucination" element={<Navigate replace to="/analyze?tab=hallucination" />} />
        <Route path="/sla" element={<Navigate replace to="/ops?tab=sla" />} />
        <Route path="/healing" element={<Navigate replace to="/ops?tab=healing" />} />
        <Route path="*" element={<Navigate replace to="/" />} />
        <Route path="/legacy" element={<Navigate replace to="/app" />} />
        <Route path="/samples" element={<Navigate replace to="/app" />} />
        <Route path="/cases" element={<Navigate replace to="/app" />} />
      </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
