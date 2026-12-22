import { useSearchParams } from 'react-router-dom';

// Page tabs. The open tab lives in the address (?tab=...), so a link can point straight at it.
export default function Tabs({ tabs }) {
  const [sp, setSp] = useSearchParams();
  const active = sp.get('tab');
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  const setActive = (id) => {
    const next = new URLSearchParams(sp);
    next.set('tab', id);
    setSp(next, { replace: true });
  };
  return (
    <div>
      <div className="pc-tabs">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setActive(t.id)} className={t.id === current.id ? 'on' : ''}>
            {t.label}
          </button>
        ))}
      </div>
      <current.render />
    </div>
  );
}
