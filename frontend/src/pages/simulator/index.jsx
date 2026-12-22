// Simulator page: run a call through the pipeline, break it on purpose, read the diagnosis.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { friendlyError, metaFor } from './helpers';
import { api } from '../../lib/api';
import { BrandMark, HeadArt, MainNav, Pulse } from '../../components/Brand';
import { useLiveCallFeed } from '../../hooks/useLiveCallFeed';
import { useSampleLibrary } from '../../hooks/useSampleLibrary';
import { Skeleton } from '../../components/Skeleton';
import CallAnalysisPanels from '../../components/CallAnalysis.jsx';
import { DEFAULT_FAULT } from './FaultControls';
import { StatsRibbon, WorkspaceChip } from './Header';
import { AboutBox, AnalyzePanel } from './AnalyzePanel';
import { RecentCalls } from './RecentCalls';
import { CallDetails, CostBreakdown, StageTimeline, Verdict } from './CallResult';
import { AudioPanel } from './AudioPanel';
import '../../styles/simulator.css';
import '../../styles/motion.css';
import '../../styles/app.css';

function Guide() {
  return (
    <section className="ap-panel ap-guide">
      <h3>Find out why a call failed</h3>
      <ol>
        <li><span className="n">1</span><span><b>Add a call.</b> Drop in a recording, record your own voice, or run one of the demo calls.</span></li>
        <li><span className="n">2</span><span><b>Watch it run.</b> CallAutopsy sends it through speech-to-text, a reply and text-to-speech, timing and costing each stage.</span></li>
        <li><span className="n">3</span><span><b>Read the verdict.</b> If something broke you get the cause, the stage that failed, and what to do about it.</span></li>
      </ol>
      <p className="ap-sub" style={{ fontSize: 12, margin: 0 }}>Your calls are private to this browser. You can also simulate a failure on purpose to see how it is diagnosed.</p>
    </section>
  );
}

function humanize(ev) {
  const short = String(ev.callId || '').slice(0, 8);
  if (ev.type === 'call.started') return { tone: 'info', msg: `Analysis started · ${short}` };
  if (ev.type === 'call.completed') {
    return ev.category === 'ok'
      ? { tone: 'ok', msg: `Call ${short} finished with no problems` }
      : { tone: 'err', msg: `Call ${short} failed · ${metaFor(ev.category).label}` };
  }
  return null;
}

