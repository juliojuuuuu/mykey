"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/client/store";
import type { LayoutId } from "@/lib/models";
import { DEFAULT_LAYOUT, LAYOUT_LABEL, placeFor, suggestDeeper, summarize } from "@/lib/structure";

export interface Folder { path: string; online: boolean; tracks: number }

const n = (x: number) => x.toLocaleString("fr-FR");
const LAYOUTS = Object.keys(LAYOUT_LABEL) as LayoutId[];

/** Charge la liste des dossiers déclarés (application native). `null` = pas dans l'application native. */
export function useFolders() {
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [native, setNative] = useState(true);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/folders");
      if (!r.ok) throw new Error();
      setFolders((await r.json()) as Folder[]);
    } catch { setNative(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { folders, native, reload: load };
}

/** Un dossier de musique : où il est, comment il est rangé, et ce que MyKey en comprend avant d'appliquer. */
function FolderCard({ f, layout, busy, declared, onLayout, onRemove, onUse }: { f: Folder; layout: LayoutId; busy: boolean; declared: string[]; onLayout: (l: LayoutId) => void; onRemove: () => void; onUse: (path: string) => void }) {
  const st = useStore();
  const sum = useMemo(() => summarize(st.tracks, f.path, layout), [st.tracks, f.path, layout]);
  const norm = (p: string) => p.replace(/[\\]/g, "/").replace(/[/]+$/, "").normalize("NFC").toLowerCase();
  const suggested = layout === "genre-artiste" ? suggestDeeper(sum, f.path) : null;
  const deeper = suggested && !declared.some((d) => norm(d) === norm(suggested)) ? suggested : null; // déjà déclaré : rien à proposer
  return (
    <li className="space-y-2 rounded border border-[var(--line)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="break-all font-medium">{f.path}</div>
          <div className="muted">{n(f.tracks)} morceau{f.tracks > 1 ? "x" : ""} de ta bibliothèque</div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`chip ${f.online ? "chip-ok" : "chip-warn"}`}>{f.online ? "En ligne" : "Hors ligne : disque débranché ?"}</span>
          <button className="btn" disabled={busy} onClick={onRemove} aria-label={`Retirer ${f.path}`}>Retirer</button>
        </div>
      </div>
      <label className="flex flex-wrap items-center gap-2">Comment ce dossier est rangé :
        <select className="input" style={{ width: "auto" }} value={layout} onChange={(e) => onLayout(e.target.value as LayoutId)}>
          {LAYOUTS.map((l) => <option key={l} value={l}>{LAYOUT_LABEL[l]}</option>)}
        </select>
      </label>
      {deeper && (
        <div className="rounded border border-[var(--warn)] p-2" role="alert">
          Presque toute ta musique est dans <b className="break-all">{deeper}</b> : tu as peut-être déclaré un dossier un cran trop haut (« {deeper.split(/[\\/]/).pop()} » serait pris pour un genre).
          <div className="mt-2"><button className="btn btn-primary" disabled={busy} onClick={() => onUse(deeper)}>Utiliser ce dossier-là</button></div>
        </div>
      )}
      {layout !== "tags" && sum.tracks > 0 && (
        <div className="space-y-1" role="status">
          <div>MyKey comprend : <b>{n(sum.genres.length)}</b> genre{sum.genres.length > 1 ? "s" : ""} · <b>{n(sum.artists)}</b> artiste{sum.artists > 1 ? "s" : ""} · <b>{n(sum.playlists)}</b> playlist{sum.playlists > 1 ? "s" : ""} · <b>{n(sum.albums)}</b> album{sum.albums > 1 ? "s" : ""}</div>
          {sum.noArtistOrPlaylist > 0 && <div className="muted">{n(sum.noArtistOrPlaylist)} morceau{sum.noArtistOrPlaylist > 1 ? "x" : ""} rangé{sum.noArtistOrPlaylist > 1 ? "s" : ""} à plat (sans artiste ni playlist dans le chemin) : ils gardent l&apos;artiste de leurs étiquettes.</div>}
          <details>
            <summary className="cursor-pointer">Voir ce qui est compris</summary>
            <ul className="mt-2 space-y-1">
              {sum.sample.map((g) => (
                <li key={g.genre}><b>{g.genre}</b> <span className="muted">({n(g.count)} morceaux)</span>{g.artists.length > 0 && <span className="muted"> : {g.artists.map((a) => `${a.name} (${n(a.count)})`).join(", ")}…</span>}</li>
              ))}
              {sum.genres.length > sum.sample.length && <li className="muted">… et {n(sum.genres.length - sum.sample.length)} autres genres</li>}
            </ul>
          </details>
        </div>
      )}
      {layout !== "tags" && sum.tracks === 0 && <p className="muted">Aucun morceau de ta bibliothèque n&apos;est encore rangé sous ce dossier : analyse-le plus bas.</p>}
    </li>
  );
}

