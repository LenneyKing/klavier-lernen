import { frequencyOf } from "./notes.ts";

/** Gemessene Abweichung einer Taste von der üblichen Stimmung, in Cent (Hundertstel Halbton). */
export interface TuningPoint {
  midi: number;
  cents: number;
}

/**
 * Stimmung eines Klaviers. Zwischen den gemessenen Tasten wird gerade verbunden, außerhalb gilt der
 * nächste gemessene Wert.
 */
export class Tuning {
  readonly points: readonly TuningPoint[];

  constructor(points: readonly TuningPoint[] = []) {
    this.points = [...points].sort((a, b) => a.midi - b.midi);
  }

  centsAt(midi: number): number {
    const { points } = this;
    if (points.length === 0) return 0;
    if (midi <= points[0].midi) return points[0].cents;
    for (let i = 1; i < points.length; i++) {
      if (midi <= points[i].midi) {
        const share = (midi - points[i - 1].midi) / (points[i].midi - points[i - 1].midi);
        return points[i - 1].cents + share * (points[i].cents - points[i - 1].cents);
      }
    }
    return points[points.length - 1].cents;
  }

  /** So klingt diese Taste auf diesem Klavier, in Hertz. */
  frequencyOf(midi: number): number {
    return frequencyOf(midi + this.centsAt(midi) / 100);
  }
}

/**
 * Wie stark sich die Obertöne einer Klaviersaite nach oben verschieben: Teilton n liegt bei n · f · √(1 + B·n²).
 * Mittelwerte vieler Klaviere nach Rigaud, David und Daudet, 2013.
 */
export function inharmonicity(midi: number): number {
  return Math.exp(0.0926 * midi - 13.64) + Math.exp(-0.0847 * midi - 5.82);
}
