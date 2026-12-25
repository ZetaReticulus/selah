import { esc, plain, verseHtml, dayKey, parseId, parseRef, splitPlan, searchText, cleanBackup, sky, mix, gradient, rgb, NIGHT } from './lib.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const VERSIONS = {
  bsb: ['BSB', 'Berean Standard Bible', 'Modern and close to the original'],
  fbv: ['FBV', 'Free Bible Version', 'Plain, everyday English'],
  web: ['WEB', 'World English Bible', 'Modern update of the 1901 ASV'],
  kjv: ['KJV', 'King James Version', 'The 1611 classic'],
  ylt: ['YLT', "Young's Literal Translation", 'Word for word, 1898'],
};

/* ---------- Storage: everything stays on this device ---------- */
const KEY = 'selah', demo = new URLSearchParams(location.search).has('demo');
const S = { pos: '', tr: 'bsb', theme: 'auto', size: 1, easy: false, red: true, rate: 1, voice: true, goal: 5, verses: {}, read: {}, secs: {}, plans: {} };
try { if (!demo) Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* unreadable storage: start fresh */ }
if (!VERSIONS[S.tr]) S.tr = 'bsb';
let warned = false;
function save() {
  if (demo) return;
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { if (!warned) toast('This browser is blocking storage, so your notes and place will not be kept.'); warned = true; }
}

/* ---------- Data ---------- */
const cache = new Map();
function get(path) {
  if (!cache.has(path)) cache.set(path, fetch(`/data/${path}`).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })
    .catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path);
}
const full = (tr = S.tr) => get(`text/${tr}.json`);
const bookText = (b, tr = S.tr) => cache.has(`text/${tr}.json`) ? full(tr).then((t) => t[b]) : get(`text/${tr}/${b}.json`);
const I = await get('index.json').catch(() => { document.body.innerHTML = '<p style="padding:2rem">Selah could not load. Check your connection and reload the page.</p>'; throw new Error('no index'); });
const bookName = (b) => I.books.find((x) => x[0] === b)[1];
const chapName = (b, c) => b === 'PSA' ? `Psalm ${c}` : I.counts[b].length === 1 ? bookName(b) : `${bookName(b)} ${c}`;
const label = (id, end) => { const { b, c, v } = parseId(id); return `${b === 'PSA' ? 'Psalm' : bookName(b)} ${c}:${v}${end && end !== v ? `–${end}` : ''}`; };
const isRef = (id) => { const m = /^([A-Z0-9]{3})\.(\d+)\.(\d+)$/.exec(id); return !!m && +m[3] >= 1 && +m[3] <= (I.counts[m[1]]?.[m[2] - 1] || 0); };
const chapters = I.books.flatMap(([b, , n]) => Array.from({ length: n }, (_, i) => `${b}.${i + 1}`));
const neighbour = (b, c, d) => { const id = chapters[chapters.indexOf(`${b}.${c}`) + d]; return id && parseId(id); };
const topicById = (id) => I.topics.find((t) => t.id === id);
function headingFor({ b, c, v }) {
  const h = I.headings[`${b}.${c}`] || {};
  return h[Object.keys(h).map(Number).filter((n) => n <= v).pop()] || '';
}
const offlineMsg = 'That needs a connection the first time you open it.';

/* ---------- Look ---------- */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const theme = () => S.theme === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : S.theme;
function look() {
  const r = document.documentElement;
  r.dataset.theme = theme();
  r.style.setProperty('--size', S.size);
  r.style.setProperty('--verse', S.easy ? 'var(--sans)' : 'var(--serif)');
  document.body.classList.toggle('easy', S.easy);
  document.body.classList.toggle('no-red', !S.red);
  paint();
}
darkQuery.addEventListener('change', look);
function setSky(s) { $('#sky').style.background = gradient(s); }
function paint() {
  if (view === 'read' && cards.length) {
    const at = feed.scrollTop, i = indexAt(at), a = cards[i], b = cards[i + 1];
    const t = b ? Math.min(1, Math.max(0, (at - a.top) / (b.top - a.top))) : 0;
    setSky(b ? mix(a.sky(), b.sky(), t) : a.sky());
  } else { const d = new Date(); setSky(sky((d.getHours() + d.getMinutes() / 60 - 5) / 15, theme())); }
}
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  // A modal dialog sits in the top layer, so the toast has to live inside it to be seen.
  (sheet.open ? sheet : document.body).append(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3800);
}

/* ---------- Feed ---------- */
const feed = $('#feed');
let view = '', cards = [], cur = 0, source = null, touching = false, settleTimer, renderToken = 0, size = '';
const feedSize = () => `${feed.clientWidth}x${feed.clientHeight}`;

const fit = (s) => { const n = plain(s).length; return n < 80 ? '2.1rem' : n < 160 ? '1.8rem' : n < 260 ? '1.5rem' : n < 400 ? '1.28rem' : '1.12rem'; };
function verseCard(id, text, inList) {
  const p = parseId(id);
  return `<section class="card" data-id="${id}" aria-label="${esc(label(id))}">
    <p class="heading">${esc(headingFor(p))}</p>
    <p class="verse" style="--fit:${fit(text)}">${verseHtml(text)}</p>
    <p class="ref">${esc(label(id))}${inList ? `<button data-context="${id}">Read the chapter</button>` : ''}</p></section>`;
}
function endCard(html) { return `<section class="card end night" data-end>${html}</section>`; }

function mount(html, skies, start) {
  stopStill();
  feed.innerHTML = html;
  cards = [...feed.children].map((el, i) => ({ el, id: el.dataset.id, end: 'end' in el.dataset, go: el.dataset.go, sky: skies[i] }));
  size = feedSize(); measure();
  feed.scrollTo({ top: cards[start].top, behavior: 'instant' });
  cur = -1; settle();
}
function measure() { const base = feed.offsetTop; for (const c of cards) c.top = c.el.offsetTop - base; }
function indexAt(y) { let i = 0; while (i + 1 < cards.length && cards[i + 1].top <= y + 1) i++; return i; }

async function openChapter(b, c, v = 1) {
  const token = ++renderToken, prev = neighbour(b, c, -1), next = neighbour(b, c, 1);
  let text, before, after;
  try {
    [text, before, after] = await Promise.all([bookText(b), prev && prev.b !== b ? bookText(prev.b) : null, next && next.b !== b ? bookText(next.b) : null]);
  } catch { return toast(offlineMsg); }
  if (token !== renderToken) return;
  source = { kind: 'chapter', b, c };
  const verses = text[c - 1].map((s, i) => [i + 1, s]).filter((x) => x[1]);
  const html = [], skies = [];
  const stub = (n, v0, s, t) => { html.push(verseCard(`${n.b}.${n.c}.${v0}`, s).replace('<section', `<section data-go="${n.b}.${n.c}.${v0}"`)); skies.push(() => sky(t, theme())); };
  if (prev) { const ch = (before || text)[prev.c - 1]; stub(prev, ch.length, ch.at(-1), 1); }
  const offset = html.length;
  verses.forEach(([n, s], i) => { html.push(verseCard(`${b}.${c}.${n}`, s)); skies.push(() => sky(i / Math.max(1, verses.length - 1), theme())); });
  html.push(endCard(chapterEnd(b, c, next))); skies.push(() => NIGHT);
  if (next) stub(next, 1, (after || text)[next.c - 1][0], 0);
  const at = verses.findIndex(([n]) => n >= v);
  show('read');
  mount(html.join(''), skies, offset + (at < 0 ? verses.length - 1 : at));
}

