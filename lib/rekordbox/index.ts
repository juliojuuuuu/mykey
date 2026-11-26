/**
 * Génération / lecture du "rekordbox XML format".
 *
 * Source : spécification officielle AlphaTheta, xml_format_list.pdf
 * (https://cdn.rekordbox.com/files/20200410160904/xml_format_list.pdf), relue en entier.
 * Le PDF fixe les noms d'éléments/attributs et leurs types. Il NE détaille PAS les valeurs
 * suivantes, reprises des conventions des exports Rekordbox réels (à valider avec sample/rekordbox.xml) :
 *   - POSITION_MARK Type : 0 = cue, 4 = loop ; Num : 0..7 = hot cue A..H, -1 = memory cue
 *   - POSITION_MARK Red/Green/Blue : couleur d'un hot cue
 *   - Rating : 0, 51, 102, 153, 204, 255 ; Colour : "0xRRGGBB"
 */
import { XMLParser } from "fast-xml-parser";
import type { AudioFormat, Cue, DjSet, Track } from "../models";
import { beatDurationAt } from "../cues";

export const RB_VERSION = "1.0.0";

const KIND: Record<AudioFormat, string> = {
  mp3: "MP3 File", wav: "WAV File", flac: "FLAC File", aiff: "AIFF File", m4a: "M4A File", alac: "M4A File",
};

export function energyColour(e: number): string {
  if (e <= 3) return "0x0000FF"; // froid : bleu
  if (e <= 5) return "0x25FDE9"; // turquoise
  if (e <= 7) return "0xFFA500"; // orange
  return "0xFF0000"; // chaud : rouge
}

export function energyBucket(e: number): "Calme" | "Moyen" | "Chaud" {
  return e <= 3 ? "Calme" : e <= 7 ? "Moyen" : "Chaud";
}

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Chemin local → URI file://localhost/ encodée. */
export function pathToLocation(p: string): string {
  const unix = p.replace(/\\/g, "/");
  const body = unix.startsWith("/") ? unix.slice(1) : unix;
  return "file://localhost/" + body.split("/").map((s) => encodeURIComponent(s).replace(/%3A$/i, ":")).join("/");
}

