"use client";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/widgets";
import { useFolders } from "@/components/MusicFolders";

/** Réglages de l'application native : mes données, et à propos. Les dossiers de musique sont dans « Ma musique ». */
export default function ReglagesPage() {
  const { native } = useFolders();
  const [wipeOpen, setWipeOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [wipeError, setWipeError] = useState("");
  const version = process.env.NEXT_PUBLIC_APP_VERSION ?? "?";

  /** Efface la base de données de MyKey (jamais les fichiers de musique), puis recharge l'appli à vide. */
  const wipe = async () => {
    setWipeError("");
    const r = await fetch("/api/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "SUPPRIMER" }) }).catch(() => null);
    if (r?.ok) window.location.assign("/");
    else setWipeError("La suppression a échoué : rien n'a été effacé.");
  };

  if (!native) {
    return (
      <>
        <PageHeader title="Réglages" />
        <p className="muted">Ces réglages sont ceux de l&apos;application native MyKey. Ils ne sont pas disponibles dans la version navigateur.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Réglages" sub="Tes dossiers de musique et leur organisation se règlent dans « Ma musique »." />
      <div className="grid max-w-3xl gap-4">
        <section className="panel space-y-2 p-4 text-sm">
          <h2 className="panel-title">Ma musique</h2>
          <p className="muted">Où est ta musique, comment elle est rangée, et son analyse.</p>
          <div><Link href="/import" className="btn">Aller à « Ma musique »</Link></div>
        </section>

        <section className="panel space-y-2 p-4 text-sm">
          <h2 className="panel-title">Où sont mes données</h2>
          <p className="muted">MyKey garde tout dans un seul fichier sur ton ordinateur : <span className="mono">%LOCALAPPDATA%\MyKey\mykey.db</span>. Les fichiers exportés pour Rekordbox sont dans <span className="mono">%LOCALAPPDATA%\MyKey\exports</span>. Rien n&apos;est envoyé sur internet.</p>
        </section>

        <section className="panel space-y-2 border-[var(--bad)] p-4 text-sm">
          <h2 className="panel-title">Supprimer mes données</h2>
          <p>Efface la <b>base de données de MyKey</b> : tes morceaux et leurs analyses, tes sets, l&apos;historique des sets joués, tes réglages et la liste des dossiers déclarés.</p>
          <p><b>Tes fichiers de musique ne sont pas touchés</b>, ni les exports déjà écrits : MyKey ne supprime jamais un fichier de ton ordinateur.</p>
          <button className="btn" style={{ borderColor: "var(--bad)", color: "var(--bad)" }} onClick={() => { setTyped(""); setWipeError(""); setWipeOpen(true); }}>Supprimer toutes mes données…</button>
        </section>

        <section className="panel space-y-1 p-4 text-sm">
          <h2 className="panel-title">À propos</h2>
          <p><b>MyKey</b> v{version} (bêta). Projet libre : le code et sa documentation sont publics.</p>
          <p className="muted">Rekordbox est une marque d&apos;AlphaTheta Corporation. MyKey n&apos;est ni affilié à AlphaTheta ni approuvé par elle.</p>
        </section>
      </div>

      {wipeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-modal="true" aria-labelledby="wipe-title">
          <div className="panel w-full max-w-md space-y-3 p-5 text-sm">
            <h2 id="wipe-title" className="panel-title" style={{ color: "var(--bad)" }}>Supprimer toutes mes données ?</h2>
            <p>Cette action est <b>définitive</b> : la base de MyKey sera vidée (morceaux, analyses, sets, historique, réglages, dossiers déclarés). Tes fichiers de musique restent intacts.</p>
            <label className="block">Pour confirmer, écris <b>SUPPRIMER</b> :
              <input className="input mt-1 w-full" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" aria-label="Écris SUPPRIMER pour confirmer" />
            </label>
            {wipeError && <p role="alert" className="text-[var(--bad)]">{wipeError}</p>}
            <div className="flex gap-2">
              <button className="btn" onClick={() => setWipeOpen(false)}>Annuler</button>
              <button className="btn" style={{ borderColor: "var(--bad)", color: "var(--bad)" }} disabled={typed !== "SUPPRIMER"} onClick={wipe}>Supprimer définitivement</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
