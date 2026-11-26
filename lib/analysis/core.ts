/**
 * Cœur d'analyse : fonctions pures sur des échantillons mono (Float32Array).
 * Utilisable dans un Web Worker (navigateur) comme dans Node (tests, scripts).
 * L'instance Essentia est injectée (essentia.js WASM).
 */
import type { Analysis, Beatgrid, CamelotKey, Section, SectionType, TempoSegment } from "../models";
import { fromCamelot, toCamelot } from "../camelot/index.ts";

export const ANALYZER_VERSION = "3";
export const TARGET_SR = 44100;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Essentia = any;

export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]!;
  const n = channels[0]!.length;
  const out = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) out[i]! += c[i]! / channels.length;
  return out;
}

export function resampleLinear(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const n = Math.floor((x.length * to) / from);
  const out = new Float32Array(n);
  const r = from / to;
  for (let i = 0; i < n; i++) {
    const p = i * r, i0 = Math.floor(p), f = p - i0;
    out[i] = x[i0]! * (1 - f) + (x[i0 + 1] ?? x[i0]!) * f;
  }
  return out;
}

// ───────── LUFS (ITU-R BS.1770-4, pondération K, portes -70 / -10 LU) ─────────
function kWeight(x: Float32Array, sr: number): Float64Array {
  // Étage 1 : high-shelf ; étage 2 : passe-haut (coefficients recalculés pour sr).
  const stage = (b: number[], a: number[], inp: Float64Array) => {
    const y = new Float64Array(inp.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < inp.length; i++) {
      const x0 = inp[i]!;
      const o = b[0]! * x0 + b[1]! * x1 + b[2]! * x2 - a[1]! * y1 - a[2]! * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = o; y[i] = o;
    }
    return y;
  };
  const f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sr);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const b1 = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0];
  const a1 = [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  const f1 = 38.13547087602444, Q1 = 0.5003270373238773;
  K = Math.tan((Math.PI * f1) / sr);
  a0 = 1 + K / Q1 + K * K;
  const b2 = [1, -2, 1];
  const a2 = [1, (2 * (K * K - 1)) / a0, (1 - K / Q1 + K * K) / a0];
  const inp = Float64Array.from(x);
  return stage(b2, a2, stage(b1, a1, inp));
}

export function integratedLufs(mono: Float32Array, sr: number): number {
  const y = kWeight(mono, sr);
  const block = Math.round(0.4 * sr), hop = Math.round(0.1 * sr);
  const ms: number[] = [];
  for (let s = 0; s + block <= y.length; s += hop) {
    let sum = 0;
    for (let i = s; i < s + block; i++) sum += y[i]! * y[i]!;
    ms.push(sum / block);
  }
  const lk = (p: number) => -0.691 + 10 * Math.log10(p);
  const abs = ms.filter((p) => lk(p) > -70);
  if (!abs.length) return -70;
  const rel = lk(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const gated = abs.filter((p) => lk(p) > rel);
  if (!gated.length) return -70;
  return Math.round(lk(gated.reduce((a, b) => a + b, 0) / gated.length) * 10) / 10;
}

// ───────── BPM + grille ─────────
export interface RhythmResult { bpm: number; confidence: number; alternatives: number[]; grid: Beatgrid; ticks: number[] }

function linreg(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i]! - mx) * (ys[i]! - my); sxx += (xs[i]! - mx) ** 2; }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx };
}

/** Replie un BPM dans la plage de danse 70–180 (corrige les erreurs ×2 / ÷2). */
export function foldBpm(b: number, lo = 70, hi = 180): number {
  while (b < lo) b *= 2;
  while (b > hi) b /= 2;
  return b;
}

// ───────── Raffinement précis de la grille (peigne sur l'enveloppe d'attaques) ─────────
export const ONSET_HOP = 220 / 44100; // s : exactement 220 échantillons à 44,1 kHz (un arrondi de 5 ms faussait le BPM de 0,23 %)

