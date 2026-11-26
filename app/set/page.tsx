"use client";
import "./set.css";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { DjSet, SequencerRules, Track } from "@/lib/models";
import { useStore } from "@/lib/client/store";
import { buildTransitions, DEFAULT_RULES, sequence } from "@/lib/sequencer";
import { generateSet, type SetShape } from "@/lib/setgen";
import { EnergyCurveEditor, fmtTime } from "@/components/widgets";
import { camelotColor } from "@/lib/camelot";
import { replayAlerts } from "@/lib/devices";
import { usePlayer } from "@/lib/client/player";

const TYPE_LABEL = { "bass-swap": "échange des basses", "echo-out": "coupure avec écho", "long-mix": "mix long", cut: "cut" } as const;
const BADGE_LABEL = { green: "Passe bien", orange: "À surveiller", red: "Difficile" } as const;
const SHAPES: Array<[SetShape, string]> = [["montee", "Montée"], ["vague", "Vague"], ["plateau", "Plateau"]];
const today = () => new Date().toISOString().slice(0, 10);
const fmtH = (s: number) => `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

/** Courbe d'énergie du set : une ligne qui passe par chaque morceau. */
function Curve({ tracks }: { tracks: Track[] }) {
  const w = 900, h = 112, n = tracks.length;
  const pts = tracks.map((t, i) => [n < 2 ? w / 2 : 10 + (i / (n - 1)) * (w - 20), h - 10 - (((t.analysis?.energy ?? 1) - 1) / 8) * (h - 20)] as const);
  const line = pts.map((p) => p.join(",")).join(" ");
  return (
    <svg className="st-curve" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Courbe d'énergie du set">
      <polygon points={`10,${h - 10} ${line} ${w - 10},${h - 10}`} fill="rgba(255,122,26,.12)" />
      <polyline points={line} fill="none" stroke="#ff7a1a" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function SetPage() {
  const st = useStore();
  const [rules, setRules] = useState<SequencerRules>(DEFAULT_RULES);
  const [set, setSet] = useState<DjSet | null>(null);
  const [name, setName] = useState(`${today()}_Soiree`);
  const [venue, setVenue] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<number | null>(null);
  const [sel, setSel] = useState(0);

  const [gDur, setGDur] = useState(90);
  const [gShape, setGShape] = useState<SetShape>("vague");
  const [gBpmMin, setGBpmMin] = useState("");
  const [gBpmMax, setGBpmMax] = useState("");
  const [gGenre, setGGenre] = useState("");
  const [gSeed, setGSeed] = useState(1);
  const [gNotes, setGNotes] = useState<string[]>([]);

  const pl = usePlayer();
  const byId = useMemo(() => new Map(st.tracks.map((t) => [t.id, t])), [st.tracks]);
  const analysed = st.tracks.filter((t) => t.analysis);
  const allGenres = useMemo(() => [...new Set(analysed.map((t) => t.genre).filter(Boolean))].sort(), [analysed]);

  useEffect(() => { if (!set && st.sets.length) { const s = st.sets[st.sets.length - 1]!; setSet(s); setRules(s.rules); setName(s.name); setVenue(s.venue ?? ""); } }, [st.sets, set]);

  const rebuild = (ids: string[], r = rules): DjSet => {
    const order = ids.map((i) => byId.get(i)).filter((t): t is NonNullable<typeof t> => !!t);
    return { id: set?.id ?? `set-${Date.now()}`, name, venue, date: today(), trackIds: ids, transitions: buildTransitions(order, r, st.tracks), rules: r };
  };
  /** Chaque modification est enregistrée tout de suite : le set reste disponible dans l'écran Export. */
  const commit = (s: DjSet) => { setSet(s); st.saveSet(s); };

  /** Calcul long : on affiche d'abord « en cours », on laisse l'écran se dessiner, puis on calcule (sinon la page semble figée). */
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (label: string, work: () => void) => {
    setBusy(label);
    await new Promise((r) => setTimeout(r, 60));
    try { work(); } finally { setBusy(null); }
  };
  const gen = (seed: number) => run("Création du set…", () => {
    setGSeed(seed);
    const r = generateSet(st.tracks, { durationMin: gDur, curve: gShape, bpmMin: gBpmMin ? Number(gBpmMin) : undefined, bpmMax: gBpmMax ? Number(gBpmMax) : undefined, genres: gGenre ? [gGenre] : [], seed, rules });
    setGNotes([`Set de ${r.estimatedMin} min, ${r.trackIds.length} morceaux.`, ...r.notes]);
    if (r.trackIds.length) { commit(rebuild(r.trackIds)); setSel(0); }
  });
  const orderChecked = () => run(`Calcul de l'ordre de passage (${analysed.length - excluded.size} morceaux)…`, () => { commit(rebuild(sequence(analysed.filter((t) => !excluded.has(t.id)), rules).map((t) => t.id))); setSel(0); });
  const move = (from: number, to: number) => {
    if (!set || from === to || to < 0 || to >= set.trackIds.length) return;
    const ids = [...set.trackIds];
    ids.splice(to, 0, ids.splice(from, 1)[0]!);
    commit(rebuild(ids));
    setSel(to);
  };
  const remove = (id: string) => { if (set) commit(rebuild(set.trackIds.filter((x) => x !== id))); };
  const setRule = (p: Partial<SequencerRules>) => { const r = { ...rules, ...p }; setRules(r); if (set) commit(rebuild(set.trackIds, r)); };
  const save = () => { if (!set) return; const s = { ...set, name, venue, date: set.date ?? today() }; setSet(s); st.saveSet(s); };
  const played = () => { if (set) { save(); st.addHistory({ setId: set.id, venue, date: set.date ?? today(), trackIds: set.trackIds }); } };

  const items = set ? set.trackIds.map((id, i) => ({ id, i, t: byId.get(id) })).filter((x): x is { id: string; i: number; t: Track } => !!x.t) : [];
  const total = items.reduce((n, x) => n + x.t.durationSec, 0);
  const watch = set ? set.transitions.filter((t) => t.badge !== "green").length : 0;
  const si = Math.min(sel, Math.max(0, items.length - 1));
  const cur = items[si];
  const tr = cur && set ? set.transitions[cur.i] : undefined;
  const nextTrack = cur && set ? byId.get(set.trackIds[cur.i + 1] ?? "") : undefined;
  // Un set très long (centaines de morceaux) : la frise montre une fenêtre de 40 morceaux autour du morceau choisi.
  const WIN = 40;
  const start = Math.max(0, Math.min(si - Math.floor(WIN / 2), items.length - WIN));
  const view = items.slice(start, start + WIN);
  const alerts = set && venue ? replayAlerts(st.history, venue, set.trackIds) : [];
  const canGen = analysed.length >= 2 && !busy;

  return (
    <div className="st-wrap">
      <div className="st-head">
        <input className="st-title" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom du set" placeholder="Nom du set" />
        <input className="st-venue" value={venue} onChange={(e) => setVenue(e.target.value)} aria-label="Lieu" placeholder="Lieu" />
        {set && <span className="st-meta">{items.length} morceaux · {fmtH(total)} · {watch} passage{watch > 1 ? "s" : ""} à surveiller</span>}
      </div>

      <div className="panel st-bar" role="group" aria-label="Créer mon set">
        <label className="st-field"><span>Durée : <b>{gDur} min</b></span><input type="range" min={30} max={240} step={10} value={gDur} onChange={(e) => setGDur(Number(e.target.value))} /></label>
        <div className="st-field"><span>Ambiance</span>
          <div className="st-seg">{SHAPES.map(([k, label]) => <button key={k} type="button" aria-pressed={gShape === k} onClick={() => setGShape(k)}>{label}</button>)}</div></div>
        <label className="st-field"><span>BPM min</span><input type="number" className="input" value={gBpmMin} onChange={(e) => setGBpmMin(e.target.value)} placeholder="tous" /></label>
        <label className="st-field"><span>BPM max</span><input type="number" className="input" value={gBpmMax} onChange={(e) => setGBpmMax(e.target.value)} placeholder="tous" /></label>
        {allGenres.length > 0 && <label className="st-field"><span>Style</span>
          <select className="input" style={{ width: "auto" }} value={gGenre} onChange={(e) => setGGenre(e.target.value)}><option value="">Tous</option>{allGenres.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>}
        <button className="btn btn-primary" onClick={() => gen(gSeed)} disabled={!canGen}>Créer mon set</button>
        {set && <button className="btn" onClick={() => gen(gSeed + 1)} disabled={!canGen} title="Autre proposition avec les mêmes choix">Autre proposition</button>}
        <span className="st-sp" />
        {set && <>
          <button className="btn" onClick={() => pl.play(items.map((x) => x.t))} title="Écouter le set dans l'ordre">▶ Écouter</button>
          <button className="btn" onClick={save}>Enregistrer</button>
          <Link href="/export" className="btn btn-primary">Exporter pour Rekordbox</Link>
        </>}
      </div>
      {analysed.length < 2 && <p className="muted">Il faut au moins 2 morceaux analysés dans la bibliothèque pour créer un set.</p>}
      {gNotes.length > 0 && <ul className="muted list-disc pl-5 text-xs">{gNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      {alerts.length > 0 && <div className="panel p-2 text-sm text-[var(--warn)]">⚠ Déjà joués à « {venue} » : {alerts.map((a) => `${byId.get(a.trackId)?.title ?? a.trackId} (${a.date})`).join(", ")}</div>}

      {!set && (
        <div className="panel st-empty"><b>Pas encore de set</b><span>Choisis la durée et l&apos;ambiance en haut, puis clique sur « Créer mon set ». Tu pourras ensuite ajuster l&apos;ordre.</span></div>
      )}

      {set && cur && <>
        <div className="panel st-tl">
          {items.length > WIN && <div className="muted mb-2 text-xs">Set très long : la frise montre les morceaux {start + 1} à {start + view.length} sur {items.length}. Choisis un morceau dans la liste « Ordre de passage » pour la faire avancer.</div>}
          <div className="st-tlin" style={{ minWidth: Math.max(900, view.length * 78) }}>
            <Curve tracks={view.map((x) => x.t)} />
            <div className="st-blocks">
              {view.map((x, vk) => {
                const t = x.t, trn = set.transitions[x.i], k = start + vk;
                return (
                  <button key={x.id} type="button" className="st-blk" aria-pressed={k === si} onClick={() => setSel(k)}
                    style={{ ["--w" as string]: Math.max(60, t.durationSec), background: t.analysis ? camelotColor(t.analysis.key) : "#777" }}
                    aria-label={`${k + 1}. ${t.title}${trn && trn.badge !== "green" ? `, passage ${BADGE_LABEL[trn.badge].toLowerCase()}` : ""}`}>
                    {trn && trn.badge !== "green" && <i className={`st-dot ${trn.badge}`} />}
                    {(rules.pinnedOpenerId === x.id || rules.pinnedCloserId === x.id) && <span className="st-pin">{rules.pinnedOpenerId === x.id ? "⏮" : "⏭"}</span>}
                    <b>{t.title}</b><span>{t.analysis ? `${t.analysis.key} · ${Math.round(t.analysis.bpm)}` : "non analysé"}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="st-detail">
          <div className="panel st-card" aria-live="polite">
            <div className="st-big">
              <div><b>{cur.t.analysis ? Math.round(cur.t.analysis.bpm) : "?"}</b><span>BPM</span></div>
              <div>{cur.t.analysis ? <span className="st-key" style={{ background: camelotColor(cur.t.analysis.key) }}>{cur.t.analysis.key}</span> : <b>?</b>}<br /><span>tonalité</span></div>
              <div><b>{cur.t.analysis ? `${cur.t.analysis.energy}/9` : "?"}</b><span>énergie</span></div>
              <div><b>{fmtTime(cur.t.durationSec)}</b><span>durée</span></div>
            </div>
            <div><b style={{ fontSize: 18 }}>{cur.t.title}</b><div className="muted">{cur.t.artist}</div></div>
            {tr && nextTrack ? (
              <div className={`st-advice ${tr.badge}`}>
                <strong>{BADGE_LABEL[tr.badge]} → {nextTrack.title}</strong>
                <span>{tr.reason}</span>
                <span className="muted">{TYPE_LABEL[tr.suggestedType]} · lance le suivant à {fmtTime(tr.mixPoint.bInSec)} quand celui-ci est à {fmtTime(tr.mixPoint.aOutSec)}{tr.mixPoint.beatsOverlap ? ` (${tr.mixPoint.beatsOverlap} temps)` : ""}</span>
                {tr.mashupCompatible && <span className="chip">mashup possible</span>}
                {tr.bridgeTrackIds && tr.bridgeTrackIds.length > 0 && <span className="text-[var(--warn)]">Morceau pont possible : {tr.bridgeTrackIds.map((b) => byId.get(b)?.title).join(" / ")}</span>}
                {tr.badge === "red" && !tr.bridgeTrackIds?.length && <span className="text-[var(--bad)]">Aucun morceau pont trouvé dans ta bibliothèque.</span>}
              </div>
            ) : <div className="st-advice"><strong>Dernier morceau</strong><span>Fin du set.</span></div>}
            <div className="st-actions">
              <button className="btn" onClick={() => pl.play([cur.t])}>▶ Écouter ce morceau</button>
              <button className="btn" disabled={si === 0} onClick={() => move(cur.i, items[si - 1]!.i)}>← Plus tôt</button>
              <button className="btn" disabled={si === items.length - 1} onClick={() => move(cur.i, items[si + 1]!.i)}>Plus tard →</button>
              <button className="btn" aria-pressed={rules.pinnedOpenerId === cur.id} onClick={() => setRule({ pinnedOpenerId: rules.pinnedOpenerId === cur.id ? undefined : cur.id })}>{rules.pinnedOpenerId === cur.id ? "⏮ Ouverture (épinglé)" : "⏮ En ouverture"}</button>
              <button className="btn" aria-pressed={rules.pinnedCloserId === cur.id} onClick={() => setRule({ pinnedCloserId: rules.pinnedCloserId === cur.id ? undefined : cur.id })}>{rules.pinnedCloserId === cur.id ? "⏭ Clôture (épinglé)" : "⏭ En clôture"}</button>
              <button className="btn" onClick={() => remove(cur.id)}>Retirer du set</button>
            </div>
          </div>
          <div className="panel st-card">
            <b>Ordre de passage</b>
            <ol className="st-list">
              {items.map((x, k) => {
                const trn = set.transitions[x.i];
                return (
                  <li key={x.id} draggable onDragStart={() => setDrag(x.i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, x.i); setDrag(null); }}>
                    <button type="button" className="st-row" aria-pressed={k === si} onClick={() => setSel(k)}>
                      <span className="st-n">{k + 1}</span>
                      <span className="truncate">{x.t.title} <small>· {x.t.artist}</small></span>
                      <small>{x.t.analysis ? `${x.t.analysis.key} · ${Math.round(x.t.analysis.bpm)}` : ""}</small>
                      <i className={trn?.badge ?? ""} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ol>
            <span className="muted text-xs">Glisse une ligne pour changer l&apos;ordre, ou utilise « Plus tôt / Plus tard ». Un point orange ou rouge marque un passage à surveiller.</span>
          </div>
        </div>
      </>}

      <details className="panel st-adv">
        <summary>Réglages avancés</summary>
        <div className="st-advbody">
          <div>
            <h3>Règles de mélange</h3>
            <div className="mt-2 grid gap-2 text-sm">
              {(["sameKey", "plusMinusOne", "aToBSwitch", "energyBoostPlus2"] as const).map((k) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={rules.harmony[k]} onChange={(e) => setRule({ harmony: { ...rules.harmony, [k]: e.target.checked } })} />
                  {{ sameKey: "Même tonalité", plusMinusOne: "±1 sur la roue", aToBSwitch: "A ↔ B (même numéro)", energyBoostPlus2: "Energy boost (+2)" }[k]}</label>
              ))}
              <label className="flex items-center gap-2">Écart de BPM maximum <input type="number" step={0.5} className="input w-16" value={rules.maxBpmDeltaPct} onChange={(e) => setRule({ maxBpmDeltaPct: Number(e.target.value) })} /> %</label>
              <label className="flex items-center gap-2">Durée cible <input type="number" className="input w-16" placeholder="min" value={rules.targetDurationSec ? rules.targetDurationSec / 60 : ""} onChange={(e) => setRule({ targetDurationSec: e.target.value ? Number(e.target.value) * 60 : undefined })} /> min</label>
            </div>
          </div>
          <div><h3>Courbe d&apos;énergie</h3><EnergyCurveEditor curve={rules.energyCurve} onChange={(c) => setRule({ energyCurve: c })} /></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["harmony", "bpm", "energy", "structure"] as const).map((k) => (
              <label key={k} className="muted text-xs">{{ harmony: "Poids harmonie", bpm: "Poids BPM", energy: "Poids énergie", structure: "Poids structure" }[k]}
                <input type="number" step={0.5} className="input w-full" value={rules.weights[k]} onChange={(e) => setRule({ weights: { ...rules.weights, [k]: Number(e.target.value) } })} /></label>
            ))}
          </div>
          <div>
            <h3>Ordonner moi-même une sélection</h3>
            <p className="muted text-xs">Coche les morceaux à mélanger ({analysed.length - excluded.size} cochés sur {analysed.length}), puis demande l&apos;ordre de passage : ce n&apos;est pas le set, c&apos;est la liste de départ.</p>
            <div className="st-pool mt-2">
              {analysed.map((t) => (
                <label key={t.id} className="flex items-center gap-2 py-0.5 text-sm"><input type="checkbox" checked={!excluded.has(t.id)} onChange={(e) => setExcluded((x) => { const n = new Set(x); if (e.target.checked) n.delete(t.id); else n.add(t.id); return n; })} />
                  <span className="truncate">{t.title}</span><span className="muted ml-auto text-xs">{t.analysis!.key} · {Math.round(t.analysis!.bpm)}</span></label>
              ))}
            </div>
            <button className="btn mt-2" onClick={orderChecked} disabled={!canGen}>Ordonner les morceaux cochés</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn" onClick={played} disabled={!set || !venue} title="Ajoute ce set à l'historique des sets joués (il faut un lieu)">Marquer comme joué</button>
            {st.sets.length > 0 && <select className="input" style={{ width: "auto" }} value={set?.id ?? ""} onChange={(e) => { const s = st.sets.find((x) => x.id === e.target.value); if (s) { setSet(s); setRules(s.rules); setName(s.name); setVenue(s.venue ?? ""); setSel(0); } }}>
              <option value="">Charger un set…</option>{st.sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
          </div>
        </div>
      </details>

      {busy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={busy}>
          <div className="panel w-full max-w-md space-y-3 p-5 text-sm">
            <h2 className="panel-title">{busy}</h2>
            <progress className="w-full" aria-label="Calcul en cours" />
            <p className="muted">Quelques secondes au plus : l&apos;ordre est optimisé pendant un temps limité.</p>
          </div>
        </div>
      )}
    </div>
  );
}
