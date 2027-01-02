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
    const list = h('div.pick-list' + (opts.groups ? '.grouped' : '')), tabs = opts.groups ? h('div.pick-tabs') : null;
    let only = '';
    const count = h('span.muted');
    const render = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = items.filter((it) => {
        if (!words.length) return true;
        const hay = (it.name + ' ' + P.plain(it.desc) + ' ' + (it.sub || '')).toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      count.textContent = hits.length + ' kết quả';
      const row = (it) => { const el = h('button.pick-item' + (it.cls ? '.' + it.cls : '') + (it.id === opts.current ? '.active' : ''), {
        onclick: () => { close(); onPick(it); },
      },
      P.icon(it.icon, it.name),
      h('div.pick-text',
        h('div.pick-name', it.name, it.sub ? h('span.pick-sub', it.sub) : null),
        it.desc ? h('div.pick-desc', { html: it.desc }) : null)); if (it.tip) P.tip(el, it.tip); return el; };
      // opts.groups: chia nhóm theo it.group, đúng thứ tự cho trước; bấm tên nhóm ở trên để chỉ xem nhóm đó
      if (opts.groups) {
        const have = opts.groups.filter((g) => hits.some((it) => it.group === g));
        tabs.replaceChildren(...['', ...opts.groups].map((g) => h('button.pick-tab' + (only === g ? '.on' : ''), { disabled: !!g && !have.includes(g), onclick: () => { only = g; render(); list.scrollTop = 0; } }, g || 'Tất cả')));
        list.replaceChildren(...have.filter((g) => !only || g === only).flatMap((g) => [h('div.pick-group', g), h('div.pick-grid', hits.filter((it) => it.group === g).map(row))]));
      } else list.replaceChildren(...hits.slice(0, 300).map(row));
      if (hits.length > 300) list.append(h('div.muted.center', 'Gõ thêm để lọc (đang hiện 300 đầu)'));
      if (!hits.length) list.append(h('div.muted.center', 'Không có kết quả'));
    };
    const search = h('input.input', { type: 'search', placeholder: 'Tìm theo tên hoặc mô tả…', oninput: (e) => { q = e.target.value; render(); } });
    const close = P.modal(title, h('div.picker', h('div.pick-bar', search, count), tabs, opts.extra || null, list), { wide: true });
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
  // itype: loại item đang sửa (Dagger / Sword / Bow …) — affix có `types` chỉ roll trên các loại đó
  const itemTypeOf = (g) => (g && (g.kind === 'unique' ? (D().uniques[g.unique] || {}).itemType : (D().bases[g.base] || {}).itemType)) || null;
  function poolFor(slot, kind, itype) {
    const best = new Map();
    Object.values(D().affixes || {}).forEach((a) => {
      if ((a.kind || 'affix') !== kind || !fits(a, slot)) return;
      if (a.types && itype && !a.types.includes(itype)) return;
      const k = shape(a.text), cur = best.get(k);
      if (!cur || mag(a.text) > mag(cur.text)) best.set(k, a);
    });
    return [...best.values()];
  }
  const defaultBase = (slot) => (basesFor(slot)[0] || {}).id || null;

  const shortAspect = (a) => a.name.replace(/^Aspect of (the )?/, '').replace(/ Aspect$/, '');
  // Thông tin hiển thị của 1 món: tên, loại, hình, độ hiếm
  function info(g, slot) {
    const d = D();
    if (!g) return null;
    // aspect thêm của Amulet (season 13+, như maxroll)
    const a2 = g.aspect2 && P.calc.extraAspectSlot(slot, d) ? d.aspects[g.aspect2] || null : null;
    if (g.kind === 'unique') {
      const u = d.uniques[g.unique];
      return u ? { name: u.name, type: u.itemType, icon: u.icon, rarity: 'unique', sub: 'Mythic Unique ' + P.typeName(u.itemType), u, a2 } : null;
    }
    const b = d.bases[g.base] || d.bases[defaultBase(slot)];
    const a = g.aspect && d.aspects[g.aspect];
    const type = b ? b.itemType : slotBase(slot);
    return {
      // giống maxroll: món legendary hiện tên aspect rút gọn ("Imitated Imbuement")
      name: a ? shortAspect(a) : (b ? b.name : P.slotLabel(slot)),
      type, icon: b && b.icon, rarity: 'legendary', sub: 'Legendary ' + (type === 'Chest' ? 'Chest Armor' : P.typeName(type)), b, a, a2,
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

  // Blood-Mad Idol: ghi rõ Berserking cho bao nhiêu damage (game chỉ gạch chân từ khoá)
  P.berserkNote = (desc) => (/always Berserking/.test(P.plain(desc || '')) ? `<li class="l-star l-power berserk-note"><span class="c-important">Berserking</span>: <span class="c-number">25%[x]</span> increased damage, <span class="c-number">+15%</span> Movement Speed</li>` : '');
  P.itemInfo = info; // tab Compare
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
    if (g.kind === 'unique' && it.u.desc) lis.push(`<li class="l-mythic l-power mythic">${it.u.desc}</li>${P.berserkNote(it.u.desc)}`);
    // aspect trên vũ khí 2 tay ×2, Amulet ×1.5 (FORMULA.md §6.2a)
    if (g.kind === 'legendary' && it.a) lis.push(`<li class="l-star l-power">${P.calc.scaleAspectDesc(it.a.desc, P.calc.aspectFactor(slot, g, D()))}</li>`);
    if (it.a2) lis.push(`<li class="l-star l-power">${P.calc.scaleAspectDesc(it.a2.desc, P.calc.aspectFactor(slot, g, D()))}</li>`);
    // Horadric Aspect (Season 16): dòng seal "Set" (chỉ có tác dụng khi bộ ≥ 2 món) hoặc "+1 Set count" (Amulet / Ring)
    const hz = P.talisman.horadricOf(g);
    if (hz) lis.push(`<li class="l-star l-power${hz.set && hz.kind !== 'setcount' && !P.talisman.setActive(hz.set) ? ' l-off' : ''}">${P.calc.horadricText(slot, g, D())}</li>`);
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
    const src = g.kind === 'unique' && P.itemSource(it.u);
    if (src) out.push(`<div class="gtip-src"><b>Nguồn:</b> ${src.map(P.esc).join('<br>')}</div>`);
    out.push('</div>');
    return out.join('');
  };

  // Nơi lấy món Unique / Mythic (P.rules.SOURCES, theo maxroll) → các dòng chữ, null nếu maxroll không ghi
  P.itemSource = function itemSource(u) {
    const at = (P.rules.SOURCES || []).filter((s) => s.items.split(' | ').includes(u.name));
    if (!at.length) return null;
    const any = at.some((s) => s.kind === 'any');
    const boss = at.filter((s) => s.from).map((s) => `${s.from} (${s.need})`);
    if (any) return ['mọi Lair Boss (Iconic Mythic, rất hiếm)', ...boss.map((b) => 'bản Unique: ' + b)];
    if (boss.length) return boss;
    return [at[0].kind === 'random' ? 'rơi ngẫu nhiên, hoặc đổi bằng Horadric Cube' : 'maxroll chưa xác nhận nơi rơi ở Season ' + P.rules.season];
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
        ? [h('div.slot-title.r-' + it.rarity, it.name), it.a2 ? h('div.slot-title.slot-aspect.c-transfigured', shortAspect(it.a2)) : null, h('div.slot-sub', it.sub)]
        : h('div.slot-name', P.slotLabel(slot))));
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
      const rows = opts.title && hits.length ? [h('div.cbx-group', opts.title)] : [];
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
    let aspCat = 'all';
    let aspKey = 'aspect';   // ô aspect đang chọn ở tab Aspect: 'aspect' | 'aspect2' (ô thêm của Amulet)      // nhóm aspect ở tab Aspect
    let openSec = null;      // section đang mở combobox
    let dirty = false;

    // sát thương trước / sau khi sửa món (MỌI skill gây damage trên bar): so với lúc mở dialog và với lần đổi trước
    const dmgNow = () => P.dmgNow(v);
    const base0 = dmgNow();
    let last = base0, prevStep = null;
    const commit = () => {
      if (g) v.gear[slot] = P.clone(g); else delete v.gear[slot];
      // vũ khí 2 tay chiếm cả ô Offhand (class có Mainhand + Offhand)
      if (g && slot === 'Weapon1' && P.calc.twoHanded(slot, g, D())) delete v.gear.Offhand;
      if (g && slot === 'Offhand' && v.gear.Weapon1 && P.calc.twoHanded('Weapon1', v.gear.Weapon1, D())) delete v.gear.Weapon1;
      dirty = true;
      const now = dmgNow();
      prevStep = last;
      last = now;
    };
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
      }
      ng.aspect2 = prev ? prev.aspect2 || null : null;
      if (kind !== 'unique') {
        if (prev && prev.kind === 'unique') ng.affixes = [];
      }
      const n = P.SLOT_SOCKETS[slot] || 0;
      ng.gems = prev ? (ng.gems || []).slice(0, n) : Array(n).fill(null); // món mới: đủ socket (như maxroll)
      P.calc.fixAffixTypes(slot, ng, D()); // đổi Sword ↔ Dagger: dòng Weapon Damage theo loại mới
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
        h('div.sel-cats', types.map(([t, ic]) => h('button.sel-cat' + (t === cat ? '.on' : ''), { onclick: () => { cat = t; draw(); } }, h('span.ic', { style: bg(ic) }), P.typeName(t)))),
        h('div.sel-main',
          h('div.sel-search', h('input.input', { type: 'search', placeholder: 'Search items…', oninput: (e) => { q = e.target.value; rows(); } })),
          list),
      ];
    }

    // --- Aspect: danh sách aspect theo nhóm ---
    function aspectTab() {
      const other = g && g[aspKey === 'aspect' ? 'aspect2' : 'aspect'];
      const all = aspectsFor(slot).filter((a) => a.id !== other); // 2 ô không trùng aspect
      const cats = ['all', ...new Set(all.map((a) => a.category).filter(Boolean))];
      let q = '';
      const list = h('div.sel-list');
      const rows = () => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = all.filter((a) => (aspCat === 'all' || a.category === aspCat) &&
          words.every((w) => (a.name + ' ' + P.plain(a.desc)).toLowerCase().includes(w)));
        list.replaceChildren(...hits.map((a) => {
          const row = h('div.sel-row.r-legendary' + (g && g[aspKey] === a.id ? '.on' : ''), { onclick: () => { g[aspKey] = a.id; commit(); tab = 'edit'; draw(); } },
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

    // xem trước: nếu bấm nút này thì sát thương đổi bao nhiêu % (thử trên bản sao, không đổi món thật)
    function whatIf(mutate) {
      const keep = v.gear[slot];
      const g2 = P.clone(g);
      mutate(g2);
      v.gear[slot] = g2;
      let now;
      try { now = dmgNow(); } finally { v.gear[slot] = keep; }
      return P.dmgDiff(last, now);
    }
    const tipBtn = (el, text, mutate) => {
      P.tip(el, () => {
        const r = whatIf(mutate);
        return `<div class="dd-tip"><div>${P.esc(text)} — nếu bấm:</div>${r.empty ? '<span class="dd-part">không đổi sát thương</span>' : P.dmgDiffHtml(r)}</div>`;
      });
      return el;
    };
    const unCustom = (g2) => { if (g2.kind === 'unique' && !g2.custom) { g2.affixes = P.calc.affixList(g2, D()).map((x) => ({ ...x })); g2.custom = true; } };

    // Số của dòng sửa được như maxroll (.d4t-HoverNumber): rê / bấm vào số → ô nhập, tooltip là khoảng min – max
    function numberEdit(txt, line, l) {
      const walk = document.createTreeWalker(txt, NodeFilter.SHOW_TEXT);
      let n = walk.nextNode();
      while (n && !/\d/.test(n.data)) n = walk.nextNode();
      if (!n) return;
      const m = n.data.match(/\d[\d,]*(?:\.\d+)?/), { min, max, toRoll } = line.range;
      const val = (s) => parseFloat(s.replace(/,/g, '')), num = h('span', m[0]);
      // dòng % và số lẻ: bước 0.1; còn lại và dòng game hiện không số lẻ: bước 1
      const step = !line.range.whole && !line.def.int && max < 100 && (/%/.test(P.plain(line.def.text)) || max % 1 || min % 1) ? 0.1 : 1;
      const inp = h('input', {
        type: 'number', min, max, step, value: val(m[0]), 'aria-label': 'Giá trị của dòng',
        onclick: (e) => e.stopPropagation(),
        onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
        onchange: (e) => {
          const x = parseFloat(e.target.value);
          if (Number.isFinite(x) && x < max) l.roll = toRoll(Math.max(min, x)); else delete l.roll;
          commit();
          if (/Item Quality/i.test(line.text)) { draw(); return; } // đổi Quality → mọi dòng đổi theo
          // chỉ cập nhật số và dải Sát thương, không vẽ lại để còn bấm tiếp mũi tên / nút khác
          const now = P.calc.itemLines(slot, g, D())[kindKey(line.kind)][(g[kindKey(line.kind)] || []).indexOf(l)];
          const shown = P.plain(now.text).match(/\d[\d,]*(?:\.\d+)?/)[0];
          num.textContent = shown; e.target.value = val(shown);
          const dd = dlg.querySelector('.dmg-delta');
          if (dd) dd.replaceWith(dmgDelta());
        },
      });
      const box = h('span.hover-num', { title: [min, max].map((x) => x.toLocaleString('en-US')).join('–'), onclick: (e) => e.stopPropagation() }, num, inp);
      n.replaceWith(n.data.slice(0, m.index), box, n.data.slice(m.index + m[0].length));
    }
    const kindKey = (kind) => ({ affix: 'affixes', temper: 'tempers', transfig: 'transfig' }[kind]);

    // dòng Transfiguration không nâng được: vẫn hiện nút mờ để biết lý do
    const lockedMw = (why) => h('button.buff.locked', { type: 'button', title: why, 'aria-label': why, onclick: () => P.toast(why, 'warn') });

    // Đổi chỗ dòng modifier như maxroll (.d4t-drag-handle): chỉ đổi thứ tự. Nguồn bật / tắt tay ở Stats lưu theo số thứ tự dòng → đi theo dòng
    function moveAffix(from, to) {
      if (from === to) return;
      ensureCustom();
      g.affixes.splice(to, 0, g.affixes.splice(from, 1)[0]);
      const at = (i) => (i === from ? to : from < to ? (i > from && i <= to ? i - 1 : i) : (i >= to && i < from ? i + 1 : i)), pre = `${slot}:Gear:`;
      ['on', 'off'].forEach((k) => {
        const m = (v.calc || {})[k];
        if (m) v.calc[k] = Object.fromEntries(Object.entries(m).map(([id, x]) => [id.startsWith(pre) ? id.slice(0, pre.length) + id.slice(pre.length).replace(/^\d+/, (n) => at(+n)) : id, x]));
      });
      openSec = null; commit(); draw();
    }
    function dragHandle(i) {
      const focusAt = (n) => { const b = dlg.querySelectorAll('.ed-sec[data-sec=affixes] .drag-handle')[n]; if (b) b.focus(); };
      return h('button.drag-handle', {
        type: 'button', title: 'Kéo để đổi vị trí (hoặc phím ↑ ↓)', 'aria-label': 'Đổi vị trí dòng',
        onkeydown: (e) => {
          const to = i + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0);
          if (to === i) return;
          e.preventDefault();
          if (to >= 0 && to < P.calc.affixList(g, D()).length) { moveAffix(i, to); focusAt(to); }
        },
        onpointerdown: (e) => {
          if (e.button) return;
          e.preventDefault();
          const hd = e.currentTarget, row = hd.closest('.ed-line'), rows = [...row.parentElement.querySelectorAll(':scope > .ed-line')];
          const box = rows.map((r) => r.getBoundingClientRect()), y0 = e.clientY;
          let to = i;
          hd.focus(); hd.setPointerCapture(e.pointerId); row.classList.add('dragging');
          const move = (ev) => {
            const dy = Math.max(box[0].top - box[i].top, Math.min(box[box.length - 1].bottom - box[i].bottom, ev.clientY - y0));
            const mid = box[i].top + box[i].height / 2 + dy;
            to = i;
            box.forEach((b, j) => { const c = b.top + b.height / 2; if (j > i && mid > c - box[i].height / 2) to = Math.max(to, j); if (j < i && mid < c + box[i].height / 2) to = Math.min(to, j); });
            rows.forEach((r, j) => { const s = j === i ? dy : j > i && j <= to ? -box[i].height : j < i && j >= to ? box[i].height : 0; r.style.transform = s ? `translateY(${s}px)` : ''; });
          };
          const end = (ev) => {
            hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', end); hd.removeEventListener('pointercancel', end);
            rows.forEach((r) => { r.style.transform = ''; }); row.classList.remove('dragging');
            if (ev.type === 'pointerup' && to !== i) { moveAffix(i, to); focusAt(to); }
          };
          hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
        },
      });
    }

    function lineRow(key, arr, i, kind, line) {
      const l = arr[i];
      const q = P.calc.itemQuality(g, D());
      const canUp = (!line.def.nomod || line.def.gscale) && q >= P.calc.MAX_QUALITY; // dòng skill (gscale): Round(gốc × (1 + Greater + Quality + Masterwork)) như maxroll
      const upOther = [...(g.affixes || []), ...(g.tempers || []), ...(g.transfig || [])].some((x) => x !== l && x.upgrade);
      const repl = openSec === key + '#' + i;
      const txt = h('div.txt.' + (line.ucls || 'u0'), { html: line.text, title: 'Bấm để đổi affix', onclick: () => { openSec = repl ? null : key + '#' + i; draw(); } });
      if (line.range) numberEdit(txt, line, l);
      return h('div.ed-line' + (repl ? '.open.cbx' : ''),
        kind === 'affix' && arr.length > 1 ? dragHandle(i) : null,
        h('span.bul.' + line.cls.split(' ')[0]),
        txt,
        h('div.ctl',
          kind === 'affix' ? tipBtn(h('button.buff.greater' + (l.greater ? '.on' : ''), {
            onclick: () => { ensureCustom(); g.affixes[i].greater = !g.affixes[i].greater; commit(); draw(); },
          }), 'Greater Affix (+25%)', (g2) => { unCustom(g2); g2.affixes[i].greater = !g2.affixes[i].greater; }) : null,
          kind === 'temper' ? h('button.buff.greater.on.fixed', { title: 'Tempering luôn là Greater Affix (+25%)', disabled: true }) : null,
          canUp ? tipBtn(h('button.buff.upgrade' + (l.upgrade ? '.on' : ''), {
            onclick: () => {
              if (kind === 'affix') ensureCustom();
              const on = !l.upgrade;
              [...(g.affixes || []), ...(g.tempers || []), ...(g.transfig || [])].forEach((x) => { delete x.upgrade; });
              if (on) (kind === 'affix' ? g.affixes[i] : arr[i]).upgrade = true;
              commit(); draw();
            },
          }), l.upgrade ? 'Masterwork upgrade (+50%) — bấm để bỏ' : upOther ? 'Mỗi món chỉ nâng cấp Masterwork 1 dòng — bấm để chuyển sang dòng này' : 'Masterwork upgrade (+50%) — cần Quality 25', (g2) => {
            if (kind === 'affix') unCustom(g2);
            const on = !l.upgrade;
            [...(g2.affixes || []), ...(g2.tempers || []), ...(g2.transfig || [])].forEach((x) => { delete x.upgrade; });
            if (on) g2[kind === 'affix' ? 'affixes' : key === 'tempers' ? 'tempers' : key][i].upgrade = true;
          }) : kind === 'transfig' ? lockedMw(q < P.calc.MAX_QUALITY ? 'Cần Quality 25 mới nâng Masterwork được' : line.def.text.includes('Item Quality') ? '"+15 Item Quality" là dòng cố định, game không cho Masterwork tăng. Các dòng Transfiguration khác nâng được' : 'Dòng này không nâng Masterwork được') : null,
          tipBtn(h('button.x', { onclick: () => { if (kind === 'affix') ensureCustom(); (kind === 'affix' ? g.affixes : arr).splice(i, 1); openSec = null; commit(); draw(); } }, '✕'),
            'Bỏ dòng này', (g2) => { if (kind === 'affix') unCustom(g2); g2[kind === 'affix' ? 'affixes' : key === 'tempers' ? 'tempers' : key].splice(i, 1); })),
        repl ? h('div.ed-repl', comboPanel({
          pool: poolOf(kind), taken: new Set(arr.map((x) => x.id)), group: kind === 'temper', title: kind === 'transfig' ? 'Transfigured' : null, preview: previewOf(kind),
          onPick: (a) => { if (kind === 'affix') ensureCustom(); const tgt = kind === 'affix' ? g.affixes : arr; tgt[i] = { ...tgt[i], id: a.id }; delete tgt[i].roll; openSec = null; commit(); draw(); },
        }, () => { openSec = null; draw(); })) : null);
    }

    // pool chọn affix: unique → dòng cố định của item trước, rồi pool của slot
    function poolOf(kind) {
      const pool = poolFor(slot, kind, itemTypeOf(g));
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

    // ô "Add Modifier" đang mở + danh sách nổi (P.placeDrop đặt lên trên / xuống dưới)
    const openAdd = (panel, cls) => h('div.cbx' + (cls || ''), h('div.ed-add.open', { onclick: () => { openSec = null; draw(); } }, 'Add Modifier'), panel);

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
            ? openAdd(comboPanel({
              pool, taken: new Set(arr.map((l) => l.id)), group: kind === 'temper', title: kind === 'transfig' ? 'Transfigured' : null, preview: previewOf(kind),
              onPick: (a) => {
                if (kind === 'affix') ensureCustom();
                (kind === 'affix' ? (g.affixes = g.affixes || []) : arr).push({ id: a.id });
                openSec = null; commit(); draw();
              },
            }, () => { openSec = null; draw(); }))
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
          return openSec === key ? h('div.cbx', row, socketPanel(i, grp, () => { openSec = null; })) : row;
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
          h('span.bul.star'), h('div.txt', { html: P.calc.horadricText(slot, g, D()) }),
          h('div.ctl', h('button.x', { title: 'Bỏ', onclick: () => { delete g.horadric; commit(); draw(); } }, '✕'))) : null,
        !hz ? (openSec === 'horadric'
          ? openAdd(comboPanel({ pool: pool.map((a) => ({ ...a, name: (a.name || '').replace(/^of /, 'Of ') })), taken: new Set(), onPick: (a) => { g.horadric = a.id; openSec = null; commit(); draw(); } },
            () => { openSec = null; draw(); }), '.cbx-horadric')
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
                  if (g.quality < P.calc.MAX_QUALITY) [...(g.affixes || []), ...(g.tempers || []), ...(g.transfig || [])].forEach((x) => { delete x.upgrade; });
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
        lineSection('transfig', 'transfig', 'Transfiguration', P.SLOT_TRANSFIG),

        g.kind === 'unique'
          ? h('div.ed-sec', h('div.ed-sec-head.orange', 'Unique Power'),
            h('div.ed-line.power.mythic', h('span.bul.mythic'), h('div.txt', { html: it.u.desc || '' })),
            P.itemSource(it.u) ? h('div.ed-src', h('b', 'Nguồn: '), P.itemSource(it.u).join(' · ')) : null)
          : null,
        // Legendary: 1 ô aspect (+1 ô ở Amulet); Unique Amulet: 1 ô aspect (như maxroll mP, season 13+)
        (() => {
          const keys = [...(g.kind === 'legendary' ? ['aspect'] : []), ...(P.calc.extraAspectSlot(slot, D()) ? ['aspect2'] : [])];
          if (!keys.length) return null;
          const f = P.calc.aspectFactor(slot, g, D());
          const row = (key) => {
            const a = key === 'aspect' ? it.a : it.a2;
            const pick = () => { aspKey = key; tab = 'aspect'; draw(); };
            return a
              ? h('div.ed-line.power', { dataset: { asp: key } }, h('span.bul.star'),
                h('div.txt', h('b', a.name, f !== 1 ? h('span.muted.sm', `  ×${f} (${/Amulet/.test(slot) ? 'Amulet' : '2H'})`) : null),
                  h('div', { html: P.calc.scaleAspectDesc(a.desc, f) })),
                h('div.ctl', h('button.btn.sm', { onclick: pick }, 'Đổi'),
                  h('button.x', { title: 'Bỏ aspect', onclick: () => { g[key] = null; commit(); draw(); } }, '✕')))
              : h('div.ed-add', { dataset: { asp: key }, onclick: pick }, 'Add Modifier');
          };
          return h('div.ed-sec', { dataset: { sec: 'aspects' } }, h('div.ed-sec-head.orange', 'Legendary Aspect', h('span.lim', `${keys.filter((k) => g[k]).length}/${keys.length}`)), keys.map(row));
        })(),

        horadricSection(),

        n ? socketSection(n, grp) : null);
    }

    // dải "Sát thương" dưới dialog: % thay đổi so với lúc mở món này, và của lần đổi vừa rồi
    // dải "Sát thương": tổng skill đang tính (so với lúc mở / lần đổi vừa rồi) + các rổ đã đổi so với lúc mở
    function dmgDelta() {
      if (!last.id) return h('div.dmg-delta', h('span.dd-title', 'Sát thương'), h('span.dd-lab', 'Chưa có skill gây damage trên bar'));
      const cls = (x) => (Math.abs(x) < 0.0005 ? '.zero' : x > 0 ? '.up' : '.down');
      const n0 = P.fmtDmg;
      const pc = (a, b) => P.dmgPct(a, b);
      const r = P.dmgDiff(base0, last);
      // số to: sát thương hiện tại; 2 ô % tách hẳn: so với lúc mở / lần đổi vừa rồi
      const total = pc(last.total, base0.total), step = prevStep && prevStep.id === last.id ? pc(last.total, prevStep.total) : null;
      const cell = (lab, x) => h('div.dd-cell' + (x == null ? '.zero' : cls(x)), h('span.dd-lab', lab), h('b.dd-pct' + (x == null ? '.zero' : cls(x)), x == null ? '—' : P.fmtPct(x)));
      return h('div.dmg-delta',
        h('div.dd-row',
          h('div.dd-main',
            h('span.dd-name', last.name),
            h('span.dd-val', h('span.dd-from', n0(base0.total)), ' → ', h('b.dd-to' + cls(total), n0(last.total)))),
          cell('so với lúc mở', total), cell('lần đổi vừa rồi', step)),
        r.pools.length || r.ranks.length ? h('div.dd-pools', { html: '<span class="dd-lab">Do:</span>' + P.dmgDiffHtml({ ...r, total: null }, 6) }) : null);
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
          h('span.dlg-slot', P.slotLabel(slot)),
          h('button.dlg-x', { title: 'Đóng', onclick: close }, '✕')),
        h('div.dlg-body', body),
        dmgDelta(),
        h('div.dlg-foot',
          h('span.muted.sm', (!g || tab !== 'edit' ? 'Giá trị luôn max' : g.kind === 'legendary' ? 'Mặc định max, rê vào số để chỉnh' : 'Giá trị luôn max, riêng Transfiguration chỉnh được') + ' · ★ Greater +25% · ◆ Masterwork +50% · Quality +1%/điểm'),
          h('span.grow'),
          h('button.btn.primary', { onclick: close }, '✓ Done')));
      const ed = dlg.querySelector('.ed');
      if (ed) ed.scrollTop = top;
      P.placeDrop(dlg, () => { openSec = null; draw(); });
      const s = dlg.querySelector('.sel-search input');
      if (s) setTimeout(() => s.focus(), 0);
    }
    draw();
  };

  // ---------- Thanh skill (khung skillbar của game) ----------
  // Nhóm skill của class: Ultimate, Core, Basic trước, rồi các nhóm còn lại theo thứ tự trên cây skill
  function skillGroups(d) {
    const cats = [...new Set(Object.values(d.skills).filter((x) => !x.isPassive).map((x) => x.category || 'Khác'))];
    const onTree = ((d.skillTree || {}).roots || []).map((r) => cats.find((c) => r.name.startsWith(c))).filter(Boolean);
    return [...new Set(['Ultimate', 'Core', 'Basic', ...onTree, ...cats])].filter((c) => cats.includes(c));
  }
  function skillBar() {
    const d = D();
    const v = P.variant();
    const allocated = new Set(P.skilltree ? P.skilltree.allocatedPowers() : []);
    Object.keys((P.CLASS[P.build.cls] || {}).grantedSkills || {}).filter((id) => P.calc.granted(v, d, id)).forEach((id) => allocated.add(id));
    const talents = new Set(d.skillTree.talents || []);
    const keys = ['LMB', 'RMB', '1', '2', '3', '4'];
    return h('div.skillbar', v.skills.bar.map((id, i) => {
      const s = id && d.skills[id];
      const el = h('div.sk' + (s ? '' : '.empty') + (s && !allocated.has(id) ? '.warn' : ''), {
        style: s ? bg(P.calc.skillIcon(s, v, d)) : {},
        onclick: () => P.picker('Chọn skill — ô ' + keys[i],
          Object.values(d.skills).filter((x) => !x.isPassive && !talents.has(x.id) && P.calc.granted(v, d, x.id) !== false).map((x) => ({
            id: x.id, name: x.name, desc: x.desc, group: x.category || 'Khác', sub: allocated.has(x.id) ? 'đã học' : '', cls: allocated.has(x.id) ? 'learned' : '', icon: P.calc.skillIcon(x, v, d), tip: () => P.skillTip(x.id),
          })).sort((a, b) => allocated.has(b.id) - allocated.has(a.id)),
          (it) => { v.skills.bar[i] = it.id; P.changed('skills'); },
          { current: id, groups: skillGroups(d), extra: h('button.btn.ghost.sm', { onclick: () => { v.skills.bar[i] = null; P.changed('skills'); P.$('.modal-wrap').remove(); } }, 'Bỏ trống ô này') }),
      });
      // tooltip như maxroll: rank (tree + đồ / talisman), mô tả theo rank, cooldown sau CDR, mod đã học, nguồn rank
      P.tip(el, () => (s
        ? P.skillTip(id, `<div class="sk-foot">Ô ${keys[i]}${allocated.has(id) ? '' : ' · <span class="c-warn">chưa học trong skill tree</span>'} · bấm để đổi skill</div>`)
        : `<div class="tt-sub">Ô ${keys[i]} — bấm để chọn skill</div>`));
      return el;
    }));
  }

  // ---------- Runes dưới paperdoll (như maxroll Equipment__block "Runes") ----------
  // Món có 2 socket đầu đều là rune → 1 cặp runeword (condition — effect), nối bằng 1 vạch.
  function runeTooltip(r) {
    const rc = r.rarity >= 3 ? 'r-unique-c' : r.rarity >= 2 ? 'r-legendary-c' : r.rarity >= 1 ? 'r-rare-c' : '';
    return `<div class="gtip tip-legendary"><div class="gtip-head"><div><div class="gtip-title ${rc}">${P.esc(r.name)} Rune</div>` +
      `<div class="gtip-sub ${rc}">${r.kind === 'condition' ? 'Ritual' : 'Invocation'} Rune${r.offering ? ` · ${r.kind === 'condition' ? 'Generates' : 'Requires'} ${r.offering} Offering` : ''}</div></div>` +
      `<div class="gtip-img" style="background-image:${img(r.icon)}"></div></div><div class="gtip-sep left"></div>` +
      `<ul><li class="l-power"><span class="${r.kind === 'condition' ? 'c-runecond' : 'c-runeeff'}">${r.desc}</span></li></ul></div>`;
  }
  function runesBlock() {
    const v = P.variant();
    const slots = P.SLOTS[P.build.cls] || P.SLOTS.rogue;
    const pairs = [];
    [...slots.left, ...slots.right].filter(Boolean).forEach((slot) => {
      const g = v.gear[slot];
      if (!g || !g.gems) return;
      const [a, b] = g.gems;
      if (runeOf(a) && runeOf(b)) pairs.push([slot, runeOf(a), runeOf(b)]);
    });
    if (!pairs.length) return null;
    const rune = (slot, r) => {
      const ic = h('div.rune-icon', { style: bg(r.icon), onclick: () => P.itemDialog(slot) });
      P.tip(ic, () => runeTooltip(r));
      return h('div.rune', ic, h('div.rune-name', r.name));
    };
    return h('div.eq-block.eq-runes', h('span.eyebrow', 'Runes'),
      h('div.runewords', pairs.map(([slot, a, b]) => h('div.runeword', rune(slot, a), rune(slot, b)))));
  }

  // ---------- Cột phải: Talisman (aspect / unique / gem xem ở paperdoll — như maxroll) ----------
  function sideSummary() {
    return h('div.eq-side',
      h('div.eq-side-sec', h('div.eyebrow', { style: { textAlign: 'left' } }, 'Talisman'), P.talisman.panel()),
      expertiseBlock(), P.mechanic.block());
  }
  // Weapon Expertise (Barbarian) như maxroll .barbarian_BarbarianBar: loại vũ khí đang mang + ô Technique. Luôn rank 10
  function expertiseBlock() {
    const list = D().expertise, v = P.variant();
    if (!list) return null;
    const worn = new Set(P.calc.weaponsOn(v, D()).map((w) => w.type));
    const tip = (x, tech) => `<div class="gtip"><div class="gtip-title">${P.esc(x.name)}</div><div class="gtip-sub">${tech ? 'Technique · ' : ''}Rank 10/10</div><div class="gtip-sep left"></div><ul><li class="l-power">${x.desc}</li></ul></div>`;
    const cell = (x) => { const el = h('div.bb-skill', h('div.bb-frame', h('div.bb-icon', { style: bg(x.icon) })), h('div.bb-level', '10')); P.tip(el, () => tip(x)); return el; };
    const cur = list.find((x) => x.itemType === v.technique);
    const tech = h('div.bb-skill' + (cur ? '' : '.empty'), { onclick: (e) => techniqueMenu(e.currentTarget, list, cur) },
      h('div.bb-frame', cur ? h('div.bb-icon', { style: bg(cur.icon) }) : null), h('div.bb-level', cur ? '10' : ''));
    P.tip(tech, () => (cur ? tip(cur, true) : '<div class="tt-sub">Technique — bấm để chọn 1 Expertise áp cho mọi skill</div>'));
    const eq = list.filter((x) => worn.has(x.itemType));
    return h('div.eq-side-sec.eq-expertise', h('div.eyebrow', { style: { textAlign: 'left' } }, 'Weapon Expertise'),
      h('div.barb-bar', eq.length ? h('div.bb-expertise', eq.map(cell)) : null, h('div.bb-technique', tech)));
  }
  function techniqueMenu(at, list, cur) {
    P.hideTip();
    const pick = (t) => { wrap.remove(); const v = P.variant(); if (t) v.technique = t; else delete v.technique; P.changed('gear'); };
    const menu = h('div.tech-menu', list.map((x) => {
      const el = h('div.tm-skill' + (x === cur ? '.on' : ''), { onclick: () => pick(x.itemType) }, h('div.tm-frame', h('div.tm-icon', { style: bg(x.icon) })), h('div', x.name));
      P.tip(el, () => `<div class="gtip"><div class="gtip-title">${P.esc(x.name)}</div><div class="gtip-sep left"></div><ul><li class="l-power">${x.desc}</li></ul></div>`);
      return el;
    }), cur ? h('div.tm-skill.tm-none', { onclick: () => pick(null) }, 'Bỏ Technique') : null);
    const wrap = h('div.tech-wrap', { onclick: (e) => { if (e.target === wrap) { P.hideTip(); wrap.remove(); } } }, menu);
    document.body.append(wrap);
    const r = at.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.right - m.width, window.innerWidth - m.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - m.height - 8)) + 'px';
  }

  // ---------- Render section ----------
  P.renderGear = function renderGear(root) {
    const slots = P.SLOTS[P.build.cls] || P.SLOTS.rogue;
    const col = (arr, right) => h('div.eq-col', arr.map((s) => (s ? slotCard(s, right) : h('div.eq-spacer'))));
    root.replaceChildren(h('div.eq-wrap',
      h('div.eq',
        h('div.eq-bg'), h('div.eq-art.c-' + P.build.cls), h('div.eq-overlay'),
        h('div.eq-slots', col(slots.left, false), col(slots.right, true)),
        runesBlock(),
        h('div.eq-block', h('div.eyebrow', 'Skills'), skillBar())),
      sideSummary()));
  };
})(window.P);
