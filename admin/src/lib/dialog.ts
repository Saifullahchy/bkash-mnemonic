/**
 * Opens a native <dialog> with focus on the dialog itself. showModal() on its own
 * focuses the first button (usually the close X), and Safari and phones then draw a
 * focus ring around it as soon as the popup opens. Keyboard users still Tab to it.
 */
export function openDialog(dialog: HTMLDialogElement): void {
  dialog.showModal();
  dialog.tabIndex = -1;
  dialog.style.outline = "none";
  dialog.focus();
}
