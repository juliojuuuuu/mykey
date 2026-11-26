import { describe, expect, it } from "vitest";
import { generateCues, mergeCues, SECTION_COLORS } from "../lib/cues";
import type { Cue } from "../lib/models";
import { mkTrack } from "./helpers";

describe("cues", () => {
  it("génère hot cues colorés, memory cues et boucles", () => {
    const cues = generateCues(mkTrack("a", 120, "8A", 5));
    const hot = cues.filter((c) => c.kind === "hot");
    expect(hot.length).toBeLessThanOrEqual(8);
    expect(hot.find((c) => c.sectionType === "drop")!.color).toEqual(SECTION_COLORS.drop);
    expect(cues.filter((c) => c.kind === "memory").length).toBeGreaterThan(3);
    const loops = cues.filter((c) => c.kind === "loop");
    expect(loops).toHaveLength(2);
    expect(loops[0]!.endSec! - loops[0]!.startSec).toBeCloseTo(8 * 0.5, 3); // 8 temps à 120 BPM
  });
  it("la fusion n'écrase jamais les cues manuels", () => {
    const t = mkTrack("a", 120, "8A", 5);
    const manual: Cue = { id: "m", kind: "hot", name: "Mon cue", startSec: 12.3, slot: 0, origin: "manual" };
    const auto: Cue = { id: "o", kind: "hot", name: "old", startSec: 5, slot: 1, origin: "auto" };
    const merged = mergeCues([manual, auto], generateCues(t));
    expect(merged.find((c) => c.id === "m")).toEqual(manual);
    expect(merged.some((c) => c.id === "o")).toBe(false);
    const hotSlots = merged.filter((c) => c.kind === "hot").map((c) => c.slot);
    expect(new Set(hotSlots).size).toBe(hotSlots.length);
  });
});
