// Executed inside the page. Keep occurrence records even when one activation
// represents repeated controls with the same accessible identity.
export function inventoryControls() {
  const selector = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "select",
    "textarea",
    "summary",
    "[contenteditable=true]",
    "[tabindex]",
    ...[
      "button",
      "tab",
      "option",
      "checkbox",
      "radio",
      "switch",
      "link",
      "combobox",
      "menuitem",
      "menuitemcheckbox",
      "menuitemradio",
      "slider",
      "spinbutton",
      "treeitem",
    ].map((role) => '[role="' + role + '"]'),
  ].join(",");
  const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim();
  const rect = (box) => ({
    x: +box.x.toFixed(1),
    y: +box.y.toFixed(1),
    w: +box.width.toFixed(1),
    h: +box.height.toFixed(1),
  });
  for (const previous of document.querySelectorAll("[data-review-control]"))
    previous.removeAttribute("data-review-control");
  const nodes = [...document.querySelectorAll(selector)];
  const controls = [];
  for (const [index, el] of nodes.entries()) {
    if (
      !el.checkVisibility({ visibilityProperty: true }) ||
      !el.getClientRects().length
    )
      continue;
    const box = el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    const tag = el.localName,
      type = el.getAttribute("type") || "";
    const implicit = {
      a: "link",
      button: "button",
      textarea: "textbox",
      select: "combobox",
      summary: "disclosure",
      input:
        {
          checkbox: "checkbox",
          radio: "radio",
          range: "slider",
          number: "spinbutton",
          submit: "button",
          button: "button",
        }[type] ?? "textbox",
    };
    const role =
      el.getAttribute("role") ||
      implicit[tag] ||
      (el.isContentEditable ? "textbox" : "focusable");
    const label =
      clean(
        el
          .getAttribute("aria-labelledby")
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
          .join(" "),
      ) ||
      clean(el.getAttribute("aria-label")) ||
      clean([...(el.labels ?? [])].map((n) => n.textContent).join(" ")) ||
      clean(el.innerText) ||
      clean(el.querySelector("img[alt]")?.alt) ||
      clean(el.getAttribute("title")) ||
      (role === "button" ? clean(el.getAttribute("value")) : "") ||
      clean(el.getAttribute("placeholder"));
    const scope = el.closest(
      '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="tabpanel"],header,footer,main,nav',
    );
    const region = scope?.getAttribute("role") || scope?.localName || "page";
    const surface =
      clean(scope?.getAttribute("aria-label")) ||
      clean(
        scope
          ?.getAttribute("aria-labelledby")
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
          .join(" "),
      ) ||
      "";
    const chrome = !!el.closest("header,footer,[data-slot=sidebar]") && !el.closest("main, [role=main]");
    const href = el.getAttribute("href") ?? "";
    const action = el.getAttribute("data-analytics-action") ?? "";
    const key = JSON.stringify([
      region,
      role,
      label,
      href,
      action,
      type,
      surface,
    ]);
    const style = getComputedStyle(el);
    const attrs = {};
    for (const name of [
      "aria-expanded",
      "aria-pressed",
      "aria-checked",
      "aria-selected",
      "aria-current",
      "aria-haspopup",
      "data-state",
      "data-slot",
    ])
      if (el.hasAttribute(name)) attrs[name] = el.getAttribute(name);
    const disabled =
      !!el.disabled || el.getAttribute("aria-disabled") === "true";
    const issues = [];
    if (!label && role !== "focusable")
      issues.push("no name from DOM labels, text, title or placeholder");
    if (
      (box.left < -1 || box.right > innerWidth + 1) &&
      !el.closest('[class*="overflow-x"]')
    )
      issues.push("outside viewport horizontally");
    if (box.width < 24 || box.height < 24)
      issues.push("target below 24 CSS px; spacing requires review");
    const centerX = box.left + box.width / 2,
      centerY = box.top + box.height / 2;
    const top = document.elementFromPoint(centerX, centerY);
    if (
      top &&
      !el.contains(top) &&
      !top.contains(el) &&
      !el.closest("[inert],[aria-hidden=true]")
    )
      issues.push("center covered by " + top.localName);
    controls.push({
      index,
      key,
      role,
      tag,
      type,
      label,
      region,
      surface,
      chrome,
      href,
      action,
      attrs,
      disabled,
      inert: !!el.closest("[inert],[aria-hidden=true]"),
      tabIndex: el.tabIndex,
      box: rect(box),
      css: {
        font: style.fontSize,
        line: style.lineHeight,
        color: style.color,
        background: style.backgroundColor,
        display: style.display,
        overflow: style.overflow,
        textOverflow: style.textOverflow,
        whiteSpace: style.whiteSpace,
      },
      clippedWidth: Math.max(0, el.scrollWidth - el.clientWidth),
      issues,
    });
    el.dataset.reviewControl = String(index);
  }
  return {
    url: location.pathname + location.search,
    pageWidth: document.documentElement.scrollWidth,
    viewport: innerWidth,
    focus:
      document.activeElement?.getAttribute("data-review-control") ??
      document.activeElement?.localName,
    overlays: [
      ...document.querySelectorAll(
        '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]',
      ),
    ]
      .filter((el) => el.getClientRects().length)
      .map((el) => el.getAttribute("role")),
    controls,
  };
}

