import { NextResponse } from "next/server";
import { AuthError, checkQuota, gate, readBody } from "@/lib/auth";
import { readJson, writeJson } from "@/lib/storage";
import { applyEntries, listEntries, replaceEntries, type Change, type CollectionName, type Entry } from "@/lib/storage/collection";

export const runtime = "nodejs";
const ALLOWED: Record<string, unknown> = {
  library: [], "analysis-cache": {}, history: [], settings: {},
};
/** Collections stockées une entrée par fichier (voir lib/storage/collection.ts). */
const isCollection = (n: string): n is CollectionName => n === "library" || n === "analysis-cache";
const MAX_UPSERT = 1000;
const MAX_REMOVE = 5000;

const asArray = (v: unknown, max: number): unknown[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) throw new AuthError(400, "requête invalide");
  return v;
};

/** Corps JSON -> entrées (library : tableau de morceaux avec id ; cache : objet empreinte -> analyse). */
function toEntries(name: CollectionName, v: unknown, max = Infinity): Entry[] {
  if (name === "library") {
    return asArray(v, max).map((t) => {
      const id = t && typeof t === "object" ? (t as { id?: unknown }).id : undefined;
      if (typeof id !== "string" && typeof id !== "number") throw new AuthError(400, "morceau sans identifiant");
      return { k: String(id), v: t };
    });
  }
  if (v === undefined) return [];
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).length > max) throw new AuthError(400, "requête invalide");
  return Object.entries(v as Record<string, unknown>).map(([k, x]) => ({ k, v: x }));
}

/** Quotas (nombre de morceaux, octets) calculés sur le résultat de l'écriture, avant d'écrire. */
const quotaCheck = (uid: string | null, name: CollectionName) =>
  uid ? (c: Change) => checkQuota(uid, `${name}/.delta`, Math.max(0, c.deltaBytes), name === "library" ? c.count : undefined) : undefined;

export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  const { name } = await params;
  if (!(name in ALLOWED)) return NextResponse.json({ error: "inconnu" }, { status: 404 });
  if (!isCollection(name)) return NextResponse.json(await readJson(`${name}.json`, ALLOWED[name], g.uid));
  try {
    // ?offset=&limit= : lecture par pages (le chargement du client) ; sans paramètres : tout, comme avant
    const sp = new URL(req.url).searchParams;
    const limit = sp.has("limit") ? Math.max(1, Math.min(5000, Number(sp.get("limit")) || 0)) : undefined;
    const { total, entries } = await listEntries(name, g.uid, Math.max(0, Number(sp.get("offset")) || 0), limit);
    const body = name === "library" ? entries.map((e) => e.v) : Object.fromEntries(entries.map((e) => [e.k, e.v]));
    return NextResponse.json(body, { headers: { "X-Total": String(total) } });
  } catch {
    return NextResponse.json({ error: "lecture impossible" }, { status: 500 }); // jamais « vide » sur une erreur : le client n'écrase rien
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  const { name } = await params;
  if (!(name in ALLOWED)) return NextResponse.json({ error: "inconnu" }, { status: 404 });
  try {
    const body = await readBody(req);
    if (isCollection(name)) {
      if (name === "library" ? !Array.isArray(body) : !body || typeof body !== "object" || Array.isArray(body)) throw new AuthError(400, "requête invalide");
      await replaceEntries(name, g.uid, toEntries(name, body), quotaCheck(g.uid, name));
    } else {
      if (g.uid) await checkQuota(g.uid, `${name}.json`, Buffer.byteLength(JSON.stringify(body)));
      await writeJson(`${name}.json`, body, g.uid);
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof AuthError ? e.message : "requête invalide" }, { status: e instanceof AuthError ? e.status : 400 });
  }
  return NextResponse.json({ ok: true });
}

/** Voie incrémentale : { upsert, remove } (library) ou { upsert } (cache). N'écrit que ce qui change. */
export async function PATCH(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  const { name } = await params;
  if (!isCollection(name)) return NextResponse.json({ error: "inconnu" }, { status: 404 });
  try {
    const body = await readBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new AuthError(400, "requête invalide");
    const b = body as { upsert?: unknown; remove?: unknown };
    const remove = asArray(b.remove, MAX_REMOVE);
    if (remove.some((k) => typeof k !== "string" && typeof k !== "number")) throw new AuthError(400, "requête invalide");
    await applyEntries(name, g.uid, toEntries(name, b.upsert, MAX_UPSERT), remove.map(String), quotaCheck(g.uid, name));
  } catch (e) {
    return NextResponse.json({ error: e instanceof AuthError ? e.message : "requête invalide" }, { status: e instanceof AuthError ? e.status : 400 });
  }
  return NextResponse.json({ ok: true });
}
