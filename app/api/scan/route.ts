import fs from "node:fs/promises";
import path from "node:path";
import { HOSTED } from "@/lib/mode";
import { NextResponse } from "next/server";
import os from "node:os";
import { expandHome, readJson, scanDir, writeJson } from "@/lib/storage";

export const runtime = "nodejs";

/** Liste les fichiers audio d'un dossier local et mémorise le dossier comme racine autorisée pour /api/audio. */
export async function POST(req: Request) {
  if (HOSTED) return Response.json({ error: "Désactivé en mode hébergé : le serveur ne lit pas ton disque" }, { status: 404 });
  const { dir } = (await req.json()) as { dir: string };
  const abs = path.resolve(expandHome(dir, os.homedir()));
  try {
    if (!(await fs.stat(abs)).isDirectory()) throw new Error();
  } catch {
    return NextResponse.json({ error: `Dossier introuvable : ${abs}` }, { status: 400 });
  }
  const settings = await readJson<{ scannedDirs?: string[] }>("settings.json", {});
  const dirs = new Set(settings.scannedDirs ?? []);
  dirs.add(abs);
  await writeJson("settings.json", { ...settings, scannedDirs: [...dirs] });
  return NextResponse.json({ dir: abs, files: await scanDir(abs) });
}
