/** Statistiques et état du service pour le panneau d'administration (serveur uniquement). */
import fs from "node:fs/promises";
import path from "node:path";
import { limitsOf, loadUsers, recentActivity, type User } from "../auth";
import { DATA_DIR, dirBytes, rootFor } from "../storage";
import { count } from "../storage/collection";

export interface UserRow {
  id: string; email: string; createdAt: string; lastLoginAt?: string; suspended: boolean;
  tracks: number; sets: number; bytes: number;
  limits: { maxTracks: number; maxBytes: number }; customLimits: boolean;
}

export async function userRow(u: User): Promise<UserRow> {
  const tracks = await count("library", u.id).catch(() => 0);
  let sets = 0;
  try { sets = (await fs.readdir(path.join(rootFor(u.id), "sets"))).filter((f) => f.endsWith(".json")).length; } catch { /* aucun set */ }
  return {
    id: u.id, email: u.email, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, suspended: !!u.suspended,
    tracks, sets, bytes: await dirBytes(rootFor(u.id)),
    limits: limitsOf(u), customLimits: !!u.limits && Object.keys(u.limits).length > 0,
  };
}

export async function allRows(): Promise<UserRow[]> {
  const users = await loadUsers();
  return Promise.all(users.map(userRow));
}

export interface Status {
  version: string; node: string; uptimeSec: number;
  users: number; suspended: number; usersBytes: number;
  disk: { totalBytes: number; freeBytes: number } | null;
  backups: { configured: boolean; count: number; lastAt?: string; lastBytes?: number; ageHours?: number };
  activity: Awaited<ReturnType<typeof recentActivity>>;
}

export async function status(now = Date.now()): Promise<Status> {
  const users = await loadUsers();
  let disk: Status["disk"] = null;
  try { const s = await fs.statfs(DATA_DIR); disk = { totalBytes: s.blocks * s.bsize, freeBytes: s.bavail * s.bsize }; } catch { /* non disponible */ }
  const backups: Status["backups"] = { configured: false, count: 0 };
  const dir = process.env.BACKUP_DIR;
  if (dir) {
    backups.configured = true;
    try {
      const files = (await fs.readdir(dir)).filter((f) => /^cratekey-.*\.tar\.gz$/.test(f));
      backups.count = files.length;
      const stats = await Promise.all(files.map(async (f) => ({ f, st: await fs.stat(path.join(dir, f)) })));
      stats.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
      if (stats[0]) {
        backups.lastAt = stats[0].st.mtime.toISOString();
        backups.lastBytes = stats[0].st.size;
        backups.ageHours = Math.round(((now - stats[0].st.mtimeMs) / 3_600_000) * 10) / 10;
      }
    } catch { /* dossier illisible : « configuré » mais aucune sauvegarde vue */ }
  }
  return {
    version: process.env.NEXT_PUBLIC_APP_VERSION ?? "?", node: process.version, uptimeSec: Math.round(process.uptime()),
    users: users.length, suspended: users.filter((u) => u.suspended).length,
    usersBytes: await dirBytes(path.join(DATA_DIR, "users")),
    disk, backups, activity: await recentActivity(40),
  };
}
