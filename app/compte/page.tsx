"use client";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/widgets";
import { useAuth } from "@/components/AuthContext";

export default function AccountPage() {
  const { email } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [delPw, setDelPw] = useState("");
  const [delSure, setDelSure] = useState(false);
  const [delMsg, setDelMsg] = useState("");
  const [delBusy, setDelBusy] = useState(false);

  if (!email) return <PageHeader title="Mon compte" sub="Les comptes n'existent qu'en version en ligne." />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (next !== again) return setMsg({ ok: false, text: "Les deux nouveaux mots de passe ne sont pas identiques." });
    setBusy(true);
    try {
      const r = await fetch("/api/account/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, next }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setMsg({ ok: true, text: "Mot de passe modifié. Tes autres appareils ont été déconnectés." }); setCurrent(""); setNext(""); setAgain(""); }
      else setMsg({ ok: false, text: j.error ?? "Erreur" });
    } catch { setMsg({ ok: false, text: "Le serveur ne répond pas" }); }
    setBusy(false);
  };

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDelMsg(""); setDelBusy(true);
    try {
      const r = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: delPw }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { window.location.assign("/"); return; }
      setDelMsg(j.error ?? "Erreur");
    } catch { setDelMsg("Le serveur ne répond pas"); }
    setDelBusy(false);
  };

  return (
    <>
      <PageHeader title="Mon compte" sub={`Connecté avec ${email}.`} />
      <div className="max-w-xl space-y-4">
        <form onSubmit={submit} className="panel space-y-3 p-5 text-sm">
          <h2 className="panel-title">Changer de mot de passe</h2>
          <label className="block">Mot de passe actuel <input className="input w-full" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
          <label className="block">Nouveau mot de passe <span className="faint">(10 caractères minimum)</span>
            <input className="input w-full" type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} /></label>
          <label className="block">Nouveau mot de passe, encore une fois <input className="input w-full" type="password" autoComplete="new-password" required minLength={10} value={again} onChange={(e) => setAgain(e.target.value)} /></label>
          {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-[var(--ok)]" : "text-[var(--bad)]"}>{msg.text}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? "…" : "Changer le mot de passe"}</button>
          <p className="faint text-xs">Après le changement, les sessions ouvertes sur tes autres appareils sont fermées ; celle-ci reste ouverte.</p>
        </form>

        <section className="panel space-y-2 p-5 text-sm">
          <h2 className="panel-title">Mes données</h2>
          <p className="leading-relaxed">Télécharge tout ce que MyKey a enregistré sur ton compte (bibliothèque, sets, historique, réglages) dans un fichier JSON, pour le garder ou l&apos;utiliser ailleurs. Il ne contient ni ton mot de passe ni ta musique.</p>
          <a className="btn inline-flex" href="/api/account/export" download>Télécharger mes données (JSON)</a>
        </section>

        <form onSubmit={deleteAccount} className="panel space-y-3 border-[rgba(239,68,68,.45)] p-5 text-sm">
          <h2 className="panel-title !text-[var(--bad)]">Supprimer mon compte</h2>
          <p className="leading-relaxed">
            Ton compte et toutes tes données (bibliothèque, sets, historique, réglages) sont <b>effacés définitivement</b>. Tes fichiers audio ne sont pas concernés : ils n&apos;ont jamais quitté ton ordinateur.
            Une copie peut subsister jusqu&apos;à 14 jours dans les sauvegardes du serveur avant d&apos;être écrasée.
          </p>
          <label className="block">Ton mot de passe, pour confirmer <input className="input w-full" type="password" autoComplete="current-password" required value={delPw} onChange={(e) => setDelPw(e.target.value)} /></label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={delSure} onChange={(e) => setDelSure(e.target.checked)} /> <span>Je comprends que c&apos;est définitif.</span></label>
          {delMsg && <p role="alert" className="text-[var(--bad)]">{delMsg}</p>}
          <button className="btn" style={{ borderColor: "var(--bad)", color: "var(--bad)" }} disabled={delBusy || !delSure || !delPw}>{delBusy ? "…" : "Supprimer définitivement mon compte"}</button>
        </form>
      </div>
    </>
  );
}
