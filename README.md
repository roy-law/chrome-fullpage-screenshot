# Full Page Screenshot

Capture a full-page PNG of the current Chrome tab, then crop, copy, or save the area you want.

## Features

- Full-page capture of the active tab, including content below the fold
- Post-capture editor: drag to select, move, and resize a crop
- Save the selection or full page as PNG, or copy to the clipboard
- Toolbar click or keyboard shortcut
- Manifest V3, no build step — load the folder unpacked

## Quick Install

### Option A: GitHub Release ZIP

1. Download `chrome-fullpage-screenshot-v1.1.0.zip` from [GitHub Releases](https://github.com/roy-law/chrome-fullpage-screenshot/releases).
2. Unzip it.
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the unzipped folder (the one that contains `manifest.json`).

### Option B: git clone

```bash
git clone https://github.com/roy-law/chrome-fullpage-screenshot.git
```

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select the cloned `chrome-fullpage-screenshot` folder.

## Workflow

1. Capture the current tab with the toolbar icon or the keyboard shortcut.
2. The extension opens an editor tab with the full-page screenshot.
3. Drag to select an area. Drag inside the selection to move it, or use the handles to resize.
4. Save the crop, copy it, or save the full uncropped page.

Crops are exported at the screenshot’s native pixel resolution. Files are named `<hostname>-<YYYYMMDD-HHMMSS>-crop.png` or `<hostname>-<YYYYMMDD-HHMMSS>.png` (local time).

## Keyboard Shortcut

- **macOS:** `Command+Shift+S`
- **Windows/Linux:** `Ctrl+Shift+S`

Change the shortcut at `chrome://extensions/shortcuts`. Clicking the toolbar icon also captures.

In the editor:

- **Enter** — save the current selection as PNG
- **Esc** — clear the selection

## Permissions

- **debugger** — Measures the full page and captures it with Chrome’s DevTools Protocol. Chrome may show a **started debugging this browser** banner while a capture runs; the extension detaches as soon as the capture finishes.
- **activeTab** — Accesses the current tab only after you click the icon or use the shortcut.

Saving and copying happen in the editor tab. The extension does not need the `downloads` permission.

## Known limits

- Very tall pages are clamped to **16384 CSS pixels** of height.
- Restricted pages cannot be captured: `chrome://`, `chrome-extension://`, `edge://`, `about:`, `view-source:`, and the Chrome Web Store. The toolbar badge briefly shows a red `!`.
- Sticky headers, lazy-loaded images, and content that appears only after scrolling may be missing or repeated, because the page is captured in one pass without scrolling.
- If another debugger is already attached to the tab, capture fails and the badge shows `!`.
- Captures stay in the extension’s local IndexedDB for cropping (about 5 recent shots, or 24 hours) and are then discarded.
- Extremely large crops can exceed the browser canvas limit; the editor will ask you to select a smaller area.

## License

[MIT](LICENSE) © 2026 Roy Law