export default function Simulator() {
  const [summary, setSummary] = useState(null);
  const [cases, setCases] = useState(null);
  const { samples, error: samplesError, reload: reloadSamples, missing: missingSamples } = useSampleLibrary();
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailState, setDetailState] = useState('idle');
  const [fault, setFault] = useState(DEFAULT_FAULT);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [flash, setFlash] = useState(null);
  const [retryTick, setRetryTick] = useState(0);

  // Hero (centered) -> docked (left column) layout state, animated with FLIP.
  const [docked, setDocked] = useState(false);
  const panelRef = useRef(null);
  const firstRect = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([api.mySummary(), api.myCalls(12)]);
      setSummary(s);
      setCases(c);
      setLoadError('');
      setSelectedId((cur) => (cur && c.some((x) => x.id === cur) ? cur : c[0]?.id ?? null));
    } catch (e) {
      setLoadError(friendlyError(e));
      setCases((cur) => cur ?? []);
    }
  }, []);

  const { lastEvent, connected } = useLiveCallFeed({ max: 1 });

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Returning users (who already have calls) skip the hero and see the two-column layout straight away.
  useEffect(() => {
    if (cases !== null && cases.length > 0 && !docked) setDocked(true);
  }, [cases, docked]);

  // Record the panel's position BEFORE docking, then dock.
  const dock = useCallback(() => {
    if (docked) return;
    if (panelRef.current) firstRect.current = panelRef.current.getBoundingClientRect();
    setDocked(true);
  }, [docked]);

  // FLIP: once the layout has changed, animate from the old rectangle to the new one.
  useLayoutEffect(() => {
    const el = panelRef.current;
    const first = firstRect.current;
    if (!docked || !el || !first) return;
    firstRect.current = null;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const last = el.getBoundingClientRect();
    el.animate(
      [
        {
          transformOrigin: 'top left',
          transform: `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${first.width / last.width}, ${first.height / last.height})`,
        },
        { transformOrigin: 'top left', transform: 'none' },
      ],
      { duration: 750, easing: 'cubic-bezier(0.34, 1.3, 0.5, 1)', fill: 'both' }
    );
  }, [docked]);

  // The socket does the real work; this is only a safety net (and the main path when the socket is down).
  useEffect(() => {
    const t = setInterval(refresh, connected ? 30000 : 8000);
    return () => clearInterval(t);
  }, [refresh, connected]);

  useEffect(() => {
    if (!lastEvent || !lastEvent.owned) return undefined;
    if (lastEvent.type === 'call.completed' || lastEvent.type === 'call.started') refresh();
    const human = humanize(lastEvent);
    if (!human) return undefined;
    setFlash(human);
    const t = setTimeout(() => setFlash(null), 3200);
    return () => clearTimeout(t);
  }, [lastEvent, refresh]);

  // Selected call: load it, keep polling while it runs, and briefly after a failure for its postmortem.
  useEffect(() => {
    if (!selectedId) { setDetail(null); setDetailState('idle'); return undefined; }
    let alive = true;
    let timer;
    let autopsyTries = 0;
    const load = async (first) => {
      if (first) { setDetail(null); setDetailState('loading'); }
      try {
        const d = await api.callDetail(selectedId);
        if (!alive) return;
        setDetail(d);
        setDetailState('ready');
        const waitingForAutopsy = d.finished && d.status === 'failed' && !d.autopsy && autopsyTries < 6;
        if (waitingForAutopsy) autopsyTries += 1;
        if (!d.finished || waitingForAutopsy) timer = setTimeout(() => load(false), d.finished ? 2500 : 1200);
      } catch {
        if (!alive) return;
        if (first) setDetailState('error');
        else timer = setTimeout(() => load(false), 4000);
      }
    };
    load(true);
    return () => { alive = false; clearTimeout(timer); };
  }, [selectedId, retryTick]);

  const startAnalysis = useCallback(async (input) => {
    dock(); // trigger the hero -> left-column animation immediately
    setBusy(true);
    setNotice(null);
    try {
      const { callId } = await api.analyze({ ...input, fault });
      await refresh();
      setSelectedId(callId);
      setFault((f) => ({ ...f, type: 'none' }));
      setNotice({ tone: 'ok', msg: 'Analysis started. Results appear on the right as each stage finishes.' });
    } catch (e) {
      setNotice({ tone: 'err', msg: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }, [fault, refresh, dock]);

  useEffect(() => {
    if (!notice || notice.tone !== 'ok') return undefined;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const onFile = useCallback((file, source = 'upload') => startAnalysis({ file, source }), [startAnalysis]);
  // A recording the server lacks (older deploy) is fetched from the website and sent as an uploaded file, so it still analyses.
  const onSample = useCallback(async (s) => {
    if (!s.bundled) return startAnalysis({ sampleId: s.id });
    try {
      const r = await fetch(s.url);
      if (!r.ok) throw new Error('missing');
      return startAnalysis({ file: new File([await r.blob()], s.id, { type: 'audio/wav' }), source: 'upload' });
    } catch {
      setNotice({ tone: 'err', msg: 'Could not load that recording. Check your connection and try again.' });
    }
  }, [startAnalysis]);

  const empty = cases !== null && cases.length === 0;

  return (
    <div className={`ap-root ap-full ${docked ? '' : 'is-hero'}`}>
      <div className="ap-topbar">
        <div className="ap-brand">
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 9, color: 'inherit', textDecoration: 'none' }}><BrandMark />CallAutopsy</Link>
          <span className={`ap-live ${connected ? 'on' : ''}`} title={connected ? 'Real-time updates connected' : 'Real-time updates unavailable; refreshing every few seconds'}>
            <span className="dot" />{connected ? 'Live' : 'Polling'}
          </span>
          <WorkspaceChip />
        </div>
        <MainNav className="ap-nav" active="Simulator" />
      </div>

      <header className="ap-head ca-head">
        <HeadArt page="Simulator" />
        <div>
          <div className="ap-eyebrow">Simulator</div>
          <h1 className="ap-title">Break a call on purpose.</h1>
          <p className="ap-tagline">Run a call through speech-to-text, the AI reply and text-to-speech, and see which step broke, why, and what it cost. To check your own bot, use <Link to="/bot">My bot</Link>.</p>
          <AboutBox hasCalls={(summary?.total_calls ?? 0) > 0} faultOn={!!(fault?.type && fault.type !== 'none')} />
        </div>
        <Pulse />
      </header>

      <div className="ap-meta"><StatsRibbon summary={summary} /></div>

      <div className={`ap-top ap-stage-wrap ${docked ? 'docked' : 'hero'}`}>
        <div className="ap-left">
          <div ref={panelRef} className="ap-analyze-shell">
            <AnalyzePanel
              samples={samples}
              samplesError={samplesError}
              onRetrySamples={reloadSamples}
              missingSamples={missingSamples}
              summary={summary}
              busy={busy}
              notice={notice}
              fault={fault}
              onFault={setFault}
              onFile={onFile}
              onSample={onSample}
              onNotice={setNotice}
            />
          </div>
          {docked && (
            <div className="ap-reveal-l">
              <RecentCalls cases={cases} error={loadError} selectedId={selectedId} onSelect={setSelectedId} onRetry={refresh} />
            </div>
          )}
        </div>

        {docked && (
          <div className="ap-right ap-reveal">
            {cases === null ? (
              <Skeleton className="h-48 w-full" />
            ) : empty ? (
              <Guide />
            ) : (
              <>
                <CallDetails detail={detail} state={detailState} cases={cases} selectedId={selectedId} onSelect={setSelectedId} />
                <Verdict key={detail?.id || 'none'} detail={detail} state={detailState} onRetry={() => setRetryTick((n) => n + 1)} />
                {detail && detail.finished && detail.analysis && <CallAnalysisPanels analysis={detail.analysis} />}
                {detailState !== 'error' && (
                  <div className="ap-mid">
                    <StageTimeline detail={detail} state={detailState} />
                    {detail && detail.finished && <AudioPanel detail={detail} script={(samples || []).find((x) => x.id === detail.sample_id)?.says || null} />}
                    {detail && detail.finished && <CostBreakdown detail={detail} />}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {flash && (
        <div className={`ap-flash ${flash.tone}`} role="status">
          <span className="glyph">{flash.tone === 'ok' ? '✓' : flash.tone === 'err' ? '!' : 'i'}</span>
          <span>{flash.msg}</span>
        </div>
      )}
    </div>
  );
}
