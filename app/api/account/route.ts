import { AuthError, clearCookie, deleteOwnAccount, gate } from "@/lib/auth";

export const runtime = "nodejs";

/** Supprime le compte de l'utilisateur connecté et toutes ses données. Corps : { password: string }. */
export async function DELETE(req: Request) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  if (!g.uid) return Response.json({ error: "pas de comptes en mode local" }, { status: 404 });
  try {
    const b = (await req.json()) as { password?: unknown };
    await deleteOwnAccount(g.uid, String(b.password ?? ""));
    return Response.json({ ok: true }, { headers: { "Set-Cookie": clearCookie() } });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    console.error("account/delete :", e); // erreur inattendue : visible dans les journaux du serveur
    return Response.json({ error: "requête invalide" }, { status: 400 });
  }
}
