/* paragon.js — tab "Paragon": ghép nhiều board, cộng điểm node, gắn glyph.
 *
 * Mỗi board trong build: { id, x, y, rot, glyph, glyphLvl, alloc: [cellIndex], parent, dir }
 *  - (x, y): toạ độ ô trên-trái của board trong lưới toàn cục.
 *  - rot: số lần xoay 90° theo chiều kim đồng hồ.
 *  - alloc: chỉ số ô (theo data, CHƯA xoay) đã cộng điểm.
 *  - parent: index board cha; dir: hướng gắn so với board cha ('up'|'right'|'down'|'left').
 *
 * Luật: ô chỉ cộng được khi kề (4 hướng, toạ độ toàn cục) ô đã cộng hoặc ô start.
 * Chuột phải 1 ô: bỏ ô đó + mọi ô không còn nối về start (các ô phía sau phụ thuộc vào nó).
 * Gắn board: chọn board → board hiện mờ ở gate, xoay ⟲ ⟳ rồi bấm ✓ để gắn (✕ huỷ), như maxroll.
 * Xoay board có hoạt ảnh (FLIP: vẽ ở vị trí mới rồi animate từ vị trí cũ).
 */
(function (P) {
  'use strict';
  const { h } = P;
  const CELL = 30;
  const DEFAULT_MAX = 328; // tổng điểm paragon tối đa (user chốt 2026-12-31)

  const pdata = () => (P.data() || {}).paragon;
  const pv = () => P.variant().paragon;

  // (r, c) gốc → (r, c) sau khi xoay k lần 90° thuận chiều kim đồng hồ
  function rotRC(r, c, k, W) {
    for (let i = 0; i < (k & 3); i++) [r, c] = [c, W - 1 - r];
    return [r, c];
  }

  function boardDef(b) { return pdata().boards[b.id]; }
  function nodeAt(def, idx) { const key = def.cells[idx]; return key ? pdata().nodes[key] : null; }

  // Toạ độ toàn cục của 1 ô
  function globalRC(b, idx) {
    const def = boardDef(b), W = def.width;
    const [r, c] = rotRC(Math.floor(idx / W), idx % W, b.rot || 0, W);
    return [b.y + r, b.x + c];
  }

  // Map "y,x" toàn cục → [{ bi, idx }]
  function buildGrid() {
    const grid = new Map();
    pv().boards.forEach((b, bi) => {
      const def = boardDef(b);
      if (!def) return;
      def.cells.forEach((key, idx) => {
        if (!key) return;
        const [y, x] = globalRC(b, idx);
        grid.set(y + ',' + x, { bi, idx });
      });
    });
    return grid;
  }

  function isStart(n) { return n && n.rarity === 'start'; }

  // Ô cộng điểm được nối về ô start không
  function reachableSet(boards, grid) {
    const ok = new Set();
    const q = [];
    boards.forEach((b, bi) => {
      const def = boardDef(b);
      if (!def) return;
      def.cells.forEach((key, idx) => {
        if (key && isStart(pdata().nodes[key])) { const id = bi + ':' + idx; ok.add(id); q.push([bi, idx]); }
      });
    });
    const allocSet = new Set();
    boards.forEach((b, bi) => (b.alloc || []).forEach((idx) => allocSet.add(bi + ':' + idx)));
    while (q.length) {
      const [bi, idx] = q.shift();
      const [y, x] = globalRC(boards[bi], idx);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const hit = grid.get((y + dy) + ',' + (x + dx));
        if (!hit) continue;
        const id = hit.bi + ':' + hit.idx;
        if (ok.has(id) || !allocSet.has(id)) continue;
        ok.add(id);
        q.push([hit.bi, hit.idx]);
      }
    }
    return ok;
  }

  function spent() {
    return pv().boards.reduce((s, b) => s + (b.alloc || []).filter((idx) => {
      const def = boardDef(b);
      return def && !isStart(nodeAt(def, idx));
    }).length, 0);
  }

  function hasAllocNeighbor(bi, idx, grid) {
    const [y, x] = globalRC(pv().boards[bi], idx);
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dy, dx]) => {
      const hit = grid.get((y + dy) + ',' + (x + dx));
      if (!hit) return false;
      const b = pv().boards[hit.bi];
      return (b.alloc || []).includes(hit.idx) || isStart(nodeAt(boardDef(b), hit.idx));
    });
  }

  // BFS nhiều nguồn (ô start + ô đã cộng) → các ô chưa cộng trên đường ngắn nhất tới (bi, idx)
  function shortestPath(bi, idx, grid) {
    const boards = pv().boards;
    const key = (c) => c.bi + ':' + c.idx;
    const prev = new Map();
    const q = [];
    boards.forEach((b, i) => {
      const def = boardDef(b);
      if (!def) return;
      def.cells.forEach((k, j) => {
        if (k && (isStart(pdata().nodes[k]) || (b.alloc || []).includes(j))) { prev.set(i + ':' + j, null); q.push({ bi: i, idx: j }); }
      });
    });
    const goal = bi + ':' + idx;
    while (q.length) {
      const c = q.shift();
      if (key(c) === goal) break;
      const [y, x] = globalRC(boards[c.bi], c.idx);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const hit = grid.get((y + dy) + ',' + (x + dx));
        if (!hit || prev.has(key(hit))) continue;
        prev.set(key(hit), c);
        q.push(hit);
      }
    }
    if (!prev.has(goal)) return null;
    const out = [];
    for (let c = { bi, idx }; c && !(boards[c.bi].alloc || []).includes(c.idx) && !isStart(nodeAt(boardDef(boards[c.bi]), c.idx)); c = prev.get(key(c))) out.unshift(c);
    return out;
  }

  // Cạnh của gate (theo toạ độ đã xoay, trong board)
  function gateEdge(b, idx) {
    const def = boardDef(b), W = def.width;
    const [r, c] = rotRC(Math.floor(idx / W), idx % W, b.rot || 0, W);
    if (r === 0) return 'up';
    if (r === W - 1) return 'down';
    if (c === 0) return 'left';
    if (c === W - 1) return 'right';
    return null;
  }
  const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const STEP = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };

  // Đặt board con sao cho 1 gate ở cạnh đối diện nằm kề gate của board cha
  function placeChild(child, parentGateRC, dir) {
    const def = boardDef(child), W = def.width;
    const want = OPP[dir];
    let gateIdx = -1;
    def.cells.forEach((key, idx) => {
      if (gateIdx >= 0 || !key || pdata().nodes[key].rarity !== 'gate') return;
      if (gateEdge({ ...child, x: 0, y: 0 }, idx) === want) gateIdx = idx;
    });
    if (gateIdx < 0) return false;
    const [r, c] = rotRC(Math.floor(gateIdx / W), gateIdx % W, child.rot || 0, W);
    const [ty, tx] = [parentGateRC[0] + STEP[dir][0], parentGateRC[1] + STEP[dir][1]];
    child.y = ty - r;
    child.x = tx - c;
    return true;
  }

  function overlaps(child, skip) {
    const W = boardDef(child).width;
    return pv().boards.some((b, bi) => {
      if (bi === skip || b === child) return false;
      const W2 = boardDef(b).width;
      return child.x < b.x + W2 && b.x < child.x + W && child.y < b.y + W2 && b.y < child.y + W;
    });
  }

  function ensureStart() {
    const pd = pdata();
    if (!pd || pv().boards.length) return;
    const ids = Object.keys(pd.boards);
    const startId = ids.find((id) => /_0+$/.test(id)) || ids[0];
    pv().boards.push({ id: startId, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 100, alloc: [], parent: null, dir: null });
  }

  // ---------- thao tác ----------
  // Board đang chờ gắn: { id, x, y, rot, parent, dir, gateIdx } — chưa nằm trong build
  let pending = null;
  let anim = null; // { b, cx, cy, step } — board vừa xoay, để animate
  let refit = false; // vừa chọn / gắn board → fit lại khung nhìn

  function boardCenter(b) { const W = boardDef(b).width; return [(b.x + W / 2) * CELL, (b.y + W / 2) * CELL]; }

  function attachBoard(bi, gateIdx) {
    const parent = pv().boards[bi];
    const dir = gateEdge(parent, gateIdx);
    if (!dir) return;
    const used = new Set(pv().boards.map((b) => b.id));
    const items = Object.values(pdata().boards).filter((d) => !used.has(d.id)).map((d) => ({
      id: d.id, name: d.name, sub: d.id,
      desc: legendaryDescOf(d) || '',
    }));
    P.picker('Gắn board vào gate (' + dir + ')', items, (it) => {
      const child = { id: it.id, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 100, alloc: [], parent: bi, dir, gateIdx };
      for (let k = 0; k < 4; k++) {
        child.rot = k;
        if (placeChild(child, globalRC(parent, gateIdx), dir) && !overlaps(child)) {
          pending = child;   // chờ xác nhận
          refit = true;
          P.changed('paragon');
          return;
        }
      }
      P.toast('Không đặt được board ở gate này (bị chồng board khác)', 'warn');
    });
  }

  // Xoay 90° (step = 1 thuận, -1 ngược chiều kim đồng hồ) tới hướng đặt được gần nhất
  function turn(b, step, skip) {
    const parent = pv().boards[b.parent];
    const old = { x: b.x, y: b.y, rot: b.rot || 0 };
    const [cx, cy] = boardCenter(b);
    for (let t = 1; t <= 3; t++) {
      b.rot = (old.rot + step * t + 8) & 3;
      if (placeChild(b, globalRC(parent, b.gateIdx), b.dir) && !overlaps(b, skip)) {
        anim = { b, cx, cy, step: step * t };
        return true;
      }
    }
    Object.assign(b, old);
    P.toast('Không xoay được (bị chồng board khác)', 'warn');
    return false;
  }

  function rotateBoard(bi, step = 1) {
    const b = pv().boards[bi];
    if (b.parent == null) return;
    if (!turn(b, step, bi)) return;
    relayoutChildren(bi);
    pruneDisconnected();
    P.changed('paragon');
  }

  function confirmPending() {
    if (!pending) return;
    pv().boards.push(pending);
    selectedBoard = pv().boards.length - 1;
    pending = null;
    P.changed('paragon');
  }
  function cancelPending() { pending = null; P.changed('paragon'); }

  function relayoutChildren(bi) {
    pv().boards.forEach((c, ci) => {
      if (c.parent !== bi) return;
      placeChild(c, globalRC(pv().boards[bi], c.gateIdx), c.dir);
      relayoutChildren(ci);
    });
  }

  function removeBoard(bi) {
    const boards = pv().boards;
    if (bi === 0) return;
    // xoá board và mọi board con cháu, đánh lại index parent
    const kill = new Set([bi]);
    let grew = true;
    while (grew) {
      grew = false;
      boards.forEach((b, i) => { if (!kill.has(i) && kill.has(b.parent)) { kill.add(i); grew = true; } });
    }
    const map = {};
    const keep = [];
    boards.forEach((b, i) => { if (!kill.has(i)) { map[i] = keep.length; keep.push(b); } });
    keep.forEach((b) => { if (b.parent != null) b.parent = map[b.parent]; });
    pv().boards = keep;
    pruneDisconnected();
    P.changed('paragon');
  }

  // Bỏ các ô không còn nối về start (sau khi xoá/xoay board)
  function pruneDisconnected() {
    const boards = pv().boards;
    const ok = reachableSet(boards, buildGrid());
    boards.forEach((b, bi) => {
      b.alloc = (b.alloc || []).filter((idx) => ok.has(bi + ':' + idx));
      const def = boardDef(b);
      const sIdx = def ? def.cells.findIndex((k) => k && pdata().nodes[k] && pdata().nodes[k].rarity === 'socket') : -1;
      if (b.glyph && sIdx >= 0 && !b.alloc.includes(sIdx)) b.glyph = null; // socket bị bỏ → gỡ glyph
    });
  }

  function clickCell(bi, idx, grid) {
    const b = pv().boards[bi];
    const def = boardDef(b);
    const n = nodeAt(def, idx);
    if (!n || isStart(n)) return;
    b.alloc = b.alloc || [];
    const has = b.alloc.includes(idx);
    if (has) {
      if (n.rarity === 'socket') { pickGlyph(bi); return; } // socket đã cộng: luôn mở bảng glyph
      if (n.rarity === 'gate') {
        const child = pv().boards.findIndex((c) => c.parent === bi && c.gateIdx === idx);
        if (child < 0) { attachBoard(bi, idx); return; }
      }
      return;
    }
    const max = pv().max || DEFAULT_MAX;
    // như maxroll: ô chưa nối → tự cộng đường ngắn nhất từ các ô đã cộng
    const path = hasAllocNeighbor(bi, idx, grid) ? [{ bi, idx }] : shortestPath(bi, idx, grid);
    if (!path) { P.toast('Không tìm được đường tới ô này', 'warn'); return; }
    if (spent() + path.length > max) { P.toast(`Cần ${path.length} điểm, còn ${max - spent()} (tối đa ${max})`, 'warn'); return; }
    path.forEach((c) => { const bb = pv().boards[c.bi]; bb.alloc = bb.alloc || []; if (!bb.alloc.includes(c.idx)) bb.alloc.push(c.idx); });
    if (n.rarity === 'socket' && !b.glyph) { P.changed('paragon'); pickGlyph(bi); return; }
    P.changed('paragon');
  }

  // Bỏ ô + mọi ô phía sau không còn nối về start
  function unclickCell(bi, idx) {
    const b = pv().boards[bi];
    if (!(b.alloc || []).includes(idx)) return;
    const before = spent();
    b.alloc = b.alloc.filter((k) => k !== idx);
    pruneDisconnected();
    const lost = before - spent() - 1;
    if (lost > 0) P.toast(`Đã bỏ thêm ${lost} ô phía sau (không còn nối về start)`);
    P.changed('paragon');
  }

  function pickGlyph(bi) {
    const b = pv().boards[bi];
    const used = new Set(pv().boards.map((x) => x.glyph).filter(Boolean));
    const items = Object.values(pdata().glyphs || {}).filter((g) => !used.has(g.id) || g.id === b.glyph)
      .map((g) => ({ id: g.id, name: g.name, desc: g.desc + (g.bonus ? '<br>' + g.bonus : ''), sub: 'Bán kính ' + g.radius, icon: g.icon, cls: 'r-glyph' }));
    P.picker('Chọn glyph', items, (it) => { b.glyph = it.id; P.changed('paragon'); }, {
      current: b.glyph,
      extra: b.glyph ? h('button.btn.ghost.sm', { onclick: () => { b.glyph = null; P.changed('paragon'); P.$('.modal-wrap').remove(); } }, 'Gỡ glyph') : null,
    });
  }

  function legendaryDescOf(def) {
    const key = def.cells.find((k) => k && pdata().nodes[k] && pdata().nodes[k].rarity === 'legendary');
    const n = key && pdata().nodes[key];
    return n ? `<b>${P.esc(n.name)}</b>: ${n.desc || ''}` : '';
  }

  function cellTooltip(b, idx) {
    const n = nodeAt(boardDef(b), idx);
    if (!n) return '';
    let html = `<div class="tt-title r-${n.rarity}">${P.esc(n.name)}</div><div class="tt-sub">${n.rarity}</div>`;
    (n.stats || []).forEach((s) => { html += `<div class="tt-affix">• ${s.text}</div>`; });
    if (n.bonus) html += `<div class="tt-desc">${n.bonus.text}<div class="tt-sub">${P.esc(n.bonus.reqText || '')}</div></div>`;
    if (n.desc) html += `<div class="tt-desc">${n.desc}</div>`;
    if (n.rarity === 'socket' && b.glyph) {
      const g = pdata().glyphs[b.glyph];
      if (g) html += `<div class="tt-desc r-glyph"><b>${P.esc(g.name)}</b><br>${g.desc}${g.bonus ? '<br>' + g.bonus : ''}</div>`;
    }
    if (n.rarity === 'gate') html += '<div class="tt-hint">Gate đã cộng: click để gắn board mới</div>';
    else html += '<div class="tt-hint">Click trái cộng · Click phải bỏ</div>';
    return html;
  }

  // ---------- render ----------
  let pz = null;
  let selectedBoard = 0;

  P.paragon = { spent };

  P.renderParagon = function renderParagon(root) {
    const pd = pdata();
    if (!pd || !Object.keys(pd.boards || {}).length) {
      root.replaceChildren(h('div.panel.muted', 'Data chưa có paragon board.'));
      return;
    }
    ensureStart();
    const boards = pv().boards;
    const grid = buildGrid();

    // Vùng glyph: các ô trong bán kính quanh socket có glyph
    const glyphCells = new Set();
    boards.forEach((b, bi) => {
      if (!b.glyph) return;
      const g = pd.glyphs[b.glyph];
      const def = boardDef(b);
      const sIdx = def.cells.findIndex((k) => k && pd.nodes[k] && pd.nodes[k].rarity === 'socket');
      if (sIdx < 0 || !g) return;
      const [sy, sx] = globalRC(b, sIdx);
      const R = g.radius || 3;
      def.cells.forEach((k, idx) => {
        if (!k) return;
        const [y, x] = globalRC(b, idx);
        if (Math.abs(y - sy) + Math.abs(x - sx) <= R) glyphCells.add(bi + ':' + idx);
      });
    });

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const layer = P.svg('g');
    const groups = new Map(); // board → <g> (để animate khi xoay)
    const draw = pending ? [...boards, pending] : boards;
    draw.forEach((b, bi) => {
      const def = boardDef(b);
      if (!def) return;
      const W = def.width;
      const isPending = b === pending;
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + W); maxY = Math.max(maxY, b.y + W);
      const bg = P.svg('g', { class: 'pb' + (isPending ? ' pending' : '') });
      groups.set(b, bg);
      layer.append(bg);
      bg.append(P.svg('rect', {
        class: 'pb-bg' + (bi === selectedBoard ? ' sel' : ''), x: b.x * CELL, y: b.y * CELL, width: W * CELL, height: W * CELL, rx: 4,
        onclick: () => { selectedBoard = bi; P.changed('paragon-select'); },
      }));
      bg.append(P.svg('image', { class: 'pb-img', href: 'assets/ui/board-bg.webp', x: b.x * CELL, y: b.y * CELL, width: W * CELL, height: W * CELL, preserveAspectRatio: 'none' }));
      bg.append(P.svg('text', { class: 'pb-name', x: b.x * CELL + 10, y: b.y * CELL + 20 }, def.name + (b.glyph && pd.glyphs[b.glyph] ? ' — ' + pd.glyphs[b.glyph].name : '')));
      const alloc = new Set(b.alloc || []);
      def.cells.forEach((key, idx) => {
        if (!key) return;
        const n = pd.nodes[key];
        if (!n) return;
        const [y, x] = globalRC(b, idx);
        const on = alloc.has(idx) || isStart(n);
        const avail = !on && !isPending && hasAllocNeighbor(bi, idx, grid);
        const big = n.rarity === 'legendary' || n.rarity === 'socket' || n.rarity === 'start';
        const pad = big ? 2 : n.rarity === 'normal' ? 7 : 5;
        const cls = ['pn', 'r-' + n.rarity, on ? 'on' : '', avail ? 'avail' : '', glyphCells.has(bi + ':' + idx) ? 'in-glyph' : ''].join(' ');
        // icon: socket có glyph → icon glyph; node khác → icon mask của node
        const glyphIcon = n.rarity === 'socket' && b.glyph && pd.glyphs[b.glyph] ? pd.glyphs[b.glyph].icon : null;
        const ic = glyphIcon || (n.rarity !== 'gate' && n.rarity !== 'start' ? n.icon : null);
        const ip = glyphIcon ? pad : pad + (n.rarity === 'normal' ? 1 : 2);
        const g = P.svg('g', { class: cls },
          P.svg('rect', { x: x * CELL + pad, y: y * CELL + pad, width: CELL - pad * 2, height: CELL - pad * 2, rx: n.rarity === 'socket' ? CELL : 3 }),
          P.hasIcon(ic) ? P.svg('image', { class: glyphIcon ? 'pn-glyph' : 'pn-ic', href: P.iconUrl(ic), x: x * CELL + ip, y: y * CELL + ip, width: CELL - ip * 2, height: CELL - ip * 2 }) : null);
        if (!isPending) {
          g.addEventListener('click', () => { selectedBoard = bi; clickCell(bi, idx, grid); });
          g.addEventListener('contextmenu', (e) => { e.preventDefault(); unclickCell(bi, idx); });
        }
        P.tip(g, () => cellTooltip(b, idx));
        bg.append(g);
      });
      // board chờ gắn: nút ⟲ ⟳ ✓ ✕ giữa board (như maxroll)
      if (isPending) {
        const cx = (b.x + W / 2) * CELL, cy = (b.y + W / 2) * CELL;
        const btn = (dx, label, cls, fn, title) => {
          const g = P.svg('g', { class: 'pb-btn ' + cls, transform: `translate(${cx + dx},${cy})` },
            P.svg('circle', { r: 34 }), P.svg('text', { 'text-anchor': 'middle', dy: '.35em' }, label));
          g.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
          P.tip(g, () => `<div class="tt-sub">${title}</div>`);
          return g;
        };
        layer.append(P.svg('g', { class: 'pb-ctl' },
          btn(-130, '⟲', '', () => { if (turn(pending, -1)) P.changed('paragon'); }, 'Xoay ngược chiều kim đồng hồ'),
          btn(-44, '⟳', '', () => { if (turn(pending, 1)) P.changed('paragon'); }, 'Xoay thuận chiều kim đồng hồ'),
          btn(44, '✓', 'ok', confirmPending, 'Gắn board'),
          btn(130, '✕', 'no', cancelPending, 'Huỷ')));
      }
    });

    const svg = P.svg('svg', { class: 'pg-svg' }, layer);
    const vb = { x: minX * CELL - 60, y: minY * CELL - 60, w: (maxX - minX) * CELL + 120, h: (maxY - minY) * CELL + 120 };

    if (selectedBoard >= boards.length) selectedBoard = 0;
    const side = h('div.pg-side',
      pending ? h('div.panel.pb-pending',
        h('h4', 'Gắn board: ' + boardDef(pending).name),
        h('div.muted.sm', 'Xoay cho đúng hướng rồi bấm Gắn. Board chưa vào build cho tới khi xác nhận.'),
        h('div.pb-pending-btns',
          h('button.btn', { onclick: () => { if (turn(pending, -1)) P.changed('paragon'); } }, '⟲'),
          h('button.btn', { onclick: () => { if (turn(pending, 1)) P.changed('paragon'); } }, '⟳'),
          h('button.btn.primary', { onclick: confirmPending }, '✓ Gắn'),
          h('button.btn.ghost', { onclick: cancelPending }, 'Huỷ'))) : null,
      h('div.panel',
        h('h4', 'Điểm paragon'),
        h('div.points', `${spent()} / `, h('input.input.sm.num', { type: 'number', min: 0, value: pv().max || DEFAULT_MAX, onchange: (e) => { pv().max = parseInt(e.target.value, 10) || DEFAULT_MAX; P.changed('paragon'); } })),
        h('div.muted.sm', 'Click ô kề ô đã cộng để cộng điểm. Cộng tới gate ở mép board rồi click gate để gắn board mới.')),
      h('div.panel',
        h('h4', 'Board'),
        boards.map((b, bi) => {
          const def = boardDef(b);
          const g = b.glyph && pd.glyphs[b.glyph];
          return h('div.pb-row' + (bi === selectedBoard ? '.sel' : ''), { onclick: () => { selectedBoard = bi; P.changed('paragon-select'); } },
            h('div.pb-row-main',
              h('b', def ? def.name : b.id),
              h('div.muted.sm', (b.alloc || []).length + ' điểm' + (g ? ' · ' + g.name : ''))),
            bi > 0 ? h('button.btn.ghost.icon-btn', { title: 'Xoay ngược 90°', onclick: (e) => { e.stopPropagation(); rotateBoard(bi, -1); } }, '⟲') : null,
            bi > 0 ? h('button.btn.ghost.icon-btn', { title: 'Xoay thuận 90°', onclick: (e) => { e.stopPropagation(); rotateBoard(bi, 1); } }, '⟳') : null,
            h('button.btn.ghost.icon-btn', { title: 'Glyph', onclick: (e) => { e.stopPropagation(); pickGlyph(bi); } }, '◈'),
            bi > 0 ? h('button.btn.ghost.icon-btn', { title: 'Xoá board (và board con)', onclick: (e) => { e.stopPropagation(); if (confirm('Xoá board ' + (def ? def.name : '') + '?')) removeBoard(bi); } }, '✕') : null);
        })),
      boards[selectedBoard] && boards[selectedBoard].glyph && pd.glyphs[boards[selectedBoard].glyph]
        ? (() => {
          const g = pd.glyphs[boards[selectedBoard].glyph];
          return h('div.panel.r-glyph', h('h4', g.name), h('div', { html: g.desc }), g.bonus ? h('div.sm', { html: g.bonus }) : null, g.req ? h('div.muted.sm', g.req) : null);
        })()
        : null);

    const prev = pz && pz.get();
    const max = pv().max || DEFAULT_MAX;
    root.replaceChildren(
      h('div.sec-sub',
        h('span', 'Points: ', h('span.num-box.orange', spent())),
        h('span', 'Remaining: ', h('span.num-box' + (spent() >= max ? '.red' : ''), max - spent())),
        h('span.muted.sm', boards.length + ' board'),
        h('span.grow'),
        h('button.btn.ghost.sm', { onclick: () => { if (confirm('Xoá toàn bộ paragon?')) { pv().boards = []; P.changed('paragon'); } } }, 'Reset')),
      h('div.pg-layout',
        h('div.tree-wrap', svg,
          h('div.zoom-ctl',
            h('button.btn', { title: 'Phóng to', onclick: () => pz.zoom(1 / 1.3) }, '+'),
            h('button.btn', { title: 'Thu nhỏ', onclick: () => pz.zoom(1.3) }, '−'),
            h('button.btn', { title: 'Vừa khung', onclick: () => pz.reset() }, '⤢'))),
        side));
    pz = P.panZoom(svg, vb, { minW: 300, maxW: vb.w * 4 });
    if (prev && prev.w && boards.length && !refit) pz.reset(prev);
    refit = false;
    // hoạt ảnh xoay: vẽ ở vị trí mới, bắt đầu từ vị trí + góc cũ rồi chuyển về 0
    if (anim && groups.get(anim.b)) {
      const g = groups.get(anim.b);
      const [nx, ny] = boardCenter(anim.b);
      g.style.transformOrigin = `${nx}px ${ny}px`;
      g.style.transition = 'none';
      g.style.transform = `translate(${anim.cx - nx}px, ${anim.cy - ny}px) rotate(${-90 * anim.step}deg)`;
      g.getBoundingClientRect();
      requestAnimationFrame(() => { g.style.transition = 'transform .28s cubic-bezier(.2,.7,.2,1)'; g.style.transform = 'none'; });
    }
    anim = null;
  };
})(window.P);
