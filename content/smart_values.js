function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[randInt(0, arr.length - 1)];
}

function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function detectHint(labelText, key) {
  const s = `${labelText || ""} ${key || ""}`.toLowerCase();
  return {
    isFirstName: /\b(first name|firstname|имя)\b/.test(s),
    isLastName: /\b(last name|lastname|фамилия)\b/.test(s),
    isFullName: /\b(full name|fullname|фио|ф\.и\.о)\b/.test(s),
    isCompany: /\b(company|organi[sz]ation|компани|организац)\b/.test(s),
    isPassword: /\b(password|парол)\b/.test(s),
    isSearch: /\b(search|поиск)\b/.test(s),
    isCity: /\b(city|город)\b/.test(s),
    isAddress: /\b(address|адрес)\b/.test(s),
    isZip: /\b(zip|postal|postcode|индекс)\b/.test(s),
    isPhone: /\b(phone|tel|телефон)\b/.test(s),
  };
}

function validEmail(mode) {
  const user = mode === "random" ? `dev${randInt(10, 9999)}` : "dev.tester";
  return `${user}@example.com`;
}

function validUrl(mode) {
  if (mode === "random") {
    return `https://example.com/${pick(["docs", "blog", "pricing", "about"])}`;
  }
  return "https://example.com/";
}

function validPhone(mode) {
  // E.164-ish example. Many forms accept any digits; keep simple.
  if (mode === "random") return `+1${randInt(2000000000, 9999999999)}`;
  return "+15551234567";
}

function isoDate(mode) {
  const now = new Date();
  const d =
    mode === "random"
      ? new Date(now.getTime() - randInt(0, 365) * 24 * 3600 * 1000)
      : now;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isoTime(mode) {
  const h = mode === "random" ? randInt(0, 23) : 10;
  const m = mode === "random" ? randInt(0, 59) : 30;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function hexColor(mode) {
  if (mode === "random") {
    const n = randInt(0, 0xffffff);
    return `#${n.toString(16).padStart(6, "0")}`;
  }
  return "#4f8cff";
}

function numberInRange(el, mode) {
  const minAttr = el.getAttribute("min");
  const maxAttr = el.getAttribute("max");
  const stepAttr = el.getAttribute("step");

  const min = minAttr != null && minAttr !== "" ? Number(minAttr) : 1;
  const max = maxAttr != null && maxAttr !== "" ? Number(maxAttr) : min + 100;
  let step = stepAttr != null && stepAttr !== "" ? Number(stepAttr) : 1;
  if (!Number.isFinite(step) || step <= 0) step = 1;

  const raw = mode === "random" ? randInt(min, max) : Math.min(max, min + 1);
  const snapped = Math.round(raw / step) * step;
  return String(Math.min(max, Math.max(min, snapped)));
}

function chooseSelectValue(el, mode) {
  const options = Array.from(el.querySelectorAll("option")).filter((o) => {
    if (o.disabled) return false;
    const v = (o.getAttribute("value") ?? "").trim();
    if (v === "" && (o.textContent ?? "").trim() === "") return false;
    return true;
  });
  if (options.length === 0) return undefined;

  const prefer = options.find((o) => (o.getAttribute("value") ?? "").trim() !== "");
  if (mode === "smart" && prefer) return prefer.value;
  return pick(options).value;
}

const FFH = (globalThis.FFH = globalThis.FFH ?? {});

FFH.shouldSkipElement = function shouldSkipElement(el) {
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute("type") || "").toLowerCase();
  if (tag === "input" && type === "hidden") return true;
  if (el.hasAttribute("disabled")) return true;
  if (el.getAttribute("aria-disabled") === "true") return true;
  // Don't auto-fill file inputs for safety.
  if (tag === "input" && type === "file") return true;
  return false;
};

FFH.buildSmartValue = function buildSmartValue({ el, labelText, key, mode }) {
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute("type") || "").toLowerCase();
  const hint = detectHint(labelText, key);

  if (tag === "select") {
    return chooseSelectValue(el, mode);
  }

  if (tag === "textarea") {
    if (hint.isAddress) return mode === "random" ? `${randInt(10, 999)} Main St` : "123 Main St";
    if (hint.isSearch) return mode === "random" ? pick(["test", "hello", "invoice", "react", "api"]) : "test";
    return mode === "random"
      ? `Test message ${randInt(100, 999)}`
      : "Test message";
  }

  if (tag === "input") {
    if (type === "checkbox") return mode === "random" ? Math.random() > 0.4 : true;
    if (type === "radio") return mode === "random" ? Math.random() > 0.5 : true;

    if (type === "email") return validEmail(mode);
    if (type === "url") return validUrl(mode);
    if (type === "tel") return validPhone(mode);
    if (type === "date") return isoDate(mode);
    if (type === "time") return isoTime(mode);
    if (type === "color") return hexColor(mode);
    if (type === "number" || type === "range") return numberInRange(el, mode);

    if (type === "password" || hint.isPassword) {
      return mode === "random" ? `DevPass-${randInt(1000, 9999)}!` : "DevPass-1234!";
    }

    // Some forms use text input with semantic name/label.
    if (hint.isFullName) return mode === "random" ? "Alex Johnson" : "Dev Tester";
    if (hint.isFirstName) return mode === "random" ? pick(["Alex", "Sam", "Taylor", "Jordan"]) : "Dev";
    if (hint.isLastName) return mode === "random" ? pick(["Johnson", "Lee", "Kim", "Brown"]) : "Tester";
    if (hint.isCompany) return mode === "random" ? pick(["Acme Inc", "Contoso", "Globex"]) : "Acme Inc";
    if (hint.isCity) return mode === "random" ? pick(["Berlin", "Kyiv", "Warsaw", "Lisbon"]) : "Berlin";
    if (hint.isZip) return mode === "random" ? String(randInt(10000, 99999)) : "12345";
    if (hint.isPhone) return validPhone(mode);

    const nameAttr = (el.getAttribute("name") || "").toLowerCase();
    const idAttr = (el.getAttribute("id") || "").toLowerCase();
    const ph = (el.getAttribute("placeholder") || "").toLowerCase();
    const merged = `${nameAttr} ${idAttr} ${ph}`.trim();

    if (/\b(email|e-mail)\b/.test(merged)) return validEmail(mode);
    if (/\b(url|website|site)\b/.test(merged)) return validUrl(mode);
    if (/\b(phone|tel)\b/.test(merged)) return validPhone(mode);
    if (/\b(zip|postal)\b/.test(merged)) return mode === "random" ? String(randInt(10000, 99999)) : "12345";
    if (/\b(city)\b/.test(merged)) return mode === "random" ? pick(["Berlin", "Kyiv", "Warsaw", "Lisbon"]) : "Berlin";
    if (/\b(address)\b/.test(merged)) return mode === "random" ? `${randInt(10, 999)} Main St` : "123 Main St";

    // Default for text-like inputs.
    const base = labelText || merged || key || "field";
    const token = slugify(base) || "value";
    if (mode === "random") return `${token}-${randInt(10, 9999)}`;
    return `${token}-test`;
  }

  if (el.getAttribute("contenteditable") === "true") {
    return mode === "random" ? `Test content ${randInt(10, 9999)}` : "Test content";
  }

  return undefined;
};

