import { RealFFT } from "./fft.ts";

/**
 * Misst, in welchem Abstand sich der neu hinzugekommene Klang wiederholt.
 *
 * Das ist die Idee von MPM, nur auf den neuen Klang beschränkt: Statt des Signals selbst dient der Zuwachs im
 * Spektrum als Grundlage. So stört ein älterer Ton nicht, der noch nachklingt.
 */
export class Repetition {
  private readonly sampleRate: number;
  private readonly maxLag: number;
  private readonly fft: RealFFT;
  private readonly growth: Float64Array;
  private readonly similarity: Float64Array;
  private readonly unused: Float64Array;
  private readonly taper: Float64Array;

  constructor(windowSize: number, sampleRate: number) {
    this.sampleRate = sampleRate;
    this.maxLag = windowSize / 2;
    this.fft = new RealFFT(windowSize * 2);
    this.growth = new Float64Array(windowSize * 2);
    this.similarity = new Float64Array(this.fft.bins);
    this.unused = new Float64Array(this.fft.bins);
    // Das Hann-Fenster blendet den Ausschnitt an den Rändern aus. Sein eigener Verlauf wird später herausgerechnet.
    this.taper = Float64Array.from({ length: this.maxLag + 1 }, (_, lag) => {
      const x = lag / windowSize;
      return (1 - x) * (2 / 3 + Math.cos(2 * Math.PI * x) / 3) + Math.sin(2 * Math.PI * x) / (2 * Math.PI);
    });
  }

  /** Nimmt die Spektren nach und vor dem Anschlag auf. */
  measure(after: Float64Array, before: Float64Array): void {
    const { growth, fft } = this;
    growth.fill(0);
    for (let k = 2; k < after.length - 1; k++) {
      const old = Math.max(before[k - 1], before[k], before[k + 1]);
      const value = Math.sqrt(Math.max(0, after[k] ** 2 - old ** 2));
      growth[k] = value;
      growth[fft.size - k] = value;
    }
    fft.forward(growth, this.similarity, this.unused);
  }

  /** Wie gut sich der neue Klang mit dieser Frequenz wiederholt, 0 bis 1, mit 3 % Spielraum. */
  at(frequency: number): number {
    const { similarity, taper, sampleRate, maxLag } = this;
    if (similarity[0] <= 0) return 0;
    const from = Math.max(1, Math.floor(sampleRate / frequency / 1.03));
    const to = Math.min(maxLag, Math.ceil((sampleRate / frequency) * 1.03));
    let best = 0;
    for (let lag = from; lag <= to; lag++) best = Math.max(best, similarity[lag] / taper[lag]);
    return Math.min(1, best / similarity[0]);
  }
}
