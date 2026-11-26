import fs from "node:fs/promises";
import path from "node:path";
import NodeID3 from "node-id3";
import { HOSTED } from "@/lib/mode";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

interface CopyItem { from: string; to: string }
interface TagItem { path: string; bpm?: number; key?: string; comment?: string }

/**
 * action "copy" : copie (jamais déplacement) vers un dossier cible sous un nouveau nom. Refuse d'écraser.
 * action "tags" : écrit BPM, tonalité, commentaire dans les MP3 (ID3). Les autres formats sont signalés « non géré ».
 * Avec dryRun=true, rien n'est modifié : on renvoie seulement ce qui serait fait.
 */
export async function POST(req: Request) {
  if (HOSTED) return NextResponse.json({ error: "Désactivé en mode hébergé : le serveur ne touche pas à ton disque" }, { status: 404 });
  const body = await req.json();
  const results: Array<{ item: string; status: "ok" | "skipped" | "error"; detail?: string }> = [];
  if (body.action === "copy") {
    const target = path.resolve(body.targetDir as string);
    if (!body.dryRun) await fs.mkdir(target, { recursive: true });
    for (const it of body.items as CopyItem[]) {
      const dest = path.join(target, path.basename(it.to));
      try {
        const exists = await fs.stat(dest).then(() => true, () => false);
        if (exists) { results.push({ item: it.to, status: "skipped", detail: "existe déjà" }); continue; }
        if (!body.dryRun) await fs.copyFile(it.from, dest);
        results.push({ item: it.to, status: "ok" });
      } catch (e) { results.push({ item: it.to, status: "error", detail: String(e) }); }
    }
  } else if (body.action === "tags") {
    for (const it of body.items as TagItem[]) {
      if (!/\.mp3$/i.test(it.path)) { results.push({ item: it.path, status: "skipped", detail: "format non géré (MP3 uniquement)" }); continue; }
      try {
        if (!body.dryRun) {
          const tags: NodeID3.Tags = {};
          if (it.bpm) tags.bpm = String(Math.round(it.bpm));
          if (it.key) tags.initialKey = it.key;
          if (it.comment) tags.comment = { language: "fra", text: it.comment };
          const r = NodeID3.update(tags, it.path);
          if (r !== true) throw new Error(String(r));
        }
        results.push({ item: it.path, status: "ok" });
      } catch (e) { results.push({ item: it.path, status: "error", detail: String(e) }); }
    }
  } else return NextResponse.json({ error: "action inconnue" }, { status: 400 });
  return NextResponse.json({ results });
}
