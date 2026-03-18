import { storageGet, storageSet } from "../shared/storage.js";
import { getScopeKeyForUrl } from "../shared/scope.js";
import { applyI18n, getUiLanguage, setUiLanguage } from "../shared/i18n.js";

const els = {
  scopeSubtitle: document.getElementById("scopeSubtitle"),
  openOptions: document.getElementById("openOptions"),
  langSelect: document.getElementById("langSelect"),
  fillSmart: document.getElementById("fillSmart"),
  fillRandom: document.getElementById("fillRandom"),
  clearAll: document.getElementById("clearAll"),
  saveProfile: document.getElementById("saveProfile"),
  applyProfile: document.getElementById("applyProfile"),
  copyJson: document.getElementById("copyJson"),
  status: document.getElementById("status"),
  scopeSelect: document.getElementById("scopeSelect"),
  profileSelect: document.getElementById("profileSelect"),
};

function setStatus(text) {
  els.status.textContent = text;
}

function safeUrl(url) {
  try {
    if (!url) return null;
    return new URL(url);
  } catch {
    return null;
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab");
  return tab;
}

async function ensureContentScripts(tabId) {
  // If content_scripts didn't inject (SPA timing, permissions, etc),
  // inject them on-demand.
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    files: [
      "content/dom_fields.js",
      "content/smart_values.js",
      "content/content_script.js",
    ],
  });
}

