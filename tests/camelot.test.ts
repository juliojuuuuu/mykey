import { describe, expect, it } from "vitest";
import type { CamelotKey } from "../lib/models";
import { compatibleKeys, fromCamelot, isCompatible, relation, toCamelot } from "../lib/camelot";

describe("camelot", () => {
  it("convertit les tonalités classiques", () => {
    expect(toCamelot("A minor")).toBe("8A");
    expect(toCamelot("C major")).toBe("8B");
    expect(toCamelot("F#m")).toBe("11A");
    expect(toCamelot("Bb minor")).toBe("3A");
    expect(toCamelot("Db major")).toBe("3B");
    expect(toCamelot("8A")).toBe("8A");
    expect(toCamelot("pas une tonalité")).toBeNull();
  });
  it("aller-retour Camelot → nom → Camelot", () => {
    for (let n = 1; n <= 12; n++) for (const m of ["A", "B"] as const) {
      const k = `${n}${m}` as CamelotKey;
      expect(toCamelot(fromCamelot(k))).toBe(k);
    }
  });
  it("règles de compatibilité", () => {
    expect(relation("8A", "8A")).toBe("same");
    expect(relation("8A", "9A")).toBe("adjacent");
    expect(relation("8A", "7A")).toBe("adjacent");
    expect(relation("12A", "1A")).toBe("adjacent"); // la roue boucle
    expect(relation("8A", "8B")).toBe("switch");
    expect(relation("8A", "10A")).toBe("clash");
    expect(relation("8A", "10A", { sameKey: true, plusMinusOne: true, aToBSwitch: true, energyBoostPlus2: true })).toBe("boost");
    expect(isCompatible("8A", "9B")).toBe(false);
  });
  it("liste les clés compatibles", () => {
    expect(compatibleKeys("8A").sort()).toEqual(["7A", "8A", "8B", "9A"]);
  });
});
