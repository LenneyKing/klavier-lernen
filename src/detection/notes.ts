/** Töne werden als MIDI-Nummern gezählt: 60 ist das mittlere C, jede Zahl weiter ist ein Halbton. */
export const LOWEST_KEY = 21;
export const HIGHEST_KEY = 108;
export const MIDDLE_C = 60;

/** Schreibweise der weißen Taste unter dem B: „H“ wie im deutschen Unterricht oder „B“ wie international. */
export type NoteNaming = "H" | "B";

const GERMAN = ["C", "Cis", "D", "Dis", "E", "F", "Fis", "G", "Gis", "A", "B", "H"];
const INTERNATIONAL = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "B♭", "B"];

/** Name ohne Oktave, zum Beispiel „Fis“. */
export function pitchName(midi: number, naming: NoteNaming = "H"): string {
  return (naming === "H" ? GERMAN : INTERNATIONAL)[((midi % 12) + 12) % 12];
}

/** Nummer der Oktave, das mittlere C beginnt die Oktave 4. */
export function octaveOf(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

/** Name mit Oktave, zum Beispiel „C4“ für das mittlere C. */
export function noteName(midi: number, naming: NoteNaming = "H"): string {
  return pitchName(midi, naming) + octaveOf(midi);
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 10, H: 11 };
const ACCIDENTALS: Record<string, number> = { is: 1, es: -1, s: -1 };

/** Liest deutsche Notennamen wie „C4“, „Fis3“, „Es4“ oder „H2“. */
export function midiFromName(name: string): number {
  const match = /^([A-H])(is|es|s)?(\d)$/.exec(name);
  if (!match) throw new Error(`„${name}“ ist kein Notenname. Erwartet wird zum Beispiel C4 oder Fis3.`);
  const [, step, accidental, octave] = match;
  return 12 * (Number(octave) + 1) + STEPS[step] + (accidental ? ACCIDENTALS[accidental] : 0);
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

/** Frequenz in Hertz bei üblicher Stimmung (A4 = 440 Hz). `midi` darf Nachkommastellen haben. */
export function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Tonhöhe als MIDI-Nummer mit Nachkommastellen. */
export function midiOf(frequency: number): number {
  return 69 + 12 * Math.log2(frequency / 440);
}

/** Dezibel aus einer Amplitude, 0 ist Vollausschlag. Stille ergibt −120. */
export function decibels(amplitude: number): number {
  return amplitude > 1e-6 ? 20 * Math.log10(amplitude) : -120;
}
