"use client";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/client/store";
import { matchCollection, parseCollection, playlistsToSets, type RbCollection } from "@/lib/rekordbox/collection";

/** Récupère la collection d'un rekordbox.xml : morceaux (fiches sans audio si absents) et playlists (en sets). */
export default function RekordboxImport() {
  const st = useStore();
  const [parsed, setParsed] = useState<RbCollection | null>(null);
  const [fileName, setFileName] = useState("");
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const match = useMemo(() => (parsed ? matchCollection(parsed, st.tracks) : null), [parsed, st.tracks]);

  const pick = async (f: File) => {
    setMsg(""); setError(""); setParsed(null);
    try {
      const p = parseCollection(await f.text());
      if (!p.tracks.length) throw new Error("Ce fichier ne contient aucun morceau.");
      setParsed(p); setFileName(f.name); setChosen(new Set(p.playlists.map((_, i) => i)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fichier illisible.");
    }
  };

  const toggle = (i: number) => setChosen((c) => { const n = new Set(c); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  const run = () => {
    if (!parsed || !match) return;
    if (match.created.length) st.upsertTracks(match.created);
    const sets = playlistsToSets(parsed, match, [...chosen]);
    sets.forEach((s) => st.saveSet(s));
    setMsg(`Terminé : ${match.created.length} nouvelles fiches, ${sets.length} playlists importées comme sets. Les morceaux déjà présents n'ont pas été modifiés.`);
    setParsed(null);
  };

  return (
    <div className="panel space-y-2 p-4" data-testid="rb-import">
      <h2 className="panel-title">Importer ma collection Rekordbox</h2>
      <p className="muted text-sm">Dans Rekordbox, choisis Fichier → Exporter la collection au format xml, puis sélectionne ici le fichier obtenu. Rien n&apos;est envoyé sur internet : le fichier est lu dans ton navigateur.</p>
      <label className="btn cursor-pointer">Choisir le rekordbox.xml<input type="file" accept=".xml,text/xml" className="hidden" data-testid="pick-rbxml" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ""; }} /></label>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      {msg && <p className="text-sm text-[var(--accent)]">{msg}</p>}
      {parsed && match && (
        <div className="space-y-2">
          <p className="text-sm"><b>{fileName}</b> : {parsed.tracks.length} morceaux, {parsed.playlists.length} playlists ; {match.existing} déjà dans ta bibliothèque, {match.created.length} nouvelles fiches (sans fichier audio : ni analyse, ni écoute), {match.noPath} sans chemin de fichier dans le XML.</p>
          {parsed.playlists.length > 0 && (
            <>
              <div className="flex gap-2">
                <button className="btn" onClick={() => setChosen(new Set(parsed.playlists.map((_, i) => i)))}>Tout cocher</button>
                <button className="btn" onClick={() => setChosen(new Set())}>Tout décocher</button>
              </div>
              <ul className="max-h-60 space-y-1 overflow-auto text-sm">
                {parsed.playlists.map((p, i) => (
                  <li key={i}><label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} /><span className="truncate">{p.name}</span><span className="chip">{p.keys.length}</span></label></li>
                ))}
              </ul>
            </>
          )}
          <button className="btn btn-primary" onClick={run} disabled={!match.created.length && chosen.size === 0}>Importer</button>
        </div>
      )}
    </div>
  );
}
