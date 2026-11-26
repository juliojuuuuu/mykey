import { onsetEnvelope, refineGrid } from "../lib/analysis/core.ts";
const SR = 44100;
function kick(bpm: number, offset: number, seconds: number) {
  const x = new Float32Array(SR * seconds), period = 60 / bpm;
  for (let t = offset; t < seconds - 0.3; t += period) { const i0 = Math.round(t * SR); for (let j = 0; j < SR * 0.25; j++) x[i0 + j]! += 0.8 * Math.sin(2 * Math.PI * 60 * (j / SR)) * Math.exp(-j / SR / 0.06); }
  return x;
}
for (const [bpm, off] of [[128.37, 0.123], [90.25, 0.2], [140, 0]] as const) {
  const env = onsetEnvelope(kick(bpm, off, 90), SR);
  const fit = refineGrid(env, bpm * 1.02);
  let peak = 0, pi = 0; for (let i = 0; i < 400; i++) if (env[i]! > peak) { peak = env[i]!; pi = i; }
  console.log(bpm, off, "→", fit.bpm.toFixed(3), fit.t0.toFixed(4), "ratio", fit.ratio.toFixed(2), "| premier pic env à", (pi * 0.005).toFixed(3));
}
console.log("--- clic à attaque franche (bruit 3 ms) ---");
function click(bpm: number, offset: number, seconds: number) {
  const x = new Float32Array(SR * seconds), period = 60 / bpm; let r = 3;
  for (let t = offset; t < seconds - 0.3; t += period) { const i0 = Math.round(t * SR); for (let j = 0; j < SR * 0.03; j++) { r = (r * 1664525 + 1013904223) >>> 0; x[i0 + j]! += 0.7 * ((r / 4294967296) * 2 - 1) * Math.exp(-j / SR / 0.003); } }
  return x;
}
for (const [bpm, off] of [[128.37, 0.123], [174, 0.05], [90.25, 0.2]] as const) {
  const fit = refineGrid(onsetEnvelope(click(bpm, off, 90), SR), bpm * 1.02);
  const per = 60 / bpm;
  console.log(bpm, "bpm", fit.bpm.toFixed(3), "erreur de phase", (((fit.t0 - off + per / 2 + per) % per) - per / 2).toFixed(4), "s");
}
for (const [bpm, off] of [[128.37, 0.123], [90.25, 0.2]] as const) {
  const fit = refineGrid(onsetEnvelope(kick(bpm, off, 90), SR), bpm * 1.02);
  const per = 60 / bpm;
  console.log("kick", bpm, "erreur de phase", (((fit.t0 - off + per / 2 + per) % per) - per / 2).toFixed(4), "s");
}
