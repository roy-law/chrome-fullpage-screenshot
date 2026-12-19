const DB_NAME = "fullpage-screenshot";
const DB_VERSION = 1;
const STORE_NAME = "captures";
const MAX_CAPTURE_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CANVAS_EDGE = 16384;
const MAX_CANVAS_AREA = 16384 * 16384;

const CropMath = {
  clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  },

  normalizeRect(x1, y1, x2, y2) {
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    return {
      x,
      y,
      w: Math.abs(x2 - x1),
      h: Math.abs(y2 - y1),
    };
  },

  clampRect(rect, imgW, imgH) {
    let x1 = rect.x;
    let y1 = rect.y;
    let x2 = rect.x + rect.w;
    let y2 = rect.y + rect.h;
    if (x2 < x1) {
      const swap = x1;
      x1 = x2;
      x2 = swap;
    }
    if (y2 < y1) {
      const swap = y1;
      y1 = y2;
      y2 = swap;
    }

    x1 = CropMath.clamp(x1, 0, imgW);
    y1 = CropMath.clamp(y1, 0, imgH);
    x2 = CropMath.clamp(x2, 0, imgW);
    y2 = CropMath.clamp(y2, 0, imgH);

    return {
      x: Math.round(x1),
      y: Math.round(y1),
      w: Math.round(x2 - x1),
      h: Math.round(y2 - y1),
    };
  },

  clientToNative(clientX, clientY, imageRect, naturalWidth, naturalHeight) {
    const scaleX = naturalWidth / imageRect.width;
    const scaleY = naturalHeight / imageRect.height;
    return {
      x: CropMath.clamp((clientX - imageRect.left) * scaleX, 0, naturalWidth),
      y: CropMath.clamp((clientY - imageRect.top) * scaleY, 0, naturalHeight),
    };
  },

  nativeToDisplay(rect, imageRect, naturalWidth, naturalHeight) {
    const scaleX = imageRect.width / naturalWidth;
    const scaleY = imageRect.height / naturalHeight;
    return {
      left: rect.x * scaleX,
      top: rect.y * scaleY,
      width: rect.w * scaleX,
      height: rect.h * scaleY,
    };
  },

  exceedsCanvasLimit(width, height) {
    return width > MAX_CANVAS_EDGE || height > MAX_CANVAS_EDGE || width * height > MAX_CANVAS_AREA;
  },
};

if (typeof document !== "undefined") {
  initEditor();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { CropMath };
}

