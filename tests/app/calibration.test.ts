import { describe, expect, it } from "vitest";
import { median, RoomMeter, TUNING_KEYS, TuningMeter } from "../../src/calibration.ts";
import type { NoteEvent } from "../../src/detection/noteDetector.ts";
import { frequencyOf, midiFromName, noteName } from "../../src/detection/notes.ts";
import { Tuning } from "../../src/detection/tuning.ts";
import { listen, melody } from "../support/listen.ts";
import { renderScene } from "../support/scene.ts";

const note = (name: string, cents = 0, certain = true) =>
  ({ midi: midiFromName(name), frequency: frequencyOf(midiFromName(name) + cents / 100), certain }) as NoteEvent;

describe("Raum messen", () => {
  const BLOCKS = 100; // je Sekunde

  it("ist nach drei ruhigen Sekunden fertig", () => {
    const meter = new RoomMeter(BLOCKS);
    for (let i = 1; i < 3 * BLOCKS; i++) expect(meter.add(-60 + 4 * Math.sin(i))).toBeNull();
    expect(meter.add(-60)).toEqual({ level: expect.closeTo(-60, 0), restless: false });
  });

  it("fängt nach einem Geräusch von vorn an", () => {
    const meter = new RoomMeter(BLOCKS);
    for (let i = 0; i < 2 * BLOCKS; i++) meter.add(-60);
    meter.add(-20);
    expect(meter.progress).toBe(0);
    for (let i = 1; i < 3 * BLOCKS; i++) expect(meter.add(-60)).toBeNull();
    expect(meter.add(-60)?.level).toBe(-60);
  });

  it("gibt in einem unruhigen Raum nach zwölf Sekunden auf und sagt das", () => {
    const meter = new RoomMeter(BLOCKS);
    let result = null;
    let blocks = 0;
    while (!result) result = meter.add(blocks++ % 150 === 149 ? -20 : -50);
    expect(blocks).toBe(12 * BLOCKS);
    expect(result).toEqual({ level: -50, restless: true });
  });
});

describe("Stimmung messen", () => {
  it("fragt fünf Tasten der Reihe nach ab und merkt sich die Abweichungen", () => {
    const meter = new TuningMeter();
    for (const key of TUNING_KEYS) {
      expect(meter.next).toBe(key);
      expect(meter.add(note(noteName(key), -12))).toBe("accepted");
    }
    expect(meter.next).toBeNull();
    expect(meter.points).toEqual(TUNING_KEYS.map((midi) => ({ midi, cents: -12 })));
  });

  it("nimmt andere Tasten und unklare Töne nicht an", () => {
    const meter = new TuningMeter();
    expect(meter.add(note("D4"))).toBe("otherKey");
    expect(meter.add(note("C5"))).toBe("otherKey");
    expect(meter.add(note("C4", 3, false))).toBe("unclear");
    expect(meter.next).toBe(midiFromName("C4"));
  });

  it("misst eine Taste noch einmal, wenn sie weit neben den anderen liegt", () => {
    const meter = new TuningMeter();
    for (const key of TUNING_KEYS) meter.add(note(noteName(key), key === midiFromName("C5") ? 45 : 2));
    expect(meter.next).toBe(midiFromName("C5"));
    meter.add(note("C5", 4));
    expect(meter.next).toBeNull();
    expect(new Tuning(meter.points).centsAt(midiFromName("C5"))).toBe(4);
  });

  it("glaubt der Taste beim zweiten Mal, auch wenn sie wirklich verstimmt ist", () => {
    const meter = new TuningMeter();
    for (const key of TUNING_KEYS) meter.add(note(noteName(key), key === midiFromName("G3") ? -40 : 0));
    meter.add(note("G3", -40));
    expect(meter.next).toBeNull();
  });

  it("misst ein tiefer gestimmtes Klavier aus dem Klang heraus richtig", () => {
    const keys = TUNING_KEYS.map((key) => noteName(key)).join(" ");
    const events = listen(renderScene(melody(keys, { cents: -22, every: 1 }), { noiseDb: -60, highpassHz: 150, reverbSeconds: 0.5 }));
    const meter = new TuningMeter();
    for (const event of events) expect(meter.add(event)).toBe("accepted");
    expect(meter.next).toBeNull();
    for (const { cents } of meter.points) expect(Math.abs(cents + 22)).toBeLessThan(8);
  });
});

describe("Median", () => {
  it("nimmt den mittleren Wert", () => {
    expect([median([]), median([5]), median([9, 1, 2]), median([4, 1, 3, 2])]).toEqual([0, 5, 2, 2.5]);
  });
});
