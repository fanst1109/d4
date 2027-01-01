/* fresh.js — luôn dùng bản mới nhất của trang. GitHub Pages cho trình duyệt giữ index.html 10 phút nên mở lại trang có thể ra bản cũ.
 * Lúc mở trang: tải lại index.html bỏ qua cache, số ?v= khác thì tự nạp lại (build đang mở nằm trong localStorage / link nên không mất).
 * Trang đang mở sẵn: khi quay lại tab mà có bản mới thì hiện nút, không tự nạp lại giữa lúc đang sửa.
 */
(function () {
  'use strict';
  const me = (document.currentScript && document.currentScript.src.match(/\?v=(\w+)/) || [])[1];
  if (!me || !/^http/.test(location.protocol)) return;
  const KEY = 'd4planner.reloadedFor';
  const latest = () => fetch(location.href.split('#')[0], { cache: 'reload' }).then((r) => (r.ok ? r.text() : '')).then((t) => (t.match(/js\/fresh\.js\?v=(\w+)/) || [])[1]).catch(() => null);
  const button = () => {
    if (document.querySelector('.new-version')) return;
    const b = document.createElement('button');
    b.className = 'btn primary new-version';
    b.textContent = 'Có bản mới · tải lại';
    b.onclick = () => location.reload();
    document.body.append(b);
  };
  let last = Date.now(), touched = false;
  ['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { touched = true; }, { once: true, capture: true }));
  latest().then((v) => {
    if (!v || v === me) return;
    let done = null;
    try { done = sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, v); } catch (e) { done = v; }
    if (done === v || touched) button(); // đã nạp lại 1 lần mà vẫn cũ, hoặc đang thao tác: không tự nạp nữa
    else location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - last < 60000) return;
    last = Date.now();
    latest().then((v) => { if (v && v !== me) button(); });
  });
})();
