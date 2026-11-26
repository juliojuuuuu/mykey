"use client";
import { useRef, type RefObject } from "react";
import type { Badge, CamelotKey, EnergyCurve, Track } from "@/lib/models";
import { camelotColor, compatibleKeys } from "@/lib/camelot";
import { SECTION_COLORS } from "@/lib/cues";
import { curveAt } from "@/lib/sequencer";
import { localAudioUrl } from "@/lib/client/files";
import { HOSTED } from "@/lib/mode";
import { waveColor } from "@/lib/client/libraryView";

/** En-tête de page : titre, sous-titre et actions alignées à droite. */
export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div><h1 className="page-title">{title}</h1>{sub && <p className="page-sub">{sub}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Tonalité Camelot sur sa couleur de la roue. */
export function KeyChip({ k }: { k: CamelotKey }) {
  return <span className="keychip" style={{ background: camelotColor(k) }}>{k}</span>;
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const rgb = (c: { r: number; g: number; b: number }) => `rgb(${c.r},${c.g},${c.b})`;

/** Mini forme d'onde avec sections colorées, cues et tête de lecture. */
export function Waveform({ track, time = 0, onSeek, height = 70 }: { track: Track; time?: number; onSeek?: (t: number) => void; height?: number }) {
  const a = track.analysis;
  if (!a) return null;
  const W = 1000, H = height, d = track.durationSec;
  const x = (t: number) => (t / d) * W;
  const bars = a.waveform.length || 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full cursor-pointer rounded" style={{ height }}
      onClick={(e) => { if (!onSeek) return; const r = e.currentTarget.getBoundingClientRect(); onSeek(((e.clientX - r.left) / r.width) * d); }}>
      {a.sections.map((s, i) => <rect key={i} x={x(s.startSec)} width={Math.max(1, x(s.endSec) - x(s.startSec))} y={0} height={H} fill={rgb(SECTION_COLORS[s.type])} opacity={0.22} />)}
      {a.waveform.map((v, i) => <rect key={i} x={(i / bars) * W} width={W / bars + 0.5} y={H / 2 - (v * H * 0.86) / 2} height={Math.max(1, v * H * 0.86)} fill={waveColor(v)} opacity={i / bars < time / d ? 1 : 0.5} />)}
      {Array.from({ length: Math.floor(bars / 16) + 1 }, (_, i) => <rect key={`g${i}`} x={((i * 16) / bars) * W} y={0} width={1.5} height={6} fill="rgba(255,255,255,.18)" />)}
      {track.cues.map((c) => c.kind === "loop"
        ? <rect key={c.id} x={x(c.startSec)} width={Math.max(2, x(c.endSec ?? c.startSec) - x(c.startSec))} y={H - 8} height={8} fill={c.color ? rgb(c.color) : "#aaa"} />
        : <g key={c.id}><line x1={x(c.startSec)} x2={x(c.startSec)} y1={0} y2={H} stroke={c.kind === "hot" && c.color ? rgb(c.color) : "#ffffff55"} strokeWidth={c.kind === "hot" ? 3 : 1} />
          {c.kind === "hot" && <rect x={x(c.startSec)} y={H - 11} width={11} height={11} rx={3} fill={c.color ? rgb(c.color) : "#fff"} />}</g>)}
      <line x1={x(time)} x2={x(time)} y1={0} y2={H} stroke="var(--orange, #ff7a1a)" strokeWidth={3} />
    </svg>
  );
}

/** Roue Camelot cliquable : met en évidence les clés compatibles avec la clé de référence. */
export function CamelotWheel({ selected, counts, onPick }: { selected?: CamelotKey; counts?: Record<string, number>; onPick?: (k: CamelotKey) => void }) {
  const ok = new Set(selected ? compatibleKeys(selected) : []);
  const cx = 130, cy = 130;
  const ring = (mode: "A" | "B", r0: number, r1: number) =>
    Array.from({ length: 12 }, (_, i) => {
      const n = i + 1, k = `${n}${mode}` as CamelotKey;
      const a0 = ((i - 0.5) / 12) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 0.5) / 12) * 2 * Math.PI - Math.PI / 2;
      const p = (r: number, a: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      const am = (a0 + a1) / 2, rm = (r0 + r1) / 2;
      const dim = selected && !ok.has(k);
      return (
        <g key={k} onClick={() => onPick?.(k)} className="cursor-pointer" opacity={dim ? 0.25 : 1}>
          <path d={`M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 0 0 ${p(r0, a0)}Z`} fill={camelotColor(k)} stroke={k === selected ? "#fff" : "#0a0b10"} strokeWidth={k === selected ? 3 : 1.5} />
          <text x={cx + rm * Math.cos(am)} y={cy + rm * Math.sin(am) + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="#0a0b10">{k}</text>
          {counts?.[k] ? <text x={cx + rm * Math.cos(am)} y={cy + rm * Math.sin(am) + 15} textAnchor="middle" fontSize={9} fill="#0a0b10">×{counts[k]}</text> : null}
        </g>
      );
    });
  return <svg viewBox="0 0 260 260" className="w-full max-w-[280px]">{ring("B", 85, 122)}{ring("A", 48, 85)}</svg>;
}

export function TransitionBadge({ badge, children }: { badge: Badge; children?: React.ReactNode }) {
  const c = badge === "green" ? "#3ddc97" : badge === "orange" ? "#ffb547" : "#ff5d6c";
  return <span className="inline-flex items-center gap-2 rounded-full px-2 py-0.5 text-xs" style={{ background: `${c}22`, color: c, border: `1px solid ${c}66` }}><span className="h-2 w-2 rounded-full" style={{ background: c }} />{children}</span>;
}

/** Lecteur de pré-écoute (flux local via /api/audio), avec boutons de saut sur les cues. */
export function Player({ track, audioRef, time, onTime }: { track: Track; audioRef: RefObject<HTMLAudioElement | null>; time: number; onTime: (t: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <audio ref={audioRef} src={localAudioUrl(track.fileName, track.sizeBytes) ?? (HOSTED ? undefined : `/api/audio?path=${encodeURIComponent(track.filePath)}`)} onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)} controls className="h-9 w-full max-w-md" />
      <span className="muted text-xs">{fmtTime(time)} / {fmtTime(track.durationSec)}</span>
      {HOSTED && !localAudioUrl(track.fileName, track.sizeBytes) && <span className="chip chip-warn">pour écouter : « Relier ma musique » dans la Bibliothèque</span>}
      {track.cues.filter((c) => c.kind === "hot").sort((a, b) => a.slot - b.slot).map((c) => (
        <button key={c.id} className="btn !px-2 !py-0.5 text-xs" style={{ borderColor: c.color ? rgb(c.color) : undefined }}
          onClick={() => { if (audioRef.current) { audioRef.current.currentTime = c.startSec; void audioRef.current.play(); } }}>
          {String.fromCharCode(65 + c.slot)}
        </button>
      ))}
    </div>
  );
}