/** Enveloppe d'attaques à 5 ms : variation positive de l'énergie sur fenêtres de 10 ms. */
export function onsetEnvelope(x: Float32Array, sr: number, hopSec = ONSET_HOP): Float32Array {
  const hop = Math.round(hopSec * sr), win = hop * 2;
  const n = Math.max(0, Math.floor((x.length - win) / hop));
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const o = i * hop;
    for (let j = 0; j < win; j++) s += x[o + j]! * x[o + j]!;
    e[i] = Math.sqrt(s / win);
  }
  const env = new Float32Array(n);
  for (let i = 1; i < n; i++) env[i] = Math.max(0, e[i]! - e[i - 1]!);
  return env;
}

/**
 * Correction de phase de l'enveloppe (s), calibrée sur des signaux synthétiques de position connue
 * (grosse caisse à attaque douce et clic à attaque franche) : le pic de l'enveloppe tombe ≈ 4 ms avant l'attaque.
 */
export const ONSET_LAG = -0.004;

function comb(env: Float32Array, hopSec: number, bpm: number, t0: number, endSec: number): number {
  const period = 60 / bpm;
  const last = Math.min(endSec, (env.length - 2) * hopSec);
  let s = 0, c = 0;
  for (let t = t0; t < last; t += period) {
    const k = t / hopSec, i = Math.floor(k), f = k - i;
    s += env[i]! * (1 - f) + env[i + 1]! * f;
    c++;
  }
  return c ? s / c : 0;
}

export interface GridFit { bpm: number; t0: number; score: number; ratio: number }

/**
 * Cherche (BPM, phase) qui maximise la somme de l'enveloppe d'attaques aux temps prédits.
 * Multi-résolution en 3 étapes (30 s à 0,015 BPM, morceau entier à 0,003, puis 0,001 BPM et phase à 1 ms). `range` = écart relatif max autour de bpm0.
 */
export function refineGrid(env: Float32Array, bpm0: number, range = 0.04, hopSec = ONSET_HOP): GridFit {
  const dur = env.length * hopSec;
  let best: GridFit = { bpm: bpm0, t0: 0, score: -1, ratio: 0 };
  const scan = (lo: number, hi: number, step: number, end: number, phaseStep: number, centre?: number, span?: number) => {
    const next: GridFit = { bpm: best.bpm, t0: best.t0, score: -1, ratio: 0 };
    for (let b = lo; b <= hi + 1e-9; b += step) {
      const period = 60 / b;
      const from = centre === undefined ? 0 : centre - span!;
      const to = centre === undefined ? period : centre + span!;
      for (let t0 = from; t0 < to; t0 += phaseStep) {
        const tt = ((t0 % period) + period) % period;
        const sc = comb(env, hopSec, b, tt, end);
        if (sc > next.score) { next.bpm = b; next.t0 = tt; next.score = sc; }
      }
    }
    best = next;
  };
  // Étape 1 : 30 s, pas de 0,015 BPM (le pic de peigne fait ≈ 0,04 BPM de large sur cette durée).
  scan(bpm0 * (1 - range), bpm0 * (1 + range), 0.015, Math.min(dur, 30), hopSec);
  // Étape 2 : tout le morceau, ±0,06 BPM autour, pas de 0,003 ; la phase peut avoir glissé de ±15 ms.
  scan(best.bpm - 0.06, best.bpm + 0.06, 0.003, dur, hopSec / 2, best.t0, hopSec * 3);
  // Étape 3 : BPM à 0,001 près, phase à 1 ms.
  scan(best.bpm - 0.006, best.bpm + 0.006, 0.001, dur, 0.001, best.t0, hopSec);
  let tot = 0;
  for (let i = 0; i < env.length; i++) tot += env[i]!;
  best.ratio = tot ? best.score / (tot / env.length) : 0;
  best.t0 = Math.max(0, best.t0 - ONSET_LAG);
  if (best.t0 > 60 / best.bpm) best.t0 -= 60 / best.bpm;
  return best;
}

/**
 * Un tempo lent dont le double colle presque aussi bien aux attaques est ambigu (90 ou 180 ?) :
 * on ne tranche pas, on demande une vérification. Cas typique : tekno / hardtribe annoncés à la moitié.
 */
