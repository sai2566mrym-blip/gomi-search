// 収集日の計算。日付は 'YYYY-MM-DD' の文字で扱い、いつも日本の時刻で考える。
// もとのデータは source/collection.json（年度ごとの曜日、休み、古紙の変更日）
const Days = {
  // 朝8時を過ぎたら、今日の分はもう出せない
  now(ms = Date.now()) {
    const d = new Date(ms + 9 * 36e5);
    return { day: d.toISOString().slice(0, 10), past: d.getUTCHours() >= 8 };
  },
  add: (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10),
  dow: day => new Date(day).getUTCDay(),
  // 処理券のごみは埋立ごみの日、古紙は3種類とも同じ日
  key: c => ({ T: 'L', S: 'N', D: 'N' })[c] || c,
  rule(years, area, day) {
    const y = years.find(y => y.from <= day && day <= y.to), d = y && y.districts.find(d => d.areas.includes(area));
    return d ? { ...d, closed: y.closed } : null;
  },
  // その日に集めるもの。データのない日は null。usual は休みでなければ集めるもの
  plan(years, area, day) {
    const r = Days.rule(years, area, day);
    if (!r) return null;
    const w = Days.dow(day), moved = r.paper.moved[day.slice(0, 7)];
    const nth = w === r.paper.day && Math.ceil(+day.slice(8) / 7) === r.paper.nth;
    const cats = r.week[w] || [], usual = nth ? [...cats, 'N'] : cats, closed = r.closed.includes(day);
    return { closed, usual, cats: closed ? [] : (moved ? day === moved : nth) ? [...cats, 'N'] : cats };
  },
  // 次に出せる日と、それまでに休みでなくなる日
  next(years, area, c, now) {
    const off = [], k = Days.key(c);
    for (let day = now.past ? Days.add(now.day, 1) : now.day, i = 0; i < 100; i++, day = Days.add(day, 1)) {
      const p = Days.plan(years, area, day);
      if (!p) break;
      if (p.cats.includes(k)) return { day, off };
      if (p.closed && p.usual.includes(k)) off.push(day);
    }
    return { day: null, off };
  },
};
if (typeof module !== 'undefined') module.exports = Days;
