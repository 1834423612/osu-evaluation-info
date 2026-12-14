// A modal and its portal may detach during the same commit that schedules
// feedback. The dialog observer will retarget it to the next live host.
export function showAttachedPopover(node: HTMLElement | null) {
  if (!node?.isConnected || typeof node.showPopover !== "function") return;
  if (!node.matches(":popover-open")) node.showPopover();
}
export function hideAttachedPopover(node: HTMLElement | null) {
  if (
    node?.isConnected &&
    typeof node.hidePopover === "function" &&
    node.matches(":popover-open")
  )
    node.hidePopover();
}
