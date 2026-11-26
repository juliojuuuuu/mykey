// Test de bout en bout du mode hébergé : lance un serveur déjà construit (standalone) et vérifie comptes + isolation.
// Usage : node scripts/smoke-hosted.mjs <dossier-contenant-server.js> [port]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? ".next/standalone");
const port = Number(process.argv[3] ?? 3917);
const base = `http://127.0.0.1:${port}`;
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ck-smoke-"));
const env = { ...process.env, NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1", CRATEKEY_DATA: data, CRATEKEY_SECRET: "s".repeat(48), CRATEKEY_INVITE_CODE: "invitation-test", CRATEKEY_ADMIN_EMAIL: "a@ex.fr", CRATEKEY_MAX_TRACKS: "5", BACKUP_DIR: data + "-backups" };

fs.mkdirSync(data + "-backups");
fs.writeFileSync(path.join(data + "-backups", "cratekey-20261115-041000.tar.gz"), "x");
const srv = spawn(process.execPath, ["server.js"], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
srv.stdout.on("data", (d) => (log += d));
srv.stderr.on("data", (d) => (log += d));

let ok = 0, ko = 0;
const check = (name, cond, extra = "") => { if (cond) { ok++; console.log("  ok  ", name); } else { ko++; console.log("  ECHEC", name, extra); } };
const json = (method, url, { cookie, body, origin } = {}) =>
  fetch(base + url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
const cookieFrom = (r) => (r.headers.get("set-cookie") ?? "").split(";")[0];

try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(base + "/api/health")).ok) break; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 59) throw new Error("le serveur ne démarre pas :\n" + log);
  }
  const health = await json("GET", "/api/health");
  check("santé", health.ok && (await health.json()).ok === true);
  const home = await fetch(base + "/");
  check("page d'accueil 200", home.status === 200);
  // Site de présentation : le contenu doit être dans le HTML envoyé (moteurs de recherche), sans cookie
  const landing = await (await fetch(base + "/")).text();
  check("présentation dans le HTML de / (visiteur)", landing.includes("Ta clé USB DJ prête") && landing.includes("Comment ça marche") && landing.includes("Questions fréquentes"));
  check("présentation : titre et description pour les moteurs de recherche", /<title>CrateKey : prépare/.test(landing) && landing.includes('name="description"'));
  check("présentation : honnête sur l'état du projet", landing.includes("Projet jeune") && landing.includes("en cours"));
  const robots = await (await fetch(base + "/robots.txt")).text();
  check("robots.txt : API et application exclues", robots.includes("Disallow: /api/") && robots.includes("Sitemap:"));
  check("sitemap.xml", (await (await fetch(base + "/sitemap.xml")).text()).includes("/cgu"));
  // Pages légales : visibles sans compte, contenu dans le HTML envoyé
  for (const [url, mot] of [["/cgu", "Conditions générales d"], ["/confidentialite", "Politique de confidentialité"], ["/mentions-legales", "Mentions légales"], ["/guide", "Guide : de CrateKey"]]) {
    const r = await fetch(base + url);
    check(`page publique ${url}`, r.status === 200 && (await r.text()).includes(mot));
  }
  check("pages légales : champs à compléter signalés", (await (await fetch(base + "/mentions-legales")).text()).includes("à compléter"));
  check("pied de page : version affichée", /CrateKey[\s\S]{0,120}v\d+\.\d+\.\d+/.test(await (await fetch(base + "/cgu")).text()));
  const login = await (await fetch(base + "/library")).text();
  check("/library sans cookie : connexion, pas l'application", login.includes("Connexion") && !login.includes("Bibliothèque</"));
  check("en-têtes de sécurité", home.headers.get("x-frame-options") === "DENY" && home.headers.get("x-content-type-options") === "nosniff" && !home.headers.get("x-powered-by"));

  check("données sans session : 401", (await json("GET", "/api/data/library")).status === 401);
  check("sets sans session : 401", (await json("GET", "/api/sets")).status === 401);
  const me0 = await (await json("GET", "/api/auth/me")).json();
  check("/me : hébergé, pas connecté", me0.hosted === true && me0.user === null);

  check("mauvais code d'invitation : 403", (await json("POST", "/api/auth/register", { body: { email: "a@ex.fr", password: "mot-de-passe-long", invite: "non" } })).status === 403);
  const regA = await json("POST", "/api/auth/register", { body: { email: "a@ex.fr", password: "mot-de-passe-long", invite: "invitation-test" } });
  check("inscription A : 200", regA.status === 200);
  const setCookie = regA.headers.get("set-cookie") ?? "";
  check("cookie HttpOnly + SameSite + Secure", /HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie) && /Secure/i.test(setCookie), setCookie);
  const cookieA = cookieFrom(regA);
  const regB = await json("POST", "/api/auth/register", { body: { email: "b@ex.fr", password: "mot-de-passe-long", invite: "invitation-test" } });
  const cookieB = cookieFrom(regB);

  check("/me connecté", (await (await json("GET", "/api/auth/me", { cookie: cookieA })).json()).user?.email === "a@ex.fr");
  check("écriture A", (await json("PUT", "/api/data/library", { cookie: cookieA, body: [{ id: "morceau-de-A" }] })).status === 200);
  check("lecture A", JSON.stringify(await (await json("GET", "/api/data/library", { cookie: cookieA })).json()) === '[{"id":"morceau-de-A"}]');
  check("B ne voit rien de A", JSON.stringify(await (await json("GET", "/api/data/library", { cookie: cookieB })).json()) === "[]");
  await json("PUT", "/api/sets", { cookie: cookieA, body: { id: "s1", name: "Set A" } });
  check("set de A visible par A seul", (await (await json("GET", "/api/sets", { cookie: cookieA })).json()).length === 1 && (await (await json("GET", "/api/sets", { cookie: cookieB })).json()).length === 0);

  check("origine étrangère refusée : 403", (await json("PUT", "/api/data/library", { cookie: cookieA, body: [], origin: "https://pirate.example" })).status === 403);
  check("/api/export fermé", (await json("POST", "/api/export", { cookie: cookieA, body: { name: "x", content: "x", outputPath: "/tmp/evil" } })).status === 404);
  check("/api/files fermé", (await json("POST", "/api/files", { cookie: cookieA, body: { action: "tags", items: [] } })).status === 404);
  check("/api/scan fermé", (await json("POST", "/api/scan", { cookie: cookieA, body: { dir: "/" } })).status === 404);
  check("/api/audio fermé", (await json("GET", "/api/audio?path=/etc/passwd.mp3", { cookie: cookieA })).status === 404);

  check("connexion : bon mot de passe", (await json("POST", "/api/auth/login", { body: { email: "a@ex.fr", password: "mot-de-passe-long" } })).status === 200);
  check("connexion : mauvais mot de passe", (await json("POST", "/api/auth/login", { body: { email: "a@ex.fr", password: "mauvais-mot-de-passe" } })).status === 401);
  const out = await json("POST", "/api/auth/logout", { cookie: cookieA });
  check("déconnexion efface le cookie", /Max-Age=0/i.test(out.headers.get("set-cookie") ?? ""));

  // Administration
  check("admin : refusé sans session", (await json("GET", "/api/admin/users")).status === 401);
  check("admin : refusé à un compte ordinaire", (await json("GET", "/api/admin/users", { cookie: cookieB })).status === 403);
  const adminList = await json("GET", "/api/admin/users", { cookie: cookieA });
  const rows = (await adminList.json()).users ?? [];
  check("admin : liste des comptes", adminList.status === 200 && rows.length === 2 && !JSON.stringify(rows).includes("scrypt"));
  const st = await (await json("GET", "/api/admin/status", { cookie: cookieA })).json();
  check("admin : état (version, sauvegardes, disque)", st.users === 2 && st.backups?.count === 1 && st.disk?.totalBytes > 0 && st.version !== "?", JSON.stringify(st.backups));
  const rowB = rows.find((r) => r.email === "b@ex.fr");
  check("limite de morceaux : refusée au-delà de 5", (await json("PUT", "/api/data/library", { cookie: cookieB, body: Array.from({ length: 6 }, (_, i) => ({ id: i })) })).status === 413);
  check("suspension d'un compte", (await json("PATCH", "/api/admin/users/" + rowB.id, { cookie: cookieA, body: { suspended: true } })).status === 200);
  check("compte suspendu : session coupée", (await json("GET", "/api/data/library", { cookie: cookieB })).status === 401);
  check("compte suspendu : connexion refusée", (await json("POST", "/api/auth/login", { body: { email: "b@ex.fr", password: "mot-de-passe-long" } })).status === 403);
  check("suppression d'un compte", (await json("DELETE", "/api/admin/users/" + rowB.id, { cookie: cookieA })).status === 200 && !fs.existsSync(path.join(data, "users", rowB.id)));

  const fg = await json("POST", "/api/auth/forgot", { body: { email: "inconnu@ex.fr" } });
  check("mot de passe oublié : réponse neutre (compte inconnu, e-mail non configuré)", fg.status === 200 && (await fg.json()).ok === true);
  check("mot de passe oublié : autre site refusé", (await json("POST", "/api/auth/forgot", { body: { email: "a@ex.fr" }, origin: "https://pirate.example" })).status === 403);
  check("réinitialisation : faux lien refusé", (await json("POST", "/api/auth/reset", { body: { token: "a.9999999999999.zzz", password: "nouveau-mot-de-passe" } })).status === 400);
  check("page de connexion avec lien de réinitialisation : 200", (await fetch(base + "/connexion?reinitialiser=abc")).status === 200);

  const users = fs.readFileSync(path.join(data, "users.json"), "utf-8");
  check("mot de passe jamais en clair sur disque", !users.includes("mot-de-passe-long") && users.includes("scrypt$"));
  check("dossier du compte supprimé, l'autre intact", fs.readdirSync(path.join(data, "users")).length === 1);
} catch (e) {
  ko++;
  console.log("ERREUR", e.message);
} finally {
  srv.kill();
  fs.rmSync(data, { recursive: true, force: true });
  fs.rmSync(data + "-backups", { recursive: true, force: true });
}
console.log(`\n${ok} réussis, ${ko} échecs`);
process.exit(ko ? 1 : 0);
