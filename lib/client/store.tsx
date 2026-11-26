"use client";
import { applyTrackOps, buildDurationIndex, findDuplicateIn, type DurationIndex, type TrackOp } from "./trackIndex";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Analysis, DjSet, LayoutId, PlayedSetRecord, Track } from "../models";
import { placeFor } from "../structure";
import { signatureSimilarity } from "../analysis/core";

export interface Settings {
  musicRoot?: string;
  scannedDirs?: string[];
  /** Organisation de chaque dossier de musique (genre/artiste, artiste/album, playlists…) : voir lib/structure.ts. */
  folderLayouts?: Record<string, LayoutId>;
  deviceProfileId: string;
  commentTemplate: string;
  memoryEveryBeats: 16 | 32;
  loopBeats: 8 | 16;
  bpmBucketWidth: number;
  renameTemplate: string;
  lufsMaxDeviation: number;
}
export const DEFAULT_SETTINGS: Settings = {
  deviceProfileId: "cdj-3000", commentTemplate: "{camelot} | E{energy} | {bpm}", memoryEveryBeats: 16, loopBeats: 8,
  bpmBucketWidth: 5, renameTemplate: "{n:02} - {artist} - {title} [{bpm} {camelot}]", lufsMaxDeviation: 3,
};

export interface Job { id: string; name: string; stage: string; error?: string; done?: boolean; duplicateOf?: string }

interface Store {
  ready: boolean;
  tracks: Track[];
  sets: DjSet[];
  history: PlayedSetRecord[];
  settings: Settings;
  jobs: Job[];
  cache: Record<string, Analysis>;
  selectedId: string | null;
  select: (id: string | null) => void;
  upsertTracks: (t: Track[]) => void;
  updateTrack: (id: string, patch: Partial<Track>, manualField?: Track["manualFields"][number]) => void;
  removeTrack: (id: string) => void;
  setJobs: (fn: (j: Job[]) => Job[]) => void;
  putCache: (fp: string, a: Analysis) => void;
  saveSet: (s: DjSet) => void;
  deleteSet: (id: string) => void;
  addHistory: (h: PlayedSetRecord) => void;
  updateSettings: (p: Partial<Settings>) => void;
  findDuplicate: (t: Track) => Track | undefined;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider manquant");
  return s;
};

const put = (name: string, data: unknown) =>
  fetch(`/api/data/${name}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).catch(() => undefined);

const BATCH = 200; // morceaux (ou analyses) par requête : ≈ 6 Mo au plus
const RETRY_MS = 3000;
const OPS_MS = 150;

/** Envoi incrémental (PATCH). Résultat : "ok", "retry" (réseau, 5xx, session : on garde et on réessaie) ou "drop" (refus définitif 400/413 : renvoyer ne servirait à rien). */
async function sendPatch(name: string, body: unknown): Promise<"ok" | "retry" | "drop"> {
  try {
    const r = await fetch(`/api/data/${name}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return "ok";
    if (r.status === 400 || r.status === 413) { console.warn(`MyKey : ${name} refusé (${r.status}), lot abandonné`); return "drop"; }
  } catch { /* réseau coupé */ }
  return "retry";
}

