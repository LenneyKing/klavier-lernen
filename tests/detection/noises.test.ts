import { describe, expect, it } from "vitest";
import { chromatic, listen, melody, names, score } from "../support/listen.ts";
import { seededNormal } from "../support/random.ts";
import { addNoise, renderScene } from "../support/scene.ts";

const ROOM = { noiseDb: -60, highpassHz: 150, reverbSeconds: 0.5 };
const SAMPLE_RATE = 48_000;

describe("Geräusche", () => {
  it("bleibt bei Stille, Rauschen und Brummen ruhig", () => {
    expect(listen(new Float32Array(5 * SAMPLE_RATE))).toEqual([]);
    expect(listen(renderScene([], { seconds: 30, noiseDb: -45, humDb: -45 }))).toEqual([]);
  });

  it("nimmt Klatschen nicht als sicheren Ton", () => {
    const normal = seededNormal(5);
    const samples = new Float32Array(21 * SAMPLE_RATE);
    for (let clap = 0; clap < 20; clap++) {
      const start = (clap + 0.7) * SAMPLE_RATE;
      for (let i = 0; i < 0.6 * SAMPLE_RATE; i++) {
        const t = i / SAMPLE_RATE;
        samples[start + i] += normal() * (0.3 * Math.exp(-t / 0.012) + 0.03 * Math.exp(-t / 0.15));
      }
    }
    addNoise(samples, -60, 1);
    const events = listen(samples);
    expect(events.length).toBeLessThanOrEqual(5);
    expect(events.filter((event) => event.certain)).toEqual([]);
  });

  it("hält gleitende Töne wie beim Sprechen nicht für sichere Klaviertöne", () => {
    const samples = new Float32Array(16 * SAMPLE_RATE);
    for (let word = 0; word < 15; word++) {
      const from = 110 * 2 ** (word / 12);
      let phase = 0;
      for (let i = 0; i < 0.4 * SAMPLE_RATE; i++) {
        const t = i / SAMPLE_RATE;
        phase += (2 * Math.PI * from * 2 ** ((-5 * t) / 0.4 / 12)) / SAMPLE_RATE; // fünf Halbtöne abwärts
        const envelope = Math.min(1, t / 0.03, (0.4 - t) / 0.05);
        for (let n = 1; n <= 12; n++) samples[(word + 0.7) * SAMPLE_RATE + i] += (0.1 / n) * envelope * Math.sin(n * phase);
      }
    }
    addNoise(samples, -60, 1);
    expect(listen(samples).filter((event) => event.certain)).toEqual([]);
  });

  it("erkennt Töne gleich nach einem Geräusch", () => {
    const notes = melody("C4 E4 G4", { every: 1 });
    const scene = renderScene(notes, ROOM);
    const normal = seededNormal(6);
    for (const note of notes) {
      const start = Math.round((note.time - 0.35) * SAMPLE_RATE);
      for (let i = 0; i < 0.1 * SAMPLE_RATE; i++) scene[start + i] += 0.2 * normal() * Math.exp(-i / (0.015 * SAMPLE_RATE));
    }
    expect(score(notes, listen(scene))).toMatchObject({ right: 3, wrong: 0, missing: 0 });
  });

  it("kommt damit zurecht, wenn der Raum viel lauter ist als bei der Kalibrierung", () => {
    const noise = { level: -75 };
    expect(listen(renderScene([], { seconds: 20, noiseDb: -50 }), { noise })).toEqual([]);
    const keys = chromatic("C4", "C5");
    expect(names(listen(renderScene(melody(keys), { ...ROOM, noiseDb: -55 }), { noise }))).toBe(keys);
  });
});
