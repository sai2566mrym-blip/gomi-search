/**
 * ごみ検索ページの受け口です。
 *  1. 住民からの「掲載リクエスト」を「リクエスト」シートに記録し、メールで知らせる
 *  2. 「追加・修正」シートで「掲載する」にした品目をページに渡す
 * スプレッドシートの 拡張機能 → Apps Script に貼り付けて使います。手順は README.md にあります。
 */
const NOTIFY = true;      // 新着を、このスクリプトをデプロイしたアカウント自身にメールで知らせる
// 人による訳の確認を、掲載の条件にするか。'なし' / '有害・危険物だけ' / 'すべて'
const CHECK = '有害・危険物だけ';
const DAILY_LIMIT = 200;  // いたずら対策。1日に受け付ける件数の上限
const REQ = 'リクエスト', ADD = '追加・修正', OLD = '追加品目';
const LANGS = { ja: '日本語', en: '英語', vi: 'ベトナム語', fil: 'フィリピノ語', id: 'インドネシア語' };
const TO = ['en', 'vi', 'fil', 'id'];           // 訳す言語（列の並び順）
const G = { fil: 'tl' };                        // Google翻訳での言語コード
const CATS = ['燃やすごみ', '埋立ごみ', '埋立ごみ（直接搬入）', '可燃粗大ごみ', '不燃粗大ごみ（処理券）', '不燃粗大ごみ（直接搬入）', 'プラスチック製容器包装', '飲食用缶・ビン、化粧品ビン', 'ペットボトル', '古紙（新聞紙）', '古紙（雑誌・チラシ類）', '古紙（ダンボール）', '有害・危険物', '市で処理できないごみ'];
const HIDE = '（アプリに出さない）';              // 掲載中の品目を取り下げるときに選ぶ
const REQ_HEAD = ['受付日時', '品名', '日本語訳（自動）', '言語', '素材', '件数', '対応状況'];
const REQ_STATE = ['未対応', '作業中', '掲載済み', '掲載しない'];
// 「追加・修正」の列（1から数える）
const C = { id: 1, state: 2, on: 3, name: 4, kana: 5, cat: 6, note: 7, nameTo: 8, noteTo: 12, ok: 16, who: 20, base: 21 };
const WIDTH = 21;
const ADD_HEAD = ['番号', '状態（自動）', '掲載する', '品目名', 'よみがな', '分別区分', '備考（やさしい日本語）']
  .concat(TO.map(l => '品目名：' + LANGS[l]), TO.map(l => '備考：' + LANGS[l]), TO.map(l => '確認済み：' + LANGS[l]), ['確認した人・日付', '元の内容（自動）']);

// ---------- メニュー ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('ごみ検索')
    .addItem('① リクエストを「追加・修正」に移す', 'moveRequest')
    .addItem('② 選んだ行を4言語に訳す', 'draft')
    .addItem('③ 掲載中の品目を直す', 'editItem')
    .addSeparator()
    .addItem('初期設定（最初の1回だけ）', 'setup')
    .addToUi();
}
const say = s => SpreadsheetApp.getActive().toast(s, 'ごみ検索', 8);

function setup() {
  reqSheet(); addSheet();
  askPage();
  say('「リクエスト」と「追加・修正」のシートを用意しました。');
}

/** 「リクエスト」で選んでいる行を「追加・修正」に写す */
function moveRequest() {
  const s = SpreadsheetApp.getActiveSheet(), r = s.getActiveRange().getRow();
  if (s.getName() !== REQ || r < 2) return say('「リクエスト」シートで、移す行を選んでください。');
  const v = s.getRange(r, 1, 1, REQ_HEAD.length).getValues()[0];
  if (!v[1]) return say('品名のある行を選んでください。');
  if (v[6] !== '未対応') return say('この行は「' + v[6] + '」です。未対応の行を選んでください。');
  const a = addSheet(), n = nextRow(a);
  a.getRange(n, C.name).setValue(v[2]);
  s.getRange(r, 7).setValue('作業中');
  refresh(a, n);
  say('「追加・修正」の' + n + '行目に写しました。品目名は自動翻訳なので、直してから使ってください。');
}

