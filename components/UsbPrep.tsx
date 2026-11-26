"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { DjSet, Track } from "@/lib/models";
import { resolveRoot } from "@/lib/export";
import { USB_CAPACITIES_GB, pretrip, usbPlan } from "@/lib/usb";

const go = (b: number) => `${(b / 1e9).toFixed(1).replace(".", ",")} Go`;
const CHIP = { ok: "chip chip-ok", warn: "chip chip-warn", bad: "chip chip-bad" } as const;
const LABEL = { ok: "OK", warn: "Attention", bad: "À corriger" } as const;

/** Panneau « Préparer ma clé USB » : place, morceaux qui ne tiennent pas, contrôles avant de partir. N'écrit rien sur la clé. */
export function UsbPrep({ tracks, sets, setId, onSetId, musicRoot, reduced, onKeep }: {
  tracks: Track[]; sets: DjSet[]; setId: string; onSetId: (id: string) => void; musicRoot?: string;
  /** Vrai si la sélection d'export a déjà été réduite à ce qui tient. */
  reduced: boolean;
  /** Réduit la sélection d'export à ces identifiants (null = tout remettre). */
  onKeep: (ids: Set<string> | null) => void;
}) {
  const [cap, setCap] = useState("64");
  const [fs, setFs] = useState<"FAT32" | "exFAT">("FAT32");
  const set = sets.find((s) => s.id === setId);
  const resolved = useMemo(() => resolveRoot(tracks, musicRoot).tracks, [tracks, musicRoot]);
  const capNum = Number(cap.replace(",", "."));
  const plan = useMemo(() => usbPlan(resolved, capNum, { fileSystem: fs }), [resolved, capNum, fs]);
  const checks = useMemo(() => pretrip(resolved, set), [resolved, set]);
  const pct = Math.min(plan.percentUsed, 100);
  const tone = plan.percentUsed > 100 ? "bad" : plan.percentUsed > 90 ? "warn" : "ok";
  const color = { ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)" }[tone];

  return (
    <div className="panel space-y-2 p-4 text-sm">
      <h2 className="panel-title">Préparer ma clé USB</h2>
      <p className="muted">MyKey ne touche jamais à ta clé : il vérifie ici que tout tiendra, avant que tu la prépares avec Rekordbox.</p>
      <label className="block">Quoi mettre sur la clé ?
        <select className="input w-full" value={setId} onChange={(e) => onSetId(e.target.value)}>
          <option value="">Toute la bibliothèque</option>{sets.map((s) => <option key={s.id} value={s.id}>Set : {s.name}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label>Taille de la clé
          <select className="input ml-2" value={USB_CAPACITIES_GB.includes(capNum) ? String(capNum) : ""} onChange={(e) => e.target.value && setCap(e.target.value)}>
            <option value="">Autre…</option>{USB_CAPACITIES_GB.map((c) => <option key={c} value={c}>{c} Go</option>)}
          </select>
        </label>
        <input className="input w-20" inputMode="decimal" aria-label="Taille de la clé en Go" value={cap} onChange={(e) => setCap(e.target.value)} /> Go
        <label>Format de la clé
          <select className="input ml-2" value={fs} onChange={(e) => setFs(e.target.value as "FAT32" | "exFAT")}>
            <option value="FAT32">FAT32</option><option value="exFAT">exFAT</option>
          </select>
        </label>
      </div>

      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Remplissage de la clé" className="h-3 w-full overflow-hidden rounded border border-[var(--line)]">
        <div style={{ width: `${pct}%`, background: color }} className="h-full" />
      </div>
      <div style={{ color }}>
        {go(plan.totalBytes)} sur {go(plan.usableBytes)} utilisables ({Math.round(plan.percentUsed)} %) · {plan.fitsCount} morceau(x) sur {resolved.length} tiennent
      </div>
      <p className="muted text-xs">On garde 8 % de marge : la clé formatée offre un peu moins que son étiquette, et Rekordbox y ajoute sa base.</p>
      {plan.warnings.map((w, i) => <p key={i} className="text-[var(--warn)]">{w}</p>)}

      {plan.overflow.length > 0 && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-[var(--bad)]">{plan.overflow.length} morceau(x) ne tiennent pas</b>
            <button className="btn" onClick={() => onKeep(new Set(resolved.slice(0, plan.fitsCount).map((t) => t.id)))}>Garder seulement ce qui tient</button>
          </div>
          <ul className="muted max-h-32 overflow-auto text-xs">{plan.overflow.slice(0, 200).map((t) => <li key={t.id}>{t.artist ? `${t.artist} - ` : ""}{t.title} ({go(t.sizeBytes)})</li>)}</ul>
        </div>
      )}
      {reduced && <div className="flex items-center gap-2"><span className="chip chip-warn">Export réduit à ce qui tient</span><button className="btn" onClick={() => onKeep(null)}>Tout remettre</button></div>}

      <h3 className="pt-2 font-semibold">Avant de partir</h3>
      <ul className="space-y-1">{checks.map((c, i) => (
        <li key={i} className="flex items-start gap-2"><span className={CHIP[c.level]}>{LABEL[c.level]}</span><span className={c.level === "ok" ? "muted" : ""}>{c.text}</span></li>
      ))}</ul>

      <h3 className="pt-2 font-semibold">Ensuite, dans Rekordbox</h3>
      <ol className="list-decimal space-y-0.5 pl-5">
        <li>Importe le fichier rekordbox.xml (Préférences &gt; Avancé &gt; Base de données).</li>
        <li>Branche ta clé : elle apparaît dans « Appareils ».</li>
        <li>Glisse tes playlists sur la clé, puis attends la fin de la copie.</li>
        <li>Éjecte la clé depuis Rekordbox avant de la débrancher.</li>
      </ol>
      <Link href="/guide" className="underline">Voir le guide pas à pas</Link>
    </div>
  );
}
