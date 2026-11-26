"use client";
import { useState } from "react";
import { usePlayer } from "@/lib/client/player";
import { fmtTime } from "@/components/widgets";
import { useVirtualWindow } from "@/components/VirtualRows";
import { Icon } from "@/components/Icon";

/** Barre de lecture fixe en bas : visible dès qu'une file est lancée (bibliothèque ou set). */
export function PlayerBar() {
  const p = usePlayer();
  const [open, setOpen] = useState(false);
  const vw = useVirtualWindow(p.queue.length, 32);
  if (!p.current) return null;
  const t = p.current;
  const dur = p.duration || t.durationSec || 0;
  return (
    <>
    <div className="h-28" aria-hidden />
    <div className="player fixed inset-x-0 bottom-0 z-40" role="region" aria-label="Lecteur">
      {open && (
        <ol className="mx-auto max-h-64 max-w-3xl overflow-auto border-b border-[var(--line)] p-2 text-sm" ref={vw.ref}>
          {vw.padTop > 0 && <li aria-hidden style={{ height: vw.padTop }} />}
          {p.queue.slice(vw.start, vw.end).map((q, k) => { const i = vw.start + k; return (
            <li key={`${q.id}-${i}`} data-vrow>
              <button className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-[var(--s2)] ${i === p.index ? "text-[var(--accent)]" : ""}`} onClick={() => p.jump(i)}>
                <span className="mono faint w-8 text-right">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{q.title} <span className="muted">· {q.artist}</span></span>
                <span className="muted text-xs">{fmtTime(q.durationSec)}</span>
              </button>
            </li>
          ); })}
          {vw.padBottom > 0 && <li aria-hidden style={{ height: vw.padBottom }} />}
        </ol>
      )}
      <div className="player-row">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="truncate">{t.title}</span>
            <span className={`eq ${p.playing ? "" : "paused"}`} aria-hidden="true"><i /><i /><i /></span>
          </div>
          <div className="muted truncate text-[12.5px]">{p.notice || t.artist || "Artiste inconnu"}</div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-1">
            <button className="tbtn" aria-pressed={p.shuffle} aria-label="Aléatoire" title="Aléatoire" onClick={p.toggleShuffle}><Icon name="shuffle" size={16} /></button>
            <button className="tbtn" aria-label="Précédent" title="Précédent" onClick={p.prev}><Icon name="prev" /></button>
            <button className="tbtn tbtn-big" aria-label={p.playing ? "Pause" : "Lecture"} title={p.playing ? "Pause" : "Lecture"} onClick={p.toggle}><Icon name={p.playing ? "pause" : "play"} size={22} /></button>
            <button className="tbtn" aria-label="Suivant" title="Suivant" onClick={p.next}><Icon name="next" /></button>
            <button className={`tbtn relative ${p.repeat !== "off" ? "on" : ""}`} aria-label="Répéter" title={`Répéter : ${p.repeat === "off" ? "non" : p.repeat === "all" ? "toute la file" : "ce morceau"}`} onClick={p.cycleRepeat}>
              <Icon name="repeat" size={16} />
              {p.repeat === "one" && <span className="mono absolute bottom-0.5 right-1 text-[9px] font-bold leading-none">1</span>}
            </button>
          </div>
          <div className="flex min-w-[220px] flex-1 items-center gap-2 text-xs">
            <span className="mono muted w-10 text-right">{fmtTime(p.time)}</span>
            <input type="range" className="flex-1" aria-label="Position" min={0} max={dur || 1} step={0.5} value={Math.min(p.time, dur || 1)} onChange={(e) => p.seek(Number(e.target.value))} />
            <span className="mono muted w-10">{fmtTime(dur)}</span>
          </div>
        </div>
        <div className="flex items-center justify-end gap-1 text-sm">
          <span className="muted hidden sm:inline-flex" aria-hidden><Icon name="volume" size={18} /></span>
          <input type="range" className="hidden w-20 sm:block" aria-label="Volume" min={0} max={1} step={0.01} value={p.volume} onChange={(e) => p.setVolume(Number(e.target.value))} />
          <button className={`tbtn !w-auto gap-1 px-2 ${open ? "on" : ""}`} aria-pressed={open} aria-label="File d'attente" title="File d'attente" onClick={() => setOpen((o) => !o)}>
            <Icon name="queue" size={18} /><span className="mono text-xs">{p.queue.length}</span>
          </button>
          <button className="tbtn hover:!text-[var(--bad)]" aria-label="Fermer le lecteur" title="Fermer le lecteur" onClick={p.stop}><Icon name="close" size={16} /></button>
        </div>
      </div>
    </div>
    </>
  );
}
