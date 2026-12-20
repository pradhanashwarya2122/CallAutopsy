import { faultLabel } from '../lib/faults';

interface Props {
  category?: string | null;
  cause?: string | null;
}

export function CauseOfDeathTag({ category, cause }: Props) {
  const c = cause ?? category ?? 'unknown';
  const isOk = c === 'ok';
  return (
    <span
      className="inline-flex items-center gap-1.5 px-3 py-1 text-[13px] font-medium rounded-full"
      style={isOk ? { background: '#e9f6ec', color: '#1d8a3a' } : { background: '#fdecee', color: '#d70015' }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'currentColor' }} />
      {c === 'unknown' ? 'Unclassified failure' : faultLabel(c)}
    </span>
  );
}

export default CauseOfDeathTag;
