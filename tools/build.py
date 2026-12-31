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
    if any('許可業者' in k for k in keys): links.append('vendors')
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
if errors:
    print('\n'.join(errors)); sys.exit(f'{len(errors)}件の問題があるため、data は更新していません。')
(R / 'data').mkdir(exist_ok=True)
one = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
(R / 'data/items.json').write_text('[\n' + ',\n'.join(map(one, items)) + '\n]\n', encoding='utf-8')
(R / 'data/remarks.json').write_text('[\n' + ',\n'.join(map(one, remarks)) + '\n]\n', encoding='utf-8')
(R / 'data/ui.json').write_text(json.dumps(ui, ensure_ascii=False, indent=1), encoding='utf-8')
print(f"品目 {len(items)}件（確認中 {sum('p' in i for i in items)}件）、備考 {len(remarks)}種類")
