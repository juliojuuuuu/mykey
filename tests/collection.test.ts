import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Stockage incrémental (un fichier par morceau) : vraie base de fichiers temporaires, comptes uniques.
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-coll-"));
process.env.CRATEKEY_DATA = DATA;
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";
process.env.CRATEKEY_MAX_TRACKS = "50";

type Ctx = { params: Promise<{ name: string }> };
type DataRoute = { GET: (r: Request, c: Ctx) => Promise<Response>; PUT: (r: Request, c: Ctx) => Promise<Response>; PATCH: (r: Request, c: Ctx) => Promise<Response> };
let A: typeof import("../lib/auth");
let C: typeof import("../lib/storage/collection");
let data: DataRoute;
let ana = "", ben = "";

const HOST = "cratekey.test";
const req = (method: string, url: string, uid: string, body?: unknown) =>
  new Request(`https://${HOST}${url}`, {
    method,
    headers: { host: HOST, cookie: `${A.COOKIE}=${A.makeToken(uid)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (name: string): Ctx => ({ params: Promise.resolve({ name }) });
const patch = (uid: string, name: string, body: unknown) => data.PATCH(req("PATCH", `/api/data/${name}`, uid, body), ctx(name));
const get = async (uid: string, name: string, q = "") => (await data.GET(req("GET", `/api/data/${name}${q}`, uid), ctx(name))).json();
const ids = (l: Array<{ id: unknown }>) => l.map((t) => String(t.id)).sort();

beforeAll(async () => {
  A = await import("../lib/auth");
  C = await import("../lib/storage/collection");
  data = (await import(/* @vite-ignore */ ["../app/api/data", "[name]", "route"].join("/"))) as DataRoute;
  ana = (await A.register("ana@example.fr", "mot-de-passe-long", "code-test")).id;
  ben = (await A.register("ben@example.fr", "mot-de-passe-long", "code-test")).id;
});

describe("écriture incrémentale", () => {
  it("ajoute, modifie, supprime ; un lot non concerné n'est pas réécrit", async () => {
    expect((await patch(ana, "library", { upsert: [{ id: "a", t: 1 }, { id: "b", t: 1 }, { id: "c", t: 1 }] })).status).toBe(200);
    expect((await patch(ana, "library", { remove: ["c"] })).status).toBe(200);
    expect(ids((await get(ana, "library")) as Array<{ id: string }>)).toEqual(["a", "b"]);
    // 250 morceaux = 2 lots ; modifier un morceau du 1er lot ne touche pas le 2e
    const uid = "lots-test";
    await C.applyEntries("library", uid, Array.from({ length: 250 }, (_, i) => ({ k: "k" + i, v: { id: "k" + i } })), []);
    const dir = path.join(DATA, "users", uid, "library");
    const lots = fs.readdirSync(dir).filter((f) => f.startsWith("lot-")).sort();
    expect(lots).toHaveLength(2);
    const m1 = fs.statSync(path.join(dir, lots[1]!)).mtimeMs;
    await new Promise((r) => setTimeout(r, 30));
    await C.applyEntries("library", uid, [{ k: "k3", v: { id: "k3", t: 2 } }], ["k4"]);
    expect(fs.statSync(path.join(dir, lots[1]!)).mtimeMs).toBe(m1);
    const { entries, total } = await C.listEntries("library", uid);
    expect(total).toBe(249);
    expect(entries.map((e) => e.k).slice(0, 5)).toEqual(["k0", "k1", "k2", "k3", "k5"]); // ordre d'insertion conservé
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("le cache d'analyse suit le même principe, et GET rend un objet empreinte -> analyse", async () => {
    await patch(ana, "analysis-cache", { upsert: { fp1: { bpm: 120 }, fp2: { bpm: 128 } } });
    await patch(ana, "analysis-cache", { upsert: { fp2: { bpm: 130 } } });
    expect(await get(ana, "analysis-cache")).toEqual({ fp1: { bpm: 120 }, fp2: { bpm: 130 } });
  });

  it("lecture par pages : total en en-tête, pages sans doublon", async () => {
    await patch(ben, "library", { upsert: Array.from({ length: 7 }, (_, i) => ({ id: `p${i}` })) });
    const r1 = await data.GET(req("GET", "/api/data/library?offset=0&limit=5", ben), ctx("library"));
    const r2 = await data.GET(req("GET", "/api/data/library?offset=5&limit=5", ben), ctx("library"));
    expect(r1.headers.get("X-Total")).toBe("7");
    const all = [...(await r1.json()), ...(await r2.json())];
    expect(ids(all)).toEqual(Array.from({ length: 7 }, (_, i) => `p${i}`).sort());
  });

  it("corps invalides refusés (400) sans rien écrire", async () => {
    expect((await patch(ana, "library", { upsert: [{ sansId: 1 }] })).status).toBe(400);
    expect((await patch(ana, "library", { upsert: "x" })).status).toBe(400);
    expect((await patch(ana, "settings", { upsert: [] })).status).toBe(404);
    expect(ids((await get(ana, "library")) as Array<{ id: string }>)).toEqual(["a", "b"]);
  });
});

describe("isolation, session et quotas", () => {
  it("sans session : 401 ; un compte ne voit ni ne supprime les morceaux d'un autre", async () => {
    const anon = new Request(`https://${HOST}/api/data/library`, { method: "PATCH", headers: { host: HOST, "content-type": "application/json" }, body: "{}" });
    expect((await data.PATCH(anon, ctx("library"))).status).toBe(401);
    await patch(ben, "library", { remove: ["a", "b"] }); // ces ids n'existent que chez ana
    expect(ids((await get(ana, "library")) as Array<{ id: string }>)).toEqual(["a", "b"]);
    expect(ids((await get(ben, "library")) as Array<{ id: string }>)).not.toContain("a");
  });

  it("le nombre de morceaux est limité, avant toute écriture", async () => {
    const r = await patch(ana, "library", { upsert: Array.from({ length: 49 }, (_, i) => ({ id: `q${i}` })) });
    expect(r.status).toBe(413);
    expect((await r.json()).error).toContain("50 morceaux");
    expect(ids((await get(ana, "library")) as Array<{ id: string }>)).toEqual(["a", "b"]);
    expect((await patch(ana, "library", { upsert: Array.from({ length: 48 }, (_, i) => ({ id: `q${i}` })) })).status).toBe(200); // 2 + 48 = 50
    expect((await patch(ana, "library", { upsert: [{ id: "q0", x: 1 }] })).status).toBe(200); // modifier n'ajoute rien
  });

  it("l'espace disque est limité", async () => {
    const small = (await A.register("cleo@example.fr", "mot-de-passe-long", "code-test")).id;
    await A.updateUser(small, { limits: { maxBytes: 3000 } });
    expect((await patch(small, "library", { upsert: [{ id: "gros", pad: "x".repeat(5000) }] })).status).toBe(413);
    expect(await get(small, "library")).toEqual([]);
  });

  it("l'ancien PUT (tableau complet) remplace tout, quotas compris", async () => {
    const id = (await A.register("dan@example.fr", "mot-de-passe-long", "code-test")).id;
    expect((await data.PUT(req("PUT", "/api/data/library", id, [{ id: 1 }, { id: 2 }]), ctx("library"))).status).toBe(200);
    expect((await data.PUT(req("PUT", "/api/data/library", id, [{ id: 2 }, { id: 3 }]), ctx("library"))).status).toBe(200);
    expect(ids((await get(id, "library")) as Array<{ id: number }>)).toEqual(["2", "3"]);
    expect((await data.PUT(req("PUT", "/api/data/library", id, Array.from({ length: 51 }, (_, i) => ({ id: i }))), ctx("library"))).status).toBe(413);
    expect(ids((await get(id, "library")) as Array<{ id: number }>)).toEqual(["2", "3"]);
  });
});