function chapterEnd(b, c, next) {
  const n = I.counts[b][c - 1];
  return `<h2>${esc(chapName(b, c))} ends here.</h2>
    <p>That was ${n} ${n === 1 ? 'verse' : 'verses'}. <i>Selah</i> is a word in the Psalms that probably means “pause”.</p>
    <div id="plan-status"></div>
    <div class="row"><button class="btn main" id="still">Be still for a minute</button>
    ${next ? `<button class="btn" data-go-now="${next.b}.${next.c}.1">Go on to ${esc(chapName(next.b, next.c))}</button>` : ''}</div>`;
}

async function openList(title, refs, end) {
  const token = ++renderToken;
  let text;
  try { text = await full(); } catch { return toast(offlineMsg); }
  if (token !== renderToken) return;
  const items = refs.map((id) => { const { b, c, v } = parseId(id); return [id, text[b][c - 1][v - 1]]; }).filter((x) => x[1]);
  source = { kind: 'list', title };
  show('read');
  mount(items.map(([id, s]) => verseCard(id, s, true)).join('') + endCard(`<h2>${esc(end)}</h2><div class="row"><button class="btn main" id="still">Be still for a minute</button><a class="btn" href="#explore">Choose something else</a></div>`),
    [...items.map((_, i) => () => sky(i / Math.max(1, items.length - 1), theme())), () => NIGHT], 0);
}

