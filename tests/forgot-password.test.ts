import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CRATEKEY_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ck-forgot-"));
process.env.CRATEKEY_SECRET = "x".repeat(40);
process.env.CRATEKEY_INVITE_CODE = "code-test";
process.env.CRATEKEY_PUBLIC_URL = "https://cratekey.test";
process.env.NEXT_PUBLIC_CRATEKEY_MODE = "hosted";

let A: typeof import("../lib/auth");
let M: typeof import("../lib/mail");
let forgot: typeof import("../app/api/auth/forgot/route");
let reset: typeof import("../app/api/auth/reset/route");

const HOST = "cratekey.test";
const post = (url: string, body: unknown, origin?: string) =>
  new Request(`https://${HOST}${url}`, { method: "POST", headers: { host: HOST, "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });

let sent: Array<{ to: string; subject: string; text: string }> = [];
const tokenOf = (text: string) => decodeURIComponent(/reinitialiser=(\S+)/.exec(text)![1]!);
let id = "";

beforeAll(async () => {
  A = await import("../lib/auth");
  M = await import("../lib/mail");
  forgot = await import("../app/api/auth/forgot/route");
  reset = await import("../app/api/auth/reset/route");
  id = (await A.register("dj@example.fr", "ancien-mot-de-passe", "code-test")).id;
});
beforeEach(() => { sent = []; A.resetAsks(); M.setMailer(async (m) => { sent.push(m); }); });

describe("mot de passe oublié", () => {
  it("répond pareil pour un compte inconnu, sans rien envoyer", async () => {
    const a = await forgot.POST(post("/api/auth/forgot", { email: "inconnu@example.fr" }));
    const b = await forgot.POST(post("/api/auth/forgot", { email: "dj@example.fr" }));
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    expect(await a.json()).toEqual(await b.json());
    expect(sent.map((m) => m.to)).toEqual(["dj@example.fr"]);
  });

  it("le mail contient un lien sur l'adresse publique, et le lien change le mot de passe une seule fois", async () => {
    await forgot.POST(post("/api/auth/forgot", { email: " DJ@Example.fr " }));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain("https://cratekey.test/connexion?reinitialiser=");
    const token = tokenOf(sent[0]!.text);
    expect((await reset.POST(post("/api/auth/reset", { token, password: "court" }))).status).toBe(400);
    expect((await reset.POST(post("/api/auth/reset", { token, password: "nouveau-mot-de-passe" }))).status).toBe(200);
    await expect(A.login("dj@example.fr", "nouveau-mot-de-passe")).resolves.toBeTruthy();
    await expect(A.login("dj@example.fr", "ancien-mot-de-passe")).rejects.toThrow();
    // déjà utilisé : le haché a changé, le lien ne marche plus
    expect((await reset.POST(post("/api/auth/reset", { token, password: "encore-un-autre-mdp" }))).status).toBe(400);
  });

  it("révoque les sessions antérieures", async () => {
    const before = Date.now() - 5000;
    await forgot.POST(post("/api/auth/forgot", { email: "dj@example.fr" }));
    await reset.POST(post("/api/auth/reset", { token: tokenOf(sent[0]!.text), password: "mdp-apres-reset-1" }));
    const cookie = `${A.COOKIE}=${A.makeToken(id, before)}`;
    const r = new Request(`https://${HOST}/x`, { headers: { cookie } });
    expect(await A.currentUser(r)).toBeNull();
  });

  it("refuse un jeton expiré, falsifié ou vide", async () => {
    const u = (await A.loadUsers()).find((x) => x.id === id)!;
    const old = A.makeResetToken(u, Date.now() - 2 * 3_600_000);
    expect((await reset.POST(post("/api/auth/reset", { token: old, password: "un-bon-mot-de-passe" }))).status).toBe(400);
    const good = A.makeResetToken(u);
    const forged = good.slice(0, -2) + (good.endsWith("aa") ? "bb" : "aa");
    expect((await reset.POST(post("/api/auth/reset", { token: forged, password: "un-bon-mot-de-passe" }))).status).toBe(400);
    expect((await reset.POST(post("/api/auth/reset", { token: "", password: "un-bon-mot-de-passe" }))).status).toBe(400);
    expect((await reset.POST(post("/api/auth/reset", { token: "a.b.c", password: "un-bon-mot-de-passe" }))).status).toBe(400);
  });

  it("plafonne à 3 demandes par adresse, ignore une adresse invalide, refuse un autre site", async () => {
    for (let i = 0; i < 5; i++) await forgot.POST(post("/api/auth/forgot", { email: "dj@example.fr" }));
    expect(sent).toHaveLength(3);
    sent = [];
    await forgot.POST(post("/api/auth/forgot", { email: "pas-une-adresse" }));
    expect(sent).toHaveLength(0);
    expect((await forgot.POST(post("/api/auth/forgot", { email: "dj@example.fr" }, "https://pirate.example"))).status).toBe(403);
    expect((await reset.POST(post("/api/auth/reset", { token: "x", password: "un-bon-mot-de-passe" }, "https://pirate.example"))).status).toBe(403);
  });

  it("un compte suspendu ne reçoit rien et un envoi en échec ne casse pas la réponse", async () => {
    const u2 = await A.register("susp@example.fr", "mot-de-passe-suspendu", "code-test");
    await A.updateUser(u2.id, { suspended: true });
    await forgot.POST(post("/api/auth/forgot", { email: "susp@example.fr" }));
    expect(sent).toHaveLength(0);
    M.setMailer(async () => { throw new Error("panne"); });
    expect((await forgot.POST(post("/api/auth/forgot", { email: "dj@example.fr" }))).status).toBe(200);
  });
});