/** 「追加・修正」で選んでいる行の、空いている訳をGoogle翻訳で埋める */
function draft() {
  const s = SpreadsheetApp.getActiveSheet();
  if (s.getName() !== ADD) return say('「追加・修正」シートで、行を選んでください。');
  const range = s.getActiveRange(), first = Math.max(2, range.getRow()), last = Math.min(range.getLastRow(), s.getLastRow());
  let cells = 0, failed = 0;
  for (let r = first; r <= last; r++) {
    const v = s.getRange(r, 1, 1, WIDTH).getValues()[0];
    if (!v[C.name - 1]) continue;
    TO.forEach((l, k) => [[C.name, C.nameTo], [C.note, C.noteTo]].forEach(([from, to]) => {
      if (!v[from - 1] || v[to + k - 1]) return;   // 入力済みの訳は上書きしない
      try {
        // 1行が1つの注意になるので、行ごとに訳す
        s.getRange(r, to + k).setValue(String(v[from - 1]).split('\n').map(x => x.trim() ? LanguageApp.translate(x, 'ja', G[l] || l) : '').join('\n'));
        s.getRange(r, C.ok + k).setValue(false);
        cells++;
      } catch (err) { console.error(err); failed++; }
    }));
    refresh(s, r);
  }
  say(cells ? cells + 'か所に訳を入れました。' + '「状態」が「掲載できます」なら載せられます。「〜の確認」と出たら、母語話者の確認が必要です。' + (failed ? '失敗：' + failed + 'か所' : '') : failed ? '翻訳できませんでした。時間をおいて試してください。' : '空いている訳はありません。作り直すときは、訳を消してから押してください。');
}

