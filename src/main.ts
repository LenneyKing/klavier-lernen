import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "./styles/main.css";
import { Listener } from "./audio/listener.ts";
import type { Calibration } from "./calibration.ts";
import { enableOffline } from "./offline/register.ts";
import { ScreenAwake } from "./screen.ts";
import { load, save } from "./storage.ts";
import { calibrationScreen } from "./ui/calibrationScreen.ts";
import { element, find, type Screen } from "./ui/dom.ts";
import { microphoneProblem, startScreen } from "./ui/startScreen.ts";
import { testScreen } from "./ui/testScreen.ts";

const app = find(document, "#app");
const awake = new ScreenAwake();
const pause = element(`
  <div class="pause" role="alertdialog" aria-label="Mikrofon angehalten" hidden>
    <p>Das Mikrofon macht Pause.</p>
    <button class="primary large" type="button">Weiter zuhören</button>
  </div>`);
let current: Screen | null = null;
let listener: Listener | null = null;

/** Wechselt den Bildschirm. Erst räumt der alte auf, dann entsteht der neue, denn beide benutzen dasselbe Mikrofon. */
function open(create: () => Screen): void {
  current?.leave?.();
  current = create();
  app.replaceChildren(current.element, pause);
}

function showStart(problem: string | null = null): void {
  open(() => startScreen({ version: __APP_VERSION__, problem, onStart: start }));
}

async function start(): Promise<void> {
  // Noch vor der Frage nach dem Mikrofon, denn Safari erlaubt das nur kurz nach dem Fingertipp.
  awake.enable();
  try {
    listener = await Listener.open((running) => (pause.hidden = running || !listener));
  } catch (error) {
    awake.disable();
    showStart(microphoneProblem(error));
    return;
  }
  // Lief das Mikrofon nicht von selbst an, hilft ein weiterer Fingertipp.
  pause.hidden = listener.microphone.running;
  const calibration = load<Calibration>("calibration");
  if (calibration) showTest(calibration);
  else showCalibration(null);
}

function showCalibration(previous: Calibration | null): void {
  listener!.calibrate(null);
  open(() =>
    calibrationScreen({
      listener: listener!,
      onDone(calibration) {
        save("calibration", calibration);
        showTest(calibration);
      },
      onSkip: () => showTest(previous),
    }),
  );
}

function showTest(calibration: Calibration | null): void {
  listener!.calibrate(calibration);
  open(() =>
    testScreen({ listener: listener!, calibration, awake, version: __APP_VERSION__, onCalibrate: () => showCalibration(calibration) }),
  );
}

find(pause, "button").addEventListener("click", async () => {
  await listener?.microphone.resume();
  if (!listener || listener.microphone.running) return;
  // Hat der Browser das Mikrofon ganz weggenommen, hilft nur ein neuer Zugriff.
  listener.microphone.close();
  listener = null;
  pause.hidden = true;
  await start();
});

showStart();
void enableOffline(() => listener !== null);
