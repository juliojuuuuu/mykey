import type { Track } from "./models";

const ANALYSIS_FIELDS: Array<Track["manualFields"][number]> = ["bpm", "key", "energy", "grid"];

/**
 * Ré-import d'un fichier déjà connu : tout ce que le DJ a corrigé à la main est conservé
 * (cues, titre/artiste/genre, note, et l'analyse si le BPM, la tonalité, l'énergie ou la grille ont été modifiés).
 */
export function mergeReimport(old: Track, fresh: Track): Track {
  const manual = (f: Track["manualFields"][number]) => old.manualFields.includes(f);
  return {
    ...fresh,
    cues: old.cues,
    manualFields: old.manualFields,
    title: manual("title") ? old.title : fresh.title,
    artist: manual("artist") ? old.artist : fresh.artist,
    genre: manual("genre") ? old.genre : fresh.genre,
    rating: old.rating,
    filePath: fresh.filePath || old.filePath,
    analysis: ANALYSIS_FIELDS.some(manual) ? old.analysis : fresh.analysis,
  };
}
