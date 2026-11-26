/** Stockage JSON local (serveur uniquement). Écriture atomique : fichier temporaire puis renommage. */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.CRATEKEY_DATA ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data"));

const NAME = /^[A-Za-z0-9_.-]+$/;
export function safeName(n: string): string {
  if (!NAME.test(n) || n.includes("..")) throw new Error("nom invalide");
  return n;
}

/** Racine des données : sans utilisateur (mode local) = DATA_DIR ; avec utilisateur = DATA_DIR/users/<id>. */
export function rootFor(uid?: string | null): string {
  return uid ? path.join(DATA_DIR, "users", safeName(uid)) : DATA_DIR;
}

export async function readJson<T>(rel: string, fallback: T, uid?: string | null): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(path.join(rootFor(uid), rel), "utf-8")) as T;
  } catch {
    return fallback;
  }
}

/** Écritures d'un même fichier mises en file (un seul processus) : l'ordre d'appel est l'ordre d'écriture. */
const queues = new Map<string, Promise<unknown>>();

/** Windows refuse parfois de renommer par-dessus un fichier qu'une autre requête est en train de lire (EPERM/EBUSY/EACCES) : on réessaie. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try { await fs.rename(from, to); return; } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (attempt < 10 && (code === "EPERM" || code === "EBUSY" || code === "EACCES")) { await new Promise((r) => setTimeout(r, 10 * (attempt + 1))); continue; }
      await fs.rm(from, { force: true }).catch(() => undefined);
      throw e;
    }
  }
}

/** `indent` : 1 par défaut (fichiers lisibles) ; 0 pour les très nombreux petits fichiers de collection. */
export async function writeJson(rel: string, data: unknown, uid?: string | null, indent = 1): Promise<void> {
  const file = path.join(rootFor(uid), rel);
  const text = JSON.stringify(data, null, indent);
  const previous = queues.get(file) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`; // nom unique : jamais partagé entre deux écritures
    await fs.writeFile(tmp, text, "utf-8");
    await renameWithRetry(tmp, file);
  });
  queues.set(file, run);
  try { await run; } finally { if (queues.get(file) === run) queues.delete(file); }
}

/** Octets occupés par un dossier (récursif). Dossier absent = 0. */
export async function dirBytes(dir: string): Promise<number> {
  let total = 0;
  let entries: import("node:fs").Dirent[];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) total += await dirBytes(full);
    else { try { total += (await fs.stat(full)).size; } catch { /* disparu entre-temps */ } }
  }
  return total;
}

/** « ~ » ou « ~/dossier » (Mac, Linux) = dossier personnel de l'utilisateur qui lance MyKey (mode local). Le reste est inchangé. */
export function expandHome(p: string, home: string): string {
  const t = p.trim();
  if (t === "~") return home;
  if (t.startsWith("~/") || t.startsWith("~\\")) return path.join(home, t.slice(2));
  return p;
}

export const AUDIO_EXT = /\.(mp3|wav|flac|aiff?|m4a)$/i;

export async function scanDir(dir: string): Promise<Array<{ path: string; name: string; size: number }>> {
  const out: Array<{ path: string; name: string; size: number }> = [];
  const walk = async (d: string) => {
    for (const e of await fs.readdir(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full);
      else if (AUDIO_EXT.test(e.name)) out.push({ path: full, name: e.name, size: (await fs.stat(full)).size });
    }
  };
  await walk(dir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