/** Chargement initial par pages (une seule réponse de plusieurs centaines de Mo ne passerait pas pour 17 000 morceaux). */
async function loadPaged<T>(name: string, size: number, merge: (acc: T, page: T) => T, empty: T, count: (p: T) => number): Promise<T | null> {
  let acc = empty;
  for (let offset = 0; ; offset += size) {
    let r: Response;
    try { r = await fetch(`/api/data/${name}?offset=${offset}&limit=${size}`); } catch { return null; }
    if (!r.ok) return null;
    const page = (await r.json().catch(() => null)) as T | null;
    if (page === null) return null;
    acc = merge(acc, page);
    const total = Number(r.headers.get("X-Total") ?? NaN);
    const n = count(page);
    if (n === 0 || n < size || (Number.isFinite(total) && offset + size >= total)) return acc;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [sets, setSets] = useState<DjSet[]>([]);
  const [history, setHistory] = useState<PlayedSetRecord[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [jobs, setJobsState] = useState<Job[]>([]);
  const [cache, setCache] = useState<Record<string, Analysis>>({});
  const [selectedId, select] = useState<string | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // changements pas encore envoyés : on n'envoie que ceux-là
  const dirtyTracks = useRef(new Set<string>());
  const removedTracks = useRef(new Set<string>());
  const dirtyCache = useRef(new Set<string>());
  const tracksRef = useRef<Track[]>([]);
  const cacheRef = useRef<Record<string, Analysis>>({});
  const pendingOps = useRef<TrackOp[]>([]);
  const durIdx = useRef<{ of: Track[] | null; idx: DurationIndex }>({ of: null, idx: new Map() });
  const sending = useRef({ library: false, cache: false });
  tracksRef.current = tracks;
  cacheRef.current = cache;

  useEffect(() => {
    (async () => {
      const j = (u: string) => fetch(u).then((r) => r.json()).catch(() => null);
      const [lib, st, hist, c, ss] = await Promise.all([
        loadPaged<Track[]>("library", 1000, (a, p) => (Array.isArray(p) ? a.concat(p) : a), [], (p) => (Array.isArray(p) ? p.length : 0)),
        j("/api/data/settings"), j("/api/data/history"),
        loadPaged<Record<string, Analysis>>("analysis-cache", 2000, (a, p) => Object.assign(a, p), {}, (p) => Object.keys(p).length),
        j("/api/sets"),
      ]);
      if (Array.isArray(lib)) setTracks(lib);
      if (st) setSettings({ ...DEFAULT_SETTINGS, ...st });
      if (Array.isArray(hist)) setHistory(hist);
      if (c && typeof c === "object") setCache(c);
      if (Array.isArray(ss)) setSets(ss);
      setReady(true);
    })();
  }, []);

  const debounce = useCallback((key: string, fn: () => void, ms = 400) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(fn, ms);
  }, []);

  useEffect(() => { if (ready) debounce("settings", () => put("settings", settings)); }, [settings, ready, debounce]);
  useEffect(() => { if (ready) debounce("history", () => put("history", history)); }, [history, ready, debounce]);

  /** Applique tous les changements de morceaux en attente en un seul parcours (et met `tracksRef` à jour tout de suite). */
  const drain = useCallback(() => {
    clearTimeout(timers.current.ops);
    delete timers.current.ops;
    const ops = pendingOps.current;
    if (!ops.length) return;
    pendingOps.current = [];
    const next = applyTrackOps(tracksRef.current, ops);
    tracksRef.current = next;
    setTracks(next);
  }, []);
  /** Un import appelle upsertTracks à chaque morceau : on regroupe, un seul setTracks toutes les 150 ms. */
  const enqueue = useCallback((op: TrackOp) => {
    pendingOps.current.push(op);
    if (!timers.current.ops) timers.current.ops = setTimeout(drain, OPS_MS);
  }, [drain]);

  /** Envoie les changements en attente, par lots. Un lot refusé pour cause réseau/serveur est remis en attente et réessayé plus tard. */
  const flush = useCallback(async (kind: "library" | "cache") => {
    if (sending.current[kind]) return; // la boucle en cours reprendra aussi les changements arrivés entre-temps
    if (kind === "library") drain(); // sinon un morceau tout juste ajouté serait « introuvable » et perdu
    sending.current[kind] = true;
    let retry = false;
    try {
      if (kind === "library") {
        while (!retry && (dirtyTracks.current.size || removedTracks.current.size)) {
          const rem = [...removedTracks.current].slice(0, 1000);
          const ids = rem.length ? [] : [...dirtyTracks.current].slice(0, BATCH);
          rem.forEach((id) => removedTracks.current.delete(id));
          ids.forEach((id) => dirtyTracks.current.delete(id));
          const wanted = new Set(ids);
          const upsert = tracksRef.current.filter((t) => wanted.has(t.id)); // introuvable = supprimé depuis : rien à envoyer
          if (!upsert.length && !rem.length) continue;
          const res = await sendPatch("library", { upsert, remove: rem });
          if (res === "retry") { rem.forEach((id) => removedTracks.current.add(id)); upsert.forEach((t) => dirtyTracks.current.add(t.id)); retry = true; }
        }
      } else {
        while (!retry && dirtyCache.current.size) {
          const fps = [...dirtyCache.current].slice(0, BATCH);
          fps.forEach((k) => dirtyCache.current.delete(k));
          const upsert = Object.fromEntries(fps.filter((k) => cacheRef.current[k]).map((k) => [k, cacheRef.current[k]]));
          if (!Object.keys(upsert).length) continue;
          if ((await sendPatch("analysis-cache", { upsert })) === "retry") { Object.keys(upsert).forEach((k) => dirtyCache.current.add(k)); retry = true; }
        }
      }
    } finally { sending.current[kind] = false; }
    if (retry) setTimeout(() => void flush(kind), RETRY_MS);
  }, [drain]);

  /** Au plus un envoi toutes les `ms` : pendant un gros import, on n'attend pas la fin pour sauvegarder. */
  const schedule = useCallback((kind: "library" | "cache", ms: number) => {
    if (timers.current[kind]) return;
    timers.current[kind] = setTimeout(() => { delete timers.current[kind]; void flush(kind); }, ms);
  }, [flush]);

  const value = useMemo<Store>(() => ({
    ready, tracks, sets, history, settings, jobs, cache, selectedId, select,
    upsertTracks: (list) => {
      // l'organisation des dossiers déclarés (genre / artiste / playlist) est lue dans le chemin à chaque ajout
      const layouts = settings.folderLayouts;
      const ts = layouts && Object.keys(layouts).length ? list.map((t) => placeFor(t, layouts)) : list;
      for (const t of ts) { dirtyTracks.current.add(t.id); removedTracks.current.delete(t.id); }
      schedule("library", 400);
      enqueue({ type: "upsert", tracks: ts });
    },
    updateTrack: (id, p, mf) => {
      dirtyTracks.current.add(id);
      schedule("library", 400);
      enqueue({ type: "patch", id, patch: p, manualField: mf });
    },
    removeTrack: (id) => {
      dirtyTracks.current.delete(id);
      removedTracks.current.add(id);
      schedule("library", 400);
      enqueue({ type: "remove", id });
    },
    setJobs: (fn) => setJobsState(fn),
    putCache: (fp, a) => {
      dirtyCache.current.add(fp);
      schedule("cache", 1000);
      setCache((c) => ({ ...c, [fp]: a }));
    },
    saveSet: (s) => {
      setSets((cur) => (cur.some((x) => x.id === s.id) ? cur.map((x) => (x.id === s.id ? s : x)) : [...cur, s]));
      debounce(`set-${s.id}`, () => void fetch("/api/sets", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) }));
    },
    deleteSet: (id) => { setSets((cur) => cur.filter((x) => x.id !== id)); void fetch(`/api/sets?id=${encodeURIComponent(id)}`, { method: "DELETE" }); },
    addHistory: (h) => setHistory((cur) => [...cur.filter((x) => x.setId !== h.setId), h]),
    updateSettings: (p) => setSettings((s) => ({ ...s, ...p })),
    findDuplicate: (t) => {
      if (durIdx.current.of !== tracks) durIdx.current = { of: tracks, idx: buildDurationIndex(tracks) };
      return findDuplicateIn(durIdx.current.idx, t, (o, n) => signatureSimilarity(o.analysis!.audioFingerprint!, n.analysis!.audioFingerprint!) > 0.93);
    },
  }), [ready, tracks, sets, history, settings, jobs, cache, selectedId, debounce, schedule, enqueue]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
