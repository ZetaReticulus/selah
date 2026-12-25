// Pure logic, no DOM. Tested by tools/test.mjs.
export const RED = '\x01', RED_END = '\x02', TITLE = '\x03', TITLE_END = '\x04';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const plain = (s) => (s || '').replace(/\x03[^\x04]*\x04\n?/g, '').replace(/[\x01\x02]/g, '').replace(/\n/g, ' ');

export function verseHtml(s) {
  return esc(s)
    .replaceAll(TITLE, '<small class="psalm-title">').replaceAll(TITLE_END, '</small>')
    .replaceAll(RED, '<span class="red">').replaceAll(RED_END, '</span>')
    .replace(/<\/small>\n/g, '</small>').replaceAll('\n', '<br>');
}

// Local calendar day, not UTC: a Sydney morning must not count as yesterday.
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const parseId = (id) => { const [b, c, v] = id.split('.'); return { b, c: +c, v: +v || 1 }; };

const ALIASES = {
  GEN: 'gn', EXO: 'ex', LEV: 'lv', NUM: 'nm', DEU: 'dt', JOS: 'josh', JDG: 'judg jdg', RUT: 'ru', '1SA': '1sam 1sm', '2SA': '2sam 2sm',
  '1KI': '1kgs 1ki', '2KI': '2kgs 2ki', '1CH': '1chr 1ch', '2CH': '2chr 2ch', JOB: 'jb', PSA: 'ps psalms pss', PRO: 'pr prv', ECC: 'ec qoh',
  SNG: 'songofsongs songofsolomon sos sg', LAM: 'la', EZK: 'ezk ez', JOL: 'jl', OBA: 'ob', JON: 'jnh', MAT: 'mt', MRK: 'mk mrk', LUK: 'lk', JHN: 'jn jhn',
  ACT: 'actsoftheapostles', '1CO': '1cor', '2CO': '2cor', PHP: 'php phil', '1TH': '1thess', '2TH': '2thess', '1TI': '1tim', '2TI': '2tim',
  PHM: 'phm philem', JAS: 'jas jm', '1PE': '1pet 1pt', '2PE': '2pet 2pt', '1JN': '1jn', '2JN': '2jn', '3JN': '3jn', REV: 'rv revelations apocalypse',
};

/** "john 3:16", "1 cor 13", "ps 23.4" -> {b,c,v} or null. `counts` maps book id to verses per chapter. */
export function parseRef(input, books, counts) {
  const m = /^\s*([1-3]?\s*[a-z][a-z\s]*?)\s*(?:(\d+)(?:\s*[:.\s]\s*(\d+))?)?(?:\s*[-–]\s*\d+)?\s*$/i.exec(input);
  if (!m) return null;
  const q = m[1].toLowerCase().replace(/\s/g, '');
  const name = (b) => b[1].toLowerCase().replace(/\s/g, '');
  const book = books.find((b) => name(b) === q || (ALIASES[b[0]] || '').split(' ').includes(q))
    || (q.length >= 3 && books.find((b) => name(b).startsWith(q)));
  if (!book) return null;
  let [c, v] = [m[2] ? +m[2] : 1, m[3] ? +m[3] : 1];
  if (counts[book[0]].length === 1 && m[2] && !m[3]) [c, v] = [1, +m[2]]; // "Jude 5" means verse 5
  return c >= 1 && v >= 1 && v <= (counts[book[0]][c - 1] || 0) ? { b: book[0], c, v } : null;
}

/** Split whole chapters over `days` so each day has a similar number of verses. Never returns an empty day. */
export function splitPlan(bookIds, days, counts) {
  const chapters = bookIds.flatMap((b) => counts[b].map((n, i) => [`${b}.${i + 1}`, n]));
  const total = Math.min(Math.max(1, days | 0), chapters.length);
  const out = [];
  let left = chapters.reduce((s, x) => s + x[1], 0), i = 0;
  for (let d = 0; d < total; d++) {
    const target = left / (total - d), day = [];
    let sum = 0;
    while (i < chapters.length && chapters.length - i > total - d - 1
      && (!day.length || sum + chapters[i][1] / 2 <= target)) { day.push(chapters[i][0]); sum += chapters[i][1]; i++; }
    left -= sum;
    out.push(day);
  }
  while (i < chapters.length) out.at(-1).push(chapters[i++][0]);
  return out;
}

/** Every word must appear; a "quoted phrase" must appear exactly. */
export function searchText(text, books, query, limit = 200) {
  const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'");
  const terms = [...norm(query).matchAll(/["“]([^"”]+)["”]|(\S+)/g)].map((m) => (m[1] || m[2]).trim()).filter(Boolean);
  if (!terms.length || terms.join('').length < 2) return { total: 0, hits: [], terms: [] };
  // Whole word or word start: "love" finds "loved" but not "glove".
  const tests = terms.map((t) => new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu'));
  const hits = []; let total = 0;
  for (const [b] of books) (text[b] || []).forEach((ch, c) => ch.forEach((s, v) => {
    if (!s) return;
    const p = norm(plain(s));
    if (tests.every((t) => t.test(p)) && ++total <= limit) hits.push(`${b}.${c + 1}.${v + 1}`);
  }));
  return { total, hits, terms };
}

/** Accept a backup only if it has the right shape; drop anything unexpected. */
export function cleanBackup(raw, isRef) {
  if (!raw || typeof raw !== 'object' || raw.app !== 'selah' || typeof raw.verses !== 'object' || !raw.verses) throw new Error('This file is not a Selah backup.');
  const verses = {};
  for (const [id, x] of Object.entries(raw.verses)) {
    if (!isRef(id) || !x || typeof x !== 'object') continue;
    verses[id] = { saved: !!x.saved, note: typeof x.note === 'string' ? x.note.slice(0, 20000) : '', at: Number(x.at) || 0 };
  }
  const read = {};
  for (const [id, day] of Object.entries(raw.read || {})) if (isRef(`${id}.1`) && /^\d{4}-\d\d-\d\d$/.test(day)) read[id] = day;
  return { verses, read };
}

const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const SKIES = {
  light: [['#d5e2f3', '#fbe3d6'], ['#cfe4f5', '#f4f5ee'], ['#c9e2f7', '#ffffff'], ['#d9e4ea', '#fcecc6'], ['#dccfe8', '#f8cdb8']],
  dark: [['#11182d', '#38283a'], ['#0f1e35', '#1c2f42'], ['#10263f', '#1e3d55'], ['#17212f', '#3b3223'], ['#171433', '#40223a']],
};
export const NIGHT = ['#0b1030', '#251c44'].map(hex);
/** The page's light: t = 0 is dawn (first verse), t = 1 is dusk (last verse). */
export function sky(t, theme) {
  const s = SKIES[theme], x = Math.min(Math.max(t, 0), 1) * (s.length - 1), i = Math.min(Math.floor(x), s.length - 2);
  return [0, 1].map((k) => lerp(hex(s[i][k]), hex(s[i + 1][k]), x - i));
}
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const rgb = (c) => `rgb(${c.map(Math.round).join(' ')})`;
export const gradient = (s) => `linear-gradient(${rgb(s[0])}, ${rgb(s[1])})`;
