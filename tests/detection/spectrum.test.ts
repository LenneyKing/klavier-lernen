import { describe, expect, it } from "vitest";
import { RealFFT } from "../../src/detection/fft.ts";
import { SpectrumAnalyzer } from "../../src/detection/spectrum.ts";
import { seededNormal } from "../support/random.ts";

describe("Spektrum", () => {
  it("stimmt mit der ausgeschriebenen Formel der Fouriertransformation überein", () => {
    const size = 64;
    const normal = seededNormal(1);
    const input = Float64Array.from({ length: size }, normal);
    const fft = new RealFFT(size);
    const [re, im] = [new Float64Array(fft.bins), new Float64Array(fft.bins)];
    fft.forward(input, re, im);
    for (let k = 0; k <= size / 2; k++) {
      let [real, imaginary] = [0, 0];
      for (let i = 0; i < size; i++) {
        real += input[i] * Math.cos((2 * Math.PI * k * i) / size);
        imaginary -= input[i] * Math.sin((2 * Math.PI * k * i) / size);
      }
      expect(re[k]).toBeCloseTo(real, 10);
      expect(im[k]).toBeCloseTo(imaginary, 10);
    }
  });

  it("zeigt eine Schwingung mit Amplitude 0,5 an der richtigen Stelle in der Höhe 0,5", () => {
    const spectrum = new SpectrumAnalyzer(2048, 48_000);
    const magnitudes = new Float64Array(spectrum.bins);
    const bin = 40;
    for (let i = 0; i < 2048; i++) spectrum.samples[i] = 0.5 * Math.sin((2 * Math.PI * bin * i) / 2048);
    spectrum.magnitudes(magnitudes);
    expect(magnitudes.indexOf(Math.max(...magnitudes))).toBe(bin);
    expect(magnitudes[bin]).toBeCloseTo(0.5, 6);
  });
});
