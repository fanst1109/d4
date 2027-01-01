/* classes/paladin.js — mọi thứ RIÊNG của Paladin. Công thức: data/formula/FORMULA-paladin.md (đối chiếu hàm tính của maxroll).
 * Khung chung: js/classes/kit.js. `e` = P.calc.classEnv(): build + skill / đòn đang tính.
 */
(function (P) {
  'use strict';
  const { N, DMG, direct, one, AS, CS, CRIT, CC, DR, LIFE, COST } = P.kit;
  const ID = 'Paladin_', OATH = ID + 'Oath_';
  const ADVANCE = ID + 'Advance_lunge', HAMMER = ID + 'BlessedHammer', BSHIELD = ID + 'BlessedShield', BRANDISH = ID + 'Brandish', CONDEMN = ID + 'Condemn', CONSEC = ID + 'Consecration',
    DEFIANCE = ID + 'Defensive_Aura', FANATIC = ID + 'Offensive_Aura', HOLYLIGHT = ID + 'HolyShock_Aura', AOJ = ID + 'Disciple_of_Justice', FORTRESS = ID + 'Fortress', FURY = ID + 'HeavensFury',
    LANCE = ID + 'Impale', STAR = ID + 'LanceDive_OLD', ZEAL = ID + 'PreTrailZeal', CLASH = ID + 'Punish', PURIFY = ID + 'Purify', RALLY = ID + 'Sacrifice', BASH = ID + 'ShieldBash',
    CHARGE = ID + 'ShieldCharge_Channel_Short', AEGIS = ID + 'Smite_FalconPunch_Recast_1', SPEAR = ID + 'SpearOfTheHeavens', BOLT = ID + 'StormBolt', ZENITH = ID + 'Trinity';
  const ZEALOT = 'mech:' + OATH + 'Zealot', JUGG = 'mech:' + OATH + 'Juggernaut', JUDIC = 'mech:' + OATH + 'Judgement', ANGEL = 'mech:' + OATH + 'Angel';
  const oath = (e, k) => e.mech(OATH + k);

  // P1. skill cần Shield
  const NEED_SHIELD = [BSHIELD, CLASH, BASH, CHARGE];
  // P3. nhánh đổi loại skill: tag cũ bị bỏ
  const DROP = { [ADVANCE]: { UpgradeB: 'Zealot', UpgradeC: 'Zealot' }, [HAMMER]: { UpgradeB: 'Judicator' }, [BSHIELD]: { UpgradeC: 'Judicator' }, [LANCE]: { UpgradeB: 'Disciple' }, [STAR]: { UpgradeB: 'Disciple' },
    [CLASH]: { UpgradeB: 'Juggernaut' }, [CHARGE]: { UpgradeA: 'Valor', UpgradeB: 'Juggernaut' }, [SPEAR]: { UpgradeC: 'Justice' }, [BOLT]: { UpgradeB: 'Judicator', UpgradeC: 'Basic' } };
  const tagsOf = (e, id) => { const d = DROP[id] || {}, off = Object.keys(d).filter((k) => e.modKeys(id).includes(k)).map((k) => d[k]); return e.tags(id).filter((t) => !off.includes(t)); };

  // Đòn của power khác, không thuộc skill: % Weapon Damage không ghi ở mô tả skill, không tăng theo rank (data maxroll)
  const JUDGEMENT = 80, WING = 200, BLESSED_SPEAR = 20;
  const SUB = ['Judgement', 'Wing Strikes', 'Blessed Spear'];

  // P2. Trạng thái của build: có nguồn thì tính đủ stack
  const GAIN_RESOLVE = /\b(?:gains?|gaining|grants?|generates?)\b[^.]*?[\d?]+ (?:stacks? of )?Resolve\b/i;
  const APPLY_JUDGE = /\b(?<!time you )(?:Judges enemies|appl(?:y|ies) Judgement)/i;
  const WEAKENS = /\bWeaken(?:s|ing)?\b|Weakened to Close/i;
  const plain = (t) => P.plain(String(t || '').replace(/<br\s*\/?>/gi, '. '));
  const rawPct = (e, re) => e.raw.reduce((a, r) => { const m = plain(r.text).trim().match(re); return a + (m ? parseFloat(m[1]) : 0); }, 0);
  // unique đang mặc hoặc charm unique cùng tên
  const owns = (e, n) => e.wears(n) || ((e.v.talisman || {}).charms || []).some((c) => c && ((e.data.charms || {})[c.id] || {}).name === n);
  const hasCooldown = (e, id) => /Cooldown:/.test(e.text(id)) || e.modKeys(id).some((k) => /has an? [\d.]+ second cooldown/i.test(e.mod(id, k)));
  const memo = new WeakMap();
  function state(e) {
    let s = memo.get(e.powers);
    if (s) return s;
    const own = (id) => [e.text(id), ...e.modKeys(id).filter((k) => !(id === CLASH && k === 'Mod0' && e.mod(id, 'UpgradeB'))).map((k) => e.mod(id, k))], skills = [].concat(...e.bar.map(own));
    const school = (t) => e.bar.some((id) => tagsOf(e, id).includes(t));
    const texts = [...skills, ...e.powers.map((p) => plain(p.desc)).filter((t) => !/^Valor Skills/.test(t) || school('Valor'))], some = (re) => texts.some((t) => re.test(t));
    const conviction = e.setCount("Cathan's Righteous Will", 3), only3 = e.raw.some((r) => /cannot have more than 3 Resolve/i.test(r.text)) && ((e.v.talisman || {}).charms || []).filter((c) => c && /Protection/.test(c.id)).length >= 4;
    s = {
      judges: (id) => own(id).some((t) => APPLY_JUDGE.test(t)),
      fervor: 3 + (e.wears("Aspect of the Zealot's Covenant") ? 1 : 0),
      hasFervor: (oath(e, 'Zealot') && school('Zealot')) || !!(e.onBar(ADVANCE) && e.mod(ADVANCE, 'UpgradeA')),
      minResolve: (oath(e, 'Juggernaut') ? 1 : 0) + (conviction ? 2 : 0),
      resolve: only3 ? 3 : Math.min(30, 8 + (e.wears("Aspect of Glynn's Anvil") ? 2 : 0) + (conviction ? 2 : 0) + rawPct(e, /^\+?([\d.]+) (?:Maximum Resolve Stacks|Resolve Maximum Stacks)$/i)),
      arbiter: e.onBar(AOJ) || (oath(e, 'Angel') && e.bar.some((id) => tagsOf(e, id).includes('Disciple') && hasCooldown(e, id))),
      weak: some(WEAKENS) || e.raw.some((r) => /Chance to Weaken|Vulnerable enemies are also Weakened/i.test(r.text)) || (e.wears('Aspect of the Disciple') && school('Disciple')),
      only3,
    };
    s.hasResolve = s.minResolve > 0 || some(GAIN_RESOLVE);
    s.judge = some(APPLY_JUDGE) || (oath(e, 'Judgement') && school('Basic'));
    s.payLife = !!(e.onBar(ZEAL) && e.mod(ZEAL, 'UpgradeB')) || !!(e.onBar(RALLY) && e.mod(RALLY, 'UpgradeC')) || (e.wears('Aspect of the Dark Dance') && school('Core'));
    memo.set(e.powers, s);
    return s;
  }
  const fervor = (e) => state(e).fervor, resolve = (e) => state(e).resolve;
  const aspectN = (e, name, re) => { const a = e.aspect(name); return a ? N(plain(a.desc).replace(/\s+/g, ' '), re) / 100 : 0; };

  // P4. Aura Potency: hiệu quả của Aura × (1 + Σ potency × 1.15 nếu có nhánh Potency)
  const POTENT = { [DEFIANCE]: 'Upgrade3', [FANATIC]: 'Upgrade4', [HOLYLIGHT]: 'Upgrade3' };
  function potency(e, id) {
    let p = rawPct(e, /^\+?([\d.]+)% Aura Potency$/) / 100 + rawPct(e, new RegExp('^\\+?([\\d.]+)% ' + e.data.skills[id].name + ' Potency$')) / 100;
    if (e.setCount("Cathan's Iron Conviction", 2)) p += 0.4;
    if (owns(e, 'Sanctis of Kethamar') && state(e).arbiter) p += 0.3;
    if (owns(e, 'Sundered Night') && e.bar.some((x) => x === CONSEC || POTENT[x])) p += 1.17;
    return 1 + p * (e.mod(id, POTENT[id]) ? 1.15 : 1);
  }
  // P5. Block Chance (tối đa 100%)
  function block(e) {
    let b = rawPct(e, /^\+?([\d.]+)% Block Chance$/) / 100;
    if (K.cond('shield', e)) b += N(plain(((e.data.affixes || {}).INHERENT_Block || {}).text), /([\d.]+)% Block Chance/) / 100; // gốc của Shield
    if (e.onBar(CLASH) && !e.mod(CLASH, 'UpgradeB')) b += N(e.text(CLASH), /Block Chance by \+?([\d.]+)%/) / 100 * (e.mod(CLASH, 'Upgrade4') ? 1.25 : 1);
    if (e.onBar(AEGIS)) b += N(e.text(AEGIS), /gaining \+?([\d.]+)% Block Chance/) / 100;
    if (e.onBar(BSHIELD)) b += N(e.mod(BSHIELD, 'Upgrade3'), /Block Chance by \+?([\d.]+)%/) / 100;
    b += aspectN(e, 'Aspect of Spiked Armor', /([\d.]+)% increased Block Chance/) + aspectN(e, "Bulwark's Aspect", /([\d.]+)% Block Chance/);
    if (state(e).hasResolve) b += aspectN(e, 'Aspect of Interdiction', /([\d.]+)% Block Chance/) * resolve(e);
    return Math.min(1, b);
  }
  // P5b. Thorns của build: Σ dòng "+N Thorns" + aspect + nhánh skill trên bar; Lapa's Scripture tính đủ stack khi Juggernaut Oath tiêu Resolve
  function thorns(e) { // → { total, from: [[nguồn, giá trị]] }
    const f = (t, re) => { const m = plain(t).replace(/,(?=\d{3})/g, '').match(re); return m ? parseFloat(m[1]) : 0; }, a = (n, re) => { const x = e.aspect(n); return x ? f(x.desc, re) : 0; };
    const lapa = e.aspect("Aspect of Lapa's Scripture"), used = state(e).hasResolve && oath(e, 'Juggernaut');
    const src = [...e.raw.map((r) => [r.label, f(r.text, /^\s*\+?([\d.]+) Thorns\s*$/)]), ['Aspect of Spiked Armor', a('Aspect of Spiked Armor', /([\d.]+) Thorns/)],
      ["Aspect of Lapa's Scripture (đủ stack)", lapa && used ? f(lapa.desc, /grants you ([\d.]+) Thorns/) * f(lapa.desc, /up to (\d+) times/) : 0],
      ['Clash — Punishment', e.onBar(CLASH) ? f(e.mod(CLASH, 'UpgradeA'), /([\d.]+) Thorns/) : 0], ['Defiance Aura — Rite of Thorns', e.onBar(DEFIANCE) ? f(e.mod(DEFIANCE, 'UpgradeC'), /([\d.]+) Thorns/) : 0]];
    const by = new Map();
    src.forEach(([n, x]) => { if (x) by.set(n, (by.get(n) || 0) + x); });
    const imp = e.onBar(AEGIS) ? N(e.mod(AEGIS, 'UpgradeC'), /gain ([\d.]+)% Thorns/) / 100 : 0, sumT = [...by.values()].reduce((x, y) => x + y, 0);
    if (imp) by.set('Aegis — Impunity', sumT * imp);
    return { total: sumT * (1 + imp), from: [...by] };
  }
  // chỉ số khác của build (Attack Speed, Armor, rank): tính thử 1 lần không kèm các hệ số phụ thuộc ngược lại chúng
  const probe = (e, id) => (e.ctx.probe ? null : P.calc.run(e.v, { skill: id || e.id, probe: true }));
  const sum = (l) => l.reduce((a, x) => a + x, 0);
  const speed = (e) => { const r = probe(e); return r ? Math.min(1, sum(r.inp.as_bucket_1_list)) + Math.min(1, sum(r.inp.as_bucket_2_list)) : 0; };
  const armorDR = (e) => { const r = probe(e); return r ? P.calc.armorDR(r.inp.total_armor, P.calc.defenseOf(e.data)) : 0; };
  const ranks = (e, id) => { const r = probe(e, id); return r ? sum(r.src.filter((x) => x.on && x.bucket === 'skill_rank').map((x) => x.value)) : 0; };

  const sk = (name) => 'skill:' + name;
  const crucible = (o) => ({ ...o, ...Object.fromEntries(["The Butcher's Cleaver", "Griswold's Opus"].map((k) => [k + ' (Crucible)', o[k]])) });
  // P6. n = mọi "N%" trong mô tả / 100. Không khai báo ở đây → calc.js tự đọc mô tả
  const FX = crucible({
    // --- Oath ---
    [ZEALOT]: (n) => [[() => n[1], 'fervor', DR]],
    [JUGG]: (n) => [[(e) => n[0] + aspectN(e, "Aspect of the Juggernaut's Covenant", /additional ([\d.]+)%/), 'school:Juggernaut&resolve:8']],
    [JUDIC]: (n) => [[n[2], 'judge', null, 'quái bị Judge'], [n[1], 'part:Judgement', null, 'Judgement trúng 1 quái']],
    [ANGEL]: (n) => [[n[0], 'school:Disciple&arbiter']],
    // --- aspect ---
    'Accelerating Aspect': (n) => [[n[0], 'cast:Core', AS]],
    "Duelist's Aspect": (n) => [[n[0] * 10, 'onehand']],
    'Aspect of the Dark Dance': (n) => [[n[1], 'school:Core']],
    'Aspect of the Moonrise': (n) => [[n[0] * 5, 'cast:Basic', AS], [n[1], 'school:Basic']],
    'Aspect of Accursed Touch': () => [],
    'Aspect of Spiked Armor': (n) => [[n[0], null, 'armor_pct']],
    'Aspect of Celestial Strife': (n) => [[n[1], 'other']],
    'Aspect of Proselytizing': (n) => [[n[0] * n[1], 'school:Judicator']],
    "Aspect of the Juggernaut's Covenant": () => [], // cộng vào hệ số của Juggernaut Oath
    "Aspect of the Zealot's Covenant": (n) => [[n[0], 'part:Echo']],
    "Aspect of Glynn's Anvil": (n) => [[(e) => Math.min(n[1], n[0] * resolve(e)), 'resolve', DR]],
    "Aspect of Jacques' Fervor": (n) => [[(e) => n[0] * fervor(e), 'fervor']],
    "The Penitent's Aspect": (n) => [[n[0], 'paylife', CC], [n[1], 'crit&paylife', CRIT]],
    "Aspect of Tyrael's Jurisdiction": (n) => [[n[0], 'part:Wing Strikes']],
    'Aspect of Ascension': (n) => [[n[0] * 10, 'arbiter']],
    'Aspect of the Judicator': (n) => [[n[0], 'part:Judgement']],
    "Aspect of Watkins' Law": (n) => [[n[0], 'school:Judicator&judge']],
    'Aspect of the Golden Hour': (n) => [[n[0], 'part:Judgement']],
    'Aspect of Firm Decree': (n) => [[n[0], 'judge', DR]],
    'Aspect of the Disciple': (n) => [[n[0], 'weak', DR]],
    'Virtuous Aspect': (n) => [[n[0], 'cast:Valor']],
    'Aspect of Chastisement': (n) => [[n[0], 'school:Juggernaut&cc']],
    'Aspect of Utmost Glory': (n) => [[(e) => n[0] * (state(e).weak ? 2 : 1), 'healthy']],
    Razorplate: (n) => [[n[0] * n[1], 'part:Thorns', null, 'trung bình']],
    'Aspect of Holy Punishment': (n) => [[n[0], 'types:Holy,Fire']],
    "Revelator's Aspect": (n) => [[n[1], 'cast:Zealot']],
    'Aspect of the Indomitable': (n) => [[(e) => n[0] * block(e), null, 'armor_pct']],
    'Aspect of Heavenly Strength': (n) => [[n[0], 'twohand', DR]],
    'Aspect of Redirected Force': (n) => [[(e) => 2 * n[0] * block(e), 'crit', CRIT]],
    // --- unique ---
    "The Butcher's Cleaver": () => [[1, 'injured', CC]],
    "Light's Rebuke": (n) => [[n[0], 'skill:Divine Lance&extra&notpart:Echo']],
    Sunbrand: (n) => [[n[0], sk("Heaven's Fury")]],
    'Gate of the Red Dawn': (n) => [[n[0], 'school:Juggernaut&school:Core']],
    'Ward of the White Dove': (n) => [[2 * n[0], sk('Blessed Shield')]],
    'Herald of Zakarum': (n) => [[n[0], null, 'main_stat_pct'], [n[0], null, 'armor_pct']],
    "Griswold's Opus": (n) => [[n[1], 'crit', CRIT]],
    'Sanctis of Kethamar': (n) => [[n[1], 'part:Wing Strikes']],
    'Judgment of Auriel': (n) => [[(e) => 2 * n[0] * ranks(e, AOJ), 'arbiter'], [(e) => 2 * n[0] * ranks(e, AOJ), 'arbiter', DR]],
    'Mantle of the Grey': (n) => [[(e) => n[1] * Math.min(resolve(e), 16), 'school:Juggernaut&resolve:8&' + JUGG]],
    Wyrdskin: (n) => [[n[0], 'vuln&weak']],
    Dawnfire: (n) => [[Math.pow(1 + n[1], 10) - 1, 'other']],
    Arcadia: (n) => [[n[1], 'onbar:Rally', DR]],
    'Wendigo Brand': (n) => [[n[0] * 50, 'other']],
    'Stone of Jordan': (n) => [[n[0], 'type:Physical']], // Holy không có kháng tương ứng
    'Argent Veil': (n) => [[n[0], 'school:Core&arbiter']],
    'Seal of the Second Trumpet': (n) => [[n[0], 'part:Judgement'], [n[1], 'part:Judgement&' + JUDIC, null, 'nổ 2 lần, trung bình']],
    'Wreath of Auric Laurel': (n) => [[n[1], 'onbar:Purify,Holy Bolt']],
    "Tyrael's Might": (n) => [[n[0], null, DR]],
    // --- node Legendary ---
    'node:Castle': (n) => [[(e) => Math.min(1.5, n[0] * armorDR(e))]],
    'node:Shield Bearer': (n) => [[(e) => n[0] * block(e)]],
    'node:Fervent': (n) => [[(e) => n[0] * fervor(e), 'crit&fervor', CRIT], [(e) => n[1] * fervor(e), 'fervor', CC]],
    'node:Preacher': (n) => [[n[0], 'school:Zealot', AS], [(e) => n[1] * speed(e)]],
    'node:Divinity': (n) => [[n[0], 'arbiter&vuln']],
    'node:Sentencing': (n) => [[n[0], 'judge']],
    'node:Beacon': (n) => [[n[0], 'cast:Aura']],
    // --- glyph: phần chính · "+" = Additional Bonus ---
    'glyph:Imbiber': (n) => [[n[0], 'healthy']],
    'glyph:Imbiber+': (n) => [[n[2]]],
    'glyph:Outmatch': (n) => [[n[0], 'healthy']],
    'glyph:Turf+': (n) => [[n[0], 'close', DR]],
    'glyph:Control+': (n) => [[n[1], 'cc']],
    'glyph:Revenge+': (n) => [[n[1]]],
    'glyph:Undaunted+': (n) => [[n[0], null, DR]],
    'glyph:Spirit+': (n) => [[n[1]]],
    'glyph:Sentinel+': (n) => [[(e) => n[0] * resolve(e), 'resolve']],
    'glyph:Law+': (n) => [[n[0], 'judge']],
    'glyph:Retribution+': () => [], // chỉ Retribution (Thorns)
    'glyph:Arbiter +': (n) => [[n[1], 'arbiter']],
    'glyph:Feverous+': (n) => [[(e) => n[0] * fervor(e), 'fervor']],
    'glyph:Apostle+': (n) => [[n[0], 'school:Disciple&vuln']],
    // --- bonus set (đủ N món) ---
    "set:Cathan's Righteous Will:3": (n) => [[(e) => n[0] * state(e).minResolve, null, DR]],
    "set:Cathan's Righteous Will:5": (n) => [[n[0], 'elite']],
    "set:Cathan's Dauntless Faith:2": (n) => [[n[0] * 25, 'crit&cast:Zealot', CRIT], [n[1] * 25, 'cast:Zealot', CS]],
    "set:Cathan's Dauntless Faith:3": (n) => [[n[0], 'cast:Zealot', DR]],
    "set:Heaven's Radiant Fire:2": (n) => [[n[0] * 5, 'judge']],
    "set:Heaven's Radiant Fire:3": (n) => [[n[0], 'judge', DR]],
    "set:Heaven's Radiant Fire:5": (n) => [[n[0] * 20 - 0.625, 'judge', null, null, true]], // 12.5%[x] × 5 → 25%[x] × 20: cộng phần chênh vào bonus 2 món
    "set:Light's Epiphany:3": (n) => [[n[0], 'arbiter', LIFE]],
    "set:Light's Epiphany:5": (n) => [[n[0], 'school:Disciple&onbar:Arbiter of Justice']],
    "set:Cathan's Iron Conviction:3": (n) => [[n[0], null, DR], [1, 'school:Aura', COST]],
    "set:Cathan's Iron Conviction:5": (n) => [[n[0]], [(e) => n[1] * (ranks(e, DEFIANCE) + ranks(e, FANATIC) + ranks(e, HOLYLIGHT)), null, null, 'Conviction Aura']],
    // --- nhánh skill: "<skill>:<nhánh>" ---
    [ADVANCE + ':UpgradeA']: (n) => [[(e) => n[0] * fervor(e), sk('Advance')]],
    [ADVANCE + ':Upgrade2']: (n) => [[n[0], 'onbar:Advance', CC]],
    [HAMMER + ':Upgrade1']: (n) => [[n[0] * 5, sk('Blessed Hammer'), COST]],
    [HAMMER + ':Upgrade2']: (n) => [[n[0] * 5, sk('Blessed Hammer')]],
    [BSHIELD + ':UpgradeA']: (n) => [[n[0] * 5, sk('Blessed Shield') + '&judge'], [n[1], 'part:Judgement&onbar:Blessed Shield', null, 'Judgement']],
    [BSHIELD + ':UpgradeB']: (n) => [[n[1] * 5, sk('Blessed Shield')]],
    [BSHIELD + ':Upgrade1']: (n) => [[(e) => n[0] * block(e), sk('Blessed Shield')]],
    [BSHIELD + ':Upgrade3']: (n) => [[n[0], 'onbar:Blessed Shield', 'armor_pct']],
    [CONSEC + ':UpgradeA']: (n) => [[n[1], 'onbar:Consecration'], [n[2], 'onbar:Consecration', COST]],
    [DEFIANCE + ':UpgradeA']: (n) => [[(e) => n[0] * potency(e, DEFIANCE), 'onbar:Defiance Aura&resolve']],
    [DEFIANCE + ':UpgradeC']: (n) => [[(e) => n[0] * potency(e, DEFIANCE), 'onbar:Defiance Aura&part:Thorns']],
    [DEFIANCE + ':Upgrade1']: (n) => [[n[0], 'onbar:Defiance Aura', LIFE]],
    [AOJ + ':UpgradeA']: (n) => [[n[0], 'part:Wing Strikes']],
    [FORTRESS + ':Upgrade1']: () => [[1, 'other', COST]],
    [FORTRESS + ':Upgrade3']: (n) => [[(e) => n[0] * resolve(e), 'onbar:Fortress&school:Juggernaut&resolve']],
    [FURY + ':Upgrade2']: (n) => [[n[0], "onbar:Heaven's Fury&school:Judicator"]],
    [HOLYLIGHT + ':Upgrade4']: (n) => [[n[0], sk('Holy Light Aura') + '&judge']],
    [LANCE + ':UpgradeA']: (n) => [[n[2], 'other', AS]],
    [LANCE + ':UpgradeB']: (n) => [[n[1], 'crit&' + sk('Divine Lance'), CRIT]],
    [LANCE + ':Upgrade2']: (n) => [[n[1], sk('Divine Lance')]],
    [LANCE + ':Upgrade3']: (n) => [[(e) => n[0] * (e.ctx.vuln ? 2 : 1), sk('Divine Lance')]],
    [FANATIC + ':UpgradeA']: (n) => [[(e) => n[0] * potency(e, FANATIC), 'crit&onbar:Fanaticism Aura', CRIT]],
    [ZEAL + ':UpgradeB']: (n) => [[n[1], sk('Zeal')], [n[2], sk('Zeal'), CC]],
    [ZEAL + ':UpgradeC']: (n) => [[n[0], sk('Zeal') + '&weak']],
    [ZEAL + ':Upgrade2']: (n) => [[(e) => n[0] * (state(e).weak ? 2 : 1), sk('Zeal'), CC]],
    [CLASH + ':UpgradeA']: (n) => [[(e) => n[1] * (e.mod(CLASH, 'Upgrade4') ? 1.25 : 1), 'onbar:Clash&part:Thorns']],
    [CLASH + ':UpgradeB']: (n) => [[(e) => n[2] * (e.mod(CLASH, 'Upgrade4') ? 1.25 : 1), 'onbar:Clash', CC]],
    [CLASH + ':UpgradeC']: (n) => [[(e) => n[0] * Math.min(16, resolve(e)), sk('Clash') + '&resolve']],
    [RALLY + ':Upgrade1']: (n) => [[n[0], 'onbar:Rally', CC]],
    [BASH + ':Upgrade4']: (n) => [[n[0], sk('Shield Bash') + '&notpart:Knockback']],
    [CHARGE + ':UpgradeB']: (n) => [[n[1], sk('Shield Charge') + '&judge']],
    [CHARGE + ':Upgrade2']: (n) => [[n[1], sk('Shield Charge')]],
    [SPEAR + ':Upgrade2']: (n) => [[n[0], sk('Spear of the Heavens') + '&judge']],
    [BOLT + ':Upgrade4']: (n) => [[n[1], sk('Holy Bolt'), CS]],
    [ZENITH + ':UpgradeA']: (n) => [[n[0], 'crit&onbar:Zenith', CRIT]],
    [ZENITH + ':Upgrade3']: (n) => [[n[0], 'onbar:Zenith', CC]],
  });

  // P7. Các đòn của skill
  const dealing = (t) => N(t, /dealing ([\d.]+)% damage/), deals = (t) => N(t, /deals ([\d.]+)% damage/);
  const none = () => ({ hit: 0 });
  const PARTS = {
    [ADVANCE]: (d, t) => ({ hit: dealing(t('UpgradeB')) || dealing(t('UpgradeC')) || N(d, DMG) }),
    [HAMMER]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: 0, more: [one('Búa rơi', N(c, /mortars (\d+) hammers/), dealing(c))] };
      return { hit: a ? deals(a) : b ? dealing(b) : N(d, DMG), more: [a && direct('Mảnh nổ', dealing(a), { count: N(a, /into (\d+) small explosions/) })] };
    },
    // Shield of Retribution: xung % Thorns trên đường bay. 6 xung trong 3 giây (datamine: 0.5 giây × 6)
    [BSHIELD]: (d, t, e) => { const th = t('UpgradeC') && K.cond('shield', e) ? thorns(e) : { total: 0, from: [] }; return { hit: dealing(t('UpgradeB')) || N(t('UpgradeC'), /bursting for ([\d.]+)%/) || dealing(d),
      more: [direct('Thorns', N(t('UpgradeC'), /pulsing ([\d.]+)% of your Thorns/), { part: 'Thorns', count: 6, flat: th.total, flatFrom: th.from })].filter((x) => x.flat) }; },
    [BRANDISH]: (d, t) => ({ hit: dealing(t('UpgradeA')) || deals(t('UpgradeB')) || N(d, DMG), more: [direct('Đòn quay lại', dealing(t('UpgradeC')))] }),
    [CONDEMN]: (d, t) => ({ hit: dealing(t('UpgradeB')) || dealing(d) }),
    [CONSEC]: (d, t) => {
      const c = t('UpgradeC'), sec = (c ? N(c, /lasts ([\d.]+) seconds/) : N(d, /for ([\d.]+) seconds/)) * (1 + N(t('Upgrade2'), /by ([\d.]+)%/) / 100);
      const grow = 1 + N(c, /Healing by ([\d.]+)% each second/) / 100 * (sec - 1) / 2; // tăng dần mỗi giây → trung bình
      return { hit: N(d, DMG) * sec * grow, more: [direct('Nổ khi hết hạn', dealing(c))] };
    },
    [AOJ]: (d, t) => ({ hit: dealing(d), more: [t('UpgradeC') && direct('Blessed Spear', BLESSED_SPEAR, { part: 'Blessed Spear', type: 'Holy', count: N(t('UpgradeC'), /with (\d+) additional/) })] }),
    [FURY]: (d, t, e) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC'), ray = e.wears('Sunbrand') ? 3 : 0;
      if (c) return { hit: N(c, /erupting for ([\d.]+)% damage/), more: [direct('Tụ ánh sáng, mỗi giây', dealing(c))] };
      const txt = a || b, n = txt ? N(txt, /into (\d+)/) : 1;
      return { hit: 0, more: [one(`Tia sáng${ray ? ` + ${ray} tia Sunbrand` : ''}`, n, txt ? dealing(txt) : N(d, /([\d.]+)% damage per hit/), { count: 1 + ray }), direct('Quanh người, mỗi giây', dealing(d))] };
    },
    [HOLYLIGHT]: (d, t, e) => {
      const pot = potency(e, HOLYLIGHT), pulse = dealing(d), df = e.unique('Dawnfire'), k = pulse / (N(P.plain(e.data.skills[HOLYLIGHT].desc), /dealing ([\d.]+)% damage/) || 1);
      return { hit: 0, more: [one('Active', N(d, /Unleash (\d+)/), N(d, /dealing ([\d.]+)% Holy damage/) * pot),
        df ? direct('Dawnfire, mỗi giây', N(plain(df.desc), /deals ([\d.]+)% Fire/) * (k + pot - 1), { part: 'Dawnfire', type: 'Fire' }) : direct('Passive, mỗi nhịp', pulse * pot, { part: 'Passive' })] };
    },
    [LANCE]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: dealing(c), more: [direct('Nổ', N(c, /additional ([\d.]+)% damage/))] };
      const hit = N(d, DMG);
      return { hit, more: [direct('Các nhát sau', hit, { count: N(d, /stabbing (\d+) times/) - 1 }), a && direct('Flurry', deals(a), { count: N(a, /stabbing (\d+) additional/) }), b && direct('Giáo thêm', dealing(b), { count: N(b, /with (\d+) additional/) })] };
    },
    [STAR]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: deals(c), more: [direct('Khe nứt nổ', N(c, /erupting for ([\d.]+)%/))] };
      return { hit: dealing(d), more: [a ? direct('Tiếp đất', deals(a), { count: 1 + N(a, /erupts (\d+) additional/) }) : direct('Tiếp đất', b ? dealing(b) : N(d, /and ([\d.]+)% damage on landing/))] };
    },
    [ZEAL]: (d, t) => {
      const n = N(d, /by (\d+) additional strikes/) + N(t('UpgradeA'), /striking (\d+) additional/) + N(t('UpgradeC'), /gains (\d+) additional/) + N(t('Upgrade1'), /gains (\d+) additional/);
      return { hit: dealing(d), more: [direct('Đòn thêm', N(d, /strikes dealing ([\d.]+)%/), { count: n })] };
    },
    [CLASH]: (d, t) => ({ hit: N(t('UpgradeB'), /for ([\d.]+)% damage/) || dealing(d) }),
    [PURIFY]: (d, t) => ({ hit: deals(t('UpgradeC')) }),
    [BASH]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB');
      return { hit: b ? dealing(b) : a ? deals(a) : dealing(d), more: [b && direct('Hất quái phía sau', N(b, /behind for ([\d.]+)%/), { part: 'Knockback' })] };
    },
    [CHARGE]: (d, t) => ({ hit: deals(t('UpgradeA')) || dealing(t('UpgradeB')) || dealing(t('UpgradeC')) || dealing(d) }),
    [AEGIS]: none,
    [SPEAR]: (d, t) => {
      const a = t('UpgradeA'), c = t('UpgradeC');
      if (c) return { hit: deals(c), more: [direct('Tia bắn ra', N(c, /dealing ([\d.]+)% additional damage/))] };
      const n = N(t('UpgradeB'), /drops (\d+) spears/) || N(d, /down (\d+)/);
      return { hit: 0, more: [one('Giáo rơi', n, dealing(d)), one('Giáo nổ', n, N(d, /burst, dealing ([\d.]+)%/), { main: false }),
        a && one(`Giáo ban đầu, ${N(a, /for ([\d.]+) seconds/)} giây`, N(a, /gains (\d+) initial/), N(a, /deal ([\d.]+)% damage per second/), { count: N(a, /for ([\d.]+) seconds/), main: false })] };
    },
    [BOLT]: (d, t) => ({ hit: deals(t('UpgradeA')) || deals(t('UpgradeB')) || dealing(t('UpgradeC')) || dealing(d) }),
    [ZENITH]: (d, t) => {
      const b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: dealing(c), more: [direct('Khe nứt nổ', N(c, /detonates for ([\d.]+)%/))] };
      return { hit: b ? dealing(b) : N(d, /battlefield for ([\d.]+)% damage/), more: [direct('Tung lần 2', N(d, /through the battlefield for ([\d.]+)%/))] };
    },
  };

  const HOLY = [HAMMER, BSHIELD, BRANDISH, CONDEMN, CONSEC, AOJ, FURY, HOLYLIGHT, LANCE, STAR, PURIFY, AEGIS, SPEAR, BOLT];
  // nhánh đổi hệ: theo tag Damage_Override_* của datamine (mô tả không ghi)
  const TYPES = { ...Object.fromEntries(HOLY.map((x) => [x, 'Holy'])), [CHARGE]: { base: 'Physical', UpgradeB: 'Holy' }, [ADVANCE]: { base: 'Physical', UpgradeC: 'Holy' },
    [BSHIELD]: { base: 'Holy', UpgradeC: 'Physical' }, [LANCE]: { base: 'Holy', UpgradeB: 'Physical' }, [STAR]: { base: 'Holy', UpgradeB: 'Physical' } };

  const SCHOOL = 'Basic|Core|Ultimate|Zealot|Juggernaut|Judicator|Disciple|Justice|Valor|Aura|Mobility';
  const LINES = [
    [new RegExp(` (${SCHOOL})(?: Skill)? Damage$`), 'school:$1'], [/ Damage to Weakened Enemies\.?$/i, 'weak'], [/ Damage to Judged Enemies$/, 'judge'], [/ Damage while (?:Arbiter is Active|in Arbiter Form)$/, 'arbiter'],
    [/ Damage when Spending Resolve$/, 'school:Juggernaut&resolve:8&' + JUGG], [/ Damage while Healthy$/, 'healthy'], [/ Damage while Fortified$/, ''], [/ Judgement Damage$/, 'part:Judgement'], [/ Wing Strikes? Damage$/i, 'part:Wing Strikes'],
    [/ Summon Damage$/, null, null],
  ];
  const GLYPH = [[/your Judgement deals/, 'part:Judgement'], [/Arbiter Wing Attacks/, 'part:Wing Strikes'], [/Juggernaut skills/i, 'school:Juggernaut'], [/Judicator skills/i, 'school:Judicator'],
    [/Zealot skills/i, 'school:Zealot'], [/Disciple skills/i, 'school:Disciple'], [/while Healthy/, 'healthy'], [/while Fortified/, '']];

  const has = (src, max) => (e, [n]) => { const s = state(e); return s[src] && s[max] >= (+n || 1); };
  const COND = {
    fervor: has('hasFervor', 'fervor'), resolve: has('hasResolve', 'resolve'), arbiter: (e) => state(e).arbiter, judge: (e) => state(e).judge, weak: (e) => state(e).weak, paylife: (e) => state(e).payLife,
    own: (e) => !SUB.includes(e.ctx.part), // Judgement, Wing Strikes, Blessed Spear là power riêng, không nhận bonus của skill
    school: (e, arg) => {
      if (!e.sk) return false;
      const p = e.ctx.part, tags = p === 'Judgement' ? (oath(e, 'Judgement') ? ['Judicator'] : []) : p === 'Wing Strikes' ? (oath(e, 'Angel') ? ['Disciple'] : []) : p === 'Blessed Spear' ? [] : tagsOf(e, e.sk.id);
      return arg.some((t) => tags.includes(t));
    },
    cast: (e, arg) => e.bar.some((id) => tagsOf(e, id).some((t) => arg.includes(t))),
  };
  const COND_LABEL = { fervor: 'có Fervor', resolve: (a) => (a ? `có ${a} Resolve` : 'có Resolve'), arbiter: 'dạng Arbiter', judge: 'quái dính Judgement', weak: 'quái bị Weakened', paylife: 'skill tốn Life', own: 'đòn của skill', school: (a) => a + ' Skills', cast: (a) => 'bar có ' + a + ' Skill' };

  const all = ['UpgradeA', 'UpgradeB', 'UpgradeC', 'Upgrade1', 'Upgrade2', 'Upgrade3', 'Upgrade4'], conviction3 = (e) => !!e.setCount("Cathan's Iron Conviction", 3);
  const FREE = [['Red Sermon', ZEAL, ['UpgradeB']], ['Judgment of Auriel', AOJ, all.slice(0, 3), (e) => owns(e, 'Judgment of Auriel')], ...[DEFIANCE, FANATIC, HOLYLIGHT].map((id) => ["Cathan's Iron Conviction", id, all, conviction3])];

  const K = P.CLASS.paladin = P.kit.define({
    name: 'Paladin',
    mainStat: 'str',
    mainStatRate: 0.001625,
    baseStats: { str: 110, dex: 80, int: 80, wil: 90 },
    resource: { name: 'Faith', base: 100, regen: 1.5 },
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      'Paladin_Consecration:Upgrade4': (x, B) => [[x(/by \+?([\d.]+)%/) / 100, 'onbar:Consecration', B.GEN]],
      'Paladin_Offensive_Aura:Upgrade3': (x, B) => [[x(/by \+?([\d.]+)%/) / 100, 'onbar:Fanaticism Aura', B.GEN]],
    },
    tags: ['Zealot', 'Juggernaut', 'Judicator', 'Disciple', 'Justice', 'Valor', 'Aura', 'Mobility', 'Channeled'],
    COSTS: { [SPEAR]: { UpgradeC: 35 } },
    FX, PARTS, TYPES, LINES, GLYPH, FREE, COND, COND_LABEL, ownResolve: true,
    // thiếu Shield thì không tung được
    state(e) { if (NEED_SHIELD.includes(e.id) && !K.cond('shield', e)) e.weapons = []; },
    dropTags: DROP,
    extraTags(e, s) {
      const out = [];
      if (s.id === STAR && e.mod(STAR, 'UpgradeB')) out.push('Zealot');
      if (s.category === 'Ultimate' && e.setCount("Light's Epiphany", 5)) out.push('Disciple');
      return out;
    },
    cooldownOf: (id, keys) => ((id === CHARGE && keys.includes('UpgradeA')) || ([SPEAR, RALLY].includes(id) && keys.includes('UpgradeC')) ? 0 : null), // tốn Faith / Life thay Cooldown
    sources(e) {
      const out = [], buff = (id, bucket, text, value, cond, o) => { if (e.onBar(id)) out.push({ key: `buff:${id}:${bucket}`, src: 'Buff', label: e.data.skills[id].name, text, bucket, value, cond: cond || null, ...o }); };
      const fa = e.text(FANATIC), df = e.text(DEFIANCE), ae = e.text(AEGIS), n = 4 + (e.mod(FANATIC, 'Upgrade2') ? 1 : 0), pf = potency(e, FANATIC);
      const stack = { label: `Fanaticism Aura (${n} stacks)` };
      buff(FANATIC, AS, fa, N(fa, /([\d.]+)% Attack Speed/) / 100 * n * pf, null, stack);
      buff(FANATIC, CC, fa, N(fa, /([\d.]+)% Critical Strike Chance/) / 100 * n * pf, null, stack);
      buff(DEFIANCE, 'armor_pct', df, N(df, /granting ([\d.]+)% Armor/) / 100 * potency(e, DEFIANCE));
      buff(AEGIS, 'armor_pct', ae, N(ae, /and ([\d.]+)% Armor/) / 100);
      buff(HOLYLIGHT, 'misc_mult_list', 'Attack Speed làm tăng sát thương Passive của Holy Light Aura', 0, 'part:Passive', { dyn: speed });
      if (oath(e, 'Zealot')) out.push({ key: 'echo', src: 'Buff', label: 'Zealot Oath · tỉ lệ Crit', text: 'Echo chỉ có khi đòn Crit: lấy trung bình theo Critical Strike Chance', bucket: 'misc_mult_list', value: 0, cond: 'part:Echo', dyn: (x) => x.crit - 1 });
      const s = state(e);
      out.push({ key: 'resolve', src: 'Buff', label: `Resolve (${s.resolve} stack${s.hasResolve ? '' : ' · build chưa có nguồn'})`, text: 'Có Resolve: +25% Armor', bucket: 'armor_pct', value: s.only3 ? 0.5 : 0.25, cond: 'resolve' });
      return out;
    },
  });

  // đòn thêm ngoài mô tả skill: nổ Judgement, Wing Strikes, echo của Zealot Oath
  const baseParts = K.parts, baseFx = K.fx;
  K.parts = function parts(e) {
    const r = baseParts(e);
    if (!r) return null;
    const id = e.id, tags = tagsOf(e, id), s = state(e), is = (t) => tags.includes(t), judic = oath(e, 'Judgement');
    const own = r.hit + r.more.filter((x) => x.burst && !SUB.includes(x.part)).reduce((a, x) => a + x.pct, 0);
    if (oath(e, 'Zealot') && is('Zealot') && own) {
      const echo = N(plain(e.mechs.find((m) => m.id === OATH + 'Zealot').desc), /additional ([\d.]+)% of the damage/) / 100;
      r.more.push(direct(`Zealot Oath · echo (${s.fervor} Fervor)`, own * echo * s.fervor, { part: 'Echo' }));
    }
    const applies = s.judges(id) || (judic && is('Basic'));
    const detonates = s.judge && ((judic && is('Core') && is('Judicator')) || (id === BSHIELD && !!e.mod(id, 'UpgradeA')) || (id === CHARGE && !!e.mod(id, 'UpgradeB')) || (is('Judicator') && own > 0 && e.wears("Aspect of Watkins' Law")));
    if (applies || detonates) r.more.push(direct('Judgement nổ', JUDGEMENT, { part: 'Judgement', type: 'Holy' }));
    if (id === AOJ || (oath(e, 'Angel') && is('Disciple') && hasCooldown(e, id))) r.more.push(direct('Wing Strikes', WING, { part: 'Wing Strikes', type: 'Holy' }));
    return r;
  };
  // tag skill → tag sau nhánh (school); "skill:" chỉ áp cho đòn của chính skill
  K.fx = function fx(name, html, bucket) {
    const own = baseFx(name, html, bucket), r = own || P.calc.classifyPower(html, bucket, 1);
    if (!own && !r.some((c) => /\b(skill|tags?):/.test(c.cond || ''))) return null;
    return r.map((c) => (c.cond ? { ...c, cond: c.cond.replace(/\btags?:/g, 'school:').replace(/(^|&)(skill:[^&]+)/g, '$1$2&own') } : c));
  };
})(window.P);
