// 小千谷市 ごみの出し方 多言語検索（試作）
// data/*.json は tools/build.py が source/ から作ります。
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// [漢字|かんじ] の表示。ボタンで切り替える。最初の状態は source/ui.json の furigana
const ruby = s => !furi ? esc(plain(s)) : esc(s).replace(/\[([^|\]]+)\|([^\]]+)\]/g, '<ruby>$1<rp>(</rp><rt>$2</rt><rp>)</rp></ruby>');
const plain = s => s.replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1');
const kana = s => s.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1');

let UI, ITEMS, REMARKS, DAYS, CATS = {}, town = null, lang = 'ja', shown = 30, furi = false;
const t = k => ruby(UI.text[k][lang]);
// 文中の（日本語）が途中で折り返さないようにする
const text = s => ruby(s).replace(/\([^()]*[\u3040-\u30ff\u4e00-\u9fff][^()]*\)[.,]?/g, m => m.length < 22 && !m.includes('<') ? `<span class="nw">${m}</span>` : m);
const tp = k => plain(UI.text[k][lang]);
const itemName = i => i[lang];

// ---- 分別ごとの色 [地, 文字] と絵 ----
const COLOR = { B: ['#ffdb1f', '#16181c'], L: ['#0a5fc0', '#fff'], T: ['#8fd0f2', '#16181c'], H: ['#d3212a', '#fff'], P: ['#f98a2b', '#16181c'], C: ['#bcd87f', '#16181c'], E: ['#0b7f49', '#fff'], N: ['#66c6ee', '#16181c'], S: ['#66c6ee', '#16181c'], D: ['#66c6ee', '#16181c'], K: ['#ffdb1f', '#16181c'], F: ['#0a5fc0', '#fff'], G: ['#0a5fc0', '#fff'], X: ['#3b4048', '#fff'] };
const paint = c => `--c:${COLOR[c][0]};--t:${COLOR[c][1]}`;
function picture(c) {
  const svg = b => `<svg viewBox="0 0 120 130" aria-hidden="true" font-family="'M PLUS Rounded 1c','Hiragino Maru Gothic ProN',sans-serif" font-weight="800" text-anchor="middle">${b}</svg>`;
  const S = 'stroke="#16181c" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"';
  // 持ち手つきの指定袋
  const bag = (f, ink, a, b) => svg(`<path d="M14 8h20v18q0 14 26 14t26-14V8h20l4 112q0 5-5 5H15q-5 0-5-5z" fill="${f}" ${S}/><g fill="${ink}"><text x="60" y="74" font-size="21">${a}</text><text x="60" y="97" font-size="21">${b}</text><text x="60" y="115" font-size="11">小千谷市</text></g>`);
  // 口をしばった透明な袋
  const clear = (word, size, col) => svg(`<path d="M50 28Q38 14 34 8q14 4 26 4t26-4q-4 6-16 20 40 18 38 66-1 30-24 31H36Q13 124 12 94 10 46 50 28z" fill="#f4fafd" ${S}/><path d="M46 29h28" ${S}/><text x="60" y="${86 + size / 6}" font-size="${size}" fill="${col}">${word}</text>`);
  const truck = f => svg(`<path d="M8 44h64v52H8z" fill="${f}" ${S}/><path d="M72 58h22l18 20v18H72z" fill="#fff" ${S}/><path d="M80 66h11l9 11H80z" fill="#bfe3f5" ${S}/><circle cx="32" cy="98" r="12" fill="#16181c"/><circle cx="90" cy="98" r="12" fill="#16181c"/><circle cx="32" cy="98" r="4" fill="#fff"/><circle cx="90" cy="98" r="4" fill="#fff"/><path d="M18 44V28h24v16M42 44V18h20v26" fill="#fff" ${S}/>`);
  return {
    yellow: () => bag('#ffe95c', '#16181c', '燃やす', 'ごみ'),
    blue: () => bag('#2f86e6', '#fff', '埋立', 'ごみ'),
    ticket: () => svg(`<rect x="6" y="30" width="108" height="72" rx="5" fill="#d8f0fc" ${S}/><path d="M6 48h108" ${S}/><g fill="#16181c"><text x="60" y="44" font-size="10">不燃粗大ごみ処理券</text><text x="60" y="84" font-size="27">100円</text></g>`),
    danger: () => clear('キケン', 27, '#d3212a'),
    plastic: () => clear('プラ', 34, '#16181c'),
    cans: () => svg(`<path d="M12 48h40v66q0 6-6 6H18q-6 0-6-6z" fill="#e9edf1" ${S}/><path d="M12 48l5-9h30l5 9M12 62h40M12 104h40" fill="none" ${S}/><path d="M78 8h16v28q16 9 16 26v52q0 6-6 6H68q-6 0-6-6V62q0-17 16-26z" fill="#4f9a63" ${S}/><path d="M62 74h48v26H62z" fill="#fff" ${S}/>`),
    pet: () => svg(`<path d="M50 20h20v12q18 10 18 28v56q0 8-8 8H40q-8 0-8-8V60q0-18 18-28z" fill="#e6f7ff" ${S}/><path d="M47 8h26v12H47z" fill="#fff" ${S}/><path d="M32 66h56v26H32z" fill="#fff" ${S}/><text x="60" y="85" font-size="18" fill="#16181c">PET</text>`),
    paper: () => svg(`<path d="M10 50l50-18 50 18-50 20z" fill="#fff" ${S}/><path d="M10 50v44l50 22V70zM110 50v44l-50 22V70z" fill="#eceff2" ${S}/><path d="M10 64l50 21 50-21M10 79l50 22 50-22" fill="none" stroke="#9aa1ab" stroke-width="2.5"/><path d="M35 41l50 20v45M85 41L35 61v45" fill="none" stroke="#d3212a" stroke-width="4" stroke-linejoin="round"/>`),
    carry: () => truck('#ffe95c'),
    carryblue: () => truck('#2f86e6'),
    no: () => svg(`<path d="M50 34Q38 20 34 14q14 4 26 4t26-4q-4 6-16 20 34 16 32 58-1 27-22 28H40Q19 119 18 92 16 50 50 34z" fill="#eceef1" ${S}/><circle cx="60" cy="74" r="45" fill="none" stroke="#e5383f" stroke-width="10"/><path d="M29 43l62 62" stroke="#e5383f" stroke-width="10"/>`)
  }[CATS[c].bag]();
}

