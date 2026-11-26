import type { Analysis, Cue, SectionType, Track } from "../models";

export const SECTION_COLORS: Record<SectionType, { r: number; g: number; b: number }> = {
  intro: { r: 40, g: 120, b: 255 },
  build: { r: 255, g: 220, b: 0 },
  drop: { r: 255, g: 40, b: 40 },
  breakdown: { r: 40, g: 200, b: 80 },
  outro: { r: 160, g: 60, b: 220 },
};

export interface CueOptions { memoryEveryBeats: 16 | 32; loopBeats: 8 | 16 }
export const DEFAULT_CUE_OPTIONS: CueOptions = { memoryEveryBeats: 16, loopBeats: 8 };

/** Durée d'un temps (s) à une position donnée, selon les segments de tempo. */
export function beatDurationAt(a: Analysis, sec: number): number {
  const segs = a.beatgrid.segments;
  let seg = segs[0]!;
  for (const s of segs) if (s.startSec <= sec) seg = s;
  return 60 / seg.bpm;
}

/** Positions (s) de tous les temps de la grille, jusqu'à la durée donnée. */
export function beatPositions(a: Analysis, durationSec: number): number[] {
  const out: number[] = [];
  const segs = a.beatgrid.segments;
  segs.forEach((s, i) => {
    const end = segs[i + 1]?.startSec ?? durationSec;
    const d = 60 / s.bpm;
    for (let t = s.startSec; t < end - 1e-6; t += d) out.push(t);
  });
  return out;
}

let counter = 0;
const newId = () => `cue-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export function generateCues(track: Track, opts: CueOptions = DEFAULT_CUE_OPTIONS): Cue[] {
  const a = track.analysis;
  if (!a) return [];
  const cues: Cue[] = [];
  // Hot cues : une par section (max 8), en priorisant intro/drop/breakdown/build/outro.
  const order: SectionType[] = ["intro", "drop", "breakdown", "build", "outro"];
  const picked = [...a.sections]
    .sort((x, y) => order.indexOf(x.type) - order.indexOf(y.type) || x.startSec - y.startSec)
    .slice(0, 8)
    .sort((x, y) => x.startSec - y.startSec);
  picked.forEach((s, i) => {
    cues.push({ id: newId(), kind: "hot", name: s.type, startSec: s.startSec, slot: i, color: SECTION_COLORS[s.type], sectionType: s.type, origin: "auto" });
  });
  // Memory cues
  const beats = beatPositions(a, track.durationSec);
  for (let i = 0; i < beats.length; i += opts.memoryEveryBeats) {
    cues.push({ id: newId(), kind: "memory", name: `${i}`, startSec: beats[i]!, slot: -1, origin: "auto" });
  }
  // Boucles intro / outro
  const intro = a.sections.find((s) => s.type === "intro");
  const outro = [...a.sections].reverse().find((s) => s.type === "outro");
  for (const [sec, label] of [[intro, "Loop intro"], [outro, "Loop outro"]] as const) {
    if (!sec) continue;
    const start = sec.startSec;
    cues.push({ id: newId(), kind: "loop", name: label, startSec: start, endSec: start + opts.loopBeats * beatDurationAt(a, start), slot: -1, sectionType: sec.type, color: SECTION_COLORS[sec.type], origin: "auto" });
  }
  return cues;
}

/**
 * Fusion non destructive : les cues "manual" et "imported" existants sont toujours conservés.
 * Les cues "auto" existants sont remplacés par les nouveaux. Un cue entrant qui tombe à <50 ms
 * d'un cue protégé du même type est ignoré (pas de doublon), et un hot cue entrant dont le slot
 * est pris par un cue protégé est déplacé sur le prochain slot libre (ou ignoré s'il n'y en a plus).
 */
export function mergeCues(existing: Cue[], incoming: Cue[]): Cue[] {
  const kept = existing.filter((c) => c.origin !== "auto");
  const usedHot = new Set(kept.filter((c) => c.kind === "hot").map((c) => c.slot));
  const out = [...kept];
  for (const c of incoming) {
    if (kept.some((k) => k.kind === c.kind && Math.abs(k.startSec - c.startSec) < 0.05)) continue;
    if (c.kind === "hot") {
      let slot = c.slot;
      while (usedHot.has(slot) && slot < 8) slot++;
      if (slot >= 8) continue;
      usedHot.add(slot);
      out.push({ ...c, slot });
    } else out.push(c);
  }
  return out.sort((a, b) => a.startSec - b.startSec);
}
