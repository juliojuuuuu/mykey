import { describe, expect, it } from "vitest";
import { applyPlace, findRoot, placeFor, readPlace, relFolders, suggestDeeper, summarize } from "../lib/structure";
import { mkTrack } from "./helpers";

const R = "F:\\music\\Telechager par moi"; // la racine réelle du propriétaire

const place = (rel: string, layout: Parameters<typeof readPlace>[1] = "genre-artiste") => {
  const f = relFolders(R, `${R}\\${rel}`);
  expect(f).not.toBeNull();
  return readPlace(f!, layout);
};

describe("structure des dossiers : Genre / Artiste ou Playlist", () => {
  it("genre > artiste > album (Rap / eminem / album)", () => {
    expect(place("Rap\\eminem\\The Eminem Show\\01 Curtains Up.mp3")).toEqual({ genre: "Rap", artist: "eminem", album: "The Eminem Show" });
  });
  it("genre > artiste, morceaux directement dans le dossier de l'artiste", () => {
    expect(place("HardCore\\Angerfist\\x.mp3")).toEqual({ genre: "HardCore", artist: "Angerfist" });
  });
  it("conteneur « Artist » ou « artist » (majuscule ou non) : l'artiste est le dossier suivant", () => {
    expect(place("Acide-Mental-tribe\\Artist\\DrymK\\x.mp3")).toEqual({ genre: "Acide-Mental-tribe", artist: "DrymK" });
    expect(place("uptempo\\artist\\Lekkerfaces\\x.mp3")).toEqual({ genre: "uptempo", artist: "Lekkerfaces" });
  });
  it("conteneur « playlist » : le dossier suivant est une playlist, pas un artiste", () => {
    expect(place("Acide-Mental-tribe\\playlist\\bastien\\x.mp3")).toEqual({ genre: "Acide-Mental-tribe", playlist: "bastien" });
    expect(place("Early\\playlist\\Ma soiree\\sous dossier\\x.mp3")).toEqual({ genre: "Early", playlist: "Ma soiree" });
  });
  it("dossiers « sets », « music », « singles » dans un artiste : c'est un type, pas un album", () => {
    expect(place("Early\\Partyraiser\\sets\\Live 2019\\x.mp3")).toEqual({ genre: "Early", artist: "Partyraiser", kind: "set" });
    expect(place("HardCore\\DJ The Prophet\\music\\The Hardcore Archive Part 4\\x.mp3")).toEqual({ genre: "HardCore", artist: "DJ The Prophet", kind: "music", album: "The Hardcore Archive Part 4" });
    expect(place("Early\\Neophyte\\singles\\x.mp3")).toEqual({ genre: "Early", artist: "Neophyte", kind: "single" });
  });
  it("morceau directement dans un dossier genre, ou dans la racine", () => {
    expect(place("Rap\\x.mp3")).toEqual({ genre: "Rap" });
    expect(place("x.mp3")).toEqual({});
  });
  it("un conteneur sans rien dedans ne donne pas un faux artiste", () => {
    expect(place("Acide-Mental-tribe\\Artist\\x.mp3")).toEqual({ genre: "Acide-Mental-tribe" });
  });
  it("les autres organisations : Artiste / Album, Playlists, ou étiquettes seulement", () => {
    expect(place("Queen\\Live At Wembley\\x.mp3", "artiste-album")).toEqual({ artist: "Queen", album: "Live At Wembley" });
    expect(place("Queen\\sets\\x.mp3", "artiste-album")).toEqual({ artist: "Queen", kind: "set" });
    expect(place("Soiree acid\\Deep\\x.mp3", "playlists")).toEqual({ playlist: "Soiree acid" });
    expect(place("Rap\\eminem\\x.mp3", "tags")).toEqual({});
  });
});

