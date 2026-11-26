/** Icônes tracées (même jeu que la maquette). Les chemins ci-dessous sont des constantes du code, jamais des saisies. */
const ICONS = {
  import: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"/>',
  library: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  lists: '<path d="M4 6h10M4 12h7M4 18h5"/><path d="M17 9l1.2 2.8L21 13l-2.8 1.2L17 17l-1.2-2.8L13 13l2.8-1.2z"/>',
  set: '<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="14" r="2" fill="currentColor"/><circle cx="12" cy="8" r="2" fill="currentColor"/><circle cx="19" cy="15" r="2" fill="currentColor"/>',
  export: '<rect x="8" y="3" width="8" height="11" rx="1.5"/><path d="M10 7h4M12 14v3m-5 4h10v-4H7z"/>',
  guide: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/>',
  prev: '<path d="M6 5v14M19 5.5v13L9 12z"/>',
  next: '<path d="M18 5v14M5 5.5v13L15 12z"/>',
  shuffle: '<path d="M3 7h3.5c5 0 5 10 10.5 10H21M3 17h3.5c1.7 0 2.9-.9 3.9-2.2M21 7h-4c-1.3 0-2.3.5-3.2 1.3M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  repeat: '<path d="M4 11V9a3 3 0 013-3h13m0 0l-3-3m3 3l-3 3M20 13v2a3 3 0 01-3 3H4m0 0l3 3m-3-3l3-3"/>',
  volume: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9a4.5 4.5 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  queue: '<path d="M4 6h13M4 11h13M4 16h7M16 14v6l5-3z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>',
  admin: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  logout: '<path d="M9 4H5v16h4M15 8l4 4-4 4M19 12H9"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, w = 1.8 }: { name: IconName; size?: number; w?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
  );
}
