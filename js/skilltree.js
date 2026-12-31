/* skilltree.js — tab "Skill Tree": vẽ cây skill y như maxroll (div đặt tuyệt đối + CSS css/skilltree.css),
 * click trái = +1 rank (Shift = +5), click phải = -1 rank (Shift = -5).
 *
 * Toạ độ: giống maxroll — left = x·0.1299629623 + 1277.46, top = y·0.2437424455 + 2558.42
 * trên nền 2560×5120 (tree-rogue.webp). Đường nối: thẳng, hoặc góc bo (corner) theo paths
 * (arCustomPathPositions của game). Root nối nhau bằng "large line" tô theo level.
 *
 * Luật cộng điểm:
 *  - Node chỉ học được khi nối (links) với node root hoặc node đã học.
 *  - Node cùng exclusiveGroup (>=0) chỉ chọn 1.
 *  - Không vượt maxRank, không vượt giới hạn điểm (người dùng đặt).
 *  - Root mở theo level; cluster là node trung chuyển, đi xuyên qua được.
 *  - Bỏ điểm không được làm đứt kết nối của node khác (nếu đứt → chặn).
 */
(function (P) {
  'use strict';
  const { h } = P;

  // Giới hạn điểm: người dùng tự đặt (0 = không giới hạn). TODO: theo FORMULA.md nếu có luật.
  const maxPoints = () => P.variant().skills.max || 0;

  const tree = () => (P.data() || {}).skillTree;
  const alloc = () => P.variant().skills.tree;

  function spent(a) { return Object.values(a || alloc()).reduce((s, r) => s + r, 0); }

  // Root mở theo level nhân vật; cluster là node trung chuyển (không cộng điểm, đi xuyên qua được)
  function isRoot(n) { return n.kind === 'root' && (n.reqLevel || 0) <= P.variant().level; }
  function isPass(n) { return n.kind === 'cluster'; }

  // BFS: node nào đang "được nối" từ root qua node đã học
  function reachable(a) {
    const t = tree();
    const ok = new Set();
    const q = [];
    t.nodes.forEach((n, i) => { if (isRoot(n)) { ok.add(i); q.push(i); } });
    while (q.length) {
      const i = q.shift();
      for (const j of neighbors(i)) {
        if (ok.has(j)) continue;
        if (a[j] > 0 || isRoot(t.nodes[j]) || isPass(t.nodes[j])) { ok.add(j); q.push(j); }
      }
    }
    return ok;
  }

  let adjCache = null, adjFor = null;
  function neighbors(i) {
    const t = tree();
    if (adjFor !== t) {
      adjFor = t;
      adjCache = t.nodes.map(() => new Set());
      t.nodes.forEach((n, a) => (n.links || []).forEach((b) => { if (adjCache[b]) { adjCache[a].add(b); adjCache[b].add(a); } }));
      (t.connections || []).forEach(([a, b]) => { if (adjCache[a] && adjCache[b]) { adjCache[a].add(b); adjCache[b].add(a); } });
    }
    return adjCache[i] || [];
  }

  function canAdd(i) {
    const t = tree(), a = alloc(), n = t.nodes[i];
    if (n.kind === 'root' || isPass(n)) return 'Node này không cộng điểm';
    if (n.reqLevel && n.reqLevel > P.variant().level) return 'Cần level ' + n.reqLevel;
    if ((a[i] || 0) >= (n.maxRank || 1)) return 'Đã max rank';
    if (maxPoints() && spent() >= maxPoints()) return 'Hết điểm skill (' + maxPoints() + ')';
    if (!(a[i] > 0)) {
      const ok = reachable(a);
      if (![...neighbors(i)].some((j) => ok.has(j))) return 'Chưa nối với node đã học';
      if (n.exclusiveGroup >= 0) {
        const other = t.nodes.findIndex((m, j) => j !== i && m.exclusiveGroup === n.exclusiveGroup && a[j] > 0);
        if (other >= 0) return 'Chỉ chọn 1 trong nhóm (đã chọn ' + nodeName(t.nodes[other]) + ')';
      }
    }
    return null;
  }

  function canRemove(i) {
    const a = alloc();
    if (!(a[i] > 0)) return 'Chưa học';
    if (a[i] > 1) return null;
    const test = Object.assign({}, a);
    delete test[i];
    const ok = reachable(test);
    const broken = Object.keys(test).filter((k) => test[k] > 0 && !ok.has(+k));
    return broken.length ? 'Bỏ node này sẽ làm đứt ' + broken.length + ' node khác' : null;
  }

  function nodeName(n) {
    const d = P.data();
    const s = n.power && d.skills[n.power];
    if (n.kind === 'mod' && s) {
      const m = (s.mods || []).find((x) => x.key === n.mod);
      return m ? m.name : n.reward;
    }
    if (s) return s.name;
    if (n.kind === 'root') return rootLabel(n);
    return '';
  }

  // Tên nhánh root = category của skill nối trực tiếp (Basic, Core…)
  function rootLabel(n) {
    const d = P.data(), t = tree();
    const cats = (n.links || []).map((j) => t.nodes[j] && t.nodes[j].power && d.skills[t.nodes[j].power]).filter(Boolean).map((s) => s.category);
    return (cats[0] || 'Nhánh') + (n.reqLevel ? ' · Lv ' + n.reqLevel : '');
  }

  function nodeTooltip(i) {
    const d = P.data(), n = tree().nodes[i], a = alloc();
    const s = n.power && d.skills[n.power];
    let desc = s ? s.desc : '';
    let sub = n.kind;
    if (n.kind === 'mod' && s) {
      const m = (s.mods || []).find((x) => x.key === n.mod);
      desc = m ? m.desc : '';
      sub = 'Nâng cấp của ' + s.name;
    } else if (s) sub = s.category + (s.tags && s.tags.length ? ' · ' + s.tags.join(', ') : '');
    const why = canAdd(i);
    return `<div class="tt-title">${P.esc(nodeName(n))}</div>
      <div class="tt-sub">${P.esc(sub)} · Rank ${a[i] || 0}/${n.maxRank || 1}${n.reqLevel ? ' · Cấp ' + n.reqLevel : ''}</div>
      <div class="tt-desc">${desc || ''}</div>
      ${why && !(a[i] > 0) ? `<div class="tt-sub c-warn">${P.esc(why)}</div>` : ''}
      <div class="tt-hint">Click trái +1 · Click phải −1</div>`;
  }

  P.skilltree = {
    maxPoints,
    spent,
    allocatedPowers() {
      const t = tree();
      if (!t) return [];
      const a = alloc();
      return t.nodes.filter((n, i) => a[i] > 0 && n.power && n.kind !== 'mod').map((n) => n.power);
    },
  };

  const s0 = (n) => n.power && P.data().skills[n.power];
  const modInfo = (n) => (s0(n) && (s0(n).mods || []).find((x) => x.key === n.mod)) || null;


  // ---------- toạ độ / pan-zoom (như maxroll .d4t-TreeGraph) ----------
  const SX = 0.1299629623, OX = 1277.46, SY = 0.2437424455, OY = 2558.42;
  const px = (x) => x * SX + OX, py = (y) => y * SY + OY;
  let view = null; // { x, y, s } — giữ qua các lần render

  // rank cộng thêm từ gear / talisman cho 1 skill ("+N to X Skills")
  function addedRanks() {
    let res;
    try { res = P.calc.collect(P.variant(), P.data()); } catch (e) { return () => 0; }
    const rb = (res.rankBonus || []).filter((r) => !r.off);
    return (s) => rb.reduce((acc, r) => {
      const t = r.target.replace(/ Skills$/, '');
      return acc + (t === 'All' || t === s.name || (s.tags || []).includes(t) || s.category === t ? r.n : 0);
    }, 0);
  }

  P.renderSkillTree = function renderSkillTree(root) {
    const t = tree();
    if (!t || !t.nodes || !t.nodes.length) {
      root.replaceChildren(h('div.panel.muted', 'Data chưa có skill tree.'));
      return;
    }
    const d = P.data(), a = alloc(), lvl = P.variant().level || 70;
    const ok = reachable(a);
    const byId = new Map(t.nodes.map((n, i) => [i, n]));
    const plus = addedRanks();

    // trạng thái node (như maxroll): active / enabled / disabled / locked
    const exclTaken = (n, i) => n.exclusiveGroup >= 0 && t.nodes.some((m, j) => j !== i && m.exclusiveGroup === n.exclusiveGroup && a[j] > 0);
    const levelLocked = (n) => (n.reqLevel || 0) > Math.max(lvl, 2);
    const active = (n, i) => {
      if (n.kind === 'root') return !levelLocked(n);
      // joint (như maxroll): sáng khi ≥ 2 node kề đang active
      if (isPass(n)) return [...neighbors(i)].filter((j) => !isPass(byId.get(j)) && active(byId.get(j), j)).length >= 2;
      return a[i] > 0;
    };
    const act = t.nodes.map((n, i) => active(n, i));
    const enabled = t.nodes.map((n, i) => !act[i] && (isPass(n) ? ok.has(i) && !levelLocked(n) : n.kind !== 'root' && !canAdd(i)));

    const graph = h('div.d4t-TreeGraph.d4t-class-' + P.build.cls);
    const at = (n) => ({ left: px(n.x).toFixed(1) + 'px', top: py(n.y).toFixed(1) + 'px' });
    const locked = (n) => h('div.d4t-locked', h('div.d4t-lock'), h('div.d4t-points', n.reqLevel));

    // root: sắp theo level → Basic, Core, Agility, Subterfuge, Imbuements, Ultimate
    const roots = t.nodes.map((n, i) => [n, i]).filter(([n]) => n.kind === 'root').sort((x, y) => (x[0].reqLevel || 0) - (y[0].reqLevel || 0));
    roots.forEach(([n, i], k) => {
      const info = (t.roots || [])[k] || {};
      const on = !levelLocked(n);
      const el = h('div.d4t-node.d4t-node-root.d4t-v2' + (on ? '.d4t-active' : '') + (k === 5 ? '.d4t-ult' : ''), { style: at(n) },
        on ? h('div.d4t-icon', { style: { backgroundImage: P.hasIcon(info.icon) ? `url(${P.iconUrl(info.icon)})` : '' } }) : locked(n));
      P.tip(el, () => `<div class="tt-title">${P.esc(info.name || 'Nhánh')}</div>${n.reqLevel ? `<div class="tt-sub">Mở ở level ${n.reqLevel}</div>` : ''}`);
      graph.append(el);
    });

    // node thường + joint
    t.nodes.forEach((n, i) => {
      if (n.kind === 'root') return;
      if (isPass(n)) {
        graph.append(h('div.d4t-node.d4t-node-joint' + (act[i] ? '.d4t-active' : enabled[i] ? '.d4t-enabled' : ''), { style: at(n) }, levelLocked(n) ? locked(n) : null));
        return;
      }
      const sk = s0(n), mi = n.kind === 'mod' ? modInfo(n) : null;
      const rank = a[i] || 0;
      let cls, icon, frame = null;
      if (n.kind === 'skill') { cls = 'd4t-node-skill-v2'; icon = sk && sk.icon; }
      else if (mi && mi.frame) { cls = 'd4t-node-mod'; icon = sk && sk.icon; frame = mi.frame; } // Upgrade A/B/C: khung riêng
      else { cls = 'd4t-node-mod-minor'; icon = (mi && mi.icon) || (sk && sk.icon); }
      const dis = !act[i] && (exclTaken(n, i) || levelLocked(n));
      const added = n.kind === 'skill' && sk ? plus(sk) : 0;
      const L = rank + added;
      const el = h('div', {
        class: ['d4t-node', cls, act[i] ? 'd4t-active' : '', enabled[i] ? 'd4t-enabled' : '', dis ? 'd4t-disabled' : ''].join(' '),
        'data-node-id': n.id, style: at(n),
      },
      h('div.d4t-icon', { style: { backgroundImage: P.hasIcon(icon) ? `url(${P.iconUrl(icon)})` : '' } }),
      frame && P.hasIcon(frame) ? h('div.d4t-frame', { style: { backgroundImage: `url("${P.iconUrl(frame)}")` } }) : null,
      (n.maxRank || 1) > 1 && L > 0 ? h('div.d4t-rank', `${rank}/${n.maxRank}`, added ? h('span.d4-color-blue', '+' + added) : null) : null,
      levelLocked(n) ? locked(n) : null);
      el.addEventListener('click', (e) => {
        if (dragged) return;
        let k = e.shiftKey ? 5 : 1, did = 0;
        while (k-- > 0 && !canAdd(i)) { a[i] = (a[i] || 0) + 1; did++; }
        if (!did) { P.toast(canAdd(i), 'warn'); return; }
        P.changed('skills');
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (dragged) return;
        let k = e.shiftKey ? 5 : 1, did = 0;
        while (k-- > 0 && !canRemove(i)) {
          if (--a[i] <= 0) delete a[i];
          did++;
        }
        if (!did) { P.toast(canRemove(i), 'warn'); return; }
        if (!(a[i] > 0)) { // gỡ skill khỏi skill bar nếu không còn học
          const left = new Set(P.skilltree.allocatedPowers());
          const bar = P.variant().skills.bar;
          bar.forEach((id, k2) => { if (id && !left.has(id)) bar[k2] = null; });
        }
        P.changed('skills');
      });
      P.tip(el, () => nodeTooltip(i));
      graph.append(el);
    });

    // large line giữa các root liên tiếp, phần đã mở (theo level) tô đỏ
    roots.forEach(([n], k) => {
      if (!k) return;
      const m = roots[k - 1][0];
      const x1 = px(m.x), y1 = py(m.y), x2 = px(n.x), y2 = py(n.y);
      const len = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1);
      const i0 = m.reqLevel || 0, i1 = n.reqLevel || 0;
      const fill = lvl > i0 || i0 >= i1 ? Math.min(1, i0 >= i1 ? 1 : (lvl - i0) / (i1 - i0)) : 0;
      graph.append(h('div.d4t-large-line', { style: { left: x1.toFixed(1) + 'px', top: y1.toFixed(1) + 'px', width: len.toFixed(1) + 'px', transform: `rotate(${ang.toPrecision(6)}rad)` } },
        fill > 0 ? h('div.d4t-fill', { style: { width: (fill * len).toFixed(1) + 'px' } }) : null));
    });

    // đường nối: thẳng hoặc góc bo (1 hoặc 2 corner) — như maxroll
    const cornerCls = (x1, y1, dx, dy, cx, cy) => (dx * dy > 0 ? (cy - y1 > cx - x1 ? 'd4t-corner-tr' : 'd4t-corner-bl') : (cy + y1 > cx + x1 ? 'd4t-corner-br' : 'd4t-corner-tl'));
    (t.connections || []).forEach(([i, j], ci) => {
      const n = byId.get(i), m = byId.get(j);
      if (!n || !m) return;
      const lit = (k, nn) => (nn.kind === 'root' || isPass(nn) ? act[k] : a[k] > 0);
      const on = lit(i, n) && lit(j, m);
      const en = !on && ((lit(i, n) && enabled[j]) || (lit(j, m) && enabled[i]));
      const state = on ? ' d4t-active' : en ? ' d4t-enabled' : '';
      const x1 = px(n.x), y1 = py(n.y), x2 = px(m.x), y2 = py(m.y);
      const corner = (ax, ay, cx, cy, bx, by) => h('div', {
        class: 'd4t-corner d4t-v2 ' + cornerCls(ax, ay, bx - ax, by - ay, cx, cy) + state,
        style: { left: Math.min(ax, bx).toFixed(1) + 'px', top: Math.min(ay, by).toFixed(1) + 'px', width: Math.abs(bx - ax).toFixed(1) + 'px', height: Math.abs(by - ay).toFixed(1) + 'px' },
      });
      const path = (t.paths || [])[ci] || [];
      if (path.length === 1) {
        graph.append(corner(x1, y1, px(path[0][0]), py(path[0][1]), x2, y2));
      } else if (path.length === 2) {
        const bx = px(path[0][0]), by = py(path[0][1]), lx = px(path[1][0]), ly = py(path[1][1]);
        const mx = (bx + lx) / 2, my = (by + ly) / 2;
        graph.append(corner(x1, y1, bx, by, mx, my), corner(mx, my, lx, ly, x2, y2));
      } else {
        const len = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1);
        graph.append(h('div', { class: 'd4t-line d4t-v2' + state, style: { left: x1.toFixed(1) + 'px', top: y1.toFixed(1) + 'px', width: len.toFixed(1) + 'px', transform: `rotate(${ang.toPrecision(6)}rad)` } }));
      }
    });

    // ---------- pan / zoom ----------
    const scroll = h('div.d4t-PlannerTreeScroll', graph);
    let dragged = false;
    const apply = () => {
      graph.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`;
      graph.style.setProperty('--scale', view.s);
    };
    // vùng có node (px maxroll)
    const xs = t.nodes.map((n) => px(n.x)), ys = t.nodes.map((n) => py(n.y));
    const box = { x0: Math.min(...xs) - 140, x1: Math.max(...xs) + 140, y0: Math.min(...ys) - 140, y1: Math.max(...ys) + 140 };
    const fit = (all) => {
      const W = scroll.clientWidth || 900, H = scroll.clientHeight || 620;
      const s = all ? Math.min(W / (box.x1 - box.x0), H / (box.y1 - box.y0)) : Math.min(0.5, W / (box.x1 - box.x0));
      view = { s, x: W / 2 - ((box.x0 + box.x1) / 2) * s, y: all ? H / 2 - ((box.y0 + box.y1) / 2) * s : 20 - box.y0 * s };
      apply();
    };
    const zoomAt = (f, cx, cy) => {
      const s = Math.max(0.12, Math.min(1.5, view.s * f));
      view.x = cx - (cx - view.x) * (s / view.s);
      view.y = cy - (cy - view.y) * (s / view.s);
      view.s = s;
      apply();
    };
    scroll.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = scroll.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    scroll.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      const sx = e.clientX, sy = e.clientY, vx = view.x, vy = view.y;
      dragged = false;
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!dragged && Math.hypot(dx, dy) < 5) return;
        dragged = true;
        view.x = vx + dx; view.y = vy + dy;
        apply();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        setTimeout(() => { dragged = false; }, 0);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });

    const max = maxPoints();
    const center = () => { const r = scroll.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
    root.replaceChildren(
      h('div.sec-sub',
        h('span', 'Level: ', h('span.num-box', lvl)),
        h('span', 'Points: ', h('span.num-box.orange', spent())),
        h('span', 'Remaining: ', h('span.num-box' + (max && spent() >= max ? '.red' : ''), max ? max - spent() : '∞')),
        h('label.muted.sm', 'Giới hạn ', h('input.input.sm.num', { type: 'number', min: 0, value: max || '', placeholder: '∞', title: '0 hoặc trống = không giới hạn', onchange: (e) => { P.variant().skills.max = parseInt(e.target.value, 10) || 0; P.changed('skills'); } })),
        h('span.grow'),
        h('button.btn.ghost.sm', { onclick: () => { if (confirm('Xoá toàn bộ điểm skill tree?')) { P.variant().skills.tree = {}; P.variant().skills.talents = {}; P.changed('skills'); } } }, 'Reset')),
      h('div.tree-wrap.st-wrap', scroll,
        h('div.zoom-ctl',
          h('button.btn', { title: 'Phóng to', onclick: () => zoomAt(1.3, ...center()) }, '+'),
          h('button.btn', { title: 'Thu nhỏ', onclick: () => zoomAt(1 / 1.3, ...center()) }, '−'),
          h('button.btn', { title: 'Về đầu cây', onclick: () => fit(false) }, '⌖'),
          h('button.btn', { title: 'Xem toàn bộ cây', onclick: () => fit(true) }, '⤢'))));
    if (view) apply(); else requestAnimationFrame(() => fit(false));
  };
})(window.P);
