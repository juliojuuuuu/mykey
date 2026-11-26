import { describe, expect, it } from "vitest";
import { locationToPath, pathToLocation, generateRekordboxXml } from "../lib/rekordbox";
import { isAbsolutePath, resolveRoot } from "../lib/export";
import { examplePath, looksLikeMac, rootProblem } from "../lib/platform";
import { fileKey } from "../lib/client/files";
import { mkTrack } from "./helpers";

describe("compatibilité Mac : chemins", () => {
  it("reconnaît le Mac par la plateforme ou le user agent", () => {
    for (const ua of ["MacIntel", "Macintosh; Intel Mac OS X 10_15_7", "iPad"]) expect(looksLikeMac(ua), ua).toBe(true);
    for (const ua of ["Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Linux x86_64"]) expect(looksLikeMac(ua), ua).toBe(false);
  });

  it("chemins complets Mac : /Users/…, /Volumes/… ; refuse « ~ » et les chemins relatifs", () => {
    for (const p of ["/Users/toi/Music/Soiree", "/Volumes/MonDisque/Musique", "/"]) expect(isAbsolutePath(p), p).toBe(true);
    for (const p of ["~/Music/Soiree", "~", "Music/Soiree", "./Soiree"]) expect(isAbsolutePath(p), p).toBe(false);
  });

  it("Location du XML pour un chemin Mac : file://localhost/Users/… (un seul slash après localhost)", () => {
    expect(pathToLocation("/Users/toi/Music/Soiree/Kbyl.mp3")).toBe("file://localhost/Users/toi/Music/Soiree/Kbyl.mp3");
    expect(pathToLocation("/Volumes/Mon Disque/Musique/A & B #1 (100%).mp3")).toBe("file://localhost/Volumes/Mon%20Disque/Musique/A%20%26%20B%20%231%20(100%25).mp3");
  });

  it("aller-retour Mac et Windows : le chemin retrouvé est identique, accents compris (NFC et NFD)", () => {
    for (const p of ["/Users/toi/Music/Été/Aïwax.mp3", "/Users/toi/Music/Été/Aïwax.mp3".normalize("NFD"), "C:\\Users\\toi\\Music\\Été.mp3".replace(/\\/g, "/"), "/Volumes/DJ/Musique/日本語 テスト.mp3"]) {
      expect(locationToPath(pathToLocation(p)), p).toBe(p);
    }
  });

  it("dossier saisi avec « ~ » ou relatif : l'export reste bloqué (chemins non complets), dossier Mac correct : complété", () => {
    const rel = mkTrack("a", 128, "8A", 5, { filePath: "Sous/Kbyl.mp3" });
    expect(resolveRoot([rel], "~/Music/Soiree").relative).toBe(1);
    expect(resolveRoot([rel], "Music/Soiree").relative).toBe(1);
    const ok = resolveRoot([rel], "/Users/toi/Music/Soiree/");
    expect(ok.relative).toBe(0);
    expect(ok.tracks[0]!.filePath).toBe("/Users/toi/Music/Soiree/Sous/Kbyl.mp3");
    const xml = generateRekordboxXml(ok.tracks, [], {});
    expect(xml).toContain('Location="file://localhost/Users/toi/Music/Soiree/Sous/Kbyl.mp3"');
  });

  it("messages d'aide : champ vide ou correct = rien ; « ~ » et chemin relatif expliqués avec l'exemple du bon système", () => {
    expect(rootProblem("", true)).toBeNull();
    expect(rootProblem("/Users/toi/Music", true)).toBeNull();
    expect(rootProblem("C:\\Users\\toi\\Music", false)).toBeNull();
    expect(rootProblem("~/Music", true)).toContain("/Users/toi/Music/MesMorceaux");
    expect(rootProblem("Music", false)).toContain("C:\\Users\\toi\\Music\\MesMorceaux");
    expect(examplePath(true)).toBe("/Users/toi/Music/MesMorceaux");
  });
});

describe("compatibilité Mac : noms de fichiers accentués", () => {
  it("un même fichier est reconnu qu'il vienne de macOS (NFD) ou de Windows (NFC)", () => {
    const nfc = "Aïwax (Infrabass).mp3", nfd = nfc.normalize("NFD");
    expect(nfd).not.toBe(nfc); // les deux écritures sont bien différentes à l'octet près
    expect(fileKey(nfd, 1234)).toBe(fileKey(nfc, 1234));
  });
});

describe("mode local sur Mac : dossier personnel", () => {
  it("« ~ » et « ~/dossier » sont développés, le reste est laissé tel quel", async () => {
    const { expandHome } = await import("../lib/storage");
    const home = "/Users/toi";
    expect(expandHome("~", home)).toBe("/Users/toi");
    const slashes = (p: string) => p.split("\\").join("/"); // path.join utilise « \ » sous Windows
    expect(slashes(expandHome("~/Music/Soiree", home))).toBe("/Users/toi/Music/Soiree");
    expect(slashes(expandHome("  ~/Music ", home))).toBe("/Users/toi/Music");
    expect(expandHome("/Volumes/DJ/Musique", home)).toBe("/Volumes/DJ/Musique");
    expect(expandHome("C:\\Musique", home)).toBe("C:\\Musique");
    expect(expandHome("~autre/Music", home)).toBe("~autre/Music"); // « ~autre » (dossier d'un autre utilisateur) n'est pas géré
  });
});
