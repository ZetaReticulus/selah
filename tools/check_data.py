#!/usr/bin/env python3
"""Checks the built data. Run after build_data.py: python3 tools/check_data.py"""
import json, os, re
from build_data import OUT, TRANSLATIONS, load, plain, tidy
D = lambda p: json.load(open(f'{OUT}/{p}', encoding='utf-8'))
squash = lambda s: re.sub(r'[\s¶]+', '', s)
idx = D('index.json'); ids = {b[0] for b in idx['books']}
assert len(ids) == 66 and sum(b[2] for b in idx['books']) == 1189
# 1. No word lost or reordered: rebuild each verse from the untouched source and compare every letter.
for key, src in TRANSLATIONS.items():
    built = D(f'text/{key}.json'); n = 0
    for b in load(f't_{src}.json', '')['books']:
        for c in b['chapters']:
            for i in c['chapter']['content']:
                if i['type'] != 'verse': continue
                want = squash(''.join(p if isinstance(p, str) else p.get('text', '') for p in i['content']))
                got = built[b['id']][c['chapter']['number'] - 1][i['number'] - 1] or ''
                assert squash(plain(got)) == want, (key, b['id'], c['chapter']['number'], i['number'], got)
                assert got.count('\x01') == got.count('\x02') and got.count('\x03') == got.count('\x04'), got
                n += 1
    print(key, n, 'verses match the source letter for letter')
# 2. Every reference the app can follow points at a real verse.
kjv = D('text/kjv.json'); bad = refs = 0
def ok(b, c, v): return b in kjv and 0 < c <= len(kjv[b]) and 0 < v <= len(kjv[b][c - 1])
for f in os.listdir(f'{OUT}/study'):
    for v, xs in D(f'study/{f}')['x'].items():
        for x in xs: refs += 1; bad += not ok(*x[:3])
for t in idx['topics']:
    for r in t['refs']: b, c, v = r.split('.'); refs += 1; bad += not ok(b, int(c), int(v))
print(refs, 'references,', bad, 'broken'); assert bad == 0
