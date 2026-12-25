/** So viel lauter als das Rauschen muss eine Frequenz sein, damit sie voll zählt. */
const NOISE_FACTOR = 3;
/** Mittlerer Zuwachs, ab dem ein Anschlag vermutet wird. Ob wirklich ein Ton dahintersteckt, prüft der nächste Schritt. */
const THRESHOLD = 0.07;
/** Verglichen wird mit dem Klang vor zwei Schritten, das sind gut 20 Millisekunden. */
const LAG = 2;
/** Zwei gleich starke Anschläge liegen mindestens so weit auseinander. */
const MIN_GAP_SECONDS = 0.06;

/**
 * Findet den Moment, in dem ein neuer Klang dazukommt.
 *
 * Das Spektrum wird in schmale Bänder geteilt, etwa zwei je Halbton. Ein Anschlag macht viele Bänder auf einmal
 * lauter. Ein Ton, der nur nachklingt, wird dagegen überall leiser. Verfahren: „Spectral Flux“, mit dem Vergleich
 * benachbarter Bänder aus „SuperFlux“ (Böck und Widmer, 2013), damit Schwebungen nicht als Anschlag gelten.
 */
export class OnsetDetector {
  private readonly edges: number[];
  private readonly recent: Float64Array[];
  private readonly minGap: number;
  private frame = 0;
  private lastOnset = -Infinity;
  private before = 0;
  private current = 0;
  /** Zuwachs im letzten Schritt. */
  strength = 0;
  /** Zuwachs beim zuletzt gemeldeten Anschlag. */
  peak = 0;

  constructor(binWidth: number, framesPerSecond: number) {
    this.edges = [];
    let edge = Math.max(2, Math.round(45 / binWidth));
    while (edge * binWidth < 7000) {
      this.edges.push(edge);
      edge = Math.max(edge + 1, Math.round(edge * 2 ** (1 / 24)));
    }
    this.edges.push(edge);
    this.recent = Array.from({ length: LAG + 1 }, () => new Float64Array(this.edges.length - 1));
    this.minGap = MIN_GAP_SECONDS * framesPerSecond;
  }

  /** Nimmt das nächste Spektrum auf. Liefert true, wenn der vorige Schritt ein Anschlag war. */
  update(magnitudes: Float64Array, noise: Float64Array): boolean {
    const { edges, recent } = this;
    const bands = edges.length - 1;
    const now = recent[this.frame % recent.length];
    const past = recent[(this.frame + 1) % recent.length]; // der älteste gespeicherte Schritt
    for (let b = 0; b < bands; b++) {
      let strongest = 0;
      let floor = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) {
        strongest = Math.max(strongest, magnitudes[k]);
        floor = Math.max(floor, noise[k]);
      }
      now[b] = Math.log2(1 + strongest / (NOISE_FACTOR * floor + 1e-9));
    }

    let growth = 0;
    if (this.frame >= LAG) {
      for (let b = 0; b < bands; b++) {
        const reference = Math.max(past[Math.max(0, b - 1)], past[b], past[Math.min(bands - 1, b + 1)]);
        growth += Math.max(0, now[b] - reference);
      }
    }
    this.frame++;
    this.strength = growth / bands;

    // Ein Anschlag ist die Spitze des Zuwachses. Ob es eine Spitze war, zeigt erst der nächste Schritt.
    const previous = this.current;
    const isPeak = previous >= THRESHOLD && previous >= this.before && previous > this.strength;
    this.before = previous;
    this.current = this.strength;
    if (!isPeak) return false;

    // Kurz nach einem Anschlag zählt nur ein viel stärkerer. Der erste war dann bloß ein Geräusch.
    const candidate = this.frame - 2;
    if (candidate - this.lastOnset < this.minGap && previous < 2 * this.peak) return false;
    this.lastOnset = candidate;
    this.peak = previous;
    return true;
  }
}
