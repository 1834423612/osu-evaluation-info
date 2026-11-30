/** Restore keyboard focus to a sticky navigation trigger without moving the reader. */
export function restoreMenuTriggerFocus(event: Event) {
  const menu = event.currentTarget;
  if (!(menu instanceof HTMLElement)) return;
  const id = menu.getAttribute("aria-labelledby");
  const trigger = id && menu.ownerDocument.getElementById(id);
  if (!trigger) return;
  event.preventDefault();
  trigger.focus({ preventScroll: true });
}
