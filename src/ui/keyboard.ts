import { isBlackKey, noteName } from "../detection/notes.ts";

export type KeyMark = "target" | "played" | "unsure";

/** Bild einer Klaviertastatur, auf dem einzelne Tasten markiert werden können. */
export class KeyboardView {
  readonly element = document.createElement("div");
  private readonly keys = new Map<number, HTMLElement>();

  constructor(from: number, to: number) {
    this.element.className = "keyboard";
    this.element.setAttribute("aria-hidden", "true");
    const midis = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const width = 100 / midis.filter((midi) => !isBlackKey(midi)).length;
    let whites = 0;
    for (const midi of midis) {
      const black = isBlackKey(midi);
      const key = document.createElement("div");
      key.className = black ? "key black" : "key white";
      key.style.left = `${(whites - (black ? 0.31 : 0)) * width}%`;
      key.style.width = `${width * (black ? 0.62 : 1)}%`;
      key.dataset.name = noteName(midi);
      if (midi % 12 === 0) key.classList.add("labelled");
      if (!black) whites++;
      this.keys.set(midi, key);
      this.element.append(key);
    }
  }

  /** Markiert Tasten. Frühere Markierungen derselben Art verschwinden. */
  mark(mark: KeyMark, midis: readonly number[]): void {
    for (const key of this.keys.values()) key.classList.remove(mark);
    for (const midi of midis) this.keys.get(midi)?.classList.add(mark);
  }
}
