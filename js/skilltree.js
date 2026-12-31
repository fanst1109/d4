/* skilltree.js — tab "Skill Tree": vẽ cây skill bằng SVG từ toạ độ game,
 * click trái = +1 rank, click phải = -1 rank.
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

  let pz = null;
  P.renderSkillTree = function renderSkillTree(root) {
    const t = tree();
    if (!t || !t.nodes || !t.nodes.length) {
      root.replaceChildren(h('div.panel.muted', 'Data chưa có skill tree.'));
      return;
    }
    const a = alloc();
    const ok = reachable(a);
    const b = t.bounds || t.nodes.reduce((acc, n) => ({
      minX: Math.min(acc.minX, n.x), minY: Math.min(acc.minY, n.y), maxX: Math.max(acc.maxX, n.x), maxY: Math.max(acc.maxY, n.y),
    }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    const pad = 400;
    // Toạ độ game: y lớn = lên trên → lật trục y
    const X = (n) => n.x, Y = (n) => -n.y;
    const vb = { x: b.minX - pad, y: -b.maxY - pad, w: b.maxX - b.minX + pad * 2, h: b.maxY - b.minY + pad * 2 };

    const lines = P.svg('g', { class: 'st-links' });
    const seen = new Set();
    t.nodes.forEach((n, i) => neighbors(i).forEach((j) => {
      const key = i < j ? i + '-' + j : j + '-' + i;
      if (seen.has(key)) return;
      seen.add(key);
      const m = t.nodes[j];
      const lit = (k, nn) => a[k] > 0 || (ok.has(k) && (nn.kind === 'root' || isPass(nn)));
      const on = lit(i, n) && lit(j, m);
      lines.append(P.svg('line', { x1: X(n), y1: Y(n), x2: X(m), y2: Y(m), class: on ? 'on' : '' }));
    }));

    const nodes = P.svg('g', { class: 'st-nodes' });
    t.nodes.forEach((n, i) => {
      const r = n.kind === 'root' ? 150 : n.kind === 'cluster' ? 40 : n.kind === 'skill' ? 105 : n.kind === 'passive' ? 80 : 62;
      const rank = a[i] || 0;
      const avail = !rank && !isPass(n) && n.kind !== 'root' && !canAdd(i);
      const cls = ['st-node', 'k-' + n.kind, rank || (ok.has(i) && (isPass(n) || n.kind === 'root')) ? 'on' : '', avail ? 'avail' : '', n.kind === 'root' && !isRoot(n) ? 'locked' : ''].join(' ');
      const sk = s0(n);
      const mi = n.kind === 'mod' ? modInfo(n) : null;
      const ic = (h, sz, clip) => (h && P.hasIcon(h) ? P.svg('image', { class: 'st-ic', href: P.iconUrl(h), x: -sz / 2, y: -sz / 2, width: sz, height: sz, 'clip-path': clip }) : null);
      let body;
      if (n.kind === 'skill') { // như maxroll: ô vuông + icon skill
        body = [P.svg('rect', { x: -r, y: -r, width: r * 2, height: r * 2, rx: 10 }), ic(sk && sk.icon, r * 1.8)];
      } else if (mi && mi.icon) { // mod Side*: tròn nhỏ, icon riêng
        body = [P.svg('circle', { r }), ic(mi.icon, r * 1.7, 'circle(50%)')];
      } else if (n.kind === 'mod') { // Upgrade A/B/C: icon skill cắt hình thoi + khung riêng của game
        body = [P.svg('rect', { x: -r * 0.8, y: -r * 0.8, width: r * 1.6, height: r * 1.6, rx: 8, transform: 'rotate(45)' }),
          ic(sk && sk.icon, r * 2.2, 'polygon(50% 4%, 96% 50%, 50% 96%, 4% 50%)'),
          mi && P.hasIcon(mi.frame) ? P.svg('image', { class: 'st-frame', href: P.iconUrl(mi.frame), x: -r * 1.6, y: -r * 1.6, width: r * 3.2, height: r * 3.2 }) : null];
      } else if (n.kind === 'rank') {
        body = [P.svg('rect', { x: -r, y: -r, width: r * 2, height: r * 2, rx: 12, transform: 'rotate(45)' })];
      } else {
        body = [P.svg('circle', { r })];
      }
      const g = P.svg('g', { class: cls, transform: `translate(${X(n)},${Y(n)})` },
        body,
        n.maxRank > 1 && n.kind !== 'root' ? P.svg('text', { class: 'st-rank', y: r + 70 }, `${rank}/${n.maxRank}`) : null,
        n.kind === 'root' ? P.svg('text', { class: 'st-label', y: -r - 30 }, nodeName(n)) : null); // như maxroll: skill không có nhãn, tên ở tooltip
      g.addEventListener('click', () => {
        const why = canAdd(i);
        if (why) { P.toast(why, 'warn'); return; }
        a[i] = (a[i] || 0) + 1;
        P.changed('skills');
      });
      g.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const why = canRemove(i);
        if (why) { P.toast(why, 'warn'); return; }
        if (--a[i] <= 0) {
          delete a[i];
          // gỡ skill khỏi skill bar nếu không còn học
          const left = new Set(P.skilltree.allocatedPowers());
          const bar = P.variant().skills.bar;
          bar.forEach((id, k) => { if (id && !left.has(id)) bar[k] = null; });
        }
        P.changed('skills');
      });
      if (!isPass(n)) P.tip(g, () => nodeTooltip(i));
      nodes.append(g);
    });

    // Khung vòm của class (như maxroll): đặt ảnh sao cho vùng trong vòm bao trọn cây
    const tw = b.maxX - b.minX, th = b.maxY - b.minY;
    const IW = Math.max(tw / 0.27, th / 0.8) * 1.08;
    const bgImg = P.svg('image', {
      class: 'st-bgimg', href: 'assets/ui/tree-' + P.build.cls + '.webp',
      x: (b.minX + b.maxX) / 2 - IW / 2, y: -(b.minY + b.maxY) / 2 - IW * 0.48, width: IW, height: IW,
    });
    const svg = P.svg('svg', { class: 'st-svg' }, bgImg, lines, nodes);
    const max = maxPoints();
    const prev = pz && pz.get();
    root.replaceChildren(
      h('div.sec-sub',
        h('span', 'Level: ', h('span.num-box', P.variant().level)),
        h('span', 'Points: ', h('span.num-box.orange', spent())),
        h('span', 'Remaining: ', h('span.num-box' + (max && spent() >= max ? '.red' : ''), max ? max - spent() : '∞')),
        h('label.muted.sm', 'Giới hạn ', h('input.input.sm.num', { type: 'number', min: 0, value: max || '', placeholder: '∞', title: '0 hoặc trống = không giới hạn', onchange: (e) => { P.variant().skills.max = parseInt(e.target.value, 10) || 0; P.changed('skills'); } })),
        h('span.grow'),
        h('button.btn.ghost.sm', { onclick: () => { if (confirm('Xoá toàn bộ điểm skill tree?')) { P.variant().skills.tree = {}; P.variant().skills.talents = {}; P.changed('skills'); } } }, 'Reset')),
      // Không có panel Passive/Talent: bản 3.3 không có talent trong cây skill (maxroll cũng không)
      h('div.tree-wrap', svg,
        h('div.zoom-ctl',
          h('button.btn', { title: 'Phóng to', onclick: () => pz.zoom(1 / 1.3) }, '+'),
          h('button.btn', { title: 'Thu nhỏ', onclick: () => pz.zoom(1.3) }, '−'),
          h('button.btn', { title: 'Vừa khung', onclick: () => pz.reset() }, '⤢'))));
    pz = P.panZoom(svg, vb);
    if (prev && prev.w) pz.reset(prev);
  };
})(window.P);
