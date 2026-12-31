/* mechanic.js — cơ chế riêng của từng class dưới khung Talisman, dựng như maxroll (Side__mechanic):
 *   rogue Specialization · sorcerer Enchantments · druid Spirit Boons · necromancer Book of the Dead ·
 *   spiritborn Spirit Hall · paladin Oath · warlock Soul Shards. (Barbarian: Weapon Expertise ở gear.js)
 * Data: data.mechanic (tools/build-data.go). Lựa chọn lưu ở variant.mechanic = { sel: [id…], type: { <minion>: <loại> } }.
 */
(function (P) {
  'use strict';
  const { h } = P;
  const D = () => P.data();
  const bg = (hash) => ({ backgroundImage: P.hasIcon(hash) ? `url(${P.iconUrl(hash)})` : 'none' });

  const state = (v) => { const m = (v || P.variant()).mechanic || {}; return { sel: m.sel || [], type: m.type || {} }; };
  const typeOf = (st, g) => g.types.find((t) => t.id === st.type[g.id]) || g.types[0];

  // các power đang bật: [{ id, name, desc, slot }] — slot = ô thứ mấy (Enchantment, Spirit Hall)
  function powers(v, data) {
    const M = data && data.mechanic;
    if (!M) return [];
    const st = state(v), has = (x) => st.sel.includes(x.id), out = [];
    M.groups.forEach((g) => {
      if (M.kind === 'minions') {
        const t = typeOf(st, g);
        out.push({ id: g.id + ':' + t.id, name: `${g.name} · ${t.name}`, desc: t.desc, group: g.id });
        t.items.filter(has).forEach((x) => out.push({ id: x.id, name: `${g.name} · ${t.name} · ${x.name}`, desc: x.desc, group: g.id }));
        return;
      }
      if (M.kind === 'shards') {
        if (!has(g)) return;
        out.push({ id: g.id, name: g.name, desc: g.desc, group: g.id });
        g.items.filter(has).forEach((x) => out.push({ id: x.id, name: x.name, desc: x.desc, group: g.id }));
        return;
      }
      if (M.kind === 'spirits') {
        if (st.sel[0] === g.id) out.push({ id: g.items[0].id, name: `${g.name} (Primary)`, desc: g.items[0].desc, group: g.id, slot: 0 });
        if (st.sel[1] === g.id) out.push({ id: g.items[1].id, name: `${g.name} (Secondary)`, desc: g.items[1].desc, group: g.id, slot: 1 });
        return;
      }
      g.items.filter(has).forEach((x) => out.push({ id: x.id, name: x.name, desc: x.desc, group: g.id, skill: x.skill, slot: st.sel.indexOf(x.id) }));
    });
    return out;
  }

  // ---------- UI ----------
  const save = (sel, type) => { const v = P.variant(); v.mechanic = { sel, type: type || state(v).type }; P.changed('gear'); };
  const tipOf = (name, sub, desc) => `<div class="gtip"><div class="gtip-title">${P.esc(name)}</div>${sub ? `<div class="gtip-sub">${P.esc(sub)}</div>` : ''}<div class="gtip-sep left"></div><ul><li class="l-power">${desc}</li></ul></div>`;
  const tip = (el, name, sub, desc) => { P.tip(el, () => tipOf(name, sub, desc)); return el; };
  const hint = (el, text) => { P.tip(el, () => `<div class="tt-sub">${text}</div>`); return el; };
  const rightClick = (el, fn) => { el.addEventListener('contextmenu', (e) => { e.preventDefault(); P.hideTip(); fn(); }); return el; };

  // menu nổi cạnh ô vừa bấm (maxroll TechniqueMenu / SpiritbornMenu)
  function pop(at, menu) {
    P.hideTip();
    const wrap = h('div.tech-wrap', { onclick: (e) => { if (e.target === wrap) { P.hideTip(); wrap.remove(); } } }, menu);
    document.body.append(wrap);
    const r = at.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.right - m.width, window.innerWidth - m.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - m.height - 8)) + 'px';
    return wrap;
  }
  // danh sách icon + tên; none = chữ của dòng bỏ chọn
  function listMenu(at, items, cur, pick, o) {
    let wrap = null;
    const go = (x) => { P.hideTip(); wrap.remove(); pick(x); };
    wrap = pop(at, h('div.tech-menu' + ((o && o.cls) || ''), items.map((x) => tip(h('div.tm-skill' + (x === cur ? '.on' : ''), { onclick: () => go(x) },
      h('div.tm-frame', x.icon ? h('div.tm-icon', { style: bg(x.icon) }) : null), h('div', x.name)), x.name, '', x.desc)),
    cur && o && o.none ? h('div.tm-skill.tm-none', { onclick: () => go(null) }, o.none) : null));
  }

  // Rogue (Specialization) và Paladin (Oath): 1 ô, chọn 1
  function oneSlot(M, cls, label) {
    const items = M.groups[0].items, cur = items.find((x) => state().sel[0] === x.id);
    const el = h(`div.${cls}` + (cur ? '' : '.empty'), h('div.mech-slot', { onclick: (e) => listMenu(e.currentTarget, items, cur, (x) => save(x ? [x.id] : []), { none: 'Bỏ ' + label }) },
      cur && cur.icon ? h('div.mech-icon', { style: bg(cur.icon) }) : null));
    rightClick(el, () => cur && save([]));
    if (cur) tip(el.firstChild, cur.name, label, cur.desc); else hint(el.firstChild, `${label} — bấm để chọn`);
    return [el, h('div.mech-name', cur ? cur.name : '')];
  }

  const UI = {
    specialization: (M) => oneSlot(M, 'rogue-bar', 'Specialization'),
    oath: (M) => oneSlot(M, 'paladin-bar', 'Oath'),
    enchantments(M) {
      const items = M.groups[0].items, sel = state().sel;
      const set = (i, id) => { const s = [sel[0] || null, sel[1] || null]; if (id && s[1 - i] === id) s[1 - i] = null; s[i] = id; save(s); };
      return h('div.sorc-bar', [0, 1].map((i) => {
        const cur = items.find((x) => x.id === sel[i]);
        const el = h('div.mech-slot', { style: cur ? bg(cur.icon) : {}, onclick: () => P.picker(`Enchantment — ô ${i + 1}`,
          items.map((x) => ({ id: x.id, name: x.name, desc: x.desc, icon: x.icon })), (it) => set(i, it.id),
          { current: sel[i], extra: h('button.btn.ghost.sm', { onclick: () => { P.$('.modal-wrap').remove(); set(i, null); } }, 'Bỏ trống ô này') }) });
        rightClick(el, () => cur && set(i, null));
        return cur ? tip(el, cur.name, '', cur.desc) : hint(el, `Enchantment ô ${i + 1} — bấm để chọn`);
      }));
    },
    // mỗi thú 1 boon + 1 thú được chọn 2 (maxroll DruidBar)
    boons(M) {
      const sel = state().sel, count = (g) => g.items.filter((x) => sel.includes(x.id)).length;
      const toggle = (g, x) => {
        if (sel.includes(x.id)) return save(sel.filter((q) => q !== x.id));
        const n = count(g);
        if (n < 1 || (n === 1 && !M.groups.some((q) => count(q) > 1))) save([...sel, x.id]);
      };
      return h('div.druid-bar', M.groups.map((g, i) => h('div.db-row',
        hint(h('div.db-spirit' + (count(g) > 1 ? '.on' : ''), h('div.db-spirit-icon', { style: { backgroundPositionX: -134 - 34 * i + 'px' } })), `${g.name} — chọn 1 boon mỗi thú, riêng 1 thú được chọn 2`),
        g.items.map((x) => tip(h('div.db-skill' + (sel.includes(x.id) ? '.on' : ''), { onclick: () => { P.hideTip(); toggle(g, x); } }, h('div.db-icon', { style: bg(x.icon) })), x.name, g.name, x.desc)))));
    },
    minions(M) {
      const st = state();
      return h('div.necro-bar', M.groups.map((g) => {
        const t = typeOf(st, g), other = st.sel.filter((id) => id && !id.startsWith(g.id + '_'));
        const toggle = (x) => { P.hideTip(); save(st.sel.includes(x.id) ? other : [...other, x.id]); };
        const cell = (x, cls) => tip(h(`div.${cls}` + (st.sel.includes(x.id) ? '.on' : ''), { onclick: () => toggle(x) }), x.name, `${g.name} · ${t.name}`, x.desc);
        return h('div.nb-row',
          h('div.nb-icon', { style: bg(g.icon) }),
          tip(h('div.nb-icon.nb-type', { style: bg(t.icon), onclick: (e) => listMenu(e.currentTarget, g.types, t, (x) => save(other, { ...st.type, [g.id]: x.id }), { cls: '.tm-necro' }) }), t.name, g.name, t.desc),
          h('div.nb-frames', cell(t.items[0], 'nb-up'), cell(t.items[1], 'nb-up.b'), cell(t.items[2], 'nb-sac')));
      }));
    },
    spirits(M) {
      const sel = state().sel;
      const set = (i, id) => { const s = [sel[0] || null, sel[1] || null]; s[i] = id; save(s); };
      return h('div.spirit-bar', [0, 1].map((i) => {
        const g = M.groups.find((x) => x.id === sel[i]), label = i ? 'Secondary Spirit' : 'Primary Spirit';
        const open = (e) => {
          let wrap = null;
          wrap = pop(e.currentTarget, h('div.spirit-menu', M.groups.map((x) => tip(h('div.sm-skill', { onclick: () => { P.hideTip(); wrap.remove(); set(i, x.id); } }, h('div.sm-icon', { style: bg(x.icon) })), x.name, label, x.items[i].desc))));
        };
        const el = h('div.sb-slot', { onclick: open }, g ? h('div.sb-icon', { style: bg(g.icon) }) : null);
        rightClick(el, () => g && set(i, null));
        return g ? tip(el, g.name, label, g.items[i].desc) : hint(el, `${label} — bấm để chọn`);
      }));
    },
    shards(M) {
      const sel = state().sel, gi = M.groups.findIndex((g) => sel[0] === g.id), g = M.groups[gi];
      return h('div.lock-bar',
        h('div.lb-primary', M.groups.map((x) => tip(h('div.lb-shard' + (x === g ? '.on' : ''), { onclick: () => { P.hideTip(); save(x === g ? [] : [x.id]); } }), x.name, 'Soul Shard', x.desc))),
        h('div.lb-secondary.s' + Math.max(0, gi), [0, 1, 2].map((i) => {
          if (!g) return hint(h('div.lb-frag.off'), 'Chọn Soul Shard trước');
          const x = g.items[i], on = sel[1] === x.id;
          return tip(h('div.lb-frag' + (on ? '.on' : ''), { onclick: () => { P.hideTip(); save(on ? [g.id] : [g.id, x.id]); } }), x.name, g.name, x.desc);
        })));
    },
  };

  P.mechanic = {
    powers, state,
    type: (v, data, id) => { const M = data && data.mechanic, g = M && M.groups.find((x) => x.id === id); return g && g.types ? typeOf(state(v), g).id : null; },
    block() {
      const M = D() && D().mechanic;
      if (!M || !UI[M.kind]) return null;
      return h('div.eq-side-sec.eq-mechanic', h('div.eyebrow', { style: { textAlign: 'left' } }, M.title), UI[M.kind](M));
    },
  };
})(window.P);
