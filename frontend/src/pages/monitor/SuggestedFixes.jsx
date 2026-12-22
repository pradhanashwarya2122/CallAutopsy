import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { errText } from './errText';

export function SuggestedFixes() {
  const [suggestions, setSuggestions] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [filter, setFilter] = useState(null);
  const [dismissed, setDismissed] = useState(new Set());
  const [threshold, setThreshold] = useState(3);
  const [note, setNote] = useState('');
  const [recent, setRecent] = useState([]);

  const refresh = async () => {
    try { const r = await api.healing(); setSuggestions(r.suggestions); setRecent(r.recent ?? []); if (r.threshold) setThreshold(r.threshold); setNote((n) => (n.startsWith('Could not') ? '' : n)); }
    catch (e) { setSuggestions([]); setNote(errText(e, 'Could not load suggestions.')); }
  };
  useEffect(() => { refresh(); }, []);

  const generate = async () => {
    setGenerating(true);
    setNote('');
    try {
      const r = await api.generateHealing();
      await refresh();
      setNote(r.created?.length ? `Added ${r.created.length} suggestion${r.created.length === 1 ? '' : 's'}.` : `Nothing to suggest yet: no failure type has happened ${r.threshold ?? threshold} or more times in the last 24 hours in your calls.`);
    } catch (e) { setNote(errText(e, 'Could not generate suggestions. Check your connection and try again.')); }
    finally { setGenerating(false); }
  };

  const faults = suggestions ? Array.from(new Set(suggestions.map((s) => s.fault_type))) : [];
  const visible = suggestions?.filter((s) => (!filter || s.fault_type === filter) && !dismissed.has(s.id)) ?? [];

  return (
    <div>
      <p className="pc-sub" style={{ marginBottom: 18 }}>
        When one failure type recurs in your calls (3 or more in 24 hours), an LLM looks at the pattern and proposes a concrete config change.
      </p>

      <div className="pc-panel pc-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button onClick={generate} disabled={generating} className="pc-btn">
            {generating ? 'Reasoning…' : 'Generate suggestions now'}
          </button>
          <span className="pc-sub">Looks at your failed calls from the last 24 hours, per failure type.</span>
        </div>
        {note && <p className="pc-sub" style={{ marginTop: 10 }}>{note}</p>}
      </div>

      <div className="pc-panel pc-section">
        <p className="pc-h">Failures in the last 24 hours</p>
        {recent.length === 0 ? <p className="pc-sub">None of your calls failed in the last 24 hours, so there is nothing to suggest a fix for.</p> : (
          <table className="pc-table">
            <thead><tr><th>Cause</th><th>Failed calls</th><th style={{ width: '40%' }}>Towards {threshold} (the trigger)</th></tr></thead>
            <tbody>
              {recent.map((x) => (
                <tr key={x.fault_type}>
                  <td><span className="pc-tag red">{x.fault_type}</span></td>
                  <td className="mono">{x.n}</td>
                  <td>{x.n >= threshold ? <span className="pc-tag green">ready for a suggestion</span> : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono" style={{ width: 40 }}>{x.n}/{threshold}</span>
                      <div className="pc-bar" style={{ flex: 1 }}><i style={{ width: `${(x.n / threshold) * 100}%` }} /></div>
                    </div>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {suggestions && suggestions.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <span className="pc-h" style={{ margin: 0 }}>Filter</span>
          <button onClick={() => setFilter(null)} className={`pc-chip ${!filter ? 'on' : ''}`}>
            all ({suggestions.length})
          </button>
          {faults.map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`pc-chip ${filter === f ? 'on' : ''}`}>
              {f} ({suggestions.filter((s) => s.fault_type === f).length})
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'grid', gap: 12 }}>
        {!suggestions ? (
          <p className="pc-sub">Loading…</p>
        ) : visible.length === 0 ? (
          <div className="pc-panel">
            <p className="pc-sub">
              {suggestions.length === 0
                ? `No suggestions yet. Run a few calls with "Simulate a failure" in the Simulator (${threshold}+ of the same type), then generate.`
                : 'All suggestions dismissed.'}
            </p>
          </div>
        ) : (
          visible.map((s) => (
            <div key={s.id} className="pc-panel">
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="pc-tag red">{s.fault_type}</span>
                  <span className="pc-sub">{s.occurrence_count} recent occurrences</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--mute)' }}>{new Date(s.generated_at).toISOString()}</span>
                  <button onClick={() => setDismissed((d) => new Set([...d, s.id]))} className="pc-btn ghost small">Dismiss</button>
                </div>
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{s.suggestion_text}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
