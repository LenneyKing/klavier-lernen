import { RealFFT, hannWindow } from "./fft.ts";

/** Berechnet, wie stark jede Frequenz in einem Ausschnitt vorkommt. */
export class SpectrumAnalyzer {
  readonly windowSize: number;
  /** Abstand zweier Werte im Spektrum in Hertz. */
  readonly binWidth: number;
  readonly bins: number;
  /** Zuletzt gelesener Ausschnitt, unverändert. */
  readonly samples: Float64Array;

  private readonly fft: RealFFT;
  private readonly window: Float64Array;
  private readonly windowed: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly scale: number;

  /** `padding` verlängert den Ausschnitt mit Nullen. Das macht Spitzen im Spektrum genauer ablesbar. */
  constructor(windowSize: number, sampleRate: number, padding = 1) {
    this.windowSize = windowSize;
    this.fft = new RealFFT(windowSize * padding);
    this.binWidth = sampleRate / this.fft.size;
    this.bins = this.fft.bins;
    this.samples = new Float64Array(windowSize);
    this.window = hannWindow(windowSize);
    this.windowed = new Float64Array(this.fft.size);
    this.re = new Float64Array(this.bins);
    this.im = new Float64Array(this.bins);
    let sum = 0;
    for (const value of this.window) sum += value;
    this.scale = 2 / sum; // Damit eine Sinusschwingung mit Amplitude 1 im Spektrum die Höhe 1 hat.
  }

  /** Rechnet den Ausschnitt in `samples` um und schreibt die Stärken nach `target`. */
  magnitudes(target: Float64Array): void {
    const { samples, window, windowed, re, im, scale } = this;
    for (let i = 0; i < samples.length; i++) windowed[i] = samples[i] * window[i];
    this.fft.forward(windowed, re, im);
    for (let k = 0; k < target.length; k++) target[k] = scale * Math.sqrt(re[k] * re[k] + im[k] * im[k]);
  }
}
