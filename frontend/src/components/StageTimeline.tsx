interface Stage {
  stage: string;
  provider?: string | null;
  duration_ms: number;
  status: string;
  cost_usd?: number | null;
}

const NAME: Record<string, string> = { stt: 'Speech-to-text', llm: 'AI reply', tts: 'Text-to-speech', analysis: 'Call analysis' };
const COLOR: Record<string, string> = { stt: '#0a84ff', llm: '#34c759', tts: '#af52de', analysis: '#ff9f0a' };
const money = (v?: number | null) => { const n = Number(v ?? 0); return n > 0 && n < 0.0001 ? '<$0.0001' : `$${n.toFixed(4)}`; };
const STATUS: Record<string, string> = { ok: 'Success', error: 'Failed', timeout: 'Too slow', skipped: 'Skipped' };

export function StageTimeline({ stages }: { stages: Stage[] }) {
  if (!stages.length) return <p className="text-sm" style={{ color: 'var(--mut)' }}>No steps recorded yet.</p>;
  const max = Math.max(...stages.map((s) => s.duration_ms || 0), 1);

  return (
    <div className="space-y-4">
      {stages.map((s, i) => {
        const ok = s.status === 'ok';
        return (
          <div key={i}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium">
                {NAME[s.stage] ?? s.stage}
                <span className="ml-2 font-normal" style={{ color: 'var(--mut)' }}>{s.provider ?? ''}</span>
              </span>
              <span className="tabular-nums" style={{ color: ok ? 'var(--mut)' : '#d70015' }}>
                {(s.duration_ms / 1000).toFixed(2)}s · {STATUS[s.status] ?? s.status} · {money(s.cost_usd)}
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full overflow-hidden" style={{ background: 'rgba(0,0,0,0.06)' }}>
              <div
                className="h-full rounded-full"
                style={{ width: `${(s.duration_ms / max) * 100}%`, background: ok ? COLOR[s.stage] ?? '#0a84ff' : '#ff3b30', transition: 'width .6s cubic-bezier(.25,.1,.25,1)' }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
