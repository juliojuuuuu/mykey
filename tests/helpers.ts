import type { Analysis, CamelotKey, Section, Track } from "../lib/models";

export function mkTrack(id: string, bpm: number, key: CamelotKey, energy: number, over: Partial<Track> = {}, sections?: Section[]): Track {
  const analysis: Analysis = {
    fingerprint: id, analyzerVersion: "t", bpm, bpmConfidence: 0.9, bpmAlternatives: [], key, keyName: key, keyConfidence: 0.9,
    energy, lufs: -9, waveform: [],
    beatgrid: { segments: [{ startSec: 0.05, bpm, beatInBar: 1 }], downbeats: [0.05], manual: false },
    sections: sections ?? [
      { type: "intro", startSec: 0.05, endSec: 30, bars: 8 },
      { type: "drop", startSec: 30, endSec: 120, bars: 32 },
      { type: "outro", startSec: 120, endSec: 150, bars: 8 },
    ],
    needsReview: false,
  };
  return {
    id, fingerprint: id, filePath: `D:\\Music\\${id} & Co.mp3`, fileName: `${id}.mp3`, format: "mp3", sampleRate: 44100,
    durationSec: 150, sizeBytes: 5_000_000, title: `Titre ${id}`, artist: "Artiste <A>", genre: "House", rating: 3,
    analysis, cues: [], manualFields: [], ...over,
  };
}
