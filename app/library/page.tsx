"use client";
import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useVirtualWindow } from "@/components/VirtualRows";
import type { CamelotKey, Cue, Track } from "@/lib/models";
import { useStore } from "@/lib/client/store";
import { CamelotWheel, PageHeader, Waveform, fmtTime } from "@/components/widgets";
import { Icon } from "@/components/Icon";
import { camelotColor, compatibleKeys, fromCamelot } from "@/lib/camelot";
import { generateCues, mergeCues } from "@/lib/cues";
import { shiftGrid, withBpm } from "@/lib/analysis/grid";
import { lufsOutliers } from "@/lib/analysis/core";
import { marksToCues, matchTrack, parseRekordboxXml } from "@/lib/rekordbox";
import { fileKey, registerFile } from "@/lib/client/files";
import { usePlayer } from "@/lib/client/player";
import { energyBars, inView, playedRatio, viewCounts, type LibView } from "@/lib/client/libraryView";
import "./library.css";

const ROW_H = 37; // hauteur d'une ligne avant mesure (la vraie hauteur est mesurée une fois)
type SortKey = "title" | "artist" | "bpm" | "key" | "energy" | "lufs" | "durationSec" | "genre";
const ALL_KEYS: CamelotKey[] = Array.from({ length: 12 }, (_, i) => [`${i + 1}A`, `${i + 1}B`] as CamelotKey[]).flat();
const VIEWS: Array<[LibView, string]> = [["all", "Tous les morceaux"], ["review", "À vérifier"], ["noanalysis", "Sans analyse"]];
const val = (t: Track, k: SortKey): string | number => {
  switch (k) {
    case "bpm": return t.analysis?.bpm ?? 0;
    case "key": { const key = t.analysis?.key ?? "99Z"; return parseInt(key) * 2 + (key.endsWith("B") ? 1 : 0); }
    case "energy": return t.analysis?.energy ?? 0;
    case "lufs": return t.analysis?.lufs ?? -99;
    case "durationSec": return t.durationSec;
    default: return (t[k] as string).toLowerCase();
  }
};

const KeyPill = ({ k, big }: { k?: CamelotKey; big?: boolean }) => (
  <span className={`lib-key${big ? " big" : ""}`} style={{ ["--k" as string]: k ? camelotColor(k) : "rgba(255,255,255,.12)" }}>{k ?? "-"}</span>
);
const cueColor = (c: Cue) => (c.color ? `rgb(${c.color.r},${c.color.g},${c.color.b})` : "#ffffff");

