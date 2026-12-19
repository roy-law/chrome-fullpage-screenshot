const MAX_CAPTURE_HEIGHT = 16384;
const BADGE_ERROR_MS = 3000;
const capturingTabIds = new Set();
const badgeTimers = new Map();

const DB_NAME = "fullpage-screenshot";
const DB_VERSION = 1;
const STORE_NAME = "captures";
const MAX_STORED_CAPTURES = 5;
const MAX_CAPTURE_AGE_MS = 24 * 60 * 60 * 1000;

const RESTRICTED_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "edge://",
  "about:",
  "view-source:",
];

chrome.action.onClicked.addListener((tab) => {
  captureFullPage(tab);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "take-fullpage-screenshot") {
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await captureFullPage(tab);
});

async function captureFullPage(tab) {
  if (!tab || tab.id == null) {
    console.warn("Full-page screenshot skipped: no active tab.");
    await showErrorBadge();
    return;
  }

  if (capturingTabIds.has(tab.id)) {
    console.warn("Full-page screenshot skipped: capture already in progress for this tab.");
    return;
  }

  capturingTabIds.add(tab.id);

  try {
    const url = tab.url || "";
    if (isRestrictedUrl(url)) {
      console.warn("Full-page screenshot skipped: restricted page.", url || "(unknown URL)");
      await showErrorBadge(tab.id);
      return;
    }

    await showProgressBadge(tab.id);

    const target = { tabId: tab.id };
    try {
      await chrome.debugger.attach(target, "1.3");
    } catch (error) {
      console.warn("Full-page screenshot failed: could not attach debugger.", error);
      await showErrorBadge(tab.id);
      return;
    }

    try {
      const metrics = await chrome.debugger.sendCommand(target, "Page.getLayoutMetrics");
      const size = metrics.cssContentSize || metrics.contentSize;
      if (!size || !size.width || !size.height) {
        throw new Error("Page.getLayoutMetrics returned no usable content size.");
      }

      const width = Math.max(1, Math.ceil(size.width));
      let height = Math.max(1, Math.ceil(size.height));
      if (height > MAX_CAPTURE_HEIGHT) {
        console.warn(
          `Page height ${height}px exceeds ${MAX_CAPTURE_HEIGHT}px; clamping capture height.`
        );
        height = MAX_CAPTURE_HEIGHT;
      }

      const screenshot = await chrome.debugger.sendCommand(target, "Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        fromSurface: true,
        clip: { x: 0, y: 0, width, height, scale: 1 },
      });

      if (!screenshot || !screenshot.data) {
        throw new Error("Page.captureScreenshot returned no image data.");
      }

      const hostname = sanitizeHostname(url);
      const timestamp = formatLocalTimestamp(new Date());
      const blob = base64ToBlob(screenshot.data, "image/png");
      const pixels = await readImageSize(blob, width, height);
      const captureId = crypto.randomUUID();

      await saveCapture({
        id: captureId,
        blob,
        hostname,
        timestamp,
        width: pixels.width,
        height: pixels.height,
        createdAt: Date.now(),
      });
      await pruneCaptures();

      await chrome.tabs.create({
        url: chrome.runtime.getURL(`editor.html?id=${encodeURIComponent(captureId)}`),
      });

      await clearBadge(tab.id);
    } catch (error) {
      console.warn("Full-page screenshot failed.", error);
      await showErrorBadge(tab.id);
    } finally {
      try {
        await chrome.debugger.detach(target);
      } catch {
        // Debugger may already be detached; ignore.
      }
    }
  } catch (error) {
    console.warn("Full-page screenshot failed.", error);
    await showErrorBadge(tab.id);
  } finally {
    capturingTabIds.delete(tab.id);
  }
}

function isRestrictedUrl(url) {
  if (!url) {
    return true;
  }

  const lower = url.toLowerCase();
  if (RESTRICTED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return true;
  }

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === "chromewebstore.google.com") {
      return true;
    }
    if (host === "chrome.google.com" && parsed.pathname.toLowerCase().startsWith("/webstore")) {
      return true;
    }
  } catch {
    return true;
  }

  return false;
}

function sanitizeHostname(url) {
  try {
    const hostname = new URL(url).hostname || "";
    const sanitized = hostname.replace(/[^a-zA-Z0-9.-]+/g, "-").replace(/^-+|-+$/g, "");
    return sanitized || "page";
  } catch {
    return "page";
  }
}

function formatLocalTimestamp(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  const chunk = 0x8000;
  for (let offset = 0; offset < binary.length; offset += chunk) {
    const slice = binary.slice(offset, offset + chunk);
    for (let i = 0; i < slice.length; i += 1) {
      bytes[offset + i] = slice.charCodeAt(i);
    }
  }
  return new Blob([bytes], { type });
}

async function readImageSize(blob, fallbackWidth, fallbackHeight) {
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: fallbackWidth, height: fallbackHeight };
  }
}

function openCaptureDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveCapture(record) {
  const db = await openCaptureDb();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    await idbRequest(tx.objectStore(STORE_NAME).put(record));
  } finally {
    db.close();
  }
}

async function pruneCaptures() {
  const db = await openCaptureDb();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const records = await idbRequest(store.getAll());
    const now = Date.now();
    records.sort((a, b) => b.createdAt - a.createdAt);

    const keepIds = new Set(
      records
        .filter((record) => now - record.createdAt <= MAX_CAPTURE_AGE_MS)
        .slice(0, MAX_STORED_CAPTURES)
        .map((record) => record.id)
    );

    await Promise.all(
      records.filter((record) => !keepIds.has(record.id)).map((record) => idbRequest(store.delete(record.id)))
    );
  } finally {
    db.close();
  }
}

async function showProgressBadge(tabId) {
  clearBadgeTimer(tabId);
  await chrome.action.setBadgeBackgroundColor({ tabId, color: "#5f6368" });
  await chrome.action.setBadgeText({ tabId, text: "..." });
}

async function showErrorBadge(tabId) {
  clearBadgeTimer(tabId);
  const details = tabId == null ? {} : { tabId };
  await chrome.action.setBadgeBackgroundColor({ ...details, color: "#d93025" });
  await chrome.action.setBadgeText({ ...details, text: "!" });
  const timer = setTimeout(() => {
    chrome.action.setBadgeText({ ...details, text: "" }).catch(() => {});
    badgeTimers.delete(tabId);
  }, BADGE_ERROR_MS);
  badgeTimers.set(tabId, timer);
}

async function clearBadge(tabId) {
  clearBadgeTimer(tabId);
  await chrome.action.setBadgeText({ tabId, text: "" });
}

function clearBadgeTimer(tabId) {
  const timer = badgeTimers.get(tabId);
  if (timer) {
    clearTimeout(timer);
    badgeTimers.delete(tabId);
  }
}
