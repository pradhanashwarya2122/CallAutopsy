import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { Skeleton } from '../components/Skeleton';
import { PlayIcon } from '../components/Icons';

const NAME: Record<string, string> = { stt: 'Speech-to-text', llm: 'AI reply', tts: 'Text-to-speech', analysis: 'Call analysis' };

export function Replay() {
  const { id } = useParams();
  const [data, setData] = useState<any>(null);
  const [step, setStep] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (id) api.getCall(id).then(setData).catch(() => setFailed(true));
  }, [id]);

  if (failed && !data) {
    return (
      <div>
        <Link to="/app" className="text-sm font-medium" style={{ color: 'var(--accent)' }}>‹ Back to Simulator</Link>
        <h1 className="mt-8 text-[32px] font-bold tracking-tight">Replay unavailable</h1>
        <p className="mt-2 text-[17px]" style={{ color: 'var(--mut)' }}>This call may have been made in a different browser, or it no longer exists.</p>
      </div>
    );
  }
  if (!data) return <Skeleton h={40} />;
  const stages = data.stages ?? [];
  const cur = stages[step];
  const card = { boxShadow: '0 1px 2px rgba(0,0,0,.04), 0 6px 20px rgba(0,0,0,.05)' };

  return (
    <div className="max-w-4xl">
      <Link to={`/calls/${id}`} className="text-sm font-medium" style={{ color: 'var(--accent)' }}>‹ Full report</Link>
      <h1 className="mt-6 mb-2 text-[34px] md:text-[44px] font-bold tracking-tight">Step-by-step replay</h1>
      <p className="mb-8 text-[17px]" style={{ color: 'var(--mut)' }}>Listen to the caller, then step through each stage to see exactly what it received and returned.</p>

      <section className="bg-white rounded-[18px] p-6 mb-5" style={card}>
        <p className="text-[19px] font-semibold tracking-tight mb-3 flex items-center gap-2"><PlayIcon size={16} /> What the caller said</p>
        <audio controls src={api.audioUrl(id!, 'input')} className="w-full" />
      </section>

      <div className="inline-flex gap-0.5 p-[3px] mb-5 rounded-[11px] flex-wrap" style={{ background: 'rgba(0,0,0,.06)' }}>
        {stages.map((s: any, i: number) => (
          <button
            key={s.id ?? i}
            onClick={() => setStep(i)}
            className="px-4 py-1.5 text-sm font-medium rounded-lg transition-shadow"
            style={i === step ? { background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.12)' } : undefined}
          >
            {i + 1}. {NAME[s.stage] ?? s.stage}
          </button>
        ))}
      </div>
      {cur && (
        <div className="bg-white rounded-[18px] p-6" style={card}>
          <p className="text-sm mb-3" style={{ color: 'var(--mut)' }}>
            {NAME[cur.stage] ?? cur.stage} · {cur.provider ?? '—'} · {(cur.duration_ms / 1000).toFixed(2)}s · {cur.status === 'ok' ? 'Success' : cur.status}
          </p>
          <pre className="text-xs p-4 rounded-xl overflow-auto font-mono" style={{ background: '#f7f4ed' }}>
            {JSON.stringify(cur.raw_meta, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
