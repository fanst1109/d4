/* util.js — helper dùng chung. Mọi module gắn vào namespace toàn cục P
 * (không dùng ES module để chạy được khi mở bằng file://). */
window.P = window.P || {};

(function (P) {
  'use strict';

  // h('div.cls#id', {attrs}, ...children) — tạo DOM element gọn
  P.h = function h(tag, attrs, ...children) {
    const m = tag.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
    const el = document.createElement((m && m[1]) || 'div');
    if (m && m[2]) {
      m[2].replace(/([.#])([\w-]+)/g, (_, t, v) => {
        if (t === '.') el.classList.add(v); else el.id = v;
      });
    }
    if (attrs != null && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { // số 0, '' cũng là child
      children.unshift(attrs);
      attrs = null;
    }
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  };

  P.$ = (sel, root) => (root || document).querySelector(sel);
  P.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  P.esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // Bỏ tag HTML → text thuần (dùng cho tìm kiếm)
  P.plain = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

  P.uid = () => Math.random().toString(36).slice(2, 10);

  P.clone = (o) => JSON.parse(JSON.stringify(o));

  P.fmt = (n, d = 1) => {
    if (n == null || Number.isNaN(n)) return '—';
    if (!Number.isFinite(n)) return '∞';
    const abs = Math.abs(n);
    if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (abs >= 1e4) return (n / 1e3).toFixed(1) + 'K';
    return Number.isInteger(n) ? String(n) : n.toFixed(d);
  };

  // Event bus đơn giản
  const listeners = {};
  P.on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); };
  P.emit = (ev, ...args) => { (listeners[ev] || []).forEach((fn) => fn(...args)); };

  // Icon: assets/icons/<hash>.webp (chỉ khi có trong manifest), không có thì hiện chữ cái đầu
  let iconSet = null;
  P.hasIcon = (hash) => {
    if (!iconSet) iconSet = new Set(window.D4ICONS || []);
    return !!hash && iconSet.has(String(hash));
  };
  P.iconUrl = (hash) => 'assets/icons/' + hash + '.webp';

  P.icon = function icon(hash, label, cls) {
    const box = P.h('span.icon' + (cls ? '.' + cls : ''));
    const letter = String(label || '?').replace(/^(of|the)\s+/i, '').trim().charAt(0).toUpperCase() || '?';
    box.textContent = letter;
    if (P.hasIcon(hash)) {
      const img = new Image();
      img.alt = '';
      img.onload = () => { box.textContent = ''; box.append(img); box.classList.add('has-img'); };
      img.src = P.iconUrl(hash);
    }
    return box;
  };

  // Tooltip dùng chung: P.tip(el, () => htmlString)
  let tipEl = null;
  // tooltip kiểu game (.gtip): tiếng Việt dùng luôn DiabloSerif (DiabloSerif-vi.woff2 bổ sung chữ thiếu). Tooltip thường: khối có tiếng Việt dùng Source Sans 3 (class .vi)
  const VI = /[\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/;
  const BLOCK = 'li,p,div,td';
  function markVi(t) {
    const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (VI.test(w.currentNode.data)) { const b = w.currentNode.parentElement.closest(BLOCK); if (b && b !== t) b.classList.add('vi'); }
  }
  function ensureTip() {
    if (!tipEl) { tipEl = P.h('div.tooltip'); document.body.append(tipEl); }
    return tipEl;
  }
  function placeTip(e) {
    const t = ensureTip();
    const pad = 14;
    let x = e.clientX + pad, y = e.clientY + pad;
    const r = t.getBoundingClientRect();
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - pad;
    if (y + r.height > innerHeight - 8) y = Math.max(8, innerHeight - r.height - 8);
    t.style.left = x + 'px';
    t.style.top = y + 'px';
  }
  // Danh sách chọn (.cbx-panel) nổi đè lên dialog như maxroll: thiếu chỗ phía dưới thì mở LÊN TRÊN (ô tìm nằm dưới cùng).
  // Bấm ra ngoài thì đóng. Gọi sau mỗi lần vẽ dialog.
  P.placeDrop = (dlg, close) => {
    const p = dlg.querySelector('.cbx-panel'), box = p && p.closest('.cbx'), sc = p && p.closest('.ed');
    if (!box || !sc) return;
    const seen = () => { const a = box.getBoundingClientRect(), s = sc.getBoundingClientRect(); return { a, s, below: s.bottom - a.bottom, above: a.top - s.top }; };
    let m = seen();
    if (m.below < 0) sc.scrollTop -= m.below - 4; else if (m.above < 0) sc.scrollTop += m.above - 4;
    m = seen();
    const up = m.below < 360 && m.above > m.below;
    p.classList.toggle('drop-top', up);
    p.querySelector('.cbx-list').style.maxHeight = Math.max(160, Math.min(420, (up ? m.above : m.below) - 60)) + 'px';
    sc.addEventListener('click', (e) => { if (e.target.isConnected && !e.target.closest('.cbx')) close(); });
  };

  P.tip = function tip(el, getHtml) {
    el.addEventListener('mouseenter', (e) => {
      const html = getHtml();
      if (!html) return;
      const t = ensureTip();
      t.innerHTML = html;
      const game = html.startsWith('<div class="gtip');
      if (!game) markVi(t);
      t.classList.toggle('bare', game); // tooltip kiểu game tự có khung
      t.classList.add('show');
      placeTip(e);
    });
    el.addEventListener('mousemove', placeTip);
    el.addEventListener('mouseleave', () => ensureTip().classList.remove('show'));
  };
  P.hideTip = () => tipEl && tipEl.classList.remove('show');

  // Modal dùng chung
  P.modal = function modal(title, body, opts = {}) {
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); opts.onClose && opts.onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const wrap = P.h('div.modal-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } },
      P.h('div.modal' + (opts.wide ? '.wide' : ''),
        P.h('div.modal-head', P.h('h3', title), P.h('button.btn.ghost.icon-btn', { title: 'Đóng', onclick: close }, '✕')),
        P.h('div.modal-body', body),
        opts.footer ? P.h('div.modal-foot', opts.footer(close)) : null));
    document.body.append(wrap);
    document.addEventListener('keydown', onKey);
    const first = wrap.querySelector('input,select,textarea');
    if (first) setTimeout(() => first.focus(), 0);
    return close;
  };

  P.toast = function toast(msg, kind) {
    const t = P.h('div.toast' + (kind ? '.' + kind : ''), msg);
    document.body.append(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2200);
  };

  // Pan + zoom cho SVG: giữ viewBox, kéo chuột để pan, lăn chuột để zoom
  P.panZoom = function panZoom(svg, vb, opts = {}) {
    const state = { x: vb.x, y: vb.y, w: vb.w, h: vb.h };
    const minW = opts.minW || vb.w / 8, maxW = opts.maxW || vb.w * 3;
    const apply = () => svg.setAttribute('viewBox', `${state.x} ${state.y} ${state.w} ${state.h}`);
    apply();
    let drag = null;
    svg.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      drag = { cx: e.clientX, cy: e.clientY, x: state.x, y: state.y, moved: false };
    });
    window.addEventListener('mousemove', (e) => {
      if (!drag) return;
      const r = svg.getBoundingClientRect();
      const k = state.w / r.width;
      const dx = e.clientX - drag.cx, dy = e.clientY - drag.cy;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      state.x = drag.x - dx * k;
      state.y = drag.y - dy * k;
      apply();
    });
    window.addEventListener('mouseup', () => {
      if (drag && drag.moved) {
        // chặn click ngay sau khi kéo
        const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        svg.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => svg.removeEventListener('click', stop, { capture: true }), 0);
      }
      drag = null;
    });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
      const nw = Math.min(maxW, Math.max(minW, state.w * f));
      const k = nw / state.w;
      const px = state.x + (e.clientX - r.left) / r.width * state.w;
      const py = state.y + (e.clientY - r.top) / r.height * state.h;
      state.x = px - (px - state.x) * k;
      state.y = py - (py - state.y) * k;
      state.w = nw;
      state.h = state.h * k;
      apply();
    }, { passive: false });
    return {
      reset(v) { Object.assign(state, v || vb); apply(); },
      get: () => ({ ...state }),
      zoom(f) {
        const cx = state.x + state.w / 2, cy = state.y + state.h / 2;
        state.w *= f; state.h *= f; state.x = cx - state.w / 2; state.y = cy - state.h / 2; apply();
      },
    };
  };

  P.svg = function svg(tag, attrs, ...children) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v);
    }
    for (const c of children.flat()) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  };
})(window.P);
