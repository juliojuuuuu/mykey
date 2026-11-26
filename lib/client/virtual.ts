/** Fenêtre de lignes à rendre pour une longue liste à hauteur de ligne fixe (pur, testable). */
export interface WindowRange { start: number; end: number; padTop: number; padBottom: number }

export function windowRange(count: number, rowHeight: number, scrollTop: number, viewport: number, overscan = 8): WindowRange {
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0, padTop: 0, padBottom: 0 };
  const top = Math.max(0, scrollTop);
  const first = Math.min(count - 1, Math.floor(top / rowHeight));
  const last = Math.min(count, Math.ceil((top + Math.max(0, viewport)) / rowHeight)); // viewport 0 : au moins la ligne `first`
  const start = Math.max(0, first - overscan);
  const end = Math.min(count, Math.max(last, first + 1) + overscan);
  return { start, end, padTop: start * rowHeight, padBottom: (count - end) * rowHeight };
}
