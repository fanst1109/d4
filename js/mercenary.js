/* mercenary.js — Mercenary như widget của maxroll: Hired (thuê, kèm cây 4 điểm) + Reinforcement (chi viện: 1 skill, 1 điều kiện gọi).
 * Data: data/<version>/mercenaries.js (tools/build-mercs.go). Version không có file này → không có tab Mercenary.
 * Build: variant.mercenary = { id, tree: [node id], support, supportSkills: [skill, trigger] } (cùng dạng với maxroll).
 *
 * Phần vào tính toán = buff mercenary cho NHÂN VẬT, như maxroll: Hired tính mọi node đã chọn, Reinforcement chỉ tính
 * skill chi viện. Sát thương do chính mercenary đánh ra không cộng vào sát thương của nhân vật.
 */
(function (P) {
  'use strict';
  const { h } = P;
  const D = () => window.D4MERCS || null;
  const MAX_POINTS = 4;
  const byId = (id) => (D() ? D().list.find((m) => m.id === id) : null) || null;
  const empty = () => ({ id: null, tree: [], support: null, supportSkills: [null, null] });

  // ======================================================================
  // Hiệu ứng cho nhân vật: power → [regex lấy số trong mô tả, rổ calc, điều kiện, dòng ở bảng Stats, số stack max]
  // Danh sách theo code tính của maxroll; luôn tính max stack (CLAUDE.md luật 2), tắt được ở Damage Modifiers.
  // [x] → misc_mult_list (FORMULA §1: "Misc (Merc/Ultimate/Buff)")
  // ======================================================================
  const X = /([\d.]+)%\[x\] increased damage/;
  const M = 'misc_mult_list';
  // Chỉ tính dòng bonus cho nhân vật; KHÔNG tính sát thương do mercenary tự đánh ra (user quyết định)
  const FX = {
    // Raheir
    NPC_Mercenary_ShieldBearer_PassiveA1: [[/([\d.]+)%\[\+\] Armor/, 'armor_pct', null, '% Total Armor']],
    NPC_Mercenary_ShieldBearer_PassiveA3: [[X, M]],
    NPC_Mercenary_ShieldBearer_PassiveA6: [[X, M, 'tag:Core']],
    NPC_Mercenary_ShieldBearer_PassiveB1: [[/([\d.]+)% Resistance to All/, null, null, '% Resistance to All Elements']],
    NPC_Mercenary_ShieldBearer_PassiveB3: [[/Ground Slam take ([\d.]+)%\[x\]/, M, null, null, 1, 'Ground Slam'], [/Bastion deal ([\d.]+)%\[x\]/, M, null, null, 1, 'Bastion']],
    NPC_Mercenary_ShieldBearer_Provoke: [[/up to ([\d.]+)%/, 'dr_sources_list', null, '% Damage Reduction']],
    // Varyana
    Mercenary_BerserkerCrone_MassacrePassive2: [[/100 Stacks\s*:\s*([\d.]+)%/, null, null, '% Movement Speed']], // perk gốc, 100 stack
    NPC_Mercenary_BerserkerCrone_passiveA1: [[/up to ([\d.]+)%\[\+\]/, 'as_bucket_1_list', null, '% Attack Speed']],
    NPC_Mercenary_BerserkerCrone_passiveA4: [[/Attack Speed by ([\d.]+)%/, 'as_bucket_1_list', null, '% Attack Speed']],
    Mercenary_BerserkerCrone_Bloodthirst: [[/grants ([\d.]+)%\[\+\] Attack Speed to you/, 'as_bucket_1_list', null, '% Attack Speed']],
    NPC_Mercenary_BerserkerCrone_passiveB3: [[X, M]],
    NPC_Mercenary_BerserkerCrone_passiveB4: [[X, M, 'hit']], // "your next hit"
    // Aldkin
    NPC_Mercenary_CursedChild_passiveA3: [[X, M]],
    NPC_Mercenary_CursedChild_passiveB2: [[/([\d.]+)%\[\+\] Critical Strike Chance/, 'crit_chance', null, '% Critical Strike Chance']],
    NPC_Mercenary_CursedChild_passiveB5: [[/([\d.]+)%\[x\] increased Damage Over Time/, M, 'dot']],
    // Subo
    NPC_Mercenary_BountyHunter_passiveA2: [[/([\d.]+)%\[\+\] Movement Speed/, null, null, '% Movement Speed']],
    NPC_Mercenary_BountyHunter_passiveA4: [[/([\d.]+)%\[x\] increased Critical Strike Damage/, 'crit_ind_list', 'crit']],
    NPC_Mercenary_BountyHunter_passiveA6: [[/([\d.]+)%\[\+\] Crowd Control Duration/, null, null, '% Crowd Control Duration']],
    NPC_Mercenary_BountyHunter_passiveB1: [[/([\d.]+)%\[x\] increased Damage Over Time/, M, 'dot']],
    NPC_Mercenary_BountyHunter_passiveB5: [[X, M, null, null, 4]], // Explosive Charge bắn 4 quả
  };

  // các power đang có tác dụng: { power, from } — from = 'Hired' | 'Reinforcement'
  function active(mv) {
    const m = byId(mv && mv.id);
    if (!m) return [];
    const out = [m.root].concat(m.nodes.filter((n) => n.power && mv.tree.includes(n.id)).map((n) => n.power)).map((power) => ({ power, from: 'Hired', merc: m }));
    const s = byId(mv.support), sk = mv.supportSkills[0];
    if (s && sk) out.push({ power: sk, from: 'Reinforcement', merc: s });
    return out;
  }
  // → { src: [nguồn cho P.calc], raw: [dòng bảng Stats] }
  function sources(v) {
    const src = [], raw = [];
    active(v && v.mercenary).forEach(({ power, from, merc }) => {
      const s = D().skills[power], text = P.plain(s.desc.replace(/<br>/g, ' '));
      (FX[power] || []).forEach(([re, bucket, cond, stat, stacks, part], i) => {
        const m = text.match(re);
        if (!m) return;
        const n = +(parseFloat(m[1]) * (stacks || 1)).toFixed(4);
        const label = `${merc.name} — ${s.name}${part ? ' (' + part + ')' : ''}`;
        if (bucket) src.push({ key: `merc:${power}:${i}`, src: 'Mercenary', label, text: `${from}: ${text}`, bucket, value: n / 100, ...(cond ? { cond } : null), ...(stacks > 1 ? { stacks } : null) });
        if (stat) raw.push({ src: 'Mercenary', label, text: '+' + n + stat });
      });
    });
    return { src, raw };
  }

  // Chuẩn hoá build cũ / sai: bỏ id không có trong data, 1 node mỗi nhóm, tối đa 4 điểm
  function normalize(x) {
    const o = Object.assign(empty(), x || {});
    o.supportSkills = [0, 1].map((i) => (o.supportSkills || [])[i] || null);
    o.tree = Array.isArray(o.tree) ? o.tree.slice(0, MAX_POINTS) : [];
    if (!D()) return o;
    const m = byId(o.id), s = byId(o.support);
    if (!m) return empty();
    o.tree = o.tree.filter((id) => m.nodes.some((n) => n.id === id && !n.root));
    if (!s || s === m) { o.support = null; o.supportSkills = [null, null]; } else if (!s.skills.includes(o.supportSkills[0])) o.supportSkills[0] = null;
    return o;
  }

  // ======================================================================
  // Cây: luật như maxroll — mỗi nhóm 1 node, tối đa 4 điểm, phải nối tới gốc
  // ======================================================================
  const near = (m, i) => m.conns.filter((c) => c[0] === i || c[1] === i).map((c) => (c[0] === i ? c[1] : c[0]));
  const lit = (m, tree, i) => (m.nodes[i].root === 1 ? true : m.nodes[i].root === 2 ? near(m, i).filter((k) => !m.nodes[k].root && lit(m, tree, k)).length >= 2 : tree.includes(m.nodes[i].id));
  // node nối được tới gốc qua các node đang chọn (joint chỉ là điểm nối)
  function reach(m, tree) {
    const seen = new Set(), go = (i) => near(m, i).forEach((k) => { if (!seen.has(k) && (m.nodes[k].root || tree.includes(m.nodes[k].id))) { seen.add(k); go(k); } });
    const r = m.nodes.findIndex((n) => n.root === 1);
    seen.add(r); go(r);
    return seen;
  }
  const linked = (m, tree, i) => { const r = reach(m, tree); return near(m, i).some((k) => r.has(k)); };
  const removable = (m, tree, i) => {
    const t = tree.filter((id) => id !== m.nodes[i].id), r = reach(m, t);
    return m.nodes.every((n, k) => !t.includes(n.id) || r.has(k));
  };
  const sibling = (m, tree, i) => m.nodes.findIndex((n, k) => k !== i && n.group && n.group === m.nodes[i].group && tree.includes(n.id));
  const canAdd = (m, tree, i) => !m.nodes[i].root && !tree.includes(m.nodes[i].id) && tree.length < MAX_POINTS && sibling(m, tree, i) < 0 && linked(m, tree, i);

  function click(mv, m, i, right) {
    const n = m.nodes[i], on = mv.tree.includes(n.id);
    if (right) {
      if (!on || !removable(m, mv.tree, i)) return;
      mv.tree = mv.tree.filter((id) => id !== n.id);
    } else {
      if (on) return;
      const sib = sibling(m, mv.tree, i);
      // đổi sang node cùng nhóm: chỉ khi node cũ không có node nào phía sau (như maxroll)
      const t = sib < 0 ? mv.tree : removable(m, mv.tree, sib) ? mv.tree.filter((id) => id !== m.nodes[sib].id) : null;
      if (!t || !canAdd(m, t, i)) return;
      mv.tree = t.concat(n.id);
    }
    P.changed('mercenary');
  }

  // toạ độ game → px của .d4t-TreeGraph (hằng số của maxroll)
  const px = (x) => x * 0.1299629623 + 1277.46, py = (y) => y * 0.2437424455 + 2558.42;
  const bg = (icon) => ({ backgroundImage: `url(${P.iconUrl(icon)})` });
  const cornerCls = (ax, ay, dx, dy, cx, cy) => (dx * dy > 0 ? (cx - ax > cy - ay ? 'd4t-corner-tr' : 'd4t-corner-bl') : (cx + cy > ax + ay ? 'd4t-corner-br' : 'd4t-corner-tl'));

  function treeView(mv, m) {
    const graph = h('div.d4t-TreeGraph'), S = D().skills;
    m.nodes.forEach((n, i) => {
      const cls = n.root === 1 ? ' d4t-node-merc-root' : n.root === 2 ? ' d4t-node-joint' : n.passive ? ' d4t-node-merc-passive' : ' d4t-node-merc-skill';
      const on = lit(m, mv.tree, i), en = !on && (n.root === 2 ? mv.tree.length < MAX_POINTS && linked(m, mv.tree, i) : canAdd(m, mv.tree, i));
      const el = h('div', { class: 'd4t-node' + cls + (on ? ' d4t-active' : en ? ' d4t-enabled' : ''), style: { left: px(n.x).toFixed(1) + 'px', top: py(n.y).toFixed(1) + 'px' } });
      if (n.power) { el.dataset.nodeId = n.id; el.dataset.power = n.power; }
      const id = n.root === 1 ? m.root : n.power;
      if (id) {
        const ic = h('div.d4t-icon', { style: bg(S[id].icon) });
        if (n.power) {
          ic.addEventListener('click', () => click(mv, m, i, P.isTouch() && mv.tree.includes(n.id))); // cảm ứng: chạm lại = bỏ
          ic.addEventListener('contextmenu', (e) => { e.preventDefault(); click(mv, m, i, true); });
          // node cùng nhóm: gạch chéo khi rê chuột (chỉ chọn 1)
          ic.addEventListener('mouseenter', () => m.nodes.forEach((o, k) => { if (k !== i && o.group === n.group) graph.children[k].classList.add('d4t-disabled'); }));
          ic.addEventListener('mouseleave', () => P.$$('.d4t-disabled', graph).forEach((x) => x.classList.remove('d4t-disabled')));
        }
        P.tip(ic, () => skillTip(id, n.passive || n.root === 1, n.power ? '<p class="c-warning">You may only select one ' + (n.passive ? 'Key Passive' : 'of these Skills') + '.</p>' : ''));
        el.append(ic);
      }
      graph.append(el);
    });
    m.conns.forEach(([a, b, k]) => {
      const n = m.nodes[a], o = m.nodes[b], on = lit(m, mv.tree, a) && lit(m, mv.tree, b);
      const free = (i) => m.nodes[i].root || mv.tree.includes(m.nodes[i].id) || sibling(m, mv.tree, i) < 0;
      const en = !on && mv.tree.length < MAX_POINTS && free(a) && free(b) && (lit(m, mv.tree, a) || lit(m, mv.tree, b));
      const st = on ? ' d4t-active' : en ? ' d4t-enabled' : '';
      const x1 = px(n.x), y1 = py(n.y), x2 = px(o.x), y2 = py(o.y), f = (x) => x.toFixed(1) + 'px';
      if (k) {
        graph.append(h('div', { class: 'd4t-corner ' + cornerCls(x1, y1, x2 - x1, y2 - y1, px(k[0]), py(k[1])) + st,
          style: { left: f(Math.min(x1, x2)), top: f(Math.min(y1, y2)), width: f(Math.abs(x2 - x1)), height: f(Math.abs(y2 - y1)) } }));
      } else {
        graph.append(h('div', { class: 'd4t-line' + st, style: { left: f(x1), top: f(y1), width: f(Math.hypot(x2 - x1, y2 - y1)), transform: `rotate(${Math.atan2(y2 - y1, x2 - x1).toPrecision(6)}rad)` } }));
      }
    });
    // co vừa khung (maxroll: chừa lề 66 / 36 / 36 / 36 quanh node)
    const xs = m.nodes.map((n) => px(n.x)), ys = m.nodes.map((n) => py(n.y));
    const L = Math.min(...xs) - 36, R = Math.max(...xs) + 36, T = Math.min(...ys) - 66, B = Math.max(...ys) + 36;
    const box = h('div.mercenary_MercenaryTree', graph);
    const fit = () => {
      const w = box.clientWidth, t = box.clientHeight;
      if (!w || !t) return;
      const s = +Math.min(w / (R - L), t / (B - T)).toFixed(3);
      graph.style.transform = `translate(${(w / 2 - (L + R) / 2 * s).toFixed(0)}px, ${(t / 2 - (T + B) / 2 * s).toFixed(0)}px) scale(${s})`;
    };
    new ResizeObserver(fit).observe(box);
    return box;
  }

  // ======================================================================
  // Tooltip + picker
  // ======================================================================
  function skillTip(id, passive, foot) {
    const s = D().skills[id];
    return `<div class="gtip sktip"><div class="sk-frame${passive ? ' passive' : ''}"><div class="sk-ic" style="background-image:url(${P.iconUrl(s.icon)})"></div></div>
      <div class="sk-title">${P.esc(s.name)}</div>
      ${s.tag && !passive ? `<div class="sk-tags"><div class="sk-tag primary">${P.esc(s.tag)}</div></div>` : ''}
      <div class="gtip-sep"></div><div class="sk-desc">${s.desc}${foot || ''}</div></div>`;
  }
  const trigger = (id) => {
    if (!id) return null;
    const t = D().triggers.find((x) => x.id === id);
    if (t) return t;
    const s = P.data().skills[id];
    return s ? { id, name: s.name, icon: s.icon, text: 'Cast when the player casts ' + s.name } : null;
  };

  let pop = null;
  function closePop() { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', onKey, true); } }
  function outside(e) { if (!pop.contains(e.target)) closePop(); }
  function onKey(e) { if (e.key === 'Escape') closePop(); }
  function openPop(at, el) {
    closePop();
    P.hideTip();
    const r = at.getBoundingClientRect();
    pop = h('div.merc-pop', { style: { left: r.left + scrollX + 'px', top: r.bottom + scrollY + 'px' } }, el);
    document.body.append(pop);
    const w = pop.getBoundingClientRect();
    if (w.right > innerWidth - 8) pop.style.left = innerWidth - 8 - w.width + scrollX + 'px';
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey, true);
  }

  function mercButton(id, { disabled, onclick, onright } = {}) {
    const m = byId(id);
    return h('div.mercenary_MercenaryButton' + (disabled ? '.mercenary_disabled' : ''), {
      onclick: disabled ? null : onclick, oncontextmenu: (e) => { e.preventDefault(); if (!disabled && onright) onright(); },
    },
    h('div.mercenary_MercenaryButton__icon' + (m ? '.mercenary_icon_' + m.portrait : '.mercenary_empty'), m ? null : '+'),
    h('div.mercenary_MercenaryButton__name', m ? m.name : 'None'));
  }
  // onnone: cảm ứng không có chuột phải → thêm ô "None" để bỏ
  const mercPicker = (skip, onpick, onnone) => h('div.mercenary_MercenaryPicker', P.isTouch() && onnone ? mercButton(null, { onclick: () => { closePop(); onnone(); } }) : null, D().list.map((m) => mercButton(m.id, { disabled: skip.includes(m.id), onclick: () => { closePop(); onpick(m.id); } })));

  function skillButton(mv, i) {
    const id = mv.supportSkills[i], s = i ? trigger(id) : id && D().skills[id];
    const el = h('div.mercenary_SkillButton' + (i ? '.mercenary_secondary' : '') + (s ? '' : '.mercenary_empty'), {
      onclick: () => {
        if (!mv.support) return;
        const ids = i ? P.variant().skills.bar.filter(Boolean).concat(D().triggers.map((t) => t.id)) : byId(mv.support).skills;
        openPop(el, h('div.mercenary_SkillPicker', ids.map((x) => {
          const o = i ? trigger(x) : D().skills[x];
          if (!o) return null;
          const row = h('div.mercenary_SkillPicker__skill', { onclick: () => { closePop(); mv.supportSkills[i] = x; P.changed('mercenary'); } },
            h('div.mercenary_SkillPicker__icon', { style: bg(o.icon) }), h('div.mercenary_SkillPicker__name', o.name));
          P.tip(row, () => (i ? P.esc(o.text) : skillTip(x)));
          return row;
        }), P.isTouch() && mv.supportSkills[i] ? h('div.mercenary_SkillPicker__skill', { onclick: () => { closePop(); mv.supportSkills[i] = null; P.changed('mercenary'); } }, h('div.mercenary_SkillPicker__name', '✕ Bỏ')) : null));
      },
      oncontextmenu: (e) => { e.preventDefault(); if (mv.supportSkills[i]) { mv.supportSkills[i] = null; P.changed('mercenary'); } },
    }, s ? h('div.mercenary_SkillButton__icon', { style: bg(s.icon) }) : null);
    P.tip(el, () => (s ? (i ? P.esc(s.text) : skillTip(id)) : ''));
    return el;
  }

  // ======================================================================
  P.renderMercenary = function renderMercenary(root) {
    closePop();
    const v = P.variant(), mv = v.mercenary = v.mercenary || empty();
    const m = byId(mv.id);
    const set = (o) => { Object.assign(mv, o); P.changed('mercenary'); };
    const hired = mercButton(mv.id, {
      onclick: () => openPop(hired, mercPicker([], (id) => {
        if (id === mv.id) return;
        set(Object.assign({ id, tree: [] }, id === mv.support ? { support: null, supportSkills: [null, null] } : null));
      }, mv.id && (() => set(empty())))),
      onright: () => mv.id && set(empty()),
    });
    const sup = mercButton(mv.support, {
      disabled: !mv.id,
      onclick: () => openPop(sup, mercPicker([mv.id], (id) => { if (id !== mv.support) set({ support: id, supportSkills: [null, mv.supportSkills[1]] }); }, mv.support && (() => set({ support: null, supportSkills: [null, null] })))),
      onright: () => mv.support && set({ support: null, supportSkills: [null, null] }),
    });
    root.replaceChildren(h('div.mercenary_MercenaryView',
      h('div.mercenary_ActiveMercenary',
        h('div.mercenary_ActiveMercenary__block', h('div.mercenary_ActiveMercenary__title', 'Hired'), h('div.mercenary_ActiveMercenary__content', hired)),
        h('div.mercenary_ActiveMercenary__block.mercenary_group', h('div.mercenary_ActiveMercenary__title', 'Reinforcement'),
          h('div.mercenary_ActiveMercenary__content', sup, h('div.mercenary_ActiveMercenary__skills', skillButton(mv, 0), skillButton(mv, 1))))),
      h('div.mercenary_MercenaryView__treeWrapper', m ? treeView(mv, m) : null)));
  };

  // tên lính thuê, skill đã chọn trên cây, chi viện (tab Compare)
  const names = (mv) => {
    const m = mv && byId(mv.id), r = mv && byId(mv.support), nm = (id) => (D().skills[id] || P.data().skills[id] || { name: id }).name;
    return m ? [m.name + (mv.tree.length ? ': ' + m.nodes.filter((n) => mv.tree.includes(n.id) && n.power).map((n) => nm(n.power)).join(' + ') : ''),
      ...(r ? ['chi viện ' + r.name + (mv.supportSkills[0] ? ': ' + nm(mv.supportSkills[0]) : '')] : [])] : [];
  };
  P.merc = { has: () => !!D(), names, empty, normalize, sources, active, byId, FX };
})(window.P);
