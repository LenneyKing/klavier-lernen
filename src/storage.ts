// Alle Projekte eines GitHub-Kontos teilen sich denselben Speicher, daher der Vorsatz.
const PREFIX = "klavier-lernen.";

/** Liest einen gespeicherten Wert. Fehlt er oder ist er unlesbar, kommt null zurück. */
export function load<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(PREFIX + key);
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}

/** Speichert einen Wert auf diesem Gerät. Liefert false, wenn der Browser das verweigert. */
export function save(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
