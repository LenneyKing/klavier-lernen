import { SampleHistory } from "./history.ts";
import { NoiseFloor, type NoiseProfile } from "./noiseFloor.ts";
import { decibels, midiOf } from "./notes.ts";
import { OnsetDetector } from "./onset.ts";
import { SpectrumAnalyzer } from "./spectrum.ts";
import { ToneAnalyzer, type Tone } from "./tone.ts";
import { Tuning } from "./tuning.ts";

/** Ein Anschlag, dem eine Taste zugeordnet wurde. */
export interface NoteEvent {
  midi: number;
  /** Zeitpunkt des Anschlags in Sekunden seit dem Start. */
  time: number;
  frequency: number;
  /** Abweichung von der Stimmung des Klaviers in Cent. */
  cents: number;
  /** Pegel kurz nach dem Anschlag in Dezibel. */
  level: number;
  /** Wie deutlich der Anschlag war. Ab 0,1 ist er klar zu erkennen, laute Anschläge liegen über 1. */
  strength: number;
  /** Keine andere Taste kommt ernsthaft infrage, und der Ton klingt gleichmäßig wie ein Klavier. */
  certain: boolean;
  tone: Tone;
}

export interface DetectorSettings {
  tuning?: Tuning;
  noise?: NoiseProfile | null;
}

const LOWEST_FREQUENCY = 50; // Hertz. Darunter liegt Rumpeln, das im Pegel nichts zu suchen hat.
const HAMMER_SECONDS = 0.015; // So lange klopft vor allem der Hammer. Erst danach wird die Taste bestimmt.
const LEAD_SECONDS = 0.01; // So weit vor dem Anschlag endet der Ausschnitt, der den alten Klang zeigt.
const MAX_RETRIES = 2; // So oft wird ein etwas späterer Ausschnitt versucht, wenn noch kein Ton zu erkennen ist.

// Was als neuer Ton gilt. Die Werte stammen aus Vergleichen mit Aufnahmen echter Klaviere.
const CLEAR_ATTACK = 0.1; // Ab dieser Stärke ist ein Anschlag deutlich. Nachklang und Rauschen bleiben darunter.
const WEAK_FACTOR = 3; // Bei einem schwachen Anschlag muss der Ton um so viel mehr lauter geworden sein.
const MIN_MATCH = 0.25; // Klatschen und Klopfen erreichen meist weniger.
const MIN_MATCH_CERTAIN = 0.3;
const MIN_PROMINENCE = 14; // Dezibel über dem Rauschen
const MIN_RISE = 4; // Dezibel. So viel lauter müssen die Teiltöne mindestens werden.
const MIN_RISE_SAME_KEY = 2.5; // Dezibel. Klingt die Taste noch nach, fällt der Zuwachs kleiner aus.
const MIN_REPEAT_SECONDS = 0.09;

// Ein Klavierton bleibt auf seiner Höhe und wird langsam leiser. Sprache gleitet und schwankt.
const MAX_DRIFT = 25; // Cent
const MAX_DRIFT_CERTAIN = 14;
const MAX_FADE = 14; // Dezibel
const MAX_FADE_CERTAIN = 10;
const MAX_SWELL = 4; // Dezibel
const MIN_MARGIN_CERTAIN = 0.25;

/** Ein Anschlag, zu dem die Taste noch fehlt. Liegen zwei Anschläge sehr dicht beieinander, werden sie zusammengefasst. */
interface Attack {
  /** Bis hierhin klang nur Altes. */
  first: number;
  /** Ab hier ist der neue Ton vollständig da. */
  last: number;
  /** Zeitpunkt und Stärke des kräftigsten Anschlags. */
  onset: number;
  strength: number;
  attempts: number;
}

