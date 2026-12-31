/* stats.js — sidebar như maxroll:
 *  - card "Calculations": nút Effects / Skills → dialog (Effects = điều kiện tính, Skills = cây damage từng skill theo
 *    FORMULA.md, bật / tắt từng nguồn ở đây).
 *  - card "Stats": Core Stats / Resistances / Offensive / Defensive / Utility; hover 1 dòng → tooltip kiểu game
 *    (Sum / Increased / [x]) liệt kê nguồn cộng từ đâu.
 * Logic tính nằm ở js/calc.js. */
(function (P) {
  'use strict';
  const { h } = P;

  const num = (x, d = 0) => (Number.isFinite(x) ? x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '∞');
  const pct = (x, d = 1) => num(x * 100, d) + '%';
  const esc = (s) => P.esc(String(s));
  const COND_LABEL = { crit: 'khi Crit', vuln: 'Vulnerable', dot: 'DoT', close: 'Close', distant: 'Distant', cc: 'Crowd Controlled', elite: 'Elite', healthy: 'Healthy', injured: 'Injured', other: 'chưa đủ điều kiện' };
  const condText = (c) => (!c ? '' : c.split('&').map((x) => (/^(type|tag|types|tags|skill):/.test(x) ? x.replace(/^\w+:/, '').replace(/,/g, '/') : COND_LABEL[x] || x)).join(' · '));
  const SRC_COLOR = { Base: 'lightgray', Level: 'lightgray', Paragon: 'resource', Glyph: 'resource', Talisman: 'set', Horadric: 'set', 'Skill tree': 'resource', 'Nhập tay': 'lightgray' };
  const srcCls = (s) => 'd4-color-' + (SRC_COLOR[s] || 'blue');
  const ctxOf = () => { const v = P.variant(); v.calc = Object.assign(P.calc.defaultCtx(), v.calc || {}); return v.calc; };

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
  const DEF_RE = /Resistance|Armor|Maximum Life|Life|Damage Reduction|Dodge|Barrier|Healing|Potion|Fortify|Thorns|Block/;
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

  function statRow(name, value, tip, zero) {
    const li = h('li' + (zero ? '.zero' : ''), h('span', name), h('span', value));
    if (tip) P.tip(li, tip);
    return li;
  }

  // dòng stat chung (không qua FORMULA): flat × (1 + inc) hoặc % cộng dồn × Π(1 + [x])
  const sumV = (xs) => xs.reduce((s, e) => s + e.value, 0);
  function genericRow(name, o, descOf) {
    let value, shown;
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
          [{ title: 'Sum', total: num(inp.main_stat), unit: 'flat', items }])));
        return;
      }
      const items = [{ src: 'Base', label: 'Base', value: base[KEY[st]] || 0 }, ...o.flat];
      const tot = sumV(items);
      core.push(statRow(st, num(tot), () => heroTip(st, num(tot), null, [{ title: 'Sum', total: num(tot), unit: 'flat', items }])));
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
    const ws = ['Ranged', 'Weapon1', 'Weapon2'].map((s) => v.gear[s] && P.calc.weaponOf(s, v.gear[s], d)).filter(Boolean);
    const avgW = (w) => (w.min + w.max) / 2;
    const rangedW = ws.filter((w) => w.slot === 'Ranged'), meleeW = ws.filter((w) => w.slot !== 'Ranged');
    const wSum = (list) => list.reduce((s, w) => s + avgW(w), 0);
    const wTip = (title, list) => () => heroTip(title, num(wSum(list)), null,
      [{ title: 'Sum', total: num(wSum(list)), unit: 'flat', items: list.map((w) => ({ src: 'Gear', label: `${P.SLOT_LABEL[w.slot]} [${num(w.min)} - ${num(w.max)}]`, value: avgW(w) })) }]);
    const offensive = [
      statRow('Base Ranged Weapon Damage', num(wSum(rangedW)), wTip('Base Ranged Weapon Damage', rangedW), !rangedW.length),
      statRow('Base Dual Wielded Weapon Damage', num(wSum(meleeW)), wTip('Base Dual Wielded Weapon Damage', meleeW), !meleeW.length),
      statRow('Weapon Speed', num(inp.weapon_base_aps, 2), null, !inp.weapon_base_aps),
    ];
    take('Attack Speed'); take('Critical Strike Chance');
    const asItems = [...calcEntries(res, 'as_bucket_1_list'), ...calcEntries(res, 'as_bucket_2_list')];
    offensive.push(statRow('Attack Speed Bonus', pct(out.total_attack_speed_bonus), () => heroTip('Attack Speed Bonus', pct(out.total_attack_speed_bonus),
      [`Tốc độ đánh thực tế <span class="d4-color-number">${num(out.actual_aps, 2)}</span> đòn / giây`],
      [{ title: 'Sum', total: '+' + pct(out.total_attack_speed_bonus), unit: '%', items: asItems }]), !out.total_attack_speed_bonus));
    offensive.push(statRow('Critical Strike Chance', pct(out.effective_crit_chance), () => heroTip('Critical Strike Chance', pct(out.effective_crit_chance), null,
      [{ title: 'Sum', total: pct(inp.crit_chance), unit: '%', items: calcEntries(res, 'crit_chance') }])));
    // các dòng % damage (All / DoT / Crit / Vulnerable / Damage with … / vs …) chuyển xuống mục Damage Modifiers
    // ở cuối card, tách rõ [+] additive · [x] gear · × multiplicative theo FORMULA (không trộn chung 1 số)
    const rest = (re) => Object.keys(S).filter((n) => !used.has(n) && re(n)).sort();
    ['Critical Strike Damage', 'Vulnerable Damage', 'All Damage', 'Damage Over Time'].forEach(take);
    rest((n) => /^Damage (with|vs) /.test(n) || (/Damage$/.test(n) && !/Thorns|Weapon/.test(n))).forEach(take);
    rest((n) => OFF_RE.test(n) && !DEF_RE.test(n)).forEach((n) => offensive.push(genericRow(n, take(n))));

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
    ];
    rest((n) => DEF_RE.test(n)).forEach((n) => defensive.push(genericRow(n, take(n))));

    // ---- Utility: Maximum <resource> + hồi resource (như maxroll UIPrimaryResourceMax), rồi phần còn lại ----
    // Resource_Max_Total = (Resource_Max gốc + Σ "+N Maximum …") × (1 + Σ "% Maximum …")
    const utility = [];
    const rs = P.calc.CLASS_RESOURCE[cls];
    if (rs) {
      const o = take('Maximum ' + rs.name);
      const flat = [{ src: 'Base', label: 'Base', value: rs.base }, ...o.flat];
      const maxR = sumV(flat) * (1 + sumV(o.inc));
      utility.push(statRow('Maximum ' + rs.name, num(maxR), () => heroTip('Maximum ' + rs.name, num(maxR), null, [
        { title: 'Sum', total: num(sumV(flat)), unit: 'flat', items: flat },
        { title: 'Increased', total: '+' + pct(sumV(o.inc)), unit: '%', items: o.inc }])));
      if (rs.regen) {
        const gen = S['Resource Generation'] || EMPTY();
        const genInc = [...gen.inc, ...(S['Resource generation'] || EMPTY()).inc];
        const reg = rs.regen * (1 + sumV(genInc));
        utility.push(statRow(rs.name + ' Regeneration', num(reg, 1) + '/s', () => heroTip(rs.name + ' Regeneration', num(reg, 1) + '/s',
          [`Gốc ${rs.regen}/giây × (1 + Resource Generation)`], [{ title: 'Resource Generation', total: '+' + pct(sumV(genInc)), unit: '%', items: genInc }])));
      }
    }
    rest(() => true).forEach((n) => utility.push(genericRow(n, take(n))));

    const sec = (title, rows) => (rows.length ? h('div.st-sec', h('h3', title), h('ul', rows)) : null);
    return h('div.card.side-card.stats-card',
      h('div.side-head', h('span.side-ic', '📊'), 'Stats'),
      h('div.st-list',
        h('div.st-version', h('span', 'Game version'), h('span', d ? d.meta.gameVersion : '—')),
        sec('Core Stats', core), sec('Resistances', resist), sec('Offensive', offensive), sec('Defensive', defensive), sec('Utility', utility)));
  }

  // ======================================================================
  // Damage Modifiers (section riêng dưới card Equipment): 3 loại hệ số damage theo FORMULA.md §4, tách riêng, không trộn
  //   [+] Additive   : mọi dòng "+X% … Damage" cộng chung 1 rổ → × (1 + Σ)
  //   [x] Gear       : 4 rổ gear (Crit / Vulnerable / DoT / Element) — cộng trong rổ, nhân giữa các rổ
  //   ×  Multiplicative: mỗi nguồn [x] (aspect, unique, paragon, glyph, skill, talisman…) nhân riêng
  // ======================================================================
  const GEAR_B = [['gear_crit_mult_list', 'Critical Strike Damage', 'chỉ đòn Crit'], ['gear_vuln_mult_list', 'Vulnerable Damage', 'khi quái Vulnerable'],
    ['gear_dot_mult_list', 'Damage Over Time', 'chỉ sát thương DoT'], ['gear_elem_mult_list', 'Elemental / All Damage', '']];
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
      if (IND_B.includes(x.bucket)) { g.prod *= 1 + x.value; g.value = g.prod - 1; } else g.value += x.value;
    });
    out.forEach((g) => { g.nameN = g.n > 1 ? `${g.label} ×${g.n}` : g.label; });
    return out;
  }
  // bật / tắt 1 nhóm nguồn (lưu ở v.calc.on / off)
  function flipGroup(members, want) {
    const ctx = ctxOf();
    members.forEach((x) => { delete ctx.off[x.key]; delete ctx.on[x.key]; if (want !== x.auto) (want ? ctx.on : ctx.off)[x.key] = true; });
  }
  function dmgSection(res) {
    const { out, src } = res;
    const nameOf = (s) => { const p = parseLine(s.text || ''); return p ? statNames(p.name, p.pct)[0] : s.label; };
    const srcLi = (s, pre) => `<li class="${s.on ? '' : 'off'}"><span class="${srcCls(s.src)}">${esc(s.nameN || s.label)}</span>: <span class="${s.on ? 'd4-color-green' : 'd4-color-lightgray'}">${pre}${pct(s.value)}</span>${s.cond ? ` <span class="d4-color-lightgray">(${esc(condText(s.cond))}${s.on ? '' : ' · tắt'})</span>` : ''}</li>`;
    const tip = (title, value, desc, items, pre) => () => `<div class="gtip hero-tip"><span class="d4-color-label">${esc(title)}: <span class="d4-color-number">${value}</span></span>` +
      (desc ? `<ul class="hero-desc"><li>${desc}</li></ul>` : '') + (items.length ? `<div class="gtip-sep"></div><ul class="hero-src">${groupSrc(items).map((s) => srcLi(s, pre)).join('')}</ul>` : '') + '</div>';
    const row = (name, value, t, off) => { const li = h('li' + (off ? '.zero' : ''), h('span', name), h('span', value)); if (t) P.tip(li, t); return li; };
    const xv = (x) => '×' + num(x, 2);

    // Cột: Hit của skill + từng phần Overtime có rổ riêng (DoT của skill · DoT do Imbuement gây ra) — mỗi cột 1 bộ nguồn bật / tắt
    const bk = P.calc.skillBreakdown(P.variant());
    const cols = [];
    if (bk) {
      cols.push({ label: 'Hit', sub: bk.name, p: bk.poolsHit });
      const seen = new Map();
      bk.dots.forEach((x) => { if (!seen.has(x.pools)) seen.set(x.pools, []); seen.get(x.pools).push(x.label); });
      seen.forEach((labels, p) => cols.push({ label: 'Overtime', sub: labels.join(' + '), p }));
    } else {
      cols.push({ label: 'Hit', sub: '', p: { src, add: out.additive_bucket_multiplier, gear: out.gear_vuln_bucket * out.gear_dot_bucket * out.gear_elem_bucket, ind: out.independent_multiplier } });
    }
    cols.forEach((c) => { c.on = new Map(c.p.src.map((x) => [x.key, x.on])); });
    const onIn = (c, s) => !!c.on.get(s.key);
    const cell = (txt, on) => h('td.dm-c' + (on ? '' : '.no'), txt);
    const head = (badge, cls, title, desc) => h('tr.dm-gh.' + cls, h('th', { colSpan: 1 + cols.length }, h('span.dm-badge', badge), h('span.dm-title', title), h('span.dm-desc', desc)));
    const foot = (label, f) => h('tr.dm-foot', h('td', label), cols.map((c) => h('td.dm-c', xv(f(c.p)))));

    // [x] Multiplier: 4 rổ gear — cộng trong rổ, nhân giữa các rổ
    const gearRows = GEAR_B.map(([bkt, n, note]) => {
      const items = src.filter((x) => x.bucket === bkt);
      if (!items.length) return null;
      const tr = h('tr.dm-row', h('td', h('span.dm-name', n), note ? h('span.dm-note', ' · ' + note) : null),
        cols.map((c) => { const v = items.filter((x) => onIn(c, x)).reduce((t, x) => t + x.value, 0); return cell(v ? '+' + pct(v) : '—', !!v && bkt !== 'gear_crit_mult_list'); }));
      P.tip(tr, tip(n + ' [x]', '', `Rổ gear [x]: cộng trong rổ rồi nhân ${note ? '(' + note + ')' : ''}`, items, 'x'));
      return tr;
    }).filter(Boolean);

    // [+] Additive: gom theo tên stat, cộng chung 1 rổ
    const add = src.filter((x) => x.bucket === 'dmg_add_list' || x.bucket === 'overpower_add');
    const byName = {};
    add.forEach((x) => { (byName[nameOf(x)] = byName[nameOf(x)] || []).push(x); });
    const addRows = Object.keys(byName).sort((a2, b2) => (a2 === 'All Damage' ? -1 : b2 === 'All Damage' ? 1 : a2.localeCompare(b2))).map((n) => {
      const tr = h('tr.dm-row', h('td', h('span.dm-name', n)),
        cols.map((c) => { const v = byName[n].filter((x) => onIn(c, x)).reduce((t, x) => t + x.value, 0); return cell(v ? '+' + pct(v) : '—', !!v); }));
      P.tip(tr, tip(n, '', 'Cộng vào rổ Additive (cộng chung với mọi dòng [+] khác)', byName[n], '+'));
      return tr;
    });

    // × Multiplicative: từng nguồn nhân riêng; checkbox bật / tắt nguồn (lưu ở v.calc.on / off như Calculations)
    const ind = groupSrc(src.filter((x) => IND_B.includes(x.bucket)));
    const anyOn = (x) => cols.some((c) => onIn(c, x.members[0]));
    ind.sort((a2, b2) => anyOn(b2) - anyOn(a2));
    const flip = (x) => () => { flipGroup(x.members, !anyOn(x)); P.changed('stats'); };
    const indRows = ind.map((x) => {
      const tr = h('tr.dm-row.dm-src' + (anyOn(x) ? '' : '.off'),
        h('td', h('label', h('input.dm-chk', { type: 'checkbox', checked: anyOn(x), title: 'Bật / tắt nguồn này', onchange: flip(x) }),
          h('span.dm-name', x.nameN + (x.cond && !x.auto ? ' · ' + condText(x.cond) : '')))),
        cols.map((c) => cell(onIn(c, x.members[0]) ? 'x' + pct(x.value) : '—', onIn(c, x.members[0]))));
      P.tip(tr, tip(x.nameN, '×' + num(1 + x.value, 2), `${esc(P.calc.BUCKETS[x.bucket].label)} — nhân riêng${x.n > 1 ? ` (${x.n} nguồn nhân dồn)` : ''}: ${esc(x.text || '')}` +
        (cols.length > 1 ? '<br>Cột "—": nguồn không áp cho phần đó (vd "Imbued Skills deal …" chỉ cho đòn của skill, không cho overtime của Imbuement)' : ''), x.members, 'x'));
      return tr;
    });
    const empty = () => h('tr.dm-row.zero', h('td', '—'), cols.map(() => h('td.dm-c.no', '')));

    const table = h('table.dm-table',
      h('thead', h('tr.dm-colh', h('th', 'Nguồn'), cols.map((c) => h('th.dm-c', h('div', c.label), c.sub ? h('div.dm-csub', c.sub) : null)))),
      h('tbody',
        head('[x]', 'dm-gear', 'Multiplier', 'cộng trong từng rổ gear, nhân giữa các rổ (rổ Crit chỉ cho đòn Crit)'),
        gearRows.length ? gearRows : [empty()],
        foot('Multiplier', (p) => p.gear),
        head('[+]', 'dm-add', 'Additive', 'mọi dòng [+] cộng chung: × (1 + Σ)'),
        addRows.length ? addRows : [empty()],
        foot('Additive', (p) => p.add),
        head('×', 'dm-ind', 'Multiplicative', 'mỗi nguồn [x] nhân riêng (1 + x)'),
        indRows.length ? indRows : [empty()],
        foot('Multiplicative', (p) => p.ind),
        h('tr.dm-total', h('td', 'Tổng hệ số = Multiplier × Additive × Multiplicative'), cols.map((c) => h('td.dm-c', xv(c.p.gear * c.p.add * c.p.ind))))));
    // chọn skill để xem (mọi skill gây damage trên bar) — cùng lựa chọn với Calculations → Skills
    const d = P.data(), v = P.variant(), now = P.dmgNow(v);
    const ids = barSkills(v);
    const tabs = ids.length > 1 ? h('div.dm-skills', ids.map((id) => h('button.dm-skill' + (bk && bk.id === id ? '.on' : ''), {
      onclick: () => { ctxOf().skill = id; P.changed('stats'); },
    }, h('span.sk-ic', { style: { backgroundImage: P.hasIcon(d.skills[id].icon) ? `url(${P.iconUrl(d.skills[id].icon)})` : '' } }), h('span', d.skills[id].name), h('b', Math.round((now.all[id] || {}).total || 0).toLocaleString('en-US'))))) : null;
    return h('div.dm-sec', tabs, h('div.dm-tablewrap', table), finalBlock());
  }

  // Sát thương cuối của skill (không Crit): base (Weapon × Skill % × Main Stat, số trong tooltip skill)
  // × các rổ → hit; + phần overtime (rổ có điều kiện DoT bật) → final
  function finalBlock() {
    const b = P.calc.skillBreakdown(P.variant());
    if (!b) return null;
    const n0 = (x) => num(x, 0);
    const cls = P.build.cls;
    const mainName = P.calc.STAT_NAME[P.calc.MAIN_STAT[cls] || 'dex'];
    const res = P.calc.run(P.variant(), { skill: b.id, dot: false });
    const mainVal = res.inp.main_stat, rate = res.out.main_stat_rate;
    // bảng từng bước: [phép, tên, hệ số, giải thích] → cột cuối là kết quả cộng dồn
    const table = (title, start, steps) => {
      let acc = start.value;
      const rows = [h('div.dm-step.first', h('span.dm-op', ''), h('span.dm-sname', start.name), h('span.dm-sfac', start.fac), h('span.dm-snote', start.note), h('span.dm-sval', n0(acc)))];
      steps.forEach((st) => {
        acc *= st.k;
        rows.push(h('div.dm-step' + (st.cls || ''), h('span.dm-op', '×'), h('span.dm-sname', st.name), h('span.dm-sfac', xv2(st.k)), h('span.dm-snote', st.note), h('span.dm-sval', n0(acc))));
      });
      return { el: h('div.dm-steps', h('div.dm-steps-head', title), h('div.dm-step.head', h('span.dm-op', ''), h('span.dm-sname', 'Bước'), h('span.dm-sfac', 'Hệ số'), h('span.dm-snote', 'Giải thích'), h('span.dm-sval', 'Kết quả')), rows), value: acc };
    };
    const poolSteps = (p) => [
      { name: 'Multiplier [x]', k: p.gear, note: 'Các rổ [x] của gear (Vulnerable / DoT / Elemental): cộng trong rổ, nhân giữa các rổ' },
      { name: 'Additive [+]', k: p.add, note: '1 + tổng mọi dòng "+%" (All Damage, Damage vs …): cộng chung 1 rổ' },
      { name: 'Multiplicative', k: p.ind, note: `${p.nInd} nguồn [x] (aspect, unique, paragon, glyph, charm…): mỗi nguồn nhân riêng (1 + x)` },
      p.vuln !== 1 ? { name: 'Vulnerable', k: p.vuln, note: 'Quái đang Vulnerable: +20%[x]' } : null,
      { name: 'Enemy DR', k: p.dr, note: `Quái endgame tự giảm ${pct(1 - p.dr, 0)} mọi sát thương nhận vào (FORMULA: monster_dr = ${num(1 - p.dr, 2)}) → damage thật trúng quái chỉ còn ${pct(p.dr, 0)}` },
    ].filter(Boolean);
    const baseStart = { name: 'Weapon Damage', fac: '', note: 'Trung bình (min + max) / 2 của vũ khí skill dùng', value: b.weapon };
    const baseSteps = (pctV, note) => [
      { name: 'Skill', k: pctV / 100, note },
      { name: mainName, k: b.main, note: `1 + ${n0(mainVal)} ${mainName} × ${rate * 100}% → số trong tooltip skill` },
    ];
    const hit = table('Hit — 1 đòn, không Crit', baseStart, [...baseSteps(b.hitPct, `${num(b.hitPctBase, 1)}% damage của skill ở rank ${b.rank}` + (b.asK !== 1 ? ` × tốc độ đánh ${num(b.asK, 2)} (Attack Speed tăng damage)` : '')), ...poolSteps(b.poolsHit)]);
    const blocks = [hit.el];
    let dot = null;
    if (b.imbue && b.imbue.applied) {
      const nm = (id) => (P.data().skills[id] || {}).name || id;
      blocks.unshift(h('div.dm-imbue', `Imbued: ${b.imbue.list.map(nm).join(', ')}` + (b.imbue.all ? ' (Spellbound Steel 5 món: áp mọi Imbuement, mọi Upgrade miễn phí)' : b.imbue.shadow ? ' (Spellbound Steel 2 món: Shadow Imbued mặc định)' : ' (trên bar)') + ` · damage type ${b.imbue.elem}`));
    } else if (b.imbue && !b.imbue.imbueable) blocks.unshift(h('div.dm-imbue', 'Skill không Imbueable → không có phần Imbuement'));
    // Overtime: mỗi nguồn 1 bảng riêng, đi từ đúng con số nó dựa vào
    //   "X% of their Base damage" (Poison Imbuement) → Base damage của skill (= Weapon × Skill % × Dex, như bảng Hit) × X% × potency × rổ (DoT bật)
    //   nguồn ghi "N% damage" (Shadow infection, DoT của chính skill) → Weapon × N% × Dex × potency × rổ
    const dotVals = [];
    b.dots.forEach((x) => {
      const pot = (x.potParts || []).map((q) => ({ name: 'Potency', k: q.k, note: q.label }));
      let t;
      if (x.ratio) {
        t = table(`Overtime — ${x.label}`, { name: `Base damage ${b.name}`, fac: '', note: 'Weapon × Skill % × Dex — đúng số ở bảng Hit trước khi nhân rổ', value: b.hitBase },
          [{ name: x.label, k: x.ratio / 100, note: `${num(x.ratio, 0)}% Base damage của skill thành ${esc(x.kind || '')} damage${x.sec ? ` trong ${x.sec}s` : ''}` + (x.imbue ? ` · damage của Imbuement (hệ ${x.imbue}, không nhận dòng "Imbued Skills deal …")` : '') }, ...pot, ...poolSteps(x.pools)]);
      } else {
        t = table(`Overtime — ${x.label}`, baseStart,
          [{ name: x.label, k: x.raw / 100, note: `${num(x.raw, 1)}% damage${x.sec ? ` trong ${x.sec}s` : ''}` },
            { name: mainName, k: b.main, note: `1 + ${n0(mainVal)} ${mainName} × ${rate * 100}%` }, ...pot, ...poolSteps(x.pools)]);
      }
      blocks.push(t.el);
      dotVals.push([x.label, t.value]);
    });
    if (dotVals.length) dot = { value: dotVals.reduce((a, x) => a + x[1], 0) };
    const sum = h('div.dm-fin-row.total', h('span.dm-fin-label', 'Sát thương cuối'),
      h('span.dm-fin-formula', dot ? `Hit ${n0(hit.value)} + ${dotVals.map((x) => `${esc(x[0])} ${n0(x[1])}`).join(' + ')} (không Crit)` : 'Hit (không Crit)'), h('span.dm-fin-val', n0(b.total)));
    return h('div.dm-final', h('div.dm-fin-head', `${b.name} · Rank ${b.rank}`), blocks, sum);
  }
  const xv2 = (x) => '×' + num(x, 2);

  // ======================================================================
  // Card Calculations + dialog Effects / Skills
  // ======================================================================
  function calcCard() {
    const d = P.data();
    return h('div.card.side-card',
      h('div.side-head', h('span.side-ic', '🖩'), 'Calculations'),
      h('div.calc-side',
        h('div.calc-status', `Tính theo FORMULA.md · data ${d ? d.meta.gameVersion : '—'}.`),
        P.lastDmgChange ? h('div.calc-last', { html: `<div>Lần đổi gần nhất (${esc(P.lastDmgChange.what)}):</div>` + P.dmgDiffHtml(P.lastDmgChange.r, 3) }) : null,
        h('div.calc-btns',
          h('button.btn.outline', { onclick: () => openCalc('effects') }, 'Effects'),
          h('button.btn.outline', { onclick: () => openCalc('skills') }, 'Skills'))));
  }

  let calcSkill = null; // skill đang xem ở tab Skills ('ehp' = Effective Health)
  function openCalc(startTab) {
    let tab = startTab;
    const dlg = h('div.dlg.calc-dlg', { role: 'dialog' });
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const wrap = h('div.modal-wrap', { onmousedown: (e) => { if (e.target === wrap) close(); } }, dlg);
    const changed = () => { P.changed('stats'); draw(); };
    const open = new Set(['dmg', 'ehp']); // dòng cây đang mở

    function effects() {
      const ctx = ctxOf();
      const v = P.variant();
      const flag = (k, label) => h('label', h('input', { type: 'checkbox', checked: !!ctx[k], onchange: (e) => { ctx[k] = e.target.checked; changed(); } }), ' ' + label);
      const param = (k, label, opts = {}) => h('label',
        h('span.prm-name', label),
        h('span.prm-val', h('input.input.sm.num', { type: 'number', step: 'any', value: ctx[k] ?? '', placeholder: opts.ph ?? '', style: { width: (opts.w || 80) + 'px' },
          onchange: (e) => { ctx[k] = e.target.value === '' ? null : parseFloat(e.target.value); changed(); } })),
        h('span.prm-hint.muted.sm', opts.hint || ''));
      const group = (title, ...kids) => h('div.set-group', h('div.set-title', title), ...kids);
      const B = P.calc.BUCKETS;
      return h('div.calc-content',
        h('div.calc-reset', h('button.btn.sm', { onclick: () => { const keep = v.calc.skill; v.calc = Object.assign(P.calc.defaultCtx(), { skill: keep }); changed(); } }, 'Reset')),
        group('Player',
          h('div.set-flags', flag('imbued', 'Imbued')),
          h('div.set-params',
            h('label', h('span.prm-name', 'Damage type'), h('span.prm-val', h('select.input.sm', { onchange: (e) => { ctx.dtype = e.target.value; changed(); } },
              h('option', { value: 'auto', selected: ctx.dtype === 'auto' }, 'Physical (mặc định)'),
              P.calc.DAMAGE_TYPES.filter((t) => t !== 'Physical').map((t) => h('option', { value: t, selected: ctx.dtype === t }, t)))),
              h('span.prm-hint.muted.sm', 'vd Poison Imbuement → Poison: bật các dòng "x Poison Damage"')),
            param('overpower', 'Overpower stacks', { w: 60 }),
            h('label', h('span.prm-name', 'Torment'), h('span.prm-val', h('select.input.sm.torment-sel', { onchange: (e) => { ctx.tormentLevel = +e.target.value; changed(); } },
              h('option', { value: 0, selected: P.calc.tormentOf(ctx, P.data()).level === 0 }, 'Không'),
              (P.data().torment || []).map((t) => h('option', { value: t.level, selected: P.calc.tormentOf(ctx, P.data()).level === t.level }, t.name)))),
            h('span.prm-hint.muted.sm', (() => { const t = P.calc.tormentOf(ctx, P.data()); return t.level ? `Ideal Armor +${pct(t.armor)} · Ideal Resistance +${pct(t.res)} → trừ ${pct(t.armor / (1 + t.armor))} Armor, ${pct(t.res / (1 + t.res))} kháng` : 'không trừ Armor / kháng'; })())))),
        group('Distance', h('div.set-flags', flag('close', 'Close'), flag('distant', 'Distant'))),
        group('Enemy',
          h('div.set-flags', flag('vuln', 'Vulnerable'), flag('cc', 'Crowd Controlled'), flag('elite', 'Elite'),
            flag('healthy', 'Healthy'), flag('injured', 'Injured'), flag('dot', 'Đòn Damage Over Time')),
          h('div.set-params', param('monsterDr', 'Monster DR', { w: 60, ph: '0.8', hint: 'quái endgame 0.8 (FORMULA §0)' }))),
        group('Nhập tay (buff, merc, passive…)',
          h('div.muted.sm', 'Giá trị % nhập dạng số phần trăm (vd 25 = 25%).'),
          (v.extras || []).map((e, i) => h('div.affix-row',
            h('input.input', { value: e.label || '', placeholder: 'Ghi chú', onchange: (ev) => { e.label = ev.target.value; changed(); } }),
            h('select.input.sm', { onchange: (ev) => { e.bucket = ev.target.value || null; changed(); } },
              h('option', { value: '' }, '— rổ —'),
              Object.entries(B).filter(([k]) => k !== 'weapon_flat').map(([k, b]) => h('option', { value: k, selected: k === e.bucket }, b.label))),
            h('input.input.sm.num', { type: 'number', step: 'any', value: e.value ?? 0, onchange: (ev) => { e.value = parseFloat(ev.target.value) || 0; changed(); } }),
            h('button.btn.ghost.icon-btn', { onclick: () => { v.extras.splice(i, 1); changed(); } }, '✕'))),
          h('div', h('button.btn.ghost.sm', { onclick: () => { v.extras = v.extras || []; v.extras.push({ id: P.uid(), label: '', bucket: 'misc_mult_list', value: 0 }); changed(); } }, '+ Thêm dòng'))));
    }

    // ---- cây damage (như label_SkillLine của maxroll) ----
    function line(id, label, value, kids, opts = {}) {
      const has = kids && kids.length;
      const isOpen = has && open.has(id);
      return h('div.sk-line' + (has ? '.expandable' : '') + (isOpen ? '.expanded' : ''), { dataset: { id } },
        h('div.sk-head',
          has ? h('div.sk-toggle', { onclick: () => { if (open.has(id)) open.delete(id); else open.add(id); draw(); } }) : null,
          opts.check || null,
          h('div.sk-sv' + (opts.dim ? '.dim' : ''), { title: opts.title || '' },
            h('div.sk-label', { html: label }), h('div.sk-value' + (opts.cls ? '.' + opts.cls : ''), { html: value })),
          opts.cond ? h('span.sk-cond' + (opts.condOn ? '' : '.off'), opts.cond) : null),
        isOpen ? h('div.sk-children', kids) : null);
    }
    function srcLines(res, bucket, filter) {
      const unit = (P.calc.BUCKETS[bucket] || {}).unit;
      return groupSrc(res.src.filter((s) => s.bucket === bucket && (!filter || filter(s)))).map((s) => {
        const flip = () => { flipGroup(s.members, !s.on); changed(); };
        return line('s:' + s.key, `<span class="${srcCls(s.src)}">${esc(s.src)}</span> ${esc(s.nameN)}`, unit === '%' ? '+' + pct(s.value) : bucket === 'skill_rank' ? (s.key === 'rank:tree' ? '' : '+') + s.value : num(s.value, 1), null, {
          dim: !s.on, title: s.text || '', cond: s.cond ? condText(s.cond) : '', condOn: s.auto,
          check: s.manual ? null : h('input.sk-check', { type: 'checkbox', checked: s.on, title: 'Bật / tắt nguồn này', onchange: flip }),
        });
      });
    }
    const multOf = (res, b) => res.src.filter((s) => s.bucket === b && s.on).reduce((m, s) => m * (1 + s.value), 1);
    const sumOf = (res, b, f) => res.src.filter((s) => s.bucket === b && s.on && (!f || f(s))).reduce((m, s) => m + s.value, 0);
    const xPct = (m) => `+${pct(m - 1, 2)}<span class="d4-color-lightgray">[x]</span>`;

    // Cây damage của 1 skill — CÙNG số với section Damage Modifiers (P.calc.skillBreakdown): Hit + từng phần Overtime
    function skillTree(id) {
      const v = P.variant();
      const ctx = ctxOf();
      const res = P.calc.run(v, { skill: id });
      const b = P.calc.skillBreakdown(v, id);
      const { out, inp, sk } = res;
      if (!sk || !b) return h('div.calc-content', h('div.muted', 'Chưa có skill.'));
      const set = (k, val) => { ctx[k] = val; changed(); };
      const rk = P.calc.rankFor(sk.s, v, P.data(), res.rankBonus);
      const rankTxt = `Rank ${b.rank} = ${rk.base} điểm skill tree` + rk.items.map((r) => ` + ${r.n} ${r.label}`).join('');
      const params = h('div.set-group',
        h('div.set-title', h('span.sk-ic', { style: { backgroundImage: P.hasIcon(sk.s.icon) ? `url(${P.iconUrl(sk.s.icon)})` : '' } }), sk.s.name),
        h('div.set-params',
          h('label', h('span.prm-name', 'Damage type'), h('span.prm-val', h('select.input.sm', { onchange: (e) => set('dtype', e.target.value) },
            h('option', { value: 'auto', selected: ctx.dtype === 'auto' }, `Tự động (${res.dtype})`),
            P.calc.DAMAGE_TYPES.map((t) => h('option', { value: t, selected: ctx.dtype === t }, t)))), h('span.prm-hint.muted.sm', 'tự động: Physical, hoặc hệ của Imbuement khi skill đang Imbued'))),
        h('div.muted.sm', rankTxt + ' (theo bảng Skills + đồ / talisman)'),
        h('div.muted.sm', 'Tags: ' + sk.tags.join(', ')));
      const srcOf = (p, buckets, f) => [].concat(...[].concat(buckets).map((bk) => srcLines({ src: p.src }, bk, f)));
      const sumOn = (p, bk) => p.src.filter((x) => x.on && x.bucket === bk).reduce((t, x) => t + x.value, 0);
      // các rổ (thứ tự như Damage Modifiers): Multiplier → Additive → Multiplicative → Vulnerable → Enemy DR
      const poolKids = (pre, p) => [
        line(pre + 'gear', 'Multiplier [x]', xv2(p.gear), GEAR_B.map(([bk, n, note]) => line(pre + bk, n + (note ? ` <span class="d4-color-lightgray">(${esc(note)})</span>` : ''), '+' + pct(sumOn(p, bk)), srcOf(p, bk)))),
        line(pre + 'add', 'Additive [+]', xv2(p.add), srcOf(p, ['dmg_add_list', 'overpower_add'], (x) => x.cond !== 'crit')),
        line(pre + 'ind', 'Multiplicative', xv2(p.ind), srcOf(p, IND_B)),
        line(pre + 'vuln', 'Vulnerable', p.vuln !== 1 ? '×' + num(p.vuln, 2) : '—'),
        line(pre + 'mdr', 'Enemy Damage Reduction', xv2(p.dr) + ` <span class="d4-color-lightgray">(quái giảm ${pct(1 - p.dr, 0)})</span>`),
      ];
      const mainName = P.calc.STAT_NAME[P.calc.MAIN_STAT[P.build.cls] || 'dex'];
      const hitKids = [
        line('type', 'Type', esc(res.dtype)),
        line('wd', 'Weapon Damage', `${num(b.weapon)} <span class="d4-color-lightgray">[${num(inp.weapon_min)} - ${num(inp.weapon_max)}]</span>`, null, { title: res.weapons.map((w) => P.SLOT_LABEL[w.slot] + ': ' + w.type).join(' + ') }),
        line('coef', 'Skill', `${num(b.hitPct, 1)}% <span class="d4-color-lightgray">· Rank ${b.rank}${b.asK !== 1 ? ` · ${num(b.hitPctBase, 1)}% × tốc độ đánh ${num(b.asK, 2)}` : ''}</span>`, srcLines(res, 'skill_rank')),
        line('main', mainName, xv2(b.main), srcLines(res, 'main_stat')),
        ...poolKids('h', b.poolsHit),
      ];
      const dotLines = b.dots.map((x, i) => {
        const kids = x.ratio
          ? [line('ob' + i, `Base damage ${esc(b.name)}`, num(b.hitBase) + ' <span class="d4-color-lightgray">(Weapon × Skill % × ' + esc(mainName) + ')</span>'),
            line('or' + i, esc(x.label), `${num(x.ratio, 0)}% <span class="d4-color-lightgray">Base damage → ${esc(x.kind || '')}${x.sec ? ` trong ${x.sec}s` : ''}</span>`)]
          : [line('ow' + i, 'Weapon Damage', num(b.weapon)), line('or' + i, esc(x.label), num(x.raw, 1) + '%'), line('om' + i, mainName, xv2(b.main))];
        (x.potParts || []).forEach((q, j) => kids.push(line(`op${i}:${j}`, 'Potency · ' + esc(q.label), xv2(q.k))));
        return line('ot' + i, 'Overtime · ' + esc(x.label), num(x.final), [...kids, ...poolKids('o' + i, x.pools)], { cls: 'd4-color-green' });
      });
      // Crit / DPS cho đòn Hit: cùng tỉ lệ với số Hit ở trên
      const k = out.non_crit_damage ? b.hitFinal / out.non_crit_damage : 0;
      const rc = P.calc.resourceCost(sk.s, inp.skill_rank, res);
      const costLine = rc ? line('cost', rc.type + ' Cost', num(rc.value, 1), [
        line('cb', 'Base', num(rc.base, 1)),
        line('ci', 'Resource Cost Increase', '+' + pct(rc.inc), srcLines(res, 'resource_cost_inc')),
        line('cr', 'Resource Cost Reduction', '-' + pct(rc.red), srcLines(res, 'resource_cost_red'))], { cls: 'd4-color-resource' }) : null;
      return h('div.calc-content',
        params,
        h('div.sk-tree',
          costLine,
          line('dmg', 'Hit', num(b.hitFinal), hitKids, { cls: 'd4-color-green' }),
          dotLines,
          line('tot', 'Sát thương cuối', num(b.total) + ` <span class="d4-color-lightgray">(Hit${b.dots.length ? ' + Overtime' : ''}, không Crit)</span>`, null, { cls: 'd4-color-green' }),
          line('cdmg', 'Critical Damage (Hit)', num(out.crit_damage * k), [
            line('cf', 'Critical Factor', '+50%<span class="d4-color-lightgray">[x]</span>'),
            line('cadd', 'Critical Strike Damage [+]', '+' + pct(sumOf(res, 'dmg_add_list', (x) => x.cond === 'crit')), srcLines(res, 'dmg_add_list', (x) => x.cond === 'crit')),
            line('ccc', 'Critical Chance', pct(out.effective_crit_chance, 2), srcLines(res, 'crit_chance'))], { cls: 'd4-color-green' }),
          line('dps', 'Expected DPS (Hit)', num(out.expected_dps * k), [
            line('hit', 'Expected Hit', num(out.expected_hit_damage * k)),
            line('aps', 'Attacks per Second', `${num(out.actual_aps, 2)} <span class="d4-color-lightgray">(base ${num(inp.weapon_base_aps, 2)} · +${pct(out.total_attack_speed_bonus)})</span>`,
              [...srcLines(res, 'as_bucket_1_list'), ...srcLines(res, 'as_bucket_2_list')])], { cls: 'd4-color-green' })));
    }

    function ehpTree() {
      const res = P.calc.run(P.variant());
      const { out, inp } = res;
      return h('div.calc-content', h('div.sk-tree',
        line('ehp', 'Effective Health', num(out.effective_hp), [
          line('life', 'Maximum Life', num(inp.max_life), srcLines(res, 'max_life')),
          line('armor', 'Armor', `${num(inp.total_armor)} <span class="d4-color-lightgray">→ ${pct(out.dr_armor)} DR</span>`, srcLines(res, 'total_armor')),
          line('dr', 'Damage Reduction', pct(out.total_dr), srcLines(res, 'dr_sources_list'))], { cls: 'd4-color-green' })));
    }

    function skills() {
      const v = P.variant();
      const d = P.data();
      const bar = (v.skills.bar || []).filter((id, i, a) => id && d.skills[id] && !d.skills[id].isPassive && a.indexOf(id) === i);
      if (!calcSkill || (calcSkill !== 'ehp' && !bar.includes(calcSkill))) calcSkill = bar.includes(ctxOf().skill) ? ctxOf().skill : bar[0] || 'ehp';
      const slotBtn = (id, name, icon) => h('div.sk-slot' + (calcSkill === id ? '.active' : ''), { onclick: () => { calcSkill = id; if (id !== 'ehp') { ctxOf().skill = id; P.changed('stats'); } draw(); } },
        h('span.sk-ic' + (id === 'ehp' ? '.ehp' : ''), { style: { backgroundImage: icon && P.hasIcon(icon) ? `url(${P.iconUrl(icon)})` : '' } }), h('span', name));
      return [h('div.sk-bar',
        slotBtn('ehp', 'Effective Health', null),
        bar.map((id) => slotBtn(id, d.skills[id].name, d.skills[id].icon))),
      calcSkill === 'ehp' ? ehpTree() : skillTree(calcSkill)];
    }

    function draw() {
      const scroll = dlg.querySelector('.calc-content');
      const top = scroll ? scroll.scrollTop : 0;
      dlg.replaceChildren(
        h('div.dlg-head',
          [['effects', 'Effects'], ['skills', 'Skills']].map(([id, label]) => h('button.dlg-tab' + (tab === id ? '.on' : ''), { 'data-tab': id, onclick: () => { tab = id; draw(); } }, label)),
          h('span.dlg-slot', 'Calculations'),
          h('button.dlg-x', { title: 'Đóng', onclick: close }, '✕')),
        h('div.dlg-body.calc-body', tab === 'effects' ? effects() : skills()));
      const sc = dlg.querySelector('.calc-content');
      if (sc) sc.scrollTop = top;
    }
    draw();
    document.body.append(wrap);
    document.addEventListener('keydown', onKey);
  }

  // ======================================================================
  // Báo sát thương thay đổi THEO RỔ (Weapon, Skill point, Dex, từng rổ Multiplier, Additive, Multiplicative,
  // Vulnerable, Potency…) của skill đang tính + tổng sát thương của skill đó. Không so từng skill với nhau
  // (đổi skill trên bar thì không có % để so — chỉ ghi skill nào vào / ra bar).
  // ======================================================================
  // (Imbuement không tự gây damage: phần Poisoning / infection của nó tính vào skill được Imbue)
  const barSkills = (v) => { const d = P.data(); return (v.skills.bar || []).filter((id, i, a) => id && d.skills[id] && !d.skills[id].isPassive && !/ Imbuement$/.test(d.skills[id].name) && a.indexOf(id) === i); };
  // các rổ của 1 skill: { key: { label, k, flat?, rank? } } — đúng thứ tự bảng Damage Modifiers
  function poolFactors(b) {
    const F = {};
    const mainName = P.calc.STAT_NAME[P.calc.MAIN_STAT[P.build.cls] || 'dex'];
    const sumOn = (p, bk) => p.src.filter((x) => x.on && x.bucket === bk).reduce((t, x) => t + x.value, 0);
    F.wd = { label: 'Weapon Damage', k: b.weapon, flat: true };
    F.skill = { label: `Skill point · ${b.name}`, k: b.hitPct / 100, rank: b.rank };
    F.main = { label: mainName, k: b.main };
    const pool = (pre, lab, p) => {
      GEAR_B.forEach(([bk, n, note]) => { F[pre + bk] = { label: `${lab}Multiplier ${n}` + (bk === 'gear_crit_mult_list' ? ' (chỉ đòn Crit)' : ''), k: 1 + sumOn(p, bk) }; });
      F[pre + 'add'] = { label: lab + 'Additive', k: p.add };
      F[pre + 'ind'] = { label: lab + 'Multiplicative', k: p.ind };
      F[pre + 'vuln'] = { label: lab + 'Vulnerable', k: p.vuln };
      F[pre + 'dr'] = { label: lab + 'Enemy DR', k: p.dr };
    };
    pool('h:', '', b.poolsHit);
    b.dots.forEach((x) => {
      const pre = 'o:' + x.label + ':', lab = `Overtime ${x.label} · `;
      F[pre + 'ratio'] = { label: lab + (x.ratio ? '% Base damage' : '% damage'), k: (x.ratio || x.raw) / 100 };
      F[pre + 'pot'] = { label: lab + 'Potency', k: (x.potParts || []).reduce((m, q) => m * q.k, 1) };
      pool(pre, lab, x.pools);
    });
    return F;
  }
  P.dmgNow = (v) => {
    v = v || P.variant();
    const all = {};
    barSkills(v).forEach((id) => { const b = P.calc.skillBreakdown(v, id); if (b) all[id] = { name: b.name, total: b.total, rank: b.rank }; });
    const cur = P.calc.skillBreakdown(v);
    return { id: cur ? cur.id : null, name: cur ? cur.name : '', total: cur ? cur.total : 0, F: cur ? poolFactors(cur) : {}, all, bar: barSkills(v) };
  };
  P.dmgPct = (now, before) => (before ? (now / before - 1) * 100 : 0);
  // < 1%: 3 số lẻ (vd +5 Dex: +0.130% → +0.125% khi Dex cao dần)
  P.fmtPct = (x) => (Math.abs(x) < 0.0005 ? '±0%' : (x > 0 ? '+' : '') + x.toFixed(Math.abs(x) < 1 ? 3 : 2) + '%');
  const pctCls = (x) => (Math.abs(x) < 0.0005 ? '' : x > 0 ? 'up' : 'down');
  const kTxt = (f, k) => (f.flat ? Math.round(k).toLocaleString('en-US') : '×' + (Math.abs(k) < 10 ? k.toFixed(3) : num(k, 2)));
  // so 2 lần đo → { total, switched, pools: [{ label, txt, x }], ranks, barAdd, barDel }
  P.dmgDiff = (A, B) => {
    const d = P.data(), nm = (id) => (d.skills[id] || {}).name || id;
    const r = { pools: [], ranks: [], barAdd: B.bar.filter((id) => !A.bar.includes(id)).map(nm), barDel: A.bar.filter((id) => !B.bar.includes(id)).map(nm) };
    if (A.id && A.id === B.id) {
      if (Math.abs(A.total - B.total) > 1e-6) r.total = { name: B.name, from: A.total, to: B.total, x: P.dmgPct(B.total, A.total) };
      const keys = [...new Set([...Object.keys(A.F), ...Object.keys(B.F)])];
      const ch = keys.map((k) => ({ k, a: A.F[k], b: B.F[k] })).filter((q) => q.a && q.b && Math.abs(q.a.k - q.b.k) > 1e-9 || !!q.a !== !!q.b);
      const used = new Set();
      ch.forEach((q) => {
        if (used.has(q.k)) return;
        const f = q.b || q.a;
        if (!q.a || !q.b) { r.pools.push({ label: f.label, txt: q.b ? 'mới' : 'bỏ', x: 0 }); return; }
        // cùng 1 rổ đổi y hệt ở Hit và Overtime → gộp 1 dòng
        let label = f.label;
        if (/^h:/.test(q.k)) {
          const tail = q.k.slice(2), same = ch.filter((o) => o.k !== q.k && o.a && o.b && o.k.endsWith(':' + tail) && /^o:/.test(o.k) && Math.abs(o.a.k - q.a.k) < 1e-9 && Math.abs(o.b.k - q.b.k) < 1e-9);
          if (same.length) { same.forEach((o) => used.add(o.k)); label += ' (Hit + Overtime)'; }
        }
        const rk = f.rank != null && q.a.rank !== q.b.rank ? ` · Rank ${q.a.rank} → ${q.b.rank}` : '';
        r.pools.push({ label, txt: `${kTxt(f, q.a.k)} → ${kTxt(f, q.b.k)}${rk}`, x: P.dmgPct(q.b.k, q.a.k) });
      });
    } else if (A.id !== B.id && (A.id || B.id)) r.switched = { from: A.name, to: B.name };
    // skill point của skill KHÁC trên bar (skill đang tính đã nằm trong rổ "Skill point")
    Object.keys(B.all).forEach((id) => {
      const a = A.all[id], b = B.all[id];
      if (!a || id === B.id || a.rank === b.rank) return;
      r.ranks.push({ name: b.name, txt: `Rank ${a.rank} → ${b.rank}`, x: P.dmgPct(b.total, a.total) });
    });
    r.empty = !r.total && !r.pools.length && !r.ranks.length && !r.barAdd.length && !r.barDel.length && !r.switched;
    return r;
  };
  // HTML: "Barrage +0.125% · Dexterity ×4.231 → ×4.236 +0.130% · …"; max = số dòng rổ tối đa
  P.dmgDiffHtml = (r, max = 6) => {
    const c = (x) => pctCls(x);
    const out = [];
    if (r.total) out.push(`<span class="dd-tot">${P.esc(r.total.name)}: ${Math.round(r.total.from).toLocaleString('en-US')} → ${Math.round(r.total.to).toLocaleString('en-US')} <b class="${c(r.total.x)}">${P.fmtPct(r.total.x)}</b></span>`);
    if (r.switched) out.push(`Skill đang tính: ${P.esc(r.switched.from || '—')} → ${P.esc(r.switched.to || '—')}`);
    r.pools.slice(0, max).forEach((q) => out.push(`${P.esc(q.label)} ${q.txt}${q.x ? ` <b class="${c(q.x)}">${P.fmtPct(q.x)}</b>` : ''}`));
    if (r.pools.length > max) out.push(`+${r.pools.length - max} rổ khác`);
    r.ranks.forEach((q) => out.push(`Skill point · ${P.esc(q.name)} ${q.txt} <b class="${c(q.x)}">${P.fmtPct(q.x)}</b>`));
    if (r.barAdd.length) out.push('Thêm vào bar: ' + r.barAdd.map(P.esc).join(', '));
    if (r.barDel.length) out.push('Bỏ khỏi bar: ' + r.barDel.map(P.esc).join(', '));
    return out.map((x) => `<span class="dd-part">${x}</span>`).join('');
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
    const chip = h('div.dmg-chip', { html: `<div class="dd-what">${P.esc(WHAT[what] || what)}</div>` + P.dmgDiffHtml(r, 4) });
    document.body.append(chip);
    requestAnimationFrame(() => chip.classList.add('show'));
    setTimeout(() => { chip.classList.remove('show'); setTimeout(() => chip.remove(), 300); }, 4500);
  };

  P.sideStats = statsCard;
  P.renderDmgMods = (el) => { el.replaceChildren(dmgSection(P.calc.run(P.variant()))); };
  P.calcCard = calcCard;
  P.openCalc = openCalc;
  P.statsSheet = { parseLine, statNames, gather };
})(window.P);
