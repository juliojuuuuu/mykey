import fs from "node:fs/promises";
import path from "node:path";
import { HOSTED } from "@/lib/mode";
import { NextResponse } from "next/server";
import { DATA_DIR, safeName } from "@/lib/storage";

export const runtime = "nodejs";

/** Écrit un export texte (rekordbox.xml, .m3u8) dans data/exports/ et renvoie son chemin. */
export async function POST(req: Request) {
  if (HOSTED) return NextResponse.json({ error: "Désactivé en mode hébergé : le fichier est téléchargé par le navigateur" }, { status: 404 });
  const { name, content, outputPath } = (await req.json()) as { name: string; content: string; outputPath?: string };
  const target = outputPath ? path.resolve(outputPath) : path.join(DATA_DIR, "exports", safeName(name));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, "utf-8");
  return NextResponse.json({ path: target, bytes: Buffer.byteLength(content) });
}
