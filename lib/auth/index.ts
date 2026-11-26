/**
 * Comptes (serveur uniquement) : e-mail + mot de passe, inscription sur invitation, session = cookie signé.
 * Aucune dépendance : scrypt et HMAC de `node:crypto`. Utilisateurs dans data/users.json.
 * Le mode local (HOSTED = faux) n'exige aucun compte : les routes utilisent alors la racine de données d'origine.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { HOSTED } from "../mode";
import { mailConfigured, sendMail } from "../mail";
import { SESSION_COOKIE } from "../session-cookie";
import { DATA_DIR, dirBytes, rootFor, writeJson } from "../storage";

export const COOKIE = SESSION_COOKIE;
export const SESSION_DAYS = 30;
export const MIN_PASSWORD = 10;

export interface Limits { maxTracks?: number; maxBytes?: number }
export interface User { id: string; email: string; hash: string; createdAt: string; lastLoginAt?: string; suspended?: boolean; limits?: Limits; sessionsAfter?: number }
export type PublicUser = { id: string; email: string };
export type SessionUser = PublicUser & { isAdmin: boolean };

/** Administrateur = le compte dont l'e-mail est dans CRATEKEY_ADMIN_EMAIL (lu à la demande). */
export const isAdminEmail = (email: string) => {
  const a = process.env.CRATEKEY_ADMIN_EMAIL;
  return !!a && normEmail(a) === normEmail(email);
};

/** Limites par défaut (variables d'environnement), modifiables compte par compte par l'administrateur. */
export const defaultLimits = (): Required<Limits> => ({
  maxTracks: Number(process.env.CRATEKEY_MAX_TRACKS) || 3000,
  maxBytes: (Number(process.env.CRATEKEY_MAX_MB) || 300) * 1024 * 1024,
});
export const limitsOf = (u: Pick<User, "limits">): Required<Limits> => ({ ...defaultLimits(), ...(u.limits ?? {}) });

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const normEmail = (e: string) => e.trim().toLowerCase();

// --- mots de passe -------------------------------------------------------------------------
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltHex, keyHex] = stored.split("$");
  if (alg !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const got = crypto.scryptSync(pw, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(got, expected);
}
const DUMMY_HASH = hashPassword("mot-de-passe-factice");

// --- jeton de session (userId.expiration.signature) ---------------------------------------
function secret(): string {
  const s = process.env.CRATEKEY_SECRET;
  if (!s || s.length < 32) throw new Error("CRATEKEY_SECRET manquant ou trop court (32 caractères minimum)");
  return s;
}
const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("base64url");

export function makeToken(userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + SESSION_DAYS * 86_400_000}`;
  return `${payload}.${sign(payload)}`;
}
/** Jeton valide → { id, iat } (iat = date d'émission en ms, déduite de l'expiration), sinon null. */
export function readSession(token: string | undefined, now = Date.now()): { id: string; iat: number } | null {
  if (!token) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const payload = token.slice(0, i), sig = token.slice(i + 1);
  const good = sign(payload);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const [id, exp] = payload.split(".");
  if (!id || !exp || Number(exp) < now) return null;
  return { id, iat: Number(exp) - SESSION_DAYS * 86_400_000 };
}
export function readToken(token: string | undefined, now = Date.now()): string | null {
  return readSession(token, now)?.id ?? null;
}

export function cookieValue(req: Request, name = COOKIE): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}
export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86_400}${secure}`;
}
export function clearCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

