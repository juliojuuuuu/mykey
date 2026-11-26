import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Les modules lisent l'environnement à l'import : on le fixe avant de les charger.
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-admin-"));
const BACKUPS = fs.mkdtempSync(path.join(os.tmpdir(), "ck-bak-"));
process.env.CRATEKEY_DATA = DATA;
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.CRATEKEY_ADMIN_EMAIL = "Admin@Example.fr";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";
process.env.BACKUP_DIR = BACKUPS;
process.env.CRATEKEY_MAX_TRACKS = "3";

type Ctx = { params: Promise<{ id: string }> };
type IdRoute = { PATCH: (r: Request, c: Ctx) => Promise<Response>; DELETE: (r: Request, c: Ctx) => Promise<Response> };
type DataRoute = { GET: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response>; PUT: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response> };
let A: typeof import("../lib/auth");
let users: typeof import("../app/api/admin/users/route");
let status: typeof import("../app/api/admin/status/route");
let byId: IdRoute;
let data: DataRoute;
let me: typeof import("../app/api/auth/me/route");

const HOST = "cratekey.test";
const req = (method: string, url: string, opts: { cookie?: string; body?: unknown; origin?: string } = {}) =>
  new Request(`https://${HOST}${url}`, {
    method,
    headers: { host: HOST, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.origin ? { origin: opts.origin } : {}), "content-type": "application/json" },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
const cookieOf = (id: string) => `${A.COOKIE}=${A.makeToken(id)}`;
const idCtx = (id: string): Ctx => ({ params: Promise.resolve({ id }) });
const nameCtx = (name: string) => ({ params: Promise.resolve({ name }) });

let admin = "", julie = "", marc = "";

beforeAll(async () => {
  A = await import("../lib/auth");
  users = await import("../app/api/admin/users/route");
  status = await import("../app/api/admin/status/route");
  byId = (await import(/* @vite-ignore */ ["../app/api/admin/users", "[id]", "route"].join("/"))) as IdRoute;
  data = (await import(/* @vite-ignore */ ["../app/api/data", "[name]", "route"].join("/"))) as DataRoute;
  me = await import("../app/api/auth/me/route");
  admin = (await A.register("admin@example.fr", "mot-de-passe-long", "code-test")).id;
  julie = (await A.register("julie@example.fr", "mot-de-passe-long", "code-test")).id;
  marc = (await A.register("marc@example.fr", "mot-de-passe-long", "code-test")).id;
});

describe("accès réservé à l'administrateur", () => {
  it("401 sans session, 403 pour un compte ordinaire, 200 pour l'admin (e-mail comparé sans casse)", async () => {
    expect((await users.GET(req("GET", "/api/admin/users"))).status).toBe(401);
    expect((await users.GET(req("GET", "/api/admin/users", { cookie: cookieOf(julie) }))).status).toBe(403);
    expect((await status.GET(req("GET", "/api/admin/status", { cookie: cookieOf(julie) }))).status).toBe(403);
    expect((await byId.DELETE(req("DELETE", `/api/admin/users/${marc}`, { cookie: cookieOf(julie) }), idCtx(marc))).status).toBe(403);
    const ok = await users.GET(req("GET", "/api/admin/users", { cookie: cookieOf(admin) }));
    expect(ok.status).toBe(200);
    const list = (await ok.json()).users as Array<{ email: string }>;
    expect(list.map((u) => u.email).sort()).toEqual(["admin@example.fr", "julie@example.fr", "marc@example.fr"]);
    expect(JSON.stringify(list)).not.toContain("scrypt");
  });

  it("/me indique isAdmin", async () => {
    expect((await (await me.GET(req("GET", "/api/auth/me", { cookie: cookieOf(admin) }))).json()).user.isAdmin).toBe(true);
    expect((await (await me.GET(req("GET", "/api/auth/me", { cookie: cookieOf(julie) }))).json()).user.isAdmin).toBe(false);
  });

  it("refuse une modification venant d'un autre site", async () => {
    const r = await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { suspended: true }, origin: "https://pirate.example" }), idCtx(julie));
    expect(r.status).toBe(403);
  });

  it("refuse un identifiant qui n'est pas un identifiant de compte", async () => {
    expect((await byId.DELETE(req("DELETE", "/api/admin/users/..%2F..", { cookie: cookieOf(admin) }), idCtx("../.."))).status).toBe(400);
  });

  it("l'admin ne peut ni se suspendre ni se supprimer", async () => {
    expect((await byId.PATCH(req("PATCH", `/api/admin/users/${admin}`, { cookie: cookieOf(admin), body: { suspended: true } }), idCtx(admin))).status).toBe(400);
    expect((await byId.DELETE(req("DELETE", `/api/admin/users/${admin}`, { cookie: cookieOf(admin) }), idCtx(admin))).status).toBe(400);
  });
});

describe("suspension", () => {
  it("coupe la session en cours et la connexion, puis la réactivation rétablit tout", async () => {
    const c = cookieOf(julie);
    expect((await data.GET(req("GET", "/api/data/library", { cookie: c }), nameCtx("library"))).status).toBe(200);
    expect((await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { suspended: true } }), idCtx(julie))).status).toBe(200);
    expect((await data.GET(req("GET", "/api/data/library", { cookie: c }), nameCtx("library"))).status).toBe(401);
    A.resetFails();
    await expect(A.login("julie@example.fr", "mot-de-passe-long")).rejects.toMatchObject({ status: 403 });
    await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { suspended: false } }), idCtx(julie));
    expect((await A.login("julie@example.fr", "mot-de-passe-long")).id).toBe(julie);
    expect((await data.GET(req("GET", "/api/data/library", { cookie: c }), nameCtx("library"))).status).toBe(200);
  });

  it("un compte suspendu avec un mauvais mot de passe reste un simple « incorrect » (rien n'est révélé)", async () => {
    await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { suspended: true } }), idCtx(julie));
    A.resetFails();
    await expect(A.login("julie@example.fr", "faux-mot-de-passe")).rejects.toMatchObject({ status: 401 });
    await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { suspended: false } }), idCtx(julie));
  });
});

