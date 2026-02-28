/**
 * injected.js — Runs in the MAIN world (page context).
 *
 * Monkey-patches window.fetch and XMLHttpRequest to intercept Google Flights
 * API responses. Captured payloads are forwarded to the content script via
 * window.postMessage.
 *
 * IMPORTANT: This file must NOT break the host page. Every override is
 * wrapped in try/catch so Google Flights continues to work even if our
 * interception logic throws.
 */

(function () {
  "use strict";

  const CHANNEL = "__flights_scraper__";

  // URL fragments that indicate a Google Flights data response.
  // Google may change these at any time — update as needed.
  const URL_PATTERNS = [
    "/batchexecute",
    "/travel/flights/search",
    "travel/flights",
  ];

  function urlMatches(url) {
    if (!url) return false;
    const s = typeof url === "string" ? url : url.toString();
    return URL_PATTERNS.some((p) => s.includes(p));
  }

  function safeSend(data) {
    try {
      window.postMessage({ channel: CHANNEL, payload: data }, "*");
    } catch (_) {
      /* never throw into page context */
    }
  }

  // ── fetch override ────────────────────────────────────────────────────
  const originalFetch = window.fetch;

  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);

    try {
      const requestUrl =
        typeof args[0] === "string"
          ? args[0]
          : args[0] instanceof Request
            ? args[0].url
            : String(args[0]);

      if (urlMatches(requestUrl)) {
        const clone = response.clone();
        clone
          .text()
          .then((bodyText) => {
            safeSend({
              type: "fetch",
              url: requestUrl,
              status: clone.status,
              body: bodyText,
              capturedAt: new Date().toISOString(),
            });
          })
          .catch(() => {});
      }
    } catch (_) {
      /* swallow — never interfere with the real fetch */
    }

    return response;
  };

  // ── XMLHttpRequest override ───────────────────────────────────────────
  const XHROpen = XMLHttpRequest.prototype.open;
  const XHRSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__flightsUrl = url;
    return XHROpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    try {
      if (urlMatches(this.__flightsUrl)) {
        this.addEventListener("load", function () {
          try {
            safeSend({
              type: "xhr",
              url: this.__flightsUrl,
              status: this.status,
              body: this.responseText,
              capturedAt: new Date().toISOString(),
            });
          } catch (_) {}
        });
      }
    } catch (_) {}
    return XHRSend.apply(this, args);
  };

  console.log("[Flights Scraper] Network interception active.");
})();
