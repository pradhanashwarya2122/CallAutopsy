export const fmtPct = (v) => (v == null ? '—' : `${(v * 100).toFixed(0)}%`);
export const usd6 = (v) => `$${Number(v ?? 0).toFixed(6)}`;
