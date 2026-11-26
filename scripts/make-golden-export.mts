// Fabrique les fichiers de référence du test d'or du natif : le XML attendu est produit par le code du SITE.
// Usage (depuis la racine du projet) : npx tsx scripts/make-golden-export.mts
import fs from "node:fs";
import path from "node:path";
import { generateRekordboxXml } from "../lib/rekordbox/index.ts";

const out = path.join("native", "tests", "golden");
fs.mkdirSync(out, { recursive: true });

const analysis = (bpm: number, key: string, energy: number, segments: Array<{ startSec: number; bpm: number; beatInBar: number }>) => ({
  fingerprint: "fp", analyzerVersion: "3", bpm, bpmConfidence: 0.9, bpmAlternatives: [], key, keyName: "x", keyConfidence: 0.9,
  energy, lufs: -10, beatgrid: { segments, downbeats: [] },
});
const base = { fingerprint: "fp", bitDepth: 16, rating: 0, manualFields: [], cues: [] as unknown[] };

const tracks = [
  { ...base, id: "t1", filePath: "F:\\music\\Tribe & Co\\L'été ❤ \"live\" <v2>.flac", fileName: "x.flac", format: "flac", sampleRate: 48000,
    durationSec: 404.5, sizeBytes: 31457280, title: "Ça m'a «tué» & plus", artist: "Dj Zoé, Noël", genre: "Acid Tekno", rating: 4,
    analysis: analysis(174.5, "8A", 8, [{ startSec: 0.277, bpm: 174.5, beatInBar: 2 }, { startSec: 120.5, bpm: 170, beatInBar: 1 }]),
    cues: [
      { id: "c1", kind: "hot", name: "intro", startSec: 1.336, slot: 0, color: { r: 40, g: 120, b: 255 }, origin: "auto" },
      { id: "c2", kind: "hot", name: "sans couleur", startSec: 23.9245, slot: 3, origin: "manual" },
      { id: "c3", kind: "memory", name: "16", startSec: 0.0625, slot: -1, origin: "auto" },
      { id: "c4", kind: "loop", name: "boucle", startSec: 30, endSec: 45.5, slot: -1, origin: "manual" },
      { id: "c5", kind: "loop", name: "sans fin", startSec: 130, slot: -1, origin: "auto" },
    ] },
  { ...base, id: "t2", filePath: "/Users/dj/Musique/a b.mp3", fileName: "a b.mp3", format: "mp3", sampleRate: 44100,
    durationSec: 0.5, sizeBytes: 1234, title: "Non analysé", artist: "", genre: "" },
  { ...base, id: "t3", filePath: "D:/Dev/x/Over.wav", fileName: "Over.wav", format: "wav", sampleRate: 44100,
    durationSec: 200.49, sizeBytes: 99, title: "Demi-valeur", artist: "A", genre: "G", rating: 5,
    analysis: analysis(128.125, "12B", 5, [{ startSec: 0, bpm: 128.125, beatInBar: 1 }]),
    cues: [{ id: "c6", kind: "loop", name: "", startSec: 8, slot: -1, origin: "auto" }] },
  { ...base, id: "t4", filePath: "E:\\a\\b.aiff", fileName: "b.aiff", format: "aiff", sampleRate: 44100,
    durationSec: 61, sizeBytes: 5, title: "Basse énergie", artist: "B", genre: "Ambient", rating: 1,
    analysis: analysis(70, "1A", 2, [{ startSec: 0.1, bpm: 70, beatInBar: 3 }]) },
  { ...base, id: "t5", filePath: "E:\\a\\c.m4a", fileName: "c.m4a", format: "m4a", sampleRate: 44100,
    durationSec: 61.5, sizeBytes: 6, title: "Chaud", artist: "C", genre: "Hard", rating: 2,
    analysis: analysis(160, "10A", 9, [{ startSec: 0, bpm: 160, beatInBar: 1 }]) },
  { ...base, id: "t6", filePath: "E:\\a\\d.mp3", fileName: "d.mp3", format: "mp3", sampleRate: 44100,
    durationSec: 300, sizeBytes: 7, title: "Moyen", artist: "D", genre: "House", rating: 3,
    analysis: analysis(128, "1B", 6, [{ startSec: 0, bpm: 128, beatInBar: 1 }]) },
];
const sets = [
  { name: "Soirée / Hard: 1", trackIds: ["t3", "t1", "absent", "t5"] },
  { name: "Vide", trackIds: [] },
];
const cases = [
  { name: "default", options: {}, expected: "export-expected-default.xml" },
  { name: "alt", options: { commentTemplate: "{bpm} - {camelot} (E{energy})", playlists: { set: false, byBpm: true, byKey: false, byEnergy: true, bpmBucketWidth: 10 } }, expected: "export-expected-alt.xml" },
];
for (const c of cases) fs.writeFileSync(path.join(out, c.expected), generateRekordboxXml(tracks as never, sets as never, c.options as never), "utf-8");
fs.writeFileSync(path.join(out, "export-input.json"), JSON.stringify({ tracks, sets, cases }, null, 1), "utf-8");
console.log("ok", cases.length, "cas");
