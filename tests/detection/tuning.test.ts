import { describe, expect, it } from "vitest";
import { frequencyOf } from "../../src/detection/notes.ts";
import { Tuning } from "../../src/detection/tuning.ts";

describe("Stimmung", () => {
  it("lässt ohne Messung alles bei 440 Hz", () => {
    expect(new Tuning().frequencyOf(69)).toBe(440);
  });

  it("verbindet gemessene Tasten und übernimmt außen den nächsten Wert", () => {
    const tuning = new Tuning([
      { midi: 72, cents: 10 },
      { midi: 48, cents: -14 },
    ]);
    expect([30, 48, 60, 72, 100].map((midi) => tuning.centsAt(midi))).toEqual([-14, -14, -2, 10, 10]);
    expect(tuning.frequencyOf(72)).toBeCloseTo(frequencyOf(72.1), 9);
  });
});
