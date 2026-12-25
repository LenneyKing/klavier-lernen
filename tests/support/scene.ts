import { renderPianoTone, type ToneOptions } from "./pianoTone.ts";
import { seededNormal } from "./random.ts";

/** Ein Anschlag in einer Testszene. Zeiten in Sekunden. */
export interface SceneNote extends ToneOptions {
  time: number;
  midi: number;
  /** So lange bleibt die Taste unten. Danach dämpft das Klavier den Ton. */
  duration?: number;
}

/** Raum und Mikrofon. Pegel in Dezibel, 0 ist Vollausschlag. */
export interface SceneOptions {
  sampleRate?: number;
  seconds?: number;
  /** Rauschen des Raums. */
  noiseDb?: number;
  /** Netzbrummen bei 50 Hz mit Obertönen, etwa von einem Kühlschrank. */
  humDb?: number;
  /** Handymikrofone hören tiefe Töne kaum. Unterhalb dieser Frequenz fällt der Pegel um 12 dB pro Oktave. */
  highpassHz?: number;
  /** Nachhall des Zimmers in Sekunden, bis er um 60 dB abgeklungen ist. */
  reverbSeconds?: number;
  gain?: number;
  seed?: number;
  /** Eigene Tonquelle, zum Beispiel echte Aufnahmen. */
  source?: (note: SceneNote, seconds: number, sampleRate: number) => Float32Array;
}

/** Mischt Anschläge, Nachklang, Raum und Rauschen zu dem, was ein Mikrofon hören würde. */
export function renderScene(notes: SceneNote[], options: SceneOptions = {}): Float32Array {
  const { sampleRate = 48_000, noiseDb = -65, humDb, highpassHz, reverbSeconds, gain = 1, seed = 1 } = options;
  const source = options.source ?? ((note, seconds, rate) => renderPianoTone(note.midi, seconds, rate, note));
  const ends = notes.map((note) => note.time + (note.duration ?? 1) + 0.6);
  const seconds = options.seconds ?? Math.max(1, ...ends);
  const mix = new Float32Array(Math.round(seconds * sampleRate));

  for (const [index, note] of notes.entries()) {
    const held = note.duration ?? 1;
    const damping = damperSeconds(note.midi);
    const tone = source({ seed: seed * 1000 + index, ...note }, held + 6 * damping, sampleRate);
    const start = Math.round(note.time * sampleRate);
    const release = Math.round(held * sampleRate);
    for (let i = 0; i < tone.length && start + i < mix.length; i++) {
      const damper = i < release ? 1 : Math.exp(-(i - release) / (damping * sampleRate));
      mix[start + i] += gain * tone[i] * damper;
    }
  }
  if (reverbSeconds) addReverb(mix, reverbSeconds, sampleRate, seed);
  if (highpassHz) for (let pass = 0; pass < 2; pass++) highpass(mix, highpassHz, sampleRate);
  addNoise(mix, noiseDb, seed);
  if (humDb !== undefined) {
    const amplitude = 10 ** (humDb / 20) * Math.SQRT2;
    for (let i = 0; i < mix.length; i++) {
      const phase = (2 * Math.PI * 50 * i) / sampleRate;
      mix[i] += amplitude * (Math.sin(phase) + 0.5 * Math.sin(2 * phase + 1) + 0.4 * Math.sin(3 * phase + 2));
    }
  }
  return mix;
}

/** Tiefe Saiten brauchen länger, bis der Dämpfer sie zur Ruhe bringt. Ganz oben gibt es keine Dämpfer. */
function damperSeconds(midi: number): number {
  return midi > 88 ? 0.6 : 0.035 + 0.09 * 2 ** (-(midi - 36) / 18);
}

/** Rosa Rauschen: in tiefen Lagen lauter, so wie in echten Zimmern. */
export function addNoise(mix: Float32Array, db: number, seed: number): void {
  const normal = seededNormal(seed * 31 + 7);
  const state = [0, 0, 0];
  const noise = new Float32Array(mix.length);
  let energy = 0;
  for (let i = 0; i < mix.length; i++) {
    const white = normal();
    state[0] = 0.99765 * state[0] + white * 0.099046;
    state[1] = 0.963 * state[1] + white * 0.2965164;
    state[2] = 0.57 * state[2] + white * 1.0526913;
    noise[i] = state[0] + state[1] + state[2] + white * 0.1848;
    energy += noise[i] * noise[i];
  }
  const scale = 10 ** (db / 20) / Math.sqrt(energy / mix.length);
  for (let i = 0; i < mix.length; i++) mix[i] += scale * noise[i];
}

function highpass(mix: Float32Array, cutoff: number, sampleRate: number): void {
  const a = 1 / (1 + (2 * Math.PI * cutoff) / sampleRate);
  let previousIn = 0;
  let previousOut = 0;
  for (let i = 0; i < mix.length; i++) {
    const value = a * (previousOut + mix[i] - previousIn);
    previousIn = mix[i];
    previousOut = value;
    mix[i] = value;
  }
}

/** Einfacher Nachhall aus vier Kammfiltern und zwei Allpässen nach Schroeder. */
function addReverb(mix: Float32Array, seconds: number, sampleRate: number, seed: number): void {
  const dry = mix.slice();
  const wet = new Float32Array(mix.length);
  for (const milliseconds of [29.7, 37.1, 41.1, 43.7]) {
    const delay = Math.round(((milliseconds + (seed % 5)) * sampleRate) / 1000);
    const feedback = 10 ** ((-3 * delay) / sampleRate / seconds);
    const line = new Float32Array(delay);
    for (let i = 0, at = 0; i < dry.length; i++, at = (at + 1) % delay) {
      const out = line[at];
      line[at] = dry[i] + out * feedback;
      wet[i] += out / 4;
    }
  }
  for (const milliseconds of [5, 1.7]) {
    const delay = Math.round((milliseconds * sampleRate) / 1000);
    const line = new Float32Array(delay);
    for (let i = 0, at = 0; i < wet.length; i++, at = (at + 1) % delay) {
      const delayed = line[at];
      const value = wet[i] + 0.7 * delayed;
      line[at] = value;
      wet[i] = delayed - 0.7 * value;
    }
  }
  for (let i = 0; i < mix.length; i++) mix[i] = dry[i] + 0.35 * wet[i];
}
