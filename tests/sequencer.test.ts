import { describe, expect, it } from "vitest";
import { buildTransition, curveAt, DEFAULT_RULES, findBridges, pathCost, sequence } from "../lib/sequencer";
import { mkTrack } from "./helpers";

const lib = [
  mkTrack("a", 124, "8A", 3), mkTrack("b", 126, "9A", 5), mkTrack("c", 128, "10A", 7),
  mkTrack("d", 130, "11A", 9), mkTrack("e", 125, "8B", 4), mkTrack("f", 127, "9B", 6),
];

describe("sequencer", () => {
  it("la courbe de montée est croissante", () => {
    const r = { kind: "ramp" } as const;
    expect(curveAt(r, 0)).toBeLessThan(curveAt(r, 1));
  });
  it("contient tous les morceaux une seule fois", () => {
    const out = sequence(lib, { ...DEFAULT_RULES, energyCurve: { kind: "ramp" } });
    expect(out.map((t) => t.id).sort()).toEqual(lib.map((t) => t.id).sort());
  });
  it("reste rapide sur une grosse bibliothèque : temps borné, aucun morceau perdu", () => {
    // Avant : 250 morceaux = plusieurs dizaines de secondes (le 2-opt recalculait tout le chemin à chaque essai) et l'écran restait figé.
    const big = Array.from({ length: 250 }, (_, i) => mkTrack(`t${i}`, 120 + ((i * 7) % 50), `${1 + (i % 12)}${i % 2 ? "A" : "B"}` as never, 1 + (i % 9)));
    const t0 = performance.now();
    const out = sequence(big, DEFAULT_RULES);
    const ms = performance.now() - t0;
    expect(out).toHaveLength(250);
    expect(new Set(out.map((t) => t.id)).size).toBe(250);
    expect(ms).toBeLessThan(3000);
  }, 120_000);
  it("un budget de temps explicite est respecté (même sur 400 morceaux)", () => {
    const big = Array.from({ length: 400 }, (_, i) => mkTrack(`u${i}`, 100 + ((i * 11) % 80), `${1 + (i % 12)}${i % 2 ? "A" : "B"}` as never, 1 + (i % 9)));
    const t0 = performance.now();
    const out = sequence(big, DEFAULT_RULES, { budgetMs: 300 });
    expect(out).toHaveLength(400);
    expect(performance.now() - t0).toBeLessThan(2000);
  }, 120_000);
  it("respecte les morceaux épinglés", () => {
    const out = sequence(lib, { ...DEFAULT_RULES, pinnedOpenerId: "d", pinnedCloserId: "a" });
    expect(out[0]!.id).toBe("d");
    expect(out[out.length - 1]!.id).toBe("a");
  });
  it("sur une montée, l'ordre produit coûte moins qu'un ordre mélangé", () => {
    const rules = { ...DEFAULT_RULES, energyCurve: { kind: "ramp" } as const };
    const out = sequence(lib, rules);
    const shuffled = [lib[3]!, lib[0]!, lib[5]!, lib[1]!, lib[4]!, lib[2]!];
    expect(pathCost(out, rules)).toBeLessThanOrEqual(pathCost(shuffled, rules));
    expect(out[0]!.analysis!.energy).toBeLessThanOrEqual(out[out.length - 1]!.analysis!.energy);
  });
  it("la durée cible coupe la fin", () => {
    const out = sequence(lib, { ...DEFAULT_RULES, targetDurationSec: 300 });
    expect(out.length).toBeLessThan(lib.length);
  });
  it("badges et raison", () => {
    const ok = buildTransition(lib[0]!, lib[1]!, DEFAULT_RULES);
    expect(ok.badge).toBe("green");
    expect(ok.reason).toBe("8A → 9A ✓ | 124 → 126 BPM ✓");
    const badKey = buildTransition(lib[0]!, mkTrack("x", 124, "3B", 3), DEFAULT_RULES);
    expect(badKey.badge).toBe("red");
    const badBpm = buildTransition(lib[0]!, mkTrack("y", 140, "8A", 3), DEFAULT_RULES);
    expect(badBpm.badge).toBe("red");
    expect(badBpm.suggestedType).toBe("cut");
  });
  it("trouve un morceau de transition", () => {
    const a = mkTrack("A", 124, "8A", 4), b = mkTrack("B", 126, "10A", 6);
    expect(buildTransition(a, b, DEFAULT_RULES).badge).toBe("red");
    expect(findBridges(a, b, DEFAULT_RULES, [a, b, mkTrack("P", 125, "9A", 5)])).toEqual(["P"]);
  });
});
