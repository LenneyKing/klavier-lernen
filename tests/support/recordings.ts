import { readdir, readFile } from "node:fs/promises";
import { MPEGDecoder } from "mpg123-decoder";
import type { SceneNote } from "./scene.ts";

// Aufnahmen des „Salamander Grand Piano“ von Alexander Holm, CC BY 3.0. Zu jeder dritten Taste gibt es eine.
const FOLDER = new URL("../../node_modules/@audio-samples/piano-mp3-velocity8/audio/", import.meta.url);
const STEPS: Record<string, number> = { C: 0, "D#": 3, "F#": 6, A: 9 };

interface Recording {
  midi: number;
  samples: Float32Array;
  sampleRate: number;
}

/** Liest die Aufnahmen und liefert eine Tonquelle für Testszenen. Tasten dazwischen werden leicht umgestimmt. */
export async function loadGrandPiano(): Promise<(note: SceneNote, seconds: number, sampleRate: number) => Float32Array> {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const recordings: Recording[] = [];
  for (const file of await readdir(FOLDER)) {
    const [, step, octave] = /^([A-G]#?)(\d)v8\.mp3$/.exec(file) ?? [];
    const { channelData, sampleRate } = decoder.decode(await readFile(new URL(encodeURIComponent(file), FOLDER)));
    await decoder.reset();
    const [left, right = left] = channelData;
    const mono = left.map((value, i) => (value + right[i]) / 2);
    recordings.push({ midi: 12 * (Number(octave) + 1) + STEPS[step], samples: mono.subarray(attackOf(mono, sampleRate)), sampleRate });
  }
  decoder.free();

  return (note, seconds, sampleRate) => {
    const { samples, midi, sampleRate: recorded } = recordings.reduce((a, b) => (Math.abs(b.midi - note.midi) < Math.abs(a.midi - note.midi) ? b : a));
    const speed = (2 ** ((note.midi - midi + (note.cents ?? 0) / 100) / 12) * recorded) / sampleRate;
    const gain = 10 ** (((note.velocity ?? 0.6) - 0.6) * 1.3);
    return Float32Array.from({ length: Math.round(seconds * sampleRate) }, (_, i) => {
      const at = Math.floor(i * speed);
      const share = i * speed - at;
      return gain * ((samples[at] ?? 0) * (1 - share) + (samples[at + 1] ?? 0) * share);
    });
  };
}

/** Beginn des Tons in der Aufnahme: kurz bevor ein Zehntel der größten Auslenkung erreicht ist. */
function attackOf(samples: Float32Array, sampleRate: number): number {
  const opening = samples.subarray(0, sampleRate / 2);
  const loudest = opening.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
  return Math.max(0, opening.findIndex((value) => Math.abs(value) > 0.1 * loudest) - Math.round(0.003 * sampleRate));
}
