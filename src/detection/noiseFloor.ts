/** Rauschen des Raums, wie es die Kalibrierung gemessen hat. */
export interface NoiseProfile {
  /** Gesamtpegel in Dezibel. */
  level: number;
}

const RISE_PER_SECOND = 0.3; // Dezibel. So langsam darf das Grundrauschen steigen, sonst gälte ein langer Ton als Rauschen.
const QUIET_MARGIN = 3; // Dezibel über dem leisesten Moment. Bis dahin gilt ein Moment als still.
const MAX_ABOVE_CALIBRATION = 10; // Dezibel

/**
 * Merkt sich, wie laut der Raum in jeder Frequenz ist, wenn niemand spielt.
 *
 * Dazu zählen nur die leisesten Momente. Fällt der Pegel, passt sich der Wert sofort an, steigt er, nur langsam.
 */
export class NoiseFloor {
  /** Mittlere Stärke des Rauschens je Frequenz. */
  readonly spectrum: Float64Array;
  /** Pegel des Raums in Dezibel. */
  level = 0;

  private readonly rise: number;
  private readonly smoothing: number;
  private smoothed = 0;
  private frames = 0;
  private calibrated: number | null = null;

  constructor(bins: number, framesPerSecond: number) {
    this.spectrum = new Float64Array(bins).fill(1e-5);
    this.rise = RISE_PER_SECOND / framesPerSecond;
    this.smoothing = 1 - Math.exp(-1 / (0.15 * framesPerSecond));
  }

  /** Gibt das Ergebnis der Kalibrierung vor. Es begrenzt, wie weit das Grundrauschen später steigen darf. */
  calibrate(profile: NoiseProfile | null): void {
    this.calibrated = profile?.level ?? null;
  }

  update(magnitudes: Float64Array, level: number): void {
    const { spectrum } = this;
    this.frames++;
    this.smoothed = this.frames === 1 ? level : this.smoothed + this.smoothing * (level - this.smoothed);
    if (this.frames === 1 || this.smoothed < this.level) this.level = this.smoothed;
    else this.level += this.rise;
    if (this.calibrated !== null) this.level = Math.min(this.level, this.calibrated + MAX_ABOVE_CALIBRATION);

    if (level > this.level + QUIET_MARGIN) return;
    const weight = Math.max(0.05, 1 / this.frames);
    for (let k = 0; k < spectrum.length; k++) spectrum[k] += weight * (magnitudes[k] - spectrum[k]);
  }
}
