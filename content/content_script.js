const FFH = (globalThis.FFH = globalThis.FFH ?? {});
FFH.__contentScriptLoadedAt = Date.now();
FFH.__contentScriptVersion = "0.1.0";

function ok(payload = {}) {
  return { ok: true, ...payload };
}

function err(error) {
  return { ok: false, error };
}

function allFillableElements() {
  const nodes = FFH?.collectFieldDescriptors
    ? FFH.collectFieldDescriptors(document)
    : [];
  return nodes.filter((d) => !FFH.shouldSkipElement(d.el));
}

function snapshotValues() {
  const fields = allFillableElements();
  const values = {};
  const meta = {};

  for (const f of fields) {
    const key = FFH.getStableFieldKey(f);
    if (!key) continue;
    const v = f.getValue();
    if (v === null || v === undefined) continue;

    const isEmpty =
      typeof v === "string" ? v.trim().length === 0 : v === false;
    if (isEmpty) continue;

    values[key] = v;
    meta[key] = {
      tag: f.el.tagName.toLowerCase(),
      type: (f.el.getAttribute("type") || "").toLowerCase(),
      name: f.el.getAttribute("name") || "",
      id: f.el.getAttribute("id") || "",
      label: f.labelText || "",
    };
  }

  return { values, meta };
}

function applyValues(map) {
  const fields = allFillableElements();
  let filled = 0;
  let skipped = 0;

  for (const f of fields) {
    const key = FFH.getStableFieldKey(f);
    if (!key) continue;
    if (!(key in map)) {
      skipped++;
      continue;
    }
    const target = map[key];
    const changed = FFH.fillElementValue(f.el, target);
    if (changed) filled++;
    else skipped++;
  }

  return { filled, skipped };
}

function clearAll() {
  const fields = allFillableElements();
  let cleared = 0;
  for (const f of fields) {
    const changed = FFH.fillElementValue(f.el, null, { clear: true });
    if (changed) cleared++;
  }
  return { cleared };
}

function fillSmart(mode, debug = false) {
  const fields = allFillableElements();
  let filled = 0;
  let skipped = 0;
  const debugItems = [];
  const debugCounts = {
    nonEmpty: 0,
    noValue: 0,
    noChange: 0,
  };

  for (const f of fields) {
    const el = f.el;
    const key = FFH.getStableFieldKey(f);
    const existing = f.getValue();

    const tag = el.tagName.toLowerCase();
    // Many <select> elements have a non-empty default option; still useful to auto-pick.
    if (tag !== "select") {
      const existingNonEmpty =
        typeof existing === "string"
          ? existing.trim().length > 0
          : existing === true;
      if (existingNonEmpty) {
        skipped++;
        debugCounts.nonEmpty++;
        if (debug && debugItems.length < 8) {
          debugItems.push({
            key,
            tag,
            type: (el.getAttribute("type") || "").toLowerCase(),
            label: f.labelText || "",
            reason: "nonEmpty",
            existing,
          });
        }
        continue;
      }
    }

    const value = FFH.buildSmartValue({ el, labelText: f.labelText, key, mode });
    if (value === undefined) {
      skipped++;
      debugCounts.noValue++;
      if (debug && debugItems.length < 8) {
        debugItems.push({
          key,
          tag,
          type: (el.getAttribute("type") || "").toLowerCase(),
          label: f.labelText || "",
          reason: "noValue",
          existing,
        });
      }
      continue;
    }

    const changed = FFH.fillElementValue(el, value);
    if (changed) filled++;
    else {
      skipped++;
      debugCounts.noChange++;
      if (debug && debugItems.length < 8) {
        debugItems.push({
          key,
          tag,
          type: (el.getAttribute("type") || "").toLowerCase(),
          label: f.labelText || "",
          reason: "noChange",
          existing,
          value,
        });
      }
    }
  }

  return debug
    ? { filled, skipped, debug: { counts: debugCounts, items: debugItems } }
    : { filled, skipped };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  try {
    if (!message || typeof message !== "object") {
      sendResponse(err("Bad message"));
      return;
    }

    if (message.type === "FFH_PING") {
      sendResponse(
        ok({
          loadedAt: FFH.__contentScriptLoadedAt,
          version: FFH.__contentScriptVersion,
        }),
      );
      return;
    }

    if (message.type === "FFH_FILL_SMART") {
      const mode = message.mode === "random" ? "random" : "smart";
      const debug = Boolean(message.debug);
      sendResponse(ok(fillSmart(mode, debug)));
      return;
    }

    if (message.type === "FFH_CLEAR_ALL") {
      sendResponse(ok(clearAll()));
      return;
    }

    if (message.type === "FFH_SNAPSHOT_VALUES") {
      sendResponse(ok(snapshotValues()));
      return;
    }

    if (message.type === "FFH_APPLY_PROFILE") {
      const values = message.values && typeof message.values === "object" ? message.values : {};
      sendResponse(ok(applyValues(values)));
      return;
    }

    sendResponse(err("Unknown message type"));
  } catch (e) {
    sendResponse(err(e?.message ?? String(e)));
  }
});

