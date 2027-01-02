/* stats.js — sidebar như maxroll:
 *  - card "Calculations": nút Effects / Skills → dialog (Effects = điều kiện tính, Skills = cây damage từng skill theo
 *    FORMULA.md, bật / tắt từng nguồn ở đây).
 *  - card "Stats": Core Stats / Resistances / Offensive / Defensive / Utility; hover 1 dòng → tooltip kiểu game
 *    (Sum / Increased / [x]) liệt kê nguồn cộng từ đâu.
 * Logic tính nằm ở js/calc.js. */
(function (P) {
  'use strict';
  const { h } = P;

  const NF = []; // dùng lại bộ định dạng số: toLocaleString tạo mới mỗi lần, rất chậm khi vẽ cả trăm dòng
  const num = (x, d = 0) => (Number.isFinite(x) ? (NF[d] = NF[d] || new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })).format(x) : '∞');
  const pct = (x, d = 1) => num(x * 100, d) + '%';
  const esc = (s) => P.esc(String(s));
  const COND_LABEL = { crit: 'khi Crit', vuln: 'Vulnerable', dot: 'DoT', close: 'Close', distant: 'Distant', cc: 'Crowd Controlled', elite: 'Elite', healthy: 'Healthy', injured: 'Injured', hit: 'đòn đánh', other: 'tình huống riêng, tick để tính' };
  const condText = (c) => (!c ? '' : c.split('&').map((x) => (/^bar:/.test(x) ? 'bar có ' + x.slice(4).replace(/,/g, '/') : /^not:/.test(x) ? 'trừ ' + x.slice(4).replace(/,/g, '/') : /^(type|tag|types|tags|skill):/.test(x) ? x.replace(/^\w+:/, '').replace(/,/g, '/') : /^st:/.test(x) ? 'build có nguồn ' + x.slice(3) : /^virtue:/.test(x) ? 'charm nhóm ' + x.slice(7) : /^onbar:/.test(x) ? 'bar có ' + x.slice(6) : COND_LABEL[x] || ((P.CLASS[P.build.cls] || {}).condLabel || (() => null))(x) || x)).join(' · '));
  const SRC_COLOR = { Base: 'lightgray', Level: 'lightgray', Paragon: 'resource', Glyph: 'resource', Talisman: 'set', Horadric: 'set', 'Skill tree': 'resource', 'Nhập tay': 'lightgray' };
  const srcCls = (s) => 'd4-color-' + (SRC_COLOR[s] || 'blue');
  // chỉ lưu lựa chọn của user (skill, damage type, nguồn bật / tắt); điều kiện khác lấy P.calc.defaultCtx
  // luôn trả về CHÍNH v.calc (không tạo bản sao): nút bấm giữ tham chiếu này
  const ctxOf = () => { const v = P.variant(), c = v.calc || (v.calc = {}), o = { skill: null, dtype: 'auto', off: {}, on: {}, ...c }; Object.keys(c).forEach((k) => delete c[k]); return Object.assign(c, o); }; // thứ tự khoá cố định (so JSON của build)

  // ======================================================================
  // Bảng Stats: gom mọi dòng chỉ số (res.raw) theo tên stat
  // ======================================================================
  const ELEM = ['Physical', 'Fire', 'Lightning', 'Cold', 'Poison', 'Shadow'];
  const CORE = ['Strength', 'Intelligence', 'Willpower', 'Dexterity'];
  // "+12.5% Attack Speed" / "x30% Poison Damage Multiplier" / "+10%[x] Ultimate Skill Damage" / "+3,125 Armor"
  function parseLine(text) {
    const t = String(text).replace(/,/g, '').replace(/\s+/g, ' ').trim();
    const m = t.match(/^([+-]?)(x?)([\d.]+)(%?)(\[x\])?\s+(.+)$/);
    if (!m || /\bSkills?$/.test(m[6]) || /^to /.test(m[6])) return null;
    let name = m[6].replace(/\.$/, '');
    const mult = !!m[2] || !!m[5] || / Multiplier$/.test(name);
    name = name.replace(/ Multiplier$/, '');
    const value = (m[1] === '-' ? -1 : 1) * parseFloat(m[3]) / (m[4] ? 100 : 1);
    return { name, value, pct: !!m[4], mult };
  }
  // tên dòng → [tên stat trong bảng]
  function statNames(name, isPct) {
    // "+N Maximum Resource" / "+N primary Resource" / "+N% Maximum Energy" → Maximum <resource của class>
    const rs = P.calc.CLASS_RESOURCE[P.build.cls];
    if (rs && (/^Maximum (Resource|Primary Resource)$/i.test(name) || /^primary Resource$/i.test(name) || name === 'Maximum ' + rs.name)) return ['Maximum ' + rs.name];
    if (name === 'Resistance to All Elements' || name === 'All Resist') return ELEM.map((e) => e + ' Resistance');
    if (name === 'All Stats') return CORE.slice();
    if (/^(\w+) Resistance$/.test(name)) return [name];
    if (isPct) {
      if (name === 'Damage' || name === 'All Damage') return ['All Damage'];
      let m;
      if ((m = name.match(/^Damage (?:to|vs\.?) (.+?)( Enemies)?$/))) return ['Damage vs ' + m[1]];
      if ((m = name.match(/^(.+?) (?:Skill )?Damage$/)) && !/Critical Strike|Vulnerable|Over Time|Thorns/.test(name)) return ['Damage with ' + m[1]];
    }
    return [name];
  }
  const DEF_RE = /Resistance|Armor|Maximum Life|Life|Damage Reduction|Dodge|Barrier|Healing|Potion|Fortify|Block/;
  const OFF_RE = /Damage|Critical|Attack Speed|Vulnerable|Overpower|Lucky Hit|Weapon/;

  // Stat → { flat: [], inc: [], mult: [] } (mỗi phần tử { src, label, value })
  function gather(res) {
    const S = {};
    const put = (stat, kind, e) => { const o = (S[stat] = S[stat] || { flat: [], inc: [], mult: [], pctStat: false }); o[kind].push(e); };
    (res.raw || []).forEach((r) => {
      const p = parseLine(r.text);
      if (!p) return;
      statNames(p.name, p.pct).forEach((st) => {
        const e = { src: r.src, label: r.label, value: p.value };
        if (p.mult) put(st, 'mult', e);
        else if (p.pct) { put(st, 'inc', e); if (!/ Resistance$/.test(st) && !(S[st].flat.length)) S[st].pctStat = true; } else put(st, 'flat', e);
      });
    });
    Object.values(S).forEach((o) => { if (o.flat.length) o.pctStat = false; });
    return S;
  }

  // nguồn từ calc (đúng công thức FORMULA) cho các dòng main stat / life / armor / crit / attack speed
  const calcEntries = (res, bucket) => res.src.filter((s) => s.bucket === bucket && s.on)
    .map((s) => ({ src: s.src, label: s.src === 'Paragon' ? (P.calc.PG_GROUP[s.rar] || 'Paragon') : s.src === 'Base' || s.src === 'Glyph' ? s.src : s.label, value: s.value }));

  // gộp nguồn cùng nhãn (vd "Rare Nodes", 4 node "Damage to Elites") thành 1 dòng: cộng (flat / %) hoặc nhân ([x]) + số node
  function mergeSrc(items, mult) {
    const out = [], at = {};
    items.forEach((e) => {
      const k = e.src + '|' + e.label;
      if (at[k] == null) { at[k] = out.length; out.push({ ...e, n: 0, value: mult ? 1 : 0 }); }
      const o = out[at[k]];
      o.n++;
      o.value = mult ? o.value * (1 + e.value) : o.value + e.value;
    });
    return out.map((e) => (e.n == null ? e : { ...e, value: mult ? e.value - 1 : e.value, label: e.n > 1 ? `${e.label} (${e.n})` : e.label }));
  }

  // tooltip kiểu maxroll (d4t-HeroDetailsTooltip)
  function heroTip(title, value, desc, groups) {
    const val = (e, unit) => (unit === '%' ? pct(e.value) : num(e.value, Math.abs(e.value) < 10 && e.value % 1 ? 1 : 0));
    const li = (e, unit) => `<li><span class="${srcCls(e.src)}">${esc(e.label)}</span>: <span class="${e.src === 'Base' || e.src === 'Level' ? 'd4-color-lightgray' : 'd4-color-green'}">${val(e, unit)}</span></li>`;
    groups = groups.map((g) => ({ ...g, items: mergeSrc(g.items || [], !g.title) }));
    const gs = groups.filter((g) => g.items.length).map((g) => (g.title
      ? `<li><div><span class="d4-color-label">${g.title}</span>: <span class="d4-color-green">${g.total}</span></div><ul>${g.items.map((e) => li(e, g.unit)).join('')}</ul></li>`
      : g.items.map((e) => `<li><span class="${srcCls(e.src)}">${esc(e.label)}</span>: <span class="d4-color-green">+${pct(e.value)}</span><span class="d4-color-lightgray"> [x]</span></li>`).join('')));
    return `<div class="gtip hero-tip"><span class="d4-color-label">${esc(title)}: <span class="d4-color-number">${value}</span></span>` +
      (desc ? `<ul class="hero-desc">${desc.map((d) => `<li>${d}</li>`).join('')}</ul>` : '') +
      (gs.length ? `<div class="gtip-sep"></div><ul class="hero-src">${gs.join('')}</ul>` : '') + '</div>';
  }

  // câu mô tả của đồ / bộ Charm đang mang có nhắc tới Block (trừ câu chỉ cộng Block Chance) → [[nguồn, câu]]
  function blockUses(e) {
    const sets = P.talisman ? P.talisman.sources(e.v).filter((t) => t.kind === 'power' && /^tal:set:/.test(t.key) && !t.off).map((t) => [t.label, t.html]) : [];
    return [...e.powers.map((p) => [p.name, p.desc]), ...sets].flatMap(([n, html]) => P.calc.textLines(html)
      .filter((t) => /\bBlock(?:ing|s)? (?:an? |them|heals|grants|ha|increas|doubles|restores)|\bof your (?:shield's )?Block Chance/i.test(t)).map((t) => [n, t.replace(/^•\s*/, '').replace(/&#39;/g, "'")]));
  }

  function statRow(name, value, tip, zero) {
    const li = h('li' + (zero ? '.zero' : ''), h('span', name), h('span', value));
    if (tip) P.tip(li, tip);
    return li;
  }

  // dòng stat chung (không qua FORMULA): flat × (1 + inc) hoặc % cộng dồn × Π(1 + [x])
  const sumV = (xs) => xs.reduce((s, e) => s + e.value, 0);
  function genericRow(name, o, descOf) {
    let value, shown;
    if (/Cooldown Reduction$/.test(name) && o.inc.length) { // các dòng nhân lũy tiến, không cộng
      value = P.calc.stackRed(o.inc); shown = pct(value);
      return statRow(name, shown, () => heroTip(name, shown, ['Từng dòng nhân lũy tiến: 1 − (1 − a) × (1 − b) × …'], [{ title: 'Tổng', total: shown, unit: '%', items: o.inc }]), !value);
    }
    if (o.pctStat || (!o.flat.length && o.mult.length)) {
      value = (1 + sumV(o.inc)) * o.mult.reduce((s, e) => s * (1 + e.value), 1) - 1;
      shown = pct(value);
      return statRow(name, shown, () => heroTip(name, shown, null, [
        { title: 'Sum', total: '+' + pct(sumV(o.inc)), unit: '%', items: o.inc },
        { items: o.mult }]), !value);
    }
    value = sumV(o.flat) * (1 + sumV(o.inc));
    shown = num(value);
    return statRow(name, shown, () => heroTip(name, shown, descOf ? descOf(value) : null, [
      { title: 'Sum', total: num(sumV(o.flat)), unit: 'flat', items: o.flat },
      { title: 'Increased', total: '+' + pct(sumV(o.inc)), unit: '%', items: o.inc },
      { items: o.mult }]), !value);
  }

  function statsCard() {
    const v = P.variant();
    const d = P.data();
    const res = P.calc.run(v);
    const { out, inp } = res;
    const S = gather(res);
    const used = new Set();
    const EMPTY = () => ({ flat: [], inc: [], mult: [], pctStat: false });
    const take = (name) => { used.add(name); return S[name] || EMPTY(); };
    const cls = P.build.cls;
    const mainName = P.calc.STAT_NAME[P.calc.MAIN_STAT[cls] || 'dex'];
    const base = P.calc.BASE_STATS[cls] || {};
    const KEY = { Strength: 'str', Dexterity: 'dex', Intelligence: 'int', Willpower: 'wil' };

    // ---- Core ----
    const core = [statRow('Level', String(v.level))];
    CORE.forEach((st) => {
      const o = take(st);
      if (st === mainName) {
        const items = calcEntries(res, 'main_stat');
        core.push(statRow(st, num(inp.main_stat), () => heroTip(st, num(inp.main_stat),
          [`Increases Skill Damage by <span class="d4-color-number">+${num((out.main_stat_multiplier - 1) * 100, 1)}%</span>`],
          [{ title: 'Sum', total: num(inp.main_stat_flat), unit: 'flat', items },
            ...(inp.main_stat_pct ? [{ title: 'Increased', total: '+' + pct(inp.main_stat_pct), unit: '%', items: calcEntries(res, 'main_stat_pct') }] : [])])));
        return;
      }
      const items = [{ src: 'Base', label: 'Base', value: base[KEY[st]] || 0 }, ...o.flat];
      const sum = sumV(items), inc = sumV(o.inc), tot = sum * (1 + inc);
      core.push(statRow(st, num(tot), () => heroTip(st, num(tot), null, [{ title: 'Sum', total: num(sum), unit: 'flat', items },
        ...(inc ? [{ title: 'Increased', total: '+' + pct(inc), unit: '%', items: o.inc }] : [])])));
    });

    // ---- Resistances ----
    take('Armor');
    // Torment (FORMULA §5): Season 16 không trừ Armor / kháng; DR theo đường cong LevelScaling (meta.defense)
    const tm = out.torment;
    const def = P.calc.defenseOf(d);
    const tmLine = (m, total) => (tm.level
      ? `${esc(tm.name)} (bậc ${tm.tier}): Season 16 không trừ ${m === tm.armor ? 'Armor' : 'kháng'} (Ideal +${pct(m)} chỉ chỉnh damage quái), còn <span class="d4-color-number">${num(total - P.calc.tormentPenalty(total, m))}</span>`
      : 'Không Torment: không bị trừ');
    // Armor = (Armor + 2 × Strength) × (1 + % Total Armor) — như maxroll Armor_Total
    take('Total Armor');
    const M = P.calc.CORE_MINOR, coreT = inp.core || {};
    const armorRow = () => statRow('Armor', num(inp.total_armor), () => heroTip('Armor', num(inp.total_armor),
      [`(Armor + ${M.armorPerStr} × Strength) × (1 + % Total Armor)`, tmLine(tm.armor, inp.total_armor), `Giảm sát thương vật lý <span class="d4-color-number">${pct(out.dr_armor)}</span> = ${def.armorScalar} × (1 − 1 / (1 + Armor / ${num(def.armorDamping)})) (FORMULA §5)`],
      [{ title: 'Sum', total: num(inp.armor_flat + inp.armor_str), unit: 'flat', items: [...calcEntries(res, 'total_armor'), { src: 'Core', label: `Strength ${num(coreT.Strength || 0)} × ${M.armorPerStr}`, value: inp.armor_str }] },
        { title: 'Increased', total: '+' + pct(inp.armor_pct), unit: '%', items: calcEntries(res, 'armor_pct') }]));
    // kháng = Round((kháng + 0.4 × Intelligence) × (1 + % kháng)) — như maxroll Resistance_Total
    const intRes = M.resPerInt * (coreT.Intelligence || 0);
    const resist = [armorRow(), ...ELEM.map((e) => {
      const o = take(e + ' Resistance');
      const o2 = Object.assign({}, o, { pctStat: false, flat: [...o.flat, { src: 'Core', label: `Intelligence ${num(coreT.Intelligence || 0)} × ${Math.round(M.resPerInt * 100) / 100}`, value: intRes }] });
      return genericRow(e + ' Resistance', o2, (val) => [`(kháng + ${Math.round(M.resPerInt * 100) / 100} × Intelligence) × (1 + % kháng)`, tmLine(tm.res, val),
        `Giảm sát thương ${e} <span class="d4-color-number">${pct(P.calc.resDR(val, def))}</span> = ${def.resScalar} × (1 − 1 / (1 + kháng / ${num(def.resDamping)}))`]);
    })];

    // ---- Offensive ----
    const ws = P.calc.weaponsOn(v, d);
    const avgW = (w) => (w.min + w.max) / 2;
    // các dòng Base … Weapon Damage theo bộ vũ khí của class
    const wRows = (P.CLASS[P.build.cls] || {}).weaponRows || [['Base Ranged Weapon Damage', ['Ranged']], ['Base Dual Wielded Weapon Damage', ['Weapon1', 'Weapon2']]];
    const wSum = (list) => list.reduce((s, w) => s + avgW(w), 0);
    const wTip = (title, list) => () => heroTip(title, num(wSum(list)), null,
      [{ title: 'Sum', total: num(wSum(list)), unit: 'flat', items: list.map((w) => ({ src: 'Gear', label: `${P.slotLabel(w.slot)} [${num(w.min)} - ${num(w.max)}]`, value: avgW(w) })) }]);
    const offensive = [
      ...wRows.map(([n, slots]) => { const l = ws.filter((w) => slots.includes(w.slot)); return statRow(n, num(wSum(l)), wTip(n, l), !l.length); }),
      statRow('Weapon Speed', num(inp.weapon_base_aps, 2), null, !inp.weapon_base_aps),
    ];
    take('Attack Speed'); take('Critical Strike Chance');
    // dòng +Weapon Damage trên vũ khí đã nằm trong các dòng Base … ở trên; chỉ nguồn ngoài vũ khí mới ghi riêng
    take('Weapon Damage');
    const wExtra = calcEntries(res, 'weapon_flat');
    if (wExtra.length) offensive.push(statRow('Weapon Damage (ngoài vũ khí)', '+' + num(sumV(wExtra)), () => heroTip('Weapon Damage (ngoài vũ khí)', '+' + num(sumV(wExtra)), ['Cộng 1 lần vào mỗi đòn'], [{ title: 'Sum', total: num(sumV(wExtra)), unit: 'flat', items: wExtra }])));
    const asItems = [...calcEntries(res, 'as_bucket_1_list'), ...calcEntries(res, 'as_bucket_2_list')];
    offensive.push(statRow('Attack Speed Bonus', pct(out.total_attack_speed_bonus), () => heroTip('Attack Speed Bonus', pct(out.total_attack_speed_bonus),
      [`Tốc độ đánh thực tế <span class="d4-color-number">${num(out.actual_aps, 2)}</span> đòn / giây`],
      [{ title: 'Sum', total: '+' + pct(out.total_attack_speed_bonus), unit: '%', items: asItems }]), !out.total_attack_speed_bonus));
    // 2 nhóm, mỗi nhóm tối đa +100% (FORMULA §4.3)
    [['Nhóm 1 · Attack Speed', 'as_bucket_1_list'], ['Nhóm 2 · Cast Speed', 'as_bucket_2_list']].forEach(([name, b]) => {
      const t = inp[b].reduce((a, x) => a + x, 0), val = pct(Math.min(t, 1)) + ' / 100%';
      const li = statRow(name, val, () => heroTip(name, val, [t > 1 ? `Tổng <span class="d4-color-number">${pct(t)}</span>, tối đa 100% → thừa <span class="d4-color-number">${pct(t - 1)}</span>` : `Tối đa 100%, còn thêm được <span class="d4-color-number">${pct(1 - t)}</span>`],
        [{ title: 'Sum', total: '+' + pct(t), unit: '%', items: calcEntries(res, b) }]), !t);
      li.classList.add('st-sub');
      offensive.push(li);
      // nguồn đủ điều kiện nhưng đang bị bỏ tick tay: nói rõ và cho bật lại tại đây (không phải skill nào cũng có cây Attack Speed trong Calculations)
      const off = ctxOf().off || {};
      groupSrc(res.src.filter((s) => s.bucket === b && s.auto && !s.on && !s.unmet && !s.foreign && off[s.key])).forEach((s) => {
        const row = h('li.st-sub.st-off', h('span', { title: `${s.nameN}: +${pct(s.value)}, đang bị bỏ tick tay` }, `Đã tắt: ${s.nameN.replace(/ \(.*$/, '')} +${pct(s.value)}`), h('button.st-on', { type: 'button', title: 'Tính lại nguồn này', onclick: () => { flipGroup(s.members, true); P.changed('stats'); } }, 'bật lại'));
        offensive.push(row);
      });
    });
    offensive.push(statRow('Critical Strike Chance', pct(out.effective_crit_chance), () => heroTip('Critical Strike Chance', pct(out.effective_crit_chance), null,
      [{ title: 'Sum', total: pct(inp.crit_chance), unit: '%', items: calcEntries(res, 'crit_chance') }])));
    // các dòng % damage (All / DoT / Crit / Vulnerable / Damage with … / vs …) chuyển xuống mục Damage Modifiers
    // ở cuối card, tách rõ [+] additive · [x] gear · × multiplicative theo FORMULA (không trộn chung 1 số)
    const rest = (re) => Object.keys(S).filter((n) => !used.has(n) && re(n)).sort();
    ['Critical Strike Damage', 'Vulnerable Damage', 'All Damage', 'Damage Over Time'].forEach(take);
    rest((n) => /^Damage (with|vs) /.test(n) || (/Damage$/.test(n) && !/Thorns|Weapon/.test(n))).forEach(take);
    rest((n) => OFF_RE.test(n) && !DEF_RE.test(n)).forEach((n) => offensive.push(genericRow(n, take(n))));

    // Thorns (maxroll cũng xếp ở Offensive): cùng số với đòn Thorns ở Calculations (đồ, aspect, set, nhánh skill trên bar)
    const th = ((P.CLASS[cls] || {}).thorns || P.kit.thorns)(res.env);
    take('Thorns');
    if (th.total) offensive.push(statRow('Thorns', num(th.total), () => heroTip('Thorns', num(th.total), [
      'Phản sát thương: quái đánh trúng bạn trực tiếp thì nhận lại sát thương bằng số này. Đòn chỉ gây sát thương theo thời gian thì không bị phản.',
      `Được nhân thêm phần tăng Skill Damage từ ${esc(P.calc.STAT_NAME[P.calc.MAIN_STAT[cls] || 'dex'])}.`,
      'Một số skill, aspect, bộ Charm chủ động gây sát thương theo % Thorns. Vd "300% Thorns" = gấp 3 lần số này. Các đòn đó nằm ở Calculations (dòng Đòn phụ · Thorns).',
      'Phần tự phản khi bị đánh chưa tính vào sát thương của build, vì tuỳ quái đánh nhanh hay chậm.',
    ], [{ title: 'Sum', total: num(th.total), unit: 'flat', items: th.from.map(([label, value]) => ({ label, value })) }])));

    // ---- Defensive ----
    const lifeInc = take('Maximum Life').inc;
    take('Damage Reduction');
    const drOn = res.src.filter((s) => s.bucket === 'dr_sources_list' && s.on);
    const defensive = [
      statRow('Maximum Life', num(inp.max_life), () => heroTip('Maximum Life', num(inp.max_life),
        ['If you lose all your Life, you die.', '(Base + Maximum Life) × (1 + % Maximum Life)'],
        [{ title: 'Sum', total: num(inp.life_flat), unit: 'flat', items: calcEntries(res, 'max_life') },
          { title: 'Increased', total: '+' + pct(inp.life_pct), unit: '%', items: calcEntries(res, 'life_pct') }])),
      armorRow(),
      statRow('All Damage Reduction', pct(out.total_dr), () => heroTip('All Damage Reduction', pct(out.total_dr),
        [`Từ Armor <span class="d4-color-number">${pct(out.dr_armor)}</span>, nhân tiếp từng nguồn Damage Reduction`],
        [{ title: 'Damage Reduction', total: pct(1 - drOn.reduce((m, s) => m * (1 - s.value), 1)), unit: '%', items: calcEntries(res, 'dr_sources_list') }]), !out.total_dr),
      statRow('Effective Health', num(out.effective_hp), () => heroTip('Effective Health', num(out.effective_hp),
        ['Tổng sát thương phải nhận mới chết', `Maximum Life <span class="d4-color-number">${num(inp.max_life)}</span> / (1 − All Damage Reduction <span class="d4-color-number">${pct(out.total_dr)}</span>)`], [])),
    ];
    // Block: chung số với mọi hiệu ứng theo Block Chance (Redirected Force, Shield Bearer…)
    ['Block Chance', 'Blocked Damage Reduction'].forEach(take);
    const bl = ((P.CLASS[cls] || {}).block || P.kit.block)(res.env), ents = (l) => l.map(([label, value]) => ({ label, value })), always = bl.from.filter(([n]) => !/\(lúc bật\)/.test(n)).reduce((a, [, x]) => a + x, 0);
    if (bl.sum || ['paladin', 'spiritborn'].includes(cls)) defensive.push(statRow('Block Chance', pct(bl.chance), () => heroTip('Block Chance', pct(bl.chance), [
      `Khi bị đánh trúng trực tiếp, có <span class="d4-color-number">${pct(bl.chance)}</span> cơ hội đỡ được đòn đó (Block).${bl.sum > 1 ? ` Cộng các nguồn được ${pct(bl.sum)}, tối đa 100%.` : ''}`,
      'Đòn đỡ được bị giảm bớt sát thương, không chặn hết. Giảm bao nhiêu: xem Blocked Damage Reduction.',
      'Không đỡ được sát thương theo thời gian (độc, cháy, chảy máu).',
      ...(always < bl.sum ? [`Luôn có sẵn <span class="d4-color-number">${pct(Math.min(1, always))}</span>. Nguồn ghi "lúc bật" chỉ có khi hiệu ứng đang chạy, số trên tính lúc bật đủ.`] : []),
      'Chưa cộng vào All Damage Reduction và Effective Health, vì đỡ hay không là may rủi.',
      ...blockUses(res.env).map(([n, t]) => `${esc(n)}: <span class="d4-color-lightgray">${esc(t)}</span>`),
    ], [{ title: 'Sum', total: pct(bl.sum), unit: '%', items: ents(bl.from) }]), !bl.sum));
    if (bl.dr) defensive.push(statRow('Blocked Damage Reduction', '+' + pct(bl.dr), () => heroTip('Blocked Damage Reduction', '+' + pct(bl.dr), [
      'Phần sát thương được giảm khi đỡ được một đòn (Block).', 'Số này là phần build cộng thêm. Mức giảm gốc của game không có trong dữ liệu, xem ở bảng chỉ số trong game.',
    ], [{ title: 'Sum', total: '+' + pct(bl.dr), unit: '%', items: ents(bl.drFrom) }])));
    rest((n) => DEF_RE.test(n)).forEach((n) => defensive.push(genericRow(n, take(n))));

    // ---- Utility: Maximum <resource> + hồi resource (như maxroll UIPrimaryResourceMax), rồi phần còn lại ----
    // Resource_Max_Total = (Resource_Max gốc + Σ "+N Maximum …") × (1 + Σ "% Maximum …")
    const utility = [];
    const rs = P.calc.CLASS_RESOURCE[cls];
    if (rs) {
      take('Maximum ' + rs.name);
      const { flat, inc: resInc, total: maxR } = P.calc.resourceParts(P.calc.classEnv(P.variant(), d)); // cùng số với mọi hiệu ứng "per Energy / Fury…"
      utility.push(statRow('Maximum ' + rs.name, num(maxR), () => heroTip('Maximum ' + rs.name, num(maxR), null, [
        { title: 'Sum', total: num(sumV(flat)), unit: 'flat', items: flat },
        { title: 'Increased', total: '+' + pct(sumV(resInc)), unit: '%', items: resInc }])));
      // maxroll Resource_Regen_Total = (gốc + Σ N mỗi giây) × (1 + Σ % Regeneration) × (1 + Σ % Resource Generation)
      const ent = (b) => calcEntries(res, b);
      const regFlat = [...[' Regeneration', ' Regeneration per Second', ' per Second'].flatMap((x) => take(rs.name + x).flat), ...ent('res_regen')], regInc = ent('res_regen_pct');
      const gen = [...['Resource Generation', 'Resource generation'].flatMap((x) => take(x).inc), ...ent('res_gen')], gain = ent('res_gain');
      const reg = (rs.regen + sumV(regFlat)) * (1 + sumV(regInc)) * (1 + sumV(gen));
      utility.push(statRow(rs.name + ' Regeneration', num(reg, 1) + '/s', () => heroTip(rs.name + ' Regeneration', num(reg, 1) + '/s',
        [`(Gốc ${rs.regen}/giây + Σ mỗi giây) × (1 + % Regeneration) × (1 + Resource Generation)`], [
          { title: 'Mỗi giây', total: '+' + num(sumV(regFlat), 1), unit: 'flat', items: regFlat },
          { title: '% Regeneration', total: '+' + pct(sumV(regInc)), unit: '%', items: regInc },
          { title: 'Resource Generation', total: '+' + pct(sumV(gen)), unit: '%', items: gen }]), !reg));
      const genAll = [...gen, ...gain];
      utility.push(statRow('Resource Generation', pct(sumV(genAll)), () => heroTip('Resource Generation', pct(sumV(genAll)), gain.length ? ['Nguồn trong nhóm 2 chỉ tăng resource sinh ra, không tăng Regeneration'] : null, [
        { title: 'Sum', total: '+' + pct(sumV(gen)), unit: '%', items: gen }, { title: 'Chỉ Generation', total: '+' + pct(sumV(gain)), unit: '%', items: gain }]), !sumV(genAll)));
      // cùng số với dòng Cost của skill đang tính ở Calculations (gồm aspect, unique, bộ charm…)
      ['Resource', rs.name].forEach((x) => take(x + ' Cost Reduction'));
      const cost = ent('resource_cost_red'), red = Math.min(1, sumV(cost));
      utility.push(statRow('Resource Cost Reduction', pct(red), () => heroTip('Resource Cost Reduction', pct(red), res.sk ? [`Cho skill đang tính: ${esc(res.sk.s.name)} (có nguồn chỉ giảm cho một nhóm skill)`] : null,
        [{ title: 'Sum', total: pct(sumV(cost)), unit: '%', items: cost }]), !red));
    }
    rest(() => true).forEach((n) => utility.push(genericRow(n, take(n))));

    const sec = (title, rows) => (rows.length ? h('div.st-sec', h('h3', title), h('ul', rows)) : null);
    return h('div.card.side-card.stats-card',
      h('div.side-head', h('span.side-ic', '📊'), 'Stats'),
      h('div.st-list',
        sec('Core Stats', core), sec('Resistances', resist), sec('Offensive', offensive), sec('Defensive', defensive), sec('Utility', utility)));
  }

  // ======================================================================
  // Damage Modifiers (section riêng dưới card Equipment): 3 loại hệ số damage theo FORMULA.md §4, tách riêng, không trộn
  // thứ tự như Calculations: Additive → Multiplier → Multiplicative
  //   [+] Additive   : mọi dòng "+X% … Damage" cộng chung 1 rổ → × (1 + Σ)
  //   [x] Gear       : 4 rổ gear (Crit / Vulnerable / DoT / Element) — cộng trong rổ, nhân giữa các rổ
  //   ×  Multiplicative: mỗi nguồn [x] (aspect, unique, paragon, glyph, skill, talisman…) nhân riêng
  // ======================================================================
  const GEAR_B = [['gear_crit_mult_list', 'Critical Strike Damage', 'chỉ đòn Crit'], ['gear_vuln_mult_list', 'Vulnerable Damage', 'khi quái Vulnerable'],
    ['gear_dot_mult_list', 'Damage Over Time', 'chỉ sát thương DoT'], ['gear_elem_mult_list', 'Elemental / All Damage', '']];
  const VULN_TXT = 'Quái Vulnerable nhận thêm 20%[x] sát thương: áp cho mọi phần, cả Imbuement. Đã nhân vào sát thương cuối';
  const CRIT_TXT = 'Đòn Crit gây thêm 50%[x] sát thương. Build đánh trực tiếp: mọi đòn trực tiếp tính Crit. Build DoT (Overtime lớn hơn sát thương trực tiếp): không đòn nào tính Crit. Overtime không bao giờ Crit';
  const IND_B = ['aspect_mult_list', 'unique_mult_list', 'paragon_mult_list', 'glyph_mult_list', 'passive_mult_list', 'charm_mult_list', 'misc_mult_list'];
  // gộp nguồn trùng (cùng nguồn + tên + rổ + điều kiện + trạng thái bật), vd 22 node "Start: Dexterity" → 1 dòng "×22":
  // rổ cộng → cộng dồn; rổ nhân riêng (IND_B) → nhân dồn. g.members = các nguồn gốc (bật / tắt cả nhóm)
  function groupSrc(items) {
    const m = new Map(), out = [];
    items.forEach((x) => {
      const k = [x.src, x.label, x.bucket, x.cond || '', x.on ? 1 : 0, x.auto ? 1 : 0, x.manual ? 1 : 0].join('|');
      let g = m.get(k);
      if (!g) { g = { ...x, n: 0, value: 0, prod: 1, members: [] }; m.set(k, g); out.push(g); }
      g.n++; g.members.push(x);
      if (IND_B.includes(x.bucket) || x.bucket === 'crit_ind_list') { g.prod *= 1 + x.value; g.value = g.prod - 1; } else g.value += x.value;
    });
    out.forEach((g) => { g.nameN = g.n > 1 ? `${g.label} ×${g.n}` : g.label; });
    return out;
  }
  // Thứ tự bảng Multiplicative (FORMULA §7.1): season item → transfig → trang bị Mythic → aspect → charm, seal → node Legendary → glyph → còn lại
  const IND_ORDER = ['Season', 'Transfiguration', 'Unique', 'Aspect', 'Talisman', 'Paragon', 'Glyph', 'Skill tree', 'Gem', 'Rune', 'Mercenary'];
  // header nhỏ của từng nhóm trong bảng Multiplicative, đúng 8 nhóm của §7.1
  const IND_GROUP = ['Season item', 'Transfiguration', 'Mythic', 'Aspect', 'Charm - Seal', 'Paragon', 'Glyph'];
  // "Exploit Weakness: Exploit Weakness" (node Legendary trùng tên board) → ghi 1 lần
  const once = (t) => String(t).replace(/^(.+): \1(?= |$)/, '$1');
  const indGroup = (x) => IND_GROUP[Math.floor(indRank(x))] || 'Skill tree · Gem · Rune · Mercenary · khác';
  const indRank = (x) => {
    const i = IND_ORDER.indexOf(P.rules.seasonSrc.includes(x.src) ? 'Season' : x.src);
    return (i < 0 ? IND_ORDER.length : i) + (/^tal:seal/.test(x.key) ? 0.2 : /^tal:set/.test(x.key) ? 0.1 : 0);
  };
  // icon skill theo Upgrade đang bật
  const skIc = (s, cls) => { const ic = s.icon && P.calc.skillIcon(s); return h('span.sk-ic' + (cls || ''), { style: { backgroundImage: P.hasIcon(ic) ? `url(${P.iconUrl(ic)})` : '' } }); };
  // bật / tắt 1 nhóm nguồn (lưu ở v.calc.on / off)
  // autoOf: nguồn có tự bật không (Damage Modifiers: xét mọi cột, vì nguồn DoT chỉ tự bật ở cột Overtime)
  function flipGroup(members, want, autoOf = (x) => x.auto) {
    const ctx = ctxOf();
    members.forEach((x) => { delete ctx.off[x.key]; delete ctx.on[x.key]; if (want !== !!autoOf(x)) (want ? ctx.on : ctx.off)[x.key] = true; });
  }
  // ---- dùng chung cho Damage Modifiers và Calculations: hai bên phải ra cùng dòng, cùng thứ tự, cùng ô tick ----
  const statName = (s) => { const p = parseLine(s.text || ''); return p ? statNames(p.name, p.pct)[0] : s.label; };
  const ADD_B = ['overpower_base', 'dmg_add_list', 'overpower_add'];
  // Additive: gom theo tên stat. Overpower gốc ở trên cùng, nguồn thêm stack thụt vào ngay dưới (user chốt), rồi All Damage, còn lại theo tên
  function addGroups(src, res) {
    const by = {};
    src.filter((x) => ADD_B.includes(x.bucket)).map((x) => (x.bucket === 'overpower_add' ? { ...x, value: x.value * (+res.ctx.overpower || 0) } : x)) // dòng "mỗi stack" × số stack
      .forEach((x) => { const n = statName(x); (by[n] = by[n] || []).push(x); });
    const isOp = (n) => by[n][0].key.startsWith('op:'), rank = (n) => (by[n][0].key === 'base:overpower' ? 0 : isOp(n) ? 1 : n === 'All Damage' ? 2 : 3);
    return Object.keys(by).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((n) => ({ name: n, items: by[n], op: isOp(n) }));
  }
  // Ferocity / Resolve (FORMULA §6.5c; Resolve nằm ở mục Damage Reduction): dòng gốc, nguồn thêm stack, và các dòng sát thương nhân theo số stack
  const DMG_B = new Set([...IND_B, 'crit_ind_list', 'dmg_add_list']);
  const perStack = (k) => new RegExp(`\\b(?:per|each|every)\\b[^.]*\\b${k}\\b|\\b${k}\\b[^.]*\\bper stack\\b`, 'i');
  const stackKinds = (res, src, kinds = ['Ferocity']) => (res.env ? kinds : []).map((k) => {
    const per = perStack(k), key = k.toLowerCase(), main = src.find((x) => x.key === key);
    const cut = !!((P.variant().calc || {}).off || {})[key];
    return main && (main.on || cut) ? { k, main, cut, info: P.calc.stackInfo(res.env, k), deps: src.filter((x) => DMG_B.has(x.bucket) && !x.unmet && per.test(P.plain(x.text || ''))) } : null;
  }).filter(Boolean);
  const flipStack = (k, cut) => { const o = ctxOf(), key = k.toLowerCase(); delete o.off[key]; if (!cut) o.off[key] = true; P.changed('stats'); };
  const flipStackSrc = (x) => { const o = ctxOf(); delete o.on[x.key]; delete o.off[x.key]; if (x.on) o.off[x.key] = true; P.changed('stats'); };
  const vulnTick = () => !((P.variant().calc || {}).off || {})[P.calc.VULN_KEY];
  const flipVuln = () => { const c = ctxOf(), K = P.calc.VULN_KEY, on = vulnTick(); delete c.off[K]; if (on) c.off[K] = true; P.changed('stats'); };
  const flipCrit = () => { const v = P.variant(), on = P.calc.critOn(v), dot = P.calc.dotBuild(v), c = ctxOf(), K = P.calc.CRIT_KEY; delete c.off[K]; delete c.on[K]; if (!on === dot) (on ? c.off : c.on)[K] = true; P.changed('stats'); };
  const BASE_GRP = 'Mặc định của game';
  // phần sát thương ngoài đòn đánh: Overtime (DoT) hoặc vụ nổ infection của Shadow Imbuement (sát thương trực tiếp)
  const kindOf = (x) => x.kindName || (x.burst ? 'Nổ' : 'Overtime');
  // tooltip 1 dòng bonus (Damage Modifiers, Calculations): tên + giá trị, mô tả, danh sách nguồn
  const srcLi = (s, pre, fmt) => `<li class="${s.on ? '' : 'off'}"><span class="${srcCls(s.src)}">${esc(s.nameN || s.label)}</span>: <span class="${s.on ? 'd4-color-green' : 'd4-color-lightgray'}">${pre}${fmt(s.value)}</span>${s.cond ? ` <span class="d4-color-lightgray">(${esc(condText(s.cond))}${s.on ? '' : ' · tắt'})</span>` : ''}</li>`;
  const dmTip = (title, value, desc, items, pre, fmt = pct) => () => `<div class="gtip hero-tip dm-tip"><span class="d4-color-label">${esc(title)}${value ? `: <span class="d4-color-number">${value}</span>` : ''}</span>` +
    (desc ? `<ul class="hero-desc"><li>${desc}</li></ul>` : '') + (items.length ? `<div class="gtip-sep"></div><ul class="hero-src">${groupSrc(items).map((s) => srcLi(s, pre, fmt)).join('')}</ul>` : '') + '</div>';
  // mô tả trong tooltip: giữ xuống dòng / gạch đầu dòng như trong game, số tô màu. s = HTML hoặc chữ của nguồn (x.text)
  const tipNum = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, '&').split(/([+-]?\d[\d,]*(?:\.\d+)?%?(?:\[[x+]\])?)/).map((x, i) => (i % 2 ? `<span class="c-number">${esc(x)}</span>` : esc(x))).join('');
  const tipText = (s) => P.calc.textLines(s).map((x) => (x[0] === '•' ? `<div class="tip-l dot">${tipNum(x.slice(1).trim())}</div>` : `<div class="tip-l">${tipNum(x)}</div>`)).join('');
  // mô tả của 1 nguồn: bonus của bộ Charm → mọi mốc của bộ, còn lại → chữ của nguồn
  const tipSrc = (name, text) => {
    const set = Object.entries(P.data().charmSets || {}).find(([, x]) => name === x.name || String(name).startsWith(x.name + ' ('));
    return set ? `<div class="gtip-set">${P.talisman.setBonuses(set[0])}</div>` : tipText(text);
  };
  const tipGray = (s) => `<span class="d4-color-lightgray">${s}</span>`;
  const dmShut = new Set(); // nhóm đang thu gọn (theo tên header); mặc định mở hết, tải lại trang thì mở lại
  function dmgSection(res) {
    const bk = P.calc.skillBreakdown(P.variant());
    if (bk && bk.clone) res = P.calc.run(P.variant(), { skill: bk.clone.of, as: bk.id }); // clone: nguồn của skill nó bắt chước + bonus theo tag của chính nó
    const { out } = res;
    const tip = dmTip;
    const row = (name, value, t, off) => { const li = h('li' + (off ? '.zero' : ''), h('span', name), h('span', value)); if (t) P.tip(li, t); return li; };
    const xv = (x) => '×' + num(x, 2);

    // Cột: Hit của skill + từng phần Overtime có rổ riêng (DoT của skill · DoT do Imbuement gây ra) — mỗi cột 1 bộ nguồn bật / tắt
    const cols = [];
    if (bk) {
      if (bk.hitPct || !bk.dots.length) cols.push({ label: 'Hit', sub: P.calc.BASE_SKILL, p: bk.poolsHit });
      const seen = new Map();
      bk.dots.filter((x) => !x.derived).forEach((x) => { if (!seen.has(x.pools)) seen.set(x.pools, []); seen.get(x.pools).push(x); });
      seen.forEach((xs, p) => cols.push({ label: kindOf(xs[0]), sub: xs.map((x) => x.label).join(' + '), p, imbue: xs[0].imbue, noCrit: xs[0].noCrit, pot: xs[0].potency || 1 }));
    } else {
      cols.push({ label: 'Hit', sub: '', p: { src: res.src, add: out.additive_bucket_multiplier, gear: out.gear_vuln_bucket * out.gear_dot_bucket * out.gear_elem_bucket, ind: out.independent_multiplier, vuln: res.inp.is_vuln ? P.calc.VULN_FACTOR : 1 } });
    }
    // Crit: đòn Hit và vụ nổ infection (sát thương trực tiếp); Overtime và Thorns không Crit
    cols.forEach((c) => { c.crit = c.label !== 'Overtime' && !c.noCrit; c.on = new Map(c.p.src.map((x) => [x.key, x.on])); });
    // bỏ dòng riêng của skill khác (Upgrade của Smoke Grenade không liên quan khi xem Rain of Arrows)
    const mine = new Set([].concat(...cols.map((c) => c.p.src.filter((x) => !x.foreign).map((x) => x.key))));
    const src = res.src.filter((x) => !x.foreign || mine.has(x.key));
    const isCrit = (s) => s.bucket === 'gear_crit_mult_list' || s.bucket === 'crit_ind_list' || /^crit/.test(s.cond || '');
    const onIn = (c, s) => !!c.on.get(s.key) && (c.crit || !isCrit(s));
    // tính cho đòn Crit (mặc định bật, tắt ở dòng Critical Strike): nhân ×1.5 và mọi dòng Critical Strike Damage [x]
    const critOn = P.calc.critOn(P.variant()), isDot = P.calc.dotBuild(P.variant());
    const autoKeys = new Set([].concat(...cols.map((c) => c.p.src.filter((x) => x.auto).map((x) => x.key))));
    const autoOf = (x) => autoKeys.has(x.key);
    // vì sao nguồn tắt (FORMULA §6.5b): skill khác trên bar đang hưởng / build thiếu gì / user tự tắt — không ghi chung chung "cần …"
    const curId = (bk && bk.id) || (res.sk && res.sk.s.id), curName = curId ? P.data().skills[curId].name : 'skill này';
    const others = barSkills(P.variant()).filter((id) => id !== curId);
    const missText = (c) => {
      const [k, a] = c.split(/:(.*)/), l = (a || '').replace(/,/g, ' / ');
      if (k === 'virtue') return 'cần charm nhóm ' + l;
      if (k === 'onbar') return l + ' chưa có trên bar';
      if (k === 'st') return 'build chưa có nguồn ' + l;
      if (/^(type|types|tag|tags|bar)$/.test(k)) return 'bar không có skill ' + l;
      return c === 'dot' ? 'chỉ tính cho Overtime' : c === 'hit' ? 'chỉ tính cho đòn đánh' : /^(distant|close|cc|elite|healthy|injured|vuln)$/.test(c) ? 'cần quái ' + condText(c) : condText(c);
    };
    const whyOff = (xs) => {
      const list = xs.filter((x) => !x.unmet);
      if (!list.length) return '';
      if (list.some(autoOf)) return 'đã tắt tay';
      const keys = new Set(list.map((x) => x.key));
      const use = others.filter((id) => P.calc.run(P.variant(), { skill: id }).src.some((s) => s.auto && !s.unmet && keys.has(s.key))).map((id) => P.data().skills[id].name);
      if (use.length) return `không áp cho ${curName}, đang tính cho ${use.join(', ')}`;
      return [...new Set([].concat(...list.map((x) => x.miss || [])).map(missText))].join(' · ');
    };
    // vì sao có cột "—": điều kiện damage type, hoặc nguồn chỉ dành cho đòn đánh / cho Overtime
    const partNote = (items, sums) => {
      const on = sums.map((x) => !!x);
      if (on.every((x) => x)) return '';
      const conds = [...new Set(items.filter((x) => !x.unmet).map((x) => x.cond).filter(Boolean))];
      if (!on.some((x) => x)) return whyOff(items);
      if (conds.length === 1 && /^types?:/.test(conds[0])) return 'chỉ ' + condText(conds[0]);
      const only = (kind) => cols.every((c, i) => on[i] === (c.label === kind));
      return ['Hit', 'Overtime', 'Nổ', 'Đòn phụ'].filter(only).map((k) => 'chỉ ' + k)[0] || '';
    };
    const cell = (txt, on) => h('td.dm-c' + (on ? '' : '.no'), txt);
    // header lớn; có f → ghi luôn hệ số của rổ ở từng cột (thay dòng tổng ở cuối)
    const head = (badge, cls, title, desc, f) => {
      const txt = [h('span.dm-badge', badge === '[*]' ? ['[', h('span.dm-ast', '*'), ']'] : badge), h('span.dm-title', title), h('span.dm-desc', desc)];
      return f ? h('tr.dm-gh.dm-foot.' + cls, h('td', txt), cols.map((c) => h('td.dm-c', f(c)))) : h('tr.dm-gh.' + cls, h('th', { colSpan: 1 + cols.length }, txt));
    };
    // ô cuối dòng: nút ↗ đi tới gốc của bonus (js/goto.js)
    const withGo = (tr, targets) => { tr.append(h('td.dm-go', P.goto.button(targets))); return tr; };

    // [x] Multiplier: 4 rổ gear — cộng trong rổ, nhân giữa các rổ
    const gearRows = GEAR_B.map(([bkt, n, note]) => {
      const items = src.filter((x) => x.bucket === bkt);
      if (!items.length) return null;
      const own = items.filter((x) => !x.manual && !x.unmet), sums = cols.map((c) => items.filter((x) => onIn(c, x)).reduce((t, x) => t + x.value, 0)), on = sums.some((x) => x);
      const name = [h('span.dm-name', n), note ? h('span.dm-note', note) : null];
      const tr = h('tr.dm-row.dm-gear-row' + (on ? '' : '.off'),
        h('td', own.length ? h('label', h('input.dm-chk', { type: 'checkbox', checked: on, title: 'Bật / tắt dòng này', onchange: () => { flipGroup(own, !on, autoOf); P.changed('stats'); } }), name) : h('span.dm-fixed', name)),
        sums.map((v) => cell(v ? '+' + pct(v) : '—', !!v && (critOn || bkt !== 'gear_crit_mult_list'))));
      P.tip(tr, tip(n + ' [x]', '', `Rổ gear [x]: cộng trong rổ rồi nhân${note ? ' (' + note + ')' : ''}`, items, 'x'));
      return withGo(tr, P.goto.of(items));
    }).filter(Boolean);

    // [+] Additive: gom theo tên stat, cộng chung 1 rổ
    const addRows = addGroups(src, res).map(({ name: n, items, op }) => {
      const own = items.filter((x) => !x.manual && !x.unmet), miss = items.filter((x) => x.unmet);
      const sums = cols.map((c) => items.filter((x) => onIn(c, x)).reduce((t, x) => t + x.value, 0));
      const on = sums.some((x) => x);
      const note = [partNote(items, sums), miss.length ? `thiếu +${pct(miss.reduce((t, x) => t + x.value, 0))} vì chưa đủ stat` : ''].filter(Boolean).join(' · ');
      const name = [h('span.dm-name', n), note ? h('span.dm-note', note) : null];
      const tr = h('tr.dm-row.dm-add-row' + (op ? '.dm-sub' : '') + (on ? '' : '.off'),
        h('td', own.length ? h('label', h('input.dm-chk', { type: 'checkbox', checked: on, disabled: items.every((x) => x.locked), title: 'Bật / tắt dòng này', onchange: () => { flipGroup(own, !on, autoOf); P.changed('stats'); } }), name) : h('span.dm-fixed', name)),
        sums.map((v) => cell(v ? '+' + pct(v) : '—', !!v)));
      P.tip(tr, tip(n, '', 'Cộng vào rổ Additive (cộng chung với mọi dòng [+] khác)', items, '+'));
      return withGo(tr, P.goto.of(items));
    });

    // × Multiplicative: từng nguồn nhân riêng; checkbox bật / tắt nguồn (lưu ở v.calc.on / off như Calculations)
    const ind = groupSrc(src.filter((x) => IND_B.includes(x.bucket) || x.bucket === 'crit_ind_list')).sort((a2, b2) => indRank(a2) - indRank(b2));
    const anyOn = (x) => cols.some((c) => onIn(c, x.members[0]));
    // giữ nguyên thứ tự khi bật / tắt (không dồn dòng tắt xuống cuối) để bấm lại được đúng chỗ
    const flip = (x) => () => { flipGroup(x.members, !anyOn(x), autoOf); P.changed('stats'); };
    // mặc định của game (FORMULA §4.1, §4.2): Vulnerable cho mọi phần (cả Overtime / Imbuement), Crit chỉ cho đòn Crit
    const baseRow = (name, note, desc, f, dim, onflip, tipTick = 'Tính cho đòn Crit / không Crit') => {
      const txt = [h('span.dm-name', name), note ? h('span.dm-note', note) : null];
      const tr = h('tr.dm-row.dm-base.dm-in' + (dim ? '.off' : ''), h('td', onflip ? h('label', h('input.dm-chk', { type: 'checkbox', checked: !dim, title: tipTick, onchange: onflip }), txt) : h('span.dm-fixed', txt)),
        cols.map((c, i) => { const k = f(c.p, c); return cell(k > 1 ? 'x' + pct(k - 1) : '—', k > 1 && !dim); }));
      P.tip(tr, tip(name, '', desc, [], 'x'));
      return tr;
    };
    const vulnOn = vulnTick();
    const baseRows = [
      baseRow('Vulnerable', vulnOn ? '' : 'đã tắt tay', VULN_TXT + '. Bỏ tick = quái không Vulnerable; áp cho cả Calculations', (p) => p.vuln || 1, !vulnOn,
        flipVuln, 'Quái có / không Vulnerable'),
      baseRow('Critical Strike', critOn ? 'chỉ đòn Crit' : isDot ? 'build DoT: không tính Crit' : 'đã tắt tay', CRIT_TXT + '. Tick / bỏ tick để tự chọn; áp cho cả Calculations', (p, c) => (c.crit ? P.calc.CRIT_FACTOR : 1), !critOn,
        flipCrit),
    ];
    // header nhỏ của nhóm: tên nhóm + tích các hệ số của nhóm ở từng cột
    const subHead = (name, f) => h('tr.dm-sh', h('td', name), cols.map((c) => { const k = f(c); return h('td.dm-c', k > 1.00001 ? xv(k) : ''); }));
    const resolveN = (x) => (res.env && anyOn(x) && perStack('Resolve').test(P.plain(x.text || '')) ? h('span.dm-note', `${P.calc.stackInfo(res.env, 'Resolve').max} stack Resolve`) : null);
    const indRow = (x) => {
      const crit = x.bucket === 'crit_ind_list'; // [x] Critical Strike Damage: chỉ đòn Crit
      const tr = h('tr.dm-row.dm-src.dm-in' + (anyOn(x) ? '' : '.off'),
        h('td', x.unmet ? h('span.dm-fixed', h('span.dm-name', once(x.nameN)), h('span.dm-note', x.unmet === true ? 'chưa đủ stat' : x.unmet))
          : h('label', h('input.dm-chk', { type: 'checkbox', checked: anyOn(x), title: 'Bật / tắt nguồn này', onchange: flip(x) }),
            h('span.dm-name', once(x.nameN)), !anyOn(x) ? h('span.dm-note', whyOff(x.members)) : !x.auto && x.cond && !crit ? h('span.dm-note', 'chỉ ' + condText(x.cond).replace(/^chỉ /, '')) : crit ? h('span.dm-note', 'chỉ đòn Crit') : null, resolveN(x))),
        cols.map((c) => { const on = onIn(c, x.members[0]); return cell(on ? 'x' + pct(x.value) : '—', on && (critOn || !crit)); }));
      P.tip(tr, tip(x.nameN, '×' + num(1 + x.value, 2), `<span class="d4-color-lightgray">${esc(P.calc.BUCKETS[x.bucket].label)}: nhân riêng${x.n > 1 ? ` (${x.n} nguồn nhân dồn)` : ''}</span>${tipSrc(x.nameN, x.text)}` +
        (cols.some((c) => !onIn(c, x.members[0])) && anyOn(x) ? '<br><span class="d4-color-lightgray">Không áp cho cột để trống (—)</span>' : ''), x.members, 'x'));
      return withGo(tr, P.goto.of(x.members));
    };
    const indRows = [...new Set(ind.map(indGroup))].map((g) => {
      const list = ind.filter((x) => indGroup(x) === g);
      return [subHead(g, (c) => list.reduce((m, x) => m * (onIn(c, x.members[0]) && (critOn || x.bucket !== 'crit_ind_list') ? 1 + x.value : 1), 1)), list.map(indRow)];
    });
    // Ferocity / Resolve (FORMULA §6.5c): chỉ hiện khi build có dòng sát thương nhân theo số stack; gốc ở trên, nguồn thêm stack thụt vào, tick được
    const stackRows = stackKinds(res, src).map(({ k, main, deps, cut, info }) => {
      // đã bỏ tick dòng gốc: vẫn hiện để tick lại
      const used = cols.map((c) => deps.some((x) => onIn(c, x) || (cut && !x.foreign)));
      if (!used.some((x) => x)) return null;
      const names = [...new Set(deps.filter((x) => cut || cols.some((c) => onIn(c, x))).map((x) => x.label))].join(', ');
      const top = h('tr.dm-row.dm-stk' + (cut ? '.off' : ''), h('td', h('label', h('input.dm-chk', { type: 'checkbox', checked: !cut, title: 'Bật / tắt ' + k, onchange: () => flipStack(k, cut) }), h('span.dm-name', `${k} (${info.base} stack)`), cut ? h('span.dm-note', 'đã tắt tay') : info.more.length ? h('span.dm-note', `tổng ${info.max} stack`) : null)), used.map((u) => cell(u && !cut ? String(info.base) : '—', u && !cut)));
      P.tip(top, tip(k, `${info.max} stack`, 'Số stack tối đa của build. Dòng nhân theo số stack này: ' + esc(names), [], ''));
      return [withGo(top, P.goto.of([main])), info.more.map((x) => {
        const s = src.find((y) => y.key === x.key);
        const tr = h('tr.dm-row.dm-stk.dm-sub' + (x.on && !cut ? '' : '.off'), h('td', h('label', h('input.dm-chk', { type: 'checkbox', checked: x.on, disabled: cut, title: 'Bật / tắt nguồn này', onchange: () => flipStackSrc(x) }), h('span.dm-name', s.label))),
          used.map((u) => cell(u && x.on && !cut ? '+' + x.n : '—', u && x.on && !cut)));
        P.tip(tr, tip(x.name, `+${x.n} stack ${k}`, tipSrc(x.name || x.label, x.text), [], ''));
        return withGo(tr, P.goto.of([s]));
      })];
    }).filter(Boolean);
    // Potency (FORMULA-rogue R2): chỉ nhân vào phần do Imbuement gây ra; temper [+] cộng chung 1 rổ, mỗi nguồn [x] nhân riêng
    const hasPot = cols.some((c) => c.imbue);
    const potRows = !hasPot ? [] : src.filter((x) => ['imbue_potency_add', 'imbue_potency_list'].includes(x.bucket)).map((x) => {
      const forCol = (c) => !!c.imbue && (!x.target || x.target.startsWith(c.imbue)), on = x.on, plus = x.bucket === 'imbue_potency_add';
      if (!cols.some(forCol)) return null;
      const g = { ...x, nameN: x.label };
      const tr = h('tr.dm-row.dm-src.dm-potrow' + (on ? '' : '.off'),
        h('td', x.unmet ? h('span.dm-fixed', h('span.dm-name', x.label), h('span.dm-note', x.unmet === true ? 'chưa đủ stat' : x.unmet))
          : h('label', h('input.dm-chk', { type: 'checkbox', checked: on, title: 'Bật / tắt nguồn này', onchange: () => { flipGroup([x], !on, autoOf); P.changed('stats'); } }),
            h('span.dm-name', x.label), x.target ? h('span.dm-note', 'chỉ ' + x.target) : null)),
        cols.map((c) => cell(on && forCol(c) ? (plus ? '+' : 'x') + pct(x.value) : '—', on && forCol(c))));
      P.tip(tr, tip(x.label, plus ? '+' + pct(x.value) : '×' + num(1 + x.value, 2), `<span class="d4-color-lightgray">Potency của Imbuement: ${plus ? 'temper cộng chung' : 'nhân riêng'}, chỉ vào phần sát thương do Imbuement gây ra</span>${tipSrc(x.label, x.text)}`, [g], plus ? '+' : 'x'));
      return withGo(tr, P.goto.of([x]));
    }).filter(Boolean);
    const potOf = (c) => c.pot || 1;
    const indBase = (p) => p.ind * (p.vuln || 1);
    const critK = (o) => (o.non_crit_damage ? o.crit_damage / o.non_crit_damage : P.calc.CRIT_FACTOR);
    // phần Crit của từng cột: rổ gear Crit vào Multiplier, ×1.5 và các dòng [x] Critical Strike Damage vào Multiplicative
    const critAll = (c) => (c.crit ? critK(c.p.out || out) : 1);
    const critGear = (c) => (c.crit ? 1 + src.filter((x) => x.bucket === 'gear_crit_mult_list' && onIn(c, x)).reduce((t, x) => t + x.value, 0) : 1);
    const addOf = (c) => (critOn && c.crit && c.p.crit ? c.p.crit.add : c.p.add);
    const gearOf = (c) => c.p.gear * (critOn ? critGear(c) : 1), indOf = (c) => indBase(c.p) * (critOn ? critAll(c) / critGear(c) / (addOf(c) / c.p.add) : 1);
    const totOf = (c, crit) => c.p.gear * c.p.add * indBase(c.p) * potOf(c) * (crit ? critAll(c) : 1);
    // đòn thêm: aspect / unique / set tạo ra đòn riêng (không phải hệ số nhân) → ghi % vũ khí ở đúng cột của đòn đó
    // cách ra số % vũ khí của đòn: "393.8% mỗi Meteorite × 120% × 6 Meteorite (Air Burst) = 2,835.4% vũ khí, trong 4s"
    // số lần lấy từ nhánh skill đã học có ghi đúng "N <tên đòn>" ("rains down 6 Meteorites") → ghi kèm tên nhánh
    const countFrom = (n, name) => {
      const v2 = P.variant(), s = P.data().skills[bk.clone ? bk.clone.of : bk.id], re = new RegExp(`\\b${n} ${name.replace(/[^\w ]/g, '\\$&')}s?\\b`, 'i');
      const m = ((P.data().skillTree || {}).nodes || []).map((x, i) => (x.kind === 'mod' && x.power === s.id && v2.skills.tree[i] > 0 ? (s.mods || []).find((y) => y.key === x.mod) : null)).find((y) => y && re.test(P.plain(y.desc)));
      return m ? ` (${m.name})` : '';
    };
    const howMade = (q) => {
      if (q.how) return `${q.how} = ${num(q.raw, 1)}${q.flat ? '% Thorns' : '% vũ khí'}`;
      const from = bk.dots.find((y) => y !== q && y.raw && q.label.startsWith(y.label + ' · ')), n = q.count > 1 && q.each ? q.count : 1, one = q.each || q.raw;
      const eachOf = from && (from.each || from.raw), parts = eachOf ? [`${num(eachOf, 1)}% mỗi ${from.label}`, num(one / eachOf * 100, 1).replace(/\.0$/, '') + '%'] : [num(one, 1) + '%'];
      if (n > 1) parts.push(from ? `${n} ${from.label}${countFrom(n, from.label)}` : `${n} lần`);
      return (parts.length > 1 ? parts.join(' × ') + ' = ' : '') + num(q.raw, 1) + (q.flat ? '% Thorns' : '% vũ khí') + (q.sec ? `, trong ${num(q.sec, 1).replace(/\.0$/, '')}s` : '');
    };
    const extraRows = (bk ? P.calc.partSources(P.variant(), bk.id) : []).map((x) => {
      const val = cols.map((c) => x.add.filter((a) => (a.label === '' ? c.label === 'Hit' : bk.dots.some((q) => q.label === a.label && q.pools === c.p && !(c.label === 'Hit')))).reduce((t, a) => t + a.pct, 0));
      const der = x.add.filter((a) => a.label[0] === '>').reduce((t, a) => t + a.pct, 0);
      if (!der && !val.some((y) => Math.abs(y) > 1e-6)) return null;
      const nw = x.add.find((a) => a.isNew && a.label), made = nw && bk.dots.find((q) => q.label === nw.label);
      const tr = h('tr.dm-row.dm-extra', h('td', h('span.dm-fixed', h('span.dm-name', x.name), h('span.dm-note', der ? `thêm ${num(der, 1)}% sát thương trực tiếp thành sát thương theo thời gian` : made ? 'tạo ra đòn này: ' + howMade(made) : 'đổi % của đòn này'))),
        val.map((y) => cell(y ? (made ? '' : y > 0 ? '+' : '−') + num(Math.abs(y), 1) + '%' : '—', !!y)));
      P.tip(tr, tip(x.name, '', `<span class="d4-color-lightgray">Phần % vũ khí của đòn có được nhờ món này; đã tính vào sát thương cuối</span>${tipSrc(x.name, x.text)}`, [], ''));
      return withGo(tr, P.goto.byName(x.name));
    }).filter(Boolean);
    const empty = () => h('tr.dm-row.zero', h('td', '—'), cols.map(() => h('td.dm-c.no', '')));

    const table = h('table.dm-table',
      h('thead', h('tr.dm-colh', h('th', 'Nguồn'), cols.map((c) => h('th.dm-c', h('div', c.label), c.sub ? h('div.dm-csub', c.sub) : null)))),
      h('tbody',
        extraRows.length ? [head('[+]', 'dm-ext', 'Đòn thêm', 'aspect / unique / set tạo ra hoặc tăng đòn riêng, tính theo % vũ khí' + (bk.dots.some((q) => q.flat) ? ' hoặc % Thorns' : '')), extraRows] : null,
        head('[+]', 'dm-add', 'Additive', 'mọi dòng [+] cộng chung: × (1 + Σ)', (c) => xv(addOf(c))),
        addRows.length ? addRows : [empty()],
        head('[x]', 'dm-gear', 'Multiplier', 'cộng trong từng rổ gear, nhân giữa các rổ', (c) => xv(gearOf(c))),
        gearRows.length ? gearRows : [empty()],
        stackRows.length ? [head('[#]', 'dm-stack', 'Stack', 'số stack tối đa của build, dùng cho các dòng nhân theo stack bên dưới'), stackRows] : null,
        head('[*]', 'dm-ind', 'Multiplicative', 'mỗi nguồn [x] nhân riêng (1 + x)', (c) => xv(indOf(c))),
        subHead(BASE_GRP, (c) => (c.p.vuln || 1) * (c.crit && critOn ? P.calc.CRIT_FACTOR : 1)), baseRows, indRows,
        hasPot ? [head('[x]', 'dm-pot', 'Potency', 'chỉ nhân vào sát thương do Imbuement gây ra', (c) => (c.imbue ? xv(potOf(c)) : '—')), potRows.length ? potRows : [empty()]] : null,
        h('tr.dm-total', h('td', 'Tổng hệ số = Additive × Multiplier × Multiplicative' + (hasPot ? ' × Potency' : ''), critOn ? h('span.dm-note', 'đòn Crit') : null), cols.map((c) => h('td.dm-c', xv(totOf(c, critOn))))),
        h('tr.dm-total.dm-crit', h('td', critOn ? 'Không Crit ' : 'Khi Crit ', h('span.dm-note', critOn ? 'bỏ × 1.5 và các dòng Critical Strike Damage' : '× 1.5 × các dòng Critical Strike Damage')), cols.map((c) => h('td.dm-c', !c.crit ? '—' : xv(totOf(c, !critOn)))))));
    table.querySelectorAll('tr').forEach((tr) => { if (!tr.querySelector('.dm-go')) tr.append(h(tr.matches('.dm-colh') ? 'th.dm-go' : 'td.dm-go')); });
    // nút thu gọn cuối mỗi header lớn: ẩn các dòng của nhóm, hệ số của nhóm vẫn nằm trên header
    table.querySelectorAll('.dm-gh').forEach((tr) => {
      const name = tr.querySelector('.dm-title').textContent, btn = h('button.dm-fold', { type: 'button', onclick: () => { dmShut[dmShut.has(name) ? 'delete' : 'add'](name); slide(); } }, h('span', '▾'));
      const show = () => {
        const shut = dmShut.has(name);
        tr.classList.toggle('shut', shut);
        btn.title = (shut ? 'Mở ' : 'Thu gọn ') + name;
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-expanded', String(!shut));
        rowsOf().forEach((x) => { x.hidden = shut; });
      };
      const rowsOf = () => { const l = []; for (let x = tr.nextElementSibling; x && !x.matches('.dm-gh, .dm-total'); x = x.nextElementSibling) l.push(x); return l; };
      // trượt: dòng của nhóm mờ dần, phần bên dưới chạy lên / xuống, khung bảng co / giãn theo
      const slide = () => {
        const wrap = table.parentElement, shut = dmShut.has(name), rows = rowsOf(), rest = [];
        wrap.getAnimations({ subtree: true }).forEach((a) => a.finish()); // bấm liên tiếp: kết thúc ngay lần trước
        for (let x = tr.nextElementSibling; x; x = x.nextElementSibling) if (!rows.includes(x)) rest.push(x);
        const before = wrap.offsetHeight;
        show();
        const after = wrap.offsetHeight, dy = before - after;
        if (!dy || !wrap.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const opt = { duration: 220, easing: 'ease-out' };
        if (shut) rows.forEach((x) => { x.hidden = false; }); // còn vẽ trong lúc trượt, xong mới ẩn
        wrap.style.overflowY = 'hidden';
        rows.forEach((x) => x.animate([{ opacity: shut ? 1 : 0 }, { opacity: shut ? 0 : 1 }], opt));
        rest.forEach((x) => x.animate(shut ? [{ transform: 'none' }, { transform: `translateY(${-dy}px)` }] : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], opt));
        wrap.animate([{ height: before + 'px' }, { height: after + 'px' }], opt).onfinish = () => { wrap.style.overflowY = ''; show(); };
      };
      tr.lastElementChild.append(btn);
      show();
    });
    // chọn skill để xem (mọi skill gây damage trên bar) — cùng lựa chọn với Calculations → Skills
    const d = P.data(), v = P.variant();
    const ids = barSkills(v);
    const tabs = ids.length > 1 ? h('div.dm-skills', ids.map((id) => h('button.dm-skill' + (bk && bk.id === id ? '.on' : ''), {
      onclick: () => { ctxOf().skill = id; P.changed('stats'); },
    }, skIc(d.skills[id]), h('span', d.skills[id].name)))) : null;
    return h('div.dm-sec', tabs, h('div.dm-tablewrap', table));
  }

  // ======================================================================
  // Damage Reduction Modifiers (dưới Damage Modifiers): tổng giảm sát thương nhận vào, tách Armor → từng nguồn Damage Reduction → kháng từng hệ
  //   chung mọi hệ = 1 − (1 − Armor) × Π (1 − nguồn) (FORMULA §5, cùng số All Damage Reduction ở Stats); từng hệ nhân thêm (1 − kháng) như maxroll
  // ======================================================================
  function drSection(res) {
    const { out, inp, src } = res, v = P.variant(), def = P.calc.defenseOf(P.data()), tm = out.torment, M = P.calc.CORE_MINOR, core = inp.core || {};
    const row = (cls, name, cells, opt = {}) => {
      const tr = h('tr.' + cls, name, cells.map((x) => h('td.dm-c' + (x && !opt.off ? '' : '.no'), x || '')), h('td.dm-go', opt.go ? P.goto.button(opt.go) : null));
      if (opt.tip) P.tip(tr, opt.tip);
      return tr;
    };
    const head = (badge, cls, title, desc, cells) => row('dm-gh.dm-foot.' + cls, h('td', h('span.dm-badge', badge), h('span.dm-title', title), h('span.dm-desc', desc)), cells);
    const fixed = (name, note) => h('td', h('span.dm-fixed', h('span.dm-name', name), note ? h('span.dm-note', note) : null));
    const ticked = (name, note, on, flip, disabled) => h('td', h('label', h('input.dm-chk', { type: 'checkbox', checked: on, disabled: !!disabled, title: 'Bật / tắt nguồn này', onchange: flip }), h('span.dm-name', name), note ? h('span.dm-note', note) : null));
    const why = (x) => (x.on ? '' : x.unmet ? (x.unmet === true ? 'chưa đủ stat' : x.unmet) : x.auto ? 'đã tắt tay' : 'cần ' + (x.miss && x.miss.length ? x.miss.map(condText).join(' · ') : condText(x.cond) || 'tick tay'));
    // nguồn của 1 rổ: dòng Paragon gom chung, còn lại mỗi nguồn 1 dòng
    const rows = (bucket, cells, desc, pre) => groupSrc(src.filter((x) => x.bucket === bucket && (x.on || !x.foreign)).map((x) => (bucket === 'armor_pct' && x.src === 'Paragon' ? { ...x, label: 'Paragon' } : x))).map((x) => {
      const name = once(x.nameN), on = x.members.some((m) => m.on);
      return row('dm-row.dm-src' + (on ? '' : '.off'), x.manual || x.unmet ? fixed(name, why(x)) : ticked(name, why(x), on, () => { flipGroup(x.members, !on); P.changed('stats'); }, x.members.every((m) => m.locked)), cells(x), {
        off: !on, go: P.goto.of(x.members), tip: dmTip(name, pre + pct(x.value), `${tipGray(desc)}${x.n > 1 ? '' : tipSrc(x.label, x.text)}`, x.n > 1 ? src.filter((y) => x.members.some((m) => m.key === y.key)) : [], pre) });
    });

    const drSrc = 1 - src.filter((x) => x.bucket === 'dr_sources_list' && x.on).reduce((m, x) => m * (1 - x.value), 1);
    const TXT = 'Mỗi lớp giảm trên phần sát thương còn lại, không cộng thẳng. Vd hai lớp 50% thì còn 25%, tức giảm 75%';
    // Stack Resolve: gốc + nguồn thêm stack
    const stack = stackKinds(res, src, ['Resolve']).map(({ k, main, cut, info }) => {
      const use = src.filter((x) => x.on && !x.foreign && x.key !== 'resolve' && !x.stk && perStack(k).test(P.plain(x.text || ''))).map((x) => x.label);
      return [head('[#]', 'dm-stack', 'Stack Resolve', 'lớp giáp có số lần dùng: dính 1 đòn trực tiếp mất 1 stack', [cut ? '—' : String(info.max), '', '']),
        row('dm-row.dm-stk' + (cut ? '.off' : ''), ticked(`${k} (${info.base} stack)`, cut ? 'đã tắt tay' : 'có từ 1 stack là được Armor, không nhân theo stack', !cut, () => flipStack(k, cut)), [cut ? '—' : String(info.base), '', ''], { off: cut, go: P.goto.of([main]),
          tip: dmTip(k, `${info.max} stack`, 'Số stack tối đa của build, trang luôn tính đủ.' + (use.length ? ' Dòng nhân theo số stack này: ' + esc([...new Set(use)].join(', ')) : ''), [], '') }),
        info.more.map((x) => { const m = src.find((y) => y.key === x.key), on = x.on && !cut; return row('dm-row.dm-stk.dm-sub' + (on ? '' : '.off'), ticked(m.label, '', x.on, () => flipStackSrc(x), cut), [on ? '+' + x.n : '—', '', ''], { off: !on, go: P.goto.of([m]), tip: dmTip(x.name, `+${x.n} stack ${k}`, tipSrc(x.name || x.label, x.text), [], '') }); })];
    });
    // kháng từng hệ: cùng cách tính với card Stats
    const S = gather(res), none = { flat: [], inc: [] };
    const resist = ELEM.map((e) => {
      const o = S[e + ' Resistance'] || none, val = (sumV(o.flat) + M.resPerInt * (core.Intelligence || 0)) * (1 + sumV(o.inc)), dr = P.calc.resDR(val - P.calc.tormentPenalty(val, tm.res), def), all = 1 - (1 - out.total_dr) * (1 - dr);
      return row('dm-row.dm-res', fixed(e), [num(val), pct(dr), pct(all)], { tip: dmTip(`Nhận sát thương ${e}`, pct(all), `Giảm chung ${pct(out.total_dr)}, phần còn lại giảm tiếp ${pct(dr)} nhờ ${num(val)} ${e} Resistance. Bị đánh 1,000,000 sát thương ${e} thì nhận ${num(1e6 * (1 - all))}`, [], '') });
    });
    return h('div.dm-sec', h('div.dm-tablewrap', h('table.dm-table.dr-table',
      h('thead', h('tr.dm-colh', h('th', 'Nguồn'), ['Giá trị', 'Giảm', 'Tổng'].map((x) => h('th.dm-c', h('div', x))), h('th.dm-go'))),
      h('tbody',
        row('dm-total.dr-all', h('td', 'Tổng Damage Reduction', h('span.dm-note', 'giảm cho mọi loại sát thương, chưa gồm kháng từng hệ')), ['', '', pct(out.total_dr)], { tip: dmTip('Tổng Damage Reduction', pct(out.total_dr), `1 − (1 − ${pct(out.dr_armor)} Armor) × (1 − ${pct(drSrc)} các nguồn). ${TXT}. Cùng số với All Damage Reduction ở card Stats. Chưa gồm Block và Dodge`, [], '') }),
        row('dm-total.dm-crit', h('td', 'Effective Health', h('span.dm-note', 'tổng sát thương phải nhận mới chết')), ['', '', num(out.effective_hp)], { tip: dmTip('Effective Health', num(out.effective_hp), `Maximum Life ${num(inp.max_life)} / (1 − ${pct(out.total_dr)})`, [], '') }),
        stack,
        head('[+]', 'dm-add', 'Armor', '(Armor + Strength) × (1 + Σ % Total Armor)', [num(inp.total_armor), pct(out.dr_armor), '']),
        row('dm-row.dm-src', fixed('Armor từ đồ và Strength'), [num(inp.armor_flat + inp.armor_str), '', ''], { tip: dmTip('Armor từ đồ và Strength', num(inp.armor_flat + inp.armor_str), `Strength ${num(core.Strength || 0)} × ${M.armorPerStr} = ${num(inp.armor_str)} Armor`, src.filter((x) => x.bucket === 'total_armor'), '+', num) }),
        rows('armor_pct', (x) => [x.members.some((m) => m.on) ? '+' + pct(x.value) : '—', '', ''], 'Cộng vào % Total Armor', '+'),
        head('[*]', 'dm-ind', 'Damage Reduction', 'mỗi nguồn nhân riêng: 1 − Π (1 − x)', ['', pct(drSrc), '']),
        ((l) => (l.length ? l : [row('dm-row.zero', fixed('—'), ['', '', ''])]))(rows('dr_sources_list', (x) => ['', x.members.some((m) => m.on) ? pct(x.value) : '—', ''], 'Nhân riêng với Armor và các nguồn khác', '')),
        head('[x]', 'dm-gear', 'Kháng từng hệ', 'nhân thêm vào tổng, chỉ cho sát thương hệ đó', ['', '', '']),
        resist))));
  }

  const xv2 = (x) => '×' + num(x, 2);

  // ======================================================================
  // Section Calculations (ngay trên Damage Modifiers): cây tính damage của từng skill trên bar
  // ======================================================================
  const open = new Set(['dmg']); // dòng cây đang mở (giữ khi vẽ lại)
  function renderCalc(el) {
    const changed = () => P.changed('stats'); // vẽ lại cả section này (AFFECTS trong app.js)

    // ---- cây damage (như label_SkillLine của maxroll) ----
    function line(id, label, value, kids, opts = {}) {
      const has = kids && kids.length;
      const isOpen = has && open.has(id);
      const el2 = h('div.sk-line' + (opts.mul ? '.sk-mul' : '') + (has ? '.expandable' : '') + (isOpen ? '.expanded' : ''), { dataset: { id } },
        h('div.sk-head',
          has ? h('div.sk-toggle', { onclick: () => { if (open.has(id)) open.delete(id); else open.add(id); draw(); } }) : null,
          opts.check || null,
          h('div.sk-sv' + (opts.dim ? '.dim' : ''), {},
            h('div.sk-label', { html: label }), h('div.sk-value' + (opts.cls ? '.' + opts.cls : ''), { html: value })),
          opts.cond ? h('span.sk-cond' + (opts.condOn ? '' : '.off'), opts.cond) : null,
          opts.go ? P.goto.button(opts.go) : null), // nút ↗ cuối dòng (js/goto.js)
        isOpen ? h('div.sk-children', kids) : null);
      if (opts.tip) P.tip(el2.firstElementChild, opts.tip);
      return el2;
    }
    // ô tick xét cả skill (Hit + mọi đòn phụ) như Damage Modifiers: nguồn chỉ áp cho đòn phụ vẫn tick, chỉ ghi "—" ở phần không áp
    let onAny = new Set(), autoAny = new Set();
    const used = (xs) => xs.some((x) => x.on || onAny.has(x.key)), autoIn = (x) => x.auto || autoAny.has(x.key);
    const flipAll = (xs) => { flipGroup(xs, !used(xs), autoIn); changed(); };
    // bucket: 1 rổ, hoặc nhiều rổ nhân riêng (IND_B) → xếp như bảng Multiplicative của Damage Modifiers
    function srcLines(res, bucket, filter, critOn = true) {
      const many = Array.isArray(bucket), unit = (P.calc.BUCKETS[many ? bucket[0] : bucket] || {}).unit;
      const list = groupSrc(res.src.filter((s) => (many ? bucket.includes(s.bucket) : s.bucket === bucket) && !s.foreign && (!filter || filter(s))));
      let grp = null; // rổ Multiplicative: header nhỏ mỗi nhóm (§7.1)
      return [].concat(...(many && bucket.includes(IND_B[0]) ? list.sort((a, b) => indRank(a) - indRank(b)) : list).map((s) => {
        const flip = () => flipAll(s.members);
        const b = P.calc.BUCKETS[s.bucket] || {}, mult = [...IND_B, 'crit_ind_list'].includes(s.bucket), isPct = b.unit === '%', pre = mult || /^gear_/.test(s.bucket) ? 'x' : s.key === 'rank:tree' ? '' : '+';
        const fmt = isPct ? pct : (x) => num(x, x % 1 ? 1 : 0);
        const g = many && bucket.includes(IND_B[0]) ? indGroup(s) : null, hd = g && g !== grp ? [grpHead(grp = g, list.filter((y) => y.on && indGroup(y) === g && (critOn || y.bucket !== 'crit_ind_list')).reduce((m, y) => m * (1 + y.value), 1))] : [];
        return hd.concat(line('s:' + s.key, (/^(?:op|stk):/.test(s.key) ? '<span class="sk-indent"></span>' : '') + (g ? '' : `<span class="${srcCls(s.src)}">${esc(s.src)}</span> `) + esc(g ? once(s.nameN) : s.nameN), unit === '%' ? (g ? (s.on ? 'x' + pct(s.value) : '—') : '+' + pct(s.value)) : bucket === 'skill_rank' ? (s.key === 'rank:tree' ? '' : '+') + s.value : num(s.value, 1), null, {
          dim: !s.on || (!critOn && s.bucket === 'crit_ind_list'), cond: typeof s.unmet === 'string' ? s.unmet : s.cond ? condText(s.cond) : '', condOn: s.auto, go: s.key === 'rank:tree' ? P.goto.skill(res.sk.id) : P.goto.of(s.members),
          tip: dmTip(s.nameN, mult ? '×' + num(1 + s.value, 2) : pre + fmt(s.value), tipGray(esc(b.label || '') + (mult ? `: nhân riêng${s.n > 1 ? ` (${s.n} nguồn nhân dồn)` : ''}` : pre === 'x' ? ': cộng trong rổ rồi nhân' : '')) + (s.text ? tipSrc(s.nameN, s.text) : '')
            + (typeof s.unmet === 'string' ? '<br>' + tipGray(esc(s.unmet)) : ''), s.members, pre, fmt),
          check: s.manual || s.unmet ? null : h('input.sk-check', { type: 'checkbox', checked: used(s.members), disabled: !!s.locked, title: 'Bật / tắt nguồn này', onchange: flip }),
        }));
      }));
    }
    const grpHead = (name, k) => h('div.sk-grp', h('span', name), k > 1.00001 ? h('span.sk-gx', '×' + num(k, 2)) : null);
    const chk = (on, onchange, title = 'Bật / tắt dòng này', disabled = false) => h('input.sk-check', { type: 'checkbox', checked: on, disabled, title, onchange });
    const indent = '<span class="sk-indent"></span>';
    // Additive: cùng dòng với Damage Modifiers, mở ra thấy từng món
    const addLines = (pre, src, res) => addGroups(src, res).map(({ name, items, op }) => {
      const own = items.filter((x) => !x.manual && !x.unmet), v = items.filter((x) => x.on).reduce((t, x) => t + x.value, 0), on = !!v;
      const solo = items.length === 1 && items[0].label === name;
      return line(pre + 'add:' + name, (op ? indent : '') + esc(name), on ? '+' + pct(v) : '—', solo ? null : srcLines({ src: items }, ADD_B), {
        dim: !on, go: P.goto.of(items), tip: dmTip(name, '', 'Cộng vào rổ Additive (cộng chung với mọi dòng [+] khác)', items, '+'),
        check: own.length ? chk(used(own), () => flipAll(own), undefined, items.every((x) => x.locked)) : null });
    });
    const stackLines = (pre, src, res) => [].concat(...stackKinds(res, src).filter((q) => q.deps.some((x) => x.on || (q.cut && !x.foreign))).map(({ k, main, deps, cut, info }) => [
      line(pre + 'stk:' + k, `${k} (${info.base} stack)` + (!cut && info.more.length ? ` <span class="d4-color-lightgray">tổng ${info.max} stack</span>` : ''), cut ? '—' : String(info.base), null, {
        dim: cut, go: P.goto.of([main]), check: chk(!cut, () => flipStack(k, cut), 'Bật / tắt ' + k),
        tip: dmTip(k, `${info.max} stack`, 'Số stack tối đa của build. Dòng nhân theo số stack này: ' + esc([...new Set(deps.filter((x) => cut || x.on).map((x) => x.label))].join(', ')), [], '') }),
      ...info.more.map((x) => { const m = src.find((y) => y.key === x.key), on = x.on && !cut; return line(pre + x.key, indent + esc(m.label), on ? '+' + x.n : '—', null, {
        dim: !on, go: P.goto.of([m]), check: chk(x.on, () => flipStackSrc(x), 'Bật / tắt nguồn này', cut), tip: dmTip(x.name, `+${x.n} stack ${k}`, tipSrc(x.name || x.label, x.text), [], '') }); }),
    ]));
    const multOf = (res, b) => res.src.filter((s) => s.bucket === b && s.on).reduce((m, s) => m * (1 + s.value), 1);
    const sumOf = (res, b, f) => res.src.filter((s) => s.bucket === b && s.on && (!f || f(s))).reduce((m, s) => m + s.value, 0);
    const xPct = (m) => `+${pct(m - 1, 2)}<span class="d4-color-lightgray">[x]</span>`;

    function imbueNote(b) {
      if (!b.imbue) return null;
      if (!b.imbue.applied) return b.imbue.imbueable ? null : h('div.dm-imbue', 'Skill không Imbueable → không có phần Imbuement');
      const d = P.data();
      return h('div.dm-imbue', { title: b.imbue.from },
        h('span.ch-lab', 'Imbued: '),
        b.imbue.list.map((x) => { const s = d.skills[x] || { name: x }; return h('span.ch-chip', skIc(s), s.name); }),
        h('span.ch-from', b.imbue.from));
    }
    // Cây damage của 1 skill — CÙNG số với section Damage Modifiers (P.calc.skillBreakdown): Hit + từng phần Overtime
    function skillTree(id) {
      const v = P.variant();
      const ctx = ctxOf();
      const b = P.calc.skillBreakdown(v, id), cl = b && b.clone;
      const res = P.calc.run(v, cl ? { skill: cl.of, as: id } : { skill: id }); // clone: nguồn của skill nó bắt chước + bonus theo tag của chính nó
      const { out, inp } = res;
      const own = cl && P.data().skills[id];
      const sk = cl ? { s: own, tags: cl.tags } : res.sk; // bản chuẩn: không kèm tag của Sentry
      if (!sk || !b) return h('div.calc-content', h('div.muted', 'Chưa có skill.'));
      const parts = [b.poolsHit, ...b.dots.map((x) => x.pools)].filter((p) => p && p.src);
      onAny = new Set([].concat(...parts.map((p) => p.src.filter((x) => x.on).map((x) => x.key))));
      autoAny = new Set([].concat(...parts.map((p) => p.src.filter((x) => x.auto).map((x) => x.key))));
      const set = (k, val) => { ctx[k] = val; changed(); };
      const rk = P.calc.rankFor(sk.s, v, P.data(), res.rankBonus);
      const rankTxt = `Rank ${b.rank} = ${rk.base} điểm skill tree` + rk.items.map((r) => ` + ${r.n} ${r.label}`).join('');
      // đầu mục: icon + tên + rank + tag; chọn damage type bằng nút màu theo hệ; Imbuement đang áp
      const dtBtn = (t, txt) => h('button.dt-btn' + (ctx.dtype === t ? '.on' : ''), { type: 'button', 'data-type': t === 'auto' ? res.dtype : t, title: t === 'auto' ? 'Physical, hoặc hệ của Imbuement khi skill đang Imbued' : t, onclick: () => set('dtype', t) }, h('i.dt-dot'), txt);
      // class có nhiều bộ vũ khí (Barbarian): bộ skill đang dùng, bấm để chọn; tự động = bộ cho nhiều sát thương nhất
      const an = (P.CLASS[P.build.cls] || {}).arsenalName, opts = an && res.env ? res.env.arsenalOpts || [] : null;
      const arsBtn = (k, txt) => h('button.dt-btn' + ((opts.includes(ctx.arsenal) ? ctx.arsenal : 'auto') === k ? '.on' : ''), { type: 'button', onclick: () => set('arsenal', k) }, txt);
      const arsenalRow = !opts ? null : h('div.ch-row.ch-arsenal', h('span.ch-lab', 'Vũ khí'), opts.length ? h('div.dt-list', arsBtn('auto', 'Tự động · ' + an[res.arsenal]), opts.map((k) => arsBtn(k, an[k]))) : h('span.ch-src', 'Chưa mang vũ khí skill này cần'));
      const params = h('div.calc-head',
        h('div.ch-top',
          skIc(sk.s, '.ch-ic'),
          h('div.ch-main',
            h('div.ch-name', sk.s.name, h('span.ch-rank', { title: rankTxt }, 'Rank ' + b.rank)),
            h('div.ch-tags', sk.tags.map((t) => h('span.ch-tag', t))))),
        h('div.ch-row', h('span.ch-lab', 'Rank'), h('span.ch-src', h('b', rk.base), ' skill tree', rk.items.map((r) => [' · ', h('b', '+' + r.n), ' ' + r.label]))),
        h('div.ch-row', h('span.ch-lab', 'Damage type'), h('div.dt-list', dtBtn('auto', 'Tự động · ' + res.dtype), P.calc.DAMAGE_TYPES.map((t) => dtBtn(t, t)))),
        arsenalRow,
        cl ? h('div.ch-row', h('span.ch-lab', 'Shadow Clone'), h('span.ch-src', (cl.from === 'bar' ? 'Trong lúc Shadow Clone tồn tại (không thường trực): bắt chước ' : `Thường trực từ ${cl.from}: bắt chước `), h('b', cl.name), ', đòn ', h('b', num(cl.pct, 1) + '%'), ' của nhân vật; ', cl.mimic ? 'Overtime của Imbuement bằng nhân vật' : 'không có Aspect of Imitated Imbuement nên không có Overtime của Imbuement')) : null,
        imbueNote(b));
      const srcOf = (p, buckets, f) => [].concat(...[].concat(buckets).map((bk) => srcLines({ src: p.src }, bk, f)));
      const sumOn = (p, bk) => p.src.filter((x) => x.on && x.bucket === bk).reduce((t, x) => t + x.value, 0);
      // các rổ (user chốt thứ tự): Additive → Multiplier → Multiplicative (gồm Vulnerable) → Enemy DR
      // crit: sát thương trực tiếp luôn tính Crit → rổ Crit nhân thẳng vào 3 rổ, như bảng Damage Modifiers
      const poolKids = (pre, p, direct) => { const crit = direct && p.crit.on; return [
        line(pre + 'add', 'Additive [+]', xv2(crit ? p.crit.add : p.add), addLines(pre, p.src.filter((x) => !x.foreign && (direct || x.cond !== 'crit')), res), { tip: dmTip('Additive [+]', '', 'Mọi dòng [+] cộng chung 1 rổ: × (1 + Σ)', [], '+') }),
        line(pre + 'gear', 'Multiplier [x]', xv2(crit ? p.crit.gear : p.gear), GEAR_B.filter(([bk]) => (direct || bk !== 'gear_crit_mult_list') && p.src.some((x) => x.bucket === bk && !x.foreign)).map(([bk, n, note]) => {
          const items = p.src.filter((x) => x.bucket === bk && !x.foreign), own = items.filter((x) => !x.manual && !x.unmet), v = sumOn(p, bk), on = !!v;
          return line(pre + bk, n + (note ? ` <span class="d4-color-lightgray">(${esc(note)})</span>` : ''), on ? '+' + pct(v) : '—', srcOf(p, bk), { dim: !on || (!crit && bk === 'gear_crit_mult_list'), go: P.goto.of(items), check: own.length ? chk(used(own), () => flipAll(own)) : null, tip: dmTip(n + ' [x]', '', `Rổ gear [x]: cộng trong rổ rồi nhân${note ? ' (' + note + ')' : ''}`, items, 'x') });
        }), { tip: dmTip('Multiplier [x]', '', 'Cộng trong từng rổ gear, nhân giữa các rổ', [], 'x') }),
        ...((l) => (l.length ? [line(pre + 'stk', 'Stack [#]', '', l, { tip: dmTip('Stack [#]', '', 'Số stack tối đa của build, dùng cho các dòng nhân theo stack bên dưới', [], '') })] : []))(stackLines(pre, p.src, res)),
        line(pre + 'ind', 'Multiplicative [*]', xv2((crit ? p.crit.ind : p.ind) * p.vuln), [grpHead(BASE_GRP, p.vuln * (crit ? P.calc.CRIT_FACTOR : 1)),
          line(pre + 'vuln', 'Vulnerable', p.vuln !== 1 ? 'x' + pct(p.vuln - 1) : '—', null, { dim: p.vuln === 1, check: chk(vulnTick(), flipVuln, 'Quái có / không Vulnerable'), tip: dmTip('Vulnerable', '', VULN_TXT, [], 'x') }),
          direct ? line(pre + 'crit', 'Critical Strike', 'x' + pct(P.calc.CRIT_FACTOR - 1), null, { dim: !crit, check: chk(crit, flipCrit, 'Tính cho đòn Crit / không Crit'), tip: dmTip('Critical Strike', '', CRIT_TXT, [], 'x') }) : null,
          ...srcLines({ src: p.src }, direct ? [...IND_B, 'crit_ind_list'] : IND_B, null, crit)].filter(Boolean), { mul: true, tip: dmTip('Multiplicative [*]', '', 'Mỗi nguồn nhân riêng với nhau', [], 'x') }),
        line(pre + 'mdr', 'Enemy Damage Reduction', xv2(p.dr) + ` <span class="d4-color-lightgray">(quái giảm ${pct(1 - p.dr, 0)})</span>`, null, { tip: dmTip('Enemy Damage Reduction', '', `Quái giảm ${pct(1 - p.dr, 0)} sát thương nhận vào`, [], 'x') }),
      ]; };
      const critNote = b.poolsHit.crit.on ? 'luôn Crit' : P.calc.dotBuild(v) ? 'không Crit · build DoT' : 'không Crit';
      const wpnGo = P.goto.slots(res.weapons.map((w) => w.slot)), skGo = P.goto.skill(id), modGo = (x) => P.goto.byName(sk.s.name + ' — ' + x.label);
      const wpnTip = () => dmTip('Weapon Damage', num(b.weapon), res.weapons.map((w) => `${esc(P.slotLabel(w.slot))}: ${esc(P.typeName(w.type))} [${num(w.min)} - ${num(w.max)}]`).join('<br>'), [], '')();
      const modText = (x) => { const m = (sk.s.mods || []).find((y) => y.name === x.label); return m ? P.calc.rankText(m.desc, m.rk, b.rank) : ''; };
      const modTip = (x, val) => dmTip(sk.s.name + ' — ' + x.label, val, tipText(modText(x)), [], '');
      // đòn phụ: món / skill tạo ra nó, không có thì là chính skill
      const made = P.calc.partSources(v, cl ? cl.of : id), dotGo = (x) => { const m = made.find((p) => p.add.some((a) => a.isNew && a.label === x.label)), t = P.goto.byName(m ? m.name : x.label); return t.length ? t : P.goto.skill(cl ? cl.of : id); };
      const dotTip = (x) => { const m = made.find((p) => p.add.some((a) => a.isNew && a.label === x.label)), s = m ? null : Object.values(P.data().skills).find((y) => y.name === x.label && !y.isPassive) || P.data().skills[cl ? cl.of : id];
        return dmTip(x.label, num(x.final), tipGray(esc(m ? 'Từ ' + m.name : 'Từ skill ' + s.name)) + (x.how ? `<div class="tip-l">${num(x.raw, 1)}% = ${esc(x.how)}</div>` : '') + (m ? tipSrc(m.name, m.text) : tipText(P.calc.rankText(s.desc, s.rk, Math.max(1, P.calc.rankFor(s, v, P.data(), res.rankBonus).total)))), [], ''); };
      const mainName = P.calc.STAT_NAME[P.calc.MAIN_STAT[P.build.cls] || 'dex'];
      // main stat → hệ số sát thương (FORMULA §3): 1 + tổng main stat × hệ số của class; tooltip ghi hệ số mọi class
      const mainTot = inp.main_stat, clsName = (c) => P.CLASS[c].name, mainRate = (c) => String(+(P.CLASS[c].mainStatRate * 100).toFixed(4)), mainPer = (c) => String(+(0.01 / P.CLASS[c].mainStatRate).toFixed(2));
      const mainUp = num((b.main - 1) * 100, 1); // ×6.54 = tăng 554%
      const mainTip = dmTip(mainName, '×' + num(b.main, 2), `${num(mainTot)} điểm, cứ ${mainPer(P.build.cls)} điểm tăng 1% Skill Damage (sát thương kỹ năng) → tăng tổng cộng ${mainUp}%.<br>Gốc 100% + ${mainUp}% = ×${num(b.main, 2)}, nhân riêng, không cộng chung với các dòng [+] của Additive.<br>` + tipGray('Bao nhiêu điểm thì tăng 1% Skill Damage, theo class:') + '<br>'
        + Object.keys(P.CLASS).sort().map((c) => { const t = `${clsName(c)} (${P.calc.STAT_NAME[P.CLASS[c].mainStat]}): ${mainPer(c)} điểm`; return c === P.build.cls ? `<span class="d4-color-green">${t}</span>` : t; }).join('<br>'), [], '');
      const hitKids = [
        line('type', 'Type', esc(res.dtype)),
        line('wd', 'Weapon Damage', `${num(b.weapon)} <span class="d4-color-lightgray">[${num(inp.weapon_min)} - ${num(inp.weapon_max)}]</span>`, null, { go: wpnGo, tip: wpnTip }),
        line('coef', 'Skill', `${cl ? `${num(cl.hitPct, 1)}% × ${num(cl.pct, 1)}% = ` : ''}${num(b.hitPct, 1)}% <span class="d4-color-lightgray">· Rank ${b.rank}${b.asK !== 1 ? ` · ${num(b.hitPctBase, 1)}% × tốc độ đánh ${num(b.asK, 2)}` : ''}</span>`, cl ? null : srcLines(res, 'skill_rank'), { go: skGo, tip: dmTip(sk.s.name, num(b.hitPct, 1) + '%', `Rank ${b.rank}` + tipText(P.calc.rankText(sk.s.desc, sk.s.rk, b.rank)), cl ? [] : res.src.filter((x) => x.bucket === 'skill_rank' && !x.foreign), '+', (x) => num(x)) }),
        line('main', mainName, xv2(b.main) + ` <span class="d4-color-lightgray">(cứ ${mainPer(P.build.cls)} điểm = +1% Skill Damage, ${num(mainTot)} điểm = +${mainUp}%)</span>`, [
          line('maint', 'Tổng ' + esc(mainName), num(mainTot) + ' điểm' + (inp.main_stat_pct ? ` <span class="d4-color-lightgray">(${num(inp.main_stat_flat)} điểm, tăng thêm ${pct(inp.main_stat_pct)})</span>` : ''), null, { tip: mainTip }),
          line('mainr', `Cứ ${mainPer(P.build.cls)} điểm`, `+1% Skill Damage <span class="d4-color-lightgray">(mức của ${esc(clsName(P.build.cls))}; 1 điểm = ${mainRate(P.build.cls)}%)</span>`, null, { tip: mainTip }),
          line('mains', 'Tổng cộng tăng', `+${mainUp}% Skill Damage <span class="d4-color-lightgray">(gốc 100% + ${mainUp}% = ${num(b.main * 100, 1)}%, tức ×${num(b.main, 2)})</span>`, null, { tip: mainTip }),
          ...srcLines(res, 'main_stat'), ...srcLines(res, 'main_stat_pct')], { tip: mainTip }),
        line('hb', 'Base damage', num(b.hitBase) + ` <span class="d4-color-lightgray">(Weapon × Skill % × ${esc(mainName)})</span>`, null, { tip: dmTip('Base damage', num(b.hitBase), `${num(b.weapon)} × ${num(b.hitPct, 1)}% × ${num(b.main, 2)}<br>` + tipGray('Sát thương trước khi nhân các rổ bên dưới'), [], '') }),
        ...poolKids('h', b.poolsHit, true),
      ];
      const dotLines = b.dots.map((x, i) => {
        const typeLine = line('oy' + i, 'Type', esc(x.type || x.imbue || res.dtype)); // luôn đứng đầu, như đòn Hit
        if (x.derived) return line('ot' + i, 'Overtime · ' + esc(x.label), num(x.final), [typeLine, line('od' + i, 'Sát thương trực tiếp', num(x.derived)), line('or' + i, esc(x.label), num(x.raw, 1) + `% <span class="d4-color-lightgray">→ Bleeding trong ${x.sec}s (không nhân lại các rổ)</span>`)], { cls: 'd4-color-green', go: dotGo(x), tip: dotTip(x) });
        const kids = x.ratio
          ? [line('ob' + i, `Base damage (${P.calc.BASE_SKILL})`, num(x.base || b.hitBase) + ' <span class="d4-color-lightgray">(Weapon × Skill % × ' + esc(mainName) + ')</span>'),
            line('or' + i, esc(x.label), `${num(x.ratio, 0)}% <span class="d4-color-lightgray">Base damage → ${esc(x.kind || '')}${x.sec ? ` trong ${x.sec}s` : ''}</span>`)]
          : [x.flat ? line('ow' + i, 'Thorns', num(x.flat), (x.flatFrom || []).map(([n, y], j) => line('ow' + i + ':' + j, esc(n), '+' + num(y), null, { go: P.goto.byName(n.replace(/ \(.*$/, '')) }))) : line('ow' + i, 'Weapon Damage', num(x.weapon || b.weapon), null, { go: wpnGo, tip: wpnTip }), line('or' + i, esc(x.label), num(x.raw, 1) + '%' + (x.how ? ` <span class="d4-color-lightgray">= ${esc(x.how)}</span>` : x.each ? ` <span class="d4-color-lightgray">(${num(x.each, 1)}% × ${x.count})</span>` : '') + (x.type && x.sec ? ` <span class="d4-color-lightgray">trong ${num(x.sec, 1).replace(/\.0$/, '')}s</span>` : '') + (x.perSec ? ` <span class="d4-color-lightgray">(${num(x.perSec, 1)}% mỗi giây × ${x.sec} giây)</span>` : '')), line('om' + i, mainName, xv2(b.main)),
            line('ob' + i, 'Base damage', num(x.base) + ` <span class="d4-color-lightgray">(${x.flat ? 'Thorns' : 'Weapon'} × Skill % × ${esc(mainName)})</span>`, null, { tip: dmTip('Base damage', num(x.base), `${num(x.weapon || b.weapon)} × ${num(x.raw, 1)}% × ${num(b.main, 2)}<br>` + tipGray('Sát thương trước khi nhân các rổ bên dưới'), [], '') })];
        (x.potParts || []).forEach((q, j) => kids.push(line(`op${i}:${j}`, 'Potency · ' + esc(q.label), xv2(q.k), null, { go: P.goto.of(q.src || []), tip: dmTip(q.label, '×' + num(q.k, 2), tipGray('Potency của Imbuement: chỉ vào phần sát thương do Imbuement gây ra') + (q.src && q.src.length === 1 && q.src[0].text ? tipSrc(q.src[0].label, q.src[0].text) : ''), q.src || [], q.src && q.src[0].bucket === 'imbue_potency_add' ? '+' : 'x') })));
        return line('ot' + i, kindOf(x) + ' · ' + esc(x.label), num(x.final), [typeLine, ...kids, ...poolKids('o' + i, x.pools, !!x.burst && !x.noCrit)], { cls: 'd4-color-green', cond: x.noCrit ? 'Thorns không Crit' : x.burst ? critNote : 'không Crit', condOn: true, go: dotGo(x), tip: dotTip(x) });
      });
      const rc = cl ? null : P.calc.resourceCost(sk.s, inp.skill_rank, res);
      const costLine = rc ? line('cost', rc.type + ' Cost', num(rc.value, 1) + (rc.perSec ? ' <span class="d4-color-lightgray">mỗi giây</span>' : ''), [
        line('cb', 'Base', num(rc.base, 1)),
        line('ci', 'Resource Cost Increase', '+' + pct(rc.inc), srcLines(res, 'resource_cost_inc')),
        line('cr', 'Resource Cost Reduction', '-' + pct(rc.red), srcLines(res, 'resource_cost_red'))], { cls: 'd4-color-resource' }) : null;
      const bp = cl ? null : P.calc.breakpoint(v, id, res);
      // Cooldown sau Upgrade + CDR
      const cd = P.calc.cooldown(sk.s, b.rank, res, v), sec = (x) => String(+x.toFixed(2)) + 's';
      const atGo = (x) => (x.at ? P.goto.of([{ key: x.at, label: x.label }]) : []);
      const cdTip = (x) => dmTip(x.label, '-' + pct(x.value), tipGray('Cooldown Reduction') + (x.text ? tipSrc(x.label, x.text) : ''), [], '');
      const cdKids = cd && [line('cdb', 'Base', sec(cd.base)),
        ...cd.flat.map((x, i) => line('cdf' + i, esc(sk.s.name + ' — ' + x.label), '-' + sec(x.value), null, { go: modGo(x), tip: modTip(x, '-' + sec(x.value)) })),
        cd.all.length ? line('cda', 'Cooldown Reduction', '-' + pct(P.calc.stackRed(cd.all)), cd.all.map((x, i) => line('cda' + i, esc(x.label), '-' + pct(x.value), null, { go: atGo(x), tip: cdTip(x) }))) : null,
        ...cd.own.map((x, i) => line('cdo' + i, esc(x.label), '-' + pct(x.value), null, { go: P.goto.byName(x.label), tip: cdTip(x) })),
        ...Object.entries(cd.tag).map(([t, l]) => line('cdt' + t, esc(t) + ' Cooldown Reduction', '-' + pct(P.calc.stackRed(l)), l.map((x, i) => line('cdt' + t + i, esc(x.label), '-' + pct(x.value), null, { go: atGo(x), tip: cdTip(x) })))),
        cd.charges > 1 ? line('cdc', 'Charges', String(cd.charges), cd.charge.map((x, i) => line('cdc' + i, esc(sk.s.name + ' — ' + x.label), '+' + x.value, null, { go: modGo(x), tip: modTip(x, '+' + x.value) }))) : null,
        ...cd.onCast.map((x, i) => line('cdn' + i, esc(sk.s.name + ' — ' + x.label), '-' + sec(x.value) + ' <span class="d4-color-lightgray">mỗi lần tung</span>', null, { go: modGo(x), tip: modTip(x, '-' + sec(x.value)) }))].filter(Boolean);
      const cdLine = cd ? line('cd', cd.charges > 1 ? 'Charge Cooldown' : 'Cooldown', sec(cd.value) + ` <span class="d4-color-lightgray">${[cd.charges > 1 ? cd.charges + ' Charges' : '', cd.now !== cd.value ? 'thực tế ' + sec(cd.now) : ''].filter(Boolean).map((x) => '· ' + x).join(' ')}</span>`, cdKids) : null;
      const lh = P.calc.luckyHit(sk.s, b.rank, res, v);
      const lhN = (x) => String(+x.toFixed(2)) + '%';
      const lhTip = (x, val) => dmTip(x.label, val, tipGray('Lucky Hit Chance') + (x.text ? tipSrc(x.label, x.text) : ''), [], '');
      const lhGo = (x) => (x.at ? atGo(x) : P.goto.byName(x.label));
      const lhLine = lh ? line('lh', 'Lucky Hit Chance', lhN(lh.value), [line('lhb', 'Base' + (lh.from ? ' · ' + esc(lh.from) : ''), lhN(lh.base)),
        lh.add.length ? line('lha', 'Lucky Hit Chance Bonus', '+' + pct(lh.inc), lh.add.map((x, i) => line('lha' + i, esc(x.label), '+' + pct(x.value), null, { go: lhGo(x), tip: lhTip(x, '+' + pct(x.value)) }))) : null,
        ...lh.mult.map((x, i) => line('lhm' + i, esc(x.label), pct(x.value) + '[x]', null, { go: lhGo(x), tip: lhTip(x, pct(x.value) + '[x]') }))].filter(Boolean)) : null;
      const gray = (t) => ` <span class="d4-color-lightgray">${t}</span>`;
      const perSec = (n) => num(n / 60, 2) + ' giây / hit · ' + num(60 / n, 2) + ' lần / giây';
      // nhóm đã đầy 100% thì cộng thêm vô ích → ghi đúng loại còn tác dụng
      const bpNeed = !bp || bp.b1 < 1 ? 'Attack Speed' : bp.b2 < 1 ? 'Cast Speed (Attack Speed đã đầy 100%)' : '(cả 2 nhóm đã đầy)';
      const bpLine = !bp ? null : bp.channel ? line('bp', 'Attack Speed Breakpoint', 'không có' + gray('(skill giữ để tung)'))
        : line('bp', 'Attack Speed Breakpoint', `${bp.cur.frames} khung hình` + gray(`· ${perSec(bp.cur.frames)}${bp.cur.est ? ' · ước tính' : ''} · `
          + (bp.next ? `thêm +${num(bp.next.need - bp.as, 1)}% ${bpNeed} để lên ${bp.next.frames} khung (nhanh hơn ${pct(bp.cur.frames / bp.next.frames - 1)})` : 'đã ở mốc cao nhất')), [
          line('bpa', 'Attack Speed', num(bp.as, 1) + '%' + gray(`· Weapon Speed ${num(bp.aps, 2)}`), [
            line('bp1', 'Nhóm 1 · Attack Speed', pct(Math.min(bp.b1, 1)) + gray('/ tối đa 100%'), srcLines(res, 'as_bucket_1_list')),
            line('bp2', 'Nhóm 2 · Cast Speed', pct(Math.min(bp.b2, 1)) + gray('/ tối đa 100%'), srcLines(res, 'as_bucket_2_list'))]),
          line('bpt', 'Các mốc', `${bp.i + 1} / ${bp.rows.length}` + gray('· nguồn: bảng đo của maxroll, "ước tính" = tính từ animation'), bp.rows.map((r, i) =>
            line('bpr' + r.frames, `${r.frames} khung`, `${num(r.need, 1)}%` + gray(`· ${perSec(r.frames)}${r.est ? ' · ước tính' : ''}${i === bp.i ? ' · đang ở đây' : ''}`), null, { cls: i === bp.i ? 'd4-color-green' : '' })))]);
      // tổng theo loại: Hit + Đòn phụ + Overtime
      const totParts = [...(b.hitFinal ? [['Hit', b.hitFinal]] : []), ...[...new Set(b.dots.map(kindOf))].map((n) => [n, b.dots.filter((x) => kindOf(x) === n).reduce((a, x) => a + x.final, 0)])];
      return h('div.calc-content',
        params,
        h('div.sk-tree',
          costLine,
          cdLine,
          lhLine,
          bpLine,
          b.hitPct || !b.dots.length ? line('dmg', 'Hit', num(b.hitFinal), hitKids, { cls: 'd4-color-green', cond: critNote, condOn: true }) : null,
          dotLines,
          (b.optDots || []).map((x) => line('opt' + x.key, 'Overtime · ' + esc(x.label), `${num(x.raw, 1)}% Poison trong ${x.sec}s <span class="d4-color-lightgray">· ${x.on ? 'đang tính' : 'tick để tính'}</span>`, null, {
            dim: !x.on, check: h('input.sk-check', { type: 'checkbox', checked: x.on, title: 'Bật / tắt phần này (mặc định tắt)', onchange: () => { if (x.on) delete ctx.on[x.key]; else ctx.on[x.key] = true; changed(); } }),
          })),
          line('tot', 'Sát thương cuối', num(b.total) + gray(totParts.length > 1 ? '= ' + totParts.map(([n, x]) => `${n} ${P.fmtDmg(x)}`).join(' + ') : ''), null, { cls: 'd4-color-green' }),
          line('ccc', 'Critical Chance', pct(out.effective_crit_chance, 2), srcLines(res, 'crit_chance'))));
    }

    function skills() {
      const v = P.variant();
      const d = P.data();
      const bar = barSkills(v), cur = P.calc.skillBreakdown(v); // cùng skill đang chọn với Damage Modifiers
      if (!bar.length || !cur) return [h('div.calc-content', h('div.muted', 'Chưa có skill gây damage trên bar.'))];
      const calcSkill = cur.id;
      const slotBtn = (id, name, icon) => h('div.sk-slot' + (calcSkill === id ? '.active' : ''), { onclick: () => { ctxOf().skill = id; changed(); } },
        h('span.sk-ic', { style: { backgroundImage: icon && P.hasIcon(icon) ? `url(${P.iconUrl(icon)})` : '' } }), h('span', name));
      return [h('div.sk-bar',
        bar.map((id) => slotBtn(id, d.skills[id].name, P.calc.skillIcon(d.skills[id])))),
      skillTree(calcSkill)];
    }

    function draw() {
      el.replaceChildren(
        P.lastDmgChange ? h('div.calc-last', { html: `<div>Lần đổi gần nhất (${esc(P.lastDmgChange.what)}):</div>` + P.dmgDiffHtml(P.lastDmgChange.r) }) : '',
        h('div.calc-body', skills()));
    }
    draw();
  }

  // ======================================================================
  // Báo sát thương thay đổi THEO RỔ (Weapon, Skill point, Dex, từng rổ Multiplier, Additive, Multiplicative,
  // Vulnerable, Potency…) của skill đang tính + tổng sát thương của skill đó. Không so từng skill với nhau
  // (đổi skill trên bar thì không có % để so — chỉ ghi skill nào vào / ra bar).
  // ======================================================================
  // Chỉ skill TỰ gây damage (Imbuement, Dark Shroud… không tính; phần damage Imbuement thêm vào nằm trong skill được Imbue)
  const barSkills = (v) => (v.skills.bar || []).filter((id, i, a) => id && a.indexOf(id) === i && P.calc.dealsDamage(v, id));
  // các rổ của 1 skill: { key: { label, k, fmt, rank? } } — đúng thứ tự bảng Damage Modifiers
  //   fmt: flat = số thường · pct = phần cộng của rổ (×1.42 → "42%") · x = hệ số nhân
  function poolFactors(b, v) {
    const F = {};
    // từng dòng trong rổ, để báo đúng tên chỉ số đã đổi: Additive cộng theo tên stat, Multiplicative nhân theo tên nguồn
    const byStat = (p, crit) => { const o = {}; p.src.filter((x) => x.on && ['dmg_add_list', 'overpower_base'].includes(x.bucket) && (crit || x.cond !== 'crit')).forEach((x) => { const q = parseLine(x.text || ''), n = q ? statNames(q.name, q.pct)[0] : x.label.replace(/ \(.*$/, ''); o[n] = (o[n] || 0) + x.value; }); return o; };
    const bySrc = (p, crit) => { const o = {}; p.src.filter((x) => x.on && (IND_B.includes(x.bucket) || (crit && x.bucket === 'crit_ind_list'))).forEach((x) => { const n = x.label.replace(/^(.+): \1/, '$1'); o[n] = (1 + (o[n] || 0)) * (1 + x.value) - 1; }); return o; };
    const alloc = v.skills.tree || {}; // điểm đã cộng (0 điểm: chưa nhận "+N Skills" từ đồ, tính như rank 1)
    const pts = ((P.data().skillTree || {}).nodes || []).reduce((t, n, i) => t + (n.kind === 'skill' && n.power === b.id ? alloc[i] || 0 : 0), 0);
    const mainName = P.calc.STAT_NAME[P.calc.MAIN_STAT[P.build.cls] || 'dex'];
    const sumOn = (p, bk) => p.src.filter((x) => x.on && x.bucket === bk).reduce((t, x) => t + x.value, 0);
    F.wd = { label: 'Weapon Damage', k: b.weapon, fmt: 'flat' };
    F.skill = { label: 'Skill damage', k: b.hitPct / 100, fmt: 'x', rank: b.rank, pts };
    F.main = { label: mainName, k: b.main, fmt: 'pct' };
    const pool = (pre, p, direct) => {
      const crit = direct && p.crit.on;
      GEAR_B.filter(([bk]) => crit || bk !== 'gear_crit_mult_list').forEach(([bk, n]) => { F[pre + bk] = { label: n + ' [x]', k: 1 + sumOn(p, bk), fmt: 'pct' }; });
      F[pre + 'add'] = { label: 'Additive [+]', k: crit ? p.crit.add : p.add, fmt: 'pct', parts: byStat(p, crit) };
      F[pre + 'ind'] = { label: 'Multiplicative', k: crit ? p.crit.ind : p.ind, fmt: 'x', parts: bySrc(p, crit) };
      F[pre + 'vuln'] = { label: 'Quái Vulnerable', k: p.vuln, fmt: 'x' };
      F[pre + 'dr'] = { label: 'Enemy DR', k: p.dr, fmt: 'x' };
    };
    pool('h:', b.poolsHit, true);
    b.dots.forEach((x) => {
      const pre = 'o:' + x.label + ':';
      F[pre + 'ratio'] = { label: x.label, k: (x.ratio || x.raw) / 100, fmt: 'x' };
      if (x.derived) return;
      if (x.flat) F[pre + 'flat'] = { label: 'Thorns', k: x.flat, fmt: 'flat' };
      F[pre + 'pot'] = { label: 'Potency ' + x.label, k: (x.potParts || []).reduce((m, q) => m * q.k, 1), fmt: 'x' };
      pool(pre, x.pools, !!x.burst && !x.noCrit);
    });
    return F;
  }
  P.dmgNow = (v) => {
    v = v || P.variant();
    const all = {};
    barSkills(v).forEach((id) => { const b = P.calc.skillBreakdown(v, id); if (b) all[id] = { name: b.name, total: b.total, rank: b.rank }; });
    const cur = P.calc.skillBreakdown(v);
    const parts = cur ? [...(cur.hitFinal ? [['Hit', cur.hitFinal]] : []), ...cur.dots.map((x) => [x.label, x.final])] : [];
    // tên chung mọi class, kèm Imbuement đang dùng: "Base Skill + Poison Imbuement"
    const BS = P.calc.BASE_SKILL;
    const name = cur ? [BS, ...cur.dots.map((x) => x.label.replace(/ \(infection.*\)$/, '')).filter((x, i, a) => !x.startsWith(BS) && !/ — /.test(x) && a.indexOf(x) === i)].join(' + ') : '';
    return { id: cur ? cur.id : null, name, skill: cur ? cur.name : '', parts, total: cur ? cur.total : 0, F: cur ? poolFactors(cur, v) : {}, all, bar: barSkills(v) };
  };
  P.dmgPct = (now, before) => (before ? (now / before - 1) * 100 : 0);
  // < 1%: 3 số lẻ (vd +5 Dex: +0.130% → +0.125% khi Dex cao dần)
  P.fmtPct = (x) => (Math.abs(x) < 0.0005 ? '±0%' : (x > 0 ? '+' : '') + x.toFixed(Math.abs(x) < 1 ? 3 : 2) + '%');
  // sát thương lớn viết gọn: 63.16T, 4.20B, 12.50M; cao nhất là T (2300T, không ghi 2.3Q)
  P.fmtDmg = (x) => { const a = Math.abs(x); for (const [n, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M']]) if (a >= n) return (x / n).toFixed(a >= 1e15 ? 0 : 2) + u; return Math.round(x).toLocaleString('en-US'); };
  const pctCls = (x) => (Math.abs(x) < 0.0005 ? '' : x > 0 ? 'up' : 'down');
  const kTxt = (f, k) => (f.fmt === 'flat' ? Math.round(k).toLocaleString('en-US') : f.fmt === 'pct' ? num((k - 1) * 100, 1).replace(/\.0$/, '') + '%' : '×' + num(k, 2));
  P.poolText = (f) => kTxt(f, f.k); // tab Compare
  // so 2 lần đo → { total, switched, pools: [{ label, txt, x }], ranks, barAdd, barDel }; pools = lý do (x: % riêng của rổ, không hiện ra)
  P.dmgDiff = (A, B) => {
    const d = P.data(), nm = (id) => (d.skills[id] || {}).name || id;
    const r = { pools: [], ranks: [], barAdd: B.bar.filter((id) => !A.bar.includes(id)).map(nm), barDel: A.bar.filter((id) => !B.bar.includes(id)).map(nm) };
    if (A.id && A.id === B.id) {
      if (Math.abs(A.total - B.total) > 1e-6) r.total = { name: B.name, from: A.total, to: B.total, x: P.dmgPct(B.total, A.total) };
      // có Overtime (Imbuement…) → ghi rõ số của từng phần, phần nào cũng nằm trong tổng
      if (r.total && B.parts.length > 1) r.parts = B.parts.map(([l, x]) => ({ label: l, from: (A.parts.find((q) => q[0] === l) || [l, 0])[1], to: x }));
      const keys = [...new Set([...Object.keys(A.F), ...Object.keys(B.F)])];
      const ch = keys.map((k) => ({ k, a: A.F[k], b: B.F[k] })).filter((q) => q.a && q.b && Math.abs(q.a.k - q.b.k) > 1e-9 || !!q.a !== !!q.b);
      // phần Overtime có thêm / mất hẳn (vd gắn Poison Imbuement) → 1 dòng thay vì từng rổ của nó
      const dotOf = (k) => (k.match(/^o:(.*):[^:]+$/) || [])[1];
      const labs = (N) => [...new Set(Object.keys(N.F).map(dotOf).filter(Boolean))];
      const kindL = (l) => (/\(infection/.test(l) ? 'Nổ' : 'Overtime');
      const la = labs(A), lb = labs(B);
      lb.filter((x) => !la.includes(x)).forEach((x) => r.pools.push({ label: `Thêm ${kindL(x)} ` + x, txt: '', x: 0 }));
      la.filter((x) => !lb.includes(x)).forEach((x) => r.pools.push({ label: `Mất ${kindL(x)} ` + x, txt: '', x: 0 }));
      // cùng 1 rổ đổi y hệt ở nhiều phần (Hit, từng Overtime) → 1 dòng; chỉ ghi "chỉ Hit / chỉ Overtime" khi khác nhau
      const both = lb.filter((x) => la.includes(x)).length, rows = new Map();
      ch.filter((q) => q.a && q.b).forEach((q) => {
        const f = q.b, tail = /^[ho]:/.test(q.k) ? q.k.slice(q.k.lastIndexOf(':') + 1) : q.k;
        const put = (label, txt, x, key, split) => {
          if (!rows.has(key)) rows.set(key, { label, txt, x, hit: false, dot: 0, kinds: new Set(), split });
          const o = rows.get(key);
          if (/^o:/.test(q.k)) { o.dot++; o.kinds.add(kindL(dotOf(q.k))); } else o.hit = true;
        };
        if (f.parts) { // Additive / Multiplicative: ghi từng chỉ số đã đổi thay vì tổng cả rổ
          const pa = q.a.parts, pb = f.parts, pre = tail === 'ind' ? 'x' : '', t = (v) => pre + num((v || 0) * 100, 1).replace(/\.0$/, '') + '%';
          const nm = [...new Set([...Object.keys(pa), ...Object.keys(pb)])].filter((n) => Math.abs((pa[n] || 0) - (pb[n] || 0)) > 1e-9);
          nm.forEach((n) => { const txt = `${t(pa[n])} → ${t(pb[n])}`; put(n, txt, (pb[n] || 0) - (pa[n] || 0), tail + '|' + n + '|' + txt, true); });
          if (nm.length) return;
        }
        const rk = f.rank != null && q.a.rank !== q.b.rank;
        const first = rk && !q.a.pts !== !q.b.pts; // điểm đầu tiên mở (hoặc bỏ thì mất) mọi dòng "+N Skills" của đồ
        const txt = rk ? `${q.a.rank} → ${q.b.rank}` + (first ? ` (điểm đầu tiên: ${q.b.pts ? 'nhận' : 'mất'} luôn +rank từ đồ)` : '') : `${kTxt(f, q.a.k)} → ${kTxt(f, q.b.k)}`;
        const key = (/^(ratio|pot)$/.test(tail) ? q.k : tail) + '|' + txt;
        put(rk ? 'Skill rank' : f.label, txt, P.dmgPct(q.b.k, q.a.k), key, /^[ho]:/.test(q.k) && !/^(ratio|pot)$/.test(tail));
      });
      rows.forEach((o) => r.pools.push({ label: o.label, txt: o.txt + (o.split && both && !(o.hit && o.dot) ? (o.hit ? ' (chỉ Hit)' : ` (chỉ ${[...o.kinds].join(' + ')})`) : ''), x: o.x }));
    } else if (A.id !== B.id && (A.id || B.id)) r.switched = { from: A.skill, to: B.skill };
    // skill point của skill KHÁC trên bar (skill đang tính đã nằm trong rổ "Skill point")
    Object.keys(B.all).forEach((id) => {
      const a = A.all[id], b = B.all[id];
      if (!a || id === B.id || a.rank === b.rank) return;
      r.ranks.push({ name: b.name, txt: `${a.rank} → ${b.rank}`, x: P.dmgPct(b.total, a.total) });
    });
    r.empty = !r.total && !r.pools.length && !r.ranks.length && !r.barAdd.length && !r.barDel.length && !r.switched;
    return r;
  };
  // HTML 2 phần: dòng đậm = tổng thay đổi của skill đang tính (con số DUY NHẤT để so), dòng mờ = vì sao
  //   "+9.86% Base Skill 4,240 → 4,658" / "Vulnerable Damage [x] 42% → 56%"
  P.dmgDiffHtml = (r, max = 3, bar = false) => {
    const n0 = P.fmtDmg;
    const big = (x, name, tail) => `<span class="dd-part dd-tot"><b class="${pctCls(x)}">${P.fmtPct(x)}</b> ${P.esc(name)}${tail ? ` <span class="dd-num">${tail}</span>` : ''}</span>`;
    const why = (txt) => `<span class="dd-part dd-why">${P.esc(txt)}</span>`;
    const out = [];
    if (r.total) out.push(big(r.total.x, r.total.name, `${n0(r.total.from)} → <b class="dd-now">${n0(r.total.to)}</b> <span class="${pctCls(r.total.x)}">(${r.total.to >= r.total.from ? '+' : '−'}${n0(Math.abs(r.total.to - r.total.from))})</span>`));
    if (!bar) (r.parts || []).forEach((q) => out.push(`<span class="dd-part dd-sub">${P.esc(q.label)} <span class="dd-num">${n0(q.from)} → ${n0(q.to)}</span></span>`));
    if (r.switched) out.push(why(`Skill đang tính: ${r.switched.from || '—'} → ${r.switched.to || '—'}`));
    r.pools.slice(0, max).forEach((q) => out.push(`<span class="dd-part dd-why">${P.esc(q.label)}${q.txt ? ` <span class="${pctCls(q.x)}">${P.esc(q.txt)}</span>` : ''}</span>`));
    if (r.pools.length > max) out.push(why(`và ${r.pools.length - max} thay đổi khác`));
    r.ranks.forEach((q) => out.push(big(q.x, q.name, `rank ${q.txt}`)));
    if (r.barAdd.length) out.push(why('Thêm vào bar: ' + r.barAdd.join(', ')));
    if (r.barDel.length) out.push(why('Bỏ khỏi bar: ' + r.barDel.join(', ')));
    return out.join('');
  };
  // xem trước: apply() đổi build tạm và trả hàm hoàn tác → HTML "Nếu …: <tổng skill đang tính> + các rổ đổi"
  P.whatIfTip = (label, apply) => {
    const before = P.dmgNow();
    let after;
    const undo = apply();
    try { after = P.dmgNow(); } finally { if (undo) undo(); }
    if (!before.id && !after.id) return '';
    const r = P.dmgDiff(before, after);
    return `<div class="dd-tip"><div>${P.esc(label)}:</div>${r.empty ? '<span class="dd-part">không đổi sát thương</span>' : P.dmgDiffHtml(r)}</div>`;
  };
  // báo sau mỗi lần sửa (mọi nguồn: gear, skill, paragon, talisman, bật / tắt nguồn…)
  const WHAT = { gear: 'Trang bị', skills: 'Skill', paragon: 'Paragon', stats: 'Calculations', talisman: 'Talisman', all: 'Build' };
  P.showDmgChange = (what, before, after) => {
    const r = P.dmgDiff(before, after);
    if (r.empty) return;
    P.lastDmgChange = { what: WHAT[what] || what, r };
    const old = document.querySelector('.dmg-chip');
    if (old) old.remove();
    if (document.querySelector('.dmg-delta')) return; // dialog item đã có dải "Sát thương" riêng
    // thanh mỏng 1 dòng sát đáy; chi tiết đầy đủ ở "Lần đổi gần nhất" trong Calculations
    const chip = h('div.dmg-chip', { html: `<span class="dd-what">${P.esc(WHAT[what] || what)}</span>` + P.dmgDiffHtml(r, 3, true) });
    const col = document.querySelector('#sec-calc'); // nằm gọn trong cột nội dung, không đè sidebar
    if (col) { const q = col.getBoundingClientRect(); chip.style.left = q.left + q.width / 2 + 'px'; chip.style.maxWidth = q.width + 'px'; }
    document.body.append(chip);
    requestAnimationFrame(() => chip.classList.add('show'));
    setTimeout(() => { chip.classList.remove('show'); setTimeout(() => chip.remove(), 300); }, 4500);
  };

  P.sideStats = statsCard;
  P.renderDmgMods = (el) => { el.replaceChildren(dmgSection(P.calc.run(P.variant()))); };
  P.renderDmgRed = (el) => { el.replaceChildren(drSection(P.calc.run(P.variant()))); };
  P.renderCalc = renderCalc;
  P.statsSheet = { parseLine, statNames, gather };
})(window.P);