describe("repérer le dossier racine d'un morceau", () => {
  it("accepte « / » ou « \\ », ignore la casse et les accents composés ou décomposés", () => {
    expect(relFolders("f:/MUSIC/Telechager par moi/", "F:\\music\\Telechager par moi\\Rap\\eminem\\x.mp3")).toEqual(["Rap", "eminem"]);
    expect(relFolders("C:\\Musique\\Été", "C:\\Musique\\E\u0301te\u0301\\Rock\\x.mp3")).toEqual(["Rock"]);
  });
  it("n'accepte pas un dossier qui commence pareil sans en être un (F:\\music2)", () => {
    expect(relFolders("F:\\music", "F:\\music2\\Rap\\x.mp3")).toBeNull();
    expect(relFolders("F:\\music", "E:\\music\\Rap\\x.mp3")).toBeNull();
  });
  it("findRoot choisit le dossier déclaré le plus précis", () => {
    expect(findRoot("F:\\music\\Telechager par moi\\Rap\\x.mp3", ["F:\\music", "F:\\music\\Telechager par moi"])).toBe("F:\\music\\Telechager par moi");
    expect(findRoot("D:\\autre\\x.mp3", ["F:\\music"])).toBeNull();
  });
});

describe("appliquer la structure à un morceau", () => {
  it("les dossiers deviennent genre et artiste ; les étiquettes d'origine sont gardées", () => {
    const t = mkTrack("a", 128, "8A", 5, { filePath: `${R}\\Rap\\eminem\\The Eminem Show\\x.mp3`, genre: "Hip-Hop", artist: "Marshall" });
    const out = applyPlace(t, { genre: "Rap", artist: "eminem", album: "The Eminem Show" });
    expect(out.genre).toBe("Rap");
    expect(out.artist).toBe("eminem");
    expect(out.place).toEqual({ genre: "Rap", artist: "eminem", album: "The Eminem Show", tagGenre: "Hip-Hop", tagArtist: "Marshall" });
    expect(t.genre).toBe("Hip-Hop"); // le morceau d'origine n'est pas modifié
  });
  it("réappliquer ne perd pas les étiquettes d'origine", () => {
    const t = mkTrack("a", 128, "8A", 5, { genre: "Hip-Hop", artist: "Marshall" });
    const once = applyPlace(t, { genre: "Rap" });
    const twice = applyPlace(once, { genre: "Rap" });
    expect(twice.place?.tagGenre).toBe("Hip-Hop");
  });
  it("un genre ou un artiste corrigé à la main n'est pas écrasé", () => {
    const t = mkTrack("a", 128, "8A", 5, { genre: "Mon genre", artist: "Moi", manualFields: ["genre", "artist"] });
    const out = applyPlace(t, { genre: "Rap", artist: "eminem" });
    expect(out.genre).toBe("Mon genre");
    expect(out.artist).toBe("Moi");
    expect(out.place?.genre).toBe("Rap"); // la structure lue reste visible
  });
  it("sans structure lue (« tags »), le morceau garde ses étiquettes et perd l'ancienne structure", () => {
    const t = mkTrack("a", 128, "8A", 5, { genre: "Rap", artist: "eminem" });
    const withPlace = applyPlace(mkTrack("a", 128, "8A", 5, { genre: "Hip-Hop", artist: "Marshall" }), { genre: "Rap", artist: "eminem" });
    const back = applyPlace(withPlace, {});
    expect(back.genre).toBe("Hip-Hop");
    expect(back.artist).toBe("Marshall");
    expect(back.place).toBeUndefined();
    expect(t.genre).toBe("Rap");
  });
});

