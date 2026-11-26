/**
 * Import d'une collection Rekordbox existante (rekordbox.xml exporté par Rekordbox) :
 * morceaux de la COLLECTION + arborescence PLAYLISTS. Pur : aucun accès disque ni réseau.
 */
import { XMLParser } from "fast-xml-parser";
import type { AudioFormat, DjSet, Track } from "../models";
import { toCamelot } from "../camelot";
import { buildTransitions, DEFAULT_RULES } from "../sequencer";
import { marksToCues, type ParsedMark } from "./index";

export interface RbTrack {
  trackId: number; title: string; artist: string; genre: string; bpm: number; tonality: string;
  durationSec: number; rating: 0 | 1 | 2 | 3 | 4 | 5; comment: string; path: string; sampleRate: number; sizeBytes: number; kind: string;
  marks: ParsedMark[];
}
/** Une liste de lecture à plat : « Dossier / Sous-dossier / Liste », clés = TrackID dans l'ordre. */
export interface RbPlaylist { name: string; keys: number[] }
export interface RbCollection { tracks: RbTrack[]; playlists: RbPlaylist[] }

const n = (v: unknown, d = 0) => { const x = Number(v); return v === undefined || v === "" || !Number.isFinite(x) ? d : x; };
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const safeDecode = (x: string) => { try { return decodeURIComponent(x); } catch { return x; } };

/** `file://localhost/C:/Musique/a%20b.mp3` → `C:/Musique/a b.mp3` ; `file://localhost/Users/x/a.mp3` → `/Users/x/a.mp3`. */
export function locationToLocalPath(loc: string): string {
  if (!loc) return "";
  const body = safeDecode(loc.replace(/^file:\/\/(localhost)?/i, ""));
  return /^\/[A-Za-z]:/.test(body) ? body.slice(1) : body.startsWith("/") ? body : /^[A-Za-z]:/.test(body) ? body : "/" + body;
}

export function parseCollection(xml: string): RbCollection {
  if (!xml || !xml.trim()) throw new Error("Le fichier est vide.");
  let doc: any;
  try {
    const top = new XMLParser({
      ignoreAttributes: false, attributeNamePrefix: "", parseAttributeValue: false, parseTagValue: false,
      isArray: (name) => name === "TRACK" || name === "NODE" || name === "POSITION_MARK",
    }).parse(xml);
    doc = top?.DJ_PLAYLISTS === "" ? {} : top?.DJ_PLAYLISTS; // balise vide : collection vide
  } catch {
    throw new Error("Ce fichier n'est pas un XML lisible.");
  }
  if (!doc || typeof doc !== "object") throw new Error("Ce n'est pas un fichier rekordbox.xml (balise DJ_PLAYLISTS introuvable). Dans Rekordbox : Fichier → Exporter la collection au format xml.");

  const tracks: RbTrack[] = (doc.COLLECTION?.TRACK ?? []).map((t: any): RbTrack => ({
    trackId: n(t.TrackID, -1), title: s(t.Name), artist: s(t.Artist), genre: s(t.Genre),
    bpm: n(t.AverageBpm), tonality: s(t.Tonality), durationSec: n(t.TotalTime),
    rating: Math.max(0, Math.min(5, Math.round(n(t.Rating) / 51))) as RbTrack["rating"],
    comment: s(t.Comments), path: locationToLocalPath(s(t.Location)), sampleRate: n(t.SampleRate, 44100), sizeBytes: n(t.Size), kind: s(t.Kind),
    marks: (t.POSITION_MARK ?? []).map((m: any): ParsedMark => ({
      name: s(m.Name), type: n(m.Type), start: n(m.Start), end: m.End !== undefined ? n(m.End) : undefined, num: n(m.Num, -1),
      color: m.Red !== undefined ? { r: n(m.Red), g: n(m.Green), b: n(m.Blue) } : undefined,
    })),
  }));

  const playlists: RbPlaylist[] = [];
  const walk = (node: any, path: string[]) => {
    const here = [...path, s(node.Name).trim() || "Sans nom"];
    if (Number(node.Type) === 1) {
      const keys = (node.TRACK ?? []).map((k: any) => n(k.Key, -1)).filter((k: number) => k >= 0);
      if (keys.length) playlists.push({ name: here.join(" / "), keys });
    } else for (const c of node.NODE ?? []) walk(c, here);
  };
  // Le noeud racine (« ROOT ») n'est pas un dossier de l'utilisateur : on part de ses enfants.
  for (const root of doc.PLAYLISTS?.NODE ?? []) for (const c of root.NODE ?? []) walk(c, []);

  return { tracks, playlists };
}

