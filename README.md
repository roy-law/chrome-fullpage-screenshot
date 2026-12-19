# Full Page Screenshot

Minimal Manifest V3 Chrome extension that captures a full-page PNG of the current tab and downloads it automatically.

Click the toolbar icon, or press the shortcut, to capture. The file is saved as `<hostname>-<YYYYMMDD-HHMMSS>.png` (local time). If the tab has no hostname, the name starts with `page`.

## Load unpacked

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder (the one that contains `manifest.json`).

## Shortcut

Default: **Ctrl+Shift+S** (Windows/Linux) or **Command+Shift+S** (macOS).

To change it, open `chrome://extensions/shortcuts`.

## Debugging banner

Chrome may show a **started debugging this browser** banner while a capture runs. The extension uses the Chrome DevTools Protocol (`chrome.debugger`) to measure the full page and take a screenshot beyond the visible viewport. Chrome displays that banner whenever a debugger is attached. The extension detaches as soon as the capture finishes.

## Permissions

- **debugger** — attach to the active tab, read layout metrics, and capture the full page via the DevTools Protocol.
- **downloads** — save the PNG without a save dialog.
- **activeTab** — access the current tab only after you click the icon or use the shortcut.

## Known limits

- Very tall pages are clamped to **16384 CSS pixels** of height so the capture stays within a practical size.
- Restricted pages cannot be captured: `chrome://`, `chrome-extension://`, `edge://`, `about:`, `view-source:`, and the Chrome Web Store (`chromewebstore.google.com` and `chrome.google.com/webstore`). The toolbar badge briefly shows a red `!`.
- Sticky headers, lazy-loaded images, and content that only appears after scrolling may be missing or repeated, because the page is captured in one pass without scrolling.
- If another debugger is already attached to the tab, capture fails and the badge shows `!`.
