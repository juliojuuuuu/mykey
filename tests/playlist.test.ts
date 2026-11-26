import { describe, expect, it } from "vitest";
import { matchPlaylist, parseM3u } from "../lib/playlist";
import { mkTrack } from "./helpers";

describe("import d'une liste de lecture M3U", () => {
  it("lit les chemins, ignore les commentaires et garde le libellé EXTINF", () => {
    const e = parseM3u("\uFEFF#EXTM3U\r\n#EXTINF:200,Artiste - Titre\r\nC:\\Musique\\a.mp3\r\n\r\n../b.flac\n");
    expect(e).toEqual([{ path: "C:\\Musique\\a.mp3", label: "Artiste - Titre", durationSec: 200 }, { path: "../b.flac", label: undefined, durationSec: undefined }]);
  });
  it("associe par nom de fichier (Windows ou Mac), sinon par libellé, sans doublon ; le reste devient une fiche sans audio", () => {
    const a = mkTrack("a", 120, "8A", 5, { fileName: "a.mp3", artist: "X", title: "Un" });
    const b = mkTrack("b", 124, "9A", 6, { fileName: "autre.mp3", artist: "Y", title: "Deux" });
    const { ordered, created } = matchPlaylist(
      [{ path: "C:\\Musique\\A.MP3" }, { path: "/x/a.mp3" }, { path: "inconnu.mp3", label: "y - deux" }, { path: "D:\\z\\zzz.flac", label: "Zed - Mon titre - remix", durationSec: 200 }],
      [a, b],
    );
    expect(ordered.map((t) => t.id)).toEqual(["a", "b", created[0]!.id]);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ artist: "Zed", title: "Mon titre - remix", durationSec: 200, format: "flac", fileName: "zzz.flac", filePath: "D:\\z\\zzz.flac" });
    expect(created[0]!.analysis).toBeUndefined();
  });
});
