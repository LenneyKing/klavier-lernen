import type { NoiseProfile } from "./detection/noiseFloor.ts";
import type { NoteEvent } from "./detection/noteDetector.ts";
import { midiFromName, midiOf } from "./detection/notes.ts";
import type { TuningPoint } from "./detection/tuning.ts";

/** Was die App über Raum und Klavier weiß. Wird auf dem Gerät gespeichert. */
export interface Calibration {
  noise: NoiseProfile;
  tuning: TuningPoint[];
  /** Zeitpunkt der Messung im ISO-Format. */
  date: string;
}

/** Tasten, die zum Stimmen gespielt werden. Sie decken den Bereich der Lektionen ab. */
export const TUNING_KEYS = ["C4", "G4", "C5", "G3", "C3"].map(midiFromName);

const QUIET_SECONDS = 3;
const PATIENCE_SECONDS = 12;
const MAX_FLUCTUATION = 10; // Dezibel

/** Misst, wie laut der Raum ist, wenn niemand spielt. */
export class RoomMeter {
  private readonly blocksPerSecond: number;
  private readonly levels: number[] = [];
  private blocks = 0;

  constructor(blocksPerSecond: number) {
    this.blocksPerSecond = blocksPerSecond;
  }

  /** Fortschritt von 0 bis 1. Ein Geräusch wirft ihn zurück. */
  get progress(): number {
    return Math.min(1, this.levels.length / (QUIET_SECONDS * this.blocksPerSecond));
  }

  /** Nimmt einen Pegel auf. Liefert das Ergebnis nach drei ruhigen Sekunden, in unruhigen Räumen nach zwölf. */
  add(level: number): (NoiseProfile & { restless: boolean }) | null {
    this.blocks++;
    this.levels.push(level);
    const restless = this.blocks >= PATIENCE_SECONDS * this.blocksPerSecond;
    const typical = median(this.levels);
    if (!restless && level > typical + MAX_FLUCTUATION) this.levels.length = 0;
    if (!restless && this.progress < 1) return null;
    return { level: typical, restless };
  }
}

export type Reading = "accepted" | "unclear" | "otherKey";

const MAX_OFFSET = 70; // Cent. Liegt der Ton weiter daneben, war es eine andere Taste.
const MAX_SPREAD = 25; // Cent. So weit darf eine Taste vom Mittelwert der anderen abweichen, sonst wird nachgefragt.

/** Misst die Stimmung: Der Reihe nach werden einige Tasten gespielt und mit der üblichen Tonhöhe verglichen. */
export class TuningMeter {
  readonly points: TuningPoint[] = [];
  private readonly queue = [...TUNING_KEYS];
  private checked = false;

  /** Die Taste, die als Nächstes gespielt werden soll, oder null, wenn alle gemessen sind. */
  get next(): number | null {
    return this.queue[0] ?? null;
  }

  add(note: NoteEvent): Reading {
    const key = this.queue[0];
    if (key === undefined) return "accepted";
    const cents = 100 * (midiOf(note.frequency) - key);
    if (Math.abs(cents) > MAX_OFFSET) return "otherKey";
    if (!note.certain) return "unclear";
    this.queue.shift();
    this.points.push({ midi: key, cents: Math.round(cents) });
    if (this.queue.length === 0) this.repeatOutliers();
    return "accepted";
  }

  /** Liegt eine Taste weit neben den anderen, war es vermutlich ein Messfehler. Sie wird einmal wiederholt. */
  private repeatOutliers(): void {
    if (this.checked) return;
    this.checked = true;
    const typical = median(this.points.map((point) => point.cents));
    for (const point of this.points.filter(({ cents }) => Math.abs(cents - typical) > MAX_SPREAD)) {
      this.points.splice(this.points.indexOf(point), 1);
      this.queue.push(point.midi);
    }
  }
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
