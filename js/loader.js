/* loader.js — nạp data game theo version (data/<version>/<class>.js), chạy lúc parse trang (document.write để
 * data có trước js/*.js). Chọn version theo thứ tự: ?data=<version> trên URL → bản đã chọn lần trước (localStorage)
 * → "default" trong data/versions.js (do tools/build-data.go sinh). Đổi version: P.setDataVersion(id) (lưu + tải lại).
 */
(function () {
  'use strict';
  const V = window.D4VERSIONS || { default: null, list: [] };
  const KEY = 'd4planner.dataVersion';
  const has = (id) => !!id && V.list.some((x) => x.id === id);
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  const q = new URLSearchParams(location.search).get('data');
  const ver = [q, saved, V.default].find(has) || (V.list[0] && V.list[0].id) || null;
  window.D4DATA_VERSION = ver;
  window.D4DATA_KEY = KEY;
  // Class đã có data nhưng chưa bật trong giao diện (ready: false ở js/classes) → chưa nạp cho nhẹ trang
  const PENDING = [];
  const info = V.list.find((x) => x.id === ver);
  const bust = ((document.currentScript && document.currentScript.src.match(/\?v=[^&#]+/)) || [''])[0];
  const classes = info ? info.classes.filter((c) => !PENDING.includes(c)) : [];
  // Class của build đang mở nạp ngay; các class khác nạp song song phía sau (async) cho trang hiện sớm
  let cur = null;
  try { cur = JSON.parse(localStorage.getItem('d4planner.current')).data.cls; } catch (e) { /* chưa có build */ }
  if (!classes.includes(cur)) cur = classes.includes('rogue') ? 'rogue' : classes[0];
  const src = (c) => 'data/' + ver + '/' + c + '.js' + bust, wait = {};
  window.D4CLASSES = classes;
  // Promise xong khi data của class c đã nạp (link share / mở build của class khác)
  window.D4READY = (c) => ((window.D4DATA || {})[c] || !classes.includes(c) ? Promise.resolve() : wait[c] || Promise.resolve());
  (cur ? [cur] : []).concat(info && info.mercenaries ? ['mercenaries'] : []).forEach((c) => document.write('<script src="' + src(c) + '"><\/script>'));
  classes.filter((c) => c !== cur).forEach((c) => {
    wait[c] = new Promise((ok) => {
      const el = document.createElement('script');
      el.src = src(c);
      el.async = true;
      el.onload = el.onerror = () => ok();
      document.head.append(el);
    });
  });
})();