// Record the browser's roles and names alongside the DOM-walk labels. Native
// controls and React click handlers can differ from author-supplied ARIA roles.
export async function accessibilityTree(page, controls) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const snapshot = await cdp.send("DOMSnapshot.captureSnapshot", {
      computedStyles: [],
    });
    const { nodes: axNodes } = await cdp.send("Accessibility.getFullAXTree");
    const axByBackend = new Map(
      axNodes
        .filter((n) => n.backendDOMNodeId)
        .map((n) => [n.backendDOMNodeId, n]),
    );
    const { nodes, layout } = snapshot.documents[0];
    const strings = snapshot.strings;
    const indexed = new Map(controls.map((c) => [c.index, c]));
    const domControl = new Map();
    const boxes = new Map(
      layout.nodeIndex.map((index, i) => [index, layout.bounds[i]]),
    );
    for (let i = 0; i < nodes.attributes.length; i++) {
      const attrs = nodes.attributes[i] || [];
      for (let a = 0; a < attrs.length; a += 2) {
        if (strings[attrs[a]] === "data-review-control") {
          const control = indexed.get(Number(strings[attrs[a + 1]]));
          if (control) domControl.set(i, control);
        }
      }
    }
    const shape = (ax) =>
      ax
        ? {
            ignored: ax.ignored,
            role: ax.role?.value,
            name: ax.name?.value,
            description: ax.description?.value,
            properties: Object.fromEntries(
              (ax.properties || [])
                .filter((p) =>
                  [
                    "focusable",
                    "disabled",
                    "expanded",
                    "checked",
                    "selected",
                    "pressed",
                  ].includes(p.name),
                )
                .map((p) => [p.name, p.value?.value]),
            ),
          }
        : null;
    const computed = [...domControl].map(([i, c]) => ({
      key: c.key,
      index: c.index,
      authorLabel: c.label,
      accessibility: shape(axByBackend.get(nodes.backendNodeId[i])),
    }));
    const interactive = new Set([
      "button",
      "link",
      "textbox",
      "searchbox",
      "combobox",
      "radio",
      "checkbox",
      "switch",
      "tab",
      "menuitem",
      "menuitemradio",
      "menuitemcheckbox",
      "option",
      "slider",
      "spinbutton",
      "treeitem",
      "DisclosureTriangle",
    ]);
    const pointerIndices = new Set(nodes.isClickable?.index || []);
    const additional = [];
    for (let i = 0; i < nodes.backendNodeId.length; i++) {
      if (domControl.has(i)) continue;
      const box = boxes.get(i);
      if (!box || box[2] <= 0 || box[3] <= 0) continue;
      const ax = axByBackend.get(nodes.backendNodeId[i]);
      if (
        !pointerIndices.has(i) &&
        (!ax || ax.ignored || !interactive.has(ax.role?.value))
      )
        continue;
      let ancestor = nodes.parentIndex[i];
      while (ancestor >= 0 && !domControl.has(ancestor))
        ancestor = nodes.parentIndex[ancestor];
      const owner = domControl.get(ancestor);
      const attributes = {};
      for (let n = 0; n < (nodes.attributes[i]?.length || 0); n += 2) {
        const key = strings[nodes.attributes[i][n]];
        if (["role", "title", "aria-label", "data-slot", "tabindex", "class"].includes(key))
          attributes[key] = strings[nodes.attributes[i][n + 1]];
      }
      additional.push({
        attributes,
        tag: strings[nodes.nodeName[i]],
        box,
        pointerHandler: pointerIndices.has(i),
        accessibility: shape(ax),
        ancestorControl: owner?.key || null,
        ancestorRole: owner?.role || null,
      });
    }
    return { url: new URL(page.url()).pathname, computed, additional };
  } finally {
    await cdp.detach();
  }
}
