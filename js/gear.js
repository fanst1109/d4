/* gear.js — section "Equipment" kiểu maxroll: paperdoll, tooltip item kiểu game,
 * dialog chọn/sửa item (Select · Edit · Aspect), thanh skill. */
(function (P) {
  'use strict';
  const { h } = P;

  const slotBase = (slot) => slot.replace(/\d+$/, '');
  const fits = (x, slot) => !x.slots || !x.slots.length || x.slots.includes(slot) || x.slots.includes(slotBase(slot));
  const img = (hash) => (P.hasIcon(hash) ? `url(${P.iconUrl(hash)})` : 'none');
  const bg = (hash) => ({ backgroundImage: img(hash) });

  // ---------- Picker dùng chung (skill, glyph…) ----------
  // items: [{ id, name, desc, sub, icon, cls }]
  P.picker = function picker(title, items, onPick, opts = {}) {
    let q = '';
    const list = h('div.pick-list');
    const count = h('span.muted');
    const render = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = items.filter((it) => {
        if (!words.length) return true;
        const hay = (it.name + ' ' + P.plain(it.desc) + ' ' + (it.sub || '')).toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      count.textContent = hits.length + ' kết quả';
      list.replaceChildren(...hits.slice(0, 300).map((it) => h('button.pick-item' + (it.cls ? '.' + it.cls : '') + (it.id === opts.current ? '.active' : ''), {
        onclick: () => { close(); onPick(it); },
      },
      P.icon(it.icon, it.name),
      h('div.pick-text',
        h('div.pick-name', it.name, it.sub ? h('span.pick-sub', it.sub) : null),
        it.desc ? h('div.pick-desc', { html: it.desc }) : null))));
      if (hits.length > 300) list.append(h('div.muted.center', 'Gõ thêm để lọc (đang hiện 300 đầu)'));
      if (!hits.length) list.append(h('div.muted.center', 'Không có kết quả'));
    };
    const search = h('input.input', { type: 'search', placeholder: 'Tìm theo tên hoặc mô tả…', oninput: (e) => { q = e.target.value; render(); } });
    const close = P.modal(title, h('div.picker', h('div.pick-bar', search, count), opts.extra || null, list), { wide: true });
    render();
  };

  // ---------- Data helpers ----------
  const D = () => P.data();
  const basesFor = (slot) => Object.values(D().bases || {}).filter((b) => fits(b, slot));
  const uniquesFor = (slot) => Object.values(D().uniques || {}).filter((u) => fits(u, slot)).sort((a, b) => a.name.localeCompare(b.name));
  const aspectsFor = (slot) => Object.values(D().aspects || {}).filter((a) =>
    (!a.classes || !a.classes.length || a.classes.includes(P.build.cls)) && fits(a, slot)).sort((a, b) => a.name.localeCompare(b.name));
  // Pool lựa chọn cho 1 slot. Datamine có nhiều bản cùng 1 dòng (CoreStat_, S04_, X2_…, mỗi bản
  // cho nhóm slot khác nhau): trong slot này, cùng dạng dòng → chỉ giữ bản giá trị lớn nhất.
  const shape = (t) => P.plain(t).replace(/[+\-]?\d[\d.,]*/g, '#').replace(/\s+/g, ' ').trim();
  const mag = (t) => Math.abs(P.calc.firstNumber(t));
  function poolFor(slot, kind) {
    const best = new Map();
    Object.values(D().affixes || {}).forEach((a) => {
      if ((a.kind || 'affix') !== kind || !fits(a, slot)) return;
      const k = shape(a.text), cur = best.get(k);
      if (!cur || mag(a.text) > mag(cur.text)) best.set(k, a);
    });
    return [...best.values()];
  }
  const defaultBase = (slot) => (basesFor(slot)[0] || {}).id || null;

  // Thông tin hiển thị của 1 món: tên, loại, hình, độ hiếm
  function info(g, slot) {
    const d = D();
    if (!g) return null;
    if (g.kind === 'unique') {
      const u = d.uniques[g.unique];
      return u ? { name: u.name, type: u.itemType, icon: u.icon, rarity: 'unique', sub: 'Mythic Unique ' + u.itemType, u } : null;
    }
    const b = d.bases[g.base] || d.bases[defaultBase(slot)];
    const a = g.aspect && d.aspects[g.aspect];
    const type = b ? b.itemType : slotBase(slot);
    return {
      // giống maxroll: món legendary hiện tên aspect rút gọn ("Imitated Imbuement")
      name: a ? a.name.replace(/^Aspect of (the )?/, '').replace(/ Aspect$/, '') : (b ? b.name : P.SLOT_LABEL[slot]),
      type, icon: b && b.icon, rarity: 'legendary', sub: 'Legendary ' + (type === 'Chest' ? 'Chest Armor' : type), b, a,
    };
  }

  const gemOf = (id) => (D().gems || {})[id] || null;
  const runeOf = (id) => (D().runes || {})[id] || null;
  // ô socket: gem hoặc rune → { icon, name }
  const sockOf = (id) => gemOf(id) || runeOf(id);

  // Runeword: 1 condition + 1 effect trong cùng món (như game / maxroll)
  function runeword(g) {
    const rs = (g.gems || []).map(runeOf).filter(Boolean);
    const c = rs.find((r) => r.kind === 'condition'), e = rs.find((r) => r.kind === 'effect');
    return c && e ? { c, e, times: Math.max(1, Math.ceil(e.offering / Math.max(1, c.offering))) } : null;
  }

  // ---------- Tooltip item kiểu game ----------
  const lineLi = (l) => `<li class="${l.cls}${l.ucls ? ' ' + l.ucls : ''}">${l.text}</li>`;

  P.itemTooltip = function itemTooltip(slot, g) {
    const it = info(g, slot);
    if (!it) return '';
    const rc = it.rarity === 'unique' ? 'r-unique-c' : 'r-legendary-c';
    const out = [`<div class="gtip tip-${it.rarity}"><div class="gtip-head"><div>`,
      `<div class="gtip-title ${rc}">${P.esc(it.name)}</div>`,
      `<div class="gtip-sub ${rc}">Ancestral ${P.talisman.horadricOf(g) ? 'Horadric ' : ''}${P.esc(it.sub)}</div>`,
      '<div class="gtip-ip">900 Item Power</div>',
      `<div class="gtip-ip">${P.calc.itemQuality(g, D())} Quality</div>`,
      `</div><div class="gtip-img" style="background-image:${img(it.icon)}"></div></div>`,
      '<div class="gtip-sep left"></div>'];
    // thuộc tính gốc (như maxroll): DPS + damage/hit + tốc độ · Armor · All Resist
    const bs = P.calc.baseStats(slot, g, D());
    const n0 = (x, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    if (bs.damage) out.push(`<div class="gtip-dps">${n0(Math.round(bs.damage.dps))} Damage Per Second</div>`,
      `<ul class="gtip-damage"><li>[${n0(bs.damage.min)} - ${n0(bs.damage.max)}] Damage per Hit</li><li>${n0(bs.damage.speed, 2)} Attacks per Second ${bs.damage.label}</li></ul>`);
    if (bs.armor) out.push(`<div class="gtip-armor">${n0(bs.armor)} Armor</div>`);
    if (bs.resist) out.push(`<div class="gtip-armor">${n0(bs.resist)} All Resist</div>`);
    const lis = [];
    const il = P.calc.itemLines(slot, g, D());
    [...il.affixes, ...il.tempers, ...il.transfig].forEach((l) => lis.push(lineLi(l)));
    if (g.kind === 'unique' && it.u.desc) lis.push(`<li class="l-mythic l-power mythic">${it.u.desc}</li>`);
    // aspect trên vũ khí 2 tay ×2, Amulet ×1.5 (FORMULA.md §6.1)
    if (g.kind === 'legendary' && it.a) lis.push(`<li class="l-star l-power">${P.calc.scaleAspectDesc(it.a.desc, P.calc.aspectFactor(slot, g, D()))}</li>`);
    // Horadric Aspect (Season 16): dòng seal "Set" (chỉ có tác dụng khi bộ ≥ 2 món) hoặc "+1 Set count" (Amulet / Ring)
    const hz = P.talisman.horadricOf(g);
    if (hz) lis.push(`<li class="l-star l-power${hz.set && hz.kind !== 'setcount' && !P.talisman.setActive(hz.set) ? ' l-off' : ''}">${hz.text}</li>`);
    if (lis.length) out.push('<ul>' + lis.join('') + '</ul>');
    const grp = P.calc.slotGroup(slot);
    const rw = runeword(g);
    (g.gems || []).forEach((id) => {
      const gem = gemOf(id), rune = runeOf(id);
      if (rune && rw && (rune === rw.e)) return; // runeword: hiện chung ở dòng condition
      let body;
      if (gem) body = gem.effects[grp] || P.esc(gem.name);
      else if (rune && rw && rune === rw.c) {
        body = `<div class="rw-name">${P.esc(rw.c.name)}${P.esc(rw.e.name)} (${rw.c.offering}/${rw.e.offering}) - ${P.esc(rw.c.phrase || '')} ${P.esc(rw.e.phrase || '')}</div>` +
          `<div>${rw.c.desc} <span class="muted">(${rw.times} ${rw.times > 1 ? 'times' : 'time'})</span></div><div>${rw.e.desc}</div>` +
          (rw.e.overflow ? `<div class="muted">(Overflow: ${P.esc(rw.e.overflow)})</div>` : '');
      } else if (rune) body = `<div class="rw-name">${P.esc(rune.name)} Rune</div><div>${rune.desc}</div>`;
      out.push(body
        ? `<div class="gtip-socket"><span class="s"><i style="background-image:${img((gem || rune).icon)}"></i></span><div>${body}</div></div>`
        : '<div class="gtip-socket empty"><span class="s"></span><div>Empty Socket</div></div>');
    });
    out.push('</div>');
    return out.join('');
  };

  function aspectTooltip(a) {
    return `<div class="gtip tip-legendary"><div class="gtip-title r-legendary-c">${P.esc(a.name)}</div><div class="gtip-sub r-legendary-c">Legendary Aspect${a.category ? ' · ' + P.esc(a.category) : ''}</div><div class="gtip-sep left"></div><ul><li class="l-star l-power">${a.desc}</li></ul></div>`;
  }
  function uniqueTooltip(u) {
    return P.itemTooltip((u.slots || [])[0] || 'Helm', { kind: 'unique', unique: u.id, affixes: [], tempers: [], transfig: [], gems: [], quality: P.calc.MAX_QUALITY });
  }

  // ---------- Ô trang bị ----------
  function slotCard(slot, right) {
    const g = P.variant().gear[slot];
    const it = info(g, slot);
    const sockets = it ? (g.gems || []) : [];
    const item = h('div.slot-item',
      it ? h('div.slot-frame.r-' + it.rarity) : null,
      it ? h('div.slot-image', { style: bg(it.icon) }) : h('div.slot-empty.e-' + slot),
      sockets.map((id) => h('div.slot-socket', id && sockOf(id) ? h('i', { style: bg(sockOf(id).icon) }) : null)));
    const open = () => P.itemDialog(slot);
    const el = h('div.slot' + (right ? '.right' : ''), { tabindex: 0, dataset: { slot }, onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); } },
      item,
      h('div.slot-info', it
        ? [h('div.slot-title.r-' + it.rarity, it.name), h('div.slot-sub', it.sub)]
        : h('div.slot-name', P.SLOT_LABEL[slot])));
    if (it) P.tip(el, () => P.itemTooltip(slot, g));
    return el;
  }

  // ---------- Combobox "Add Modifier" ----------
  // opts: { pool, taken: Set, group: bool (tempering → nhóm theo recipe), onPick(affix) }
  function comboPanel(opts, onClose) {
    let q = '';
    const list = h('div.cbx-list');
    const d = D();
    const draw = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = opts.pool.filter((a) => !opts.taken.has(a.id)).filter((a) => {
        const hay = ((a.name || '') + ' ' + P.plain(a.text) + ' ' + (a.recipe || '') + ' ' + (a.group || '')).toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      if (opts.group) hits.sort((a, b) => (a.group + a.recipe).localeCompare(b.group + b.recipe) || P.plain(a.text).localeCompare(P.plain(b.text)));
      else hits.sort((a, b) => P.plain(a.text).localeCompare(P.plain(b.text)));
      const rows = [];
      let lastHead = null;
      hits.forEach((a) => {
        if (opts.group) {
          const head = (a.group || '') + ' ' + (a.recipe || '');
          if (head !== lastHead) {
            lastHead = head;
            const gi = (d.temperGroups || {})[a.group];
            rows.push(h('div.cbx-group', h('span.ic', { style: bg(gi && gi.icon) }), head));
          }
        }
        rows.push(h('div.cbx-opt', { onclick: () => opts.onPick(a) },
          h('div.nm', a.name || P.plain(a.text).replace(/^[+\-x\d.,%\s]+/, '')),
          h('div', { html: opts.preview ? opts.preview(a) : a.text })));
      });
      list.replaceChildren(...(rows.length ? rows : [h('div.cbx-empty', 'Không có lựa chọn phù hợp')]));
    };
    const input = h('input.input', {
      type: 'search', placeholder: 'Tìm…', oninput: (e) => { q = e.target.value; draw(); },
      onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } },
    });
    draw();
    setTimeout(() => input.focus(), 0);
    return h('div.cbx-panel', input, list);
  }

  // ---------- Dialog item: Select · Edit · Aspect ----------
  P.itemDialog = function itemDialog(slot) {
    const v = P.variant();
    let g = v.gear[slot] ? P.clone(v.gear[slot]) : null;
    let tab = g ? 'edit' : 'select';
    let cat = null;          // loại item đang xem ở tab Select
    let aspCat = 'all';      // nhóm aspect ở tab Aspect
    let openSec = null;      // section đang mở combobox
    let dirty = false;

    const commit = () => { if (g) v.gear[slot] = P.clone(g); else delete v.gear[slot]; dirty = true; };
    const onKey = (e) => { if (e.key === 'Escape') { if (openSec) { openSec = null; draw(); } else close(); } };
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); P.hideTip(); if (dirty) P.changed('gear'); };

    const dlg = h('div.dlg', { role: 'dialog' });
    const wrap = h('div.modal-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } }, dlg);
    document.body.append(wrap);
    document.addEventListener('keydown', onKey);

    function itemTypes() {
      const types = new Map();
      basesFor(slot).forEach((b) => types.set(b.itemType, b.icon));
      uniquesFor(slot).forEach((u) => { if (!types.has(u.itemType)) types.set(u.itemType, u.icon); });
      return [...types.entries()];
    }

    function pickItem(kind, id) {
      const prev = g;
      const ng = P.newGear(kind);
      if (prev) ['affixes', 'tempers', 'transfig', 'gems', 'quality', 'horadric'].forEach((k) => { ng[k] = prev[k]; });
      if (kind === 'unique') delete ng.horadric; // Unique / Mythic không có Horadric Aspect
      if (kind === 'unique') {
        ng.unique = id;
        ng.affixes = []; ng.custom = false; // unique: mặc định các dòng cố định của item
      } else {
        ng.base = id;
        ng.aspect = prev && prev.kind === 'legendary' ? prev.aspect : null;
        if (prev && prev.kind === 'unique') ng.affixes = [];
      }
      const n = P.SLOT_SOCKETS[slot] || 0;
      ng.gems = prev ? (ng.gems || []).slice(0, n) : Array(n).fill(null); // món mới: đủ socket (như maxroll)
      g = ng;
      commit();
      tab = 'edit';
      draw();
    }

    // --- Select: danh sách item theo loại ---
    function selectTab() {
      const types = itemTypes();
      const curType = g && info(g, slot) ? info(g, slot).type : null;
      if (!cat || !types.some(([t]) => t === cat)) cat = curType || (types[0] || [])[0];
      let q = '';
      const list = h('div.sel-list');
      const rows = () => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        const all = [
          ...basesFor(slot).filter((b) => b.itemType === cat).map((b) => ({ kind: 'legendary', id: b.id, name: b.name, icon: b.icon, tp: 'Legendary' })),
          ...uniquesFor(slot).filter((u) => u.itemType === cat).map((u) => ({ kind: 'unique', id: u.id, name: u.name, icon: u.icon, tp: 'Mythic Unique', u })),
        ].filter((r) => words.every((w) => (r.name + ' ' + (r.u ? P.plain(r.u.desc) : '')).toLowerCase().includes(w)));
        list.replaceChildren(...all.map((r) => {
          const on = g && ((r.kind === 'unique' && g.unique === r.id) || (r.kind === 'legendary' && g.kind === 'legendary' && g.base === r.id));
          const row = h('div.sel-row.r-' + r.kind + (on ? '.on' : ''), { onclick: () => pickItem(r.kind, r.id) },
            h('span.ic', { style: bg(r.icon) }), h('span.nm', r.name), h('span.tp', r.tp));
          if (r.u) P.tip(row, () => uniqueTooltip(r.u));
          return row;
        }));
        if (!all.length) list.append(h('div.cbx-empty', 'Không có item'));
      };
      rows();
      return [
        h('div.sel-cats', types.map(([t, ic]) => h('button.sel-cat' + (t === cat ? '.on' : ''), { onclick: () => { cat = t; draw(); } }, h('span.ic', { style: bg(ic) }), t))),
        h('div.sel-main',
          h('div.sel-search', h('input.input', { type: 'search', placeholder: 'Search items…', oninput: (e) => { q = e.target.value; rows(); } })),
          list),
      ];
    }

    // --- Aspect: danh sách aspect theo nhóm ---
    function aspectTab() {
      const all = aspectsFor(slot);
      const cats = ['all', ...new Set(all.map((a) => a.category).filter(Boolean))];
      let q = '';
      const list = h('div.sel-list');
      const rows = () => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = all.filter((a) => (aspCat === 'all' || a.category === aspCat) &&
          words.every((w) => (a.name + ' ' + P.plain(a.desc)).toLowerCase().includes(w)));
        list.replaceChildren(...hits.map((a) => {
          const row = h('div.sel-row.r-legendary' + (g && g.aspect === a.id ? '.on' : ''), { onclick: () => { g.aspect = a.id; commit(); tab = 'edit'; draw(); } },
            h('span.ic.round', { style: bg(a.icon) }), h('span.nm', a.name), h('span.tp', a.category || ''));
          P.tip(row, () => aspectTooltip(a));
          return row;
        }));
        if (!hits.length) list.append(h('div.cbx-empty', 'Không có aspect'));
      };
      rows();
      return [
        h('div.sel-cats', cats.map((c) => h('button.sel-cat' + (c === aspCat ? '.on' : ''), { onclick: () => { aspCat = c; draw(); } }, c === 'all' ? 'All Aspects' : c))),
        h('div.sel-main',
          h('div.sel-search', h('input.input', { type: 'search', placeholder: 'Search aspects…', oninput: (e) => { q = e.target.value; rows(); } })),
          list),
      ];
    }

    // --- Edit: chi tiết món ---
    // Dòng modifier kiểu maxroll: bullet · text (giá trị đã nhân) · ★ Greater · ◆ Masterwork upgrade · ✕
    // Bấm vào text để đổi sang affix khác. Giá trị luôn max → không có ô nhập số.
    const ensureCustom = () => { // unique: lần đầu chỉnh → chép các dòng mặc định ra g.affixes
      if (g.kind === 'unique' && !g.custom) { g.affixes = P.calc.affixList(g, D()).map((l) => ({ ...l })); g.custom = true; }
    };

    function lineRow(key, arr, i, kind, line) {
      const l = arr[i];
      const q = P.calc.itemQuality(g, D());
      const canUp = kind !== 'transfig' && !line.def.nomod && q >= P.calc.MAX_QUALITY;
      const upOther = [...(g.affixes || []), ...(g.tempers || [])].some((x) => x !== l && x.upgrade);
      const repl = openSec === key + '#' + i;
      return h('div.ed-line' + (kind === 'transfig' ? '.transfig' : '') + (repl ? '.open' : ''),
        h('span.bul.' + line.cls.split(' ')[0]),
        h('div.txt.' + (line.ucls || 'u0'), { html: line.text, title: 'Bấm để đổi affix', onclick: () => { openSec = repl ? null : key + '#' + i; draw(); } }),
        h('div.ctl',
          kind === 'affix' ? h('button.buff.greater' + (l.greater ? '.on' : ''), {
            title: 'Greater Affix (+25%)', onclick: () => { ensureCustom(); g.affixes[i].greater = !g.affixes[i].greater; commit(); draw(); },
          }) : null,
          kind === 'temper' ? h('button.buff.greater.on.fixed', { title: 'Tempering luôn là Greater Affix (+25%)', disabled: true }) : null,
          canUp ? h('button.buff.upgrade' + (l.upgrade ? '.on' : ''), {
            title: upOther && !l.upgrade ? 'Mỗi món chỉ nâng cấp Masterwork 1 dòng — bấm để chuyển sang dòng này' : 'Masterwork upgrade (+50%) — cần Quality 25',
            onclick: () => {
              if (kind === 'affix') ensureCustom();
              const on = !l.upgrade;
              [...(g.affixes || []), ...(g.tempers || [])].forEach((x) => { delete x.upgrade; });
              if (on) (kind === 'affix' ? g.affixes[i] : arr[i]).upgrade = true;
              commit(); draw();
            },
          }) : null,
          h('button.x', { title: 'Bỏ', onclick: () => { if (kind === 'affix') ensureCustom(); (kind === 'affix' ? g.affixes : arr).splice(i, 1); openSec = null; commit(); draw(); } }, '✕')),
        repl ? h('div.ed-repl', comboPanel({
          pool: poolOf(kind), taken: new Set(arr.map((x) => x.id)), group: kind === 'temper', preview: previewOf(kind),
          onPick: (a) => { if (kind === 'affix') ensureCustom(); const tgt = kind === 'affix' ? g.affixes : arr; tgt[i] = { ...tgt[i], id: a.id }; openSec = null; commit(); draw(); },
        }, () => { openSec = null; draw(); })) : null);
    }

    // pool chọn affix: unique → dòng cố định của item trước, rồi pool của slot
    function poolOf(kind) {
      const pool = poolFor(slot, kind);
      if (kind === 'affix' && g.kind === 'unique') {
        const u = D().uniques[g.unique];
        return [...((u && u.lines) || []).map((l) => ({ ...l, name: (u.name + ' (cố định)') })), ...pool];
      }
      return pool;
    }
    // giá trị hiển thị trong danh sách chọn = giá trị sẽ có trên món này (đã nhân)
    const previewOf = (kind) => (a) => {
      const tmp = { ...g, affixes: [], tempers: [], transfig: [], custom: true };
      const lk = { affix: 'affixes', temper: 'tempers', transfig: 'transfig' }[kind];
      tmp[lk] = [{ id: a.id }];
      if (g.kind === 'unique') tmp.kind = 'unique';
      const one = P.calc.itemLines(slot, tmp, D())[lk][0];
      return one ? one.text : a.text;
    };

    function lineSection(key, kind, title, max, cls) {
      const il = P.calc.itemLines(slot, g, D());
      const lines = il[key];
      const arr = key === 'affixes' ? P.calc.affixList(g, D()) : (g[key] = g[key] || []);
      const pool = poolOf(kind);
      return h('div.ed-sec', { dataset: { sec: key } },
        h('div.ed-sec-head' + (cls ? '.' + cls : ''), title, h('span.lim', `${arr.length}/${max}`)),
        lines.map((line, i) => lineRow(key, arr, i, kind, line)),
        arr.length < max && pool.length
          ? (openSec === key
            ? comboPanel({
              pool, taken: new Set(arr.map((l) => l.id)), group: kind === 'temper', preview: previewOf(kind),
              onPick: (a) => {
                if (kind === 'affix') ensureCustom();
                (kind === 'affix' ? (g.affixes = g.affixes || []) : arr).push({ id: a.id });
                openSec = null; commit(); draw();
              },
            }, () => { openSec = null; draw(); })
            : h('div.ed-add', { onclick: () => { openSec = key; draw(); } }, 'Add Modifier'))
          : null,
        !pool.length ? h('div.muted.sm', { style: { padding: '8px 10px' } }, 'Không có lựa chọn cho slot này.') : null);
    }

    // Danh sách cho 1 socket (như maxroll): Ritual Runes · Invocation Runes · gem theo loại
    const GEM_ORDER = ['Amethyst', 'Emerald', 'Ruby', 'Topaz', 'Sapphire', 'Diamond', 'Skull'];
    function socketPanel(i, grp, onClose) {
      const d = D();
      let q = '';
      const list = h('div.cbx-list');
      const runes = Object.values(d.runes || {}).sort((a, b) => a.rarity - b.rarity || a.name.localeCompare(b.name));
      const gems = Object.values(d.gems || {});
      const groups = [
        ['Ritual Runes', runes.filter((r) => r.kind === 'condition')],
        ['Invocation Runes', runes.filter((r) => r.kind === 'effect')],
        ...GEM_ORDER.map((t) => [t, gems.filter((gm) => gm.id.includes(t))]),
      ];
      const rcls = (r) => (r.rarity >= 3 ? 'r-unique-c' : r.rarity >= 2 ? 'r-legendary-c' : r.rarity >= 1 ? 'r-rare-c' : '');
      const descOf = (x) => (x.effects ? x.effects[grp] || '' : `<span class="${x.kind === 'condition' ? 'c-runecond' : 'c-runeeff'}">${P.plain(x.desc)}</span>`);
      const draw = () => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        const rows = [];
        groups.forEach(([title, xs]) => {
          const hit = xs.filter((x) => words.every((w) => (x.name + ' ' + P.plain(descOf(x))).toLowerCase().includes(w)));
          if (!hit.length) return;
          rows.push(h('div.cbx-group', title));
          hit.forEach((x) => rows.push(h('div.cbx-opt.sock-opt' + (g.gems[i] === x.id ? '.on' : ''), { onclick: () => { g.gems[i] = x.id; onClose(); commit(); draw2(); } },
            h('span.sock-ic', { style: bg(x.icon) }),
            h('span.nm.' + (x.effects ? 'r-common-c' : rcls(x) || 'r-common-c'), x.name),
            h('span.ds', { html: descOf(x) }))));
        });
        list.replaceChildren(...(rows.length ? rows : [h('div.cbx-empty', 'Không có lựa chọn phù hợp')]));
      };
      const input = h('input.input', { type: 'search', placeholder: 'Tìm…', oninput: (e) => { q = e.target.value; draw(); },
        onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); draw2(); } } });
      draw();
      setTimeout(() => input.focus(), 0);
      return h('div.cbx-panel', input, list);
    }
    const draw2 = () => draw();

    // Mục Sockets như maxroll: "N Sockets" (chỉnh 0…max), mỗi socket 1 dòng, bấm để chọn gem / rune
    function socketSection(n, grp) {
      const rw = runeword(g);
      const setCount = (k) => {
        k = Math.max(0, Math.min(n, k));
        g.gems = g.gems.slice(0, k);
        while (g.gems.length < k) g.gems.push(null);
        commit(); draw();
      };
      return h('div.ed-sec.ed-sockets',
        // như maxroll (HoverNumber): số socket chỉnh bằng click trái +1, click phải / cuộn −1
        h('div.ed-sec-head.grey',
          h('span.sock-num', {
            title: `Số socket 0–${n}: click +1 · click phải −1 · cuộn chuột`,
            onclick: () => setCount(g.gems.length >= n ? 0 : g.gems.length + 1),
            oncontextmenu: (e) => { e.preventDefault(); setCount(g.gems.length - 1); },
            onwheel: (e) => { e.preventDefault(); setCount(g.gems.length + (e.deltaY < 0 ? 1 : -1)); },
          }, g.gems.length),
          'Sockets'),
        g.gems.map((id, i) => {
          const so = sockOf(id);
          const key = 'sock' + i;
          const row = h('div.ed-socket' + (so ? '' : '.empty') + (openSec === key ? '.open' : ''), { onclick: () => { openSec = openSec === key ? null : key; draw(); } },
            h('span.s' + (so ? '.full' : ''), { style: so ? bg(so.icon) : {} }),
            so
              ? h('div.sock-txt', h('span.nm.' + (gemOf(id) ? 'r-common-c' : 'r-legendary-c'), so.name), ' ',
                h('span', { html: gemOf(id) ? (so.effects[grp] || '') : so.desc }))
              : h('div.sock-txt.muted', 'Empty Socket'),
            so ? h('button.x', { title: 'Bỏ', onclick: (e) => { e.stopPropagation(); g.gems[i] = null; commit(); draw(); } }, '✕') : null,
            h('span.chev', openSec === key ? '▴' : '▾'));
          return [row, openSec === key ? socketPanel(i, grp, () => { openSec = null; }) : null];
        }),
        rw ? h('div.ed-rw', h('b', `${rw.c.name}${rw.e.name}`), ` — ${rw.c.phrase || ''} ${rw.e.phrase || ''} · Offering ${rw.c.offering}/${rw.e.offering} (kích hoạt ${rw.times} lần)`) : null);
    }

    // Horadric Aspect (Season 16, chỉ đồ Legendary) — như maxroll C7()
    function horadricSection() {
      const pool = P.talisman.horadricPool(slot);
      if (g.kind !== 'legendary' || !pool.length) return null;
      const hz = P.talisman.horadricOf(g);
      const active = hz && (hz.kind === 'setcount' || P.talisman.setActive(hz.set));
      return h('div.ed-sec', { dataset: { sec: 'horadric' } }, h('div.ed-sec-head.orange', 'Horadric Aspect'),
        hz ? h('div.ed-line.power' + (active ? '' : '.off'), { title: hz.kind === 'setcount' ? '' : active ? 'Bộ đang có ≥ 2 món: dòng này có tác dụng' : 'Chỉ có tác dụng khi bộ này có ≥ 2 món' },
          h('span.bul.star'), h('div.txt', { html: hz.text }),
          h('div.ctl', h('button.x', { title: 'Bỏ', onclick: () => { delete g.horadric; commit(); draw(); } }, '✕'))) : null,
        !hz ? (openSec === 'horadric'
          ? h('div.cbx-horadric', comboPanel({ pool: pool.map((a) => ({ ...a, name: (a.name || '').replace(/^of /, 'Of ') })), taken: new Set(), onPick: (a) => { g.horadric = a.id; openSec = null; commit(); draw(); } },
            () => { openSec = null; draw(); }))
          : h('div.ed-add', { onclick: () => { openSec = 'horadric'; draw(); } }, 'Add Modifier')) : null);
    }

    function editTab() {
      const it = info(g, slot);
      const n = P.SLOT_SOCKETS[slot] || 0;
      if (!Array.isArray(g.gems)) g.gems = Array(n).fill(null);
      if (g.gems.length > n) g.gems.length = n;
      const options = [
        ...basesFor(slot).filter((b) => b.itemType === it.type).map((b) => ['legendary', b.id, b.name]),
        ...uniquesFor(slot).filter((u) => u.itemType === it.type).map((u) => ['unique', u.id, u.name + ' (Mythic)']),
      ];
      const cur = g.kind === 'unique' ? g.unique : g.base;
      const grp = P.calc.slotGroup(slot);
      const qBonus = P.calc.itemQuality(g, D()) - (g.quality ?? P.calc.MAX_QUALITY);

      return h('div.ed',
        h('div.ed-top',
          h('div.ed-img', { style: bg(it.icon) }),
          h('div',
            h('div.ed-title.r-' + it.rarity, it.name),
            h('div.ed-row', h('span', 'Ancestral ' + it.sub), h('span.muted', '· 900 Item Power')),
            h('div.ed-row',
              h('span.q-label', 'Quality:'),
              h('input.input.sm.num', {
                type: 'number', min: 0, max: P.calc.MAX_QUALITY, value: g.quality ?? P.calc.MAX_QUALITY, title: 'Masterwork / Quality (0–25). Quality 25 mở nâng cấp Masterwork cho 1 dòng (+50%).',
                onchange: (e) => {
                  g.quality = Math.max(0, Math.min(P.calc.MAX_QUALITY, parseInt(e.target.value, 10) || 0));
                  if (g.quality < P.calc.MAX_QUALITY) [...(g.affixes || []), ...(g.tempers || [])].forEach((x) => { delete x.upgrade; });
                  commit(); draw();
                },
              }),
              h('span', `/ ${P.calc.MAX_QUALITY}` + (qBonus ? ` (+${qBonus} từ Transfiguration)` : '')),
              h('select.input.sm', { onchange: (e) => { const [k, id] = e.target.value.split('|'); pickItem(k, id); } },
                options.map(([k, id, name]) => h('option', { value: k + '|' + id, selected: id === cur }, name)))),
            h('div.ed-row',
              h('button.btn.sm', { onclick: () => { tab = 'select'; draw(); } }, '⟳ Change item'),
              h('button.btn.sm', { onclick: () => { g = null; commit(); close(); } }, '✕ Unequip')))),

        lineSection('affixes', 'affix', 'Modifiers', P.SLOT_AFFIXES),
        lineSection('tempers', 'temper', 'Tempering', P.SLOT_TEMPERS),
        lineSection('transfig', 'transfig', 'Transfiguration', P.SLOT_TRANSFIG, 'teal'),

        g.kind === 'legendary'
          ? h('div.ed-sec', h('div.ed-sec-head.orange', 'Legendary Aspect'),
            it.a
              ? h('div.ed-line.power', h('span.bul.star'),
                h('div.txt', h('b', it.a.name, P.calc.aspectFactor(slot, g, D()) !== 1 ? h('span.muted.sm', `  ×${P.calc.aspectFactor(slot, g, D())} (${/Amulet/.test(slot) ? 'Amulet' : '2H'})`) : null),
                  h('div', { html: P.calc.scaleAspectDesc(it.a.desc, P.calc.aspectFactor(slot, g, D())) })),
                h('div.ctl', h('button.btn.sm', { onclick: () => { tab = 'aspect'; draw(); } }, 'Đổi'),
                  h('button.x', { title: 'Bỏ aspect', onclick: () => { g.aspect = null; commit(); draw(); } }, '✕')))
              : h('div.ed-add', { onclick: () => { tab = 'aspect'; draw(); } }, 'Add Modifier'))
          : h('div.ed-sec', h('div.ed-sec-head.orange', 'Unique Power'),
            h('div.ed-line.power.mythic', h('span.bul.mythic'), h('div.txt', { html: it.u.desc || '' }))),

        horadricSection(),

        n ? socketSection(n, grp) : null);
    }

    function draw() {
      P.hideTip();
      const tabs = [['select', 'Select'], ['edit', 'Edit']];
      if (tab === 'aspect') tabs.push(['aspect', 'Aspect']);
      const body = tab === 'select' || !g ? selectTab() : tab === 'aspect' ? aspectTab() : editTab();
      const scroll = dlg.querySelector('.ed');
      const top = scroll ? scroll.scrollTop : 0;
      dlg.replaceChildren(
        h('div.dlg-head',
          tabs.map(([id, label]) => h('button.dlg-tab' + (tab === id ? '.on' : ''), { disabled: id === 'edit' && !g, onclick: () => { tab = id; openSec = null; draw(); } }, label)),
          h('span.dlg-slot', P.SLOT_LABEL[slot]),
          h('button.dlg-x', { title: 'Đóng', onclick: close }, '✕')),
        h('div.dlg-body', body),
        h('div.dlg-foot',
          h('span.muted.sm', 'Giá trị luôn max · ★ Greater +25% · ◆ Masterwork +50% · Quality +1%/điểm'),
          h('span.grow'),
          h('button.btn.primary', { onclick: close }, '✓ Done')));
      const ed = dlg.querySelector('.ed');
      if (ed) ed.scrollTop = top;
      const s = dlg.querySelector('.sel-search input');
      if (s) setTimeout(() => s.focus(), 0);
    }
    draw();
  };

  // ---------- Thanh skill (khung skillbar của game) ----------
  function skillBar() {
    const d = D();
    const v = P.variant();
    const allocated = new Set(P.skilltree ? P.skilltree.allocatedPowers() : []);
    const talents = new Set(d.skillTree.talents || []);
    const keys = ['LMB', 'RMB', '1', '2', '3', '4'];
    return h('div.skillbar', v.skills.bar.map((id, i) => {
      const s = id && d.skills[id];
      const el = h('div.sk' + (s ? '' : '.empty') + (s && !allocated.has(id) ? '.warn' : ''), {
        style: s ? bg(s.icon) : {},
        onclick: () => P.picker('Chọn skill — ô ' + keys[i],
          Object.values(d.skills).filter((x) => !x.isPassive && !talents.has(x.id)).map((x) => ({
            id: x.id, name: x.name, desc: x.desc, sub: (x.category || '') + (allocated.has(x.id) ? ' · đã học' : ''), icon: x.icon,
          })),
          (it) => { v.skills.bar[i] = it.id; P.changed('skills'); },
          { current: id, extra: h('button.btn.ghost.sm', { onclick: () => { v.skills.bar[i] = null; P.changed('skills'); P.$('.modal-wrap').remove(); } }, 'Bỏ trống ô này') }),
      });
      P.tip(el, () => (s
        ? `<div class="tt-title">${P.esc(s.name)}</div><div class="tt-sub">${P.esc(s.category || '')} · ô ${keys[i]}${allocated.has(id) ? '' : ' · <span class="c-warn">chưa học trong skill tree</span>'}</div><div class="tt-desc">${s.desc}</div>`
        : `<div class="tt-sub">Ô ${keys[i]} — bấm để chọn skill</div>`));
      return el;
    }));
  }

  // ---------- Cột phải: tóm tắt aspect / unique / gem ----------
  function sideSummary() {
    const v = P.variant();
    const slots = P.SLOTS[P.build.cls] || P.SLOTS.rogue;
    const order = [...slots.left, ...slots.right].filter(Boolean);
    const powers = [], gems = {};
    order.forEach((slot) => {
      const g = v.gear[slot];
      const it = info(g, slot);
      if (!it) return;
      if (g.kind === 'unique') powers.push({ slot, name: it.name, icon: it.icon, cls: 'r-unique' });
      else if (it.a) powers.push({ slot, name: it.a.name, icon: it.a.icon, cls: 'r-legendary' });
      (g.gems || []).forEach((id) => { if (id && sockOf(id)) gems[id] = (gems[id] || 0) + 1; });
    });
    const item = (p) => {
      const el = h('div.eq-list-item', { onclick: () => P.itemDialog(p.slot) }, h('span.ic', { style: bg(p.icon) }), h('span.slot-title.' + p.cls, p.name));
      P.tip(el, () => P.itemTooltip(p.slot, v.gear[p.slot]));
      return el;
    };
    const left = { style: { textAlign: 'left' } };
    return h('div.eq-side',
      h('div.eq-side-sec', h('div.eyebrow', left, 'Talisman'), P.talisman.panel()),
      h('div.eq-side-sec', h('div.eyebrow', left, 'Aspects & Uniques'),
        powers.length ? h('div.eq-list', powers.map(item)) : h('div.muted.sm', { style: { marginTop: '10px' } }, 'Chưa có — bấm vào ô trang bị để chọn.')),
      h('div.eq-side-sec', h('div.eyebrow', left, 'Gems & Runes'),
        Object.keys(gems).length
          ? h('div.eq-list', Object.entries(gems).map(([id, n]) => h('div.eq-list-item',
            h('span.ic', { style: bg(sockOf(id).icon) }), h('span', sockOf(id).name + (runeOf(id) ? ' Rune' : ''), h('span.muted', ' ×' + n)))))
          : h('div.muted.sm', { style: { marginTop: '10px' } }, 'Chưa gắn gem / rune.')));
  }

  // ---------- Render section ----------
  P.renderGear = function renderGear(root) {
    const slots = P.SLOTS[P.build.cls] || P.SLOTS.rogue;
    const col = (arr, right) => h('div.eq-col', arr.map((s) => (s ? slotCard(s, right) : h('div.eq-spacer'))));
    root.replaceChildren(h('div.eq-wrap',
      h('div.eq',
        h('div.eq-bg'), h('div.eq-art.c-' + P.build.cls), h('div.eq-overlay'),
        h('div.eq-slots', col(slots.left, false), col(slots.right, true)),
        h('div.eq-block', h('div.eyebrow', 'Skills'), skillBar())),
      sideSummary()));
  };
})(window.P);
