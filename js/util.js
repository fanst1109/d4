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
    if (touch) { t.style.left = t.style.top = ''; t.scrollTop = 0; return; } // CSS gắn đáy màn hình
    const pad = 14;
    let x = e.clientX + pad, y = e.clientY + pad;
    const r = t.getBoundingClientRect();
    if (x + r.width > innerWidth - 8) x = Math.max(4, e.clientX - r.width - pad);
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

  // ---------- Cảm ứng (điện thoại / máy tính bảng) ----------
  // Chạm = tooltip gắn đáy màn hình; chạm giữ ở chỗ bấm được (mở dialog…) = chỉ xem tooltip.
  let touch = false, swallow = false, tapTimer = 0;
  P.isTouch = () => touch;
  document.addEventListener('pointerdown', (e) => {
    touch = e.pointerType === 'touch';
    swallow = false;
    document.documentElement.classList.toggle('touch', touch);
    if (touch && !(tipEl && tipEl.contains(e.target))) P.hideTip();
  }, true);
  document.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('scroll', (e) => { if (touch && !(tipEl && tipEl.contains(e.target))) P.hideTip(); }, { passive: true, capture: true });
  // chạm giữ không phải "chuột phải" (tránh xoá nhầm); ô nhập chữ giữ menu copy / dán của máy
  document.addEventListener('contextmenu', (e) => { if (touch && !e.target.closest('input, textarea')) { e.preventDefault(); e.stopPropagation(); } }, true);

  // Kéo 2 ngón để zoom: zoomAt(hệ số, x, y) + pan(dx, dy) theo toạ độ trong el. Trả hàm: có đang dùng 2 ngón không
  P.pinch = function pinch(el, zoomAt, pan) {
    const pts = new Map();
    let last = null;
    const now = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    const drop = (e) => { pts.delete(e.pointerId); last = null; };
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; if (e.isPrimary) pts.clear(); pts.set(e.pointerId, [e.clientX, e.clientY]); last = pts.size === 2 ? now() : null; }, true);
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size !== 2 || !last) return;
      const p = now(), r = el.getBoundingClientRect();
      pan(p.x - last.x, p.y - last.y);
      zoomAt(p.d / last.d, p.x - r.left, p.y - r.top);
      last = p;
    });
    ['pointerup', 'pointercancel'].forEach((t) => el.addEventListener(t, drop));
    return () => pts.size > 1;
  };

  // Bảng dưới đáy cho node trên cây skill / Paragon khi dùng cảm ứng: nội dung tooltip + nút cộng / bỏ điểm.
  // view() trả { html, btns: [[nhãn, việc, tắt?, class]] }; bấm nút xong vẽ lại bảng theo trạng thái mới
  let sheetEl = null;
  P.closeSheet = () => { if (sheetEl) { sheetEl.remove(); sheetEl = null; } };
  P.sheet = function sheet(view) {
    P.closeSheet();
    P.hideTip();
    const el = sheetEl = P.h('div.sheet');
    const draw = () => {
      const v = view();
      if (!v) { P.closeSheet(); return; }
      const body = P.h('div.sheet-body', { html: v.html });
      if (!v.html.startsWith('<div class="gtip')) markVi(body);
      el.replaceChildren(body, P.h('div.sheet-foot',
        v.btns.map(([label, fn, off, cls]) => P.h('button.btn' + (cls || ''), { disabled: !!off, onclick: () => { fn(); if (sheetEl === el) draw(); } }, label)),
        P.h('button.btn.ghost.sheet-x', { onclick: P.closeSheet }, 'Đóng')));
    };
    draw();
    if (sheetEl === el) document.body.append(el);
  };

  // opts.touch === false: chỗ này có bảng riêng khi chạm (P.sheet), không hiện tooltip
  P.tip = function tip(el, getHtml, opts) {
    if (!opts || opts.touch !== false) {
      let timer = 0;
      const stop = () => clearTimeout(timer);
      el.addEventListener('touchstart', () => { stop(); timer = setTimeout(() => { swallow = true; el.dispatchEvent(new MouseEvent('mouseenter')); }, 450); }, { passive: true });
      ['touchmove', 'touchend', 'touchcancel'].forEach((t) => el.addEventListener(t, stop, { passive: true }));
    }
    const show = (e) => {
      const html = getHtml();
      if (!html) return;
      const t = ensureTip();
      t.innerHTML = html;
      const game = html.startsWith('<div class="gtip');
      if (!game) markVi(t);
      t.classList.toggle('bare', game); // tooltip kiểu game tự có khung
      t.classList.add('show');
      placeTip(e);
    };
    el.addEventListener('mouseenter', (e) => {
      if (!touch) { show(e); return; }
      if (opts && opts.touch === false) return;
      // chạm: đợi cú bấm xử lý xong (mở dialog → hideTip huỷ), không thì tooltip hiện ra che mất chỗ đang chạm
      clearTimeout(tapTimer);
      if (swallow) show(e); else tapTimer = setTimeout(() => { if (el.isConnected) show(e); }, 80);
    });
    el.addEventListener('mousemove', placeTip);
    el.addEventListener('mouseleave', () => ensureTip().classList.remove('show'));
  };
  P.hideTip = () => { clearTimeout(tapTimer); if (tipEl) tipEl.classList.remove('show'); };

  // Xem 1 tab cây (skills / paragon) toàn màn hình: body có class tab-full + full-<tab> (css phủ kín cửa sổ), vẽ lại tab đó.
  // Esc, nút thoát hoặc đổi tab thì thoát và về đúng chỗ đang cuộn. Dialog / menu / bảng cảm ứng đang mở thì Esc đóng cái đó trước
  let fullTab = null, pageY = 0, escBusy = false;
  const overlay = () => !!P.$('.modal-wrap, .go-menu, .sheet');
  P.fullTab = () => fullTab;
  P.setFull = function setFull(id) {
    if (id === fullTab) return;
    const was = fullTab;
    if (id) pageY = window.scrollY;
    fullTab = id;
    P.hideTip();
    document.body.classList.toggle('tab-full', !!id);
    ['skills', 'paragon'].forEach((x) => document.body.classList.toggle('full-' + x, x === id));
    P.changed((id || was) + '-view');
    if (!id) window.scrollTo(0, pageY);
  };
  // nút ở thanh trên cùng của tab
  P.fullButton = (id) => P.h('button.btn.sm.full-btn', { onclick: () => P.setFull(fullTab === id ? null : id) }, fullTab === id ? '✕ Thoát toàn màn hình (Esc)' : '⤢ Toàn màn hình');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { escBusy = overlay(); setTimeout(() => { escBusy = false; }, 0); } }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fullTab && !e.defaultPrevented && !escBusy && !overlay()) P.setFull(null); });

  // Modal dùng chung
  P.modal = function modal(title, body, opts = {}) {
    P.hideTip();
    const close = () => { P.hideTip(); wrap.remove(); document.removeEventListener('keydown', onKey); opts.onClose && opts.onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const wrap = P.h('div.modal-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } },
      P.h('div.modal' + (opts.wide ? '.wide' : ''),
        P.h('div.modal-head', P.h('h3', title), P.h('button.btn.ghost.icon-btn', { title: 'Đóng', onclick: close }, '✕')),
        P.h('div.modal-body', body),
        opts.footer ? P.h('div.modal-foot', opts.footer(close)) : null));
    document.body.append(wrap);
    document.addEventListener('keydown', onKey);
    const first = wrap.querySelector('input,select,textarea');
    if (first && !touch) setTimeout(() => first.focus(), 0); // điện thoại: không tự bật bàn phím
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