export function locationToPath(loc: string): string {
  const body = decodeURIComponent(loc.replace(/^file:\/\/localhost\//i, "").replace(/^file:\/\/\//i, ""));
  return /^[A-Za-z]:/.test(body) ? body : "/" + body;
}

const f = (n: number, d = 3) => n.toFixed(d);

export function formatComment(t: Track, template = "{camelot} | E{energy} | {bpm}"): string {
  const a = t.analysis;
  return template
    .replace("{camelot}", a?.key ?? "")
    .replace("{energy}", a ? String(a.energy) : "")
    .replace("{bpm}", a ? String(Math.round(a.bpm)) : "");
}

function ratingValue(r: number) { return r * 51; }

function marksXml(t: Track): string {
  const out: string[] = [];
  const a = t.analysis;
  for (const c of t.cues) {
    const isLoop = c.kind === "loop";
    const num = c.kind === "hot" ? c.slot : -1;
    const col = c.kind === "hot" && c.color ? ` Red="${c.color.r}" Green="${c.color.g}" Blue="${c.color.b}"` : "";
    const end = isLoop ? ` End="${f(c.endSec ?? c.startSec + (a ? 8 * beatDurationAt(a, c.startSec) : 4))}"` : "";
    out.push(`      <POSITION_MARK Name="${esc(c.name)}" Type="${isLoop ? 4 : 0}" Start="${f(c.startSec)}"${end} Num="${num}"${col}/>`);
  }
  return out.join("\n");
}

function tempoXml(t: Track): string {
  const g = t.analysis?.beatgrid;
  if (!g) return "";
  return g.segments
    .map((s) => `      <TEMPO Inizio="${f(s.startSec)}" Bpm="${f(s.bpm, 2)}" Metro="4/4" Battito="${s.beatInBar}"/>`)
    .join("\n");
}

export function trackXml(t: Track, id: number, commentTemplate?: string): string {
  const a = t.analysis;
  const attrs = [
    `TrackID="${id}"`,
    `Name="${esc(t.title)}"`,
    `Artist="${esc(t.artist)}"`,
    `Genre="${esc(t.genre)}"`,
    `Kind="${KIND[t.format]}"`,
    `Size="${t.sizeBytes}"`,
    `TotalTime="${Math.round(t.durationSec)}"`,
    `AverageBpm="${f(a?.bpm ?? 0, 2)}"`,
    `SampleRate="${t.sampleRate}"`,
    `Comments="${esc(formatComment(t, commentTemplate))}"`,
    `Rating="${ratingValue(t.rating)}"`,
    `Location="${pathToLocation(t.filePath)}"`,
    `Tonality="${a?.key ?? ""}"`,
  ];
  if (a) attrs.push(`Colour="${energyColour(a.energy)}"`);
  const inner = [tempoXml(t), marksXml(t)].filter(Boolean).join("\n");
  return `    <TRACK ${attrs.join(" ")}>\n${inner}\n    </TRACK>`;
}

export interface PlaylistTree { name: string; children?: PlaylistTree[]; trackIds?: string[] }

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").trim() || "Sans nom";

export function buildPlaylistTree(tracks: Track[], sets: DjSet[], o: { set: boolean; byBpm: boolean; byKey: boolean; byEnergy: boolean; bpmBucketWidth: number }): PlaylistTree[] {
  const roots: PlaylistTree[] = [];
  const analysed = tracks.filter((t) => t.analysis);
  if (o.set && sets.length) {
    roots.push({ name: "SETS", children: sets.map((s) => ({ name: safeName(s.name), trackIds: s.trackIds })) });
  }
  if (o.byBpm) {
    const w = o.bpmBucketWidth;
    const buckets = new Map<number, string[]>();
    for (const t of analysed) {
      const b = Math.floor(t.analysis!.bpm / w) * w;
      buckets.set(b, [...(buckets.get(b) ?? []), t.id]);
    }
    roots.push({ name: "BPM", children: [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([b, ids]) => ({ name: `${b}-${b + w}`, trackIds: ids })) });
  }
  if (o.byKey) {
    const m = new Map<string, string[]>();
    for (const t of analysed) m.set(t.analysis!.key, [...(m.get(t.analysis!.key) ?? []), t.id]);
    const sorted = [...m.entries()].sort((a, b) => parseInt(a[0]) - parseInt(b[0]) || a[0].localeCompare(b[0]));
    roots.push({ name: "KEY", children: sorted.map(([k, ids]) => ({ name: k, trackIds: ids })) });
  }
  if (o.byEnergy) {
    const m = new Map<string, string[]>();
    for (const t of analysed) {
      const k = energyBucket(t.analysis!.energy);
      m.set(k, [...(m.get(k) ?? []), t.id]);
    }
    roots.push({ name: "ENERGIE", children: (["Chaud", "Moyen", "Calme"] as const).filter((k) => m.has(k)).map((k) => ({ name: k, trackIds: m.get(k)! })) });
  }
  return roots;
}

function nodeXml(n: PlaylistTree, idOf: Map<string, number>, indent: string): string {
  if (n.children) {
    return `${indent}<NODE Type="0" Name="${esc(n.name)}" Count="${n.children.length}">\n${n.children.map((c) => nodeXml(c, idOf, indent + "  ")).join("\n")}\n${indent}</NODE>`;
  }
  const ids = (n.trackIds ?? []).map((id) => idOf.get(id)).filter((x): x is number => x !== undefined);
  return `${indent}<NODE Type="1" Name="${esc(n.name)}" KeyType="0" Entries="${ids.length}">\n${ids.map((i) => `${indent}  <TRACK Key="${i}"/>`).join("\n")}\n${indent}</NODE>`;
}

export interface WriteOptions {
  commentTemplate?: string;
  playlists?: { set: boolean; byBpm: boolean; byKey: boolean; byEnergy: boolean; bpmBucketWidth: number };
}

export function generateRekordboxXml(tracks: Track[], sets: DjSet[] = [], o: WriteOptions = {}): string {
  const idOf = new Map<string, number>();
  tracks.forEach((t, i) => idOf.set(t.id, i + 1));
  const tree = buildPlaylistTree(tracks, sets, o.playlists ?? { set: true, byBpm: true, byKey: true, byEnergy: true, bpmBucketWidth: 5 });
  return [
    `<?xml version="1.0" encoding="UTF-8" ?>`,
    `<DJ_PLAYLISTS Version="${RB_VERSION}">`,
    `  <PRODUCT Name="MyKey" Version="0.1.0" Company="MyKey"/>`,
    `  <COLLECTION Entries="${tracks.length}">`,
    tracks.map((t) => trackXml(t, idOf.get(t.id)!, o.commentTemplate)).join("\n"),
    `  </COLLECTION>`,
    `  <PLAYLISTS>`,
    `    <NODE Type="0" Name="ROOT" Count="${tree.length}">`,
    tree.map((n) => nodeXml(n, idOf, "      ")).join("\n"),
    `    </NODE>`,
    `  </PLAYLISTS>`,
    `</DJ_PLAYLISTS>`,
    ``,
  ].join("\n");
}

// ───────── Lecture ─────────
export interface ParsedMark { name: string; type: number; start: number; end?: number; num: number; color?: { r: number; g: number; b: number } }
export interface ParsedTempo { inizio: number; bpm: number; metro: string; battito: number }
export interface ParsedTrack {
  trackId: number; name: string; artist: string; genre: string; kind: string; size: number;
  totalTime: number; averageBpm: number; sampleRate: number; comments: string; rating: number;
  location: string; path: string; tonality: string; colour: string; tempos: ParsedTempo[]; marks: ParsedMark[];
}
export interface ParsedNode { name: string; type: 0 | 1; children: ParsedNode[]; keys: number[] }
export interface ParsedLibrary { version: string; tracks: ParsedTrack[]; root: ParsedNode | null }

const num = (v: unknown, d = 0) => (v === undefined || v === "" ? d : Number(v));

export function parseRekordboxXml(xml: string): ParsedLibrary {
  const p = new XMLParser({
    ignoreAttributes: false, attributeNamePrefix: "", parseAttributeValue: false, parseTagValue: false,
    isArray: (name) => ["TRACK", "TEMPO", "POSITION_MARK", "NODE"].includes(name),
  });
  const doc = p.parse(xml)?.DJ_PLAYLISTS;
  if (!doc) throw new Error("Pas un fichier rekordbox XML (DJ_PLAYLISTS absent)");
  const tracks: ParsedTrack[] = (doc.COLLECTION?.TRACK ?? []).map((t: any): ParsedTrack => ({
    trackId: num(t.TrackID), name: t.Name ?? "", artist: t.Artist ?? "", genre: t.Genre ?? "", kind: t.Kind ?? "",
    size: num(t.Size), totalTime: num(t.TotalTime), averageBpm: num(t.AverageBpm), sampleRate: num(t.SampleRate),
    comments: t.Comments ?? "", rating: num(t.Rating), location: t.Location ?? "", path: t.Location ? locationToPath(t.Location) : "",
    tonality: t.Tonality ?? "", colour: t.Colour ?? "",
    tempos: (t.TEMPO ?? []).map((x: any) => ({ inizio: num(x.Inizio), bpm: num(x.Bpm), metro: x.Metro ?? "4/4", battito: num(x.Battito, 1) })),
    marks: (t.POSITION_MARK ?? []).map((m: any): ParsedMark => ({
      name: m.Name ?? "", type: num(m.Type), start: num(m.Start), end: m.End !== undefined ? num(m.End) : undefined, num: num(m.Num, -1),
      color: m.Red !== undefined ? { r: num(m.Red), g: num(m.Green), b: num(m.Blue) } : undefined,
    })),
  }));
  const toNode = (n: any): ParsedNode => ({
    name: n.Name ?? "", type: Number(n.Type) === 1 ? 1 : 0,
    children: (n.NODE ?? []).map(toNode), keys: (n.TRACK ?? []).map((k: any) => num(k.Key)),
  });
  const rootRaw = doc.PLAYLISTS?.NODE?.[0];
  return { version: doc.Version ?? "", tracks, root: rootRaw ? toNode(rootRaw) : null };
}

// ───────── Import d'une collection existante ─────────
export function marksToCues(marks: ParsedMark[]): Cue[] {
  return marks
    .filter((m) => m.type === 0 || m.type === 4)
    .map((m, i): Cue => ({
      id: `rb-${i}-${Math.round(m.start * 1000)}`,
      kind: m.type === 4 ? "loop" : m.num >= 0 ? "hot" : "memory",
      name: m.name, startSec: m.start, endSec: m.end, slot: m.num >= 0 ? m.num : -1, color: m.color, origin: "imported",
    }));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Trouve le morceau de la bibliothèque correspondant à un morceau Rekordbox (chemin, sinon artiste+titre+durée). */
export function matchTrack(rb: ParsedTrack, library: Track[]): Track | undefined {
  const byPath = library.find((t) => t.filePath.replace(/\\/g, "/").toLowerCase() === rb.path.replace(/\\/g, "/").toLowerCase());
  if (byPath) return byPath;
  return library.find((t) => norm(t.title) === norm(rb.name) && norm(t.artist) === norm(rb.artist) && Math.abs(t.durationSec - rb.totalTime) <= 2);
}
