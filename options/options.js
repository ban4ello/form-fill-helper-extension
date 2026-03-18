import { storageGet, storageSet } from "../shared/storage.js";
import { applyI18n, getUiLanguage, setUiLanguage, t } from "../shared/i18n.js";

const els = {
  exportBtn: document.getElementById("exportBtn"),
  importFile: document.getElementById("importFile"),
  deleteAllBtn: document.getElementById("deleteAllBtn"),
  profilesSummary: document.getElementById("profilesSummary"),
  exclusions: document.getElementById("exclusions"),
  saveExclusions: document.getElementById("saveExclusions"),
  status: document.getElementById("status"),
  langSelect: document.getElementById("langSelect"),
};

function setStatus(text) {
  els.status.textContent = text;
}

function download(filename, text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function summarizeProfiles(profilesByScope) {
  const scopes = Object.keys(profilesByScope || {});
  let totalProfiles = 0;
  let totalFields = 0;
  const byScope = scopes
    .map((scopeKey) => {
      const profiles = profilesByScope[scopeKey] || {};
      const names = Object.keys(profiles);
      totalProfiles += names.length;
      for (const n of names) {
        totalFields += Object.keys(profiles[n]?.values || {}).length;
      }
      return { scopeKey, count: names.length, names };
    })
    .sort((a, b) => a.scopeKey.localeCompare(b.scopeKey));

  return { totalProfiles, totalFields, byScope };
}

async function refresh() {
  const lang = await getUiLanguage();
  els.langSelect.value = lang;
  applyI18n(document, lang);

  const { profilesByScope = {}, exclusions = "" } = await storageGet([
    "profilesByScope",
    "exclusions",
  ]);

  els.exclusions.value = exclusions;
  const summary = summarizeProfiles(profilesByScope);
  els.profilesSummary.textContent = JSON.stringify(summary, null, 2);
}

els.exportBtn.addEventListener("click", async () => {
  const lang = await getUiLanguage();
  const data = await storageGet(["profilesByScope", "exclusions"]);
  download(`form-fill-helper-export-${Date.now()}.json`, JSON.stringify(data, null, 2));
  setStatus(t(lang, "exported"));
});

els.importFile.addEventListener("change", async () => {
  const file = els.importFile.files?.[0];
  if (!file) return;
  const text = await file.text();
  try {
    const parsed = JSON.parse(text);
    const next = {};
    if (parsed && typeof parsed === "object") {
      if (parsed.profilesByScope && typeof parsed.profilesByScope === "object") {
        next.profilesByScope = parsed.profilesByScope;
      }
      if (typeof parsed.exclusions === "string") next.exclusions = parsed.exclusions;
    }
    await storageSet(next);
    await refresh();
    const lang = await getUiLanguage();
    setStatus(t(lang, "imported"));
  } catch (e) {
    const lang = await getUiLanguage();
    setStatus(`${t(lang, "importFailed")}: ${e?.message ?? String(e)}`);
  } finally {
    els.importFile.value = "";
  }
});

els.deleteAllBtn.addEventListener("click", async () => {
  const lang = await getUiLanguage();
  const ok = window.confirm(t(lang, "deleteAllConfirm"));
  if (!ok) return;
  await storageSet({ profilesByScope: {}, lastProfileSelectionByScope: {} });
  await refresh();
  setStatus(t(lang, "deletedAllProfiles"));
});

els.saveExclusions.addEventListener("click", async () => {
  await storageSet({ exclusions: els.exclusions.value });
  const lang = await getUiLanguage();
  setStatus(t(lang, "saved"));
});

els.langSelect.addEventListener("change", async () => {
  const next = els.langSelect.value === "ru" ? "ru" : "en";
  await setUiLanguage(next);
  applyI18n(document, next);
  setStatus("");
});

refresh().catch((e) => setStatus(e?.message ?? String(e)));

