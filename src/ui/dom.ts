/** Baut ein Element aus HTML-Text. Nur für feste Texte der App gedacht, nie für fremde Inhalte. */
export function element(html: string): HTMLElement {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild as HTMLElement;
}

export function find<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Element ${selector} fehlt`);
  return found;
}

/** Ein Bildschirm der App. `leave` räumt auf, bevor der nächste kommt. */
export interface Screen {
  readonly element: HTMLElement;
  leave?(): void;
}
