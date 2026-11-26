/**
 * Analyse tous les MP3 d'un dossier (Node) avec le même cœur que le navigateur.
 * Usage : npx tsx scripts/analyze-folder.ts "music test" [sortie.json]
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { MPEGDecoder } from "mpg123-decoder";
import { parseFile } from "music-metadata";
import { analyzeSamples } from "../lib/analysis/core.ts";
import { fileFingerprint } from "../lib/analysis/fingerprint.ts";
import type { Track } from "../lib/models.ts";

const require = createRequire(import.meta.url);
const { Essentia, EssentiaWASM } = require("essentia.js");

const dir = path.resolve(process.argv[2] ?? "music test");
const outFile = process.argv[3] ? path.resolve(process.argv[3]) : null;
const essentia = new Essentia(EssentiaWASM);
const tracks: Track[] = [];

for (const name of fs.readdirSync(dir).filter((f) => /\.(mp3)$/i.test(f)).sort().slice(0, Number(process.env.LIMIT ?? 1e9))) {
  const full = path.join(dir, name);
  const bytes = new Uint8Array(fs.readFileSync(full));
  const fp = await fileFingerprint(bytes);
  const dec = new MPEGDecoder();
  await dec.ready;
  const t0 = Date.now();
  const pcm = dec.decode(bytes);
  dec.free();
  const a = analyzeSamples(essentia, { channels: pcm.channelData, sampleRate: pcm.sampleRate, fingerprint: fp });
  const meta = await parseFile(full).catch(() => null);
  const durationSec = pcm.samplesDecoded / pcm.sampleRate;
  const tr: Track = {
    id: fp, fingerprint: fp, filePath: full, fileName: name, format: "mp3", sampleRate: pcm.sampleRate,
    durationSec, sizeBytes: bytes.length,
    title: meta?.common.title ?? name.replace(/\.[^.]+$/, ""), artist: meta?.common.artist ?? "", genre: meta?.common.genre?.[0] ?? "",
    tagBpm: meta?.common.bpm, tagKey: meta?.common.key, rating: 0, analysis: a, cues: [], manualFields: [],
  };
  tracks.push(tr);
  console.log(
    `${name.slice(0, 38).padEnd(38)} ${String(a.bpm).padStart(6)} BPM (conf ${a.bpmConfidence}) ${a.key.padEnd(3)} (conf ${a.keyConfidence}) E${a.energy} ${a.lufs} LUFS  ${Math.round(durationSec)}s  sections:${a.sections.map((s) => s.type[0]).join("")} segs:${a.beatgrid.segments.length} ${a.needsReview ? "A VERIFIER" : ""} [${Date.now() - t0}ms] tag:${tr.tagBpm ?? "-"}/${tr.tagKey ?? "-"}`,
  );
}
if (outFile) fs.writeFileSync(outFile, JSON.stringify(tracks, null, 1));
