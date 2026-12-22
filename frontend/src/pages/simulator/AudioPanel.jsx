import { useEffect, useRef, useState } from 'react';
import { formatClock } from './helpers';
import { PlaySolid, StopSolid } from './icons';
import { api } from '../../lib/api';
import { Turns } from '../../components/CallAnalysis.jsx';

// Decode the audio and reduce it to bar heights. Returns null peaks (flat bars) if the browser cannot decode it.
function usePeaks(url, bars = 48) {
  const [state, setState] = useState({ peaks: null, duration: 0 });
  useEffect(() => {
    setState({ peaks: null, duration: 0 });
    if (!url) return undefined;
    let alive = true;
    const ctl = new AbortController();
    (async () => {
      try {
        const res = await fetch(url, { signal: ctl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const decoded = await ctx.decodeAudioData(await res.arrayBuffer());
        if (ctx.close) ctx.close();
        const data = decoded.getChannelData(0);
        const size = Math.max(1, Math.floor(data.length / bars));
        const step = Math.max(1, Math.floor(size / 40));
        const raw = [];
        for (let i = 0; i < bars; i += 1) {
          let max = 0;
          for (let j = i * size; j < Math.min((i + 1) * size, data.length); j += step) max = Math.max(max, Math.abs(data[j]));
          raw.push(max);
        }
        const top = Math.max(...raw) || 1;
        if (alive) setState({ peaks: raw.map((v) => Math.max(0.06, v / top)), duration: decoded.duration });
      } catch {
        if (alive) setState({ peaks: null, duration: 0 });
      }
    })();
    return () => { alive = false; ctl.abort(); };
  }, [url, bars]);
  return state;
}

function AudioPlayer({ url }) {
  const { peaks, duration } = usePeaks(url);
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => { if (audio.current) audio.current.pause(); }, []);

  const toggle = () => {
    if (playing) { audio.current.pause(); setPlaying(false); return; }
    if (!audio.current) {
      const a = new Audio(url);
      a.ontimeupdate = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
      a.onended = () => { setPlaying(false); setProgress(0); };
      a.onerror = () => { setFailed(true); setPlaying(false); };
      audio.current = a;
    }
    audio.current.play().then(() => setPlaying(true)).catch(() => { setFailed(true); setPlaying(false); });
  };

  const shown = peaks || Array.from({ length: 48 }, () => 0.06);
  return (
    <>
      <div className="ap-wave">
        <button type="button" className="ap-play" onClick={toggle} disabled={failed} aria-label={playing ? 'Pause audio' : 'Play audio'}>
          {playing ? <StopSolid size={16} /> : <PlaySolid size={20} />}
        </button>
        <div className={`ap-bars ${peaks ? '' : 'flat'}`} aria-hidden="true">
          {shown.map((b, i) => <i key={i} className={i / shown.length < progress ? 'p' : ''} style={{ height: `${Math.round(b * 100)}%` }} />)}
        </div>
      </div>
      <div className="ap-times">
        <span>{formatClock(progress * duration)}</span>
        <span>{failed ? 'Audio unavailable' : duration ? formatClock(duration) : ''}</span>
      </div>
    </>
  );
}

export function AudioPanel({ detail, script }) {
  const analysis = detail?.analysis;
  const hasTurns = (analysis?.turns || []).length > 0;
  const match = analysis?.script_match;
  const [tab, setTab] = useState('input');
  const id = detail?.id;
  useEffect(() => { setTab('input'); }, [id]);
  if (!detail) return null;
  const url = tab === 'input' ? api.audioUrl(detail.id, 'input') : tab === 'reply' ? api.audioUrl(detail.id, 'tts') : null;
  return (
    <section className="ap-panel lit" style={{ '--a1': '#6a5cd6', '--a2': '#d24fa0' }}>
      <h2 className="ap-h">Audio &amp; transcript</h2>
      <div className="ap-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'input'} className={tab === 'input' ? 'on' : ''} onClick={() => setTab('input')}>Caller audio</button>
        <button type="button" role="tab" aria-selected={tab === 'reply'} className={tab === 'reply' ? 'on' : ''} disabled={!detail.has_reply_audio} onClick={() => setTab('reply')}>Reply audio</button>
        <button type="button" role="tab" aria-selected={tab === 'transcript'} className={tab === 'transcript' ? 'on' : ''} onClick={() => setTab('transcript')}>Transcript</button>
      </div>
      {tab === 'transcript' ? (
        <div className="ap-transcript">
          <small>What speech-to-text heard (personal details redacted)</small>
          {hasTurns
            ? <Turns analysis={analysis} />
            : (detail.transcript || 'No transcript. Speech-to-text did not produce one for this call.')}
          {script && (
            <>
              <small style={{ marginTop: 14 }}>
                What was actually said (demo call script){match ? ` · ${Math.round((1 - match.wer) * 100)}% of words match (${Math.round((1 - match.wer_strict) * 100)}% counting number formatting), ${match.numbers_matched} of ${match.numbers_expected} numbers heard exactly` : ''}
              </small>
              <span style={{ whiteSpace: 'pre-wrap' }}>{script}</span>
            </>
          )}
        </div>
      ) : (
        <AudioPlayer key={url} url={url} />
      )}
    </section>
  );
}