async function injectBootstrapListener(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    func: () => {
      const FFH = (globalThis.FFH = globalThis.FFH ?? {});
      if (FFH.__bootstrapInstalled) return;
      FFH.__bootstrapInstalled = true;

      FFH.__contentScriptLoadedAt = FFH.__contentScriptLoadedAt ?? Date.now();
      FFH.__contentScriptVersion = FFH.__contentScriptVersion ?? "bootstrap";

      // Fallbacks: if helper files didn't load, keep the extension usable.
      if (!FFH.fillElementValue) {
        const dispatch = (el) => {
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          el.dispatchEvent(new Event("blur", { bubbles: true }));
        };
        FFH.fillElementValue = (el, value, opts = {}) => {
          const tag = el.tagName.toLowerCase();
          if (tag === "input") {
            const type = (el.getAttribute("type") || "text").toLowerCase();
            if (type === "checkbox" || type === "radio") {
              const next = opts.clear ? false : Boolean(value);
              const prev = el.checked;
              el.checked = next;
              if (prev !== next) dispatch(el);
              return prev !== next;
            }
            const prev = el.value;
            const next = opts.clear ? "" : value == null ? "" : String(value);
            el.value = next;
            if (prev !== next) dispatch(el);
            return prev !== next;
          }
          if (tag === "textarea") {
            const prev = el.value;
            const next = opts.clear ? "" : value == null ? "" : String(value);
            el.value = next;
            if (prev !== next) dispatch(el);
            return prev !== next;
          }
          if (tag === "select") {
            const prev = el.value;
            if (opts.clear) {
              el.selectedIndex = -1;
              dispatch(el);
              return true;
            }
            const next = value == null ? "" : String(value);
            el.value = next;
            if (prev !== el.value) dispatch(el);
            return prev !== el.value;
          }
          if (el.getAttribute("contenteditable") === "true") {
            const prev = el.textContent || "";
            const next = opts.clear ? "" : value == null ? "" : String(value);
            el.textContent = next;
            if (prev !== next) dispatch(el);
            return prev !== next;
          }
          return false;
        };
      }

      if (!FFH.buildSmartValue) {
        const randInt = (min, max) =>
          Math.floor(Math.random() * (max - min + 1)) + min;
        const pick = (arr) => arr[randInt(0, arr.length - 1)];
        const isoDate = () => {
          const d = new Date();
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, "0");
          const dd = String(d.getDate()).padStart(2, "0");
          return `${yyyy}-${mm}-${dd}`;
        };

        FFH.buildSmartValue = ({ el, mode }) => {
          const tag = el.tagName.toLowerCase();
          const type = (el.getAttribute("type") || "").toLowerCase();
          const random = mode === "random";

          if (tag === "select") {
            const options = Array.from(el.querySelectorAll("option")).filter(
              (o) => !o.disabled,
            );
            if (!options.length) return undefined;
            const nonEmpty = options.filter((o) => (o.value ?? "").trim() !== "");
            const chosen =
              !random && nonEmpty.length ? nonEmpty[0] : pick(nonEmpty.length ? nonEmpty : options);
            return chosen.value;
          }

          if (tag === "textarea") {
            return random ? `Test message ${randInt(100, 999)}` : "Test message";
          }

          if (tag === "input") {
            if (type === "email") return random ? `dev${randInt(10,9999)}@example.com` : "dev.tester@example.com";
            if (type === "tel") return random ? `+1${randInt(2000000000, 9999999999)}` : "+15551234567";
            if (type === "url") return random ? `https://example.com/${pick(["docs","blog","about"])}` : "https://example.com/";
            if (type === "date") return isoDate();
            if (type === "number" || type === "range") return String(random ? randInt(1, 100) : 2);
            if (type === "password") return random ? `DevPass-${randInt(1000,9999)}!` : "DevPass-1234!";
            if (type === "checkbox" || type === "radio") return random ? Math.random() > 0.4 : true;
            // text/search/etc
            return random ? `test-${randInt(10,9999)}` : "test";
          }

          if (el.getAttribute("contenteditable") === "true") {
            return random ? `Test content ${randInt(10, 9999)}` : "Test content";
          }

          return undefined;
        };
      }

      function ok(payload = {}) {
        return { ok: true, ...payload };
      }
      function err(error) {
        return { ok: false, error };
      }

      function allFillableElements() {
        const nodes = FFH.collectFieldDescriptors
          ? FFH.collectFieldDescriptors(document)
          : [];
        const shouldSkip = FFH.shouldSkipElement ?? (() => false);
        return nodes.filter((d) => !shouldSkip(d.el));
      }

      function snapshotValues() {
        const fields = allFillableElements();
        const values = {};
        const meta = {};
        for (const f of fields) {
          const key = FFH.getStableFieldKey?.(f);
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
          const key = FFH.getStableFieldKey?.(f);
          if (!key) continue;
          if (!(key in map)) {
            skipped++;
            continue;
          }
          const target = map[key];
          const changed = FFH.fillElementValue?.(f.el, target);
          if (changed) filled++;
          else skipped++;
        }
        return { filled, skipped };
      }

      function clearAll() {
        const fields = allFillableElements();
        let cleared = 0;
        for (const f of fields) {
          const changed = FFH.fillElementValue?.(f.el, null, { clear: true });
          if (changed) cleared++;
        }
        return { cleared };
      }

      function fillSmart(mode) {
        const fields = allFillableElements();
        let filled = 0;
        let skipped = 0;
        for (const f of fields) {
          const existing = f.getValue();
          const existingNonEmpty =
            typeof existing === "string"
              ? existing.trim().length > 0
              : existing === true;
          if (existingNonEmpty) {
            skipped++;
            continue;
          }
          const key = FFH.getStableFieldKey?.(f);
          const value = FFH.buildSmartValue?.({
            el: f.el,
            labelText: f.labelText,
            key,
            mode,
          });
          if (value === undefined) {
            skipped++;
            continue;
          }
          const changed = FFH.fillElementValue?.(f.el, value);
          if (changed) filled++;
          else skipped++;
        }
        return { filled, skipped };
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
            sendResponse(ok(fillSmart(mode)));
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
            const values =
              message.values && typeof message.values === "object"
                ? message.values
                : {};
            sendResponse(ok(applyValues(values)));
            return;
          }

          sendResponse(err("Unknown message type"));
        } catch (e) {
          sendResponse(err(e?.message ?? String(e)));
        }
      });
    },
  });
}

async function probeTab(tabId) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    func: () => {
      return {
        href: location.href,
        hasChromeRuntime: typeof chrome !== "undefined" && !!chrome.runtime,
        hasFFH: typeof globalThis !== "undefined" && !!globalThis.FFH,
        contentScriptLoadedAt:
          typeof globalThis !== "undefined" && globalThis.FFH
            ? globalThis.FFH.__contentScriptLoadedAt ?? null
            : null,
      };
    },
  });
  return res?.result ?? null;
}

