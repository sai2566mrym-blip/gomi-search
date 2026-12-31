#!/usr/bin/env python3
"""市のページと収集カレンダーPDFを、source/collection.json・towns.csv と照合します。
準備: pip install pypdfium2 pillow（Node.js も使います。先に python tools/build.py を実行）
使い方: python tools/check_calendar.py 令和9年度
終了コード: 0 一致 / 1 違いあり / 2 市のページがまだその年度になっていない / 3 collection.json にその年度がない
PDFの絵は位置と色で読み取ります。様式が変わると大量に不一致が出ます。そのときは目で確かめます。"""
import csv, datetime, html, io, json, re, subprocess, sys, urllib.request
from pathlib import Path
R = Path(__file__).resolve().parent.parent
SITE = 'https://www.city.ojiya.niigata.jp'
PAGE = SITE + '/soshiki/kankyo/gominochikubetushuushuuyoubi.html'
get = lambda u: urllib.request.urlopen(u, timeout=40).read()
year = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)

s = get(PAGE).decode('utf-8', 'replace')
s = re.sub(r'<a [^>]*href="([^"]*\.pdf)"[^>]*>', r'\nPDF=\1 ', s)
lines = [x.strip() for x in html.unescape(re.sub(r'<(?!a )[^>]+>', '\n', s)).split('\n') if x.strip()]
norm = lambda x: x.translate(str.maketrans('０１２３４５６７８９', '0123456789'))
if not any(re.match(re.escape(year) + r'.*収集曜日', norm(x)) for x in lines):
    print(f'市のページは、まだ{year}になっていません。'); sys.exit(2)
SHORT = {'燃やすごみ': 'B', '埋立ごみ・不燃粗大ごみ': 'L', '有害・危険物': 'H', 'プラスチック製容器包装': 'P', 'あき缶・あきビン': 'C', 'ペットボトル': 'E'}
page, cur, bad = [], None, []
for x in map(norm, lines):
    if m := re.match(r'([月火水木金土])曜日：(.+)', x):
        if m[1] == '月': cur = {'week': {}, 'towns': {}, 'pdf': None, 'nth': None}; page.append(cur)
        if cur is None: continue
        cur['week'][m[1]] = []
        for part in m[2].split('／'):
            if n := re.search(r'古紙.*第(\d)(.)曜日', part): cur['nth'] = (int(n[1]), n[2])
            elif part in SHORT: cur['week'][m[1]].append(SHORT[part])
            else: bad.append(f'市のページの種類が読めない「{part}」')
    elif cur and (m := re.match(r'PDF=(\S+)', x)): cur['pdf'] = cur['pdf'] or m[1]
    elif cur and (m := re.match(r'([^：（]{2,6}?)(?:（[^）]*）)?地区：(.+)', x)):
        cur['towns'][m[1]] = m[2].replace('東小千谷地区のうち、', '').replace('一之町一区～一之町五区', '一之町（一区～五区）').split('、')
print(f'市のページ: {year}、{len(page)}地区')
for p in page: print(json.dumps(p, ensure_ascii=False))

D = json.load(open(R / 'data/days.json', encoding='utf-8'))
y = next((y for y in D['years'] if y['name'] == year), None)
if not y: print(f'collection.json に{year}がありません。上の内容とPDFをもとに足してください。'); sys.exit(3)
ours = {}
for r in csv.DictReader(open(R / 'source/towns.csv', encoding='utf-8-sig', newline='')):
    base = r['名前'].replace(f"（{re.sub('[AB]$', '', r['地区'])}）", '')
    if r['地区'] != '（地区名）': ours.setdefault(r['地区'], set()).add(base)
seen = set()
for p in page:
    for a, names in p['towns'].items():
        seen.add(a)
        if diff := set(names) ^ ours.get(a, set()): bad.append(f"町内名の違い {a}: 市だけ {sorted(set(names) - ours.get(a, set()))} / アプリだけ {sorted(ours.get(a, set()) - set(names))}")
        d = next((d for d in y['districts'] if a in d['areas']), None)
        if not d: bad.append(f'{a}: 曜日のデータがない'); continue
        for w, cs in p['week'].items():
            if d['week'].get(str('日月火水木金土'.find(w)), []) != cs: bad.append(f'{a} {w}曜日: 市 {cs} / アプリ {d["week"].get(str("日月火水木金土".find(w)))}')
        if p['nth'] != (d['paper']['nth'], '日月火水木金土'[d['paper']['day']]): bad.append(f"{a} 古紙: 市 {p['nth']} / アプリ {d['paper']}")
