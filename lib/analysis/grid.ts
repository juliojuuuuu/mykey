import type { Analysis, Beatgrid } from "../models";

function rebuildDownbeats(g: Beatgrid, bpm: number, durationSec: number): number[] {
  const first = g.downbeats[0] ?? g.segments[0]?.startSec ?? 0;
  const step = (60 / bpm) * 4;
  const out: number[] = [];
  for (let t = first; t < durationSec; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/** Change le BPM (correction ×2 / ÷2 ou saisie). Les tempos variables sont mis à l'échelle. La grille devient « manuelle ». */
export function withBpm(a: Analysis, bpm: number, durationSec: number): Analysis {
  const ratio = bpm / a.bpm;
  const segments = a.beatgrid.segments.map((s, i) => ({ ...s, bpm: i === 0 ? bpm : Math.round(s.bpm * ratio * 10) / 10 }));
  const beatgrid: Beatgrid = { ...a.beatgrid, segments, manual: true };
  beatgrid.downbeats = rebuildDownbeats(beatgrid, bpm, durationSec);
  return { ...a, bpm, beatgrid, bpmAlternatives: [bpm * 2, bpm / 2].map((x) => Math.round(x * 10) / 10) };
}

/** Décale toute la grille (secondes, positif = plus tard). */
export function shiftGrid(a: Analysis, deltaSec: number): Analysis {
  const r = (x: number) => Math.round(Math.max(0, x + deltaSec) * 1000) / 1000;
  return {
    ...a,
    beatgrid: { segments: a.beatgrid.segments.map((s) => ({ ...s, startSec: r(s.startSec) })), downbeats: a.beatgrid.downbeats.map(r), manual: true },
  };
}
