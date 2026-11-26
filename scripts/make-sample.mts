/** Génère sample/rekordbox.xml à partir de data/test-tracks.json (analyse réelle de "music test"). */
import fs from "node:fs";
import { generateCues } from "../lib/cues/index.ts";
import { generateRekordboxXml, parseRekordboxXml } from "../lib/rekordbox/index.ts";
import { buildTransitions, DEFAULT_RULES, sequence } from "../lib/sequencer/index.ts";
import type { DjSet, Track } from "../lib/models.ts";

const tracks: Track[] = JSON.parse(fs.readFileSync("data/test-tracks.json", "utf-8"));
for (const t of tracks) t.cues = generateCues(t);
const order = sequence(tracks, DEFAULT_RULES);
const set: DjSet = {
  id: "sample", name: "2026-11-20_Soiree", trackIds: order.map((t) => t.id),
  transitions: buildTransitions(order, DEFAULT_RULES, tracks), rules: DEFAULT_RULES,
};
for (const tr of set.transitions) console.log(tr.badge.padEnd(6), tr.suggestedType.padEnd(9), tr.reason);
const xml = generateRekordboxXml(tracks, [set]);
fs.mkdirSync("sample", { recursive: true });
fs.writeFileSync("sample/rekordbox.xml", xml);
const back = parseRekordboxXml(xml);
console.log(`\nsample/rekordbox.xml : ${back.tracks.length} morceaux, ${back.tracks.reduce((n, t) => n + t.marks.length, 0)} marques, ${xml.length} octets`);
fs.writeFileSync("data/sets/sample.json", JSON.stringify(set, null, 1));
