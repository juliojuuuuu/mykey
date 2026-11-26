import { describe, expect, it } from "vitest";
import { relinkPlan } from "../lib/relink";

describe("retrouver les fichiers déplacés", () => {
  const files = [
    { path: "F:\music\A\Kbyl.mp3", name: "Kbyl.mp3", size: 10 },
    { path: "F:\music\B\kbyl.MP3", name: "kbyl.MP3", size: 99 },
    { path: "F:\music\C\Solo.mp3", name: "Solo.mp3", size: 5 },
    { path: "F:\music\D\Twin.mp3", name: "Twin.mp3", size: 7 },
    { path: "F:\music\E\Twin.mp3", name: "Twin.mp3", size: 7 },
  ];
  it("départage par la taille, ignore la casse, signale absent et ambigu", () => {
    const r = relinkPlan([
      { id: "k", fileName: "Kbyl.mp3", sizeBytes: 99 },
      { id: "s", fileName: "solo.mp3", sizeBytes: 123 },
      { id: "t", fileName: "Twin.mp3", sizeBytes: 7 },
      { id: "x", fileName: "Absent.mp3", sizeBytes: 1 },
    ], files);
    expect(r.found).toEqual({ k: "F:\music\B\kbyl.MP3", s: "F:\music\C\Solo.mp3" });
    expect(r.ambiguous).toBe(1);
    expect(r.notFound).toBe(1);
  });
});
