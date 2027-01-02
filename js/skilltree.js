/* skilltree.js — tab "Skill Tree": vẽ cây skill y như maxroll (div đặt tuyệt đối + CSS css/skilltree.css),
 * click trái = +1 rank (Shift = +5), click phải = -1 rank (Shift = -5). Cảm ứng: chạm node → bảng dưới đáy.
 *
 * Toạ độ: giống maxroll — left = x·0.1299629623 + 1277.46, top = y·0.2437424455 + 2558.42
 * trên nền 2560×5120 (tree-rogue.webp). Đường nối: thẳng, hoặc góc bo (corner) theo paths
 * (arCustomPathPositions của game). Root nối nhau bằng "large line" tô theo level.
 *
 * Luật cộng điểm:
 *  - Node chỉ học được khi nối (links) với node root hoặc node đã học.
 *  - Node cùng exclusiveGroup (>=0) chỉ chọn 1.
 *  - Không vượt maxRank, không vượt tổng điểm skill (như maxroll: min(70, level) − 1 + 14 điểm Renown = 83 ở level 70).
 *  - Root mở theo level; cluster là node trung chuyển, đi xuyên qua được.
 *  - Cộng vào upgrade khi chưa học skill chính: tự cộng 1 điểm cho skill chính (và các node trên đường nối).
 *  - Bỏ điểm cuối của 1 node: trả lại luôn điểm của các upgrade phía sau (không còn nối).
 */
