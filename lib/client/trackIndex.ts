import { mergeReimport } from "../library";
import type { Track } from "../models";

/** Changements de la bibliothèque, regroupés puis appliqués d'un seul coup (un seul parcours du tableau). */
export type TrackOp =
  | { type: "upsert"; tracks: Track[] }
  | { type: "patch"; id: string; patch: Partial<Track>; manualField?: Track["manualFields"][number] }
  | { type: "remove"; id: string };

/** O(n + nombre d'opérations). Même ordre qu'avant : un morceau existant garde sa place, un nouveau va à la fin. */
export function applyTrackOps(cur: Track[], ops: TrackOp[]): Track[] {
  const m = new Map<string, Track>();
  for (const t of cur) m.set(t.id, t);
  for (const op of ops) {
    if (op.type === "upsert") {
      for (const t of op.tracks) { const old = m.get(t.id); m.set(t.id, old ? mergeReimport(old, t) : t); }
    } else if (op.type === "patch") {
      const t = m.get(op.id);
      if (t) m.set(op.id, { ...t, ...op.patch, manualFields: op.manualField && !t.manualFields.includes(op.manualField) ? [...t.manualFields, op.manualField] : t.manualFields });
    } else m.delete(op.id);
  }
  return [...m.values()];
}

/** Index des morceaux par durée (seconde entière) : un doublon a une durée à moins de 2 s, on ne compare que ces voisins. */
export type DurationIndex = Map<number, Track[]>;

export function buildDurationIndex(tracks: Track[]): DurationIndex {
  const idx: DurationIndex = new Map();
  for (const t of tracks) {
    if (!t.analysis?.audioFingerprint) continue;
    const k = Math.floor(t.durationSec);
    const b = idx.get(k);
    if (b) b.push(t); else idx.set(k, [t]);
  }
  return idx;
}

export function findDuplicateIn(idx: DurationIndex, t: Track, similar: (a: Track, b: Track) => boolean): Track | undefined {
  if (!t.analysis?.audioFingerprint) return undefined;
  const k = Math.floor(t.durationSec);
  for (let d = -2; d <= 2; d++) {
    for (const o of idx.get(k + d) ?? []) {
      if (o.id !== t.id && Math.abs(o.durationSec - t.durationSec) < 2 && similar(o, t)) return o;
    }
  }
  return undefined;
}
