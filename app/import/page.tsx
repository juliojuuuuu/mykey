"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { importOne, formatOf, POOL_SIZE, type ImportSource } from "@/lib/analysis/client";
import { generateCues } from "@/lib/cues";
import { useStore, type Job } from "@/lib/client/store";
import { PageHeader } from "@/components/widgets";
import { registerFile } from "@/lib/client/files";
import { matchPlaylist, parseM3u } from "@/lib/playlist";
import { buildTransitions, DEFAULT_RULES } from "@/lib/sequencer";
import RekordboxImport from "@/components/RekordboxImport";
import { MusicFolders, useFolders } from "@/components/MusicFolders";
import { DEFAULT_LAYOUT, summarize } from "@/lib/structure";
import type { Track } from "@/lib/models";
import { examplePath, looksLikeMac, rootProblem } from "@/lib/platform";

interface QueueItem { name: string; load: () => Promise<ImportSource>; knownId?: string }

const n = (x: number) => x.toLocaleString("fr-FR");
const norm = (p: string) => p.replace(/\\/g, "/").normalize("NFC").toLowerCase();
const sepOf = (p: string) => (p.includes("\\") && !p.includes("/") ? "\\" : "/");
const LIMITS = [50, 200, 1000, 0] as const; // 0 = tous