async function debugScan(tabId, mode) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "ISOLATED",
    func: (mode) => {
      const FFH = globalThis.FFH;
      if (!FFH?.collectFieldDescriptors) {
        return { ok: false, error: "FFH helpers not available in tab." };
      }

      const fields = FFH.collectFieldDescriptors(document).filter(
        (d) => !FFH.shouldSkipElement?.(d.el),
      );

      const counts = { total: fields.length, nonEmpty: 0, noValue: 0, noChange: 0, wouldFill: 0 };
      const items = [];

      for (const f of fields) {
        const el = f.el;
        const tag = el.tagName.toLowerCase();
        const type = (el.getAttribute("type") || "").toLowerCase();
        const key = FFH.getStableFieldKey?.(f) ?? null;
        const existing = f.getValue();

        let reason = "wouldFill";
        if (tag !== "select") {
          const existingNonEmpty =
            typeof existing === "string"
              ? existing.trim().length > 0
              : existing === true;
          if (existingNonEmpty) {
            reason = "nonEmpty";
            counts.nonEmpty++;
          }
        }

        let value;
        if (reason !== "nonEmpty") {
          value = FFH.buildSmartValue?.({
            el,
            labelText: f.labelText,
            key,
            mode: mode === "random" ? "random" : "smart",
          });
          if (value === undefined) {
            reason = "noValue";
            counts.noValue++;
          } else {
            const same =
              type === "checkbox" || type === "radio"
                ? Boolean(existing) === Boolean(value)
                : String(existing ?? "") === String(value ?? "");
            if (same) {
              reason = "noChange";
              counts.noChange++;
            } else {
              counts.wouldFill++;
            }
          }
        }

        if (items.length < 10) {
          items.push({
            key,
            tag,
            type,
            label: f.labelText || "",
            reason,
            existing,
            value,
          });
        }
      }

      return { ok: true, counts, items };
    },
    args: [mode],
  });

  return res?.result ?? { ok: false, error: "No result" };
}

async function ping(tabId) {
  const response = await chrome.tabs.sendMessage(tabId, { type: "FFH_PING" });
  if (!response?.ok) throw new Error(response?.error || "Ping failed");
  return response;
}

async function ensureReceiver(tab) {
  try {
    await ping(tab.id);
    return;
  } catch {
    // continue
  }

  await ensureContentScripts(tab.id);

  try {
    await ping(tab.id);
    return;
  } catch {
    // continue
  }

  await injectBootstrapListener(tab.id);
  await ping(tab.id);
}

async function sendToTab(type, payload = {}) {
  const tab = await getActiveTab();
  try {
    await ensureReceiver(tab);
    const response = await chrome.tabs.sendMessage(tab.id, { type, ...payload });
    if (!response?.ok) throw new Error(response?.error || "Unknown error");
    return response;
  } catch (e) {
    const url = tab.url || "";
    if (
      url.startsWith("chrome://") ||
      url.startsWith("chrome-extension://") ||
      url.startsWith("edge://") ||
      url.startsWith("about:")
    ) {
      throw new Error("This page cannot be scripted. Open a regular website tab with a form.");
    }

    const msg2 = e?.message ?? String(e);
    if (
      /Cannot access contents of the page/i.test(msg2) ||
      /Extension manifest must request permission/i.test(msg2)
    ) {
      throw new Error(
        "No access to this site. In chrome://extensions → Form Fill Helper → Site access, allow access to this site (e.g. http://localhost:8080). Then reload the page.",
      );
    }

    const probe = await probeTab(tab.id);
    throw new Error(
      `Inject failed: ${msg2}${probe ? ` | probe: ${JSON.stringify(probe)}` : ""}`,
    );
  }
}

