import type { Track } from "./models";

export interface PlaylistEntry { path: string; label?: string; durationSec?: number }

/** Lit un .m3u / .m3u8 : une entrée par ligne de chemin, `#EXTINF` donne le libellé « artiste - titre ». */
export function parseM3u(text: string): PlaylistEntry[] {
  const out: PlaylistEntry[] = [];
  let label: string | undefined;
  let durationSec: number | undefined;
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const m = /^#EXTINF:(-?\d+)[^,]*,(.*)$/i.exec(line);
      if (m) { label = m[2]?.trim() || undefined; durationSec = Number(m[1]) > 0 ? Number(m[1]) : undefined; }
      continue;
    }
    out.push({ path: line, label, durationSec });
    label = undefined;
    durationSec = undefined;
  }
  return out;
}

const base = (p: string) => p.replace(/\\/g, "/").split("/").pop()!.toLowerCase();
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

const hash = (str: string) => { let h = 5381; for (const c of str) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36); };

/** Morceau « fiche » sans fichier audio : titre/artiste/durée viennent de la liste, pas d'analyse (BPM et tonalité inconnus). */
function placeholder(e: PlaylistEntry): Track {
  const fileName = base(e.path);
  const ext = fileName.includes(".") ? fileName.split(".").pop()! : "";
  const stem = fileName.replace(/\.[^.]+$/, "");
  const [artist, ...rest] = (e.label ?? stem).split(" - ");
  const id = `m3u-${hash(e.path.replace(/\\/g, "/").toLowerCase())}`;
  return {
    id, fingerprint: id, filePath: e.path, fileName, format: (["mp3", "wav", "flac", "aiff", "m4a"].includes(ext) ? ext : "mp3") as Track["format"],
    sampleRate: 44100, durationSec: e.durationSec ?? 0, sizeBytes: 0,
    title: rest.length ? rest.join(" - ") : artist!, artist: rest.length ? artist! : "", genre: "", rating: 0, cues: [], manualFields: [],
  };
}

/** Associe chaque entrée à un morceau de la bibliothèque (nom de fichier, sinon « artiste - titre ») ; sinon crée une fiche sans audio. */
export function matchPlaylist(entries: PlaylistEntry[], tracks: Track[]): { ordered: Track[]; created: Track[] } {
  const byFile = new Map(tracks.map((t) => [t.fileName.toLowerCase(), t]));
  const byLabel = new Map(tracks.map((t) => [norm(`${t.artist} - ${t.title}`), t]));
  const ordered: Track[] = [];
  const created: Track[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    let t = byFile.get(base(e.path)) ?? (e.label ? byLabel.get(norm(e.label)) : undefined);
    if (!t) { t = placeholder(e); if (!seen.has(t.id)) created.push(t); }
    if (!seen.has(t.id)) { seen.add(t.id); ordered.push(t); }
  }
  return { ordered, created };
}
