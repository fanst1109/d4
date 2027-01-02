/* talisman.js — Talisman kiểu maxroll: Horadric Seal ở giữa + 6 ô Charm xếp vòng tròn.
 *  - Seal quyết định số ô charm mở (Legendary 5, Mythic 6). Ô vượt quá → khoá.
 *  - Charm: Set (bộ 5 món, bonus (2)/(3)/(5)), Unique / Mythic (power riêng). Mỗi charm 2 dòng random.
 *  - Seal: dòng cố định + power (Mythic) + tối đa 3 dòng random.
 * State: P.variant().talisman = { seal: { id, affixes: [{ id, greater }] } | null, charms: [ {…} | null ×6 ] }
 *   Hellfire Torch: { id, torch: <bộ +1 Set count>, ga: [id dòng cố định được Greater] }
 * Giá trị luôn max. Greater +25% (dòng skill rank của charm: Round(gốc × 1.25), như maxroll). */
(function (P) {
  'use strict';
  const { h } = P;

  const D = () => P.data();
  const T = () => P.variant().talisman;
  const img = (hash) => (P.hasIcon(hash) ? `url(${P.iconUrl(hash)})` : 'none');
  const bg = (hash) => ({ backgroundImage: img(hash) });
  const CHARM_AFFIXES = 2;
  const SEAL_AFFIXES = 3;
  const GREATER = P.rules.greaterBonus;
  const RARITY_LABEL = { set: 'Set Charm', unique: 'Mythic Unique Charm', mythic: 'Mythic Unique Charm' };
  const rarCls = (r) => (r === 'set' ? 'set' : r === 'legendary' ? 'legendary' : 'mythic');

  const sealDef = (t = T()) => (t.seal && D().seals[t.seal.id]) || null;
  const openSlots = (t = T()) => (sealDef(t) ? sealDef(t).slots : 0);
  const charmDef = (c) => (c && D().charms[c.id]) || null;

  // ---------- giá trị dòng random ----------
  function lineOf(l) {
    const def = l && D().affixes[l.id];
    return def ? scaled(def, l) : null;
  }
  function scaled(def, l) {
    const greater = !!l.greater;
    const k = def.gscale ? 1 + (greater ? GREATER : 0) : def.nomod ? 1 : 1 + (greater ? GREATER : 0);
    const text = k === 1 ? def.text : String(def.text).split(/(<[^>]*>)/).map((p) => (p.startsWith('<') ? p
      : p.replace(/\d+(?:\.\d+)?/g, (tok) => {
        let v = parseFloat(tok) * k;
        v = def.gscale ? Math.round(v) : def.int ? Math.floor(v + 1e-9) : Math.round(v * 10) / 10;
        return `<span class="v">${v.toLocaleString('en-US')}</span>`;
      }))).join('');
    return { id: l.id, def, text, greater, cls: greater ? 'l-greater' : 'l-affix' };
  }

  const isTorch = (id) => /HellfireTorch/.test(id);
  // tất cả dòng chỉ số của 1 món talisman (cố định + random) — dùng cho tooltip và tính toán
  function itemLines(def, x) {
    const ga = (x && x.ga) || []; // dòng cố định được Greater Affix (chỉ Hellfire Torch)
    const fixed = (def.lines || []).map((l) => ({ ...(isTorch(def.id) && ga.includes(l.id) ? scaled(l, { id: l.id, greater: true }) : { id: l.id, text: l.text, cls: 'l-affix' }), fixed: true }));
    const rnd = ((x && x.affixes) || []).map(lineOf).filter(Boolean);
    return [...fixed, ...rnd];
  }

  // ---------- bộ set ----------
  // Đếm số charm mỗi bộ (charm trùng tên vẫn tính, như maxroll). Seal "Reduces the number of Charms
  // needed for Set bonuses by 1" → mốc giảm 1 (tối thiểu 2); chỉ xét ngầm, UI luôn ghi mốc gốc 2-3-5 (user chốt).
  // Cộng thêm "+1 Set count to <bộ>": Horadric Aspect trên Amulet / Ring (g.horadric kind setcount) và dòng của Hellfire Torch (c.torch).
  function setState(t = T(), gear = P.variant().gear) {
    const n = openSlots(t);
    const count = {}, have = {};
    const plus = (id) => { const a = id && D().affixes[id]; if (a && a.set) count[a.set] = (count[a.set] || 0) + 1; };
    t.charms.slice(0, n).forEach((c) => {
      const cd = charmDef(c);
      if (!cd) return;
      plus(c.torch);
      if (!cd.set) return;
      count[cd.set] = (count[cd.set] || 0) + 1;
      (have[cd.set] = have[cd.set] || new Set()).add(cd.id);
    });
    Object.values(gear || {}).forEach((g) => { const a = horadricOf(g); if (a && a.kind === 'setcount') plus(a.id); });
    const sd = sealDef(t);
    const reduce = sd && /number of Charms needed for Set bonuses by/i.test(P.plain(sd.desc)) ? 1 : 0;
    const need = (b) => Math.max(2, b.n - reduce);
    return { count, have, need };
  }

  function setBlock(setId, st) {
    const s = D().charmSets[setId];
    if (!s) return '';
    const mem = s.members.map((id) => {
      const cd = D().charms[id];
      return `<li class="${st.have[setId] && st.have[setId].has(id) ? 'set-on' : ''}">${P.esc(cd ? cd.name : id)}</li>`;
    }).join('');
    return `<div class="set-name">${P.esc(s.name)}</div><ul class="set-mem">${mem}</ul>${setBonuses(setId, st)}`;
  }
  // các mốc của bộ: tên (đang có / tổng), mỗi mốc 1 khối, mốc đang bật sáng lên
  function setBonuses(setId, st = setState()) {
    const s = D().charmSets[setId], c = st.count[setId] || 0;
    const bon = s.bonuses.map((b) => {
      const on = c >= st.need(b);
      return `<div class="set-b${on ? ' set-on' : ''}"><div class="set-n">(${b.n}) Set:</div>${b.text.split(/\s*•\s*/).filter(Boolean).map((p) => `<div class="set-l">${p}</div>`).join('')}</div>`;
    }).join('');
    return `<div class="set-name${c ? ' set-on' : ''}">${P.esc(s.name)} (${c}/${s.members.length})</div>${bon}`;
  }

  // ---------- tooltip ----------
  function charmTooltip(c) {
    const cd = charmDef(c);
    if (!cd) return '';
    const r = rarCls(cd.rarity);
    const lis = itemLines(cd, c).map((l) => `<li class="${l.cls}">${l.text}</li>`);
    const torch = c.torch && D().affixes[c.torch];
    if (torch) lis.push(`<li class="l-star l-power">${torch.text}</li>`);
    if (cd.desc) lis.push(`<li class="l-mythic l-power mythic">${cd.desc}</li>${P.berserkNote(cd.desc)}`);
    return `<div class="gtip tip-${r === 'set' ? 'set' : 'unique'}"><div class="gtip-head"><div>` +
      `<div class="gtip-title r-${r}-c">${P.esc(cd.name)}</div>` +
      `<div class="gtip-sub r-${r}-c">Ancestral ${RARITY_LABEL[cd.rarity] || 'Charm'}</div>` +
      '<div class="gtip-ip">900 Item Power</div>' +
      `</div><div class="gtip-img" style="background-image:${img(cd.icon)}"></div></div><div class="gtip-sep left"></div>` +
      (lis.length ? `<ul>${lis.join('')}</ul>` : '') +
      (cd.set ? `<div class="gtip-set">${setBlock(cd.set, setState())}</div>` : '') +
      '</div>';
  }
  function sealTooltip(x) {
    const sd = x && D().seals[x.id];
    if (!sd) return '';
    const r = rarCls(sd.rarity);
    const st = setState();
    const off = (l) => { const a = l.id && D().affixes[l.id]; return a && a.set && a.kind === 'seal' && !setActive(a.set, st) ? ' l-off' : ''; };
    const lis = [`<li class="l-affix">Unlocks ${sd.slots} Charm Slots</li>`, ...itemLines(sd, x).map((l) => `<li class="${l.cls}${off(l)}">${l.text}</li>`)];
    if (sd.desc) lis.push(`<li class="l-mythic l-power mythic">${sd.desc}</li>`);
    return `<div class="gtip tip-${r === 'legendary' ? 'legendary' : 'unique'}"><div class="gtip-head"><div>` +
      `<div class="gtip-title r-${r}-c">${P.esc(sd.name)}</div>` +
      `<div class="gtip-sub r-${r}-c">Ancestral ${sd.rarity === 'mythic' ? 'Mythic Unique ' : 'Legendary '}Horadric Seal</div>` +
      '<div class="gtip-ip">900 Item Power</div>' +
      `</div><div class="gtip-img" style="background-image:${img(sd.icon)}"></div></div><div class="gtip-sep left"></div>` +
      `<ul>${lis.join('')}</ul></div>`;
  }

  // Dòng random charm ra được (user chốt): rank nhóm skill (không có skill cụ thể), kháng (từng hệ / mọi hệ / %), Maximum Resource, % Total Armor, Movement Speed.
  // Các dòng còn lại trong datamine (Lucky Hit, Virtue, All Stats, Life…) không cho chọn.
  const CHARM_ROLL = /^Talisman_Charm_(SkillRankBonus_\w+_Category_|Resistance_|MaxResource_|Armor_Percent$|Movement_Speed$)/;

  // ---------- dialog chọn / sửa ----------
  // which: 'seal' | số thứ tự ô charm (0..5)
  function dialog(which) {
    const t = T();
    const isSeal = which === 'seal';
    let x = P.clone(isSeal ? t.seal : t.charms[which]);
    let tab = x ? 'edit' : 'select';
    let q = '';
    let cat = 'all';          // nhóm ở tab Select như maxroll: Charm · Unique Charm · Set Charm · Charm Sets
    let adding = null; // index dòng đang đổi, hoặc 'new'
    let dirty = false;
    const commit = () => { if (isSeal) t.seal = x; else t.charms[which] = x; dirty = true; };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); P.hideTip(); if (dirty) P.changed('gear'); };
    const dlg = h('div.dlg', { role: 'dialog' });
    const wrap = h('div.modal-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } }, dlg);
    document.body.append(wrap);
    document.addEventListener('keydown', onKey);

    const defOf = () => (x ? (isSeal ? D().seals[x.id] : D().charms[x.id]) : null);

    // dòng "+1 Set count to <bộ>" của Hellfire Torch: chỉ các bộ của class (như maxroll), mặc định bộ đầu tiên
    const torchPool = () => Object.values(D().affixes).filter((a) => a.kind === 'torch' && !/_Generic_/.test(a.id));
    const pick = (id, affixes) => (isTorch(id) && torchPool().length ? { id, affixes: [], torch: (x && x.torch) || torchPool()[0].id } : { id, affixes });
    // chọn cả bộ như maxroll: món đầu còn thiếu vào ô đang mở, các món sau vào ô TRỐNG; không ghi đè charm ở ô khác
    function fillSet(id) {
      const n = openSlots(t), mem = D().charmSets[id].members;
      const has = new Set(t.charms.slice(0, n).filter((c, i) => c && i !== which).map((c) => c.id));
      const miss = mem.filter((m) => !has.has(m));
      x = { id: miss.shift() || mem[0], affixes: (x && !isTorch(x.id) && x.affixes) || [] };
      commit();
      for (let i = 0; i < n && miss.length; i++) if (!t.charms[i]) t.charms[i] = { id: miss.shift(), affixes: [] };
      tab = 'edit'; draw();
    }

    function selectTab() {
      const list = h('div.sel-list');
      const all = isSeal
        ? Object.values(D().seals).map((s) => ({ id: s.id, name: s.name, icon: s.icon, r: rarCls(s.rarity), tp: `${s.rarity === 'mythic' ? 'Mythic Unique' : 'Legendary'} · ${s.slots} ô`, cat: 'all', s }))
        : Object.values(D().charms).map((c) => ({ id: c.id, name: c.name, icon: c.icon, r: rarCls(c.rarity), tp: c.set ? 'Set' : 'Mythic Unique', find: c.set ? D().charmSets[c.set].name : '', cat: c.rarity === 'set' ? 'set' : 'unique', c }));
      const cats = isSeal ? [] : [['all', 'Charm'], ['unique', 'Unique Charm'], ['set', 'Set Charm'], ['sets', 'Charm Sets']];
      const rows = () => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        if (cat === 'sets') { // cả bộ: rê chuột xem bonus, bấm → điền các món của bộ vào ô charm
          const st = setState();
          const sets = Object.entries(D().charmSets).filter(([, s]) => words.every((w) => s.name.toLowerCase().includes(w))).sort((a, b) => a[1].name.localeCompare(b[1].name));
          list.replaceChildren(...sets.map(([id, s]) => {
            const row = h('div.sel-row.r-set', { onclick: () => fillSet(id) }, h('span.ic'), h('span.nm', s.name), h('span.tp', 'Charm Set'));
            P.tip(row, () => `<div class="gtip tip-set"><div class="gtip-set">${setBlock(id, st)}</div></div>`);
            return row;
          }));
          if (!sets.length) list.append(h('div.cbx-empty', 'Không có bộ nào'));
          return;
        }
        const hits = all.filter((r) => (isSeal || cat === 'all' || r.cat === cat) &&
          words.every((w) => (r.name + ' ' + r.tp + ' ' + (r.find || '') + ' ' + P.plain((r.c || r.s).desc || '')).toLowerCase().includes(w)))
          .sort((a, b) => (a.cat === 'unique') - (b.cat === 'unique') || (isSeal ? a.tp.localeCompare(b.tp) : 0) || a.name.localeCompare(b.name));
        list.replaceChildren(...hits.map((r) => {
          const row = h('div.sel-row.r-' + r.r + (x && x.id === r.id ? '.on' : ''), {
            onclick: () => { x = pick(r.id, (x && x.affixes) || []); commit(); tab = 'edit'; draw(); },
          }, h('span.ic', { style: bg(r.icon) }), h('span.nm', r.name), h('span.tp', r.tp));
          P.tip(row, () => (isSeal ? sealTooltip({ id: r.id, affixes: [] }) : charmTooltip({ id: r.id, affixes: [] })));
          return row;
        }));
        if (!hits.length) list.append(h('div.cbx-empty', 'Không có item'));
      };
      rows();
      return [
        cats.length ? h('div.sel-cats', cats.map(([id, label]) => h('button.sel-cat' + (id === cat ? '.on' : ''), { onclick: () => { cat = id; draw(); } }, label))) : null,
        h('div.sel-main', h('div.sel-search', h('input.input', { type: 'search', placeholder: 'Search…', value: q, oninput: (e) => { q = e.target.value; rows(); } })), list),
      ];
    }

    function pool() {
      const kind = isSeal ? 'seal' : 'charm';
      return Object.values(D().affixes).filter((a) => a.kind === kind && (isSeal || CHARM_ROLL.test(a.id)));
    }

    function combo(onPick, opts) { // opts (dòng set của Hellfire Torch): { items, name }
      let cq = '';
      const list = h('div.cbx-list');
      const taken = new Set((x.affixes || []).map((l) => l.id));
      const drawList = () => {
        const words = cq.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = (opts ? opts.items : pool()).filter((a) => !taken.has(a.id) && words.every((w) => P.plain(a.text).toLowerCase().includes(w)))
          .sort((a, b) => P.plain(a.text).localeCompare(P.plain(b.text)));
        list.replaceChildren(...(hits.length ? hits.map((a) => h('div.cbx-opt' + (opts ? '.asp' : ''), { onclick: () => onPick(a) }, opts ? h('div.nm', opts.name) : null, h('div', { html: a.text }))) : [h('div.cbx-empty', 'Không có lựa chọn')]));
      };
      drawList();
      const input = h('input.input', { type: 'search', placeholder: 'Tìm…', oninput: (e) => { cq = e.target.value; drawList(); },
        onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); adding = null; draw(); } } });
      setTimeout(() => input.focus(), 0);
      return h('div.cbx-panel', input, list);
    }

    function editTab() {
      const def = defOf();
      const torch = !isSeal && isTorch(def.id);
      const max = isSeal ? SEAL_AFFIXES : torch ? 0 : CHARM_AFFIXES; // Hellfire Torch: 4 dòng cố định, không thêm dòng random (như maxroll)
      x.affixes = x.affixes || [];
      const r = rarCls(def.rarity);
      return h('div.ed',
        h('div.ed-top',
          h('div.ed-img', { style: bg(def.icon) }),
          h('div',
            h('div.ed-title.r-' + r, def.name),
            h('div.ed-row', h('span', isSeal ? `Ancestral ${def.rarity === 'mythic' ? 'Mythic Unique' : 'Legendary'} Horadric Seal · Unlocks ${def.slots} Charm Slots` : 'Ancestral ' + (RARITY_LABEL[def.rarity] || 'Charm')), h('span.muted', '· 900 Item Power')),
            h('div.ed-row',
              h('button.btn.sm', { onclick: () => { tab = 'select'; draw(); } }, '⟳ Change item'),
              h('button.btn.sm', { onclick: () => { x = null; commit(); close(); } }, '✕ Unequip')))),
        h('div.ed-sec',
          h('div.ed-sec-head', 'Modifiers', max ? h('span.lim', `${x.affixes.length}/${max}`) : null),
          // như maxroll: dòng cố định + power nằm chung mục Modifiers
          itemLines(def, x).filter((l) => l.fixed).map((l) => h('div.ed-line', h('span.bul.' + l.cls), h('div.txt', { html: l.text }),
            torch ? h('div.ctl', h('button.buff.greater' + (l.greater ? '.on' : ''), { title: 'Greater Affix (+25%)', onclick: () => {
              const ga = (x.ga || []).filter((i) => i !== l.id);
              if (!l.greater) ga.push(l.id);
              if (ga.length) x.ga = ga; else delete x.ga;
              commit(); draw();
            } })) : null)),
          torch ? (() => {
            const cur = D().affixes[x.torch], open = adding === 'torch';
            return h('div.ed-line.power.torch' + (open ? '.open.cbx' : ''), h('span.bul.star'),
              h('div.txt', { html: cur ? cur.text : 'Chọn bộ được +1 Set count', title: 'Bấm để đổi bộ', onclick: () => { adding = open ? null : 'torch'; draw(); } }),
              h('span.chev', open ? '▴' : '▾'),
              open ? combo((a) => { x.torch = a.id; adding = null; commit(); draw(); }, { items: torchPool(), name: 'Aspect' }) : null);
          })() : null,
          def.desc ? h('div.ed-line.power.mythic', h('span.bul.mythic'), h('div.txt', { html: def.desc })) : null,
          x.affixes.map((l, i) => {
            const li = lineOf(l);
            if (!li) return null;
            return h('div.ed-line' + (adding === i ? '.open.cbx' : ''),
              h('span.bul.' + li.cls),
              h('div.txt', { html: li.text, title: 'Bấm để đổi', onclick: () => { adding = adding === i ? null : i; draw(); } }),
              h('div.ctl',
                h('button.buff.greater' + (l.greater ? '.on' : ''), { title: 'Greater Affix (+25%)', onclick: () => { l.greater = !l.greater; commit(); draw(); } }),
                h('button.x', { title: 'Bỏ', onclick: () => { x.affixes.splice(i, 1); adding = null; commit(); draw(); } }, '✕')),
              adding === i ? h('div.ed-repl', combo((a) => { x.affixes[i] = { ...l, id: a.id }; adding = null; commit(); draw(); })) : null);
          }),
          x.affixes.length < max
            ? (adding === 'new'
              ? h('div.cbx', h('div.ed-add.open', { onclick: () => { adding = null; draw(); } }, 'Add Modifier'), combo((a) => { x.affixes.push({ id: a.id }); adding = null; commit(); draw(); }))
              : h('div.ed-add', { onclick: () => { adding = 'new'; draw(); } }, 'Add Modifier'))
            : null),
        !isSeal && def.set ? h('div.ed-sec', h('div.ed-sec-head.teal', 'Set Bonus'),
          h('div.gtip-set.ed-set', { html: setBlock(def.set, setState()) })) : null);
    }

    function draw() {
      P.hideTip();
      const tabs = [['select', 'Select'], ['edit', 'Edit']];
      const body = tab === 'select' || !x || !defOf() ? selectTab() : editTab();
      const old = dlg.querySelector('.ed'), top = old ? old.scrollTop : 0;
      dlg.replaceChildren(
        h('div.dlg-head',
          tabs.map(([id, label]) => h('button.dlg-tab' + (tab === id ? '.on' : ''), { disabled: id === 'edit' && !x, onclick: () => { tab = id; adding = null; draw(); } }, label)),
          h('span.dlg-slot', isSeal ? 'Horadric Seal' : 'Charm ' + (which + 1)),
          h('button.dlg-x', { title: 'Đóng', onclick: close }, '✕')),
        h('div.dlg-body', body),
        h('div.dlg-foot', h('span.muted.sm', 'Giá trị luôn max · ★ Greater +25%'), h('span.grow'), h('button.btn.primary', { onclick: close }, '✓ Done')));
      const ed = dlg.querySelector('.ed');
      if (ed) ed.scrollTop = top;
      P.placeDrop(dlg, () => { adding = null; draw(); });
      const s = dlg.querySelector('.sel-search input');
      if (s) setTimeout(() => s.focus(), 0);
    }
    draw();
  }

  // ---------- panel ----------
  function panel() {
    const t = T();
    const n = openSlots(t);
    const sd = sealDef(t);
    const sealEl = h('div.tal-slot.tal-seal', { onclick: () => dialog('seal'), title: sd ? '' : 'Chọn Horadric Seal' },
      sd ? h('div.tal-img', { style: bg(sd.icon) }) : null);
    if (sd) P.tip(sealEl, () => sealTooltip(t.seal));
    // thứ tự vị trí như maxroll (--i): ô 1..6 → 0, 2, 4, 5, 1, 3 trên vòng tròn
    const POS = [0, 2, 4, 5, 1, 3];
    const charmEls = t.charms.map((c, i) => {
      const cd = charmDef(c);
      const locked = i >= n;
      const el = h('div.tal-slot.tal-charm' + (locked ? '.locked' : cd ? '.filled' : ''), {
        style: '--i:' + POS[i],
        onclick: () => { if (locked) P.toast(sd ? `Seal này chỉ mở ${n} ô charm` : 'Chọn Horadric Seal trước để mở ô charm'); else dialog(i); },
      }, cd && !locked ? h('div.tal-img', { style: bg(cd.icon) }) : null);
      if (cd && !locked) P.tip(el, () => charmTooltip(c));
      return el;
    });
    const items = [];
    if (sd) items.push({ name: sd.name, icon: sd.icon, r: rarCls(sd.rarity), tip: () => sealTooltip(t.seal), open: () => dialog('seal') });
    t.charms.slice(0, n).forEach((c, i) => {
      const cd = charmDef(c);
      if (cd) items.push({ name: cd.name, icon: cd.icon, r: rarCls(cd.rarity), tip: () => charmTooltip(c), open: () => dialog(i) });
    });
    return h('div.tal',
      h('div.tal-top', h('div.tal-art'), h('div.tal-sockets', sealEl, charmEls)),
      items.length
        ? h('div.tal-list', items.map((it) => {
          const el = h('div.tal-item', { onclick: it.open }, h('span.tal-ic', { style: bg(it.icon) }), h('span.tal-nm.r-' + it.r + '-c', it.name));
          P.tip(el, it.tip);
          return el;
        }))
        : h('div.muted.sm', { style: { padding: '10px 6px 0' } }, 'Bấm ô giữa để chọn Horadric Seal, sau đó chọn charm.'));
  }

  // ---------- nguồn tính toán ----------
  // [{ src, label, text, kind: 'line' | 'power', html }] — calc.js phân loại vào rổ (FORMULA.md: charm_mult_list)
  function sources(v) {
    const t = (v || P.variant()).talisman;
    const out = [];
    const d = D();
    if (!t || !d || !d.seals) return out;
    const st = setState(t, (v || P.variant()).gear);
    const sd = sealDef(t);
    if (sd) {
      // dòng seal "Set" chỉ có tác dụng khi bộ đó ≥ 2 món (arEnableCondition)
      itemLines(sd, t.seal).forEach((l, j) => {
        const a = l.id && d.affixes[l.id];
        out.push({ key: `tal:seal:${j}`, label: sd.name, kind: 'line', html: l.text, off: !!(a && a.set && a.kind === 'seal' && !setActive(a.set, st)) });
      });
      if (sd.desc) out.push({ key: 'tal:seal:p', label: sd.name, kind: 'power', html: sd.desc });
    }
    const n = openSlots(t);
    t.charms.slice(0, n).forEach((c, i) => {
      const cd = charmDef(c);
      if (!cd) return;
      itemLines(cd, c).forEach((l, j) => out.push({ key: `tal:${i}:${j}`, label: cd.name, kind: 'line', html: l.text }));
      if (cd.desc) out.push({ key: `tal:${i}:p`, label: cd.name, kind: 'power', html: cd.desc });
    });
    Object.entries(st.count).forEach(([sid, c]) => {
      const s = d.charmSets[sid];
      if (!s) return;
      s.bonuses.forEach((b) => { if (c >= st.need(b)) out.push({ key: `tal:set:${sid}:${b.n}`, label: `${s.name} (${b.n})`, kind: 'power', html: b.text }); });
    });
    return out;
  }

  // Horadric Aspect của 1 món gear (Season 16, chỉ đồ Legendary) → affix hoặc null
  const horadricOf = (g) => (g && g.kind === 'legendary' && g.horadric && D().affixes[g.horadric]) || null;
  // Pool Horadric Aspect cho slot (như maxroll SP()): giáp / vũ khí → dòng seal "Set" theo label; Amulet / Ring → +1 Set count
  const horadricPool = (slot) => Object.values(D().affixes).filter((a) => (a.hslots || []).includes(slot)
    || (a.kind === 'setcount' && (a.slots || []).includes(slot)));
  // dòng seal "Set" chỉ có tác dụng khi bộ đó đạt ≥ 2 món (arEnableCondition … _Equipped)
  const setActive = (set, st = setState()) => !!set && (st.count[set] || 0) >= 2;

  P.talisman = { setBonuses, panel, dialog, sources, setState, charmTooltip, sealTooltip, lineOf, lines: itemLines, horadricOf, horadricPool, setActive };
})(window.P);
