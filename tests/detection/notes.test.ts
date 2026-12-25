import { describe, expect, it } from "vitest";
import { frequencyOf, isBlackKey, midiFromName, midiOf, noteName, pitchName } from "../../src/detection/notes.ts";

describe("Notennamen", () => {
  it("nennt das mittlere C C4 und den Kammerton A4", () => {
    expect(noteName(60)).toBe("C4");
    expect(noteName(69)).toBe("A4");
    expect(frequencyOf(69)).toBe(440);
  });

  it("schreibt H statt B, auf Wunsch auch international", () => {
    expect([59, 58].map((midi) => pitchName(midi))).toEqual(["H", "B"]);
    expect([59, 58].map((midi) => pitchName(midi, "B"))).toEqual(["B", "B♭"]);
  });

  it("liest jeden Namen wieder ein, den es selbst schreibt", () => {
    for (let midi = 21; midi <= 108; midi++) expect(midiFromName(noteName(midi))).toBe(midi);
  });

  it("versteht auch Töne mit b", () => {
    expect(["Es4", "As3", "Des5", "Ges4", "B3", "Ces4"].map(midiFromName)).toEqual([63, 56, 73, 66, 58, 59]);
  });

  it("lehnt Unbekanntes mit einer verständlichen Meldung ab", () => {
    for (const name of ["", "C", "J4", "Cb4", "4C"]) expect(() => midiFromName(name)).toThrow("kein Notenname");
  });

  it("rechnet zwischen Tonhöhe und Taste um", () => {
    expect(midiOf(261.6256)).toBeCloseTo(60, 4);
    expect([60, 61, 64, 65, 70].map(isBlackKey)).toEqual([false, true, false, false, true]);
  });
});
