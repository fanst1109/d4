/* rules/index.js — chọn bộ luật theo version data đang nạp. Mỗi version game 1 file js/rules/<major.minor>.js.
 *   P.defineRules('3.4', (P) => ({ base: '3.3', season: 17, … }))  → kế thừa 3.3, chỉ ghi chỗ khác (bảng lồng nhau gộp theo khoá).
 *   P.rules = bộ luật của bản data đang nạp; version chưa có file → dùng bộ gần nhất phía dưới.
 * Đổi version data = tải lại trang, nên mỗi lần mở trang chỉ dùng 1 bộ.
 */
(function (P) {
  'use strict';
  const all = {};
  let cur = null;
  const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof RegExp);
  const merge = (a, b) => { const o = { ...a }; Object.entries(b).forEach(([k, v]) => { o[k] = plain(v) && plain(o[k]) ? merge(o[k], v) : v; }); return o; };
  const num = (id) => id.split('.').slice(0, 2).reduce((t, x) => t * 1000 + (parseInt(x, 10) || 0), 0);
  function build(id) {
    const { base, ...own } = all[id](P);
    return { ...(base ? merge(build(base), own) : own), id };
  }
  // version game ("3.4.1.80000") → id bộ luật ("3.4")
  P.rulesFor = function rulesFor(ver) {
    const ids = Object.keys(all).sort((a, b) => num(a) - num(b)), want = num(String(ver || ''));
    return build(ids.filter((id) => num(id) <= want).pop() || ids[want ? 0 : ids.length - 1]);
  };
  P.defineRules = (id, make) => { all[id] = make; cur = null; };
  Object.defineProperty(P, 'rules', { get: () => (cur = cur || P.rulesFor(window.D4DATA_VERSION)) });
})(window.P);