describe("migration depuis l'ancien format", () => {
  it("éclate library.json et analysis-cache.json, garde les originaux en .migre.bak", async () => {
    const id = (await A.register("eve@example.fr", "mot-de-passe-long", "code-test")).id;
    const root = path.join(DATA, "users", id);
    const lib = [{ id: "m1", title: "Été" }, { id: "m2", title: "x" }];
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, "library.json"), JSON.stringify(lib, null, 1));
    fs.writeFileSync(path.join(root, "analysis-cache.json"), JSON.stringify({ f1: { bpm: 1 } }));
    expect(ids((await get(id, "library")) as Array<{ id: string }>)).toEqual(["m1", "m2"]);
    expect(await get(id, "analysis-cache")).toEqual({ f1: { bpm: 1 } });
    expect(fs.existsSync(path.join(root, "library.json"))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(root, "library.json.migre.bak"), "utf-8"))).toEqual(lib);
    expect(fs.existsSync(path.join(root, "analysis-cache.json.migre.bak"))).toBe(true);
    await patch(id, "library", { remove: ["m1"] });
    expect(ids((await get(id, "library")) as Array<{ id: string }>)).toEqual(["m2"]); // la migration ne rejoue pas
  });

  it("ancien fichier illisible : erreur, rien n'est écrasé ni renommé", async () => {
    const id = (await A.register("fay@example.fr", "mot-de-passe-long", "code-test")).id;
    const f = path.join(DATA, "users", id, "library.json");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "{ pas du json");
    expect((await data.GET(req("GET", "/api/data/library", id), ctx("library"))).status).toBe(500);
    expect((await patch(id, "library", { upsert: [{ id: "z" }] })).status).toBe(400);
    expect(fs.readFileSync(f, "utf-8")).toBe("{ pas du json");
  });
});

describe("volume", () => {
  it("20 000 morceaux écrits par lots de 200 en moins de 10 s, relus à l'identique, sans réécrire le reste", async () => {
    const uid = "volume-test";
    const mk = (i: number) => ({ id: `t${i}`, title: `Morceau ${i}`, bpm: 100 + (i % 80) });
    const t0 = Date.now();
    for (let i = 0; i < 20000; i += 200) await C.applyEntries("library", uid, Array.from({ length: 200 }, (_, j) => ({ k: `t${i + j}`, v: mk(i + j) })), [], async () => undefined); // avec contrôle de quota (liste du dossier à chaque lot) : le cas le plus lent
    expect(Date.now() - t0).toBeLessThan(10_000);
    await C.applyEntries("library", uid, [{ k: "t5", v: { ...mk(5), bpm: 1 } }], ["t6"]);
    const { total, entries } = await C.listEntries("library", uid);
    expect(total).toBe(19999);
    const byKey = new Map(entries.map((e) => [e.k, e.v as { bpm: number }]));
    expect(byKey.get("t5")!.bpm).toBe(1);
    expect(byKey.has("t6")).toBe(false);
    expect(byKey.get("t19999")).toEqual(mk(19999));
    expect(await C.count("library", uid)).toBe(19999);
  }, 60_000);
});
