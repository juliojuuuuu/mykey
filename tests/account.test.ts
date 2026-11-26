import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CRATEKEY_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-acc-"));
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";

let A: typeof import("../lib/auth");
let pw: typeof import("../app/api/account/password/route");

const HOST = "cratekey.test";
const req = (method: string, url: string, opts: { cookie?: string; body?: unknown; origin?: string } = {}) =>
  new Request(`https://${HOST}${url}`, {
    method,
    headers: { host: HOST, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.origin ? { origin: opts.origin } : {}), "content-type": "application/json" },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
const cookieAt = (id: string, now?: number) => `${A.COOKIE}=${A.makeToken(id, now)}`;
const post = (cookie: string | undefined, body: unknown, origin?: string) => pw.POST(req("POST", "/api/account/password", { cookie, body, origin }));

let id = "";
beforeAll(async () => {
  A = await import("../lib/auth");
  pw = await import("../app/api/account/password/route");
  id = (await A.register("jo@example.fr", "ancien-mot-de-passe", "code-test")).id;
});

describe("changement de mot de passe", () => {
  it("401 sans session, 403 depuis un autre site", async () => {
    expect((await post(undefined, { current: "x", next: "nouveau-mot-de-passe" })).status).toBe(401);
    expect((await post(cookieAt(id), { current: "ancien-mot-de-passe", next: "nouveau-mot-de-passe" }, "https://pirate.example")).status).toBe(403);
  });

  it("refuse un mauvais mot de passe actuel, un nouveau trop court, trop long ou identique", async () => {
    expect((await post(cookieAt(id), { current: "faux-faux-faux", next: "nouveau-mot-de-passe" })).status).toBe(403);
    expect((await post(cookieAt(id), { current: "ancien-mot-de-passe", next: "court" })).status).toBe(400);
    expect((await post(cookieAt(id), { current: "ancien-mot-de-passe", next: "y".repeat(201) })).status).toBe(400);
    expect((await post(cookieAt(id), { current: "ancien-mot-de-passe", next: "ancien-mot-de-passe" })).status).toBe(400);
    await expect(A.login("jo@example.fr", "ancien-mot-de-passe")).resolves.toMatchObject({ id }); // rien n'a changé
  });

  it("change le mot de passe : l'ancien ne marche plus, le nouveau oui, un cookie frais est renvoyé", async () => {
    const r = await post(cookieAt(id), { current: "ancien-mot-de-passe", next: "nouveau-mot-de-passe" });
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toMatch(/ck_session=.+HttpOnly/);
    A.resetFails();
    await expect(A.login("jo@example.fr", "ancien-mot-de-passe")).rejects.toMatchObject({ status: 401 });
    await expect(A.login("jo@example.fr", "nouveau-mot-de-passe")).resolves.toMatchObject({ id });
    expect(fs.readFileSync(path.join(process.env.CRATEKEY_DATA!, "users.json"), "utf-8")).not.toContain("nouveau-mot-de-passe");
  });

  it("révoque les sessions émises avant le changement, garde celle réémise", async () => {
    const old = cookieAt(id, Date.now() - 3_600_000); // émise il y a une heure (autre appareil)
    const fresh = (await post(cookieAt(id), { current: "nouveau-mot-de-passe", next: "troisieme-mot-de-passe" })).headers.get("set-cookie")!.split(";")[0]!;
    const me = await import("../app/api/auth/me/route");
    expect((await (await me.GET(req("GET", "/api/auth/me", { cookie: old }))).json()).user).toBeNull();
    expect((await (await me.GET(req("GET", "/api/auth/me", { cookie: fresh }))).json()).user.email).toBe("jo@example.fr");
    const data = await import(/* @vite-ignore */ ["../app/api/data", "[name]", "route"].join("/"));
    expect((await data.GET(req("GET", "/api/data/library", { cookie: old }), { params: Promise.resolve({ name: "library" }) })).status).toBe(401);
  });

  it("bloque après 10 mauvais essais", async () => {
    const c = cookieAt(id);
    for (let i = 0; i < 10; i++) expect((await post(c, { current: "faux-" + i, next: "quatrieme-mot-de-passe" })).status).toBe(403);
    expect((await post(c, { current: "troisieme-mot-de-passe", next: "quatrieme-mot-de-passe" })).status).toBe(429);
    A.resetFails();
  });

  it("le journal garde l'évènement, sans mot de passe", async () => {
    const log = fs.readFileSync(path.join(process.env.CRATEKEY_DATA!, "activity.jsonl"), "utf-8");
    expect(log).toContain("mot de passe modifié");
    expect(log).not.toMatch(/mot-de-passe/);
  });
});
