import type { AudioFormat, DeviceProfile, Track } from "../models";

/**
 * Profils indicatifs, d'après les spécifications publiques des fabricants.
 * À VÉRIFIER pour ton matériel et ta version de firmware : les valeurs sont modifiables dans data/settings.json.
 */
export const DEVICE_PROFILES: DeviceProfile[] = [
  { id: "cdj-2000nxs2", label: "CDJ-2000NXS2", formats: ["mp3", "aiff", "wav", "m4a", "alac"], sampleRates: [44100, 48000, 88200, 96000], maxBitDepth: 24, fileSystems: ["FAT32", "HFS+"], maxPathLength: 255, forbiddenChars: '\\/:*?"<>|' },
  { id: "cdj-3000", label: "CDJ-3000", formats: ["mp3", "aiff", "wav", "m4a", "alac", "flac"], sampleRates: [44100, 48000, 88200, 96000], maxBitDepth: 24, fileSystems: ["FAT32", "exFAT", "HFS+"], maxPathLength: 255, forbiddenChars: '\\/:*?"<>|' },
  { id: "xdj-rx3", label: "XDJ-RX3", formats: ["mp3", "aiff", "wav", "m4a", "alac", "flac"], sampleRates: [44100, 48000, 88200, 96000], maxBitDepth: 24, fileSystems: ["FAT32", "exFAT", "HFS+"], maxPathLength: 255, forbiddenChars: '\\/:*?"<>|' },
  { id: "xdj-xz", label: "XDJ-XZ", formats: ["mp3", "aiff", "wav", "m4a", "alac", "flac"], sampleRates: [44100, 48000, 88200, 96000], maxBitDepth: 24, fileSystems: ["FAT32", "exFAT", "HFS+"], maxPathLength: 255, forbiddenChars: '\\/:*?"<>|' },
];

export type IssueLevel = "error" | "warning";
export interface DeviceIssue { trackId: string; level: IssueLevel; message: string }

export function checkTracks(tracks: Track[], p: DeviceProfile): DeviceIssue[] {
  const issues: DeviceIssue[] = [];
  const bad = new RegExp(`[${p.forbiddenChars.replace(/[\\\]^-]/g, "\\$&")}]`);
  for (const t of tracks) {
    const add = (level: IssueLevel, message: string) => issues.push({ trackId: t.id, level, message });
    if (!p.formats.includes(t.format as AudioFormat)) add("error", `Format ${t.format.toUpperCase()} non supporté par ${p.label}`);
    if (t.sampleRate && !p.sampleRates.includes(t.sampleRate)) add("error", `Fréquence ${t.sampleRate} Hz non supportée par ${p.label}`);
    if (t.bitDepth && t.bitDepth > p.maxBitDepth) add("error", `${t.bitDepth} bits > ${p.maxBitDepth} bits max`);
    if (t.filePath.length > p.maxPathLength) add("error", `Chemin trop long (${t.filePath.length} > ${p.maxPathLength})`);
    if (bad.test(t.fileName)) add("error", `Nom de fichier avec caractère interdit (${p.forbiddenChars})`);
    if (/[^\x00-\x7F]/.test(t.fileName)) add("warning", "Caractères non ASCII dans le nom : risque d'affichage incorrect sur certaines platines");
    if (t.analysis?.needsReview) add("warning", "Analyse à vérifier (BPM ou tonalité peu fiable)");
  }
  return issues;
}

export interface SpaceCheck { neededBytes: number; freeBytes?: number; ok: boolean | null }
export function checkSpace(tracks: Track[], freeBytes?: number): SpaceCheck {
  const neededBytes = tracks.reduce((n, t) => n + t.sizeBytes, 0);
  return { neededBytes, freeBytes, ok: freeBytes === undefined ? null : neededBytes <= freeBytes };
}

export const FILESYSTEM_REMINDER = (p: DeviceProfile) =>
  `Formater la clé en ${p.fileSystems.filter((f) => f !== "HFS+").join(" ou ")} (${p.label}). Une clé NTFS n'est pas lue par les platines Pioneer.`;

/** Comparaison de deux versions d'une clé : ce qu'il faut copier, ce qui a changé, ce qui a disparu. */
export function diffUsb(before: Array<{ path: string; size: number }>, after: Array<{ path: string; size: number }>) {
  const b = new Map(before.map((f) => [f.path, f.size]));
  const a = new Map(after.map((f) => [f.path, f.size]));
  return {
    toCopy: after.filter((f) => !b.has(f.path)),
    changed: after.filter((f) => b.has(f.path) && b.get(f.path) !== f.size),
    removed: before.filter((f) => !a.has(f.path)),
  };
}

/** Historique des sets : titres déjà joués au même endroit. */
export function replayAlerts(history: Array<{ venue: string; date: string; trackIds: string[] }>, venue: string, trackIds: string[]): Array<{ trackId: string; date: string }> {
  const out: Array<{ trackId: string; date: string }> = [];
  for (const h of history) {
    if (h.venue.trim().toLowerCase() !== venue.trim().toLowerCase()) continue;
    for (const id of trackIds) if (h.trackIds.includes(id)) out.push({ trackId: id, date: h.date });
  }
  return out;
}
