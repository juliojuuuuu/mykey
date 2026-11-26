import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { locationToLocalPath, matchCollection, parseCollection, playlistsToSets } from "../lib/rekordbox/collection";
import { mkTrack } from "./helpers";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0"><COLLECTION Entries="4">
<TRACK TrackID="1" Name="Été &amp; Co" Artist="Zoé" Genre="House" TotalTime="300" AverageBpm="124.00" Tonality="Am" Rating="153" Comments="top" Location="file://localhost/C:/Musique/%C3%89t%C3%A9%20%26%20Co.mp3"><POSITION_MARK Name="drop" Type="0" Start="10.5" Num="0"/></TRACK>
<TRACK TrackID="2" Name="Mac" Artist="Bob" TotalTime="200" AverageBpm="128" Tonality="9B" Location="file://localhost/Users/bob/Music/mac.flac"/>
<TRACK TrackID="3" Name="Déjà là" Artist="Eve" TotalTime="100" Location="file://localhost/D:/x/deja.mp3"/>
<TRACK TrackID="4" Name="Sans chemin" Artist="Max"/>
</COLLECTION>
<PLAYLISTS><NODE Type="0" Name="ROOT" Count="3">
<NODE Type="0" Name="Soirées" Count="2">
  <NODE Type="0" Name="Vides" Count="0"/>
  <NODE Type="1" Name="Vendredi" KeyType="0" Entries="4"><TRACK Key="2"/><TRACK Key="1"/><TRACK Key="99"/><TRACK Key="2"/></NODE>
</NODE>
<NODE Type="1" Name="Liste vide" KeyType="0" Entries="0"/>
<NODE Type="1" Name="Racine" KeyType="0" Entries="1"><TRACK Key="3"/></NODE>
</NODE></PLAYLISTS></DJ_PLAYLISTS>`;

describe("import de collection Rekordbox", () => {
  it("décode les chemins Windows et Mac", () => {
    expect(locationToLocalPath("file://localhost/C:/Musique/%C3%89t%C3%A9%20%26%20Co.mp3")).toBe("C:/Musique/Été & Co.mp3");
    expect(locationToLocalPath("file://localhost/Users/bob/a%20b.mp3")).toBe("/Users/bob/a b.mp3");
    expect(locationToLocalPath("file:///C:/a.mp3")).toBe("C:/a.mp3");
    expect(locationToLocalPath("file://localhost/%E0%A4%A.mp3")).toContain(".mp3"); // pourcentage invalide : pas de plantage
  });

  it("lit morceaux et playlists imbriquées (vides ignorées, ROOT absent du nom)", () => {
    const p = parseCollection(XML);
    expect(p.tracks).toHaveLength(4);
    expect(p.tracks[0]).toMatchObject({ title: "Été & Co", artist: "Zoé", bpm: 124, tonality: "Am", rating: 3, comment: "top", path: "C:/Musique/Été & Co.mp3" });
    expect(p.playlists.map((x) => x.name)).toEqual(["Soirées / Vendredi", "Racine"]);
    expect(p.playlists[0]!.keys).toEqual([2, 1, 99, 2]);
  });

  it("rattache l'existant sans le modifier, crée des fiches sans audio pour le reste", () => {
    const p = parseCollection(XML);
    const deja = mkTrack("deja", 100, "1A", 5, { fileName: "DEJA.mp3", title: "autre", manualFields: ["bpm"] });
    const copie = JSON.stringify(deja);
    const m = matchCollection(p, [deja]);
    expect(m.existing).toBe(1);
    expect(m.noPath).toBe(1);
    expect(m.created).toHaveLength(3);
    expect(JSON.stringify(deja)).toBe(copie);
    const t1 = m.byRbId.get(1)!;
    expect(t1).toMatchObject({ id: expect.stringMatching(/^rb-/), importedFromRekordboxId: "1", tagBpm: 124, tagKey: "8A", format: "mp3", durationSec: 300, rating: 3 });
    expect(t1.analysis).toBeUndefined();
    expect(t1.cues[0]).toMatchObject({ kind: "hot", startSec: 10.5 });
    expect(m.byRbId.get(2)).toMatchObject({ format: "flac", tagKey: "9B" });
    expect(matchCollection(p, [deja]).byRbId.get(1)!.id).toBe(t1.id); // identifiant stable
  });

  it("rattache par artiste + titre normalisés quand le nom de fichier diffère", () => {
    const p = parseCollection(XML);
    const t = mkTrack("z", 124, "8A", 5, { fileName: "autre.mp3", artist: "zoe", title: "ETE & co" });
    expect(matchCollection(p, [t]).byRbId.get(1)).toBe(t);
  });

  it("crée des sets « Dossier / Liste » sans doublon ni TrackID inconnu", () => {
    const p = parseCollection(XML);
    const m = matchCollection(p, []);
    const sets = playlistsToSets(p, m);
    expect(sets.map((s) => s.name)).toEqual(["Soirées / Vendredi", "Racine"]);
    expect(sets[0]!.trackIds).toEqual([m.byRbId.get(2)!.id, m.byRbId.get(1)!.id]);
    expect(sets[0]!.transitions).toHaveLength(1);
    expect(playlistsToSets(p, m, [1]).map((s) => s.name)).toEqual(["Racine"]);
  });

  it("refuse proprement un fichier vide ou invalide", () => {
    expect(() => parseCollection("")).toThrow(/vide/);
    expect(() => parseCollection("<html><body>coucou</body></html>")).toThrow(/rekordbox/);
    expect(() => parseCollection("pas du xml du tout")).toThrow();
    expect(parseCollection("<DJ_PLAYLISTS/>")).toEqual({ tracks: [], playlists: [] });
  });

  it("lit l'exemple du dépôt", () => {
    const p = parseCollection(readFileSync("sample/rekordbox.xml", "utf8"));
    expect(p.tracks.length).toBeGreaterThan(0);
    expect(matchCollection(p, []).created.length).toBeGreaterThan(0);
  });

  it("20 000 morceaux en moins de 2 secondes", () => {
    const rows = Array.from({ length: 20000 }, (_, i) => `<TRACK TrackID="${i}" Name="T${i}" Artist="A${i % 50}" TotalTime="200" AverageBpm="125" Tonality="Am" Location="file://localhost/C:/m/t${i}.mp3"/>`).join("");
    const keys = Array.from({ length: 20000 }, (_, i) => `<TRACK Key="${i}"/>`).join("");
    const xml = `<DJ_PLAYLISTS><COLLECTION>${rows}</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT"><NODE Type="1" Name="Tout">${keys}</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>`;
    const t0 = performance.now();
    const p = parseCollection(xml);
    const m = matchCollection(p, []);
    const s = playlistsToSets(p, m);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(p.tracks).toHaveLength(20000);
    expect(s[0]!.trackIds).toHaveLength(20000);
  });
});
