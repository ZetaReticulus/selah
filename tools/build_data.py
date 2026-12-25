#!/usr/bin/env python3
"""Builds ../data from openly licensed sources. Downloads are cached in tools/.cache.
   Run: python3 tools/build_data.py"""
import json, os, re, shutil, urllib.parse, urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE, OUT = f'{HERE}/.cache', f'{HERE}/../data'
API = 'https://bible.helloao.org/api/'
STEP = 'https://raw.githubusercontent.com/STEPBible/STEPBible-Data/master/Lexicons/'
LEX = {'G': 'TBESG - Translators Brief lexicon of Extended Strongs for Greek - STEPBible.org CC BY.txt',
       'H': 'TBESH - Translators Brief lexicon of Extended Strongs for Hebrew - STEPBible.org CC BY.txt'}
TRANSLATIONS = {'bsb': 'BSB', 'fbv': 'eng_fbv', 'web': 'ENGWEBP', 'kjv': 'eng_kjv', 'ylt': 'eng_ylt'}
RED, RED_END, TITLE, TITLE_END = '\x01', '\x02', '\x03', '\x04'
MAX_XREFS, MAX_OCCURRENCES = 14, 60


def fetch(name, url):
    path = f'{CACHE}/{name}'
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        req = urllib.request.Request(urllib.parse.quote(url, safe=':/'), headers={'User-Agent': 'Mozilla/5.0'})
        for attempt in range(5):
            try:
                body = urllib.request.urlopen(req, timeout=300).read()
                break
            except Exception:
                if attempt == 4: raise
        with open(path + '.part', 'wb') as f: f.write(body)
        os.rename(path + '.part', path)
    with open(path, encoding='utf-8') as f: return f.read()


def load(name, path): return json.loads(fetch(name, API + path))


def write(name, obj):
    path = f'{OUT}/{name}'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f: json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def tidy(s):
    s = s.replace('¶', ' ')
    s = re.sub(r'[ \t\xa0]+', ' ', s)
    s = re.sub(r' *\n[ \n]*', '\n', s)
    s = re.sub(r' +([\x02\x04]*[,.;:!?’”)\]])', r'\1', s)
    s = re.sub(r'([“‘(\[][\x01]*|\x01) +', r'\1', s)
    s = re.sub(r'\n(\x02*[’”])', r'\1', s)  # never leave a closing quote alone on a line
    return s.strip()


def verse_text(parts):
    """Flatten a verse to one string: \\n = poetry line, control characters mark red letters and psalm titles."""
    out = ''
    for p in parts:
        if isinstance(p, str): out += ' ' + p
        elif 'text' in p:
            t = p['text']
            if p.get('wordsOfJesus'): t = RED + t + RED_END
            if p.get('descriptive'): t = TITLE + t + TITLE_END
            out += ('\n' if p.get('poem') else ' ') + t
        elif 'lineBreak' in p: out += '\n'
    return tidy(out)


def plain(s): return re.sub(r'[\x01-\x04]', '', s)


def fix_red(text, whole, tagged):
    """The source drops the red-letter tag on words next to a footnote, so half a sentence of Jesus
    turns black. Widen each tag to the quotation that contains it; `whole` = KJV has the full verse red."""
    if whole and tagged: return RED + plain(text) + RED_END
    if RED not in text: return text
    raw, red, on = '', [], False
    for ch in text:
        if ch == RED: on = True
        elif ch == RED_END: on = False
        else: raw += ch; red.append(on)
    spans, start = [], 0 if '”' in raw and raw.find('”') < (raw.find('“') if '“' in raw else len(raw)) else None
    for i, ch in enumerate(raw):
        if ch == '“' and start is None: start = i
        elif ch == '”' and start is not None: spans.append((start, i + 1)); start = None
    if start is not None: spans.append((start, len(raw)))
    for a, b in spans:
        if any(red[a:b]): red[a:b] = [True] * (b - a)
    out, on = '', False
    for ch, r in zip(raw, red):
        if r != on: out += RED if r else RED_END; on = r
        out += ch
    return tidy(out + (RED_END if on else ''))


