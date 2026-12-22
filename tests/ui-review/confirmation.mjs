import assert from "node:assert/strict";

export async function answerConfirmation(page, decision, message) {
  assert.ok(decision === "cancel" || decision === "accept");
  const dialog = page.getByRole("alertdialog").filter({
    has: page.locator("[data-confirm-accept]"),
  });
  await dialog.waitFor();
  if (message) assert.match(await dialog.innerText(), message);
  await dialog.locator("[data-confirm-" + decision + "]").click();
  await dialog.waitFor({ state: "hidden" });
}
