import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CRATEKEY_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-sto-"));

describe("écriture de fichiers JSON sous charge", () => {
  it("écritures simultanées sur le même fichier pendant des lectures : aucune erreur, fichier toujours valide", async () => {
    const { readJson, writeJson } = await import("../lib/storage");
    const file = path.join(process.env.CRATEKEY_DATA!, "charge.json");
    let reads = 0;
    const writers = Array.from({ length: 150 }, (_, i) => writeJson("charge.json", { n: i, pad: "x".repeat(2000) }));
    const readers = Array.from({ length: 150 }, async () => { const v = await readJson<{ n?: number }>("charge.json", {}); reads++; return v; });
    const results = await Promise.allSettled([...writers, ...readers]);
    const failed = results.filter((r) => r.status === "rejected");
    expect(failed.map((r) => String((r as PromiseRejectedResult).reason)).slice(0, 2)).toEqual([]);
    expect(reads).toBe(150);
    const final = JSON.parse(fs.readFileSync(file, "utf-8"));
    expect(typeof final.n).toBe("number");
    expect(fs.readdirSync(process.env.CRATEKEY_DATA!).filter((f) => f.endsWith(".tmp"))).toEqual([]); // aucun fichier temporaire oublié
  });

  it("deux écritures du même fichier ne se mélangent jamais (la dernière lancée gagne, contenu entier)", async () => {
    const { writeJson } = await import("../lib/storage");
    const file = path.join(process.env.CRATEKEY_DATA!, "ordre.json");
    await Promise.all([writeJson("ordre.json", { v: "a".repeat(50000) }), writeJson("ordre.json", { v: "b".repeat(50000) })]);
    const final = JSON.parse(fs.readFileSync(file, "utf-8")) as { v: string };
    expect(final.v).toBe("b".repeat(50000));
  });
});
