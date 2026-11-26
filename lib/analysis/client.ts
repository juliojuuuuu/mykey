"use client";
/** Pipeline d'import côté navigateur : empreinte → cache → tags → décodage → worker d'analyse. */
import type { Analysis, AudioFormat, Track } from "../models";
import { fileFingerprint } from "./fingerprint";
import { toCamelot } from "../camelot";
import { ANALYZER_VERSION } from "./core";
import { decodeAiff } from "./aiff";
import type { WorkerRequest } from "./workers/analyze.worker";

/** Pool de workers : plusieurs morceaux analysés en parallèle (un worker = une instance WASM). */
export const POOL_SIZE = typeof navigator === "undefined" ? 2 : Math.max(1, Math.min(4, (navigator.hardwareConcurrency ?? 4) - 2));
const workers: Array<{ w: Worker; busy: number }> = [];
let seq = 0;
const pending = new Map<number, { slot: { busy: number }; ok: (a: Analysis) => void; ko: (e: Error) => void }>();

function getSlot() {
  if (workers.length < POOL_SIZE) {
    const w = new Worker(new URL("./workers/analyze.worker.ts", import.meta.url));
    w.onmessage = (e: MessageEvent<{ id: number; analysis?: Analysis; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      p.slot.busy--;
      if (e.data.analysis) p.ok(e.data.analysis);
      else p.ko(new Error(e.data.error ?? "analyse échouée"));
    };
    workers.push({ w, busy: 0 });
  }
  return workers.reduce((m, x) => (x.busy < m.busy ? x : m));
}

function runAnalysis(channels: Float32Array[], sampleRate: number, fingerprint: string): Promise<Analysis> {
  return new Promise((ok, ko) => {
    const id = ++seq;
    const slot = getSlot();
    slot.busy++;
    pending.set(id, { slot, ok, ko });
    const msg: WorkerRequest = { id, channels, sampleRate, fingerprint };
    slot.w.postMessage(msg, channels.map((c) => c.buffer));
  });
}

export function formatOf(name: string): AudioFormat | null {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "mp3" || ext === "wav" || ext === "flac" || ext === "m4a") return ext;
  if (ext === "aif" || ext === "aiff") return "aiff";
  return null;
}

export interface ImportSource { name: string; path: string; bytes: ArrayBuffer }
export type Progress = (stage: string) => void;

export async function importOne(
  src: ImportSource,
  cache: Record<string, Analysis>,
  onCache: (fp: string, a: Analysis) => void,
  progress: Progress,
): Promise<{ track: Track; fromCache: boolean }> {
  const format = formatOf(src.name);
  if (!format) throw new Error("format non géré");
  const bytes = new Uint8Array(src.bytes);
  progress("empreinte");
  const fingerprint = await fileFingerprint(bytes);

  progress("tags");
  let title = src.name.replace(/\.[^.]+$/, ""), artist = "", genre = "";
  let tagBpm: number | undefined, tagKey: string | undefined, bitDepth: number | undefined, fileRate: number | undefined;
  try {
    const { parseBlob } = await import("music-metadata");
    const meta = await parseBlob(new Blob([src.bytes]));
    title = meta.common.title ?? title; artist = meta.common.artist ?? ""; genre = meta.common.genre?.[0] ?? "";
    tagBpm = meta.common.bpm; tagKey = meta.common.key; bitDepth = meta.format.bitsPerSample; fileRate = meta.format.sampleRate;
  } catch { /* tags illisibles : on garde le nom de fichier */ }

  // Une analyse produite par une ancienne version de l'algorithme n'est pas réutilisée.
  let analysis = cache[fingerprint]?.analyzerVersion === ANALYZER_VERSION ? cache[fingerprint] : undefined;
  const fromCache = !!analysis;
  let durationSec: number, sampleRate: number, analysisRate: number;
  progress("décodage");
  let channels: Float32Array[] | undefined;
  if (format === "aiff") {
    // Chrome ne décode pas l'AIFF : décodeur intégré (PCM 16/24/32 bits).
    try { const d = decodeAiff(src.bytes); channels = d.channels; sampleRate = analysisRate = d.sampleRate; durationSec = d.channels[0]!.length / d.sampleRate; bitDepth = d.bitDepth; }
    catch (e) { throw new Error(e instanceof Error ? e.message : "AIFF illisible"); }
  } else {
    const ctx = new AudioContext();
    let buf: AudioBuffer;
    try {
      buf = await ctx.decodeAudioData(src.bytes.slice(0));
    } catch {
      throw new Error(`Le navigateur ne sait pas décoder ce ${format.toUpperCase()} (essaie Chrome)`);
    } finally { void ctx.close(); }
    durationSec = buf.duration;
    // La fréquence du contexte audio (souvent 48 kHz) n'est pas celle du fichier : on préfère celle des tags.
    analysisRate = buf.sampleRate; // les échantillons décodés sont à cette fréquence
    sampleRate = fileRate ?? buf.sampleRate;
    if (!analysis) channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i).slice());
  }
  if (!analysis) {
    progress("analyse");
    analysis = await runAnalysis(channels!, analysisRate, fingerprint);
    onCache(fingerprint, analysis);
  }
  if (!analysis.audioFingerprint) analysis = { ...analysis };
  const track: Track = {
    id: fingerprint, fingerprint, filePath: src.path, fileName: src.name, format, sampleRate, bitDepth, durationSec,
    sizeBytes: src.bytes.byteLength, title, artist, genre, tagBpm, tagKey: tagKey ? (toCamelot(tagKey) ?? tagKey) : undefined,
    rating: 0, analysis, cues: [], manualFields: [],
  };
  return { track, fromCache };
}
