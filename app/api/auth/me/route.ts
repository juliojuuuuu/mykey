import { HOSTED } from "@/lib/mode";
import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";

/** { hosted: false } en mode local (aucun compte) ; sinon { hosted: true, user } avec user = null si non connecté. */
export async function GET(req: Request) {
  if (!HOSTED) return Response.json({ hosted: false });
  return Response.json({ hosted: true, user: await currentUser(req) });
}