async function refreshProfilesUI() {
  const tab = await getActiveTab();
  const url = tab.url || "";
  const scopeMode = els.scopeSelect.value;
  const scopeKey = getScopeKeyForUrl(url, scopeMode);

  const parsed = safeUrl(url);
  if (parsed == null) {
    els.scopeSubtitle.textContent = "No page URL";
  } else {
    els.scopeSubtitle.textContent =
      scopeMode === "origin"
        ? parsed.origin
        : scopeMode === "hostname"
          ? parsed.hostname
          : parsed.pathname || "/";
  }

  const { profilesByScope = {} } = await storageGet(["profilesByScope"]);
  const list = profilesByScope[scopeKey] ?? {};

  const entries = Object.entries(list).sort((a, b) =>
    a[0].localeCompare(b[0]),
  );

  els.profileSelect.innerHTML = "";
  if (entries.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    const lang = await getUiLanguage();
    opt.textContent = lang === "ru" ? "— нет —" : "— none —";
    els.profileSelect.appendChild(opt);
    els.profileSelect.disabled = true;
    return { scopeKey, profileName: null };
  }

  for (const [name] of entries) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    els.profileSelect.appendChild(opt);
  }
  els.profileSelect.disabled = false;

  const { lastProfileSelectionByScope = {} } = await storageGet([
    "lastProfileSelectionByScope",
  ]);
  const last = lastProfileSelectionByScope[scopeKey];
  if (last && entries.some(([n]) => n === last)) els.profileSelect.value = last;

  return { scopeKey, profileName: els.profileSelect.value };
}

async function withBusy(fn) {
  for (const k of [
    "fillSmart",
    "fillRandom",
    "clearAll",
    "saveProfile",
    "applyProfile",
    "copyJson",
  ]) {
    els[k].disabled = true;
  }
  try {
    await fn();
  } finally {
    for (const k of [
      "fillSmart",
      "fillRandom",
      "clearAll",
      "saveProfile",
      "applyProfile",
      "copyJson",
    ]) {
      els[k].disabled = false;
    }
  }
}

