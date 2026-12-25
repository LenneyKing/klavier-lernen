import { inharmonicity } from "../../src/detection/tuning.ts";
import { seededNormal, seededRandom } from "./random.ts";

/** Eigenschaften eines künstlichen Klaviertons. Ohne Angaben klingt er wie ein gestimmtes Klavier. */
export interface ToneOptions {
  /** Anschlagstärke von 0 (kaum hörbar) bis 1 (sehr laut). */
  velocity?: number;
  /** Verstimmung in Hundertstel Halbtönen. */
  cents?: number;
  /** Ändert die Stärke einzelner Teiltöne in Dezibel, Schlüssel ist die Nummer des Teiltons (1 = Grundton). */
  partialDb?: Record<number, number>;
  seed?: number;
}

/** Der Hammer trifft die Saite bei etwa einem Achtel ihrer Länge. Deshalb fehlt der achte Teilton fast ganz. */
const HAMMER_POSITION = 0.12;

/**
 * Erzeugt einen Klavierton: verschobene Obertöne, zwei leicht verstimmte Saiten (Schwebung), schnelles und
 * langsames Abklingen und das Klopfen des Hammers.
 *
 * Wie stark die Obertöne sind, wurde mit Aufnahmen zweier echter Klaviere abgeglichen.
 */
export function renderPianoTone(midi: number, seconds: number, sampleRate: number, options: ToneOptions = {}): Float32Array {
  const { velocity = 0.6, cents = 0, partialDb = {}, seed = midi } = options;
  const random = seededRandom(seed * 7919 + 17);
  const length = Math.round(seconds * sampleRate);
  const tone = new Float32Array(length);
  const base = 440 * 2 ** ((midi - 69 + cents / 100) / 12);
  const stiffness = inharmonicity(midi);
  const loudness = 0.05 * 10 ** (velocity * 1.3);

  // Laut gespielt klingt ein Klavier heller: Die Obertöne fallen dann langsamer ab.
  const rolloff = 20 - 12 * velocity; // Dezibel pro Oktave oberhalb von 500 Hz, ab 2000 Hz doppelt so viel
  const treble = (frequency: number) =>
    -rolloff * (Math.max(0, Math.log2(frequency / 500)) + Math.max(0, Math.log2(frequency / 2000)));
  for (let n = 1; n <= 40; n++) {
    const frequency = n * base * Math.sqrt(1 + stiffness * n * n);
    if (frequency > Math.min(10_000, sampleRate * 0.45)) break;
    let db = -7 * Math.log2(n) + (random() - 0.5) * 10;
    db += 20 * Math.log10(Math.abs(Math.sin(Math.PI * n * HAMMER_POSITION)) + 0.03);
    db += treble(frequency) - treble(base);
    if (frequency < 130) db -= 16 * Math.log2(130 / frequency); // Der Resonanzboden strahlt tiefe Töne kaum ab.
    db += partialDb[n] ?? 0;
    const amplitude = loudness * 10 ** (db / 20);

    const fast = 0.12 + 0.9 * 2 ** (-(midi - 40) / 14) / (1 + 0.35 * n);
    const beat = 0.15 + 0.5 * random(); // Hertz zwischen den Saiten
    addString(tone, 0.6 * amplitude, frequency / sampleRate, 2 * Math.PI * random(), fast * sampleRate);
    addString(tone, 0.4 * amplitude, (frequency + beat) / sampleRate, 2 * Math.PI * random(), fast * sampleRate);
  }

  // Der Hammer setzt den Ton in etwa zwei Millisekunden in Bewegung und klopft dabei.
  const attack = Math.max(1, Math.round(0.002 * sampleRate));
  for (let i = 0; i < Math.min(attack, length); i++) tone[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
  const normal = seededNormal(seed * 104729 + 3);
  let knock = 0;
  for (let i = 0; i < Math.min(length, 0.06 * sampleRate); i++) {
    knock += 0.25 * (normal() - knock);
    tone[i] += 0.35 * loudness * knock * Math.exp(-i / (0.008 * sampleRate));
  }
  return tone;
}

/** Addiert eine abklingende Schwingung. `turns` sind Umdrehungen und `decay` die Abklingzeit, beides in Messpunkten. */
function addString(tone: Float32Array, amplitude: number, turns: number, phase: number, decay: number): void {
  // Drehung Schritt für Schritt statt eines Sinus je Messpunkt, das ist viel schneller.
  const cos = Math.cos(2 * Math.PI * turns);
  const sin = Math.sin(2 * Math.PI * turns);
  const fastStep = Math.exp(-1 / decay);
  const slowStep = Math.exp(-1 / (5 * decay));
  let x = Math.cos(phase);
  let y = Math.sin(phase);
  let fast = 0.75 * amplitude;
  let slow = 0.25 * amplitude;
  for (let i = 0; i < tone.length; i++) {
    tone[i] += (fast + slow) * y;
    const next = x * cos - y * sin;
    y = x * sin + y * cos;
    x = next;
    fast *= fastStep;
    slow *= slowStep;
  }
}
