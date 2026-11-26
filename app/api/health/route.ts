export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sonde de santé publique (Docker, Uptime Kuma) : ne révèle rien. */
export function GET() {
  return Response.json({ ok: true });
}