async function init() {
  const lang = await getUiLanguage();
  els.langSelect.value = lang;
  applyI18n(document, lang);

  const { scopeMode = "origin" } = await storageGet(["scopeMode"]);
  els.scopeSelect.value = scopeMode;

  els.langSelect.addEventListener("change", async () => {
    const next = els.langSelect.value === "ru" ? "ru" : "en";
    await setUiLanguage(next);
    applyI18n(document, next);
    await refreshProfilesUI();
    setStatus(next === "ru" ? "Готово." : "Ready.");
  });

  els.openOptions.addEventListener("click", async (e) => {
    e.preventDefault();
    await chrome.runtime.openOptionsPage();
  });

  els.scopeSelect.addEventListener("change", async () => {
    await storageSet({ scopeMode: els.scopeSelect.value });
    await refreshProfilesUI();
  });

  els.profileSelect.addEventListener("change", async () => {
    const tab = await getActiveTab();
    const scopeKey = getScopeKeyForUrl(tab.url || "", els.scopeSelect.value);
    const { lastProfileSelectionByScope = {} } = await storageGet([
      "lastProfileSelectionByScope",
    ]);
    lastProfileSelectionByScope[scopeKey] = els.profileSelect.value;
    await storageSet({ lastProfileSelectionByScope });
  });

  els.fillSmart.addEventListener("click", () =>
    withBusy(async () => {
      try {
        setStatus("Autofilling…");
        const res = await sendToTab("FFH_FILL_SMART", {
          mode: "smart",
          debug: true,
        });
        if (res.filled === 0) {
          const tab = await getActiveTab();
          const diag = await debugScan(tab.id, "smart");
          setStatus(
            `Filled: 0 (skipped: ${res.skipped}). Debug: ${JSON.stringify(res.debug ?? diag)}`,
          );
        } else {
          setStatus(`Filled: ${res.filled} fields (skipped: ${res.skipped}).`);
        }
      } catch (e) {
        setStatus(e?.message ?? String(e));
      }
    }),
  );

  els.fillRandom.addEventListener("click", () =>
    withBusy(async () => {
      try {
        setStatus("Randomizing…");
        const res = await sendToTab("FFH_FILL_SMART", { mode: "random", debug: true });
        if (res.filled === 0) {
          const tab = await getActiveTab();
          const diag = await debugScan(tab.id, "random");
          setStatus(
            `Filled: 0 (skipped: ${res.skipped}). Debug: ${JSON.stringify(res.debug ?? diag)}`,
          );
        } else {
          setStatus(`Filled: ${res.filled} fields (skipped: ${res.skipped}).`);
        }
      } catch (e) {
        setStatus(e?.message ?? String(e));
      }
    }),
  );

  els.clearAll.addEventListener("click", () =>
    withBusy(async () => {
      try {
        setStatus("Clearing…");
        const res = await sendToTab("FFH_CLEAR_ALL");
        setStatus(`Cleared: ${res.cleared} fields.`);
      } catch (e) {
        setStatus(e?.message ?? String(e));
      }
    }),
  );

  els.saveProfile.addEventListener("click", () =>
    withBusy(async () => {
      try {
        const tab = await getActiveTab();
        const url = tab.url || "";
        const scopeMode = els.scopeSelect.value;
        const scopeKey = getScopeKeyForUrl(url, scopeMode);

        const snapshot = await sendToTab("FFH_SNAPSHOT_VALUES");
        if (!snapshot.values || Object.keys(snapshot.values).length === 0) {
          setStatus("Nothing to save (no values found).");
          return;
        }

        const suggested = `Default (${new Date().toLocaleDateString()})`;
        const name = window.prompt("Profile name to save:", suggested);
        if (!name) {
          setStatus("Save cancelled.");
          return;
        }

        const { profilesByScope = {} } = await storageGet(["profilesByScope"]);
        profilesByScope[scopeKey] = profilesByScope[scopeKey] ?? {};
        profilesByScope[scopeKey][name] = {
          createdAt: Date.now(),
          url,
          scopeMode,
          values: snapshot.values,
          meta: snapshot.meta,
        };
        await storageSet({ profilesByScope });

        const { lastProfileSelectionByScope = {} } = await storageGet([
          "lastProfileSelectionByScope",
        ]);
        lastProfileSelectionByScope[scopeKey] = name;
        await storageSet({ lastProfileSelectionByScope });

        await refreshProfilesUI();
        els.profileSelect.value = name;
        setStatus(
          `Saved profile "${name}" (${Object.keys(snapshot.values).length} fields).`,
        );
      } catch (e) {
        setStatus(e?.message ?? String(e));
      }
    }),
  );

  els.applyProfile.addEventListener("click", () =>
    withBusy(async () => {
      try {
        const tab = await getActiveTab();
        const url = tab.url || "";
        const scopeMode = els.scopeSelect.value;
        const scopeKey = getScopeKeyForUrl(url, scopeMode);

        const { profilesByScope = {} } = await storageGet(["profilesByScope"]);
        const selected = els.profileSelect.value;
        const profile = profilesByScope?.[scopeKey]?.[selected];
        if (!profile) {
          setStatus("No saved profile selected.");
          return;
        }

        setStatus(`Applying "${selected}"…`);
        const res = await sendToTab("FFH_APPLY_PROFILE", {
          values: profile.values,
        });
        setStatus(`Applied: ${res.filled} fields (skipped: ${res.skipped}).`);
      } catch (e) {
        setStatus(e?.message ?? String(e));
      }
    }),
  );

  els.copyJson.addEventListener("click", () =>
    withBusy(async () => {
      try {
        setStatus("Collecting…");
        const snapshot = await sendToTab("FFH_SNAPSHOT_VALUES");
        await navigator.clipboard.writeText(
          JSON.stringify(snapshot.values, null, 2),
        );
        setStatus(
          `Copied ${Object.keys(snapshot.values ?? {}).length} fields as JSON.`,
        );
      } catch (e) {
        setStatus(e?.message ?? String(e));
      }
    }),
  );

  try {
    await refreshProfilesUI();
    const lang2 = await getUiLanguage();
    setStatus(lang2 === "ru" ? "Готово." : "Ready.");
  } catch (e) {
    setStatus(e?.message ?? String(e));
  }
}

init().catch((e) => {
  setStatus(e?.message ?? String(e));
});

