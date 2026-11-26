import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { HOSTED } from "@/lib/mode";
import { relinkPlan, type RelinkTrack } from "@/lib/relink";
import { expandHome, scanDir } from "@/lib/storage";

export const runtime = "nodejs";

/**
 * Local seulement.
 * action "check" : `paths` → indices des fichiers qui n'existent pas.
 * action "find"  : `dir` + `tracks` → nouveaux chemins trouvés par nom de fichier dans ce dossier.
 */
export async function POST(req: Request) {
  if (HOSTED) return NextResponse.json({ error: "Désactivé en mode hébergé : le serveur ne lit pas ton disque" }, { status: 404 });
  const body = await req.json();
  if (body.action === "check") {
    const paths = body.paths as string[];
    const ok = await Promise.all(paths.map((p) => fs.stat(p).then((s) => s.isFile(), () => false)));
    return NextResponse.json({ missing: ok.flatMap((v, i) => (v ? [] : [i])) });
  }
  if (body.action === "find") {
    const dir = path.resolve(expandHome(String(body.dir ?? ""), os.homedir()));
    try { if (!(await fs.stat(dir)).isDirectory()) throw new Error(); } catch { return NextResponse.json({ error: `Dossier introuvable : ${dir}` }, { status: 400 }); }
    return NextResponse.json(relinkPlan(body.tracks as RelinkTrack[], await scanDir(dir)));
  }
  return NextResponse.json({ error: "action inconnue" }, { status: 400 });
}