// ---- 検索 ----
const raw = s => s.normalize('NFKC').toLowerCase().normalize('NFC');
const fold = s => s.normalize('NFKC').toLowerCase().replace(/đ/g, 'd')
  .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 96))
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  // 表記ゆれ: プレーヤー=プレイヤー、コンピューター=コンピュータ
  .replace(/ー/g, '').replace(/([えけせてねへめれげぜでべぺぇ])い/g, '$1');
const cut = s => s.split(/[\s,;:/()（）、・「」：.]+/).filter(Boolean);
const split = s => cut(fold(s));
const stem = w => w.length > 4 ? w.replace(/ies$/, 'y').replace(/([sxz]|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1') : w;
function prepare(i) {
  i.words = {};
  for (const l of ['en', 'id', 'vi', 'fil']) i.words[l] = split(i[l]);
  i.words.ja = split(i.jp + ' ' + kana(i.ja));
  i.words.k = i.k ? i.k.split(';').map(fold) : [];
  i.raw = {};
  for (const l of ['en', 'id', 'vi', 'fil', 'jp', 'k']) i.raw[l] = cut(raw(i[l]));
  i.raw.ja = i.raw.jp;
  i.full = fold([i.jp, kana(i.ja), i.en, i.id, i.vi, i.fil, i.k].join(' | '));
}
function score(i, terms, whole) {
  let total = 0;
  for (const w of terms) {
    let best = 0;
    for (const [l, ws] of Object.entries(i.words)) {
      const own = l === lang || l === 'k' ? 3 : 0;
      ws.forEach((x, n) => {
        let s = 0;
        if (x === w || stem(x) === stem(w)) s = 20; else if (x.startsWith(w)) s = 12;
        else if (/[^\x00-\x7f]/.test(w) && x.includes(w)) s = 8;
        else if (w.length > 3 && x.includes(w)) s = 4;
        if (s) best = Math.max(best, s + own + (n === 0 ? 3 : 0));
      });
    }
    if (!best) return i.full.includes(whole) && whole.length > 2 ? 5 : 0;
    total += best;
  }
  const own = fold(plain(i[lang]));
  if (own === whole) total += 30; else if (own.startsWith(whole) && !/^[a-z]/.test(own.slice(whole.length))) total += 8;
  return total - own.length / 40;
}
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 9;
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
    p = c;
  }
  return p[b.length];
}
function search(q) {
  const terms = split(q), whole = fold(q.trim());
  if (!terms.length) return { list: [], near: false };
  const rank = f => ITEMS.map(i => [f(i), i]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || a[1].n - b[1].n).map(x => x[1]);
  let list = rank(i => score(i, terms, whole));
  // 短い英字（pin、pan、ô など）は、ほかの言語の無関係な語にも当たるので、
  // 選んでいる言語の品名と別名だけを見る。語の途中からの英字（DVDプレイヤーなど）も含める。
  const w = raw(q.trim());
  if (w.length <= 4 && terms.length === 1 && /^[\p{Script=Latin}\p{M}]+$/u.test(w)) {
    const own = i => [...i.raw[lang], ...i.raw.k];
    const hit = list.filter(i => own(i).some(x => x.startsWith(w) || stem(x) === w));
    if (hit.length) list = hit;
  }
  if (list.length) return { list, near: false };
  // 見つからないときは、つづりの近いもの
  list = rank(i => {
    let sum = 0;
    for (const w of terms) {
      const max = w.length > 6 ? 2 : w.length > 3 ? 1 : 0;
      const d = Math.min(...Object.values(i.words).flat().map(x => distance(w, x, max)));
      if (max && d <= max) sum += 5 - d;
    }
    return sum;
  }).slice(0, 12);
  return { list, near: true };
}

