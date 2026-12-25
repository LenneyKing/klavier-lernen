import { NoteDetector, type DetectorSettings, type NoteEvent } from "../../src/detection/noteDetector.ts";
import { midiFromName, noteName } from "../../src/detection/notes.ts";
import type { SceneNote } from "./scene.ts";

interface ListenOptions extends DetectorSettings {
  sampleRate?: number;
  /** So viele Messpunkte kommen auf einmal an. */
  blockSize?: number;
}

/** Spielt dem Erkenner eine Aufnahme Stück für Stück vor, so wie es sonst das Mikrofon tut. */
export function listen(samples: Float32Array, options: ListenOptions = {}): NoteEvent[] {
  const { sampleRate = 48_000, blockSize = 512, ...settings } = options;
  const detector = new NoteDetector(sampleRate, settings);
  const events: NoteEvent[] = [];
  for (let i = 0; i < samples.length; i += blockSize) events.push(...detector.process(samples.subarray(i, i + blockSize)));
  return events;
}

export function names(events: readonly { midi: number }[]): string {
  return events.map((event) => noteName(event.midi)).join(" ");
}

interface MelodyOptions extends Partial<SceneNote> {
  /** Abstand der Anschläge in Sekunden. */
  every?: number;
  start?: number;
}

/** Macht aus „C4 D4 E4“ gleichmäßige Anschläge. */
export function melody(text: string, options: MelodyOptions = {}): SceneNote[] {
  const { every = 0.5, start = 0.8, ...note } = options;
  return text.split(" ").map((name, i) => ({ duration: every * 0.9, ...note, time: start + i * every, midi: midiFromName(name) }));
}

/** Alle Tasten zwischen zwei Tönen, einschließlich der schwarzen. */
export function chromatic(from: string, to: string): string {
  const [low, high] = [midiFromName(from), midiFromName(to)];
  return names(Array.from({ length: high - low + 1 }, (_, i) => ({ midi: low + i })));
}

/** Vergleicht, was gespielt und was erkannt wurde. Jeder Anschlag darf bis zu 70 ms neben der Erkennung liegen. */
export function score(notes: readonly SceneNote[], events: readonly NoteEvent[]) {
  const open = [...events];
  const result = { right: 0, wrong: 0, certainlyWrong: 0, missing: 0, extra: 0 };
  for (const note of notes) {
    const nearest = open.filter((event) => Math.abs(event.time - note.time) < 0.07).sort((a, b) => Math.abs(a.time - note.time) - Math.abs(b.time - note.time))[0];
    if (!nearest) {
      result.missing++;
      continue;
    }
    open.splice(open.indexOf(nearest), 1);
    if (nearest.midi === note.midi) result.right++;
    else {
      result.wrong++;
      if (nearest.certain) result.certainlyWrong++;
    }
  }
  result.extra = open.length;
  return result;
}
