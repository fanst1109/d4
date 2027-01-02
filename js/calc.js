/* calc.js — TOÀN BỘ logic tính toán. Nguồn chuẩn: FORMULA.md (Season 16 · 3.3.0).
 *
 *   formula(inp)   ← FORMULA.md §3–§5 nguyên văn (input/output đặt tên y như file) — test bằng §8
 *   collect(v)     ← FORMULA.md §6: gom nguồn từ gear / aspect / unique / gem / paragon / glyph / nhập tay
 *                    vào đúng các list (dmg_add_list, gear_*_mult_list, aspect_mult_list…)
 *   classify()     ← đọc text dòng affix/aspect để biết thuộc rổ nào + điều kiện (crit, vulnerable, close…)
 *   itemLines()    ← giá trị dòng item: Greater / Quality / 2H (kiểm chứng tooltip maxroll)
 *
 * Mỗi nguồn tự nhận diện đều tắt/bật được ở bảng Stats (v.calc.off[key]) — text game nhiều điều kiện,
 * planner không tự đoán: điều kiện chưa rõ → mặc định TẮT, người dùng bật nếu thỏa.
 */
(function (P) {
  'use strict';

  // FORMULA.md §2 — base stat Level 70
  // Mọi con số / bảng đổi theo version game: js/rules/<major.minor>.js
  const R = P.rules, { RUNE_FX, COMMON_FX, NOTES } = R;
  const BASE_LIFE = R.baseLife;
  const BASE_CRIT = R.baseCrit;          // base Critical Strike Chance
  // số liệu + cơ chế riêng từng class: js/classes/<class>.js
  const byClass = (k) => Object.fromEntries(Object.entries(P.CLASS).map(([id, c]) => [id, c[k]]));
  const CLASS_RESOURCE = byClass('resource'), BASE_STATS = byClass('baseStats'), MAIN_STAT = byClass('mainStat');
  const clsDef = () => P.CLASS[P.build.cls] || {};
  const isImbue = (id) => !!clsDef().imbue && clsDef().imbue.ids.includes(id);
  const BASE_SKILL = 'Base Skill'; // tên chung của skill đang tính (mọi class)
  const STAT_NAME = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence', wil: 'Willpower' };
  // §5: DR = scalar × (1 − 1 / (1 + giá trị / damping)) — data meta.defense (GameBalance/LevelScaling, level 70)
  const DEFENSE_DEFAULT = R.defense;
  const defenseOf = (data) => Object.assign({}, DEFENSE_DEFAULT, (data && data.meta && data.meta.defense) || {});
  const drCurve = (x, scalar, damping) => (x > 0 ? scalar * (1 - 1 / (1 + x / damping)) : 0);
  const armorDR = (armor, def = DEFENSE_DEFAULT) => drCurve(armor, def.armorScalar, def.armorDamping);
  const resDR = (res, def = DEFENSE_DEFAULT) => drCurve(res, def.resScalar, def.resDamping);
  const MONSTER_DR = R.monsterDr;        // §0 / §1
  const CRIT_FACTOR = R.critFactor;      // §4.1
  const OVERPOWER_PER_STACK = R.overpowerPerStack; // §4.2
  const VULN_FACTOR = R.vulnFactor;      // §4.2

  const runesOf = (g, data) => (g.gems || []).map((id) => id && (data.runes || {})[id]).filter(Boolean);
  function runewordOf(g, data) {
    const rs = runesOf(g, data);
    const c = rs.find((r) => r.kind === 'condition'), e = rs.find((r) => r.kind === 'effect');
    return c && e ? { c, e } : null;
  }

  // Tên các list (rổ) đúng như FORMULA.md §1
  const BUCKETS = {
    weapon_flat: { label: '+Weapon Damage', unit: 'flat' },
    main_stat: { label: 'Main Stat', unit: 'flat' },
    main_stat_pct: { label: 'Main Stat %', unit: '%' },
    skill_rank: { label: 'Skill Rank', unit: 'flat' },
    crit_chance: { label: 'Critical Strike Chance', unit: '%' },
    as_bucket_1_list: { label: 'Attack Speed (nhóm 1)', unit: '%' },
    as_bucket_2_list: { label: 'Cast Speed (nhóm 2)', unit: '%' },
    dmg_add_list: { label: 'Additive [+]', unit: '%' },
    overpower_add: { label: '[+] mỗi Overpower stack', unit: '%' },
    overpower_base: { label: 'Overpower [+] (15% × số stack)', unit: '%' }, // chỉ để hiển thị: formula() tự cộng phần gốc này
    gear_crit_mult_list: { label: 'Gear Crit Damage [x]', unit: '%' },
    gear_vuln_mult_list: { label: 'Gear Vulnerable Damage [x]', unit: '%' },
    gear_dot_mult_list: { label: 'Gear DoT Damage [x]', unit: '%' },
    gear_elem_mult_list: { label: 'Gear Elemental/All [x]', unit: '%' },
    aspect_mult_list: { label: 'Aspect [x]', unit: '%' },
    unique_mult_list: { label: 'Unique [x]', unit: '%' },
    paragon_mult_list: { label: 'Paragon Legendary Node [x]', unit: '%' },
    glyph_mult_list: { label: 'Glyph [x]', unit: '%' },
    passive_mult_list: { label: 'Skill Passive [x]', unit: '%' },
    charm_mult_list: { label: 'Set Charm / Talisman [x]', unit: '%' },
    misc_mult_list: { label: 'Misc (Merc/Ultimate/Buff) [x]', unit: '%' },
    total_armor: { label: 'Armor', unit: 'flat' },
    max_life: { label: 'Maximum Life', unit: 'flat' },
    life_pct: { label: 'Maximum Life %', unit: '%' },
    armor_pct: { label: 'Total Armor %', unit: '%' },
    dr_sources_list: { label: 'Damage Reduction', unit: '%' },
    resource_cost_inc: { label: 'Resource Cost Increase', unit: '%' },
    crit_ind_list: { label: 'Critical Strike Damage [x] (chỉ đòn Crit)', unit: '%' },
    imbue_potency_list: { label: 'Imbuement Potency [x]', unit: '%' },
    imbue_potency_add: { label: 'Imbuement Potency [+]', unit: '%' },
    resource_cost_red: { label: 'Resource Cost Reduction', unit: '%' },
    resolve_stack: { label: 'Resolve tối đa (stack)', unit: 'flat' },
    // card Stats, không vào damage (FORMULA §6.4d)
    res_regen: { label: 'Resource Regeneration mỗi giây', unit: 'flat' },
    res_regen_pct: { label: 'Resource Regeneration %', unit: '%' },
    res_gen: { label: 'Resource Generation', unit: '%' },
    res_gain: { label: 'Resource Generation (không gồm Regeneration)', unit: '%' },
  };
  const DAMAGE_TYPES = ['Physical', 'Poison', 'Cold', 'Shadow', 'Fire', 'Lightning', 'Holy'];

  const plainBr = (html) => {
    const s = P.plain(String(html || '').replace(/<br\s*\/?>/gi, ' '));
    if (/<br/i.test(html)) { if (RAW.size > 4000) RAW.clear(); RAW.set(s, html); }
    return s;
  };
  // các dòng của 1 mô tả để hiện trong tooltip: nhận HTML, hoặc chữ đã qua plainBr (tra lại chỗ xuống dòng). Dòng bắt đầu bằng • = gạch đầu dòng
  const RAW = new Map();
  const textLines = (s) => String(RAW.get(s) || s || '').split(/<br\s*\/?>|(?=•)/i).map((x) => P.plain(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
  // số đã làm tròn trong data kèm giá trị gốc: <span class="rv" data-v="9.75">9.8</span> → 9.75 (tính toán dùng giá trị gốc)
  const rawVals = (html) => String(html || '').replace(/<span class="rv" data-v="([\d.]+)">[^<]*<\/span>/g, '$1');
  // §6.4c: số stack tối đa của câu chứa vị trí i trong text t (luôn tính max stack)
  //   "…, stacking up to 6 times." → 6 · "For each stack of Momentum…" + "…stack of Momentum, up to 10" → 10
  // stack tối đa của cơ chế mà mô tả không ghi số (maxroll: Ferocity = power Spiritborn_Plains_Passive, max 4 + MaxStacks)
  const KNOWN_MAX_STACKS = R.maxStacks;
  const FERO_STACK = /(?:for each|for every|per) stack of Ferocity/i;
  const FEROCITY_AS = R.ferocityAs; // mỗi stack
  function maxStacks(t, i) {
    const a = t.lastIndexOf('. ', i) + 1;
    const e = t.indexOf('. ', i);
    const sent = t.slice(a, e < 0 ? t.length : e);
    let m = sent.match(/stack(?:ing|s)? up to (\d+) times/i);
    if (m) return +m[1];
    m = sent.match(/(?:for each|for every|per) stack of (\w+)/i) || sent.match(/\bgains? a stack of (\w+), which grants\b/i);
    if (m) {
      const n = t.match(new RegExp('stacks? of ' + m[1] + '[^.]*?up to (\\d+)', 'i')) || t.match(new RegExp(m[1] + '[^.]*?(?:maximum|max|up to) (?:of )?(\\d+)', 'i'));
      if (n) return +n[1];
      if (KNOWN_MAX_STACKS[m[1]]) return KNOWN_MAX_STACKS[m[1]];
    }
    return 1;
  }
  // tách câu: ". " hoặc "." dính chữ hoa (không cắt số thập phân 1.7)
  const sentences = (html) => plainBr(html).split(/(?<=\.)\s+|(?<=\.)(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);
  const firstNumber = (text) => {
    const m = P.plain(text).replace(/,/g, '').match(/[-+]?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  };
  const slotGroup = (slot) => /Weapon|Ranged|Offhand|Bludgeoning|Slashing/.test(slot) ? 'weapon' : /Amulet|Ring/.test(slot) ? 'jewelry' : 'armor';

  // ---------- Dòng item: Greater / Masterwork (Quality) / vũ khí 2 tay — như maxroll 3.3 ----------
  // value = gốc × slotMult × (1 + 0.25·greater + quality/100 + 0.5·upgrade); attribute số nguyên → làm tròn xuống.
  // Affix có nomod (vd +3 Skill Rank) chỉ nhân slotMult. Kiểm chứng với tooltip maxroll:
  // Dex 121 → 151 (Q25) · 182 (Greater) · 242 (Greater + upgrade); Bow ×2: Dex 180 → 540 (Greater).
  const MAX_QUALITY = R.maxQuality;
  const GREATER_BONUS = R.greaterBonus, UPGRADE_BONUS = R.upgradeBonus;
  const TWO_HAND = /^(Bow|Crossbow|Staff|Polearm|Glaive|Quarterstaff|Two-Handed|2H)|2H$/; // data: Bow, Polearm, Staff, Sword2H, Axe2H, Mace2H, Scythe2H…

  // định nghĩa 1 dòng: affix trong data, hoặc dòng cố định của unique
  function lineDef(id, g, data) {
    data = data || P.data();
    if (!id || !data) return null;
    if (g && g.kind === 'unique') {
      const u = data.uniques[g.unique];
      const l = u && (u.lines || []).find((x) => x.id === id);
      if (l) return l;
    }
    return (data.affixes || {})[id] || null;
  }
  function itemType(slot, g, data) {
    if (g.kind === 'unique') return ((data.uniques || {})[g.unique] || {}).itemType || '';
    const b = (data.bases || {})[g.base] || Object.values(data.bases || {}).find((x) => (x.slots || []).includes(slot));
    return (b && b.itemType) || '';
  }
  // Affix có `types` (chỉ roll trên một số loại vũ khí): đổi sang bản cùng dạng dòng của đúng loại item
  // (vd Dagger cầm dòng "+157 Weapon Damage" của Sword → "+143.9" của Dagger, như maxroll).
  const lineShape = (t) => P.plain(t).replace(/[+\-]?\d[\d.,]*/g, '#').replace(/\s+/g, ' ').trim();
  function fixAffixTypes(slot, g, data) {
    data = data || P.data();
    if (!g || !data) return g;
    const it = itemType(slot, g, data);
    ['affixes', 'tempers', 'transfig'].forEach((k) => (g[k] || []).forEach((l) => {
      const a = l && data.affixes[l.id];
      if (!a || !a.types || a.types.includes(it)) return;
      const sh = lineShape(a.text);
      const alt = Object.values(data.affixes).find((x) => x.kind === a.kind && lineShape(x.text) === sh && (!x.types || x.types.includes(it))
        && (!x.slots.length || x.slots.includes(slot)));
      if (alt) l.id = alt.id;
    }));
    return g;
  }
  const twoHanded = (slot, g, data) => TWO_HAND.test(itemType(slot, g, data));
  const slotMult = (slot, g, data) => (TWO_HAND.test(itemType(slot, g, data)) ? 2 : 1);
  // Quality của item: g.quality (0–25) + "+X Item Quality" từ transfiguration (maxroll: Item_Refinement_Bonus)
  function itemQuality(g, data) {
    let q = g.quality == null ? MAX_QUALITY : g.quality;
    (g.transfig || []).forEach((l) => {
      const d = lineDef(l.id, g, data);
      if (d && /Item Quality/i.test(P.plain(d.text))) q += rollOf(g, l, d, 'transfig') ?? firstNumber(d.text);
    });
    return q;
  }
  // dòng affix mặc định: unique chưa chỉnh → các dòng cố định của item
  function affixList(g, data) {
    if (g.kind === 'unique' && !g.custom && !(g.affixes || []).length) {
      const u = data.uniques[g.unique];
      return ((u && u.lines) || []).map((l) => ({ id: l.id }));
    }
    return g.affixes || [];
  }

  // nhân số trong text (bỏ qua thẻ HTML); trả về { html, value(đầu tiên) }
  function fmtVal(x, tok) {
    const dec = (tok.split('.')[1] || '').length;
    if (Math.abs(x) >= 100) return Math.round(x).toLocaleString('en-US');
    if (dec) return x.toFixed(dec);
    return String(Math.round(x * 10) / 10);
  }
  // pre: hệ số GetTotalAffixBonus() nằm TRONG công thức của affix (gscale) → Round(gốc × pre) rồi mới × k (như maxroll)
  // roll: số gốc user chọn thay cho MAX (chỉ số đầu tiên của dòng)
  // Dòng game hiện không số lẻ (AttributeDescriptions "|%|"; dòng khác là "|1%|"): 12.5 → "x13% All Damage Multiplier". Chỉ là cách hiện.
  const WHOLE_PCT = /^x[\d.]+% .+ Multiplier$|^\+[\d.]+% (?:(?:Critical Strike |Vulnerable |(?:Non-)?Physical |Fire |Lightning |Cold |Poison |Shadow |Holy )?Damage|Damage Over Time|Movement Speed)$/;
  const wholePct = (html) => WHOLE_PCT.test(P.plain(html));
  // số % bị làm tròn khi hiện → kèm số gốc (rawVals) để phép tính dùng số gốc
  const shownNum = (v, text) => (Math.abs(parseFloat(text.replace(/,/g, '')) - v) >= 0.01 ? `<span class="rv" data-v="${Math.round(v * 1e4) / 1e4}">${text}</span>` : text);
  function scaleText(html, k, isInt, pre, roll) {
    let first = null;
    const whole = wholePct(html);
    const out = String(html).split(/(<[^>]*>|&#\d+;)/).map((part) => (/^(<|&#\d)/.test(part) ? part
      : part.replace(/\d+(?:\.\d+)?/g, (tok, at) => {
        const own = first == null && roll != null;
        let v = own ? roll : parseFloat(tok);
        if (pre) v = Math.round(v * pre);
        v *= k;
        if (isInt) v = Math.floor(v + 1e-9);
        if (first == null) first = v;
        return k === 1 && !pre && !own ? tok : `<span class="v">${part[at + tok.length] !== '%' ? fmtVal(v, tok) : shownNum(v, whole ? String(Math.round(v + 1e-9)) : fmtVal(v, tok))}</span>`;
      }))).join('');
    return { html: out, value: first == null ? 0 : first };
  }

  // Số gốc user nhập (Line.roll): Modifier + Transfiguration của đồ Legendary, riêng Mythic chỉ Transfiguration, trong khoảng min – MAX của affix; null = MAX.
  // Như maxroll: dòng Greater (và Tempering) luôn MAX. Modifier của Mythic luôn MAX (user chốt).
  const canRoll = (g, l, def, kind) => !!def && def.min != null && (g.kind === 'legendary' || kind === 'transfig') && kind !== 'temper' && !(l.greater && kind === 'affix');
  function rollOf(g, l, def, kind) {
    if (!canRoll(g, l, def, kind) || !Number.isFinite(l.roll)) return null;
    const max = Math.abs(firstNumber(def.text)), r = Math.max(def.min, l.roll);
    return r < max ? r : null;
  }

  // Mọi dòng của 1 món: { affixes, tempers, transfig } — mỗi dòng
  // { id, kind, def, text, value, greater, upgrade, cls, ucls }
  function itemLines(slot, g, data) {
    data = data || P.data();
    const res = { affixes: [], tempers: [], transfig: [], quality: 0 };
    if (!g || !data) return res;
    const q = itemQuality(g, data);
    const mult = slotMult(slot, g, data);
    res.quality = q;
    const make = (l, kind) => {
      const def = lineDef(l.id, g, data);
      if (!def) return null;
      const greater = kind === 'temper' ? true : !!l.greater; // tempering luôn Greater (user chốt)
      const upgrade = !!l.upgrade && q >= MAX_QUALITY;
      // gscale (vd +Skill Rank: Round(rand × GetTotalAffixBonus())): Greater / Quality / Masterwork nằm trong công thức,
      // dù attribute có ignoreModifiers → Round(gốc × (1 + Greater + Quality% + Masterwork)) × hệ số slot
      const mw = def.nomod && !def.gscale ? 0 : q / 100 + (upgrade ? UPGRADE_BONUS : 0);
      const bonus = 1 + (greater ? GREATER_BONUS : 0) + mw;
      const k = def.gscale ? mult : mult * (def.nomod ? 1 : bonus);
      const pre = def.gscale ? bonus : 0, sc = scaleText(def.text, k, def.int, pre, rollOf(g, l, def, kind));
      // khoảng nhập trên UI: số đang hiện (đã nhân Quality / Masterwork / 2H); toRoll đổi ngược về số gốc
      const shown = (roll) => Math.abs(firstNumber(scaleText(def.text, k, def.int, pre, roll).html));
      const range = canRoll(g, l, def, kind) ? { min: shown(def.min), max: shown(null), whole: wholePct(def.text), toRoll: (x) => x / k / (pre || 1) } : null;
      let cls = kind === 'temper' ? 'l-tempered' : kind === 'transfig' ? 'l-cube l-transfig' : 'l-affix';
      if (kind !== 'transfig' && kind !== 'temper') {
        if (greater && upgrade) cls = 'l-greater-crit';
        else if (upgrade) cls = 'l-crit';
        else if (greater) cls = 'l-greater';
      }
      const ucls = mw > 0.75 ? 'u4' : mw > 0.5 ? 'u3' : mw > 0.25 ? 'u2' : mw > 0 ? 'u1' : '';
      return { id: l.id, kind, def, text: sc.html, value: sc.value, greater, upgrade, cls, ucls, range, src: l };
    };
    res.affixes = affixList(g, data).map((l) => make(l, 'affix')).filter(Boolean);
    res.tempers = (g.tempers || []).map((l) => make(l, 'temper')).filter(Boolean);
    res.transfig = (g.transfig || []).map((l) => make(l, 'transfig')).filter(Boolean);
    return res;
  }


  // ======================================================================
  // FORMULA.md §3 – §5 (đặt tên biến y như file)
  // inp: { class, weapon_min, weapon_max, weapon_base_aps, as_bucket_1_list, as_bucket_2_list,
  //        base_skill_pct, skill_rank, main_stat, dmg_add_list, overpower_stacks, per_stack_add_list,
  //        gear_crit_mult_list, gear_vuln_mult_list, gear_dot_mult_list, gear_elem_mult_list,
  //        aspect_mult_list, unique_mult_list, paragon_mult_list, glyph_mult_list, passive_mult_list,
  //        charm_mult_list, misc_mult_list, crit_chance, is_vuln, is_dot, monster_dr,
  //        max_life, total_armor, torment_armor_penalty, dr_sources_list }
  // ======================================================================
  const sum = (a) => (a || []).reduce((s, x) => s + (+x || 0), 0);
  const prod1 = (a) => (a || []).reduce((s, x) => s * (1 + (+x || 0)), 1);

  function formula(inp) {
    const o = {};
    // §3 main stat
    o.main_stat_rate = (P.CLASS[inp.class] || {}).mainStatRate || 0.001625;
    o.main_stat_multiplier = 1 + (inp.main_stat || 0) * o.main_stat_rate;
    // §4 bước 1–2
    o.weapon_avg_damage = ((inp.weapon_min || 0) + (inp.weapon_max || 0)) / 2;
    const r = inp.skill_rank || 1;
    o.skill_multiplier = (inp.base_skill_pct || 0) * (1 + 0.10 * (r - 1) + 0.05 * Math.floor(r / 5));
    // bước 3 (+ Overpower §4.2: per-stack [+] cộng vào rổ additive)
    o.overpower_add_bonus = (inp.overpower_stacks || 0) * (OVERPOWER_PER_STACK + sum(inp.per_stack_add_list));
    o.additive_bucket_multiplier = 1 + sum(inp.dmg_add_list) + o.overpower_add_bonus;
    // bước 4: 4 rổ gear [x]; crit chỉ khi Crit, vuln chỉ khi Vulnerable, dot chỉ khi DoT
    o.gear_crit_bucket = 1 + sum(inp.gear_crit_mult_list);
    o.gear_vuln_bucket = inp.is_vuln ? 1 + sum(inp.gear_vuln_mult_list) : 1;
    o.gear_dot_bucket = inp.is_dot ? 1 + sum(inp.gear_dot_mult_list) : 1;
    o.gear_elem_bucket = 1 + sum(inp.gear_elem_mult_list);
    const gearNoCrit = o.gear_vuln_bucket * o.gear_dot_bucket * o.gear_elem_bucket;
    o.gear_affix_multiplier = o.gear_crit_bucket * gearNoCrit; // như §8 (rổ crit = 1 khi rỗng)
    // bước 5
    o.independent_multiplier = prod1(inp.aspect_mult_list) * prod1(inp.unique_mult_list) * prod1(inp.paragon_mult_list)
      * prod1(inp.glyph_mult_list) * prod1(inp.passive_mult_list) * prod1(inp.charm_mult_list) * prod1(inp.misc_mult_list);
    // bước 6
    const vuln = inp.is_vuln ? VULN_FACTOR : 1;
    const dr = inp.monster_dr == null ? MONSTER_DR : inp.monster_dr;
    const common = o.weapon_avg_damage * o.skill_multiplier * o.main_stat_multiplier * vuln
      * o.additive_bucket_multiplier * o.independent_multiplier * (1 - dr);
    o.non_crit_damage = common * 1 * gearNoCrit;
    o.crit_damage = common * CRIT_FACTOR * gearNoCrit * o.gear_crit_bucket;
    // §4.1 / §4.3
    o.effective_crit_chance = Math.min(Math.max(inp.crit_chance || 0, 0), 1);
    o.expected_crit_factor = 1 + o.effective_crit_chance * 0.50;
    o.total_attack_speed_bonus = Math.min(sum(inp.as_bucket_1_list), 1) + Math.min(sum(inp.as_bucket_2_list), 1);
    o.actual_aps = (inp.weapon_base_aps || 0) * (1 + o.total_attack_speed_bonus);
    o.expected_hit_damage = o.non_crit_damage * (1 - o.effective_crit_chance) + o.crit_damage * o.effective_crit_chance;
    o.expected_dps = o.expected_hit_damage * o.actual_aps;
    // §5
    o.effective_armor = Math.max(0, (inp.total_armor || 0) - (inp.torment_armor_penalty || 0));
    o.dr_armor = armorDR(o.effective_armor, inp.defense || DEFENSE_DEFAULT);
    o.total_dr = 1 - ((1 - o.dr_armor) * (inp.dr_sources_list || []).reduce((s, x) => s * (1 - (+x || 0)), 1));
    o.effective_hp = o.total_dr < 1 ? (inp.max_life || 0) / (1 - o.total_dr) : Infinity;
    return o;
  }

  // ======================================================================
  // classify(): text dòng gear / node paragon → [{ bucket, value, cond }]
  // cond: null (luôn) | 'crit' | 'vuln' | 'dot' | 'close' | 'distant' | 'cc' | 'elite' | 'healthy' | 'injured'
  //       | 'type:Cold' | 'tag:Core' | 'other' (điều kiện chưa rõ → mặc định tắt)
  // ======================================================================
  let tagCls = null, tagList = [];
  function TAGS() {
    if (tagCls !== P.build.cls) { tagCls = P.build.cls; tagList = [...new Set(['Basic', 'Core', ...(clsDef().tags || []), 'Ultimate', 'Companion', 'Non-Basic'])]; }
    return tagList;
  }
  // Nhớ kết quả đọc mô tả: cùng 1 dòng chữ luôn ra cùng kết quả, không đọc lại mỗi lần đổi build (xoá khi đổi data)
  const textMemo = new Map();
  let textData = null;
  function memoText(key, fn) {
    if (textData !== P.data()) { textData = P.data(); textMemo.clear(); skillNames = null; }
    let r = textMemo.get(key);
    if (!r) { r = fn(); textMemo.set(key, r); }
    return r.map((c) => ({ ...c }));
  }
  const classifyLine = (text, mainStat) => memoText('L|' + mainStat + '|' + text, () => readLine(rawVals(text), mainStat));
  // mọi số "N%" trong mô tả theo thứ tự (đã chia 100)
  const pctsOf = (html) => [...P.plain(rawVals(String(html || ''))).matchAll(/([\d.]+)%/g)].map((m) => parseFloat(m[1]) / 100);
  // name: tên hiệu ứng, để class khai báo riêng (fx trong js/classes/<class>.js); không có thì đọc mô tả
  // Thứ tự: ghi đè theo version (rules CLASS_FX) → bảng của class → đồ dùng chung (rules COMMON_FX) → đọc mô tả
  const RES_B = { RG: 'res_regen', RI: 'res_regen_pct', GEN: 'res_gen', GAIN: 'res_gain', COST: 'resource_cost_red' };
  const classifyPower = (html, multBucket, k, name) => memoText('P|' + multBucket + '|' + (k || 1) + '|' + (name || '') + '|' + html, () => {
    const own = name && ((R.CLASS_FX || {})[P.build.cls] || {})[name];
    const r = (own && P.kit.rows(own, html, multBucket)) || (name && clsDef().fx && clsDef().fx(name, html, multBucket))
      || (COMMON_FX[name] && COMMON_FX[name](multBucket, pctsOf(html))) || readPower(html, multBucket, k);
    const note = NOTES[name]; // có %[x] damage nhưng không nhân vào skill: 1 dòng mờ ghi lý do
    const rf = (clsDef().resourceFx || {})[name] || R.RESOURCE_FX[name];
    if (rf) { const t = plainBr(rawVals(html)).replace(/,(?=\d)/g, ''); r.push(...P.kit.rows(() => rf((re) => parseFloat((t.match(re) || [])[1]) || 0, RES_B), '', multBucket)); }
    return !r.length && note ? [{ bucket: multBucket, value: pctsOf(html)[note[0]] || 0, cond: null, unmet: note[1] }] : r;
  });
  // Nhớ kết quả tính theo NỘI DUNG build: 1 lần đổi build, các bảng hỏi cùng 1 phép tính nhiều lần. Giữ vài build gần nhất.
  // Kết quả dùng chung → nơi gọi không được sửa src / out
  const buildMemo = new Map();
  let buildData = null;
  function memoBuild(kind, v, over, fn) {
    if (buildData !== P.data()) { buildData = P.data(); buildMemo.clear(); }
    const key = P.build.cls + JSON.stringify(v);
    let m = buildMemo.get(key);
    if (!m) {
      if (buildMemo.size >= 6) buildMemo.delete(buildMemo.keys().next().value);
      buildMemo.set(key, m = new Map());
    }
    const k2 = kind + JSON.stringify(over || {});
    if (!m.has(k2)) m.set(k2, fn());
    return m.get(k2);
  }

  function readLine(text, mainStat) {
    // "15%[x] Critical Strike Damage" (charm Virtue, transfig) = dạng "x15% Critical Strike Damage Multiplier"
    const t = P.plain(text).replace(/,/g, '').replace(/\s+/g, ' ').trim()
      .replace(/\.$/, '') // vài dòng của game có dấu chấm cuối ("+20% Poison Damage.")
      .replace(/^\+?([\d.]+)%\[x\] (.+ Damage)$/, 'x$1% $2 Multiplier')
      .replace(/^\+?([\d.]+)%\[x\] (.+)$/, 'x$1% $2'); // "+10%[x] Damage to Close Enemies" (seal / Horadric)
    const n = firstNumber(t);
    const pct = n / 100;
    const own = clsDef().line && clsDef().line(t, pct);
    if (own) return own;
    let m;
    // trạng thái: tự tìm nguồn trong build (FORMULA §6.5b)
    if ((m = t.match(/^(x|\+)?[\d.]+% Damage (while Fortified|while You Have a Barrier|while Berserking|while Healthy)$/i))) {
      return [{ bucket: m[1] === 'x' ? 'misc_mult_list' : 'dmg_add_list', value: pct, cond: { f: 'st:Fortify', y: 'st:Barrier', b: 'st:Berserking', h: 'healthy' }[m[2][6].toLowerCase()] }];
    }
    if (/^\+?[\d.]+% Attack Speed while Berserking$/.test(t)) return [{ bucket: 'as_bucket_1_list', value: pct, cond: 'st:Berserking' }];
    if ((m = t.match(/^(x|\+)?[\d.]+% Damage to (Bleeding|Burning|Poisoned|Corrupted|Weakened) Enemies$/i))) return [{ bucket: m[1] === 'x' ? 'misc_mult_list' : 'dmg_add_list', value: pct, cond: 'st:' + m[2] }];
    if ((m = t.match(/^(x|\+)?[\d.]+% Damage to (?:Stunned|Slowed|Immobilized|Dazed|Chilled|Frozen|Knocked Down|Feared) Enemies$/i))) return [{ bucket: m[1] === 'x' ? 'misc_mult_list' : 'dmg_add_list', value: pct, cond: 'cc' }];
    if (/^\+?[\d.]+% Critical Strike Chance Against Feared Enemies$/.test(t)) return [{ bucket: 'crit_chance', value: pct, cond: 'st:Fear' }];
    if (/^\+?[\d.]+% Basic Attack Speed$/.test(t)) return [{ bucket: 'as_bucket_1_list', value: pct, cond: 'tag:Basic' }];
    if (/^\+?[\d.]+% Overpower Critical Damage$/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'crit&op' }];
    if (/^x[\d.]+% Damage Over Time$/.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'dot' }];
    // kéo dài DoT = thêm tổng sát thương (maxroll: nhân vào thời gian của DoT)
    if (/^\+?[\d.]+% Damage Over Time Duration$/.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'dot', part: 'kéo dài' }];
    // "+50% Chance for Corpse Explosion to Deal Double Damage": trung bình × (1 + 50%)
    if ((m = t.match(/^\+?[\d.]+% Chance for (.+) to Deal Double Damage$/))) return [{ bucket: 'misc_mult_list', value: pct, cond: 'skill:' + m[1] }];
    if ((m = t.match(/^\+?[\d.]+% (Summon) Damage$/))) return [{ bucket: 'dmg_add_list', value: pct, cond: 'tag:Summon' }];
    if (/^\+?[\d.]+% Damage when Spending Resolve$/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'st:Resolve' }];
    // seal "While Clarity Charm equipped, …": cần charm có dòng nhóm đó (datamine: Talisman_Charm_Virtue_*); giá trị lấy mức tối đa "up to N%[x]"
    if ((m = t.match(/^While (?:at least \d+ )?(\w+) Charms? equipped,? (.+)$/))) {
      const x = [...m[2].matchAll(/([\d.]+)%\[x\]/g)].map((y) => +y[1] / 100), q = m[2], cond = 'virtue:' + m[1];
      if (!x.length) return [];
      if (/for every 2% Critical Chance/.test(q)) return [{ bucket: 'crit_ind_list', value: x[0] * 50, cond: cond + '&crit', dyn: (e) => x[0] * Math.min(1, e.crit || 0) / 0.02 }];
      const extra = /Critical Strike Damage/.test(q) ? '&crit' : /Damage Over Time effects deal/.test(q) ? '&dot' : /Vulnerable enemy/.test(q) ? '&vuln&hit' : /Barrier active/.test(q) ? '&st:Barrier' : /further they are/.test(q) ? '&distant' : '';
      return [{ bucket: extra === '&crit' ? 'crit_ind_list' : 'misc_mult_list', value: Math.max(...x), cond: cond + extra }];
    }
    if (/^While standing still, you deal [\d.]+%\[x\] increased damage/.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: null }];
    if (/Weapon Damage$/.test(t) && !/%/.test(t)) return [{ bucket: 'weapon_flat', value: n }];
    if (new RegExp('^\\+?[\\d.]+ ' + STAT_NAME[mainStat] + '$').test(t)) return [{ bucket: 'main_stat', value: n }];
    if (/^\+?[\d.]+ All Stats$/.test(t)) return [{ bucket: 'main_stat', value: n }];
    // "+20% All Stats" (Hellfire Torch…), "+10% Dexterity": nhân tổng stat (game: (Σ stat) × (1 + Σ %))
    if (new RegExp('^\\+?[\\d.]+% (' + STAT_NAME[mainStat] + '|All Stats)$').test(t)) return [{ bucket: 'main_stat_pct', value: pct }];
    if ((m = t.match(/^x[\d.]+% (\w+) and (\w+) Damage Multiplier$/))) return [{ bucket: 'gear_elem_mult_list', value: pct, cond: `types:${m[1]},${m[2]}` }]; // Ruby: Fire và Holy
    if (/^\+?[\d.]+ Maximum Life$/.test(t)) return [{ bucket: 'max_life', value: n }];
    if (/^\+?[\d.]+% Maximum Life$/.test(t)) return [{ bucket: 'life_pct', value: pct }];
    if (/^\+?[\d.]+% Total Armor$/.test(t)) return [{ bucket: 'armor_pct', value: pct }];
    if (/^\+?[\d.]+ Armor$/.test(t)) return [{ bucket: 'total_armor', value: n }];
    if (/^\+?[\d.]+% Critical Strike Chance$/.test(t)) return [{ bucket: 'crit_chance', value: pct }];
    if (/^\+?[\d.]+% Attack Speed$/.test(t)) return [{ bucket: 'as_bucket_1_list', value: pct }];
    if (/^\+?[\d.]+% Damage Reduction$/.test(t)) return [{ bucket: 'dr_sources_list', value: pct }];
    if (/^\+?[\d.]+% (?:Resource|Mana|Fury|Energy|Spirit|Essence|Vigor|Faith|Wrath) Cost Reduction$/.test(t)) return [{ bucket: 'resource_cost_red', value: pct }];
    if (/^\+?[\d.]+% Imbuement Potency$/.test(t)) return [{ bucket: 'imbue_potency_add', value: pct }]; // temper: cộng chung (FORMULA-rogue R2)
    // 4 rổ gear [x]
    if (/^x[\d.]+% Critical Strike Damage Multiplier$/.test(t)) return [{ bucket: 'gear_crit_mult_list', value: pct, cond: 'crit' }];
    if (/^x[\d.]+% Vulnerable Damage Multiplier$/.test(t)) return [{ bucket: 'gear_vuln_mult_list', value: pct, cond: 'vuln' }];
    if (/^x[\d.]+% Damage Over Time Multiplier$/.test(t)) return [{ bucket: 'gear_dot_mult_list', value: pct, cond: 'dot' }];
    if (/^x[\d.]+% All Damage Multiplier$/.test(t)) return [{ bucket: 'gear_elem_mult_list', value: pct }];
    if ((m = t.match(/^x[\d.]+% (\w+) Damage Multiplier$/)) || (m = t.match(/^[\d.]+%\[x\] (\w+) Damage$/))) return [{ bucket: 'gear_elem_mult_list', value: pct, cond: 'type:' + m[1] }];
    // [x] theo tag skill / điều kiện (seal, Horadric): FORMULA không có rổ gear riêng → misc; nguồn talisman đổi sang charm_mult_list
    if ((m = t.match(/^x[\d.]+% ([A-Z][\w -]+?) (Skill )?Damage Multiplier$/)) && TAGS().includes(m[1])) return [{ bucket: 'misc_mult_list', value: pct, cond: 'tag:' + m[1] }];
    // "20%[x] Damage" (seal): ×Damage chung → nhân độc lập (nguồn talisman → charm_mult_list, FORMULA §6.4b)
    if (/^x[\d.]+% Damage$/.test(t)) return [{ bucket: 'misc_mult_list', value: pct }];
    if (/^x[\d.]+% Damage (to|vs\.?) Close/i.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'close' }];
    if (/^x[\d.]+% Damage (to|vs\.?) Distant/i.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'distant' }];
    if (/^x[\d.]+% Damage (to|vs\.?) Crowd Controlled/i.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'cc' }];
    if (/^x[\d.]+% Damage (to|vs\.?) Elites/i.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'elite' }];
    if (/^x[\d.]+% Damage (to|vs\.?) Healthy/i.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'healthy' }];
    if (/^x[\d.]+% Damage (to|vs\.?) Injured/i.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: 'injured' }];
    // per Overpower stack
    if (/Damage Per Overpower Stack/i.test(t)) return [{ bucket: 'overpower_add', value: pct }];
    // rổ additive [+]
    if (/^\+?[\d.]+% Damage$/.test(t)) return [{ bucket: 'dmg_add_list', value: pct }];
    if ((m = t.match(/^\+?[\d.]+% (Physical|Cold|Fire|Lightning|Poison|Shadow|Holy|Non-Physical|Non-physical) Damage$/))) return [{ bucket: 'dmg_add_list', value: pct, cond: 'type:' + m[1].replace('physical', 'Physical') }];
    if (/^\+?[\d.]+% Critical Strike Damage$/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'crit' }];
    if (/^\+?[\d.]+% Vulnerable Damage$/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'vuln' }];
    if (/^\+?[\d.]+% Damage Over Time$/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'dot' }];
    if (/^\+?[\d.]+% Damage (to|vs\.?) Close/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'close' }];
    if (/^\+?[\d.]+% Damage (to|vs\.?) Distant/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'distant' }];
    if (/^\+?[\d.]+% Damage (to|vs\.?) Crowd Controlled/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'cc' }];
    if (/^\+?[\d.]+% Damage (to|vs\.?) Elites/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'elite' }];
    if (/^\+?[\d.]+% Damage (to|vs\.?) Healthy/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'healthy' }];
    if (/^\+?[\d.]+% Damage (to|vs\.?) Injured/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'injured' }];
    if ((m = t.match(/^\+?[\d.]+% ([A-Z][\w -]+?) (Skill )?Damage$/)) && TAGS().includes(m[1])) return [{ bucket: 'dmg_add_list', value: pct, cond: 'tag:' + m[1] }];
    if (/Damage to Enemies Affected by Trap Skills$/i.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'bar:Trap' }];
    if (/%/.test(t) && /Damage/.test(t) && !/Reduction|Lucky Hit|Thorns/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'other' }];
    return [];
  }

  // điều kiện từ 1 câu mô tả ("… increased damage to Close targets", "Cutthroat Skills deal …")
  function condFromSentence(t) {
    t = t || '';
    if (/affected by (your )?Trap Skills/i.test(t)) return 'bar:Trap'; // quái dính Trap: tính đủ nếu bar có Trap (như Tricks of the Trade)
    if (/Skills that are Imbued/i.test(t)) return 'tag:Imbued';       // glyph Infusion
    if (/Poisoned targets/i.test(t)) return 'type:Poison';            // glyph Tracker
    if (/Close/i.test(t)) return 'close';
    if (/Distant/i.test(t)) return 'distant';
    if (/Vulnerable/i.test(t)) return 'vuln';
    if (/Crowd Controlled/i.test(t)) return 'cc';
    if (/Elite/i.test(t)) return 'elite';
    if (/Critical Strike Damage/i.test(t)) return 'crit';
    if (/Non-physical/i.test(t)) return 'type:Non-Physical';
    for (const d of DAMAGE_TYPES) if (new RegExp(d + ' damage', 'i').test(t)) return 'type:' + d;
    for (const g of TAGS()) if (new RegExp(g + ' Skills', 'i').test(t)) return 'tag:' + g;
    if (/^\s*(you deal )?\s*$/i.test(t.replace(/increased damage/i, ''))) return null;
    return 'other';
  }

  // Điều kiện của 1 câu mô tả aspect/unique/glyph: tên skill, tag skill, loại damage, trạng thái quái.
  // Nhiều điều kiện nối bằng '&' (phải thỏa tất cả).
  let skillNames = null;
  // tên skill nhắc trong câu (undefined nếu không có)
  function ownSkill(sentence) {
    if (!skillNames) skillNames = Object.values((P.data() || {}).skills || {}).filter((x) => !x.isPassive).map((x) => x.name).sort((a, b) => b.length - a.length);
    return skillNames.find((n) => new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b(?!\\s+Skills)').test(sentence));
  }
  // focus: các cụm sát con số (sau số đến " and " / ",", trước số từ dấu "," gần nhất) — tag skill tìm ở đây trước,
  // vd "When you Cast a Marksman Basic Skill, … 15%[x] increased damage for your Marksman Skills" → chỉ Marksman
  // Critical Strike Chance / Damage Reduction trong mô tả: tự tính khi build tạo được (§6.5b). Chỉ "khi giết quái" là không tự tính.
  function selfCond(sentence, dr) {
    if (/\b(?:kill(?:s|ed|ing)?|slain|dies)\b/i.test(sentence)) return 'other';
    const st = [[/while (?:you (?:are|have)(?: an?)? )?(?:active )?Fortified/i, 'st:Fortify'], [/while (?:you (?:are|have)(?: an?)? )?(?:active )?Barrier/i, 'st:Barrier'], [/while (?:you are )?Berserking/i, 'st:Berserking']].filter(([re]) => re.test(sentence)).map(([, c]) => c);
    if (dr || /\b(?:you|and|,) gain\b|\bgrants?\b|^\W*you (?:now )?have\b/i.test(sentence)) { // cho người chơi, không riêng skill nào
      if (/\b(?:while|when|if)\b[^,]*\bInjured\b/.test(sentence)) st.push('injured');
      if (/\b(?:while|when|if)\b[^,]*\bHealthy\b/.test(sentence)) st.push('healthy');
      return st.join('&') || null;
    }
    return [condFor(sentence, ''), ...st].filter(Boolean).join('&') || null;
  }
  function condFor(sentence, near, focus) {
    const c = [];
    const non = sentence.match(/\bNon-([A-Z]\w+) and Non-([A-Z]\w+) Skills\b/); // "Non-Basic and Non-Core Skills" (glyph Versatility)
    if (non) return `not:${non[1]},${non[2]}`;
    if (/affected by (your )?Trap Skills/i.test(sentence)) return 'bar:Trap';
    const sk = ownSkill(sentence);
    if (sk) c.push('skill:' + sk);
    const tagIn = (txt) => TAGS().filter((g) => new RegExp('\\b' + g + '\\b(,| or| and)?[\\w ,]*[Ss]kills?\\b').test(txt) && !(sk && sk === g));
    let tags = [];
    for (const f of focus || []) { tags = tagIn(f); if (tags.length) break; }
    if (!tags.length) tags = tagIn(sentence);
    if (!sk && tags.length) c.push('tags:' + tags.join(','));
    // "Your Arrow Storms deal …", "Your Stun Grenades deal …", "Your Grenades … deal …": chỉ đòn loại đó, không phải mọi damage
    const own = !sk && !tags.length && sentence.match(/(?:\bYour |^\s*)(Stun Grenade|Grenade|Arrow Storm)s\b[^.]*\bdeals?\b/i);
    if (own) c.push('tags:' + own[1]);
    const types = DAMAGE_TYPES.filter((d) => new RegExp('\\b' + d + '\\b').test(near));
    if (/Non-physical/i.test(near)) c.push('type:Non-Physical');
    else if (types.length) c.push('types:' + types.join(','));
    if (/\bClose\b/.test(sentence)) c.push('close');
    if (/\bDistant\b/.test(sentence)) c.push('distant');
    if (/Vulnerable/.test(sentence)) c.push('vuln');
    if (/Crowd Controlled|Knocked Down|Stunned|Frozen|Dazed|Immobilized|Slowed|Chilled/.test(sentence)) c.push('cc');
    if (/\bElites?\b/.test(sentence)) c.push('elite');
    if (/\bHealthy\b/.test(sentence)) c.push('healthy');
    if (/\bInjured\b/.test(sentence)) c.push('injured');
    if (/Damage over Time|Damage Over Time|Poisoning|Bleeding|Burning/.test(near)) c.push('dot');
    return c.length ? c.join('&') : null;
  }

  // text mô tả aspect / unique / node legendary / glyph: mỗi "N%[x]" là 1 hệ số nhân riêng (§6.2),
  // "N%[+]" (damage) vào rổ additive; Attack Speed / Crit Chance / Damage Reduction tách riêng.
  // Chỉ nhận số đi với "damage" (bỏ "35%[x] increased Lucky Hit Chance", "Resistance"…).
  // câu ngay sau nói mức cao hơn khi đủ điều kiện → vẫn 1 dòng, giá trị đổi theo điều kiện (như Cheap Shot):
  // "This bonus increases to 80%[x] against Healthy enemies." / "This bonus is doubled against Bosses."
  const ALT_COND = { Healthy: 'healthy', Injured: 'injured', 'Crowd Controlled': 'cc', Bosses: 'elite' };
  function altOf(o, t, i) {
    const m = o.alt || !/mult/.test(o.bucket) ? null : t.slice(i).match(/^[^.%]*\.\s*This bonus (?:increases to ([\d.]+)%\[x\]|is doubled) against (Healthy|Injured|Crowd Controlled|Bosses)/i);
    return m ? { alt: { cond: ALT_COND[m[2]], value: m[1] ? parseFloat(m[1]) / 100 : o.value * 2, note: 'với ' + m[2] } } : null;
  }
  function readPower(html, multBucket, k) {
    const out = [];
    const t = plainBr(rawVals(html)).replace(/,(?=\d)/g, '').replace(/\s+/g, ' ')
      .replace(/, and (?=(?:Physical|Fire|Lightning|Cold|Poison|Shadow|Holy) damage)/gi, ' and '); // "Poison, Shadow, and Cold damage" là 1 vế
    const re = /([\d.]+)%(\[x\]|\[\+\])?/g;
    let m;
    // "Enemies damaged by your A, B, C, or D Skills take N%[x] increased damage each" (Tricks of the Trade):
    // mỗi loại 1 debuff riêng → N%[x] mỗi loại, luôn tính đủ (max stack) nếu bar có skill loại đó (FORMULA-rogue R4)
    const each = t.match(/Enemies damaged by your ([\w ,]+?) Skills take ([\d.]+)%\[x\] increased damage each/i);
    if (each) {
      each[1].split(/,\s*(?:or\s+)?|\s+or\s+/).map((x) => x.trim()).filter(Boolean)
        .forEach((tag) => out.push({ bucket: multBucket, value: parseFloat(each[2]) * (k || 1) / 100, cond: 'bar:' + tag, part: tag }));
      return out;
    }
    // "Poisoning damage effects have a 20% chance to deal double …" (glyph Bane) → ×1.20 trung bình (FORMULA-rogue R4)
    const dbl = t.match(/Poisoning damage effects have a ([\d.]+)% chance to deal double/i);
    // "Poisoning damage effects last 40%[x] longer" (glyph Tracker): sát thương mỗi giây giữ nguyên, độc kéo dài hơn → tổng ×1.40 (FORMULA-rogue R4)
    const longer = t.match(/Poisoning damage effects last ([\d.]+)%\[x\] longer/i);
    if (longer) return [{ bucket: multBucket, value: parseFloat(longer[1]) * (k || 1) / 100, cond: 'type:Poison&dot' }];
    // "60%[x] increased Critical Strike Damage and Damage Over Time to enemies affected by your Trap Skills" (Deadly Ambush)
    const cd = t.match(/([\d.]+)%\[x\] increased Critical Strike Damage and Damage Over Time( to enemies affected by your Trap Skills)?/i);
    if (cd) {
      const v = parseFloat(cd[1]) * (k || 1) / 100, c = cd[2] ? '&bar:Trap' : '';
      return [{ bucket: 'crit_ind_list', value: v, cond: 'crit' + c }, { bucket: multBucket, value: v, cond: 'dot' + c }];
    }
    while ((m = re.exec(t))) {
      let stacks = maxStacks(t, m.index), v = parseFloat(m[1]) * (k || 1) / 100 * stacks;
      const perFero = m[2] === '[x]' && FERO_STACK.test(t.slice(t.lastIndexOf('. ', m.index) + 1).split(/\.(?:\s|$)/)[0]); // số stack thật của build: collect()
      // "… now grants an additional 250%[x]": cộng dồn vào hiệu ứng cũ (vd bonus set 5 món cộng vào bonus 2 món)
      const addl = /\badditional\s*\+?$/i.test(t.slice(Math.max(0, m.index - 14), m.index));
      const outPush = (o) => out.push(Object.assign({}, o, altOf(o, t, re.lastIndex), perFero ? { fero: v / stacks } : stacks > 1 ? { stacks } : null, addl ? { addl: true, subject: t.slice(t.lastIndexOf('. ', m.index) + 1, m.index) } : null));
      // mệnh đề: tách theo ". " và ", and " (vd Malice: "…Vulnerable enemies, and 40%[x] … Knocked Down enemies")
      let sStart = Math.max(t.lastIndexOf('. ', m.index) + 1, t.lastIndexOf(', and ', m.index) + 1, 0);
      // " and <làm gì đó>ing … grants N%[x]" là hiệu ứng riêng: "… reduces your Ultimate Skills' active Cooldowns by 6 seconds
      // and breaking Stealth grants 60%[x] increased damage" (Legacy of the Sightless) → 60% cho MỌI damage, không chỉ Ultimate
      const own = [...t.slice(sStart, m.index).matchAll(/ and (?=[a-z]+ing [\w' ]+? (?:now )?(?:grants?|gives?|increases?|deals?) )/g)].pop();
      if (own) sStart += own.index + own[0].length;
      const ends = [t.indexOf('.', re.lastIndex), t.indexOf(', and ', re.lastIndex)].filter((x) => x >= 0);
      const sEnd = ends.length ? Math.min(...ends) : t.length;
      const sentence = t.slice(sStart, sEnd);
      const after = t.slice(re.lastIndex, sEnd);
      const before = t.slice(sStart, m.index);
      const focus = [after.split(/ and |, /)[0], before.split(/, /).pop()];
      // "Marksman or Cutthroat Skills each grant a +15% Attack Speed bonus" (Fist of the Iron Rose): đủ cả 2 = +30%, nhóm 1
      if (/\w+ or \w+ Skills each grants? an?\s*\+?$/i.test(before) && /^\s*Attack Speed/i.test(after)) { outPush({ bucket: 'as_bucket_1_list', value: v * 2, cond: null }); continue; }
      if (/^\s*(increased |bonus )?Attack Speed/i.test(after) || /Attack Speed( bonus)? (by|of)\s*\+?$/i.test(before)) {
        // "Critical Strikes with Core Skills increase your Attack Speed": buff cho người chơi, chỉ cần bar có skill loại đó
        const c = condFor(sentence, '');
        outPush({ bucket: 'as_bucket_1_list', value: v, cond: c && /\bincrease your Attack Speed|\bgrants? you\b/i.test(sentence) ? c.replace(/^tags:/, 'bar:') : c });
        continue;
      }
      // Cast Speed → nhóm 2: "Flurry gains +20% increased Cast Speed", "Cast Speed is increased by +50%", "Cast Speed by 5% …, up to 20%" (tính 20%)
      if (/^\s*(increased )?Cast Speed/i.test(after) || /Cast Speed (is )?(increased )?by\s*\+?$/i.test(before)) {
        const cap = /Cast Speed/i.test(before) && after.match(/up to ([\d.]+)%/i), own = ownSkill(sentence);
        outPush({ bucket: 'as_bucket_2_list', value: cap ? parseFloat(cap[1]) / 100 : v, cond: own ? 'skill:' + own : (sentence.match(/after using an? (\w+) Skill/i) || []).slice(1).map((x) => 'bar:' + x)[0] || null });
        continue;
      }
      // "your Critical Strike Chance against them is increased by +1% …, up to +5%": cho mọi skill của nhân vật, lấy mức tối đa
      const yc = before.match(/\byour Critical Strike Chance(?: against [\w ]+?)? is (increased|reduced) by\s*\+?$/i);
      if (yc) {
        const top = after.match(/,? up to \+?([\d.]+)%/i);
        if (top) v = Math.max(v, parseFloat(top[1]) * (k || 1) / 100);
        outPush({ bucket: 'crit_chance', value: yc[1].toLowerCase() === 'reduced' ? -v : v, cond: null }); continue;
      }
      if (/^\s*(increased )?Critical Strike Chance/i.test(after)) { outPush({ bucket: 'crit_chance', value: v, cond: selfCond(sentence, false) }); continue; }
      if (/^\s*(increased )?Damage Reduction/i.test(after)) {
        // "4% Damage Reduction per Resolve, up to 40%" / "3% Damage Reduction, up to 13 enemies" / "8% …, up to 5 times": mức tối đa (§6.4c)
        // đọc tới hết câu ("up to 29.5%" không bị cắt ở dấu chấm thập phân); "These bonuses are doubled while…" → ×2
        const rest = t.slice(re.lastIndex), top = stacks === 1 && rest.split(/\.(?:\s|$)/)[0].match(/,? up to ([\d.]+)(%| (?:enemies|times))/i);
        if (top) v = top[2] === '%' ? Math.max(v, parseFloat(top[1]) * (k || 1) / 100) : v * top[1];
        if (/^[^%]*%?[^%]*\.\s*These bonuses are doubled\b/i.test(rest)) v *= 2;
        outPush({ bucket: 'dr_sources_list', value: v, cond: selfCond(sentence, true) }); continue; }
      // "Resource Cost is increased by +30%" (Crown of Lucion) — × max stack (§6.4c)
      if (/Resource Cost (is )?increased by\s*\+?$/i.test(before)) { outPush({ bucket: 'resource_cost_inc', value: v }); continue; }
      // set charm ghi "Imbued Skills deal 60% increased damage" (không có [+] / [x]) → [x] nhân riêng (FORMULA-rogue R2)
      if (!m[2] && /\bdeals?\s*$/i.test(before) && /^\s*increased damage\b/i.test(after)) { outPush({ bucket: multBucket, value: v, cond: condFor(sentence, '') }); continue; }
      if (!m[2]) continue;
      // "Poisoned enemies deal 10%[x] less damage to you", "apply 50%[x] more Chill", "3%[x] more Fury": không phải damage gây ra
      if (/^\s*less damage/i.test(after) || /^\s*(?:more|increased) (?:Chill|Fury|Energy|Mana|Spirit|Essence|Vigor|Wrath|Faith)\b/i.test(after)) continue;
      // "Marksman Skills deal 60%[x] increased Critical Strike Damage": chỉ đòn Crit
      if (m[2] === '[x]' && /^\s*increased Critical Strike Damage/i.test(after)) { outPush({ bucket: 'crit_ind_list', value: v, cond: ['crit', condFor(sentence, '', focus)].filter(Boolean).join('&') }); continue; }
      // damage NHẬN vào ("you … take 200%[x] increased damage", "damage taken") — không phải damage gây ra;
      // "enemies take X% more damage" (debuff lên quái) vẫn tính
      const taker = before.slice(-80);
      if ((/\btak(e|es|ing)\s*$/i.test(before) || /^\s*(increased |more |reduced |less )?damage taken/i.test(after)) && !/enem|target|monster|they\b/i.test(taker)) continue;
      // "3%[x], up to 15%[x]" → luôn tính mức tối đa, 1 nguồn duy nhất
      const upTo = after.match(/^,? up to ([\d.]+)%\[x\]/i);
      if (upTo && (/^,? up to [\d.]+%\[x\],? increased damage/i.test(after) || /damage an enemy takes from you by\s*$/i.test(before))) {
        re.lastIndex += upTo[0].length;
        const el = before.match(/(Non-Physical|Physical) damage increases/i);
        outPush({ bucket: multBucket, value: parseFloat(upTo[1]) * (k || 1) / 100, cond: el ? 'type:' + el[1] : condFor(sentence.replace(/^.*?Crowd Control effect, /, ''), '') });
        continue;
      }
      // "take 12%[x] increased damage from you, up to 60%[x], for 4 seconds", "increased by 30%[x], up to 120%[x]": mức tối đa (§6.4c).
      // Chỉ câu nói về damage, và số "up to" phải là của chính số này (không có % nào khác ở giữa)
      const cap = after.match(/^[^%]*?,? up to ([\d.]+)%\[x\]/i);
      if (cap && stacks === 1 && /damage/i.test(before + after.slice(0, cap[0].length)) && !/potency/i.test(before) && +cap[1] > +m[1]) {
        stacks = Math.round(+cap[1] / +m[1]);
        v = parseFloat(cap[1]) * (k || 1) / 100;
      }
      // "10%[x] … to Slowed or Chilled enemies or, instead, 20%[x] … to Stunned or Frozen enemies" (glyph Control): chỉ lấy mức cao, không nhân cả hai
      if (/\bor, instead, *$/i.test(after.split(/[\d.]+%/)[0]) && /\d%\[x\]/.test(after)) continue;
      // "… explodes the infection for 50%[x] increased damage" (Dark Dance): chỉ vụ nổ infection của Shadow Imbuement
      if (/explodes the infection for\s*$/i.test(before)) { outPush({ bucket: 'imbue_potency_list', value: v, target: 'Shadow Imbuement' }); continue; }
      // "50%[x] increased damage, doubled against Crowd Controlled enemies" (Cheap Shot): luôn ×1.5, quái bị CC thành ×2
      if (/^\s*increased damage, doubled against Crowd Controlled/i.test(after)) {
        outPush({ bucket: multBucket, value: v, cond: null, alt: { cond: 'cc', value: 2 * v, note: '×2 với Crowd Controlled' } }); // 1 dòng: 50%, có CC thì 100%
        continue;
      }
      // "Casting a Mobility or Subterfuge Skill increases your damage by 60%[x]" / "When you cast an Agility Skill, you deal 10%[x] increased damage":
      // buff cho MỌI damage, có khi bar có skill loại đó
      const cast = before.match(/^\s*Casting an? ([\w ,]+?) Skill increases your damage by\s*$/i) || (/^\s*increased damage\b(?! for| with)/i.test(after) && before.match(/^\s*When you cast an? (\w+) Skill, you deal\s*$/i));
      if (cast) { outPush({ bucket: multBucket, value: v, cond: 'bar:' + cast[1].split(/,\s*(?:or )?| or /).join(',') }); continue; }
      // "… Non-Physical damage by 78%[x]": số đứng sau cụm "<x> damage by"
      const pre = before.match(/([\w -]*damage)( to [\w ]+)?( is)?( increased)? (by|of)\s*$/i);
      // "Increase Critical Strike Damage by 20%[x]" (glyph Combat): chỉ đòn Crit
      if (pre && m[2] === '[x]' && /Critical Strike Damage$/i.test(pre[1])) { outPush({ bucket: 'crit_ind_list', value: v, cond: 'crit' }); continue; }
      // "Increase Stun Grenade damage by …" / "Increase Arrow Storms damage by …": chỉ skill loại đó
      const only = pre && pre[1].match(/^\s*Increase (?:Stun )?(Grenade|Arrow Storm)s? damage$/i);
      if (only) { outPush({ bucket: multBucket, value: v, cond: 'tags:' + (/^\s*Increase Stun/i.test(pre[1]) ? 'Stun Grenade' : only[1]) }); continue; }
      // "…, your damage is increased by 8%[x]" (Expectant): mọi damage — vế trước chỉ là điều kiện kích hoạt (luôn tính max)
      if (pre && /^\s*your damage$/i.test(pre[1])) { outPush({ bucket: m[2] === '[x]' ? multBucket : 'dmg_add_list', value: v, cond: null }); continue; }
      // vế thứ 2 sau "… by 78%[x] and Non-Physical damage by 78%[x]" (Etna): điều kiện chỉ lấy từ chính vế đó
      if (pre && /%(\[x\]|\[\+\])? and [\w -]*damage( is)?( increased)? (by|of)\s*$/i.test(before) && !/Potency|Chance/i.test(pre[1])) {
        outPush({ bucket: m[2] === '[x]' ? multBucket : 'dmg_add_list', value: v, cond: condFor(pre[1], pre[1], [pre[1]]) });
        continue;
      }
      if (pre && !/Potency|Chance/i.test(pre[1])) { outPush({ bucket: m[2] === '[x]' ? multBucket : 'dmg_add_list', value: v, cond: condFor(sentence, pre[1], focus) }); continue; }
      // potency của Imbuement ("Imbuements … potency is increased by 200%[x]", "Imbuement Skill effects have 20%[x] increased potency")
      // → nhân phần sát thương theo thời gian do Imbuement gây ra (vd Poison Imbuement), FORMULA-rogue R2
      // (bỏ potency của vụ nổ riêng: Aspect of Unstable Imbuements, Cowl of the Nameless); "Shadow Imbuement gains …" → chỉ Imbuement đó
      if (/imbu/i.test(sentence) && !/explosion/i.test(sentence) && (/potency (is )?increased by\s*\+?$/i.test(before) || /potency of (your )?[\w ]*by\s*\+?$/i.test(before) || /^\s*increased potency/i.test(after))) {
        const tg = sentence.match(/\b(Poison|Shadow|Cold) Imbuement\b/);
        // "… increased by 5%[x], up to 50%[x]" (Toxic Touch): luôn tính mức tối đa
        const cap = after.match(/^,?\s*up to ([\d.]+)%/i);
        outPush(Object.assign({ bucket: 'imbue_potency_list', value: cap ? parseFloat(cap[1]) * (k || 1) / 100 : v }, tg ? { target: tg[0] } : null, cap ? { stacks: Math.round(parseFloat(cap[1]) / parseFloat(m[1])) } : null));
        if (cap) re.lastIndex += cap[0].length;
        continue;
      }
      if (/(Potency|Chance|Cooldown|Duration|Radius)[\w ]*(by|of)\s*$/i.test(before)) continue;
      const near = after.split(/damage/i)[0];
      if (!/damage/i.test(after) || /Chance|Resistance|Movement|Cooldown|Duration|Potency|Healing|Resource|radius|Life\b|Armor/i.test(near)) continue;
      outPush({ bucket: m[2] === '[x]' ? multBucket : 'dmg_add_list', value: v, cond: condFor(sentence, near + ' damage', focus) });
    }
    if (dbl) out.push({ bucket: multBucket, value: parseFloat(dbl[1]) / 100, cond: 'type:Poison&dot' });
    return out;
  }

  // Amulet có thêm 1 ô aspect từ season 13 (như maxroll, hàm mP): Legendary Amulet 2 aspect, Unique Amulet 1 aspect
  const extraAspectSlot = (slot) => slot === 'Amulet' && R.extraAmuletAspect;
  // [field, id] các aspect đang gắn trên món: 'aspect' (ô Legendary) + 'aspect2' (ô thêm của Amulet)
  function aspectIds(slot, g, data) {
    if (!g || !data) return [];
    const out = [];
    if (g.kind === 'legendary' && g.aspect) out.push(['aspect', g.aspect]);
    if (g.aspect2 && extraAspectSlot(slot, data)) out.push(['aspect2', g.aspect2]);
    return out.filter(([, id]) => data.aspects[id]);
  }
  // Aspect trên vũ khí 2 tay ×2, Amulet ×1.5 (§6.2a)
  function aspectFactor(slot, g, data) {
    if (/Amulet/.test(slot)) return 1.5;
    return TWO_HAND.test(itemType(slot, g, data)) ? 2 : 1;
  }
  // nhân MỌI số random (Affix_Value) trong mô tả aspect theo §6.2a, cả số không có % (maxroll: Ferocious Aspect 6 → 12 trên vũ khí 2 tay, 9 trên Amulet);
  // số cố định (Static Value, c-number) và chu kỳ "every N seconds" giữ nguyên
  // như maxroll (vd Exploiter's trên Amulet: "50%[+] increased Crowd Control Duration" · "75%[x] increased damage")
  // Số đếm (stack, charge, rank, Dominance) là số nguyên: game ghi Floor(Affix_Value) / Ceil(Affix_Value) trong mô tả (datamine StringList)
  const WHOLE_ASPECT = [[/^Your Maximum Overpower is increased by/, Math.floor], [/^Your Defensive Skills gain additional/, Math.floor], [/^Gain \+?[\d.]+ Maximum Dominance/, Math.floor],
    [/^Gain \+?[\d.]+ to Agility and Subterfuge Skills/, Math.floor], [/^Crowd Controlling an enemy grants [\d.]+ Resolve/, Math.ceil]];
  function scaleAspectDesc(html, k) {
    if (k === 1) return html;
    const whole = (WHOLE_ASPECT.find(([re]) => re.test(P.plain(html).replace(/\s+/g, ' ').trim())) || [])[1];
    const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
    return String(html).replace(/(<span class="c-random">)([^<]*?)(?:<span class="rv" data-v="([\d.]+)">[^<]*<\/span>|([\d.]+))(%?)/g, (all, a, pre, rv, num, p, at, full) => {
      if (!p && /\bevery\s*$/i.test(full.slice(0, at).replace(/<[^>]*>/g, ''))) return all;
      const raw = parseFloat(rv || num) * k, v = whole && !p ? whole(raw + (whole === Math.floor ? 1e-6 : -1e-6)) : raw;
      const shown = fmt(v);
      return a + pre + (rv && Math.abs(parseFloat(shown) - v) >= 0.01 ? `<span class="rv" data-v="${Math.round(v * 1e4) / 1e4}">${shown}</span>` : shown) + p;
    });
  }

  // Horadric Aspect: như aspect, vũ khí 2 tay ×2 (maxroll lt(): mọi affix có magicType trên 2H nhân 2); "+1 Set count" giữ nguyên
  function horadricText(slot, g, data) {
    const hz = P.talisman && P.talisman.horadricOf(g);
    if (!hz) return '';
    const k = hz.kind === 'setcount' ? 1 : slotMult(slot, g, data);
    return k === 1 ? hz.text : scaleText(hz.text, k, /Skills?\s*$/.test(P.plain(hz.text))).html; // rank skill: số nguyên
  }

  // Armor gốc của món giáp ở IP 900 (maxroll: 10018 × (1+quality/100) × tỉ lệ slot)
  const ARMOR_SLOT = { Chest: 0.28, Helm: 0.16, Gloves: 0.08, Pants: 0.2, Boots: 0.08, Offhand: 0.12 };
  // Sát thương vũ khí: min = round((base−delta)·(1+quality/100)), max = round((base−delta)·(1+quality/100) + 2·delta), + dòng +Weapon Damage (§6.1)
  function weaponOf(slot, g, data) {
    const wt = (data.weaponTypes || {})[itemType(slot, g, data)];
    if (!wt) return null;
    const q = itemQuality(g, data);
    const lo = (wt.base - wt.delta) * (1 + q / 100);
    let min = Math.round(lo), max = Math.round(lo + 2 * wt.delta);
    const il = itemLines(slot, g, data);
    [...il.affixes, ...il.tempers, ...il.transfig].forEach((l) => {
      classifyLine(l.text, 'dex').forEach((c) => { if (c.bucket === 'weapon_flat') { min += l.value; max += l.value; } });
    });
    return { slot, type: itemType(slot, g, data), min, max, aps: wt.speed };
  }

  // Thuộc tính gốc của item (như maxroll Jl()): giáp → Armor, trang sức → All Resist, vũ khí → damage + tốc độ.
  // Item Power 900: Armor 10018 × tỉ lệ slot, Ring 173, Amulet 230; tất cả × (1 + Quality%).
  const speedLabel = (x) => (x < 0.85 ? '(Very Slow)' : x < 0.95 ? '(Slow)' : x > 1.15 ? '(Very Fast)' : x > 1.05 ? '(Fast)' : '');
  function baseStats(slot, g, data) {
    data = data || P.data();
    if (!g) return {};
    const k = 1 + itemQuality(g, data) / 100;
    const bt = itemType(slot, g, data) || '';
    const w = weaponOf(slot, g, data);
    if (w) return { damage: { min: w.min, max: w.max, speed: w.aps, dps: ((w.min + w.max) / 2) * w.aps, label: speedLabel(w.aps) } };
    if (/Ring/.test(slot)) return { resist: Math.round(173 * k) };
    if (slot === 'Amulet') return { resist: Math.round(230 * k) };
    const pct = ARMOR_SLOT[slot] || (/Chest/.test(bt) ? 0.28 : 0);
    return pct ? { armor: Math.round(10018 * k * pct) } : {};
  }


  // ======================================================================
  // Paragon §6.4 (như maxroll): glyph khuếch đại node trong bán kính (NodeAmplification) +
  // bonus của node Rare khi tổng stat đủ yêu cầu (reqBase + reqPerBoard × thứ tự board)
  // ======================================================================
  const CORE_NAMES = ['Strength', 'Dexterity', 'Intelligence', 'Willpower'];
  // nhóm nguồn Paragon trong tooltip Stats: gộp theo loại node (tổng Normal / Magic / Rare / Legendary)
  const PG_GROUP = { normal: 'Normal Nodes', magic: 'Magic Nodes', rare: 'Rare Nodes', legendary: 'Legendary Nodes' };
  function glyphSocket(b, data) {
    const pd = data && data.paragon, def = pd && pd.boards[b.id];
    if (!def) return -1;
    return def.cells.findIndex((k) => k && pd.nodes[k] && pd.nodes[k].rarity === 'socket');
  }
  // ô idx có trong bán kính glyph đang gắn (socket đã cộng) không
  function inGlyphRange(b, idx, data) {
    const pd = data.paragon, def = pd.boards[b.id], gl = b.glyph && pd.glyphs[b.glyph];
    const sIdx = glyphSocket(b, data);
    if (!gl || sIdx < 0 || !(b.alloc || []).includes(sIdx)) return false;
    const W = def.width;
    return Math.abs(Math.floor(idx / W) - Math.floor(sIdx / W)) + Math.abs((idx % W) - (sIdx % W)) <= (gl.radius || 5);
  }
  // hệ số khuếch đại của glyph cho node (1 = không)
  function glyphAmp(b, idx, data) {
    const pd = data.paragon, def = pd.boards[b.id], gl = b.glyph && pd.glyphs[b.glyph];
    const n = def && pd.nodes[def.cells[idx]];
    if (!n || !gl || !(gl.amp || []).length || !inGlyphRange(b, idx, data)) return 1;
    return gl.amp.reduce((k, a) => (a.rarity === n.rarity ? k * (1 + a.value) : k), 1);
  }
  // Glyph như maxroll: "For every 5 <Stat> purchased within range … +X%" tính liên tục theo số điểm (59 / 5 × X), không làm tròn xuống.
  // X trong mô tả đã làm tròn 1 số lẻ → số gốc ở level 150: (base + 149 × perLevel) × budget × 500
  const GLYPH_PER5 = { 8: 8.0355, 9.3: 9.2874, 12.1: 12.05325, 16.1: 16.071, 18.1: 18.079875, 24.1: 24.1065, 43.5: 43.4775 };
  // Bonus thêm của glyph cần đủ stat ĐÃ CỘNG trong bán kính (tính cả phần glyph khuếch đại): "Requires 25 Intelligence".
  // → { g, inRange, stats: { Strength: … }, attr, need, have, met, per: { attr, pct, value } }
  function glyphInfo(b, bi, data) {
    const pd = data.paragon, def = pd && pd.boards[b.id], g = def && b.glyph && pd.glyphs[b.glyph];
    if (!g) return null;
    const active = (b.alloc || []).includes(glyphSocket(b, data)), stats = {};
    if (active) (b.alloc || []).forEach((idx) => {
      if (!inGlyphRange(b, idx, data)) return;
      const pn = paragonNode(b, bi, idx, data);
      (pn ? pn.stats : []).forEach((st) => { const m = (st.attr || '').match(/^(Strength|Dexterity|Intelligence|Willpower)_Core$/); if (m) stats[m[1]] = (stats[m[1]] || 0) + st.value; });
    });
    const rq = P.plain(g.req || '').match(/([\d.]+) (Strength|Dexterity|Intelligence|Willpower)/);
    const need = rq ? +rq[1] : 0, attr = rq ? rq[2] : null, have = attr ? stats[attr] || 0 : 0;
    const pm = plainBr(g.desc).replace(/,/g, '').match(/For every 5 (\w+) purchased within range,? (.+?)\+?([\d.]+)%/);
    const per = pm ? { attr: pm[1], what: pm[2], text: pm[3], pct: GLYPH_PER5[pm[3]] || +pm[3], have: stats[pm[1]] || 0 } : null;
    if (per) per.value = per.pct * per.have / 5;
    return { g, active, stats, attr, need, have, met: active && have >= need, per };
  }
  // phần glyph "For every 5 <Stat> purchased within range" quy đổi từ riêng 1 node (0 nếu node ngoài vùng / không có stat đó)
  function glyphFromNode(b, bi, idx, data) {
    const gi = glyphInfo(b, bi, data), pn = gi && gi.active && gi.per && inGlyphRange(b, idx, data) && paragonNode(b, bi, idx, data);
    return pn ? { g: gi.g, value: pn.stats.filter((st) => st.attr === gi.per.attr + '_Core').reduce((t, st) => t + st.value, 0) * gi.per.pct / 5 } : null;
  }
  // tổng Strength / Dexterity / Intelligence / Willpower: (gốc + các dòng "+N <Stat>" / "+N All Stats") × (1 + Σ "+N% <Stat>" / "+N% All Stats")
  // Chỉ số phụ (maxroll Core_Stat_Minor_Benefit_Scalar_*): mỗi điểm Strength +2 Armor, mỗi điểm Intelligence +0.4 kháng mọi hệ
  const CORE_MINOR = R.coreMinor;
  // Chỉ số cho Critical Strike Chance của từng class (datamine critAttribute): +0.0025% mỗi điểm (FORMULA §3)
  // Chỉ số cho Resource Generation của từng class (datamine resourceAttribute): +0.005% mỗi điểm
  const RES_STAT = { rogue: 'Strength', druid: 'Intelligence', spiritborn: 'Intelligence', warlock: 'Intelligence',
    sorcerer: 'Willpower', barbarian: 'Willpower', necromancer: 'Willpower', paladin: 'Willpower' };
  const CRIT_STAT = { rogue: 'Intelligence', paladin: 'Intelligence', spiritborn: 'Strength', warlock: 'Strength',
    sorcerer: 'Dexterity', druid: 'Dexterity', barbarian: 'Dexterity', necromancer: 'Dexterity' };
  // { flat: gốc + Σ số cộng, inc: Σ % } của 4 chỉ số chính
  function coreParts(raw, cls) {
    const bs = BASE_STATS[cls] || {};
    const t = { Strength: bs.str || 0, Dexterity: bs.dex || 0, Intelligence: bs.int || 0, Willpower: bs.wil || 0 };
    const inc = { Strength: 0, Dexterity: 0, Intelligence: 0, Willpower: 0 };
    (raw || []).forEach((r) => {
      const m = String(r.text).replace(/,/g, '').match(/^\+?([\d.]+)(%?) (Strength|Dexterity|Intelligence|Willpower|All Stats)$/);
      if (!m) return;
      const o = m[2] ? inc : t, x = m[2] ? +m[1] / 100 : +m[1];
      (m[3] === 'All Stats' ? CORE_NAMES : [m[3]]).forEach((k) => { o[k] += x; });
    });
    return { flat: t, inc };
  }
  function coreTotals(raw, cls) {
    const { flat: t, inc } = coreParts(raw, cls);
    CORE_NAMES.forEach((k) => { t[k] *= 1 + inc[k]; });
    return t;
  }
  // số node sau khuếch đại: ≥ 10 làm tròn số nguyên như maxroll (10% × 4.975 → +50% Damage)
  const scaleNum = (html, k, int) => String(html).split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part
    : part.replace(/\d+(?:\.\d+)?/, (tok) => { const v = parseFloat(tok) * k; return int || v >= 10 ? String(Math.round(v)) : fmtVal(v, tok.includes('.') ? tok : tok + '.0'); }))).join('');
  // 1 node đã khuếch đại: { n, k, stats: [{ attr, value, text, amp }], bonus: { text, value, attr, need, have, met } }
  function paragonNode(b, bi, idx, data, core) {
    const pd = data.paragon, def = pd && pd.boards[b.id];
    const n = def && pd.nodes[def.cells[idx]];
    if (!n) return null;
    const k = glyphAmp(b, idx, data);
    const stats = (n.stats || []).map((st) => {
      const isCore = /_Core$/.test(st.attr || '');
      return { attr: st.attr, value: (+st.value || 0) * k, text: k === 1 ? st.text : scaleNum(st.text, k, isCore), amp: k !== 1 };
    });
    let bonus = null;
    if (n.bonus && n.bonus.text) {
      const need = (n.bonus.reqBase || 0) + (n.bonus.reqPerBoard || 0) * bi;
      const have = core && n.bonus.reqAttr ? core[n.bonus.reqAttr] || 0 : null;
      bonus = { text: k === 1 ? n.bonus.text : scaleNum(n.bonus.text, k, false), attr: n.bonus.reqAttr, need, have, met: have != null && have >= need, amp: k !== 1 };
    }
    return { n, k, stats, bonus };
  }

  // ======================================================================
  // collect(v): gom mọi nguồn → sources [{ key, src, label, text, bucket, value, cond, on }]
  // ======================================================================
  // §5 Torment (mặc định 12): hệ số Ideal Armor / Resistance của bậc → mức trừ = tổng × m / (1 + m)
  const TORMENT_DEFAULT = R.tormentLevel;
  function tormentOf(ctx, data) {
    const lv = ctx.tormentLevel == null ? TORMENT_DEFAULT : +ctx.tormentLevel;
    const t = ((data && data.torment) || [])[lv - 1];
    return t ? { level: lv, name: t.name, tier: t.tier, armor: t.armor, res: t.res } : { level: 0, name: 'Không Torment', tier: 0, armor: 0, res: 0 };
  }
  // Season 16: Torment không trừ Armor / kháng (FORMULA §5) — m (Ideal modifier) chỉ chỉnh damage quái
  const tormentPenalty = () => 0;

  // Lấy MAX: mục tiêu mặc định là Elite, bị khống chế (CC), còn nhiều máu (Healthy) và Vulnerable, đứng gần
  const defaultCtx = () => ({ skill: null, vuln: true, dot: false, close: true, distant: false, cc: true, elite: true, healthy: true, injured: false,
    dtype: 'auto', overpower: null, tormentLevel: TORMENT_DEFAULT, monsterDr: MONSTER_DR, pct: null, rank: null, off: {}, on: {} });

  // Tag thêm từ nâng cấp ĐÃ HỌC: "Shadow Clone becomes a Marksman and a Trap Skill" (Sentry), "Dash is also a Grenade Skill"…
  function grantedTags(v, data, s) {
    const alloc = (v.skills && v.skills.tree) || {}, out = [];
    ((data.skillTree || {}).nodes || []).forEach((n, i) => {
      if (n.kind !== 'mod' || n.power !== s.id || !(alloc[i] > 0)) return;
      const mod = (s.mods || []).find((x) => x.key === n.mod);
      sentences(mod ? mod.desc : '').forEach((t) => {
        const at = t.indexOf(s.name);
        const m = at >= 0 && t.slice(at).match(/\b(?:is|becomes)(?: now)?(?: also)? an? ([A-Z]\w+)(?: and an? ([A-Z]\w+))? [Ss]kill\b/);
        if (m) out.push(...m.slice(1).filter(Boolean));
        const many = at >= 0 && t.slice(at).match(/\b(?:is|becomes)(?: now)?(?: also)? an? ((?:[A-Z]\w+, )+(?:and )?[A-Z]\w+) [Ss]kill\b/); // "a Pyromancy, Shock, and Frost Skill"
        if (many) out.push(...many[1].split(/, (?:and )?/));
      });
    });
    return out;
  }
  // Tag của skill sau các nhánh đã học. dropTags[skill][nhánh] (hoặc hàm (skill, mod)) = tag bị thay ("becomes a Core Skill" bỏ tag cũ)
  // Luật chung mọi class: nhánh ghi "<skill> becomes a / is now a <nhóm> Skill" = ĐỔI nhóm → mất nhóm gốc (Rabies: Wrath → Core);
  // "is also / is now also a …" = chỉ thêm. Đổi trường phái (Cutthroat ↔ Marksman, Shock ↔ Frost…) khai báo ở dropTags của class
  const GROUPS = ['Basic', 'Core', 'Defensive', 'Wrath', 'Brawling', 'Weapon Mastery', 'Macabre', 'Justice', 'Valor', 'Mastery', 'Conjuration', 'Companion', 'Focus', 'Potency', 'Agility', 'Subterfuge', 'Ultimate'];
  function swapsGroup(s, mod) {
    return GROUPS.includes(s.category) && sentences(mod.desc).some((t) => {
      const at = t.indexOf(s.name), m = at >= 0 && t.slice(at + s.name.length).match(/^ (?:becomes|is now) an? ([A-Z]\w+(?: Mastery)?) [Ss]kill\b/);
      return !!m && m[1] !== s.category && GROUPS.includes(m[1]);
    });
  }
  function ownTags(v, data, s) {
    const def = clsDef().dropTags, drop = typeof def === 'function' ? def : def && def[s.id] && ((q, m) => def[q.id][m.key]), alloc = (v.skills && v.skills.tree) || {};
    const off = drop ? data.skillTree.nodes.filter((n, i) => n.kind === 'mod' && n.power === s.id && alloc[i] > 0).flatMap((n) => { const m = (s.mods || []).find((x) => x.key === n.mod); return (m && drop(s, m)) || []; }) : [];
    if (data.skillTree && data.skillTree.nodes.some((n, i) => n.kind === 'mod' && n.power === s.id && alloc[i] > 0 && (s.mods || []).some((x) => x.key === n.mod && swapsGroup(s, x)))) off.push(s.category);
    return [s.category, ...(s.tags || []), ...grantedTags(v, data, s)].filter((t) => t && !off.includes(t));
  }
  const skillTags = (v, data, s) => [...new Set([...ownTags(v, data, s), ...(clsDef().extraTags ? clsDef().extraTags(classEnv(v, data), s) : [])].filter(Boolean))];

  // Skill không có trên cây mà cơ chế class cho (Soul Shard của Warlock): true = đang có, false = chưa chọn, null = skill thường
  function granted(v, data, id) {
    const g = clsDef().grantedSkills;
    if (!g || !g[id]) return null;
    if (P.mechanic.state(v).sel.includes(g[id])) return true;
    const st = P.talisman.setState(v.talisman, v.gear), count = (name) => Object.entries(st.count).reduce((a, [sid, n]) => a + ((data.charmSets[sid] || {}).name === name ? n : 0), 0);
    return !!clsDef().grantedAll && clsDef().grantedAll(count);
  }

  // Build có nguồn tạo ra trạng thái đó không (FORMULA §6.5b): đọc mô tả skill trên bar + nhánh đã học, aspect, unique, charm,
  // bonus set, cơ chế class, node Legendary, glyph. Câu chỉ HƯỞNG trạng thái ("while Fortified", "to Bleeding enemies") không tính.
  const VERB = "\\b(?:grants?|gain(?:s|ing)?|inflicts?|inflicting|appl(?:y|ies|ying)|deal(?:s|ing)?|causes?|causing|becomes?|make(?:s|ing)?|creat(?:es?|ing)|forms?|generates?|receives?|provides?|leav(?:es?|ing)|has|have|for|and|also|additional|seconds of|converted to|as|into|now)\\b";
  const GIVES = {
    Fortify: /\bFortif(?:y|ies|ying|ication)\b(?! Generation)|\bFortified for\b/, Barrier: new RegExp(VERB + '[^.•]*?\\bBarrier\\b|\\bA Barrier\\b', 'i'), Berserking: new RegExp(VERB + '[^.•]*?\\bBerserk(?:ing)?\\b', 'i'),
    Bleeding: new RegExp(VERB + '[^.•]*?\\bBleed(?:s|ing)?\\b|\\d% (?:\\w+ )?Bleeding damage\\b(?! bonus)'), Burning: new RegExp(VERB + '[^.•]*?\\bBurn(?:s|ing)?\\b|\\bBurn(?:s|ing) (?:enem|the )|\\bignites\\b|\\d% (?:\\w+ )?Burning damage\\b(?! bonus)'), Poisoned: new RegExp(VERB + '[^.•]*?\\bPoison(?:s|ed|ing)?\\b|\\bPoisons\\b|\\d% (?:\\w+ )?Poisoning damage\\b(?! bonus)'),
    Resolve: new RegExp(VERB + '[^.•]*?\\bResolve\\b'), Corrupted: /\bCorrupt(?:s|ing|ed)?\b|Shadow damage over/, Weakened: /\bWeaken(?:s|ing)?\b|(?:becomes?|are(?: also)?|and|is) Weakened|\bWeakened (?:for|and Vulnerable for) \d|\bmakes? [^.•]*Weakened/, Fear: /\bFear(?:s|ing)?\b|(?:becomes?|are) Feared/,
  };
  const ONLY_USES = /\bno longer [^.•]*|\balready (?:Burning|Bleeding|Poisoned)|\binstead of Bleeding|\byour (?:Burning|Bleeding|Poisoning)\b|\btake [^.]*? as Burning|\b(?:while|when|if) (?:you (?:are|have)(?: an?)? |they are )?(?:\w+ )?(?:Fortified|Barrier|Berserking|Bleeding|Burning|Poisoned|Weakened)\b|\b(?:to|against|from) (?:\w+ )?(?:Bleeding|Burning|Poisoned|Corrupted|Weakened|Feared)\b|\b(?:Bleeding|Burning|Poisoned|Weakened) (?:enem\w+|targets?)|increased (?:Bleeding|Burning|Poison\w*)(?: damage)?|\b(?:Bleeding|Burning|Poison\w*) (?:damage|effects?|durations?) (?:is |are |last|by )|Berserking's|Barrier Generation/gi;
  function givesOf(env) {
    let texts = null;
    const memo = {}, all = () => {
      if (texts) return texts;
      const { v, data } = env, add = (l, t) => { if (t) texts.push([l, plainBr(t).replace(/&#39;/g, "'").replace(/\s+/g, ' ').replace(ONLY_USES, ' ')]); };
      texts = [];
      env.bar.forEach((id) => { const s = data.skills[id]; add(s.name, env.text(id)); env.modKeys(id).forEach((k) => add(`${s.name} — ${env.modName(id, k)}`, env.mod(id, k))); });
      env.powers.forEach((p) => add(p.name, p.desc));
      env.mechs.forEach((p) => add(p.name, p.desc));
      if (P.talisman) P.talisman.sources(v).filter((t) => t.kind === 'power' && /^tal:set:/.test(t.key)).forEach((t) => add(t.label, t.html));
      const pd = data.paragon;
      ((v.paragon || {}).boards || []).forEach((b, bi) => {
        if (!pd || !pd.boards[b.id]) return;
        (b.alloc || []).forEach((i) => { const n = paragonNode(b, bi, i, data); if (n && n.n.rarity === 'legendary') add(n.n.name, n.n.desc); });
        const g = glyphInfo(b, bi, data);
        if (g && g.active) add(g.g.name, g.g.desc);
      });
      return texts;
    };
    return (st) => (memo[st] = memo[st] || all().filter(([, t]) => GIVES[st].test(t)).map(([l]) => l));
  }

  // Môi trường cho cơ chế riêng của class (js/classes/<class>.js): đồ đang mặc, nhánh skill đã học (theo rank), bonus set, dòng chỉ số.
  // Nhớ theo nội dung build; collect() thêm phần theo skill đang tính (ctx, sk, weapons, arsenal, berserk).
  function classEnv(v, data) {
    return memoBuild('env', v, null, () => {
      const cdef = clsDef(), cls = P.build.cls, setSt = P.talisman ? P.talisman.setState(v.talisman, v.gear) : null;
      const st = buildSources(v, data, cls, MAIN_STAT[cls] || 'dex', setSt);
      const bar = (v.skills.bar || []).filter((x, i, a) => x && data.skills[x] && a.indexOf(x) === i);
      const powers = [];
      Object.entries(v.gear || {}).forEach(([slot, g]) => {
        if (!g) return;
        aspectIds(slot, g, data).forEach(([, id]) => powers.push({ name: data.aspects[id].name, desc: scaleAspectDesc(rawVals(data.aspects[id].desc), aspectFactor(slot, g, data)), k: 1 }));
        const u = g.kind === 'unique' && data.uniques[g.unique];
        if (u) powers.push({ name: u.name, desc: rawVals(u.desc), k: 1, unique: true });
      });
      // unique gắn dạng charm: power của món vẫn có tác dụng
      const tl = v.talisman || {}, seal = tl.seal && (data.seals || {})[tl.seal.id];
      (seal ? (tl.charms || []).slice(0, seal.slots) : []).forEach((c) => {
        const x = c && data.charms[c.id];
        if (x && !x.set && (x.desc || x.power)) powers.push({ name: x.name, desc: rawVals(x.desc || x.power), k: 1, unique: true, charm: true });
      });
      const worn = weaponsOn(v, data), cache = new Map(), mechs = P.mechanic ? P.mechanic.powers(v, data) : [];
      const learned = (id) => {
        if (cache.has(id)) return cache.get(id);
        const s = data.skills[id], rk = rankFor(s, v, data, st.rankBonus), rank = Math.max(1, rk.total), mods = new Map();
        rk.mods.forEach((m) => mods.set(m.key, m));
        (cdef.freeMods ? cdef.freeMods(env) : []).forEach(([, sid, keys]) => { if (sid === id) (s.mods || []).filter((m) => keys.includes(m.key)).forEach((m) => mods.set(m.key, m)); });
        const o = { mods, rank, text: plainBr(rankText(s.desc, s.rk, rank)) };
        cache.set(id, o);
        return o;
      };
      const env = {
        v, data, bar, powers, worn, raw: st.raw, mechs, weapons: [], arsenal: null, ctx: {}, sk: null, id: null, berserk: false, crit: 0,
        expertise: [...new Set(worn.map((w) => w.type))],
        wears: (n) => powers.some((p) => p.name === n || (p.unique && p.name === n + ' (Crucible)')),
        aspect: (n) => powers.find((p) => !p.unique && p.name === n) || null,
        unique: (n) => powers.find((p) => p.unique && p.name === n) || null,
        setCount: (n, need) => !!setSt && Object.entries(data.charmSets || {}).some(([sid, cs]) => cs.name === n && cs.bonuses.some((b) => b.n === need && (setSt.count[sid] || 0) >= setSt.need(b))),
        onBar: (id) => bar.includes(id),
        mech: (n) => mechs.some((p) => p.id === n || p.name === n), // cơ chế class đang chọn (js/mechanic.js)
        minionType: (id) => P.mechanic.type(v, data, id),
        mods: (id) => learned(id).mods, modKeys: (id) => [...learned(id).mods.keys()], modName: (id, k) => learned(id).mods.get(k).name,
        mod: (id, k) => { const l = learned(id), m = l.mods.get(k); return m ? plainBr(rankText(m.desc, m.rk, l.rank)) : ''; },
        text: (id) => learned(id).text,
        tags: (id) => skillTags(v, data, data.skills[id]),
        makes(s, kind) { return cdef.makes ? cdef.makes(this, s, kind) : false; },
        cdr: stackRed(st.raw.map((r) => { const m = r.text.match(/^\+?([\d.]+)% Cooldown Reduction$/); return { value: m ? parseFloat(m[1]) / 100 : 0 }; })),
      };
      let damaging = null;
      env.gives = givesOf(env);
      Object.defineProperty(env, 'damaging', { get: () => (damaging = damaging || bar.filter((x) => dealsDamage(v, data, x))) });
      Object.defineProperty(env, 'maxResource', { get() { return CLASS_RESOURCE[P.build.cls] ? maxResource(this) : 0; } });
      if (cdef.ancients) env.ancients = cdef.ancients(env);
      env.berserkFrom = cdef.berserkFrom ? cdef.berserkFrom(env) : [];
      return env;
    });
  }
  // vũ khí đang mang (theo thứ tự ô của class)
  const weaponsOn = (v, data) => (clsDef().weaponSlots || ['Ranged', 'Weapon1', 'Weapon2']).map((s) => v.gear[s] && weaponOf(s, v.gear[s], data)).filter(Boolean);

  function skillInfo(v, data, ctx) {
    const bar = (v.skills.bar || []).filter(Boolean);
    const id = ctx.skill && data.skills[ctx.skill] ? ctx.skill : bar.find((x) => dealsDamage(v, data, x)) || null;
    const s = id ? data.skills[id] : null;
    if (!s) return null;
    const tree = data.skillTree || { nodes: [] };
    const alloc = v.skills.tree || {};
    let rank = 0, pct = null, pctFrom = 'mô tả skill';
    tree.nodes.forEach((n, i) => {
      if (n.power !== id || !alloc[i]) return;
      if (n.kind === 'skill') rank += alloc[i];
      if (n.kind === 'mod' && !clsDef().parts) {
        const mod = (s.mods || []).find((x) => x.key === n.mod);
        const mm = mod && P.plain(mod.desc).match(/deals? ([\d.]+)% damage/i);
        if (mm) { pct = parseFloat(mm[1]) / 100; pctFrom = 'nâng cấp ' + mod.name; }
      }
    });
    if (!rank && granted(v, data, id)) rank = 1;
    if (pct == null) {
      const mm = P.plain(s.desc).match(/([\d.]+)% damage/i);
      pct = mm ? parseFloat(mm[1]) / 100 : 0;
    }
    const tags = skillTags(v, data, s);
    return { id, s, rank, pct, pctFrom, tags };
  }

  // Clone bắt chước skill trên bar: thường trực nhờ set (khai báo ở classes/<class>.js) → tên bộ set;
  // không có set thì skill clone phải nằm trên bar (tính lúc clone đang tồn tại) và chưa học nhánh đổi hẳn cách đánh (c.ownAttack) → 'bar'
  const mimicOf = (v, data, id) => (v.skills.bar || []).filter((x, i, a) => x && x !== id && a.indexOf(x) === i && dealsDamage(v, data, x));
  function cloneFrom(v, data, id) {
    const c = clsDef().clone;
    if (!c || c.id !== id || !P.talisman) return null;
    const own = (data.skillTree.nodes || []).some((n, i) => n.kind === 'mod' && n.power === id && n.mod === c.ownAttack && (v.skills.tree || {})[i] > 0);
    const from = c.from(data, P.talisman.setState(v.talisman, v.gear)) || (!own && (v.skills.bar || []).includes(id) ? 'bar' : null);
    return from && mimicOf(v, data, id).length ? from : null;
  }
  // tag của clone: của chính nó theo nhánh đã học (Sentry: bỏ Cutthroat, thêm Marksman + Trap)
  const cloneTags = (v, data, id) => skillTags(v, data, data.skills[id]);
  // NƠI DUY NHẤT quyết định một phần sát thương mang tag nào (bảng ở FORMULA-rogue R3). Mọi điều kiện tag đều hỏi hàm này:
  //   have = tag để NHẬN bonus ("Cutthroat Skills deal …") · deny = tag để bị LOẠI ("Non-Basic and Non-Core Skills")
  //   imbueOt: Overtime do Imbuement gây ra · own: tag của chính Shadow Clone (null: nhân vật tự đánh)
  function tagView(tags, { own = null, imbueOt = false, imbued = false } = {}) {
    const self = imbueOt ? ['Imbuement', ...(own || [])] : own || tags;
    const have = new Set(imbueOt ? self : [...tags, ...(own || []), ...(imbued ? ['Imbued'] : [])]), deny = new Set(self);
    if (!deny.has('Basic')) have.add('Non-Basic');
    return { have, deny };
  }
  // damage của clone = skill mạnh nhất của nhân vật: đòn × N%, Overtime của Imbuement giữ nguyên
  function cloneBreakdown(v, data, s, from, over) {
    const c = clsDef().clone, m = mimicOf(v, data, s.id).map((x) => skillBreakdown(v, x, { ...over, as: s.id })).reduce((a, b) => (b.total > a.total ? b : a));
    const r = run(v, { ...over, skill: s.id }), rk = rankFor(s, v, data, r.rankBonus);
    const rank = Math.max(1, rk.total), pct = parseFloat((P.plain(rankText(s.desc, s.rk, rank)).match(c.pct) || [])[1]) || 0, k = pct / 100;
    const mimic = c.mimicsImbue(r.src);
    const dots = m.dots.filter((x) => !x.imbue || mimic).map((x) => (x.imbue ? { ...x, base: m.hitBase } : { ...x, pct: x.pct * k, raw: x.raw * k, final: x.final * k, base: m.hitBase * k }));
    const dotFinal = dots.reduce((a, x) => a + x.final, 0), hitFinal = m.hitFinal * k, dotPct = dots.reduce((a, x) => a + x.pct, 0);
    return { ...m, id: s.id, name: s.name, rank, hitPct: m.hitPct * k, hitPctBase: m.hitPctBase * k, dots, dotPct, hitBase: m.hitBase * k, dotBase: m.base1 * dotPct,
      hitFinal, dotFinal, total: hitFinal + dotFinal, clone: { of: m.id, name: m.name, tags: cloneTags(v, data, s.id), pct, from, mimic, hitPct: m.hitPct } };
  }

  // Skill có tự gây damage không (Imbuement, Dark Shroud, Concealment… → không): chỉ skill này mới tính / so sánh
  function dealsDamage(v, data, id) {
    const s = data.skills[id];
    if (!s || s.isPassive || isImbue(id)) return false;
    if (cloneFrom(v, data, id)) return true;
    if (clsDef().parts) {
      const p = clsDef().parts(Object.assign(Object.create(classEnv(v, data)), { id, arsenal: 'blunt' }));
      return !!p && (p.hit > 0 || p.more.length > 0);
    }
    return skillDamageTokens(s.desc).length > 0 || RATIO.test(P.plain(s.desc)) || /^nâng cấp/.test(skillInfo(v, data, { skill: id }).pctFrom);
  }

  // Số trong mô tả skill / mod theo rank (data rk: số thứ i trong text → giá trị ở rank 1..80), như tooltip maxroll
  function rankText(html, rk, rank) {
    if (!rk || !rank || rank <= 1) return html;
    let i = -1;
    return String(html).split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part : part.replace(/\d+(?:\.\d+)?/g, (tok) => {
      i++;
      const col = rk[i];
      return col ? String(+col[Math.min(rank, col.length) - 1].toFixed(2)) : tok;
    }))).join('');
  }

  // tên nguồn "+N to <Skill>" như maxroll (Amulet, Charm 1, Seal…)
  function rankSrcLabel(r) {
    const m = /^tal:(\d+):/.exec(r.key);
    if (m) return 'Charm ' + (+m[1] + 1);
    if (/^tal:seal/.test(r.key)) return 'Seal';
    if (/:horadric$/.test(r.key)) return r.label + ' (Horadric)';
    return r.label;
  }
  const rankHits = (r, s, tags) => { const t = r.target.replace(/ Skills$/, ''); return t === 'All' || t === s.name || tags.includes(t); };

  // Rank của 1 skill (như maxroll): điểm skill tree + "+N to …" từ đồ / talisman (chỉ khi skill đã học ≥ 1 điểm),
  // kèm danh sách mod (Upgrade / Side) đã học
  function rankFor(s, v, data, rankBonus) {
    const tree = data.skillTree || { nodes: [] }, a = (v.skills && v.skills.tree) || {};
    let base = 0;
    const mods = [];
    tree.nodes.forEach((n, i) => {
      if (n.power !== s.id || !(a[i] > 0)) return;
      if (n.kind === 'skill') base += a[i];
      else if (n.kind === 'mod') { const m = (s.mods || []).find((x) => x.key === n.mod); if (m) mods.push(m); }
    });
    if (!base && granted(v, data, s.id)) base = 1;
    const items = base > 0 ? (rankBonus || []).filter((r) => !r.off && rankHits(r, s, ownTags(v, data, s))).map((r) => ({ label: rankSrcLabel(r), n: r.n, src: r.src })) : [];
    return { base, items, mods, total: base + items.reduce((x, r) => x + r.n, 0) };
  }

  // Icon của skill theo Upgrade đang bật (maxroll Ja(): mod có modIcon thì lấy icon của mod), vd Shadow Clone + Sentry → icon xanh.
  // Chỉ nhánh chính (có frame) mới đổi icon; tính cả nhánh do unique / set cho. FORMULA §7.2
  function skillIcon(s, v, data) {
    v = v || P.variant(); data = data || P.data();
    const on = classEnv(v, data).mods(s.id), m = (s.mods || []).find((x) => x.frame && x.icon && on.has(x.key));
    return m ? m.icon : s.icon;
  }

  // Cooldown gốc + số Charge của skill sau các Upgrade đã học / được set cho miễn phí. Chỉ tính phần luôn có tác dụng;
  // giảm theo tình huống ("per enemy", "each time", "Lucky Hit"…) không tính. Skill không còn cooldown → null
  function cooldownBase(s, rank, mods) {
    const t = P.plain(rankText(s.desc, s.rk, rank));
    const m = t.match(/Cooldown:\s*\d+ per ([\d.]+)/) || t.match(/Cooldown:\s*([\d.]+)/), ch = t.match(/Charges:\s*(\d+)/);
    const o = { base: m ? parseFloat(m[1]) : (clsDef().baseCooldown || {})[s.id] || 0, charges: ch ? +ch[1] : 1, flat: [], onCast: [], charge: [], pct: 1 };
    const own = clsDef().cooldownOf ? clsDef().cooldownOf(s.id, mods.map((x) => x.key)) : null;
    if (own === 0) return null;
    if (own) o.base = own;
    const ch0 = o.charges, name = s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cut = new RegExp(`\\b(?:reduces?|decreases?) (?:the |its |[\\w ]+(?:'|&#39;)s )?Cooldown (?:of ${name} )?by ([\\d.]+)( seconds?|%)`, 'i');
    for (const md of mods) {
      for (const x of sentences(rankText(md.desc, md.rk, rank))) {
        let q;
        if (/no longer has a Cooldown|\bhas no Cooldown/i.test(x)) return null;
        if ((q = x.match(/^Casting [\w ]+ reduces its Cooldown by ([\d.]+) seconds?/i))) { o.onCast.push({ label: md.name, value: +q[1] }); continue; }
        const trig = /^[A-Z]\w+ing (?:your|an?|the)\b|\b(per|each time|when|whenever|after|chance|Killing|killed|Hitting|Critical Strikes with|for each|every)\b/i;
        // "has an additional Charge and refunds a Charge when it kills…": Charge cộng thêm luôn có, điều kiện chỉ của vế sau
        // "now has 3 Charges" (skill chỉ có 1): tổng số Charge
        if ((q = x.match(/\b(?:has|gains?) (\d+|an) (additional |Maximum )?Charges?\b/i)) && !trig.test(x.slice(0, q.index))) { const all = /only has/i.test(x) || +q[1] > 1 && !/additional/i.test(q[2] || '') && (ch0 === 1 || /has/i.test(q[0])); // "has 12 Maximum Charges": tổng, không phải thêm
          const n = +q[1] ? +q[1] - (all ? ch0 : 0) : 1; o.charges += n; o.charge.push({ label: md.name, value: n }); }
        if (trig.test(x)) continue;
        if ((q = x.match(/Cooldown (?:is )?(?:increased|reduced) to ([\d.]+) seconds?/i) || x.match(/(?:with|has) an? ([\d.]+) second (?:Charge )?Cooldown/i))) o.base = +q[1];
        if ((q = x.match(/Cooldown (?:is )?reduced by ([\d.]+) seconds?/i))) o.flat.push({ label: md.name, value: +q[1] });
        else if ((q = x.match(cut)) && / sec/.test(q[2])) o.flat.push({ label: md.name, value: +q[1] });
        else if (q || (q = x.match(/Cooldown(?: and Costs?)? (?:is |are )?reduced by ([\d.]+)%/i))) o.pct *= 1 - q[1] / 100;
        if ((q = x.match(/Cooldown is increased by ([\d.]+) seconds?/i))) o.base += +q[1];
      }
    }
    o.base *= o.pct;
    return o.base ? o : null;
  }
  // Nhiều nguồn giảm % gộp lũy tiến (maxroll operator MultiplyInverse): 1 − Π(1 − x), vd 14% + 14% = 26.04%, không phải 28%
  const stackRed = (l) => 1 - l.reduce((a, x) => a * (1 - x.value), 1);
  // Cooldown như maxroll kx(): (gốc − Σ giây giảm của Upgrade) × Π(1 − từng dòng CDR chung / riêng skill / theo tag), tối thiểu 25% (gốc − giây giảm).
  // CDR chung = các dòng "X% Cooldown Reduction" (gear, temper, charm, seal…); tag: "+X% Marksman Skill Cooldown Reduction"…
  function cooldown(s, rank, res, v) {
    v = v || P.variant();
    const data = P.data(), setSt = P.talisman ? P.talisman.setState(v.talisman, v.gear) : null;
    const mods = rankFor(s, v, data, []).mods;
    if (freeSides(data, setSt).has(s.id)) (s.mods || []).filter((m) => /^Side/.test(m.key) && !mods.includes(m)).forEach((m) => mods.push(m));
    if (clsDef().freeMods) classEnv(v, data).mods(s.id).forEach((m) => { if (!mods.includes(m)) mods.push(m); });
    const o = cooldownBase(s, rank, mods);
    if (!o) return null;
    const tags = skillTags(v, data, s);
    const all = [], tag = {}, own = [];
    ((res && res.raw) || []).forEach((r) => {
      let x;
      if ((x = r.text.match(/^\+?([\d.]+)% Cooldown Reduction$/))) all.push({ label: r.label, at: r.at, text: r.text, value: parseFloat(x[1]) / 100 });
      else if ((x = r.text.match(/\+?([\d.]+)% (\w+)(?: Skill)? Cooldown Reduction$/)) && tags.includes(x[2])) (tag[x[2]] = tag[x[2]] || []).push({ label: r.label, at: r.at, text: r.text, value: parseFloat(x[1]) / 100 });
    });
    // aspect / unique giảm % cho đúng skill này: "Poison Trap's Cooldown is reduced by 50%"
    Object.entries(v.gear || {}).forEach(([slot, g]) => {
      if (!g) return;
      const u = g.kind === 'unique' && data.uniques[g.unique];
      [...aspectIds(slot, g, data).map(([, id]) => data.aspects[id]), ...(u ? [u] : [])].forEach((a) => {
        const i = plainBr(a.desc).split(s.name + "'s Cooldown is reduced by ")[1], q = i && i.match(/^([\d.]+)%/);
        if (q) own.push({ label: a.name, text: plainBr(a.desc), value: parseFloat(q[1]) / 100 });
      });
    });
    const add = (l) => l.reduce((a, x) => a + x.value, 0);
    const start = Math.max(0.25, o.base - add(o.flat));
    let value = Math.max(start * (1 - stackRed([...all, ...own, ...Object.values(tag).flat()])), start * 0.25);
    if (/does not benefit from Cooldown Reduction/i.test(P.plain(s.desc))) { value = start; all.length = own.length = 0; Object.keys(tag).forEach((k) => delete tag[k]); } // Apocalypse (Warlock)
    return { ...o, start, value, all, tag, own, now: Math.max(0, value - add(o.onCast)) };
  }

  // Lucky Hit Chance của skill như maxroll U5(): gốc (data: luck, theo nhánh đã học) × (1 + Σ bonus cộng) × Π(1 + bonus [x]), tối đa 100%.
  // Bonus = mọi dòng "+X% Lucky Hit Chance" (đồ, charm, seal, Paragon) + passive / aspect / cơ chế class trong bảng LUCK (js/rules, js/classes)
  function luckyHit(s, rank, res, v) {
    v = v || P.variant();
    const data = P.data();
    if (!s.luck || !dealsDamage(v, data, s.id)) return null; // skill không gây damage: data ghi 100 mặc định, không có nghĩa
    const env = classEnv(v, data), mods = [...env.mods(s.id).values()];
    if (freeSides(data, P.talisman ? P.talisman.setState(v.talisman, v.gear) : null).has(s.id)) (s.mods || []).filter((m) => /^Side/.test(m.key) && !mods.includes(m)).forEach((m) => mods.push(m));
    const own = mods.filter((m) => m.luck).pop(), base = own ? own.luck : s.luck, add = [], mult = [];
    ((res && res.raw) || []).forEach((r) => {
      const m = r.text.match(/^(?:[^:]+:\s*)?\+?([\d.]+)% Lucky Hit Chance$/);
      if (m) add.push({ label: r.label, at: r.at, text: r.text, value: parseFloat(m[1]) / 100 });
    });
    const table = { ...R.LUCK, ...clsDef().luck };
    if (Object.keys(table).length) {
      let run1 = null;
      const c = {
        env, v, skill: s, run: () => (run1 = run1 || run(v, { skill: s.id })),
        type: (t) => { const r = c.run(), has = [r.dtype, r.imbue && r.imbue.elem].filter(Boolean); return t === 'Non-Physical' ? has.some((x) => x !== 'Physical') : has.some((x) => x.includes(t)); },
        on: (name) => c.run().src.some((x) => x.on && x.label.startsWith(name)), // phần damage / Attack Speed của cùng hiệu ứng đang được tính
      };
      const nodes = (data.skillTree || { nodes: [] }).nodes, tree = v.skills.tree || {};
      const learned = [...new Set(nodes.filter((n, i) => tree[i] && n.power && (data.skills[n.power] || {}).isPassive).map((n) => n.power))];
      [...learned.map((id) => ({ name: data.skills[id].name, text: env.text(id) })), ...[...env.powers, ...env.mechs].map((p) => ({ name: p.name, text: plainBr(p.desc) })),
        ...Object.values(data.charmSets || {}).flatMap((cs) => cs.bonuses.filter((b) => env.setCount(cs.name, b.n)).map((b) => ({ name: cs.name, text: plainBr(b.text) })))]
        .forEach((p) => {
          const x = table[p.name] && /Lucky Hit Chance/.test(p.text) && table[p.name](p.text, c);
          if (x && x.value > 0) (x.mult ? mult : add).push({ label: p.name, text: p.text, value: x.value / 100 });
        });
    }
    const inc = add.reduce((a, x) => a + x.value, 0), k = mult.reduce((a, x) => a * (1 + x.value), 1);
    return { base, from: own ? own.name : null, add, mult, inc, k, value: Math.min(100, base * (1 + inc) * k) };
  }

  // §6.4c resource cost: base (mô tả skill "Energy Cost: N") × (1 + Σ tăng cost, đã × max stack) × (1 − Σ Resource Cost Reduction)
  function resourceCost(s, rank, res) {
    const m = P.plain(rankText(s.desc, s.rk, rank)).match(/(\w+) Cost:\s*([\d.]+)( per second)?/);
    const own = clsDef().cost && res && res.env;
    if (!m && !own) return null;
    let base = m ? parseFloat(m[2]) : 0;
    if (own) { base = clsDef().cost(base, res.env.modKeys(s.id).map((k) => res.env.mod(s.id, k)), s.id, res.env.modKeys(s.id), res.env); if (!base) return null; } // nhánh có thể thêm / bỏ hẳn cost
    else if (res && res.src) { // nhánh đã học: "Energy Cost is reduced to 20"
      const env = classEnv(P.variant(), P.data());
      env.modKeys(s.id).forEach((k) => { const q = env.mod(s.id, k).match(/ Cost is reduced to ([\d.]+)/i); if (q) base = parseFloat(q[1]); });
    }
    const on = ((res && res.src) || []).filter((x) => x.on);
    const inc = on.filter((x) => x.bucket === 'resource_cost_inc').reduce((a, x) => a + x.value, 0);
    const red = Math.min(on.filter((x) => x.bucket === 'resource_cost_red').reduce((a, x) => a + x.value, 0), 1);
    return { type: m ? m[1] : CLASS_RESOURCE[P.build.cls].name, perSec: !!(m && m[3]), base, inc, red, value: Math.max(0, base * (1 + inc) * (1 - red)) };
  }
  // Maximum <resource> = (gốc + Σ cộng thẳng) × (1 + Σ %) (FORMULA §6.4d). Dùng chung cho card Stats và mọi hiệu ứng "per Energy / Fury / Mana…".
  // Mô tả mỗi class ghi thêm nguồn riêng ở resourceExtra(env) → [[tên, giá trị, là %?]]
  function resourceParts(e) {
    const rs = CLASS_RESOURCE[P.build.cls], flat = [{ src: 'Base', label: 'Base', value: rs.base }], inc = [];
    const re = new RegExp('^\\+?([\\d.]+)(%?) (?:Maximum (?:' + rs.name + '|(?:Primary )?Resource)|Primary Resource)$', 'i');
    e.raw.forEach((r) => {
      const m = String(r.text).replace(/,(?=\d)/g, '').match(re);
      if (m) (m[2] ? inc : flat).push({ src: r.src, label: r.label, value: m[2] ? +m[1] / 100 : +m[1] });
    });
    if (e.wears('Melted Heart of Selig')) inc.push({ src: 'Unique', label: 'Melted Heart of Selig', value: 1 });
    const extra = clsDef().resourceExtra;
    (extra ? extra(e) : []).filter((x) => x[1]).forEach(([label, value, isPct]) => (isPct ? inc : flat).push({ src: 'Buff', label, value }));
    return { flat, inc, total: flat.reduce((a, x) => a + x.value, 0) * (1 + inc.reduce((a, x) => a + x.value, 0)) };
  }
  const maxResource = (e) => resourceParts(e).total;
  // ---- Mốc Attack Speed (breakpoint): game chạy 60 khung / giây nên 1 lần tung luôn là số khung nguyên ----
  // Các mốc của 1 Weapon Speed: [{ frames, need (% Attack Speed), est }], chậm → nhanh. Có bảng đo thì dùng bảng;
  // chỗ chưa đo ước tính = 1 + ceil((base − 1) / đòn mỗi giây) (lệch trung bình 1–2.5% so với bảng đo)
  function breakpointRows(def, aps) {
    const MAX = 200, est = [];
    for (let n = 1 + Math.ceil((def.base - 1) / aps - 1e-9), first = true; n > 1; n--, first = false) {
      const need = first ? 0 : ((def.base - 1) / (n - 1) / aps - 1) * 100;
      if (need > MAX) break;
      est.push({ frames: n, need, est: true });
    }
    const key = def.table && Object.keys(def.table).find((k) => Math.abs(k - aps) < 0.01);
    if (!key) return est;
    const rows = Object.entries(def.table[key]).map(([n, need]) => ({ frames: +n, need, est: false })).sort((a, b) => b.frames - a.frames);
    // lỗ hổng "Unknown" trong bảng đo (Penetrating Shot): điền số ước tính nằm giữa 2 mốc đo
    const fill = est.filter((e) => {
      const prev = rows.filter((r) => r.frames > e.frames).pop(), next = rows.find((r) => r.frames < e.frames);
      return !rows.some((r) => r.frames === e.frames) && next && (prev ? e.need > prev.need : rows[0].need > 0) && e.need < next.need;
    });
    return [...rows, ...fill].sort((a, b) => b.frames - a.frames);
  }
  function breakpoint(v, id, res) {
    const data = P.data(), sk = data.skills[id], def = (clsDef().breakpoints || (P.BREAKPOINTS || {})[P.build.cls] || {})[id];
    if (!sk || !def) return null;
    if (def.channel) return { channel: true };
    const aps = res.inp.weapon_base_aps;
    if (!aps) return null;
    const b1 = sum(res.inp.as_bucket_1_list), b2 = sum(res.inp.as_bucket_2_list);
    const as = (Math.min(b1, 1) + Math.min(b2, 1)) * 100;
    const rows = breakpointRows(def, aps);
    const i = rows.reduce((k, r, j) => (r.need <= as + 1e-6 ? j : k), 0);
    return { aps, as, b1, b2, rows, i, cur: rows[i], next: rows[i + 1] || null };
  }
  // "100% of their Base damage as additional Poisoning damage over 6 seconds"
  const RATIO = /([\d.]+)% of (?:its|their) Base damage as (?:additional )?([\w-]+) damage over ([\d.]+) seconds/i;
  // Token "N% damage" trong mô tả skill (đã theo rank): { pct, dot, off, len } — bỏ "% increased / bonus damage";
  // dot = phần sát thương theo thời gian ("… damage over 6 seconds", "over time")
  function skillDamageTokens(html) {
    const out = [];
    String(html).replace(/(\d+(?:\.\d+)?)%((?:\[x\])?(?:<\/span>)?)/g, (all, n, tail, off, str) => {
      const after = P.plain(str.slice(off + all.length, off + all.length + 200)).split(/\.\s/)[0];
      if (/^\s*(?:(?!increased|reduced|more|bonus|additional|critical|vulnerable|chance)[A-Za-z-]+\s+)?damage/i.test(after)) {
        const ot = after.match(/^\s*(?:[A-Za-z-]+\s+)?damage[^.]{0,40}?\bover (?:([\d.]+) seconds?|time)/i);
        out.push({ pct: parseFloat(n), dot: !!ot, sec: ot && ot[1] ? parseFloat(ot[1]) : null, off, len: all.length });
      }
      return all;
    });
    return out;
  }
  // Sát thương skill tách lớp (FORMULA §4):
  //   base = Weapon × Skill % × Main Stat (Dex)  → số hiện trong tooltip skill
  //   hit  = base × Additive × Gear × Multiplicative × Vulnerable × (1 − Enemy DR)
  //   overtime = base_dot × các rổ với điều kiện DoT bật (rổ Gear DoT [x], nguồn "damage over time")
  //   final = hit × Crit + đòn phụ × Crit + overtime: build đánh trực tiếp LUÔN tính Crit, build DoT không tính Crit (§4.1)
  // tích các rổ của 1 lần tính
  // Build DoT: skill mạnh nhất trên bar có Overtime lớn hơn sát thương trực tiếp (kể cả khi đòn trực tiếp đã Crit)
  const CRIT_KEY = 'base:crit', VULN_KEY = 'base:vuln'; // bỏ tick Vulnerable = quái không Vulnerable: mất ×1.2 và mọi dòng cần quái Vulnerable
  const dotBuild = (v) => memoBuild('dotBuild', v, null, () => {
    const data = P.data(), bs = (v.skills.bar || []).filter((x, i, a) => x && a.indexOf(x) === i && dealsDamage(v, data, x)).map((x) => skillBreakdown(v, x, { critAs: true })).filter(Boolean);
    if (!bs.length) return false;
    const m = bs.reduce((a, b) => (b.total > a.total ? b : a)), over = m.dots.filter((x) => !x.burst).reduce((a, x) => a + x.final, 0);
    return over > m.total - over;
  });
  // Có tính Crit cho build này không: user tự tick (dòng Critical Strike), không thì theo loại build. critAs: ép giá trị khi đang xác định loại build
  const critOn = (v, ctx) => {
    if (ctx && ctx.critAs != null) return ctx.critAs;
    const c = v.calc || {};
    return (c.on || {})[CRIT_KEY] ? true : (c.off || {})[CRIT_KEY] ? false : !dotBuild(v);
  };
  const poolsOf = (x, useCrit) => {
    const out = x.out, vuln = x.inp.is_vuln ? VULN_FACTOR : 1, dr = 1 - x.inp.monster_dr;
    const gear = out.gear_vuln_bucket * out.gear_dot_bucket * out.gear_elem_bucket;
    const IND = ['aspect_mult_list', 'unique_mult_list', 'paragon_mult_list', 'glyph_mult_list', 'passive_mult_list', 'charm_mult_list', 'misc_mult_list'];
    const nInd = x.src.filter((q) => q.on && IND.includes(q.bucket)).length;
    // rổ của đòn Crit: k = tổng hệ số Crit = gear [x] × [+] vào Additive × 1.5 × các dòng [x] khác
    const k = out.non_crit_damage ? out.crit_damage / out.non_crit_damage : CRIT_FACTOR, gearK = out.gear_crit_bucket || 1;
    const addK = out.additive_bucket_multiplier_crit ? out.additive_bucket_multiplier_crit / out.additive_bucket_multiplier : 1;
    const crit = useCrit ? { on: true, k, gear: gear * gearK, add: out.additive_bucket_multiplier * addK, ind: out.independent_multiplier * k / gearK / addK }
      : { on: false, k: 1, gear, add: out.additive_bucket_multiplier, ind: out.independent_multiplier };
    return { crit, add: out.additive_bucket_multiplier, gear, ind: out.independent_multiplier, nInd, vuln, dr, total: out.additive_bucket_multiplier * gear * out.independent_multiplier * vuln * dr, src: x.src, out };
  };
  const skillBreakdown = (v, id, over) => { v = v || P.variant(); return memoBuild('b|' + (id || '') + '|', v, over, () => breakdown(v, id, over)); };
  function breakdown(v, id, over) {
    const r = run(v, { ...over, ...(id ? { skill: id } : null), dot: false });
    if (!r.sk) return null;
    const perm = cloneFrom(v, P.data(), r.sk.id);
    if (perm) return cloneBreakdown(v, P.data(), r.sk.s, perm, over);
    const imb = r.imbue && r.imbue.active ? { imbue: r.imbue.active } : null; // các lần chạy Overtime dùng cùng Imbuement
    if (clsDef().parts) return partsBreakdown(v, r);
    const s = r.sk.s, rank = r.inp.skill_rank, o = r.out;
    const toks = skillDamageTokens(rankText(s.desc, s.rk, rank));
    const hitTok = toks.find((t) => !t.dot), dotTok = toks.find((t) => t.dot);
    const custom = /^nâng cấp/.test(r.sk.pctFrom);
    // skill ghi "Attack Speed increases damage done" (Dance of Knives): % × tốc độ đánh cuối của skill
    // (maxroll PowerFinalizedAttackSpeed = Attacks/s × (1 + min(1, Attack Speed bonus)) — FORMULA §4)
    const asK = /Attack Speed increases damage done/i.test(P.plain(s.desc)) ? (o.actual_aps || 0) : 1;
    const hitPctBase = custom ? o.skill_multiplier * 100 : hitTok ? hitTok.pct : 0;
    const hitPct = hitPctBase * asK;
    // phần overtime: token "N% … damage over 6 seconds" của skill + "X% of its / their Base damage as … damage over N seconds"
    // (mô tả skill, upgrade đã cộng, skill khác trên bar áp lên skill này — vd Poison Imbuement cho skill Imbueable)
    const dots = [];
    if (dotTok) dots.push({ label: BASE_SKILL, pct: dotTok.pct, raw: dotTok.pct, sec: dotTok.sec });
    // potency Imbuement (FORMULA-rogue R2): Π(1 + x) nhân vào overtime do skill Imbuement gây ra
    //   potency = (1 + Σ [+] temper "Imbuement Potency") × Π (1 + [x]) — dòng có target chỉ áp cho Imbuement đó
    const potParts = (name) => {
      const parts = [];
      const tp = r.src.filter((x) => x.on && x.bucket === 'imbue_potency_add'), add = tp.reduce((a, x) => a + x.value, 0);
      if (add) parts.push({ label: 'Temper (cộng)', k: 1 + add, src: tp });
      r.src.filter((x) => x.on && x.bucket === 'imbue_potency_list' && (!x.target || x.target === name)).forEach((x) => parts.push({ label: x.label, k: 1 + x.value, src: [x] }));
      return parts;
    };
    const addRatio = (label, html, imbue, sec) => {
      const pp = imbue ? potParts(imbue) : [];
      const k = pp.reduce((a, x) => a * x.k, 1);
      const pot = k !== 1 ? k : null;
      const m = P.plain(html).match(RATIO);
      const elem = imbue ? (String(imbue).match(/^(Poison|Shadow|Cold)/) || [])[1] : null;
      if (m && hitPct) dots.push({ label, pct: hitPct * parseFloat(m[1]) / 100 * k, raw: hitPct * parseFloat(m[1]) / 100, sec: parseFloat(m[3]), ratio: parseFloat(m[1]), kind: m[2], potency: pot, potParts: pp, imbue: elem });
      // burst: vụ nổ là sát thương TRỰC TIẾP (datamine: payload damage, không phải buff dot như Poison Imbuement) → không nhận dòng Damage Over Time
      // Shadow Imbuement: "If the infection expires before the enemy dies, it will deal 60% damage per stack" (1 stack)
      const sh = imbue && P.plain(html).match(/infection expires[^.]*?deal ([\d.]+)% damage/i);
      if (sh) dots.push({ label: label + ' (infection, 1 stack)', pct: parseFloat(sh[1]) * k, raw: parseFloat(sh[1]), sec: null, potency: pot, potParts: pp, imbue: elem, burst: true });
      // Endemic (Upgrade của Shadow Imbuement): "Any enemies you infect … take 40% damage every second until the infection ceases" = DoT hệ Shadow trong cả thời gian nhiễm
      const en = imbue && sec && P.plain(html).match(/you infect[^.]*? take ([\d.]+)% damage every second/i);
      if (en) dots.push({ label, pct: parseFloat(en[1]) * sec * k, raw: parseFloat(en[1]) * sec, sec, perSec: parseFloat(en[1]), potency: pot, potParts: pp, imbue: elem });
    };
    // phần chỉ tính khi user tự tick (mặc định tắt): Corrosive Ring của Poison Imbuement, độc quanh người, không theo từng lần tung
    const optDots = [];
    const addOptional = (name, md, html, imbue) => {
      const m = P.plain(html).match(/corrodes enemies around you, dealing ([\d.]+)% Poisoning damage over ([\d.]+) seconds/i);
      if (!m) return;
      const pp = potParts(imbue), k = pp.reduce((a, x) => a * x.k, 1), key = 'opt:' + md.name;
      const o = { key, label: name + ' — ' + md.name, raw: parseFloat(m[1]), sec: parseFloat(m[2]), on: !!(r.ctx.on || {})[key] };
      optDots.push(o);
      if (o.on) dots.push({ label: o.label, pct: o.raw * k, raw: o.raw, sec: o.sec, potency: k !== 1 ? k : null, potParts: pp, imbue: 'Poison' });
    };
    addRatio(BASE_SKILL, rankText(s.desc, s.rk, rank));
    const data = P.data(), tree = data.skillTree || { nodes: [] }, alloc = v.skills.tree || {};
    tree.nodes.forEach((n, i) => {
      if (n.kind !== 'mod' || n.power !== s.id || !alloc[i]) return;
      const mod = (s.mods || []).find((x) => x.key === n.mod);
      if (mod) addRatio(BASE_SKILL + ' — ' + mod.name, rankText(mod.desc, mod.rk, rank));
    });
    // Imbuement trên bar áp lên skill + Upgrade chính đã học (set chỉ cho miễn phí nhánh phụ, nhánh phụ không gây damage riêng)
    (r.imbue ? r.imbue.list : []).forEach((x) => {
      const o2 = data.skills[x];
      const rk2 = Math.max(1, rankFor(o2, v, data, r.rankBonus).total);
      addRatio(o2.name, rankText(o2.desc, o2.rk, rk2), o2.name);
      const inf = parseFloat((P.plain(o2.desc).match(/infect enemies for ([\d.]+) seconds/i) || [])[1]) || 0;
      const learned = new Set(tree.nodes.filter((n, i) => n.kind === 'mod' && n.power === x && alloc[i] > 0).map((n) => n.mod));
      (o2.mods || []).filter((md) => learned.has(md.key)).forEach((md) => {
        const html = rankText(md.desc, md.rk, rk2);
        addRatio(o2.name + ' — ' + md.name, html, o2.name, inf);
        addOptional(o2.name, md, html, o2.name);
      });
    });
    // skill khác trên bar áp lên skill này ("your <Tag> Skills … apply …"), trừ Imbuement (đã tính ở trên)
    (v.skills.bar || []).filter((x) => x && x !== s.id && data.skills[x] && !isImbue(x)).forEach((x) => {
      const o2 = data.skills[x], m2 = P.plain(o2.desc).match(/your ([\w-]+) Skills[^.]*?apply/i);
      if (m2 && r.sk.tags.includes(m2[1])) addRatio(o2.name, o2.desc);
    });
    // có Poison Imbuement → bỏ vụ nổ infection của Shadow: chỉ nổ khi infection hết hạn (không theo từng lần tung) và không đáng kể so với độc
    if (dots.some((x) => x.imbue === 'Poison')) dots.splice(0, dots.length, ...dots.filter((x) => !x.burst));
    const dotPct = dots.reduce((a, x) => a + x.pct, 0);
    const dotSecs = [...new Set(dots.map((x) => x.sec).filter(Boolean))];
    const base1 = o.weapon_avg_damage * o.main_stat_multiplier / 100; // 1% damage của skill
    const cr = critOn(v, r.ctx), ph = poolsOf(r, cr);
    // rổ cho overtime: DoT của chính skill dùng rổ của skill (rổ DoT bật);
    // DoT do Imbuement gây ra là damage của Imbuement (hệ Poison / Shadow…), KHÔNG nhận dòng "Imbued Skills deal …" (FORMULA-rogue R2)
    const pd = dotPct ? poolsOf(run(v, { skill: s.id, dot: true, ...imb }), cr) : null;
    const pdImb = {};
    dots.forEach((x) => {
      const key = x.imbue + (x.burst ? '|burst' : '');
      x.pools = !x.imbue ? pd : (pdImb[key] = pdImb[key] || poolsOf(run(v, { skill: s.id, ...(x.burst ? { burst: true } : { dot: true }), noImbued: true, dtype: x.imbue, ...(r.ctx.as ? { as: r.ctx.as } : null), ...imb }), cr));
      x.final = base1 * x.pct * x.pools.total * (x.burst ? x.pools.crit.k : 1);
    });
    const hitBase = base1 * hitPct, dotBase = base1 * dotPct;
    const hitFinal = hitBase * ph.total * ph.crit.k, dotFinal = dots.reduce((a, x) => a + x.final, 0);
    return { asK, hitPctBase, imbue: r.imbue, id: s.id, name: s.name, rank, weapon: o.weapon_avg_damage, main: o.main_stat_multiplier, base1, hitPct, dotPct, dots, optDots, dotSec: dotSecs.length === 1 ? dotSecs[0] : null,
      hitBase, dotBase, poolsHit: ph, poolsDot: pd, hitFinal, dotFinal, total: hitFinal + dotFinal };
  }

  // Class tự khai báo từng đòn của skill (parts trong js/classes/<class>.js): đòn chính + đòn phụ / Bleeding / Burning,
  // mỗi phần có hệ, vũ khí và bộ nguồn riêng; fromHit = Bleeding tính từ sát thương trực tiếp đã gây ra (không nhân lại các rổ)
  function partsBreakdown(v, r) {
    const cdef = clsDef(), e = r.env, id = r.sk.id, o = r.out, p = cdef.parts(e) || { hit: 0, more: [] };
    const base1 = (x) => x.weapon_avg_damage * x.main_stat_multiplier / 100, cr = critOn(v, r.ctx), ph = poolsOf(r, cr), seen = {};
    const dots = p.more.map((x) => {
      const ov = { skill: id, arsenal: x.ars || r.arsenal, dtype: cdef.partType(x, e, r.dtype), ...(x.burst ? (x.main ? null : { extra: true }) : { dot: true }), ...(x.part ? { part: x.part } : null) };
      const key = JSON.stringify(ov), rr = seen[key] || (seen[key] = poolsOf(run(v, ov), cr));
      const b1 = x.flat ? x.flat * rr.out.main_stat_multiplier / 100 : base1(rr.out); // flat: đòn tính theo Thorns thay cho Weapon Damage
      return { ...x, raw: x.pct, sec: x.sec || null, type: ov.dtype, kindName: x.burst ? 'Đòn phụ' : null, weapon: x.flat || rr.out.weapon_avg_damage, base: b1 * x.pct, pools: rr, final: b1 * x.pct * rr.total * (x.burst && !x.noCrit ? rr.crit.k : 1) };
    });
    const hitBase = base1(o) * p.hit, hitFinal = hitBase * ph.total * ph.crit.k;
    const directSum = hitFinal + dots.filter((x) => x.burst).reduce((a, x) => a + x.final, 0);
    if (directSum && cdef.fromHit) cdef.fromHit(e).forEach((x) => dots.push({ ...x, raw: x.pct, type: x.type || 'Physical', derived: directSum, pools: ph, final: directSum * x.pct / 100 }));
    const dotFinal = dots.reduce((a, x) => a + x.final, 0), dotPct = dots.filter((x) => !x.derived).reduce((a, x) => a + x.pct, 0);
    return { asK: 1, hitPctBase: p.hit, hitPct: p.hit, imbue: null, id, name: r.sk.s.name, rank: r.inp.skill_rank, weapon: o.weapon_avg_damage, main: o.main_stat_multiplier, base1: base1(o), dotPct, dots, dotSec: null,
      hitBase, dotBase: base1(o) * dotPct, poolsHit: ph, poolsDot: null, hitFinal, dotFinal, total: hitFinal + dotFinal };
  }

  // Aspect / unique / charm / bonus set nào tạo ra hoặc tăng đòn riêng của skill (Burning của Searing Impact, echo…): tháo thử từng món
  // rồi so các đòn. Những phần này không phải hệ số nhân nên không có trong danh sách nguồn (FORMULA §7.1b)
  const partSources = (v, id) => { v = v || P.variant(); return memoBuild('ps|' + (id || '') + '|', v, null, () => {
    const cdef = clsDef(), e = run(v, id ? { skill: id } : null).env;
    if (!cdef.parts || !e || !e.id) return [];
    const list = (x) => { const p = cdef.parts(x), m = new Map(); if (p) { if (p.hit) m.set('', p.hit); p.more.forEach((q) => m.set(q.label, (m.get(q.label) || 0) + q.pct)); } if (p && cdef.fromHit) cdef.fromHit(x).forEach((q) => m.set('>' + q.label, q.pct)); return m; }; // '>' = Bleeding tính từ sát thương trực tiếp
    const base = list(e), nm = (n) => String(n).replace(/ \(Crucible\)$/, '');
    const without = (n, set) => {
      const x = Object.create(e);
      if (set) { x.setCount = (a, k) => a !== n && e.setCount(a, k); x.wears = (a) => a !== n && e.wears(a); } else {
        x.powers = e.powers.filter((p) => nm(p.name) !== n);
        ['wears', 'aspect', 'unique'].forEach((f) => { x[f] = (a) => (nm(a) === n ? (f === 'wears' ? false : null) : e[f](a)); });
      }
      return list(x);
    };
    const sets = Object.values(v.talisman && P.data().charmSets || {}).filter((c) => c.bonuses.some((b) => e.setCount(c.name, b.n)));
    const cand = [...new Map(e.powers.map((p) => [nm(p.name), p.desc])), ...sets.map((c) => [c.name, c.bonuses.map((b) => b.text).join(' '), true])];
    return cand.map(([name, desc, set]) => {
      const o = without(name, set), add = [];
      base.forEach((pct, label) => { const d = pct - (o.get(label) || 0); if (Math.abs(d) > 1e-6) add.push({ label, pct: d, isNew: !o.has(label) }); });
      return { name, text: plainBr(desc), set: !!set, add };
    }).filter((x) => x.add.length);
  }); };

  function sourceList() {
    const src = [];
    const add = (o) => {
      if (o.part) { const { part, ...o2 } = o; o = { ...o2, label: `${o2.label} (${part})` }; }
      src.push(o.stacks > 1 ? { ...o, label: `${o.label} (${o.stacks} stacks)` } : o);
    };
    // raw: MỌI dòng chỉ số (kể cả dòng không vào rổ damage: kháng, Move Speed, CDR…) → bảng Stats bên phải
    const raw = [];
    const rawAdd = (src2, label, text, at) => String(text || '').split(/<br\s*\/?>/i).forEach((t) => { t = P.plain(t).trim(); if (t) raw.push({ src: src2, label, text: t, at }); });
    return { src, raw, add, rawAdd };
  }
  let gearMemo = { key: null, data: null, val: null };
  function buildSources(v, data, cls, main, setSt) {
    const key = cls + JSON.stringify([v.gear, v.talisman, v.paragon, v.mercenary, v.extras]);
    if (gearMemo.key !== key || gearMemo.data !== data) gearMemo = { key, data, val: gearSources(v, data, cls, main, setSt) };
    return gearMemo.val;
  }
  function powerRanks(html) {
    const t = plainBr(html), out = [];
    const put = (n, names) => names.split(/,\s*(?:and )?| and /).map((x) => x.trim()).filter(Boolean).forEach((x) => out.push({ n: +n, target: /^all$/i.test(x) ? 'All' : x }));
    for (const m of t.matchAll(/\bGain \+?(\d+) Ranks? to ((?:all|[A-Z][\w' ]*?))(?: Skills)?(?=[.,]|$)/gi)) put(m[1], m[2]);
    for (const m of t.matchAll(/(?:\bGain |•\s*)\+(\d+) to ([A-Z][\w ,]*?) Skills(?=[.,]|\s*$)/g)) put(m[1], m[2]);
    for (const m of t.matchAll(/\bGain \+?(\d+) additional ([A-Z]\w+) Skill Ranks/g)) put(m[1], m[2]);
    return out;
  }
  function gearSources(v, data, cls, main, setSt) {
    const { src, raw, add, rawAdd } = sourceList();
    const rankBonus = [];
    const runeSeen = new Set(); // Invocation Rune đã tính (không cộng dồn 2 món cùng rune)
    // "+3 to Cutthroat Skills" (gear / charm) hoặc "+3 Ultimate Skills" (seal / Horadric)
    const rankOf = (txt) => { const m = txt.match(/^\+?(\d+) to (.+?)(?: Skills)?$/) || txt.match(/^\+?(\d+) (.+?) Skills$/); return m ? { n: +m[1], target: m[2] } : null; };
    // rank ghi trong power của aspect / unique / set: "Gain +6 Rank to all Skills", "Gain 2 additional Ultimate Skill Ranks", "Gain +8 to Agility and Subterfuge Skills"
    const addRanks = (key, srcName, label, html) => powerRanks(html).forEach((r, i) => rankBonus.push({ key: `${key}:rank${i}`, src: srcName, label, text: plainBr(html), ...r }));
    // nguồn Talisman (seal / charm / Horadric Aspect): mọi dòng [x] vào rổ Set Charm / Talisman (FORMULA §1)
    const toCharm = (c) => (/_mult_list$/.test(c.bucket) ? { ...c, bucket: 'charm_mult_list' } : c);

    // gear
    for (const [slot, g] of Object.entries(v.gear || {})) {
      if (!g) continue;
      const sn = P.slotLabel(slot);
      const il = itemLines(slot, g, data);
      const bst = baseStats(slot, g, data);
      if (bst.resist) rawAdd('Base', sn, `+${bst.resist} Resistance to All Elements`);
      [['Gear', il.affixes], ['Tempering', il.tempers], ['Transfiguration', il.transfig]].forEach(([s, arr]) => arr.forEach((l, i) => {
        rawAdd(s, sn, l.text, `${slot}:${s}:${i}`);
        const txt = P.plain(l.text);
        const rk = txt.match(/^\+?(\d+) to (.+?)( Skills)?$/);
        if (rk) { rankBonus.push({ key: `${slot}:${s}:${i}`, src: s, label: sn, text: txt, n: +rk[1], target: rk[2] }); return; }
        classifyLine(l.text, main).forEach((c, j) => {
          if (c.bucket === 'weapon_flat') return; // đã cộng vào vũ khí (weaponOf)
          // Transfiguration "7.5%[x] Poison Damage" nhân riêng; chỉ dòng ghi "… Multiplier" mới vào rổ gear [x] (FORMULA §6.1)
          const solo = s === 'Transfiguration' && /^gear_/.test(c.bucket) && !/Multiplier$/.test(txt);
          add({ key: `${slot}:${s}:${i}:${j}`, src: s, label: solo ? sn + ': Transfiguration' : sn, text: txt, ...c, ...(solo ? { bucket: 'misc_mult_list' } : null) });
        });
      }));
      const bt = itemType(slot, g, data);
      const arPct = bst.damage ? 0 : ARMOR_SLOT[slot] || (/Chest/.test(bt) ? 0.28 : 0); // Focus / Totem ở ô Offhand là vũ khí, không có Armor
      if (arPct) add({ key: `${slot}:armor`, src: 'Gear', label: sn, text: 'Armor của món', bucket: 'total_armor', value: Math.round(10018 * (1 + itemQuality(g, data) / 100) * arPct) });
      // aspect / unique power
      aspectIds(slot, g, data).forEach(([field, id]) => {
        const a = data.aspects[id], k = aspectFactor(slot, g, data);
        const html = scaleAspectDesc(a.desc, k), lab = a.name + (k !== 1 ? ` (×${k})` : '');
        classifyPower(html, 'aspect_mult_list', 1, a.name).forEach((c, j) => add({ key: `${slot}:${field}:${j}`, src: 'Aspect', label: lab, text: plainBr(html), ...c }));
        addRanks(`${slot}:${field}`, 'Aspect', lab, html);
      });
      if (g.kind === 'unique' && data.uniques[g.unique]) {
        const u = data.uniques[g.unique];
        classifyPower(u.desc, 'unique_mult_list', 1, u.name).forEach((c, j) => add({ key: `${slot}:unique:${j}`, src: 'Unique', label: u.name, text: plainBr(u.desc), ...c }));
        addRanks(`${slot}:unique`, 'Unique', u.name, u.desc);
      }
      // gem: [x] vào gear_elem (§6.3); rune: hiệu ứng Invocation (RUNE_FX) khi đủ runeword
      (g.gems || []).forEach((id, i) => {
        const gem = id && (data.gems || {})[id];
        const t = gem && gem.effects[slotGroup(slot)];
        if (!t) return;
        rawAdd('Gem', sn, t, `${slot}:gem`);
        classifyLine(t, main).forEach((c, j) => add({ key: `${slot}:gem:${i}:${j}`, src: 'Gem', label: sn + ': ' + gem.name, text: P.plain(t), ...c }));
      });
      const rw = runewordOf(g, data), fx = rw && RUNE_FX[rw.e.id];
      if (fx && !runeSeen.has(rw.e.id)) {
        runeSeen.add(rw.e.id);
        const lab = `${rw.e.name} Rune (${sn})`, txt = P.plain(rw.e.desc) + (fx.note ? ` — tính: ${fx.note}` : '');
        (fx.raw || []).forEach((t) => rawAdd('Rune', lab, t, `${slot}:rune`));
        (fx.b || []).forEach(([bucket, value], j) => add({ key: `rune:${rw.e.id}:${j}`, at: `${slot}:rune`, src: 'Rune', label: lab, text: txt, bucket, value }));
        if (fx.rank) rankBonus.push({ key: `rune:${rw.e.id}:rank`, at: `${slot}:rune`, src: 'Rune', label: lab, text: txt, n: fx.rank, target: 'All' });
      }
      // Horadric Aspect (Season 16): dòng seal "Set" — chỉ tính khi bộ đó ≥ 2 món; "+1 Set count" tính ở talisman.setState
      const hz = P.talisman && P.talisman.horadricOf(g);
      if (hz && hz.kind !== 'setcount') {
        const live = P.talisman.setActive(hz.set, setSt);
        const part = String(horadricText(slot, g, data)).split(/<br\s*\/?>/i).pop();
        const txt = plainBr(part), lab = sn + ': ' + plainBr(String(hz.text).split(/<br\s*\/?>/i)[0]).replace(/:$/, '').replace(/&#39;/g, "'") + (live ? '' : ' (bộ chưa đủ 2 món)');
        if (live) rawAdd('Horadric', sn, part, `${slot}:horadric`);
        const rk = rankOf(txt);
        if (rk) rankBonus.push({ key: `${slot}:horadric`, src: 'Horadric', label: lab, text: txt, ...rk, off: !live });
        else classifyLine(part, main).map(toCharm).forEach((c, j) => add({ key: `${slot}:horadric:${j}`, src: 'Horadric', label: lab, text: txt, ...c, cond: live ? c.cond : 'other' }));
      }
    }

    // talisman: dòng seal / charm như dòng gear; power + bonus set [x] → charm_mult_list (§1 Set Charm / Talisman)
    if (P.talisman) P.talisman.sources(v).forEach((t) => {
      const txt = plainBr(t.html);
      if (t.kind === 'power') {
        const setM = t.key.match(/^tal:set:(.+):\d+$/);
        const st0 = setM && data.charmSets[setM[1]];
        classifyPower(t.html, 'charm_mult_list', 1, st0 ? `set:${st0.name}:${t.key.split(':').pop()}` : t.label).forEach((c, j) => {
          // FORMULA §6.4b: bonus set bậc cao ghi "an additional N%[x]" cho cùng hiệu ứng của bậc thấp → CỘNG vào hệ số đó
          if (setM && c.addl) {
            const prev = src.filter((x) => x.key.startsWith(`tal:set:${setM[1]}:`) && x.bucket === c.bucket);
            const subj = (c.subject || '').replace(/\b(now|grants?|deals?|an|additional|increased|your)\b/gi, ' ').trim().split(/\s+/).filter((w) => w.length > 3);
            const hit = prev.find((x) => subj.length && subj.every((w) => x.text.toLowerCase().includes(w.toLowerCase()))) || prev[prev.length - 1];
            if (hit) { hit.value += c.value; hit.label += ' + ' + t.label.replace(/^.*\(/, '(') + ' additional'; hit.text += ' | ' + txt; return; }
          }
          const { addl, subject, ...c2 } = c;
          add({ key: `${t.key}:${j}`, src: 'Talisman', label: t.label, text: txt, ...c2 });
        });
        addRanks(t.key, 'Talisman', t.label, t.html);
        return;
      }
      const rk = rankOf(txt);
      if (rk) { rankBonus.push({ key: t.key, src: 'Talisman', label: t.label, text: txt, ...rk }); return; }
      if (!t.off) rawAdd('Talisman', t.label, String(t.html).split(/<br\s*\/?>/i).pop(), t.key);
      String(t.html).split(/<br\s*\/?>/i).forEach((part, pi) => {
        const r2 = rankOf(plainBr(part)); // seal "Set": "<bộ>:<br>+3 Ultimate Skills"
        if (r2) { rankBonus.push({ key: `${t.key}:${pi}`, src: 'Talisman', label: t.label, text: plainBr(part), ...r2, off: t.off }); return; }
        // dòng seal theo lượng resource đang có: "0.2%[x] … for each point of your current Primary Resource" → × Maximum <resource>
        const perRes = /for each point of your current Primary Resource/i.test(plainBr(part));
        classifyLine(part, main).map(toCharm).map((c) => (perRes ? { ...c, cond: /^virtue:/.test(c.cond || '') ? c.cond : 'dot', dyn: (e) => c.value * e.maxResource } : c)).forEach((c, j) => add({ key: `${t.key}:${pi}:${j}`, src: 'Talisman', label: t.label + (t.off ? ' (bộ chưa đủ 2 món)' : ''), text: plainBr(part), ...c, cond: t.off ? 'other' : c.cond }));
      });
    });

    // paragon §6.4: glyph khuếch đại node trong bán kính; bonus node Rare khi đủ stat (tính sau khi có đủ gear + paragon)
    const pd = data.paragon;
    if (pd) {
      const rare = [];
      (v.paragon.boards || []).forEach((b, bi) => {
        const def = pd.boards[b.id];
        if (!def) return;
        (b.alloc || []).forEach((idx) => {
          const pn = paragonNode(b, bi, idx, data);
          if (!pn) return;
          const { n } = pn;
          const label = def.name + ': ' + n.name + (pn.k !== 1 ? ` (glyph ×${Math.round(pn.k * 1000) / 1000})` : '');
          pn.stats.forEach((st, j) => {
            const key = `pg:${bi}:${idx}:${j}`;
            rawAdd('Paragon', PG_GROUP[n.rarity] || 'Paragon', st.text, key);
            const sm = (st.attr || '').match(/^(Strength|Dexterity|Intelligence|Willpower)_Core$/);
            if (sm) {
              if (STAT_NAME[main] === sm[1]) add({ key, src: 'Paragon', rar: n.rarity, label, text: P.plain(st.text), bucket: 'main_stat', value: st.value });
              return;
            }
            classifyLine(st.text, main).forEach((c) => add({ key, src: 'Paragon', rar: n.rarity, label, text: P.plain(st.text), ...c }));
          });
          if (pn.bonus) rare.push({ b, bi, idx, label });
          if (n.rarity === 'legendary' && n.desc) classifyPower(n.desc, 'paragon_mult_list', 1, 'node:' + n.name).forEach((c, j) => add({ key: `pg:${bi}:${idx}:L${j}`, src: 'Paragon', rar: n.rarity, label, text: plainBr(n.desc), ...c }));
        });
        // glyph: "For every 5 <Stat> purchased within range … +X%" (cộng vào additive) + phần [x] (glyph_mult_list)
        // glyph chỉ có tác dụng khi socket đã cộng; "Additional Bonus" cần đủ stat đã cộng trong bán kính
        const gi = glyphInfo(b, bi, data);
        if (gi && gi.active) {
          const gl = gi.g, sen = sentences(gl.desc);
          const own = gi.per && clsDef().glyphCond ? clsDef().glyphCond(sen[0]) : null;
          if (gi.per) add({ at: 'glyph:' + bi, key: `glyph:${gl.id}:per`, src: 'Glyph', label: `${gl.name} (${Math.round(gi.per.have)} ${gi.per.attr} trong bán kính)`, text: sen[0],
            bucket: own === 'op' ? 'overpower_add' : 'dmg_add_list', value: gi.per.value / 100, cond: own != null ? (own === 'op' ? null : own || null) : condFromSentence(gi.per.what + ' ' + sen[0].split(gi.per.text + '%')[1]) });
          const main2 = classifyPower(sen.slice(1).join(' '), 'glyph_mult_list', 1, 'glyph:' + gl.name);
          main2.forEach((c, j) => add({ at: 'glyph:' + bi, key: `glyph:${gl.id}:${j}`, src: 'Glyph', label: gl.name, text: plainBr(sen.slice(1).join(' ')), ...c }));
          if (gl.bonus) classifyPower(gl.bonus, 'glyph_mult_list', 1, 'glyph:' + gl.name + '+').forEach((c, j) => add({ at: 'glyph:' + bi, key: `glyph:${gl.id}:${main2.length + j}`, src: 'Glyph', label: gl.name + ' (Additional Bonus)', text: plainBr(gl.bonus), ...c,
            ...(gi.met ? null : { cond: 'other', unmet: `cần ${gi.need} ${gi.attr} trong bán kính, có ${Math.round(gi.have)}` }) }));
        }
      });
      // bonus node Rare: "Another +X if requirements met" — cần tổng stat (gốc + gear + paragon) ≥ yêu cầu
      const core = coreTotals(raw, cls);
      rare.forEach(({ b, bi, idx, label }) => {
        const bo = paragonNode(b, bi, idx, data, core).bonus;
        if (bo.met) rawAdd('Paragon', PG_GROUP.rare, bo.text, `pg:${bi}:${idx}`);
        const lab = label + (bo.met ? ' (Bonus)' : ` (Bonus: cần ${bo.need} ${bo.attr}, có ${Math.round(bo.have)})`);
        const sm = P.plain(bo.text).match(/^\+?([\d.]+) (Strength|Dexterity|Intelligence|Willpower)$/);
        if (sm) { if (bo.met && STAT_NAME[main] === sm[2]) add({ key: `pg:${bi}:${idx}:B`, src: 'Paragon', rar: 'rare', label: lab, text: P.plain(bo.text), bucket: 'main_stat', value: +sm[1] }); return; }
        classifyLine(bo.text, main).forEach((c, j) => add({ key: `pg:${bi}:${idx}:B${j}`, src: 'Paragon', rar: 'rare', label: lab, text: P.plain(bo.text), ...c, ...(bo.met ? null : { cond: 'other', unmet: true }) }));
      });
    }

    // buff của Mercenary cho nhân vật (js/mercenary.js)
    if (P.merc && P.merc.has()) {
      const mc = P.merc.sources(v);
      mc.src.forEach(add);
      mc.raw.forEach((r) => rawAdd(r.src, r.label, r.text));
    }

    // nhập tay (charm, buff…)
    (v.extras || []).forEach((e, i) => { if (e.bucket && +e.value) add({ key: 'extra:' + (e.id || i), src: 'Nhập tay', label: e.label || 'Nhập tay', bucket: e.bucket, value: (+e.value || 0) / (BUCKETS[e.bucket] && BUCKETS[e.bucket].unit === '%' ? 100 : 1) }); });
    return { src, raw, rankBonus };
  }
  // "… gain(s) all Upgrades for free" (Spellbound Steel 5: mọi Imbuement; Legacy of the Sightless 3: Concealment) = mọi NHÁNH PHỤ (Side1..4),
  // không phải 3 Upgrade chính (loại trừ nhau, phải tự chọn) → Map id skill → tên set
  function freeSides(data, setSt) {
    const out = new Map();
    if (setSt) Object.entries(data.charmSets || {}).forEach(([sid, cs]) => cs.bonuses.forEach((b) => {
      if ((setSt.count[sid] || 0) < setSt.need(b)) return;
      const m = P.plain(b.text).match(/(?:Your )?([A-Z][\w ]*?) gains? all Upgrades for free/);
      if (m) Object.values(data.skills).filter((s) => !s.isPassive && (s.name === m[1] || s.category + 's' === m[1])).forEach((s) => out.set(s.id, `${cs.name} ${b.n} món`));
    }));
    return out;
  }
  // Resolve (FORMULA §6.5c): có từ 1 stack → +25% Armor (không nhân theo stack); số stack: stackInfo bên dưới.
  // Seal Protection (đủ 4 Protection Charm): 50% Armor, tối đa 3 stack. Paladin / Spiritborn có cơ chế riêng trong js/classes (ownResolve)
  const RESOLVE_ARMOR = R.resolveArmor, GIVES_RESOLVE = /\b(?:grants?|gain(?:s|ing)?|generates?)\b[^.]*?\b(?:(?:\d+|a) (?:stacks? of )?|grants? )Resolve\b(?! stack)/i;
  const guarded = (env) => env.raw.some((r) => /cannot have more than 3 Resolve/i.test(r.text)) && ((env.v.talisman || {}).charms || []).filter((c) => c && /Protection/.test(c.id)).length >= 4;
  // Mức tối đa của Ferocity / Resolve (§6.5c) = gốc + mọi nguồn tăng mức trong build: aspect, unique (cả dạng charm), bonus set, dòng đồ / seal,
  // skill trên bar + nhánh đã học, cơ chế class. Bỏ tick nguồn nào (key stk:<loại>:<tên>) thì trừ stack của nguồn đó
  const MORE_STACK = {};
  ['Ferocity', 'Resolve'].forEach((k) => { MORE_STACK[k] = [`Maximum ${k}(?: stacks)?(?: is| are)?(?: increased)? by (N)`, `\\+(N) (?:Maximum ${k}|${k} Maximum Stacks)`, `overfills? your ${k} by (N)`, `${k} is overfilled by (N)`].map((t) => new RegExp(t.replace('N', '\\d+(?:\\.\\d+)?'), 'gi')); });
  const stackMemo = new WeakMap();
  function stackSources(env, kind) {
    let m = stackMemo.get(env.powers);
    if (!m) stackMemo.set(env.powers, m = {});
    if (m[kind]) return m[kind];
    const out = new Map(), cdef = clsDef();
    const count = (text) => MORE_STACK[kind].reduce((a, re) => { for (const x of text.matchAll(re)) a += Math.floor(+x[1] + 1e-6); return a; }, 0);
    // sum: dòng đồ cộng dồn; còn lại cùng tên chỉ tính 1 lần (lấy số cao nhất)
    const read = (name, html, o = {}) => {
      const text = plainBr(html || ''), n = count(text) * (o.mul || 1), was = out.get(name);
      if (n <= 0 || (was && !o.sum && was.n >= n)) return;
      out.set(name, { name, n: was && o.sum ? was.n + n : n, text, at: o.at });
    };
    if (kind === 'Resolve' && guarded(env)) return (m[kind] = []);
    env.powers.forEach((p) => read(p.name.replace(/ \(Crucible\)$/, ''), p.desc));
    env.bar.forEach((id) => { const s = env.data.skills[id]; read(s.name, env.text(id)); env.modKeys(id).forEach((k) => read(`${s.name} — ${env.modName(id, k)}`, env.mod(id, k))); });
    (P.talisman ? P.talisman.sources(env.v) : []).filter((x) => x.kind === 'power' && /^tal:set:/.test(x.key) && !x.off).forEach((x) => read(x.label, x.html, { at: x.key }));
    env.raw.forEach((r) => read(r.label, r.text, { at: r.at, sum: true }));
    env.mechs.forEach((x) => read(x.name, x.desc, { at: 'mech:' + x.id, mul: cdef.mechPotency ? cdef.mechPotency(env) : 1 }));
    return (m[kind] = [...out.values()]);
  }
  // → { base, max, more: [{ key, name, n, text, at, on }] }
  function stackInfo(env, kind) {
    const off = (env.ctx || {}).off || (env.v.calc || {}).off || {}, base = kind === 'Resolve' && guarded(env) ? 3 : R.stackBase[kind];
    let max = base; const cap = R.stackCap[kind] || Infinity;
    const more = stackSources(env, kind).map((x) => { const key = `stk:${kind}:${x.name}`, n = Math.min(x.n, cap - max), on = !off[key]; if (on) max += n; return { ...x, key, n, on }; }).filter((x) => x.n > 0);
    return { base, max, more };
  }
  const stackMax = (env, kind) => stackInfo(env, kind).max;
  function resolveOf(env, texts) {
    return { from: [...new Set(texts.filter(([, t]) => GIVES_RESOLVE.test(t)).map(([l]) => l))], max: stackMax(env, 'Resolve'), armor: guarded(env) ? 0.5 : RESOLVE_ARMOR };
  }
  // Nguồn cho Ferocity trong build: nhánh của skill trên bar, aspect, unique, dòng seal Grace → { from: [tên], texts }
  const GIVES_FEROCITY = /(?:\b(?:grants?|gains?)\b[^.]*?(?:\d+|a) (?:stacks? of )?|Minimum (?:and Maximum )?|^Moving grants )Ferocity/i;
  // powers: aspect (đã nhân ×2 / ×1.5) + unique, kể cả unique gắn dạng charm
  function ferocity(v, data, imbOpt, free, powers) {
    const from = [], texts = [];
    const read = (label, html) => {
      const t = plainBr(html || '');
      texts.push([label, t]);
      if (GIVES_FEROCITY.test(t) && !from.includes(label)) from.push(label);
    };
    const bar = v.skills.bar || [], alloc = v.skills.tree || {};
    ((data.skillTree || {}).nodes || []).forEach((n, i) => {
      if (n.kind !== 'mod' || !(alloc[i] > 0) || !(bar.includes(n.power) || imbOpt.ids.includes(n.power) || cloneFrom(v, data, n.power))) return;
      const s = data.skills[n.power], m = s && (s.mods || []).find((x) => x.key === n.mod);
      if (m) read(s.name + ' — ' + m.name, m.desc);
    });
    free.forEach((set, id) => {
      const s = data.skills[id];
      if (bar.includes(id) || imbOpt.ids.includes(id)) (s.mods || []).filter((m) => /^Side/.test(m.key)).forEach((m) => read(s.name + ' — ' + m.name, m.desc));
    });
    powers.forEach((p) => read(p.name, p.desc));
    (P.mechanic ? P.mechanic.powers(v, data) : []).forEach((x) => read(x.name, x.desc));
    const tl = v.talisman || {};
    if ((tl.charms || []).some((c) => c && /Grace/.test(c.id))) ((tl.seal || {}).affixes || []).forEach((a) => { const x = a && data.affixes[a.id]; if (x) read('Seal', x.text); });
    return { from, texts };
  }
  // Nguồn tăng Overpower tối đa (§4.2): aspect, unique (cả dạng charm), dòng seal đang bật, skill trên bar + nhánh đã học.
  // "overfills … by N" = vượt mức tối đa thêm N. "grants N stacks" chỉ nạp cho đầy, không tăng mức → [{ name, n, text }]
  const MORE_OVERPOWER = [/Maximum Overpower(?: is increased)? by (\d+(?:\.\d+)?)/gi, /(?:Gain |\+)(\d+(?:\.\d+)?) Maximum Overpower/gi, /overfills? your Overpower by (\d+(?:\.\d+)?)/gi, /stack up to (\d+(?:\.\d+)?) over your Maximum Overpower/gi];
  function overpowerMore(v, data) {
    const e = classEnv(v, data), out = new Map();
    const read = (name, html, at) => {
      const text = plainBr(html || ''); let n = 0;
      MORE_OVERPOWER.forEach((re) => { for (const m of text.matchAll(re)) n += Math.floor(+m[1] + 1e-6); });
      if (n > 0 && !(out.has(name) && out.get(name).n >= n)) out.set(name, { name, n, text, at });
    };
    e.powers.forEach((p) => read(p.name.replace(/ \(Crucible\)$/, ''), p.desc));
    e.bar.forEach((id) => { const s = data.skills[id]; if (!s) return; read(s.name, e.text(id)); e.modKeys(id).forEach((k) => read(`${s.name} — ${e.modName(id, k)}`, e.mod(id, k))); });
    (P.talisman ? P.talisman.sources(v) : []).filter((x) => x.kind === 'line' && !x.off).forEach((x) => read(x.label, x.html, x.key));
    return [...out.values()];
  }
  // Vũ khí skill dùng (FORMULA §4 bước 1). Class có nhiều bộ vũ khí (arsenals): over.arsenal → bộ user chọn → bộ cho nhiều sát thương nhất
  function pickArsenal(v, data, sk, ctx, over) {
    const cdef = clsDef(), ws = weaponsOn(v, data);
    const env = Object.assign(Object.create(classEnv(v, data)), { ctx, sk, id: sk && sk.id });
    if (!cdef.arsenals) {
      env.weapons = cdef.pickWeapons ? cdef.pickWeapons(sk, ws) : ws;
      if (cdef.state) cdef.state(env); // trạng thái riêng theo skill / điều kiện đang chọn
      return { env, arsenal: null, weapons: env.weapons };
    }
    env.berserk = !(ctx.off || {}).berserking && (!!(ctx.on || {}).berserking || env.berserkFrom.length > 0);
    if (over && over.arsenal) env.arsenal = over.arsenal;
    else {
      const opts = cdef.arsenals(sk, ws, sk ? cdef.singleAttack(sk.id, env.mods(sk.id)) : false);
      env.arsenalOpts = opts.map((x) => x.id);
      env.arsenal = env.arsenalOpts.includes(ctx.arsenal) ? ctx.arsenal : env.arsenalOpts[0] || null;
      if (sk && opts.length > 1 && env.arsenal !== ctx.arsenal) {
        env.arsenal = memoBuild('ars|' + sk.id, v, null, () => env.arsenalOpts.map((id) => [id, skillBreakdown(v, sk.id, { arsenal: id, critAs: true }).total]).reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
      }
    }
    env.weapons = env.arsenal ? cdef.arsenalWeapons(env.arsenal, ws) : [];
    return { env, arsenal: env.arsenal, weapons: env.weapons };
  }
  function collect(v, data, over) {
    data = data || P.data();
    const ctx = Object.assign(defaultCtx(), v.calc || {}, over || {});
    if ((ctx.off || {})[VULN_KEY]) ctx.vuln = false;
    // skill đã chọn không còn trên bar / không gây damage → về skill gây damage đầu tiên trên bar (over.skill: gọi đích danh thì giữ)
    if (!(over && over.skill) && ctx.skill && data && !((v.skills.bar || []).includes(ctx.skill) && dealsDamage(v, data, ctx.skill))) ctx.skill = null;
    const cls = P.build.cls;
    const main = MAIN_STAT[cls] || 'dex';
    const { src, raw, add } = sourceList();
    if (!data) return { src, ctx, raw, weapons: [] };
    const cdef = clsDef();

    // base §2
    const bs = BASE_STATS[cls] || {};
    add({ key: 'base:main', src: 'Base', label: 'Base ' + STAT_NAME[main] + ' (Level 70)', bucket: 'main_stat', value: bs[main] || 0 });
    add({ key: 'base:life', src: 'Base', label: `Base Life (Level ${R.maxLevel})`, bucket: 'max_life', value: BASE_LIFE });
    add({ key: 'base:crit', src: 'Base', label: 'Base Critical Strike Chance', bucket: 'crit_chance', value: BASE_CRIT, manual: true });
    // Overpower = 4 stack gốc + mọi nguồn tăng mức tối đa trong build (bỏ tick nguồn nào thì trừ stack của nguồn đó); ctx.overpower có số → dùng đúng số đó
    const opMore = ctx.overpower == null ? overpowerMore(v, data) : [];
    let opRoom = R.overpowerCap - R.overpowerBase;
    const opBase = ctx.overpower == null ? R.overpowerBase : +ctx.overpower || 0;
    // bỏ tick dòng gốc = tắt cả Overpower: nguồn thêm stack cũng không tính
    const opOff = !!ctx.off['base:overpower'];
    ctx.overpower = opOff ? 0 : opBase;
    if (opBase) add({ key: 'base:overpower', src: 'Base', label: `Overpower (${opBase} stack)`, text: `Gốc của game: tối đa ${R.overpowerBase} stack, mỗi stack +15% [+]`, bucket: 'overpower_base', value: OVERPOWER_PER_STACK * opBase });
    opMore.forEach((x) => {
      const n = Math.min(x.n, opRoom), key = 'op:' + x.name;
      if (n <= 0) return;
      add({ key, at: x.at, from: x.at ? null : [x.name], src: 'Overpower', label: `${x.name} (+${n} stack Overpower)`, text: x.text, bucket: 'overpower_base', value: OVERPOWER_PER_STACK * n, cond: opOff ? 'op' : null, locked: opOff });
      if (!ctx.off[key]) { if (!opOff) ctx.overpower += n; opRoom -= n; }
    });

    const sk = skillInfo(v, data, ctx);
    const rankBonus = [];
    const setSt = P.talisman ? P.talisman.setState(v.talisman, v.gear) : null;
    const { env, weapons, arsenal } = pickArsenal(v, data, sk, ctx, over);
    // nhiều Imbuement dùng được → lấy cái cho skill đang tính nhiều sát thương nhất (vào ctx.imbue)
    const imbOpt = clsDef().imbue ? clsDef().imbue.options(v, data, setSt) : { ids: [], all: false };
    if (imbOpt.ids.length > 1 && !ctx.imbue && sk) {
      ctx.imbue = memoBuild('imbue|' + sk.id, v, null, () => imbOpt.ids.map((id) => [id, skillBreakdown(v, sk.id, { imbue: id, critAs: true }).total]).reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
    }
    const imbActive = imbOpt.ids.includes(ctx.imbue) ? ctx.imbue : imbOpt.ids[0] || null;

    // đồ + talisman + paragon + nhập tay: không phụ thuộc skill → nhớ theo nội dung, mỗi lần tính lấy bản sao (s.on / s.auto ghi đè từng lần)
    const st = buildSources(v, data, cls, main, setSt);
    st.src.forEach((x) => src.push({ ...x }));
    raw.push(...st.raw);
    rankBonus.push(...st.rankBonus);
    const gs = RES_STAT[cls], gp = gs ? coreTotals(raw, cls)[gs] : 0;
    if (gp) add({ key: 'base:resStat', src: 'Core', label: `${gs} ${Math.round(gp).toLocaleString('en-US')} × 0.005%`, bucket: 'res_gen', value: gp * CORE_MINOR.resGenPerPoint });
    const cs = CRIT_STAT[cls];
    if (cs) {
      const pts = coreTotals(raw, cls)[cs];
      add({ key: 'base:critStat', src: 'Core', label: `${cs} ${Math.round(pts).toLocaleString('en-US')} × 0.0025%`, bucket: 'crit_chance', value: pts * CORE_MINOR.critPerPoint, manual: true });
    }

    // skill rank: điểm skill tree + "+N to <Skill / Category> Skills"
    if (sk) {
      // rank luôn tính (không bật / tắt được); chỉ liệt kê "+N to …" áp cho skill này, và chỉ khi skill đã học ≥ 1 điểm (như rankFor / game)
      add({ key: 'rank:tree', src: 'Skill tree', label: 'Điểm đã cộng', bucket: 'skill_rank', value: sk.rank, manual: true });
      if (sk.rank > 0) rankBonus.filter((r) => !r.off && rankHits(r, sk.s, ownTags(v, data, sk.s))).forEach((r) => add({ key: r.key, at: r.at, src: r.src, label: rankSrcLabel(r), text: r.text, bucket: 'skill_rank', value: r.n, manual: true }));
    }

    // nâng cấp skill (Upgrade / Side mod) đã học trong skill tree: dòng [x] → rổ Skill Passive (passive_mult_list),
    // [+] → additive; số lấy theo rank hiện tại của skill (tree + đồ / talisman)
    const tr = data.skillTree || { nodes: [] }, al = v.skills.tree || {};
    const rankCache = {};
    tr.nodes.forEach((n, i) => {
      if (n.kind !== 'mod' || !(al[i] > 0)) return;
      if (isImbue(n.power) && !imbOpt.all && n.power !== imbActive) return; // Imbuement không dùng → bỏ Upgrade của nó
      const s = data.skills[n.power];
      const m = s && (s.mods || []).find((x) => x.key === n.mod);
      if (!m) return;
      const rk = rankCache[s.id] || (rankCache[s.id] = rankFor(s, v, data, rankBonus).total);
      const html = rankText(m.desc, m.rk, Math.max(1, rk));
      classifyPower(html, 'passive_mult_list', 1, s.id + ':' + m.key).forEach((c, j) => add({ key: `mod:${s.id}:${m.key}:${j}`, src: 'Skill tree', label: s.name + ' — ' + m.name, text: plainBr(html), ...c,
        ...(/^(crit_chance|dr_sources_list)$/.test(c.bucket) && !c.cond ? { cond: 'onbar:' + s.name } : null) })); // skill không trên bar thì không có hiệu ứng
    });

    // nhánh unique cho miễn phí + nguồn riêng của class
    if (cdef.freeMods) cdef.freeMods(env).forEach(([from, id, keys]) => {
      const s = data.skills[id];
      (s.mods || []).filter((m) => keys.includes(m.key) && !src.some((x) => x.key.startsWith(`mod:${id}:${m.key}:`))).forEach((m) => {
        const html = rankText(m.desc, m.rk, Math.max(1, rankFor(s, v, data, rankBonus).total));
        classifyPower(html, 'passive_mult_list', 1, s.id + ':' + m.key).forEach((c, j) => add({ key: `mod:${id}:${m.key}:${j}`, src: 'Skill tree', label: `${s.name} — ${m.name} (${from}: miễn phí)`, text: plainBr(html), ...c }));
      });
    });
    if (cdef.sources) cdef.sources(env).forEach(add);
    // cơ chế class đang chọn (Specialization, Enchantment, Spirit Boon…)
    env.mechs.forEach((m) => classifyPower(m.desc, 'passive_mult_list', 1, 'mech:' + m.id).forEach((c, j) => add({ key: `mech:${m.id}:${j}`, src: data.mechanic.title, label: m.name, text: plainBr(m.desc), ...c })));

    // Ferocity: +5% Attack Speed mỗi stack (nhóm 1), luôn tính max stack. Build có nguồn cho Ferocity → tự bật; chưa có → vẫn hiện dòng để tick tay
    const free = freeSides(data, setSt);
    const fero = ferocity(v, data, imbOpt, free, env.powers);
    (cdef.ferocityFrom ? cdef.ferocityFrom(env) : []).forEach((n) => { if (!fero.from.includes(n)) fero.from.push(n); });
    const feroStk = stackInfo(env, 'Ferocity');
    fero.max = feroStk.max;
    add({ key: 'ferocity', from: fero.from, src: 'Buff', label: `Ferocity (${feroStk.base} stack${fero.from.length ? ' · ' + fero.from.join(', ') : ' · build chưa có nguồn'})`, text: `Mỗi stack Ferocity +5% Attack Speed; gốc tối đa ${feroStk.base} stack, nguồn tăng thêm ở các dòng dưới`,
      bucket: 'as_bucket_1_list', value: FEROCITY_AS * feroStk.base, cond: fero.from.length ? null : 'other' });
    feroStk.more.forEach((x) => add({ key: x.key, at: x.at, from: x.at ? null : [x.name], src: 'Ferocity', label: `${x.name} (+${x.n} stack Ferocity)`, text: x.text, bucket: 'as_bucket_1_list', value: FEROCITY_AS * x.n, cond: 'ferocity', locked: !!ctx.off.ferocity, stk: x.n }));

    // Resolve: +25% Armor khi build có nguồn cho Resolve; chưa có → vẫn hiện dòng để tick tay
    let resolveOn = false;
    if (!cdef.ownResolve) {
      const setTexts = P.talisman ? P.talisman.sources(v).filter((t) => t.kind === 'power' && /^tal:set:/.test(t.key)).map((t) => [t.label, plainBr(t.html)]) : [];
      const rs = resolveOf(env, [...fero.texts, ...setTexts]);
      env.resolveMax = rs.max;
      resolveOn = !ctx.off.resolve && (!!ctx.on.resolve || rs.from.length > 0);
      add({ key: 'resolve', src: 'Buff', label: `Resolve (${rs.max} stack${rs.from.length ? ' · ' + rs.from.join(', ') : ' · build chưa có nguồn'})`, text: `Có Resolve: +${rs.armor * 100}% Armor`,
        bucket: 'armor_pct', value: rs.armor, cond: rs.from.length ? null : 'other' });
    }

    stackInfo(env, 'Resolve').more.forEach((x) => add({ key: x.key, at: x.at, from: x.at ? null : [x.name], src: 'Resolve', label: `${x.name} (+${x.n} stack Resolve)`, text: x.text, bucket: 'resolve_stack', value: x.n, cond: 'resolve', locked: !!ctx.off.resolve, stk: x.n }));

    const feroOn = !ctx.off.ferocity && (!!ctx.on.ferocity || fero.from.length > 0);

    const imbue = clsDef().imbue ? clsDef().imbue.info(imbOpt, imbActive, sk, src) : null;
    // đòn do clone đánh (ctx.as): vừa là skill được bắt chước vừa là skill clone → nhận bonus theo tag / tên của cả 2
    if (sk && ctx.as && clsDef().clone) { sk.tags = [...new Set([...sk.tags, ...cloneTags(v, data, ctx.as)])]; sk.also = data.skills[ctx.as].name; }
    // set cho miễn phí nhánh phụ (vd Spellbound Steel 5 món: mọi Imbuement) → nhánh phụ chưa học vẫn tính
    free.forEach((from, id) => {
      const s = data.skills[id];
      if (isImbue(id) ? !imbue || !imbue.used.includes(id) : !(v.skills.bar || []).includes(id)) return;
      const rk = rankCache[id] || (rankCache[id] = rankFor(s, v, data, rankBonus).total);
      (s.mods || []).filter((m) => /^Side/.test(m.key)).forEach((m) => {
        if (src.some((x) => x.key.startsWith(`mod:${id}:${m.key}:`))) return;
        const html = rankText(m.desc, m.rk, Math.max(1, rk));
        classifyPower(html, 'passive_mult_list', 1, s.id + ':' + m.key).forEach((c, j) => add({ key: `mod:${id}:${m.key}:${j}`, src: 'Skill tree', label: `${s.name} — ${m.name} (${from}: miễn phí)`, text: plainBr(html), ...c }));
      });
    });

    // "N%[x] … per stack of Ferocity" (Scoundrel's Kiss, nhánh Ferocity của skill): × số stack tối đa của build
    src.filter((x) => x.fero).forEach((x) => { x.value = x.fero * fero.max; x.label += ` (${fero.max} Ferocity)`; x.cond = x.cond ? x.cond + '&ferocity' : 'ferocity'; });

    // "30%[x] damage from your Damage with Ultimate bonus … Maximum Bonus: 60%[x]" (No Witnesses): % × tổng dòng Ultimate Damage của build
    src.filter((x) => x.ofTag).forEach((x) => {
      const sum = src.filter((y) => y.bucket === 'dmg_add_list' && y.cond === 'tag:' + x.ofTag.tag && !y.unmet).reduce((a, y) => a + y.value, 0);
      x.value = Math.min(x.ofTag.max, x.ofTag.k * sum);
    });

    // điều kiện → bật/tắt; damage type "auto": skill đang Imbued → hệ của Imbuement, không thì Physical
    const dtype = ctx.dtype === 'auto' ? ((imbue && imbue.elem) || (cdef.dtype && sk && cdef.dtype(sk.id, env.mods(sk.id), env)) || 'Physical') : ctx.dtype;
    const imbued = !!ctx.imbued || !!(imbue && imbue.applied);
    let barTags = null; // tag của mọi skill trên bar
    const barHas = (tag) => (barTags = barTags || new Set([].concat(...(v.skills.bar || []).filter((x) => x && data.skills[x]).map((x) => skillTags(v, data, data.skills[x]))))).has(tag);
    const tv = sk && tagView(sk.tags, { own: ctx.as && clsDef().clone ? cloneTags(v, data, ctx.as) : null, imbueOt: !!ctx.noImbued, imbued });
    const condOne = (c) => {
      if (!c) return true;
      // Overtime do Imbuement gây ra chỉ lấy Base damage của skill (FORMULA-rogue R2): bonus riêng của skill ra đòn (Upgrade, "<Tag> Skills deal …")
      // không áp vào; chỉ nhận dòng ghi Imbuement Skills / đúng tên Imbuement đó
      if (ctx.noImbued && c.startsWith('skill:')) return !!imbue && !!sk && c === 'skill:' + dtype + ' Imbuement';
      if (c.startsWith('skill:')) return !!sk && (sk.s.name === c.slice(6) || sk.also === c.slice(6));
      if (c.startsWith('bar:')) return c.slice(4).split(',').some(barHas);
      if (c.startsWith('not:')) return !!tv && !c.slice(4).split(',').some((g) => tv.deny.has(g));
      if (/^tags?:/.test(c)) return !!tv && c.replace(/^tags?:/, '').split(',').some((g) => tv.have.has(g));
      if (c.startsWith('types:')) return c.slice(6).split(',').includes(dtype);
      if (c === 'crit') return true; // tách ở công thức (chỉ đòn Crit)
      if (c.startsWith('type:')) { const t = c.slice(5); return t === dtype || (t === 'Non-Physical' && dtype !== 'Physical'); }
      if (c === 'hit') return !ctx.dot && !ctx.burst; // chỉ đòn đánh, không áp lên Overtime / vụ nổ infection
      if (c === 'other') return false;
      if (/^resolve(?::|$)/.test(c) && ctx.off.resolve) return false;
      if (c === 'ferocity') return feroOn;
      if (c === 'resolve' && !cdef.ownResolve) return resolveOn;
      const own = cdef.cond && cdef.cond(c, env);
      if (own !== undefined) return own;
      if (c === 'op') return +ctx.overpower > 0;
      if (c.startsWith('onbar:')) return env.bar.some((id) => data.skills[id].name === c.slice(6));
      if (c.startsWith('st:')) {
        const st = c.slice(3), by = { Poisoned: 'poisoned', Weakened: 'weak' }[st], k = by && cdef.cond && cdef.cond(by, env);
        if (st === 'Resolve' && !cdef.ownResolve) return resolveOn;
        return !!k || (st === 'Berserking' && env.berserkFrom.length > 0) || env.gives(st).length > 0;
      }
      return !!ctx[c];
    };
    const condOk = (c) => !c || c.split('&').every(condOne);
    src.forEach((s) => {
      const auto = condOk(s.cond);
      // "trừ Basic / Core": bật tay cũng không ép lên đòn Core khi phần Imbuement đã tự nhận
      // dòng riêng của skill khác ("Smoke Grenade … deals 25%[x] increased damage"): không bao giờ nhân vào skill đang tính, kể cả khi bật tay
      s.foreign = !!sk && (s.cond || '').split('&').some((c) => /^skills?:/.test(c) && !condOne(c));
      const forced = ctx.on[s.key] && !s.foreign && !s.locked && !(/^not:/.test(s.cond || '') && imbued);
      s.on = s.manual ? true : s.unmet ? false : ctx.off[s.key] ? false : forced ? true : auto;
      s.auto = auto;
      s.miss = auto || !s.cond ? null : s.cond.split('&').filter((c) => !condOne(c)); // điều kiện còn thiếu (bảng Damage Modifiers ghi lý do)
      // hiệu ứng nhân đôi khi đủ điều kiện (Cheap Shot): vẫn 1 dòng, giá trị đổi theo điều kiện
      if (s.alt && condOk(s.alt.cond)) { s.value = s.alt.value; s.label += ` (${s.alt.note})`; }
    });
    // giá trị tính từ chỉ số khác của build (Maximum Fury, Critical Strike Chance…): Crit trước, còn lại sau
    const dyn = src.filter((s) => s.dyn);
    env.rank = Math.max(1, src.filter((s) => s.on && s.bucket === 'skill_rank').reduce((a, s) => a + s.value, 0));
    dyn.filter((s) => s.bucket === 'crit_chance').forEach((s) => { s.value = s.dyn(env); });
    if (dyn.length) env.crit = Math.min(1, src.filter((s) => s.on && s.bucket === 'crit_chance').reduce((a, s) => a + s.value, 0));
    dyn.filter((s) => s.bucket !== 'crit_chance').forEach((s) => { s.value = s.dyn(env); });
    return { src, ctx, sk, tv, dtype, rankBonus, raw, imbue, env, weapons, arsenal };
  }

  // run(v): nguồn → input của formula() → kết quả
  const run = (v, over) => { v = v || P.variant(); return memoBuild('r|', v, over, () => runNow(v, over)); };
  function runNow(v, over) {
    const data = P.data();
    const { src, ctx, sk, tv, dtype, raw, imbue, rankBonus, env, arsenal, weapons: use } = collect(v, data, over);
    const on = src.filter((s) => s.on);
    const list = (b, cond) => on.filter((s) => s.bucket === b && (cond ? cond(s) : true)).map((s) => s.value);
    const total = (b) => sum(list(b));
    const torment = tormentOf(ctx, data);
    // vũ khí dùng để tung chiêu (§4 bước 1): từng class tự chọn (pickWeapons).
    // Như game / maxroll (weaponDamage): sát thương = CỘNG trung bình của từng vũ khí skill dùng,
    // tốc độ đánh = trung bình 2 vũ khí.
    const add = (f) => use.reduce((s, w) => s + f(w), 0);
    const avg = (f) => (use.length ? add(f) / use.length : 0);
    const inp = {
      class: P.build.cls,
      // + Weapon Damage không thuộc món nào cộng 1 lần vào đòn đánh
      weapon_min: add((w) => w.min) + total('weapon_flat'), weapon_max: add((w) => w.max) + total('weapon_flat'), weapon_base_aps: avg((w) => w.aps),
      as_bucket_1_list: list('as_bucket_1_list'), as_bucket_2_list: list('as_bucket_2_list'),
      // % skill và rank luôn lấy từ data + skill tree / đồ (không nhập tay) — như tooltip skill
      base_skill_pct: sk ? sk.pct : 0,
      skill_rank: Math.max(1, total('skill_rank')),
      main_stat_flat: total('main_stat'), main_stat_pct: total('main_stat_pct'), main_stat: total('main_stat') * (1 + total('main_stat_pct')),
      dmg_add_list: list('dmg_add_list', (s) => !/^crit(&|$)/.test(s.cond || '')),
      crit_add_list: list('dmg_add_list', (s) => /^crit(&|$)/.test(s.cond || '')),
      overpower_stacks: +ctx.overpower || 0, per_stack_add_list: list('overpower_add'),
      gear_crit_mult_list: list('gear_crit_mult_list'), gear_vuln_mult_list: list('gear_vuln_mult_list'),
      gear_dot_mult_list: list('gear_dot_mult_list'), gear_elem_mult_list: list('gear_elem_mult_list'),
      aspect_mult_list: list('aspect_mult_list'), unique_mult_list: list('unique_mult_list'), paragon_mult_list: list('paragon_mult_list'),
      glyph_mult_list: list('glyph_mult_list'), passive_mult_list: list('passive_mult_list'), charm_mult_list: list('charm_mult_list'), misc_mult_list: list('misc_mult_list'),
      crit_chance: total('crit_chance'), is_vuln: !!ctx.vuln, is_dot: !!ctx.dot, monster_dr: ctx.monsterDr == null ? MONSTER_DR : +ctx.monsterDr,
      max_life: total('max_life'), total_armor: total('total_armor'), torment_armor_penalty: tormentPenalty(total('total_armor'), torment.armor), dr_sources_list: list('dr_sources_list'), defense: defenseOf(data),
    };
    // Armor / Life như maxroll (FORMULA §5): Armor_Total = (Armor + 2 × Strength) × (1 + Σ % Total Armor)
    //   Max Life = (Base + Σ Maximum Life) × (1 + Σ % Maximum Life)
    const core = coreTotals(raw, P.build.cls);
    inp.core = core;
    inp.armor_flat = inp.total_armor;
    inp.armor_str = CORE_MINOR.armorPerStr * core.Strength;
    inp.armor_pct = total('armor_pct');
    inp.total_armor = (inp.armor_flat + inp.armor_str) * (1 + inp.armor_pct);
    inp.torment_armor_penalty = tormentPenalty(inp.total_armor, torment.armor);
    inp.life_flat = inp.max_life;
    inp.life_pct = total('life_pct');
    inp.max_life = inp.life_flat * (1 + inp.life_pct);
    const out = formula(inp);
    out.torment = torment;
    // dòng "+X% Critical Strike Damage" [+]: chỉ cộng vào rổ additive của đòn Crit
    if (inp.crit_add_list.length) {
      const crit = formula({ ...inp, dmg_add_list: [...inp.dmg_add_list, ...inp.crit_add_list] });
      out.crit_damage = crit.crit_damage;
      out.additive_bucket_multiplier_crit = crit.additive_bucket_multiplier;
      out.expected_hit_damage = out.non_crit_damage * (1 - out.effective_crit_chance) + out.crit_damage * out.effective_crit_chance;
      out.expected_dps = out.expected_hit_damage * out.actual_aps;
    }
    // [x] Critical Strike Damage của glyph / node: nhân riêng, chỉ đòn Crit
    const critInd = prod1(list('crit_ind_list'));
    if (critInd !== 1) {
      out.crit_damage *= critInd;
      out.expected_hit_damage = out.non_crit_damage * (1 - out.effective_crit_chance) + out.crit_damage * out.effective_crit_chance;
      out.expected_dps = out.expected_hit_damage * out.actual_aps;
    }
    return { src, ctx, sk, tv, dtype, raw, imbue, rankBonus, env, arsenal, weapons: use, inp, out };
  }

  P.calc = {
    CRIT_KEY, VULN_KEY, critOn: (v) => critOn(v), dotBuild, BASE_SKILL, dealsDamage: (v, id) => dealsDamage(v, P.data(), id),
    BUCKETS, DAMAGE_TYPES, MAX_QUALITY, BASE_STATS, defaultCtx, CRIT_FACTOR, VULN_FACTOR,
    CORE_MINOR, TORMENT_DEFAULT, tormentOf, tormentPenalty, defenseOf, armorDR, resDR,
    textLines, formula, classifyLine, classifyPower, givesOf, partSources, collect, run, rankText, rankFor, skillIcon, rankSrcLabel, cooldown, cooldownBase, stackRed, luckyHit, resourceCost, resourceParts, maxResource, breakpoint, breakpointRows, skillDamageTokens, skillBreakdown, maxStacks, rawVals,
    itemLines, itemQuality, lineDef, affixList, scaleText, slotGroup, firstNumber, fixAffixTypes,
    GIVES_FEROCITY, stackInfo, stackMax, guarded, granted, twoHanded, itemType, aspectFactor, scaleAspectDesc, extraAspectSlot, aspectIds, horadricText, paragonNode, glyphInfo, glyphFromNode, glyphAmp, inGlyphRange, coreParts, coreTotals, weaponOf, weaponsOn, classEnv, baseStats, BASE_LIFE, STAT_NAME, MAIN_STAT, PG_GROUP, CLASS_RESOURCE,
  };
})(window.P);
