import { clearCookie, sameOrigin } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "origine refusée" }, { status: 403 });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearCookie() } });
}
