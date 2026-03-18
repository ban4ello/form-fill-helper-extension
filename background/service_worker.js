import { getActiveTab } from "./tab.js";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (!message || typeof message !== "object") return;

      if (message.type === "FFH_PING") {
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "FFH_GET_ACTIVE_TAB_URL") {
        const tab = await getActiveTab();
        sendResponse({ ok: true, url: tab?.url ?? null });
        return;
      }

      sendResponse({ ok: false, error: "Unknown message type" });
    } catch (e) {
      sendResponse({ ok: false, error: e?.message ?? String(e) });
    }
  })();

  return true;
});

