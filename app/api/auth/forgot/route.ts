import { HOSTED } from "@/lib/mode";
import { requestPasswordReset, sameOrigin } from "@/lib/auth";

export const runtime = "nodejs";

/** Corps : { email }. Réponse identique que le compte existe ou non (aucune fuite sur les adresses inscrites). */
export async function POST(req: Request) {
  if (!HOSTED) return Response.json({ error: "pas de comptes en mode local" }, { status: 404 });
  if (!sameOrigin(req)) return Response.json({ error: "origine refusée" }, { status: 403 });
  let email = "";
  try { email = String(((await req.json()) as { email?: unknown }).email ?? ""); } catch { return Response.json({ error: "requête invalide" }, { status: 400 }); }
  await requestPasswordReset(email).catch((e) => console.error("auth/forgot :", e));
  return Response.json({ ok: true });
}
