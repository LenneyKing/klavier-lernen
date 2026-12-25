import type { SampleHistory } from "./history.ts";
import { HIGHEST_KEY, LOWEST_KEY, midiOf } from "./notes.ts";
import { findPeaks, MAX_PARTIAL, partialFrequency, partialNumber, type Peak, peaksOfKey, ratioDb, summitShift } from "./peaks.ts";
import { Repetition } from "./repetition.ts";
import { SpectrumAnalyzer } from "./spectrum.ts";
import { inharmonicity, type Tuning } from "./tuning.ts";

/** Was an einem Anschlag erkannt wurde. */
export interface Tone {
  midi: number;
  frequency: number;
  /** Übereinstimmung mit den Obertönen dieser Taste, 0 bis 1. */
  match: number;
  /** Vorsprung vor der zweitbesten Taste, 0 bis 1. */
  margin: number;
  /** Um so viele Dezibel sind die Teiltöne dieser Taste lauter geworden. */
  rise: number;
  /** So viele Dezibel ragt der stärkste Teilton aus dem Rauschen. */
  prominence: number;
  /** Änderung der Lautstärke innerhalb des Ausschnitts in Dezibel. */
  decay: number;
  /** Änderung der Tonhöhe innerhalb des Ausschnitts in Cent. */
  drift: number;
}

interface Candidate {
  midi: number;
  /** Frequenz des Grundtons, bei der die Obertonreihe am besten passt. */
  base: number;
  match: number;
  score: number;
}

const HIGHEST_FREQUENCY = 7000; // Hertz. Darüber kommt vor allem Rauschen.
const TOLERANCE = 2 ** (25 / 1200) - 1; // 25 Cent
const DETUNE_RANGE = 45; // Cent. So weit darf die Taste neben der bekannten Stimmung liegen.
const DETUNE_STEP = 15;
const HIDDEN = 0.4; // So viel zählt ein Teilton, den ein älterer, gleich hoher Ton verdeckt.
const FAINT_BELOW = 160; // Hertz. Tiefer hören Handymikrofone kaum, fehlende Teiltöne wiegen dort weniger.
const LOUDNESS_EXPONENT = 0.7; // Unter 1 zählen leise Teiltöne etwas mehr, als ihre Stärke allein ergäbe.
const REPETITION_SHARE = 0.7; // Einfluss der Wiederholung gegenüber dem Vergleich der Obertöne

/** Wie wichtig es ist, dass ein Teilton vorhanden ist: der Grundton am meisten, dann abnehmend. */
const IMPORTANCE = Float64Array.from({ length: MAX_PARTIAL + 1 }, (_, n) => (n === 0 ? 0 : n ** -1.2));

/**
 * Bestimmt, welche Taste angeschlagen wurde.
 *
 * Zwei Verfahren arbeiten zusammen. Das eine misst wie MPM, in welchem Abstand sich die Schwingung wiederholt. Das
 * andere prüft für jede Taste, wie gut ihre Obertöne zu dem passen, was seit dem Anschlag neu klingt. Das verhindert
 * Oktavfehler: Bei einer Oktave zu tief fehlt jeder zweite Teilton, bei einer Oktave zu hoch bleibt jeder zweite übrig.
 */
export class ToneAnalyzer {
  /** Länge des untersuchten Ausschnitts in Messpunkten. */
  readonly windowSize: number;

  private readonly spectrum: SpectrumAnalyzer;
  private readonly halves: SpectrumAnalyzer;
  private readonly repetition: Repetition;
  private readonly after: Float64Array;
  private readonly before: Float64Array;
  private readonly early: Float64Array;
  private readonly late: Float64Array;
  private readonly noise: Float64Array;
  private readonly found = new Float64Array(MAX_PARTIAL + 1);

