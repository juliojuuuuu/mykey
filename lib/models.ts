/**
 * MyKey : modèles de données (étape 1, à valider avant tout code).
 * Toutes les durées/positions sont en SECONDES (float) sauf mention contraire.
 * L'export XML convertit en secondes avec 3 décimales (format Rekordbox).
 */

// ───────── Identité ─────────
/** SHA-1 du premier Mo + "-" + taille en octets. Clé du cache d'analyse. */
export type Fingerprint = string;

export type AudioFormat = "mp3" | "wav" | "flac" | "aiff" | "m4a" | "alac";

export type CamelotKey =
  | "1A" | "2A" | "3A" | "4A" | "5A" | "6A" | "7A" | "8A" | "9A" | "10A" | "11A" | "12A"
  | "1B" | "2B" | "3B" | "4B" | "5B" | "6B" | "7B" | "8B" | "9B" | "10B" | "11B" | "12B";

// ───────── Grille de tempo ─────────
/** Un segment de tempo constant. Plusieurs segments = tempo variable. */
export interface TempoSegment {
  /** Position (s) du premier temps du segment. */
  startSec: number;
  bpm: number; // 0,1 près
  /** Position du temps dans la mesure (1..4) au début du segment. */
  beatInBar: 1 | 2 | 3 | 4;
}

export interface Beatgrid {
  segments: TempoSegment[]; // triés par startSec, au moins 1
  /** Positions des temps forts (premier temps de mesure), en secondes. */
  downbeats: number[];
  /** Vrai si l'utilisateur a déplacé la grille : ne jamais réécraser. */
  manual: boolean;
}

// ───────── Analyse ─────────
export type SectionType = "intro" | "build" | "drop" | "breakdown" | "outro";

export interface Section {
  type: SectionType;
  startSec: number;
  endSec: number;
  /** Longueur alignée sur une phrase. */
  bars: 8 | 16 | 32 | number;
}

export interface Analysis {
  fingerprint: Fingerprint;
  analyzerVersion: string; // invalide le cache si l'algo change
  bpm: number;
  bpmConfidence: number; // 0..1
  /** Candidats alternatifs (×2, ÷2) proposés pour la correction manuelle. */
  bpmAlternatives: number[];
  key: CamelotKey;
  keyName: string; // ex. "A minor"
  keyConfidence: number; // 0..1
  energy: number; // 1..10
  lufs: number;
  beatgrid: Beatgrid;
  sections: Section[];
  /** Mini forme d'onde normalisée 0..1 (≈ 1000 points). */
  waveform: number[];
  /** Vrai si une confiance est sous le seuil réglé. */
  needsReview: boolean;
  /** Empreinte Chromaprint pour la détection de doublons. */
  audioFingerprint?: string;
}

// ───────── Cues ─────────
export type CueKind = "hot" | "memory" | "loop";

export interface Cue {
  id: string;
  kind: CueKind;
  name: string;
  startSec: number;
  /** Boucle uniquement. */
  endSec?: number;
  /** Hot cue : 0..7 = A..H. Memory : -1. Rekordbox: Num. */
  slot: number;
  /** RGB 0..255. Hot cues colorés par type de section. */
  color?: { r: number; g: number; b: number };
  sectionType?: SectionType;
  /** "auto" = posé par l'app, "manual" = posé/modifié par l'utilisateur,
   *  "imported" = repris d'un rekordbox.xml. Seuls les "auto" sont écrasables. */
  origin: "auto" | "manual" | "imported";
}

// ───────── Morceau ─────────
/** Organisation des dossiers de musique (voir lib/structure.ts). */
export type LayoutId = "genre-artiste" | "artiste-album" | "playlists" | "tags";
/** Ce que le chemin du fichier raconte : genre, artiste, album, playlist, type de dossier. Les étiquettes d'origine sont gardées. */
export interface Place {
  genre?: string;
  artist?: string;
  album?: string;
  playlist?: string;
  kind?: "set" | "music" | "single";
  tagGenre?: string;
  tagArtist?: string;
}

