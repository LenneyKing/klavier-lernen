/** Hält den Bildschirm an, solange die Seite sichtbar ist. Liefert, ob das gerade klappt. */
export class ScreenAwake {
  active = false;
  private wanted = false;

  constructor() {
    // Beim Wechsel in eine andere App gibt der Browser die Sperre frei. Danach muss sie neu angefordert werden.
    document.addEventListener("visibilitychange", () => {
      if (this.wanted && document.visibilityState === "visible") void this.enable();
    });
  }

  async enable(): Promise<void> {
    this.wanted = true;
    if (this.active || !("wakeLock" in navigator)) return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      this.active = true;
      lock.addEventListener("release", () => (this.active = false));
    } catch {
      this.active = false; // Zum Beispiel im Stromsparmodus.
    }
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
