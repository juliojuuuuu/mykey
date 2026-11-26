import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-exp-"));
process.env.CRATEKEY_DATA = DATA;
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";

let A: typeof import("../lib/auth");
let route: typeof import("../app/api/account/export/route");
let data: { PUT: (r: Request, c: { params: Promise<{ name: string }> }) => Promise<Response> };
let sets: typeof import("../app/api/sets/route");

const HOST = "cratekey.test";
const req = (method: string, url: string, opts: { cookie?: string; body?: unknown } = {}) =>
  new Request(`https://${HOST}${url}`, { method, headers: { host: HOST, ...(opts.cookie ? { cookie: opts.cookie } : {}), "content-type": "application/json" }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
const cookieOf = (id: string) => `${A.COOKIE}=${A.makeToken(id)}`;
let lea = "", tom = "";

beforeAll(async () => {
  A = await import("../lib/auth");
  route = await import("../app/api/account/export/route");
  sets = await import("../app/api/sets/route");
  data = (await import(/* @vite-ignore */ ["../app/api/data", "[name]", "route"].join("/"))) as typeof data;
  lea = (await A.register("lea@example.fr", "mot-de-passe-long", "code-test")).id;
  tom = (await A.register("tom@example.fr", "mot-de-passe-long", "code-test")).id;
  const put = (id: string, name: string, body: unknown) => data.PUT(req("PUT", `/api/data/${name}`, { cookie: cookieOf(id), body }), { params: Promise.resolve({ name }) });
  await put(lea, "library", [{ id: "morceau-de-lea", title: "Été" }]);
  await put(lea, "settings", { deviceProfileId: "cdj-3000", musicRoot: "/Users/lea/Music" });
  await put(tom, "library", [{ id: "morceau-de-tom" }]);
  await sets.PUT(req("PUT", "/api/sets", { cookie: cookieOf(lea), body: { id: "s1", name: "Set de Léa", trackIds: ["morceau-de-lea"] } }));
});

describe("export de mes données", () => {
  it("401 sans session", async () => {
    expect((await route.GET(req("GET", "/api/account/export"))).status).toBe(401);
  });

  it("renvoie un fichier JSON téléchargeable avec toutes les données du compte, et seulement les siennes", async () => {
    const r = await route.GET(req("GET", "/api/account/export", { cookie: cookieOf(lea) }));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="cratekey-mes-donnees-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const j = await r.json();
    expect(j).toMatchObject({ format: "cratekey-export", version: 1, account: { email: "lea@example.fr" } });
    expect(j.library).toEqual([{ id: "morceau-de-lea", title: "Été" }]);
    expect(j.sets).toEqual([{ id: "s1", name: "Set de Léa", trackIds: ["morceau-de-lea"] }]);
    expect(j.settings.musicRoot).toBe("/Users/lea/Music");
    expect(j.history).toEqual([]);
    expect(JSON.stringify(j)).not.toContain("morceau-de-tom");
    expect(JSON.stringify(j)).not.toContain("tom@example.fr");
  });

  it("ne contient jamais le mot de passe haché ni de secret", async () => {
    const text = await (await route.GET(req("GET", "/api/account/export", { cookie: cookieOf(lea) }))).text();
    expect(text).not.toContain("scrypt$");
    expect(text).not.toMatch(/hash|sessionsAfter|password/i);
  });

  it("un compte sans aucune donnée obtient un fichier valide et vide", async () => {
    const neuf = (await A.register("neuf@example.fr", "mot-de-passe-long", "code-test")).id;
    const j = await (await route.GET(req("GET", "/api/account/export", { cookie: cookieOf(neuf) }))).json();
    expect(j.library).toEqual([]);
    expect(j.sets).toEqual([]);
    expect(j.settings).toEqual({});
  });
});
