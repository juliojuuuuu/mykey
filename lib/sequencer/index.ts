import type { Badge, DjSet, EnergyCurve, SequencerRules, Track, Transition, TransitionType } from "../models";
import { relation, type HarmonyRelation } from "../camelot";

export const DEFAULT_RULES: SequencerRules = {
  harmony: { sameKey: true, plusMinusOne: true, aToBSwitch: true, energyBoostPlus2: false },
  maxBpmDeltaPct: 6,
  energyCurve: { kind: "wave" },
  weights: { harmony: 3, bpm: 2, energy: 1.5, structure: 0.5 },
};

const REL_COST: Record<HarmonyRelation, number> = { same: 0, adjacent: 0.1, switch: 0.2, boost: 0.4, clash: 1 };

const bpmOf = (t: Track) => t.analysis?.bpm ?? 0;
const keyOf = (t: Track) => t.analysis?.key;
const energyOf = (t: Track) => t.analysis?.energy ?? 5;

export function bpmDeltaPct(a: number, b: number): number {
  return a && b ? (Math.abs(b - a) / a) * 100 : 100;
}

/** Valeur de la courbe d'énergie cible (1..10) à la position t dans [0,1]. */
export function curveAt(curve: EnergyCurve, t: number): number {
  switch (curve.kind) {
    case "ramp": return 3 + 6 * t;
    case "plateau": return 7;
    case "wave": return t < 0.7 ? 3 + (6 * t) / 0.7 : 9 - (5 * (t - 0.7)) / 0.3;
    case "custom": {
      const p = [...curve.points].sort((x, y) => x.t - y.t);
      if (!p.length) return 5;
      if (t <= p[0]!.t) return p[0]!.e;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1]!, b = p[i]!;
        if (t <= b.t) return a.e + ((b.e - a.e) * (t - a.t)) / Math.max(1e-9, b.t - a.t);
      }
      return p[p.length - 1]!.e;
    }
  }
}

export interface EdgeCost { harmony: number; bpm: number; energy: number; structure: number; total: number }

export function edgeCost(a: Track, b: Track, r: SequencerRules): EdgeCost {
  const ka = keyOf(a), kb = keyOf(b);
  const harmony = ka && kb ? REL_COST[relation(ka, kb, r.harmony)] : 1;
  const d = bpmDeltaPct(bpmOf(a), bpmOf(b));
  const bpm = d <= r.maxBpmDeltaPct ? d / r.maxBpmDeltaPct : 1 + (d - r.maxBpmDeltaPct);
  const energy = Math.abs(energyOf(b) - energyOf(a)) / 9;
  const hasOutro = a.analysis?.sections.some((s) => s.type === "outro");
  const hasIntro = b.analysis?.sections.some((s) => s.type === "intro");
  const structure = (hasOutro ? 0 : 0.5) + (hasIntro ? 0 : 0.5);
  const w = r.weights;
  return { harmony, bpm, energy, structure, total: w.harmony * harmony + w.bpm * bpm + w.energy * energy + w.structure * structure };
}

function positionCost(t: Track, idx: number, n: number, r: SequencerRules): number {
  const target = curveAt(r.energyCurve, n <= 1 ? 0 : idx / (n - 1));
  return (r.weights.energy * Math.abs(energyOf(t) - target)) / 9;
}

export function pathCost(order: Track[], r: SequencerRules): number {
  let c = 0;
  for (let i = 0; i < order.length; i++) {
    c += positionCost(order[i]!, i, order.length, r);
    if (i > 0) c += edgeCost(order[i - 1]!, order[i]!, r).total;
  }
  return c;
}

/**
 * Glouton (plus proche voisin pondéré par la courbe d'énergie) puis amélioration 2-opt.
 * L'amélioration a un budget de temps (1,5 s par défaut) : sur 250 morceaux elle prenait plus de 10 s, sur 400 plus d'une minute,
 * et l'écran restait figé. Passé le budget, on garde le meilleur ordre trouvé jusque-là.
 */