export function octaveAmbiguous(env: Float32Array, fit: { bpm: number; ratio: number }): boolean {
  if (fit.bpm >= 100 || fit.bpm * 2 > 210) return false;
  const dbl = refineGrid(env, fit.bpm * 2, 0.01);
  return dbl.ratio >= 0.9 * fit.ratio;
}

export function analyzeRhythm(essentia: Essentia, mono: Float32Array, rms: Float32Array, rmsHop: number): RhythmResult {
  const vec = essentia.arrayToVector(mono);
  const r = essentia.RhythmExtractor2013(vec, 208, "multifeature", 40);
  const rawTicks: number[] = Array.from(essentia.vectorToArray(r.ticks) as Float32Array);
  const essConf = Math.max(0, Math.min(1, (r.confidence as number) / 2.5));
  vec.delete?.();
  const ibis = rawTicks.slice(1).map((t, i) => t - rawTicks[i]!).sort((x, y) => x - y);
  const bpm0 = foldBpm(ibis.length ? 60 / ibis[Math.floor(ibis.length / 2)]! : (r.bpm as number));

  // Raffinement fin : l'estimation d'Essentia est quantifiée par le pas de trame (±1,5 % à 170 BPM).
  const env = onsetEnvelope(mono, TARGET_SR);
  const fit = refineGrid(env, bpm0);
  const bpm = Math.round(fit.bpm * 10) / 10;
  const period = 60 / fit.bpm;
  const dur = mono.length / TARGET_SR;
  // Netteté du pic de peigne : 1 = aucune périodicité, ≥ 3 = grille très nette.
  const combConf = Math.max(0, Math.min(1, (fit.ratio - 1) / 2.5));
  const ambiguous = octaveAmbiguous(env, fit); // 90 ou 180 ? → plafonne la confiance : « à vérifier »

  // Phase de la mesure : le temps fort est celui dont l'attaque (flux positif du RMS) est la plus forte.
  const start0 = fit.t0;
  const flux = (t: number) => {
    const k = Math.round(t / rmsHop);
    return Math.max(0, (rms[k + 1] ?? 0) - (rms[k - 1] ?? 0));
  };
  const phase = [0, 0, 0, 0];
  for (let i = 0; start0 + i * period < dur; i++) phase[i % 4]! += flux(start0 + i * period);
  const best = phase.indexOf(Math.max(...phase));
  const firstDownbeat = start0 + best * period;
  const beatInBar = (((4 - best) % 4) + 1) as 1 | 2 | 3 | 4;

  // Tempo variable ? On raffine séparément chaque moitié ; si elles divergent, un segment par fenêtre de 64 temps.
  const segments: TempoSegment[] = [{ startSec: Math.round(start0 * 1000) / 1000, bpm, beatInBar }];
  const half = Math.floor(env.length / 2);
  const h1 = refineGrid(env.subarray(0, half), fit.bpm, 0.01), h2 = refineGrid(env.subarray(half), fit.bpm, 0.01);
  if (Math.abs(h1.bpm - h2.bpm) > 0.4) {
    segments.length = 0;
    const win = 64 * period;
    for (let s = 0; s + win / 2 < dur; s += win) {
      const w = refineGrid(env.subarray(Math.floor(s / ONSET_HOP), Math.floor((s + win) / ONSET_HOP)), fit.bpm, 0.03);
      const b = Math.round(w.bpm * 10) / 10;
      const prev = segments[segments.length - 1];
      if (!prev || Math.abs(prev.bpm - b) > 0.4) segments.push({ startSec: Math.round((s + w.t0) * 1000) / 1000, bpm: b, beatInBar: 1 });
    }
    if (!segments.length) segments.push({ startSec: Math.round(start0 * 1000) / 1000, bpm, beatInBar });
  }

  const downbeats: number[] = [];
  for (let t = firstDownbeat; t < dur; t += period * 4) downbeats.push(Math.round(t * 1000) / 1000);
  const alternatives = [bpm * 2, bpm / 2].map((x) => Math.round(x * 10) / 10).filter((x) => x >= 60 && x <= 200);
  return { bpm, confidence: Math.min(ambiguous ? 0.45 : 1, essConf * 0.4 + combConf * 0.6), alternatives, grid: { segments, downbeats, manual: false }, ticks: rawTicks };
}

