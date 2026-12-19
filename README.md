# Full Page Screenshot

Capture a full-page PNG of the current Chrome tab with one click or a keyboard shortcut.

## Features

- Full-page capture of the active tab, including content below the fold
- Toolbar click or keyboard shortcut
- Automatic download named `<hostname>-<YYYYMMDD-HHMMSS>.png` (local time)
- Manifest V3, no build step — load the folder unpacked

## Quick Install

### Option A: GitHub Release ZIP

1. Download `chrome-fullpage-screenshot-v1.0.0.zip` from [GitHub Releases](https://github.com/roy-law/chrome-fullpage-screenshot/releases).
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

## Keyboard Shortcut

- **macOS:** `Command+Shift+S`
- **Windows/Linux:** `Ctrl+Shift+S`

Change the shortcut at `chrome://extensions/shortcuts`. Clicking the toolbar icon also captures.

## Permissions

- **debugger** — Measures the full page and captures it with Chrome’s DevTools Protocol. Chrome may show a **started debugging this browser** banner while a capture runs; the extension detaches as soon as the capture finishes.
- **downloads** — Saves the PNG to your downloads folder without a save dialog.
- **activeTab** — Accesses the current tab only after you click the icon or use the shortcut.

## Known limits

- Very tall pages are clamped to **16384 CSS pixels** of height.
- Restricted pages cannot be captured: `chrome://`, `chrome-extension://`, `edge://`, `about:`, `view-source:`, and the Chrome Web Store. The toolbar badge briefly shows a red `!`.
- Sticky headers, lazy-loaded images, and content that appears only after scrolling may be missing or repeated, because the page is captured in one pass without scrolling.
- If another debugger is already attached to the tab, capture fails and the badge shows `!`.

## License

[MIT](LICENSE) © 2026 Roy Law
