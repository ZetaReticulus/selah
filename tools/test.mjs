// node tools/test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../app/lib.js';
const J = (p) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url)));
const { books, counts } = J('index.json'), kjv = J('text/kjv.json');
const ref = (s) => { const r = L.parseRef(s, books, counts); return r && `${r.b}.${r.c}.${r.v}`; };

for (const [s, want] of Object.entries({
  'john 3:16': 'JHN.3.16', 'Jn 3.16': 'JHN.3.16', 'jhn 3 16': 'JHN.3.16', '1 cor 13': '1CO.13.1', '1cor13:4-7': '1CO.13.4', 'ps 23': 'PSA.23.1',
  'song of solomon 2:1': 'SNG.2.1', 'Philippians 4:6': 'PHP.4.6', 'phil 4:6': 'PHP.4.6', philemon: 'PHM.1.1', 'jude 5': 'JUD.1.5', genesis: 'GEN.1.1', '3 john 4': '3JN.1.4',
  'john 3:99': null, 'john 40': null, 'love one another': null, 'hezekiah 3:1': null, '': null,
})) assert.equal(ref(s), want, s);
for (const b of books) assert.equal(ref(`${b[1]} 1:1`), `${b[0]}.1.1`, b[1]);

const all = books.map((b) => b[0]);
for (const [bs, days] of [[['JHN'], 21], [['PRO'], 31], [['PSA'], 30], [all, 365], [all.slice(39), 90], [['JUD'], 9], [['GEN'], 1], [['MAT'], 0]]) {
  const p = L.splitPlan(bs, days, counts), want = bs.flatMap((b) => counts[b].map((_, i) => `${b}.${i + 1}`));
  assert.deepEqual(p.flat(), want, 'every chapter once, in order');
  assert.ok(p.every((d) => d.length), 'no empty days');
  assert.equal(p.length, Math.min(Math.max(1, days), want.length));
}
const year = L.splitPlan(all, 365, counts).map((d) => d.reduce((s, id) => { const [b, c] = id.split('.'); return s + counts[b][c - 1]; }, 0));
assert.ok(Math.max(...year) < 190, `longest day of the year plan: ${Math.max(...year)} verses`);

const hit = L.searchText(kjv, books, 'jesus wept');
assert.ok(hit.hits.includes('JHN.11.35'));
assert.equal(L.searchText(kjv, books, '"in the beginning god created"').total, 1);
assert.equal(L.searchText(kjv, books, 'a').total, 0);
assert.doesNotThrow(() => L.searchText(kjv, books, 'what? (why* [x'));

assert.equal(L.verseHtml('<img onerror=x>\x01hi\x02\nyo'), '&#60;img onerror=x&#62;<span class="red">hi</span><br>yo');
assert.equal(L.plain('\x03A Psalm.\x04\nThe LORD\nis'), 'The LORD is');
assert.equal(L.dayKey(new Date(2026, 11, 5, 1)), '2026-12-05');

const isRef = (id) => /^[A-Z0-9]{3}\.\d+\.\d+$/.test(id);
assert.throws(() => L.cleanBackup({ foo: 1 }, isRef));
assert.throws(() => L.cleanBackup(null, isRef));
assert.deepEqual(L.cleanBackup({ app: 'selah', verses: { 'JHN.3.16': { saved: 1, note: 5, evil: 1 }, '<b>': {} }, read: { 'JHN.3': '2026-01-01', 'JHN.4': 'x' } }, isRef),
  { verses: { 'JHN.3.16': { saved: true, note: '', at: 0 } }, read: { 'JHN.3': '2026-01-01' } });

// Text must stay readable at every point of the day, in both themes. Colours mirror style.css.
const css = readFileSync(new URL('../app/style.css', import.meta.url), 'utf8');
const lum = (c) => { const [r, g, b] = c.map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
for (const theme of ['light', 'dark']) for (const name of ['ink', 'soft', 'red']) {
  const m = [...css.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'g'))][theme === 'light' ? 0 : 1];
  let worst = 99;
  for (let t = 0; t <= 1; t += 0.01) for (const c of L.sky(t, theme)) worst = Math.min(worst, contrast(hex(m[1]), c));
  assert.ok(worst >= 4.5, `${theme} --${name} contrast ${worst.toFixed(2)}`);
  console.log(`contrast ${theme} ${name}: worst ${worst.toFixed(1)}`);
}
console.log('all tests passed');
