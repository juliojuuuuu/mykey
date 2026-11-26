"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { DjSet } from "@/lib/models";
import { useStore } from "@/lib/client/store";
import { usePlayer } from "@/lib/client/player";
import { buildTransitions, DEFAULT_RULES } from "@/lib/sequencer";
import { GROUP_ORDER, proposeLists, type ProposedList } from "@/lib/autolists";
import { PageHeader, fmtTime } from "@/components/widgets";

const PAGE = 50;
const today = () => new Date().toISOString().slice(0, 10);

export default function ListesPage() {
  const st = useStore();
  const pl = usePlayer();
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<Record<string, number>>({});
  const [done, setDone] = useState<Set<string>>(new Set());

  const byId = useMemo(() => new Map(st.tracks.map((t) => [t.id, t])), [st.tracks]);
  const lists = useMemo(() => proposeLists(st.tracks), [st.tracks]);
  const existing = useMemo(() => new Set(st.sets.map((s) => s.name)), [st.sets]);
  const isDone = (l: ProposedList) => existing.has(l.title) || done.has(l.id);

  const needle = q.trim().toLowerCase();
  const visible = needle ? lists.filter((l) => `${l.title} ${l.description}`.toLowerCase().includes(needle)) : lists;
  const groups = GROUP_ORDER.map((g) => ({ g, items: visible.filter((l) => l.group === g) })).filter((x) => x.items.length);

  const tracksOf = (l: ProposedList) => l.trackIds.map((id) => byId.get(id)).filter((t): t is NonNullable<typeof t> => !!t);
  const duration = (l: ProposedList) => tracksOf(l).reduce((n, t) => n + t.durationSec, 0);

  const create = (l: ProposedList, n: number) => {
    const order = tracksOf(l);
    const set: DjSet = {
      id: `set-${Date.now()}-${n}`, name: l.title, date: today(), trackIds: order.map((t) => t.id),
      transitions: buildTransitions(order, DEFAULT_RULES), rules: DEFAULT_RULES,
    };
    st.saveSet(set);
  };
  const createOne = (l: ProposedList) => { create(l, 0); setDone((d) => new Set(d).add(l.id)); };
  const createAll = (items: ProposedList[]) => {
    const todo = items.filter((l) => !isDone(l));
    if (!todo.length) return;
    if (todo.length > 20 && !window.confirm(`Créer ${todo.length} sets d'un coup ? Tu pourras les supprimer ensuite un par un.`)) return;
    todo.forEach((l, i) => create(l, i));
    setDone((d) => new Set([...d, ...todo.map((l) => l.id)]));
  };

  return (
    <>
      <PageHeader title="Listes" sub="MyKey te propose des listes toutes prêtes, faites à partir de tes morceaux (par artiste, style, vitesse…). Écoute-les, ou crée un set d'un clic pour l'ouvrir dans l'écran Set." />
      {st.tracks.length === 0 ? (
        <div className="panel empty"><b className="text-lg text-[var(--text)]">Aucun morceau pour l&apos;instant</b><span className="text-sm">Ajoute et analyse ta musique dans <Link href="/import" className="underline">Ma musique</Link> pour voir apparaître des listes.</span></div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="muted text-sm">{lists.length} liste{lists.length > 1 ? "s" : ""} proposée{lists.length > 1 ? "s" : ""} pour {st.tracks.length} morceau{st.tracks.length > 1 ? "x" : ""}</span>
            <input className="input ml-auto w-full sm:w-64" type="search" placeholder="Chercher une liste…" aria-label="Chercher une liste" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {groups.length === 0 && <div className="panel empty"><span className="text-sm">{lists.length ? "Aucune liste ne correspond à ta recherche." : "Pas assez de morceaux pour proposer des listes (il en faut au moins 3 qui se ressemblent)."}</span></div>}
          {groups.map(({ g, items }) => {
            const n = shown[g] ?? PAGE;
            const todo = items.filter((l) => !isDone(l)).length;
            return (
              <details key={g} className="panel p-3" open={g === "Parcours" || !!needle || groups.length === 1}>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <h3 className="panel-title">{g}</h3><span className="chip">{items.length}</span>
                  <button className="btn ml-auto text-xs" disabled={!todo} onClick={(e) => { e.preventDefault(); createAll(items); }}>{todo ? `Tout créer (${todo})` : "Tout est créé"}</button>
                </summary>
                <ul className="mt-2 space-y-1">
                  {items.slice(0, n).map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] py-2 text-sm first:border-t-0">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{l.title}</div>
                        <div className="muted truncate text-xs">{l.description}</div>
                      </div>
                      <span className="muted text-xs">{l.trackIds.length} morceaux · {fmtTime(duration(l))}</span>
                      <button className="btn" title="Écouter cette liste dans l'ordre" onClick={() => pl.play(tracksOf(l))}>▶ Écouter</button>
                      {isDone(l)
                        ? <><span className="chip chip-ok">déjà créée</span><Link href="/set" className="btn">Ouvrir dans Set</Link></>
                        : <button className="btn btn-primary" onClick={() => createOne(l)}>Créer le set</button>}
                    </li>
                  ))}
                </ul>
                {items.length > n && <button className="btn mt-2" onClick={() => setShown((s) => ({ ...s, [g]: n + PAGE }))}>Voir plus ({items.length - n} autres)</button>}
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}
