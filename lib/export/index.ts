import type { DjSet, Track } from "../models";

export const DEFAULT_RENAME_TEMPLATE = "{n:02} - {artist} - {title} [{bpm} {camelot}]";

const FORBIDDEN = /[\\/:*?"<>|\x00-\x1f]/g;
export const sanitizeFileName = (s: string) => s.replace(FORBIDDEN, "-").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");

/** Applique un modèle : {n}, {n:02}, {artist}, {title}, {bpm}, {camelot}, {energy}, {genre}. */
export function renderName(template: string, t: Track, n: number): string {
  const a = t.analysis;
  const base = template
    .replace(/\{n(?::(\d+))?\}/g, (_, w) => String(n).padStart(w ? parseInt(w, 10) : 0, "0"))
    .replace("{artist}", t.artist || "Inconnu")
    .replace("{title}", t.title)
    .replace("{bpm}", a ? String(Math.round(a.bpm)) : "")
    .replace("{camelot}", a?.key ?? "")
    .replace("{energy}", a ? String(a.energy) : "")
    .replace("{genre}", t.genre);
  return sanitizeFileName(base);
}

export function renamePlan(tracks: Track[], template: string): Array<{ trackId: string; from: string; to: string }> {
  const used = new Set<string>();
  return tracks.map((t, i) => {
    const ext = t.fileName.includes(".") ? t.fileName.slice(t.fileName.lastIndexOf(".")) : "";
    let to = renderName(template, t, i + 1) + ext;
    while (used.has(to.toLowerCase())) to = to.replace(ext, ` (2)${ext}`);
    used.add(to.toLowerCase());
    return { trackId: t.id, from: t.fileName, to };
  });
}

/** M3U8 avec chemins RELATIFS au dossier de la playlist (`baseDir`). */
export function generateM3u8(tracks: Track[], baseDir: string, names?: Map<string, string>): string {
  const norm = (p: string) => p.replace(/\\/g, "/");
  const base = norm(baseDir).replace(/\/$/, "");
  const lines = ["#EXTM3U"];
  for (const t of tracks) {
    const full = norm(t.filePath);
    const rel = names?.get(t.id) ?? (full.toLowerCase().startsWith(base.toLowerCase() + "/") ? full.slice(base.length + 1) : t.fileName);
    lines.push(`#EXTINF:${Math.round(t.durationSec)},${t.artist} - ${t.title}`, rel);
  }
  return lines.join("\n") + "\n";
}

export interface SheetRow { n: number; title: string; artist: string; bpm: string; camelot: string; energy: string; cumulative: string; mix: string }

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const hms = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Lignes de la fiche de set : ordre, BPM, Camelot, énergie, temps cumulé, point de mix. */
export function setSheetRows(set: DjSet, byId: Map<string, Track>): SheetRow[] {
  let acc = 0;
  return set.trackIds.map((id, i) => {
    const t = byId.get(id)!;
    const tr = i > 0 ? set.transitions[i - 1] : undefined;
    const row: SheetRow = {
      n: i + 1, title: t.title, artist: t.artist,
      bpm: t.analysis ? t.analysis.bpm.toFixed(1) : "?", camelot: t.analysis?.key ?? "?", energy: t.analysis ? String(t.analysis.energy) : "?",
      cumulative: hms(acc),
      mix: tr ? `${tr.suggestedType} @ ${mmss(tr.mixPoint.aOutSec)} (${tr.mixPoint.beatsOverlap} t.) ${tr.badge === "red" ? "!!" : tr.badge === "orange" ? "!" : ""}` : "ouverture",
    };
    acc += t.durationSec;
    return row;
  });
}

/** Chemin complet : « C:\… », « C:/… », « \\serveur\… » ou « /… ». Un nom seul ou un chemin relatif n'est PAS complet. */
export const isAbsolutePath = (p: string) => /^([A-Za-z]:[\\/]|\\\\|\/)/.test(p);

/**
 * Prépare les morceaux pour le XML Rekordbox, qui retrouve les fichiers par leur chemin COMPLET.
 * Un morceau importé sans dossier racine n'a qu'un chemin relatif : on le complète avec le dossier saisi (même après coup).
 * `relative` = morceaux qui restent sans chemin complet (à bloquer ou signaler : Rekordbox les refuserait).
 */
export function resolveRoot(tracks: Track[], root?: string): { tracks: Track[]; relative: number } {
  const base = (root ?? "").trim().replace(/[\\/]+$/, "");
  let relative = 0;
  const out = tracks.map((t) => {
    if (isAbsolutePath(t.filePath)) return t;
    if (!base || !isAbsolutePath(base)) { relative++; return t; } // pas de dossier, ou dossier lui-même relatif (« ~/Music », « Music/Soiree »)
    return { ...t, filePath: `${base}/${t.filePath.replace(/^[\\/]+/, "")}` };
  });
  return { tracks: out, relative };
}
