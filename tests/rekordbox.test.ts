import { describe, expect, it } from "vitest";
import { XMLParser } from "fast-xml-parser";
import { generateCues, mergeCues } from "../lib/cues";
import { esc, generateRekordboxXml, locationToPath, marksToCues, matchTrack, parseRekordboxXml, pathToLocation } from "../lib/rekordbox";
import { DEFAULT_RULES } from "../lib/sequencer";
import type { DjSet } from "../lib/models";
import { mkTrack } from "./helpers";

const a = mkTrack("a", 124, "8A", 3), b = mkTrack("b", 126, "9A", 8);
a.cues = generateCues(a);
b.cues = generateCues(b);
const set: DjSet = { id: "s", name: "2026-11-20_Soiree", trackIds: ["b", "a"], transitions: [], rules: DEFAULT_RULES };

describe("rekordbox xml", () => {
  const xml = generateRekordboxXml([a, b], [set]);
  it("est du XML valide avec l'en-tête exigé par la spec", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" ?>')).toBe(true);
    expect(() => new XMLParser({ ignoreAttributes: false }).parse(xml)).not.toThrow();
  });
  it("COLLECTION Entries = nombre de TRACK, TrackID uniques", () => {
    const lib = parseRekordboxXml(xml);
    expect(lib.tracks).toHaveLength(2);
    expect(new Set(lib.tracks.map((t) => t.trackId)).size).toBe(2);
    expect(xml).toContain('<COLLECTION Entries="2">');
  });
  it("échappe les caractères spéciaux et encode Location en URI file://localhost/", () => {
    expect(esc(`a&b<"'>`)).toBe("a&amp;b&lt;&quot;&apos;&gt;");
    expect(xml).toContain('Artist="Artiste &lt;A&gt;"');
    expect(pathToLocation("D:\\Music\\a & b.mp3")).toBe("file://localhost/D:/Music/a%20%26%20b.mp3");
    expect(locationToPath(pathToLocation("D:\\Music\\é & b.mp3"))).toBe("D:/Music/é & b.mp3");
    expect(pathToLocation("/Users/dj/Music/x.mp3")).toBe("file://localhost/Users/dj/Music/x.mp3");
  });
  it("commentaire, tonalité et couleur selon l'énergie", () => {
    const lib = parseRekordboxXml(xml);
    expect(lib.tracks[0]!.comments).toBe("8A | E3 | 124");
    expect(lib.tracks[0]!.tonality).toBe("8A");
    expect(lib.tracks[0]!.colour).toBe("0x0000FF");
    expect(lib.tracks[1]!.colour).toBe("0xFF0000");
  });
  it("playlists : SETS, BPM, KEY, ENERGIE, dans l'ordre du set", () => {
    const lib = parseRekordboxXml(xml);
    expect(lib.root!.children.map((n) => n.name)).toEqual(["SETS", "BPM", "KEY", "ENERGIE"]);
    const setNode = lib.root!.children[0]!.children[0]!;
    expect(setNode.name).toBe("2026-11-20_Soiree");
    expect(setNode.keys).toEqual([2, 1]);
    expect(lib.root!.children[1]!.children.map((n) => n.name)).toEqual(["120-125", "125-130"]);
  });
  it("aller-retour : grille et cues identiques après relecture", () => {
    const lib = parseRekordboxXml(xml);
    for (const [i, t] of [a, b].entries()) {
      const p = lib.tracks[i]!;
      expect(p.tempos).toEqual([{ inizio: 0.05, bpm: t.analysis!.bpm, metro: "4/4", battito: 1 }]);
      const back = marksToCues(p.marks);
      expect(back).toHaveLength(t.cues.length);
      for (const orig of t.cues) {
        const m = back.find((c) => c.kind === orig.kind && Math.abs(c.startSec - orig.startSec) < 0.001 && c.slot === orig.slot);
        expect(m, `${orig.kind} ${orig.startSec}`).toBeDefined();
        if (orig.kind === "hot") expect(m!.color).toEqual(orig.color);
        if (orig.kind === "loop") expect(m!.endSec).toBeCloseTo(orig.endSec!, 3);
      }
    }
  });
  it("hot cues : Num 0..7, memory cues : Num -1", () => {
    const marks = parseRekordboxXml(xml).tracks[0]!.marks;
    expect(marks.filter((m) => m.type === 0 && m.num >= 0).every((m) => m.num <= 7)).toBe(true);
    expect(marks.filter((m) => m.num === -1).length).toBeGreaterThan(0);
    expect(marks.some((m) => m.type === 4 && m.end !== undefined)).toBe(true);
  });
  it("import d'une collection existante : reconnaissance et fusion sans écraser les cues manuels", () => {
    const lib = parseRekordboxXml(xml);
    const existing = mkTrack("a", 124, "8A", 3);
    expect(matchTrack(lib.tracks[0]!, [existing, b])!.id).toBe("a");
    const manual = { id: "m", kind: "hot" as const, name: "mien", startSec: 1.234, slot: 0, origin: "manual" as const };
    const merged = mergeCues([manual], marksToCues(lib.tracks[0]!.marks));
    expect(merged.find((c) => c.id === "m")).toEqual(manual);
    expect(merged.filter((c) => c.kind === "hot" && c.slot === 0)).toHaveLength(1);
  });
});

describe("chemin saisi + chemin relatif", () => {
  it("accepte un chemin Windows suivi d'un sous-chemin avec /", () => {
    expect(pathToLocation("D:\\Musique\\Soiree/Sous dossier/a.mp3")).toBe("file://localhost/D:/Musique/Soiree/Sous%20dossier/a.mp3");
  });
});
