import { inharmonicity } from "./tuning.ts";

/** Spitze im Spektrum, also ein möglicher Teilton. */
export interface Peak {
  frequency: number;
  /** Stärke nach dem Anschlag. */
  value: number;
  /** Zuwachs gegenüber dem Klang vor dem Anschlag in Dezibel. */
  rise: number;
  /** Stärke, soweit sie neu ist und nach einem Ton aussieht statt nach Rauschen. */
  strength: number;
  /** Gewicht des neuen Anteils: 1 für die stärkste Spitze, 0 ab 32 Dezibel darunter. */
  fresh: number;
  /** Gewicht ohne Rücksicht darauf, ob die Spitze neu ist. */
  heard: number;
}

export const MAX_PARTIAL = 16;
const WEIGHT_RANGE = 32; // Dezibel
const OLD_SOUND = 0.03; // So viel zählt eine Spitze noch, die schon vor dem Anschlag gleich laut war.
const FULL_RISE = 7; // Dezibel. Ab diesem Zuwachs gilt eine Spitze als ganz neu.
const NOISE_DEPTH = 3; // Dezibel. Flachere Spitzen sind Zufallszacken im Rauschen.
const TONE_DEPTH = 15; // Dezibel. Echte Teiltöne ragen mindestens so weit aus ihrer Umgebung.
const MAX_PEAKS = 60;

/** Sucht die Spitzen im Spektrum `after` und vergleicht sie mit dem Spektrum `before` vor dem Anschlag. */
export function findPeaks(after: Float64Array, before: Float64Array, noise: Float64Array, binWidth: number): Peak[] {
  const peaks: Peak[] = [];
  let strongest = 0;
  for (let k = 5; k < after.length - 5; k++) {
    const value = after[k];
    if (value <= after[k - 1] || value < after[k + 1] || value < 3 * noise[k]) continue;
    const valley = Math.max(
      Math.min(after[k - 2], after[k - 3], after[k - 4], after[k - 5]),
      Math.min(after[k + 2], after[k + 3], after[k + 4], after[k + 5]),
    );
    const depth = ratioDb(value, valley);
    if (depth < NOISE_DEPTH) continue;
    const old = Math.max(before[k - 2], before[k - 1], before[k], before[k + 1], before[k + 2], noise[k]);
    const rise = ratioDb(value, old);
    const isNew = OLD_SOUND + (1 - OLD_SOUND) * clamp((rise - 1) / (FULL_RISE - 1));
    const isTone = clamp((depth - NOISE_DEPTH) / (TONE_DEPTH - NOISE_DEPTH));
    const strength = value * isNew * isTone;
    strongest = Math.max(strongest, strength);
    peaks.push({ frequency: (k + summitShift(after, k)) * binWidth, value, rise, strength, fresh: 0, heard: 0 });
  }
  for (const peak of peaks) {
    peak.fresh = clamp(1 + ratioDb(peak.strength, strongest) / WEIGHT_RANGE);
    peak.heard = clamp(1 + ratioDb(peak.value, strongest) / WEIGHT_RANGE);
  }
  const relevant = peaks.filter((peak) => peak.fresh > 0 || peak.heard > 0);
  if (relevant.length <= MAX_PEAKS) return relevant;
  return relevant.sort((a, b) => b.fresh - a.fresh || b.heard - a.heard).slice(0, MAX_PEAKS);
}

/** Spitzen, die zur Obertonreihe einer Taste gehören, wenn ihr Grundton bei `base` Hertz liegt. */
export function peaksOfKey(peaks: Peak[], midi: number, base: number, binWidth: number): { peak: Peak; n: number }[] {
  const stiffness = inharmonicity(midi);
  return peaks.flatMap((peak) => {
    const n = partialNumber(peak.frequency, base, stiffness);
    if (n === 0 || peak.fresh === 0) return [];
    const expected = partialFrequency(n, base, stiffness);
    return Math.abs(peak.frequency - expected) <= Math.max(expected * 0.02, binWidth) ? [{ peak, n }] : [];
  });
}

export function partialFrequency(n: number, base: number, stiffness: number): number {
  return n * base * Math.sqrt(1 + stiffness * n * n);
}

/** Nummer des nächstgelegenen Teiltons oder 0, wenn die Frequenz außerhalb der Reihe liegt. */
export function partialNumber(frequency: number, base: number, stiffness: number): number {
  let n = Math.max(1, Math.round(frequency / base));
  if (n > MAX_PARTIAL * 1.5) return 0;
  while (n > 1 && partialFrequency(n, base, stiffness) > frequency + base / 2) n--;
  return n <= MAX_PARTIAL ? n : 0;
}

/** Lage des Gipfels zwischen zwei Messpunkten: Eine Parabel durch drei logarithmierte Werte trifft ihn genau. */
export function summitShift(magnitudes: Float64Array, k: number): number {
  const left = Math.log(magnitudes[k - 1] + 1e-12);
  const middle = Math.log(magnitudes[k] + 1e-12);
  const right = Math.log(magnitudes[k + 1] + 1e-12);
  const curve = left - 2 * middle + right;
  return curve < 0 ? (left - right) / (2 * curve) : 0;
}

export function ratioDb(a: number, b: number): number {
  return 20 * Math.log10((a + 1e-12) / (b + 1e-12));
}

export function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}
