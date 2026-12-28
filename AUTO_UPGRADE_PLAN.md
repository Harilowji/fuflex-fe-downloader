# AUTO_UPGRADE_PLAN — `fuflex-fe-downloader`

Branch: `agy-auto-upgrade` (prior uncommitted local edits preserved in baseline commit `d8cb5c0`)
Audit Date: 2026-12-28

## P0 — Security & Service Worker Resilience
1. **Tighten MV3 `host_permissions` (`manifest.json`)**:
   - Replaced wildcard `*://*/*` (which exposed plain HTTP across all sites) with `"https://www.fuflex.site/*"` and `"https://*/*"` for HTTPS CDN image downloads.
2. **Sender Verification & Image Size Cap (`scripts/content.js`, `scripts/background.js`, `popup/popup.js`)**:
   - Added `sender.id === chrome.runtime.id` checks to content and popup `onMessage` listeners.
   - Added a `25 MB` (`MAX_IMAGE_BYTES`) guard in `fetchImageWithFallback()` against oversized/malformed responses crashing the MV3 Service Worker.
3. **Always Sanitize Export Filenames (`popup/popup.html`, `popup/popup.js`)**:
   - Loaded `../scripts/utils.js` in `popup.html` and sanitized output filenames via `sanitizeFilename()` before triggering ZIP/PDF downloads.

## P1 — UX & Validation
1. **Custom Filename & Question Range Filter (`popup/popup.html`, `popup/popup.css`, `popup/popup.js`, `scripts/utils.js`)**:
   - Added an editable output filename field (auto-populated from exam title) and `Từ câu` / `Đến câu` range inputs with live inline validation (preventing inverted ranges without blocking dialogs).

## P2 — High-Impact Upgrades & Tests
1. **Range Helper & Regression Suite (`scripts/utils.js`, `tests/downloader.test.mjs`)**:
   - Added `sliceQuestionRange(items, startIdx, endIdx)` helper and expanded tests to verify MV3 manifest hardening, range slicing, and zero `innerHTML`/`alert()` in `popup/popup.js`.
