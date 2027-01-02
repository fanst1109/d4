/* app.js — khung trang kiểu maxroll: hero, thanh class, card tab (Equipment | Skills | Paragon),
 * sidebar (Contents, Calculations, Stats, Profile) như maxroll. Lưu / share / import.
 * Không có Variant: mỗi build 1 bộ đồ (data vẫn giữ variants[0] cho tương thích bản cũ). */
(function (P) {
  'use strict';
  const { h } = P;

  const SECTIONS = [
    { id: 'gear', title: 'Equipment', render: (el) => P.renderGear(el) },
    { id: 'skills', title: 'Skills', render: (el) => P.renderSkillTree(el) },
    { id: 'paragon', title: 'Paragon', render: (el) => P.renderParagon(el) },
    // chỉ có khi version data có mercenary
    ...(P.merc.has() ? [{ id: 'merc', title: 'Mercenary', render: (el) => P.renderMercenary(el) }] : []),
    { id: 'compare', title: 'Compare Build', render: (el) => P.renderCompare(el) },
    // section riêng dưới card Equipment / Skills / Paragon (không nằm trong Stats). fold: thu gọn được, mặc định đóng; 'open' = mặc định mở
    { id: 'note', title: 'Ghi chú', fold: true, render: (el) => P.renderNote(el) },
    { id: 'calc', title: 'Calculations', fold: 'open', render: (el) => P.renderCalc(el) },
    { id: 'dmg', title: 'Damage Modifiers', fold: 'open', render: (el) => P.renderDmgMods(el) },
    { id: 'dr', title: 'Damage Reduction Modifiers', fold: true, render: (el) => P.renderDmgRed(el) },
  ];
  const TABS = ['gear', 'skills', 'paragon', 'merc', 'compare'].filter((id) => SECTIONS.some((s) => s.id === id));          // chung 1 card, chọn bằng tab
  const TAB_KEY = 'd4planner.tab';
  let tab = (() => { try { return TABS.includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'gear'; } catch (e) { return 'gear'; } })();
  const visible = (id) => !TABS.includes(id) || id === tab;
  // loại thay đổi → section cần vẽ lại (side = sidebar stats)
  const AFFECTS = {
    gear: ['gear', 'side', 'calc', 'dmg', 'dr'],
    skills: ['skills', 'gear', 'side', 'calc', 'dmg', 'dr'],
    paragon: ['paragon', 'side', 'calc', 'dmg', 'dr'],
    'paragon-select': ['paragon'],
    'paragon-view': ['paragon'],
    'skills-view': ['skills'],
    mercenary: ['merc', 'side', 'calc', 'dmg', 'dr'],
    note: ['note'],
    stats: ['side', 'calc', 'dmg', 'dr'],
  };
  const bodies = {};   // id section → element body
  let sideEl = null;

  // ---------- hero + thanh class ----------
  function hero() {
    const b = P.build;
    const updated = P.store.currentId ? (P.store.list().find((x) => x.id === P.store.currentId) || {}).updated || P.store.currentBase : null;
    return h('section.card.hero',
      syncBar(),
      h('div.hero-main',
        h('div.hero-avatar', { style: { backgroundImage: `url(assets/ui/class-${b.cls}.webp)` } }),
        h('div.grow',
          h('div.hero-eyebrow', 'Diablo IV · Build Planner'),
          h('input.hero-title', { value: b.name, title: 'Tên build (bấm để sửa)', onchange: (e) => { b.name = e.target.value || 'Build mới'; P.changed('meta'); } }),
          h('div.hero-by', 'by ', h('b', 'Bạn'), ' · công thức tính theo ', h('b', 'FORMULA.md')))),
      h('div.hero-foot',
        h('span.dot-live'), 'Lưu lần cuối', h('b', updated ? new Date(updated).toLocaleString('vi-VN') : 'chưa lưu'),
        h('span.grow'),
        h('button.btn.primary.sm', { onclick: share }, '🔗 Share')));
  }

  // Data: nhiều version (data/versions.js) → chọn được; đổi version = lưu build + tải lại trang với data mới
  function dataPicker(data) {
    const list = P.dataVersions();
    const cur = data ? data.meta.gameVersion : window.D4DATA_VERSION;
    // hiện gọn "3.3 · S16", số bản đầy đủ nằm ở tooltip
    const label = (x) => x.id.split('.').slice(0, 2).join('.') + (x.season ? ' · S' + x.season : '');
    if (list.length < 2) return h('span.cb-val', { title: 'Data game ' + (cur || '—') }, list[0] ? label(list[0]) : cur || '—');
    return h('select.input.sm.cb-data', {
      title: 'Version data game',
      onchange: (e) => {
        if (!confirm('Đổi sang data ' + e.target.value + '? Build hiện tại được lưu rồi mở lại với data mới (dòng / aspect không còn trong bản mới sẽ bị bỏ).')) { e.target.value = cur; return; }
        P.setDataVersion(e.target.value);
      },
    }, list.map((x) => h('option', { value: x.id, selected: x.id === cur, title: x.id }, label(x))));
  }

  const cbIcon = (d) => h('span.cb-ic', { html: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>` });
  function classBar() {
    const b = P.build;
    const data = P.data();
    return h('div.card.classbar',
      h('div.cb-item', h('span.cb-label', 'Class'), h('span.cb-class.c-' + b.cls),
        h('select.input.sm', {
          title: 'Class',
          onchange: async (e) => {
            const cls = e.target.value;
            if (!confirm('Đổi class sẽ tạo build mới. Tiếp tục?')) { e.target.value = b.cls; return; }
            if (!(window.D4DATA || {})[cls]) await window.D4READY(cls);
            P.store.currentId = null;
            P.setBuild(P.newBuild(cls));
          },
        }, P.CLASSES.map((c) => h('option', { value: c.id, selected: c.id === b.cls, disabled: !(window.D4CLASSES || []).includes(c.id) }, c.name)))),
      h('span.cb-sep'),
      h('div.cb-item', h('span.cb-label', 'Level'),
        h('span.cb-val', { title: 'Level khoá ở mức tối đa' }, P.MAX_LEVEL)),
      h('span.cb-sep'),
      h('div.cb-item', h('span.cb-label', 'Data'), dataPicker(data)),
      h('span.grow'),
      h('button.btn.cb-list', { onclick: myBuilds }, cbIcon('M2 3h12M2 8h12M2 13h12'), 'Danh sách build'),
      h('button.btn.cb-new', { onclick: () => { if (confirm('Tạo build trống mới? (build hiện tại vẫn còn nếu đã lưu)')) { P.store.currentId = null; P.setBuild(P.newBuild(P.build.cls)); } } }, cbIcon('M8 2v12M2 8h12'), 'Build mới'));
  }

  // ---------- section ----------
  // Card tab: tiêu đề các tab nằm cùng hàng (như hàng "EQUIPMENT" của maxroll)
  function setTab(id) {
    if (id === tab) return;
    tab = id;
    P.setFull(null);
    try { localStorage.setItem(TAB_KEY, id); } catch (e) { /* */ }
    P.hideTip();
    P.closeSheet();
    markTab();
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
  // tab Compare: Calculations / Damage Modifiers là của build đang mở → ẩn (css .on-compare)
  const markTab = () => document.body.classList.toggle('on-compare', tab === 'compare');
  markTab();

  function tabCard() {
    const head = h('div.sec-head.sec-tabs',
      TABS.map((id) => h('button.sec-tab' + (id === tab ? '.on' : ''), { 'data-tab': id, onclick: () => setTab(id) },
        id === 'compare' ? ['Compare', h('span.tab-more', ' Build')] : SECTIONS.find((s) => s.id === id).title)));
    const wraps = TABS.map((id) => {
      const body = h('div.sec-body#sec-' + id, { hidden: id !== tab });
      bodies[id] = body;
      if (id === tab) SECTIONS.find((s) => s.id === id).render(body);
      return body;
    });
    return h('section.card.sec#sec-build', head, wraps);
  }

  const opened = new Set(SECTIONS.filter((s) => s.fold === 'open').map((s) => s.id)); // section gập được (fold) đang mở; tải lại trang thì về mặc định
  const fold = (id, on) => {
    if (opened.has(id) === on) return;
    opened[on ? 'add' : 'delete'](id);
    const card = P.$('#sec-' + id), body = bodies[id];
    card.classList.toggle('open', on);
    card.querySelector('.sec-fold').setAttribute('aria-expanded', on);
    const end = () => { body.hidden = !opened.has(id); body.style.overflow = ''; fitSide(); };
    body.getAnimations().forEach((a) => a.cancel());
    body.hidden = false;
    SECTIONS.find((s) => s.id === id).render(body);
    // trượt mở / đóng
    if (!body.offsetHeight || matchMedia('(prefers-reduced-motion: reduce)').matches) { end(); return; }
    const big = { height: body.offsetHeight + 'px', opacity: 1 }, zero = { height: 0, paddingTop: 0, paddingBottom: 0, opacity: 0 };
    body.style.overflow = 'hidden';
    body.animate(on ? [zero, big] : [big, zero], { duration: 220, easing: 'ease-out' }).onfinish = end;
  };
  function section(sec) {
    const body = h('div.sec-body');
    bodies[sec.id] = body;
    body.hidden = !!sec.fold && !opened.has(sec.id);
    sec.render(body);
    if (sec.fold) {
      const on = !body.hidden;
      return h('section.card.sec' + (on ? '.open' : '') + '#sec-' + sec.id, h('button.sec-head.sec-fold', { type: 'button', 'aria-expanded': String(on), onclick: () => fold(sec.id, !opened.has(sec.id)) }, h('span.sec-title', sec.title), h('span.sec-arrow', '▾')), body);
    }
    return h('section.card.sec#sec-' + sec.id, h('div.sec-head', h('div.sec-title', sec.title)), body);
  }

  // ---------- sidebar ----------
  function sidebar() {
    const toc = h('div.card.toc-card',
      h('div.side-head', '☰ Contents'),
      h('nav.toc', SECTIONS.map((s, i) => h('a', {
        href: '#sec-' + s.id,
        onclick: (e) => { e.preventDefault(); if (!TABS.includes(s.id) && tab === 'compare') setTab('gear'); if (TABS.includes(s.id)) setTab(s.id); if (s.fold) fold(s.id, true); P.$(TABS.includes(s.id) ? '#sec-build' : '#sec-' + s.id).scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      }, h('span', String(i + 1).padStart(2, '0')), s.title))));
    // Profile: dock nổi (sticky đáy cột phải) như maxroll ._Dock — luôn thấy nút Lưu dù cuộn tới đâu
    const profile = h('div.card.dock',
      h('div.side-head', '◎ Profile', h('span.dock-name', { title: 'Build đang mở' }, P.build.name || '')),
      h('div.side-actions',
        h('button.btn.primary', { title: 'Lưu vào danh sách chung, ai mở trang cũng thấy', onclick: () => { const it = P.store.save(); P.toast('Đã lưu "' + it.name + '"'); afterSave(); } }, '💾 Lưu build'),
        h('button.btn.sm', { onclick: myBuilds }, 'Danh sách build')),
      h('div.side-actions', { style: { paddingTop: 0 } },
        h('button.btn.sm', { title: 'Lưu thành build riêng, phải đặt tên mới', onclick: saveAsNew }, 'Lưu bản mới'),
        h('button.btn.sm', { title: 'Export JSON', onclick: () => P.store.exportFile() }, '⬇ Export'),
        h('button.btn.sm', { title: 'Import JSON', onclick: async () => { if (await P.store.importFile()) P.toast('Đã import build'); } }, '⬆ Import')));
    return [h('div.side-scroll', toc, P.sideStats()), profile];
  }

  // Lưu bản mới: bắt buộc tên mới, không trùng build nào trong danh sách
  function saveAsNew() {
    const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase(), old = P.build.name || '';
    const why = (s) => (!norm(s) ? 'Nhập tên cho bản mới.' : norm(s) === norm(old) ? 'Tên này là của bản đang mở, đặt tên khác.' : P.store.all().some((x) => norm(x.name || '') === norm(s)) ? 'Đã có build tên này, đặt tên khác.' : '');
    const input = h('input.input', { value: old, maxLength: 120, 'aria-label': 'Tên bản mới', oninput: () => check(), onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const note = h('p.sm.c-warn'), ok = h('button.btn.primary', { onclick: () => go() }, 'Lưu bản mới');
    const check = () => { const w = why(input.value); note.textContent = w || '\u00a0'; ok.disabled = !!w; return !w; };
    const go = () => {
      if (!check()) return;
      P.build.name = input.value.trim().replace(/\s+/g, ' ');
      P.store.save(true);
      close();
      P.toast('Đã lưu bản mới "' + P.build.name + '"');
      P.changed('meta'); // vẽ lại tên ở đầu trang và cột phải
    };
    const close = P.modal('Lưu bản mới', h('div', h('p.muted.sm', 'Đặt tên mới. Bản "' + old + '" giữ nguyên.'), input, note), { footer: (x) => [h('span.grow'), h('button.btn.ghost', { onclick: x }, 'Huỷ'), ok] });
    check();
    setTimeout(() => input.select(), 0);
    P.cloud.load().then(check, () => {}); // tên build người khác vừa lưu
  }

  // Build chung: đang xem bản mới của người khác (bản sửa dở đã cất) / có bản mới hơn trong lúc đang sửa
  function syncBar() {
    const S = P.store, d = S.draft();
    if (!d && !S.newer) return null;
    return h('div.sync-bar', d
      ? [h('span', 'Đang xem bản mới nhất trên danh sách chung. Phần bạn sửa chưa lưu (' + new Date(d.at).toLocaleString('vi-VN') + ') đã được cất lại.'),
        h('button.btn.sm', { onclick: () => S.openDraft() }, 'Mở bản đang sửa'), h('button.btn.sm.ghost', { onclick: () => { if (confirm('Bỏ hẳn phần sửa chưa lưu?')) S.dropDraft(); } }, 'Bỏ')]
      : [h('span', 'Có người vừa lưu bản mới hơn của build này.'),
        h('button.btn.sm.primary', { onclick: async () => { try { await S.takeServer(await P.cloud.get(S.currentId)); } catch (e) { P.toast('Không mở được: ' + e.message, 'err'); } } }, 'Xem bản mới'),
        h('button.btn.sm.ghost', { title: 'Lưu thì bản của bạn thành build riêng', onclick: () => { S.skip = S.newer; S.newer = 0; S.autosave(); P.emit('store'); } }, 'Giữ bản của tôi')]);
  }

  // Lưu build không đổi nội dung nào ngoài giờ "Lưu lần cuối" → chỉ vẽ lại hero, phần còn lại (Stats…) đứng yên
  function afterSave() {
    const el = P.$('#app .hero');
    if (el) el.replaceWith(hero());
  }

  // ---------- dialog ----------
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); P.toast('Đã copy link'); } catch (e) { prompt('Copy link', text); }
  }
  async function share() {
    const S = P.store, long = await S.shareUrl(), body = h('div');
    const draw = () => {
      const saved = S.onServer(), dirty = S.edited(), name = P.build.name;
      const line = (url) => h('div.share-row', h('input.input', { value: url, readonly: true, onfocus: (e) => e.target.select() }), h('button.btn.sm' + (url === long ? '' : '.primary'), { onclick: () => copy(url) }, 'Copy'));
      const go = async (e) => {
        e.target.disabled = true;
        S.save();
        await P.cloud.flush();
        saved || S.onServer() ? draw() : (e.target.disabled = false);
        afterSave();
      };
      body.replaceChildren(h('div',
        h('b', 'Link build'),
        saved ? [h('p.muted.sm', 'Người mở luôn thấy bản lưu mới nhất trong danh sách chung.'), line(S.shortUrl())] : null,
        !saved || dirty ? h('div.share-save', h('span.c-warn.sm', saved ? 'Bạn đang có sửa đổi chưa lưu, link đang là bản lưu lần trước.' : '"' + name + '" chưa có trong danh sách chung. Lưu để lấy link.'),
          h('button.btn.sm.primary', { onclick: go }, saved ? 'Lưu bản mới nhất' : 'Lưu và lấy link')) : null,
        h('b', 'Link cố định'),
        h('p.muted.sm', 'Link dài, chứa luôn build đang mở. Không ai sửa hay xoá được, không cần máy chủ.'), line(long)));
    };
    draw();
    P.modal('Share build', body, { footer: (close) => [h('span.grow'), h('button.btn.ghost', { onclick: close }, 'Đóng')] });
  }

  // Danh sách build chung, chia theo class
  let listCls = ''; // class đang lọc ('' = tất cả)
  let listSeason = ''; // season đang lọc ('' = tất cả, 0 = chưa rõ)
  const seasonName = (n) => (n ? 'S' + n : 'Chưa rõ season');
  function myBuilds() {
    const body = h('div.builds');
    let note = 'Đang tải danh sách…', err = false, busy = false;
    const act = (fn) => async () => { // 1 thao tác 1 lúc
      if (busy) return;
      busy = true;
      try { await fn(); } catch (e) { P.toast('Không được: ' + e.message, 'err'); } finally { busy = false; }
      if (body.isConnected) draw();
    };
    // bấm vào build là mở; nút trong dòng chỉ làm việc của nó
    const openIt = (it) => act(async () => { await P.store.open(it.id); close(); })();
    const row = (it) => h('div.build-item' + (it.id === P.store.currentId ? '.on' : ''), { role: 'button', tabIndex: 0, title: 'Mở build này',
      onclick: (e) => { if (!e.target.closest('button')) openIt(it); }, onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openIt(it); } },
      h('b.build-name', { title: it.name || 'Build' }, it.name || 'Build'),
      h('span.build-meta', { title: 'Lưu lúc ' + new Date(it.updated).toLocaleString('vi-VN') }, it.remote && !it.dirty ? null : h('span.c-warn', (it.dirty ? 'chưa đưa lên được' : 'chỉ có trên máy này') + ' · '),
        seasonName(it.season) + ' · ' + new Date(it.updated).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })),
      it.remote && !it.dirty ? null : h('button.btn.sm', { title: 'Đưa vào danh sách chung, ai mở trang cũng thấy', onclick: act(() => P.cloud.push([it.id])) }, 'Đưa lên'),
      h('button.btn.ghost.sm', { onclick: act(async () => { if (confirm('Xoá "' + it.name + '"?' + (it.remote ? ' Build sẽ mất khỏi danh sách chung của mọi người.' : ''))) await P.store.remove(it.id); }) }, 'Xoá'));
    const draw = () => {
      const every = P.store.all(), seasons = [...new Set(every.map((x) => x.season || 0))].sort((a, b) => b - a);
      if (!seasons.includes(listSeason)) listSeason = '';
      const all = every.filter((x) => listSeason === '' || (x.season || 0) === listSeason), groups = P.CLASSES.map((c) => [c, all.filter((x) => x.cls === c.id)]).filter(([, l]) => l.length);
      if (!groups.some(([c]) => c.id === listCls)) listCls = '';
      const chip = (id, name, n) => h('button.btn.sm' + (listCls === id ? '.primary' : ''), { onclick: () => { listCls = id; draw(); } }, name + ' (' + n + ')');
      const sChip = (n, name, k) => h('button.btn.sm' + (listSeason === n ? '.primary' : ''), { onclick: () => { listSeason = n; draw(); } }, name + ' (' + k + ')');
      const top = (P.$('.build-list', body) || {}).scrollTop || 0;
      body.replaceChildren(
        h('div.build-cls.build-season', sChip('', 'Mọi season', every.length), seasons.map((n) => sChip(n, seasonName(n), every.filter((x) => (x.season || 0) === n).length))),
        h('div.build-cls', chip('', 'Tất cả', all.length), groups.map(([c, l]) => chip(c.id, c.name, l.length))),
        h('div.build-list', groups.filter(([c]) => !listCls || c.id === listCls).map(([c, l]) => [h('div.build-head', h('span.cb-class.c-' + c.id), h('b', c.name), h('span.build-count', String(l.length))), l.map(row)]),
          all.length || !P.cloud.rows() ? null : h('div.muted', 'Chưa có build nào.')),
        h('p.sm.' + (err ? 'c-warn' : 'muted'), { style: { margin: '10px 0 0' } }, note));
      const ul = P.$('.build-list', body); ul.scrollTop = top; // xoá / tải lại không nhảy về đầu
    };
    const close = P.modal('Danh sách build', body, {
      footer: (close) => [
        h('button.btn', { onclick: () => { close(); P.store.currentId = null; P.setBuild(P.newBuild(P.build.cls)); } }, '+ Build mới'),
        h('span.grow'),
        h('button.btn.ghost', { onclick: close }, 'Đóng'),
      ],
    });
    draw();
    P.cloud.flush().then(() => P.cloud.load()).then(
      () => { note = 'Danh sách chung: ai mở trang cũng xem, sửa và xoá được. Build quan trọng nên Export để giữ riêng.'; },
      (e) => { note = 'Chưa tải được danh sách chung: ' + e.message + '. Đang hiện build trên máy này.'; err = true; },
    ).then(() => { if (body.isConnected) draw(); });
  }

  // ---------- render ----------
  // Vẽ lại (bấm Lưu, sửa build…) giữ vị trí cuộn của cột phải (Contents / Stats) và cột phải Paragon — không nhảy lên đầu
  const SCROLL = ['.side-col .side-scroll', '.side-col .st-list', '.pg-side', '.d4t-ParagonSummary .d4t-body'];
  function keepScroll() {
    const top = SCROLL.map((q) => { const el = P.$(q); return el ? el.scrollTop : 0; });
    return () => SCROLL.forEach((q, i) => { const el = P.$(q); if (el && top[i]) el.scrollTop = top[i]; });
  }

  // Tick 1 ô trong Damage Modifiers / Calculations: nội dung phía trên có thể cao thêm / thấp đi → cuộn bù để dòng vừa tick đứng yên trên màn hình
  const rowOf = (el) => el.closest('tr, .sk-line') || el;
  const rowName = (r) => (r.dataset.id || ((P.$('.dm-name', r) || (r.cells || [])[0] || r).textContent));
  const rowsIn = (body, r) => P.$$(r.matches('tr') ? 'tr' : '.sk-line', body).filter((x) => rowName(x) === rowName(r));
  let ticked = null;
  document.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const id = ['dmg', 'calc', 'dr'].find((k) => bodies[k] && bodies[k].contains(e.target));
    if (!id) return;
    const row = rowOf(e.target);
    ticked = { id, row, nth: rowsIn(bodies[id], row).indexOf(row), top: row.getBoundingClientRect().top };
    setTimeout(() => { ticked = null; }, 0);
  }, true);
  function holdRow() {
    if (!ticked || ticked.row.isConnected) return;
    const same = rowsIn(bodies[ticked.id], ticked.row), row = same[ticked.nth] || same[0];
    if (!row) return;
    window.scrollBy({ top: row.getBoundingClientRect().top - ticked.top, behavior: 'instant' });
    const box = P.$('input[type=checkbox]', row);
    if (box) box.focus({ preventScroll: true }); // bấm phím cách tiếp vẫn đúng dòng
  }

  let rendering = false;
  function renderAll() {
    if (rendering) return;
    rendering = true;
    try {
      P.hideTip();
      const app = P.$('#app');
      const y = window.scrollY, restore = keepScroll();
      if (!P.data()) {
        app.replaceChildren(h('div.page', classBar(), h('div.panel.notice.big',
          h('b', 'Chưa có data cho class "' + P.build.cls + '".'),
          h('p', 'Chạy ', h('code', 'go run tools/build-data.go'), ' ở thư mục gốc repo để sinh ', h('code', 'data/' + (window.D4DATA_VERSION || '<version>') + '/' + P.build.cls + '.js'), '.'))));
        return;
      }
      sideEl = h('aside.side-col', sidebar());
      app.replaceChildren(h('div.page',
        // hero + thanh class nằm trong cột trái → cột phải (Contents, Stats, Profile) bắt đầu từ đầu trang và luôn đứng yên khi cuộn
        h('div.layout',
          h('main.main-col', hero(), classBar(), tabCard(), SECTIONS.filter((s) => !TABS.includes(s.id)).map(section)),
          sideEl)));
      window.scrollTo(0, y);
      fitNow(); // đo chiều cao cột phải trước, không thì vị trí cuộn gần cuối bị cắt
      restore();
      if (P.dmgNow) P._lastDmg = P.dmgNow(); // mốc so sánh % sát thương (mở / đổi build)
    } finally {
      rendering = false;
    }
  }

  function renderPart(what) {
    const list = AFFECTS[what];
    if (!list || !sideEl) return renderAll();
    P.hideTip();
    const restore = keepScroll();
    list.forEach((id) => {
      if (id === 'side') { sideEl.replaceChildren(...sidebar()); return; }
      const sec = SECTIONS.find((s) => s.id === id);
      if (sec && bodies[id] && visible(id)) sec.render(bodies[id]);
    });
    fitNow();
    restore();
    holdRow();
  }

  // Lưu tự động (localStorage + hash), gộp nhiều thay đổi liên tiếp
  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { P.store.autosave(); }, 300);
  }

  // % sát thương thay đổi sau mỗi lần sửa (mọi nguồn) — so với lần trước
  const trackDmg = (what) => {
    if (/^(paragon|skills)-/.test(what) || what === 'note' || !P.dmgNow || !P.data()) return;
    const last = P._lastDmg, now = P.dmgNow();
    if (last) P.showDmgChange(what, last, now);
    P._lastDmg = now;
  };
  P.on('build', () => { P.closeSheet(); opened.delete('note'); }); // ghi chú là của từng build; các mục khác giữ như đang xem
  P.on('store', () => afterSave());
  // quay lại tab / cửa sổ: xem server có bản mới không (cách nhau ít nhất 20 giây)
  let asked = Date.now();
  const ask = () => { if (document.visibilityState !== 'visible' || Date.now() - asked < 20000 || !P.build) return; asked = Date.now(); P.store.refresh(); };
  document.addEventListener('visibilitychange', ask);
  window.addEventListener('focus', ask);
  P.on('change', (what) => { trackDmg(what); renderPart(what); scheduleSave(); fitSide(); });

  // Cột phải (như maxroll đo --sb-dock-h): phần trên (Contents / Calculations / Stats) chỉ cao tới chỗ còn trống
  // phía trên Profile dock → dock dính đáy không bao giờ đè lên Stats. Đo lại khi cuộn / đổi cỡ / render.
  let fitRaf = 0;
  function fitSide() {
    cancelAnimationFrame(fitRaf);
    fitRaf = requestAnimationFrame(fitNow);
  }
  function fitNow() {
    const sc = sideEl && sideEl.querySelector('.side-scroll'), dock = sideEl && sideEl.querySelector('.dock');
    if (!sc || !dock) return;
    if (matchMedia('(max-width: 1100px)').matches) { sc.style.maxHeight = ''; return; }
    const GAP = 12;
    const r = sideEl.getBoundingClientRect();
    const top = Math.max(GAP, r.top);
    // dock dính đáy màn hình, nhưng cuộn tới cuối trang thì bị đáy cột phải đẩy lên → lấy đáy nào cao hơn
    const dockBottom = Math.min(innerHeight - GAP, r.bottom);
    sc.style.maxHeight = Math.max(160, dockBottom - dock.offsetHeight - GAP - top) + 'px';
  }
  window.addEventListener('scroll', fitSide, { passive: true });
  window.addEventListener('resize', fitSide);

  P.app = { render: renderAll, setTab, scrollTo: (id) => { if (TABS.includes(id)) setTab(id); const el = P.$(TABS.includes(id) ? '#sec-build' : '#sec-' + id); if (el) el.scrollIntoView({ block: 'start' }); } };

  // Tải lại trang: về đúng chỗ đang xem. Nội dung do JS vẽ sau khi trang nạp nên trình duyệt không tự khôi phục được
  const SCROLL_KEY = 'd4planner.scroll';
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('pagehide', () => { try { sessionStorage.setItem(SCROLL_KEY, String(window.scrollY)); } catch (e) { /* */ } });
  function restoreScroll() {
    let y = 0;
    try { y = +sessionStorage.getItem(SCROLL_KEY) || 0; } catch (e) { /* */ }
    if (y) window.scrollTo({ top: y, behavior: 'instant' });
  }

  async function boot() {
    const fromHash = await P.store.loadFromHash(), link = P.store.idFromHash();
    const saved = P.store.loadAutosave(); // set currentId của build đang mở
    // Link ngắn của build khác build đang mở → tải từ danh sách chung; không được thì mở build đang có
    if (link && link !== P.store.currentId) {
      try { await P.store.open(link, true); restoreScroll(); P.cloud.flush(); return; } catch (e) { P.toast('Không mở được build trong link: ' + e.message, 'err'); }
    }
    // Link khác build đang mở → coi là build mới chưa lưu
    if (fromHash && JSON.stringify(fromHash) !== JSON.stringify(saved)) P.store.currentId = null;
    // build dùng version data khác bản đang nạp → tải lại với version của build (link share của season cũ)
    if (P.ensureDataVersion(fromHash || saved)) return;
    try {
      const b = fromHash || saved || P.newBuild('rogue');
      await window.D4READY(b.cls);
      P.setBuild(b);
      restoreScroll();
      P.cloud.flush().then(() => P.store.refresh(true));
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
      h('p', 'Thử tải lại không dùng cache (Ctrl+Shift+R / Cmd+Shift+R). Nếu vẫn lỗi, mở build mới — build đã lưu trong "Danh sách build" không bị xoá.'),
      h('button.btn.primary', { onclick: () => { location.hash = ''; P.store.currentId = null; try { localStorage.removeItem('d4planner.current'); } catch (x) { /* */ } location.reload(); } }, 'Mở build mới')));
  }
  window.addEventListener('hashchange', () => { if (/^#(id|b)=/.test(location.hash)) location.reload(); }); // dán link khác vào tab đang mở
  window.addEventListener('error', (ev) => { if (!P.build) showBootError(ev.error || ev.message); });
  document.addEventListener('DOMContentLoaded', () => boot().catch(showBootError));
})(window.P);
