/** A short message shown at the top of the screen for a few seconds, surviving screen changes. */
export function flash(text: string): void {
  window.dispatchEvent(new CustomEvent('ec-flash', { detail: text }));
}
