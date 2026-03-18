function closestLabelText(el) {
  const id = el.getAttribute("id");
  if (id) {
    const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (label?.textContent) return label.textContent.trim();
  }

  const parentLabel = el.closest("label");
  if (parentLabel?.textContent) return parentLabel.textContent.trim();

  const aria = el.getAttribute("aria-label");
  if (aria) return aria.trim();

  const ariaBy = el.getAttribute("aria-labelledby");
  if (ariaBy) {
    const ids = ariaBy.split(/\s+/).filter(Boolean);
    const parts = ids
      .map((x) => document.getElementById(x)?.textContent?.trim())
      .filter(Boolean);
    if (parts.length) return parts.join(" ");
  }

  const placeholder = el.getAttribute("placeholder");
  if (placeholder) return placeholder.trim();

  return "";
}

function isHidden(el) {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return true;
  const rect = el.getBoundingClientRect();
  return rect.width === 0 && rect.height === 0;
}

function getValueGetter(el) {
  const tag = el.tagName.toLowerCase();
  if (tag === "select") return () => el.value;
  if (tag === "textarea") return () => el.value;
  if (tag === "input") {
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (type === "checkbox") return () => el.checked;
    if (type === "radio") return () => el.checked;
    return () => el.value;
  }
  return () => null;
}

const FFH = (globalThis.FFH = globalThis.FFH ?? {});

FFH.collectFieldDescriptors = function collectFieldDescriptors(rootDoc) {
  const selectors = [
    "input",
    "textarea",
    "select",
    "[contenteditable='true']",
  ].join(",");

  const els = Array.from(rootDoc.querySelectorAll(selectors));

  return els
    .filter((el) => el && !isHidden(el))
    .map((el) => {
      const labelText = closestLabelText(el);
      const getValue = getValueGetter(el);
      return {
        el,
        labelText,
        getValue,
      };
    });
};

function nthOfTypeIndex(el) {
  const tag = el.tagName;
  let idx = 1;
  let prev = el.previousElementSibling;
  while (prev) {
    if (prev.tagName === tag) idx++;
    prev = prev.previousElementSibling;
  }
  return idx;
}

function domPathFor(el) {
  const parts = [];
  let cur = el;
  let hops = 0;
  while (cur && cur.nodeType === 1 && hops < 8) {
    const tag = cur.tagName.toLowerCase();
    // Stop early at form to keep key stable & short.
    if (tag === "form") {
      parts.push("form");
      break;
    }
    const id = cur.getAttribute?.("id");
    if (id) {
      parts.push(`${tag}#${id}`);
      break;
    }
    parts.push(`${tag}:nth-of-type(${nthOfTypeIndex(cur)})`);
    cur = cur.parentElement;
    hops++;
  }
  return parts.reverse().join(">");
}

FFH.getStableFieldKey = function getStableFieldKey(field) {
  const el = field.el;
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute("type") || "").toLowerCase();
  const name = (el.getAttribute("name") || "").trim();
  const id = (el.getAttribute("id") || "").trim();

  // Prefer stable identifiers: name/id. Fallback: label + type + tag.
  if (name) return `name:${name}`;
  if (id) return `id:${id}`;
  if (field.labelText) return `label:${field.labelText}|${tag}|${type}`;
  const placeholder = (el.getAttribute("placeholder") || "").trim();
  if (placeholder) return `ph:${placeholder}|${tag}|${type}`;
  // Last resort: DOM path (useful for component libraries that omit name/id).
  return `path:${domPathFor(el)}|${tag}|${type}`;
};

function dispatchEvents(el) {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
}

FFH.fillElementValue = function fillElementValue(el, value, opts = {}) {
  const tag = el.tagName.toLowerCase();

  if (tag === "input") {
    const type = (el.getAttribute("type") || "text").toLowerCase();

    if (type === "checkbox") {
      const next = opts.clear ? false : Boolean(value);
      const prev = el.checked;
      el.checked = next;
      if (prev !== next) dispatchEvents(el);
      return prev !== next;
    }

    if (type === "radio") {
      if (opts.clear) {
        const prev = el.checked;
        el.checked = false;
        if (prev) dispatchEvents(el);
        return prev;
      }
      const next = Boolean(value);
      const prev = el.checked;
      el.checked = next;
      if (prev !== next) dispatchEvents(el);
      return prev !== next;
    }

    const prev = el.value;
    const next = opts.clear ? "" : value == null ? "" : String(value);
    el.value = next;
    if (prev !== next) dispatchEvents(el);
    return prev !== next;
  }

  if (tag === "textarea") {
    const prev = el.value;
    const next = opts.clear ? "" : value == null ? "" : String(value);
    el.value = next;
    if (prev !== next) dispatchEvents(el);
    return prev !== next;
  }

  if (tag === "select") {
    const prev = el.value;
    if (opts.clear) {
      el.selectedIndex = -1;
      dispatchEvents(el);
      return true;
    }
    const next = value == null ? "" : String(value);
    el.value = next;
    if (prev !== el.value) dispatchEvents(el);
    return prev !== el.value;
  }

  if (el.getAttribute("contenteditable") === "true") {
    const prev = el.textContent || "";
    const next = opts.clear ? "" : value == null ? "" : String(value);
    el.textContent = next;
    if (prev !== next) dispatchEvents(el);
    return prev !== next;
  }

  return false;
};

