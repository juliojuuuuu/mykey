export interface RelinkTrack { id: string; fileName: string; sizeBytes: number }
export interface DiskFile { path: string; name: string; size: number }

const key = (n: string) => n.normalize("NFC").toLowerCase();

/**
 * Retrouve des fichiers déplacés : même nom (sans tenir compte de la casse), départagé par la taille.
 * Un nom présent plusieurs fois avec la même taille est « ambigu » : on ne devine pas.
 */
export function relinkPlan(missing: RelinkTrack[], files: DiskFile[]): { found: Record<string, string>; notFound: number; ambiguous: number } {
  const byName = new Map<string, DiskFile[]>();
  for (const f of files) byName.set(key(f.name), [...(byName.get(key(f.name)) ?? []), f]);
  const found: Record<string, string> = {};
  let notFound = 0, ambiguous = 0;
  for (const t of missing) {
    const same = byName.get(key(t.fileName)) ?? [];
    if (!same.length) { notFound++; continue; }
    const exact = same.filter((f) => f.size === t.sizeBytes);
    const pick = exact.length ? exact : same;
    if (pick.length === 1) found[t.id] = pick[0]!.path;
    else ambiguous++;
  }
  return { found, notFound, ambiguous };
}
