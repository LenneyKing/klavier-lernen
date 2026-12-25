import { describe, expect, it } from "vitest";
import type { NoteEvent } from "../../src/detection/noteDetector.ts";
import { midiFromName } from "../../src/detection/notes.ts";
import { buildReport, type ReportData, summary } from "../../src/report.ts";
import { compare, TEST_STEPS } from "../../src/testRun.ts";

const keys = (text: string) => (text ? text.split(" ").map(midiFromName) : []);
const tone = { midi: 60, frequency: 261.8, match: 0.91, margin: 0.6, rise: 31.4, prominence: 40, decay: -0.8, drift: 1.2 };
const note = (name: string, certain = true): NoteEvent => ({ midi: midiFromName(name), time: 12.314, frequency: 261.8, cents: 2.7, level: -21.4, strength: 1.234, certain, tone });

describe("Vergleich von gespielten und erkannten Tönen", () => {
  it.each([
    ["C4 D4 E4", "C4 D4 E4", { right: 3, wrong: 0, missing: 0, extra: 0 }],
    ["C4 D4 E4", "C4 E4", { right: 2, wrong: 0, missing: 1, extra: 0 }],
    ["C4 D4 E4", "C4 D4 D4 E4", { right: 3, wrong: 0, missing: 0, extra: 1 }],
    ["C4 D4 E4", "C4 D5 E4", { right: 2, wrong: 1, missing: 0, extra: 0 }],
    ["C4 C4", "", { right: 0, wrong: 0, missing: 2, extra: 0 }],
    ["", "C4", { right: 0, wrong: 0, missing: 0, extra: 1 }],
  ])("%s gegen %s", (expected, heard, result) => {
    expect(compare(keys(expected), keys(heard))).toEqual(result);
  });
});

describe("Bericht zum Kopieren", () => {
  const data: ReportData = {
    version: "0.1.0 (abc1234)",
    date: new Date(2026, 11, 24, 15, 10),
    browser: "Testbrowser",
    window: "915 × 412",
    microphone: { label: "Mikrofon", sampleRate: 48_000, filters: { echoCancellation: false, noiseSuppression: true, autoGainControl: null } },
    calibration: { noise: { level: -61.6 }, tuning: [{ midi: 60, cents: -4 }, { midi: 48, cents: 3 }], date: "2026-12-24T14:00:00Z" },
    noiseLevel: -62.2,
    load: 0.031,
    steps: [{ step: TEST_STEPS[0], heard: ["C4", "C4", "C4", "C4"].map((name) => note(name)) }],
    log: [{ note: note("C4") }, { note: note("Fis4", false) }, { rejected: tone, time: 13 }, { rejected: null, time: 14.5 }],
  };

  it("enthält alles, was zum Beurteilen nötig ist", () => {
    const report = buildReport(data);
    for (const text of [
      "Version: 0.1.0 (abc1234)",
      "Echo aus, Rauschen AN, Verstärkung keine Angabe",
      "Raum: jetzt −62 dB, kalibriert −62 dB",
      "Stimmung in Cent: C3 +3, C4 −4",
      "4 von 5 richtig: C4 C4 C4 C4",
      "12,31 s | C4 | +3 | −21 dB | 1,23 | 0,91 | 0,60 | 31 | −0,8 | 1",
      "12,31 s | Fis4? |",
      "13,00 s | verworfen | C4 | 0,91",
      "14,50 s | verworfen\n".trimEnd(),
    ])
      expect(report).toContain(text);
  });

  it("kommt ohne Kalibrierung und ohne Töne aus", () => {
    const report = buildReport({ ...data, calibration: null, steps: [], log: [] });
    expect(report).toContain("nicht kalibriert");
    expect(report).not.toContain("Testablauf");
    expect(report).not.toContain("Anschläge");
  });

  it("nennt Fehltöne, wenn gar nichts gespielt werden sollte", () => {
    const silent = TEST_STEPS.at(-1)!;
    expect(summary({ step: silent, heard: [] })).toBe("nichts gehört, richtig so");
    expect(summary({ step: silent, heard: [note("C4"), note("D4", false)] })).toBe("2 Töne gehört, davon 1 sicher");
  });
});