/** Courbe d'énergie : presets + édition par points déplaçables en mode personnalisé. */
export function EnergyCurveEditor({ curve, onChange }: { curve: EnergyCurve; onChange: (c: EnergyCurve) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const W = 300, H = 110;
  const pts = curve.kind === "custom" ? curve.points : Array.from({ length: 8 }, (_, i) => ({ t: i / 7, e: curveAt(curve, i / 7) }));
  const px = (t: number) => 10 + t * (W - 20), py = (e: number) => H - 10 - ((e - 1) / 9) * (H - 20);
  const startDrag = (i: number) => (ev: React.PointerEvent) => {
    ev.preventDefault();
    const base = curve.kind === "custom" ? curve.points : pts;
    const move = (m: PointerEvent) => {
      const r = svg.current!.getBoundingClientRect();
      const t = Math.min(1, Math.max(0, ((m.clientX - r.left) / r.width * W - 10) / (W - 20)));
      const e = Math.min(10, Math.max(1, 1 + ((H - 10 - (m.clientY - r.top) / r.height * H) / (H - 20)) * 9));
      onChange({ kind: "custom", points: base.map((p, j) => (j === i ? { t: i === 0 ? 0 : i === base.length - 1 ? 1 : t, e } : p)) });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return (
    <div>
      <div className="mb-2 flex gap-1">
        {(["ramp", "wave", "plateau", "custom"] as const).map((k) => (
          <button key={k} className={`btn !px-2 !py-0.5 text-xs ${curve.kind === k ? "!border-[var(--accent)]" : ""}`}
            onClick={() => onChange(k === "custom" ? { kind: "custom", points: pts.map((p) => ({ ...p })) } : ({ kind: k } as EnergyCurve))}>
            {{ ramp: "Montée", wave: "Vague", plateau: "Plateau", custom: "Perso" }[k]}
          </button>
        ))}
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full rounded bg-[var(--bg)]" style={{ touchAction: "none" }}>
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2} points={pts.map((p) => `${px(p.t)},${py(p.e)}`).join(" ")} />
        {curve.kind === "custom" && pts.map((p, i) => <circle key={i} cx={px(p.t)} cy={py(p.e)} r={6} fill="var(--accent)" className="cursor-grab" onPointerDown={startDrag(i)} />)}
      </svg>
    </div>
  );
}
