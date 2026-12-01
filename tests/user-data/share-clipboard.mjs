// Passed to Playwright's addInitScript; each page records its own share actions.
export function recordShareCopies() {
  window.shareCopies = [];
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (value) => {
        const revealed = Array.from(
          document.querySelectorAll("input[readonly]"),
        ).some(
          (field) =>
            field.value === value && field.getBoundingClientRect().width > 0,
        );
        window.shareCopies.push({ value, revealed });
        if (window.denyCopy)
          throw new DOMException("Denied", "NotAllowedError");
      },
    },
  });
}
