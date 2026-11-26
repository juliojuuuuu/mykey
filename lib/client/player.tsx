"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Track } from "@/lib/models";
import { HOSTED } from "@/lib/mode";
import { localAudioUrl } from "./files";

export type Repeat = "off" | "all" | "one";

/** Source audio d'un morceau : fichier choisi dans le navigateur, sinon flux du serveur local. Absente en ligne tant que la musique n'est pas reliée. */
export const audioSrc = (t: Track): string | undefined =>
  localAudioUrl(t.fileName, t.sizeBytes) ?? (HOSTED || !t.sizeBytes ? undefined : `/api/audio?path=${encodeURIComponent(t.filePath)}`);

interface PlayerCtx {
  queue: Track[]; index: number; current?: Track;
  playing: boolean; time: number; duration: number; volume: number; shuffle: boolean; repeat: Repeat; notice: string;
  /** Lance une file d'attente à partir de `start`. */
  play: (tracks: Track[], start?: number) => void;
  toggle: () => void; next: () => void; prev: () => void; seek: (s: number) => void;
  setVolume: (v: number) => void; toggleShuffle: () => void; cycleRepeat: () => void; jump: (i: number) => void; stop: () => void;
}
const Ctx = createContext<PlayerCtx | null>(null);
export const usePlayer = () => useContext(Ctx)!;

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVol] = useState(0.9);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>("off");
  const [notice, setNotice] = useState("");
  // Valeurs lues par les événements audio (qui ne se recréent pas à chaque rendu).
  const live = useRef({ queue, index, shuffle, repeat });
  live.current = { queue, index, shuffle, repeat };
  const current = queue[index];

  /** Charge et lance le morceau `i`. Un morceau sans source est sauté (au plus un tour de file). */
  const load = useCallback((q: Track[], i: number, step = 1, tries = 0) => {
    const a = el.current;
    if (!a || i < 0 || i >= q.length) return;
    const src = audioSrc(q[i]!);
    if (!src) {
      if (tries + 1 >= q.length) { setNotice(HOSTED ? "Aucun morceau lisible : relie ta musique (« Relier ma musique » dans la Bibliothèque)." : "Aucun morceau lisible : fichier introuvable."); setPlaying(false); return; }
      setNotice(`« ${q[i]!.title} » n'a pas de fichier audio : passé.`);
      return load(q, (i + step + q.length) % q.length, step, tries + 1);
    }
    setIndex(i); setNotice(""); setTime(0);
    a.src = src;
    void a.play().catch(() => setPlaying(false));
  }, []);

  const pick = useCallback((dir: 1 | -1, auto: boolean) => {
    const { queue: q, index: i, shuffle: sh, repeat: rp } = live.current;
    if (!q.length) return;
    if (auto && rp === "one") return load(q, i, 1);
    let n: number;
    if (sh && q.length > 1) { do n = Math.floor(Math.random() * q.length); while (n === i); }
    else n = i + dir;
    if (n >= q.length || n < 0) {
      if (rp === "all" || !auto) n = (n + q.length) % q.length;
      else { setPlaying(false); return; }
    }
    load(q, n, dir);
  }, [load]);

  const api = useMemo<PlayerCtx>(() => ({
    queue, index, current, playing, time, duration, volume, shuffle, repeat, notice,
    play: (tracks, start = 0) => { setQueue(tracks); live.current.queue = tracks; load(tracks, start); },
    toggle: () => { const a = el.current; if (!a || !a.src) return; if (a.paused) void a.play(); else a.pause(); },
    next: () => pick(1, false), prev: () => { const a = el.current; if (a && a.currentTime > 3) a.currentTime = 0; else pick(-1, false); },
    seek: (s) => { if (el.current) el.current.currentTime = s; setTime(s); },
    setVolume: (v) => { setVol(v); if (el.current) el.current.volume = v; },
    toggleShuffle: () => setShuffle((s) => !s),
    cycleRepeat: () => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off")),
    jump: (i) => load(live.current.queue, i),
    stop: () => { const a = el.current; if (a) { a.pause(); a.removeAttribute("src"); a.load(); } setQueue([]); setIndex(-1); setPlaying(false); setTime(0); setDuration(0); setNotice(""); },
  }), [queue, index, current, playing, time, duration, volume, shuffle, repeat, notice, load, pick]);

  // Touches multimédia du clavier / du casque / de l'écran verrouillé.
  useEffect(() => {
    if (!current || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: current.title, artist: current.artist });
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => void el.current?.play());
    ms.setActionHandler("pause", () => el.current?.pause());
    ms.setActionHandler("previoustrack", () => api.prev());
    ms.setActionHandler("nexttrack", () => api.next());
  }, [current, api]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <audio ref={(n) => { el.current = n; if (n && n.volume !== volume) n.volume = volume; }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => pick(1, true)}
        onError={() => { const { queue: q, index: i } = live.current; if (q[i]) { setNotice(`Lecture impossible : « ${q[i]!.title} » (fichier introuvable ou format non lu).`); pick(1, true); } }} />
    </Ctx.Provider>
  );
}
