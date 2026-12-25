# Selah

The whole Bible as a one-verse-per-screen feed that ends at each chapter. Static site: no server, no build step, no tracking.

- `index.html` landing page, `app/` the app (`lib.js` holds the pure logic), `sw.js` offline support
- `data/` is generated: `python3 tools/build_data.py`, then check it with `python3 tools/check_data.py`
- Tests: `node tools/test.mjs` (logic, contrast) and `node tools/e2e.mjs` (real browser)
- Run locally: `python3 -m http.server 4173`, then open http://localhost:4173/

If files in `data/` change, raise the number in `selah-data-1` in both `sw.js` and `app/app.js`, or people keep the old copy.
Sources and licences are listed in the app under Settings. The Free Bible Version and Tyndale notes are CC BY-SA 4.0: keep the credits.