export function sequence(tracks: Track[], rules: SequencerRules = DEFAULT_RULES, opts: { budgetMs?: number } = {}): Track[] {
  const pool = tracks.filter((t) => t.analysis);
  if (pool.length <= 2) return [...pool];
  const opener = pool.find((t) => t.id === rules.pinnedOpenerId);
  const closer = pool.find((t) => t.id === rules.pinnedCloserId && t.id !== opener?.id);
  const middle = pool.filter((t) => t !== opener && t !== closer);
  const n = pool.length;

  const order: Track[] = [];
  if (opener) order.push(opener);
  const remaining = [...middle];
  if (!opener) {
    const target0 = curveAt(rules.energyCurve, 0);
    remaining.sort((a, b) => Math.abs(energyOf(a) - target0) - Math.abs(energyOf(b) - target0));
    order.push(remaining.shift()!);
  }
  while (remaining.length) {
    const prev = order[order.length - 1]!;
    let best = 0, bestC = Infinity;
    remaining.forEach((t, i) => {
      const c = edgeCost(prev, t, rules).total + positionCost(t, order.length, n, rules);
      if (c < bestC) { bestC = c; best = i; }
    });
    order.push(remaining.splice(best, 1)[0]!);
  }
  if (closer) order.push(closer);

  // 2-opt (extrémités épinglées fixes)
  const lo = opener ? 1 : 0;
  const hi = closer ? order.length - 2 : order.length - 1;
  const deadline = performance.now() + (opts.budgetMs ?? 1500);
  let improved = true, guard = 0, best = pathCost(order, rules);
  search: while (improved && guard++ < 50) {
    improved = false;
    for (let i = lo; i < hi; i++) {
      for (let j = i + 1; j <= hi; j++) {
        if (performance.now() > deadline) break search;
        const cand = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        const c = pathCost(cand, rules);
        if (c + 1e-9 < best) {
          order.splice(0, order.length, ...cand);
          best = c;
          improved = true;
        }
      }
    }
  }

  // Durée cible : on coupe la fin (en gardant le morceau de clôture épinglé).
  if (rules.targetDurationSec) {
    let acc = 0;
    const out: Track[] = [];
    for (const t of order) {
      if (acc >= rules.targetDurationSec && t !== closer) continue;
      out.push(t);
      acc += t.durationSec;
    }
    return out;
  }
  return order;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export function buildTransition(a: Track, b: Track, rules: SequencerRules, library: Track[] = []): Transition {
  const cost = edgeCost(a, b, rules);
  const ka = keyOf(a), kb = keyOf(b);
  const rel: HarmonyRelation = ka && kb ? relation(ka, kb, rules.harmony) : "clash";
  const d = bpmDeltaPct(bpmOf(a), bpmOf(b));
  const eJump = Math.abs(energyOf(b) - energyOf(a));
  const harmonyOk = rel !== "clash";
  const bpmOk = d <= rules.maxBpmDeltaPct;

  let badge: Badge = "green";
  if (!harmonyOk || !bpmOk) badge = "red";
  else if (rel === "boost" || d > rules.maxBpmDeltaPct * 0.6 || eJump >= 4) badge = "orange";

  const reason =
    `${ka ?? "?"} → ${kb ?? "?"} ${harmonyOk ? "✓" : "✗"} | ${fmt(bpmOf(a))} → ${fmt(bpmOf(b))} BPM ${bpmOk ? "✓" : "✗"}` +
    (eJump >= 4 ? ` | énergie ${energyOf(a)}→${energyOf(b)} !` : "");

  let suggestedType: TransitionType;
  if (badge === "red") suggestedType = bpmOk ? "echo-out" : "cut";
  else if ((rel === "same" || rel === "adjacent") && d <= 2) suggestedType = "long-mix";
  else suggestedType = "bass-swap";

  const beatsOverlap = suggestedType === "long-mix" ? 32 : suggestedType === "bass-swap" ? 16 : suggestedType === "echo-out" ? 8 : 0;
  const beatSec = 60 / (bpmOf(a) || 120);
  const outro = a.analysis?.sections.find((s) => s.type === "outro");
  const aOutSec = Math.max(0, outro ? outro.startSec : a.durationSec - beatsOverlap * beatSec - 16 * beatSec);
  const bFirst = b.analysis?.beatgrid.downbeats[0] ?? b.analysis?.beatgrid.segments[0]?.startSec ?? 0;
  const bIntro = b.analysis?.sections.find((s) => s.type === "intro");

  const transition: Transition = {
    fromId: a.id,
    toId: b.id,
    badge,
    reason,
    cost,
    mixPoint: { aOutSec, bInSec: bIntro?.startSec ?? bFirst, beatsOverlap },
    suggestedType,
    mashupCompatible: harmonyOk && d <= 3,
  };
  if (badge === "red" && library.length) transition.bridgeTrackIds = findBridges(a, b, rules, library);
  return transition;
}

/** Morceaux de la bibliothèque (hors a et b) compatibles avec a ET b, triés par coût total. */
export function findBridges(a: Track, b: Track, rules: SequencerRules, library: Track[], max = 3): string[] {
  return library
    .filter((c) => c.analysis && c.id !== a.id && c.id !== b.id)
    .map((c) => ({ c, ca: edgeCost(a, c, rules), cb: edgeCost(c, b, rules) }))
    .filter(({ ca, cb }) => ca.harmony < 1 && cb.harmony < 1 && ca.bpm <= 1 && cb.bpm <= 1)
    .sort((x, y) => x.ca.total + x.cb.total - (y.ca.total + y.cb.total))
    .slice(0, max)
    .map(({ c }) => c.id);
}

export function buildTransitions(order: Track[], rules: SequencerRules, library: Track[] = []): Transition[] {
  const out: Transition[] = [];
  for (let i = 1; i < order.length; i++) out.push(buildTransition(order[i - 1]!, order[i]!, rules, library));
  return out;
}

/** Recalcule les transitions après un réordonnancement manuel. */
export function rebuildSet(set: DjSet, byId: Map<string, Track>, library: Track[]): DjSet {
  const order = set.trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t);
  return { ...set, transitions: buildTransitions(order, set.rules, library) };
}
