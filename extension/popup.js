/**
 * popup.js — Drives the extension popup UI.
 */

const $ = (id) => document.getElementById(id);

const backendStatusEl = $("backendStatus");
const lastCaptureEl = $("lastCapture");
const bufferSizeEl = $("bufferSize");
const captureToggleEl = $("captureToggle");
const captureLabelEl = $("captureLabel");
const syncBtnEl = $("syncBtn");
const syncResultEl = $("syncResult");
const checkBtnEl = $("checkBtn");
const backendUrlEl = $("backendUrl");
const apiKeyEl = $("apiKey");
const saveBtnEl = $("saveBtn");

// ── Load current state ──────────────────────────────────────────────────

function refreshStatus() {
  chrome.runtime.sendMessage({ action: "getStatus" }, (status) => {
    if (chrome.runtime.lastError || !status) return;

    backendUrlEl.value = status.backendUrl || "";
    bufferSizeEl.textContent = status.bufferSize ?? 0;
    captureToggleEl.checked = !!status.captureEnabled;
    captureLabelEl.textContent = status.captureEnabled ? "On" : "Off";

    if (status.lastCapture) {
      const d = new Date(status.lastCapture);
      lastCaptureEl.textContent = d.toLocaleString();
    } else {
      lastCaptureEl.textContent = "—";
    }

    if (status.backendOnline === true) {
      backendStatusEl.className = "badge online";
      backendStatusEl.textContent = "Connected";
    } else if (status.backendOnline === false) {
      backendStatusEl.className = "badge offline";
      backendStatusEl.textContent = "Offline";
    } else {
      backendStatusEl.className = "badge unknown";
      backendStatusEl.textContent = "Unknown";
    }
  });

  chrome.storage.local.get({ apiKey: "" }, (data) => {
    apiKeyEl.value = data.apiKey || "";
  });
}

// ── Event handlers ──────────────────────────────────────────────────────

captureToggleEl.addEventListener("change", () => {
  const enabled = captureToggleEl.checked;
  captureLabelEl.textContent = enabled ? "On" : "Off";
  chrome.runtime.sendMessage({ action: "toggleCapture", enabled });
});

syncBtnEl.addEventListener("click", () => {
  syncBtnEl.disabled = true;
  syncResultEl.textContent = "Syncing...";
  chrome.runtime.sendMessage({ action: "forceSync" }, (resp) => {
    syncBtnEl.disabled = false;
    if (chrome.runtime.lastError) {
      syncResultEl.textContent = "Error: " + chrome.runtime.lastError.message;
      return;
    }
    syncResultEl.textContent = `Synced ${resp?.flushed ?? 0} item(s).`;
    setTimeout(() => (syncResultEl.textContent = ""), 4000);
    refreshStatus();
  });
});

checkBtnEl.addEventListener("click", () => {
  backendStatusEl.className = "badge unknown";
  backendStatusEl.textContent = "Checking...";
  chrome.runtime.sendMessage({ action: "checkBackend" }, (resp) => {
    if (resp?.online) {
      backendStatusEl.className = "badge online";
      backendStatusEl.textContent = "Connected";
    } else {
      backendStatusEl.className = "badge offline";
      backendStatusEl.textContent = "Offline";
    }
  });
});

saveBtnEl.addEventListener("click", () => {
  const url = backendUrlEl.value.trim().replace(/\/+$/, "");
  const key = apiKeyEl.value.trim();
  chrome.storage.local.set({ backendUrl: url || "http://127.0.0.1:8000", apiKey: key }, () => {
    saveBtnEl.textContent = "Saved!";
    setTimeout(() => (saveBtnEl.textContent = "Save Settings"), 1500);
  });
});

// ── Initialize ──────────────────────────────────────────────────────────

refreshStatus();
