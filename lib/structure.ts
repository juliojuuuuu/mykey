/**
 * Comprendre comment la musique est rangée sur le disque.
 * Le propriétaire range par genre, puis par artiste ou par playlist :
 *   <racine>\<Genre>\<Artiste>\<Album>\morceau.mp3
 *   <racine>\<Genre>\Artist\<Artiste>\...        (conteneur « Artist » / « artist »)
 *   <racine>\<Genre>\playlist\<Playlist>\...     (conteneur « playlist »)
 *   <racine>\<Genre>\<Artiste>\sets|music|singles\...
 * Tout se lit dans le chemin du fichier : aucun accès au disque, donc rapide et sûr sur 100 000 morceaux.
 */
import type { LayoutId, Place, Track } from "./models";

export type { LayoutId, Place } from "./models";

export const LAYOUT_LABEL: Record<LayoutId, string> = {
  "genre-artiste": "Genre / Artiste (ou playlist)",
  "artiste-album": "Artiste / Album",
  playlists: "Un dossier = une playlist",
  tags: "Ignorer les dossiers (étiquettes des fichiers)",
};
export const DEFAULT_LAYOUT: LayoutId = "genre-artiste";

const key = (s: string) => s.normalize("NFC").toLowerCase();
const parts = (p: string) => p.replace(/\\/g, "/").split("/").filter((x) => x.length > 0);

const ARTIST_BOX = new Set(["artist", "artists", "artiste", "artistes"]);
const PLAYLIST_BOX = new Set(["playlist", "playlists"]);
const KIND_BOX: Record<string, NonNullable<Place["kind"]>> = { set: "set", sets: "set", music: "music", musique: "music", single: "single", singles: "single" };

/** Dossiers situés entre la racine et le fichier (sans le nom du fichier), ou null si le fichier n'est pas sous cette racine. */
export function relFolders(root: string, filePath: string): string[] | null {
  const r = parts(root), f = parts(filePath);
  if (r.length === 0 || f.length <= r.length) return null;
  for (let i = 0; i < r.length; i++) if (key(r[i]!) !== key(f[i]!)) return null;
  return f.slice(r.length, f.length - 1);
}

/** Parmi les dossiers déclarés, le plus précis qui contient ce fichier. */
export function findRoot(filePath: string, roots: string[]): string | null {
  let best: string | null = null, bestLen = -1;
  for (const r of roots) {
    if (relFolders(r, filePath) === null) continue;
    const n = parts(r).length;
    if (n > bestLen) { best = r; bestLen = n; }
  }
  return best;
}

/** Sous un artiste : un dossier « sets » / « music » / « singles » donne le type ; sinon le premier dossier est l'album. */
function below(artistRest: string[]): Pick<Place, "album" | "kind"> {
  const out: Pick<Place, "album" | "kind"> = {};
  let d = artistRest;
  const kind = d[0] ? KIND_BOX[key(d[0])] : undefined;
  if (kind) { out.kind = kind; d = d.slice(1); }
  if (d[0] && out.kind !== "set") out.album = d[0]; // un dossier de set porte le nom de la soirée, pas d'un album
  return out;
}

export function readPlace(folders: string[], layout: LayoutId): Place {
  if (layout === "tags" || folders.length === 0) return {};
  if (layout === "playlists") return { playlist: folders[0]! };
  if (layout === "artiste-album") return { artist: folders[0]!, ...below(folders.slice(1)) };
  // genre-artiste
  const genre = folders[0]!;
  const rest = folders.slice(1);
  if (rest.length === 0) return { genre };
  const first = key(rest[0]!);
  if (PLAYLIST_BOX.has(first)) return rest[1] ? { genre, playlist: rest[1] } : { genre };
  if (ARTIST_BOX.has(first)) return rest[1] ? { genre, artist: rest[1], ...below(rest.slice(2)) } : { genre };
  return { genre, artist: rest[0]!, ...below(rest.slice(1)) };
}

/**
 * Applique ce qui a été lu : le dossier devient le genre et l'artiste du morceau (sauf s'ils ont été corrigés à la main).
 * Les étiquettes d'origine restent dans `place` ; une structure vide les rétablit.
 */
