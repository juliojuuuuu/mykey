import { describe, expect, it } from "vitest";
import type { Track } from "../lib/models";
import { USB_CAPACITIES_GB, pretrip, usbPlan } from "../lib/usb";

const GO = 1e9;
let n = 0;
const tr = (o: Partial<Track> = {}): Track => {
  const i = ++n;
  return {
    id: `t${i}`, fingerprint: `t${i}`, filePath: `C:\\Musique\\m${i}.mp3`, fileName: `m${i}.mp3`, format: "mp3", sampleRate: 44100,
    durationSec: 200, sizeBytes: 8_000_000, title: `T${i}`, artist: "A", genre: "", rating: 0, cues: [], manualFields: [],
    analysis: { audioFingerprint: `fp${i}`, needsReview: false } as Track["analysis"],
    ...o,
  };
};

describe("usbPlan", () => {
  it("bibliothèque vide : rien à signaler", () => {
    const p = usbPlan([], 32);
    expect(p).toMatchObject({ totalBytes: 0, fitsCount: 0, percentUsed: 0, warnings: [] });
    expect(p.overflow).toEqual([]);
  });
  it("jauge et marge de 8 %", () => {
    const p = usbPlan([tr({ sizeBytes: 5 * GO })], 10);
    expect(p.usableBytes).toBeCloseTo(9.2 * GO);
    expect(p.percentUsed).toBeCloseTo((5 / 9.2) * 100);
  });
  it("garde les premiers morceaux et renvoie le reste en débordement", () => {
    const a = tr({ sizeBytes: 4 * GO }), b = tr({ sizeBytes: 4 * GO }), c = tr({ sizeBytes: 1 * GO }), d = tr({ sizeBytes: 1e6 });
    const p = usbPlan([a, b, c, d], 8); // utile : 7,36 Go
    expect(p.fitsCount).toBe(1);
    expect(p.overflow.map((t) => t.id)).toEqual([b.id, c.id, d.id]); // dès que ça déborde, tout le reste sort (garder l'ordre du set)
    expect(p.percentUsed).toBeGreaterThan(100);
    expect(p.warnings[0]).toMatch(/ne tiennent pas/);
  });
  it("marge personnalisée et capacité invalide", () => {
    expect(usbPlan([tr({ sizeBytes: 9.5 * GO })], 10, { margin: 0 }).overflow).toHaveLength(0);
    const bad = usbPlan([tr()], 0);
    expect(bad.overflow).toHaveLength(0);
    expect(bad.warnings[0]).toMatch(/taille de ta clé/);
  });
  it("capacités usuelles", () => expect(USB_CAPACITIES_GB).toEqual([8, 16, 32, 64, 128, 256, 512, 1000]));
  it("FAT32 : fichier de plus de 4 Go et plus de 1 000 morceaux", () => {
    const big = tr({ format: "wav", sizeBytes: 4.5 * GO });
    expect(usbPlan([big], 64).warnings.join(" ")).toMatch(/4 Go/);
    expect(usbPlan([big], 64, { fileSystem: "exFAT" }).warnings.join(" ")).not.toMatch(/4 Go/);
    const many = Array.from({ length: 1001 }, () => tr({ sizeBytes: 1 }));
    expect(usbPlan(many, 64).warnings.join(" ")).toMatch(/1000 morceaux/);
    expect(usbPlan(many, 64, { fileSystem: "exFAT" }).warnings).toEqual([]);
  });
  it("WAV/AIFF volumineux : signalé, par format", () => {
    const p = usbPlan([tr({ format: "wav", sizeBytes: 2 * GO }), tr({ format: "aiff", sizeBytes: 1 * GO }), tr()], 64);
    expect(p.byFormat.wav).toBe(2 * GO);
    expect(p.byFormat.aiff).toBe(1 * GO);
    expect(p.warnings.join(" ")).toMatch(/WAV\/AIFF/);
  });
  it("100 000 morceaux en moins d'une seconde", () => {
    const list = Array.from({ length: 100_000 }, () => tr());
    const t0 = performance.now();
    usbPlan(list, 1000); pretrip(list);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("pretrip", () => {
  const find = (c: ReturnType<typeof pretrip>, re: RegExp) => c.find((x) => re.test(x.text))!;
  it("tout est vert pour des morceaux propres", () => {
    const c = pretrip([tr(), tr()]);
    expect(c.every((x) => x.level === "ok" && x.count === 0)).toBe(true);
  });
  it("chemin relatif, sans analyse, fiche sans audio, à vérifier, nom spécial", () => {
    const rel = tr({ filePath: "Soiree/a.mp3" });
    const noA = tr({ analysis: undefined });
    const fiche = tr({ analysis: undefined, sizeBytes: 0 });
    const rev = tr({ analysis: { needsReview: true } as Track["analysis"] });
    const acc = tr({ fileName: "Été.mp3" });
    const c = pretrip([rel, noA, fiche, rev, acc]);
    expect(find(c, /sans chemin complet/)).toMatchObject({ level: "bad", trackIds: [rel.id] });
    expect(find(c, /pas encore analysés/)).toMatchObject({ level: "warn", trackIds: [noA.id] });
    expect(find(c, /pas de fichier audio/)).toMatchObject({ level: "bad", trackIds: [fiche.id] });
    expect(find(c, /à vérifier/)).toMatchObject({ trackIds: [rev.id] });
    expect(find(c, /accent/)).toMatchObject({ trackIds: [acc.id] });
  });
  it("doublons par empreinte et par nom", () => {
    const a = tr({ analysis: { audioFingerprint: "X" } as Track["analysis"] });
    const b = tr({ analysis: { audioFingerprint: "X" } as Track["analysis"] });
    const c1 = tr({ fileName: "Same.mp3" }), c2 = tr({ fileName: "same.MP3" });
    const d = find(pretrip([a, b, c1, c2, tr()]), /en double/);
    expect(d.level).toBe("warn");
    expect(d.trackIds.sort()).toEqual([a.id, b.id, c1.id, c2.id].sort());
  });
});
