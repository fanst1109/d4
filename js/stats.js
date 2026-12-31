/* stats.js — section "Stats": damage / DPS / EHP theo FORMULA.md, bảng nguồn theo rổ (bật/tắt từng nguồn),
 * dòng nhập tay (charm, buff, merc…). Logic tính nằm hết ở js/calc.js. */
(function (P) {
  'use strict';
  const { h } = P;

  const num = (x, d = 0) => (Number.isFinite(x) ? x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '∞');
  const pct = (x, d = 1) => num(x * 100, d) + '%';
  const mult = (x) => '×' + num(x, 3);
  const COND_LABEL = { crit: 'khi Crit', vuln: 'Vulnerable', dot: 'DoT', close: 'Close', distant: 'Distant', cc: 'Crowd Controlled', elite: 'Elite', healthy: 'Healthy', injured: 'Injured', other: 'điều kiện khác' };
  const condText = (c) => (!c ? '' : c.split('&').map((x) => (/^(type|tag|types|tags|skill):/.test(x) ? x.replace(/^\w+:/, '').replace(/,/g, '/') : COND_LABEL[x] || x)).join(' · '));

  P.renderStats = function renderStats(root) {
    const v = P.variant();
    v.calc = Object.assign(P.calc.defaultCtx(), v.calc || {});
    const ctx = v.calc;
    const res = P.calc.run(v);
    const { out, inp, sk, src } = res;
    const d = P.data();
    const set = (k, val) => { ctx[k] = val; P.changed('stats'); };

    // ---- điều kiện ----
    const skills = (v.skills.bar || []).filter((id, i, a) => id && d.skills[id] && !d.skills[id].isPassive && a.indexOf(id) === i);
    const toggle = (k, label) => h('label.chip-toggle' + (ctx[k] ? '.on' : ''), h('input', { type: 'checkbox', checked: !!ctx[k], onchange: (e) => set(k, e.target.checked) }), label);
    const field = (label, input) => h('label.calc-field', h('span', label), input);
    const numIn = (k, opts = {}) => h('input.input.sm.num', { type: 'number', step: 'any', value: ctx[k] ?? '', placeholder: opts.ph ?? '', style: { width: (opts.w || 80) + 'px' },
      onchange: (e) => set(k, e.target.value === '' ? null : parseFloat(e.target.value)) });

    const controls = h('div.panel.calc-ctl',
      h('h4', 'Điều kiện tính'),
      h('div.calc-row',
        field('Skill', h('select.input.sm', { onchange: (e) => set('skill', e.target.value || null) },
          skills.length ? skills.map((id) => h('option', { value: id, selected: sk && sk.id === id }, d.skills[id].name)) : h('option', { value: '' }, '— chọn skill ở skill bar —'))),
        field('Damage type', h('select.input.sm', { onchange: (e) => set('dtype', e.target.value) },
          h('option', { value: 'auto', selected: ctx.dtype === 'auto' }, 'Physical (mặc định)'),
          P.calc.DAMAGE_TYPES.filter((t) => t !== 'Physical').map((t) => h('option', { value: t, selected: ctx.dtype === t }, t)))),
        field('base_skill_pct %', numIn('pct', { ph: sk ? num(sk.pct * 100, 1) : '' })),
        field('skill_rank', numIn('rank', { ph: String(inp.skill_rank), w: 60 })),
        field('Overpower stacks', numIn('overpower', { w: 60 })),
        field('monster_dr', numIn('monsterDr', { w: 60 })),
        field('Torment armor penalty', numIn('torment'))),
      h('div.calc-row',
        toggle('vuln', 'Vulnerable'), toggle('dot', 'DoT'), toggle('close', 'Close'), toggle('distant', 'Distant'),
        toggle('cc', 'Crowd Controlled'), toggle('elite', 'Elite'), toggle('healthy', 'Healthy'), toggle('injured', 'Injured'), toggle('imbued', 'Imbued')),
      sk ? h('div.muted.sm', `${sk.s.name}: base_skill_pct ${num(inp.base_skill_pct * 100, 1)}% (${ctx.pct != null ? 'nhập tay' : sk.pctFrom}) · tags: ${sk.tags.join(', ')}`) : null);

    // ---- kết quả §7 ----
    const card = (label, value, sub) => h('div.calc-card', h('div.lbl', label), h('div.val', value), sub ? h('div.sub', sub) : null);
    const results = h('div.panel',
      h('h4', 'Kết quả (FORMULA.md §7)'),
      h('div.calc-cards',
        card('1 hit — không Crit' + (inp.is_vuln ? ', Vulnerable' : ''), num(out.non_crit_damage)),
        card('1 hit — Crit' + (inp.is_vuln ? ' & Vulnerable' : ''), num(out.crit_damage)),
        card('Expected DPS', num(out.expected_dps), `crit ${pct(out.effective_crit_chance)} · ${num(out.actual_aps, 2)} APS`),
        card('Effective HP', num(out.effective_hp), `Total DR ${pct(out.total_dr)}`)),
      h('table.tbl.calc-mult', h('tbody',
        [['Weapon avg damage', num(out.weapon_avg_damage, 1), `min ${num(inp.weapon_min)} – max ${num(inp.weapon_max)} · ${res.weapons.map((w) => w.type).join(' + ') || 'chưa có vũ khí'}`],
          ['Skill multiplier', mult(out.skill_multiplier), `base ${num(inp.base_skill_pct * 100, 1)}% · rank ${inp.skill_rank}`],
          ['Main Stat multiplier', mult(out.main_stat_multiplier), `${num(inp.main_stat, 0)} × ${out.main_stat_rate}`],
          ['Additive [+]', mult(out.additive_bucket_multiplier), out.additive_bucket_multiplier_crit ? `đòn Crit: ${mult(out.additive_bucket_multiplier_crit)}` : `${inp.dmg_add_list.length} nguồn`],
          ['Gear Affix [x]', mult(out.gear_affix_multiplier), `crit ${mult(out.gear_crit_bucket)} · vuln ${mult(out.gear_vuln_bucket)} · DoT ${mult(out.gear_dot_bucket)} · elem/all ${mult(out.gear_elem_bucket)}`],
          ['Independent [x]', mult(out.independent_multiplier), 'aspect · unique · paragon · glyph · passive · charm · misc'],
          ['Crit / Vulnerable', `×1.5 / ×${inp.is_vuln ? 1.2 : 1}`, 'base_crit_factor (đòn Crit) / base_vuln_factor'],
          ['Monster DR', '×' + num(1 - inp.monster_dr, 2), 'quái endgame 80%'],
          ['Attack Speed', '+' + pct(out.total_attack_speed_bonus), `bucket 1 ${pct(Math.min(inp.as_bucket_1_list.reduce((s, x) => s + x, 0), 1))} · bucket 2 ${pct(Math.min(inp.as_bucket_2_list.reduce((s, x) => s + x, 0), 1))}`],
          ['Armor / DR armor', num(inp.total_armor) + ' / ' + pct(out.dr_armor), `cap 1000 · trừ Torment ${num(inp.torment_armor_penalty)}`],
          ['Maximum Life', num(inp.max_life), 'base 400 + gear'],
        ].map(([a, b, c]) => h('tr', h('td', a), h('td.num.big', b), h('td.muted.sm', c))))));

    // ---- nguồn theo rổ ----
    const groups = {};
    src.filter((s) => !s.manual).forEach((s) => { (groups[s.bucket] = groups[s.bucket] || []).push(s); });
    const B = P.calc.BUCKETS;
    const fmtV = (s) => (B[s.bucket] && B[s.bucket].unit === '%' ? pct(s.value, 1) : num(s.value, 1));
    const flip = (s) => {
      const want = !s.on;
      delete ctx.off[s.key]; delete ctx.on[s.key];
      if (want !== s.auto) (want ? ctx.on : ctx.off)[s.key] = true;
      P.changed('stats');
    };
    const sources = h('div.panel',
      h('h4', 'Nguồn theo rổ (bật / tắt từng dòng)'),
      h('div.muted.sm', 'Tự đọc từ gear, aspect, unique, gem, paragon, glyph. Dòng có điều kiện chưa rõ để tắt sẵn — bật nếu điều kiện thỏa.'),
      Object.keys(B).filter((b) => groups[b]).map((b) => {
        const rows = groups[b];
        const on = rows.filter((s) => s.on);
        const tot = on.reduce((x, s) => x + s.value, 0);
        return h('details.src', { open: rows.length <= 8 },
          h('summary', B[b].label, h('code.sm', ' ' + b), h('span.muted', ` (${on.length}/${rows.length}) `), h('b', B[b].unit === '%' ? pct(tot, 1) : num(tot, 1))),
          h('table.tbl.sm', h('tbody', rows.map((s) => h('tr' + (s.on ? '' : '.dim'),
            h('td', h('input', { type: 'checkbox', checked: s.on, onchange: () => flip(s) })),
            h('td', h('span.src-tag', s.src)),
            h('td', h('div', s.label), s.text ? h('div.muted.sm', s.text.length > 140 ? s.text.slice(0, 140) + '…' : s.text) : null),
            h('td.sm', s.cond ? h('span.cond' + (s.auto ? '' : '.off'), condText(s.cond)) : ''),
            h('td.num', fmtV(s)))))));
      }));

    // ---- nhập tay ----
    const extras = h('div.panel',
      h('h4', 'Nhập tay (charm, buff, merc, passive…)'),
      h('div.muted.sm', 'Giá trị % nhập dạng số phần trăm (vd 25 = 25%).'),
      h('div.extras', (v.extras || []).map((e, i) => h('div.affix-row',
        h('input.input', { value: e.label || '', placeholder: 'Ghi chú', onchange: (ev) => { e.label = ev.target.value; P.changed('stats'); } }),
        h('select.input.sm', { onchange: (ev) => { e.bucket = ev.target.value || null; P.changed('stats'); } },
          h('option', { value: '' }, '— rổ —'),
          Object.entries(B).filter(([k]) => k !== 'weapon_flat').map(([k, b]) => h('option', { value: k, selected: k === e.bucket }, b.label))),
        h('input.input.sm.num', { type: 'number', step: 'any', value: e.value ?? 0, onchange: (ev) => { e.value = parseFloat(ev.target.value) || 0; P.changed('stats'); } }),
        h('button.btn.ghost.icon-btn', { onclick: () => { v.extras.splice(i, 1); P.changed('stats'); } }, '✕'))),
        h('button.btn.ghost.sm', { onclick: () => { v.extras.push({ id: P.uid(), label: '', bucket: 'misc_mult_list', value: 0 }); P.changed('stats'); } }, '+ Thêm dòng')));

    root.replaceChildren(h('div.stats-layout',
      h('div.col', controls, results, extras),
      h('div.col', sources)));
  };
})(window.P);
