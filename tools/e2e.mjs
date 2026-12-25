// Real-browser checks in Chrome, or in Safari's engine with ENGINE=webkit. Needs playwright-core: PW=/path/to/node_modules/playwright-core/index.mjs node tools/e2e.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
const pw = await import(process.env.PW || 'playwright-core'), engine = process.env.ENGINE || 'chromium';
const ROOT = new URL('..', import.meta.url).pathname, PORT = 4199, URL_ = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let server = spawn('python3', ['-m', 'http.server', String(PORT), '-d', ROOT], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const browser = await pw[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
let ran = 0, failed = 0;
async function test(name, fn, { expectBlocked, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true, ...opts });
  if (engine === 'chromium') await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URL_ });
  const p = await ctx.newPage(), errors = [];
  // WebKit words a fetch cancelled by leaving the page as an access control error.
  p.on('pageerror', (e) => !/due to access control checks/.test(e.message) && errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/due to access control checks/.test(m.text()) && errors.push(m.text()));
  // The free promise: no tracker, ad, checkout or paid API is ever contacted.
  p.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(URL_) && errors.push(`outside request: ${r.url()}`));
  try { await fn(p, ctx); if (!expectBlocked) assert.deepEqual(errors, [], 'no page errors'); console.log('ok  ', name); ran++; }
  catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join('\n     ')); if (SHOTS) await p.screenshot({ path: `${SHOTS}/FAIL-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
  await ctx.close();
}
const open = async (p, hash = '') => { await p.goto(`${URL_}/app/${hash}`); await p.waitForSelector('main > section:not([hidden])'); };
const at = (p, ref) => p.waitForFunction((r) => location.hash === `#${r}`, ref, { timeout: 6000 });
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(450); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.selah || '{}'));
const lum = (p) => p.evaluate(() => getComputedStyle(document.querySelector('#sky')).backgroundImage);

