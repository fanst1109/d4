/* tools/check-version.js — soát công thức viết tay với 1 bản data; khi lên version mới thì so thêm với bản cũ.
 *   node tools/check-version.js                     soát bản mặc định
 *   node tools/check-version.js <mới> <cũ>          soát bản mới + liệt kê chỗ khác bản cũ
 * Lỗi (thoát mã 1): công thức đọc sai số (NaN), hoặc tên trong bảng viết tay không còn trong data.
 * Phần "so với bản cũ" là danh sách việc phải xem lại, không tính là lỗi.
 */
'use strict';
const fs = require('fs'), path = require('path'), appEnv = require('./app-env');
const versions = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../data/versions.js'), 'utf8'))(w); return w.D4VERSIONS; })();
const NEW = process.argv[2] || versions.default, OLD = process.argv[3];

// mọi hiệu ứng của 1 class: key như classifyPower dùng → { html, group }
function powersOf(P) {
  const D = P.data(), C = P.calc, out = new Map(), put = (group, key, html) => { if (html) out.set(key, { group, html: C.rawVals(html) }); };
  Object.values(D.aspects || {}).forEach((a) => put('Aspect', a.name, a.desc));
  Object.values(D.charms || {}).forEach((u) => put('Charm', u.name, u.desc || u.power));
  Object.values(D.uniques || {}).forEach((u) => put('Unique', u.name, u.desc));
  Object.values(D.paragon.nodes).filter((n) => n.rarity === 'legendary').forEach((n) => put('Node Legendary', 'node:' + n.name, n.desc));
  Object.values(D.paragon.glyphs).forEach((g) => {
    const sen = P.plain(C.rawVals(g.desc).replace(/<br\s*\/?>/gi, ' ')).split(/(?<=\.)\s+|(?<=\.)(?=[A-Z])/); // như sentences() của calc.js: câu đầu là "mỗi 5 stat"
    put('Glyph', 'glyph:' + g.name, sen.slice(1).join(' ')); put('Glyph', 'glyph:' + g.name + '+', g.bonus);
  });
  Object.values(D.charmSets || {}).forEach((s) => s.bonuses.forEach((b) => put('Bộ Set', `set:${s.name}:${b.n}`, b.text)));
  Object.values(D.skills).forEach((s) => (s.mods || []).forEach((m) => put('Nhánh skill', s.id + ':' + m.key, C.rankText(m.desc, m.rk, 5))));
  if (D.mechanic) D.mechanic.groups.forEach((g) => [g, ...(g.items || []), ...(g.types || []).flatMap((t) => [t, ...(t.items || [])])].forEach((x) => put('Cơ chế class', 'mech:' + x.id, x.desc)));
  return out;
}
const textOf = (P, html) => P.plain(String(html).replace(/<br\s*\/?>/gi, ' ')).replace(/\s+/g, ' ').trim();
const isDmg = (t) => t.split(/(?<=\.)\s+/).some((s) => /%\[x\]/.test(s) && /damage/i.test(s) && !/less damage|damage taken|Damage Reduction|reduced damage/i.test(s));

let errors = 0;
const info = versions.list.find((x) => x.id === NEW);
if (!info) { console.error(`Không có data/${NEW}. Chạy go run tools/build-data.go trước.`); process.exit(1); }
const known = new Map(); // tên hiệu ứng có ở bất kỳ class nào
const perClass = info.classes.map((cls) => {
  const P = appEnv(cls, NEW), powers = powersOf(P), C = P.calc, bad = [], silent = [];
  powers.forEach((_, k) => known.set(k, true));
  powers.forEach(({ html }, key) => {
    let list = [];
    try { list = C.classifyPower(html, 'x_mult_list', 1, key); } catch (e) { bad.push(`${key}: ${e.message}`); return; }
    if (list.some((x) => !x.dyn && !Number.isFinite(x.value))) bad.push(`${key}: đọc sai số → "${textOf(P, html).slice(0, 140)}"`);
    if (!list.length && isDmg(textOf(P, html))) silent.push(key);
  });
  return { cls, P, powers, bad, silent, names: [...(P.CLASS[cls].fxNames || []), ...Object.keys((P.rules.CLASS_FX || {})[cls] || {})] };
});
const shared = perClass.length ? [...Object.keys(perClass[0].P.rules.COMMON_FX), ...Object.keys(perClass[0].P.rules.NOTES)] : [];
console.log(`Data ${NEW} · bộ luật ${perClass[0].P.rules.id}`);
const gone = (list) => list.filter((n) => !known.has(n));
const report = (title, list) => { if (list.length) { console.log(`  ${title} (${list.length})`); list.forEach((x) => console.log('    - ' + x)); } };
const goneShared = gone(shared);
if (goneShared.length) { errors += goneShared.length; console.log('\n## Dùng chung'); report('LỖI: tên không còn trong data', goneShared); }

perClass.forEach(({ cls, P, powers, bad, silent, names }) => {
  const lost = gone(names);
  errors += bad.length + lost.length;
  const old = OLD && versions.list.some((x) => x.id === OLD && x.classes.includes(cls)) ? (() => { const Q = appEnv(cls, OLD); return new Map([...powersOf(Q)].map(([k, x]) => [k, textOf(Q, x.html)])); })() : null;
  console.log(`\n## ${cls}: ${powers.size} hiệu ứng, ${names.length} công thức viết tay`);
  report('LỖI: công thức đọc sai', bad);
  report('LỖI: tên trong bảng viết tay không còn trong data', lost);
  if (!old) { report('Ghi %[x] damage nhưng bảng viết tay để trống (đã tính ở chỗ khác hoặc không áp cho skill)', process.argv.includes('-v') ? silent : []); return; }
  const hand = new Set([...names, ...shared]), line = (k) => `${k}: ${textOf(P, powers.get(k).html).slice(0, 200)}`;
  const added = [...powers.keys()].filter((k) => !old.has(k)), changed = [...powers.keys()].filter((k) => old.has(k) && old.get(k) !== textOf(P, powers.get(k).html));
  report('Mới, chưa ra nguồn damage nào → cần viết công thức', added.filter((k) => silent.includes(k)).map(line));
  report('Mới, app tự đọc mô tả → xem lại điều kiện', added.filter((k) => !silent.includes(k) && isDmg(textOf(P, powers.get(k).html))).map(line));
  report('Đổi mô tả và đang có công thức viết tay → phải xem lại', changed.filter((k) => hand.has(k)).map((k) => `${k}\n        cũ:  ${old.get(k).slice(0, 200)}\n        mới: ${textOf(P, powers.get(k).html).slice(0, 200)}`));
  report('Đổi mô tả, app tự đọc', changed.filter((k) => !hand.has(k)));
  report('Bị bỏ', [...old.keys()].filter((k) => !powers.has(k)));
});
console.log(errors ? `\n${errors} LỖI` : '\nOK: mọi công thức viết tay khớp data');
process.exitCode = errors ? 1 : 0;