export interface Track {
  id: string; // = fingerprint
  fingerprint: Fingerprint;
  filePath: string; // chemin absolu côté utilisateur
  fileName: string;
  format: AudioFormat;
  sampleRate: number;
  bitDepth?: number;
  durationSec: number;
  sizeBytes: number;
  title: string;
  artist: string;
  genre: string;
  /** Tags lus à l'import, conservés pour comparaison. */
  tagBpm?: number;
  tagKey?: string;
  rating: 0 | 1 | 2 | 3 | 4 | 5;
  comment?: string;
  analysis?: Analysis;
  cues: Cue[];
  /** Champs édités à la main (protégés contre la ré-analyse). */
  /** Lu dans le chemin du fichier selon l'organisation du dossier de musique (genre, artiste, album, playlist). */
  place?: Place;
  manualFields: Array<"title" | "artist" | "genre" | "bpm" | "key" | "energy" | "grid">;
  importedFromRekordboxId?: string;
}

// ───────── Ordre de passage ─────────
export type TransitionType = "bass-swap" | "echo-out" | "long-mix" | "cut";
export type Badge = "green" | "orange" | "red";

export interface Transition {
  fromId: string;
  toId: string;
  badge: Badge;
  /** Raison lisible, ex. "8A → 9A ✓ | 124 → 126 BPM ✓". */
  reason: string;
  cost: { harmony: number; bpm: number; energy: number; structure: number; total: number };
  /** Temps (numéro de temps du morceau B vs A) où lancer B pour aligner les phrases. */
  mixPoint: { aOutSec: number; bInSec: number; beatsOverlap: number };
  suggestedType: TransitionType;
  mashupCompatible: boolean;
  /** Si badge rouge : morceaux de la bibliothèque qui font le pont. */
  bridgeTrackIds?: string[];
}

export type EnergyCurve =
  | { kind: "ramp" }
  | { kind: "wave" }
  | { kind: "plateau" }
  | { kind: "custom"; points: Array<{ t: number; e: number }> }; // t 0..1, e 1..10

export interface SequencerRules {
  harmony: { sameKey: boolean; plusMinusOne: boolean; aToBSwitch: boolean; energyBoostPlus2: boolean };
  maxBpmDeltaPct: number; // défaut 6
  energyCurve: EnergyCurve;
  targetDurationSec?: number;
  pinnedOpenerId?: string;
  pinnedCloserId?: string;
  weights: { harmony: number; bpm: number; energy: number; structure: number };
}

export interface DjSet {
  id: string;
  name: string; // ex. "2026-11-20_Soiree"
  date?: string; // ISO
  venue?: string;
  trackIds: string[]; // ordre de passage
  transitions: Transition[]; // recalculées à chaque réordonnancement
  rules: SequencerRules;
}

export interface PlayedSetRecord {
  setId: string;
  venue: string;
  date: string;
  trackIds: string[];
}

// ───────── Profils de platines ─────────
export interface DeviceProfile {
  id: string; // "cdj-3000"
  label: string;
  formats: AudioFormat[];
  sampleRates: number[]; // Hz supportés
  maxBitDepth: number;
  fileSystems: Array<"FAT32" | "exFAT" | "HFS+">;
  maxPathLength: number;
  forbiddenChars: string;
}

// ───────── Export ─────────
export interface ExportOptions {
  rekordbox: {
    outputPath: string;
    commentTemplate: string; // "{camelot} | E{energy} | {bpm}"
    playlists: { set: boolean; byBpm: boolean; byKey: boolean; byEnergy: boolean };
    bpmBucketWidth: number; // 5
    memoryCueEveryBeats: 16 | 32;
    loopBeats: 8 | 16;
  };
  rename?: { enabled: boolean; template: string; targetDir: string }; // "{n:02} - {artist} - {title} [{bpm} {camelot}]"
  writeTags: boolean; // BPM / tonalité / commentaire dans les fichiers (opt-in)
  m3u8: boolean; // chemins relatifs
  pdfSheet: boolean;
  deviceProfileId: string;
}
