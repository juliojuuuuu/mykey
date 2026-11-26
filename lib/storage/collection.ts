/**
 * Collections volumineuses (bibliothèque, cache d'analyse) stockées PAR LOTS : `<nom>/lot-<ordre>.json` (≤ 200 entrées chacun)
 * + `<nom>/index.json` (clé -> lot). Écrire 200 morceaux = 1 ou 2 fichiers, jamais la collection entière ; un morceau modifié
 * réécrit seulement son lot. Pourquoi pas un fichier par morceau : ~0,7 ms par fichier (écriture atomique) = trop lent pour 20 000.
 * Tout passe par writeJson (atomique, mis en file). Un lot illisible lève une erreur : jamais d'écrasement sur une erreur de lecture.
 * L'index est une aide : absent, illisible ou en désaccord avec les lots, il est reconstruit en relisant les lots.
 * Migration : l'ancien `<nom>.json` est lu une fois, versé dans les lots, puis renommé `<nom>.json.migre.bak` (jamais supprimé).
 * Hypothèse : un seul processus serveur écrit (comme la file d'attente de writeJson).
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { rootFor, writeJson } from "./index";

export interface Entry { k: string; v: unknown }
export type CollectionName = "library" | "analysis-cache";
export interface Change { count: number; deltaBytes: number }

const LOT = 200; // entrées par lot
const PAR_LOT = 16; // lectures simultanées
const sha = (s: string) => crypto.createHash("sha1").update(s).digest("hex");
const dirOf = (name: string, uid?: string | null) => path.join(rootFor(uid), name);
const isLot = (f: string) => f.startsWith("lot-") && f.endsWith(".json");

interface State { index: Map<string, string>; lots: Map<string, number> } // clé -> lot ; lot -> nombre d'entrées
const states = new Map<string, State>();
const locks = new Map<string, Promise<unknown>>();
let seq = 0;
const newLotName = () => `lot-${String(Date.now()).padStart(14, "0")}-${String(seq++ % 1_000_000).padStart(6, "0")}.json`;

/** Une opération à la fois par collection et par compte : l'index en mémoire reste cohérent avec les fichiers. */
function locked<T>(name: string, uid: string | null | undefined, fn: () => Promise<T>): Promise<T> {
  const key = `${rootFor(uid)}|${name}`;
  const run = (locks.get(key) ?? Promise.resolve()).catch(() => undefined).then(fn);
  locks.set(key, run);
  return run.finally(() => { if (locks.get(key) === run) locks.delete(key); });
}

async function inBatches<T, R>(items: T[], fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += PAR_LOT) out.push(...(await Promise.all(items.slice(i, i + PAR_LOT).map(fn))));
  return out;
}

