# Tests

- `node manager/tests/core.test.js`: WHS and scoring calculations (no dependencies).
- `manager/tests/e2e.test.js`: full click-through of admin and player pages in local demo mode.
  Serve the `manager/` folder (for example `python3 -m http.server 8765` inside it), then run
  `node manager/tests/e2e.test.js [folder-for-screenshots]`. Needs Playwright with Chromium.
- `manager/tests/guide-shots.js [folder]`: walks the admin test guide (`manager/guide/`) in demo mode and takes its screenshots (PNG; the guide uses WebP copies, 1600 px wide for the laptop and 640 px for the phone).