/** 掲載中の品目（もとの728品目）を「追加・修正」に呼び出す */
function editItem() {
  const ui = SpreadsheetApp.getUi(), page = PropertiesService.getScriptProperties().getProperty('page') || askPage();
  if (!page) return;
  const a = ui.prompt('掲載中の品目を直す', '品目名の一部か、番号を入れてください。', ui.ButtonSet.OK_CANCEL);
  const q = a.getResponseText().trim();
  if (a.getSelectedButton() !== ui.Button.OK || !q) return;
  let items, remarks, conf;
  try {
    [items, remarks, conf] = ['items', 'remarks', 'ui'].map(f => JSON.parse(UrlFetchApp.fetch(page + 'data/' + f + '.json').getContentText('UTF-8')));
  } catch (err) {
    console.error(err);
    PropertiesService.getScriptProperties().deleteProperty('page');
    return ui.alert('ページの品目を読み込めませんでした。もう一度「③」を押して、ページのURLを入れ直してください。');
  }
  const s = addSheet(), key = norm(q);
  // シートで追加・修正した行も探す（そちらが新しい内容）
  const rows = s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, WIDTH).getValues() : [];
  const here = rows.map((v, i) => ({ n: Number(v[0]), jp: String(v[C.name - 1]), row: i + 2 })).filter(x => x.n && x.jp);
  const all = here.concat(items.filter(i => !here.some(h => h.n === i.n)));
  let found = all.filter(i => String(i.n) === q);
  if (!found.length) found = all.filter(i => norm(i.jp) === key);
  if (!found.length) found = all.filter(i => norm(i.jp).includes(key));
  if (!found.length) return ui.alert('「' + q + '」は見つかりませんでした。');
  if (found.length > 1) return ui.alert(found.length + '件あります。もう一度「③」を押して、番号で選んでください。\n\n' + found.slice(0, 30).map(i => i.n + '　' + i.jp).join('\n') + (found.length > 30 ? '\n…ほか' + (found.length - 30) + '件' : ''));
  const i = found[0];
  let r = i.row;
  if (!r) {
    r = nextRow(s);
    const note = l => i.r.map(x => plain(remarks[x][l])).join('\n');
    const base = { n: i.n, jp: i.jp, note: note('ja') }, v = Array(WIDTH).fill('');
    TO.forEach((l, k) => {
      v[C.nameTo + k - 1] = base[l] = i[l];
      v[C.noteTo + k - 1] = base['note_' + l] = note(l);
      v[C.ok + k - 1] = false;
    });
    v[C.id - 1] = i.n; v[C.on - 1] = false; v[C.name - 1] = i.jp; v[C.note - 1] = base.note;
    v[C.kana - 1] = /[一-龥々]/.test(i.jp) ? i.ja.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1') : '';
    v[C.cat - 1] = conf.cats.filter(c => c.id === i.c)[0].src[0];
    v[C.base - 1] = JSON.stringify(base);
    s.getRange(r, 1, 1, WIDTH).setValues([v]);
    refresh(s, r);
  }
  s.activate(); s.getRange(r, C.name).activate();
  say(i.row ? 'この品目は' + r + '行目にあります。ここを直してください。' : r + '行目に呼び出しました。直してから「掲載する」にチェックしてください。');
}
const plain = x => x.replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1');
const norm = x => String(x).normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\sー]/g, '');
function askPage() {
  const ui = SpreadsheetApp.getUi();
  const a = ui.prompt('ページのURL', 'ごみ検索ページ（GitHub Pages）のURLを入れてください。まだなければ、空のままOKを押してください。', ui.ButtonSet.OK_CANCEL);
  const u = a.getResponseText().trim().replace(/[?#].*$/, '').replace(/index\.html$/, '');
  if (a.getSelectedButton() !== ui.Button.OK || !/^https:\/\//.test(u)) return '';
  const page = u.replace(/\/?$/, '/');
  PropertiesService.getScriptProperties().setProperty('page', page);
  return page;
}

/** 日本語を直したら古い訳を消し、訳を直したら確認済みを外す */
function onEdit(e) {
  const s = e.range.getSheet();
  if (s.getName() !== ADD) return;
  const c1 = e.range.getColumn(), c2 = e.range.getLastColumn(), touch = (a, b) => c1 <= b && c2 >= a;
  for (let r = Math.max(2, e.range.getRow()); r <= e.range.getLastRow(); r++) {
    [[C.name, C.nameTo], [C.note, C.noteTo]].forEach(([from, to]) => {
      // 訳もいっしょに貼り付けたときは消さない
      if (touch(from, from) && !touch(to, to + TO.length - 1)) s.getRange(r, to, 1, TO.length).setValues([TO.map(() => '')]);
    });
    TO.forEach((l, k) => {
      if (touch(C.name, C.name) || touch(C.note, C.note) || touch(C.nameTo + k, C.nameTo + k) || touch(C.noteTo + k, C.noteTo + k)) s.getRange(r, C.ok + k).setValue(false);
    });
    refresh(s, r);
  }
}

// ---------- 掲載できるかの判定 ----------
function problems(v) {
  const p = [], t = c => String(v[c - 1]).trim(), o = baseOf(v);
  if (t(C.cat) === HIDE && o) return p;
  if (!t(C.name)) p.push('品目名');
  if (/[一-龥々]/.test(t(C.name)) && !t(C.kana)) p.push('よみがな');
  if (CATS.indexOf(t(C.cat)) < 0) p.push('分別区分');
  TO.forEach((l, k) => {
    const name = t(C.nameTo + k), note = t(C.noteTo + k);
    if (!name || (t(C.note) && !note)) return p.push(LANGS[l] + 'の訳');
    // もとの728品目で、日本語も訳も変えていない部分は、確認しなおさなくてよい
    const nameSame = o && t(C.name) === o.jp && name === o[l];
    const noteSame = !t(C.note) || (o && t(C.note) === o.note && note === o['note_' + l]);
    const need = CHECK === 'すべて' || (CHECK === '有害・危険物だけ' && (t(C.cat) === '有害・危険物' || /有害・危険物|電池|バッテリー|ガス|水銀/.test(t(C.note))));
    if (need && !(nameSame && noteSame) && v[C.ok + k - 1] !== true) p.push(LANGS[l] + 'の確認');
  });
  return p;
}
/** もとの728品目から呼び出した行なら、呼び出したときの内容 */
function baseOf(v) {
  try { const o = JSON.parse(v[C.base - 1]); return o.n === Number(v[C.id - 1]) ? o : null; } catch (err) { return null; }
}
/** 番号を付け、状態を書き直す。そろっていなければ「掲載する」を外す */
function refresh(s, r) {
  const v = s.getRange(r, 1, 1, WIDTH).getValues()[0];
  if (!String(v[C.name - 1]).trim()) {
    s.getRange(r, C.state).setValue('');
    if (v[C.on - 1] === true) s.getRange(r, C.on).setValue(false);
    return;
  }
  if (!v[C.id - 1]) {
    // 番号は使い回さない（リンク先が別の品目に変わるのを防ぐ）
    const ids = s.getRange(2, C.id, Math.max(1, s.getLastRow() - 1), 1).getValues().map(x => Number(x[0]) || 0);
    s.getRange(r, C.id).setValue(Math.max(1000, ...ids) + 1);
  }
  const p = problems(v);
  if (p.length && v[C.on - 1] === true) s.getRange(r, C.on).setValue(false);
  s.getRange(r, C.state).setValue(p.length ? 'あと：' + p.join('、') : v[C.on - 1] === true ? '掲載中' : '掲載できます');
}

// ---------- ページとのやりとり ----------
/** 掲載中の品目を返す */
function doGet() {
  const cache = CacheService.getScriptCache(), hit = cache.get('items');
  if (hit) return json(hit);
  const s = SpreadsheetApp.getActive().getSheetByName(ADD), last = s ? s.getLastRow() : 0;
  const rows = last > 1 ? s.getRange(2, 1, last - 1, WIDTH).getValues() : [];
  const items = rows.filter(v => v[C.on - 1] === true && (Number(v[C.id - 1]) > 1000 || baseOf(v)) && !problems(v).length).map(v => {
    if (v[C.cat - 1] === HIDE) return { n: Number(v[C.id - 1]), hide: true };
    const t = c => String(v[c - 1]).trim(), o = { n: Number(v[C.id - 1]), jp: t(C.name), kana: t(C.kana), cat: t(C.cat) };
    TO.forEach((l, k) => { o[l] = t(C.nameTo + k); });
    if (t(C.note)) { o.note = { ja: t(C.note) }; TO.forEach((l, k) => { o.note[l] = t(C.noteTo + k); }); }
    return o;
  });
  const out = JSON.stringify({ ok: true, items });
  try { cache.put('items', out, 300); } catch (err) { console.error(err); }  // 5分間は同じ内容を返す
  return json(out);
}

/** リクエストを受け取る */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const d = JSON.parse(e.postData.contents);
    const name = String(d.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const lang = Object.prototype.hasOwnProperty.call(LANGS, d.lang) ? d.lang : 'ja';
    const material = String(d.material || '').slice(0, 20);
    if (!name) return reply(false);

    const props = PropertiesService.getScriptProperties();
    const today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
    const [day, n] = (props.getProperty('count') || '').split('|');
    const used = day === today ? Number(n) : 0;
    if (used >= DAILY_LIMIT) return reply(false);
    props.setProperty('count', today + '|' + (used + 1));

    const sheet = reqSheet(), last = sheet.getLastRow();
    const rows = last > 1 ? sheet.getRange(2, 1, last - 1, REQ_HEAD.length).getValues() : [];
    const same = rows.findIndex(r => String(r[1]).toLowerCase() === name.toLowerCase() && r[3] === LANGS[lang] && (r[6] === '未対応' || r[6] === '作業中'));
    if (same >= 0) {
      sheet.getRange(same + 2, 6).setValue(Number(rows[same][5]) + 1);
      return reply(true);
    }
    let ja = name;
    if (lang !== 'ja') {
      try { ja = LanguageApp.translate(name, G[lang] || lang, 'ja'); } catch (err) { ja = '（翻訳できませんでした）'; }
    }
    const time = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm');
    const row = sheet.getRange(last + 1, 1, 1, REQ_HEAD.length);
    // 文字列として書き込む（「=」で始まる入力を数式として実行させない）
    row.setNumberFormats([['@', '@', '@', '@', '@', '0', '@']]);
    row.setValues([[time, name, ja, LANGS[lang], material, 1, '未対応']]);
    if (NOTIFY) {
      try {
        MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'ごみ検索：掲載リクエスト', `品名：${name}\n日本語訳（自動）：${ja}\n言語：${LANGS[lang]}\n素材：${material || '不明'}\n\n${SpreadsheetApp.getActive().getUrl()}`);
      } catch (err) { console.error(err); } // 記録は済んでいるので受付は成功とする
    }
    return reply(true);
  } catch (err) {
    console.error(err);
    return reply(false);
  } finally {
    lock.releaseLock();
  }
}
const json = s => ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON);
const reply = ok => json(JSON.stringify({ ok }));

