/**
 * background.js — Manifest V3 Service Worker.
 *
 * Receives captured flight data from the content script, buffers it,
 * and sends it to the FastAPI backend. Handles retry logic and
 * anti-detection delays.
 */

const DEFAULT_BACKEND_URL = "http://127.0.0.1:8000";
const DEFAULT_API_KEY = "dev-api-key-change-me";
const SEND_DELAY_MIN_MS = 1000;
const SEND_DELAY_MAX_MS = 3000;
const MAX_BUFFER_SIZE = 200;
const RETRY_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 2000;

// In-memory buffer for captured data (lost if the service worker is unloaded).
// Persistent buffer is in chrome.storage.local.
let captureBuffer = [];
let captureEnabled = false;

// ── Helpers ─────────────────────────────────────────────────────────────

function randomDelay() {
  return (
    Math.floor(Math.random() * (SEND_DELAY_MAX_MS - SEND_DELAY_MIN_MS)) +
    SEND_DELAY_MIN_MS
  );
}

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(
      { backendUrl: DEFAULT_BACKEND_URL, apiKey: DEFAULT_API_KEY },
      resolve
    );
  });
}

async function updateState(patch) {
  return new Promise((resolve) => {
    chrome.storage.local.set(patch, resolve);
  });
}

async function loadBuffer() {
  return new Promise((resolve) => {
    chrome.storage.local.get({ buffer: [] }, (result) => {
      captureBuffer = result.buffer || [];
      resolve(captureBuffer);
    });
  });
}

async function persistBuffer() {
  const toSave = captureBuffer.slice(-MAX_BUFFER_SIZE);
  return new Promise((resolve) => {
    chrome.storage.local.set({ buffer: toSave }, resolve);
  });
}

// ── Sending data to backend ─────────────────────────────────────────────

async function sendToBackend(item) {
  const { backendUrl, apiKey } = await getSettings();
  const url = `${backendUrl}/api/v1/flight-data`;

  let rawJson;
  try {
    rawJson = JSON.parse(item.body);
  } catch {
    rawJson = item.body;
  }

  const body = {
    raw_json: rawJson,
    endpoint_url: item.url || null,
    search_url: item.searchUrl || null,
    timestamp: item.capturedAt || new Date().toISOString(),
    user_agent: navigator.userAgent,
    origin: null,
    destination: null,
    departure_date: null,
    return_date: null,
  };

  // Try to extract route info from the search URL.
  if (item.searchUrl) {
    try {
      const parsed = new URL(item.searchUrl);
      const path = parsed.pathname + parsed.search;
      // Google Flights URLs often encode route as path segments or query params.
      // This is best-effort; the raw data is always stored regardless.
      const routeMatch = path.match(
        /flights\/([A-Z]{3})\/([A-Z]{3})/i
      );
      if (routeMatch) {
        body.origin = routeMatch[1].toUpperCase();
        body.destination = routeMatch[2].toUpperCase();
      }
    } catch (_) {}
  }

  for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt++) {
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": apiKey,
        },
        body: JSON.stringify(body),
      });

      if (resp.ok) {
        await updateState({ lastCapture: new Date().toISOString(), backendOnline: true });
        return true;
      }

      console.warn(`[Flights Scraper] Backend returned ${resp.status}`);
    } catch (err) {
      console.warn(`[Flights Scraper] Attempt ${attempt + 1} failed:`, err.message);
    }

    if (attempt < RETRY_ATTEMPTS - 1) {
      await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS * (attempt + 1)));
    }
  }

  await updateState({ backendOnline: false });
  return false;
}

async function flushBuffer() {
  await loadBuffer();
  const pending = [...captureBuffer];
  let sent = 0;

  for (const item of pending) {
    const ok = await sendToBackend(item);
    if (ok) {
      sent++;
      captureBuffer = captureBuffer.filter((i) => i !== item);
    } else {
      break;
    }
  }

  await persistBuffer();
  return sent;
}

// ── Message handling ────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "captured" && message.payload) {
    handleCapture(message.payload).then(() => sendResponse({ ok: true }));
    return true; // keep channel open for async response
  }

  if (message.action === "getStatus") {
    getStatus().then(sendResponse);
    return true;
  }

  if (message.action === "forceSync") {
    flushBuffer().then((count) => sendResponse({ flushed: count }));
    return true;
  }

  if (message.action === "toggleCapture") {
    captureEnabled = message.enabled;
    updateState({ captureEnabled }).then(() =>
      sendResponse({ captureEnabled })
    );
    return true;
  }

  if (message.action === "checkBackend") {
    checkBackendHealth().then(sendResponse);
    return true;
  }
});

async function handleCapture(payload) {
  // Only buffer if capturing is enabled.
  if (!captureEnabled) return;

  await loadBuffer();
  captureBuffer.push(payload);
  await persistBuffer();

  // Anti-detection: random delay before sending.
  const delay = randomDelay();
  await new Promise((r) => setTimeout(r, delay));

  await sendToBackend(payload);

  // Remove from buffer after successful send.
  captureBuffer = captureBuffer.filter((i) => i !== payload);
  await persistBuffer();
}

async function getStatus() {
  const settings = await getSettings();
  await loadBuffer();
  return new Promise((resolve) => {
    chrome.storage.local.get(
      { lastCapture: null, backendOnline: null, captureEnabled: false },
      (state) => {
        captureEnabled = state.captureEnabled;
        resolve({
          backendUrl: settings.backendUrl,
          lastCapture: state.lastCapture,
          backendOnline: state.backendOnline,
          captureEnabled: state.captureEnabled,
          bufferSize: captureBuffer.length,
        });
      }
    );
  });
}

async function checkBackendHealth() {
  const { backendUrl } = await getSettings();
  try {
    const resp = await fetch(`${backendUrl}/api/v1/health`);
    const data = await resp.json();
    await updateState({ backendOnline: resp.ok });
    return { online: resp.ok, ...data };
  } catch (err) {
    await updateState({ backendOnline: false });
    return { online: false, error: err.message };
  }
}

// Restore captureEnabled state on startup.
chrome.storage.local.get({ captureEnabled: false }, (state) => {
  captureEnabled = state.captureEnabled;
});

console.log("[Flights Scraper] Background service worker started.");