// ───────── Tonalité ─────────
export function analyzeKey(essentia: Essentia, mono: Float32Array): { key: CamelotKey; name: string; confidence: number } {
  const vec = essentia.arrayToVector(mono);
  const k = essentia.KeyExtractor(vec);
  vec.delete?.();
  const camelot = toCamelot(`${k.key} ${k.scale}`) ?? "8A";
  return { key: camelot, name: fromCamelot(camelot), confidence: Math.max(0, Math.min(1, k.strength as number)) };
}

// ───────── Enveloppe, énergie, forme d'onde ─────────
export const RMS_HOP = 0.05; // s

export function rmsEnvelope(x: Float32Array, sr: number, hopSec = RMS_HOP): Float32Array {
  const hop = Math.round(hopSec * sr);
  const n = Math.floor(x.length / hop);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) s += x[j]! * x[j]!;
    out[i] = Math.sqrt(s / hop);
  }
  return out;
}

export function waveformPeaks(x: Float32Array, points = 1000): number[] {
  const step = Math.max(1, Math.floor(x.length / points));
  const out: number[] = [];
  for (let i = 0; i < points; i++) {
    let m = 0;
    for (let j = i * step; j < Math.min(x.length, (i + 1) * step); j++) m = Math.max(m, Math.abs(x[j]!));
    out.push(Math.round(m * 1000) / 1000);
  }
  const peak = Math.max(...out, 1e-9);
  return out.map((v) => Math.round((v / peak) * 1000) / 1000);
}

/** Énergie 1–10 : niveau RMS soutenu (75 %) + densité spectrale (taux de passages par zéro). */
export function energyScore(x: Float32Array, rms: Float32Array): number {
  const sorted = [...rms].sort((a, b) => a - b);
  const p75 = sorted[Math.floor(sorted.length * 0.75)] ?? 0;
  const db = 20 * Math.log10(Math.max(p75, 1e-6));
  const level = Math.max(0, Math.min(1, (db + 20) / 14)); // -20 dBFS → 0 ; -6 dBFS → 1
  let zc = 0;
  const step = 4;
  for (let i = step; i < x.length; i += step) if ((x[i]! >= 0) !== (x[i - step]! >= 0)) zc++;
  const zcr = zc / (x.length / step);
  const density = Math.max(0, Math.min(1, (zcr - 0.03) / 0.12));
  return Math.max(1, Math.min(10, Math.round(1 + 9 * (0.7 * level + 0.3 * density))));
}

// ───────── Structure ─────────
export function detectSections(rms: Float32Array, grid: Beatgrid, bpm: number, durationSec: number): Section[] {
  const barSec = (60 / bpm) * 4;
  const first = grid.downbeats[0] ?? 0;
  // Longueur de bloc : 8 mesures (32 temps) pour que les sections tombent sur des phrases de 32 temps ;
  // 4 mesures (16 temps) pour les morceaux courts.
  const blockBars = durationSec / barSec > 64 ? 8 : 4;
  const blockSec = blockBars * barSec;
  const nb = Math.max(1, Math.floor((durationSec - first) / blockSec));
  const level: number[] = [];
  for (let b = 0; b < nb; b++) {
    const a = Math.floor((first + b * blockSec) / RMS_HOP), z = Math.floor((first + (b + 1) * blockSec) / RMS_HOP);
    let s = 0, c = 0;
    for (let i = a; i < z && i < rms.length; i++) { s += rms[i]!; c++; }
    level.push(c ? s / c : 0);
  }
  const hi = Math.max(...level, 1e-9);
  const rel = level.map((l) => l / hi);
  const types: SectionType[] = rel.map((r) => (r >= 0.8 ? "drop" : r >= 0.55 ? "build" : "breakdown"));
  const firstHigh = types.indexOf("drop");
  const lastHigh = types.lastIndexOf("drop");
  for (let i = 0; i < nb; i++) {
    if (firstHigh >= 0 && i < firstHigh && rel[i]! < 0.8) types[i] = i === firstHigh - 1 && rel[i]! >= 0.55 && i > 0 ? "build" : "intro";
    if (lastHigh >= 0 && i > lastHigh) types[i] = "outro";
  }
  if (firstHigh < 0) { types[0] = "intro"; types[nb - 1] = "outro"; }
  // « build » = bloc croissant juste avant un drop ; un bloc bas hors de ce cas reste breakdown.
  for (let i = 1; i < nb; i++) if (types[i] === "build" && types[i + 1] !== "drop" && rel[i]! < rel[i - 1]!) types[i] = "breakdown";
  // Fusion des blocs consécutifs de même type.
  const out: Section[] = [];
  for (let b = 0; b < nb; b++) {
    const start = first + b * blockSec;
    const last = out[out.length - 1];
    if (last && last.type === types[b]) { last.endSec = start + blockSec; last.bars += blockBars; }
    else out.push({ type: types[b]!, startSec: Math.round(start * 1000) / 1000, endSec: Math.round((start + blockSec) * 1000) / 1000, bars: blockBars });
  }
  if (out.length) { out[0]!.startSec = Math.min(out[0]!.startSec, Math.max(0, first)); out[out.length - 1]!.endSec = durationSec; }
  return out;
}

