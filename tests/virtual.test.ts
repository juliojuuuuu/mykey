import { describe, expect, it } from "vitest";
import { windowRange } from "../lib/client/virtual";

describe("windowRange", () => {
  it("début de liste : pas de marge au-dessus, espacement en bas", () => {
    const r = windowRange(1000, 40, 0, 400, 5);
    expect(r).toEqual({ start: 0, end: 15, padTop: 0, padBottom: 985 * 40 });
  });
  it("milieu : overscan des deux côtés, les espacements complètent la hauteur totale", () => {
    const r = windowRange(1000, 40, 4000, 400, 5); // lignes 100 à 110
    expect(r.start).toBe(95);
    expect(r.end).toBe(115);
    expect(r.padTop + (r.end - r.start) * 40 + r.padBottom).toBe(1000 * 40);
  });
  it("fin de liste et défilement au-delà : bornes respectées", () => {
    const r = windowRange(100, 40, 999999, 400, 5);
    expect(r.end).toBe(100);
    expect(r.padBottom).toBe(0);
    expect(r.start).toBeGreaterThanOrEqual(0);
    expect(windowRange(100, 40, -50, 400, 5).start).toBe(0);
  });
  it("liste vide ou hauteur de ligne nulle", () => {
    expect(windowRange(0, 40, 0, 400)).toEqual({ start: 0, end: 0, padTop: 0, padBottom: 0 });
    expect(windowRange(10, 0, 0, 400).end).toBe(0);
  });
  it("conteneur de hauteur 0 : rend quand même quelques lignes", () => {
    const r = windowRange(1000, 40, 0, 0, 3);
    expect(r.end).toBeGreaterThan(r.start);
    expect(r.end).toBeLessThanOrEqual(4);
  });
  it("moins de lignes que la fenêtre : tout est rendu", () => {
    expect(windowRange(3, 40, 0, 400, 8)).toEqual({ start: 0, end: 3, padTop: 0, padBottom: 0 });
  });
});