  constructor(windowSize: number, sampleRate: number) {
    this.windowSize = windowSize;
    this.spectrum = new SpectrumAnalyzer(windowSize, sampleRate, 2);
    this.halves = new SpectrumAnalyzer(windowSize / 2, sampleRate, 4);
    this.repetition = new Repetition(windowSize, sampleRate);
    const bins = Math.min(this.spectrum.bins, Math.ceil(HIGHEST_FREQUENCY / this.spectrum.binWidth) + 6);
    this.after = new Float64Array(bins);
    this.before = new Float64Array(bins);
    this.early = new Float64Array(bins);
    this.late = new Float64Array(bins);
    this.noise = new Float64Array(bins);
  }

  /**
   * Vergleicht den Klang ab Messpunkt `start` mit dem Klang, der bei `end` aufhörte.
   *
   * `noise` ist das Grundrauschen, `noiseBinWidth` der Abstand seiner Werte in Hertz.
   */
  analyze(history: SampleHistory, end: number, start: number, noise: Float64Array, noiseBinWidth: number, tuning: Tuning): Tone | null {
    const { spectrum, after, before, windowSize } = this;
    history.read(end - windowSize, spectrum.samples);
    spectrum.magnitudes(before);
    history.read(start, spectrum.samples);
    spectrum.magnitudes(after);
    this.stretchNoise(noise, noiseBinWidth);

    const peaks = findPeaks(after, before, this.noise, spectrum.binWidth);
    this.repetition.measure(after, before);

    const candidates: Candidate[] = [];
    for (let midi = LOWEST_KEY; midi <= HIGHEST_KEY; midi++) {
      const { match, base } = this.fit(peaks, midi, tuning);
      if (match === 0) continue;
      candidates.push({ midi, base, match, score: match * (1 - REPETITION_SHARE + REPETITION_SHARE * this.repetition.at(base)) });
    }
    if (candidates.length === 0) return null;
    const best = candidates.reduce((a, b) => (b.score > a.score ? b : a));
    // Bei einem verstimmten Klavier passt derselbe Klang auch zur Nachbartaste. Das ist kein Gegenkandidat.
    const others = candidates.filter((other) => Math.abs(midiOf(other.base) - midiOf(best.base)) > 0.7);
    const second = Math.max(0, ...others.map((other) => other.score));

    const own = peaksOfKey(peaks, best.midi, best.base, spectrum.binWidth);
    const frequency = weightedMean(own, ({ peak, n }) => peak.fresh / n, ({ peak, n }) => peak.frequency / partialFrequency(n, 1, inharmonicity(best.midi)));
    return {
      midi: nearestKey(frequency, best.midi, tuning),
      frequency,
      match: best.match,
      margin: 1 - second / best.score,
      rise: weightedMean(own, ({ peak }) => peak.fresh, ({ peak }) => peak.rise),
      prominence: Math.max(0, ...own.map(({ peak }) => ratioDb(peak.value, this.noise[Math.round(peak.frequency / spectrum.binWidth)]))),
      ...this.steadiness(own.map(({ peak }) => peak)),
    };
  }

  /** Rechnet das Grundrauschen auf die feinere Einteilung dieses Spektrums um. */
  private stretchNoise(noise: Float64Array, noiseBinWidth: number): void {
    for (let k = 0; k < this.noise.length; k++) {
      const at = (k * this.spectrum.binWidth) / noiseBinWidth;
      const low = Math.min(noise.length - 2, Math.floor(at));
      // Ein doppelt so langer Ausschnitt halbiert die Leistung des Rauschens je Wert, daher durch √2.
      this.noise[k] = (noise[low] + (noise[low + 1] - noise[low]) * (at - low)) * Math.SQRT1_2;
    }
  }

