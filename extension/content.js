/**
 * content.js — Content script running in an ISOLATED world.
 *
 * 1. Injects `injected.js` into the page's MAIN world so it can patch fetch/XHR.
 * 2. Listens for window.postMessage from the injected script.
 * 3. Forwards captured data to the background service worker.
 */

(function () {
  "use strict";

  const CHANNEL = "__flights_scraper__";

  // Inject the MAIN-world script into the page.
  const script = document.createElement("script");
  script.src = chrome.runtime.getURL("injected.js");
  script.onload = () => script.remove();
  (document.head || document.documentElement).appendChild(script);

  // Listen for messages from the injected script.
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (!event.data || event.data.channel !== CHANNEL) return;

    const payload = event.data.payload;
    if (!payload) return;

    // Attach the current page URL (the Google Flights search URL).
    payload.searchUrl = window.location.href;

    // Forward to the background service worker.
    chrome.runtime.sendMessage(
      { action: "captured", payload: payload },
      () => {
        if (chrome.runtime.lastError) {
          console.warn(
            "[Flights Scraper] Could not reach background:",
            chrome.runtime.lastError.message
          );
        }
      }
    );
  });

  console.log("[Flights Scraper] Content script loaded.");
})();
