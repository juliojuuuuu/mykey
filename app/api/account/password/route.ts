import { AuthError, changePassword, gate, makeToken, sessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

/** Corps : { current: string, next: string }. Réémet le cookie de la session en cours (les autres sont révoquées). */
export async function POST(req: Request) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  if (!g.uid) return Response.json({ error: "pas de comptes en mode local" }, { status: 404 });
  try {
    const b = (await req.json()) as { current?: unknown; next?: unknown };
    await changePassword(g.uid, String(b.current ?? ""), String(b.next ?? ""));
    return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(makeToken(g.uid)) } });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    console.error("account/password :", e); // erreur inattendue : visible dans les journaux du serveur
    return Response.json({ error: "requête invalide" }, { status: 400 });
  }
}
