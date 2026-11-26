import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Les modules lisent l'environnement à l'import : on le fixe avant de les charger.
process.env.CRATEKEY_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-auth-"));
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";

type Auth = typeof import("../lib/auth");
let A: Auth;
// Chemin à crochets : import dynamique (le typage de `next build` ne résout pas ce chemin littéral).
type DataRoute = { GET: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response>; PUT: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response> };
let data: DataRoute;
let sets: typeof import("../app/api/sets/route");
let exp: typeof import("../app/api/export/route");
let files: typeof import("../app/api/files/route");

beforeAll(async () => {
  A = await import("../lib/auth");
  data = (await import(/* @vite-ignore */ ["../app/api/data", "[name]", "route"].join("/"))) as DataRoute;
  sets = await import("../app/api/sets/route");
  exp = await import("../app/api/export/route");
  files = await import("../app/api/files/route");
});

const HOST = "cratekey.test";
const req = (method: string, url: string, opts: { cookie?: string; body?: unknown; origin?: string } = {}) =>
  new Request(`https://${HOST}${url}`, {
    method,
    headers: { host: HOST, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.origin ? { origin: opts.origin } : {}), "content-type": "application/json" },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
const cookieOf = (id: string) => `${A.COOKIE}=${A.makeToken(id)}`;
const params = (name: string) => ({ params: Promise.resolve({ name }) });

describe("mots de passe", () => {
  it("accepte le bon, refuse le mauvais, sel différent à chaque fois", () => {
    const h = A.hashPassword("un-bon-mot-de-passe");
    expect(A.verifyPassword("un-bon-mot-de-passe", h)).toBe(true);
    expect(A.verifyPassword("un-autre-mot-de-passe", h)).toBe(false);
    expect(A.hashPassword("un-bon-mot-de-passe")).not.toBe(h);
    expect(A.verifyPassword("x", "n'importe quoi")).toBe(false);
  });
});

describe("jeton de session", () => {
  it("aller-retour, falsification et expiration", () => {
    const t = A.makeToken("abc123", 1_000);
    expect(A.readToken(t, 2_000)).toBe("abc123");
    expect(A.readToken(t.replace("abc123", "zzz999"), 2_000)).toBeNull();
    expect(A.readToken(t.slice(0, -2) + "xx", 2_000)).toBeNull();
    expect(A.readToken(t, 1_000 + A.SESSION_DAYS * 86_400_000 + 1)).toBeNull();
    expect(A.readToken(undefined)).toBeNull();
    expect(A.readToken("n.importe.quoi")).toBeNull();
  });
});

describe("inscription et connexion", () => {
  it("refuse sans bon code d'invitation, e-mail invalide, mot de passe court", async () => {
    await expect(A.register("a@b.fr", "mot-de-passe-long", "mauvais")).rejects.toMatchObject({ status: 403 });
    await expect(A.register("pas-un-mail", "mot-de-passe-long", "code-test")).rejects.toMatchObject({ status: 400 });
    await expect(A.register("a@b.fr", "court", "code-test")).rejects.toMatchObject({ status: 400 });
  });

  it("crée un compte, refuse le doublon (casse ignorée), connecte, refuse un mauvais mot de passe", async () => {
    const u = await A.register("Julie@Example.fr", "mot-de-passe-long", "code-test");
    expect(u.email).toBe("julie@example.fr");
    await expect(A.register("julie@example.fr", "mot-de-passe-long", "code-test")).rejects.toMatchObject({ status: 409 });
    expect((await A.login("JULIE@example.fr", "mot-de-passe-long")).id).toBe(u.id);
    await expect(A.login("julie@example.fr", "faux-mot-de-passe")).rejects.toMatchObject({ status: 401 });
    await expect(A.login("inconnu@example.fr", "mot-de-passe-long")).rejects.toMatchObject({ status: 401 });
  });

  it("le fichier des comptes ne contient jamais le mot de passe en clair", () => {
    const raw = fs.readFileSync(path.join(process.env.CRATEKEY_DATA!, "users.json"), "utf-8");
    expect(raw).not.toContain("mot-de-passe-long");
    expect(raw).toContain("scrypt$");
  });

  it("bloque après 10 échecs", async () => {
    A.resetFails();
    for (let i = 0; i < 10; i++) await expect(A.login("julie@example.fr", "faux-" + i)).rejects.toMatchObject({ status: 401 });
    await expect(A.login("julie@example.fr", "mot-de-passe-long")).rejects.toMatchObject({ status: 429 });
    A.resetFails();
  });
});

describe("routes de données : session obligatoire et isolation", () => {
  let idA = "", idB = "";
  beforeAll(async () => {
    A.resetFails();
    idA = (await A.register("a@example.fr", "mot-de-passe-long", "code-test")).id;
    idB = (await A.register("b@example.fr", "mot-de-passe-long", "code-test")).id;
  });

  it("401 sans session, sans cookie valide, ou avec un cookie falsifié", async () => {
    expect((await data.GET(req("GET", "/api/data/library"), params("library"))).status).toBe(401);
    expect((await data.PUT(req("PUT", "/api/data/library", { body: [] }), params("library"))).status).toBe(401);
    expect((await sets.GET(req("GET", "/api/sets"))).status).toBe(401);
    expect((await data.GET(req("GET", "/api/data/library", { cookie: `${A.COOKIE}=${idA}.9999999999999.faux` }), params("library"))).status).toBe(401);
  });

  it("chaque utilisateur ne voit que ses données", async () => {
    const put = await data.PUT(req("PUT", "/api/data/library", { cookie: cookieOf(idA), body: [{ id: "morceau-de-A" }] }), params("library"));
    expect(put.status).toBe(200);
    expect(await (await data.GET(req("GET", "/api/data/library", { cookie: cookieOf(idA) }), params("library"))).json()).toEqual([{ id: "morceau-de-A" }]);
    expect(await (await data.GET(req("GET", "/api/data/library", { cookie: cookieOf(idB) }), params("library"))).json()).toEqual([]);

    await sets.PUT(req("PUT", "/api/sets", { cookie: cookieOf(idA), body: { id: "set1", name: "Set de A" } }));
    expect(await (await sets.GET(req("GET", "/api/sets", { cookie: cookieOf(idA) }))).json()).toHaveLength(1);
    expect(await (await sets.GET(req("GET", "/api/sets", { cookie: cookieOf(idB) }))).json()).toEqual([]);
    // B ne peut pas supprimer le set de A
    await sets.DELETE(req("DELETE", "/api/sets?id=set1", { cookie: cookieOf(idB) }));
    expect(await (await sets.GET(req("GET", "/api/sets", { cookie: cookieOf(idA) }))).json()).toHaveLength(1);
  });

  it("refuse un nom de set qui tente de sortir du dossier", async () => {
    const r = await sets.PUT(req("PUT", "/api/sets", { cookie: cookieOf(idA), body: { id: "../../users", name: "x" } }));
    expect(r.status).toBe(400);
    const d = await sets.DELETE(req("DELETE", "/api/sets?id=..%2F..%2Fusers", { cookie: cookieOf(idA) }));
    expect(d.status).toBe(400);
  });

  it("refuse une écriture venant d'un autre site (origine)", async () => {
    const r = await data.PUT(req("PUT", "/api/data/library", { cookie: cookieOf(idA), body: [], origin: "https://pirate.example" }), params("library"));
    expect(r.status).toBe(403);
  });

  it("refuse un corps trop volumineux", async () => {
    const big = "y".repeat(A.MAX_BODY + 10);
    const r = await data.PUT(req("PUT", "/api/data/library", { cookie: cookieOf(idA), body: big }), params("library"));
    expect(r.status).toBe(413);
  });

  it("les routes qui touchent au disque du serveur sont fermées en ligne", async () => {
    expect((await exp.POST(req("POST", "/api/export", { cookie: cookieOf(idA), body: { name: "x.xml", content: "x", outputPath: "C:/evil" } }))).status).toBe(404);
    expect((await files.POST(req("POST", "/api/files", { cookie: cookieOf(idA), body: { action: "tags", items: [] } }))).status).toBe(404);
  });
});

describe("fichier des comptes abîmé", () => {
  it("refuse d'inscrire quelqu'un plutôt que d'écraser tous les comptes", async () => {
    const file = path.join(process.env.CRATEKEY_DATA!, "users.json");
    const saved = fs.readFileSync(file, "utf-8");
    fs.writeFileSync(file, "{pas du json");
    await expect(A.register("nouveau@example.fr", "mot-de-passe-long", "code-test")).rejects.toThrow();
    expect(fs.readFileSync(file, "utf-8")).toBe("{pas du json");
    fs.writeFileSync(file, saved);
  });
});