/** Lot lu : entrées + taille du fichier. Absent = vide ; illisible = erreur (on n'écrase jamais). */
async function readLot(name: string, uid: string | null | undefined, lot: string): Promise<{ entries: Entry[]; bytes: number }> {
  let text: string;
  try { text = await fs.readFile(path.join(dirOf(name, uid), lot), "utf-8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { entries: [], bytes: 0 };
    throw e;
  }
  const j = JSON.parse(text) as { entries?: Entry[] };
  if (!Array.isArray(j.entries)) throw new Error(`lot illisible : ${lot}`);
  return { entries: j.entries, bytes: Buffer.byteLength(text) };
}

async function loadState(name: CollectionName, uid: string | null | undefined): Promise<State> {
  const key = `${rootFor(uid)}|${name}`;
  const cached = states.get(key);
  if (cached) return cached;
  let files: string[] = [];
  try { files = (await fs.readdir(dirOf(name, uid))).filter(isLot).sort(); } catch { /* dossier absent */ }
  let st: State | null = null;
  try {
    const idx = JSON.parse(await fs.readFile(path.join(dirOf(name, uid), "index.json"), "utf-8")) as Record<string, string>;
    const lots = new Map<string, number>();
    for (const l of Object.values(idx)) lots.set(l, (lots.get(l) ?? 0) + 1);
    // l'index n'est cru que s'il décrit exactement les lots présents
    if (lots.size === files.length && files.every((f) => lots.has(f))) st = { index: new Map(Object.entries(idx)), lots };
  } catch { /* index absent ou abîmé : reconstruction */ }
  if (!st) {
    st = { index: new Map(), lots: new Map() };
    for (const f of files) {
      const { entries } = await readLot(name, uid, f);
      for (const e of entries) st.index.set(e.k, f);
      st.lots.set(f, entries.length);
    }
  }
  states.set(key, st);
  return st;
}

/** Entrées d'un ancien fichier : tableau (library, clé = id) ou objet (cache, clé = empreinte). */
function legacyEntries(name: CollectionName, data: unknown): Entry[] {
  if (name === "library") {
    if (!Array.isArray(data)) throw new Error("library.json n'est pas un tableau");
    return data.map((t) => {
      const id = t && typeof t === "object" ? (t as { id?: unknown }).id : undefined;
      return { k: id !== undefined && id !== null ? String(id) : `sans-id:${sha(JSON.stringify(t))}`, v: t };
    });
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("analysis-cache.json n'est pas un objet");
  return Object.entries(data as Record<string, unknown>).map(([k, v]) => ({ k, v }));
}

/** Applique suppressions puis ajouts/modifications (appelé verrou pris). `check` (quotas) passe AVANT toute écriture. */
async function apply(name: CollectionName, uid: string | null | undefined, upsert: Entry[], remove: string[], check?: (c: Change) => Promise<void>): Promise<void> {
  const st = await loadState(name, uid);
  const up = new Map(upsert.map((e) => [e.k, e])); // doublons : le dernier gagne
  const work = new Map<string, { entries: Entry[]; old: number }>(); // lots touchés
  const open = async (lot: string) => {
    let w = work.get(lot);
    if (!w) { const r = await readLot(name, uid, lot); w = { entries: r.entries, old: r.bytes }; work.set(lot, w); }
    return w;
  };
  const counts = new Map(st.lots); // nombre d'entrées par lot après opération
  const where = new Map<string, string>(); // clé -> lot après opération (seulement ce qui change)
  let removed = 0, added = 0;
  for (const k of new Set(remove)) {
    const lot = st.index.get(k);
    if (!lot || up.has(k)) continue;
    const w = await open(lot);
    w.entries = w.entries.filter((e) => e.k !== k);
    counts.set(lot, (counts.get(lot) ?? 1) - 1);
    where.set(k, "");
    removed++;
  }
  const fresh: Entry[] = [];
  const byLot = new Map<string, Map<string, Entry>>();
  for (const e of up.values()) {
    const lot = st.index.get(e.k);
    if (!lot) { fresh.push(e); continue; }
    if (!byLot.has(lot)) byLot.set(lot, new Map());
    byLot.get(lot)!.set(e.k, e);
  }
  for (const [lot, m] of byLot) {
    const w = await open(lot);
    w.entries = w.entries.map((x) => m.get(x.k) ?? x);
  }
  // nouvelles entrées : on complète le dernier lot, puis on en crée
  let target = [...counts.keys()].sort().pop();
  for (const e of fresh) {
    if (!target || (counts.get(target) ?? 0) >= LOT) { target = newLotName(); counts.set(target, 0); work.set(target, { entries: [], old: 0 }); }
    (await open(target)).entries.push(e);
    counts.set(target, (counts.get(target) ?? 0) + 1);
    where.set(e.k, target);
    added++;
  }
  if (check) {
    const delta = [...work.values()].reduce((n, w) => n + (w.entries.length ? Buffer.byteLength(JSON.stringify({ entries: w.entries })) : 0) - w.old, 0);
    await check({ count: st.index.size + added - removed, deltaBytes: delta });
  }
  try {
    await inBatches([...work.entries()], async ([lot, w]) => {
      if (w.entries.length) await writeJson(`${name}/${lot}`, { entries: w.entries }, uid, 0);
    });
    for (const [k, lot] of where) { if (lot) st.index.set(k, lot); else st.index.delete(k); }
    for (const [lot, n] of counts) { if (n > 0) st.lots.set(lot, n); else st.lots.delete(lot); }
    await writeJson(`${name}/index.json`, Object.fromEntries(st.index), uid, 0);
    await inBatches([...work.entries()].filter(([, w]) => !w.entries.length), ([lot]) => fs.rm(path.join(dirOf(name, uid), lot), { force: true }));
  } catch (e) {
    states.delete(`${rootFor(uid)}|${name}`); // état incertain : on relira les fichiers
    throw e;
  }
}

/** Ancien fichier → lots, puis renommage en .migre.bak. Invalide : erreur, rien n'est touché. */
async function migrate(name: CollectionName, uid: string | null | undefined): Promise<void> {
  const old = path.join(rootFor(uid), `${name}.json`);
  let text: string;
  try { text = await fs.readFile(old, "utf-8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
    throw e;
  }
  const entries = legacyEntries(name, JSON.parse(text));
  for (let i = 0; i < entries.length; i += LOT) await apply(name, uid, entries.slice(i, i + LOT), []);
  // dernier pas : si on s'arrête avant, la relance réécrit les mêmes entrées (idempotent)
  let bak = `${old}.migre.bak`;
  try { await fs.access(bak); bak = `${old}.migre.${Date.now()}.bak`; } catch { /* pas de sauvegarde précédente */ }
  await fs.rename(old, bak);
}

const run = <T>(name: CollectionName, uid: string | null | undefined, fn: (st: State) => Promise<T>) =>
  locked(name, uid, async () => { await migrate(name, uid); return fn(await loadState(name, uid)); });

export const applyEntries = (name: CollectionName, uid: string | null | undefined, upsert: Entry[], remove: string[], check?: (c: Change) => Promise<void>) =>
  run(name, uid, () => apply(name, uid, upsert, remove, check));

/** Remplacement complet (ancien PUT) : écrit les entrées reçues, supprime les autres. */
export const replaceEntries = (name: CollectionName, uid: string | null | undefined, entries: Entry[], check?: (c: Change) => Promise<void>) =>
  run(name, uid, (st) => {
    const keep = new Set(entries.map((e) => e.k));
    return apply(name, uid, entries, [...st.index.keys()].filter((k) => !keep.has(k)), check);
  });

export const count = (name: CollectionName, uid?: string | null) => run(name, uid, async (st) => st.index.size);

/** Une page (ordre d'insertion) : sert au chargement par morceaux et à la lecture complète (limit absent). */
export const listEntries = (name: CollectionName, uid?: string | null, offset = 0, limit?: number) =>
  run(name, uid, async (st) => {
    const end = limit === undefined ? Infinity : offset + limit;
    const need: string[] = [];
    const skip: number[] = [];
    let pos = 0;
    for (const lot of [...st.lots.keys()].sort()) {
      const n = st.lots.get(lot)!;
      if (pos + n > offset && pos < end) { need.push(lot); skip.push(pos); }
      pos += n;
    }
    const read = await inBatches(need, (l) => readLot(name, uid, l));
    const entries = read.flatMap((r, i) => r.entries.slice(Math.max(0, offset - skip[i]!), Math.max(0, end - skip[i]!)));
    return { total: st.index.size, entries };
  });

/** Première valeur qui satisfait `pred`, sans tout garder en mémoire. */
export const findValue = <T,>(name: CollectionName, uid: string | null | undefined, pred: (v: T) => boolean) =>
  run(name, uid, async (st) => {
    for (const lot of [...st.lots.keys()].sort()) {
      const hit = (await readLot(name, uid, lot)).entries.find((e) => pred(e.v as T));
      if (hit) return hit.v as T;
    }
    return undefined;
  });

/** Compat : relecture « ancien format » (tableau pour library, objet pour le cache). */
export async function readAll(name: CollectionName, uid?: string | null): Promise<unknown> {
  const { entries } = await listEntries(name, uid);
  return name === "library" ? entries.map((e) => e.v) : Object.fromEntries(entries.map((e) => [e.k, e.v]));
}
