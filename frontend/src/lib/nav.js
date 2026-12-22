// The one navigation, shared by every page. `key` is what a page passes as `active`; `icon` is drawn on phones.
export const NAV = [
  { key: 'Bot', label: 'My bot', to: '/bot', icon: 'M4 12h3l2-6 4 12 2-6h5' },
  { key: 'Simulator', label: 'Simulator', to: '/app', icon: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8' },
  { key: 'Compare', label: 'Compare', to: '/ab', icon: 'M12 4v16M6 8l-3 6h6zM18 8l-3 6h6zM5 8h14M8 20h8' },
  { key: 'Accuracy', label: 'Accuracy', to: '/analyze', icon: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 11.5v1' },
  { key: 'Monitor', label: 'Monitor', to: '/ops', icon: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4' },
  { key: 'Account', label: 'Account', to: '/account', icon: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21c0-4 4-6 8-6s8 2 8 6' },
];
