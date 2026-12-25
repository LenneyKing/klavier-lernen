import type { FilterStates } from "./audio/microphone.ts";
import type { Calibration } from "./calibration.ts";
import type { NoteEvent } from "./detection/noteDetector.ts";
import { noteName } from "./detection/notes.ts";
import type { Tone } from "./detection/tone.ts";
import { compare, type TestStep } from "./testRun.ts";

/** Ein Anschlag im Protokoll: entweder ein erkannter Ton oder ein verworfener. */
export type LogEntry = { note: NoteEvent } | { rejected: Tone | null; time: number };

export interface StepResult {
  step: TestStep;
  heard: NoteEvent[];
}

export interface ReportData {
  version: string;
  date: Date;
  browser: string;
  window: string;
  microphone: { label: string; sampleRate: number; filters: FilterStates };
  calibration: Calibration | null;
  noiseLevel: number;
  /** Anteil der Rechenzeit, 0 bis 1. */
  load: number;
  steps: readonly StepResult[];
  log: readonly LogEntry[];
}

const decimal = (value: number, digits = 0) => value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
export const signed = (value: number) => (Math.round(value) > 0 ? "+" : "") + decimal(Math.round(value) || 0);
const filterState = (state: boolean | null) => (state === null ? "keine Angabe" : state ? "AN" : "aus");

export function summary({ step, heard }: StepResult): string {
  const { right, wrong, extra } = compare(step.expected, heard.map((note) => note.midi));
  if (step.expected.length === 0) {
    const certain = heard.filter((note) => note.certain).length;
    return heard.length === 0 ? "nichts gehört, richtig so" : `${heard.length === 1 ? "1 Ton" : `${heard.length} Töne`} gehört, davon ${certain} sicher`;
  }
  const parts = [`${right} von ${step.expected.length} richtig`];
  if (wrong > 0) parts.push(`${wrong} falsch`);
  if (extra > 0) parts.push(`${extra} zu viel`);
  return parts.join(", ");
}

/** Fasst die Messung als Text zusammen, den man kopieren und weitergeben kann. */
export function buildReport(data: ReportData): string {
  const { microphone, calibration } = data;
  const lines = [
    `Klavier lernen, Messwerte vom ${data.date.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}`,
    `Version: ${data.version}`,
    `Browser: ${data.browser}`,
    `Fenster: ${data.window}`,
    `Mikrofon: ${microphone.label || "ohne Namen"}, ${microphone.sampleRate} Hz, Rechenzeit ${decimal(100 * data.load, 1)} %`,
    `Filter: Echo ${filterState(microphone.filters.echoCancellation)}, Rauschen ${filterState(microphone.filters.noiseSuppression)}, Verstärkung ${filterState(microphone.filters.autoGainControl)}`,
    `Raum: jetzt ${decimal(data.noiseLevel)} dB, ${calibration ? `kalibriert ${decimal(calibration.noise.level)} dB` : "nicht kalibriert"}`,
  ];
  if (calibration?.tuning.length) {
    const sorted = [...calibration.tuning].sort((a, b) => a.midi - b.midi);
    lines.push(`Stimmung in Cent: ${sorted.map(({ midi, cents }) => `${noteName(midi)} ${signed(cents)}`).join(", ")}`);
  }
  if (data.steps.length > 0) {
    lines.push("", "Testablauf");
    for (const [i, result] of data.steps.entries()) {
      lines.push(`${i + 1}. ${result.step.instruction}`);
      lines.push(`   ${summary(result)}: ${result.heard.map((note) => noteName(note.midi) + (note.certain ? "" : "?")).join(" ") || "–"}`);
    }
  }
  if (data.log.length > 0) {
    lines.push("", "Anschläge: Zeit, Ton, Cent, Pegel, Stärke, Treffer, Vorsprung, Zuwachs, Abklingen, Drift");
    for (const entry of data.log) lines.push(logLine(entry));
  }
  return lines.join("\n");
}

function logLine(entry: LogEntry): string {
  if (!("note" in entry)) {
    return `${decimal(entry.time, 2)} s | verworfen${entry.rejected ? ` | ${noteName(entry.rejected.midi)} | ${toneValues(entry.rejected)}` : ""}`;
  }
  const { note } = entry;
  const name = noteName(note.midi) + (note.certain ? "" : "?");
  return `${decimal(note.time, 2)} s | ${name} | ${signed(note.cents)} | ${decimal(note.level)} dB | ${decimal(note.strength, 2)} | ${toneValues(note.tone)}`;
}

function toneValues(tone: Tone): string {
  return `${decimal(tone.match, 2)} | ${decimal(tone.margin, 2)} | ${decimal(tone.rise)} | ${decimal(tone.decay, 1)} | ${decimal(tone.drift)}`;
}
