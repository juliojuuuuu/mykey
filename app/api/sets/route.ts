import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { AuthError, checkQuota, gate, readBody } from "@/lib/auth";
import { rootFor, safeName, writeJson } from "@/lib/storage";

export const runtime = "nodejs";
const dir = (uid: string | null) => path.join(rootFor(uid), "sets");

export async function GET(req: Request) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  await fs.mkdir(dir(g.uid), { recursive: true });
  const out = [];
  for (const f of (await fs.readdir(dir(g.uid))).filter((f) => f.endsWith(".json"))) {
    try { out.push(JSON.parse(await fs.readFile(path.join(dir(g.uid), f), "utf-8"))); } catch { /* fichier illisible ignoré */ }
  }
  return NextResponse.json(out);
}

export async function PUT(req: Request) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  try {
    const set = (await readBody(req)) as { id?: unknown };
    const rel = `sets/${safeName(String(set.id))}.json`;
    if (g.uid) await checkQuota(g.uid, rel, Buffer.byteLength(JSON.stringify(set)));
    await writeJson(rel, set, g.uid);
  } catch (e) {
    return NextResponse.json({ error: e instanceof AuthError ? e.message : "requête invalide" }, { status: e instanceof AuthError ? e.status : 400 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  let id: string;
  try { id = safeName(new URL(req.url).searchParams.get("id") ?? ""); } catch { return NextResponse.json({ error: "id invalide" }, { status: 400 }); }
  await fs.rm(path.join(dir(g.uid), `${id}.json`), { force: true });
  return NextResponse.json({ ok: true });
}