/**
 * Macht aus dem Mikrofonsignal eine Folge von Tönen. Jeder Anschlag ergibt höchstens einen Ton.
 *
 * Der Ablauf: Der Anschlagserkenner meldet, dass etwas Neues klingt. Knapp eine Zehntelsekunde später liegt genug
 * Signal vor, um die Taste zu bestimmen. Klingt nur ein älterer Ton nach oder war es bloß ein Geräusch, entsteht
 * kein Ereignis.
 */
export class NoteDetector {
  readonly sampleRate: number;
  /** Aktueller Pegel in Dezibel. */
  level = -120;

  private readonly history: SampleHistory;
  private readonly frames: SpectrumAnalyzer;
  private readonly hop: number;
  private readonly magnitudes: Float64Array;
  private readonly noise: NoiseFloor;
  private readonly onsets: OnsetDetector;
  private readonly tones: ToneAnalyzer;
  private readonly lead: number;
  private readonly hammer: number;
  private tuning: Tuning;
  private nextFrame: number;
  private pending: Attack | null = null;
  private last: { midi: number; onset: number } | null = null;
  /** Zum Prüfen: verworfene Anschläge. */
  onReject: ((onset: number, tone: Tone | null) => void) | null = null;

  constructor(sampleRate: number, settings: DetectorSettings = {}) {
    this.sampleRate = sampleRate;
    const frame = 2 ** Math.round(Math.log2(sampleRate * 0.043));
    this.hop = frame / 4;
    this.frames = new SpectrumAnalyzer(frame, sampleRate);
    this.magnitudes = new Float64Array(this.frames.bins);
    this.noise = new NoiseFloor(this.frames.bins, sampleRate / this.hop);
    this.onsets = new OnsetDetector(this.frames.binWidth, sampleRate / this.hop);
    this.tones = new ToneAnalyzer(frame * 2, sampleRate);
    this.lead = Math.round(sampleRate * LEAD_SECONDS);
    this.hammer = Math.round(sampleRate * HAMMER_SECONDS);
    this.history = new SampleHistory(frame * 12);
    this.nextFrame = frame;
    this.tuning = settings.tuning ?? new Tuning();
    this.noise.calibrate(settings.noise ?? null);
  }

  /** Pegel des Raums in Dezibel, wenn niemand spielt. */
  get noiseLevel(): number {
    return this.noise.level;
  }

  /** Nimmt den nächsten Abschnitt auf. Die Länge ist egal. */
  process(block: ArrayLike<number>): NoteEvent[] {
    const events: NoteEvent[] = [];
    for (let i = 0; i < block.length; i++) {
      this.history.push(block[i]);
      if (this.history.total < this.nextFrame) continue;
      this.nextFrame += this.hop;
      this.analyzeFrame();
      const event = this.resolve();
      if (event) events.push(event);
    }
    return events;
  }

  private analyzeFrame(): void {
    const { frames, magnitudes, history } = this;
    history.read(history.total - frames.windowSize, frames.samples);
    frames.magnitudes(magnitudes);
    this.level = this.levelOf(magnitudes);
    this.noise.update(magnitudes, this.level);
    if (this.onsets.update(magnitudes, this.noise.spectrum)) {
      const end = history.total - this.hop;
      this.addAttack(this.locate(end - frames.windowSize, end), this.onsets.peak);
    }
  }

  private addAttack(onset: number, strength: number): void {
    const { pending } = this;
    // Ein deutlicher Anschlag ersetzt einen schwachen, der war dann nur ein Geräusch kurz davor.
    if (!pending || (pending.strength < CLEAR_ATTACK && strength >= CLEAR_ATTACK)) {
      this.pending = { first: onset, last: onset, onset, strength, attempts: 0 };
      return;
    }
    pending.last = Math.max(pending.last, onset);
    pending.attempts = 0;
    if (strength > pending.strength) {
      pending.onset = onset;
      pending.strength = strength;
    }
  }

