import { HOSTED } from "@/lib/mode";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { readJson, AUDIO_EXT } from "@/lib/storage";
import { findValue } from "@/lib/storage/collection";

export const runtime = "nodejs";
const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".aif": "audio/aiff", ".aiff": "audio/aiff", ".m4a": "audio/mp4" };

/** Sert un fichier audio local (avec Range) uniquement s'il est sous un dossier scanné ou déjà dans la bibliothèque. */
export async function GET(req: Request) {
  if (HOSTED) return new Response("désactivé en mode hébergé", { status: 404 });
  const p = new URL(req.url).searchParams.get("path");
  if (!p || !AUDIO_EXT.test(p)) return new Response("refusé", { status: 403 });
  const abs = path.resolve(p);
  const settings = await readJson<{ scannedDirs?: string[]; musicRoot?: string }>("settings.json", {});
  const roots = [...(settings.scannedDirs ?? []), ...(settings.musicRoot ? [settings.musicRoot] : [])].map((r) => path.resolve(r));
  // la bibliothèque (un fichier par morceau) n'est parcourue que si le dossier ne suffit pas, et s'arrête au premier trouvé
  const allowed = roots.some((r) => abs.toLowerCase().startsWith(r.toLowerCase() + path.sep))
    || !!(await findValue<{ filePath?: string }>("library", null, (t) => typeof t?.filePath === "string" && path.resolve(t.filePath).toLowerCase() === abs.toLowerCase()));
  if (!allowed) return new Response("hors des dossiers autorisés", { status: 403 });
  let st;
  try { st = fs.statSync(abs); } catch { return new Response("introuvable", { status: 404 }); }
  const type = MIME[path.extname(abs).toLowerCase()] ?? "application/octet-stream";
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : 0;
    const end = range[2] ? Math.min(parseInt(range[2], 10), st.size - 1) : st.size - 1;
    const stream = Readable.toWeb(fs.createReadStream(abs, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${st.size}`, "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(abs)) as ReadableStream, { headers: { "Content-Type": type, "Content-Length": String(st.size), "Accept-Ranges": "bytes" } });
}
