import fs from "node:fs/promises";
import path from "node:path";
import { currentUser, gate } from "@/lib/auth";
import { readJson, rootFor } from "@/lib/storage";
import { readAll } from "@/lib/storage/collection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Portabilité : toutes les données du compte connecté dans un seul fichier JSON (jamais le mot de passe ni les données des autres). */
export async function GET(req: Request) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  if (!g.uid) return Response.json({ error: "pas de comptes en mode local" }, { status: 404 });
  const user = await currentUser(req);
  const sets: unknown[] = [];
  try {
    const dir = path.join(rootFor(g.uid), "sets");
    for (const f of (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).sort()) {
      try { sets.push(JSON.parse(await fs.readFile(path.join(dir, f), "utf-8"))); } catch { /* fichier illisible ignoré */ }
    }
  } catch { /* aucun set */ }
  const body = {
    format: "cratekey-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    account: { email: user?.email },
    library: await readAll("library", g.uid),
    sets,
    history: await readJson("history.json", [], g.uid),
    settings: await readJson("settings.json", {}, g.uid),
    analysisCache: await readAll("analysis-cache", g.uid),
  };
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(body, null, 1), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="cratekey-mes-donnees-${day}.json"`, "Cache-Control": "no-store" },
  });
}