  /** Sucht im Ausschnitt den Moment, in dem das Signal am stärksten anschwillt. */
  private locate(from: number, to: number): number {
    const step = Math.round(this.sampleRate * 0.0027);
    const margin = 4 * step;
    const samples = new Float64Array(to - from + 2 * margin);
    this.history.read(from - margin, samples);
    const energy: number[] = [];
    for (let at = 1; at + step <= samples.length; at += step) {
      let sum = 1e-12;
      for (let i = at; i < at + step; i++) sum += (samples[i] - samples[i - 1]) ** 2;
      energy.push(sum);
    }
    let best = 4;
    let steepest = -Infinity;
    for (let i = 4; i + 2 < energy.length; i++) {
      const before = (energy[i - 4] + energy[i - 3] + energy[i - 2] + energy[i - 1]) / 4;
      const after = (energy[i] + energy[i + 1] + energy[i + 2]) / 3;
      const gain = Math.log(after / before) + 0.15 * Math.log(after);
      if (gain > steepest) {
        steepest = gain;
        best = i;
      }
    }
    return from - margin + best * step;
  }

  /** Ordnet dem offenen Anschlag eine Taste zu, sobald genug Signal vorliegt. */
  private resolve(): NoteEvent | null {
    const { pending } = this;
    if (!pending) return null;
    const weak = pending.strength < CLEAR_ATTACK;
    const start = pending.last + this.hammer + pending.attempts * this.hop * 2;
    // Bei einem schwachen Anschlag kurz warten, ob gleich der eigentliche kommt.
    if (this.history.total < start + this.tones.windowSize + (weak ? 4 * this.hop : 0)) return null;
    const tone = this.tones.analyze(this.history, pending.first - this.lead, start, this.noise.spectrum, this.frames.binWidth, this.tuning);
    if (!this.isNote(tone, pending)) {
      if (!weak && pending.attempts < MAX_RETRIES) pending.attempts++;
      else {
        this.pending = null;
        this.onReject?.(pending.onset, tone);
      }
      return null;
    }
    this.pending = null;
    this.last = { midi: tone.midi, onset: pending.onset };
    const nominal = midiOf(this.tuning.frequencyOf(tone.midi));
    return {
      midi: tone.midi,
      time: pending.onset / this.sampleRate,
      frequency: tone.frequency,
      cents: (midiOf(tone.frequency) - nominal) * 100,
      level: this.level,
      strength: pending.strength,
      certain: isCertain(tone),
      tone,
    };
  }

  /** Unterscheidet neue Töne von Nachklang und Geräuschen. */
  private isNote(tone: Tone | null, attack: Attack): tone is Tone {
    if (!tone || tone.match < MIN_MATCH || tone.prominence < MIN_PROMINENCE) return false;
    if (!isSteady(tone, MAX_DRIFT, MAX_FADE)) return false;
    const sameKey = this.last?.midi === tone.midi;
    if (sameKey && attack.onset - this.last!.onset < MIN_REPEAT_SECONDS * this.sampleRate) return false;
    const required = sameKey ? MIN_RISE_SAME_KEY : MIN_RISE;
    return tone.rise >= (attack.strength < CLEAR_ATTACK ? WEAK_FACTOR * required : required);
  }

  private levelOf(magnitudes: Float64Array): number {
    let power = 0;
    for (let k = Math.ceil(LOWEST_FREQUENCY / this.frames.binWidth); k < magnitudes.length; k++) power += magnitudes[k] ** 2;
    return decibels(Math.sqrt(power / 3)); // Das Hann-Fenster verteilt jeden Ton auf drei Werte, daher durch 1,5 und durch 2.
  }
}

function isSteady(tone: Tone, maxDrift: number, maxFade: number): boolean {
  return Math.abs(tone.drift) <= maxDrift && tone.decay >= -maxFade && tone.decay <= MAX_SWELL;
}

function isCertain(tone: Tone): boolean {
  return tone.match >= MIN_MATCH_CERTAIN && tone.margin >= MIN_MARGIN_CERTAIN && isSteady(tone, MAX_DRIFT_CERTAIN, MAX_FADE_CERTAIN);
}
