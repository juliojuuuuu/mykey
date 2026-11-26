import { describe, expect, it } from "vitest";
import type { CamelotKey, Track } from "../lib/models";
import { generateSet } from "../lib/setgen";
import { mkTrack } from "./helpers";

const KEYS = Array.from({ length: 12 }, (_, i) => [`${i + 1}A`, `${i + 1}B`]).flat() as CamelotKey[];
const GENRES = ["House", "Techno", "Disco"];

function lib(n: number): Track[] {
  return Array.from({ length: n }, (_, i) =>
    mkTrack(`t${i}`, 118 + (i * 7) % 20, KEYS[(i * 5) % 24]!, 1 + (i * 3) % 10, { durationSec: 240, artist: `Art${i % 40}`, genre: GENRES[i % 3]! }));
}
const byId = (ts: Track[]) => new Map(ts.map((t) => [t.id, t]));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("generateSet", () => {
  const tracks = lib(400);
  const m = byId(tracks);

  it("respecte la durée (±5 %) sans doublon", () => {
    const r = generateSet(tracks, { durationMin: 60, curve: "plateau" });
    const sec = r.trackIds.reduce((n, id) => n + m.get(id)!.durationSec, 0);
    expect(Math.abs(sec - 3600)).toBeLessThanOrEqual(3600 * 0.05);
    expect(new Set(r.trackIds).size).toBe(r.trackIds.length);
  });
  it("montée : l'énergie moyenne croît du début à la fin", () => {
    const r = generateSet(tracks, { durationMin: 90, curve: "montee" });
    const e = r.trackIds.map((id) => m.get(id)!.analysis!.energy);
    const h = Math.floor(e.length / 2);
    expect(avg(e.slice(h))).toBeGreaterThan(avg(e.slice(0, h)));
  });
  it("filtre BPM et genres", () => {
    const r = generateSet(tracks, { durationMin: 30, curve: "libre", bpmMin: 120, bpmMax: 126, genres: ["House"] });
    expect(r.trackIds.length).toBeGreaterThan(0);
    for (const id of r.trackIds) {
      const t = m.get(id)!;
      expect(t.analysis!.bpm).toBeGreaterThanOrEqual(120);
      expect(t.analysis!.bpm).toBeLessThanOrEqual(126);
      expect(t.genre).toBe("House");
    }
  });
  it("maxPerArtist", () => {
    const r = generateSet(tracks, { durationMin: 90, curve: "vague", maxPerArtist: 2 });
    const c = new Map<string, number>();
    for (const id of r.trackIds) c.set(m.get(id)!.artist, (c.get(m.get(id)!.artist) ?? 0) + 1);
    expect(Math.max(...c.values())).toBeLessThanOrEqual(2);
  });
  it("bibliothèque trop petite : set partiel avec notes", () => {
    const r = generateSet(lib(4), { durationMin: 120, curve: "pic-au-milieu" });
    expect(r.trackIds.length).toBe(4);
    expect(r.notes.join(" ")).toMatch(/plus court/);
    expect(generateSet([], { durationMin: 60, curve: "libre" }).trackIds).toEqual([]);
  });
  it("ignore les morceaux sans analyse", () => {
    const raw = { ...mkTrack("raw", 124, "8A", 5), analysis: undefined };
    const r = generateSet([raw, ...lib(30)], { durationMin: 30, curve: "libre" });
    expect(r.trackIds).not.toContain("raw");
  });
  it("déterministe avec une graine, variable entre graines", () => {
    const a = generateSet(tracks, { durationMin: 60, curve: "vague", seed: 7 });
    expect(generateSet(tracks, { durationMin: 60, curve: "vague", seed: 7 })).toEqual(a);
    expect(generateSet(tracks, { durationMin: 60, curve: "vague", seed: 8 }).trackIds).not.toEqual(a.trackIds);
  });
  it("startFromId et avoidRecentIds", () => {
    const r = generateSet(tracks, { durationMin: 30, curve: "libre", startFromId: "t5", avoidRecentIds: ["t6"] });
    expect(r.trackIds[0]).toBe("t5");
    expect(r.trackIds).not.toContain("t6");
  });
  it("20 000 morceaux en moins de 1,5 s", () => {
    const big = lib(20000);
    const t0 = performance.now();
    const r = generateSet(big, { durationMin: 120, curve: "pic-au-milieu" });
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(r.trackIds.length).toBeGreaterThan(20);
  });
});
