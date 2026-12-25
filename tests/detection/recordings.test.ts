import { beforeAll, describe, expect, it } from "vitest";
import { chromatic, listen, melody, names, score } from "../support/listen.ts";
import { seededRandom } from "../support/random.ts";
import { loadGrandPiano } from "../support/recordings.ts";
import { renderScene, type SceneNote, type SceneOptions } from "../support/scene.ts";

describe("Tonerkennung mit Aufnahmen eines echten Flügels", () => {
  let room: SceneOptions;

  beforeAll(async () => {
    room = { noiseDb: -60, highpassHz: 150, reverbSeconds: 0.5, source: await loadGrandPiano() };
  });

  it.each([0.3, 0.6, 0.9])("erkennt jede Taste von C2 bis C6 genau einmal, Lautstärke %f", (velocity) => {
    const keys = chromatic("C2", "C6");
    expect(names(listen(renderScene(melody(keys, { velocity }), room)))).toBe(keys);
  });

  it("zählt Wiederholungen einzeln und lange Töne einmal", () => {
    for (const key of ["C3", "C4", "E4", "G4", "C5"]) {
      const repeated = Array(6).fill(key).join(" ");
      expect(names(listen(renderScene(melody(repeated, { every: 0.35 }), room)))).toBe(repeated);
      expect(names(listen(renderScene(melody(key, { duration: 6 }), room)))).toBe(key);
    }
  });

  it("hört „Alle meine Entchen“ fehlerfrei", () => {
    const keys = "C4 D4 E4 F4 G4 G4 A4 A4 A4 A4 G4 A4 A4 A4 A4 G4 F4 F4 F4 F4 E4 E4 G4 G4 G4 G4 C4";
    expect(names(listen(renderScene(melody(keys, { every: 0.4 }), room)))).toBe(keys);
  });

  it("trifft bei zufälligen, ineinander klingenden Melodien mindestens 97 Prozent und irrt sich selten sicher", () => {
    const random = seededRandom(7);
    const notes: SceneNote[] = [];
    let time = 0.8;
    let midi = 60;
    while (notes.length < 150) {
      midi = Math.min(84, Math.max(48, midi + Math.round((random() - 0.5) * 10)));
      const length = 0.3 + 0.5 * random();
      notes.push({ time, midi, velocity: 0.3 + 0.6 * random(), duration: length * (0.7 + 0.5 * random()) });
      time += length;
    }
    const result = score(notes, listen(renderScene(notes, room)));
    expect(result.right).toBeGreaterThanOrEqual(0.97 * notes.length);
    expect(result.certainlyWrong).toBeLessThanOrEqual(1);
    expect(result.extra).toBeLessThanOrEqual(1);
  });
});
