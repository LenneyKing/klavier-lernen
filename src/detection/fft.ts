/**
 * Schnelle Fourier-Transformation für reelle Signale. Die Länge muss eine Zweierpotenz sein.
 *
 * Das reelle Signal wird als halb so langes komplexes Signal gerechnet, das spart die Hälfte der Zeit.
 */
export class RealFFT {
  readonly size: number;
  /** Anzahl der Frequenzwerte von 0 Hz bis zur halben Abtastrate, beide eingeschlossen. */
  readonly bins: number;

  private readonly half: number;
  private readonly order: Uint32Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly workRe: Float64Array;
  private readonly workIm: Float64Array;

  constructor(size: number) {
    if (size < 4 || (size & (size - 1)) !== 0) {
      throw new Error(`Die Länge der Transformation muss eine Zweierpotenz ab 4 sein, nicht ${size}.`);
    }
    this.size = size;
    this.half = size / 2;
    this.bins = this.half + 1;
    this.cos = new Float64Array(this.half);
    this.sin = new Float64Array(this.half);
    for (let i = 0; i < this.half; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size);
      this.sin[i] = Math.sin((2 * Math.PI * i) / size);
    }
    const bits = Math.log2(this.half);
    this.order = new Uint32Array(this.half);
    for (let i = 0; i < this.half; i++) {
      let reversed = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) reversed |= 1 << (bits - 1 - b);
      this.order[i] = reversed;
    }
    this.workRe = new Float64Array(this.half);
    this.workIm = new Float64Array(this.half);
  }

  /** Berechnet das Spektrum. `re` und `im` brauchen Platz für `bins` Werte. */
  forward(input: ArrayLike<number>, re: Float64Array, im: Float64Array): void {
    const { half, order, cos, sin, workRe, workIm } = this;
    for (let i = 0; i < half; i++) {
      const j = order[i];
      workRe[i] = input[2 * j];
      workIm[i] = input[2 * j + 1];
    }
    this.butterflies();
    for (let k = 0; k <= half; k++) {
      const a = k === half ? 0 : k;
      const b = k === 0 ? 0 : half - k;
      const evenRe = (workRe[a] + workRe[b]) / 2;
      const evenIm = (workIm[a] - workIm[b]) / 2;
      const oddRe = (workIm[a] + workIm[b]) / 2;
      const oddIm = (workRe[b] - workRe[a]) / 2;
      const c = k === half ? -1 : cos[k];
      const s = k === half ? 0 : sin[k];
      re[k] = evenRe + oddRe * c + oddIm * s;
      im[k] = evenIm + oddIm * c - oddRe * s;
    }
  }

  /** Transformiert `workRe` und `workIm` an Ort und Stelle, die Eingabe liegt schon in umgekehrter Bitfolge. */
  private butterflies(): void {
    const { half, cos, sin, workRe: re, workIm: im } = this;
    for (let length = 2; length <= half; length *= 2) {
      const span = length / 2;
      const step = this.size / length;
      for (let start = 0; start < half; start += length) {
        for (let k = 0, t = 0; k < span; k++, t += step) {
          const a = start + k;
          const b = a + span;
          const tr = re[b] * cos[t] + im[b] * sin[t];
          const ti = im[b] * cos[t] - re[b] * sin[t];
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}

/** Hann-Fenster: blendet den Ausschnitt an beiden Rändern aus, damit das Spektrum nicht verschmiert. */
export function hannWindow(size: number): Float64Array {
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  return window;
}