// ───────── Signature audio (doublons) ─────────
/**
 * Signature approximative : signe de la variation du niveau RMS par fenêtres de 1 s.
 * Ce N'EST PAS Chromaprint : robuste à un renommage ou à un ré-encodage, pas à un remix ni à un fort rognage.
 */
export function audioSignature(rms: Float32Array, hopSec = RMS_HOP): string {
  const w = Math.round(1 / hopSec);
  const levels: number[] = [];
  for (let i = 0; i + w <= rms.length; i += w) {
    let s = 0;
    for (let j = i; j < i + w; j++) s += rms[j]!;
    levels.push(s / w);
  }
  return levels.slice(1).map((v, i) => (v > levels[i]! ? "1" : "0")).join("");
}

export function signatureSimilarity(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  if (n < 30 || Math.abs(a.length - b.length) > 3) return 0;
  let same = 0;
  for (let i = 0; i < n; i++) if (a[i] === b[i]) same++;
  return same / n;
}

// ───────── Orchestration ─────────
export interface AnalyzeInput { channels: Float32Array[]; sampleRate: number; fingerprint: string }
export const CONFIDENCE_THRESHOLDS = { bpm: 0.5, key: 0.4 };

export function analyzeSamples(essentia: Essentia, input: AnalyzeInput): Analysis {
  let mono = mixToMono(input.channels);
  mono = resampleLinear(mono, input.sampleRate, TARGET_SR);
  const dur = mono.length / TARGET_SR;
  const lufs = integratedLufs(mono, TARGET_SR);
  const rms = rmsEnvelope(mono, TARGET_SR);
  const rhythm = analyzeRhythm(essentia, mono, rms, RMS_HOP);
  const key = analyzeKey(essentia, mono);
  const sections = detectSections(rms, rhythm.grid, rhythm.bpm, dur);
  return {
    fingerprint: input.fingerprint,
    analyzerVersion: ANALYZER_VERSION,
    bpm: rhythm.bpm,
    bpmConfidence: Math.round(rhythm.confidence * 100) / 100,
    bpmAlternatives: rhythm.alternatives,
    key: key.key,
    keyName: key.name,
    keyConfidence: Math.round(key.confidence * 100) / 100,
    energy: energyScore(mono, rms),
    lufs,
    beatgrid: rhythm.grid,
    sections,
    waveform: waveformPeaks(mono),
    audioFingerprint: audioSignature(rms),
    needsReview: rhythm.confidence < CONFIDENCE_THRESHOLDS.bpm || key.confidence < CONFIDENCE_THRESHOLDS.key,
  };
}

/** Alerte de volume : morceaux dont le LUFS s'écarte de plus de `maxDeviation` LU de la moyenne. */
export function lufsOutliers(items: Array<{ id: string; lufs: number }>, maxDeviation = 3): string[] {
  if (!items.length) return [];
  const mean = items.reduce((a, b) => a + b.lufs, 0) / items.length;
  return items.filter((i) => Math.abs(i.lufs - mean) > maxDeviation).map((i) => i.id);
}