  /** Wie gut die Obertonreihe einer Taste zu den Spitzen passt: erklärter Anteil mal Vollständigkeit der Reihe. */
  private fit(peaks: Peak[], midi: number, tuning: Tuning): { match: number; base: number } {
    const { found } = this;
    const { binWidth } = this.spectrum;
    const nominal = tuning.frequencyOf(midi);
    const stiffness = inharmonicity(midi);
    let all = 0;
    for (const peak of peaks) all += peak.strength ** LOUDNESS_EXPONENT;

    let best = { match: 0, base: nominal };
    for (let detune = -DETUNE_RANGE; detune <= DETUNE_RANGE; detune += DETUNE_STEP) {
      const base = nominal * 2 ** (detune / 1200);
      found.fill(0);
      let explained = 0;
      for (const peak of peaks) {
        const n = partialNumber(peak.frequency, base, stiffness);
        if (n === 0) continue;
        const expected = partialFrequency(n, base, stiffness);
        if (Math.abs(peak.frequency - expected) > Math.max(expected * TOLERANCE, 0.8 * binWidth)) continue;
        explained += peak.strength ** LOUDNESS_EXPONENT;
        found[n] = Math.max(found[n], peak.fresh, HIDDEN * peak.heard);
      }
      let present = 0;
      let possible = 0;
      const count = Math.max(1, Math.min(8, Math.floor(5000 / base)));
      for (let n = 1; n <= count; n++) {
        const importance = IMPORTANCE[n] * (n * base < FAINT_BELOW ? 0.3 : 1);
        possible += importance;
        present += importance * Math.min(1, 1.5 * found[n]);
      }
      const match = all > 0 ? (explained / all) * (present / possible) : 0;
      if (match > best.match) best = { match, base };
    }
    return best;
  }

  /** Vergleicht die erste mit der zweiten Hälfte des Ausschnitts. Ein Klavierton klingt gleichmäßig weiter. */
  private steadiness(own: Peak[]): { decay: number; drift: number } {
    const { halves, spectrum, windowSize, early, late } = this;
    const length = halves.windowSize;
    for (let i = 0; i < length; i++) halves.samples[i] = spectrum.samples[i];
    halves.magnitudes(early);
    for (let i = 0; i < length; i++) halves.samples[i] = spectrum.samples[windowSize - length + i];
    halves.magnitudes(late);

    const changes = own.flatMap((peak) => {
      const a = strongestNear(early, peak.frequency / halves.binWidth);
      const b = strongestNear(late, peak.frequency / halves.binWidth);
      if (!a || !b) return [];
      return [{ weight: peak.strength, decay: ratioDb(b.value, a.value), drift: 1200 * Math.log2(b.position / a.position) }];
    });
    if (changes.length === 0) return { decay: -99, drift: 0 };
    return {
      decay: weightedMean(changes, (c) => c.weight, (c) => c.decay),
      drift: weightedMean(changes, (c) => c.weight, (c) => c.drift),
    };
  }
}

/** Die Taste, die einer Frequenz bei dieser Stimmung am nächsten liegt. */
function nearestKey(frequency: number, guess: number, tuning: Tuning): number {
  const distance = (midi: number) => Math.abs(midiOf(frequency) - midiOf(tuning.frequencyOf(midi)));
  return [guess, guess - 1, guess + 1].reduce((a, b) => (distance(b) < distance(a) ? b : a));
}

/** Höchste Spitze im Spektrum bis drei Werte neben einer Stelle. */
function strongestNear(magnitudes: Float64Array, center: number): { position: number; value: number } | null {
  let best = 0;
  for (let k = Math.max(1, Math.floor(center - 3)); k <= Math.min(magnitudes.length - 2, center + 3); k++) {
    const isPeak = magnitudes[k] >= magnitudes[k - 1] && magnitudes[k] >= magnitudes[k + 1];
    if (isPeak && magnitudes[k] > magnitudes[best]) best = k;
  }
  return best > 0 ? { position: best + summitShift(magnitudes, best), value: magnitudes[best] } : null;
}

function weightedMean<T>(items: T[], weight: (item: T) => number, value: (item: T) => number): number {
  let sum = 0;
  let total = 0;
  for (const item of items) {
    sum += weight(item) * value(item);
    total += weight(item);
  }
  return total > 0 ? sum / total : 0;
}
