export function getScopeKeyForUrl(urlString, scopeMode) {
  try {
    const url = new URL(urlString);
    if (scopeMode === "hostname") return `hostname:${url.hostname}`;
    if (scopeMode === "path") return `path:${url.hostname}${url.pathname || "/"}`;
    return `origin:${url.origin}`;
  } catch {
    return `origin:unknown`;
  }
}