/** « Ma musique » : 1) dire où est la musique et comment elle est rangée, 2) l'analyser. Le reste est rangé dans « Autres façons d'ajouter ». */
export default function MaMusiquePage() {
  const st = useStore();
  const { folders, native, reload } = useFolders();
  const [msg, setMsg] = useState("");
  const [over, setOver] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(looksLikeMac(navigator.platform || navigator.userAgent)), []);
  const running = useRef(0);
  const queue = useRef<Array<{ job: Job; item: QueueItem }>>([]);
  // `cache` doit rester à jour entre deux morceaux : on lit la référence la plus récente.
  const cacheRef = useRef(st.cache);
  cacheRef.current = st.cache;
  const storeRef = useRef(st);
  storeRef.current = st;

  const work = async () => {
    while (queue.current.length) {
      const { job, item } = queue.current.shift()!;
      const setJob = (p: Partial<Job>) => storeRef.current.setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, ...p } : j)));
      try {
        const src = await item.load();
        const { track, fromCache } = await importOne(src, cacheRef.current, (fp, a) => { cacheRef.current = { ...cacheRef.current, [fp]: a }; storeRef.current.putCache(fp, a); }, (stage) => setJob({ stage }));
        const s = storeRef.current.settings;
        track.cues = generateCues(track, { memoryEveryBeats: s.memoryEveryBeats, loopBeats: s.loopBeats });
        if (item.knownId) {
          // Morceau déjà connu (importé sans analyse) : on lui ajoute l'analyse SANS changer son identité, pour que les sets restent valides.
          const old = storeRef.current.tracks.find((t) => t.id === item.knownId);
          if (old) {
            const merged: Track = { ...old, fingerprint: track.fingerprint, format: track.format, sampleRate: track.sampleRate, bitDepth: track.bitDepth, durationSec: track.durationSec || old.durationSec, sizeBytes: track.sizeBytes || old.sizeBytes, analysis: track.analysis, cues: old.cues.length ? old.cues : track.cues };
            storeRef.current.upsertTracks([merged]);
            setJob({ stage: "analysé", done: true });
            continue;
          }
        }
        const dup = storeRef.current.findDuplicate(track);
        if (dup) { setJob({ stage: "doublon", duplicateOf: `${dup.artist} - ${dup.title}`, done: true }); continue; }
        const known = storeRef.current.tracks.some((t) => t.id === track.id);
        storeRef.current.upsertTracks([track]);
        setJob({ stage: known ? "déjà dans la bibliothèque (corrections gardées)" : fromCache ? "terminé (cache)" : "terminé", done: true });
      } catch (e) {
        setJob({ error: e instanceof Error ? e.message : String(e), stage: "erreur" });
      }
    }
  };
  /** Lance jusqu'à POOL_SIZE analyses en parallèle. */
  const pump = () => {
    while (running.current < POOL_SIZE && queue.current.length) {
      running.current++;
      void work().finally(() => { running.current--; });
    }
  };
  const enqueue = (items: QueueItem[]) => {
    const jobs = items.map((it, i) => ({ job: { id: `${Date.now()}-${i}-${it.name}`, name: it.name, stage: "en attente" } as Job, item: it }));
    st.setJobs((js) => [...js, ...jobs.map((j) => j.job)]);
    queue.current.push(...jobs);
    pump();
  };
  const fromDisk = (path: string, name: string) => async (): Promise<ImportSource> => ({ name, path, bytes: await (await fetch(`/api/audio?path=${encodeURIComponent(path)}`)).arrayBuffer() });

  // ───── 2 · Analyser ─────
  const tracks = useDeferredValue(st.tracks);
  const online = folders?.filter((f) => f.online) ?? [];
  const scopes = useMemo(() => {
    const out: Array<{ path: string; label: string }> = [];
    for (const f of online) {
      out.push({ path: f.path, label: `Tout ${f.path}` });
      const layout = st.settings.folderLayouts?.[f.path] ?? DEFAULT_LAYOUT;
      if (layout === "genre-artiste") for (const g of summarize(tracks, f.path, layout).genres.slice(0, 40)) out.push({ path: f.path.replace(/[\\/]+$/, "") + sepOf(f.path) + g.name, label: `   ${g.name} (${n(g.count)})` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders, tracks.length, st.settings.folderLayouts]);
  const [scope, setScope] = useState("");
  const [limit, setLimit] = useState<number>(50);
  const scopePath = scope || scopes[0]?.path || "";
  const scopeKey = norm(scopePath).replace(/\/+$/, "") + "/";
  const pending = useMemo(() => (scopePath ? tracks.filter((t) => !t.analysis && norm(t.filePath).startsWith(scopeKey)) : []), [tracks, scopePath, scopeKey]);
  const [found, setFound] = useState<{ dir: string; total: number; fresh: Array<{ path: string; name: string }> } | null>(null);

  const analyseKnown = () => {
    const list = limit ? pending.slice(0, limit) : pending;
    enqueue(list.map((t) => ({ name: t.fileName || t.title, knownId: t.id, load: fromDisk(t.filePath, t.fileName || t.title) })));
    setMsg(`${n(list.length)} morceau${list.length > 1 ? "x" : ""} envoyé${list.length > 1 ? "s" : ""} à l'analyse.`);
  };
  const findNew = async () => {
    setMsg("Recherche des nouveaux fichiers…"); setFound(null);
    const r = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dir: scopePath }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !j) return setMsg((j && j.error) || "La recherche a échoué.");
    const have = new Set(st.tracks.map((t) => norm(t.filePath)));
    const fresh = (j.files as Array<{ path: string; name: string }>).filter((f) => !have.has(norm(f.path)));
    setFound({ dir: j.dir, total: j.files.length, fresh });
    setMsg(`${n(j.files.length)} fichiers audio dans ce dossier : ${n(fresh.length)} nouveau${fresh.length > 1 ? "x" : ""}, ${n(j.files.length - fresh.length)} déjà dans MyKey.`);
  };
  const analyseNew = () => {
    if (!found) return;
    enqueue(found.fresh.map((f) => ({ name: f.name, load: fromDisk(f.path, f.name) })));
    setMsg(`${n(found.fresh.length)} nouveaux fichiers envoyés à l'analyse.`);
    setFound(null);
  };

  // ───── Autres façons d'ajouter ─────
  const onDrop = (files: FileList | File[]) => {
    const list = [...files].filter((f) => formatOf(f.name));
    const root = st.settings.musicRoot?.replace(/[\\/]+$/, "");
    // Dossier choisi : webkitRelativePath = « Dossier/sous/fichier.mp3 ». Le chemin saisi est celui de ce dossier.
    const rel = (f: File) => (f.webkitRelativePath ? f.webkitRelativePath.split("/").slice(1).join("/") : f.name);
    list.forEach(registerFile);
    enqueue(list.map((f) => ({ name: f.name, load: async () => ({ name: f.name, path: root ? `${root}/${rel(f)}` : rel(f), bytes: await f.arrayBuffer() }) })));
    setMsg(root ? `${list.length} fichiers audio en cours d'analyse.` : "Astuce : renseigne le chemin complet de ton dossier de musique (plus bas), sinon les chemins du fichier Rekordbox seront incomplets.");
  };
  /** Liste de lecture (.m3u/.m3u8) : devient un set. Les morceaux absents de la bibliothèque deviennent des fiches sans audio. */
  const importPlaylist = async (f: File) => {
    const entries = parseM3u(await f.text());
    if (!entries.length) return setMsg(`« ${f.name} » ne contient aucun morceau.`);
    const { ordered, created } = matchPlaylist(entries, st.tracks);
    if (created.length) st.upsertTracks(created);
    const rules = DEFAULT_RULES;
    st.saveSet({ id: `set-${Date.now()}`, name: f.name.replace(/\.[^.]+$/, ""), date: new Date().toISOString().slice(0, 10), trackIds: ordered.map((t) => t.id), transitions: buildTransitions(ordered, rules, st.tracks), rules });
    setMsg(`Liste « ${f.name} » importée comme set : ${ordered.length} morceaux${created.length ? `, dont ${created.length} sans fichier audio (pas de BPM ni de tonalité)` : ""}.`);
  };

  const active = st.jobs.filter((j) => !j.done && !j.error).length;
  const finished = st.jobs.filter((j) => j.done).length;
  const failed = st.jobs.filter((j) => j.error).length;

  return (
    <>
      <PageHeader title="Ma musique" sub="Deux étapes : dis à MyKey où est ta musique et comment tu la ranges, puis demande-lui de l'analyser (tempo, tonalité, énergie). Chaque morceau n'est analysé qu'une fois." />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <section className="space-y-4">
          {native ? <MusicFolders folders={folders} reload={reload} /> : <p className="muted">La gestion des dossiers est disponible dans l&apos;application native MyKey.</p>}

          {native && (
            <section className="panel space-y-3 p-4 text-sm" aria-labelledby="an-title">
              <h2 id="an-title" className="panel-title">2 · Analyser ma musique</h2>
              {online.length === 0 ? <p className="muted">Ajoute d&apos;abord un dossier (étape 1).</p> : <>
                <label className="flex flex-wrap items-center gap-2">Quoi analyser :
                  <select className="input min-w-0 flex-1" value={scopePath} onChange={(e) => { setScope(e.target.value); setFound(null); }}>
                    {scopes.map((s) => <option key={s.path} value={s.path}>{s.label}</option>)}
                  </select>
                </label>
                <div className="rounded border border-[var(--line)] p-3 space-y-2">
                  <div><b>{n(pending.length)}</b> morceau{pending.length > 1 ? "x" : ""} déjà dans MyKey, pas encore analysé{pending.length > 1 ? "s" : ""}.</div>
                  {pending.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-2">Combien :
                        <select className="input" style={{ width: "auto" }} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                          {LIMITS.map((l) => <option key={l} value={l}>{l ? `${l} premiers` : `tous (${n(pending.length)})`}</option>)}
                        </select>
                      </label>
                      <button className="btn btn-primary" onClick={analyseKnown}>Analyser</button>
                      <span className="muted">Commence par 50 pour voir le résultat : l&apos;analyse prend un moment.</span>
                    </div>
                  )}
                </div>
                <div className="rounded border border-[var(--line)] p-3 space-y-2">
                  <div>Des morceaux ajoutés sur le disque depuis ? MyKey les cherche (sans toucher aux fichiers).</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="btn" onClick={findNew}>Chercher les nouveaux fichiers</button>
                    {found && found.fresh.length > 0 && <button className="btn btn-primary" onClick={analyseNew}>Analyser les {n(found.fresh.length)} nouveaux</button>}
                  </div>
                </div>
              </>}
              {msg && <p role="status" className="text-[var(--accent)]">{msg}</p>}
            </section>
          )}

          <details className="panel p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Autres façons d&apos;ajouter de la musique</summary>
            <div className="mt-3 space-y-4">
              <div className={`flex flex-col items-center gap-3 rounded border-2 border-dashed p-6 text-center transition ${over ? "!border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line-strong)]"}`}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(e.dataTransfer.files); }}>
                <p className="font-semibold">Dépose des morceaux ici (MP3 · WAV · FLAC · AIFF · M4A)</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <label className="btn cursor-pointer">Choisir des fichiers<input type="file" multiple accept=".mp3,.wav,.flac,.aif,.aiff,.m4a" className="hidden" onChange={(e) => { if (e.target.files) onDrop(e.target.files); e.target.value = ""; }} /></label>
                  <label className="btn cursor-pointer">Importer une liste de lecture (.m3u)<input type="file" accept=".m3u,.m3u8" className="hidden" data-testid="pick-playlist" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importPlaylist(f); e.target.value = ""; }} /></label>
                </div>
              </div>
              <RekordboxImport />
              <div className="space-y-2">
                <h3 className="font-semibold">Chemin complet de ton dossier de musique</h3>
                <p className="muted">Seulement utile pour les morceaux ajoutés à la main ci-dessus : Rekordbox retrouve les fichiers par leur chemin complet.</p>
                <input className="input w-full" placeholder={`Exemple : ${examplePath(mac)}`} value={st.settings.musicRoot ?? ""} onChange={(e) => st.updateSettings({ musicRoot: e.target.value })} aria-label="Chemin complet du dossier de musique" />
                {rootProblem(st.settings.musicRoot ?? "", mac) && <p role="alert" className="text-[var(--bad)]">{rootProblem(st.settings.musicRoot ?? "", mac)}</p>}
              </div>
            </div>
          </details>
        </section>

        <section className="panel max-h-[78vh] overflow-auto p-4" aria-labelledby="queue-title">
          <div className="mb-2 flex items-center justify-between"><h2 id="queue-title" className="panel-title">File d&apos;analyse</h2>
            <button className="btn btn-ghost !py-0.5 text-xs" onClick={() => st.setJobs((js) => js.filter((j) => !j.done && !j.error))}>Vider les terminés</button></div>
          {st.jobs.length > 0 && <p className="muted mb-2 text-sm" role="status">{n(active)} en cours · {n(finished)} terminés{failed ? ` · ${n(failed)} en erreur` : ""}</p>}
          {st.jobs.length === 0 && <div className="empty"><b className="text-[var(--text)]">Rien en cours</b><span className="text-sm">Les analyses apparaissent ici.</span></div>}
          <ul className="space-y-1.5 text-sm">
            {st.jobs.slice(-300).map((j) => (
              <li key={j.id}>
                <div className="flex justify-between gap-2"><span className="truncate">{j.name}</span>
                  <span className={j.error ? "text-[var(--bad)]" : j.duplicateOf ? "text-[var(--warn)]" : j.done ? "text-[var(--ok)]" : "muted"}>{j.error ?? (j.duplicateOf ? `doublon de ${j.duplicateOf}` : j.stage)}</span></div>
                {!j.done && !j.error && <div className="mt-1 h-1 overflow-hidden rounded bg-[var(--line)]"><div className="h-full animate-pulse bg-[var(--accent)]" style={{ width: ({ "en attente": "5%", empreinte: "15%", tags: "25%", "décodage": "45%", analyse: "80%" } as Record<string, string>)[j.stage] ?? "60%" }} /></div>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
