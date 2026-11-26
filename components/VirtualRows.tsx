"use client";
import { useCallback, useEffect, useState } from "react";
import { windowRange, type WindowRange } from "@/lib/client/virtual";

/**
 * Fenêtrage d'une longue liste : l'élément retourné par `ref` doit être le conteneur qui défile (hauteur bornée).
 * Les lignes rendues portent `data-vrow` : la hauteur réelle est mesurée une fois sur la première.
 */
export function useVirtualWindow(count: number, rowHeight: number, overscan = 8): { ref: (el: HTMLElement | null) => void } & WindowRange {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [scroll, setScroll] = useState({ top: 0, view: 600 });
  const [h, setH] = useState(rowHeight);
  const ref = useCallback((e: HTMLElement | null) => setEl(e), []);

  useEffect(() => {
    if (!el) return;
    let raf = 0;
    const read = () => { raf = 0; setScroll((s) => (s.top === el.scrollTop && s.view === el.clientHeight ? s : { top: el.scrollTop, view: el.clientHeight })); };
    const ask = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    el.addEventListener("scroll", ask, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(ask) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", ask); ro?.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [el]);

  useEffect(() => { // mesure unique de la hauteur réelle d'une ligne
    const r = el?.querySelector<HTMLElement>("[data-vrow]");
    const m = r?.getBoundingClientRect().height;
    if (m && Math.abs(m - h) > 0.5) setH(m);
  });

  return { ref, ...windowRange(count, h, scroll.top, scroll.view, overscan) };
}
