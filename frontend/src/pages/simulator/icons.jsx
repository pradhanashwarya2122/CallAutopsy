
const Svg = ({ children, size = 16, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const ArrowRight = (p) => <Svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
export const ChevL = (p) => <Svg {...p}><path d="M15 6l-6 6 6 6" /></Svg>;
export const ChevR = (p) => <Svg {...p}><path d="M9 6l6 6-6 6" /></Svg>;
export const ChevDown = (p) => <Svg {...p}><path d="M6 9l6 6 6-6" /></Svg>;
export const UploadIcon = (p) => <Svg {...p}><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></Svg>;
export const WarnTri = (p) => <Svg {...p} strokeWidth="1.6"><path d="M12 3.5l9.5 16.5h-19L12 3.5z" /><path d="M12 10v4.5M12 17.4v.1" /></Svg>;
export const Tick = (p) => <Svg {...p} strokeWidth="2.4"><path d="M4 12.5l5 5L20 6.5" /></Svg>;

export const XCircle = (p) => (
  <svg width={p.size || 16} height={p.size || 16} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const PlaySolid = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
);

export const StopSolid = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1.5" /></svg>
);
