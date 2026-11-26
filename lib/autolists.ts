import type { CamelotKey, Track } from "./models";
import { compatibleKeys, parseCamelot } from "./camelot";

export type AutoGroup = "Artiste" | "Playlist" | "Genre" | "Tempo" | "Tonalité" | "Énergie" | "Dossier" | "Parcours" | "À corriger";

export interface ProposedList {
  id: string;
  group: AutoGroup;
  title: string;
  description: string;
  trackIds: string[];
}

export const MIN_TRACKS = 3;
export const RAMP_SIZE = 20;
const BPM_WIDTH = 5;

/** Ordre d'affichage des groupes. */
export const GROUP_ORDER: AutoGroup[] = ["Parcours", "Artiste", "Playlist", "Genre", "Tempo", "Tonalité", "Énergie", "Dossier", "À corriger"];

const keyRank = (k?: CamelotKey) => { if (!k) return 99; const p = parseCamelot(k); return p.n * 2 + (p.mode === "B" ? 1 : 0); };
const bpmOf = (t: Track) => t.analysis?.bpm ?? 0;

/** BPM croissant, puis tonalité (1A, 1B, 2A…), puis titre. */
function byBpmKey(a: Track, b: Track): number {
  return bpmOf(a) - bpmOf(b) || keyRank(a.analysis?.key) - keyRank(b.analysis?.key) || a.title.localeCompare(b.title);
}

/** Dernier dossier du chemin (accepte \ et /). */
export function folderOf(filePath: string): string {
  const parts = filePath.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2]! : "";
}

const energyLevel = (e: number) => (e <= 3 ? "Douce" : e <= 6 ? "Moyenne" : "Forte");
const energyHint = { Douce: "énergie 1 à 3", Moyenne: "énergie 4 à 6", Forte: "énergie 7 à 10" } as const;

/** Montée en énergie : les morceaux du même tempo et de tonalités compatibles, du plus calme au plus fort. */
function rampList(analysed: Track[]): ProposedList | null {
  const buckets = new Map<number, Map<CamelotKey, Track[]>>();
  for (const t of analysed) {
    const b = Math.floor(t.analysis!.bpm / BPM_WIDTH);
    let m = buckets.get(b);
    if (!m) buckets.set(b, (m = new Map()));
    const l = m.get(t.analysis!.key);
    if (l) l.push(t); else m.set(t.analysis!.key, [t]);
  }
  let best: Track[] = [], bestBucket = 0;
  for (const [b, m] of buckets) {
    for (const k of m.keys()) {
      const pool = compatibleKeys(k).flatMap((c) => m.get(c) ?? []);
      if (pool.length > best.length) { best = pool; bestBucket = b; }
    }
  }
  if (best.length < MIN_TRACKS) return null;
  const sorted = [...best].sort((a, b) => a.analysis!.energy - b.analysis!.energy || byBpmKey(a, b));
  // Si trop de morceaux, on en prend 20 répartis sur toute la montée.
  const picked = sorted.length <= RAMP_SIZE ? sorted : Array.from({ length: RAMP_SIZE }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / (RAMP_SIZE - 1))]!);
  return {
    id: "ramp", group: "Parcours", title: "Montée en énergie",
    description: `Du plus calme au plus fort, tempo ${bestBucket * BPM_WIDTH}-${(bestBucket + 1) * BPM_WIDTH} BPM, tonalités qui s'enchaînent bien`,
    trackIds: picked.map((t) => t.id),
  };
}

/** Propose des listes à partir de la bibliothèque. Une seule passe, pas d'effet de bord. */
export function proposeLists(tracks: Track[]): ProposedList[] {
  const artists = new Map<string, { name: string; ts: Track[] }>();
  const genres = new Map<string, { name: string; ts: Track[] }>();
  const playlists = new Map<string, { name: string; ts: Track[] }>();
  const bpms = new Map<number, Track[]>();
  const keys = new Map<CamelotKey, Track[]>();
  const energies = new Map<string, Track[]>();
  const folders = new Map<string, Track[]>();
  const review: Track[] = [], noAnalysis: Track[] = [], analysed: Track[] = [];

  const push = <K,>(m: Map<K, Track[]>, k: K, t: Track) => { const l = m.get(k); if (l) l.push(t); else m.set(k, [t]); };
  const pushNamed = (m: Map<string, { name: string; ts: Track[] }>, raw: string, t: Track) => {
    const name = raw.trim();
    if (!name) return;
    const k = name.toLowerCase();
    const e = m.get(k);
    if (e) e.ts.push(t); else m.set(k, { name, ts: [t] });
  };

  for (const t of tracks) {
    pushNamed(artists, t.artist ?? "", t);
    pushNamed(genres, t.genre ?? "", t);
    pushNamed(playlists, t.place?.playlist ?? "", t); // playlist lue dans les dossiers (voir lib/structure.ts)
    const f = folderOf(t.filePath ?? "");
    if (f) push(folders, f, t);
    const a = t.analysis;
    if (!a) { noAnalysis.push(t); continue; }
    analysed.push(t);
    if (a.needsReview) review.push(t);
    push(bpms, Math.floor(a.bpm / BPM_WIDTH), t);
    push(keys, a.key, t);
    push(energies, energyLevel(a.energy), t);
  }

  const out: ProposedList[] = [];
  const add = (id: string, group: AutoGroup, title: string, description: string, ts: Track[]) => {
    if (ts.length < MIN_TRACKS) return;
    out.push({ id, group, title, description, trackIds: [...ts].sort(byBpmKey).map((t) => t.id) });
  };

  const ramp = rampList(analysed);
  if (ramp) out.push(ramp);
  for (const [k, { name, ts }] of artists) add(`artist:${k}`, "Artiste", name, "Tous les morceaux de cet artiste", ts);
  for (const [k, { name, ts }] of playlists) add(`playlist:${k}`, "Playlist", name, "Une playlist de ton dossier de musique", ts);
  for (const [k, { name, ts }] of genres) add(`genre:${k}`, "Genre", name, "Même style de musique", ts);
  for (const [b, ts] of [...bpms].sort((x, y) => x[0] - y[0])) add(`bpm:${b}`, "Tempo", `${b * BPM_WIDTH}-${(b + 1) * BPM_WIDTH} BPM`, "Même vitesse, faciles à enchaîner", ts);
  for (const [k, ts] of [...keys].sort((x, y) => keyRank(x[0]) - keyRank(y[0]))) add(`key:${k}`, "Tonalité", k, "Même tonalité : ils sonnent bien ensemble", ts);
  for (const lvl of ["Douce", "Moyenne", "Forte"] as const) add(`energy:${lvl}`, "Énergie", `Énergie ${lvl.toLowerCase()}`, `Morceaux d'énergie ${energyHint[lvl]} sur 10`, energies.get(lvl) ?? []);
  for (const [f, ts] of folders) add(`folder:${f}`, "Dossier", f, "Rangés dans le même dossier sur ton disque", ts);
  add("review", "À corriger", "À vérifier", "L'analyse n'est pas sûre : tempo ou tonalité à contrôler", review);
  add("noanalysis", "À corriger", "Sans analyse", "Pas encore analysés : lance l'analyse dans Import", noAnalysis);
  return out;
}
