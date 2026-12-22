import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DropZone, Recorder } from './AudioInput';
import { DemoPicker } from './DemoPicker';
import { FaultFold } from './FaultControls';

// "What is this?" panel: open for a first-time visitor, collapsed once they have calls, and it remembers a manual choice.
export function AboutBox({ hasCalls, faultOn }) {
  const KEY = 'callautopsy.aboutOpen';
  const stored = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  const [open, setOpen] = useState(stored === null ? !hasCalls && window.innerWidth > 640 : stored === '1');
  const toggle = () => { const n = !open; setOpen(n); try { localStorage.setItem(KEY, n ? '1' : '0'); } catch { /* storage unavailable */ } };
  return (
    <div className={`ap-about ${open ? 'open' : ''}`}>
      <button type="button" className="ap-about-toggle" aria-expanded={open} onClick={toggle}>
        <span><b>What is this?</b> <em>Find which step of a voice-bot call broke.</em></span>
        <i aria-hidden="true">{open ? 'Hide ▴' : 'Show ▾'}</i>
      </button>
      {open && (
        <div className="ap-about-body">
          <p>A voice bot <b>listens</b> (speech to text), <b>thinks</b> (an AI model writes a reply) and <b>speaks</b> (text to speech). When a call goes wrong it is hard to tell which step failed. CallAutopsy runs a call through all three, names the step that broke and shows the evidence. It is for teams that build or test voice agents.</p>
          <StartGuide hasCalls={hasCalls} faultOn={faultOn} />
        </div>
      )}
    </div>
  );
}

// A four-step path through the product, ticked off as the user does each step, so the order is never a guess.
function StartGuide({ hasCalls, faultOn }) {
  const steps = [
    ['Pick a call', 'Choose a demo recording below, or record or upload your own.', true],
    ['Break it on purpose (optional)', 'Turn on “Simulate a failure” and choose one, to see how that failure looks.', !!faultOn],
    ['Press Analyze, then read the verdict', 'You get the step that failed, the evidence, the time and the cost of each step.', hasCalls],
  ];
  return (
    <ol className="ap-steps">
      {steps.map(([t, d, done], i) => (
        <li key={t} className={done && i > 0 ? 'done' : ''}><span>{i + 1}</span><div><b>{t}</b><em>{d}</em></div></li>
      ))}
      <li className={hasCalls ? 'next' : 'locked'}>
        <span>4</span>
        <div><b>Compare two setups</b><em>{hasCalls ? <>Now run the same call on two configurations: <Link to="/ab">open Compare →</Link></> : 'After your first analysis, Compare runs the same call on two setups and tells you which is better.'}</em></div>
      </li>
    </ol>
  );
}

export function AnalyzePanel({ samples, samplesError, onRetrySamples, missingSamples, summary, busy, notice, fault, onFault, onFile, onSample, onNotice }) {
  const maxBytes = summary?.max_upload_bytes || 5 * 1024 * 1024;
  const reject = (msg) => onNotice({ tone: 'err', msg });
  return (
    <section className="ap-panel">
      <h2 className="ap-h">Analyze a call</h2>
      <p className="ap-step">Pick a demo call</p>
      <DemoPicker samples={samples} error={samplesError} onRetry={onRetrySamples} missing={missingSamples} busy={busy} onRun={onSample} />
      <div className="ap-or">or record your own</div>
      <Recorder disabled={busy} onRecorded={(f) => onFile(f, 'recording')} onError={reject} />
      <div className="ap-or">or upload a file</div>
      <DropZone disabled={busy} maxBytes={maxBytes} onFile={onFile} onReject={reject} />
      <FaultFold value={fault} onChange={onFault} />
      {notice && <p className={`ap-msg ${notice.tone}`} role={notice.tone === 'err' ? 'alert' : 'status'}>{notice.msg}</p>}
    </section>
  );
}
