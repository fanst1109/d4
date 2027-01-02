/* fetch-sources.js — nơi lấy từng Unique / Mythic, đọc từ bài "Boss Loot Table Cheat Sheet" của maxroll.
 * Chạy: node tools/fetch-sources.js → in khối SOURCES, dán đè vào js/rules/<major.minor>.js (cần Chrome).
 * Không dùng `families` trong data maxroll: bảng đó cũ, lệch bài viết ở hơn nửa số món.
 */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright-core');
const PAGE = 'https://maxroll.gg/d4/resources/boss-loot-table-cheat-sheet';

// tên mọi Unique trong data bản mới nhất: bài viết còn gắn link rune, chìa khoá, đồ trang trí → bỏ
function uniqueNames() {
  const w = {}, read = (f) => new Function('window', fs.readFileSync(f, 'utf8'))(w), root = path.join(__dirname, '..', 'data');
  read(path.join(root, 'versions.js'));
  const v = w.D4VERSIONS.list.find((x) => x.id === w.D4VERSIONS.default);
  v.classes.forEach((c) => read(path.join(root, v.id, c + '.js')));
  return new Set(v.classes.flatMap((c) => Object.values(w.D4DATA[c].uniques).map((u) => u.name)));
}

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const g = await b.newPage();
  await g.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await g.waitForFunction(() => document.querySelectorAll('.d4-item').length > 200, null, { timeout: 30000 });
  const secs = await g.evaluate(() => {
    const out = [];
    document.querySelectorAll('h2, .d4-item, li, p').forEach((e) => {
      const t = e.textContent.replace(/\s+/g, ' ').trim(), cur = out[out.length - 1];
      if (e.matches('h2')) return out.push({ name: t, need: '', items: [] });
      if (!cur) return null;
      const k = t.match(/Boss Lair Key: (\d+)x ([A-Za-z ]+?)(?=Element|$)/);
      if (k && !cur.need) cur.need = `${k[1]} ${k[2]}`;
      if (e.matches('.d4-item') && !/Lair Key|Lair of Runes|^.{0,3}$/.test(t) && !cur.items.includes(t)) cur.items.push(t);
      return null;
    });
    return out;
  });
  await b.close();
  const names = uniqueNames(), seen = new Set(secs.flatMap((s) => s.items));
  secs.forEach((s) => { s.items = s.items.filter((n) => names.has(n)); });
  console.error('Bài viết không ghi: ' + [...names].filter((n) => !seen.has(n) && !/\(Crucible\)|PH|ph_/.test(n)).join(', '));
  const q = (s) => JSON.stringify(s);
  const kind = (n) => (/^Non-Boss/.test(n) ? 'random' : /^Mythics/.test(n) ? 'any' : /^New Season/.test(n) ? 'unknown' : null);
  console.log('    SOURCES: [');
  secs.filter((s) => s.items.length && !/Trophies|Belial/.test(s.name) && (s.need || kind(s.name))).forEach((s) => {
    console.log(`      { ${kind(s.name) ? `kind: '${kind(s.name)}'` : `from: ${q(s.name)}, need: ${q(s.need)}`}, items: ${q(s.items.join(' | '))} },`);
  });
  console.log('    ],');
})();