await test('first run offers a start, then reads John 1', async (p) => {
  await open(p); await shot(p, '01-today-first');
  await p.getByRole('link', { name: 'Start with John' }).click(); await at(p, 'JHN.1.1');
  assert.match(await p.locator('#feed').innerText(), /In the beginning was the Word/);
  assert.equal(await p.locator('#where').innerText(), 'John 1'); await shot(p, '02-feed');
});
await test('swiping moves one verse, changes the light and keeps the place', async (p) => {
  await open(p, '#JHN.3.16'); await at(p, 'JHN.3.16'); await shot(p, '03-john316'); const before = await lum(p);
  await p.locator('#feed').focus(); await p.keyboard.press('ArrowDown'); await at(p, 'JHN.3.17');
  assert.notEqual(await lum(p), before);
  await p.mouse.move(150, 400); await p.mouse.wheel(0, 700); await at(p, 'JHN.3.18');
  await p.goto(`${URL_}/app/`); await p.getByRole('link', { name: 'Keep reading' }).click(); await at(p, 'JHN.3.18');
});
await test('a chapter ends at night, is marked read, then continues and goes back', async (p) => {
  await open(p, '#JHN.3.36'); await at(p, 'JHN.3.36'); await p.locator('#feed').focus(); await p.keyboard.press('ArrowDown');
  await p.waitForSelector('body.night'); assert.match(await p.locator('.end').innerText(), /John 3 ends here/); await shot(p, '04-end');
  assert.ok((await stored(p)).read['JHN.3']); assert.equal(await p.locator('#rail').isVisible(), false);
  await p.locator('#feed').focus(); await p.keyboard.press('ArrowDown'); await at(p, 'JHN.4.1'); assert.equal(await p.locator('#where').innerText(), 'John 4');
  await p.waitForTimeout(300); await p.keyboard.press('ArrowUp'); await at(p, 'JHN.3.36');
});
await test('first and last chapters of the Bible have clean edges', async (p) => {
  await open(p, '#GEN.1.1'); await at(p, 'GEN.1.1'); await p.locator('#feed').focus(); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(400); await at(p, 'GEN.1.1');
  await p.goto(`${URL_}/app/#REV.22.21`); await p.reload(); await at(p, 'REV.22.21'); await p.locator('#feed').focus(); await p.keyboard.press('ArrowDown'); await p.waitForSelector('body.night');
  assert.equal(await p.locator('[data-go-now]').count(), 0);
});
await test('study: every tab has real content', async (p) => {
  await open(p, '#JHN.3.16'); await at(p, 'JHN.3.16'); await p.locator('.card[data-id="JHN.3.16"] .verse').click();
  const s = p.locator('#sheet'); await s.getByText('Tyndale Open Study Notes', { exact: false }).first().waitFor(); assert.match(await s.innerText(), /Free Bible Version/); await shot(p, '05-meaning');
  await s.getByRole('tab', { name: 'Words' }).click(); await s.getByText('ēgapēsen').waitFor(); await shot(p, '06-words');
  await s.getByText('ēgapēsen').click(); await s.getByText('Used 143 times').waitFor(); await shot(p, '07-word');
  await s.getByRole('button', { name: 'Back', exact: true }).click(); await s.getByText('ēgapēsen').waitFor();
  await s.getByRole('tab', { name: 'Compare' }).click(); await s.getByText('only begotten Son', { exact: false }).waitFor(); await shot(p, '08-compare');
  await s.getByRole('tab', { name: 'Related' }).click(); await s.getByText('Romans 5:8').waitFor(); await shot(p, '09-related');
  await s.getByText('Romans 5:8').click(); await at(p, 'ROM.5.8'); assert.equal(await s.isVisible(), false);
});
await test('Hebrew runs right to left', async (p) => {
  await open(p, '#PSA.23.1'); await at(p, 'PSA.23.1'); await shot(p, '10-psalm'); await p.locator('[data-act=study]').click(); await p.getByRole('tab', { name: 'Words' }).click();
  const [a, b] = await Promise.all([0, 1].map((i) => p.locator('.words button').nth(i).boundingBox())); assert.ok(a.x > b.x, 'first word sits to the right'); await shot(p, '11-hebrew');
});
await test('save and note survive a reload, show in the library and can be removed', async (p) => {
  await open(p, '#PHP.4.6'); await at(p, 'PHP.4.6'); await p.locator('[data-act=save]').click(); assert.equal(await p.locator('[data-act=save]').getAttribute('aria-pressed'), 'true');
  await p.locator('[data-act=note]').click(); await p.locator('textarea').fill('Pray <b>first</b>'); await p.locator('#sheet-close').click(); await p.waitForTimeout(100);
  await p.reload(); await at(p, 'PHP.4.6'); assert.equal(await p.locator('[data-act=save]').getAttribute('aria-pressed'), 'true');
  await p.getByRole('link', { name: 'Library' }).click(); await p.getByText('Pray <b>first</b>').waitFor(); await shot(p, '12-library');
  await p.locator('#lib-show').selectOption('note'); assert.equal(await p.locator('#lib > li').count(), 1);
  await p.locator('#library input').fill('zebra'); await p.getByText('Nothing matches.').waitFor(); await p.locator('#library input').fill('');
  await p.locator('#lib .item').click(); await at(p, 'PHP.4.6'); await p.locator('[data-act=save]').click(); assert.equal((await stored(p)).verses['PHP.4.6'].saved, false);
});
await test('search finds references, words and phrases', async (p) => {
  await open(p, '#explore'); await shot(p, '13-explore'); const q = p.getByRole('searchbox', { name: 'Search the Bible' });
  await q.fill('still waters'); await p.locator('#results h2').first().waitFor(); await q.fill('quiet waters'); await p.locator('#results').getByText('Psalm 23:2').waitFor(); await shot(p, '14-search');
  await q.fill('rom 8:28'); await p.locator('#results').getByText('Romans 8:28').first().click(); await at(p, 'ROM.8.28');
  await p.getByRole('link', { name: 'Explore' }).click(); await q.fill('qwertyzz'); await p.getByText(/No verse in the BSB/).waitFor();
});
await test('a topic feed links back to the chapter', async (p) => {
  await open(p, '#topic/peace'); await p.waitForSelector('.card'); assert.equal(await p.locator('#where').innerText(), 'Peace'); await shot(p, '15-topic');
  const id = await p.locator('.card').first().getAttribute('data-id'); await p.locator('[data-context]').first().click(); await at(p, id); await p.waitForFunction(() => document.querySelector('#where').textContent !== 'Peace');
  await p.goto(`${URL_}/app/#wander`); await p.waitForFunction(() => document.querySelector('#where').textContent === 'Anything'); assert.equal(await p.locator('.card[data-id]').count(), 40);
});
await test('a plan starts, tracks chapters read, and can be left', async (p) => {
  await open(p, '#explore'); await p.locator('#plans').getByText('Philippians in four days').click(); await p.getByRole('button', { name: 'Start this plan' }).click();
  await p.getByText('Day 1 of 4').waitFor(); await p.getByRole('link', { name: 'Read Philippians 1' }).click(); await at(p, 'PHP.1.1');
  await p.evaluate(() => { location.hash = '#PHP.1.30'; }); await at(p, 'PHP.1.30'); await p.locator('#feed').focus(); await p.waitForTimeout(300); await p.keyboard.press('ArrowDown'); await p.getByText('day 1 of 4 is complete', { exact: false }).waitFor();
  await p.getByRole('link', { name: 'Today' }).click(); await p.getByText('Day 2 of 4').waitFor(); await shot(p, '16-today-plan');
  await p.getByRole('button', { name: 'See the plan' }).click(); await p.getByText('Day 1, done').waitFor(); await p.getByRole('button', { name: 'Leave this plan' }).click(); await p.getByText('Choose a plan').waitFor();
});
await test('make your own plan', async (p) => {
  await open(p, '#explore'); await p.getByText('Make your own').click(); await p.locator('#sheet select').selectOption('MRK'); await p.locator('#sheet input').fill('400'); await p.getByText('16 days', { exact: false }).waitFor();
  await p.locator('#sheet input').fill('4'); await p.getByRole('button', { name: 'Start this plan' }).click(); await p.getByText('Mark in 4 days').first().waitFor();
});
await test('translation, whole chapter and reference picker', async (p) => {
  await open(p, '#JHN.3.16'); await at(p, 'JHN.3.16'); await p.locator('#version').click(); await p.getByText('King James Version').click(); await p.locator('.card[data-id="JHN.3.16"]').getByText('whosoever believeth').waitFor(); await at(p, 'JHN.3.16');
  await p.locator('#passage').click(); await p.locator('.passage .here').waitFor(); await shot(p, '17-passage'); await p.locator('.passage button').nth(4).click(); await at(p, 'JHN.3.5');
  await p.locator('#where').click(); await shot(p, '18-picker'); await p.getByPlaceholder('Type a reference').fill('1 cor 13:4'); await p.keyboard.press('Enter'); await at(p, '1CO.13.4');
  await p.locator('#where').click(); await p.getByRole('button', { name: 'Ruth', exact: true }).click(); await p.getByRole('button', { name: '2', exact: true }).click(); await at(p, 'RUT.2.1');
});
await test('auto-scroll moves by itself and stops at the end of the chapter', async (p) => {
  await p.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{}], cancel() {}, speak(u) { (window.said ||= []).push(u.text); setTimeout(() => u.onend(), 60); } } }); window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } }; });
  await open(p, '#PSA.117.1'); await at(p, 'PSA.117.1'); await p.locator('#listen').click(); await shot(p, '19-listen'); await p.waitForSelector('body.night', { timeout: 8000 });
  assert.equal(await p.evaluate(() => said.length), 2); assert.equal(await p.locator('#player').isVisible(), false);
});
await test('share: picture, text and link', async (p) => {
  await open(p, '#PSA.23.1'); await at(p, 'PSA.23.1'); await p.locator('[data-act=share]').click(); await p.locator('[data-bg="3"]').click(); await shot(p, '20-share');
  await p.getByRole('button', { name: 'Copy text' }).click(); await p.getByText('Verse copied').waitFor(); if (engine !== 'chromium') return; // only Chrome lets a test read the clipboard back
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), 'The LORD is my shepherd; I shall not want.\nPsalm 23:1 (BSB)');
  await p.getByRole('button', { name: 'Copy link' }).click(); await p.getByText('Link copied').waitFor(); assert.match(await p.evaluate(() => navigator.clipboard.readText()), /\/app\/#PSA\.23\.1$/);
});
await test('settings, backup round trip and a bad backup file', async (p) => {
  await open(p, '#JHN.3.16'); await at(p, 'JHN.3.16'); await p.locator('[data-act=save]').click(); await p.getByRole('link', { name: 'Today' }).click(); await p.getByRole('button', { name: 'Settings' }).click(); await shot(p, '21-settings');
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save a backup' }).click()]); const file = await d.path();
  const [cal] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Add to calendar' }).click()]); assert.match(readFileSync(await cal.path(), 'utf8'), /DTSTART:\d{8}T070000\r\n[\s\S]*RRULE:FREQ=DAILY/);
  await p.evaluate(() => { localStorage.clear(); }); await p.goto('about:blank'); await p.goto(`${URL_}/app/`); await p.evaluate(() => localStorage.setItem('selah', '{}')); await p.reload();
  await p.getByRole('button', { name: 'Settings' }).click(); await p.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await p.getByText('not a Selah backup').waitFor();
  await p.locator('input[type=file]').setInputFiles(file); await p.getByText(/Restored 1/).waitFor(); assert.ok((await stored(p)).verses['JHN.3.16'].saved);
  await p.locator('[data-k=theme]').selectOption('dark'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); await p.locator('#sheet-close').click(); await shot(p, '22-today-dark');
  await p.goto(`${URL_}/app/#JHN.3.16`); await at(p, 'JHN.3.16'); await shot(p, '23-feed-dark');
});
await test('the longest verse fits or scrolls, never hides under the buttons', async (p) => {
  await open(p, '#EST.8.9'); await at(p, 'EST.8.9'); await shot(p, '24-long');
  const [v, r] = await Promise.all([p.locator('.card[data-id="EST.8.9"] .verse').boundingBox(), p.locator('#rail').boundingBox()]); assert.ok(v.x + v.width <= r.x + 1, `${v.x + v.width} vs ${r.x}`);
}, { viewport: { width: 360, height: 640 } });
await test('no sideways scrolling at 320px', async (p) => {
  for (const h of ['#today', '#explore', '#library', '#JHN.3.16']) { await open(p, h); await p.waitForTimeout(250); assert.ok(await p.evaluate(() => [...document.querySelectorAll('.page:not([hidden]),#feed')].every((e) => e.scrollWidth <= e.clientWidth + 1)), h); }
}, { viewport: { width: 320, height: 640 } });
await test('desktop layout', async (p) => {
  await open(p, '#JHN.3.16'); await at(p, 'JHN.3.16'); await p.locator('[data-act=study]').click(); await p.getByText('In plain words').waitFor(); await shot(p, '25-desktop');
  await p.keyboard.press('Escape'); await p.goto(`${URL_}/app/#explore`); await p.waitForSelector('.topics'); await shot(p, '26-desktop-explore');
}, { viewport: { width: 1280, height: 800 }, hasTouch: false });
await test('landing page: demo works and does not touch the reader’s place', async (p) => {
  await p.goto(URL_); const f = p.frameLocator('iframe'); await f.locator('.card[data-id="JHN.3.16"]').waitFor(); await p.waitForTimeout(500); await shot(p, '27-landing');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/28-landing-full.png`, fullPage: true }); assert.equal(await p.evaluate(() => localStorage.getItem('selah')), null);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}, { viewport: { width: 1280, height: 850 }, hasTouch: false });
await test('landing page on a phone', async (p) => {
  await p.goto(URL_); await p.waitForTimeout(900); if (SHOTS) await p.screenshot({ path: `${SHOTS}/29-landing-phone.png`, fullPage: true }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
await test('the browser blocks trackers, checkouts and outside servers', async (p) => {
  for (const path of ['/', '/app/']) {
    await p.goto(URL_ + path); await p.waitForTimeout(400);
    const blocked = await p.evaluate(async () => {
      const seen = []; document.addEventListener('securitypolicyviolation', (e) => seen.push(e.effectiveDirective));
      await fetch('https://example.com/').catch(() => {});
      for (const [tag, src] of [['script', 'https://js.stripe.com/v3/'], ['img', 'https://www.facebook.com/tr'], ['iframe', 'https://example.com/']]) { const el = document.createElement(tag); el.src = src; document.body.append(el); }
      await new Promise((r) => setTimeout(r, 500)); return seen.map((d) => d.replace('-elem', '')).sort();
    });
    assert.deepEqual(blocked, ['connect-src', 'frame-src', 'img-src', 'script-src'], path);
  }
}, { expectBlocked: true });
await test('offline: after download, everything works with the server switched off', async (p) => {
  await open(p); await p.evaluate(() => navigator.serviceWorker.ready); await p.getByRole('button', { name: 'Settings' }).click(); await p.getByRole('button', { name: 'Download everything' }).click(); await p.getByText('Everything is on this device').waitFor({ timeout: 120000 });
  server.kill(); await new Promise((r) => setTimeout(r, 400)); await assert.rejects(fetch(URL_));
  await p.goto(`${URL_}/app/#HAB.3.17`); await p.reload(); await at(p, 'HAB.3.17'); await p.locator('[data-act=study]').click(); await p.getByText('In plain words').waitFor();
  await p.getByRole('tab', { name: 'Compare' }).click(); await p.getByText("Young's Literal Translation").waitFor(); await p.getByRole('tab', { name: 'Words' }).click(); await p.locator('.words button').first().click(); await p.getByText(/^Used /).waitFor();
}, { serviceWorkers: 'allow' });
await browser.close(); server.kill();
console.log(`${ran} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
