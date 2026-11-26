import { describe, expect, it } from "vitest";
import { isAbsolutePath, resolveRoot } from "../lib/export";
import { generateRekordboxXml } from "../lib/rekordbox";
import { mkTrack } from "./helpers";

describe("chemin complet pour Rekordbox", () => {
  it("reconnaît les chemins complets Windows, UNC et Unix, refuse les noms seuls et chemins relatifs", () => {
    for (const p of ["C:\\Users\\toi\\Music\\a.mp3", "C:/Users/toi/a.mp3", "D:\\a.mp3", "\\\\serveur\\partage\\a.mp3", "/Users/toi/a.mp3"]) expect(isAbsolutePath(p), p).toBe(true);
    for (const p of ["a.mp3", "Sous dossier/a.mp3", "Sous dossier\\a.mp3", "", "./a.mp3"]) expect(isAbsolutePath(p), p).toBe(false);
  });

  it("complète un chemin relatif avec le dossier saisi (même avec antislash final), garde les chemins déjà complets", () => {
    const rel = mkTrack("rel", 128, "8A", 5, { filePath: "Kbyl.mp3" });
    const sub = mkTrack("sub", 128, "8A", 5, { filePath: "Sous/Dossier/Heycee.mp3" });
    const abs = mkTrack("abs", 128, "8A", 5, { filePath: "E:\\Autre\\Deja.mp3" });
    const r = resolveRoot([rel, sub, abs], "C:\\Users\\toi\\Music\\Soiree\\");
    expect(r.relative).toBe(0);
    expect(r.tracks.map((t) => t.filePath)).toEqual(["C:\\Users\\toi\\Music\\Soiree/Kbyl.mp3", "C:\\Users\\toi\\Music\\Soiree/Sous/Dossier/Heycee.mp3", "E:\\Autre\\Deja.mp3"]);
    expect(rel.filePath).toBe("Kbyl.mp3"); // les morceaux d'origine ne sont pas modifiés
  });

  it("sans dossier saisi, compte les morceaux sans chemin complet (à bloquer à l'export)", () => {
    const r = resolveRoot([mkTrack("a", 128, "8A", 5, { filePath: "a.mp3" }), mkTrack("b", 128, "8A", 5, { filePath: "/Users/toi/b.mp3" })], "  ");
    expect(r.relative).toBe(1);
  });

  it("le XML contient alors un Location complet, jamais un simple nom de fichier", () => {
    const { tracks } = resolveRoot([mkTrack("a", 128, "8A", 5, { filePath: "Kbyl & Co.mp3" })], "C:\\Users\\toi\\Music\\Soiree");
    const xml = generateRekordboxXml(tracks, [], {});
    expect(xml).toContain('Location="file://localhost/C:/Users/toi/Music/Soiree/Kbyl%20%26%20Co.mp3"');
    const bad = generateRekordboxXml([mkTrack("a", 128, "8A", 5, { filePath: "Kbyl.mp3" })], [], {});
    expect(bad).toContain('Location="file://localhost/Kbyl.mp3"'); // c'est ce que la protection d'export empêche
  });
});