if missing := set(ours) - seen: bad.append(f'市のページに見つからない地区: {missing}')

# ---- PDFの絵 ----
import pypdfium2
def look(im):
    n, f = im.width * im.height, dict.fromkeys('yLkgpcr', 0)
    raw = im.tobytes()
    for i in range(0, len(raw), 3):
        r, g, b = raw[i:i + 3]
        if r > 235 and g > 215 and b < 120: f['y'] += 1
        elif r < 30 and 90 < g < 130 and b > 170: f['L'] += 1
        elif r < 60 and g < 60 and b < 60: f['k'] += 1
        elif abs(r - g) < 12 and abs(g - b) < 14 and 150 < r < 225: f['g'] += 1
        elif r > 245 and 220 < g < 238 and 225 < b < 242: f['p'] += 1
        elif r < 190 and g > 200 and b > 225: f['c'] += 1
        elif r > 200 and g < 60 and b < 70: f['r'] += 1
    f = {k: 100 * v / n for k, v in f.items()}
    return '休' if f['p'] > 40 else 'BLH' if f['L'] > 5 else 'B' if f['y'] > 10 else 'P' if f['k'] > 12 else ('CEN' if f['g'] > 5 or f['r'] > 3 else 'CE') if f['c'] > .6 else '?'
def cell(d):
    m = (d.month - 4) % 12
    x = (46.5, 831.5)[m % 2] + (d.weekday() + 1) % 7 * 106.7
    first = (d.replace(day=1).weekday() + 1) % 7
    top = (746, 1227.5, 1708.5)[m % 6 // 2] + min((d.day - 1 + first) // 7, 4) * 78.7
    return m // 6, [int(v * 1853 / 1624) for v in (x + 2, top + 2, x + 104.5, top + 76.5)]
total = 0
for p in page:
    area = next(iter(p['towns']))
    if not p['pdf']: bad.append(f'{area}: PDFが見つからない'); continue
    pdf = pypdfium2.PdfDocument(io.BytesIO(get(p['pdf'] if p['pdf'].startswith('http') else SITE + p['pdf'])))
    im = [pdf[i].render(scale=2.2).to_pil().convert('RGB') for i in range(len(pdf))]
    text = '\n'.join(pdf[i].get_textpage().get_text_range() for i in range(len(pdf)))
    if len(im) != 2 or im[0].size != (1853, 2620): bad.append(f'{area}: PDFの大きさやページ数が前と違う。目で確認'); continue
    if year not in norm(text) and year[2:-2] not in norm(text): bad.append(f'{area}: PDFに{year}の文字がない')
    for note in sorted({x.strip() for x in text.splitlines() if '※' in x and ('古紙' in x or '特別' in x)}): print(area, note)
    js = "const D=require('./days.js'),d=require('./data/days.json'),[a,f,t]=process.argv.slice(1),o={};for(let x=f;x<=t;x=D.add(x,1)){const p=D.plan(d.years,a,x);o[x]=p.closed?'休':p.cats.join('')}console.log(JSON.stringify(o))"
    plan = json.loads(subprocess.run(['node', '-e', js, area, y['from'], y['to']], cwd=R, check=True, capture_output=True, text=True).stdout)
    for k, want in plan.items():
        d = datetime.date.fromisoformat(k)
        if d.weekday() == 6: continue
        i, box = cell(d); got = look(im[i].crop(box)); total += 1
        if got != want: bad.append(f'{k} {area}: PDF {got} / アプリ {want or "なし"}')
print(f'PDFと {total}日分を照合')
print('\n'.join(['違い:'] + bad) if bad else '違いはありません。')
sys.exit(1 if bad else 0)
