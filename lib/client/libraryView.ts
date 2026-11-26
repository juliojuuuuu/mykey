import type { Track } from "@/lib/models";

/** Filtres de l'arbre de la Bibliothèque. */
export type LibView = "all" | "review" | "noanalysis";

/** Vrai si le morceau appartient à la vue. */
export const inView = (t: Track, v: LibView): boolean =>
  v === "all" || (v === "review" ? !!t.analysis?.needsReview : !t.analysis);

/** Compteurs affichés dans l'arbre. */
export function viewCounts(tracks: Track[]): Record<LibView, number> {
  const c: Record<LibView, number> = { all: tracks.length, review: 0, noanalysis: 0 };
  for (const t of tracks) { if (!t.analysis) c.noanalysis++; else if (t.analysis.needsReview) c.review++; }
  return c;
}

/** Énergie 1..10 : 10 barres, les `n` premières allumées (valeur bornée et arrondie). */
export function energyBars(e: number | undefined): boolean[] {
  const n = Math.min(10, Math.max(0, Math.round(e ?? 0)));
  return Array.from({ length: 10 }, (_, i) => i < n);
}

/** Couleur d'une barre de forme d'onde selon l'amplitude (0..1) : rose fort, violet moyen, cyan faible. */
export const waveColor = (v: number): string => (v > 0.8 ? "#ff2bd6" : v > 0.55 ? "#8a5cff" : "#22e6ff");

/** Part écoulée (0..1) d'un morceau. */
export const playedRatio = (time: number, duration: number): number => (duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0);
