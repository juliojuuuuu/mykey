/** Préparer une clé USB : place disponible et contrôles « avant de partir ». Pur, sans accès disque ; ne convertit ni ne copie rien. */
import type { DjSet, Track } from "./models";
import { isAbsolutePath } from "./export";

/** Capacités vendues (Go, décimaux : 1 Go = 1 000 000 000 octets, comme sur l'emballage). */
export const USB_CAPACITIES_GB = [8, 16, 32, 64, 128, 256, 512, 1000];
/** Part de la clé gardée libre : la clé formatée offre un peu moins que l'étiquette, et Rekordbox ajoute sa base. */
export const DEFAULT_MARGIN = 0.08;
const FAT32_MAX_FILE = 4294967295; // 4 Gio - 1 octet
const FAT32_PRACTICAL_TRACKS = 1000;
const GO = 1e9;
const FORBIDDEN = /[\\/:*?"<>|]/;

export interface UsbOptions { margin?: number; fileSystem?: "FAT32" | "exFAT" }
export interface UsbPlan {
  totalBytes: number; usableBytes: number; fitsCount: number; overflow: Track[]; percentUsed: number;
  byFormat: Record<"mp3" | "flac" | "wav" | "aiff" | "m4a" | "alac", number>;
  warnings: string[];
}

const fmtGo = (b: number) => `${(b / GO).toFixed(1).replace(".", ",")} Go`;

/**
 * Calcule ce qui tient sur la clé, dans l'ordre reçu : on garde les premiers morceaux tant que la place utile (capacité moins marge) suffit,
 * les suivants vont dans `overflow`. `percentUsed` peut dépasser 100.
 */
export function usbPlan(tracks: Track[], capacityGB: number, opts: UsbOptions = {}): UsbPlan {
  const margin = Math.min(Math.max(opts.margin ?? DEFAULT_MARGIN, 0), 0.5);
  const valid = Number.isFinite(capacityGB) && capacityGB > 0;
  const usableBytes = valid ? capacityGB * GO * (1 - margin) : 0;
  const byFormat = { mp3: 0, flac: 0, wav: 0, aiff: 0, m4a: 0, alac: 0 };
  const warnings: string[] = [];
  const overflow: Track[] = [];
  let totalBytes = 0, kept = 0, full = false, big = 0;
  for (const t of tracks) {
    totalBytes += t.sizeBytes;
    byFormat[t.format] = (byFormat[t.format] ?? 0) + t.sizeBytes;
    if (t.sizeBytes > FAT32_MAX_FILE) big++;
    if (valid && (full || kept + t.sizeBytes > usableBytes)) { full = true; overflow.push(t); } else kept += t.sizeBytes;
  }
  const percentUsed = usableBytes > 0 ? (totalBytes / usableBytes) * 100 : 0;
  const fat32 = (opts.fileSystem ?? "FAT32") === "FAT32";
  if (!valid) warnings.push("Indique la taille de ta clé en Go (par exemple 64).");
  else if (overflow.length) warnings.push(`${overflow.length} morceau(x) ne tiennent pas : il manque ${fmtGo(totalBytes - kept)} sur la place utile (${fmtGo(usableBytes)}, après une marge de ${Math.round(margin * 100)} % pour la base de Rekordbox).`);
  const heavy = byFormat.wav + byFormat.aiff;
  if (heavy > 1 * GO && heavy > totalBytes * 0.3) warnings.push(`Les fichiers WAV/AIFF prennent ${fmtGo(heavy)} (environ 10 Mo la minute). Des FLAC ou des MP3 320 prendraient beaucoup moins de place. MyKey ne convertit rien : à toi de décider.`);
  if (fat32 && tracks.length > FAT32_PRACTICAL_TRACKS) warnings.push(`Plus de ${FAT32_PRACTICAL_TRACKS} morceaux sur une clé FAT32 : les platines deviennent lentes à lire. Préfère exFAT si ta platine le permet, ou sépare en plusieurs clés.`);
  if (fat32 && big) warnings.push(`${big} fichier(s) dépassent 4 Go : impossible à copier sur une clé FAT32. Formate en exFAT ou retire-les.`);
  return { totalBytes, usableBytes, fitsCount: tracks.length - overflow.length, overflow, percentUsed, byFormat, warnings };
}

export interface PretripCheck { level: "ok" | "warn" | "bad"; text: string; count: number; trackIds: string[] }

/**
 * Contrôles « avant de partir ». `tracks` = les morceaux à exporter, avec leurs chemins déjà complétés (resolveRoot).
 * `set` (optionnel) : les morceaux du set qui ne sont pas dans `tracks` sont signalés.
 */
export function pretrip(tracks: Track[], set?: DjSet): PretripCheck[] {
  const rel: string[] = [], noAudio: string[] = [], noAnalysis: string[] = [], review: string[] = [], badName: string[] = [];
  const byFp = new Map<string, string[]>(), byName = new Map<string, string[]>();
  for (const t of tracks) {
    if (t.sizeBytes === 0 && !t.analysis) noAudio.push(t.id); // fiche issue d'une liste : pas de fichier à copier
    else if (!isAbsolutePath(t.filePath)) rel.push(t.id);
    if (!t.analysis && t.sizeBytes > 0) noAnalysis.push(t.id);
    if (t.analysis?.needsReview) review.push(t.id);
    if (FORBIDDEN.test(t.fileName) || /[^\x20-\x7E]/.test(t.fileName)) badName.push(t.id);
    const fp = t.analysis?.audioFingerprint, nm = t.fileName.toLowerCase();
    if (fp) (byFp.get(fp) ?? byFp.set(fp, []).get(fp)!).push(t.id);
    (byName.get(nm) ?? byName.set(nm, []).get(nm)!).push(t.id);
  }
  const dup = new Set<string>();
  for (const m of [byFp, byName]) for (const ids of m.values()) if (ids.length > 1) ids.forEach((i) => dup.add(i));
  const missing = set ? (() => { const have = new Set(tracks.map((t) => t.id)); return set.trackIds.filter((i) => !have.has(i)); })() : [];
  const mk = (ids: string[], level: "warn" | "bad", okText: string, text: (n: number) => string): PretripCheck =>
    ({ level: ids.length ? level : "ok", text: ids.length ? text(ids.length) : okText, count: ids.length, trackIds: ids });
  const out = [
    mk(rel, "bad", "Tous les morceaux ont un chemin complet.", (n) => `${n} morceau(x) sans chemin complet : Rekordbox ne les retrouvera pas (remplis le dossier de musique sur l'écran Import).`),
    mk(noAudio, "bad", "Tous les morceaux ont un fichier audio.", (n) => `${n} morceau(x) viennent d'une liste et n'ont pas de fichier audio : ils ne pourront pas être copiés sur la clé.`),
    mk(noAnalysis, "warn", "Tous les morceaux sont analysés.", (n) => `${n} morceau(x) pas encore analysés : pas de BPM ni de tonalité, ils seront ignorés de l'export XML.`),
    mk(review, "warn", "Aucune analyse douteuse.", (n) => `${n} morceau(x) à vérifier (BPM ou tonalité peu fiables).`),
    mk(badName, "warn", "Les noms de fichiers sont simples.", (n) => `${n} nom(s) de fichier avec accent ou caractère spécial : certaines platines les affichent mal.`),
    mk([...dup], "warn", "Aucun doublon.", (n) => `${n} morceau(x) en double (même empreinte ou même nom de fichier) : ils prendront la place deux fois.`),
  ];
  if (set) out.push(mk(missing, "warn", "Tous les morceaux du set sont présents.", (n) => `${n} morceau(x) du set n'existent plus dans la bibliothèque.`));
  return out;
}
