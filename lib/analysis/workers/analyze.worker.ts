/// <reference lib="webworker" />
/**
 * Web Worker d'analyse : charge essentia.js (WASM) depuis /essentia/ puis exécute analyzeSamples.
 * Les fichiers audio ne quittent jamais la machine.
 */
import { analyzeSamples } from "../core";

/* eslint-disable @typescript-eslint/no-explicit-any */
const g = self as any;
let essentiaReady: Promise<any> | null = null;

function loadEssentia(): Promise<any> {
  if (!essentiaReady) {
    essentiaReady = (async () => {
      // Le build « web » d'essentia.js force ENVIRONMENT_IS_WORKER=false : il lit document.currentScript
      // pour trouver son .wasm. On fournit un faux document minimal dans le worker.
      g.document = { currentScript: { src: `${g.location.origin}/essentia/essentia-wasm.web.js` }, title: "" };
      g.window = g;
      g.importScripts("/essentia/essentia-wasm.web.js", "/essentia/essentia.js-core.js");
      const wasm = await g.EssentiaWASM();
      return new g.Essentia(wasm);
    })();
  }
  return essentiaReady;
}

export interface WorkerRequest { id: number; channels: Float32Array[]; sampleRate: number; fingerprint: string }

g.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { id, channels, sampleRate, fingerprint } = e.data;
  try {
    const essentia = await loadEssentia();
    const analysis = analyzeSamples(essentia, { channels, sampleRate, fingerprint });
    g.postMessage({ id, analysis });
  } catch (err) {
    g.postMessage({ id, error: String(err) });
  }
};
