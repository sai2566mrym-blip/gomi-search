#!/usr/bin/env python3
"""source/ のCSVとui.jsonから data/*.json を作ります。  使い方: python tools/build.py"""
import csv, json, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
LANGS = ['ja', 'en', 'id', 'vi', 'fil']
rows = lambda f: list(csv.DictReader(open(R / 'source' / f, encoding='utf-8-sig', newline='')))
ui = json.load(open(R / 'source' / 'ui.json', encoding='utf-8'))
cat = {s: c['id'] for c in ui['cats'] for s in c['src']}
for c in ui['cats']:
    if isinstance(c['how'], str): c['how'] = ui['shared'][c['how']]
del ui['shared']
name = {c['id']: c for c in ui['cats']}
errors = []

def fill(text, lang):
    """{B} などを、その言語の分別名（日本語つき）に置き換える"""
    def sub(m):
        c = name[m[1]]
        return f"「{c['name']['ja']}」" if lang == 'ja' else f"{c['name'][lang].split(' (')[0]} ({c['jp']})"
    return re.sub(r'\{([A-Z])\}', sub, text)

remarks, index = [], {}
for r in rows('remarks.csv'):
    index[r['備考（原文）']] = len(remarks)
    if not all(r[l].strip() for l in LANGS): errors.append(f"備考の訳が空欄: {r['備考（原文）']}")
    hot = any(w in r['備考（原文）'] for w in ('電池を外せない', 'ガスを抜いて', '水銀'))  # 赤で強調する注意
    remarks.append({**{l: fill(r[l], l) for l in LANGS}, **({'hot': 1} if hot else {})})

items = []
for r in rows('items.csv'):
    no = r['番号']
    if r['分別区分'] not in cat:
        errors.append(f"{no} {r['品目名']}: 分別区分が不明「{r['分別区分']}」"); continue
    c = cat[r['分別区分']]; keys = [s for s in r['備考'].split('。') if s]
    for k in keys:
        if k not in index: errors.append(f"{no} {r['品目名']}: remarks.csv に無い備考「{k}」")
    for l in LANGS[1:]:
        if not r[l].strip(): errors.append(f"{no} {r['品目名']}: {l} の訳が空欄")
    links = []
    # 家電4品目だけを扱う会社（ui.json の contacts.kaden）があるので、分ける
    if any('家電4品目' in k for k in keys): links.append('kaden')
    elif any('許可業者' in k for k in keys): links.append('vendors')
    if 'パソコンの処分方法' in keys: links += ['pc', 'ohara']
    fac = name[c]['fac'] or ''
    if not fac and any('直接搬入' in k or '処理場へ' in k or 'クリーンスポット' in k for k in keys):
        fac = 'tokimizu' if c == 'B' else 'ohara'
    if fac: links.append(fac)
    # 木の家具のうち、ガラス扉つきのものは別の処理場
    if any('クリーンスポット' in k for k in keys) and 'ohara' not in links: links.append('ohara')
    items.append({'n': int(no), 'jp': r['品目名'], 'ja': r['ふりがな付き'], 'c': c,
                  **{l: r[l] for l in LANGS[1:]}, 'k': r['検索用の別名'],
                  'r': [index[k] for k in keys if k in index], 'l': links,
                  **({'p': 1} if r['状態'] == '確認中' else {})})
# ---- 収集日（collection.json）と町内名（towns.csv） ----
import datetime
DOW = '日月火水木金土'
years, towns, areas = json.load(open(R / 'source' / 'collection.json', encoding='utf-8')), [], []
def day(s, where):
    try: return datetime.date.fromisoformat(s)
    except ValueError: errors.append(f'{where}: 日付の形が違います「{s}」')
for y in years:
    a, b = day(y['from'], y['name']), day(y['to'], y['name'])
    for s in y['closed']:
        x = day(s, y['name'])
        if a and b and x and not a <= x <= b: errors.append(f"{y['name']}: 年度の外の休み「{s}」")
    for d in y['districts']:
        at = f"{y['name']} {'・'.join(d['areas'])}"
        for w, cs in d['week'].items():
            if w not in DOW: errors.append(f'{at}: 曜日が不明「{w}」')
            for c in cs:
                if c not in cat: errors.append(f'{at}: 分別区分が不明「{c}」')
        d['week'] = {DOW.find(w): [cat.get(c) for c in cs] for w, cs in d['week'].items()}
        p = d['paper']
        for m, s in p['moved'].items():
            if day(s, at) and s[:7] != m: errors.append(f'{at}: 古紙の変更日が別の月「{m} → {s}」')
        p['day'] = DOW.find(p['day'])
for r in rows('towns.csv'):
    base, tail = re.match(r'([^（]+)(.*)', r['名前']).groups()
    if not r['ひらがな'].strip() or not r['英字'].strip(): errors.append(f"towns.csv {r['名前']}: ひらがなか英字が空欄")
    x = {'jp': r['名前'], 'ja': f"[{base}|{r['ひらがな']}]{tail}", 'kana': r['ひらがな'], 'en': r['英字']}
    if r['地区'] == '（地区名）': areas.append(x); continue
    if any(t['jp'] == x['jp'] for t in towns): errors.append(f"towns.csv: 同じ名前が2つ「{x['jp']}」")
    towns.append({**x, 'a': r['地区'], 'g': re.sub('[AB]$', '', r['地区'])})
for t in towns:
    if t['g'] not in [a['jp'] for a in areas]: errors.append(f"towns.csv {t['jp']}: 地区名の行がない「{t['g']}」")
    for y in years:
        if sum(t['a'] in d['areas'] for d in y['districts']) != 1: errors.append(f"{y['name']}: 「{t['a']}」の曜日が1つに決まらない")
if errors:
    print('\n'.join(errors)); sys.exit(f'{len(errors)}件の問題があるため、data は更新していません。')
(R / 'data').mkdir(exist_ok=True)
one = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
(R / 'data/items.json').write_text('[\n' + ',\n'.join(map(one, items)) + '\n]\n', encoding='utf-8')
(R / 'data/remarks.json').write_text('[\n' + ',\n'.join(map(one, remarks)) + '\n]\n', encoding='utf-8')
(R / 'data/ui.json').write_text(json.dumps(ui, ensure_ascii=False, indent=1), encoding='utf-8')
(R / 'data/days.json').write_text(json.dumps({'years': years, 'areas': areas, 'towns': towns}, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(f"品目 {len(items)}件（確認中 {sum('p' in i for i in items)}件）、備考 {len(remarks)}種類")
print(f"町内 {len(towns)}件、収集日は {max(y['to'] for y in years)} まで")