// ───────── Rattachement à la bibliothèque ─────────
const baseName = (p: string) => p.replace(/\\/g, "/").split("/").pop()!.toLowerCase();
const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const hash = (str: string) => { let h = 5381; for (const c of str) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36); };
const FORMATS = ["mp3", "wav", "flac", "aiff", "m4a"] as const;

export interface CollectionMatch {
  /** TrackID Rekordbox → morceau MyKey (existant ou nouvelle fiche). */
  byRbId: Map<number, Track>;
  /** Fiches sans audio à ajouter (les morceaux déjà connus ne sont jamais modifiés). */
  created: Track[];
  existing: number;
  /** Morceaux sans chemin de fichier dans le XML. */
  noPath: number;
}

function placeholder(r: RbTrack): Track {
  const fileName = baseName(r.path) || `${r.artist} - ${r.title}`;
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase() ?? "";
  const id = `rb-${hash(r.path ? r.path.replace(/\\/g, "/").toLowerCase() : `${norm(r.artist)}|${norm(r.title)}|${Math.round(r.durationSec)}`)}`;
  const key = toCamelot(r.tonality);
  return {
    id, fingerprint: id, filePath: r.path, fileName, format: ((FORMATS as readonly string[]).includes(ext) ? ext : "mp3") as AudioFormat,
    sampleRate: r.sampleRate, durationSec: r.durationSec, sizeBytes: r.sizeBytes,
    title: r.title || fileName.replace(/\.[^.]+$/, ""), artist: r.artist, genre: r.genre, rating: r.rating,
    ...(r.comment ? { comment: r.comment } : {}),
    // Pas d'analyse (ses champs exigent forme d'onde, grille, sections) : BPM et tonalité du XML vont dans les « tags ».
    ...(r.bpm > 0 ? { tagBpm: r.bpm } : {}), ...(key ? { tagKey: key } : {}),
    cues: marksToCues(r.marks), manualFields: [], importedFromRekordboxId: String(r.trackId),
  };
}

export function matchCollection(parsed: RbCollection, library: Track[]): CollectionMatch {
  const byFile = new Map<string, Track>();
  const byLabel = new Map<string, Track>();
  for (const t of library) {
    const f = t.fileName.toLowerCase(); if (!byFile.has(f)) byFile.set(f, t);
    const l = `${norm(t.artist)}|${norm(t.title)}`; if (!byLabel.has(l)) byLabel.set(l, t);
  }
  const byRbId = new Map<number, Track>();
  const created = new Map<string, Track>();
  let existing = 0, noPath = 0;
  for (const r of parsed.tracks) {
    if (!r.path) noPath++;
    const f = baseName(r.path);
    const label = `${norm(r.artist)}|${norm(r.title)}`;
    const known = (f ? byFile.get(f) : undefined) ?? (r.title ? byLabel.get(label) : undefined);
    if (known) { existing++; byRbId.set(r.trackId, known); continue; }
    const p = placeholder(r);
    const dup = created.get(p.id);
    if (!dup) created.set(p.id, p);
    byRbId.set(r.trackId, dup ?? p);
  }
  const createdList = [...created.values()];
  return { byRbId, created: createdList, existing, noPath };
}

/** Une liste → un set « Dossier / Liste ». `only` = positions (dans `parsed.playlists`) à importer ; sans lui, toutes. */
export function playlistsToSets(parsed: RbCollection, matched: CollectionMatch, only?: number[]): DjSet[] {
  const wanted = only ? new Set(only) : null;
  const date = new Date().toISOString().slice(0, 10);
  const out: DjSet[] = [];
  parsed.playlists.forEach((pl, i) => {
    if (wanted && !wanted.has(i)) return;
    const seen = new Set<string>();
    const ordered: Track[] = [];
    for (const k of pl.keys) {
      const t = matched.byRbId.get(k);
      if (t && !seen.has(t.id)) { seen.add(t.id); ordered.push(t); }
    }
    if (!ordered.length) return;
    const rules = DEFAULT_RULES;
    out.push({ id: `rb-set-${hash(pl.name)}`, name: pl.name, date, trackIds: ordered.map((t) => t.id), transitions: buildTransitions(ordered, rules), rules }); // sans recherche de « ponts » (quadratique : trop lent sur de grosses listes ; morceaux sans analyse)
  });
  return out;
}
