import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { CauseOfDeathTag } from '../components/CauseOfDeathTag';
import { StageTimeline } from '../components/StageTimeline';
import { Skeleton, TableSkeleton } from '../components/Skeleton';
import { PlayIcon, ClipboardIcon } from '../components/Icons';
import CallAnalysisPanels from '../components/CallAnalysis.jsx';
import { faultLabel } from '../lib/faults';

const CARD = 'bg-white rounded-[18px] p-6 mb-5';
const CARD_STYLE = { boxShadow: '0 1px 2px rgba(0,0,0,.04), 0 6px 20px rgba(0,0,0,.05)' };
const H = 'text-[19px] font-semibold tracking-tight mb-3';

function StructuredReport({ text }: { text: string }) {
  const sections = text
    .split(/^##\s+/m)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [head, ...rest] = chunk.split('\n');
      return { heading: head.trim(), body: rest.join('\n').trim() };
    });
  if (sections.length < 2) {
    return <p className="text-[15px] leading-relaxed whitespace-pre-line">{text}</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sections.map((s, i) => (
        <div key={i} className="rounded-2xl p-4" style={{ background: '#fcfaf6', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.06)' }}>
          <p className="text-[13px] font-semibold mb-1">{s.heading}</p>
          <p className="text-[15px] leading-relaxed" style={{ color: '#424245' }}>{s.body}</p>
        </div>
      ))}
    </div>
  );
}

export function CallDetail() {
  const { id } = useParams();
  const [data, setData] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [autoPlayed, setAutoPlayed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!id) return;
    const load = async () => {
      try {
        setData(await api.getCall(id));
        setMissing(false);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setMissing(true);
      }
    };
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [id]);

  useEffect(() => {
    if (!data || autoPlayed) return;
    const done = data.call?.status === 'completed' || data.call?.status === 'failed';
    const hasTts = data.stages?.some((s: any) => s.stage === 'tts' && s.status === 'ok');
    if (done && hasTts && audioRef.current) {
      audioRef.current.play().catch(() => {});
      setAutoPlayed(true);
    }
  }, [data, autoPlayed]);

  if (missing && !data)
    return (
      <div>
        <Link to="/app" className="text-sm font-medium" style={{ color: 'var(--accent)' }}>‹ Back to Simulator</Link>
        <h1 className="mt-8 text-[32px] font-bold tracking-tight">Call not found</h1>
        <p className="mt-2 text-[17px]" style={{ color: 'var(--mut)' }}>It may have been made in a different browser (calls are private to the browser that made them), or it no longer exists.</p>
      </div>
    );

  if (!data)
    return (
      <div className="space-y-4">
        <Skeleton h={18} w={280} />
        <Skeleton h={14} w={200} />
        <TableSkeleton rows={4} />
      </div>
    );

  const { call, stages, autopsy } = data;
  const hasTts = stages?.some((s: any) => s.stage === 'tts' && s.status === 'ok');

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between gap-3 mb-6 text-sm font-medium">
        <Link to="/app" style={{ color: 'var(--accent)' }}>‹ Back to Simulator</Link>
        <Link to={`/calls/${call.id}/replay`} style={{ color: 'var(--accent)' }}>Step-by-step replay ›</Link>
      </div>
      <div className="mb-8">
        <p className="text-[13px] font-semibold flex items-center gap-2" style={{ color: 'var(--accent)' }}>
          <ClipboardIcon size={14} /> Full report
        </p>
        <h1 className="mt-2 text-[34px] md:text-[44px] font-bold tracking-tight leading-tight">
          {call.predicted_category === 'ok' ? 'This call was healthy.' : call.predicted_category ? `${faultLabel(call.predicted_category)}.` : 'Analysing…'}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <CauseOfDeathTag category={call.predicted_category} />
          <span className="text-sm" style={{ color: 'var(--mut)' }} title="How sure the classifier is, from 0 to 1">
            {Math.round(Number(call.classifier_confidence ?? 0) * 100)}% confident
          </span>
          {call.injected_fault && (
            <span className="text-sm" style={{ color: 'var(--mut)' }}>
              Failure injected on purpose: {faultLabel(call.injected_fault)}
            </span>
          )}
          <a
            href={api.pdfUrl(call.id)}
            className="ml-auto text-sm font-medium px-4 py-2 rounded-full text-white"
            style={{ background: 'var(--accent)' }}
          >
            Download PDF
          </a>
        </div>
        <p className="mt-3 text-xs font-mono" style={{ color: 'var(--mut)' }}>Call {call.id}</p>
      </div>

      {call.analysis && (
        <div className="ap-root ap-embed mb-5">
          <CallAnalysisPanels analysis={call.analysis} />
        </div>
      )}

      {hasTts && (
        <section className={CARD} style={CARD_STYLE}>
          <p className={`${H} flex items-center gap-2`}><PlayIcon size={16} /> The bot’s spoken reply</p>
          <audio ref={audioRef} controls src={api.audioUrl(call.id, 'tts')} className="w-full" />
        </section>
      )}

      <section className={CARD} style={CARD_STYLE}>
        <p className={H}>Where the time and money went</p>
        <StageTimeline stages={stages} />
        <div className="mt-5 pt-4 flex justify-between text-sm" style={{ borderTop: '1px solid var(--line)', color: 'var(--mut)' }}>
          <span>
            Speech-to-text by {call.stt_provider_used ?? '—'}
            {call.stt_failover_occurred ? ' (backup provider took over)' : ''}
          </span>
          <span className="font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>Total ${Number(call.total_cost_usd ?? 0).toFixed(4)}</span>
        </div>
      </section>

      {call.redacted_transcript && (
        <section className={CARD} style={CARD_STYLE}>
          <p className={H}>What the caller said</p>
          <p className="text-[15px] leading-relaxed">{call.redacted_transcript}</p>
          <p className="mt-3 text-xs" style={{ color: 'var(--mut)' }}>Emails, phone and card numbers are hidden.</p>
        </section>
      )}

      {autopsy && (
        <section className={CARD} style={CARD_STYLE}>
          <p className={H}>What happened and what to do</p>
          <StructuredReport text={autopsy.report_text} />
        </section>
      )}
    </div>
  );
}
