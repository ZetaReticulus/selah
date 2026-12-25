// Renders icons/icon.svg to PNG. PW=/path/to/playwright-core/index.mjs node tools/icons.mjs
import { readFileSync } from 'node:fs';
const { chromium } = await import(process.env.PW || 'playwright-core');
const dir = new URL('../icons/', import.meta.url).pathname, svg = readFileSync(`${dir}icon.svg`, 'utf8'), b = await chromium.launch({ channel: 'chrome' });
for (const s of [180, 192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${svg}`); await p.screenshot({ path: `${dir}icon-${s}.png` }); }
await b.close();
