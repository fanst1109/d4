/* tools/app-env.js — nạp code của trang vào Node (không cần trình duyệt) để soát công thức.
 * const P = require('./app-env')('rogue', '3.3.0.74415')  → P.calc, P.data()… như trên trang. Mỗi lần gọi nạp lại từ đầu. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
module.exports = (cls, version) => {
  const el = () => ({ style: {}, dataset: {}, classList: { add() {} }, append() {}, setAttribute() {}, addEventListener() {} });
  const w = { addEventListener() {}, matchMedia: () => ({ matches: false }), D4DATA_VERSION: version, D4VERSIONS: { default: version, list: [{ id: version, classes: [cls] }] } };
  w.window = w;
  Object.assign(globalThis, { window: w, document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: el(), head: el(), createElement: el }, localStorage: { getItem: () => null, setItem() {} }, location: { hash: '', search: '' } });
  const run = (f) => (0, eval)(fs.readFileSync(path.join(ROOT, f), 'utf8') + '\n//# sourceURL=' + f);
  run(`data/${version}/${cls}.js`);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  [...html.matchAll(/src="(js\/[^"?]+)/g)].map((m) => m[1]).filter((f) => !/loader|app\.js/.test(f)).forEach(run);
  const P = w.P;
  P.data = () => P.fixData(w.D4DATA[cls]);
  P.build = P.newBuild(cls);
  P.variant = () => P.build.variants[0];
  return P;
};
