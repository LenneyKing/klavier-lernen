import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/detection/tuning.ts";
import { chromatic, listen, melody, names } from "../support/listen.ts";
import { renderScene, type SceneOptions } from "../support/scene.ts";

/** Ein Wohnzimmer mit etwas Hall und Rauschen und ein Handymikrofon, das tiefe Töne kaum hört. */
const ROOM: SceneOptions = { noiseDb: -60, highpassHz: 150, reverbSeconds: 0.5 };
const SAMPLE_RATE = 48_000;

describe("Tonerkennung mit erzeugten Klaviertönen", () => {
  it.each([0.3, 0.6, 0.9])("erkennt jede Taste von C2 bis C7 genau einmal, Anschlagstärke %f", (velocity) => {
    const keys = chromatic("C2", "C7");
    const events = listen(renderScene(melody(keys, { velocity }), ROOM));
    expect(names(events)).toBe(keys);
    for (const event of events) expect(Math.abs(event.cents)).toBeLessThan(15);
  });

  it("zählt jeden Anschlag derselben Taste", () => {
    for (const key of ["C3", "C4", "A4", "C6"]) {
      const keys = Array(8).fill(key).join(" ");
      expect(names(listen(renderScene(melody(keys, { every: 0.3 }), ROOM)))).toBe(keys);
    }
  });

  it("zählt auch einen leiseren zweiten Anschlag", () => {
    const [loud, soft] = melody("E4 E4", { every: 0.6 });
    const events = listen(renderScene([{ ...loud, velocity: 0.7 }, { ...soft, velocity: 0.45 }], ROOM));
    expect(names(events)).toBe("E4 E4");
  });

  it("zählt einen langen Ton nur einmal, obwohl er schwebt und nachhallt", () => {
    for (const key of ["C3", "G3", "E4", "C5", "G5"]) {
      expect(names(listen(renderScene(melody(key, { duration: 6 }), ROOM)))).toBe(key);
    }
  });

  it("erkennt neue Töne, während ältere noch klingen", () => {
    const keys = "C4 E4 G4 C5 G4 E4 C4 D4 F4 A4 D5 A4 F4 D4";
    expect(names(listen(renderScene(melody(keys, { duration: 1.4 }), ROOM)))).toBe(keys);
  });

  it("hält Oktaven auseinander", () => {
    const keys = "C4 C5 C4 C5 G3 G4 G3 G4 E4 E3 E4 E5";
    expect(names(listen(renderScene(melody(keys, { every: 0.7 }), ROOM)))).toBe(keys);
  });

  it("fällt nicht auf ungewöhnliche Obertöne herein", () => {
    const keys = chromatic("C3", "C5");
    const unusual = {
      "schwacher Grundton": { 1: -15 },
      "lauter zweiter Teilton": { 2: 15 },
      "lauter dritter Teilton": { 3: 10 },
      "fehlender zweiter Teilton": { 2: -40 },
    };
    for (const [name, partialDb] of Object.entries(unusual)) {
      expect(names(listen(renderScene(melody(keys, { partialDb, every: 0.8, duration: 0.5 }), ROOM))), name).toBe(keys);
    }
  });

  it("kommt mit Netzbrummen und lautem Rauschen zurecht", () => {
    const keys = "C4 D4 E4 F4 G4 F4 E4 D4 C4 G3 A3 H3 C4";
    expect(names(listen(renderScene(melody(keys), { ...ROOM, humDb: -40 })))).toBe(keys);
    expect(names(listen(renderScene(melody(keys), { ...ROOM, noiseDb: -45 })))).toBe(keys);
  });

  it("misst, wie weit ein Ton neben der Stimmung liegt", () => {
    for (const cents of [-35, -15, 20, 35]) {
      const events = listen(renderScene(melody("C4 E4 G4 C5", { cents }), ROOM));
      expect(names(events)).toBe("C4 E4 G4 C5");
      for (const event of events) expect(Math.abs(event.cents - cents)).toBeLessThan(8);
    }
  });

  it("rechnet mit der Stimmung aus der Kalibrierung", () => {
    // Fast einen halben Halbton zu tief: Ohne Kalibrierung wäre das nicht mehr eindeutig.
    const cents = -48;
    const tuning = new Tuning([{ midi: 60, cents }]);
    const keys = chromatic("C3", "C5");
    const events = listen(renderScene(melody(keys, { cents }), ROOM), { tuning });
    expect(names(events)).toBe(keys);
    for (const event of events) expect(Math.abs(event.cents)).toBeLessThan(12);
  });

  it("liefert dasselbe, egal wie das Mikrofon das Signal zerteilt", () => {
    const scene = renderScene(melody("C4 E4 G4 C5 H4 A4", { duration: 0.8 }), ROOM);
    const expected = listen(scene, { blockSize: 512 });
    for (const blockSize of [1, 128, 1000, 4096]) expect(listen(scene, { blockSize })).toEqual(expected);
  });

  it.each([44_100, 48_000, 96_000])("funktioniert bei %i Messpunkten pro Sekunde", (sampleRate) => {
    const keys = chromatic("C3", "C6");
    expect(names(listen(renderScene(melody(keys), { ...ROOM, sampleRate }), { sampleRate }))).toBe(keys);
  });

  it("meldet den Zeitpunkt des Anschlags genau und nach gut einer Zehntelsekunde", () => {
    const notes = melody("C4 E4 G4 C5 G4 E4 C4");
    const scene = renderScene(notes, ROOM);
    for (const [i, event] of listen(scene).entries()) expect(Math.abs(event.time - notes[i].time)).toBeLessThan(0.02);
    const untilHeard = scene.subarray(0, Math.round((notes[0].time + 0.13) * SAMPLE_RATE));
    expect(names(listen(untilHeard))).toBe("C4");
  });
});
