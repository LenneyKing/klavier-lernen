/** Hält den Bildschirm an, solange die Seite sichtbar ist. */
export class ScreenAwake {
  private wanted = false;
  private pending = false;
  private lock: WakeLockSentinel | null = null;

  constructor() {
    // Beim Wechsel in eine andere App gibt der Browser die Sperre frei, danach muss sie neu angefordert werden.
    // Safari erlaubt das nur kurz nach einem Fingertipp. Deshalb ist auch jeder Tipp ein neuer Versuch.
    document.addEventListener("visibilitychange", () => void this.request());
    document.addEventListener("click", () => void this.request());
  }

  /** Ob der Bildschirm gerade sicher anbleibt. */
  get active(): boolean {
    return this.lock !== null && !this.lock.released;
  }

  enable(): void {
    this.wanted = true;
    void this.request();
  }

  disable(): void {
    this.wanted = false;
    void this.lock?.release();
  }

  private async request(): Promise<void> {
    if (!this.wanted || this.active || this.pending || document.visibilityState !== "visible") return;
    this.pending = true;
    try {
      this.lock = await navigator.wakeLock.request("screen");
      if (!this.wanted) await this.lock.release();
    } catch {
      // Der Browser kennt das nicht oder lehnt ab, zum Beispiel im Stromsparmodus.
    }
    this.pending = false;
  }
}

export function canFullscreen(): boolean {
  return document.fullscreenEnabled;
}

/** Wechselt in den Vollbildmodus, möglichst im Querformat, oder wieder heraus. */
export async function toggleFullscreen(): Promise<void> {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return;
  }
  await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  // Das iPad kennt die Drehsperre nicht. Dort bleibt es bei der Lage, in der das Gerät steht.
  const orientation = screen.orientation as ScreenOrientation & { lock?: (type: string) => Promise<void> };
  await orientation.lock?.("landscape").catch(() => {});
}
