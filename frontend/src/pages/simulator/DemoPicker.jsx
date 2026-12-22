import { useCallback, useEffect, useRef, useState } from 'react';
import { Skeleton } from '../../components/Skeleton';
import { CATEGORY_LABEL, GROUP_LABEL } from '../../lib/sampleGroups';

// One dropdown for all demo calls. Choosing one shows what it is designed to stress; Analyze runs it through the real pipeline.
export function DemoPicker({ samples, error, onRetry, missing, busy, onRun }) {
  const [selectedId, setSelectedId] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const audio = useRef(null);

  const groups = GROUP_LABEL
    .map(([g, label]) => [g, label, (samples || []).filter((x) => (x.group || 'quick') === g)])
    .filter(([, , list]) => list.length);
  const [tab, setTab] = useState('');
  const selected = (samples || []).find((s) => s.id === selectedId) || null;

  useEffect(() => {
    if (samples && samples.length && !selectedId) setSelectedId(samples[0].id);
  }, [samples, selectedId]);
  useEffect(() => {
    const s0 = (samples || []).find((x) => x.id === selectedId);
    if (s0 && !tab) setTab(s0.group || 'quick');
  }, [samples, selectedId, tab]);

  const stopPreview = useCallback(() => {
    if (audio.current) { audio.current.pause(); audio.current = null; }
    setPreviewing(false);
  }, []);
  useEffect(() => stopPreview, [stopPreview]);
  useEffect(() => { stopPreview(); }, [selectedId, stopPreview]);

  const togglePreview = () => {
    if (!selected) return;
    if (previewing) { stopPreview(); return; }
    const a = new Audio(selected.url);
    a.onended = () => setPreviewing(false);
    a.onerror = () => setPreviewing(false);
    audio.current = a;
    setPreviewing(true);
    a.play().catch(() => setPreviewing(false));
  };

  if (samples === null) return <Skeleton className="h-10 w-full" />;
  if (samples.length === 0) return <p className="ap-sub" style={{ fontSize: 12, margin: 0 }}>No demo calls on this server. Record or upload one instead.</p>;

  return (
    <>
      {error && <p className="ap-warn" role="alert">{error} <button type="button" className="ap-btn ghost" onClick={onRetry}>Try again</button></p>}
      {missing > 0 && <p className="ap-warn" role="status">{missing} of these recordings are not on your server yet (it runs an older build), so they are served by this website and analysed as uploaded files. Redeploy the backend to run them as built-in demo calls.</p>}
      <div className="ap-tabs" role="tablist" aria-label="Demo call categories">
        {groups.map(([g, label, list]) => (
          <button key={g} type="button" role="tab" aria-selected={tab === g} className={tab === g ? 'on' : ''} onClick={() => { setTab(g); if (!list.some((x) => x.id === selectedId)) setSelectedId(list[0].id); }}>
            {label} <i>{list.length}</i>
          </button>
        ))}
      </div>
      <div className="ap-demolist" role="listbox" aria-label="Demo calls">
        {(groups.find(([g]) => g === tab)?.[2] ?? []).map((x) => (
          <button key={x.id} type="button" role="option" aria-selected={x.id === selectedId} className={x.id === selectedId ? 'on' : ''} onClick={() => setSelectedId(x.id)}>
            <span className="t">{x.label}</span>
            <span className="m">{x.category ? (CATEGORY_LABEL[x.category] || x.category) : ''}{x.duration_s ? ` · ${Math.round(x.duration_s)}s` : ''}</span>
          </button>
        ))}
      </div>
      {selected && (
        <div className="ap-demo" key={selected.id}>
          <div className="hd">
            {selected.category && <span className={`ap-cat ${selected.category}`}>{CATEGORY_LABEL[selected.category] || selected.category}</span>}
            {selected.level && <span className="lvl" title={`Difficulty ${selected.level} of 5`}>{'●'.repeat(selected.level)}<i>{'●'.repeat(5 - selected.level)}</i></span>}
          </div>
          {selected.speaker && <p className="ap-meta-line"><b>Speaker:</b> {selected.speaker}</p>}
          {selected.environment && <p className="ap-meta-line"><b>Recording:</b> {selected.environment}</p>}
          {selected.summary && <p className="sum">{selected.summary}</p>}
          {selected.tags && selected.tags.length > 0 && <div className="ap-tagrow">{selected.tags.map((t) => <span key={t}>{t}</span>)}</div>}
          {selected.challenge && <p className="chal"><b>Designed to stress:</b> {selected.challenge}</p>}
          {selected.says && (
            <details className="says">
              <summary>Script</summary>
              <p>{selected.says}</p>
            </details>
          )}
          <div className="row">
            <button type="button" className="ap-btn ghost" onClick={togglePreview} aria-label={previewing ? 'Stop preview' : `Preview ${selected.label}`}>
              {previewing ? 'Stop' : 'Play'}
            </button>
            <button type="button" className="ap-btn" disabled={busy} onClick={() => onRun(selected)}>Analyze this call</button>
          </div>
        </div>
      )}
    </>
  );
}
