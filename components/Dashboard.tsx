"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/client/store";

interface FolderState { path: string; online: boolean }

const n = (x: number) => x.toLocaleString("fr-FR");
const hours = (s: number) => `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

/** Accueil : où j'en suis, et la prochaine chose à faire. Un seul gros bouton. */
export function Dashboard() {
  const st = useStore();
  const [folders, setFolders] = useState<FolderState[] | null>(null);
  useEffect(() => { fetch("/api/folders").then((r) => (r.ok ? r.json() : null)).then(setFolders).catch(() => setFolders(null)); }, []);

  const total = st.tracks.length;
  const analysed = st.tracks.filter((t) => t.analysis).length;
  const review = st.tracks.filter((t) => t.analysis?.needsReview).length;
  const dur = st.tracks.reduce((a, t) => a + t.durationSec, 0);
  const busy = st.jobs.filter((j) => !j.done && !j.error).length;
  const offline = folders?.filter((f) => !f.online).length ?? 0;
  const hasFolders = (folders?.length ?? 0) > 0 || total > 0;

  // La prochaine étape : la première qui n'est pas faite.
  const next = !hasFolders ? { title: "Dis à MyKey où est ta musique", text: "Indique ton dossier de musique et comment tu le ranges (genre, artiste, playlist) : MyKey en déduit le reste.", href: "/import", cta: "Choisir mon dossier de musique" }
    : analysed < 2 ? { title: "Analyse quelques morceaux", text: "MyKey écoute les morceaux pour trouver leur tempo (BPM), leur tonalité et leur énergie. C'est ce qui permet de composer un set.", href: "/import", cta: "Analyser ma musique" }
    : st.sets.length === 0 ? { title: "Crée ton premier set", text: "Choisis une durée et une ambiance : MyKey propose un ordre de passage et te dit quels passages surveiller.", href: "/set", cta: "Créer un set" }
    : { title: "Envoie ton set à Rekordbox", text: "MyKey prépare le fichier à importer dans Rekordbox, qui prépare ensuite ta clé USB.", href: "/export", cta: "Exporter pour Rekordbox" };

  const steps = [
    { href: "/import", n: 1, title: "Ma musique", done: analysed >= 2, state: busy ? `${busy} analyse${busy > 1 ? "s" : ""} en cours` : total ? `${n(total)} morceaux, ${n(analysed)} analysés` : "Rien pour l'instant", text: "Déclare tes dossiers et analyse tes morceaux." },
    { href: "/library", n: 2, title: "Bibliothèque", done: analysed >= 2 && review === 0, state: !analysed ? "En attente de l'analyse" : review ? `${n(review)} à vérifier` : "Tout est sûr", text: "Écoute, corrige un BPM, pose des repères." },
    { href: "/set", n: 3, title: "Set", done: st.sets.length > 0, state: st.sets.length ? `${st.sets.length} set${st.sets.length > 1 ? "s" : ""}` : "Aucun set", text: "Crée l'ordre de passage de ta soirée." },
    { href: "/export", n: 4, title: "Export", done: false, state: "Fichier pour Rekordbox", text: "Prépare ta clé USB avec Rekordbox." },
  ];

  return (
    <div className="space-y-6">
      <section className="panel p-6 lg:p-8">
        <p className="muted text-sm">Prochaine étape</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight lg:text-4xl">{next.title}</h1>
        <p className="muted mt-3 max-w-[62ch] text-[15px] leading-relaxed">{next.text}</p>
        <div className="mt-5"><Link href={next.href} className="btn btn-primary !px-5 !py-2.5 !text-[15px]">{next.cta}</Link></div>
      </section>

      {offline > 0 && (
        <section className="panel flex flex-wrap items-center gap-3 border-[var(--warn)] p-4 text-sm" role="status">
          <span className="chip chip-warn">Disque débranché ?</span>
          <span>{offline} dossier{offline > 1 ? "s" : ""} de musique {offline > 1 ? "sont" : "est"} hors ligne. Rebranche le disque : rien n&apos;est perdu.</span>
          <Link href="/import" className="underline">Voir mes dossiers</Link>
        </section>
      )}

      {total > 0 && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Chiffres">
          {[["Morceaux", n(total)], ["Analysés", n(analysed)], ["À vérifier", n(review)], ["Sets", String(st.sets.length)], ["Durée totale", hours(dur)]].map(([k, v]) => (
            <div key={k} className="panel stat"><span className="muted text-sm">{k}</span><b className="mt-1">{v}</b></div>
          ))}
        </section>
      )}

      <section>
        <h2 className="panel-title mb-3">Le parcours</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {steps.map((s) => (
            <Link key={s.href} href={s.href} className="panel group block p-5 transition hover:border-[var(--line-strong)] hover:bg-[var(--s2)]">
              <div className="flex items-center justify-between">
                <span className="rail-num !h-7 !w-7 !text-[13px]">{s.n}</span>
                {s.done && <span className="chip chip-ok">fait</span>}
              </div>
              <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm font-medium" style={{ color: s.done ? "var(--ok)" : "var(--accent)" }}>{s.state}</p>
              <p className="muted mt-2 text-[13.5px] leading-relaxed">{s.text}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