function settle() {
  if (view !== 'read' || !cards.length) return;
  measure();
  const i = indexAt(feed.scrollTop + feed.clientHeight / 2), card = cards[i];
  if (card.go) { const { b, c, v } = parseId(card.go); openChapter(b, c, v); return; } // edge card: swap in its real chapter
  if (i === cur) return;
  cur = i;
  document.body.classList.toggle('night', card.end);
  $('meta[name=theme-color]').content = rgb(card.sky()[0]);
  paint();
  const inList = source.kind === 'list';
  $('#where').textContent = inList ? source.title : chapName(source.b, source.c);
  $('#version').textContent = VERSIONS[S.tr][0];
  $('#passage').hidden = card.end && inList;
  if (card.id) {
    $('#live').textContent = `${label(card.id)}. ${plain($('.verse', card.el).textContent)}`;
    if (!inList) { S.pos = card.id; history.replaceState(null, '', `#${card.id}`); }
  } else if (!inList) finishChapter(`${source.b}.${source.c}`, card.el);
  railState(); save();
  if (playing) sayCurrent();
}
function finishChapter(id, el) {
  S.read[id] = dayKey();
  $('#live').textContent = `${chapName(source.b, source.c)} ends here.`;
  $('#plan-status', el).innerHTML = Object.values(S.plans).filter((p) => p.chapters.flat().includes(id)).map((p) => {
    const d = p.chapters.findIndex((x) => x.includes(id)), left = p.chapters[d].filter((x) => !planDone(p, x));
    return `<p>${esc(p.name)}: ${left.length ? `${left.length} more ${left.length === 1 ? 'chapter' : 'chapters'} to finish day ${d + 1}.` : `day ${d + 1} of ${p.chapters.length} is complete.`}</p>`;
  }).join('');
}
function railState() {
  const id = cards[cur]?.id, on = !!S.verses[id]?.saved, b = $('[data-act=save]');
  b.setAttribute('aria-pressed', on); $('span', b).textContent = on ? 'Saved' : 'Save';
}
function step(d) {
  const t = cards[Math.min(Math.max(cur + d, 0), cards.length - 1)];
  if (t) feed.scrollTo({ top: t.top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
let raf = 0;
feed.addEventListener('scroll', () => {
  raf ||= requestAnimationFrame(() => { raf = 0; paint(); });
  lastActive = Date.now();
  clearTimeout(settleTimer); if (!touching) settleTimer = setTimeout(settle, 130);
}, { passive: true });
feed.addEventListener('touchstart', () => { touching = true; clearTimeout(settleTimer); }, { passive: true });
for (const e of ['touchend', 'touchcancel']) feed.addEventListener(e, () => { touching = false; clearTimeout(settleTimer); settleTimer = setTimeout(settle, 180); }, { passive: true });
// The observer also fires once with no resize at all; reacting to that would cancel a swipe in progress.
new ResizeObserver(() => { if (view !== 'read' || !cards[cur] || feedSize() === size) return; size = feedSize(); measure(); feed.scrollTo({ top: cards[cur].top, behavior: 'instant' }); }).observe(feed);
feed.addEventListener('click', (e) => {
  const t = e.target.closest('[data-context],[data-go-now],#still,.verse'); if (!t) return;
  if (t.dataset.context) goRef(t.dataset.context);
  else if (t.dataset.goNow) goRef(t.dataset.goNow);
  else if (t.id === 'still') still(t);
  else if (!getSelection().toString()) openStudy(cards[cur].id);
});
document.addEventListener('keydown', (e) => {
  if (view !== 'read' || sheet.open || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const onButton = e.target.closest('button,a');
  const act = { ArrowDown: () => step(1), PageDown: () => step(1), j: () => step(1), ArrowUp: () => step(-1), PageUp: () => step(-1), k: () => step(-1),
    ' ': onButton ? null : () => step(e.shiftKey ? -1 : 1), Enter: onButton ? null : () => cards[cur].id && openStudy(cards[cur].id), s: () => cards[cur].id && toggleSave(cards[cur].id) }[e.key];
  if (act) { e.preventDefault(); act(); }
});

let stillTimer;
function stopStill() { clearTimeout(stillTimer); }
function still(btn) {
  if (btn.classList.contains('on')) return;
  btn.classList.add('on'); btn.textContent = 'Nothing to do for a minute';
  stillTimer = setTimeout(() => { btn.classList.remove('on'); btn.textContent = 'That was a minute'; }, 60000);
}

/* ---------- Read aloud and auto-scroll ---------- */
let playing = false, sayToken = 0, sayTimer;
const canSpeak = () => 'speechSynthesis' in window && speechSynthesis.getVoices().length > 0;
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // some browsers load the list only after the first ask
function sayCurrent() {
  hush();
  const card = cards[cur], token = ++sayToken;
  if (!card?.id) return stopPlaying();
  const text = $('.verse', card.el).innerText;
  const next = () => { if (playing && token === sayToken) step(1); };
  if (S.voice && canSpeak()) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en'; u.rate = S.rate; u.onend = next;
    speechSynthesis.speak(u);
  } else sayTimer = setTimeout(next, (1200 + text.split(/\s+/).length * 300) / S.rate);
}
function hush() { sayToken++; clearTimeout(sayTimer); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
function playerState() {
  $('#player').hidden = !playing; $('#listen').setAttribute('aria-pressed', playing);
  $('[data-play=voice]').textContent = S.voice && canSpeak() ? 'Voice on' : 'Voice off';
  $('[data-play=rate]').textContent = `${S.rate}× speed`;
}
function stopPlaying() { playing = false; hush(); playerState(); }
$('#listen').onclick = () => {
  if (playing) return stopPlaying();
  playing = true;
  if (S.voice && !canSpeak()) toast('This browser has no reading voice, so Selah will scroll silently.');
  playerState(); sayCurrent();
};
$('#player').onclick = (e) => {
  const k = e.target.dataset.play; if (!k) return;
  if (k === 'stop') return stopPlaying();
  if (k === 'voice') { if (!canSpeak()) return toast('This browser has no reading voice.'); S.voice = !S.voice; }
  if (k === 'rate') { const r = [0.75, 1, 1.25, 1.5]; S.rate = r[(r.indexOf(S.rate) + 1) % r.length]; }
  save(); playerState(); sayCurrent();
};

/* ---------- Sheet ---------- */
const sheet = $('#sheet'), body = $('#sheet-body');
let stack = [];
function openSheet(title, render, replace) {
  if (!sheet.open) stack = [];
  else if (stack.length) stack.at(-1).y = body.scrollTop;
  if (replace) stack.pop();
  stack.push({ title, render, y: 0 });
  drawSheet();
  if (!sheet.open) sheet.showModal();
  $('#sheet-title').focus();
}
async function drawSheet() {
  const s = stack.at(-1);
  $('#sheet-title').textContent = s.title;
  $('#sheet-back').style.visibility = stack.length > 1 ? 'visible' : 'hidden';
  body.innerHTML = '';
  try { await s.render(body); } catch (e) { console.error(e); if (stack.at(-1) === s) body.innerHTML = `<p class="muted">${offlineMsg}</p>`; }
  if (stack.at(-1) === s) body.scrollTop = s.y;
}
const closeSheet = () => sheet.open && sheet.close();
$('#sheet-close').onclick = closeSheet;
$('#sheet-back').onclick = () => { stack.pop(); drawSheet(); };
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
sheet.addEventListener('close', () => { stack = []; document.body.append($('#toast')); if (view === 'read') { railState(); feed.focus({ preventScroll: true }); } else draw[view]?.(); });
body.addEventListener('click', (e) => { const t = e.target.closest('[data-ref]'); if (t) goRef(t.dataset.ref); });

/* ---------- Study ---------- */
const NOTE_SOURCES = {
  t: ['Study note', 'Tyndale Open Study Notes, Tyndale House Publishers'],
  j: ['Classic commentary', 'Jamieson, Fausset and Brown, 1871'],
  g: ['Classic commentary', 'John Gill, Exposition of the Bible, 1746 to 1763'],
};
const prose = (s) => `<div class="prose">${s.split('\n').filter((p) => p.trim()).map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;
const TABS = {
  meaning: ['Meaning', async (el, p, study) => {
    const simple = (await bookText(p.b, 'fbv'))[p.c - 1]?.[p.v - 1];
    const notes = (k) => study[k].filter(([a, z]) => a <= p.v && p.v <= z).sort((m, n) => (m[1] - m[0]) - (n[1] - n[0]));
    const block = (k, open) => notes(k).map(([a, z, text]) => {
      const range = z > a ? ` on ${z > 200 ? `verse ${a} onwards` : `verses ${a}–${z}`}` : '';
      const inner = `${prose(text)}<p class="src">${NOTE_SOURCES[k][1]}</p>`;
      return open ? `<h3>${NOTE_SOURCES[k][0]}${range}</h3>${inner}` : `<details><summary>${NOTE_SOURCES[k][0]}${range}</summary>${inner}</details>`;
    }).join('');
    const main = notes('t').length > 0;
    el.innerHTML = `${simple ? `<h3>In plain words</h3>${prose(plain(simple))}<p class="src">Free Bible Version</p>` : ''}
      ${block('t', true)}${block('j', !main)}${block('g', !main)}
      ${main || notes('j').length || notes('g').length ? '' : '<p class="muted" style="margin-top:1.5rem">None of the commentaries comment on this verse. Try the notes on the verses around it.</p>'}
      <details><summary>About ${esc(bookName(p.b))}</summary><div id="intro"></div></details>`;
    $('details:last-child', el).addEventListener('toggle', async () => {
      const { text } = await get(`intro/${p.b}.json`).catch(() => ({ text: offlineMsg }));
      $('#intro', el).innerHTML = `${prose(text)}<p class="src">${NOTE_SOURCES.t[1]}</p>`;
    }, { once: true });
  }],
  words: ['Words', async (el, p, study) => {
    const ws = study.w[p.v] || [], heb = ws.some((w) => w[3][0] === 'H');
    el.innerHTML = ws.length ? `<p class="muted" style="margin-top:1rem">The ${heb ? 'Hebrew, read right to left' : 'Greek'}. Tap a word for its meaning and other places it appears.</p>
      <div class="words" ${heb ? 'dir="rtl"' : ''}>${ws.map((w, i) => `<button data-w="${i}"><b lang="${heb ? 'he' : 'grc'}">${esc(w[0])}</b><i>${esc(w[1])}</i><span>${esc(w[2]) || '·'}</span></button>`).join('')}</div>
      <p class="src" style="margin-top:1rem">Berean interlinear tables</p>` : '<p class="muted" style="margin-top:1.5rem">The oldest manuscripts do not include this verse, so there is no word list for it.</p>';
    el.onclick = (e) => { const t = e.target.closest('[data-w]'); if (t) openWord(ws[t.dataset.w]); };
  }],
  related: ['Related', async (el, p, study) => {
    const refs = study.x[p.v] || [], text = refs.length ? await full() : null;
    el.innerHTML = refs.length ? `<ul class="list" style="margin-top:.5rem">${refs.map(([b, c, v, z]) => verseItem(`${b}.${c}.${v}`, text, '', z)).join('')}</ul><p class="src">Ranked by reader votes at OpenBible.info</p>`
      : '<p class="muted" style="margin-top:1.5rem">No cross-references are recorded for this verse.</p>';
  }],
  compare: ['Compare', async (el, p) => {
    const all = await Promise.all(Object.keys(VERSIONS).map((k) => bookText(p.b, k)));
    el.innerHTML = Object.values(VERSIONS).map((v, i) => { const s = all[i][p.c - 1]?.[p.v - 1]; return `<h3>${esc(v[1])}</h3><div class="prose">${s ? verseHtml(s) : '<span class="muted">This translation leaves the verse out, following older manuscripts.</span>'}</div>`; }).join('');
  }],
  note: ['Note', async (el, p, _, id) => {
    el.innerHTML = `<label><h3>Your note on ${esc(label(id))}</h3><textarea placeholder="What stands out to you?">${esc(S.verses[id]?.note)}</textarea></label><p class="src">Saved on this device as you type. Nobody else can see it.</p>`;
    $('textarea', el).oninput = (e) => setVerse(id, { note: e.target.value });
  }],
};
function openStudy(id, tab = 'meaning') {
  if (!id) return;
  const p = parseId(id), state = { tab };
  stopPlaying();
  openSheet(label(id), async (el) => {
    const [mine, study] = await Promise.all([bookText(p.b), get(`study/${p.b}.${p.c}.json`)]);
    el.innerHTML = `<p class="verse lead">${verseHtml(mine[p.c - 1][p.v - 1])}</p>
      <div class="seg" role="tablist">${Object.entries(TABS).map(([k, t]) => `<button role="tab" data-tab="${k}">${t[0]}</button>`).join('')}</div><div role="tabpanel"></div>`;
    const panel = $('[role=tabpanel]', el);
    const pick = async (k) => {
      state.tab = k;
      $$('[role=tab]', el).forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === k));
      const box = document.createElement('div');
      try { await TABS[k][1](box, p, study, id); } catch { box.innerHTML = `<p class="muted" style="margin-top:1.5rem">${offlineMsg}</p>`; }
      if (state.tab === k) panel.replaceChildren(box);
      if (k === 'note') $('textarea', box)?.focus();
    };
    $('.seg', el).onclick = (e) => { if (e.target.dataset.tab) pick(e.target.dataset.tab); };
    await pick(state.tab);
  });
}
function openWord([orig, translit, gloss, strong, parsing]) {
  openSheet(translit || orig, async (el) => {
    const e = strong && (await get(`lex/${strong[0]}${Math.floor(strong.slice(1) / 100)}.json`))[strong];
    if (!e) { el.innerHTML = `<p class="big">${esc(orig)}</p><p>${esc(gloss)}</p>`; return; }
    const [lemma, tl, short, meaning, count, ways, refs] = e, text = await full();
    el.innerHTML = `<p class="big" lang="${strong[0] === 'H' ? 'he' : 'grc'}">${esc(lemma || orig)}</p>
      <p>${esc(tl)}: <b>${esc(short)}</b></p>
      <p class="muted small">In this verse: ${esc(orig)}, “${esc(gloss) || 'not translated'}”. ${esc(parsing)}. Strong’s ${esc(strong)}.</p>
      ${ways.length ? `<h3>How the Berean Bible translates it</h3><p>${ways.map(([w, n]) => `${esc(w)} <span class="muted small">${n}</span>`).join(', ')}</p>` : ''}
      <details><summary>Full dictionary entry</summary>${prose(meaning)}<p class="src">STEPBible brief lexicon, Tyndale House Cambridge</p></details>
      <h3>${count === 1 ? 'Used once in the Bible' : `Used ${count.toLocaleString()} times`}</h3>
      ${refs.length >= 60 ? '<p class="muted small">Showing the first 60 verses.</p>' : ''}
      <ul class="list">${refs.map((r) => verseItem(r, text)).join('')}</ul>`;
  });
}
function verseItem(id, text, extra = '', end = 0) {
  const { b, c, v } = parseId(id);
  return `<li><button class="item" data-ref="${id}"><b>${esc(label(id, end))}</b><span class="verse">${esc(plain(text[b][c - 1]?.[v - 1]) || 'Not in this translation')}</span>${extra}</button></li>`;
}

/* ---------- Saving, notes, sharing ---------- */
function setVerse(id, patch) {
  const x = { saved: false, note: '', ...S.verses[id], ...patch, at: Date.now() };
  if (x.saved || x.note.trim()) S.verses[id] = x; else delete S.verses[id];
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear notes when space runs low
  save();
}
function toggleSave(id) { setVerse(id, { saved: !S.verses[id]?.saved }); railState(); toast(S.verses[id]?.saved ? `${label(id)} saved to your library` : `${label(id)} removed`); }
$('#rail').onclick = (e) => {
  const act = e.target.closest('button')?.dataset.act, id = cards[cur]?.id; if (!act || !id) return;
  ({ study: () => openStudy(id), save: () => toggleSave(id), note: () => openStudy(id, 'note'), share: () => openShare(id) })[act]();
};

function drawImage(cv, text, ref, bg, dark) {
  const W = cv.width = 1080, H = cv.height = 1350, g = cv.getContext('2d'), pad = 110;
  const fill = g.createLinearGradient(0, 0, 0, H); fill.addColorStop(0, rgb(bg[0])); fill.addColorStop(1, rgb(bg[1]));
  g.fillStyle = fill; g.fillRect(0, 0, W, H);
  g.fillStyle = dark ? '#f3eee4' : '#1b2440'; g.textBaseline = 'alphabetic';
  let size = 92, lines;
  do {
    size -= 4; g.font = `${size}px "Gentium Book Plus"`; lines = [''];
    for (const w of text.split(' ')) { const t = lines.at(-1) ? `${lines.at(-1)} ${w}` : w; if (g.measureText(t).width > W - pad * 2) lines.push(w); else lines[lines.length - 1] = t; }
  } while (lines.length * size * 1.4 > H - 420 && size > 28);
  let y = (H - lines.length * size * 1.4) / 2 + size * .75;
  for (const l of lines) { g.fillText(l, pad, y); y += size * 1.4; }
  g.font = '36px "Atkinson Hyperlegible Next"'; g.fillText(ref, pad, y + 26);
}
function openShare(id) {
  stopPlaying();
  const p = parseId(id);
  openSheet(`Share ${label(id)}`, async (el) => {
    const text = plain((await bookText(p.b))[p.c - 1][p.v - 1]), ref = `${label(id)} (${VERSIONS[S.tr][0]})`, url = `${location.origin}/app/#${id}`;
    const bgs = [['Dawn', sky(0, 'light')], ['Midday', sky(.5, 'light')], ['Dusk', sky(1, 'light')], ['Night', NIGHT]];
    el.innerHTML = `<canvas id="canvas" role="img" aria-label="Picture of ${esc(label(id))}"></canvas>
      <div class="row swatches">${bgs.map(([n, s], i) => `<button aria-label="${n}" data-bg="${i}" style="background:${gradient(s)}"></button>`).join('')}</div>
      <div class="row" style="justify-content:center"><button class="btn main" data-do="image">Share picture</button><button class="btn" data-do="text">Copy text</button><button class="btn" data-do="link">Copy link</button></div>`;
    await Promise.all([document.fonts.load('40px "Gentium Book Plus"'), document.fonts.load('36px "Atkinson Hyperlegible Next"')]);
    const cv = $('#canvas', el);
    const pick = (i) => { drawImage(cv, text, ref, bgs[i][1], i === 3); $$('[data-bg]', el).forEach((b, j) => b.setAttribute('aria-pressed', i === j)); };
    pick(document.body.dataset.bg | 0);
    el.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.bg) { document.body.dataset.bg = t.dataset.bg; pick(+t.dataset.bg); }
      if (t.dataset.do === 'text') copy(`${text}\n${ref}`, 'Verse copied');
      if (t.dataset.do === 'link') copy(url, 'Link copied');
      if (t.dataset.do === 'image') {
        const blob = await new Promise((r) => cv.toBlob(r, 'image/png')), file = new File([blob], `${label(id).replace(/\W+/g, '-')}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file] }).catch(() => {}); // the person closed the share menu
        else { download(file, file.name); toast('Picture downloaded'); }
      }
    };
  });
}
async function copy(s, msg) { try { await navigator.clipboard.writeText(s); toast(msg); } catch { toast('This browser would not let Selah copy that.'); } }
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

/* ---------- Choosing where to read ---------- */
$('#where').onclick = () => { stopPlaying(); openSheet('Go to', renderBooks); };
function renderBooks(el) {
  const grid = (list) => `<div class="grid books">${list.map((b) => `<button data-book="${b[0]}">${esc(b[1])}</button>`).join('')}</div>`;
  el.innerHTML = `<form><input type="search" aria-label="Type a reference" placeholder="Type a reference, like Romans 8:28" enterkeyhint="go"></form>
    <h3>New Testament</h3>${grid(I.books.slice(39))}<h3>Old Testament</h3>${grid(I.books.slice(0, 39))}`;
  $('form', el).onsubmit = (e) => { e.preventDefault(); const r = parseRef($('input', el).value, I.books, I.counts); r ? goRef(`${r.b}.${r.c}.${r.v}`) : toast('No verse matches that. Try a book, chapter and verse, like John 3:16.'); };
  el.onclick = (e) => { const b = e.target.dataset.book; if (b) I.counts[b].length === 1 ? goRef(`${b}.1.1`) : openSheet(bookName(b), (x) => {
    x.innerHTML = `<div class="grid">${I.counts[b].map((_, i) => `<button data-ref="${b}.${i + 1}.1" class="${S.read[`${b}.${i + 1}`] ? 'done' : ''}" ${S.read[`${b}.${i + 1}`] ? `aria-label="${i + 1}, read"` : ''}>${i + 1}</button>`).join('')}</div><p class="src">Chapters you have finished have an outline.</p>`;
  }); };
}
$('#version').onclick = () => { stopPlaying(); openSheet('Translation', (el) => {
  el.innerHTML = `<ul class="list">${Object.entries(VERSIONS).map(([k, v]) => `<li><button class="item" data-v="${k}" ${k === S.tr ? 'aria-current="true"' : ''}><b>${esc(v[1])}${k === S.tr ? ' (reading now)' : ''}</b><span class="muted">${esc(v[2])}</span></button></li>`).join('')}</ul>
    <p class="src">NIV, ESV and NLT belong to their publishers and need a paid licence, so they are not here.</p>`;
  el.onclick = (e) => { const k = e.target.closest('[data-v]')?.dataset.v; if (k) { setVersion(k); closeSheet(); } };
}); };
function setVersion(k) {
  const id = cards[cur]?.id; S.tr = k; save();
  if (view !== 'read') return;
  if (source.kind === 'chapter') { const p = parseId(id || S.pos); openChapter(p.b, p.c, p.v); } else route();
}
$('#passage').onclick = () => {
  stopPlaying();
  const id = cards[cur]?.id || S.pos, p = parseId(id);
  openSheet(chapName(p.b, p.c), async (el) => {
    const verses = (await bookText(p.b))[p.c - 1], heads = I.headings[`${p.b}.${p.c}`] || {};
    el.innerHTML = `<div class="passage">${verses.map((s, i) => s ? `${heads[i + 1] ? `<h3>${esc(heads[i + 1])}</h3>` : ''}<button data-ref="${p.b}.${p.c}.${i + 1}" class="${i + 1 === p.v ? 'here' : ''}"><sup>${i + 1}</sup>${verseHtml(s)}</button> ` : '').join('')}</div>
      <h3>Listen to a narrator</h3><p class="muted small">A person reading the Berean Standard Bible. Needs a connection.</p>
      <audio controls preload="none" src="https://audio.bible.helloao.org/api/BSB/${p.b}/${p.c}/audio/souer.mp3"></audio>`;
    requestAnimationFrame(() => $('.here', el)?.scrollIntoView({ block: 'center' }));
  });
};

/* ---------- Today ---------- */
function verseOfTheDay(d = new Date()) {
  const key = dayKey(d), feast = I.topics.find((t) => t.days.some((x) => x === key || x === key.slice(5)));
  const pool = feast ? feast.refs : [...new Set(I.topics.filter((t) => !t.holiday).flatMap((t) => t.refs))];
  const n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  return { id: pool[(n * 137) % pool.length], feast: feast?.name };
}
const minutes = (day = dayKey()) => Math.floor((S.secs[day] || 0) / 60);
const planDone = (p, ch) => (S.read[ch] || '') >= p.start;
const planDay = (p) => p.chapters.findIndex((d) => d.some((c) => !planDone(p, c)));
const listNames = (ids) => { const [a, z] = [parseId(ids[0]), parseId(ids.at(-1))]; return ids.length === 1 ? chapName(a.b, a.c) : a.b === z.b ? `${a.b === 'PSA' ? 'Psalms' : bookName(a.b)} ${a.c}–${z.c}` : `${chapName(a.b, a.c)} to ${chapName(z.b, z.c)}`; };
function planPanel(id) {
  const p = S.plans[id], d = planDay(p);
  if (d < 0) return `<div class="panel" style="margin-bottom:.75rem"><b>${esc(p.name)}</b><p class="muted">You finished all ${p.chapters.length} days.</p><div class="row" style="margin-top:.75rem"><button class="btn" data-plan="${id}">See the plan</button></div></div>`;
  const next = p.chapters[d].find((c) => !planDone(p, c));
  return `<div class="panel" style="margin-bottom:.75rem"><b>${esc(p.name)}</b><p class="muted">Day ${d + 1} of ${p.chapters.length}: ${esc(listNames(p.chapters[d]))}</p>
    <progress max="${p.chapters.length}" value="${d}" aria-label="Plan progress"></progress>
    <div class="row"><a class="btn main" href="#${next}.1">Read ${esc(chapName(parseId(next).b, parseId(next).c))}</a><button class="btn" data-plan="${id}">See the plan</button></div></div>`;
}
const draw = {
  today: async () => {
    const el = $('#today'), now = new Date(), v = verseOfTheDay(now), p = parseId(v.id), m = minutes(), days = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); days.push(`<span class="${i ? '' : 'now'}">${d.toLocaleDateString('en', { weekday: 'narrow' })}<i class="${(S.secs[dayKey(d)] || 0) >= 30 ? 'on' : ''}"></i></span>`); }
    const started = S.pos && isRef(S.pos), at = started && parseId(S.pos), plans = Object.keys(S.plans), read = days.filter((x) => x.includes('class="on"')).length;
    el.innerHTML = `<div class="top"><h1>${now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h1><button class="icon" id="gear" aria-label="Settings"><svg><use href="#i-gear"/></svg></button></div>
      ${started ? `<div class="panel"><b>${esc(label(S.pos))}</b><p class="muted">${esc(headingFor(at))}</p><div class="row" style="margin-top:.9rem"><a class="btn main" href="#${S.pos}">Keep reading</a></div></div>`
        : `<div class="panel"><b>Where would you like to start?</b><p class="muted">John is a good first book. It tells the story of Jesus from the beginning.</p><div class="row" style="margin-top:.9rem"><a class="btn main" href="#JHN.1.1">Start with John</a><a class="btn" href="#GEN.1.1">Start at Genesis</a><a class="btn" href="#PSA.23.1">Read one psalm</a></div></div>`}
      <h2 class="sec">${v.feast ? esc(`For ${v.feast}`) : 'Verse for today'}</h2>
      <div class="panel" id="votd"></div>
      <h2 class="sec">Your ${plans.length > 1 ? 'plans' : 'plan'}</h2>
      ${plans.map(planPanel).join('') || `<div class="panel"><p class="muted">A plan picks the next chapter for you. If you miss a day it waits.</p><div class="row" style="margin-top:.9rem"><a class="btn" href="#explore">Choose a plan</a></div></div>`}
      <h2 class="sec">This week</h2>
      <div class="panel"><p>${m < 1 ? `Your aim is ${S.goal} minutes a day.` : m >= S.goal ? `${m} ${m === 1 ? 'minute' : 'minutes'} today. That is enough, if you want it to be.` : `${m} of ${S.goal} minutes today.`}</p>
        <div class="week" role="img" aria-label="You read on ${read} of the last 7 days">${days.join('')}</div></div>`;
    $('#gear').onclick = openSettings;
    el.onclick = (e) => { const t = e.target.closest('button'); if (t?.dataset.plan) openPlan(t.dataset.plan); if (t?.dataset.study) openStudy(t.dataset.study); };
    const text = (await bookText(p.b).catch(() => null))?.[p.c - 1]?.[p.v - 1];
    $('#votd').innerHTML = text ? `<p class="verse" style="cursor:default">${verseHtml(text)}</p><p class="muted">${esc(label(v.id))}</p><div class="row" style="margin-top:.9rem"><button class="btn" data-study="${v.id}">Study it</button><a class="btn" href="#${v.id}">Read the chapter</a></div>` : `<p class="muted">${offlineMsg}</p>`;
  },
  explore: () => {
    const el = $('#explore'); if (el.childElementCount) return drawPlans();
    el.innerHTML = `<h1>Explore</h1><form role="search"><input type="search" aria-label="Search the Bible" placeholder="Search for a word, phrase or reference" enterkeyhint="search"></form>
      <div id="results" aria-live="polite"></div>
      <div id="browse"><h2 class="sec">Verses for</h2><div class="topics"><a href="#wander">Anything<small>A different mix each time</small></a>${I.topics.filter((t) => !t.holiday).map((t) => `<a href="#topic/${t.id}">${esc(t.name)}<small>${t.refs.length} verses</small></a>`).join('')}</div>
      <h2 class="sec">Reading plans</h2><div id="plans"></div></div>`;
    let timer; const input = $('input', el);
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => search(input.value), 180); };
    $('form', el).onsubmit = (e) => { e.preventDefault(); search(input.value); input.blur(); };
    $('#results').onclick = (e) => { const t = e.target.closest('[data-ref]'); if (t) goRef(t.dataset.ref); };
    $('#plans').onclick = (e) => { const t = e.target.closest('[data-plan]'); if (t) t.dataset.plan === 'own' ? openOwnPlan() : openPlan(t.dataset.plan); };
    drawPlans();
  },
  library: async () => {
    const el = $('#library');
    if (!Object.keys(S.verses).length) { el.innerHTML = '<h1>Library</h1><p class="muted">Verses you save and notes you write will be kept here. While reading, press Save or Note beside a verse.</p>'; return; }
    el.innerHTML = `<h1>Library</h1><input type="search" aria-label="Search your library" placeholder="Search your verses and notes">
      <div class="row" style="margin-top:.75rem"><select aria-label="Show" id="lib-show" style="width:auto"><option value="all">Everything</option><option value="saved">Saved verses</option><option value="note">Notes</option></select>
      <select aria-label="Order" id="lib-sort" style="width:auto"><option value="new">Newest first</option><option value="bible">Bible order</option></select></div><ul class="list" id="lib" style="margin-top:1rem"></ul>`;
    let text; try { text = await full(); } catch { $('#lib').innerHTML = `<li class="muted">${offlineMsg}</li>`; return; }
    const order = (id) => { const p = parseId(id); return chapters.indexOf(`${p.b}.${p.c}`) * 200 + p.v; };
    const list = () => {
      const q = $('input', el).value.trim().toLowerCase(), show = $('#lib-show').value;
      const rows = Object.entries(S.verses).filter(([id, x]) => isRef(id) && (show === 'all' || (show === 'saved' ? x.saved : x.note.trim())))
        .filter(([id, x]) => { const p = parseId(id); return !q || `${label(id)} ${plain(text[p.b][p.c - 1][p.v - 1])} ${x.note}`.toLowerCase().includes(q); })
        .sort($('#lib-sort').value === 'new' ? (a, b) => b[1].at - a[1].at : (a, b) => order(a[0]) - order(b[0]));
      $('#lib').innerHTML = rows.map(([id, x]) => verseItem(id, text, x.note.trim() ? `<span class="muted" style="display:block;margin-top:.4rem;white-space:pre-wrap">${esc(x.note)}</span>` : '')
        .replace('</li>', `<div class="row" style="padding-bottom:.9rem"><button class="btn" data-study="${id}">Study</button><button class="btn" data-note="${id}">${x.note.trim() ? 'Edit note' : 'Add a note'}</button></div></li>`)).join('') || '<li class="muted">Nothing matches.</li>';
    };
    el.oninput = list; list();
    $('#lib').onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.study) openStudy(t.dataset.study); else if (t.dataset.note) openStudy(t.dataset.note, 'note'); else goRef(t.dataset.ref); };
  },
};

let searchToken = 0;
async function search(q) {
  const token = ++searchToken, box = $('#results'); q = q.trim();
  $('#browse').hidden = !!q;
  if (!q) { box.innerHTML = ''; return; }
  const r = parseRef(q, I.books, I.counts);
  let text; try { text = await full(); } catch { box.innerHTML = `<p class="muted">${offlineMsg}</p>`; return; }
  if (token !== searchToken) return;
  const { total, hits, terms } = searchText(text, I.books, q);
  const markUp = (s) => terms.length ? s.replace(new RegExp(`(?<![\\p{L}\\p{N}])(${terms.map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/&#39;/g, "(?:&#39;|’)")).join('|')})`, 'giu'), '<mark>$1</mark>') : s;
  box.innerHTML = `${r ? `<h2 class="sec">Go to</h2><ul class="list">${verseItem(`${r.b}.${r.c}.${r.v}`, text)}</ul>` : ''}
    ${total ? `<h2 class="sec">${total.toLocaleString()} ${total === 1 ? 'verse' : 'verses'} in the ${VERSIONS[S.tr][0]}${total > hits.length ? `, first ${hits.length} shown` : ''}</h2>
      <ul class="list">${hits.map((id) => { const p = parseId(id); return `<li><button class="item" data-ref="${id}"><b>${esc(label(id))}</b><span class="verse">${markUp(esc(plain(text[p.b][p.c - 1][p.v - 1])))}</span></button></li>`; }).join('')}</ul>`
    : r ? '' : `<p class="muted" style="margin-top:1.5rem">No verse in the ${VERSIONS[S.tr][0]} has all of those words. Try fewer words or another translation.</p>`}`;
}

/* ---------- Plans ---------- */
const B = I.books.map((b) => b[0]);
const PLANS = {
  john: ['John in three weeks', 'The best place to start', ['JHN'], 21], mark: ['Mark in eight days', 'The shortest account of Jesus', ['MRK'], 8],
  philippians: ['Philippians in four days', 'A short letter about joy', ['PHP'], 4], proverbs: ['A month of Proverbs', 'One chapter a day', ['PRO'], 31],
  psalms: ['Psalms in 60 days', 'The prayer book of the Bible', ['PSA'], 60], genesis: ['Genesis in 30 days', 'Where the story begins', ['GEN'], 30],
  nt: ['New Testament in 90 days', 'Matthew to Revelation', B.slice(39), 90], bible: ['The Bible in a year', 'All 66 books', B, 365],
};
const planLoad = (days) => { const v = days.flat().reduce((s, id) => { const p = parseId(id); return s + I.counts[p.b][p.c - 1]; }, 0) / days.length; return `about ${Math.max(1, Math.round(v * 7.5 / 60))} min a day`; };
function drawPlans() {
  $('#plans').innerHTML = `<ul class="list panel">${Object.entries(PLANS).map(([id, p]) => `<li><button class="item" data-plan="${id}"><b>${esc(p[0])}</b><span class="muted">${esc(p[1])}, ${planLoad(splitPlan(p[2], p[3], I.counts))}${S.plans[id] ? '. You are on this plan' : ''}</span></button></li>`).join('')}
    <li><button class="item" data-plan="own"><b>Make your own</b><span class="muted">Pick a book and how many days you want</span></button></li></ul>`;
}
function startPlan(id, name, chaps) { S.plans[id] = { name, chapters: chaps, start: dayKey() }; save(); drawPlans(); closeSheet(); location.hash = '#today'; toast(`${name} added to Today`); }
function openPlan(id) {
  const on = S.plans[id], def = PLANS[id], chaps = on?.chapters || splitPlan(def[2], def[3], I.counts), today = on ? planDay(on) : -1;
  openSheet(on?.name || def[0], (el) => {
    el.innerHTML = `<p class="muted">${chaps.length} days, ${planLoad(chaps)}. ${on ? '' : 'There are no due dates. If you miss a day, the plan waits for you.'}</p>
      <div class="row" style="margin:1rem 0">${on ? '<button class="btn" data-do="remove">Leave this plan</button>' : '<button class="btn main" data-do="start">Start this plan</button>'}</div>
      <ul class="list">${chaps.map((d, i) => `<li><button class="item" data-ref="${d.find((c) => on && !planDone(on, c)) || d[0]}.1"><b>Day ${i + 1}${on && d.every((c) => planDone(on, c)) ? ', done' : i === today ? ', next' : ''}</b><span class="muted">${esc(listNames(d))}</span></button></li>`).join('')}</ul>`;
    el.onclick = (e) => {
      if (e.target.dataset.do === 'start') startPlan(id, def[0], chaps);
      if (e.target.dataset.do === 'remove') { delete S.plans[id]; save(); drawPlansIfOpen(); closeSheet(); toast('Plan removed. The chapters you read are still marked as read.'); }
    };
  });
}
const drawPlansIfOpen = () => $('#plans') && drawPlans();
function openOwnPlan() {
  const groups = { bible: ['The whole Bible', B], ot: ['Old Testament', B.slice(0, 39)], nt: ['New Testament', B.slice(39)], gospels: ['The four Gospels', B.slice(39, 43)], ...Object.fromEntries(I.books.map((b) => [b[0], [b[1], [b[0]]]])) };
  openSheet('Make your own plan', (el) => {
    el.innerHTML = `<form><label><h3>Read</h3><select>${Object.entries(groups).map(([k, g]) => `<option value="${k}" ${k === 'gospels' ? 'selected' : ''}>${esc(g[0])}</option>`).join('')}</select></label>
      <label><h3>Over how many days?</h3><input type="number" min="1" max="1189" value="30" inputmode="numeric" required></label><p class="muted" id="own" style="margin:1rem 0"></p><button class="btn main">Start this plan</button></form>`;
    const make = () => splitPlan(groups[$('select', el).value][1], +$('input', el).value, I.counts);
    const upd = () => { const p = make(); $('#own', el).textContent = `${p.length} ${p.length === 1 ? 'day' : 'days'}, ${planLoad(p)}.${p.length < +$('input', el).value ? ' That is one chapter a day, the slowest a plan can go.' : ''}`; };
    $('form', el).oninput = upd; upd();
    $('form', el).onsubmit = (e) => { e.preventDefault(); const p = make(), g = groups[$('select', el).value]; startPlan(`own-${$('select', el).value}`, `${g[0]} in ${p.length} ${p.length === 1 ? 'day' : 'days'}`, p); };
  });
}

/* ---------- Settings ---------- */
function openSettings() {
  openSheet('Settings', (el) => {
    const sel = (k, opts) => `<select data-k="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(S[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const chk = (k) => `<input type="checkbox" data-k="${k}" ${S[k] ? 'checked' : ''}>`;
    el.innerHTML = `<label class="set">Translation ${sel('tr', Object.entries(VERSIONS).map(([k, v]) => [k, v[1]]))}</label>
      <label class="set">Appearance ${sel('theme', [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']])}</label>
      <label class="set">Text size ${sel('size', [[.85, 'Small'], [1, 'Regular'], [1.2, 'Large'], [1.45, 'Largest']])}</label>
      <label class="set">Easier-to-read lettering ${chk('easy')}</label>
      <label class="set">Words of Jesus in red ${chk('red')}</label>
      <label class="set">Daily aim ${sel('goal', [[2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes']])}</label>
      <h3>Reminder</h3><p class="muted">Adds a repeating event to your own calendar, so Selah never needs to send you notifications.</p>
      <div class="row" style="margin-top:.6rem"><input type="time" id="rtime" value="07:00" aria-label="Reminder time" class="btn"><button class="btn" data-do="remind">Add to calendar</button></div>
      <h3>Offline</h3><p class="muted" id="off">Chapters you open are kept for offline reading. You can also download everything, about 30 MB.</p>
      <div class="row" style="margin-top:.6rem"><button class="btn" data-do="offline">Download everything</button></div>
      <h3>Backup</h3><p class="muted">Your saved verses and notes exist only on this device. Clearing your browser data deletes them. Safari may also delete them if you do not open Selah for a week, unless it is on your Home Screen. Keep a copy.</p>
      <div class="row" style="margin-top:.6rem"><button class="btn" data-do="export">Save a backup</button><button class="btn" data-do="import">Restore a backup</button><input type="file" accept="application/json,.json" hidden></div>
      <h3>What Selah costs</h3><p class="muted">Nothing, for good. Every feature is already open. There is no paid version, no ads and no account. Selah is <a href="https://github.com/ZetaReticulus/selah">open source</a>, so anyone can keep a copy running.</p>
      <h3>Where the text and notes come from</h3><div class="prose small">
      <p>Nothing in Selah is written by AI. Berean Standard Bible and its interlinear tables, World English Bible, King James Version and Young’s Literal Translation: public domain. Free Bible Version: © Jonathan Gallagher, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>
      <p>Tyndale Open Study Notes: © Tyndale House Publishers, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, reformatted. Jamieson-Fausset-Brown and John Gill: public domain. Commentators write from their own traditions and do not always agree.</p>
      <p>Lexicon: STEPBible.org, Tyndale House Cambridge, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Cross-references: OpenBible.info, CC BY 4.0. Topics: AO Lab, MIT. Most of this reaches Selah through the <a href="https://bible.helloao.org">Free Use Bible API</a>.</p></div>`;
    el.onchange = (e) => {
      const t = e.target, k = t.dataset.k;
      if (k === 'tr') return setVersion(t.value);
      if (k) { S[k] = t.type === 'checkbox' ? t.checked : k === 'theme' ? t.value : +t.value; save(); look(); }
      if (t.type === 'file' && t.files[0]) t.files[0].text().then((s) => {
        const d = cleanBackup(JSON.parse(s), isRef);
        for (const [id, x] of Object.entries(d.verses)) if (!S.verses[id] || S.verses[id].at < x.at) S.verses[id] = x; // newer wins, nothing is deleted
        S.read = { ...d.read, ...S.read }; save(); const n = Object.keys(d.verses).length; toast(`Restored ${n} ${n === 1 ? 'verse' : 'verses'} with any notes`);
      }).catch(() => toast('That file is not a Selah backup. Nothing was changed.')).finally(() => { t.value = ''; });
    };
    el.onclick = (e) => ({
      export: () => download(new Blob([JSON.stringify({ app: 'selah', verses: S.verses, read: S.read })], { type: 'application/json' }), `selah-backup-${dayKey()}.json`),
      import: () => $('input[type=file]', el).click(), remind: () => remind($('#rtime', el).value), offline: () => offline(el, e.target),
    })[e.target.dataset.do]?.();
  });
}
function remind(time) {
  if (!/^\d\d:\d\d$/.test(time)) return toast('Choose a time first.');
  const at = `${dayKey().replace(/-/g, '')}T${time.replace(':', '')}00`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Selah//EN', 'BEGIN:VEVENT', 'UID:selah-daily', `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${at}`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY',
    'SUMMARY:Selah', `DESCRIPTION:${location.origin}/app/`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Selah', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download(new Blob([ics], { type: 'text/calendar' }), 'selah-reminder.ics');
}
async function offline(el, btn) {
  if (!('caches' in window)) return toast('Offline reading needs a secure (https) address.');
  btn.disabled = true;
  const other = Object.keys(VERSIONS).filter((k) => k !== S.tr).map((k) => `text/${k}.json`), out = $('#off', el);
  try {
    const files = (await get('files.json')).filter((f) => !other.includes(f)), store = await caches.open('selah-data-1');
    let done = 0, failed = 0; const queue = [...files];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let f; (f = queue.pop());) {
        const url = `/data/${f}`;
        try { if (!await store.match(url)) await store.add(url); } catch { failed++; }
        if (!(++done % 20)) out.textContent = `Downloading: ${Math.round(done / files.length * 100)}%`;
      }
    }));
    out.textContent = failed ? `${failed} files did not download. Press the button again to fetch them.` : 'Everything is on this device. Selah now works without a connection.';
  } catch { out.textContent = 'The download did not start. Check your connection and try again.'; }
  btn.disabled = false;
}

/* ---------- Routing ---------- */
function show(name) {
  if (view === name) return;
  view = name;
  if (name !== 'read') { stopPlaying(); stopStill(); document.body.classList.remove('night'); }
  for (const s of $$('main > section')) s.hidden = s.id !== name;
  $$('#tabs a').forEach((a) => a.dataset.tab === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (name !== 'read') paint();
}
function goRef(id) { closeSheet(); if (location.hash === `#${id}`) { const p = parseId(id); openChapter(p.b, p.c, p.v); } else location.hash = `#${id}`; }
function route() {
  closeSheet();
  const h = decodeURIComponent(location.hash.slice(1)), [kind, arg] = h.split('/');
  if (isRef(h)) { const p = parseId(h); return openChapter(p.b, p.c, p.v); }
  if (h === 'read') { const p = parseId(isRef(S.pos) ? S.pos : 'JHN.1.1'); return openChapter(p.b, p.c, p.v); }
  if (kind === 'topic' && topicById(arg)) { const t = topicById(arg); return openList(t.name, t.refs, `That was the last verse on ${t.name.toLowerCase()}.`); }
  if (h === 'wander') {
    const pool = [...new Set(I.topics.filter((t) => !t.holiday).flatMap((t) => t.refs))];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return openList('Anything', pool.slice(0, 40), 'That was 40 verses.');
  }
  renderToken++;
  const name = draw[h] ? h : 'today';
  show(name); draw[name]();
}
addEventListener('hashchange', route);

/* ---------- Time spent reading ---------- */
let lastActive = Date.now(), ticks = 0;
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { lastActive = Date.now(); }, { passive: true });
setInterval(() => {
  if (view !== 'read' || document.hidden || (!playing && Date.now() - lastActive > 90000)) return;
  const day = dayKey(), was = minutes(day); S.secs[day] = (S.secs[day] || 0) + 1;
  if (!(++ticks % 10)) save();
  if (was < S.goal && minutes(day) >= S.goal) { save(); toast(`That is ${S.goal} minutes today. You can stop here, or keep going.`); }
}, 1000);
addEventListener('pagehide', save);

look(); route();
if ('serviceWorker' in navigator && !demo) navigator.serviceWorker.register('/sw.js').catch(() => {}); // plain http on a LAN: the app still works, just not offline
(window.requestIdleCallback || setTimeout)(() => full().catch(() => {})); // whole translation, for search and cross-references
