import { ClipboardIcon } from '../../components/Icons';
import { Skeleton } from '../../components/Skeleton';
import { metaFor, prettyIntent, whenShort } from './helpers';

export function RecentCalls({ cases, error, selectedId, onSelect, onRetry }) {
  return (
    <section className="ap-panel ap-feed">
      <h2 className="ap-h">Recent calls</h2>
      {cases === null ? (
        <div style={{ padding: '0 16px 16px' }}><Skeleton className="h-10 w-full" /></div>
      ) : cases.length === 0 ? (
        <div className="ap-empty" style={{ borderTop: '1px solid var(--line)' }}>
          {error ? (
            <>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--red)' }}>{error}</p>
              <button type="button" className="ap-btn ghost" onClick={onRetry}>Retry</button>
            </>
          ) : (
            <>
              <ClipboardIcon className="h-6 w-6" />
              <p style={{ margin: 0, fontSize: 14, color: 'var(--ink)' }}>No calls yet</p>
              <p style={{ margin: 0 }}>Analyze a demo call or drop in a recording above.</p>
            </>
          )}
        </div>
      ) : (
        <div>
          {cases.map((c) => {
            const running = c.status === 'queued' || c.status === 'in_progress';
            const failed = c.status === 'failed';
            const aborted = c.status === 'aborted';
            const meta = failed ? metaFor(c.cause_of_death) : null;
            const tone = running ? 'amber' : failed ? meta.tone : aborted ? 'amber' : 'green';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelect(c.id)}
                aria-current={c.id === selectedId ? 'true' : undefined}
                className={`ap-row t-${tone} ${c.id === selectedId ? `sel ${failed ? 'bad' : 'ok'}` : ''}`}
              >
                <span className={`ap-radio ${failed || aborted || running ? tone : 'ok'}`} />
                <span className="body">
                  <span className="top">
                    <span className="id">{c.id.slice(0, 8)}</span>
                    <span className="t">{whenShort(c.created_at)}</span>
                  </span>
                  <span>
                    <span className={`ap-tag ${running ? 'busy' : aborted ? 'grey' : failed ? meta.tone : 'green'}`}>
                      {running ? <><span className="ap-spin" />analyzing</> : aborted ? 'aborted' : failed ? meta.label : 'success'}
                    </span>
                    {c.failover && <span className="ap-badge" title="Deepgram failed, so this call used Whisper">via Whisper</span>}
                    {c.injected_fault && <span className="ap-badge" title="A failure was simulated on purpose">sim: {c.injected_fault}</span>}
                  </span>
                  {c.intent && <span className="ap-intent">{prettyIntent(c.intent)}{c.difficulty ? ` · ${c.difficulty.toLowerCase()}` : ''}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