describe("résumé de ce que MyKey a compris", () => {
  it("compte les genres, artistes, playlists, albums et les morceaux sans structure", () => {
    const mk = (rel: string) => mkTrack(rel, 128, "8A", 5, { filePath: `${R}\\${rel}` });
    const tracks = [
      mk("Rap\\eminem\\Show\\1.mp3"), mk("Rap\\eminem\\Show\\2.mp3"), mk("Rap\\PLK\\a.mp3"),
      mk("Acide\\playlist\\bastien\\1.mp3"), mk("Acide\\Artist\\DrymK\\1.mp3"), mk("Rap\\loose.mp3"), mk("loose-in-root.mp3"),
    ];
    const s = summarize(tracks, R, "genre-artiste");
    expect(s.tracks).toBe(7);
    expect(s.genres).toEqual([{ name: "Rap", count: 4 }, { name: "Acide", count: 2 }]);
    expect(s.artists).toBe(3);
    expect(s.playlists).toBe(1);
    expect(s.albums).toBe(1);
    expect(s.noArtistOrPlaylist).toBe(2); // « loose.mp3 » (genre seul) et le morceau dans la racine
    expect(s.sample[0]).toEqual({ genre: "Rap", count: 4, artists: [{ name: "eminem", count: 2 }, { name: "PLK", count: 1 }] });
  });
});

describe("appliquer l'organisation des dossiers déclarés à un morceau", () => {
  // chemins écrits avec « / » (Windows les accepte) pour ne pas avoir à doubler les antislash
  const layouts = { "F:/music": "tags", "F:/music/Telechager par moi": "genre-artiste" } as const;
  it("utilise le dossier déclaré le plus précis et son organisation", () => {
    const t = mkTrack("a", 128, "8A", 5, { filePath: "F:/music/Telechager par moi/Rap/eminem/x.mp3", genre: "Hip-Hop", artist: "Marshall" });
    const out = placeFor(t, layouts);
    expect(out.genre).toBe("Rap");
    expect(out.artist).toBe("eminem");
  });
  it("laisse intact un morceau hors de tous les dossiers déclarés", () => {
    const t = mkTrack("a", 128, "8A", 5, { filePath: "D:/ailleurs/x.mp3", genre: "House" });
    expect(placeFor(t, layouts)).toBe(t);
    expect(placeFor(t, {})).toBe(t);
  });
  it("un dossier en mode « étiquettes » ne change rien", () => {
    const t = mkTrack("a", 128, "8A", 5, { filePath: "F:/music/Autre/Rap/x.mp3", genre: "House" });
    expect(placeFor(t, layouts).genre).toBe("House");
  });
});

describe("dossier déclaré un cran trop haut", () => {
  const mk = (rel: string) => mkTrack(rel, 128, "8A", 5, { filePath: "F:/music/" + rel });
  it("propose le dossier du dessous quand presque tout y est rangé (F:/music -> Telechager par moi)", () => {
    const tracks = [...Array.from({ length: 98 }, (_, i) => mk(`Telechager par moi/Rap/a${i}.mp3`)), mk("DOCS/x.mp3"), mk("DOCS/y.mp3")];
    const sum = summarize(tracks, "F:/music", "genre-artiste");
    expect(suggestDeeper(sum, "F:/music")).toBe("F:/music/Telechager par moi");
  });
  it("ne propose rien quand les genres sont variés ou que le dossier est petit", () => {
    const varied = [...Array.from({ length: 30 }, (_, i) => mk(`Rap/a${i}.mp3`)), ...Array.from({ length: 30 }, (_, i) => mk(`Jazz/b${i}.mp3`))];
    expect(suggestDeeper(summarize(varied, "F:/music", "genre-artiste"), "F:/music")).toBeNull();
    const tiny = [mk("Seul/a.mp3"), mk("Seul/b.mp3")];
    expect(suggestDeeper(summarize(tiny, "F:/music", "genre-artiste"), "F:/music")).toBeNull();
  });
  it("ne propose rien pour une organisation qui n'a pas de genre", () => {
    const tracks = Array.from({ length: 50 }, (_, i) => mk(`Soiree/a${i}.mp3`));
    expect(suggestDeeper(summarize(tracks, "F:/music", "playlists"), "F:/music")).toBeNull();
  });
});