// ---------- シートの準備 ----------
function reqSheet() {
  const book = SpreadsheetApp.getActive();
  let s = book.getSheetByName(REQ);
  if (s) return s;
  s = book.insertSheet(REQ);
  s.getRange(1, 1, 1, REQ_HEAD.length).setValues([REQ_HEAD]).setFontWeight('bold').setBackground('#ffdb1f');
  s.setFrozenRows(1);
  s.getRange(2, 7, s.getMaxRows() - 1, 1).setDataValidation(list(REQ_STATE));
  return s;
}
function addSheet() {
  const book = SpreadsheetApp.getActive();
  let s = book.getSheetByName(ADD);
  if (s) return s;
  s = book.getSheetByName(OLD);                 // 前の版で作ったシートは引き継ぐ
  if (s) s.setName(ADD); else s = book.insertSheet(ADD);
  const n = s.getMaxRows() - 1;
  if (s.getMaxColumns() < WIDTH) s.insertColumnsAfter(s.getMaxColumns(), WIDTH - s.getMaxColumns());
  s.getRange(1, 1, 1, WIDTH).setValues([ADD_HEAD]).setFontWeight('bold').setBackground('#ffdb1f').setWrap(true);
  s.setFrozenRows(1); s.setFrozenColumns(C.name);
  s.getRange(2, C.name, n, C.ok - C.name).setNumberFormat('@').setWrap(true);
  s.getRange(2, C.base, n, 1).setNumberFormat('@');
  s.getRange(2, C.cat, n, 1).setDataValidation(list(CATS.concat(HIDE)));
  // チェックボックスは入力規則で付ける（空の行に値を入れないため）
  const box = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  s.getRange(2, C.on, n, 1).setDataValidation(box);
  s.getRange(2, C.ok, n, TO.length).setDataValidation(box);
  s.setColumnWidth(C.state, 220); s.setColumnWidth(C.name, 180); s.setColumnWidth(C.cat, 190); s.setColumnWidth(C.note, 260);
  s.hideColumns(C.base);
  return s;
}
const list = a => SpreadsheetApp.newDataValidation().requireValueInList(a, true).setAllowInvalid(false).build();
/** 品目名が空いている最初の行 */
function nextRow(s) {
  const v = s.getRange(2, C.name, Math.max(1, s.getLastRow()), 1).getValues();
  const i = v.findIndex(x => !String(x[0]).trim());
  return i < 0 ? v.length + 2 : i + 2;
}