def build_text():
    raw = {k: load(f't_{v}.json', f'{v}/complete.json') for k, v in TRANSLATIONS.items()}
    books = [[b['id'], b['commonName'], len(b['chapters'])] for b in raw['bsb']['books']]
    texts = {}
    for key, t in raw.items():
        texts[key] = {}
        for b in t['books']:
            chapters = []
            for c in b['chapters']:
                vs = {i['number']: verse_text(i['content']) for i in c['chapter']['content'] if i['type'] == 'verse'}
                chapters.append([vs.get(n) or None for n in range(1, max(vs) + 1)])
            texts[key][b['id']] = chapters
    kjv = texts['kjv']
    for key in texts:
        tagged = any(RED in (v or '') for ch in texts[key]['JHN'] for v in ch)
        for b, chapters in texts[key].items():
            for ci, ch in enumerate(chapters):
                for vi, s in enumerate(ch):
                    if not s: continue
                    k = kjv[b][ci][vi] if ci < len(kjv[b]) and vi < len(kjv[b][ci]) else None
                    whole = bool(k) and k.startswith(RED) and not re.search(r'\w', re.sub(r'\x01[^\x02]*\x02', '', k))
                    ch[vi] = fix_red(s, whole, tagged)
        write(f'text/{key}.json', texts[key])
        for b, chapters in texts[key].items(): write(f'text/{key}/{b}.json', chapters)  # small first load
    headings = defaultdict(dict)
    for b in raw['bsb']['books']:
        for c in b['chapters']:
            pending = None
            for i in c['chapter']['content']:
                if i['type'] == 'heading': pending = ' '.join(x for x in i['content'] if isinstance(x, str))
                elif i['type'] == 'verse' and pending:
                    headings[f"{b['id']}.{c['chapter']['number']}"][i['number']] = pending; pending = None
    return books, headings, texts


def commentary(name):
    t = load(f'c_{name}.json', f'c/{name}/complete.json')
    out = defaultdict(list)
    for b in t['books']:
        for c in b['chapters']:
            n = c['chapter']['number']
            for i in c['chapter']['content']:
                if i['type'] != 'verse': continue
                body = '\n'.join(x for x in i['content'] if isinstance(x, str)).strip()
                a = z = i['number']
                if name == 'tyndale':  # notes start with their own range, "3:14-15 ..."
                    m = re.match(r'(?:(\d+):)?(\d+)(?:[-–](?:(\d+):)?(\d+))?[a-z]?\s+', body)
                    if m and int(m[2]) == a:
                        if m[4]: z = 999 if m[3] and int(m[3]) != n else max(a, int(m[4]))
                        body = body[m.end():]
                    body = body.replace(' • ', '\n')
                else:
                    body = re.sub(r'\s*--\s*', ' — ', body)
                body = re.sub(r' *\n\s*', '\n', body).strip()
                if body: out[f"{b['id']}.{n}"].append([a, z, body])
    return out, t


def lexicon():
    entries = {}
    for lang, fname in LEX.items():
        for line in fetch(f'lex_{lang}.txt', STEP + fname).splitlines():
            f = line.split('\t')
            m = re.match(r'([GH])(\d{4,5})([A-Za-z]?)$', f[0].strip()) if len(f) >= 8 else None
            if not m: continue
            key = m[1] + str(int(m[2]))
            if key in entries: continue  # first row is the base sense
            meaning = re.sub(r'<br\s*/?>|</?p>', '\n', f[7], flags=re.I)
            meaning = re.sub(r'<[^>]+>', '', meaning)
            meaning = re.sub(r'__+', '', meaning).replace('&nbsp;', ' ').replace('&gt;', '>').replace('&lt;', '<').replace('&amp;', '&')
            entries[key] = [f[3].strip(), f[4].strip(), f[6].strip(), re.sub(r'\s*\n\s*', '\n', meaning).strip()]
    return entries


