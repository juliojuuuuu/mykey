import { describe, expect, it } from "vitest";
import { applyTrackOps, buildDurationIndex, findDuplicateIn, type TrackOp } from "../lib/client/trackIndex";
import type { Track } from "../lib/models";

const mk = (i: number, extra: Partial<Track> = {}): Track =>
  ({ id: `t${i}`, title: `Titre ${i}`, artist: "A", genre: "", fileName: `f${i}.mp3`, sizeBytes: i, durationSec: 100 + (i % 300), cues: [], manualFields: [], ...extra }) as unknown as Track;

describe("applyTrackOps", () => {
  it("ajoute, remplace sur place, modifie et retire", () => {
    const cur = [mk(1), mk(2), mk(3)];
    const out = applyTrackOps(cur, [
      { type: "upsert", tracks: [mk(4)] },
      { type: "patch", id: "t2", patch: { title: "Neuf" }, manualField: "title" },
      { type: "patch", id: "t2", patch: { artist: "B" }, manualField: "title" },
      { type: "remove", id: "t1" },
      { type: "patch", id: "absent", patch: { title: "x" } },
    ]);
    expect(out.map((t) => t.id)).toEqual(["t2", "t3", "t4"]);
    expect(out[0]!.title).toBe("Neuf");
    expect(out[0]!.manualFields).toEqual(["title"]);
    expect(cur).toHaveLength(3); // l'entrée n'est pas modifiée
  });
  it("20 000 upserts d'un morceau, regroupés : moins d'une seconde", () => {
    const ops: TrackOp[] = [];
    for (let i = 0; i < 20000; i++) ops.push({ type: "upsert", tracks: [mk(i)] });
    const t0 = performance.now();
    const out = applyTrackOps([], ops);
    expect(out).toHaveLength(20000);
    expect(performance.now() - t0).toBeLessThan(1000);
    const t1 = performance.now();
    expect(applyTrackOps(out, [{ type: "upsert", tracks: [mk(5, { title: "Retouché" })] }])).toHaveLength(20000);
    expect(performance.now() - t1).toBeLessThan(200);
  });
});

describe("recherche de doublon par durée", () => {
  const fp = (id: string) => ({ analysis: { audioFingerprint: [id === "a" ? 1 : 2] } }) as unknown as Partial<Track>;
  const same = (a: Track, b: Track) => a.analysis!.audioFingerprint![0] === b.analysis!.audioFingerprint![0];
  it("trouve un voisin à moins de 2 s, pas un morceau lointain ni lui-même", () => {
    const a = mk(1, { durationSec: 200.5, ...fp("a") });
    const idx = buildDurationIndex([a, mk(2, { durationSec: 500, ...fp("a") })]);
    expect(findDuplicateIn(idx, mk(9, { durationSec: 201.9, ...fp("a") }), same)?.id).toBe("t1");
    expect(findDuplicateIn(idx, mk(9, { durationSec: 203, ...fp("a") }), same)).toBeUndefined();
    expect(findDuplicateIn(idx, a, same)).toBeUndefined();
  });
  it("20 000 recherches sur 20 000 morceaux : moins d'une seconde", () => {
    const all = Array.from({ length: 20000 }, (_, i) => mk(i, { ...fp("b") }));
    const idx = buildDurationIndex(all);
    const t0 = performance.now();
    for (let i = 0; i < 20000; i++) findDuplicateIn(idx, mk(100000 + i, { durationSec: 100 + (i % 300), ...fp("a") }), same);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
