import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-del-"));
process.env.CRATEKEY_DATA = DATA;
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.CRATEKEY_ADMIN_EMAIL = "admin@example.fr";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";

let A: typeof import("../lib/auth");
let acc: typeof import("../app/api/account/route");
let data: { GET: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response>; PUT: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response> };

const HOST = "cratekey.test";
const req = (method: string, url: string, opts: { cookie?: string; body?: unknown; origin?: string } = {}) =>
  new Request(`https://${HOST}${url}`, {
    method,
    headers: { host: HOST, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.origin ? { origin: opts.origin } : {}), "content-type": "application/json" },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
const cookieOf = (id: string) => `${A.COOKIE}=${A.makeToken(id)}`;
const del = (cookie: string | undefined, password: unknown, origin?: string) => acc.DELETE(req("DELETE", "/api/account", { cookie, body: { password }, origin }));
const ctx = (name: string) => ({ params: Promise.resolve({ name }) });

let marie = "", paul = "", admin = "";
beforeAll(async () => {
  A = await import("../lib/auth");
  acc = await import("../app/api/account/route");
  data = (await import(/* @vite-ignore */ ["../app/api/data", "[name]", "route"].join("/"))) as typeof data;
  marie = (await A.register("marie@example.fr", "mot-de-passe-long", "code-test")).id;
  paul = (await A.register("paul@example.fr", "mot-de-passe-long", "code-test")).id;
  admin = (await A.register("admin@example.fr", "mot-de-passe-long", "code-test")).id;
  for (const id of [marie, paul]) await data.PUT(req("PUT", "/api/data/library", { cookie: cookieOf(id), body: [{ id: "t-" + id }] }), ctx("library"));
});

describe("suppression de son propre compte", () => {
  it("401 sans session, 403 depuis un autre site", async () => {
    expect((await del(undefined, "mot-de-passe-long")).status).toBe(401);
    expect((await del(cookieOf(marie), "mot-de-passe-long", "https://pirate.example")).status).toBe(403);
    expect(fs.existsSync(path.join(DATA, "users", marie))).toBe(true);
  });

  it("refuse un mauvais mot de passe ; l'administrateur ne peut pas se supprimer ici", async () => {
    expect((await del(cookieOf(marie), "faux-faux-faux")).status).toBe(403);
    expect((await del(cookieOf(marie), "")).status).toBe(403);
    expect((await del(cookieOf(admin), "mot-de-passe-long")).status).toBe(400);
    expect(fs.existsSync(path.join(DATA, "users", marie))).toBe(true);
    expect(fs.existsSync(path.join(DATA, "users", admin))).toBe(false); // l'admin n'a jamais écrit de données : dossier absent, compte toujours là
    await expect(A.login("admin@example.fr", "mot-de-passe-long")).resolves.toMatchObject({ id: admin });
  });

  it("bloque après 10 mauvais mots de passe", async () => {
    A.resetFails();
    for (let i = 0; i < 10; i++) expect((await del(cookieOf(paul), "faux-" + i)).status).toBe(403);
    expect((await del(cookieOf(paul), "mot-de-passe-long")).status).toBe(429);
    A.resetFails();
    expect(fs.existsSync(path.join(DATA, "users", paul))).toBe(true);
  });

  it("efface le compte et son dossier, vide le cookie, coupe la session, laisse les autres comptes intacts", async () => {
    const r = await del(cookieOf(marie), "mot-de-passe-long");
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect(fs.existsSync(path.join(DATA, "users", marie))).toBe(false);
    expect((await data.GET(req("GET", "/api/data/library", { cookie: cookieOf(marie) }), ctx("library"))).status).toBe(401);
    await expect(A.login("marie@example.fr", "mot-de-passe-long")).rejects.toMatchObject({ status: 401 });
    expect(fs.readFileSync(path.join(DATA, "users.json"), "utf-8")).not.toContain("marie@example.fr");
    expect(fs.existsSync(path.join(DATA, "users", paul, "library"))).toBe(true);
    expect(await (await data.GET(req("GET", "/api/data/library", { cookie: cookieOf(paul) }), ctx("library"))).json()).toEqual([{ id: "t-" + paul }]);
  });

  it("la même adresse peut se réinscrire ensuite, avec un compte vide", async () => {
    const again = await A.register("marie@example.fr", "autre-mot-de-passe-long", "code-test");
    expect(again.id).not.toBe(marie);
    expect(await (await data.GET(req("GET", "/api/data/library", { cookie: cookieOf(again.id) }), ctx("library"))).json()).toEqual([]);
  });

  it("le journal garde l'évènement SANS l'adresse e-mail de la personne", () => {
    const log = fs.readFileSync(path.join(DATA, "activity.jsonl"), "utf-8").split("\n").filter((l) => l.includes("supprimé par son propriétaire"));
    expect(log.length).toBe(1);
    expect(log[0]).not.toContain("marie");
    expect(log[0]).not.toContain("@");
  });
});
