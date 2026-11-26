import { AuthError, adminGate, isUserId, removeUser, updateUser, type Limits } from "@/lib/auth";
import { userRow } from "@/lib/admin";

export const runtime = "nodejs";

const fail = (e: unknown) =>
  e instanceof AuthError ? Response.json({ error: e.message }, { status: e.status }) : Response.json({ error: "requête invalide" }, { status: 400 });

/** Corps : { suspended?: boolean, limits?: { maxTracks?: number, maxBytes?: number } | null }  (null = retour aux limites par défaut) */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const { id } = await params;
  if (!isUserId(id)) return Response.json({ error: "identifiant invalide" }, { status: 400 });
  try {
    const b = (await req.json()) as { suspended?: unknown; limits?: unknown };
    const patch: { suspended?: boolean; limits?: Limits | null } = {};
    if (b.suspended !== undefined) { if (typeof b.suspended !== "boolean") throw new Error(); patch.suspended = b.suspended; }
    if (b.limits !== undefined) {
      if (b.limits !== null && (typeof b.limits !== "object" || Array.isArray(b.limits))) throw new Error();
      patch.limits = b.limits as Limits | null;
    }
    return Response.json({ user: await userRow(await updateUser(id, patch)) });
  } catch (e) { return fail(e); }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const { id } = await params;
  if (!isUserId(id)) return Response.json({ error: "identifiant invalide" }, { status: 400 });
  try { await removeUser(id); return Response.json({ ok: true }); } catch (e) { return fail(e); }
}