// --- utilisateurs (écritures sérialisées : un seul processus) -----------------------------
let chain: Promise<unknown> = Promise.resolve();
const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
};
/** Journal d'activité (sans adresse IP) : une ligne JSON par évènement, dans data/activity.jsonl. Échec silencieux. */
export async function logActivity(type: string, email?: string, detail?: string): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.appendFile(path.join(DATA_DIR, "activity.jsonl"), JSON.stringify({ at: new Date().toISOString(), type, ...(email ? { email } : {}), ...(detail ? { detail } : {}) }) + "\n");
  } catch { /* le journal ne doit jamais bloquer une action */ }
}
export async function recentActivity(max = 50): Promise<Array<{ at: string; type: string; email?: string; detail?: string }>> {
  try {
    const fh = await fs.open(path.join(DATA_DIR, "activity.jsonl"), "r");
    try {
      const { size } = await fh.stat();
      const len = Math.min(size, 64 * 1024);
      const buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, size - len);
      const lines = buf.toString("utf-8").split("\n").filter(Boolean);
      if (size > len) lines.shift(); // première ligne probablement coupée
      const out = [];
      for (const l of lines.slice(-max)) { try { out.push(JSON.parse(l)); } catch { /* ligne abîmée ignorée */ } }
      return out.reverse();
    } finally { await fh.close(); }
  } catch { return []; }
}

