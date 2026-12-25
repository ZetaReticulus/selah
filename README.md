# Selah

The whole Bible as a one-verse-per-screen feed that ends at each chapter. Static site: no server, no build step, no tracking.

- `index.html` landing page, `app/` the app (`lib.js` holds the pure logic), `sw.js` offline support
- `data/` is generated: `python3 tools/build_data.py`, then check it with `python3 tools/check_data.py`
- Tests: `node tools/test.mjs` (logic, contrast) and `node tools/e2e.mjs` (real browser)
- Publish: `tools/deploy.sh` sends the last commit to Cloudflare Pages
- Run locally: `python3 -m http.server 4173`, then open http://localhost:4173/

If files in `data/` change, raise the number in `selah-data-1` in both `sw.js` and `app/app.js`, or people keep the old copy.
## Staying free

Selah is free forever: no paid tier, trial, ads, donations or accounts. To keep that affordable, do not add anything that costs money per reader:

- no server code, database or AI calls; files only
- no text that needs a paid licence (NIV, ESV, NLT)
- the Content-Security-Policy line in both `index.html` files blocks every outside server except the narrator audio; `tools/e2e.mjs` fails if anything else is contacted

Any static host works. The narrator audio is served by AO Lab, not by us. If it ever goes away, on-device read-aloud still works.

## Licences

The code is [AGPL-3.0](LICENSE): use it, change it and share it, but if you publish a changed version, publish its code too.

The code licence does not cover the texts and fonts, which keep their own terms:

| What | Terms |
|---|---|
| Berean Standard Bible and interlinear, World English Bible, King James Version, Young's Literal Translation | Public domain |
| Jamieson-Fausset-Brown, John Gill | Public domain |
| Free Bible Version, © Jonathan Gallagher | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), reformatted |
| Tyndale Open Study Notes, © Tyndale House Publishers | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), reformatted |
| Lexicon, STEPBible.org, Tyndale House Cambridge | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reformatted |
| Cross-references, OpenBible.info | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), trimmed |
| Topic lists, AO Lab | [MIT](data/LICENSE-topics.txt) |
| Fonts | [SIL Open Font License](fonts/OFL.txt) |

Most of the data comes through the [Free Use Bible API](https://bible.helloao.org).

The King James Version is under Crown rights in the United Kingdom.