function initEditor() {
  const els = {
    meta: document.getElementById("meta"),
    status: document.getElementById("status"),
    stage: document.getElementById("stage"),
    wrap: document.getElementById("wrap"),
    shot: document.getElementById("shot"),
    overlay: document.getElementById("overlay"),
    selection: document.getElementById("selection"),
    readout: document.getElementById("readout"),
    dimTop: document.getElementById("dim-top"),
    dimLeft: document.getElementById("dim-left"),
    dimRight: document.getElementById("dim-right"),
    dimBottom: document.getElementById("dim-bottom"),
    error: document.getElementById("error"),
    errorText: document.getElementById("error-text"),
    saveSelection: document.getElementById("save-selection"),
    copySelection: document.getElementById("copy-selection"),
    saveFull: document.getElementById("save-full"),
    clearSelection: document.getElementById("clear-selection"),
    zoomToggle: document.getElementById("zoom-toggle"),
  };

  const state = {
    capture: null,
    objectUrl: null,
    selection: null,
    zoom: "fit",
    drag: null,
    copyResetTimer: null,
  };

  els.saveSelection.classList.add("primary");

  els.saveSelection.addEventListener("click", () => {
    saveSelection();
  });
  els.copySelection.addEventListener("click", () => {
    copySelection();
  });
  els.saveFull.addEventListener("click", () => {
    saveFullPage();
  });
  els.clearSelection.addEventListener("click", () => {
    clearSelection();
  });
  els.zoomToggle.addEventListener("click", () => {
    toggleZoom();
  });

  els.overlay.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("resize", renderSelection);
  window.addEventListener("keydown", onKeyDown);
  els.shot.addEventListener("load", () => {
    applyZoom();
    renderSelection();
  });

  loadCapture().catch((error) => {
    showFatal(error && error.message ? error.message : "Could not load this capture.");
  });

  async function loadCapture() {
    const captureId = new URLSearchParams(location.search).get("id");
    if (!captureId) {
      showFatal("No capture id was provided.");
      return;
    }

    const record = await getCapture(captureId);
    if (!record || !record.blob) {
      showFatal("This screenshot is missing or has expired. Capture the page again.");
      return;
    }
    if (Date.now() - record.createdAt > MAX_CAPTURE_AGE_MS) {
      showFatal("This screenshot has expired. Capture the page again.");
      return;
    }

    state.capture = record;
    state.objectUrl = URL.createObjectURL(record.blob);
    els.shot.src = state.objectUrl;
    els.meta.textContent = `${record.hostname} · ${record.width} × ${record.height} px`;
    els.stage.hidden = false;
    els.saveFull.disabled = false;
    els.copySelection.disabled = false;
    els.zoomToggle.disabled = false;
    updateButtons();
    setStatus("Drag to select an area. Enter saves the selection, Esc clears it.");
  }

  function showFatal(message) {
    els.stage.hidden = true;
    els.error.hidden = false;
    els.errorText.textContent = message;
    els.meta.textContent = "Unavailable";
    setStatus("");
  }

  function setStatus(message, kind) {
    if (!message) {
      els.status.hidden = true;
      els.status.textContent = "";
      els.status.className = "status";
      return;
    }
    els.status.hidden = false;
    els.status.textContent = message;
    els.status.className = kind ? `status ${kind}` : "status";
  }

  function imageMetrics() {
    const rect = els.shot.getBoundingClientRect();
    return {
      rect,
      naturalWidth: els.shot.naturalWidth || (state.capture && state.capture.width) || 1,
      naturalHeight: els.shot.naturalHeight || (state.capture && state.capture.height) || 1,
    };
  }

  function pointerToNative(event) {
    const { rect, naturalWidth, naturalHeight } = imageMetrics();
    return CropMath.clientToNative(event.clientX, event.clientY, rect, naturalWidth, naturalHeight);
  }

  function onPointerDown(event) {
    if (!state.capture || event.button !== 0) {
      return;
    }
    event.preventDefault();
    els.overlay.setPointerCapture(event.pointerId);

    const handle = event.target.closest("[data-handle]");
    const point = pointerToNative(event);
    const { naturalWidth, naturalHeight } = imageMetrics();

    if (handle && state.selection) {
      state.drag = {
        type: "resize",
        handle: handle.dataset.handle,
        origin: { ...state.selection },
      };
      return;
    }

    if (state.selection && pointInRect(point, state.selection)) {
      state.drag = {
        type: "move",
        start: point,
        origin: { ...state.selection },
      };
      return;
    }

    state.drag = {
      type: "create",
      start: point,
    };
    state.selection = CropMath.clampRect(
      { x: point.x, y: point.y, w: 0, h: 0 },
      naturalWidth,
      naturalHeight
    );
    renderSelection();
  }

  function onPointerMove(event) {
    if (!state.drag || !state.capture) {
      return;
    }

    const point = pointerToNative(event);
    const { naturalWidth, naturalHeight } = imageMetrics();

    if (state.drag.type === "create") {
      const rect = CropMath.normalizeRect(state.drag.start.x, state.drag.start.y, point.x, point.y);
      state.selection = CropMath.clampRect(rect, naturalWidth, naturalHeight);
    } else if (state.drag.type === "move") {
      const dx = point.x - state.drag.start.x;
      const dy = point.y - state.drag.start.y;
      const next = {
        x: state.drag.origin.x + dx,
        y: state.drag.origin.y + dy,
        w: state.drag.origin.w,
        h: state.drag.origin.h,
      };
      next.x = CropMath.clamp(next.x, 0, naturalWidth - next.w);
      next.y = CropMath.clamp(next.y, 0, naturalHeight - next.h);
      state.selection = CropMath.clampRect(next, naturalWidth, naturalHeight);
    } else if (state.drag.type === "resize") {
      state.selection = resizeSelection(state.drag.origin, state.drag.handle, point, naturalWidth, naturalHeight);
    }

    renderSelection();
  }

  function onPointerUp() {
    if (!state.drag) {
      return;
    }
    if (state.selection && (state.selection.w < 1 || state.selection.h < 1)) {
      state.selection = null;
    }
    state.drag = null;
    renderSelection();
    updateButtons();
  }

  function resizeSelection(origin, handle, point, imgW, imgH) {
    let left = origin.x;
    let top = origin.y;
    let right = origin.x + origin.w;
    let bottom = origin.y + origin.h;

    if (handle.includes("w")) left = point.x;
    if (handle.includes("e")) right = point.x;
    if (handle.includes("n")) top = point.y;
    if (handle.includes("s")) bottom = point.y;

    return CropMath.clampRect(CropMath.normalizeRect(left, top, right, bottom), imgW, imgH);
  }

  function pointInRect(point, rect) {
    return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
  }

  function renderSelection() {
    if (!state.capture) {
      return;
    }

    const { rect, naturalWidth, naturalHeight } = imageMetrics();
    const wrapWidth = rect.width;
    const wrapHeight = rect.height;

    if (!state.selection) {
      els.selection.hidden = true;
      setDim(els.dimTop, 0, 0, wrapWidth, wrapHeight);
      setDim(els.dimLeft, 0, 0, 0, 0);
      setDim(els.dimRight, 0, 0, 0, 0);
      setDim(els.dimBottom, 0, 0, 0, 0);
      return;
    }

    const display = CropMath.nativeToDisplay(state.selection, rect, naturalWidth, naturalHeight);
    els.selection.hidden = false;
    els.selection.style.left = `${display.left}px`;
    els.selection.style.top = `${display.top}px`;
    els.selection.style.width = `${display.width}px`;
    els.selection.style.height = `${display.height}px`;
    els.readout.textContent =
      `${state.selection.w} × ${state.selection.h} px` +
      `  ·  ${state.selection.x}, ${state.selection.y}`;

    setDim(els.dimTop, 0, 0, wrapWidth, display.top);
    setDim(els.dimLeft, 0, display.top, display.left, display.height);
    setDim(els.dimRight, display.left + display.width, display.top, wrapWidth - display.left - display.width, display.height);
    setDim(els.dimBottom, 0, display.top + display.height, wrapWidth, wrapHeight - display.top - display.height);
  }

  function setDim(el, left, top, width, height) {
    el.style.left = `${Math.max(0, left)}px`;
    el.style.top = `${Math.max(0, top)}px`;
    el.style.width = `${Math.max(0, width)}px`;
    el.style.height = `${Math.max(0, height)}px`;
  }

  function updateButtons() {
    const hasSelection = Boolean(state.selection && state.selection.w >= 1 && state.selection.h >= 1);
    els.saveSelection.disabled = !hasSelection;
    els.clearSelection.disabled = !hasSelection;
    els.copySelection.disabled = !state.capture;
    els.copySelection.textContent = hasSelection ? "Copy Selection" : "Copy Full Page";
  }

  function clearSelection() {
    state.selection = null;
    state.drag = null;
    renderSelection();
    updateButtons();
    setStatus("Selection cleared. Drag to select an area.");
  }

  function toggleZoom() {
    state.zoom = state.zoom === "fit" ? "native" : "fit";
    applyZoom();
    renderSelection();
  }

  function applyZoom() {
    const native = state.zoom === "native";
    els.wrap.classList.toggle("fit", !native);
    els.wrap.classList.toggle("native", native);
    if (native && els.shot.naturalWidth) {
      els.shot.style.width = `${els.shot.naturalWidth}px`;
      els.shot.style.height = `${els.shot.naturalHeight}px`;
    } else {
      els.shot.style.width = "";
      els.shot.style.height = "";
    }
    els.zoomToggle.textContent = native ? "Fit width" : "100%";
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (state.selection) {
        clearSelection();
      }
      return;
    }
    if (event.key === "Enter" && state.selection) {
      event.preventDefault();
      saveSelection();
    }
  }

  async function saveSelection() {
    if (!state.capture || !state.selection) {
      return;
    }
    try {
      const blob = await cropSelection(state.selection);
      downloadBlob(blob, `${state.capture.hostname}-${state.capture.timestamp}-crop.png`);
      setStatus("Selection saved.", "ok");
    } catch (error) {
      setStatus(error.message || "Could not save the selection.", "error");
    }
  }

  async function saveFullPage() {
    if (!state.capture) {
      return;
    }
    downloadBlob(state.capture.blob, `${state.capture.hostname}-${state.capture.timestamp}.png`);
    setStatus("Full page saved.", "ok");
  }

  async function copySelection() {
    if (!state.capture) {
      return;
    }
    try {
      const blob = state.selection ? await cropSelection(state.selection) : state.capture.blob;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      els.copySelection.textContent = "Copied!";
      setStatus("Copied to clipboard.", "ok");
      clearTimeout(state.copyResetTimer);
      state.copyResetTimer = setTimeout(() => {
        updateButtons();
      }, 1500);
    } catch (error) {
      setStatus(error.message || "Could not copy the image.", "error");
      els.copySelection.textContent = "Copy failed";
      clearTimeout(state.copyResetTimer);
      state.copyResetTimer = setTimeout(() => {
        updateButtons();
      }, 1500);
    }
  }

  async function cropSelection(selection) {
    if (CropMath.exceedsCanvasLimit(selection.w, selection.h)) {
      throw new Error(
        `This crop is ${selection.w} × ${selection.h} px, which exceeds the browser canvas limit. Select a smaller area or save the full page.`
      );
    }

    const bitmap = await createImageBitmap(state.capture.blob);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = selection.w;
      canvas.height = selection.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Could not create a canvas for cropping.");
      }
      ctx.drawImage(
        bitmap,
        selection.x,
        selection.y,
        selection.w,
        selection.h,
        0,
        0,
        selection.w,
        selection.h
      );
      const blob = await canvasToBlob(canvas);
      if (!blob) {
        throw new Error("Cropping failed. The selected area may be too large for this browser.");
      }
      return blob;
    } finally {
      bitmap.close();
    }
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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

async function getCapture(id) {
  const db = await openCaptureDb();
  try {
    const tx = db.transaction(STORE_NAME, "readonly");
    return await idbRequest(tx.objectStore(STORE_NAME).get(id));
  } finally {
    db.close();
  }
}
