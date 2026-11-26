/** Décodeur AIFF PCM minimal (16/24/32 bits entiers, big-endian) : Chrome ne sait pas lire l'AIFF. */
export interface DecodedPcm { channels: Float32Array[]; sampleRate: number; bitDepth: number }

/** Flottant 80 bits IEEE étendu (taux d'échantillonnage du chunk COMM). */
function readExtended(v: DataView, o: number): number {
  const exp = v.getUint16(o) & 0x7fff;
  const hi = v.getUint32(o + 2), lo = v.getUint32(o + 6);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  return (hi * 2 ** -31 + lo * 2 ** -63) * 2 ** (exp - 16383);
}

export function decodeAiff(buf: ArrayBuffer): DecodedPcm {
  const v = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 12 || tag(0) !== "FORM") throw new Error("pas un fichier AIFF");
  const kind = tag(8);
  if (kind === "AIFC") throw new Error("AIFF-C (compressé) non géré : convertis en AIFF PCM");
  if (kind !== "AIFF") throw new Error("pas un fichier AIFF");
  let nch = 0, frames = 0, bits = 0, sr = 0, dataOff = -1;
  for (let o = 12; o + 8 <= buf.byteLength; ) {
    const id = tag(o), size = v.getUint32(o + 4), body = o + 8;
    if (id === "COMM") { nch = v.getUint16(body); frames = v.getUint32(body + 2); bits = v.getUint16(body + 6); sr = readExtended(v, body + 8); }
    else if (id === "SSND") dataOff = body + 8 + v.getUint32(body); // saute offset + taille de bloc
    o = body + size + (size & 1); // chunks alignés sur 2 octets
  }
  if (!nch || dataOff < 0 || ![16, 24, 32].includes(bits)) throw new Error(`AIFF ${bits} bits non géré`);
  const bps = bits / 8;
  frames = Math.min(frames, Math.floor((buf.byteLength - dataOff) / (bps * nch)));
  const channels = Array.from({ length: nch }, () => new Float32Array(frames));
  const scale = 2 ** (bits - 1);
  for (let i = 0; i < frames; i++) for (let c = 0; c < nch; c++) {
    const o = dataOff + (i * nch + c) * bps;
    const s = bits === 16 ? v.getInt16(o) : bits === 24 ? ((v.getUint8(o) << 16) | (v.getUint8(o + 1) << 8) | v.getUint8(o + 2)) << 8 >> 8 : v.getInt32(o);
    channels[c]![i] = s / scale;
  }
  return { channels, sampleRate: Math.round(sr), bitDepth: bits };
}