def holiday_days(h):
    if 'month' in h: return [f"{h['month']:02}-{h['day']:02}"]
    return [d for d in h.get('dates', []) if d < '2037']


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    books, headings, texts = build_text()
    ids = [b[0] for b in books]
    chapters = [(b, c) for b, _, n in books for c in range(1, n + 1)]
    grab = lambda ds: list(ThreadPoolExecutor(24).map(lambda bc: load(f'{ds}/{bc[0]}.{bc[1]}.json', f'd/{ds}/{bc[0]}/{bc[1]}.json'), chapters))
    inter, xref = grab('bsb-interlinear'), grab('open-cross-ref')
    ty, ty_raw = commentary('tyndale')
    jfb, _ = commentary('jamieson-fausset-brown')
    gill, _ = commentary('john-gill')
    occ, glosses, seen = defaultdict(list), defaultdict(Counter), Counter()
    covered = total = 0
    for (b, c), il, xr in zip(chapters, inter, xref):
        key = f'{b}.{c}'
        words = {}
        for v in il['chapter']['content']:
            row = []
            for w in v['words']:
                s = re.sub(r'^([GH])0*(\d+).*', r'\1\2', w.get('strongs') or '')
                gloss = re.sub(r'\s+', ' ', w.get('gloss') or '').strip()
                row.append([w['text'].strip(), w.get('transliteration') or '', gloss, s, w.get('parsingFull') or ''])
                if s:
                    seen[s] += 1
                    ref = f"{b}.{c}.{v['verse']}"
                    if len(occ[s]) < MAX_OCCURRENCES and (not occ[s] or occ[s][-1] != ref): occ[s].append(ref)
                    g = re.sub(r'\[[^\]]*\]|[^\w\s’\'-]', '', gloss).strip().lower()
                    if re.search(r'\w', g) and g != 'vvv': glosses[s][g] += 1
            words[v['verse']] = row
        refs = {v['verse']: [[r['book'], r['chapter'], r['verse'], r.get('endVerse') or 0]
                             for r in sorted(v['references'], key=lambda r: -r['score']) if r['score'] > 0][:MAX_XREFS]
                for v in xr.get('chapter', {}).get('content', [])}
        have = {v for a, z, _ in ty[key] + jfb[key] for v in range(a, min(z, 200) + 1)}
        g = [n for n in gill[key] if n[0] not in have]  # Gill is very long: only where the others are silent
        have |= {n[0] for n in g}
        verses = [i + 1 for i, s in enumerate(texts['bsb'][b][c - 1]) if s]
        total += len(verses); covered += sum(v in have for v in verses)
        write(f'study/{key}.json', {'w': words, 'x': refs, 't': ty[key], 'j': jfb[key], 'g': g})
    lex, shards = lexicon(), defaultdict(dict)
    for s, n in seen.items():
        e = lex.get(s, ['', '', '', ''])
        shards[s[0] + str(int(s[1:]) // 100)][s] = e + [n, glosses[s].most_common(6), occ[s]]
    for k, v in shards.items(): write(f'lex/{k}.json', v)
    for b in ty_raw['books']:
        write(f"intro/{b['id']}.json", {'name': b['commonName'], 'text': b.get('introduction') or ''})
    votd = load('votd_verses.json', 'd/verse-of-the-day/verses.json')['verses']
    cats = load('votd_categories.json', 'd/verse-of-the-day/categories.json')['categories']
    topics = [{'id': c['id'], 'name': c['name'], 'about': c.get('description') or '',
               'days': holiday_days(c.get('holiday') or {}),
               'holiday': bool(c.get('holiday')),
               'refs': [f"{v['book']}.{v['chapter']}.{v['verse']}" for v in votd if c['id'] in v['categories']]} for c in cats]
    write('index.json', {'books': books, 'headings': headings, 'topics': topics,
                         'counts': {b: [len(c) for c in texts['bsb'][b]] for b in ids}})
    files = [os.path.join(d, f) for d, _, fs in os.walk(OUT) for f in fs]
    write('files.json', sorted(os.path.relpath(f, OUT) for f in files))
    print(f'{len(files)} files, {sum(map(os.path.getsize, files)) / 1e6:.1f} MB')
    print(f'verses with at least one commentary note: {covered}/{total}')
    print(f'strongs numbers used: {len(seen)}, missing a lexicon entry: {sum(s not in lex for s in seen)}')
    for t in topics: print(' ', t['id'], '|', t['name'], '|', len(t['refs']), '|', t['days'][:2])


if __name__ == '__main__': main()
