import { describe, expect, it } from "vitest";
import type { Track } from "@/lib/models";
import { energyBars, inView, playedRatio, viewCounts, waveColor } from "@/lib/client/libraryView";

const t = (analysis?: { needsReview: boolean }) => ({ analysis }) as unknown as Track;

describe("vue Bibliothèque", () => {
  const tracks = [t(), t({ needsReview: true }), t({ needsReview: false }), t({ needsReview: true })];
  it("compte chaque filtre", () => {
    expect(viewCounts(tracks)).toEqual({ all: 4, review: 2, noanalysis: 1 });
    expect(tracks.filter((x) => inView(x, "review"))).toHaveLength(2);
    expect(tracks.filter((x) => inView(x, "noanalysis"))).toHaveLength(1);
    expect(tracks.filter((x) => inView(x, "all"))).toHaveLength(4);
  });
  it("barres d'énergie bornées", () => {
    expect(energyBars(7).filter(Boolean)).toHaveLength(7);
    expect(energyBars(undefined).filter(Boolean)).toHaveLength(0);
    expect(energyBars(42).filter(Boolean)).toHaveLength(10);
    expect(energyBars(6.6).filter(Boolean)).toHaveLength(7);
  });
  it("couleur d'onde et progression", () => {
    expect(waveColor(0.9)).toBe("#ff2bd6");
    expect(waveColor(0.6)).toBe("#8a5cff");
    expect(waveColor(0.1)).toBe("#22e6ff");
    expect(playedRatio(30, 120)).toBe(0.25);
    expect(playedRatio(5, 0)).toBe(0);
    expect(playedRatio(500, 120)).toBe(1);
  });
});
