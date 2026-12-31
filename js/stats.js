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
  const COND_LABEL = { crit: 'khi Crit', vuln: 'Vulnerable', dot: 'DoT', close: 'Close', distant: 'Distant', cc: 'Crowd Controlled', elite: 'Elite', healthy: 'Healthy', injured: 'Injured', other: 'điều kiện khác' };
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
    .map((s) => ({ src: s.src, label: s.src === 'Base' || s.src === 'Paragon' || s.src === 'Glyph' ? s.src : s.label, value: s.value }));

  // tooltip kiểu maxroll (d4t-HeroDetailsTooltip)
  function heroTip(title, value, desc, groups) {
    const val = (e, unit) => (unit === '%' ? pct(e.value) : num(e.value, Math.abs(e.value) < 10 && e.value % 1 ? 1 : 0));
    const li = (e, unit) => `<li><span class="${srcCls(e.src)}">${esc(e.label)}</span>: <span class="${e.src === 'Base' || e.src === 'Level' ? 'd4-color-lightgray' : 'd4-color-green'}">${val(e, unit)}</span></li>`;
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
  function genericRow(name, o) {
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
    return statRow(name, shown, () => heroTip(name, shown, null, [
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
    const armorRow = () => statRow('Armor', num(inp.total_armor), () => heroTip('Armor', num(inp.total_armor),
      [`Giảm sát thương nhận vào <span class="d4-color-number">${pct(out.dr_armor)}</span> (cap 1,000 · trừ Torment ${num(inp.torment_armor_penalty)})`],
      [{ title: 'Sum', total: num(inp.total_armor), unit: 'flat', items: calcEntries(res, 'total_armor') }]));
    const resist = [armorRow(), ...ELEM.map((e) => genericRow(e + ' Resistance', take(e + ' Resistance')))];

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
    ['Critical Strike Damage', 'Vulnerable Damage', 'All Damage', 'Damage Over Time'].forEach((n) => { const o = take(n); o.pctStat = true; offensive.push(genericRow(n, o)); });
    const rest = (re) => Object.keys(S).filter((n) => !used.has(n) && re(n)).sort();
    rest((n) => /^Damage with /.test(n)).forEach((n) => offensive.push(genericRow(n, take(n))));
    rest((n) => /^Damage vs /.test(n)).forEach((n) => offensive.push(genericRow(n, take(n))));
    rest((n) => OFF_RE.test(n) && !DEF_RE.test(n)).forEach((n) => offensive.push(genericRow(n, take(n))));

    // ---- Defensive ----
    const lifeInc = take('Maximum Life').inc;
    take('Damage Reduction');
    const drOn = res.src.filter((s) => s.bucket === 'dr_sources_list' && s.on);
    const defensive = [
      statRow('Maximum Life', num(inp.max_life), () => heroTip('Maximum Life', num(inp.max_life),
        ['If you lose all your Life, you die.'],
        [{ title: 'Sum', total: num(inp.max_life), unit: 'flat', items: calcEntries(res, 'max_life') },
          { title: 'Increased <span class="d4-color-lightgray">(FORMULA chưa tính)</span>', total: '+' + pct(sumV(lifeInc)), unit: '%', items: lifeInc }])),
      armorRow(),
      statRow('All Damage Reduction', pct(out.total_dr), () => heroTip('All Damage Reduction', pct(out.total_dr),
        [`Từ Armor <span class="d4-color-number">${pct(out.dr_armor)}</span>, nhân tiếp từng nguồn Damage Reduction`],
        [{ title: 'Damage Reduction', total: pct(1 - drOn.reduce((m, s) => m * (1 - s.value), 1)), unit: '%', items: calcEntries(res, 'dr_sources_list') }]), !out.total_dr),
    ];
    rest((n) => DEF_RE.test(n)).forEach((n) => defensive.push(genericRow(n, take(n))));

    // ---- Utility: phần còn lại ----
    const utility = rest(() => true).map((n) => genericRow(n, take(n)));

    const sec = (title, rows) => (rows.length ? h('div.st-sec', h('h3', title), h('ul', rows)) : null);
    return h('div.card.side-card.stats-card',
      h('div.side-head', h('span.side-ic', '📊'), 'Stats'),
      h('div.st-list',
        h('div.st-version', h('span', 'Game version'), h('span', d ? d.meta.gameVersion : '—')),
        sec('Core Stats', core), sec('Resistances', resist), sec('Offensive', offensive), sec('Defensive', defensive), sec('Utility', utility)));
  }

  // ======================================================================
  // Card Calculations + dialog Effects / Skills
  // ======================================================================
  function calcCard() {
    const d = P.data();
    return h('div.card.side-card',
      h('div.side-head', h('span.side-ic', '🖩'), 'Calculations'),
      h('div.calc-side',
        h('div.calc-status', `Tính theo FORMULA.md · data ${d ? d.meta.gameVersion : '—'}.`),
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
            param('overpower', 'Overpower stacks', { w: 60 }),
            param('torment', 'Torment armor penalty', { hint: 'Armor bị trừ theo bậc Torment' }))),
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
      const ctx = ctxOf();
      const unit = (P.calc.BUCKETS[bucket] || {}).unit;
      return res.src.filter((s) => s.bucket === bucket && (!filter || filter(s))).map((s) => {
        const flip = () => {
          const want = !s.on;
          delete ctx.off[s.key]; delete ctx.on[s.key];
          if (want !== s.auto) (want ? ctx.on : ctx.off)[s.key] = true;
          changed();
        };
        return line('s:' + s.key, `<span class="${srcCls(s.src)}">${esc(s.src)}</span> ${esc(s.label)}`, unit === '%' ? '+' + pct(s.value) : num(s.value, 1), null, {
          dim: !s.on, title: s.text || '', cond: s.cond ? condText(s.cond) : '', condOn: s.auto,
          check: s.manual ? null : h('input.sk-check', { type: 'checkbox', checked: s.on, title: 'Bật / tắt nguồn này', onchange: flip }),
        });
      });
    }
    const multOf = (res, b) => res.src.filter((s) => s.bucket === b && s.on).reduce((m, s) => m * (1 + s.value), 1);
    const sumOf = (res, b, f) => res.src.filter((s) => s.bucket === b && s.on && (!f || f(s))).reduce((m, s) => m + s.value, 0);
    const xPct = (m) => `+${pct(m - 1, 2)}<span class="d4-color-lightgray">[x]</span>`;

    function skillTree(id) {
      const v = P.variant();
      const ctx = ctxOf();
      const res = P.calc.run(v, { skill: id });
      const { out, inp, sk } = res;
      if (!sk) return h('div.calc-content', h('div.muted', 'Chưa có skill.'));
      const set = (k, val) => { ctx[k] = val; changed(); };
      const gearB = ['gear_crit_mult_list', 'gear_vuln_mult_list', 'gear_dot_mult_list', 'gear_elem_mult_list'];
      const indB = ['aspect_mult_list', 'unique_mult_list', 'paragon_mult_list', 'glyph_mult_list', 'passive_mult_list', 'charm_mult_list', 'misc_mult_list'];
      const bucketLine = (b) => line('b:' + b, P.calc.BUCKETS[b].label, xPct(multOf(res, b)), srcLines(res, b));
      const params = h('div.set-group',
        h('div.set-title', h('span.sk-ic', { style: { backgroundImage: P.hasIcon(sk.s.icon) ? `url(${P.iconUrl(sk.s.icon)})` : '' } }), sk.s.name),
        h('div.set-params',
          h('label', h('span.prm-name', 'Damage type'), h('span.prm-val', h('select.input.sm', { onchange: (e) => set('dtype', e.target.value) },
            h('option', { value: 'auto', selected: ctx.dtype === 'auto' }, 'Physical (mặc định)'),
            P.calc.DAMAGE_TYPES.filter((t) => t !== 'Physical').map((t) => h('option', { value: t, selected: ctx.dtype === t }, t)))), h('span')),
          h('label', h('span.prm-name', 'base_skill_pct %'), h('span.prm-val', h('input.input.sm.num', { type: 'number', step: 'any', value: ctx.pct ?? '', placeholder: num(sk.pct * 100, 1), style: { width: '80px' }, onchange: (e) => set('pct', e.target.value === '' ? null : parseFloat(e.target.value)) })), h('span.prm-hint.muted.sm', ctx.pct != null ? 'nhập tay' : sk.pctFrom)),
          h('label', h('span.prm-name', 'skill_rank'), h('span.prm-val', h('input.input.sm.num', { type: 'number', step: 'any', value: ctx.rank ?? '', placeholder: String(inp.skill_rank), style: { width: '60px' }, onchange: (e) => set('rank', e.target.value === '' ? null : parseFloat(e.target.value)) })), h('span'))),
        h('div.muted.sm', 'Tags: ' + sk.tags.join(', ')));
      const dmgKids = [
        line('type', 'Type', esc(res.dtype)),
        line('wd', 'Weapon Damage', `${num(out.weapon_avg_damage)} <span class="d4-color-lightgray">[${num(inp.weapon_min)} - ${num(inp.weapon_max)}]</span>`, null, { title: res.weapons.map((w) => P.SLOT_LABEL[w.slot] + ': ' + w.type).join(' + ') }),
        line('coef', 'Skill Coefficient', `${num(inp.base_skill_pct * 100, 1)}% <span class="d4-color-lightgray">· rank ${inp.skill_rank} → ×${num(out.skill_multiplier, 3)}</span>`, srcLines(res, 'skill_rank')),
        line('main', 'Main Stat', xPct(out.main_stat_multiplier), srcLines(res, 'main_stat')),
        line('crit', 'Critical Chance', pct(out.effective_crit_chance, 2), srcLines(res, 'crit_chance')),
        line('add', 'Additive Modifiers', xPct(out.additive_bucket_multiplier), srcLines(res, 'dmg_add_list', (s) => s.cond !== 'crit')),
        line('gear', 'Gear Affix Modifiers', xPct(out.gear_affix_multiplier), gearB.map(bucketLine)),
        line('ind', 'Multiplicative Modifiers', xPct(out.independent_multiplier), indB.map(bucketLine)),
        line('vuln', 'Vulnerable', inp.is_vuln ? '+20%<span class="d4-color-lightgray">[x]</span>' : '—'),
        line('mdr', 'Enemy Damage Reduction', `-${pct(inp.monster_dr, 0)}<span class="d4-color-lightgray">[x]</span>`),
      ];
      if (inp.overpower_stacks) dmgKids.push(line('op', 'Overpower', `${inp.overpower_stacks} stack`, srcLines(res, 'overpower_add')));
      return h('div.calc-content',
        params,
        h('div.sk-tree',
          line('dmg', 'Damage', num(out.non_crit_damage), dmgKids, { cls: 'd4-color-green' }),
          line('cdmg', 'Critical Damage', num(out.crit_damage), [
            line('cf', 'Critical Factor', '+50%<span class="d4-color-lightgray">[x]</span>'),
            line('cadd', 'Critical Strike Damage [+]', '+' + pct(sumOf(res, 'dmg_add_list', (s) => s.cond === 'crit')), srcLines(res, 'dmg_add_list', (s) => s.cond === 'crit'))], { cls: 'd4-color-green' }),
          line('dps', 'Expected DPS', num(out.expected_dps), [
            line('hit', 'Expected Hit', num(out.expected_hit_damage)),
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

  P.sideStats = statsCard;
  P.calcCard = calcCard;
  P.openCalc = openCalc;
  P.statsSheet = { parseLine, statNames, gather };
})(window.P);
