import { describe, expect, it } from "vitest";
import { folderOf, GROUP_ORDER, proposeLists } from "../lib/autolists";
import { mkTrack } from "./helpers";

const find = (ls: ReturnType<typeof proposeLists>, id: string) => ls.find((l) => l.id === id);

describe("proposeLists", () => {
  it("artiste : seuil de 3 morceaux", () => {
    const ts = [1, 2, 3].map((i) => mkTrack(`a${i}`, 120, "8A", 5, { artist: "Zed" }))
      .concat([1, 2].map((i) => mkTrack(`b${i}`, 120, "8A", 5, { artist: "Deux" })));
    const ls = proposeLists(ts);
    expect(find(ls, "artist:zed")?.trackIds).toHaveLength(3);
    expect(find(ls, "artist:deux")).toBeUndefined();
  });

  it("tranche de BPM, tonalité, énergie, genre", () => {
    const ts = [121, 122, 124, 126].map((b, i) => mkTrack(`t${i}`, b, "8A", i === 3 ? 9 : 2, { genre: i === 0 ? "" : "Techno" }));
    const ls = proposeLists(ts);
    expect(find(ls, "bpm:24")?.trackIds).toHaveLength(3);
    expect(find(ls, "bpm:24")?.title).toBe("120-125 BPM");
    expect(find(ls, "key:8A")?.trackIds).toHaveLength(4);
    expect(find(ls, "energy:Douce")?.trackIds).toHaveLength(3);
    expect(find(ls, "energy:Forte")).toBeUndefined();
    expect(find(ls, "genre:techno")?.trackIds).toHaveLength(3);
  });

  it("tri par BPM puis tonalité", () => {
    const ts = [mkTrack("x", 128, "2A", 5), mkTrack("y", 120, "9A", 5), mkTrack("z", 120, "3A", 5)];
    expect(find(proposeLists(ts), "genre:house")?.trackIds).toEqual(["z", "y", "x"]);
  });

  it("morceaux sans analyse et à vérifier", () => {
    const noA = [1, 2, 3].map((i) => mkTrack(`n${i}`, 0, "1A", 5, { analysis: undefined }));
    const rev = [1, 2, 3].map((i) => { const t = mkTrack(`r${i}`, 120, "1A", 5); t.analysis!.needsReview = true; return t; });
    const ls = proposeLists([...noA, ...rev]);
    expect(find(ls, "noanalysis")?.trackIds).toHaveLength(3);
    expect(find(ls, "review")?.trackIds).toHaveLength(3);
    expect(find(ls, "key:1A")?.trackIds).toHaveLength(3);
  });

  it("dossiers Windows et Mac", () => {
    expect(folderOf("D:\\Music\\House\\a.mp3")).toBe("House");
    expect(folderOf("/Users/dj/Music/House/a.mp3")).toBe("House");
    const ts = [mkTrack("w", 120, "1A", 5, { filePath: "D:\\M\\Club\\w.mp3" }), mkTrack("m", 120, "1A", 5, { filePath: "/x/Club/m.mp3" }), mkTrack("o", 120, "1A", 5, { filePath: "C:/Club/o.mp3" })];
    expect(find(proposeLists(ts), "folder:Club")?.trackIds).toHaveLength(3);
  });

  it("montée en énergie : tri croissant, 20 maximum", () => {
    const ts = Array.from({ length: 40 }, (_, i) => mkTrack(`e${i}`, 122, "8A", (i % 10) + 1));
    const r = find(proposeLists(ts), "ramp")!;
    expect(r.trackIds).toHaveLength(20);
    const en = r.trackIds.map((id) => ts.find((t) => t.id === id)!.analysis!.energy);
    expect(en).toEqual([...en].sort((a, b) => a - b));
  });

  it("bibliothèque vide ou petite : aucune liste, pas d'erreur", () => {
    expect(proposeLists([])).toEqual([]);
    expect(proposeLists([mkTrack("a", 120, "1A", 5)])).toEqual([]);
  });

  it("propose une liste par playlist lue dans les dossiers (au moins 3 morceaux), groupe « Playlist »", () => {
    const mk = (id: string, playlist?: string) => mkTrack(id, 128, "8A", 5, { place: playlist ? { playlist } : undefined });
    const lists = proposeLists([mk("a", "bastien"), mk("b", "bastien"), mk("c", "bastien"), mk("d", "petite"), mk("e", "petite"), mk("f")]);
    const pl = lists.filter((l) => l.group === "Playlist");
    expect(pl.map((l) => l.title)).toEqual(["bastien"]);   // « petite » n'a que 2 morceaux
    expect(pl[0]!.trackIds).toHaveLength(3);
    expect(GROUP_ORDER).toContain("Playlist");
  });
});
