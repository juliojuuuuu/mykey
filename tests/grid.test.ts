import { describe, expect, it } from "vitest";
import { audioSignature, foldBpm, integratedLufs, octaveAmbiguous, onsetEnvelope, refineGrid, signatureSimilarity, rmsEnvelope } from "../lib/analysis/core";
import { shiftGrid, withBpm } from "../lib/analysis/grid";
import { fileFingerprint } from "../lib/analysis/fingerprint";
import { mkTrack } from "./helpers";

const SR = 44100;

/** Piste de test : grosse caisse à 60 Hz sur chaque temps + contretemps de bruit, tempo et décalage connus. */
function kickTrack(bpm: number, offset: number, seconds: number, seed = 1): Float32Array {
  const x = new Float32Array(SR * seconds);
  let r = seed;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const period = 60 / bpm;
  for (let t = offset; t < seconds - 0.3; t += period) {
    const i0 = Math.round(t * SR);
    for (let j = 0; j < SR * 0.25; j++) x[i0 + j]! += 0.8 * Math.sin(2 * Math.PI * 60 * (j / SR)) * Math.exp(-j / SR / 0.06);
    const h0 = Math.round((t + period / 2) * SR);
    for (let j = 0; j < SR * 0.02 && h0 + j < x.length; j++) x[h0 + j]! += 0.15 * rnd() * Math.exp(-j / SR / 0.005);
  }
  return x;
}

describe("raffinement de la grille", () => {
  for (const [bpm, offset] of [[128.37, 0.123], [174.0, 0.05], [90.25, 0.2], [140.0, 0.0]] as const) {
    it(`retrouve ${bpm} BPM, premier temps à ${offset}s`, () => {
      const x = kickTrack(bpm, offset, 90);
      const fit = refineGrid(onsetEnvelope(x, SR), bpm * 1.02); // départ volontairement décalé de 2 %
      expect(Math.abs(fit.bpm - bpm)).toBeLessThan(0.03);
      const period = 60 / bpm;
      const dPhase = Math.abs(((fit.t0 - offset + period / 2 + period) % period) - period / 2);
      expect(dPhase).toBeLessThan(0.012); // < 12 ms
    });
  }
  it("la netteté (ratio) est bien plus haute sur un morceau rythmé que sur du bruit", () => {
    let r = 7;
    const noise = Float32Array.from({ length: SR * 60 }, () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5) * 0.2);
    const a = refineGrid(onsetEnvelope(kickTrack(128, 0, 60), SR), 128);
    const b = refineGrid(onsetEnvelope(noise, SR), 128);
    expect(a.ratio).toBeGreaterThan(b.ratio * 1.5);
  });
});

describe("outils d'analyse", () => {
  it("foldBpm corrige les erreurs ×2 / ÷2", () => {
    expect(foldBpm(256)).toBe(128);
    expect(foldBpm(64)).toBe(128);
    expect(foldBpm(140)).toBe(140);
  });
  it("LUFS : un sinus 1 kHz à -20 dBFS est proche de -20 LUFS (±1)", () => {
    const x = Float32Array.from({ length: SR * 10 }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 1000 * i) / SR));
    const l = integratedLufs(x, SR);
    expect(l).toBeGreaterThan(-23.5);
    expect(l).toBeLessThan(-22); // -20 dBFS crête = -23 dBFS RMS ≈ -23 LUFS pour un sinus
  });
  it("signature audio : identique après changement de gain, différente d'un autre morceau", () => {
    const a = kickTrack(128, 0, 60, 1);
    const louder = a.map((v) => v * 0.7);
    const other = kickTrack(100, 0.3, 60, 2);
    const sa = audioSignature(rmsEnvelope(a, SR)), sl = audioSignature(rmsEnvelope(louder, SR)), so = audioSignature(rmsEnvelope(other, SR));
    expect(signatureSimilarity(sa, sl)).toBeGreaterThan(0.98);
    expect(signatureSimilarity(sa, so)).toBeLessThan(0.9);
  });
  it("empreinte : même contenu = même empreinte, taille incluse", async () => {
    const b = new Uint8Array(2_000_000).map((_, i) => i % 251);
    expect(await fileFingerprint(b)).toBe(await fileFingerprint(b.slice()));
    expect(await fileFingerprint(b, 5)).not.toBe(await fileFingerprint(b, 6));
    // Seul le premier Mo compte (+ la taille déclarée).
    const c = b.slice(); c[1_500_000] = 0;
    expect(await fileFingerprint(c)).toBe(await fileFingerprint(b));
  });
  it("correction BPM ×2 et décalage de grille marquent la grille comme manuelle", () => {
    const t = mkTrack("a", 87, "8A", 5);
    const d = withBpm(t.analysis!, 174, 150);
    expect(d.bpm).toBe(174);
    expect(d.beatgrid.manual).toBe(true);
    expect(d.beatgrid.segments[0]!.bpm).toBe(174);
    expect(d.beatgrid.downbeats[1]! - d.beatgrid.downbeats[0]!).toBeCloseTo((60 / 174) * 4, 2);
    const s = shiftGrid(t.analysis!, 0.02);
    expect(s.beatgrid.segments[0]!.startSec).toBeCloseTo(0.07, 3);
  });
});

describe("ambiguïté d'octave", () => {
  it("un tempo lent dont le double colle aussi bien est signalé", () => {
    // Grosse caisse réellement à 180 BPM, mais l'analyse a démarré à la moitié (90) : cas du demi-tempo.
    const env = onsetEnvelope(kickTrack(180, 0.1, 60), SR);
    const fit = refineGrid(env, 90);
    expect(octaveAmbiguous(env, fit)).toBe(true);
  });
  it("un tempo rapide n'est jamais signalé", () => {
    const env = onsetEnvelope(kickTrack(150, 0.1, 60), SR);
    expect(octaveAmbiguous(env, refineGrid(env, 150))).toBe(false);
  });
});