export function applyPlace(t: Track, p: Place): Track {
  const manual = (f: "genre" | "artist") => t.manualFields.includes(f);
  const tagGenre = t.place?.tagGenre ?? t.genre;
  const tagArtist = t.place?.tagArtist ?? t.artist;
  if (!(p.genre || p.artist || p.album || p.playlist || p.kind)) {
    if (!t.place) return t;
    const { place: _old, ...rest } = t;
    return { ...rest, genre: manual("genre") ? t.genre : tagGenre, artist: manual("artist") ? t.artist : tagArtist };
  }
  return {
    ...t,
    genre: p.genre && !manual("genre") ? p.genre : t.genre,
    artist: p.artist && !manual("artist") ? p.artist : t.artist,
    place: { ...p, tagGenre, tagArtist },
  };
}

export interface StructureSummary {
  tracks: number;
  genres: Array<{ name: string; count: number }>;
  artists: number;
  playlists: number;
  albums: number;
  /** Morceaux sans artiste ni playlist lus dans les dossiers (rangés à plat dans un genre, ou dans la racine). */
  noArtistOrPlaylist: number;
  /** Les genres les plus gros, avec leurs artistes les plus gros : de quoi vérifier d'un coup d'œil. */
  sample: Array<{ genre: string; count: number; artists: Array<{ name: string; count: number }> }>;
}

const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

/** Ce que MyKey comprend des morceaux situés sous `root`, pour l'afficher avant d'appliquer. */
export function summarize(tracks: Track[], root: string, layout: LayoutId): StructureSummary {
  const genres = new Map<string, number>(), perGenreArtists = new Map<string, Map<string, number>>();
  const artists = new Set<string>(), playlists = new Set<string>(), albums = new Set<string>();
  let n = 0, none = 0;
  for (const t of tracks) {
    const f = relFolders(root, t.filePath);
    if (!f) continue;
    n++;
    const p = readPlace(f, layout);
    if (p.genre) {
      genres.set(p.genre, (genres.get(p.genre) ?? 0) + 1);
      if (p.artist) {
        const m = perGenreArtists.get(p.genre) ?? new Map<string, number>();
        m.set(p.artist, (m.get(p.artist) ?? 0) + 1);
        perGenreArtists.set(p.genre, m);
      }
    }
    if (p.artist) artists.add(p.artist);
    if (p.playlist) playlists.add(p.playlist);
    if (p.album) albums.add(p.album);
    if (!p.artist && !p.playlist) none++;
  }
  const g = top(genres, genres.size).map(([name, count]) => ({ name, count }));
  return {
    tracks: n, genres: g, artists: artists.size, playlists: playlists.size, albums: albums.size, noArtistOrPlaylist: none,
    sample: g.slice(0, 8).map((x) => ({ genre: x.name, count: x.count, artists: top(perGenreArtists.get(x.name) ?? new Map(), 5).map(([name, count]) => ({ name, count })) })),
  };
}

/**
 * Applique à un morceau l'organisation du dossier déclaré le plus précis qui le contient (`layouts` : dossier -> organisation).
 * Un morceau hors de tous ces dossiers est rendu tel quel (même objet).
 */
export function placeFor(t: Track, layouts: Record<string, LayoutId>): Track {
  const root = findRoot(t.filePath, Object.keys(layouts));
  if (!root) return t;
  const folders = relFolders(root, t.filePath);
  return folders ? applyPlace(t, readPlace(folders, layouts[root]!)) : t;
}

/**
 * Le dossier déclaré est peut-être un cran trop haut : si presque tous les morceaux sont rangés sous UN seul « genre »
 * (ex. F:\music contient surtout « Telechager par moi »), c'est probablement ce dossier-là qu'il fallait déclarer.
 * Renvoie son chemin, ou null.
 */
export function suggestDeeper(sum: StructureSummary, root: string): string | null {
  const g = sum.genres[0];
  if (!g || sum.tracks < 20 || sum.genres.length < 2 || g.count / sum.tracks < 0.8) return null;
  const sep = root.includes("\\") && !root.includes("/") ? "\\" : "/";
  return root.replace(/[\/]+$/, "") + sep + g.name;
}
