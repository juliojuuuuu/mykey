import { describe, expect, it } from "vitest";
import { decodeAiff } from "../lib/analysis/aiff";

/** Fabrique un AIFF PCM 16 bits stéréo. */
function makeAiff(sr: number, L: number[], R: number[], bits: 16 | 24 = 16): ArrayBuffer {
  const bps = bits / 8, n = L.length, data = new DataView(new ArrayBuffer(n * 2 * bps));
  for (let i = 0; i < n; i++) [L[i]!, R[i]!].forEach((x, c) => {
    const v = Math.round(x * (2 ** (bits - 1) - 1)), o = (i * 2 + c) * bps;
    if (bits === 16) data.setInt16(o, v); else { data.setUint8(o, (v >> 16) & 255); data.setUint8(o + 1, (v >> 8) & 255); data.setUint8(o + 2, v & 255); }
  });
  const e = Math.floor(Math.log2(sr));
  const comm = new DataView(new ArrayBuffer(26));
  [..."COMM"].forEach((ch, i) => comm.setUint8(i, ch.charCodeAt(0)));
  comm.setUint32(4, 18); comm.setUint16(8, 2); comm.setUint32(10, n); comm.setUint16(14, bits);
  comm.setUint16(16, 16383 + e); comm.setUint32(18, Math.round((sr / 2 ** e) * 2 ** 31) >>> 0);
  const ssnd = new DataView(new ArrayBuffer(16));
  [..."SSND"].forEach((ch, i) => ssnd.setUint8(i, ch.charCodeAt(0)));
  ssnd.setUint32(4, 8 + data.byteLength);
  const total = 12 + 26 + 16 + data.byteLength;
  const out = new Uint8Array(total), head = new DataView(out.buffer);
  [..."FORM"].forEach((ch, i) => out[i] = ch.charCodeAt(0)); head.setUint32(4, total - 8);
  [..."AIFF"].forEach((ch, i) => out[8 + i] = ch.charCodeAt(0));
  out.set(new Uint8Array(comm.buffer), 12); out.set(new Uint8Array(ssnd.buffer), 38); out.set(new Uint8Array(data.buffer), 54);
  return out.buffer;
}

describe("décodeur AIFF", () => {
  it("relit 16 bits : fréquence, canaux, valeurs", () => {
    const d = decodeAiff(makeAiff(44100, [0, 0.5, -0.5, 1], [0.25, -0.25, 0, -1]));
    expect(d.sampleRate).toBe(44100);
    expect(d.bitDepth).toBe(16);
    expect(d.channels).toHaveLength(2);
    expect(d.channels[0]![1]).toBeCloseTo(0.5, 3);
    expect(d.channels[1]![3]).toBeCloseTo(-1, 3);
  });
  it("relit 24 bits négatifs correctement (extension de signe)", () => {
    const d = decodeAiff(makeAiff(48000, [-0.5, 0.5], [0.1, -0.1], 24));
    expect(d.sampleRate).toBe(48000);
    expect(d.channels[0]![0]).toBeCloseTo(-0.5, 4);
    expect(d.channels[1]![1]).toBeCloseTo(-0.1, 4);
  });
  it("refuse proprement un fichier qui n'est pas un AIFF", () => {
    expect(() => decodeAiff(new Uint8Array(40).buffer)).toThrow(/AIFF/);
  });
});
