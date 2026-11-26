import { HOSTED } from "@/lib/mode";
import { AuthError, resetPassword, sameOrigin } from "@/lib/auth";

export const runtime = "nodejs";

/** Corps : { token, password }. Ne connecte pas : l'utilisateur se connecte ensuite avec son nouveau mot de passe. */
export async function POST(req: Request) {
  if (!HOSTED) return Response.json({ error: "pas de comptes en mode local" }, { status: 404 });
  if (!sameOrigin(req)) return Response.json({ error: "origine refusée" }, { status: 403 });
  try {
    const b = (await req.json()) as { token?: unknown; password?: unknown };
    await resetPassword(String(b.token ?? ""), String(b.password ?? ""));
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    console.error("auth/reset :", e);
    return Response.json({ error: "requête invalide" }, { status: 400 });
  }
}
