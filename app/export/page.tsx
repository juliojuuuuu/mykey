"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { DjSet, Track } from "@/lib/models";
import { useStore } from "@/lib/client/store";
import { PageHeader } from "@/components/widgets";
import { UsbPrep } from "@/components/UsbPrep";
import { generateRekordboxXml } from "@/lib/rekordbox";
import { DEFAULT_RENAME_TEMPLATE, generateM3u8, renamePlan, resolveRoot, setSheetRows } from "@/lib/export";
import { HOSTED } from "@/lib/mode";
import { checkSpace, checkTracks, DEVICE_PROFILES, diffUsb, FILESYSTEM_REMINDER } from "@/lib/devices";

const download = (name: string, content: string, type = "text/plain") => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
};
/** Application native : l'export du XML est fait par le cœur C++ (avec sa propre progression), pas dans la page. */
const NATIVE = process.env.NEXT_PUBLIC_CRATEKEY_NATIVE === "1";
const mb = (n: number) => `${(n / 1048576).toFixed(1)} Mo`;

export default function ExportPage() {
  const st = useStore();
  const [setId, setSetId] = useState("");
  const [outPath, setOutPath] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [renameDir, setRenameDir] = useState("");
  const [freeGb, setFreeGb] = useState("");
  const [usbA, setUsbA] = useState(""), [usbB, setUsbB] = useState("");
  const [diff, setDiff] = useState<ReturnType<typeof diffUsb> | null>(null);
  const [opts, setOpts] = useState({ set: true, byBpm: true, byKey: true, byEnergy: true });

  const set: DjSet | undefined = st.sets.find((s) => s.id === setId);
  const byId = useMemo(() => new Map(st.tracks.map((t) => [t.id, t])), [st.tracks]);
  const [keep, setKeep] = useState<Set<string> | null>(null); // « Garder seulement ce qui tient » (panneau clé USB)
  const baseScope: Track[] = set ? set.trackIds.map((i) => byId.get(i)).filter((t): t is Track => !!t) : st.tracks;
  const scope: Track[] = useMemo(() => (keep ? baseScope.filter((t) => keep.has(t.id)) : baseScope), [baseScope, keep]);
  const profile = DEVICE_PROFILES.find((p) => p.id === st.settings.deviceProfileId) ?? DEVICE_PROFILES[0]!;
  const issues = useMemo(() => checkTracks(scope, profile), [scope, profile]);
  const space = checkSpace(scope, freeGb ? Number(freeGb) * 1073741824 : undefined);
  const say = (m: string) => setLog((l) => [m, ...l].slice(0, 12));

  const saveText = async (name: string, content: string, outputPath?: string) => {
    if (HOSTED) return null; // en ligne : le fichier est téléchargé par le navigateur, le serveur n'écrit rien
    const r = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, content, outputPath: outputPath || undefined }) });
    const j = await r.json();
    say(r.ok ? `Écrit : ${j.path} (${j.bytes} octets)` : `Erreur : ${j.error}`);
    return r.ok ? (j.path as string) : false;
  };

  const [pathState, setPathState] = useState<{ missing: Track[]; checked: number } | null>(null);
  const [relinkDir, setRelinkDir] = useState("");
  /** Fenêtre de suivi : barre pendant le travail, puis résultat clair (réussi ou non). */
  const [job, setJob] = useState<{ title: string; done: number; total: number; result?: { ok: boolean; lines: string[]; action?: { label: string; run: () => void } } } | null>(null);
  const progress = (title: string, done: number, total: number) => setJob({ title, done, total });
  const finish = (ok: boolean, ...lines: string[]) => finishWith(ok, undefined, ...lines);
  const finishWith = (ok: boolean, action: { label: string; run: () => void } | undefined, ...lines: string[]) => { setJob((j) => ({ title: j?.title ?? "", done: 1, total: 1, result: { ok, lines, action } })); say(lines[0]!); };
  const CHUNK = 1000;
  const post = async (body: object) => (await fetch("/api/paths", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();

  /** Liste les morceaux dont le fichier n'existe pas au chemin que le XML écrirait (Rekordbox les refuserait). */
  const checkPaths = async () => {
    const list = resolveRoot(scope, st.settings.musicRoot).tracks;
    const missing: Track[] = [];
    for (let i = 0; i < list.length; i += CHUNK) {
      progress("Vérification des fichiers", i, list.length);
      const r = await post({ action: "check", paths: list.slice(i, i + CHUNK).map((t) => t.filePath) });
      if (r.error) { finish(false, `Erreur : ${r.error}`); return null; }
      for (const k of r.missing as number[]) missing.push(scope[i + k]!);
    }
    const res = { missing, checked: list.length };
    setPathState(res);
    return res;
  };

  const relink = async () => {
    const dir = relinkDir || st.settings.musicRoot || "";
    const miss = pathState?.missing ?? (await checkPaths())?.missing ?? [];
    if (!miss.length) return finish(true, "Tous les fichiers existent déjà.");
    progress("Recherche dans " + (dir || "?"), 0, 0);
    const r = await post({ action: "find", dir, tracks: miss.map((t) => ({ id: t.id, fileName: t.fileName, sizeBytes: t.sizeBytes })) });
    if (r.error) return finish(false, `Erreur : ${r.error}`);
    const found = r.found as Record<string, string>;
    st.upsertTracks(miss.filter((t) => found[t.id]).map((t) => ({ ...t, filePath: found[t.id]! })));
    const n = Object.keys(found).length;
    finish(true, `Chemins corrigés : ${n}`, `Introuvables dans ce dossier : ${r.notFound}`, `Ambigus (même nom et même taille à deux endroits) : ${r.ambiguous}`);
    setPathState({ missing: miss.filter((t) => !found[t.id]), checked: pathState?.checked ?? miss.length });
  };

  /** Export par le cœur natif : tâche suivie (lecture, vérification des fichiers, création, écriture), « Ignorer » = skipMissing. */
  const nativeExport = async (skipMissing: boolean) => {
    progress("Export rekordbox.xml", 0, 0);
    const r = await fetch("/api/export/rekordbox", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackIds: scope.map((t) => t.id), sets: set ? [set] : st.sets, musicRoot: st.settings.musicRoot, commentTemplate: st.settings.commentTemplate,
        playlists: { ...opts, bpmBucketWidth: st.settings.bpmBucketWidth }, outputPath: outPath || undefined, skipMissing }),
    }).catch(() => null);
    if (!r?.ok) return finish(false, "L'export n'a pas pu démarrer.");
    const { job: id } = (await r.json()) as { job: string };
    for (;;) {
      const j = (await (await fetch(`/api/jobs/${id}`)).json()) as { state: string; done: number; total: number; lines: string[]; result?: { path?: string; tracks?: number; skipped?: number; missing?: string[] } };
      if (j.state === "running") {
        setJob({ title: j.lines[j.lines.length - 1] ?? "Export rekordbox.xml", done: j.done, total: j.total });
        await new Promise((res) => setTimeout(res, 250));
        continue;
      }
      if (j.state === "ok" && j.result) {
        return finish(true, `${j.result.tracks} morceaux exportés${j.result.skipped ? `, ${j.result.skipped} ignorés (fichier introuvable)` : ", tous les fichiers existent"}.`, `Écrit : ${j.result.path}`, "Dans Rekordbox : Préférences > Avancé > Base de données > rekordbox xml, puis importer.");
      }
      const missing = j.result?.missing;
      return finishWith(false, missing?.length ? { label: `Ignorer ces ${missing.length} morceau(x) et exporter le reste`, run: () => { setJob(null); void nativeExport(true); } } : undefined, ...j.lines);
    }
  };

  const exportXml = async (skipIds?: Set<string>) => {
    if (NATIVE) return nativeExport(false);
    const tracks = scope.filter((t) => t.analysis && !skipIds?.has(t.id));
    if (!tracks.length) return finish(false, "Aucun morceau analysé à exporter.");
    // Rekordbox retrouve les fichiers par leur chemin COMPLET : on complète avec le dossier saisi, et on bloque s'il en manque.
    const resolved = resolveRoot(tracks, st.settings.musicRoot);
    if (resolved.relative) return finish(false, `Export bloqué : ${resolved.relative} morceau(x) sans chemin complet, Rekordbox les refuserait. Renseigne « Chemin complet de ton dossier de musique » sur l'écran Import (voir le guide, étape 1).`);
    progress("Export rekordbox.xml", 0, 0);
    if (!HOSTED && !skipIds) {
      const c = await checkPaths();
      if (!c) return;
      if (c.missing.length) {
        const ids = new Set(c.missing.map((t) => t.id));
        return finishWith(false, { label: `Ignorer ces ${ids.size} morceau(x) et exporter le reste`, run: () => { setJob(null); void exportXml(ids); } },
          `Export bloqué : ${ids.size} fichier(s) introuvable(s) (ex. ${c.missing[0]!.fileName}).`, "Rekordbox les refuserait. Utilise « Retrouver mes fichiers », ou ignore-les.");
      }
    }
    progress("Création du fichier XML", 0, 0);
    await new Promise((r) => setTimeout(r, 30)); // laisse l'écran afficher la fenêtre avant le calcul
    const xml = generateRekordboxXml(resolved.tracks, set ? [set] : st.sets, { commentTemplate: st.settings.commentTemplate, playlists: { ...opts, bpmBucketWidth: st.settings.bpmBucketWidth } });
    progress("Écriture du fichier", 0, 0);
    const written = await saveText("rekordbox.xml", xml, outPath);
    download("rekordbox.xml", xml, "application/xml");
    if (written === false) return finish(false, "Le fichier n'a pas pu être écrit sur le disque (il a quand même été téléchargé par le navigateur).");
    finish(true, skipIds ? `${tracks.length} morceaux exportés, ${skipIds.size} ignorés (fichier introuvable).` : `${tracks.length} morceaux exportés, tous les fichiers existent.`, written ? `Écrit : ${written}` : "Fichier téléchargé.", "Dans Rekordbox : Préférences > Avancé > Base de données > rekordbox xml, puis importer.");
  };

  const exportM3u = async () => {
    const root = st.settings.musicRoot ?? st.settings.scannedDirs?.[0] ?? "";
    const text = generateM3u8(scope, root);
    download(`${set?.name ?? "bibliotheque"}.m3u8`, text);
    await saveText(`${set?.name ?? "bibliotheque"}.m3u8`, text);
  };

  const filesAction = async (action: "copy" | "tags", dryRun: boolean) => {
    const body = action === "copy"
      ? { action, dryRun, targetDir: renameDir, items: renamePlan(scope, st.settings.renameTemplate).map((p) => ({ from: byId.get(p.trackId)!.filePath, to: p.to })) }
      : { action, dryRun, items: scope.filter((t) => t.analysis).map((t) => ({ path: t.filePath, bpm: t.analysis!.bpm, key: t.analysis!.key, comment: `${t.analysis!.key} | E${t.analysis!.energy} | ${Math.round(t.analysis!.bpm)}` })) };
    const r = await fetch("/api/files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    const c = (s: string) => j.results.filter((x: { status: string }) => x.status === s).length;
    say(`${dryRun ? "[simulation] " : ""}${action === "copy" ? "Copie renommée" : "Tags"} : ${c("ok")} ok, ${c("skipped")} ignorés, ${c("error")} erreurs${c("error") ? " — " + j.results.find((x: { status: string }) => x.status === "error").detail : ""}`);
  };

  const pdf = async () => {
    if (!set) return say("Choisis un set pour la fiche PDF.");
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(16); doc.text(`${set.name}${set.venue ? " — " + set.venue : ""}`, 10, 14);
    doc.setFontSize(9);
    const cols = [10, 20, 90, 135, 155, 170, 185, 207];
    ["#", "Titre", "Artiste", "BPM", "Camelot", "Énergie", "Cumul", "Mix vers le suivant (type @ sortie de A)"].forEach((h, i) => doc.text(h, cols[i]!, 24));
    const rows = setSheetRows(set, byId);
    rows.forEach((r, i) => {
      const y = 31 + i * 7;
      if (y > 195) return;
      const next = rows[i + 1]?.mix ?? "fin du set";
      [String(r.n), r.title.slice(0, 40), r.artist.slice(0, 26), r.bpm, r.camelot, r.energy, r.cumulative, next.slice(0, 40)].forEach((c, k) => doc.text(c, cols[k]!, y));
    });
    doc.save(`${set.name}.pdf`);
    say("Fiche PDF générée.");
  };

  const compareUsb = async () => {
    const list = async (dir: string) => ((await (await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dir }) })).json()).files ?? []) as Array<{ path: string; name: string; size: number }>;
    const [a, b] = await Promise.all([list(usbA), list(usbB)]);
    const rel = (arr: typeof a, root: string) => arr.map((f) => ({ path: f.path.slice(root.length).replace(/\\/g, "/"), size: f.size }));
    setDiff(diffUsb(rel(a, usbA), rel(b, usbB)));
  };

  const errors = issues.filter((i) => i.level === "error");
  return (
    <>
    <PageHeader title="Export" sub="Prépare le fichier pour Rekordbox : choisis ce que tu exportes, vérifie, exporte. C'est ensuite Rekordbox qui prépare ta clé USB." />
    <div className="grid max-w-3xl gap-4">
        <div className="panel space-y-2 p-4 text-sm">
          <h2 className="panel-title">1 · Quoi exporter</h2>
          <select className="input w-full" value={setId} onChange={(e) => { setSetId(e.target.value); setKeep(null); }}>
            <option value="">Toute la bibliothèque ({st.tracks.length})</option>{st.sets.map((s) => <option key={s.id} value={s.id}>Set : {s.name} ({s.trackIds.length})</option>)}
          </select>
          <div className="flex flex-wrap gap-3">{(["set", "byBpm", "byKey", "byEnergy"] as const).map((k) => <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} />{{ set: "/SETS", byBpm: "/BPM", byKey: "/KEY", byEnergy: "/ENERGIE" }[k]}</label>)}</div>
                  <details>
            <summary className="cursor-pointer">Options avancées</summary>
            <div className="mt-2 space-y-2">
          <label className="block">Modèle du commentaire <input className="input w-full" value={st.settings.commentTemplate} onChange={(e) => st.updateSettings({ commentTemplate: e.target.value })} /></label>
          {!HOSTED && <label className="block">Chemin de sortie du XML (optionnel) <input className="input w-full" placeholder="D:\Export\rekordbox.xml" value={outPath} onChange={(e) => setOutPath(e.target.value)} /></label>}
            </div>
          </details>
        </div>
        <div className="panel space-y-2 p-4 text-sm">
          <h2 className="panel-title">2 · Vérifier et exporter</h2>
          {resolveRoot(scope, st.settings.musicRoot).relative > 0 && (
            <p role="alert" className="rounded border border-[var(--bad)] p-2 text-[var(--bad)]">
              {resolveRoot(scope, st.settings.musicRoot).relative} morceau(x) n&apos;ont pas de chemin complet : l&apos;export du XML est bloqué (Rekordbox refuserait ces morceaux).
              Va sur <Link href="/import" className="underline">Ma musique</Link> et ajoute ton dossier de musique.
            </p>
          )}
          {!HOSTED && (
            <div className="space-y-2 rounded border border-[var(--line)] p-2">
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn" onClick={async () => { const c = await checkPaths(); if (!c) return; finish(!c.missing.length, c.missing.length ? `${c.missing.length} fichier(s) introuvable(s) sur ${c.checked}` : `${c.checked} fichiers trouvés`); }}>Vérifier les chemins</button>
                {pathState && <span role="status" className={pathState.missing.length ? "text-[var(--bad)]" : ""}>{pathState.missing.length ? `${pathState.missing.length} introuvable(s) sur ${pathState.checked}` : `${pathState.checked} fichiers trouvés`}</span>}
              </div>
              {!!pathState?.missing.length && (
                <div className="space-y-2">
                  <p className="muted">Ex. : {pathState.missing.slice(0, 3).map((t) => t.fileName).join(" · ")}</p>
                  <input className="input w-full" placeholder={st.settings.musicRoot || "F:\music"} value={relinkDir} onChange={(e) => setRelinkDir(e.target.value)} aria-label="Dossier où chercher" />
                  <button className="btn btn-primary" onClick={relink}>Retrouver mes fichiers dans ce dossier</button>
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => exportXml()}>Exporter rekordbox.xml</button>
            <button className="btn" onClick={exportM3u}>Playlist M3U8 (secours)</button>
            <button className="btn" onClick={pdf} disabled={!set}>Fiche du set (PDF)</button>
          </div>
          <p className="muted">Le XML s&apos;importe dans Rekordbox (Préférences &gt; Avancé &gt; Base de données &gt; rekordbox xml) ; c&apos;est Rekordbox qui exporte vers la clé. <Link href="/guide" className="underline">Voir le guide pas à pas</Link>.</p>
          {!HOSTED && !NATIVE && <>
          <hr className="border-[var(--line)]" />
          <label className="block">Modèle de nom <input className="input w-full" value={st.settings.renameTemplate} onChange={(e) => st.updateSettings({ renameTemplate: e.target.value })} placeholder={DEFAULT_RENAME_TEMPLATE} /></label>
          <div className="flex gap-2"><input className="input flex-1" placeholder="Dossier de destination des copies renommées" value={renameDir} onChange={(e) => setRenameDir(e.target.value)} />
            <button className="btn" disabled={!renameDir} onClick={() => filesAction("copy", true)}>Simuler</button><button className="btn" disabled={!renameDir} onClick={() => filesAction("copy", false)}>Copier</button></div>
          <ul className="muted max-h-20 overflow-auto text-xs">{renamePlan(scope.slice(0, 4), st.settings.renameTemplate).map((p) => <li key={p.trackId}>{p.to}</li>)}</ul>
          <div className="flex items-center gap-2"><span className="flex-1">Écrire BPM / tonalité / commentaire dans les tags des MP3 originaux</span>
            <button className="btn" onClick={() => filesAction("tags", true)}>Simuler</button><button className="btn" onClick={() => window.confirm("Modifie les fichiers d'origine. Continuer ?") && filesAction("tags", false)}>Écrire</button></div>
          </>}
        </div>
        {log.length > 0 && <div className="panel p-3 text-xs">{log.map((l, i) => <div key={i} className={i === 0 ? "text-[var(--accent)]" : "muted"}>{l}</div>)}</div>}
        <details className="panel p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Préparer ma clé USB (place, platine)</summary>
          <div className="mt-3 space-y-3">
        <UsbPrep tracks={baseScope} sets={st.sets} setId={setId} onSetId={(id) => { setSetId(id); setKeep(null); }} musicRoot={st.settings.musicRoot} reduced={!!keep} onKeep={setKeep} />
        <div className="panel space-y-2 p-4 text-sm">
          <h2 className="panel-title">Sécurité avant la soirée</h2>
          <select className="input w-full" value={st.settings.deviceProfileId} onChange={(e) => st.updateSettings({ deviceProfileId: e.target.value })}>{DEVICE_PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          <p className="text-[var(--warn)]">{FILESYSTEM_REMINDER(profile)}</p>
          <p className="muted text-xs">Profils indicatifs : vérifie-les dans la fiche technique de ta platine (modifiables dans data/settings.json).</p>
          <div className="flex items-center gap-2">Espace libre sur la clé <input className="input w-20" placeholder="Go" value={freeGb} onChange={(e) => setFreeGb(e.target.value)} /> Go
            <span className={space.ok === false ? "text-[var(--bad)]" : "muted"}>besoin de {mb(space.neededBytes)}{space.ok === false ? " — INSUFFISANT" : space.ok ? " — ok" : ""}</span></div>
          <div className={errors.length ? "text-[var(--bad)]" : "text-[var(--ok)]"}>{errors.length ? `${errors.length} problème(s) bloquant(s)` : "Aucun problème bloquant"} · {issues.length - errors.length} avertissement(s)</div>
          <ul className="max-h-60 space-y-1 overflow-auto text-xs">{issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-[var(--bad)]" : "text-[var(--warn)]"}><b>{byId.get(i.trackId)?.fileName}</b> — {i.message}</li>)}</ul>
        </div>
          </div>
        </details>
        {!HOSTED && <details className="panel p-4 text-sm"><summary className="cursor-pointer font-semibold">Outils : comparer deux versions d&apos;une clé</summary><div className="mt-3 space-y-2">
          <input className="input w-full" placeholder="Ancienne clé (ex. E:\)" value={usbA} onChange={(e) => setUsbA(e.target.value)} />
          <input className="input w-full" placeholder="Nouvelle version / dossier source" value={usbB} onChange={(e) => setUsbB(e.target.value)} />
          <button className="btn" onClick={compareUsb} disabled={!usbA || !usbB}>Comparer</button>
          {diff && <div className="text-xs"><div className="text-[var(--ok)]">{diff.toCopy.length} à copier · {diff.changed.length} modifiés · {diff.removed.length} absents de la nouvelle version</div>
            <ul className="muted max-h-28 overflow-auto">{[...diff.toCopy, ...diff.changed].map((f) => <li key={f.path}>{f.path}</li>)}</ul></div>}
        </div></details>}
    </div>
    {job && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={job.title}>
        <div className="panel w-full max-w-md space-y-3 p-5 text-sm">
          {!job.result ? (<>
            <h2 className="panel-title">{job.title}…</h2>
            <progress className="w-full" max={job.total || undefined} value={job.total ? job.done : undefined} />
            <p className="muted">{job.total ? `${Math.min(job.done, job.total)} / ${job.total}` : "En cours…"}</p>
          </>) : (<>
            <h2 className="panel-title" style={{ color: job.result.ok ? "var(--ok)" : "var(--bad)" }}>{job.result.ok ? "✓ Réussi" : "✗ Échec"}</h2>
            {job.result.lines.map((l, k) => <p key={k}>{l}</p>)}
            <div className="flex gap-2">
              {job.result.action && <button className="btn btn-primary" onClick={job.result.action.run}>{job.result.action.label}</button>}
              <button className={job.result.action ? "btn" : "btn btn-primary"} onClick={() => setJob(null)} autoFocus>{job.result.action ? "Annuler" : "OK"}</button>
            </div>
          </>)}
        </div>
      </div>
    )}
    </>
  );
}
