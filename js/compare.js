/* compare.js — tab "Compare Build": so sánh 2 build chọn trong Danh sách build, từ file JSON (Export) hoặc build đang mở.
 * Mỗi bên là bản sao riêng (lưu localStorage), không đụng build đang mở. Số liệu lấy từ chính các hàm của trang
 * (P.dmgNow, P.sideStats, P.calc…) chạy trên bản sao đó qua within(). Cột cuối = B so với A. */
(function (P) {
  'use strict';
  const { h } = P;
  const KEY = 'd4planner.compare';
  const NAME = ['A', 'B'];
  let side = null;       // [{ file, build, id, updated } | null, …]; id + updated: chỉ có khi chọn từ Danh sách build
  let skill = null;      // skill đang xem chi tiết rổ (null = tự chọn)
  let onlyDiff = true;
  let root = null;

  const ok = (b) => !!b && Array.isArray(b.variants) && b.variants.length > 0 && P.CLASSES.some((c) => c.id === b.cls);
  function load() {
    if (side) return;
    side = [null, null];
    try { (JSON.parse(localStorage.getItem(KEY)) || []).slice(0, 2).forEach((s, i) => { if (s && ok(s.build)) side[i] = { file: String(s.file || ''), build: s.build, id: s.id, updated: s.updated }; }); } catch (e) { /* */ }
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(side)); } catch (e) { /* hết chỗ: chỉ giữ trong phiên */ } };

  // chạy fn với build b như thể đang mở (không phát sự kiện, không lưu)
  function within(b, fn) {
    const keep = P.build;
    P.build = b;
    try { return fn(P.variant(), P.data()); } finally { P.build = keep; }
  }

  async function put(i, file, build, from) {
    if (!(window.D4DATA || {})[build.cls]) await window.D4READY(build.cls);
    side[i] = { file, build: P.normalizeBuild(P.clone(build)), ...from };
  }
  // ---------- chọn trong Danh sách build (chung + chỉ có trên máy này) ----------
  async function pick(i, id) {
    const it = P.store.all().find((x) => x.id === id);
    if (!it) return;
    const turn = turns[i] = {}; // chọn tiếp khi build trước chưa tải xong → chỉ lấy lần cuối
    try {
      const b = it.data || (await P.cloud.get(id)).data; // it.data: bản trên máy này
      if (!ok(b)) throw new Error('build này bị hỏng');
      if (!(window.D4DATA || {})[b.cls]) await window.D4READY(b.cls);
      if (turns[i] !== turn) return;
      const o = side[1 - i];
      if (o && o.build.cls !== b.cls) { side[1 - i] = null; P.toast(`Đã bỏ "${o.build.name}" vì khác class`, 'warn'); }
      await put(i, id, b, { id, updated: it.updated });
      skill = null;
      save();
    } catch (e) { P.toast('Không lấy được build: ' + e.message, 'err'); }
    draw();
  }
  const turns = [null, null];
  function picker(i) {
    const s = side[i], o = side[1 - i], all = P.store.all();
    // bên A chọn class nào cũng được; bên B chỉ hiện build cùng class với A
    const show = P.CLASSES.filter((c) => !(i && o) || c.id === o.build.cls).map((c) => [c, all.filter((x) => x.cls === c.id)]).filter(([, l]) => l.length);
    const cur = s && s.id && show.some(([, l]) => l.some((x) => x.id === s.id)) ? s.id : '';
    const hint = listing && !P.cloud.rows() ? 'Đang tải danh sách…' : show.length ? 'Chọn từ danh sách build…' : 'Danh sách chưa có build cùng class';
    return h('select.input.sm.cp-pick', { title: 'Chọn build trong Danh sách build', onchange: (e) => pick(i, e.target.value) },
      h('option', { value: '', disabled: true, selected: !cur }, hint),
      show.map(([c, l]) => h('optgroup', { label: c.name }, l.map((x) => h('option', { value: x.id, selected: x.id === cur }, `${x.name || 'Build'} · ${x.season ? 'S' + x.season + ' · ' : ''}${x.id}`)))));
  }
  // mở tab: tải danh sách mới nhất; build đang so mà vừa có bản lưu mới thì lấy lại
  let listing = false;
  async function sync() {
    if (listing) return;
    listing = true;
    let fail = false;
    try { await P.cloud.load(); } catch (e) { fail = true; }
    listing = false;
    if (fail) P.toast('Chưa tải được danh sách chung, chỉ chọn được build trên máy này', 'warn');
    if (!root || !root.isConnected) return;
    const rows = P.store.all();
    const old = side.map((s, i) => [s, i]).filter(([s]) => { const r = s && s.id && rows.find((x) => x.id === s.id); return r && r.updated !== s.updated; });
    for (const [s, i] of old) await pick(i, s.id);
    if (!old.length) draw();
  }

  // 1 file → vào bên i; chọn 2 file cùng lúc → file đầu vào i, file sau vào bên kia
  function upload(i) {
    const input = h('input', { type: 'file', accept: '.json,application/json', multiple: true });
    input.onchange = async () => {
      for (const [k, f] of [...input.files].slice(0, 2).entries()) {
        try {
          const o = JSON.parse(await f.text()), b = o && (o.build || o);
          if (!ok(b)) throw new Error('not a build');
          await put(k ? 1 - i : i, f.name, b);
        } catch (e) { P.toast(`"${f.name}" không phải file build`, 'err'); }
      }
      skill = null;
      save(); draw();
    };
    input.click();
  }

  // ---------- đọc 1 build thành dữ liệu để so ----------
  const text = (html) => P.plain(html).replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const barOf = (b) => within(b, (v) => P.dmgNow(v));
  function read(b) {
    return within(b, (v, d) => {
      const o = { now: null, stats: [], gear: {}, skills: {}, bar: [], boards: {}, tal: [], mech: [], merc: [], points: 0 };
      if (skill && (v.skills.bar || []).includes(skill)) v.calc = Object.assign({}, v.calc, { skill });
      o.now = P.dmgNow(v);
      P.$$('.st-sec', P.sideStats()).forEach((sec) => P.$$('li', sec).forEach((li) => {
        const [n, x] = [li.children[0].textContent, li.children[1].textContent];
        o.stats.push([sec.querySelector('h3').textContent, n, x]);
      }));
      // trang bị
      Object.entries(v.gear).forEach(([slot, g]) => {
        const it = g && P.itemInfo(g, slot);
        if (!it) return;
        const il = P.calc.itemLines(slot, g, d);
        const lines = [...il.affixes, ...il.tempers, ...il.transfig].map((l) => text(l.text) + (l.greater && l.kind === 'affix' ? ' ★' : '') + (l.upgrade ? ' ◆' : ''));
        if (it.a2) lines.push(it.a2.name);
        if (P.talisman.horadricOf(g)) lines.push(text(P.calc.horadricText(slot, g, d)));
        (g.gems || []).forEach((id) => { const x = (d.gems || {})[id] || (d.runes || {})[id]; if (x) lines.push('◇ ' + x.name); });
        o.gear[slot] = { name: it.name, icon: it.icon, cls: 'r-' + it.rarity + '-c', sub: it.sub, lines, tip: () => within(b, () => P.itemTooltip(slot, g)) };
      });
      // skill: điểm + upgrade
      const rb = P.calc.collect(v, d).rankBonus, tree = (d.skillTree || {}).nodes || [];
      tree.forEach((n, i) => {
        const r = v.skills.tree[i], s = n.power && d.skills[n.power];
        if (!(r > 0) || !s) return;
        const e = o.skills[s.id] = o.skills[s.id] || { name: s.name, icon: P.calc.skillIcon(s, v, d), pts: 0, rank: P.calc.rankFor(s, v, d, rb).total, lines: [], tip: () => within(b, () => P.skillTip(s.id)) };
        if (n.kind === 'mod') e.lines.push(((s.mods || []).find((m) => m.key === n.mod) || { name: n.mod }).name);
        else e.pts = r;
        o.points += r;
      });
      o.bar = v.skills.bar.filter(Boolean).map((id) => (d.skills[id] || { name: id }).name);
      // paragon
      const pd = d.paragon || {};
      o.pg = P.paragon.spent();
      v.paragon.boards.forEach((x, i) => {
        const def = (pd.boards || {})[x.id], g = x.glyph && (pd.glyphs || {})[x.glyph];
        o.boards[def ? def.name : x.id] = { order: i + 1, glyph: g ? g.name : '', pts: (x.alloc || []).length };
      });
      // talisman
      const T = P.talisman, one = (def, x) => ({ name: def.name, icon: def.icon, lines: T.lines(def, x).map((l) => text(l.text)) });
      if (v.talisman.seal && d.seals && d.seals[v.talisman.seal.id]) o.tal.push(one(d.seals[v.talisman.seal.id], v.talisman.seal));
      v.talisman.charms.forEach((c) => { const def = c && (d.charms || {})[c.id]; if (def) o.tal.push(one(def, c)); });
      // cơ chế class + mercenary
      const sel = ((v.mechanic || {}).sel) || [];
      ((d.mechanic || {}).groups || []).forEach((g) => [g, ...(g.items || []), ...(g.types || []).flatMap((t) => t.items || [])].forEach((x) => { if (sel.includes(x.id)) o.mech.push(x.name); }));
      o.merc = P.merc.names ? P.merc.names(v.mercenary) : [];
      return o;
    });
  }

  // ---------- hiển thị ----------
  const num = (t) => { const m = String(t).replace(/[,+×s/]/g, '').match(/^-?[\d.]+/); return m ? parseFloat(m[0]) : NaN; };
  const pctEl = (b, a) => {
    if (!(a > 0) && !(b > 0)) return '';
    if (!(a > 0)) return h('b.up', 'mới');
    const x = P.dmgPct(b, a);
    return h('b' + (Math.abs(x) < 0.0005 ? '' : x > 0 ? '.up' : '.down'), P.fmtPct(x));
  };
  const row = (label, a, b, d, cls) => h('div.cp-row' + (cls || ''), h('div.cp-l', label), h('div.cp-c', a == null || a === '' ? h('span.cp-no', '—') : a), h('div.cp-c', b == null || b === '' ? h('span.cp-no', '—') : b), h('div.cp-d', d || ''));
  const group = (title, rows) => {
    rows = rows.filter(Boolean);
    return h('div.cp-sec', h('h3', title), rows.length ? rows : h('div.cp-same', 'Giống nhau'));
  };
  const bg = (icon) => (icon && P.hasIcon(icon) ? { backgroundImage: `url(${P.iconUrl(icon)})` } : {});
  // ô 1 món / skill / charm: dòng nào bên kia không có thì tô sáng
  function cell(x, other) {
    if (!x) return null;
    const rest = other ? other.lines.slice() : [];
    const el = h('div.cp-item', h('span.cp-ic', { style: bg(x.icon) }), h('div.cp-it',
      h('div.cp-nm' + (x.cls ? '.' + x.cls : '') + (other && other.name === x.name ? '' : '.diff'), x.name), x.sub ? h('div.cp-sub' + (x.pts != null && other && other.sub !== x.sub ? '.diff' : ''), x.sub) : null,
      x.lines.map((l) => { const k = rest.indexOf(l); if (k >= 0) rest.splice(k, 1); return k >= 0 && onlyDiff && x.pts != null ? null : h('div.cp-line' + (k >= 0 ? '' : '.diff'), l); }))); // skill: upgrade giống nhau thì ẩn
    if (x.tip) P.tip(el, x.tip);
    return el;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pair = (label, a, b) => ((a || b) && !(onlyDiff && same(a, b)) ? row(label, cell(a, b), cell(b, a)) : null);

  function damage(A, B) {
    const ids = [...new Set([...Object.keys(A.now.all), ...Object.keys(B.now.all)])];
    return group('Sát thương từng skill trên thanh skill (đòn trực tiếp tính Crit, trừ build DoT)', ids.map((id) => {
      const a = A.now.all[id], b = B.now.all[id];
      if (onlyDiff && a && b && Math.abs(a.total - b.total) < 1e-6) return null;
      return row((a || b).name, a && P.fmtDmg(a.total), b && P.fmtDmg(b.total), a && b ? pctEl(b.total, a.total) : '', '.big');
    }));
  }
  function pools(A, B) {
    const fa = A.now.F, fb = B.now.F, rows = [];
    if (!A.now.id || !B.now.id) return null;
    const pc = (x, mul) => (x == null ? null : (mul ? 'x' : '+') + String(+(x * 100).toFixed(1)) + '%');
    [...new Set([...Object.keys(fa), ...Object.keys(fb)])].forEach((k) => {
      const a = fa[k], b = fb[k], f = a || b, ot = (k.match(/^o:(.*):[^:]+$/) || [])[1];
      const eq = a && b && Math.abs(a.k - b.k) < 1e-9;
      if (!eq || !onlyDiff) rows.push(row((ot && f.label !== ot && !f.label.endsWith(ot) ? ot + ' · ' : '') + f.label, a && P.poolText(a), b && P.poolText(b), a && b ? pctEl(b.k, a.k) : ''));
      // Additive / Multiplicative: từng nguồn khác nhau (Overtime dùng cùng nguồn với Hit → chỉ ghi 1 lần)
      if (!f.parts || (ot && fa['h:' + k.split(':').pop()] && fb['h:' + k.split(':').pop()])) return;
      const pa = (a && a.parts) || {}, pb = (b && b.parts) || {}, mul = /:ind$/.test(k);
      [...new Set([...Object.keys(pa), ...Object.keys(pb)])].forEach((n) => {
        if (onlyDiff && Math.abs((pa[n] || 0) - (pb[n] || 0)) < 1e-9) return;
        rows.push(row(n, pc(pa[n], mul), pc(pb[n], mul), '', '.sub'));
      });
    });
    const title = A.now.id === B.now.id ? 'Vì sao: các rổ nhân của ' + A.now.skill : `Các rổ nhân: ${A.now.skill} (A) và ${B.now.skill} (B)`;
    return group(title, rows);
  }
  function stats(A, B) {
    const get = (X) => new Map(X.stats.map(([s, n, x]) => [s + '|' + n, x]));
    const a = get(A), b = get(B);
    const by = new Map();
    [...new Set([...a.keys(), ...b.keys()])].forEach((k) => {
      const [s, n] = k.split('|'), x = a.get(k), y = b.get(k);
      if (onlyDiff && x === y) return;
      const nx = num(x == null ? 0 : x), ny = num(y == null ? 0 : y), df = ny - nx, unit = /%$/.test(x || y) ? '%' : '';
      const dt = Number.isFinite(df) && Math.abs(df) > 1e-9 ? h('b' + (df > 0 ? '.up' : '.down'), (df > 0 ? '+' : '−') + Math.abs(df).toLocaleString('en-US', { maximumFractionDigits: 2 }) + unit) : '';
      if (!by.has(s)) by.set(s, []);
      by.get(s).push(row(n, x, y, dt));
    });
    return group('Chỉ số', [...by].flatMap(([s, rows]) => [h('div.cp-h', s), ...rows]));
  }
  function build(A, B, cls) {
    const list = (x) => (x.length ? x.join(', ') : '');
    const line = (label, a, b, d) => (onlyDiff && a === b ? null : row(label, a, b, d));
    const S = (c) => { const s = P.SLOTS[c] || P.SLOTS.rogue; return [...s.left, ...s.right].filter(Boolean); };
    const slots = [...new Set([...S(cls[0]), ...S(cls[1])])];
    const skills = [...new Set([...Object.keys(A.skills), ...Object.keys(B.skills)])];
    const sk = (x) => x && Object.assign({}, x, { sub: `${x.pts} điểm · rank ${x.rank}` });
    const boards = [...new Set([...Object.keys(A.boards), ...Object.keys(B.boards)])];
    const bd = (x) => x && `Board ${x.order} · ${x.pts} điểm${x.glyph ? ' · ' + x.glyph : ''}`;
    // charm: ghép cùng tên trước, còn lại xếp theo thứ tự
    const rest = B.tal.slice(), tal = A.tal.map((a) => { const k = rest.findIndex((b) => b.name === a.name); return [a, k >= 0 ? rest.splice(k, 1)[0] : null]; });
    tal.forEach((p) => { if (!p[1] && rest.length) p[1] = rest.shift(); });
    rest.forEach((b) => tal.push([null, b]));
    return [
      group('Trang bị', slots.map((s) => pair(P.slotLabel(s), A.gear[s], B.gear[s]))),
      group('Talisman', tal.map(([a, b], i) => pair(i ? 'Charm' : 'Seal', a, b))),
      group('Skill', [line('Thanh skill', list(A.bar), list(B.bar)), line('Tổng điểm', String(A.points), String(B.points)),
        ...skills.map((id) => pair((A.skills[id] || B.skills[id]).name, sk(A.skills[id]), sk(B.skills[id]))), line('Cơ chế class', list(A.mech), list(B.mech))]),
      group('Paragon', [line('Tổng điểm', String(A.pg), String(B.pg)), ...boards.map((n) => line(n, bd(A.boards[n]), bd(B.boards[n])))]),
      group('Mercenary', [line('Lính thuê', list(A.merc), list(B.merc))]),
    ];
  }

  function head(i) {
    const s = side[i], cls = s && P.CLASSES.find((c) => c.id === s.build.cls);
    const btns = h('div.cp-btns',
      h('button.btn.sm' + (s ? '' : '.primary'), { onclick: () => upload(i) }, '⬆ Tải file JSON'),
      h('button.btn.sm', { title: 'Lấy bản sao build đang mở', onclick: async () => { await put(i, 'build đang mở', P.build); skill = null; save(); draw(); } }, 'Dùng build đang mở'),
      s ? h('button.btn.sm', { title: 'Mở build này để sửa', onclick: () => {
        if (!confirm(`Mở "${s.build.name}"? Build đang mở sẽ bị thay (bản đã lưu không mất).`)) return;
        P.store.currentId = null;
        P.setTab('gear');
        P.setBuild(P.clone(s.build));
      } }, 'Mở') : null,
      s ? h('button.btn.ghost.sm', { title: 'Bỏ build này', onclick: () => { side[i] = null; skill = null; save(); draw(); } }, '✕') : null);
    return h('div.cp-side.cp-' + NAME[i], h('div.cp-who', h('span.cp-tag', NAME[i]),
      s ? h('span.cb-class.c-' + s.build.cls) : null,
      h('div.grow', h('b', s ? s.build.name : 'Build ' + NAME[i]), h('div.cp-sub', s ? `${cls.name} · ${s.file}` : 'Chưa chọn'))), picker(i), btns);
  }

  function draw() {
    if (!root) return;
    load();
    P.hideTip();
    // tải lại trang: data của class khác build đang mở còn đang nạp → chờ rồi vẽ
    const miss = side.filter((s) => s && !(window.D4DATA || {})[s.build.cls]);
    if (miss.length) {
      root.replaceChildren(h('div.muted', 'Đang tải data…'));
      Promise.all(miss.map((s) => window.D4READY(s.build.cls))).then(() => {
        side = side.map((s) => (s && (window.D4DATA || {})[s.build.cls] ? s : null)); // data không tải được → bỏ bên đó
        draw();
      });
      return;
    }
    const body = [h('div.cp-head', head(0), head(1))];
    if (side[0] && side[1]) {
      const [a, b] = side.map((s) => s.build);
      // skill xem chi tiết: có trên cả 2 thanh skill (ưu tiên skill A đang tính)
      const na = barOf(a), nb = barOf(b), both = Object.keys(na.all).filter((id) => nb.all[id]);
      if (!both.includes(skill)) skill = both.includes(na.id) ? na.id : both[0] || null;
      const A = read(a), B = read(b);
      if (A.now.id && A.now.id === B.now.id) {
        const x = A.now.total, y = B.now.total, top = Math.max(x, y) || 1;
        body.push(h('div.cp-sum',
          h('div.cp-sumh', 'Sát thương ', both.length > 1 ? h('select.input.sm', { title: 'Skill so sánh', onchange: (e) => { skill = e.target.value; draw(); } }, both.map((id) => h('option', { value: id, selected: id === A.now.id }, na.all[id].name))) : h('b', A.now.skill),
            h('span.grow'), h('span', 'B so với A: '), pctEl(y, x)),
          [x, y].map((t, i) => h('div.cp-bar.cp-' + NAME[i], h('span.cp-tag', NAME[i]), h('div.cp-track', h('i', { style: { width: (t / top * 100).toFixed(1) + '%' } })), h('b', P.fmtDmg(t))))));
      } else body.push(h('div.cp-sum.muted', 'Hai build không có skill gây damage chung trên thanh skill, nên chỉ so chỉ số và đồ.'));
      body.push(h('label.cp-only', h('input', { type: 'checkbox', checked: onlyDiff, onchange: (e) => { onlyDiff = e.target.checked; draw(); } }), 'Chỉ hiện chỗ khác nhau'),
        h('div.cp-table', h('div.cp-row.cp-top', h('div.cp-l', ''), h('div.cp-c', h('span.cp-tag.cp-A', 'A'), a.name), h('div.cp-c', h('span.cp-tag.cp-B', 'B'), b.name), h('div.cp-d', 'B so với A')),
          damage(A, B), pools(A, B), stats(A, B), build(A, B, [a.cls, b.cls])));
    } else body.push(h('div.cp-hint', 'Chọn 2 build cùng class trong danh sách để so sánh, hoặc tải file JSON. File JSON lấy từ nút Export. Có thể chọn cùng lúc 2 file trong 1 lần tải.'));
    root.replaceChildren(h('div.cp', body));
  }

  P.renderCompare = (el) => {
    const first = !el.childElementCount; // vừa mở tab (app.js xoá DOM khi rời tab)
    root = el;
    if (first) sync();
    draw();
  };
})(window.P);