describe("limites par utilisateur", () => {
  const put = (uid: string, body: unknown) => data.PUT(req("PUT", "/api/data/library", { cookie: cookieOf(uid), body }), nameCtx("library"));

  it("limite de morceaux par défaut (variable d'environnement)", async () => {
    expect((await put(julie, [{ id: 1 }, { id: 2 }, { id: 3 }])).status).toBe(200);
    const r = await put(julie, [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    expect(r.status).toBe(413);
    expect((await r.json()).error).toContain("3 morceaux");
  });

  it("l'admin relève la limite d'un seul compte, ou la remet par défaut", async () => {
    const up = await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { limits: { maxTracks: 10 } } }), idCtx(julie));
    expect((await up.json()).user.limits.maxTracks).toBe(10);
    expect((await put(julie, Array.from({ length: 5 }, (_, i) => ({ id: i })))).status).toBe(200);
    expect((await put(marc, Array.from({ length: 5 }, (_, i) => ({ id: i })))).status).toBe(413); // marc garde la limite par défaut
    await byId.PATCH(req("PATCH", `/api/admin/users/${julie}`, { cookie: cookieOf(admin), body: { limits: null } }), idCtx(julie));
    expect((await put(julie, Array.from({ length: 5 }, (_, i) => ({ id: i })))).status).toBe(413);
  });

  it("limite d'espace disque", async () => {
    await byId.PATCH(req("PATCH", `/api/admin/users/${marc}`, { cookie: cookieOf(admin), body: { limits: { maxBytes: 2000 } } }), idCtx(marc));
    expect((await data.PUT(req("PUT", "/api/data/settings", { cookie: cookieOf(marc), body: { x: "y".repeat(500) } }), nameCtx("settings"))).status).toBe(200);
    const r = await data.PUT(req("PUT", "/api/data/history", { cookie: cookieOf(marc), body: [{ x: "z".repeat(3000) }] }), nameCtx("history"));
    expect(r.status).toBe(413);
    expect((await r.json()).error).toContain("espace");
  });

  it("refuse des limites absurdes", async () => {
    for (const limits of [{ maxTracks: -1 }, { maxTracks: 1.5 }, { maxBytes: -5 }, { maxBytes: 1e15 }]) {
      expect((await byId.PATCH(req("PATCH", `/api/admin/users/${marc}`, { cookie: cookieOf(admin), body: { limits } }), idCtx(marc))).status).toBe(400);
    }
    expect((await byId.PATCH(req("PATCH", `/api/admin/users/${marc}`, { cookie: cookieOf(admin), body: { suspended: "oui" } }), idCtx(marc))).status).toBe(400);
  });
});

describe("état du service et journal", () => {
  it("sauvegardes vues dans le dossier relié, ancienneté calculée", async () => {
    fs.writeFileSync(path.join(BACKUPS, "cratekey-20261115-041000.tar.gz"), "x".repeat(123));
    fs.writeFileSync(path.join(BACKUPS, "autre-fichier.txt"), "pas une sauvegarde");
    const s = await (await status.GET(req("GET", "/api/admin/status", { cookie: cookieOf(admin) }))).json();
    expect(s.backups).toMatchObject({ configured: true, count: 1, lastBytes: 123 });
    expect(s.backups.ageHours).toBeLessThan(1);
    expect(s.users).toBe(3);
    expect(s.disk.totalBytes).toBeGreaterThan(0);
  });

  it("le journal garde les évènements, avec l'e-mail et sans adresse IP", async () => {
    const s = await (await status.GET(req("GET", "/api/admin/status", { cookie: cookieOf(admin) }))).json();
    const types = s.activity.map((a: { type: string }) => a.type);
    expect(types).toContain("inscription");
    expect(types).toContain("compte suspendu");
    expect(types).toContain("compte réactivé");
    expect(types).toContain("connexion refusée (compte suspendu)");
    expect(JSON.stringify(s.activity)).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });
});

describe("suppression d'un compte", () => {
  it("efface le compte ET ses fichiers, et ses sessions ne marchent plus", async () => {
    await data.PUT(req("PUT", "/api/data/settings", { cookie: cookieOf(julie), body: { a: 1 } }), nameCtx("settings"));
    const dir = path.join(DATA, "users", julie);
    expect(fs.existsSync(dir)).toBe(true);
    expect((await byId.DELETE(req("DELETE", `/api/admin/users/${julie}`, { cookie: cookieOf(admin) }), idCtx(julie))).status).toBe(200);
    expect(fs.existsSync(dir)).toBe(false);
    expect((await data.GET(req("GET", "/api/data/library", { cookie: cookieOf(julie) }), nameCtx("library"))).status).toBe(401);
    await expect(A.login("julie@example.fr", "mot-de-passe-long")).rejects.toMatchObject({ status: 401 });
    expect((await byId.DELETE(req("DELETE", `/api/admin/users/${julie}`, { cookie: cookieOf(admin) }), idCtx(julie))).status).toBe(404);
    const left = (await (await users.GET(req("GET", "/api/admin/users", { cookie: cookieOf(admin) }))).json()).users.map((u: { email: string }) => u.email);
    expect(left).not.toContain("julie@example.fr");
    expect(fs.existsSync(path.join(DATA, "users", marc))).toBe(true); // les autres comptes sont intacts
  });
});