/** Étape 1 de « Ma musique » : déclarer ses dossiers, dire comment ils sont rangés, appliquer. */
export function MusicFolders({ folders, reload }: { folders: Folder[] | null; reload: () => Promise<void> }) {
  const st = useStore();
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState("");

  const call = async (url: string, body: object) => {
    setBusy(true); setError("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) setError(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Erreur");
      else await reload();
      return r.ok;
    } finally { setBusy(false); }
  };
  const add = async () => { if (path.trim() && (await call("/api/folders", { path: path.trim() }))) setPath(""); };
  const layoutOf = (p: string): LayoutId => st.settings.folderLayouts?.[p] ?? DEFAULT_LAYOUT;
  const setLayout = (p: string, l: LayoutId) => { st.updateSettings({ folderLayouts: { ...(st.settings.folderLayouts ?? {}), [p]: l } }); setApplied(""); };

  /** Lit l'organisation de chaque dossier dans le chemin de chaque morceau : le dossier devient le genre et l'artiste. */
  const apply = () => {
    if (!folders) return;
    const layouts: Record<string, LayoutId> = {};
    for (const f of folders) layouts[f.path] = layoutOf(f.path);
    st.updateSettings({ folderLayouts: layouts });
    const changed = [];
    for (const t of st.tracks) {
      const c = placeFor(t, layouts);
      if (c !== t && (c.genre !== t.genre || c.artist !== t.artist || JSON.stringify(c.place) !== JSON.stringify(t.place))) changed.push(c);
    }
    if (changed.length) st.upsertTracks(changed);
    setApplied(changed.length ? `${n(changed.length)} morceaux mis à jour : leur genre, leur artiste et leur playlist viennent maintenant de tes dossiers.` : "Rien à changer : la bibliothèque suit déjà tes dossiers.");
  };

  const offline = folders?.filter((f) => !f.online).length ?? 0;
  return (
    <section className="panel space-y-3 p-4 text-sm" aria-labelledby="mf-title">
      <h2 id="mf-title" className="panel-title">1 · Mes dossiers de musique</h2>
      <p className="muted">Indique le dossier qui contient ta musique (plusieurs disques possibles) et comment tu la ranges : MyKey en déduit le genre, l&apos;artiste, l&apos;album et la playlist de chaque morceau.</p>
      {folders === null ? <p className="muted">Chargement…</p> : folders.length === 0 ? (
        <p className="muted">Aucun dossier pour l&apos;instant. Ajoute celui qui contient tes genres (Rap, Early, uptempo…), par exemple <span className="mono">F:\music\Telechager par moi</span>.</p>
      ) : (
        <ul className="space-y-2" aria-label="Dossiers déclarés">
          {folders.map((f) => <FolderCard key={f.path} f={f} layout={layoutOf(f.path)} busy={busy} declared={folders.map((x) => x.path)} onLayout={(l) => setLayout(f.path, l)} onRemove={() => call("/api/folders/remove", { path: f.path })} onUse={async (p) => { if (await call("/api/folders", { path: p })) setLayout(p, DEFAULT_LAYOUT); }} />)}
        </ul>
      )}
      {offline > 0 && <p className="muted" role="status">{offline} dossier{offline > 1 ? "s" : ""} hors ligne : rebranche le disque, les morceaux redeviennent disponibles tout seuls.</p>}
      <div className="flex flex-wrap gap-2">
        <input className="input min-w-0 flex-1" value={path} onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder="Chemin complet, par exemple F:\music\Telechager par moi" aria-label="Chemin du dossier à ajouter" />
        <button className="btn btn-primary" disabled={busy || !path.trim()} onClick={add}>Ajouter ce dossier</button>
      </div>
      {error && <p role="alert" className="text-[var(--bad)]">{error}</p>}
      {!!folders?.length && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" onClick={apply}>Appliquer l&apos;organisation à ma bibliothèque</button>
          {applied && <span role="status">{applied}</span>}
        </div>
      )}
      <details>
        <summary className="cursor-pointer">Comment MyKey lit mes dossiers (« Genre / Artiste »)</summary>
        <pre className="muted mt-2 overflow-auto whitespace-pre text-xs" aria-label="Exemple d'arborescence">{`Ton dossier (déclaré ci-dessus)
├─ Rap                  ← le genre
│   ├─ eminem           ← l'artiste
│   │   ├─ The Eminem Show   ← l'album
│   │   └─ sets / music / singles   ← type de dossier (pas un album)
├─ Acide-Mental-tribe
│   ├─ Artist (ou artist)       ← « conteneur » : l'artiste est le dossier d'après
│   │   └─ DrymK
│   └─ playlist                 ← « conteneur » : le dossier d'après est une playlist
│       └─ bastien
└─ morceau posé directement dans un genre : seulement le genre`}</pre>
        <p className="muted mt-2">Les étiquettes d&apos;origine des fichiers sont gardées. Un genre ou un artiste que tu as corrigé à la main n&apos;est jamais écrasé. Retirer un dossier de la liste ne supprime aucun fichier. Les morceaux que tu ajoutes ensuite sont rangés automatiquement.</p>
      </details>
    </section>
  );
}
