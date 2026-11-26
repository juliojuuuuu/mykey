import { adminGate } from "@/lib/auth";
import { allRows } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  return Response.json({ users: await allRows() });
}
