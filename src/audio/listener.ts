import type { Calibration } from "../calibration.ts";
import { NoteDetector, type NoteEvent } from "../detection/noteDetector.ts";
import type { Tone } from "../detection/tone.ts";
import { Tuning } from "../detection/tuning.ts";
import { Microphone } from "./microphone.ts";

export interface ListenerEvents {
  note?: (note: NoteEvent) => void;
  /** Ein Anschlag, der sich nicht als Ton herausgestellt hat. */
  rejected?: (seconds: number, tone: Tone | null) => void;
  /** Kommt etwa hundertmal pro Sekunde, Pegel in Dezibel. */
  level?: (level: number) => void;
}

/** Verbindet Mikrofon und Tonerkennung. Immer nur ein Bildschirm hört zu. */
export class Listener {
  readonly microphone: Microphone;
  /** Anteil der Rechenzeit, den die Tonerkennung braucht. 1 hieße: Das Gerät kommt nicht mehr hinterher. */
  load = 0;
  events: ListenerEvents = {};

  private detector: NoteDetector;

  private constructor(microphone: Microphone) {
    this.microphone = microphone;
    this.detector = this.createDetector(null);
  }

  static async open(onRunning: (running: boolean) => void): Promise<Listener> {
    let listener: Listener | null = null;
    const microphone = await Microphone.open({ onSamples: (samples) => listener?.hear(samples), onRunning });
    listener = new Listener(microphone);
    return listener;
  }

  /** Übernimmt eine Kalibrierung. null setzt alles auf Anfang. */
  calibrate(calibration: Calibration | null): void {
    this.detector = this.createDetector(calibration);
  }

  get noiseLevel(): number {
    return this.detector.noiseLevel;
  }

  private createDetector(calibration: Calibration | null): NoteDetector {
    const detector = new NoteDetector(this.microphone.sampleRate, {
      tuning: new Tuning(calibration?.tuning),
      noise: calibration?.noise ?? null,
    });
    detector.onReject = (onset, tone) => this.events.rejected?.(onset / detector.sampleRate, tone);
    return detector;
  }

  private hear(samples: Float32Array): void {
    const start = performance.now();
    const notes = this.detector.process(samples);
    const share = ((performance.now() - start) * this.microphone.sampleRate) / 1000 / samples.length;
    this.load += 0.01 * (share - this.load);
    for (const note of notes) this.events.note?.(note);
    this.events.level?.(this.detector.level);
  }
}
