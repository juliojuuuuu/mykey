import { HOSTED } from "@/lib/mode";
import { AuthError, makeToken, register, sameOrigin, sessionCookie } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!HOSTED) return Response.json({ error: "pas de comptes en mode local" }, { status: 404 });
  if (!sameOrigin(req)) return Response.json({ error: "origine refusée" }, { status: 403 });
  try {
    const b = (await req.json()) as { email?: string; password?: string; invite?: string };
    const user = await register(b.email ?? "", b.password ?? "", b.invite ?? "");
    return Response.json({ user }, { headers: { "Set-Cookie": sessionCookie(makeToken(user.id)) } });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: e.message }, { status: e.status });
    return Response.json({ error: "requête invalide" }, { status: 400 });
  }
}
