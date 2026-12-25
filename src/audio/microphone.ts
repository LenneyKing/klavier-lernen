import workletUrl from "./captureWorklet.ts?worker&url";

/** Klangfilter, die Browser für Telefonate einschalten. Fürs Klavier stören sie. */
const FILTERS = ["echoCancellation", "noiseSuppression", "autoGainControl"] as const;
export type Filter = (typeof FILTERS)[number];

/** true: noch an, false: aus, null: Der Browser macht dazu keine Angabe. */
export type FilterStates = Record<Filter, boolean | null>;

export interface MicrophoneCallbacks {
  onSamples(samples: Float32Array): void;
  /** Das Mikrofon wurde unterbrochen (false) oder läuft wieder (true). */
  onRunning(running: boolean): void;
}

/** Liefert den Ton des Mikrofons. Er wird nur an die Tonerkennung gereicht, weder gespeichert noch verschickt. */
export class Microphone {
  readonly label: string;
  readonly sampleRate: number;
  readonly filters: FilterStates;

  private readonly stream: MediaStream;
  private readonly track: MediaStreamTrack;
  private readonly context: AudioContext;
  /** Hält die Audio-Kette fest. Manche Browser räumen sie sonst nach einer Weile weg. */
  private readonly nodes: AudioNode[];
  private readonly callbacks: MicrophoneCallbacks;
  private readonly checkOnReturn = () => void this.resume();

  private constructor(stream: MediaStream, context: AudioContext, nodes: AudioNode[], callbacks: MicrophoneCallbacks) {
    this.stream = stream;
    this.track = stream.getAudioTracks()[0];
    this.context = context;
    this.nodes = nodes;
    this.callbacks = callbacks;
    this.label = this.track.label;
    this.sampleRate = context.sampleRate;
    const settings = this.track.getSettings();
    this.filters = Object.fromEntries(FILTERS.map((name) => [name, toBoolean(settings[name])])) as FilterStates;

    for (const event of ["ended", "mute", "unmute"]) this.track.addEventListener(event, this.report);
    context.addEventListener("statechange", this.report);
    document.addEventListener("visibilitychange", this.checkOnReturn);
  }

  /** Fragt nach dem Mikrofon und startet es. Muss durch einen Fingertipp ausgelöst werden. */
  static async open(callbacks: MicrophoneCallbacks): Promise<Microphone> {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("Kein Zugriff auf das Mikrofon möglich", "NotSupportedError");
    const wanted = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false, channelCount: 1 };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: wanted });
    let context: AudioContext | null = null;
    try {
      const track = stream.getAudioTracks()[0];
      await insistOnFiltersOff(track, wanted);
      // Erst jetzt, denn das iPad legt die Abtastrate manchmal erst fest, wenn das Mikrofon läuft.
      context = new AudioContext({ latencyHint: "interactive" });
      await context.audioWorklet.addModule(workletUrl);
      const capture = new AudioWorkletNode(context, "capture");
      capture.port.onmessage = (message: MessageEvent<Float32Array>) => callbacks.onSamples(message.data);
      // Manche Browser rechnen nur, was am Lautsprecher ankommt. Deshalb geht der Ton stumm geschaltet dorthin.
      const mute = new GainNode(context, { gain: 0 });
      const source = context.createMediaStreamSource(stream);
      source.connect(capture).connect(mute).connect(context.destination);
      const microphone = new Microphone(stream, context, [source, capture, mute], callbacks);
      await microphone.resume();
      return microphone;
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      void context?.close();
      throw error;
    }
  }

  get running(): boolean {
    return this.context.state === "running" && this.track.readyState === "live" && !this.track.muted;
  }

  /** Setzt nach einer Unterbrechung fort, etwa nach einem Anruf oder dem Wechsel in eine andere App. */
  async resume(): Promise<void> {
    if (document.visibilityState === "hidden") return;
    if (this.context.state !== "running" && this.context.state !== "closed") {
      // Ohne Fingertipp darf der Browser das ablehnen oder einfach nicht antworten. Dann fragt die Seite nach.
      await Promise.race([this.context.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 500))]);
    }
    this.report();
  }

  /** Gibt das Mikrofon frei. */
  close(): void {
    document.removeEventListener("visibilitychange", this.checkOnReturn);
    this.context.removeEventListener("statechange", this.report);
    for (const track of this.stream.getTracks()) track.stop();
    for (const node of this.nodes) node.disconnect();
    void this.context.close();
  }

  private readonly report = () => this.callbacks.onRunning(this.running);
}

/** Bleibt ein Filter trotz der Bitte an, wird er noch einmal ausdrücklich abgelehnt. Nicht jeder Browser folgt. */
async function insistOnFiltersOff(track: MediaStreamTrack, wanted: MediaTrackConstraints): Promise<void> {
  const settings = track.getSettings();
  for (const name of FILTERS) {
    if (toBoolean(settings[name]) !== true) continue;
    await track.applyConstraints({ ...wanted, [name]: { exact: false } }).catch(() => {});
  }
}

/** Neuere Browser nennen statt „an“ auch, welche Art von Echo-Unterdrückung läuft. */
function toBoolean(setting: unknown): boolean | null {
  return setting === undefined ? null : Boolean(setting);
}
