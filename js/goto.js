/* js/goto.js — từ 1 dòng bonus (Damage Modifiers, Calculations) đi tới gốc của nó: món đồ, charm / seal, node paragon, glyph, skill, cơ chế class, Mercenary.
 *   P.goto.of(nguồn)       → [{ id, label, go() }] (gộp nguồn cùng một chỗ); rỗng = không có chỗ để đi (mặc định của game, nhập tay)
 *   P.goto.byName(tên)     → như trên, tìm theo tên aspect / unique / charm / bộ (nhóm "Đòn thêm")
 *   P.goto.skill(id) · P.goto.slots([ô đồ]) → skill trên cây / món đồ
 *   P.goto.button(targets) → nút ↗: 1 gốc → đi luôn, nhiều gốc → hiện danh sách để chọn
 * Nguồn nhận biết bằng `key` (calc.js đặt); nguồn không suy được từ key ghi thêm `at`.
 */
(function (P) {
  'use strict';
  const h = P.h;
  const q1 = (sel, root) => (root || document).querySelector(sel);

  // nháy sáng chỗ vừa đi tới
  function flash(els, scroll) {
    els = [].concat(els).filter(Boolean);
    if (scroll && els[0]) els[0].scrollIntoView({ block: 'center', behavior: 'instant' });
    els.forEach((el) => { el.classList.remove('go-flash'); void el.offsetWidth; el.classList.add('go-flash'); setTimeout(() => el.classList.remove('go-flash'), 2600); });
  }
  const tab = (id) => { P.app.setTab(id); q1('#sec-build').scrollIntoView({ block: 'start', behavior: 'instant' }); };
  const inGear = (sel) => { tab('gear'); flash(q1('#sec-gear ' + sel), true); };

  // ---- món đồ: mở cửa sổ món, nháy đúng dòng ----
  const LINE = { Gear: 'affixes', Tempering: 'tempers', Transfiguration: 'transfig' };
  function lineOf(part, i) {
    if (LINE[part]) return `.ed-sec[data-sec=${LINE[part]}] .ed-line:nth-of-type(${+i + 2})`; // div đầu là tiêu đề mục
    if (/^aspect/.test(part)) return `.ed-line[data-asp=${part}]`;
    return { unique: '.ed-line.power.mythic', gem: '.ed-sockets', rune: '.ed-sockets', horadric: '.ed-sec[data-sec=horadric]' }[part] || null;
  }
  function item(slot, sel) {
    const it = P.itemInfo(P.variant().gear[slot], slot);
    return { id: 'item:' + slot, label: P.slotLabel(slot) + (it ? ': ' + it.name : ''), sel: [sel],
      go() { P.itemDialog(slot); const dlg = [...document.querySelectorAll('.dlg')].pop(); flash(this.sel.filter(Boolean).map((s) => q1(s, dlg)), true); } };
  }

  // ---- talisman ----
  function talisman(key) {
    const [, a, sid] = key.split(':'), t = P.variant().talisman || {}, D = P.data();
    if (a === 'set') {
      const s = D.charmSets[sid], at = (t.charms || []).map((c, i) => [c && D.charms[c.id], i]).filter(([c]) => c && s.members.some((m) => D.charms[m] && D.charms[m].name === c.name)).map(([, i]) => i);
      return { id: 'set:' + sid, label: 'Bộ charm: ' + s.name, go: () => { tab('gear'); flash(at.map((i) => document.querySelectorAll('#sec-gear .tal-charm')[i]), true); if (!at.length) flash(q1('#sec-gear .tal'), true); } };
    }
    const seal = a === 'seal', def = seal ? D.seals && t.seal && D.seals[t.seal.id] : D.charms[((t.charms || [])[a] || {}).id];
    return { id: 'tal:' + a, label: (seal ? 'Seal' : 'Charm') + (def ? ': ' + def.name : ''), go: () => P.talisman.dialog(seal ? 'seal' : +a) };
  }

  // ---- paragon, skill ----
  const board = (bi) => { const b = P.variant().paragon.boards[bi], d = b && P.data().paragon.boards[b.id]; return d ? d.name : 'Board ' + (+bi + 1); };
  function glyph(bi) {
    const b = P.variant().paragon.boards[bi], d = b && P.data().paragon, idx = b ? d.boards[b.id].cells.findIndex((k) => k && d.nodes[k] && d.nodes[k].rarity === 'socket') : -1;
    return { id: 'glyph:' + bi, label: `Glyph ${b && d.glyphs[b.glyph] ? d.glyphs[b.glyph].name : ''} (${board(bi)})`, go: () => { tab('paragon'); P.paragon.focus([[+bi, idx]]).then(flash); } };
  }
  const pnode = (bi, idx) => ({ id: 'pg:' + bi, label: 'Paragon: ' + board(bi), cells: [[+bi, +idx]], go() { tab('paragon'); P.paragon.focus(this.cells).then(flash); } });
  function skill(id, mod) {
    const s = P.data().skills[id], i = P.data().skillTree.nodes.findIndex((n) => n.power === id && (mod ? n.mod === mod : n.kind === 'skill'));
    if (!s || i < 0) return null;
    const m = mod && (s.mods || []).find((x) => x.key === mod);
    return { id: 'skill:' + i, label: `Skill: ${s.name}${m ? ' — ' + m.name : ''}`, go: () => { tab('skills'); P.focusSkillNode(i).then(flash); } };
  }

  function target(x) {
    const p = (x.at || x.key).split(':'), v = P.variant(), D = P.data();
    if (v.gear[p[0]]) return item(p[0], lineOf(p[1], p[2]));
    switch (p[0]) {
      case 'tal': return talisman(x.key);
      case 'pg': return pnode(p[1], p[2]);
      case 'glyph': return glyph(p[1]);
      case 'mod': return skill(p[1], p[2]);
      case 'buff': return skill(p[1]);
      case 'mech': return { id: 'mech', label: D.mechanic.title + ': ' + x.label, go: () => inGear('.eq-mechanic') };
      case 'exp': return { id: 'exp', label: 'Weapon Expertise', go: () => inGear('.eq-expertise') };
      case 'merc': return { id: 'merc:' + p[1], label: 'Mercenary: ' + x.label, go: () => { tab('merc'); // cây co vừa khung sau khi vẽ (ResizeObserver) → chờ xong mới cuộn
        requestAnimationFrame(() => requestAnimationFrame(() => flash(q1(`#sec-merc [data-power="${p[1]}"]`) || q1('#sec-merc .mercenary_ActiveMercenary'), true))); } };
      default: return null;
    }
  }
  const merge = (list) => {
    const m = new Map();
    list.filter(Boolean).forEach((t) => {
      const o = m.get(t.id);
      if (!o) m.set(t.id, t);
      else if (t.sel) o.sel.push(...t.sel.filter((s) => !o.sel.includes(s)));
      else if (t.cells) o.cells.push(...t.cells.filter((c) => !o.cells.some((d) => d[0] === c[0] && d[1] === c[1])));
    });
    return [...m.values()];
  };
  const of = (src) => merge([].concat(...src.map((x) => (x.key === 'berserking' ? [].concat(...x.label.replace(/^Berserking \(|\)$/g, '').split(', ').map(byName)) : x.key === 'ferocity' || (/^(?:op|stk):/.test(x.key) && !x.at) ? [].concat(...(x.from || []).map(byName)) : target(x)))));

  function byName(name) {
    const v = P.variant(), D = P.data(), out = [];
    Object.entries(v.gear).forEach(([slot, g]) => {
      if (!g) return;
      ['aspect', 'aspect2'].forEach((k) => { if (g[k] && D.aspects[g[k]] && D.aspects[g[k]].name === name) out.push(item(slot, lineOf(k))); });
      if (g.kind === 'unique' && (D.uniques[g.unique] || {}).name === name) out.push(item(slot, lineOf('unique')));
    });
    ((v.talisman || {}).charms || []).forEach((c, i) => { if (c && (D.charms[c.id] || {}).name === name) out.push(talisman('tal:' + i)); });
    Object.entries(D.charmSets || {}).forEach(([sid, s]) => { if (s.name === name) out.push(talisman('tal:set:' + sid)); });
    // "Skill — Nhánh" hoặc tên skill (nguồn Berserking)
    const [sn, mn] = name.split(' — '), sk = Object.values(D.skills).find((x) => x.name === sn && !x.isPassive);
    if (sk) { const m = mn && (sk.mods || []).find((x) => x.name === mn); out.push(skill(sk.id, m && m.key)); }
    else if (/Expertise$/.test(name)) out.push(target({ key: 'exp:' + name, label: name }));
    return merge(out);
  }

  // ---- nút ↗ + danh sách ----
  let menu = null;
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() { if (!menu) return; menu.remove(); menu = null; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('scroll', close); }
  const run = (t) => { close(); P.hideTip(); t.go(); };
  function open(at, list) {
    close(); P.hideTip();
    menu = h('div.go-menu', h('div.go-head', `${list.length} nơi cộng dòng này`), list.map((t) => h('button', { type: 'button', onclick: () => run(t) }, t.label)));
    document.body.append(menu);
    const r = at.getBoundingClientRect(), m = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.right - m.width, innerWidth - m.width - 8)) + 'px';
    menu.style.top = (r.bottom + m.height + 8 > innerHeight ? Math.max(8, r.top - m.height - 4) : r.bottom + 4) + 'px';
    document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); window.addEventListener('scroll', close, { passive: true });
  }
  function button(list) {
    if (!list.length) return null;
    const txt = list.length > 1 ? `Đi tới gốc (${list.length} nơi)` : 'Đi tới gốc — ' + list[0].label;
    return h('button.go-btn', { type: 'button', title: txt, 'aria-label': txt, onclick: (e) => { e.stopPropagation(); list.length > 1 ? open(e.currentTarget, list) : run(list[0]); } }, '↗');
  }
  P.goto = { of, byName, button, skill: (id) => merge([skill(id)]), slots: (l) => merge(l.filter((s) => P.variant().gear[s]).map((s) => item(s, '.ed-top'))) };
})(window.P);