// ---- 画面 ----
const sub = i => lang === 'ja' ? ruby(CATS[i.c].name.ja) : `${esc(i.jp)}<br>${esc(CATS[i.c].name[lang])}`;
const rows = list => `<ul class="rows">${list.slice(0, shown).map(i => `<li><a href="#i-${i.n}">${picture(i.c)}<span><b>${ruby(itemName(i))}${i.p ? `<span class="wait">${tp('pending')}</span>` : ''}</b><small>${sub(i)}</small></span></a></li>`).join('')}</ul>${list.length > shown ? `<button class="more" id="more">${t('more')}</button>` : ''}`;
const shelf = () => `<section><h2>${t('types')}</h2><ul class="shelf">${UI.cats.map(c => `<li><a href="#c-${c.id.toLowerCase()}" style="${paint(c.id)}">${picture(c.id)}<b>${ruby(c.name[lang])}${lang === 'ja' ? '' : `<small lang="ja">${esc(c.jp)}</small>`}</b></a></li>`).join('')}</ul></section>`;
const tel = x => `<a href="tel:${x.tel.replace(/-/g, '')}">${esc(x.tel)}</a>`;
const count = n => t('count').replace('{n}', n);

// ---- 掲載のリクエスト ----
// 送り先は source/ui.json の request.url（gas/request.gs のURL）。空のあいだは送らず、内容だけ表示する。
const req = { name: '', mat: '', state: '' };
const reqLink = () => `<section class="ask"><h2>${t('reqAsk')}</h2><a class="more" href="#request">${t('reqBtn')}</a></section>`;
function viewRequest() {
  const back = `<button class="back" id="back">${t('back')}</button><h1 class="page">${t('reqTitle')}</h1>`;
  const mat = UI.request.materials.find(m => m.jp === req.mat);
  if (req.state === 'done') return `${back}<p class="result">${t('reqDone')}</p>`;
  if (req.state === 'demo') return `${back}<div class="result"><p>${t('reqDemo')}</p><p><b>${esc(req.name)}</b>${mat ? `<br>${ruby(mat.name[lang])}` : ''}</p></div>`;
  const busy = req.state === 'sending';
  return `${back}<p>${t('reqLead')}</p><form id="req">
  <label for="rname">${t('reqName')}</label><input id="rname" maxlength="60" autocomplete="off" value="${esc(req.name)}">
  <fieldset><legend>${t('reqMat')}</legend><div class="mats">${UI.request.materials.map((m, n) => `<label><input type="radio" name="mat" id="mat${n}" value="${esc(m.jp)}"${m.jp === req.mat ? ' checked' : ''}><span>${ruby(m.name[lang])}</span></label>`).join('')}</div></fieldset>
  <p>${t('reqWarn')}</p>
  ${req.state === 'empty' || req.state === 'fail' ? `<p class="err" role="alert">${t(req.state === 'empty' ? 'reqEmpty' : 'reqFail')}</p>` : ''}
  <button class="send"${busy ? ' disabled' : ''}>${t(busy ? 'reqSending' : 'reqSend')}</button></form>`;
}
async function sendRequest() {
  if (req.state === 'sending') return;
  req.name = req.name.trim();
  if (!req.name) { req.state = 'empty'; render(); $('rname').focus(); return; }
  if (!UI.request.url) { req.state = 'demo'; render(true); return; }
  req.state = 'sending'; render();
  try {
    // text/plain にすると、GASへ事前確認（プリフライト）なしで送れる
    const r = await fetch(UI.request.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ name: req.name, material: req.mat, lang }) });
    req.state = (await r.json()).ok ? 'done' : 'fail';
  } catch { req.state = 'fail'; }
  render(true);
}

