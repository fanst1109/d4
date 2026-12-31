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
  const BASE_LIFE = 400;
  const BASE_STATS = {
    rogue: { str: 80, dex: 110, int: 90, wil: 80 },
    barbarian: { str: 110, dex: 90, int: 80, wil: 80 },
    sorcerer: { str: 80, dex: 80, int: 110, wil: 90 },
    necromancer: { str: 80, dex: 80, int: 110, wil: 90 },
    druid: { str: 80, dex: 80, int: 90, wil: 110 },
    spiritborn: { str: 80, dex: 110, int: 80, wil: 90 },
    paladin: { str: 110, dex: 80, int: 80, wil: 90 },
  };
  const MAIN_STAT = { rogue: 'dex', barbarian: 'str', sorcerer: 'int', necromancer: 'int', druid: 'wil', spiritborn: 'dex', paladin: 'str' };
  const STAT_NAME = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence', wil: 'Willpower' };
  const ARMOR_CAP = 1000;          // §5
  const MONSTER_DR = 0.80;         // §0 / §1
  const CRIT_FACTOR = 1.50;        // §4.1
  const VULN_FACTOR = 1.20;        // §4.2

  // Tên các list (rổ) đúng như FORMULA.md §1
  const BUCKETS = {
    weapon_flat: { label: '+Weapon Damage', unit: 'flat' },
    main_stat: { label: 'Main Stat', unit: 'flat' },
    skill_rank: { label: 'Skill Rank', unit: 'flat' },
    crit_chance: { label: 'Critical Strike Chance', unit: '%' },
    as_bucket_1_list: { label: 'Attack Speed Bucket 1 (Gear)', unit: '%' },
    as_bucket_2_list: { label: 'Attack Speed Bucket 2 (Buff)', unit: '%' },
    dmg_add_list: { label: 'Additive [+]', unit: '%' },
    overpower_add: { label: '[+] mỗi Overpower stack', unit: '%' },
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
    dr_sources_list: { label: 'Damage Reduction', unit: '%' },
  };
  const DAMAGE_TYPES = ['Physical', 'Poison', 'Cold', 'Shadow', 'Fire', 'Lightning', 'Holy'];

  const plainBr = (html) => P.plain(String(html || '').replace(/<br\s*\/?>/gi, ' '));
  // tách câu: ". " hoặc "." dính chữ hoa (không cắt số thập phân 1.7)
  const sentences = (html) => plainBr(html).split(/(?<=\.)\s+|(?<=\.)(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);
  const firstNumber = (text) => {
    const m = P.plain(text).replace(/,/g, '').match(/[-+]?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  };
  const slotGroup = (slot) => /Weapon|Ranged|Offhand/.test(slot) ? 'weapon' : /Amulet|Ring/.test(slot) ? 'jewelry' : 'armor';

  // ---------- Dòng item: Greater / Masterwork (Quality) / vũ khí 2 tay — như maxroll 3.3 ----------
  // value = gốc × slotMult × (1 + 0.25·greater + quality/100 + 0.5·upgrade); attribute số nguyên → làm tròn xuống.
  // Affix có nomod (vd +3 Skill Rank) chỉ nhân slotMult. Kiểm chứng với tooltip maxroll:
  // Dex 121 → 151 (Q25) · 182 (Greater) · 242 (Greater + upgrade); Bow ×2: Dex 180 → 540 (Greater).
  const MAX_QUALITY = 25;
  const GREATER_BONUS = 0.25, UPGRADE_BONUS = 0.5;
  const TWO_HAND = /^(Bow|Crossbow|Staff|Polearm|Two-Handed|2H)/;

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
  const slotMult = (slot, g, data) => (TWO_HAND.test(itemType(slot, g, data)) ? 2 : 1);
  // Quality của item: g.quality (0–25) + "+X Item Quality" từ transfiguration (maxroll: Item_Refinement_Bonus)
  function itemQuality(g, data) {
    let q = g.quality == null ? MAX_QUALITY : g.quality;
    (g.transfig || []).forEach((l) => {
      const d = lineDef(l.id, g, data);
      if (d && /Item Quality/i.test(P.plain(d.text))) q += firstNumber(d.text);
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
  function scaleText(html, k, isInt) {
    let first = null;
    const out = String(html).split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part
      : part.replace(/\d+(?:\.\d+)?/g, (tok) => {
        let v = parseFloat(tok) * k;
        if (isInt) v = Math.floor(v + 1e-9);
        if (first == null) first = v;
        return k === 1 ? tok : `<span class="v">${fmtVal(v, tok)}</span>`;
      }))).join('');
    return { html: out, value: first == null ? 0 : first };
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
      const mw = def.nomod ? 0 : q / 100 + (upgrade ? UPGRADE_BONUS : 0);
      const k = mult * (def.nomod ? 1 : 1 + (greater ? GREATER_BONUS : 0) + mw);
      const sc = scaleText(def.text, k, def.int);
      let cls = kind === 'temper' ? 'l-tempered' : kind === 'transfig' ? 'l-cube l-transfig' : 'l-affix';
      if (kind !== 'transfig' && kind !== 'temper') {
        if (greater && upgrade) cls = 'l-greater-crit';
        else if (upgrade) cls = 'l-crit';
        else if (greater) cls = 'l-greater';
      }
      const ucls = mw > 0.75 ? 'u4' : mw > 0.5 ? 'u3' : mw > 0.25 ? 'u2' : mw > 0 ? 'u1' : '';
      return { id: l.id, kind, def, text: sc.html, value: sc.value, greater, upgrade, cls, ucls, src: l };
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
    o.main_stat_rate = ['rogue', 'barbarian'].includes(inp.class) ? 0.0011 : 0.00125;
    o.main_stat_multiplier = 1 + (inp.main_stat || 0) * o.main_stat_rate;
    // §4 bước 1–2
    o.weapon_avg_damage = ((inp.weapon_min || 0) + (inp.weapon_max || 0)) / 2;
    const r = inp.skill_rank || 1;
    o.skill_multiplier = (inp.base_skill_pct || 0) * (1 + 0.10 * (r - 1) + 0.05 * Math.floor(r / 5));
    // bước 3 (+ Overpower §4.2: per-stack [+] cộng vào rổ additive)
    o.overpower_add_bonus = (inp.overpower_stacks || 0) * sum(inp.per_stack_add_list);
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
    o.dr_armor = Math.min(o.effective_armor / ARMOR_CAP, 1) * 0.85;
    o.total_dr = 1 - ((1 - o.dr_armor) * (inp.dr_sources_list || []).reduce((s, x) => s * (1 - (+x || 0)), 1));
    o.effective_hp = o.total_dr < 1 ? (inp.max_life || 0) / (1 - o.total_dr) : Infinity;
    return o;
  }

  // ======================================================================
  // classify(): text dòng gear / node paragon → [{ bucket, value, cond }]
  // cond: null (luôn) | 'crit' | 'vuln' | 'dot' | 'close' | 'distant' | 'cc' | 'elite' | 'healthy' | 'injured'
  //       | 'type:Cold' | 'tag:Core' | 'other' (điều kiện chưa rõ → mặc định tắt)
  // ======================================================================
  const TAGS = ['Basic', 'Core', 'Agility', 'Subterfuge', 'Imbuement', 'Imbued', 'Ultimate', 'Cutthroat', 'Marksman', 'Trap', 'Grenade', 'Shade', 'Arrow Storm', 'Companion', 'Non-Basic', 'Shadow Clone'];
  function classifyLine(text, mainStat) {
    // "15%[x] Critical Strike Damage" (charm Virtue, transfig) = dạng "x15% Critical Strike Damage Multiplier"
    const t = P.plain(text).replace(/,/g, '').replace(/\s+/g, ' ').trim()
      .replace(/^\+?([\d.]+)%\[x\] (.+ Damage)$/, 'x$1% $2 Multiplier')
      .replace(/^\+?([\d.]+)%\[x\] (.+)$/, 'x$1% $2'); // "+10%[x] Damage to Close Enemies" (seal / Horadric)
    const n = firstNumber(t);
    const pct = n / 100;
    let m;
    if (/Weapon Damage$/.test(t) && !/%/.test(t)) return [{ bucket: 'weapon_flat', value: n }];
    if (new RegExp('^\\+?[\\d.]+ ' + STAT_NAME[mainStat] + '$').test(t)) return [{ bucket: 'main_stat', value: n }];
    if (/^\+?[\d.]+ All Stats$/.test(t)) return [{ bucket: 'main_stat', value: n }];
    if ((m = t.match(/^x[\d.]+% (\w+) and (\w+) Damage Multiplier$/))) return [{ bucket: 'gear_elem_mult_list', value: pct, cond: 'type:' + m[1] }];
    if (/^\+?[\d.]+ Maximum Life$/.test(t)) return [{ bucket: 'max_life', value: n }];
    if (/^\+?[\d.]+ Armor$/.test(t)) return [{ bucket: 'total_armor', value: n }];
    if (/^\+?[\d.]+% Critical Strike Chance$/.test(t)) return [{ bucket: 'crit_chance', value: pct }];
    if (/^\+?[\d.]+% Attack Speed$/.test(t)) return [{ bucket: 'as_bucket_1_list', value: pct }];
    if (/^\+?[\d.]+% Damage Reduction$/.test(t)) return [{ bucket: 'dr_sources_list', value: pct }];
    // 4 rổ gear [x]
    if (/^x[\d.]+% Critical Strike Damage Multiplier$/.test(t)) return [{ bucket: 'gear_crit_mult_list', value: pct, cond: 'crit' }];
    if (/^x[\d.]+% Vulnerable Damage Multiplier$/.test(t)) return [{ bucket: 'gear_vuln_mult_list', value: pct, cond: 'vuln' }];
    if (/^x[\d.]+% Damage Over Time Multiplier$/.test(t)) return [{ bucket: 'gear_dot_mult_list', value: pct, cond: 'dot' }];
    if (/^x[\d.]+% All Damage Multiplier$/.test(t)) return [{ bucket: 'gear_elem_mult_list', value: pct }];
    if ((m = t.match(/^x[\d.]+% (\w+) Damage Multiplier$/)) || (m = t.match(/^[\d.]+%\[x\] (\w+) Damage$/))) return [{ bucket: 'gear_elem_mult_list', value: pct, cond: 'type:' + m[1] }];
    // [x] theo tag skill / điều kiện (seal, Horadric): FORMULA không có rổ gear riêng → misc; nguồn talisman đổi sang charm_mult_list
    if ((m = t.match(/^x[\d.]+% ([A-Z][\w -]+?) (Skill )?Damage Multiplier$/)) && TAGS.includes(m[1])) return [{ bucket: 'misc_mult_list', value: pct, cond: 'tag:' + m[1] }];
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
    if ((m = t.match(/^\+?[\d.]+% ([A-Z][\w -]+?) (Skill )?Damage$/)) && TAGS.includes(m[1])) return [{ bucket: 'dmg_add_list', value: pct, cond: 'tag:' + m[1] }];
    if (/%/.test(t) && /Damage/.test(t) && !/Reduction|Lucky Hit|Thorns/.test(t)) return [{ bucket: 'dmg_add_list', value: pct, cond: 'other' }];
    return [];
  }

  // điều kiện từ 1 câu mô tả ("… increased damage to Close targets", "Cutthroat Skills deal …")
  function condFromSentence(t) {
    t = t || '';
    if (/Close/i.test(t)) return 'close';
    if (/Distant/i.test(t)) return 'distant';
    if (/Vulnerable/i.test(t)) return 'vuln';
    if (/Crowd Controlled/i.test(t)) return 'cc';
    if (/Elite/i.test(t)) return 'elite';
    if (/Critical Strike Damage/i.test(t)) return 'crit';
    if (/Non-physical/i.test(t)) return 'type:Non-Physical';
    for (const d of DAMAGE_TYPES) if (new RegExp(d + ' damage', 'i').test(t)) return 'type:' + d;
    for (const g of TAGS) if (new RegExp(g + ' Skills', 'i').test(t)) return 'tag:' + g;
    if (/^\s*(you deal )?\s*$/i.test(t.replace(/increased damage/i, ''))) return null;
    return 'other';
  }

  // Điều kiện của 1 câu mô tả aspect/unique/glyph: tên skill, tag skill, loại damage, trạng thái quái.
  // Nhiều điều kiện nối bằng '&' (phải thỏa tất cả).
  let skillNames = null;
  function condFor(sentence, near) {
    const c = [];
    if (!skillNames) skillNames = Object.values((P.data() || {}).skills || {}).filter((x) => !x.isPassive).map((x) => x.name).sort((a, b) => b.length - a.length);
    const sk = skillNames.find((n) => new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b(?!\\s+Skills)').test(sentence));
    if (sk) c.push('skill:' + sk);
    const tags = TAGS.filter((g) => new RegExp('\\b' + g + '\\b(,| or| and)?[\\w ,]*Skills?\\b').test(sentence) && !(sk && sk === g));
    if (!sk && tags.length) c.push('tags:' + tags.join(','));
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
  function classifyPower(html, multBucket, k) {
    const out = [];
    const t = plainBr(html).replace(/,(?=\d)/g, '').replace(/\s+/g, ' ');
    const re = /([\d.]+)%(\[x\]|\[\+\])?/g;
    let m;
    while ((m = re.exec(t))) {
      const v = parseFloat(m[1]) * (k || 1) / 100;
      // mệnh đề: tách theo ". " và ", and " (vd Malice: "…Vulnerable enemies, and 40%[x] … Knocked Down enemies")
      const sStart = Math.max(t.lastIndexOf('. ', m.index) + 1, t.lastIndexOf(', and ', m.index) + 1, 0);
      const ends = [t.indexOf('.', re.lastIndex), t.indexOf(', and ', re.lastIndex)].filter((x) => x >= 0);
      const sEnd = ends.length ? Math.min(...ends) : t.length;
      const sentence = t.slice(sStart, sEnd);
      const after = t.slice(re.lastIndex, sEnd);
      const before = t.slice(sStart, m.index);
      if (/^\s*(increased |bonus )?Attack Speed/i.test(after) || /Attack Speed( bonus)? (by|of)\s*\+?$/i.test(before)) { out.push({ bucket: 'as_bucket_2_list', value: v, cond: condFor(sentence, '') }); continue; }
      if (/^\s*(increased )?Critical Strike Chance/i.test(after)) { out.push({ bucket: 'crit_chance', value: v, cond: 'other' }); continue; }
      if (/^\s*(increased )?Damage Reduction/i.test(after)) { out.push({ bucket: 'dr_sources_list', value: v, cond: 'other' }); continue; }
      if (!m[2]) continue;
      // "… Non-Physical damage by 78%[x]": số đứng sau cụm "<x> damage by"
      const pre = before.match(/([\w -]*damage)( to [\w ]+)? (by|of)\s*$/i);
      if (pre && !/Potency|Chance/i.test(pre[1])) { out.push({ bucket: m[2] === '[x]' ? multBucket : 'dmg_add_list', value: v, cond: condFor(sentence, pre[1]) }); continue; }
      if (/(Potency|Chance|Cooldown|Duration|Radius)[\w ]*(by|of)\s*$/i.test(before)) continue;
      const near = after.split(/damage/i)[0];
      if (!/damage/i.test(after) || /Chance|Resistance|Movement|Cooldown|Duration|Potency|Healing|Resource|radius|Life\b|Armor/i.test(near)) continue;
      out.push({ bucket: m[2] === '[x]' ? multBucket : 'dmg_add_list', value: v, cond: condFor(sentence, near + ' damage') });
    }
    return out;
  }

  // Aspect trên vũ khí 2 tay ×2, Amulet ×1.5 (§6.1)
  function aspectFactor(slot, g, data) {
    if (/Amulet/.test(slot)) return 1.5;
    return TWO_HAND.test(itemType(slot, g, data)) ? 2 : 1;
  }
  // nhân các số % trong mô tả aspect (hiển thị tooltip theo §6.1)
  function scaleAspectDesc(html, k) {
    if (k === 1) return html;
    return String(html).replace(/(<span class="c-(?:number|random)">)([^<]*?)([\d.]+)(%)/g, (all, a, pre, num, p) => {
      const v = parseFloat(num) * k;
      return a + pre + (Number.isInteger(v) ? v : v.toFixed(1)) + p;
    });
  }

  // Armor gốc của món giáp ở IP 900 (maxroll: 10018 × (1+quality/100) × tỉ lệ slot)
  const ARMOR_SLOT = { Chest: 0.28, Helm: 0.16, Gloves: 0.08, Pants: 0.2, Boots: 0.08, Offhand: 0.12 };
  // Sát thương vũ khí: min = round((base−delta)·(1+quality/100)), max = min + 2·delta, + dòng +Weapon Damage (§6.1)
  function weaponOf(slot, g, data) {
    const wt = (data.weaponTypes || {})[itemType(slot, g, data)];
    if (!wt) return null;
    const q = itemQuality(g, data);
    let min = Math.round((wt.base - wt.delta) * (1 + q / 100));
    let max = min + 2 * wt.delta;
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
  // collect(v): gom mọi nguồn → sources [{ key, src, label, text, bucket, value, cond, on }]
  // ======================================================================
  const defaultCtx = () => ({ skill: null, vuln: true, dot: false, close: true, distant: false, cc: false, elite: false, healthy: false, injured: false,
    dtype: 'auto', overpower: 0, torment: 0, monsterDr: MONSTER_DR, pct: null, rank: null, off: {}, on: {} });

  function skillInfo(v, data, ctx) {
    const bar = (v.skills.bar || []).filter(Boolean);
    const id = ctx.skill && data.skills[ctx.skill] ? ctx.skill : bar.find((x) => data.skills[x] && !data.skills[x].isPassive) || null;
    const s = id ? data.skills[id] : null;
    if (!s) return null;
    const tree = data.skillTree || { nodes: [] };
    const alloc = v.skills.tree || {};
    let rank = 0, pct = null, pctFrom = 'mô tả skill';
    tree.nodes.forEach((n, i) => {
      if (n.power !== id || !alloc[i]) return;
      if (n.kind === 'skill') rank += alloc[i];
      if (n.kind === 'mod') {
        const mod = (s.mods || []).find((x) => x.key === n.mod);
        const mm = mod && P.plain(mod.desc).match(/deals? ([\d.]+)% damage/i);
        if (mm) { pct = parseFloat(mm[1]) / 100; pctFrom = 'nâng cấp ' + mod.name; }
      }
    });
    if (pct == null) {
      const mm = P.plain(s.desc).match(/([\d.]+)% damage/i);
      pct = mm ? parseFloat(mm[1]) / 100 : 0;
    }
    const tags = [s.category, ...(s.tags || [])].filter(Boolean);
    return { id, s, rank, pct, pctFrom, tags };
  }

  function collect(v, data, over) {
    data = data || P.data();
    const ctx = Object.assign(defaultCtx(), v.calc || {}, over || {});
    const cls = P.build.cls;
    const main = MAIN_STAT[cls] || 'dex';
    const src = [];
    const add = (o) => src.push(o);
    // raw: MỌI dòng chỉ số (kể cả dòng không vào rổ damage: kháng, Move Speed, CDR…) → bảng Stats bên phải
    const raw = [];
    const rawAdd = (src2, label, text) => String(text || '').split(/<br\s*\/?>/i).forEach((t) => { t = P.plain(t).trim(); if (t) raw.push({ src: src2, label, text: t }); });
    if (!data) return { src, ctx, raw };

    // base §2
    const bs = BASE_STATS[cls] || {};
    add({ key: 'base:main', src: 'Base', label: 'Base ' + STAT_NAME[main] + ' (Level 70)', bucket: 'main_stat', value: bs[main] || 0 });
    add({ key: 'base:life', src: 'Base', label: 'Base Life (Level 70)', bucket: 'max_life', value: BASE_LIFE });

    const sk = skillInfo(v, data, ctx);
    const rankBonus = [];
    // "+3 to Cutthroat Skills" (gear / charm) hoặc "+3 Ultimate Skills" (seal / Horadric)
    const rankOf = (txt) => { const m = txt.match(/^\+?(\d+) to (.+?)(?: Skills)?$/) || txt.match(/^\+?(\d+) (.+?) Skills$/); return m ? { n: +m[1], target: m[2] } : null; };
    const setSt = P.talisman ? P.talisman.setState(v.talisman, v.gear) : null;
    // nguồn Talisman (seal / charm / Horadric Aspect): mọi dòng [x] vào rổ Set Charm / Talisman (FORMULA §1)
    const toCharm = (c) => (/_mult_list$/.test(c.bucket) ? { ...c, bucket: 'charm_mult_list' } : c);

    // gear
    for (const [slot, g] of Object.entries(v.gear || {})) {
      if (!g) continue;
      const sn = P.SLOT_LABEL[slot] || slot;
      const il = itemLines(slot, g, data);
      const bst = baseStats(slot, g, data);
      if (bst.resist) rawAdd('Base', sn, `+${bst.resist} Resistance to All Elements`);
      [['Gear', il.affixes], ['Tempering', il.tempers], ['Transfiguration', il.transfig]].forEach(([s, arr]) => arr.forEach((l, i) => {
        rawAdd(s, sn, l.text);
        const txt = P.plain(l.text);
        const rk = txt.match(/^\+?(\d+) to (.+?)( Skills)?$/);
        if (rk) { rankBonus.push({ key: `${slot}:${s}:${i}`, src: s, label: sn, text: txt, n: +rk[1], target: rk[2] }); return; }
        classifyLine(l.text, main).forEach((c, j) => {
          if (c.bucket === 'weapon_flat') return; // đã cộng vào vũ khí (weaponOf)
          add({ key: `${slot}:${s}:${i}:${j}`, src: s, label: sn, text: txt, ...c });
        });
      }));
      const bt = itemType(slot, g, data);
      const arPct = ARMOR_SLOT[slot] || (/Chest/.test(bt) ? 0.28 : 0);
      if (arPct) add({ key: `${slot}:armor`, src: 'Gear', label: sn, text: 'Armor của món', bucket: 'total_armor', value: Math.round(10018 * (1 + itemQuality(g, data) / 100) * arPct) });
      // aspect / unique power
      if (g.kind === 'legendary' && g.aspect && data.aspects[g.aspect]) {
        const a = data.aspects[g.aspect], k = aspectFactor(slot, g, data);
        classifyPower(a.desc, 'aspect_mult_list', k).forEach((c, j) => add({ key: `${slot}:aspect:${j}`, src: 'Aspect', label: a.name + (k !== 1 ? ` (×${k})` : ''), text: plainBr(a.desc), ...c }));
      }
      if (g.kind === 'unique' && data.uniques[g.unique]) {
        const u = data.uniques[g.unique];
        classifyPower(u.desc, 'unique_mult_list', 1).forEach((c, j) => add({ key: `${slot}:unique:${j}`, src: 'Unique', label: u.name, text: plainBr(u.desc), ...c }));
      }
      // gem: [x] vào gear_elem (§6.3); rune: không tính
      (g.gems || []).forEach((id, i) => {
        const gem = id && (data.gems || {})[id];
        const t = gem && gem.effects[slotGroup(slot)];
        if (!t) return;
        rawAdd('Gem', sn, t);
        classifyLine(t, main).forEach((c, j) => add({ key: `${slot}:gem:${i}:${j}`, src: 'Gem', label: sn + ': ' + gem.name, text: P.plain(t), ...c }));
      });
      // Horadric Aspect (Season 16): dòng seal "Set" — chỉ tính khi bộ đó ≥ 2 món; "+1 Set count" tính ở talisman.setState
      const hz = P.talisman && P.talisman.horadricOf(g);
      if (hz && hz.kind !== 'setcount') {
        const live = P.talisman.setActive(hz.set, setSt);
        const part = String(hz.text).split(/<br\s*\/?>/i).pop();
        const txt = plainBr(part), lab = sn + ': ' + plainBr(String(hz.text).split(/<br\s*\/?>/i)[0]).replace(/:$/, '') + (live ? '' : ' (bộ chưa đủ 2 món)');
        if (live) rawAdd('Horadric', sn, part);
        const rk = rankOf(txt);
        if (rk) rankBonus.push({ key: `${slot}:horadric`, src: 'Horadric', label: lab, text: txt, ...rk, off: !live });
        else classifyLine(part, main).map(toCharm).forEach((c, j) => add({ key: `${slot}:horadric:${j}`, src: 'Horadric', label: lab, text: txt, ...c, cond: live ? c.cond : 'other' }));
      }
    }

    // talisman: dòng seal / charm như dòng gear; power + bonus set [x] → charm_mult_list (§1 Set Charm / Talisman)
    if (P.talisman) P.talisman.sources(v).forEach((t) => {
      const txt = plainBr(t.html);
      if (t.kind === 'power') {
        classifyPower(t.html, 'charm_mult_list', 1).forEach((c, j) => add({ key: `${t.key}:${j}`, src: 'Talisman', label: t.label, text: txt, ...c }));
        return;
      }
      const rk = rankOf(txt);
      if (rk) { rankBonus.push({ key: t.key, src: 'Talisman', label: t.label, text: txt, ...rk }); return; }
      if (!t.off) rawAdd('Talisman', t.label, String(t.html).split(/<br\s*\/?>/i).pop());
      String(t.html).split(/<br\s*\/?>/i).forEach((part, pi) => {
        const r2 = rankOf(plainBr(part)); // seal "Set": "<bộ>:<br>+3 Ultimate Skills"
        if (r2) { rankBonus.push({ key: `${t.key}:${pi}`, src: 'Talisman', label: t.label, text: plainBr(part), ...r2, off: t.off }); return; }
        classifyLine(part, main).map(toCharm).forEach((c, j) => add({ key: `${t.key}:${pi}:${j}`, src: 'Talisman', label: t.label + (t.off ? ' (bộ chưa đủ 2 món)' : ''), text: plainBr(part), ...c, cond: t.off ? 'other' : c.cond }));
      });
    });

    // paragon §6.4
    const pd = data.paragon;
    if (pd) {
      (v.paragon.boards || []).forEach((b, bi) => {
        const def = pd.boards[b.id];
        if (!def) return;
        (b.alloc || []).forEach((idx) => {
          const n = pd.nodes[def.cells[idx]];
          if (!n) return;
          (n.stats || []).forEach((st, j) => {
            const key = `pg:${bi}:${idx}:${j}`;
            rawAdd('Paragon', 'Paragon', st.text);
            const sm = (st.attr || '').match(/^(Strength|Dexterity|Intelligence|Willpower)_Core$/);
            if (sm) { if (STAT_NAME[main] === sm[1]) add({ key, src: 'Paragon', label: def.name + ': ' + n.name, text: P.plain(st.text), bucket: 'main_stat', value: +st.value || 0 }); return; }
            classifyLine(st.text, main).forEach((c) => add({ key, src: 'Paragon', label: def.name + ': ' + n.name, text: P.plain(st.text), ...c }));
          });
          if (n.rarity === 'legendary' && n.desc) classifyPower(n.desc, 'paragon_mult_list', 1).forEach((c, j) => add({ key: `pg:${bi}:${idx}:L${j}`, src: 'Paragon', label: def.name + ': ' + n.name, text: plainBr(n.desc), ...c }));
        });
        // glyph: "For every 5 <Stat> purchased within range … +X%" (cộng vào additive) + phần [x] (glyph_mult_list)
        const gl = b.glyph && pd.glyphs[b.glyph];
        if (gl) {
          const W = def.width;
          const sIdx = def.cells.findIndex((k) => k && pd.nodes[k] && pd.nodes[k].rarity === 'socket');
          const per = plainBr(gl.desc).replace(/,/g, '').match(/For every 5 (\w+) purchased within range,? (.+?)\+?([\d.]+)%/);
          if (per && sIdx >= 0 && (b.alloc || []).includes(sIdx)) {
            const sy = Math.floor(sIdx / W), sx = sIdx % W;
            let statSum = 0;
            (b.alloc || []).forEach((idx) => {
              if (Math.abs(Math.floor(idx / W) - sy) + Math.abs((idx % W) - sx) > (gl.radius || 4)) return;
              const n = pd.nodes[def.cells[idx]];
              (n && n.stats || []).forEach((st) => { if (st.attr === per[1] + '_Core') statSum += +st.value || 0; });
            });
            const steps = Math.floor(statSum / 5);
            add({ key: `glyph:${bi}:per`, src: 'Glyph', label: `${gl.name} (${statSum} ${per[1]} trong bán kính → ${steps} × ${per[3]}%)`, text: sentences(gl.desc)[0],
              bucket: 'dmg_add_list', value: parseFloat(per[3]) * steps / 100, cond: condFromSentence(per[2] + ' ' + sentences(gl.desc)[0].split(per[3] + '%')[1]) });
          }
          classifyPower(sentences(gl.desc).slice(1).join(' ') + ' ' + (gl.bonus || ''), 'glyph_mult_list', 1).forEach((c, j) => add({ key: `glyph:${bi}:${j}`, src: 'Glyph', label: gl.name, text: plainBr(gl.desc + ' ' + (gl.bonus || '')), ...c }));
        }
      });
    }

    // nhập tay (charm, buff, merc…)
    (v.extras || []).forEach((e, i) => { if (e.bucket) add({ key: 'extra:' + (e.id || i), src: 'Nhập tay', label: e.label || '—', bucket: e.bucket, value: (+e.value || 0) / (BUCKETS[e.bucket] && BUCKETS[e.bucket].unit === '%' ? 100 : 1), manual: true }); });

    // skill rank: điểm skill tree + "+N to <Skill / Category> Skills"
    if (sk) {
      add({ key: 'rank:tree', src: 'Skill tree', label: 'Điểm đã cộng', bucket: 'skill_rank', value: sk.rank });
      rankBonus.forEach((r) => {
        const hit = r.target === 'All' || r.target === sk.s.name || sk.tags.includes(r.target) || sk.tags.includes(r.target.replace(/ Skills$/, ''));
        add({ key: r.key, src: r.src, label: r.label, text: r.text, bucket: 'skill_rank', value: r.n, cond: hit && !r.off ? null : 'other' });
      });
    }

    // điều kiện → bật/tắt
    const dtype = ctx.dtype === 'auto' ? 'Physical' : ctx.dtype;
    const condOne = (c) => {
      if (!c) return true;
      if (c.startsWith('skill:')) return !!sk && sk.s.name === c.slice(6);
      if (c.startsWith('tags:')) return !!sk && c.slice(5).split(',').some((g) => sk.tags.includes(g) || (g === 'Imbued' && !!ctx.imbued));
      if (c.startsWith('types:')) return c.slice(6).split(',').includes(dtype);
      if (c === 'crit') return true; // tách ở công thức (chỉ đòn Crit)
      if (c.startsWith('type:')) { const t = c.slice(5); return t === dtype || (t === 'Non-Physical' && dtype !== 'Physical'); }
      if (c.startsWith('tag:')) return !!sk && (sk.tags.includes(c.slice(4)) || (c === 'tag:Imbued' && !!ctx.imbued) || (c === 'tag:Non-Basic' && sk.s.category !== 'Basic'));
      if (c === 'other') return false;
      return !!ctx[c];
    };
    const condOk = (c) => !c || c.split('&').every(condOne);
    src.forEach((s) => {
      const auto = condOk(s.cond);
      s.on = s.manual ? true : ctx.off[s.key] ? false : ctx.on[s.key] ? true : auto;
      s.auto = auto;
    });
    return { src, ctx, sk, dtype, rankBonus, raw };
  }

  // run(v): nguồn → input của formula() → kết quả
  function run(v, over) {
    v = v || P.variant();
    const data = P.data();
    const { src, ctx, sk, dtype, raw } = collect(v, data, over);
    const on = src.filter((s) => s.on);
    const list = (b, cond) => on.filter((s) => s.bucket === b && (cond ? cond(s) : true)).map((s) => s.value);
    const total = (b) => sum(list(b));
    // vũ khí dùng để tung chiêu (§4 bước 1): Marksman → tầm xa; còn lại → 2 vũ khí 1H (dual wield).
    // Như game / maxroll (weaponDamage): sát thương = CỘNG trung bình của từng vũ khí skill dùng,
    // tốc độ đánh = trung bình 2 vũ khí.
    const ws = data ? ['Ranged', 'Weapon1', 'Weapon2'].map((s) => v.gear[s] && weaponOf(s, v.gear[s], data)).filter(Boolean) : [];
    const ranged = ws.filter((w) => w.slot === 'Ranged'), melee = ws.filter((w) => w.slot !== 'Ranged');
    let use = sk && sk.tags.includes('Marksman') ? ranged : melee;
    if (!use.length) use = ranged.length ? ranged : melee;
    const add = (f) => use.reduce((s, w) => s + f(w), 0);
    const avg = (f) => (use.length ? add(f) / use.length : 0);
    const inp = {
      class: P.build.cls,
      weapon_min: add((w) => w.min), weapon_max: add((w) => w.max), weapon_base_aps: avg((w) => w.aps),
      as_bucket_1_list: list('as_bucket_1_list'), as_bucket_2_list: list('as_bucket_2_list'),
      base_skill_pct: ctx.pct != null && ctx.pct !== '' ? ctx.pct / 100 : (sk ? sk.pct : 0),
      skill_rank: ctx.rank != null && ctx.rank !== '' ? +ctx.rank : Math.max(1, total('skill_rank')),
      main_stat: total('main_stat'),
      dmg_add_list: list('dmg_add_list', (s) => s.cond !== 'crit'),
      crit_add_list: list('dmg_add_list', (s) => s.cond === 'crit'),
      overpower_stacks: +ctx.overpower || 0, per_stack_add_list: list('overpower_add'),
      gear_crit_mult_list: list('gear_crit_mult_list'), gear_vuln_mult_list: list('gear_vuln_mult_list'),
      gear_dot_mult_list: list('gear_dot_mult_list'), gear_elem_mult_list: list('gear_elem_mult_list'),
      aspect_mult_list: list('aspect_mult_list'), unique_mult_list: list('unique_mult_list'), paragon_mult_list: list('paragon_mult_list'),
      glyph_mult_list: list('glyph_mult_list'), passive_mult_list: list('passive_mult_list'), charm_mult_list: list('charm_mult_list'), misc_mult_list: list('misc_mult_list'),
      crit_chance: total('crit_chance'), is_vuln: !!ctx.vuln, is_dot: !!ctx.dot, monster_dr: ctx.monsterDr == null ? MONSTER_DR : +ctx.monsterDr,
      max_life: total('max_life'), total_armor: total('total_armor'), torment_armor_penalty: +ctx.torment || 0, dr_sources_list: list('dr_sources_list'),
    };
    const out = formula(inp);
    // dòng "+X% Critical Strike Damage" [+]: chỉ cộng vào rổ additive của đòn Crit
    if (inp.crit_add_list.length) {
      const crit = formula({ ...inp, dmg_add_list: [...inp.dmg_add_list, ...inp.crit_add_list] });
      out.crit_damage = crit.crit_damage;
      out.additive_bucket_multiplier_crit = crit.additive_bucket_multiplier;
      out.expected_hit_damage = out.non_crit_damage * (1 - out.effective_crit_chance) + out.crit_damage * out.effective_crit_chance;
      out.expected_dps = out.expected_hit_damage * out.actual_aps;
    }
    return { src, ctx, sk, dtype, raw, weapons: use, inp, out };
  }

  P.calc = {
    BUCKETS, DAMAGE_TYPES, MAX_QUALITY, BASE_STATS, defaultCtx,
    formula, classifyLine, classifyPower, collect, run,
    itemLines, itemQuality, lineDef, affixList, scaleText, slotGroup, firstNumber,
    aspectFactor, scaleAspectDesc, weaponOf, baseStats, BASE_LIFE, STAT_NAME, MAIN_STAT,
  };
})(window.P);
