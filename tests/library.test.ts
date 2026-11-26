import { describe, expect, it } from "vitest";
import { mergeReimport } from "../lib/library";
import { withBpm } from "../lib/analysis/grid";
import { mkTrack } from "./helpers";

describe("ré-import d'un fichier déjà connu", () => {
  it("garde le BPM corrigé à la main, les cues et le titre édité", () => {
    const old = mkTrack("a", 87, "8A", 5, { title: "Mon titre", manualFields: ["title", "bpm"], cues: [{ id: "c", kind: "hot", name: "X", startSec: 1, slot: 0, origin: "manual" }] });
    old.analysis = withBpm(old.analysis!, 174, 150);
    const fresh = mkTrack("a", 87, "8A", 5, { title: "Titre du tag" });
    const m = mergeReimport(old, fresh);
    expect(m.analysis!.bpm).toBe(174);
    expect(m.title).toBe("Mon titre");
    expect(m.cues).toHaveLength(1);
    expect(m.manualFields).toEqual(["title", "bpm"]);
  });
  it("sans correction manuelle, prend la nouvelle analyse et le nouveau titre", () => {
    const old = mkTrack("a", 87, "8A", 5, { title: "Ancien" });
    const fresh = mkTrack("a", 90, "9A", 6, { title: "Nouveau" });
    const m = mergeReimport(old, fresh);
    expect(m.analysis!.bpm).toBe(90);
    expect(m.title).toBe("Nouveau");
  });
  it("garde le chemin ancien si le nouveau est vide, et la note", () => {
    const old = mkTrack("a", 87, "8A", 5, { rating: 5 });
    const m = mergeReimport(old, mkTrack("a", 87, "8A", 5, { filePath: "" }));
    expect(m.filePath).toBe(old.filePath);
    expect(m.rating).toBe(5);
  });
});