export default function LibraryPage() {
  const st = useStore();
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "title", dir: 1 });
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q); // la frappe reste fluide, le filtrage de 17 000 lignes suit juste après
  const [bpmMin, setBpmMin] = useState(""), [bpmMax, setBpmMax] = useState("");
  const [compat, setCompat] = useState<CamelotKey | null>(null);
  const [view, setView] = useState<LibView>("all");
  const [report, setReport] = useState("");
  const pl = usePlayer();

  const sel = st.tracks.find((t) => t.id === st.selectedId) ?? null;
  const outliers = useMemo(() => new Set(lufsOutliers(st.tracks.filter((t) => t.analysis).map((t) => ({ id: t.id, lufs: t.analysis!.lufs })), st.settings.lufsMaxDeviation)), [st.tracks, st.settings.lufsMaxDeviation]);
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const t of st.tracks) if (t.analysis) c[t.analysis.key] = (c[t.analysis.key] ?? 0) + 1; return c; }, [st.tracks]);
  const vcounts = useMemo(() => viewCounts(st.tracks), [st.tracks]);

  const rows = useMemo(() => {
    const ok = compat ? new Set(compatibleKeys(compat)) : null;
    const needle = dq.toLowerCase(), min = Number(bpmMin), max = Number(bpmMax);
    return st.tracks
      .filter((t) => inView(t, view))
      .filter((t) => !needle || (`${t.title} ${t.artist} ${t.genre}`).toLowerCase().includes(needle))
      .filter((t) => !ok || (t.analysis && ok.has(t.analysis.key)))
      .filter((t) => !bpmMin || (t.analysis?.bpm ?? 0) >= min)
      .filter((t) => !bpmMax || (t.analysis?.bpm ?? 0) <= max)
      .sort((a, b) => { const x = val(a, sort.k), y = val(b, sort.k); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [st.tracks, dq, compat, bpmMin, bpmMax, sort, view]);
  const vw = useVirtualWindow(rows.length, ROW_H);
  const shown = rows.slice(vw.start, vw.end);

  // Lecture : tout passe par le lecteur global (barre du bas).
  const isCur = !!sel && pl.current?.id === sel.id;
  const time = isCur ? pl.time : 0;
  const startAt = (t: Track, sec = 0) => {
    const i = rows.findIndex((r) => r.id === t.id);
    if (i >= 0) pl.play(rows, i); else pl.play([t], 0);
    if (sec > 0) pl.seek(sec);
  };
  const seekTo = (sec: number, andPlay: boolean) => {
    if (!sel) return;
    if (!isCur) return startAt(sel, sec);
    pl.seek(sec);
    if (andPlay && !pl.playing) pl.toggle();
  };

  const th = (k: SortKey, label: string, cls = "") => <th className={cls} onClick={() => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : 1 }))}>{label}{sort.k === k ? (sort.dir === 1 ? " ▲" : " ▼") : ""}</th>;
  const text = (t: Track, f: "title" | "artist" | "genre") => (
    <input className={`lib-in ${f === "title" ? "t" : f === "genre" ? "g" : ""}`} defaultValue={t[f]} key={t[f]} onClick={(e) => e.stopPropagation()} onFocus={() => st.select(t.id)}
      onBlur={(e) => e.target.value !== t[f] && st.updateTrack(t.id, { [f]: e.target.value }, f)} />
  );
  const setEnergy = (t: Track, n: number) => t.analysis && st.updateTrack(t.id, { analysis: { ...t.analysis, energy: Math.min(10, Math.max(1, n)) } }, "energy");
  const bars = (t: Track, big = false) => {
    const edit = !!t.analysis && (big || t.id === st.selectedId);
    return (
      <span className={`lib-ebar${big ? " big" : ""}${edit ? " edit" : ""}`} aria-label={`énergie ${t.analysis?.energy ?? 0} sur 10`} title={edit ? "Clique une barre pour changer l'énergie" : undefined}>
        {energyBars(t.analysis?.energy).map((on, i) => (
          <i key={i} className={on ? "on" : ""} style={big ? { height: `${30 + i * 8}%` } : undefined} onClick={edit ? (e) => { e.stopPropagation(); setEnergy(t, i + 1); } : undefined} />
        ))}
      </span>
    );
  };

  const regen = (t: Track) => st.updateTrack(t.id, { cues: mergeCues(t.cues, generateCues(t, { memoryEveryBeats: st.settings.memoryEveryBeats, loopBeats: st.settings.loopBeats })) });
  const setCue = (t: Track, id: string, p: Partial<Cue>) => st.updateTrack(t.id, { cues: t.cues.map((c) => (c.id === id ? { ...c, ...p, origin: "manual" } : c)) });

  const [linked, setLinked] = useState<number | null>(null);
  /** Après un rechargement, relie un dossier à la bibliothèque (par nom + taille) pour pouvoir réécouter. Rien n'est envoyé. */
  const relink = (files: FileList) => {
    const wanted = new Set(st.tracks.map((t) => fileKey(t.fileName, t.sizeBytes)));
    let n = 0;
    for (const f of files) if (wanted.has(fileKey(f.name, f.size))) { registerFile(f); n++; }
    setLinked(n);
  };
  const importXml = async (file: File) => {
    try {
      const lib = parseRekordboxXml(await file.text());
      let matched = 0, cuesAdded = 0;
      const missing: string[] = [];
      for (const rt of lib.tracks) {
        const t = matchTrack(rt, st.tracks);
        if (!t) { missing.push(`${rt.artist} - ${rt.name}`); continue; }
        matched++;
        const merged = mergeCues(t.cues, marksToCues(rt.marks));
        cuesAdded += merged.length - t.cues.length;
        st.updateTrack(t.id, { cues: merged });
      }
      setReport(`${lib.tracks.length} morceaux lus dans le XML · ${matched} déjà dans ta bibliothèque (doublons repérés, cues repris sans écraser les tiens, ${cuesAdded} cues nets ajoutés) · ${missing.length} absents de la bibliothèque.`);
    } catch (e) { setReport(`Import impossible : ${e instanceof Error ? e.message : e}`); }
  };

  const a = sel?.analysis;
  const hot = sel ? sel.cues.filter((c) => c.kind === "hot").sort((x, y) => x.slot - y.slot) : [];
  const pct = sel ? playedRatio(time, sel.durationSec) : 0;
  const viewBtn = ([v, label]: [LibView, string]) => (
    <button key={v} className={`lib-ta${view === v ? " on" : ""}`} aria-pressed={view === v} onClick={() => setView(v)}><span>{label}</span><em>{vcounts[v].toLocaleString("fr-FR")}</em></button>
  );

  return (
    <>
    <PageHeader title="Bibliothèque" sub="Vérifie les morceaux marqués « à vérifier », corrige le BPM ou la grille, valide les cues avant l'export.">
      {process.env.NEXT_PUBLIC_CRATEKEY_NATIVE === "1" ? <Link href="/import" className="btn">Ajouter de la musique</Link> : <>
      <label className="btn cursor-pointer" title="Pour réécouter tes morceaux après un rechargement de la page">Relier ma musique<input type="file" multiple className="hidden" {...({ webkitdirectory: "", directory: "" } as object)} onChange={(e) => { if (e.target.files) relink(e.target.files); e.target.value = ""; }} /></label>
      <label className="btn cursor-pointer">Importer un rekordbox.xml<input type="file" accept=".xml" className="hidden" onChange={(e) => e.target.files?.[0] && importXml(e.target.files[0])} /></label>
      </>}
    </PageHeader>
    <div className="lib-body">
      <aside className="lib-tree" aria-label="Listes">
        <h3>Bibliothèque</h3>
        {VIEWS.map(viewBtn)}
        <h3>Listes auto</h3>
        <Link className="lib-ta" href="/listes"><span>Voir les listes auto</span></Link>
        <h3>Sets</h3>
        {st.sets.slice(0, 12).map((s) => <Link key={s.id} className="lib-ta" href="/set"><span>{s.name}</span><em>{s.trackIds.length}</em></Link>)}
        {st.sets.length === 0 && <span className="lib-ta faint">Aucun set</span>}
        {st.sets.length > 12 && <Link className="lib-ta" href="/set"><span>Voir tous ({st.sets.length})</span></Link>}
      </aside>

      <section className="lib-work">
        <div className="lib-deck panel" aria-label="Morceau sélectionné">
          {sel && a ? (
            <>
              <div style={{ minWidth: 0 }}>
                <div className="lib-head">
                  <div className="lib-title" style={{ minWidth: 0 }}><b>{sel.title}</b><span>{sel.artist || "Artiste inconnu"}{sel.genre ? ` · ${sel.genre}` : ""}</span></div>
                  <div className="lib-lcd bpm"><small>BPM</small>{a.bpm.toFixed(1)}</div>
                  <div className="lib-lcd"><small>Tonalité</small><KeyPill k={a.key} big /></div>
                  <div className="lib-lcd"><small>Énergie</small>{bars(sel, true)}</div>
                  <div className="lib-lcd t"><small>Temps</small>{isCur ? fmtTime(time) : "-:--"} <i>/ {fmtTime(sel.durationSec)}</i></div>
                </div>
                <div className="lib-wave"><Waveform track={sel} time={time} height={96} onSeek={(s) => seekTo(s, true)} /></div>
                {hot.length > 0 && (
                  <div className="lib-cues">
                    {hot.map((c) => <button key={c.id} className="lib-cue" style={{ background: cueColor(c) }} title="Aller à ce repère et lire" onClick={() => seekTo(c.startSec, true)}>{String.fromCharCode(65 + c.slot)} {c.name} {fmtTime(c.startSec)}</button>)}
                  </div>
                )}
              </div>
              <div className="lib-ring" role="img" aria-label={`${Math.round(pct * 100)} % écoulé`} style={{ background: `conic-gradient(var(--orange, #ff7a1a) 0 ${pct * 100}%, rgba(255,255,255,.1) ${pct * 100}% 100%)` }}>
                <small>ÉCOULÉ</small><b>{Math.round(pct * 100)}%</b>
              </div>
            </>
          ) : (
            <div className="lib-empty" style={{ gridColumn: "1 / -1" }}>
              <b style={{ color: "var(--text, #eceef1)" }}>{sel ? "Morceau pas encore analysé" : "Aucun morceau sélectionné"}</b>
              <p className="text-sm">{sel ? "Analyse ce morceau dans « Ma musique » pour voir son BPM, sa tonalité et sa forme d'onde." : "Clique un morceau dans la liste pour voir son BPM, sa tonalité, sa forme d'onde et ses repères."}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input className="input w-60" placeholder="Rechercher titre / artiste / genre" aria-label="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />
          <input className="input w-20" placeholder="BPM min" value={bpmMin} onChange={(e) => setBpmMin(e.target.value)} />
          <input className="input w-20" placeholder="BPM max" value={bpmMax} onChange={(e) => setBpmMax(e.target.value)} />
          {compat && <button className="btn" onClick={() => setCompat(null)}>Compatible avec {compat} <Icon name="close" size={12} /></button>}
          {sel?.analysis && <button className="btn" onClick={() => setCompat(sel.analysis!.key)}>Compatibles avec la sélection</button>}
          <div className="lib-views">{VIEWS.map(viewBtn)}</div>
        </div>
        {report && <p className="panel p-2 text-sm text-[var(--accent)]">{report}</p>}
        {linked !== null && <p className="panel p-2 text-sm text-[var(--accent)]">{linked} morceau{linked > 1 ? "x" : ""} relié{linked > 1 ? "s" : ""} pour l'écoute.</p>}

        <div className="lib-tw panel" ref={vw.ref}>
          <table className="grid">
            <thead><tr><th aria-label="Écouter" />{th("title", "Titre")}{th("artist", "Artiste", "lib-hm")}{th("bpm", "BPM")}{th("key", "Camelot")}{th("energy", "Énergie", "lib-hm")}{th("lufs", "LUFS", "lib-hm")}{th("durationSec", "Durée")}{th("genre", "Genre", "lib-hm")}<th /></tr></thead>
            <tbody>
              {vw.padTop > 0 && <tr aria-hidden style={{ height: vw.padTop }}><td colSpan={10} style={{ padding: 0, border: 0 }} /></tr>}
              {shown.map((t) => {
                const isSel = t.id === st.selectedId;
                return (
                  <tr key={t.id} data-vrow className={isSel ? "sel" : ""} onClick={() => st.select(t.id)}>
                    <td><button className="lib-play" title="Écouter (puis la suite de la liste)" aria-label={`Écouter ${t.title}`} onClick={(e) => { e.stopPropagation(); pl.play(rows, rows.findIndex((r) => r.id === t.id)); }}><Icon name="play" size={13} /></button></td>
                    <td className="max-w-[260px]">{text(t, "title")}</td>
                    <td className="max-w-[180px] lib-hm lib-g">{text(t, "artist")}</td>
                    <td className="lib-num">{t.analysis?.bpm.toFixed(1) ?? "-"}</td>
                    <td>{isSel && t.analysis
                      ? <select className="lib-sel" aria-label="Tonalité" style={{ borderLeft: `5px solid ${camelotColor(t.analysis.key)}` }} value={t.analysis.key} onClick={(e) => e.stopPropagation()} onChange={(e) => t.analysis && st.updateTrack(t.id, { analysis: { ...t.analysis, key: e.target.value as CamelotKey, keyName: fromCamelot(e.target.value as CamelotKey) } }, "key")}>
                        {ALL_KEYS.map((k) => <option key={k}>{k}</option>)}</select>
                      : <KeyPill k={t.analysis?.key} />}</td>
                    <td className="lib-hm">{bars(t)}</td>
                    <td className={`lib-num lib-hm ${outliers.has(t.id) ? "text-[var(--warn)]" : ""}`} title={outliers.has(t.id) ? "Volume éloigné de la moyenne" : ""}>{t.analysis?.lufs ?? "-"}{outliers.has(t.id) ? " ⚠" : ""}</td>
                    <td className="lib-num">{fmtTime(t.durationSec)}</td>
                    <td className="max-w-[120px] lib-hm">{text(t, "genre")}</td>
                    <td className="whitespace-nowrap">{t.analysis?.needsReview && <span className="lib-flag">à vérifier</span>}{" "}
                      <button className="lib-x" title="Retirer de la bibliothèque" aria-label={`Retirer ${t.title}`} onClick={(e) => { e.stopPropagation(); st.removeTrack(t.id); }}><Icon name="close" size={14} /></button></td>
                  </tr>
                );
              })}
              {vw.padBottom > 0 && <tr aria-hidden style={{ height: vw.padBottom }}><td colSpan={10} style={{ padding: 0, border: 0 }} /></tr>}
              {rows.length === 0 && <tr><td colSpan={10}><div className="empty"><b className="text-[var(--text)]">Aucun morceau</b><span className="text-sm">{st.tracks.length ? "Aucun morceau ne correspond aux filtres." : "Commence par l'écran Import."}</span></div></td></tr>}
            </tbody>
          </table>
        </div>

        <details className="lib-tools panel">
          <summary>Outils : roue Camelot, corrections et repères</summary>
          <div className="lib-tools-body">
            <div>
              <h3 className="panel-title mb-2">Roue Camelot</h3>
              <div className="flex justify-center"><CamelotWheel selected={compat ?? sel?.analysis?.key} counts={counts} onPick={(k) => setCompat(compat === k ? null : k)} /></div>
              <p className="muted text-center text-xs">Clique une clé pour filtrer les morceaux compatibles.</p>
            </div>
            <div className="space-y-3" style={{ minWidth: 0 }}>
              {sel?.analysis && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <div className="muted">Confiance BPM : {Math.round(sel.analysis.bpmConfidence * 100)} %</div>
                    <div className="muted">Confiance tonalité : {Math.round(sel.analysis.keyConfidence * 100)} %</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-sm">
                    <span className="muted">BPM</span>
                    <input type="number" step={0.1} className="input w-20" defaultValue={sel.analysis.bpm} key={sel.analysis.bpm} onBlur={(e) => { const b = Number(e.target.value); if (b > 0 && b !== sel.analysis!.bpm) st.updateTrack(sel.id, { analysis: withBpm(sel.analysis!, b, sel.durationSec) }, "bpm"); }} />
                    <button className="btn !px-2 !py-0.5" onClick={() => st.updateTrack(sel.id, { analysis: withBpm(sel.analysis!, Math.round(sel.analysis!.bpm * 20) / 10, sel.durationSec) }, "bpm")}>×2</button>
                    <button className="btn !px-2 !py-0.5" onClick={() => st.updateTrack(sel.id, { analysis: withBpm(sel.analysis!, Math.round(sel.analysis!.bpm * 5) / 10, sel.durationSec) }, "bpm")}>÷2</button>
                    <span className="muted ml-2">Grille</span>
                    {[-0.05, -0.01, 0.01, 0.05].map((d) => <button key={d} className="btn !px-2 !py-0.5" onClick={() => st.updateTrack(sel.id, { analysis: shiftGrid(sel.analysis!, d) }, "grid")}>{d > 0 ? "+" : ""}{d * 1000} ms</button>)}
                    <button className="btn !px-2 !py-0.5" title="Place le premier temps à la position de lecture" onClick={() => { const g = sel.analysis!.beatgrid; st.updateTrack(sel.id, { analysis: shiftGrid(sel.analysis!, time - (g.downbeats[0] ?? g.segments[0]!.startSec)) }, "grid"); }}>Temps 1 ici</button>
                  </div>
                </div>
              )}
              {sel ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between"><h3 className="panel-title">Cues · validation avant export</h3>
                    <div className="flex gap-1">
                      <button className="btn !px-2 !py-0.5 text-xs" onClick={() => regen(sel)}>Régénérer (auto)</button>
                      <button className="btn !px-2 !py-0.5 text-xs" onClick={() => { const used = new Set(sel.cues.filter((c) => c.kind === "hot").map((c) => c.slot)); const slot = [0, 1, 2, 3, 4, 5, 6, 7].find((s) => !used.has(s)); if (slot !== undefined) st.updateTrack(sel.id, { cues: [...sel.cues, { id: `m-${Date.now()}`, kind: "hot", name: `Cue ${String.fromCharCode(65 + slot)}`, startSec: Math.round(time * 1000) / 1000, slot, origin: "manual", color: { r: 255, g: 255, b: 255 } }] }); }}>+ Hot cue ici</button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-auto text-xs">
                    {[...sel.cues].sort((x, y) => x.startSec - y.startSec).map((c) => (
                      <div key={c.id} className="flex items-center gap-1 border-b border-[var(--line)] py-0.5">
                        <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: c.color ? `rgb(${c.color.r},${c.color.g},${c.color.b})` : "#556" }} />
                        <span className="muted w-12 shrink-0">{c.kind === "hot" ? `Hot ${String.fromCharCode(65 + c.slot)}` : c.kind === "loop" ? "Boucle" : "Mém."}</span>
                        <input className="input !py-0 w-24" defaultValue={c.name} key={c.name} onBlur={(e) => e.target.value !== c.name && setCue(sel, c.id, { name: e.target.value })} />
                        <input type="number" step={0.001} className="input !py-0 w-20" defaultValue={c.startSec} key={c.startSec} onBlur={(e) => { const v = Number(e.target.value); if (v !== c.startSec) setCue(sel, c.id, { startSec: v, ...(c.endSec ? { endSec: v + (c.endSec - c.startSec) } : {}) }); }} />
                        <button className="lib-x" title="Écouter" aria-label="Écouter ce repère" onClick={() => seekTo(c.startSec, true)}><Icon name="play" size={12} /></button>
                        <button className="lib-x" title="Supprimer" aria-label="Supprimer ce repère" onClick={() => st.updateTrack(sel.id, { cues: sel.cues.filter((x) => x.id !== c.id) })}><Icon name="close" size={12} /></button>
                        {c.origin !== "auto" && <span className="chip !px-1.5 !py-0 !text-[10px]">{c.origin === "manual" ? "manuel" : "importé"}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : <p className="muted text-sm">Sélectionne un morceau pour corriger son BPM, sa grille et ses repères.</p>}
            </div>
          </div>
        </details>
      </section>
    </div>
    </>
  );
}
