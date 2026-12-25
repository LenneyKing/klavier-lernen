/** Hält die letzten Sekunden des Signals bereit. Abschnitte werden über die laufende Nummer ihrer Messpunkte gelesen. */
export class SampleHistory {
  /** So viele Messpunkte sind seit dem Start eingetroffen. */
  total = 0;

  private readonly ring: Float32Array;
  private readonly mask: number;

  constructor(minimumLength: number) {
    const length = 2 ** Math.ceil(Math.log2(minimumLength));
    this.ring = new Float32Array(length);
    this.mask = length - 1;
  }

  push(sample: number): void {
    this.ring[this.total & this.mask] = sample;
    this.total++;
  }

  /** Kopiert den Abschnitt ab Messpunkt `start`. Was vor dem Start oder zu weit zurückliegt, ist Stille. */
  read(start: number, target: Float64Array | Float32Array, length = target.length): void {
    const oldest = Math.max(0, this.total - this.ring.length);
    for (let i = 0; i < length; i++) {
      const at = start + i;
      target[i] = at >= oldest && at < this.total ? this.ring[at & this.mask] : 0;
    }
  }
}
