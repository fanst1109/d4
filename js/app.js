/* app.js — khung trang kiểu maxroll: hero, thanh class, card tab (Equipment | Skills | Paragon),
 * section Stats bên dưới + sidebar (Contents, Stats, Profile). Lưu / share / import.
 * Không có Variant: mỗi build 1 bộ đồ (data vẫn giữ variants[0] cho tương thích bản cũ). */
(function (P) {
  'use strict';
  const { h } = P;

  const SECTIONS = [
    { id: 'gear', title: 'Equipment', render: (el) => P.renderGear(el) },
    { id: 'skills', title: 'Skills', render: (el) => P.renderSkillTree(el) },
    { id: 'paragon', title: 'Paragon', render: (el) => P.renderParagon(el) },
    { id: 'stats', title: 'Stats', render: (el) => P.renderStats(el) },
  ];
  const TABS = ['gear', 'skills', 'paragon'];          // chung 1 card, chọn bằng tab
  const TAB_KEY = 'd4planner.tab';
  let tab = (() => { try { return TABS.includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'gear'; } catch (e) { return 'gear'; } })();
  const visible = (id) => !TABS.includes(id) || id === tab;
  // loại thay đổi → section cần vẽ lại (side = sidebar stats)
  const AFFECTS = {
    gear: ['gear', 'stats', 'side'],
    skills: ['skills', 'gear', 'stats', 'side'],
    paragon: ['paragon', 'stats', 'side'],
    'paragon-select': ['paragon'],
    stats: ['stats', 'side'],
  };
  const bodies = {};   // id section → element body
  let sideEl = null;

  // ---------- hero + thanh class ----------
  function hero() {
    const b = P.build;
    const data = P.data();
    const updated = P.store.currentId ? (P.store.list().find((x) => x.id === P.store.currentId) || {}).updated : null;
    return h('section.card.hero',
      h('div.hero-main',
        h('div.hero-avatar', { style: { backgroundImage: `url(assets/ui/class-${b.cls}.webp)` } }),
        h('div.grow',
          h('div.hero-eyebrow', 'Diablo IV · Build Planner'),
          h('input.hero-title', { value: b.name, title: 'Tên build (bấm để sửa)', onchange: (e) => { b.name = e.target.value || 'Build mới'; P.changed('meta'); } }),
          h('div.hero-by', 'by ', h('b', 'Bạn'), ' · công thức tính theo ', h('b', 'FORMULA.md')))),
      h('div.hero-foot',
        h('span.dot-live'), 'Lưu lần cuối', h('b', updated ? new Date(updated).toLocaleString('vi-VN') : 'chưa lưu'),
        '·', 'Data', h('b', data ? data.meta.gameVersion : '—'),
        h('span.tag', 'Endgame'),
        h('span.grow'),
        h('button.btn.primary.sm', { onclick: share }, '🔗 Share')));
  }

  function classBar() {
    const b = P.build;
    const data = P.data();
    return h('div.card.classbar',
      h('div.cb-item', h('span.cb-label', 'Class'), h('span.cb-class.c-' + b.cls),
        h('select.input.sm', {
          title: 'Class',
          onchange: (e) => {
            if (!confirm('Đổi class sẽ tạo build mới. Tiếp tục?')) { e.target.value = b.cls; return; }
            P.store.currentId = null;
            P.setBuild(P.newBuild(e.target.value));
          },
        }, P.CLASSES.map((c) => h('option', { value: c.id, selected: c.id === b.cls, disabled: !(window.D4DATA || {})[c.id] }, c.name)))),
      h('span.cb-sep'),
      h('div.cb-item', h('span.cb-label', 'Level'),
        h('input.input.sm.num', {
          type: 'number', min: 1, max: P.MAX_LEVEL, value: P.variant().level, style: { width: '60px' },
          onchange: (e) => { P.variant().level = Math.max(1, Math.min(P.MAX_LEVEL, parseInt(e.target.value, 10) || P.MAX_LEVEL)); P.changed('all'); },
        })),
      h('span.cb-sep'),
      h('div.cb-item', h('span.cb-label', 'Data'), h('span.cb-val', data ? data.meta.gameVersion : '—'), h('span.badge-live', 'LIVE')),
      h('span.grow'),
      h('button.btn.link', { onclick: myBuilds }, '◎ Build của tôi'),
      h('button.btn.link', { onclick: () => { if (confirm('Tạo build trống mới? (build hiện tại vẫn còn nếu đã lưu)')) { P.store.currentId = null; P.setBuild(P.newBuild(P.build.cls)); } } }, '＋ Build mới'));
  }

  // ---------- section ----------
  // Card tab: tiêu đề các tab nằm cùng hàng (như hàng "EQUIPMENT" của maxroll)
  function setTab(id) {
    if (id === tab) return;
    tab = id;
    try { localStorage.setItem(TAB_KEY, id); } catch (e) { /* */ }
    P.hideTip();
    P.$$('.sec-tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
    TABS.forEach((t) => {
      const el = bodies[t];
      if (!el) return;
      el.hidden = t !== id;
      if (t === id) SECTIONS.find((s) => s.id === t).render(el);
      else el.replaceChildren(); // tab ẩn không giữ DOM (skill tree / paragon nặng)
    });
  }
  P.setTab = setTab;

  function tabCard() {
    const head = h('div.sec-head.sec-tabs',
      TABS.map((id) => h('button.sec-tab' + (id === tab ? '.on' : ''), { 'data-tab': id, onclick: () => setTab(id) },
        SECTIONS.find((s) => s.id === id).title)));
    const wraps = TABS.map((id) => {
      const body = h('div.sec-body#sec-' + id, { hidden: id !== tab });
      bodies[id] = body;
      if (id === tab) SECTIONS.find((s) => s.id === id).render(body);
      return body;
    });
    return h('section.card.sec#sec-build', head, wraps);
  }

  function section(sec) {
    const body = h('div.sec-body');
    bodies[sec.id] = body;
    sec.render(body);
    return h('section.card.sec#sec-' + sec.id, h('div.sec-head', h('div.sec-title', sec.title)), body);
  }

  // ---------- sidebar ----------
  function sidebar() {
    const res = P.calc.run(P.variant());
    const o = res.out, inp = res.inp;
    const n0 = (x) => (Number.isFinite(x) ? Math.round(x).toLocaleString('en-US') : '∞');
    const toc = h('div.card',
      h('div.side-head', '☰ Contents'),
      h('nav.toc', SECTIONS.map((s, i) => h('a', {
        href: '#sec-' + s.id,
        onclick: (e) => { e.preventDefault(); if (TABS.includes(s.id)) setTab(s.id); P.$(TABS.includes(s.id) ? '#sec-build' : '#sec-' + s.id).scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      }, h('span', String(i + 1).padStart(2, '0')), s.title))));
    const stats = h('div.card',
      h('div.side-head', '⚔ Stats'),
      h('div.side-stats',
        h('div.row', h('span', 'Game version'), h('span', (P.data() || { meta: {} }).meta.gameVersion || '—')),
        h('div.row', h('span', 'Level'), h('span', P.variant().level)),
        h('h5', 'Damage · ' + (res.sk ? res.sk.s.name : 'chưa chọn skill')),
        h('div.row', h('span', '1 hit (không Crit)'), h('span', n0(o.non_crit_damage))),
        h('div.row', h('span', '1 hit (Crit)'), h('span', n0(o.crit_damage))),
        h('div.row', h('span', 'Expected DPS'), h('span', n0(o.expected_dps))),
        h('h5', 'Chỉ số'),
        h('div.row', h('span', 'Main Stat'), h('span', n0(inp.main_stat))),
        h('div.row', h('span', 'Crit Chance'), h('span', (o.effective_crit_chance * 100).toFixed(1) + '%')),
        h('div.row', h('span', 'Attack Speed'), h('span', '+' + (o.total_attack_speed_bonus * 100).toFixed(1) + '%')),
        h('div.row', h('span', 'Maximum Life'), h('span', n0(inp.max_life))),
        h('div.row', h('span', 'Armor'), h('span', n0(inp.total_armor))),
        h('div.row', h('span', 'Effective HP'), h('span', n0(o.effective_hp))),
        h('div.muted.sm', { style: { marginTop: '10px' } }, 'Theo FORMULA.md — chi tiết ở mục Stats.')));
    const profile = h('div.card',
      h('div.side-head', '◎ Profile'),
      h('div.side-actions',
        h('button.btn.sm', { onclick: myBuilds }, 'Build của tôi'),
        h('button.btn.sm', { onclick: () => { P.store.save(true); P.toast('Đã lưu thành bản mới'); renderAll(); } }, 'Lưu bản mới')),
      h('div.side-actions', { style: { paddingTop: 0 } },
        h('button.btn.primary', { onclick: () => { const it = P.store.save(); P.toast('Đã lưu "' + it.name + '"'); renderAll(); } }, '💾 Lưu build')),
      h('div.side-actions', { style: { paddingTop: 0 } },
        h('button.btn.sm', { onclick: () => P.store.exportFile() }, '⬇ Export JSON'),
        h('button.btn.sm', { onclick: async () => { if (await P.store.importFile()) P.toast('Đã import build'); } }, '⬆ Import JSON')));
    return [toc, stats, profile];
  }

  // ---------- dialog ----------
  async function share() {
    const url = await P.store.shareUrl();
    const input = h('input.input', { value: url, readonly: true, onfocus: (e) => e.target.select() });
    P.modal('Share build', h('div',
      h('p.muted.sm', 'Link chứa toàn bộ build (nén trong URL). Ai mở link sẽ thấy đúng build này.'),
      input,
      h('p.muted.sm', 'Độ dài: ' + url.length + ' ký tự')), {
      footer: (close) => [h('span.grow'), h('button.btn.primary', {
        onclick: async () => { try { await navigator.clipboard.writeText(url); P.toast('Đã copy link'); } catch (e) { input.select(); document.execCommand('copy'); P.toast('Đã copy link'); } close(); },
      }, 'Copy link')],
    });
  }

  function myBuilds() {
    const list = P.store.list();
    const body = h('div.build-list',
      list.length ? list.map((it) => h('div.build-item' + (it.id === P.store.currentId ? '.on' : ''),
        h('div.grow', h('b', it.name), h('div.muted.sm', it.cls + ' · ' + new Date(it.updated).toLocaleString('vi-VN'))),
        h('button.btn.sm', { onclick: () => { P.store.open(it.id); P.$('.modal-wrap').remove(); } }, 'Mở'),
        h('button.btn.ghost.sm', { onclick: () => { if (confirm('Xoá "' + it.name + '"?')) { P.store.remove(it.id); P.$('.modal-wrap').remove(); myBuilds(); } } }, 'Xoá')))
        : h('div.muted', 'Chưa có build nào được lưu trên máy này.'),
      h('p.muted.sm', 'Build lưu trong localStorage của trình duyệt này. Muốn chuyển máy: dùng Share link hoặc Export JSON.'));
    P.modal('Build của tôi', body, {
      footer: (close) => [
        h('button.btn', { onclick: () => { close(); P.store.currentId = null; P.setBuild(P.newBuild(P.build.cls)); } }, '+ Build mới'),
        h('span.grow'),
        h('button.btn.ghost', { onclick: close }, 'Đóng'),
      ],
    });
  }

  // ---------- render ----------
  let rendering = false;
  function renderAll() {
    if (rendering) return;
    rendering = true;
    try {
      P.hideTip();
      const app = P.$('#app');
      const y = window.scrollY;
      if (!P.data()) {
        app.replaceChildren(h('div.page', classBar(), h('div.panel.notice.big',
          h('b', 'Chưa có data cho class "' + P.build.cls + '".'),
          h('p', 'Chạy ', h('code', 'go run tools/build-data.go'), ' ở thư mục gốc repo để sinh ', h('code', 'data/' + P.build.cls + '.js'), '.'))));
        return;
      }
      sideEl = h('aside.side-col', sidebar());
      app.replaceChildren(h('div.page',
        hero(),
        classBar(),
        h('div.layout',
          h('main.main-col', tabCard(), SECTIONS.filter((s) => !TABS.includes(s.id)).map(section)),
          sideEl)));
      window.scrollTo(0, y);
    } finally {
      rendering = false;
    }
  }

  function renderPart(what) {
    const list = AFFECTS[what];
    if (!list || !sideEl) return renderAll();
    P.hideTip();
    list.forEach((id) => {
      if (id === 'side') { sideEl.replaceChildren(...sidebar()); return; }
      const sec = SECTIONS.find((s) => s.id === id);
      if (sec && bodies[id] && visible(id)) sec.render(bodies[id]);
    });
  }

  // Lưu tự động (localStorage + hash), gộp nhiều thay đổi liên tiếp
  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { P.store.autosave(); P.store.syncHash(); }, 300);
  }

  P.on('change', (what) => { renderPart(what); scheduleSave(); });

  P.app = { render: renderAll, setTab, scrollTo: (id) => { if (TABS.includes(id)) setTab(id); const el = P.$(TABS.includes(id) ? '#sec-build' : '#sec-' + id); if (el) el.scrollIntoView({ block: 'start' }); } };

  async function boot() {
    const fromHash = await P.store.loadFromHash();
    const saved = P.store.loadAutosave(); // set currentId của build đang mở
    // Link khác build đang mở → coi là build mới chưa lưu
    if (fromHash && JSON.stringify(fromHash) !== JSON.stringify(saved)) P.store.currentId = null;
    try {
      P.setBuild(fromHash || saved || P.newBuild('rogue'));
    } catch (e) {
      showBootError(e);
    }
  }

  // Lỗi lúc mở trang: hiện lỗi + cách xử lý thay vì để trang trắng
  function showBootError(e) {
    console.error(e);
    const app = P.$('#app');
    app.replaceChildren(h('div.boot-err',
      h('h3', 'Không mở được build'),
      h('pre', String(e && e.stack || e).split('\n').slice(0, 6).join('\n')),
      h('p', 'Thử tải lại không dùng cache (Ctrl+Shift+R / Cmd+Shift+R). Nếu vẫn lỗi, mở build mới — build đã lưu trong "Build của tôi" không bị xoá.'),
      h('button.btn.primary', { onclick: () => { location.hash = ''; P.store.currentId = null; try { localStorage.removeItem('d4planner.current'); } catch (x) { /* */ } location.reload(); } }, 'Mở build mới')));
  }
  window.addEventListener('error', (ev) => { if (!P.build) showBootError(ev.error || ev.message); });
  document.addEventListener('DOMContentLoaded', () => boot().catch(showBootError));
})(window.P);
