import { element, find, type Screen } from "./dom.ts";

/** Erster Bildschirm. Das Mikrofon darf nur nach einem Fingertipp starten. */
export function startScreen(options: { version: string; problem: string | null; onStart: () => Promise<void> }): Screen {
  const screen = element(`
    <main class="screen start">
      <div class="start-text">
        <h1>Klavier lernen</h1>
        <p class="lead">Stell das Gerät aufs Notenpult und starte das Mikrofon. Beim ersten Mal fragt der Browser, ob er es benutzen darf.</p>
        <p class="problem" role="alert" hidden></p>
        <button class="primary large" type="button">Mikrofon starten</button>
        <p class="small">Der Ton wird nur auf diesem Gerät ausgewertet. Es wird nichts aufgenommen und nichts verschickt.</p>
      </div>
      <p class="version small"></p>
    </main>`);
  find(screen, ".version").textContent = `Version ${options.version}`;
  const problem = find(screen, ".problem");
  problem.hidden = !options.problem;
  problem.textContent = options.problem;
  find(screen, ".lead").hidden = options.problem !== null;
  const button = find<HTMLButtonElement>(screen, "button");
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Mikrofon startet …";
    await options.onStart();
  });
  return { element: screen };
}

/** Erklärt, warum das Mikrofon nicht startet und was hilft. */
export function microphoneProblem(error: unknown): string {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
      return "Der Browser darf das Mikrofon nicht benutzen. Tippe auf das Symbol neben der Adresse, erlaube dort das Mikrofon und lade die Seite neu. Auf dem iPad gibt es den Schalter auch in den Einstellungen bei Safari unter „Mikrofon“.";
    case "NotFoundError":
      return "Dieses Gerät meldet kein Mikrofon.";
    case "NotReadableError":
      return "Das Mikrofon ist gerade belegt. Schließe andere Apps, die es benutzen, und versuch es noch einmal.";
    case "NotSupportedError":
      return "Dieser Browser gibt das Mikrofon hier nicht frei. Öffne die Seite mit https in Chrome oder Safari.";
    default:
      return `Das Mikrofon startet nicht (${error instanceof Error ? error.message : String(error)}). Lade die Seite neu und versuch es noch einmal.`;
  }
}
