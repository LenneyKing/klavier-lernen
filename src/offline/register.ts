import { element, find } from "../ui/dom.ts";

/**
 * Speichert die Seite auf dem Gerät, damit sie ohne Internet läuft.
 *
 * Gibt es eine neue Version, wird sie sofort übernommen. Während das Mikrofon läuft, erscheint nur ein Hinweis.
 */
export async function enableOffline(isBusy: () => boolean): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const hadVersion = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadVersion) location.reload();
  });
  try {
    const registration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
    const offer = (worker: ServiceWorker | null) => {
      if (!worker || !hadVersion) return;
      const activate = () => worker.postMessage("activate");
      if (isBusy()) showNotice(activate);
      else activate();
    };
    offer(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") offer(worker);
      });
    });
  } catch {
    // Ohne Offline-Speicher läuft die Seite trotzdem, nur eben nicht ohne Internet.
  }
}

function showNotice(onAccept: () => void): void {
  const notice = element(`
    <div class="notice" role="status">
      <p>Es gibt eine neue Version.</p>
      <button class="primary" type="button">Neu laden</button>
      <button class="plain" type="button">Später</button>
    </div>`);
  find(notice, ".primary").addEventListener("click", onAccept);
  find(notice, ".plain").addEventListener("click", () => notice.remove());
  document.body.append(notice);
}
