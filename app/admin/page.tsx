"use client";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/widgets";
import { useAuth } from "@/components/AuthContext";

interface Row {
  id: string; email: string; createdAt: string; lastLoginAt?: string; suspended: boolean;
  tracks: number; sets: number; bytes: number; limits: { maxTracks: number; maxBytes: number }; customLimits: boolean;
}
interface Status {
  version: string; node: string; uptimeSec: number; users: number; suspended: number; usersBytes: number;
  disk: { totalBytes: number; freeBytes: number } | null;
  backups: { configured: boolean; count: number; lastAt?: string; lastBytes?: number; ageHours?: number };
  activity: Array<{ at: string; type: string; email?: string; detail?: string }>;
}

const mo = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} Go` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.ceil(n / 1024)} Ko`);
const day = (iso?: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "jamais");
const dur = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)} j ${Math.floor((s % 86400) / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`);

export default function AdminPage() {
  const { isAdmin, email } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ id: string; tracks: string; mb: string } | null>(null);

  const load = useCallback(async () => {
    const [u, s] = await Promise.all([fetch("/api/admin/users"), fetch("/api/admin/status")]);
    if (u.ok) setRows((await u.json()).users);
    if (s.ok) setStatus(await s.json());
  }, []);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  if (!isAdmin) return <PageHeader title="Administration" sub="Cette page est réservée à l'administrateur." />;

  const call = async (url: string, method: string, body?: unknown) => {
    setMsg("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(j.error ?? "Erreur"); else await load();
    return r.ok;
  };

  const saveLimits = async () => {
    if (!edit) return;
    const limits: { maxTracks?: number; maxBytes?: number } = {};
    if (edit.tracks.trim()) limits.maxTracks = Number(edit.tracks);
    if (edit.mb.trim()) limits.maxBytes = Number(edit.mb) * 1048576;
    if (await call(`/api/admin/users/${edit.id}`, "PATCH", { limits })) setEdit(null);
  };

  const backupWarn = status && status.backups.configured && (status.backups.ageHours === undefined || status.backups.ageHours > 36);
  const diskWarn = status?.disk && status.disk.freeBytes / status.disk.totalBytes < 0.15;

  return (
    <>
      <PageHeader title="Administration" sub={`Connecté en administrateur (${email}). Les données des comptes ne sont jamais lues : seulement des totaux.`}>
        <button className="btn" onClick={() => void load()}>Actualiser</button>
      </PageHeader>
      {msg && <p role="alert" className="mb-3 text-[var(--bad)]">{msg}</p>}

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Comptes", status ? `${status.users}${status.suspended ? ` (${status.suspended} suspendus)` : ""}` : "…"],
          ["Données des comptes", status ? mo(status.usersBytes) : "…"],
          ["Disque libre", status?.disk ? `${mo(status.disk.freeBytes)} / ${mo(status.disk.totalBytes)}` : "inconnu"],
          ["Version", status ? `v${status.version} · en marche depuis ${dur(status.uptimeSec)}` : "…"],
        ].map(([k, v]) => <div key={k} className="panel stat"><span className="panel-title">{k}</span><b className="mt-1 !text-lg !leading-snug">{v}</b></div>)}
      </section>

      {status && (diskWarn || backupWarn) && (
        <div className="panel mb-4 space-y-1 border-[rgba(255,181,71,.3)] p-4 text-sm">
          {diskWarn && <p className="text-[var(--warn)]">Moins de 15 % d&apos;espace disque libre sur le serveur.</p>}
          {backupWarn && <p className="text-[var(--warn)]">{status.backups.lastAt ? `Dernière sauvegarde il y a ${status.backups.ageHours} h (plus de 36 h).` : "Aucune sauvegarde trouvée."} Vérifie le cron du serveur.</p>}
        </div>
      )}

      <section className="panel mb-4 overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left">
              {["Compte", "Inscrit", "Dernière connexion", "Morceaux", "Sets", "Espace", "Limites", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((r) => {
              const self = r.email === email;
              return (
                <tr key={r.id} className={r.suspended ? "opacity-60" : ""}>
                  <td className="px-3 py-2">{r.email}{self && <span className="chip ml-2">toi</span>}{r.suspended && <span className="chip chip-warn ml-2">suspendu</span>}</td>
                  <td className="px-3 py-2">{day(r.createdAt)}</td>
                  <td className="px-3 py-2">{day(r.lastLoginAt)}</td>
                  <td className="px-3 py-2">{r.tracks} / {r.limits.maxTracks}</td>
                  <td className="px-3 py-2">{r.sets}</td>
                  <td className="px-3 py-2">{mo(r.bytes)} / {mo(r.limits.maxBytes)}</td>
                  <td className="px-3 py-2">{r.customLimits ? "personnalisées" : "par défaut"}</td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2">
                    <button className="btn" onClick={() => setEdit({ id: r.id, tracks: String(r.limits.maxTracks), mb: String(Math.round(r.limits.maxBytes / 1048576)) })}>Limites</button>
                    {!self && <button className="btn" onClick={() => void call(`/api/admin/users/${r.id}`, "PATCH", { suspended: !r.suspended })}>{r.suspended ? "Réactiver" : "Suspendre"}</button>}
                    {!self && <button className="btn" onClick={() => window.confirm(`Supprimer définitivement le compte ${r.email} et toutes ses données ?`) && void call(`/api/admin/users/${r.id}`, "DELETE")}>Supprimer</button>}
                  </td>
                </tr>
              );
            })}
            {rows && rows.length === 0 && <tr><td className="px-3 py-4 muted" colSpan={8}>Aucun compte.</td></tr>}
          </tbody>
        </table>
      </section>

      {edit && (
        <section className="panel mb-4 space-y-2 p-4 text-sm">
          <h2 className="panel-title">Limites de ce compte</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label>Morceaux max <input className="input w-28" inputMode="numeric" value={edit.tracks} onChange={(e) => setEdit({ ...edit, tracks: e.target.value })} /></label>
            <label>Espace max (Mo) <input className="input w-28" inputMode="numeric" value={edit.mb} onChange={(e) => setEdit({ ...edit, mb: e.target.value })} /></label>
            <button className="btn btn-primary" onClick={() => void saveLimits()}>Enregistrer</button>
            <button className="btn" onClick={() => { void call(`/api/admin/users/${edit.id}`, "PATCH", { limits: null }); setEdit(null); }}>Revenir aux limites par défaut</button>
            <button className="btn" onClick={() => setEdit(null)}>Annuler</button>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel space-y-1 p-4 text-sm">
          <h2 className="panel-title">Sauvegardes</h2>
          {!status ? <p className="muted">…</p> : !status.backups.configured ? <p className="muted">Dossier des sauvegardes non relié au conteneur.</p> : (
            <>
              <p>{status.backups.count} sauvegarde{status.backups.count > 1 ? "s" : ""} conservée{status.backups.count > 1 ? "s" : ""}.</p>
              <p>Dernière : {status.backups.lastAt ? `${day(status.backups.lastAt)} (${mo(status.backups.lastBytes ?? 0)}, il y a ${status.backups.ageHours} h)` : "aucune"}.</p>
              <p className="muted text-xs">Ce panneau voit la date et la taille des fichiers ; il ne teste pas leur restauration.</p>
            </>
          )}
        </section>
        <section className="panel p-4 text-sm">
          <h2 className="panel-title mb-2">Activité récente</h2>
          <ul className="max-h-72 space-y-1 overflow-auto text-xs">
            {(status?.activity ?? []).map((a, i) => <li key={i}><span className="faint">{day(a.at)}</span> · {a.type}{a.email ? ` · ${a.email}` : ""}{a.detail ? ` · ${a.detail}` : ""}</li>)}
            {status && status.activity.length === 0 && <li className="muted">Rien pour l&apos;instant.</li>}
          </ul>
          <p className="muted mt-2 text-xs">Le journal garde le type d&apos;évènement et l&apos;e-mail, jamais d&apos;adresse IP.</p>
        </section>
      </div>
    </>
  );
}
