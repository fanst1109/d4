/* paragon.js — tab "Paragon": ghép nhiều board, cộng điểm node, gắn glyph.
 *
 * Mỗi board trong build: { id, x, y, rot, glyph, glyphLvl, alloc: [cellIndex], parent, dir }
 *  - (x, y): toạ độ ô trên-trái của board trong lưới toàn cục.
 *  - rot: số lần xoay 90° theo chiều kim đồng hồ.
 *  - alloc: chỉ số ô (theo data, CHƯA xoay) đã cộng điểm VÀ nối về start (phần tính chỉ đọc danh sách này).
 *  - cut: ô vẫn giữ điểm nhưng mất nối vì ô phía trước bị tắt: tô đỏ, không tính chỉ số; nối lại được thì tự về alloc.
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
  const CELL = 64; // px / ô (= EM khi vẽ) — dùng cho tâm board khi animate xoay
  const DEFAULT_MAX = P.rules.maxParagon; // tổng điểm paragon tối đa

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
    return pv().boards.reduce((s, b) => s + (b.alloc || []).concat(b.cut || []).filter((idx) => {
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
    const prev = new Map(), dist = new Map(), done = new Set();
    const q = [];
    boards.forEach((b, i) => {
      const def = boardDef(b);
      if (!def) return;
      def.cells.forEach((k, j) => {
        if (k && (isStart(pdata().nodes[k]) || (b.alloc || []).includes(j))) { prev.set(i + ':' + j, null); dist.set(i + ':' + j, 0); q.push({ bi: i, idx: j }); }
      });
    });
    const goal = bi + ':' + idx;
    while (q.length) {
      const c = q.shift();
      if (key(c) === goal) break;
      if (done.has(key(c))) continue;
      done.add(key(c));
      const [y, x] = globalRC(boards[c.bi], c.idx);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const hit = grid.get((y + dy) + ',' + (x + dx));
        if (!hit) continue;
        const free = (boards[hit.bi].cut || []).includes(hit.idx), nd = dist.get(key(c)) + (free ? 0 : 1);
        if (dist.has(key(hit)) && dist.get(key(hit)) <= nd) continue;
        dist.set(key(hit), nd);
        prev.set(key(hit), c);
        if (free) q.unshift(hit); else q.push(hit);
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
    pv().boards.push({ id: startId, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 150, alloc: [], parent: null, dir: null });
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
      const child = { id: it.id, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 150, alloc: [], parent: bi, dir, gateIdx };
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

  // Chia lại ô đã có điểm: nối về start → alloc (được tính), mất nối → cut (đỏ, giữ điểm)
  function relink() {
    const boards = pv().boards, all = boards.map((b) => [...new Set([...(b.alloc || []), ...(b.cut || [])])]);
    const ok = reachableSet(boards.map((b, bi) => ({ ...b, alloc: all[bi] })), buildGrid());
    boards.forEach((b, bi) => {
      b.alloc = all[bi].filter((idx) => ok.has(bi + ':' + idx));
      const cut = all[bi].filter((idx) => !ok.has(bi + ':' + idx));
      if (cut.length) b.cut = cut; else delete b.cut;
    });
  }

  // Bỏ các ô không còn nối về start (sau khi xoá/xoay board)
  function pruneDisconnected() {
    const boards = pv().boards;
    const ok = reachableSet(boards, buildGrid());
    boards.forEach((b, bi) => {
      b.alloc = (b.alloc || []).filter((idx) => ok.has(bi + ':' + idx));
      const def = boardDef(b);
      const sIdx = def ? def.cells.findIndex((k) => k && pdata().nodes[k] && pdata().nodes[k].rarity === 'socket') : -1;
      if (b.glyph && sIdx >= 0 && !b.alloc.includes(sIdx) && !(b.cut || []).includes(sIdx)) b.glyph = null; // socket bị bỏ → gỡ glyph
    });
    relink();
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
    const cost = path.filter((c) => !(pv().boards[c.bi].cut || []).includes(c.idx)).length; // ô đỏ đã có điểm
    if (spent() + cost > max) { P.toast(`Cần ${cost} điểm, còn ${max - spent()} (tối đa ${max})`, 'warn'); return; }
    path.forEach((c) => { const bb = pv().boards[c.bi]; bb.alloc = bb.alloc || []; if (!bb.alloc.includes(c.idx)) bb.alloc.push(c.idx); });
    relink(); // các ô đỏ phía sau được nối lại thì tính lại
    if (n.rarity === 'socket' && !b.glyph) { P.changed('paragon'); pickGlyph(bi); return; }
    P.changed('paragon');
  }

  // Chuột phải: chỉ tắt ô này; các ô phía sau mất nối thì giữ điểm, tô đỏ và không tính (cộng lại ô này là như cũ).
  // Shift + chuột phải: trả lại điểm của ô này và mọi ô không còn nối về start.
  function unclickCell(bi, idx, all) {
    const b = pv().boards[bi];
    if (!(b.alloc || []).includes(idx) && !(b.cut || []).includes(idx)) return;
    const before = spent(), red = () => pv().boards.reduce((t, x) => t + (x.cut || []).length, 0), red0 = red();
    b.alloc = (b.alloc || []).filter((k) => k !== idx);
    if (b.cut) b.cut = b.cut.filter((k) => k !== idx);
    if (all) pv().boards.forEach((x) => { delete x.cut; });
    else relink();
    pruneDisconnected();
    const lost = before - spent() - 1, more = red() - red0;
    if (all && lost > 0) P.toast(`Đã trả lại thêm ${lost} điểm của các ô không còn nối về start`);
    if (!all && more > 0) P.toast(`${more} ô phía sau mất nối (đỏ): giữ điểm, không tính. Shift + chuột phải để trả lại hết`);
    P.changed('paragon');
  }

  // Cảm ứng: chạm ô → bảng dưới đáy có nút cộng / bỏ
  function cellSheet(bi, idx) {
    P.sheet(() => {
      const b = pv().boards[bi], n = b && nodeAt(boardDef(b), idx);
      if (!n) return null;
      const has = (b.alloc || []).includes(idx), on = has || (b.cut || []).includes(idx);
      const btns = isStart(n) ? [] : [['Bỏ', () => unclickCell(bi, idx), !on], ['Bỏ cả phía sau', () => unclickCell(bi, idx, true), !on], ['Cộng', () => clickCell(bi, idx, buildGrid()), has, '.primary']];
      if (has && n.rarity === 'socket') btns.push(['Chọn glyph', () => { P.closeSheet(); pickGlyph(bi); }, false, '.primary']);
      if (has && n.rarity === 'gate' && !pv().boards.some((c) => c.parent === bi && c.gateIdx === idx)) btns.push(['Gắn board', () => { P.closeSheet(); attachBoard(bi, idx); }, false, '.primary']);
      return { html: cellTooltip(b, idx), btns };
    });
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

  // ---- Chỉ số paragon viết như maxroll ----
  const CORE_RE = /^\+?([\d.,]+) (Strength|Dexterity|Intelligence|Willpower)$/;
  const withPlus = (html) => (CORE_RE.test(P.plain(html)) ? '+' + String(html).replace(/^\+/, '') : html); // "5 Dexterity" → "+5 Dexterity"
  // "+7.5% Damage to Elites" → { tpl: '+§% Damage to Elites', n: 7.5 } để cộng các dòng cùng loại
  const asTpl = (html) => { const t = P.plain(withPlus(html)).replace(/,(?=\d)/g, ''), m = t.match(/[\d.]+/); return m ? { tpl: t.replace(m[0], '§'), n: parseFloat(m[0]) } : null; };
  // "% Damage" / "% <hệ> Damage": maxroll ghi số nguyên (+17% Poison Damage), chỉ số khác 1 số lẻ (+16.9% Non-Physical Damage)
  const INT_PCT = /^\+?§% ((Physical|Fire|Cold|Lightning|Poison|Shadow) )?Damage$/;
  const showTpl = (tpl, v) => tpl.replace('§', INT_PCT.test(tpl) ? String(Math.round(v)) : /§%/.test(tpl) || v < 10 ? String(Math.round(v * 10) / 10) : Math.round(v).toLocaleString('en-US'));
  const cap = (x) => x.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(To|By|Of)\b/g, (c) => c.toLowerCase());
  // tên chỉ số của glyph: "increased damage to Poisoned targets" → "Damage to Poisoned Enemies", "Cutthroat Skills deal … damage" → "Cutthroat Damage"
  function glyphStat(sentence) {
    const t = P.plain(sentence).replace(/\s+/g, ' ').replace(/\.\s*$/, '');
    let m = t.match(/%(?:\[x\])? (?:increased )?(.*)$/i);
    let x = m && m[1] ? m[1] : (t.match(/Increase (.*?) by [\d.]+%/i) || [])[1] || 'damage';
    if ((m = x.match(/^damage to (.+)$/i))) {
      if (/^Vulnerable/i.test(m[1])) return 'Vulnerable Damage';
      return 'Damage to ' + cap(/^targets affected/i.test(m[1]) ? m[1].replace(/^targets/i, 'Enemies') : m[1].replace(/ (targets|enemies)$/i, ' Enemies'));
    }
    if (/^damage$/i.test(x) && (m = t.match(/range,? (?:your )?(?:Skills that are )?(.+?)(?: Skills)? deal /i)) && !/^you$/i.test(m[1])) x = m[1].replace(/s$/, '') + ' damage';
    return cap(x);
  }
  const glyphParts = (g) => { const p = String(g.desc).split(/<br\s*\/?>/i); return { main: p[0], legend: p.slice(1).join('<br>') }; };
  const legendLine = (g) => { const { legend } = glyphParts(g), m = P.plain(legend).match(/([\d.]+)%\[x\]/); return m ? { tpl: '§%[x] ' + glyphStat(legend), n: +m[1] } : null; };
  const GREY_X = (html) => String(html).replace(/\[x\]/g, '<span class="d4-color-lightgray">[x]</span>');
  // giá trị gốc chưa làm tròn của 1 dòng node (text làm tròn 1 số lẻ: 8.75% → 8.8%)
  const exact = (st, n) => [1, 100, 5].map((f) => (+st.value || 0) * f).find((v) => Math.abs(v - n) < 0.06) || n;

  // Total Stats như maxroll (.d4t-ParagonSummary): tổng MỌI chỉ số của các ô đã cộng + glyph; kèm ô nguồn để hover thì sáng lên
  const CORE_ORDER = ['Strength', 'Intelligence', 'Willpower', 'Dexterity'];
  function totalStats() {
    const d = P.data(), pd = pdata(), M = new Map();
    const add = (tpl, v, cell, mult) => { const o = M.get(tpl) || { tpl, v: 0, cells: [] }; o.v = mult ? ((1 + o.v / 100) * (1 + v / 100) - 1) * 100 : o.v + v; o.cells.push(cell); M.set(tpl, o); };
    const raw = P.calc.run(P.variant()).raw, core = P.calc.coreTotals(raw, P.build.cls);
    pv().boards.forEach((b, bi) => {
      const def = boardDef(b);
      if (!def) return;
      (b.alloc || []).forEach((idx) => {
        const pn = P.calc.paragonNode(b, bi, idx, d, core);
        if (!pn) return;
        const cell = [bi, idx];
        (pn.n.stats || []).forEach((st) => {
          const t = asTpl(st.text);
          if (!t) return;
          const twice = pn.bonus && pn.bonus.met && pn.n.bonus.text === st.text ? 2 : 1;
          add(t.tpl, exact(st, t.n) * pn.k * twice, cell);
        });
        if (pn.bonus && pn.bonus.met && !(pn.n.stats || []).some((st) => st.text === pn.n.bonus.text)) { const t = asTpl(pn.n.bonus.text); if (t) add(t.tpl, t.n * pn.k, cell); }
      });
      const gi = P.calc.glyphInfo(b, bi, d);
      if (gi && gi.active) {
        const cell = [bi, def.cells.findIndex((k) => k && pd.nodes[k] && pd.nodes[k].rarity === 'socket')];
        if (gi.per && gi.per.value) add('+§% ' + glyphStat(glyphParts(gi.g).main), gi.per.value, cell);
        const l = legendLine(gi.g);
        if (l) add(l.tpl, l.n, cell, true);
      }
    });
    const rank = (o) => { const i = CORE_ORDER.findIndex((x) => o.tpl === '+§ ' + x); return i >= 0 ? i : /\[x\]/.test(o.tpl) ? 6 : /Damage/.test(o.tpl) ? 5 : 7; };
    const lines = [...M.values()].sort((a, b) => rank(a) - rank(b));
    // 4 chỉ số chính: số thật của nhân vật (gốc + đồ + Paragon, cùng số card Stats) và ngưỡng của các node Rare
    const parts = P.calc.coreParts(raw, P.build.cls);
    const cores = CORE_ORDER.map((name) => {
      const o = lines.find((x) => x.tpl === '+§ ' + name), needs = [];
      pv().boards.forEach((b, bi) => ((boardDef(b) || {}).cells || []).forEach((k, idx) => {
        const bo = k && pd.nodes[k] && pd.nodes[k].bonus;
        if (bo && bo.reqAttr === name) needs.push({ need: (bo.reqBase || 0) + (bo.reqPerBoard || 0) * bi, on: (b.alloc || []).includes(idx), cell: [bi, idx] });
      }));
      return { name, total: core[name], inc: parts.inc[name], cells: o ? o.cells : [], needs: needs.sort((a, b) => a.need - b.need) };
    });
    return { cores, lines: lines.filter((x) => !CORE_ORDER.some((n) => x.tpl === '+§ ' + n)) };
  }

  // Nội dung glyph như maxroll: dòng chính → Additional Bonus + "<đã cộng> / <cần> <Stat> (purchased in range)" → Legendary Bonus (★)
  function glyphHtml(gi) {
    const g = gi.g, p = glyphParts(g);
    return `<ul class="pg-stats"><li>${GREY_X(p.main)}</li></ul>` +
      (g.bonus ? `<div class="d4-color-label">Additional Bonus:</div><ul class="pg-stats"><li>${GREY_X(g.bonus)}</li>` +
        (gi.attr ? `<li class="pg-need"><span class="${gi.met ? 'd4-color-green' : 'd4-color-red'}">+${Math.round(gi.have)}</span> / +${gi.need} ${P.esc(gi.attr)} (purchased in range)</li>` : '') + '</ul>' : '') +
      (p.legend ? `<div class="d4-color-label">Legendary Bonus:</div><ul class="pg-stats"><li class="l-star d4-color-legendary">${GREY_X(p.legend)}</li></ul>` : '');
  }
  // Tooltip ô glyph: tổng chỉ số glyph đang cho (phần khuếch đại / quy đổi) rồi tới mô tả glyph
  function socketTooltip(b, bi) {
    const d = P.data(), pd = pdata(), gi = P.calc.glyphInfo(b, bi, d);
    const ic = gi && P.hasIcon(gi.g.icon) ? `<div class="pg-tip-ic r-legendary"><div class="pg-gl" style="background-image:url(${P.iconUrl(gi.g.icon)})"></div></div>` : '';
    let html = `<div class="gtip sktip pgtip pg-socket">${ic}<div class="sk-title">Glyph Socket</div><div class="gtip-sep"></div>`;
    if (!gi) return html + '<div class="sk-center">Chưa gắn glyph</div></div>';
    if (gi.active) {
      const M = new Map(), put = (t, v) => M.set(t, (M.get(t) || 0) + v);
      (b.alloc || []).forEach((idx) => { const pn = P.calc.paragonNode(b, bi, idx, d); if (pn && pn.k !== 1) (pn.n.stats || []).forEach((st) => { const t = asTpl(st.text); if (t) put(t.tpl, exact(st, t.n) * (pn.k - 1)); }); });
      if (gi.per && gi.per.value) put('+§% ' + glyphStat(glyphParts(gi.g).main), gi.per.value);
      const l = legendLine(gi.g);
      if (l) put(l.tpl, l.n);
      html += '<ul class="pg-stats pg-sum">' + [...M].map(([t, v]) => `<li class="d4-color-green">${GREY_X(P.esc(showTpl(t, v)))}</li>`).join('') + '</ul>';
      if (gi.met && gi.g.bonus) html += `<div class="sk-desc d4-color-green">${GREY_X(gi.g.bonus)}</div>`;
    }
    return html + `<div class="sk-header">Socketed Glyph:</div><div class="sk-title">${P.esc(gi.g.name)}</div><div class="d4-color-label">Level ${gi.g.maxLevel || 150}</div>${glyphHtml(gi)}</div>`;
  }

  // Tooltip node như maxroll (.d4t-GameTooltip .d4t-tip-magic / -rare): "Magic Node" / "Rare Node" + tên (Rare / Legendary),
  // chỉ số được glyph khuếch đại hiện màu xanh; node Rare: dòng chính đã cộng Bonus nếu đủ stat, rồi
  // "Bonus: Another +X if requirements met:" + "<có> / <cần> <Stat>"
  function cellTooltip(b, idx) {
    const def = boardDef(b);
    const n = nodeAt(def, idx);
    if (!n) return '';
    const pd = pdata(), d = P.data();
    const bi = pv().boards.indexOf(b);
    if (n.rarity === 'socket') return socketTooltip(b, bi);
    const core = n.bonus ? P.calc.coreTotals(P.calc.collect(P.variant(), d, { imbue: 'none' }).raw, P.build.cls) : null; // chỉ cần tổng stat: bỏ bước so Imbuement
    const pn = P.calc.paragonNode(b, bi, idx, d, core) || { stats: [], bonus: null, k: 1 };
    const ic = n.sprite != null ? `<div class="pg-tip-ic r-${n.rarity}"><div class="pg-ic" style="background-position-x:-${n.sprite}em"></div></div>` : '';
    const sub = { normal: 'Normal Node', magic: '<span class="d4-color-magic">Magic Node</span>', rare: '<span class="d4-color-rare">Rare Node</span>',
      legendary: '<span class="d4-color-legendary">Legendary Node</span>', socket: 'Glyph Socket', start: 'Starting Node' }[n.rarity];
    let html = `<div class="gtip sktip pgtip pg-${n.rarity}">${ic}`;
    if (sub) html += `<div class="sk-center pg-sub">${sub}</div>`;
    if (['rare', 'legendary', 'gate'].includes(n.rarity) || !sub) html += `<div class="sk-title">${P.esc(n.rarity === 'gate' ? 'Board Attachment Gate' : n.name)}</div>`;
    html += '<div class="gtip-sep"></div>';
    const bo = pn.bonus;
    // node trong vùng glyph có stat glyph cần → thêm dòng xanh phần glyph quy đổi từ node đó (maxroll: "+5 Intelligence" / "+12.1% Non-Physical Damage")
    const conv = P.calc.glyphFromNode(b, bi, idx, d);
    const convLi = conv && conv.value ? `<li class="d4-color-green">${P.esc(showTpl('+§% ' + glyphStat(glyphParts(conv.g).main), conv.value))}</li>` : '';
    if (pn.stats.length) {
      html += '<ul class="pg-stats">' + pn.stats.map((st, j) => {
        // dòng được cộng Bonus = dòng có cùng text gốc với bonus
        const isBonus = bo && bo.met && (n.stats[j] || {}).text === n.bonus.text;
        const text = isBonus ? P.calc.paragonNode(b, bi, idx, d).stats[j].text.replace(/[\d.]+/, (x) => { const v = parseFloat(x) * 2; return Number.isInteger(v) ? String(v) : v.toFixed(1); }) : st.text;
        return `<li class="${st.amp || isBonus ? 'd4-color-green' : 'd4-color-white'}">${withPlus(text)}</li>`;
      }).join('') + convLi + '</ul>';
    }
    if (n.desc) html += `<div class="sk-desc">${n.desc}</div>`;
    if (bo) {
      html += `<div class="pg-bonus"><span class="d4-color-label">Bonus:</span> Another <span class="${bo.amp ? 'd4-color-green' : ''}">${P.plain(withPlus(bo.text))}</span> if requirements met:</div>` +
        `<ul class="pg-req"><li><span class="${bo.met ? 'd4-color-green' : 'd4-color-red'}">+${Math.round(bo.have || 0)}</span> / ${bo.need} ${P.esc(bo.attr || '')}</li></ul>`;
    }
    // không tính trước % sát thương khi hover (gây giật): cộng / bỏ ô xong thì chip mới báo thay đổi
    html += '</div>';
    return html;
  }

  // ---------- render (DOM như maxroll: .d4t-ParagonScroll > .d4t-boards > .d4t-ParagonBoard > .d4t-grid > .d4t-node) ----------
  const EM = 64;                    // 1 ô = 64px (maxroll .d4t-grid font-size)
  const ZMIN = 0.06, ZMAX = 2.5;    // giới hạn zoom (lăn chuột / nút + −)
  const RCLS = { normal: 'd4t-r1', magic: 'd4t-r2', rare: 'd4t-r3', legendary: 'd4t-r4', start: 'd4t-start', gate: 'd4t-gate', socket: 'd4t-socket' };
  const CORE = { Strength_Core: 'Str', Intelligence_Core: 'Int', Willpower_Core: 'Will', Dexterity_Core: 'Dex' };
  // ô vừa cộng / vừa bỏ: loé xanh / đỏ rồi mờ dần (như maxroll .d4t-glow-green / .d4t-glow-red)
  const prevAlloc = new Map();
  // chỉ số chính glyph cần: "For every 5 Dexterity purchased within range" / "Requires 25 Dexterity"
  const glyphAttr = (g) => { const m = g && (P.plain(g.desc).match(/For every \d+ (Strength|Intelligence|Willpower|Dexterity)/) || P.plain(g.req || '').match(/(Strength|Intelligence|Willpower|Dexterity)/)); return m ? m[1] + '_Core' : null; };
  let view = null;                  // { x, y, s } — giữ qua các lần render
  let fitView = null;
  let selectedBoard = 0;
  let sumClosed = false;            // thu gọn bảng Total Stats
  // xem toàn màn hình: khối #sec-paragon phủ kín cửa sổ, Esc / rời tab thì thoát
  let isFull = false, pageY = 0;    // pageY: chỗ đang cuộn lúc mở, thoát thì về đúng đó
  function setFull(on) {
    if (on === isFull) return;
    isFull = on;
    if (on) pageY = window.scrollY;
    P.hideTip();
    document.body.classList.toggle('pg-full', on);
    view = null;
    if (on) document.addEventListener('keydown', escFull); else document.removeEventListener('keydown', escFull);
    if (P.$('#sec-paragon .pg-layout')) P.changed('paragon-select');
    if (!on) window.scrollTo(0, pageY);
  }
  // dialog / menu / bảng cảm ứng đang mở thì Esc đóng cái đó trước (bắt trước khi nó tự đóng)
  const escFull = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !P.$('.modal-wrap, .go-menu, .sheet') && !escBusy) setFull(false); };
  let escBusy = false;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { escBusy = !!P.$('.modal-wrap, .go-menu, .sheet'); setTimeout(() => { escBusy = false; }, 0); } }, true);

  let focusCells = null, goNode = null; // goNode(board, ô): phóng tới đúng 1 node và nháy sáng
  // đưa các ô [[board, ô]] vào giữa khung (js/goto.js) → element của các ô
  const focus = (cells) => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(focusCells ? focusCells(cells) : []))));
  P.paragon = { spent, focus, setFull, view: () => view && Object.assign({}, view) };

  P.renderParagon = function renderParagon(root) {
    const pd = pdata();
    if (!pd || !Object.keys(pd.boards || {}).length) {
      root.replaceChildren(h('div.panel.muted', 'Data chưa có paragon board.'));
      return;
    }
    ensureStart();
    const boards = pv().boards;
    const grid = buildGrid();
    if (selectedBoard >= boards.length) selectedBoard = 0;

    // ô đang sáng (đã cộng / start) theo toạ độ toàn cục → vẽ đường nối (edge) s / e như maxroll
    const lit = new Set();
    boards.forEach((b, bi) => {
      const def = boardDef(b);
      if (!def) return;
      def.cells.forEach((k, idx) => { if (k && ((b.alloc || []).includes(idx) || isStart(pd.nodes[k]))) { const [y, x] = globalRC(b, idx); lit.add(y + ',' + x); } });
    });

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const boardEls = new Map();
    const draw = pending ? [...boards, pending] : boards;
    const inner = h('div.d4t-boards');
    draw.forEach((b, bi) => {
      const def = boardDef(b);
      if (!def) return;
      const W = def.width;
      const isPending = b === pending;
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + W); maxY = Math.max(maxY, b.y + W);
      const alloc = new Set(b.alloc || []), cutSet = new Set(b.cut || []);
      const gkey = bi + ':' + b.id, prev = isPending ? null : prevAlloc.get(gkey);
      if (!isPending) prevAlloc.set(gkey, new Set(alloc));
      const glowOf = (idx) => (!prev ? '' : cutSet.has(idx) ? '' : alloc.has(idx) && !prev.has(idx) ? '.d4t-glow.d4t-glow-green' : !alloc.has(idx) && prev.has(idx) ? '.d4t-glow.d4t-glow-red' : '');
      const gridEl = h('div.d4t-grid', { style: { width: W + 'em', height: W + 'em' } });
      const sIdx = def.cells.findIndex((k) => k && pd.nodes[k] && pd.nodes[k].rarity === 'socket');
      const glyph = b.glyph && pd.glyphs[b.glyph];
      // bán kính glyph: mọi ô trong bán kính quanh socket (khoảng cách Manhattan, như calc), viền đỏ ở mép vùng
      if (glyph && sIdx >= 0) {
        const R = glyph.radius || 3;
        const [sr, sc] = rotRC(Math.floor(sIdx / W), sIdx % W, b.rot || 0, W);
        const inR = (r, c) => r >= 0 && c >= 0 && r < W && c < W && Math.abs(r - sr) + Math.abs(c - sc) <= R;
        for (let r = 0; r < W; r++) for (let c = 0; c < W; c++) {
          if (!inR(r, c)) continue;
          const e = [!inR(r - 1, c) && 'd4t-edge-top', !inR(r + 1, c) && 'd4t-edge-bottom', !inR(r, c - 1) && 'd4t-edge-left', !inR(r, c + 1) && 'd4t-edge-right'].filter(Boolean);
          gridEl.append(h('div.d4t-glyph-radius' + e.map((x) => '.' + x).join(''), { style: { left: c + 'em', top: r + 'em' } }));
        }
      }
      def.cells.forEach((key, idx) => {
        if (!key) return;
        const n = pd.nodes[key];
        if (!n) return;
        const [r, c] = rotRC(Math.floor(idx / W), idx % W, b.rot || 0, W);
        const [gy, gx] = [b.y + r, b.x + c];
        const on = alloc.has(idx) || isStart(n);
        const kids = [h('div.d4t-frame')];
        if (n.rarity === 'socket') kids.push(glyph && P.hasIcon(glyph.icon) ? h('div.d4t-glyph', { style: { backgroundImage: `url(${P.iconUrl(glyph.icon)})` } }) : h('div.d4t-empty-socket'));
        else if (n.sprite != null) kids.push(h('div.d4t-icon', { style: { backgroundPositionX: -n.sprite + 'em' } }));
        if (on && lit.has((gy + 1) + ',' + gx)) kids.push(h('div.d4t-edge.d4t-s'));
        if (on && lit.has(gy + ',' + (gx + 1))) kids.push(h('div.d4t-edge.d4t-e'));
        const el = h('div.d4t-node.' + (RCLS[n.rarity] || 'd4t-r1') + (on ? '.d4t-active' : '') + (cutSet.has(idx) ? '.d4t-cut' : '') + glowOf(idx), { style: { left: c + 'em', top: r + 'em' }, 'data-idx': idx }, kids);
        if (n.rarity === 'socket' && glyph && !isPending) {
          // hover socket đã gắn glyph → sáng các ô trong bán kính có chỉ số chính glyph cần
          el.addEventListener('mouseenter', () => markAttr(glyphAttr(glyph)));
          el.addEventListener('mouseleave', () => markAttr(null));
        }
        if (!isPending) {
          el.addEventListener('click', () => { if (dragged) return; selectedBoard = bi; if (P.isTouch()) cellSheet(bi, idx); else clickCell(bi, idx, grid); });
          el.addEventListener('contextmenu', (e) => { e.preventDefault(); unclickCell(bi, idx, e.shiftKey); });
        }
        P.tip(el, () => cellTooltip(b, idx), { touch: isPending });
        gridEl.append(el);
      });
      // nhãn trái: số thứ tự · tên board / glyph (như maxroll .d4t-labels, phóng ×2 cho dễ đọc khi thu nhỏ)
      const labels = h('div.d4t-labels',
        h('div.d4t-index', { title: 'Chọn board', onclick: () => { selectedBoard = bi; P.changed('paragon-select'); } }, isPending ? '+' : String(bi + 1)),
        h('div.d4t-name', def.name),
        glyph ? h('div', '/') : null,
        glyph ? h('div.d4t-glyph-name.d4-color-legendary', glyph.name) : null);
      // nhãn phải: tổng chỉ số chính của board + nút xoay / glyph / xoá
      // như maxroll: tổng Str / Int / Will / Dex của MỌI ô trong bán kính glyph (kể cả chưa cộng, chưa khuếch đại; chưa gắn glyph: bán kính 5);
      // số đủ ngưỡng (main stat ≥ 40, còn lại ≥ 25) mới tô màu. Hover 1 chỉ số → sáng các ô có chỉ số đó
      const R0 = glyph ? glyph.radius || 3 : 5;
      const sr0 = sIdx >= 0 ? Math.floor(sIdx / W) : -1, sc0 = sIdx >= 0 ? sIdx % W : -1;
      const inRad = (idx) => sIdx >= 0 && Math.abs(Math.floor(idx / W) - sr0) + Math.abs((idx % W) - sc0) <= R0;
      const sum = {};
      def.cells.forEach((k, idx) => { if (k && inRad(idx)) ((pd.nodes[k] || {}).stats || []).forEach((st) => { if (CORE[st.attr]) sum[st.attr] = (sum[st.attr] || 0) + (+st.value || 0); }); });
      const mainAttr = (P.calc.STAT_NAME[P.calc.MAIN_STAT[P.build.cls] || 'dex'] || 'Dexterity') + '_Core';
      const marked = [];
      const markAttr = (attr) => {
        marked.splice(0).forEach((el) => el.classList.remove('d4t-search'));
        if (!attr) return;
        gridEl.querySelectorAll('.d4t-node[data-idx]').forEach((el) => {
          const idx = +el.dataset.idx, n = nodeAt(def, idx);
          if (inRad(idx) && n && (n.stats || []).some((st) => st.attr === attr)) { el.classList.add('d4t-search'); marked.push(el); }
        });
      };
      const btn = (label, title, fn) => h('div.d4t-button', { title, onclick: (e) => { e.stopPropagation(); fn(); } }, label);
      const right = h('div.d4t-right-labels',
        h('div.d4t-stats', { title: 'Tổng chỉ số của mọi ô trong bán kính glyph' }, Object.entries(CORE).map(([a, l]) => {
          const val = Math.round(sum[a] || 0);
          return h('span.d4t-stat', { 'data-attr': a, onmouseenter: () => markAttr(a), onmouseleave: () => markAttr(null) }, l + ': ', h('span' + (val >= (a === mainAttr ? 40 : 25) ? '.d4-color-number' : ''), val), ' ');
        })),
        isPending ? null : h('div.d4t-buttons',
          bi > 0 ? btn('⟲', 'Xoay ngược 90°', () => rotateBoard(bi, -1)) : null,
          bi > 0 ? btn('⟳', 'Xoay thuận 90°', () => rotateBoard(bi, 1)) : null,
          btn('◈', 'Glyph', () => pickGlyph(bi)),
          bi > 0 ? btn('✕', 'Xoá board (và board con)', () => { if (confirm('Xoá board ' + def.name + '?')) removeBoard(bi); }) : null));
      const boardEl = h('div.d4t-ParagonBoard' + (isPending ? '.d4t-pending' : '') + (bi === selectedBoard && !isPending ? '.d4t-selected' : ''),
        { style: { left: b.x * EM + 'px', top: b.y * EM + 'px' } }, labels, right, gridEl);
      // board chờ gắn: nút ⟲ ⟳ ✓ ✕ giữa board
      if (isPending) {
        const pbtn = (label, cls, title, fn) => h('button.pb-btn' + cls, { title, onclick: (e) => { e.stopPropagation(); fn(); } }, label);
        boardEl.append(h('div.pb-ctl',
          pbtn('⟲', '', 'Xoay ngược chiều kim đồng hồ', () => { if (turn(pending, -1)) P.changed('paragon'); }),
          pbtn('⟳', '', 'Xoay thuận chiều kim đồng hồ', () => { if (turn(pending, 1)) P.changed('paragon'); }),
          pbtn('✓', '.ok', 'Gắn board', confirmPending),
          pbtn('✕', '.no', 'Huỷ', cancelPending)));
      }
      boardEls.set(b, boardEl);
      inner.append(boardEl);
      // loé rồi tắt: bỏ class glow sau khi trình duyệt đã vẽ → box-shadow mờ dần theo transition
      if (boardEl.querySelector('.d4t-glow')) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => boardEl.querySelectorAll('.d4t-glow').forEach((el) => el.classList.remove('d4t-glow', 'd4t-glow-green', 'd4t-glow-red')), 120)));
    });

    // ---- pan / zoom (kéo để di chuyển, lăn chuột để zoom quanh con trỏ) ----
    const scroll = h('div.d4t-ParagonScroll', inner);
    const apply = () => { inner.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`; inner.style.setProperty('--scale', view.s); };
    const fit = () => {
      const r = scroll.getBoundingClientRect();
      if (!r.width) return;
      const bw = (maxX - minX) * EM, bh = (maxY - minY) * EM;
      const s = Math.max(ZMIN, Math.min(ZMAX, Math.min(r.width / bw, r.height / bh) * 0.92));
      view = { s, x: (r.width - bw * s) / 2 - minX * EM * s, y: (r.height - bh * s) / 2 - minY * EM * s };
      apply();
    };
    fitView = fit;
    const zoomAt = (f, cx, cy) => {
      const ns = Math.max(ZMIN, Math.min(ZMAX, view.s * f));
      const k = ns / view.s;
      view.x = cx - (cx - view.x) * k;
      view.y = cy - (cy - view.y) * k;
      view.s = ns;
      apply();
    };
    let dragged = false;
    const pinching = P.pinch(scroll, zoomAt, (dx, dy) => { view.x += dx; view.y += dy; });
    scroll.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = scroll.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    scroll.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      const sx = e.clientX, sy = e.clientY, ox = view.x, oy = view.y;
      dragged = false;
      let two = false;
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        if (pinching()) two = true;
        if (two) { dragged = true; return; }
        if (!dragged && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
        dragged = true;
        view.x = ox + ev.clientX - sx;
        view.y = oy + ev.clientY - sy;
        apply();
      };
      const up = (ev) => { if (ev.pointerId !== e.pointerId) return; window.removeEventListener('pointermove', move); ['pointerup', 'pointercancel'].forEach((t) => window.removeEventListener(t, up)); setTimeout(() => { dragged = false; }, 0); };
      window.addEventListener('pointermove', move);
      ['pointerup', 'pointercancel'].forEach((t) => window.addEventListener(t, up));
    });
    const center = () => { const r = scroll.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };

    // Total Stats: hover 1 dòng → sáng các ô nguồn, click → phóng tới board đầu tiên có chỉ số đó
    const focusBoard = (bi) => {
      const b = boards[bi], r = scroll.getBoundingClientRect(), w = boardDef(b).width * EM, z = Math.max(ZMIN, Math.min(ZMAX, Math.min(r.width, r.height) / (w * 1.1)));
      view = { s: z, x: r.width / 2 - (b.x * EM + w / 2) * z, y: r.height / 2 - (b.y * EM + w / 2) * z };
      apply();
    };
    focusCells = (cells) => { focusBoard(cells[0][0]); return cells.map(([bi, idx]) => boardEls.get(boards[bi]).querySelector(`.d4t-node[data-idx="${idx}"]`)).filter(Boolean); };
    goNode = (bi, idx) => {
      if (!view) fit(); // vừa mở tab, chưa kịp căn khung
      const r = scroll.getBoundingClientRect(), b = boards[bi], [gy, gx] = globalRC(b, idx), el = boardEls.get(b).querySelector(`.d4t-node[data-idx="${idx}"]`);
      const z = Math.max(view.s, Math.min(ZMAX, Math.min(r.width, r.height) / (boardDef(b).width * EM * 1.1)));
      view = { s: z, x: r.width / 2 - (gx + 0.5) * EM * z, y: r.height / 2 - (gy + 0.5) * EM * z };
      apply();
      el.classList.remove('go-flash'); void el.offsetWidth; el.classList.add('go-flash');
      if (r.bottom < 120 || r.top > innerHeight - 120) scroll.scrollIntoView({ block: 'center', behavior: 'smooth' }); // điện thoại: cây nằm trên, danh sách nằm dưới
    };
    const summary = () => {
      const { lines, cores } = totalStats(), lit2 = [];
      const off = () => lit2.splice(0).forEach((el) => el.classList.remove('d4t-search'));
      const light = (cells) => { off(); cells.forEach(([bi, idx]) => { const el = boardEls.get(boards[bi]).querySelector(`.d4t-node[data-idx="${idx}"]`); if (el) { el.classList.add('d4t-search'); lit2.push(el); } }); };
      const go = (cells) => (cells.length ? { onmouseenter: () => light(cells), onmouseleave: off, onclick: () => focusBoard(cells[0][0]) } : {});
      const nf = (x) => Math.round(x).toLocaleString('en-US');
      // node Rare đã cộng: chỉ ghi mức cần cao nhất (đủ mức đó là kích hết), bấm thì tới đúng node
      const needRow = (c) => {
        const top = c.needs.filter((x) => x.on).pop();
        if (!top) return null;
        const lack = top.need - c.total, add = Math.ceil(lack / (1 + c.inc) - 1e-9);
        return h('div.pg-need.' + (lack > 0 ? 'no' : 'ok'), { title: 'Tới node này', onmouseenter: () => light([top.cell]), onmouseleave: off, onclick: () => goNode(...top.cell) },
          `Rare node cần cao nhất ${nf(top.need)}` + (lack > 0 ? `: thiếu ${Math.ceil(lack - 1e-9)}` + (c.inc ? ` (thêm ${add} ${c.name} từ đồ / node)` : '') : ''));
      };
      const coreBox = h('div.pg-core', cores.map((c) => h('div.pg-core-i',
        h('div.pg-core-h', { title: 'Tổng của nhân vật, cùng số với card Stats. Node Rare so ngưỡng với số này', ...go(c.cells) }, h('span', c.name), h('b', nf(c.total))),
        needRow(c))));
      return h('div.panel.d4t-ParagonSummary' + (sumClosed ? '.d4t-collapsed' : ''),
        h('div.d4t-header', { onclick: (e) => { sumClosed = !sumClosed; e.currentTarget.parentElement.classList.toggle('d4t-collapsed', sumClosed); } }, 'Total Stats', h('span.d4t-caret', '▾')),
        h('div.d4t-body', coreBox, lines.length ? lines.map((o) => h('div.d4t-line', {
          html: P.esc(showTpl(o.tpl, o.v)).replace(/^(\+?[\d.,]+%?)(\[x\])?/, (a, n, x) => `<span class="d4t-value">${n}</span>${x ? '<span class="d4-color-lightgray">[x]</span>' : ''}`),
          ...go(o.cells),
        })) : h('div.muted.sm', 'Chưa cộng ô nào.')));
    };
    const side = h('div.pg-side',
      pending ? h('div.panel.pb-pending',
        h('h4', 'Gắn board: ' + boardDef(pending).name),
        h('div.muted.sm', 'Xoay cho đúng hướng rồi bấm Gắn. Board chưa vào build cho tới khi xác nhận.'),
        h('div.pb-pending-btns',
          h('button.btn', { onclick: () => { if (turn(pending, -1)) P.changed('paragon'); } }, '⟲'),
          h('button.btn', { onclick: () => { if (turn(pending, 1)) P.changed('paragon'); } }, '⟳'),
          h('button.btn.primary', { onclick: confirmPending }, '✓ Gắn'),
          h('button.btn.ghost', { onclick: cancelPending }, 'Huỷ'))) : null,
      h('div.panel.pg-pts',
        h('h4', { title: 'Click ô kề ô đã cộng để cộng điểm (ô xa: tự cộng đường ngắn nhất). Cộng tới gate ở mép board rồi click gate để gắn board mới. Chuột phải: tắt 1 ô, ô phía sau mất nối thì tô đỏ và không tính. Shift + chuột phải: trả lại điểm cả các ô đó.' }, 'Điểm paragon'),
        h('div.points', `${spent()} / `, h('input.input.sm.num', { type: 'number', min: 0, value: pv().max || DEFAULT_MAX, onchange: (e) => { pv().max = parseInt(e.target.value, 10) || DEFAULT_MAX; P.changed('paragon'); } }))),
      summary(),
      h('div.panel.pg-boards',
        h('h4', 'Board'),
        boards.map((b, bi) => {
          const def = boardDef(b);
          const g = b.glyph && pd.glyphs[b.glyph];
          // gọn: tên board + glyph. Bấm tên → tới board; bấm glyph → tới ô glyph trên board (đổi glyph: bấm ô đó). Xoay / xoá: nút ở góc board
          const pick = (fn) => (e) => { e.stopPropagation(); selectedBoard = bi; P.changed('paragon-select'); fn(); };
          const sock = def ? def.cells.findIndex((k) => k && pd.nodes[k] && pd.nodes[k].rarity === 'socket') : -1;
          return h('div.pb-row' + (bi === selectedBoard ? '.sel' : ''), { title: 'Tới board này', onclick: pick(() => focusCells([[bi, 0]])) },
            h('b.pb-name2', (bi + 1) + '. ' + (def ? def.name : b.id), b.cut ? h('span.pb-cut', ` (${b.cut.length} ô mất nối)`) : null),
            sock < 0 ? null : h('button.pb-glyph' + (g ? '' : '.none'), { type: 'button', title: 'Tới ô glyph trên board', onclick: pick(() => goNode(bi, sock)) },
              g && P.hasIcon(g.icon) ? h('span.pb-gic', { style: { backgroundImage: `url(${P.iconUrl(g.icon)})` } }) : '◈ ', g ? g.name : 'Chưa gắn'));
        })),
      boards[selectedBoard] && boards[selectedBoard].glyph && pd.glyphs[boards[selectedBoard].glyph]
        ? (() => {
          const gi = P.calc.glyphInfo(boards[selectedBoard], selectedBoard, P.data());
          return h('div.panel.pg-glyph', h('h4', gi.g.name + ' · Level ' + (gi.g.maxLevel || 150)), h('div', { html: glyphHtml(gi) }));
        })()
        : null);

    const max = pv().max || DEFAULT_MAX;
    root.replaceChildren(
      h('div.sec-sub',
        h('span', 'Points: ', h('span.num-box.orange', spent())),
        h('span', 'Remaining: ', h('span.num-box' + (spent() >= max ? '.red' : ''), max - spent())),
        h('span.grow'),
        h('button.btn.sm.pg-full-btn', { onclick: () => setFull(!isFull) }, isFull ? '✕ Thoát toàn màn hình (Esc)' : '⤢ Toàn màn hình'),
        h('button.btn.ghost.sm', { onclick: () => { if (confirm('Xoá toàn bộ paragon?')) { pv().boards = []; view = null; P.changed('paragon'); } } }, 'Reset')),
      h('div.pg-layout',
        h('div.tree-wrap.pg-wrap', scroll,
          h('div.zoom-ctl',
            h('button.btn', { title: 'Phóng to', onclick: () => zoomAt(1.3, ...center()) }, '+'),
            h('button.btn', { title: 'Thu nhỏ', onclick: () => zoomAt(1 / 1.3, ...center()) }, '−'),
            h('button.btn', { title: 'Vừa khung: thấy hết các board', onclick: fit }, '⌖'),
            h('button.btn', { title: isFull ? 'Thoát toàn màn hình (Esc)' : 'Xem toàn màn hình', onclick: () => setFull(!isFull) }, '⤢')),
          h('button.pg-used', { type: 'button', title: 'Tới danh sách board', onclick: () => P.$('.pg-boards', root).scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, 'Boards Used', h('span.pg-used-n', boards.length))),
        side));
    if (view && !refit) apply(); else requestAnimationFrame(fit);
    refit = false;
    // hoạt ảnh xoay: vẽ ở vị trí mới, bắt đầu từ vị trí + góc cũ rồi chuyển về 0
    if (anim && boardEls.get(anim.b)) {
      const el = boardEls.get(anim.b);
      const [nx, ny] = boardCenter(anim.b);
      el.style.transformOrigin = `${nx - anim.b.x * EM}px ${ny - anim.b.y * EM}px`;
      el.style.transition = 'none';
      el.style.transform = `translate(${anim.cx - nx}px, ${anim.cy - ny}px) rotate(${-90 * anim.step}deg)`;
      el.getBoundingClientRect();
      requestAnimationFrame(() => { el.style.transition = 'transform .28s cubic-bezier(.2,.7,.2,1)'; el.style.transform = 'none'; });
    }
    anim = null;
  };
})(window.P);
