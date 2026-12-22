import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ConnectionStatus from './components/ConnectionStatus.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import PageChrome from './components/PageChrome.jsx';
import Landing from './pages/landing/index.jsx';
import BotCalls from './pages/BotCalls.jsx';
import BotReport from './pages/BotReport.jsx';
import Simulator from './pages/simulator/index.jsx';
import { CallDetail } from './pages/CallDetail';
import { Replay } from './pages/Replay';
import Compare from './pages/Compare.jsx';
import Accuracy from './pages/accuracy/index.jsx';
import Monitor from './pages/monitor/index.jsx';
import Account from './pages/Account.jsx';
import { Privacy, Terms } from './pages/Legal.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <ConnectionStatus />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/bot" element={<BotCalls />} />
          <Route path="/bot/:id" element={<BotReport />} />
          <Route path="/app" element={<Simulator />} />
          <Route path="/calls/:id" element={<PageChrome active="Simulator"><CallDetail /></PageChrome>} />
          <Route path="/calls/:id/replay" element={<PageChrome active="Simulator"><Replay /></PageChrome>} />
          <Route path="/ab" element={<Compare />} />
          <Route path="/analyze" element={<Accuracy />} />
          <Route path="/ops" element={<Monitor />} />
          <Route path="/account" element={<Account />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
