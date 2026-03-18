import { storageGet, storageSet } from "./storage.js";

export const LANGS = [
  { id: "en", label: "English" },
  { id: "ru", label: "Русский" },
];

const DICT = {
  en: {
    options: "Options",
    thisSite: "This site",
    autofillSmart: "Autofill (smart)",
    clear: "Clear",
    saveValues: "Save values",
    applySaved: "Apply saved",
    randomize: "Randomize",
    copyJson: "Copy as JSON",
    profileScope: "Profile scope",
    perOriginDefault: "Per origin (default)",
    perHostname: "Per hostname",
    perPath: "Per path",
    savedProfile: "Saved profile",
    none: "— none —",
    ready: "Ready.",
    language: "Language",

    // Options page
    manageText: "Manage saved profiles, defaults, and exclusions.",
    savedProfiles: "Saved profiles",
    exportJson: "Export JSON",
    importJson: "Import JSON",
    deleteAll: "Delete all",
    exclusions: "Exclusions",
    exclusionsHelp: "Do not touch fields matching these CSS selectors (one per line).",
    saveExclusions: "Save exclusions",
    exported: "Exported.",
    imported: "Imported.",
    deletedAllProfiles: "Deleted all profiles.",
    saved: "Saved.",
    deleteAllConfirm: "Delete all saved profiles? This cannot be undone.",
    importFailed: "Import failed",
  },
  ru: {
    options: "Настройки",
    thisSite: "Этот сайт",
    autofillSmart: "Заполнить (умно)",
    clear: "Очистить",
    saveValues: "Сохранить значения",
    applySaved: "Применить сохранённое",
    randomize: "Рандомайз",
    copyJson: "Скопировать JSON",
    profileScope: "Область профиля",
    perOriginDefault: "По origin (по умолчанию)",
    perHostname: "По домену",
    perPath: "По пути",
    savedProfile: "Сохранённый профиль",
    none: "— нет —",
    ready: "Готово.",
    language: "Язык",

    // Options page
    manageText: "Управление профилями, значениями по умолчанию и исключениями.",
    savedProfiles: "Сохранённые профили",
    exportJson: "Экспорт JSON",
    importJson: "Импорт JSON",
    deleteAll: "Удалить всё",
    exclusions: "Исключения",
    exclusionsHelp:
      "Не трогать поля, которые совпадают с этими CSS-селекторами (по одному на строку).",
    saveExclusions: "Сохранить исключения",
    exported: "Экспортировано.",
    imported: "Импортировано.",
    deletedAllProfiles: "Все профили удалены.",
    saved: "Сохранено.",
    deleteAllConfirm: "Удалить все сохранённые профили? Это действие нельзя отменить.",
    importFailed: "Ошибка импорта",
  },
};

export function t(lang, key) {
  const table = DICT[lang] ?? DICT.en;
  return table[key] ?? DICT.en[key] ?? key;
}

export async function getUiLanguage() {
  const { uiLanguage = "en" } = await storageGet(["uiLanguage"]);
  return uiLanguage === "ru" ? "ru" : "en";
}

export async function setUiLanguage(uiLanguage) {
  await storageSet({ uiLanguage: uiLanguage === "ru" ? "ru" : "en" });
}

export function applyI18n(root, lang) {
  for (const el of root.querySelectorAll("[data-i18n]")) {
    const key = el.getAttribute("data-i18n");
    if (!key) continue;
    el.textContent = t(lang, key);
  }

  for (const el of root.querySelectorAll("[data-i18n-title]")) {
    const key = el.getAttribute("data-i18n-title");
    if (!key) continue;
    el.setAttribute("title", t(lang, key));
  }
}

