import { midiFromName } from "./detection/notes.ts";

/** Ein Schritt im Testablauf: Was gespielt werden soll und welche Töne dabei zu hören sein müssten. */
export interface TestStep {
  instruction: string;
  expected: readonly number[];
}

function step(instruction: string, expected: string): TestStep {
  return { instruction, expected: expected ? expected.split(" ").map(midiFromName) : [] };
}

export const TEST_STEPS: readonly TestStep[] = [
  step("Spiele fünfmal das mittlere C, ruhig nacheinander.", "C4 C4 C4 C4 C4"),
  step("Spiele C D E F G und wieder zurück zum C.", "C4 D4 E4 F4 G4 F4 E4 D4 C4"),
  step("Spiele das mittlere C und halte es fünf Sekunden.", "C4"),
  step("Spiele abwechselnd das mittlere C und das C darüber, je zweimal.", "C4 C5 C4 C5"),
  step("Spiele das mittlere C dreimal leise, dann dreimal laut.", "C4 C4 C4 C4 C4 C4"),
  step("Jetzt tiefer: Spiele C D E F G links vom mittleren C.", "C3 D3 E3 F3 G3"),
  step("Spiele nichts. Klatsche dreimal und sag dann einen Satz.", ""),
];

export interface Comparison {
  right: number;
  wrong: number;
  missing: number;
  extra: number;
}

/** Legt zwei Tonfolgen so nebeneinander, dass möglichst wenig Fehler übrig bleiben, und zählt sie. */
export function compare(expected: readonly number[], heard: readonly number[]): Comparison {
  const errors = (c: Comparison) => c.wrong + c.missing + c.extra;
  // table[i][j] ist das beste Ergebnis für die ersten i erwarteten und die ersten j gehörten Töne.
  const table: Comparison[][] = [];
  for (let i = 0; i <= expected.length; i++) {
    table.push([]);
    for (let j = 0; j <= heard.length; j++) {
      const options: Comparison[] = [];
      if (i > 0 && j > 0) {
        const previous = table[i - 1][j - 1];
        const same = expected[i - 1] === heard[j - 1];
        options.push(same ? { ...previous, right: previous.right + 1 } : { ...previous, wrong: previous.wrong + 1 });
      }
      if (i > 0) options.push({ ...table[i - 1][j], missing: table[i - 1][j].missing + 1 });
      if (j > 0) options.push({ ...table[i][j - 1], extra: table[i][j - 1].extra + 1 });
      if (options.length === 0) options.push({ right: 0, wrong: 0, missing: 0, extra: 0 });
      table[i].push(options.reduce((a, b) => (errors(b) < errors(a) ? b : a)));
    }
  }
  return table[expected.length][heard.length];
}
