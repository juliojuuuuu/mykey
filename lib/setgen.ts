import type { SequencerRules, Track } from "./models";
import { curveAt, DEFAULT_RULES, edgeCost } from "./sequencer";

export type SetShape = "montee" | "plateau" | "vague" | "pic-au-milieu" | "libre";

/** Libellés clairs pour l'interface. */
export const SHAPE_LABEL: Record<SetShape, string> = {
  montee: "Montée : on commence calme, on finit à fond",
  plateau: "Plateau : énergie haute et régulière toute la soirée",
  vague: "Vagues : l'énergie monte et redescend plusieurs fois",
  "pic-au-milieu": "Pic au milieu : montée, sommet vers la moitié, puis descente",
  libre: "Libre : pas de forme imposée, seulement des enchaînements fluides",
};

export interface GenOptions {
  durationMin: number;
  curve: SetShape;
  bpmMin?: number;
  bpmMax?: number;
  genres?: string[];
  excludedArtists?: string[];
  startFromId?: string;
  /** Tonalités Camelot autorisées (ex. ["8A","9A"]). */
  keyLock?: string[];
  avoidRecentIds?: string[];
  maxPerArtist?: number;
  rules?: SequencerRules;
  seed?: number;
}

export interface GenResult { trackIds: string[]; estimatedMin: number; notes: string[] }

const MAX_CANDIDATES = 600;

/** Énergie cible (1..10) à la position t ∈ [0,1], ou null si « libre ». */
export function shapeAt(shape: SetShape, t: number): number | null {
  switch (shape) {
    case "montee": return curveAt({ kind: "ramp" }, t);
    case "plateau": return curveAt({ kind: "plateau" }, t);
    case "vague": return 6 + 3 * Math.sin(t * Math.PI * 3);
    case "pic-au-milieu": return 3 + 6 * (1 - Math.abs(2 * t - 1));
    case "libre": return null;
  }
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSet(tracks: Track[], opts: GenOptions): GenResult {
  const rules = opts.rules ?? DEFAULT_RULES;
  const rand = rng(opts.seed ?? 1);
  const notes: string[] = [];
  const budget = Math.max(1, opts.durationMin) * 60;
  const maxPer = opts.maxPerArtist && opts.maxPerArtist > 0 ? opts.maxPerArtist : Infinity;
  const genres = opts.genres?.length ? new Set(opts.genres.map((g) => g.toLowerCase())) : null;
  const noArtists = new Set((opts.excludedArtists ?? []).map((a) => a.toLowerCase()));
  const keys = opts.keyLock?.length ? new Set(opts.keyLock) : null;
  const recent = new Set(opts.avoidRecentIds ?? []);

  // Pré-filtrage : tout ce qui est éliminé ici ne coûtera jamais un calcul d'enchaînement.
  const analysed = tracks.filter((t) => t.analysis);
  if (analysed.length < tracks.length) notes.push(`${tracks.length - analysed.length} morceau(x) sans analyse ignoré(s).`);
  const pool = analysed.filter((t) => {
    const a = t.analysis!;
    if (opts.bpmMin !== undefined && a.bpm < opts.bpmMin) return false;
    if (opts.bpmMax !== undefined && a.bpm > opts.bpmMax) return false;
    if (genres && !genres.has(t.genre.toLowerCase())) return false;
    if (noArtists.has(t.artist.toLowerCase())) return false;
    if (keys && !keys.has(a.key)) return false;
    if (recent.has(t.id)) return false;
    return t.durationSec > 0;
  });
  const start = opts.startFromId ? analysed.find((t) => t.id === opts.startFromId) : undefined;
  if (start && !pool.includes(start)) pool.push(start);

  if (!pool.length) {
    const bpm = opts.bpmMin !== undefined || opts.bpmMax !== undefined ? ` entre ${opts.bpmMin ?? "0"} et ${opts.bpmMax ?? "∞"} BPM` : "";
    notes.push(`Aucun morceau analysé ne correspond à tes choix${bpm}. Élargis les filtres.`);
    return { trackIds: [], estimatedMin: 0, notes };
  }

  const used = new Set<string>();
  const perArtist = new Map<string, number>();
  const order: Track[] = [];
  let acc = 0;
  const take = (t: Track) => {
    order.push(t); used.add(t.id); acc += t.durationSec;
    perArtist.set(t.artist, (perArtist.get(t.artist) ?? 0) + 1);
  };
  const ok = (t: Track) => !used.has(t.id) && (perArtist.get(t.artist) ?? 0) < maxPer && acc + t.durationSec <= budget * 1.05;

  while (acc < budget * 0.95) {
    const target = shapeAt(opts.curve, acc / budget);
    const e = (t: Track) => t.analysis!.energy;
    // Candidats : énergie proche de la cible (tolérance élargie si trop peu), plafonnés à 600 (échantillon tournant).
    let cands: Track[] = [];
    for (const tol of target === null ? [99] : [1.5, 3, 99]) {
      cands = [];
      let seen = 0;
      for (const t of pool) {
        if (!ok(t) || (target !== null && Math.abs(e(t) - target) > tol)) continue;
        seen++;
        if (cands.length < MAX_CANDIDATES) cands.push(t);
        else { const j = Math.floor(rand() * seen); if (j < MAX_CANDIDATES) cands[j] = t; }
      }
      if (cands.length >= 5) break;
    }
    if (!cands.length) break;

    let pick: Track;
    if (!order.length && start && ok(start)) pick = start;
    else {
      const prev = order[order.length - 1];
      let best = Infinity; pick = cands[0]!;
      for (const t of cands) {
        let c = (target === null ? 0 : (rules.weights.energy * Math.abs(e(t) - target)) / 9) + rand() * 0.4;
        if (prev) c += edgeCost(prev, t, rules).total;
        if (c < best) { best = c; pick = t; }
      }
    }
    take(pick);
  }

  const estimatedMin = Math.round(acc / 60);
  if (acc < budget * 0.95) {
    notes.push(`Set plus court que prévu : ${estimatedMin} min au lieu de ${Math.round(budget / 60)}. Pas assez de morceaux${
      opts.bpmMin !== undefined || opts.bpmMax !== undefined ? ` entre ${opts.bpmMin ?? 0} et ${opts.bpmMax ?? "∞"} BPM` : " compatibles"}${genres ? " dans ces genres" : ""}, ou trop d'artistes répétés.`);
  }
  if (opts.startFromId && !start) notes.push("Le morceau de départ demandé n'est pas analysé : il a été ignoré.");
  let hard = 0, offTarget = 0;
  for (let i = 0; i < order.length; i++) {
    if (i && (edgeCost(order[i - 1]!, order[i]!, rules).harmony >= 1 || edgeCost(order[i - 1]!, order[i]!, rules).bpm > 1)) hard++;
    const tg = shapeAt(opts.curve, order.length > 1 ? i / (order.length - 1) : 0);
    if (tg !== null && Math.abs(order[i]!.analysis!.energy - tg) > 3) offTarget++;
  }
  if (hard) notes.push(`${hard} enchaînement(s) difficile(s) (clés ou BPM éloignés) : à vérifier dans la liste.`);
  if (offTarget) notes.push(`${offTarget} morceau(x) s'écartent de la forme d'énergie voulue : la bibliothèque manque de morceaux à ce niveau d'énergie.`);
  return { trackIds: order.map((t) => t.id), estimatedMin, notes };
}
