import type { Listener } from "../audio/listener.ts";
import type { Calibration } from "../calibration.ts";
import type { NoteEvent } from "../detection/noteDetector.ts";
import { MIDDLE_C, midiFromName, noteName, octaveOf, pitchName } from "../detection/notes.ts";
import { buildReport, type LogEntry, signed, type StepResult, summary } from "../report.ts";
import { canFullscreen, type ScreenAwake, toggleFullscreen } from "../screen.ts";
import { TEST_STEPS } from "../testRun.ts";
import { element, find, type Screen } from "./dom.ts";
import { KeyboardView } from "./keyboard.ts";

const QUIETEST = -75; // Dezibel, linkes Ende der Anzeige
const LOUDEST = -5;
const RECENT_NOTES = 12;
const MAX_LOG = 400;

/** Zeigt, was das Mikrofon hört: Ton, Stimmung, Lautstärke und Anschläge. Ein Testablauf führt durch alles Wichtige. */
export function testScreen(options: {
  listener: Listener;
  calibration: Calibration | null;
  awake: ScreenAwake;
  version: string;
  onCalibrate: () => void;
}): Screen {
  const { listener, calibration, awake } = options;
  const screen = element(`
    <main class="screen test">
      <section class="note">
        <p class="note-name">–</p>
        <p class="note-hint">Spiele einen Ton.</p>
      </section>
      <section class="gauges">
        <div>
          <h2>Stimmung <output class="cents-value"></output></h2>
          <div class="cents-scale"><i class="cents-good"></i><i class="cents-needle" hidden></i></div>
        </div>
        <div>
          <h2>Lautstärke <output class="level-value"></output></h2>
          <div class="level-track"><i class="level-bar"></i><i class="level-room" title="Raum"></i></div>
        </div>
        <div>
          <h2>Anschläge <output class="attack-count">0</output></h2>
          <p class="recent"><span></span></p>
        </div>
      </section>
      <div class="keyboard-slot"></div>
      <footer class="bar free">
        <p class="status" role="status"></p>
        <nav class="actions">
          <button class="plain reset" type="button">Auf null</button>
          <button class="plain calibrate" type="button">Kalibrieren</button>
          <button class="plain fullscreen" type="button">Vollbild</button>
          <button class="plain copy" type="button">Messwerte kopieren</button>
          <button class="primary run" type="button">Testablauf</button>
        </nav>
      </footer>
      <footer class="bar guided" hidden>
        <div class="guide">
          <p class="small guide-step"></p>
          <p class="guide-instruction"></p>
        </div>
        <p class="guide-result" role="status"></p>
        <nav class="actions">
          <button class="plain again" type="button">Nochmal</button>
          <button class="primary next" type="button">Weiter</button>
          <button class="plain close" type="button">Schließen</button>
          <button class="primary copy" type="button">Messwerte kopieren</button>
        </nav>
      </footer>
      <dialog class="report">
        <p>Der Browser lässt das Kopieren nicht zu. Markiere den Text und kopiere ihn selbst.</p>
        <textarea readonly rows="8"></textarea>
        <form method="dialog"><button class="primary">Schließen</button></form>
      </dialog>
    </main>`);
  const show = (selector: string, value: string) => (find(screen, selector).textContent = value);
  const hide = (selector: string, hidden: boolean) => (find(screen, selector).hidden = hidden);
  const onClick = (selector: string, action: () => void) => {
    for (const button of screen.querySelectorAll(selector)) button.addEventListener("click", action);
  };

  let log: LogEntry[] = [];
  let results: StepResult[] = [];
  let running = false; // Läuft gerade der Testablauf?
  let count = 0;
  let keyboard = new KeyboardView(21, 108);
  let level = -120;
  let frame = 0;
  find(screen, ".keyboard-slot").append(keyboard.element);

  listener.events = {
    note(note) {
      count++;
      remember({ note });
      if (running) results.at(-1)?.heard.push(note);
      showNote(note);
      if (running) showProgress();
    },
    rejected: (time, tone) => remember({ rejected: tone, time }),
    level: (value) => (level = value),
  };

  function remember(entry: LogEntry): void {
    log.push(entry);
    if (log.length > MAX_LOG) log.shift();
  }

  function showNote(note: NoteEvent): void {
    const octave = document.createElement("span");
    octave.className = "octave";
    octave.textContent = String(octaveOf(note.midi));
    find(screen, ".note-name").replaceChildren(pitchName(note.midi), octave);
    const parts = [note.midi === MIDDLE_C ? "mittleres C" : "", `${Math.round(note.frequency)} Hz`, note.certain ? "" : "unsicher"];
    show(".note-hint", parts.filter(Boolean).join(" · "));
    find(screen, ".note").classList.toggle("unsure", !note.certain);
    const cents = Math.round(note.cents);
    show(".cents-value", `${signed(cents)} Cent`);
    const needle = find(screen, ".cents-needle");
    needle.hidden = false;
    needle.style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
    keyboard.mark("played", note.certain ? [note.midi] : []);
    keyboard.mark("unsure", note.certain ? [] : [note.midi]);
    showCount();
  }

  function showCount(): void {
    const notes = log.flatMap((entry) => ("note" in entry ? [entry.note] : []));
    show(".attack-count", String(count));
    show(".recent span", notes.slice(-RECENT_NOTES).map((note) => noteName(note.midi) + (note.certain ? "" : "?")).join(" "));
  }

  function reset(): void {
    log = [];
    count = 0;
    show(".note-name", "–");
    show(".note-hint", "Spiele einen Ton.");
    show(".cents-value", "");
    hide(".cents-needle", true);
    find(screen, ".note").classList.remove("unsure");
    keyboard.mark("played", []);
    keyboard.mark("unsure", []);
    showCount();
  }

  /** Pegel und Status ändern sich ständig. Ein Durchgang je Bild genügt. */
  function animate(): void {
    const position = (value: number) => `${100 * Math.max(0, Math.min(1, (value - QUIETEST) / (LOUDEST - QUIETEST)))}%`;
    find(screen, ".level-bar").style.width = position(level);
    find(screen, ".level-room").style.left = position(listener.noiseLevel);
    show(".level-value", `${Math.round(Math.max(-120, level))} dB`.replace("-", "−"));
    frame = requestAnimationFrame(animate);
  }

  /** Nennt nur, was stört. Läuft alles, bleibt die Zeile leer. */
  function showStatus(): void {
    const problems: string[] = [];
    if (Object.values(listener.microphone.filters).includes(true)) problems.push("Der Browser filtert den Klang noch.");
    if (!awake.active) problems.push("Der Bildschirm kann ausgehen.");
    if (!calibration) problems.push("Noch nicht kalibriert.");
    show(".status", problems.join(" "));
  }

  // Testablauf

  function startRun(): void {
    results = [];
    reset();
    replaceKeyboard(new KeyboardView(midiFromName("C3"), midiFromName("C6")));
    hide(".free", true);
    hide(".guided", false);
    hide(".guided .again", false);
    hide(".guided .next", false);
    hide(".guided .close", true);
    hide(".guided .copy", true);
    nextStep();
  }

  function nextStep(): void {
    running = results.length < TEST_STEPS.length;
    if (running) {
      results.push({ step: TEST_STEPS[results.length], heard: [] });
      showStep();
    } else finishRun();
  }

  function showStep(): void {
    const { step } = results.at(-1)!;
    show(".guide-step", `Test ${results.length} von ${TEST_STEPS.length}`);
    show(".guide-instruction", step.instruction);
    keyboard.mark("target", step.expected);
    keyboard.mark("played", []);
    keyboard.mark("unsure", []);
    showProgress();
  }

  function showProgress(): void {
    const result = results.at(-1)!;
    show(".guide-result", result.heard.length === 0 ? "" : summary(result));
  }

  function finishRun(): void {
    show(".guide-step", "Testablauf fertig");
    show(".guide-instruction", "Kopiere die Messwerte und füge sie in den Chat ein.");
    show(".guide-result", "");
    hide(".guided .again", true);
    hide(".guided .next", true);
    hide(".guided .close", false);
    hide(".guided .copy", false);
  }

  function closeRun(): void {
    replaceKeyboard(new KeyboardView(21, 108));
    hide(".guided", true);
    hide(".free", false);
  }

  function replaceKeyboard(next: KeyboardView): void {
    keyboard.element.replaceWith(next.element);
    keyboard = next;
  }

  async function copy(): Promise<void> {
    const text = buildReport({
      version: options.version,
      date: new Date(),
      browser: navigator.userAgent,
      window: `${innerWidth} × ${innerHeight}, Pixelverhältnis ${devicePixelRatio.toLocaleString("de-DE")}`,
      microphone: listener.microphone,
      calibration,
      noiseLevel: listener.noiseLevel,
      load: listener.load,
      steps: results,
      log,
    });
    const label = (value: string) => screen.querySelectorAll(".copy").forEach((button) => (button.textContent = value));
    try {
      await navigator.clipboard.writeText(text);
      label("Kopiert");
      setTimeout(() => label("Messwerte kopieren"), 2000);
    } catch {
      const area = find<HTMLTextAreaElement>(screen, "textarea");
      area.value = text;
      find<HTMLDialogElement>(screen, "dialog").showModal();
      area.select();
    }
  }

  onClick(".reset", reset);
  onClick(".calibrate", options.onCalibrate);
  onClick(".copy", () => void copy());
  onClick(".run", startRun);
  onClick(".next", nextStep);
  onClick(".close", closeRun);
  onClick(".again", () => {
    results.at(-1)!.heard = [];
    showStep();
  });
  onClick(".fullscreen", () => void toggleFullscreen().catch(() => {}));
  hide(".fullscreen", !canFullscreen());

  showStatus();
  const statusTimer = setInterval(showStatus, 2000);
  animate();
  return {
    element: screen,
    leave() {
      listener.events = {};
      cancelAnimationFrame(frame);
      clearInterval(statusTimer);
    },
  };
}
