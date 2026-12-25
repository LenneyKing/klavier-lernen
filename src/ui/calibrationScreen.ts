import type { Listener } from "../audio/listener.ts";
import { type Calibration, median, RoomMeter, TUNING_KEYS, TuningMeter } from "../calibration.ts";
import type { NoiseProfile } from "../detection/noiseFloor.ts";
import type { NoteEvent } from "../detection/noteDetector.ts";
import { midiFromName, noteName } from "../detection/notes.ts";
import { element, find, type Screen } from "./dom.ts";
import { KeyboardView } from "./keyboard.ts";

/** Wo die Taste liegt, für jemanden, der sich auf dem Klavier noch nicht auskennt. */
const HOW_TO_FIND: Record<number, [string, string]> = {
  [midiFromName("C4")]: ["Spiele das mittlere C.", "Es liegt ungefähr in der Mitte, links neben zwei schwarzen Tasten."],
  [midiFromName("G4")]: ["Spiele das G rechts davon.", "Vom mittleren C sind es vier weiße Tasten nach rechts."],
  [midiFromName("C5")]: ["Spiele das nächste C rechts.", "Es sieht genauso aus wie das mittlere C, nur eine Oktave höher."],
  [midiFromName("G3")]: ["Spiele das G links vom mittleren C.", "Vom mittleren C sind es drei weiße Tasten nach links."],
  [midiFromName("C3")]: ["Spiele das nächste C links.", "Es liegt eine Oktave unter dem mittleren C."],
};
const QUIET_PIANO = 15; // Dezibel über dem Raum. Darunter gehen leise Töne im Rauschen unter.

/** Misst erst die Lautstärke des Raums und dann die Stimmung des Klaviers. */
export function calibrationScreen(options: {
  listener: Listener;
  onDone: (calibration: Calibration) => void;
  onSkip: () => void;
}): Screen {
  const { listener } = options;
  const screen = element(`
    <main class="screen calibration">
      <section class="task">
        <p class="step"></p>
        <h1 class="instruction"></h1>
        <p class="hint"></p>
        <div class="progress"><i></i></div>
      </section>
      <p class="feedback" role="status"></p>
      <div class="keyboard-slot"></div>
      <footer class="bar"><nav class="actions"><button class="plain" type="button">Überspringen</button></nav></footer>
    </main>`);
  const text = (selector: string, value: string) => (find(screen, selector).textContent = value);
  const keyboard = new KeyboardView(midiFromName("C3"), midiFromName("C6"));
  find(screen, ".keyboard-slot").append(keyboard.element);
  const button = find<HTMLButtonElement>(screen, "button");
  let proceed = options.onSkip;
  button.addEventListener("click", () => proceed());

  function measureRoom(): void {
    text(".step", "Schritt 1 von 2");
    text(".instruction", "Sei bitte kurz still.");
    text(".hint", "Ich messe drei Sekunden lang, wie laut der Raum ist.");
    const meter = new RoomMeter(listener.microphone.sampleRate / 512);
    const bar = find(screen, ".progress i");
    listener.events = {
      level(level) {
        const room = meter.add(level);
        bar.style.width = `${100 * meter.progress}%`;
        if (room) measureTuning(room);
      },
    };
  }

  function measureTuning(room: NoiseProfile & { restless: boolean }): void {
    find(screen, ".progress").hidden = true;
    if (room.restless) text(".feedback", "Der Raum ist unruhig. Es geht trotzdem, nur leise Töne könnten untergehen.");
    const meter = new TuningMeter();
    const levels: number[] = [];
    const ask = () => {
      const key = meter.next;
      if (key === null) {
        finish(room, meter, median(levels));
        return;
      }
      const [instruction, hint] = HOW_TO_FIND[key];
      text(".step", `Schritt 2 von 2, Taste ${Math.min(TUNING_KEYS.length, meter.points.length + 1)} von ${TUNING_KEYS.length}`);
      text(".instruction", instruction);
      text(".hint", hint);
      keyboard.mark("target", [key]);
    };
    listener.events = {
      note(note: NoteEvent) {
        const key = meter.next;
        if (key === null) return;
        const reading = meter.add(note);
        keyboard.mark("played", reading === "accepted" ? [key] : []);
        keyboard.mark("unsure", reading === "otherKey" ? [note.midi] : []);
        if (reading === "accepted") {
          levels.push(note.level);
          text(".feedback", `${noteName(key)} ist angekommen.`);
        } else if (reading === "otherKey") text(".feedback", `Das klang nach ${noteName(note.midi)}. Gesucht ist ${noteName(key)}.`);
        else text(".feedback", "Das war nicht klar zu hören. Spiele die Taste bitte noch einmal, etwas kräftiger.");
        ask();
      },
    };
    ask();
  }

  function finish(room: NoiseProfile, meter: TuningMeter, pianoLevel: number): void {
    listener.events = {};
    keyboard.mark("target", []);
    keyboard.mark("played", []);
    const cents = Math.round(median(meter.points.map((point) => point.cents)));
    const tuned = Math.abs(cents) < 5 ? "Dein Klavier ist gestimmt wie üblich." : `Dein Klavier klingt im Schnitt ${Math.abs(cents)} Cent ${cents < 0 ? "tiefer" : "höher"} als üblich. Das rechne ich ab jetzt mit ein.`;
    text(".step", "Fertig");
    text(".instruction", "Alles eingestellt.");
    text(".hint", tuned);
    const tooQuiet = pianoLevel - room.level < QUIET_PIANO;
    text(".feedback", tooQuiet ? "Das Klavier kommt nur leise an. Stell das Gerät näher heran und kalibriere dann noch einmal." : "");
    button.className = "primary";
    button.textContent = "Weiter";
    proceed = () => options.onDone({ noise: { level: room.level }, tuning: [...meter.points], date: new Date().toISOString() });
  }

  measureRoom();
  return { element: screen, leave: () => (listener.events = {}) };
}