(function (P) {
  'use strict';
  const { h } = P;

  // Tổng điểm skill như maxroll Ru(): điểm theo level (1 điểm / level từ level 2, tối đa level 70) + điểm Renown
  const RENOWN_SKILL_POINTS = P.rules.renownSkillPoints;
  const maxPoints = () => Math.max(Math.min(P.rules.maxLevel, P.variant().level || P.rules.maxLevel) - 1, 0) + RENOWN_SKILL_POINTS;

  const tree = () => (P.data() || {}).skillTree;
  const alloc = () => P.variant().skills.tree;

  const costOf = (i) => ((tree().nodes[i] || {}).noCost ? 0 : 1); // dạng của skill Druid học miễn phí
  function spent(a) { return Object.entries(a || alloc()).reduce((s, [i, r]) => s + r * costOf(i), 0); }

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
    if (costOf(i) && spent() >= maxPoints()) return 'Hết điểm skill (' + maxPoints() + ')';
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

  // Node phải cộng để học được i: [i], hoặc cả đường ngắn nhất từ node đã học (skill chính → … → i).
  // → { path } hoặc { why }
  // Upgrade cùng nhóm với cái đã học: chuyển qua lại tự do → { path, drop } (drop = upgrade cũ và các node chỉ nối qua nó).
  function planAdd(i) {
    const t = tree(), a = alloc(), n = t.nodes[i];
    const other = n.kind === 'mod' && !(a[i] > 0) && n.exclusiveGroup >= 0 ? t.nodes.findIndex((m, j) => j !== i && m.kind === 'mod' && m.exclusiveGroup === n.exclusiveGroup && a[j] > 0) : -1;
    if (other < 0) return planFree(i);
    const old = Object.assign({}, a);
    delete a[other];
    const p = planFree(i);
    if (!p.why) {
      p.path.forEach((j) => { a[j] = (a[j] || 0) + 1; });
      const ok = reachable(a);
      p.drop = [other, ...Object.keys(a).map(Number).filter((k) => a[k] > 0 && !ok.has(k))];
    }
    Object.keys(a).forEach((k) => delete a[k]);
    Object.assign(a, old);
    return p;
  }
  function planFree(i) {
    const why = canAdd(i);
    if (!why) return { path: [i] };
    const t = tree(), a = alloc(), n = t.nodes[i], lvl = P.variant().level;
    if (n.kind === 'root' || isPass(n) || a[i] > 0) return { why };
    const ok = reachable(a);
    const taken = new Set(t.nodes.filter((m, j) => m.exclusiveGroup >= 0 && a[j] > 0).map((m) => m.exclusiveGroup));
    const free = (j) => { const m = t.nodes[j]; return !ok.has(j) && m.kind !== 'root' && (m.reqLevel || 0) <= lvl && !(m.exclusiveGroup >= 0 && taken.has(m.exclusiveGroup)); };
    if (!free(i)) return { why };
    const from = new Map([[i, null]]), q = [i];
    while (q.length) {
      const j = q.shift();
      if ([...neighbors(j)].some((k) => ok.has(k))) {
        const path = [];
        for (let k = j; k !== null; k = from.get(k)) if (!isPass(t.nodes[k])) path.push(k);
        const groups = path.map((k) => t.nodes[k].exclusiveGroup).filter((x) => x >= 0);
        if (new Set(groups).size < groups.length) return { why };
        const left = maxPoints() - spent(), cost = path.reduce((t2, k) => t2 + costOf(k), 0);
        return cost > left ? { why: `Cần ${cost} điểm, còn ${Math.max(0, left)}` } : { path };
      }
      neighbors(j).forEach((k) => { if (!from.has(k) && free(k)) { from.set(k, j); q.push(k); } });
    }
    return { why };
  }

  // Node mất nối khi bỏ hết điểm của i (các upgrade phía sau)
  function lostBy(i) {
    const test = Object.assign({}, alloc());
    delete test[i];
    const ok = reachable(test);
    return Object.keys(test).filter((k) => test[k] > 0 && !ok.has(+k)).map(Number);
  }

  function addPoints(i, k) {
    const a = alloc();
    let did = 0, extra = [], drop = [];
    while (k-- > 0) {
      const p = planAdd(i);
      if (p.why) { if (!did) { P.toast(p.why, 'warn'); return; } break; }
      (p.drop || []).forEach((j) => { delete a[j]; });
      drop = drop.concat(p.drop || []);
      p.path.forEach((j) => { a[j] = (a[j] || 0) + 1; });
      extra = extra.concat(p.path.filter((j) => j !== i));
      did++;
    }
    P.changed('skills');
    if (drop.length) P.toast('Chuyển sang ' + nodeName(tree().nodes[i]) + ', bỏ: ' + drop.map((j) => nodeName(tree().nodes[j])).join(', '));
    if (extra.length) P.toast('Cộng luôn: ' + extra.map((j) => nodeName(tree().nodes[j])).join(', '));
  }
  function removePoints(i, k) {
    const a = alloc();
    if (!(a[i] > 0)) { P.toast('Chưa học', 'warn'); return; }
    let back = 0;
    if (a[i] > k) a[i] -= k;
    else if (a[i] > 1 && lostBy(i).length) a[i] = 1; // Shift (−5): dừng ở 1, bấm lần nữa mới trả cả upgrade
    else { lostBy(i).forEach((j) => { back += a[j]; delete a[j]; }); delete a[i]; }
    // gỡ skill khỏi skill bar nếu không còn học
    const left = new Set(P.skilltree.allocatedPowers()), bar = P.variant().skills.bar, nodes = tree().nodes;
    if (!(a[i] > 0)) bar.forEach((id, j) => { if (id && !left.has(id) && nodes.some((n) => n.power === id)) bar[j] = null; });
    P.changed('skills');
    if (back) P.toast(`Trả lại thêm ${back} điểm upgrade`);
  }
  // Cảm ứng: chạm node → bảng dưới đáy có nút cộng / bỏ
  function nodeSheet(i) {
    P.sheet(() => {
      const n = tree() && tree().nodes[i], r = alloc()[i] || 0;
      if (!n) return null;
      const no = !!planAdd(i).why, many = (n.maxRank || 1) > 1;
      return { html: nodeTooltip(i), btns: [['− 1', () => removePoints(i, 1), !r], ...(many ? [['− 5', () => removePoints(i, 5), !r]] : []),
        ['+ 1', () => addPoints(i, 1), no, '.primary'], ...(many ? [['+ 5', () => addPoints(i, 5), no, '.primary']] : [])] };
    });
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

  // ---------- tooltip skill như maxroll (.d4t-GameTooltip.d4t-tip-skill) ----------
  // Rank X/15 · (Item Contribution: N) · tag · mô tả theo rank (cooldown sau CDR) · Modifiers đã học · nguồn rank
  const fmtNum = (x) => String(+x.toFixed(2));
  // "dealing 40% damage" → "dealing 40% [12,345] damage": số = Weapon × N% × Main Stat (chưa nhân các rổ —
  // Additive / Gear / Multiplicative + overtime tính riêng ở section Damage Modifiers)
  function dmgNumbers(html, b) {
    if (!b || !(b.base1 > 0)) return html;
    const fmt = (x) => Math.round(x).toLocaleString('en-US');
    const toks = P.calc.skillDamageTokens(html);
    let out = String(html);
    toks.slice().reverse().forEach((t) => {
      const at = t.off + t.len;
      const title = `Weapon ${fmt(b.weapon)} × ${t.pct}% × Main Stat ×${b.main.toFixed(3)}${t.dot ? ' (overtime)' : ''} — chưa nhân Additive / Gear / Multiplicative`;
      out = out.slice(0, at) + ` <span class="sk-dmg${t.dot ? ' dot' : ''}" title="${title}">[${fmt(b.base1 * t.pct)}]</span>` + out.slice(at);
    });
    return out;
  }

  function skillTip(id, foot) {
    const d = P.data(), v = P.variant(), s = d && d.skills[id];
    if (!s) return '';
    const res = P.calc.collect(v, d);
    const r = P.calc.rankFor(s, v, d, res.rankBonus);
    const rank = Math.max(1, r.total);
    const item = r.total - r.base;
    let desc = P.calc.rankText(s.desc, s.rk, rank);
    const cd = P.calc.cooldown(s, rank, res);
    // đầu mô tả: Charges / Cooldown sau Upgrade + CDR (viết như game: có từ 2 Charge thì là "Charge Cooldown")
    const cdRe = /(?:<span class="c-label">Charges:<\/span>\s*<span class="c-resource">\d+<\/span>\s*<br>)?<span class="c-label">(?:Charge )?Cooldown:<\/span>\s*<span class="c-resource">[\d.]+<\/span> seconds\s*<br>/;
    desc = desc.replace(cdRe, '');
    if (cd) {
      const lab = (t, n) => `<span class="c-label">${t}:</span> <span class="c-resource">${n}</span>`;
      desc = (cd.charges > 1 ? lab('Charges', cd.charges) + '<br>' : '') + lab(cd.charges > 1 ? 'Charge Cooldown' : 'Cooldown', fmtNum(cd.value)) + ' seconds<br>' + desc;
    }
    // resource cost sau tăng (× max stack) / giảm (FORMULA §6.4c)
    const rc = P.calc.resourceCost(s, rank, res);
    if (rc && Math.abs(rc.value - rc.base) > 1e-9) {
      desc = desc.replace(/(Cost:<\/span>\s*<span class="c-resource">)[\d.]+/, (all, a) => a + `<span class="sk-cost" title="Gốc ${fmtNum(rc.base)} × (1 + ${fmtNum(rc.inc * 100)}%) × (1 − ${fmtNum(rc.red * 100)}%)">${fmtNum(Math.round(rc.value * 10) / 10)}</span>`);
    }
    // Lucky Hit Chance: ngay dưới Cost / Cooldown, viết như game ghi sẵn ở Zenith, Holy Light Aura
    const lh = P.calc.luckyHit(s, rank, res);
    if (lh) desc = desc.replace(/<span class="c-label">Lucky Hit Chance:\s*<\/span>.*?<br>/, '').replace(/^(?:\s*<span class="c-label">[^<]*(?:Cost|Cooldown|Charges|Generate \w+):<\/span>.*?<br>)*/, (a) => a + `<span class="c-label">Lucky Hit Chance:</span> <span class="c-resource sk-luck">${fmtNum(lh.value)}%</span><br>`);
    // số damage gốc (Weapon × N% × Main Stat) sau mỗi "N% damage"
    if (!s.isPassive) desc = dmgNumbers(desc, P.calc.skillBreakdown(v, id));
    const tags = (s.tags || []).map((t) => `<div class="sk-tag">${P.esc(t)}</div>`).join('');
    const mods = r.mods.map((m) => `<li>${P.calc.rankText(m.desc, m.rk, rank)}</li>`).join('');
    const src = [`<li><span class="c-grey">Base</span>: <span class="c-grey">${r.base}</span></li>`]
      .concat(r.items.map((x) => `<li><span class="c-blue">${P.esc(x.label)}</span>: <span class="c-green">${x.n}</span></li>`)).join('');
    return `<div class="gtip sktip"><div class="sk-frame${s.isPassive ? ' passive' : ''}"><div class="sk-ic" style="background-image:url(${P.iconUrl(P.calc.skillIcon(s, v, d))})"></div></div>
      <div class="sk-title">${P.esc(s.name)}</div>
      <div class="sk-header">Rank <span class="c-magic">${r.total}</span>/${s.maxRank || 15}</div>
      ${item ? `<div class="sk-center">(Item Contribution: <span class="c-magic">${item}</span>)</div>` : ''}
      <div class="sk-tags">${s.category ? `<div class="sk-tag primary">${P.esc(s.category)}</div>` : ''}${tags}</div>
      <div class="gtip-sep"></div>
      <div class="sk-desc">${desc}</div>
      ${mods ? `<div class="sk-header">Modifiers</div><ul class="sk-mods">${mods}</ul>` : ''}
      <div class="gtip-sep"></div>
      <ul class="sk-src">${src}</ul>${foot || ''}</div>`;
  }
  P.skillTip = skillTip;

  // tooltip node mod (Upgrade / Side): số theo rank hiện tại của skill gốc
  function modTip(s, m, foot) {
    const d = P.data(), v = P.variant();
    const res = P.calc.collect(v, d);
    const rank = Math.max(1, P.calc.rankFor(s, v, d, res.rankBonus).total);
    return `<div class="gtip sktip"><div class="sk-frame upgrade"><div class="sk-ic" style="background-image:url(${P.iconUrl(m.icon || s.icon)})"></div></div>
      <div class="sk-title">${P.esc(m.name)}</div>
      <div class="sk-center">${/^Upgrade/.test(m.key) ? 'Upgrade' : 'Modifier'} · <span class="c-important">${P.esc(s.name)}</span> (Rank ${rank})</div>
      <div class="gtip-sep"></div>
      <div class="sk-desc">${P.calc.rankText(m.desc, m.rk, rank)}</div>${foot || ''}</div>`;
  }

  function nodeTooltip(i) {
    const d = P.data(), n = tree().nodes[i], a = alloc();
    const s = n.power && d.skills[n.power];
    const plan = planAdd(i), why = plan.why;
    // xem trước % sát thương: cộng 1 điểm (nếu còn cộng được) / bỏ 1 điểm (nếu đã cộng) — kể cả node cộng / trả theo
    const tryAdd = !why;
    const more = tryAdd ? plan.path.filter((j) => j !== i) : [], lost = a[i] === 1 ? lostBy(i) : [];
    const swap = (edit) => { const old = Object.assign({}, a); edit(); return () => { Object.keys(a).forEach((k) => delete a[k]); Object.assign(a, old); }; };
    const wi = P.whatIfTip ? (tryAdd ? P.whatIfTip(plan.drop ? 'Nếu chuyển sang nhánh này' : 'Nếu cộng 1 điểm', () => swap(() => { (plan.drop || []).forEach((j) => delete a[j]); plan.path.forEach((j) => { a[j] = (a[j] || 0) + 1; }); })) : '') +
      (a[i] > 0 ? P.whatIfTip('Nếu bỏ 1 điểm', () => swap(() => { if (a[i] > 1) a[i]--; else { delete a[i]; lost.forEach((j) => delete a[j]); } })) : '') : '';
    const foot = `${wi}<div class="sk-foot">${n.kind === 'mod' ? '' : `Điểm: ${a[i] || 0}/${n.maxRank || 1} · `}${why && !(a[i] > 0) ? `<span class="c-warn">${P.esc(why)}</span> · ` : ''}${P.isTouch() ? '' : 'Click trái +1 · Click phải −1'}${plan.drop ? `<div class="sk-foot-note">Chuyển sang nhánh này, bỏ: ${P.esc(plan.drop.map((j) => nodeName(tree().nodes[j])).join(', '))}</div>` : ''}${more.length ? `<div>Cộng luôn: ${P.esc(more.map((j) => nodeName(tree().nodes[j])).join(', '))}</div>` : ''}${lost.length ? `<div>Bỏ điểm cuối trả lại luôn ${lost.reduce((t, j) => t + a[j], 0)} điểm upgrade</div>` : ''}</div>`;
    if (s && n.kind === 'skill') return skillTip(s.id, foot);
    const mod = s && n.kind === 'mod' && (s.mods || []).find((x) => x.key === n.mod);
    if (mod) return modTip(s, mod, foot);
    let desc = s ? s.desc : '';
    let sub = n.kind;
    if (n.kind === 'mod' && s) {
      const m = (s.mods || []).find((x) => x.key === n.mod);
      desc = m ? m.desc : '';
      sub = 'Nâng cấp của ' + s.name;
    } else if (s) sub = s.category + (s.tags && s.tags.length ? ' · ' + s.tags.join(', ') : '');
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
  let frame = null; // [rộng, cao] của khung lúc vẽ lần trước: đổi khung (toàn màn hình) thì giữ nguyên chỗ đang xem ở giữa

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
      if (n.kind === 'skill') { cls = 'd4t-node-skill-v2'; icon = sk && P.calc.skillIcon(sk); }
      else if (mi && mi.frame) { cls = 'd4t-node-mod'; icon = mi.icon || (sk && sk.icon); frame = mi.frame; } // nhánh chính: icon + khung riêng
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
        if (P.isTouch()) nodeSheet(i); else addPoints(i, e.shiftKey ? 5 : 1);
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!dragged) removePoints(i, e.shiftKey ? 5 : 1);
      });
      el.dataset.i = i;
      P.tip(el, () => nodeTooltip(i), { touch: false });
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
      if (!all && W < 600) { // điện thoại: cụm đầu tiên vừa khung như maxroll, kéo / 2 ngón để xem tiếp
        view = { s: 0.5, x: W / 2 - px(roots[0][0].x) * 0.5, y: H * 0.5 - py(roots[0][0].y) * 0.5 };
        apply();
        return;
      }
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
    const pinching = P.pinch(scroll, zoomAt, (dx, dy) => { view.x += dx; view.y += dy; });
    scroll.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = scroll.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    scroll.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      const sx = e.clientX, sy = e.clientY, vx = view.x, vy = view.y;
      dragged = false;
      let two = false;
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        if (pinching()) two = true;
        if (two) { dragged = true; return; }
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!dragged && Math.hypot(dx, dy) < 5) return;
        dragged = true;
        view.x = vx + dx; view.y = vy + dy;
        apply();
      };
      const up = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        setTimeout(() => { dragged = false; }, 0);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });

    const max = maxPoints();
    const center = () => { const r = scroll.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
    root.replaceChildren(
      h('div.sec-sub',
        h('span', 'Level: ', h('span.num-box', lvl)),
        h('span', { title: `min(${P.rules.maxLevel}, level) − 1 + ${RENOWN_SKILL_POINTS} điểm Renown` }, 'Points: ', h('span.num-box.orange.sk-total', max)),
        h('span', 'Remaining: ', h('span.num-box.sk-remain' + (spent() > max ? '.red' : ''), max - spent())),
        h('span.grow'),
        P.fullButton('skills'),
        h('button.btn.ghost.sm', { onclick: () => { if (confirm('Xoá toàn bộ điểm skill tree?')) { P.variant().skills.tree = {}; P.variant().skills.talents = {}; P.changed('skills'); } } }, 'Reset')),
      h('div.tree-wrap.st-wrap', scroll,
        h('div.zoom-ctl',
          h('button.btn', { title: 'Phóng to', onclick: () => zoomAt(1.3, ...center()) }, '+'),
          h('button.btn', { title: 'Thu nhỏ', onclick: () => zoomAt(1 / 1.3, ...center()) }, '−'),
          h('button.btn', { title: 'Vừa khung: thấy cả cây', onclick: () => fit(true) }, '⌖'),
          h('button.btn', { title: P.fullTab() === 'skills' ? 'Thoát toàn màn hình (Esc)' : 'Xem toàn màn hình', onclick: () => P.setFull(P.fullTab() === 'skills' ? null : 'skills') }, '⤢'))));
    const now = [scroll.clientWidth, scroll.clientHeight];
    if (view && frame && now[0] && frame[0]) { view.x += (now[0] - frame[0]) / 2; view.y += (now[1] - frame[1]) / 2; }
    if (now[0]) frame = now;
    if (view) apply(); else requestAnimationFrame(() => fit(false));
    // đưa 1 node vào giữa khung (js/goto.js) → element của node
    focusNode = (i) => {
      const n = t.nodes[i], el = graph.querySelector(`[data-i="${i}"]`), s = Math.max(0.5, view ? view.s : 0.5);
      view = { s, x: (scroll.clientWidth || 900) / 2 - px(n.x) * s, y: (scroll.clientHeight || 620) / 2 - py(n.y) * s };
      apply();
      return el ? [el] : [];
    };
  };
  let focusNode = null;
  P.focusSkillNode = (i) => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(focusNode(i)))));
})(window.P);