// ---- 集める日 ----
// 計算は days.js。選んだ町内は、このスマートフォンの中だけに残す
const DOW_JA = ['日|にち', '月|げつ', '火|か', '水|すい', '木|もく', '金|きん', '土|ど'];
const DAY_JA = ',ついたち,ふつか,みっか,よっか,いつか,むいか,なのか,ようか,ここのか,とおか,,,,じゅうよっか,,,,,,はつか,,,,にじゅうよっか'.split(',');
const NTH_EN = ['', '1st', '2nd', '3rd', '4th', '5th'];
const BINS = ['B', 'L', 'H', 'P', 'C', 'E', 'N'];  // 集める場所に出すごみ。T は L と、S・D は N と同じ日
const intl = (day, o) => new Intl.DateTimeFormat({ en: 'en-US' }[lang] || lang, { timeZone: 'UTC', ...o }).format(new Date(day));
const dowName = (w, short) => lang === 'ja' ? (short ? DOW_JA[w][0] : `[${DOW_JA[w][0]}曜日|${DOW_JA[w].slice(2)}ようび]`) : intl(Days.add('2023-01-01', w), { weekday: short ? 'short' : 'long' });
function dateName(day) {
  const m = +day.slice(5, 7), d = +day.slice(8);
  return lang === 'ja' ? `${m}[月|がつ]${DAY_JA[d] ? `[${d}日|${DAY_JA[d]}]` : `${d}[日|にち]`}（${dowName(Days.dow(day))}）` : intl(day, { weekday: 'long', month: 'long', day: 'numeric' });
}
// 今日・明日は言葉も付ける
function dayLabel(day, now) {
  const near = day === now.day ? 'today' : day === Days.add(now.day, 1) ? 'tomorrow' : '';
  return (near ? `<span class="near">${t(near)}</span> ` : '') + ruby(dateName(day));
}
const areaOf = x => DAYS.areas.find(a => a.jp === x.g);
const townName = x => lang === 'ja' ? ruby(x.ja) : `<span lang="ja">${esc(x.jp)}</span> ${esc(x.en)}`;
const ruleNow = () => town && Days.rule(DAYS.years, town.a, Days.now().day);
// 「火・木・土」や「毎月第2水曜日」
function daysOf(c, r) {
  const k = Days.key(c);
  if (k === 'N') return { text: UI.text.nth[lang].replace('{n}', lang === 'en' ? NTH_EN[r.paper.nth] : r.paper.nth).replace('{d}', dowName(r.paper.day)), jp: `第${r.paper.nth}${DOW_JA[r.paper.day][0]}曜日` };
  const ws = Object.keys(r.week).map(Number).filter(w => r.week[w].includes(k)).sort();
  return { text: ws.map(w => dowName(w)).join(lang === 'ja' ? '、' : ', '), jp: ws.map(w => DOW_JA[w][0]).join('・') + (ws.length === 1 ? '曜日' : '') };
}
const cityDays = () => `<p class="shops"><a href="${esc(UI.contacts.calendar)}">${t('daysLink')}</a></p>`;
const pickBox = () => `<section class="when"><h2>${t('whenTitle')}</h2><p>${t('pickWhy')}</p><a class="go" href="#town">${t('pick')}</a></section>`;
const myTown = () => `<p class="my"><span>${townName(town)}</span> <a href="#town">${t('change')}</a></p>`;
// 品目と分別のページに出す「出す日」
function whenBox(c) {
  if (!BINS.includes(Days.key(c))) return '';
  if (!town) return pickBox();
  const r = ruleNow(), now = Days.now();
  if (!r) return `<section class="when"><h2>${t('whenTitle')}</h2><p>${t('days')}</p>${cityDays()}</section>`;
  const d = daysOf(c, r), { day, off } = Days.next(DAYS.years, town.a, c, now);
  return `<section class="when"><h2>${t('whenTitle')}</h2>${myTown()}
  <p class="dow">${ruby(d.text)}${lang === 'ja' ? '' : ` <span lang="ja">（${esc(d.jp)}）</span>`}</p>
  ${day ? `<div class="next"><small>${t('whenNext')}</small><b>${dayLabel(day, now)}</b><small>${t('by8')}</small></div>` : cityDays()}
  ${off.slice(0, 3).map(x => `<p class="off">${ruby(UI.text.skip[lang].replace('{d}', dateName(x)))}</p>`).join('')}</section>`;
}
const catList = p => p.cats.length ? `<ul class="bins">${p.cats.map(c => `<li><a href="#c-${c.toLowerCase()}">${picture(c)}<span>${ruby(binName(c))}</span></a></li>`).join('')}</ul>` : `<p class="nocol">${t('noCol')}</p>`;
// 古紙は3種類を1つにまとめて出す
const binName = c => c === 'N' ? CATS.N.name[lang].replace(/\s*[（(].*$/, '') : CATS[c].name[lang];
const week = now => [...Array(7).keys()].map(n => Days.add(now.day, n)).map(day => ({ day, p: Days.plan(DAYS.years, town.a, day) })).filter(x => x.p);
function homeDays() {
  if (!town) return pickBox();
  const now = Days.now(), list = week(now);
  if (!list.length) return `<section class="when"><h2>${t('whenTitle')}</h2>${myTown()}<p>${t('days')}</p>${cityDays()}</section>`;
  const card = ({ day, p }, n) => `<div class="day${n ? '' : ' now'}"><h3>${t(n ? 'tomorrow' : 'today')} <small>${ruby(dateName(day))}</small></h3>${catList(p)}${!n && now.past && p.cats.length ? `<p class="late">${t('past8')}</p>` : ''}</div>`;
  return `<section><h2>${t('whenTitle')}</h2>${myTown()}<div class="two">${list.slice(0, 2).map(card).join('')}</div>
  <a class="strip" href="#days" aria-label="${esc(tp('weekLink'))}">${list.map(({ day, p }) => `<span class="${Days.dow(day) === 0 || p.closed ? 'red' : ''}"><b>${esc(dowName(Days.dow(day), true))}</b><i>${+day.slice(8)}</i>${p.cats.map(picture).join('') || '<em>–</em>'}</span>`).join('')}</a>
  <p class="shops"><a href="#days">${t('weekLink')}</a></p></section>`;
}
function viewDays() {
  const back = `<button class="back" id="back">${t('back')}</button><h1 class="page">${t('whenTitle')}</h1>`, r = ruleNow(), now = Days.now();
  if (!r) return `${back}${town ? `${myTown()}<p>${t('days')}</p>${cityDays()}` : pickBox()}`;
  const off = r.closed.filter(d => d >= now.day);
  return `${back}${myTown()}<p>${t('by8')}</p>
  <section><h2>${t('week')}</h2>${week(now).map(({ day, p }) => `<div class="line"><h3>${dayLabel(day, now)}</h3>${catList(p)}${day === now.day && now.past && p.cats.length ? `<p class="late">${t('past8')}</p>` : ''}</div>`).join('')}</section>
  <section><h2>${t('byType')}</h2><ul class="rows">${BINS.map(c => { const d = daysOf(c, r); return `<li><a href="#c-${c.toLowerCase()}">${picture(c)}<span><b>${ruby(binName(c))}</b><small>${ruby(d.text)}${lang === 'ja' ? '' : ` <span lang="ja">（${esc(d.jp)}）</span>`}</small></span></a></li>`; }).join('')}</ul></section>
  ${off.length ? `<section><h2>${t('offDays')}</h2><ul class="offs">${off.map(d => `<li>${ruby(dateName(d))}</li>`).join('')}</ul></section>` : ''}
  <section>${cityDays()}</section>`;
}
function viewTown() {
  const btn = x => `<li><button type="button" data-town="${esc(x.jp)}" data-find="${esc(fold([x.jp, x.kana, x.en, x.g, areaOf(x).kana, areaOf(x).en].join(' ')))}"${town === x ? ' aria-pressed="true"' : ''}><b lang="ja">${esc(x.jp)}</b><small>${esc(lang === 'ja' ? x.kana : x.en)}</small></button></li>`;
  return `<button class="back" id="back">${t('back')}</button><h1 class="page">${t('pick')}</h1><p>${t('pickLead')}</p>
  <div id="towns"><label for="tfind">${t('pickFind')}</label><input id="tfind" type="search" autocomplete="off" autocapitalize="off" spellcheck="false">
  <p id="tnone" hidden>${t('pickNone')}</p>
  ${DAYS.areas.map(a => `<section><h2><span lang="ja">${esc(a.jp)}</span> <small>${esc(lang === 'ja' ? a.kana : a.en)}</small></h2><ul class="towns">${DAYS.towns.filter(x => x.g === a.jp).map(btn).join('')}</ul></section>`).join('')}</div>
  <p class="shops">${t('pickSave')}</p>`;
}
function findTown(q) {
  const w = fold(q).replace(/[\s-]/g, '');
  let any = false;
  document.querySelectorAll('#towns section').forEach(s => {
    let hit = false;
    s.querySelectorAll('li').forEach(li => { const ok = li.firstChild.dataset.find.replace(/[\s-]/g, '').includes(w); li.hidden = !ok; hit = hit || ok; });
    s.hidden = !hit; any = any || hit;
  });
  $('tnone').hidden = any;
}

function viewHome() {
  const q = $('q').value;
  if (!q.trim()) return `${homeDays()}<section><h2>${t('popular')}</h2><ul class="quick">${UI.popular.map(n => ITEMS.find(i => i.n === n)).filter(Boolean).map(i => `<li><a href="#i-${i.n}"><span>${ruby(itemName(i).replace(/\s*[（(].*$/, ''))}</span></a></li>`).join('')}</ul></section>${shelf()}`;
  const { list, near } = search(q);
  if (!list.length) return `<p class="msg">${t('none')}</p>${reqLink()}${shelf()}`;
  return `<section><h2>${near ? t('near') : count(list.length)}</h2>${rows(list)}</section>${reqLink()}`;
}
function viewCat(id) {
  const c = CATS[id], list = ITEMS.filter(i => i.c === id);
  return `<button class="back" id="back">${t('back')}</button><div class="answer" style="${paint(id)}"><div><h1>${ruby(c.name[lang])}</h1><p class="jp" lang="ja">${lang === 'ja' ? '' : esc(c.jp)}</p></div>${picture(id)}</div>
  ${whenBox(id)}<section>${steps(c)}</section>${contacts(c.fac ? [c.fac] : [])}<section><h2>${count(list.length)}</h2>${rows(list)}</section>`;
}
const steps = (c, wait) => `<h2>${t('how')}</h2><ol class="steps">${c.how[lang].slice(0, wait && c.id === 'K' ? 2 : 9).map(s => `<li>${text(s)}</li>`).join('')}</ol>${['B', 'L', 'T'].includes(c.id) ? `<p class="shops"><a href="${esc(UI.contacts.shops)}">${t('shops')}</a></p>` : ''}`;
function contacts(links) {
  const K = UI.contacts;
  return links.map(l => {
    const who = x => (lang === 'ja' ? `<b>${ruby(x.name.ja)}</b>` : `<b>${esc(x.name[lang])}</b><span class="co" lang="ja">${esc(x.jp)}</span>`) + tel(x);
    if (l === 'vendors' || l === 'kaden') return `<section><h2>${t('vendors')}</h2><ul class="contact">${(l === 'kaden' ? [...K.vendors, ...K.kaden] : K.vendors).map(v => `<li>${who(v)}</li>`).join('')}</ul></section>`;
    if (l === 'pc') return `<section><h2>${t('pc')}</h2><ul class="contact"><li>${who(K.pc)}<br><a href="${esc(K.pc.url)}">${esc(K.pc.url)}</a></li></ul></section>`;
    return `<section><h2>${t('facility')}</h2><ul class="contact"><li>${who(K[l])}<p>${t('facHours')}</p></li></ul></section>`;
  }).join('');
}
function viewItem(i) {
  let c = CATS[i.c];
  // 羽毛布団のように切ってはいけないものには、「切って袋に入れる」の案内を出さない
  const note = i.r.map(r => plain(REMARKS[r].ja)).join(''), whole = /切らない|切らずに/.test(note) && !/切って/.test(note);
  // パソコンは「市で処理できないごみ」だが、処理場への持ち込みはできる
  if (i.c === 'X' && i.l.includes('pc')) c = { ...c, how: { [lang]: [CATS.K.how[lang][0], c.how[lang][1]] } };
  return `<button class="back" id="back">${t('back')}</button>
  <div class="answer" style="${paint(i.c)}"><div><h1>${ruby(itemName(i))}</h1><p class="cat">${ruby(c.name[lang])}</p>${lang === 'ja' ? '' : `<p class="jp" lang="ja">${esc(c.jp)}</p>`}</div>${picture(i.c)}</div>
  ${i.p ? `<section class="hold"><h2>${t('pending')}</h2><p>${t('pendingText')}</p></section>` : ''}
  ${i.r.length ? `<section><h2>${t('note')}</h2><ul class="notes">${i.r.map(r => `<li${REMARKS[r].hot ? ' class="hot"' : ''}>${text(REMARKS[r][lang])}</li>`).join('')}</ul></section>` : ''}
  ${i.p ? '' : whenBox(i.c)}
  <section>${steps(c, i.p || whole)}</section>
  ${contacts(i.l)}
  ${lang === 'ja' ? '' : `<section><h2>${t('show')}</h2><p class="jpname" lang="ja">${esc(i.jp)}</p></section>`}`;
}
function render(top) {
  const [, kind, id] = location.hash.match(/^#([ic])-(\w+)$/) || [];
  const ask = location.hash === '#request', page = { '#town': viewTown, '#days': viewDays }[location.hash];
  const item = kind === 'i' && ITEMS.find(i => i.n === +id), cat = kind === 'c' && CATS[id.toUpperCase()];
  document.body.classList.toggle('item', !!(item || cat || ask || page));
  document.documentElement.lang = lang;
  $('main').innerHTML = page ? page() : ask ? viewRequest() : item ? viewItem(item) : cat ? viewCat(cat.id) : viewHome();
  $('trial').innerHTML = [t('trial'), t('mt')].filter(Boolean).join('<br>'); $('place').innerHTML = t('place'); $('title').innerHTML = t('title');
  $('qlabel').innerHTML = t('search'); $('q').placeholder = UI.text.ph[lang];
  $('clear').textContent = tp('clear'); $('clear').hidden = !$('q').value;
  document.querySelectorAll('#langs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === lang));
  $('furi').hidden = lang !== 'ja'; $('furi').textContent = UI.text[furi ? 'furiOff' : 'furiOn'].ja;
  $('foot').innerHTML = `<div><h2>${t('ask')}</h2><p>${t('office')}</p>${tel({ tel: UI.contacts.office })}<p>${t('officeHours')}</p><p>${t('officeClosed')}</p></div>`;
  if (top) scrollTo(0, 0);
}
function pickLang() {
  const ok = l => UI.langs[l] ? l : null, get = new URLSearchParams(location.search).get('lang');
  let saved = null; try { saved = localStorage.getItem('gomi-lang'); } catch {}
  const code = l => ({ tl: 'fil', in: 'id' })[l.slice(0, 2)] || (l.startsWith('fil') ? 'fil' : l.slice(0, 2));
  return ok(get === 'tl' ? 'fil' : get) || ok(saved) || (navigator.languages || []).map(code).map(ok).find(Boolean) || 'en';
}

// ---- スプレッドシートの「追加・修正」 ----
// 届くのは確認済みの品目だけ。番号が1000以下なら、もとの728品目の修正。
// 読めないときも、もとの728品目はそのまま使える。
function noteOf(note, rubyOf) {
  if (!note) return [];
  const L = Object.keys(UI.langs), lines = {};
  if (!L.every(l => typeof note[l] === 'string')) return [];
  for (const l of L) lines[l] = note[l].split('\n').map(x => x.trim()).filter(Boolean);
  // 1行が1つの注意。言語で行数が違うときは、まとめて1つにする
  const even = L.every(l => lines[l].length === lines.ja.length), n = even ? lines.ja.length : 1;
  return [...Array(n).keys()].map(k => {
    const o = Object.fromEntries(L.map(l => [l, even ? lines[l][k] : lines[l].join(' ')]));
    o.hot = /電池.{0,6}(外せない|外れない)|水銀|中のガスを/.test(o.ja);
    o.ja = rubyOf.get(o.ja) || o.ja;
    return REMARKS.push(o) - 1;
  });
}
function linksOf(c, note, isNew) {
  const ja = note ? note.ja : '', l = [];
  if (/家電4品目|法律でリサイクル/.test(ja)) l.push('kaden');
  else if (/許可した会社|許可業者/.test(ja) || (isNew && c.id === 'X' && !ja)) l.push('vendors');
  if (/リネットジャパン/.test(ja)) l.push('pc');
  if (c.fac) l.push(c.fac); else if (/処理場/.test(ja)) l.push(c.id === 'B' ? 'tokimizu' : 'ohara');
  if (/クリーンスポット/.test(ja) && !l.includes('ohara')) l.push('ohara');
  return l;
}
async function loadSheet() {
  if (!UI.request.url) return;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
  try {
    const d = await fetch(UI.request.url, { signal: stop.signal }).then(r => r.json());
    const cats = Object.fromEntries(UI.cats.flatMap(c => c.src.map(x => [x, c]))), rubyOf = new Map(REMARKS.map(r => [plain(r.ja), r.ja]));
    let changed = 0;
    for (const x of d.items || []) {
      const at = ITEMS.findIndex(i => i.n === x.n), old = ITEMS[at];
      if (x.hide === true) { if (old) { ITEMS.splice(at, 1); changed++; } continue; }
      const c = cats[x.cat];
      if (!c || !(x.n > 1000 || old) || ['jp', 'en', 'vi', 'fil', 'id'].some(l => typeof x[l] !== 'string' || !x[l])) continue;
      if (ITEMS.some(i => i !== old && fold(i.jp) === fold(x.jp))) continue;  // 同じ品目名が別にある
      const i = { n: x.n, c: c.id, jp: x.jp, en: x.en, vi: x.vi, fil: x.fil, id: x.id, k: old ? old.k : '', r: noteOf(x.note, rubyOf), l: linksOf(c, x.note, !old) };
      i.ja = old && old.jp === x.jp ? old.ja : x.kana && /[一-龥々]/.test(x.jp) && !/[[\]|]/.test(x.jp + x.kana) ? `[${x.jp}|${x.kana}]` : x.jp;
      prepare(i); if (old) ITEMS[at] = i; else ITEMS.push(i); changed++;
    }
    if (changed && !['#request', '#town'].includes(location.hash)) render();
  } catch (e) { console.warn('スプレッドシートの内容を読み込めませんでした', e); } finally { clearTimeout(timer); }
}

const load = f => fetch(`data/${f}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(f); return r.json(); });
Promise.all(['ui', 'items', 'remarks', 'days'].map(load)).then(([u, i, r, d]) => {
  UI = u; ITEMS = i; REMARKS = r; DAYS = d;
  try { const x = localStorage.getItem('gomi-town'); town = DAYS.towns.find(t => t.jp === x) || null; } catch {}
  UI.cats.forEach(c => CATS[c.id] = c); ITEMS.forEach(prepare);
  lang = pickLang(); furi = UI.furigana;
  try { const f = localStorage.getItem('gomi-furigana'); if (f) furi = f === '1'; } catch {}
  $('langs').innerHTML = Object.entries(UI.langs).map(([l, n]) => `<button type="button" data-l="${l}" lang="${l}">${esc(n)}</button>`).join('');
  $('pair').innerHTML = picture('B') + picture('L');
  $('langs').onclick = e => { const l = e.target.dataset.l; if (!l) return; lang = l; try { localStorage.setItem('gomi-lang', l); } catch {} render(); };
  $('furi').onclick = () => { furi = !furi; try { localStorage.setItem('gomi-furigana', furi ? '1' : '0'); } catch {} render(); };
  $('q').oninput = () => { shown = 30; render(); };
  $('form').onsubmit = e => { e.preventDefault(); $('q').blur(); };
  $('clear').onclick = () => { $('q').value = ''; render(); $('q').focus(); };
  let inside = 0;
  $('main').onclick = e => {
    const pick = e.target.closest('[data-town]');
    if (pick) {
      town = DAYS.towns.find(x => x.jp === pick.dataset.town);
      try { localStorage.setItem('gomi-town', town.jp); } catch {}
      inside ? history.back() : location.hash = 'top';
      return;
    }
    if (e.target.closest('#more')) { shown += 60; render(); }
    if (e.target.closest('#back')) inside ? history.back() : location.hash = 'top';
  };
  $('main').oninput = e => { if (e.target.id === 'tfind') findTown(e.target.value); if (e.target.id === 'rname') req.name = e.target.value; if (e.target.name === 'mat') req.mat = e.target.value; };
  $('main').onsubmit = e => { e.preventDefault(); sendRequest(); };
  if (location.hash === '#request') req.name = $('q').value;
  addEventListener('hashchange', () => { inside = 1;
    if (location.hash === '#request') Object.assign(req, { name: $('q').value.trim(), mat: '', state: '' });
    shown = 30; render(true); });
  // 開いたままで日付や8時をまたいだら、表示を直す
  let seen = JSON.stringify(Days.now());
  document.addEventListener('visibilitychange', () => {
    const s = JSON.stringify(Days.now());
    if (document.hidden || s === seen) return;
    seen = s; if (!['#request', '#town'].includes(location.hash)) render();
  });
  render();
  loadSheet();
}).catch(() => { $('main').textContent = 'データを読み込めませんでした。 Could not load the data. Please reload the page.'; });
