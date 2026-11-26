import type { CamelotKey } from "../models";

const MINOR: Record<string, number> = { "Ab": 1, "G#": 1, "Eb": 2, "D#": 2, "Bb": 3, "A#": 3, "F": 4, "C": 5, "G": 6, "D": 7, "A": 8, "E": 9, "B": 10, "F#": 11, "Gb": 11, "C#": 12, "Db": 12 };
const MAJOR: Record<string, number> = { "B": 1, "F#": 2, "Gb": 2, "Db": 3, "C#": 3, "Ab": 4, "G#": 4, "Eb": 5, "D#": 5, "Bb": 6, "A#": 6, "F": 7, "C": 8, "G": 9, "D": 10, "A": 11, "E": 12 };
const MINOR_NAMES = ["", "G# minor", "D# minor", "A# minor", "F minor", "C minor", "G minor", "D minor", "A minor", "E minor", "B minor", "F# minor", "C# minor"];
const MAJOR_NAMES = ["", "B major", "F# major", "C# major", "G# major", "D# major", "A# major", "F major", "C major", "G major", "D major", "A major", "E major"];

/** "A minor" / "Am" / "F#m" / "C major" / "Db" → "8A". Retourne null si illisible. */
export function toCamelot(name: string): CamelotKey | null {
  const s = name.trim();
  const direct = /^(1[0-2]|[1-9])([AB])$/i.exec(s);
  if (direct) return `${direct[1]}${direct[2]!.toUpperCase()}` as CamelotKey;
  const m = /^([A-Ga-g][#b♯♭]?)\s*(minor|min|m|major|maj|M)?$/.exec(s);
  if (!m) return null;
  const note = m[1]![0]!.toUpperCase() + m[1]!.slice(1).replace("♯", "#").replace("♭", "b");
  const q = m[2] ?? "major";
  const minor = q === "minor" || q === "min" || q === "m";
  const n = (minor ? MINOR : MAJOR)[note];
  return n ? (`${n}${minor ? "A" : "B"}` as CamelotKey) : null;
}

export function fromCamelot(k: CamelotKey): string {
  const n = parseInt(k, 10);
  return k.endsWith("A") ? MINOR_NAMES[n]! : MAJOR_NAMES[n]!;
}

export function parseCamelot(k: CamelotKey): { n: number; mode: "A" | "B" } {
  return { n: parseInt(k, 10), mode: k.endsWith("A") ? "A" : "B" };
}

const wrap = (n: number) => ((n - 1 + 12) % 12) + 1;

export interface HarmonyOptions { sameKey: boolean; plusMinusOne: boolean; aToBSwitch: boolean; energyBoostPlus2: boolean }
export const DEFAULT_HARMONY: HarmonyOptions = { sameKey: true, plusMinusOne: true, aToBSwitch: true, energyBoostPlus2: false };

export type HarmonyRelation = "same" | "adjacent" | "switch" | "boost" | "clash";

export function relation(a: CamelotKey, b: CamelotKey, o: HarmonyOptions = DEFAULT_HARMONY): HarmonyRelation {
  const A = parseCamelot(a), B = parseCamelot(b);
  const d = (B.n - A.n + 12) % 12;
  if (A.mode === B.mode) {
    if (d === 0 && o.sameKey) return "same";
    if ((d === 1 || d === 11) && o.plusMinusOne) return "adjacent";
    if (d === 2 && o.energyBoostPlus2) return "boost";
    return "clash";
  }
  return d === 0 && o.aToBSwitch ? "switch" : "clash";
}

export function isCompatible(a: CamelotKey, b: CamelotKey, o?: HarmonyOptions): boolean {
  return relation(a, b, o) !== "clash";
}

export function compatibleKeys(k: CamelotKey, o: HarmonyOptions = DEFAULT_HARMONY): CamelotKey[] {
  const all: CamelotKey[] = [];
  for (let n = 1; n <= 12; n++) for (const m of ["A", "B"]) all.push(`${n}${m}` as CamelotKey);
  return all.filter((x) => isCompatible(k, x, o));
}

/** Couleur standard de la roue Camelot (HSL → hex). */
export function camelotColor(k: CamelotKey): string {
  const { n, mode } = parseCamelot(k);
  const hue = [170, 140, 110, 80, 50, 25, 0, 330, 300, 270, 230, 200][n - 1]!;
  return `hsl(${hue} ${mode === "A" ? 60 : 75}% ${mode === "A" ? 50 : 62}%)`;
}

export { wrap as wrapCamelotNumber };