/** Fichier absent = aucun compte ; fichier illisible = ERREUR (jamais d'écrasement silencieux de tous les comptes). */
export async function loadUsers(): Promise<User[]> {
  let text: string;
  try { text = await fs.readFile(path.join(DATA_DIR, "users.json"), "utf-8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const list: unknown = JSON.parse(text);
  if (!Array.isArray(list)) throw new Error("users.json : format inattendu");
  return list as User[];
}

export class AuthError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function register(email: string, password: string, invite: string): Promise<PublicUser> {
  const code = process.env.CRATEKEY_INVITE_CODE;
  if (!code) throw new AuthError(403, "Inscriptions fermées");
  const a = Buffer.from(String(invite ?? "")), b = Buffer.from(code);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new AuthError(403, "Code d'invitation invalide");
  const mail = normEmail(email ?? "");
  if (!EMAIL.test(mail)) throw new AuthError(400, "Adresse e-mail invalide");
  if (typeof password !== "string" || password.length < MIN_PASSWORD) throw new AuthError(400, `Mot de passe : ${MIN_PASSWORD} caractères minimum`);
  if (password.length > 200) throw new AuthError(400, "Mot de passe trop long");
  return exclusive(async () => {
    const users = await loadUsers();
    if (users.some((u) => u.email === mail)) throw new AuthError(409, "Un compte existe déjà avec cette adresse");
    const user: User = { id: crypto.randomBytes(12).toString("hex"), email: mail, hash: hashPassword(password), createdAt: new Date().toISOString(), lastLoginAt: new Date().toISOString() };
    await writeJson("users.json", [...users, user]);
    void logActivity("inscription", user.email);
    return { id: user.id, email: user.email };
  });
}

/** Limite les essais : 10 échecs par adresse et par 15 minutes (mémoire du processus). */
const fails = new Map<string, number[]>();
const WINDOW = 15 * 60_000, MAX_FAILS = 10;
export function tooManyFails(key: string, now = Date.now()): boolean {
  const list = (fails.get(key) ?? []).filter((t) => now - t < WINDOW);
  fails.set(key, list);
  return list.length >= MAX_FAILS;
}
const noteFail = (key: string, now = Date.now()) => fails.set(key, [...(fails.get(key) ?? []), now]);
export const resetFails = () => fails.clear();

export async function login(email: string, password: string): Promise<PublicUser> {
  const mail = normEmail(email ?? "");
  if (tooManyFails(mail)) throw new AuthError(429, "Trop d'essais, réessaie dans quelques minutes");
  const user = (await loadUsers()).find((u) => u.email === mail);
  const ok = verifyPassword(typeof password === "string" ? password.slice(0, 200) : "", user?.hash ?? DUMMY_HASH);
  if (!user || !ok) { noteFail(mail); void logActivity("connexion refusée", mail); throw new AuthError(401, "E-mail ou mot de passe incorrect"); }
  if (user.suspended) { void logActivity("connexion refusée (compte suspendu)", mail); throw new AuthError(403, "Compte suspendu. Contacte l'administrateur."); }
  await exclusive(async () => {
    const users = await loadUsers();
    await writeJson("users.json", users.map((u) => (u.id === user.id ? { ...u, lastLoginAt: new Date().toISOString() } : u)));
  }).catch(() => undefined);
  void logActivity("connexion", mail);
  return { id: user.id, email: user.email };
}

/** Utilisateur de la requête, ou null. En mode local (non hébergé) : toujours null et aucune exigence. */
export async function currentUser(req: Request): Promise<SessionUser | null> {
  const s = readSession(cookieValue(req));
  if (!s) return null;
  const u = (await loadUsers()).find((x) => x.id === s.id);
  if (!u || u.suspended) return null; // un compte suspendu perd sa session immédiatement
  if (u.sessionsAfter && s.iat < u.sessionsAfter) return null; // sessions émises avant un changement de mot de passe
  return { id: u.id, email: u.email, isAdmin: isAdminEmail(u.email) };
}

/** Contrôle commun des routes de données. Renvoie { uid } (uid = null en mode local) ou une réponse d'erreur. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin"), host = req.headers.get("host");
  if (!origin || !host) return true;
  try { return new URL(origin).host === host; } catch { return false; }
}

export async function gate(req: Request): Promise<{ uid: string | null } | { error: Response }> {
  if (!HOSTED) return { uid: null };
  if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req)) return { error: Response.json({ error: "origine refusée" }, { status: 403 }) };
  const user = await currentUser(req);
  if (!user) return { error: Response.json({ error: "connexion requise" }, { status: 401 }) };
  return { uid: user.id };
}

/**
 * Change le mot de passe du compte. Exige l'ancien. Les sessions émises avant ce moment (autres appareils, cookie volé) sont refusées ;
 * l'appelant doit réémettre un cookie pour la session en cours (voir la route).
 */
export async function changePassword(uid: string, current: string, next: string): Promise<void> {
  const key = `pw:${uid}`;
  if (tooManyFails(key)) throw new AuthError(429, "Trop d'essais, réessaie dans quelques minutes");
  if (typeof next !== "string" || next.length < MIN_PASSWORD) throw new AuthError(400, `Nouveau mot de passe : ${MIN_PASSWORD} caractères minimum`);
  if (next.length > 200) throw new AuthError(400, "Mot de passe trop long");
  const email = await exclusive(async () => {
    const users = await loadUsers();
    const u = users.find((x) => x.id === uid);
    if (!u) throw new AuthError(401, "connexion requise");
    if (!verifyPassword(typeof current === "string" ? current.slice(0, 200) : "", u.hash)) { noteFail(key); throw new AuthError(403, "Mot de passe actuel incorrect"); }
    if (current === next) throw new AuthError(400, "Le nouveau mot de passe doit être différent de l'actuel");
    u.hash = hashPassword(next);
    u.sessionsAfter = Date.now();
    await writeJson("users.json", users);
    return u.email;
  });
  void logActivity("mot de passe modifié", email);
}

// --- mot de passe oublié -------------------------------------------------------------------
// Jeton sans stockage : uid.expiration.signature, où la signature couvre aussi le haché ACTUEL du mot de passe.
// Conséquence : le lien ne sert qu'une fois (le haché change) et expire après 1 h.
export const RESET_MINUTES = 60;
const resetSig = (payload: string, hash: string) => crypto.createHmac("sha256", secret()).update(`reset:${payload}:${hash}`).digest("base64url");
export function makeResetToken(u: Pick<User, "id" | "hash">, now = Date.now()): string {
  const payload = `${u.id}.${now + RESET_MINUTES * 60_000}`;
  return `${payload}.${resetSig(payload, u.hash)}`;
}
function parseResetToken(token: string, users: User[], now = Date.now()): User | null {
  const [id, exp, sig] = String(token ?? "").split(".");
  if (!id || !exp || !sig || Number(exp) < now) return null;
  const u = users.find((x) => x.id === id);
  if (!u || u.suspended) return null;
  const good = resetSig(`${id}.${exp}`, u.hash);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  return u;
}

const asks = new Map<string, number[]>();
/** Plafonne les demandes : 3 par adresse et 40 au total par heure (protège la boîte du destinataire et le quota d'envoi). */
function askLimited(key: string, max: number, now: number): boolean {
  const list = (asks.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (list.length >= max) { asks.set(key, list); return true; }
  asks.set(key, [...list, now]);
  return false;
}
export const resetAsks = () => asks.clear();

/**
 * Demande de réinitialisation. Ne révèle JAMAIS si l'adresse a un compte : la route répond toujours pareil.
 * Les échecs d'envoi sont journalisés côté serveur (console), pas renvoyés à l'appelant.
 */
export async function requestPasswordReset(email: string, now = Date.now()): Promise<void> {
  const mail = normEmail(email ?? "");
  if (!EMAIL.test(mail)) return;
  if (askLimited(`forgot:${mail}`, 3, now) || askLimited("forgot:*", 40, now)) return;
  const u = (await loadUsers()).find((x) => x.email === mail);
  if (!u || u.suspended) return;
  if (!mailConfigured()) { console.error("mot de passe oublié : e-mail non configuré (BREVO_API_KEY / MAIL_FROM), rien envoyé"); return; }
  const base = (process.env.CRATEKEY_PUBLIC_URL ?? "https://cratekey.julioju.com").replace(/\/+$/, "");
  const link = `${base}/connexion?reinitialiser=${encodeURIComponent(makeResetToken(u, now))}`;
  try {
    await sendMail({
      to: u.email,
      subject: "MyKey : réinitialiser ton mot de passe",
      text: `Bonjour,\n\nQuelqu'un (sans doute toi) a demandé à réinitialiser le mot de passe de ton compte MyKey.\n\nPour choisir un nouveau mot de passe (lien valable ${RESET_MINUTES} minutes, utilisable une seule fois) :\n${link}\n\nSi ce n'est pas toi, ignore ce message : ton mot de passe actuel reste valable.\n`,
    });
    void logActivity("réinitialisation demandée", u.email);
  } catch (e) { console.error("mot de passe oublié : envoi impossible :", e instanceof Error ? e.message : e); }
}

/** Applique le nouveau mot de passe si le lien est valable. Révoque toutes les sessions existantes. */
export async function resetPassword(token: string, next: string): Promise<void> {
  if (typeof next !== "string" || next.length < MIN_PASSWORD) throw new AuthError(400, `Mot de passe : ${MIN_PASSWORD} caractères minimum`);
  if (next.length > 200) throw new AuthError(400, "Mot de passe trop long");
  const email = await exclusive(async () => {
    const users = await loadUsers();
    const u = parseResetToken(token, users);
    if (!u) throw new AuthError(400, "Lien invalide ou expiré : refais une demande");
    u.hash = hashPassword(next);
    u.sessionsAfter = Date.now();
    await writeJson("users.json", users);
    return u.email;
  });
  fails.delete(email);
  void logActivity("mot de passe réinitialisé", email);
}

/**
 * Suppression de son propre compte (droit à l'effacement) : mot de passe exigé, compte ET fichiers effacés.
 * Le compte administrateur ne peut pas être supprimé ici (il serait sans successeur).
 * Le journal d'activité n'y garde PAS l'adresse e-mail (l'évènement est consigné sans identifiant).
 */
export async function deleteOwnAccount(uid: string, password: string): Promise<void> {
  const key = `del:${uid}`;
  if (tooManyFails(key)) throw new AuthError(429, "Trop d'essais, réessaie dans quelques minutes");
  await exclusive(async () => {
    const users = await loadUsers();
    const u = users.find((x) => x.id === uid);
    if (!u) throw new AuthError(401, "connexion requise");
    if (isAdminEmail(u.email)) throw new AuthError(400, "Le compte administrateur ne peut pas être supprimé ici");
    if (!verifyPassword(typeof password === "string" ? password.slice(0, 200) : "", u.hash)) { noteFail(key); throw new AuthError(403, "Mot de passe incorrect"); }
    await writeJson("users.json", users.filter((x) => x.id !== uid));
  });
  await fs.rm(rootFor(uid), { recursive: true, force: true });
  void logActivity("compte supprimé par son propriétaire");
}

/** Administration : garde commune des routes /api/admin/*. */
export async function adminGate(req: Request): Promise<{ admin: SessionUser } | { error: Response }> {
  if (!HOSTED) return { error: Response.json({ error: "introuvable" }, { status: 404 }) };
  if (req.method !== "GET" && !sameOrigin(req)) return { error: Response.json({ error: "origine refusée" }, { status: 403 }) };
  const user = await currentUser(req);
  if (!user) return { error: Response.json({ error: "connexion requise" }, { status: 401 }) };
  if (!user.isAdmin) return { error: Response.json({ error: "réservé à l'administrateur" }, { status: 403 }) };
  return { admin: user };
}

const ID = /^[0-9a-f]{24}$/;
export const isUserId = (id: string) => ID.test(id);

/** Modifie suspension et/ou limites d'un compte. L'administrateur ne peut pas se suspendre lui-même. */
export async function updateUser(id: string, patch: { suspended?: boolean; limits?: Limits | null }): Promise<User> {
  return exclusive(async () => {
    const users = await loadUsers();
    const u = users.find((x) => x.id === id);
    if (!u) throw new AuthError(404, "Compte introuvable");
    if (patch.suspended && isAdminEmail(u.email)) throw new AuthError(400, "L'administrateur ne peut pas être suspendu");
    if (patch.suspended !== undefined) u.suspended = patch.suspended || undefined;
    if (patch.limits !== undefined) {
      const l = patch.limits;
      if (l === null) delete u.limits;
      else {
        const clean: Limits = {};
        if (l.maxTracks !== undefined) { if (!Number.isInteger(l.maxTracks) || l.maxTracks < 0 || l.maxTracks > 1_000_000) throw new AuthError(400, "Limite de morceaux invalide"); clean.maxTracks = l.maxTracks; }
        if (l.maxBytes !== undefined) { if (!Number.isFinite(l.maxBytes) || l.maxBytes < 0 || l.maxBytes > 1e12) throw new AuthError(400, "Limite d'espace invalide"); clean.maxBytes = Math.round(l.maxBytes); }
        u.limits = clean;
      }
    }
    await writeJson("users.json", users);
    void logActivity(patch.suspended === undefined ? "limites modifiées" : patch.suspended ? "compte suspendu" : "compte réactivé", u.email);
    return u;
  });
}

/** Supprime le compte ET ses fichiers. L'administrateur ne peut pas se supprimer lui-même. */
export async function removeUser(id: string): Promise<void> {
  const email = await exclusive(async () => {
    const users = await loadUsers();
    const u = users.find((x) => x.id === id);
    if (!u) throw new AuthError(404, "Compte introuvable");
    if (isAdminEmail(u.email)) throw new AuthError(400, "L'administrateur ne peut pas être supprimé");
    await writeJson("users.json", users.filter((x) => x.id !== id));
    return u.email;
  });
  await fs.rm(rootFor(id), { recursive: true, force: true });
  void logActivity("compte supprimé", email);
}

/** Refuse une écriture qui ferait dépasser les limites du compte (morceaux, espace disque). */
export async function checkQuota(uid: string, rel: string, newBytes: number, trackCount?: number): Promise<void> {
  const u = (await loadUsers()).find((x) => x.id === uid);
  if (!u) throw new AuthError(401, "connexion requise");
  const lim = limitsOf(u);
  if (trackCount !== undefined && trackCount > lim.maxTracks) throw new AuthError(413, `Limite atteinte : ${lim.maxTracks} morceaux par compte`);
  const used = await dirBytes(rootFor(uid));
  let current = 0;
  try { current = (await fs.stat(path.join(rootFor(uid), rel))).size; } catch { /* nouveau fichier */ }
  if (used - current + newBytes > lim.maxBytes) throw new AuthError(413, `Limite d'espace atteinte (${Math.round(lim.maxBytes / 1048576)} Mo par compte)`);
}

/** Taille maximale d'un corps JSON de données (octets). */
export const MAX_BODY = 25 * 1024 * 1024;
export async function readBody(req: Request): Promise<unknown> {
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY) throw new AuthError(413, "Données trop volumineuses");
  return JSON.parse(text);
}
