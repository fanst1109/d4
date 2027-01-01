/* classes/sorcerer.js — mọi thứ RIÊNG của Sorcerer. Công thức: data/formula/FORMULA-sorcerer.md (đối chiếu hàm tính của maxroll).
 * Khung chung ở js/classes/kit.js, phần tính chung ở js/calc.js. `e` = P.calc.classEnv().
 */
(function (P) {
  'use strict';
  const { N, DMG, direct, dot, AS, CS, CRIT, CC, DR, LIFE, COST } = P.kit;
  const S = 'Sorcerer_';
  const HYDRA = S + 'Hydra', BLADES = S + 'IceBlades', SPEAR = S + 'LightningSpear', FAMILIAR = 'X1_' + S + 'Familiar', SHARDS = S + 'IceShards';
  const BLIZZARD = S + 'Blizzard', FIREWALL = S + 'Firewall', BALL = S + 'BallLightning', METEOR = S + 'Meteor', INCINERATE = S + 'Incinerate', UNSTABLE = S + 'UnstableCurrents';
  const AZURITE = 'Galvanic Azurite';
  const DEFENSIVE = [S + 'FlameShield', S + 'FrostNova', S + 'IceArmor', S + 'Teleport'];
  const MAIN_SIDES = ['Upgrade1', 'Upgrade2', 'Upgrade3', 'Upgrade4'];

  // Hệ damage: nhánh "becomes a … Skill" đổi hẳn sang nguyên tố khác
  const TYPES = {
    [S + 'ArcLash']: { base: 'Lightning', UpgradeC: 'Cold' }, [S + 'ChainLightning']: { base: 'Lightning', UpgradeC: 'Cold' }, [S + 'ChargedBolt']: { base: 'Lightning', UpgradeC: 'Fire' },
    [S + 'Spark']: { base: 'Lightning', UpgradeC: 'Fire' }, [S + 'Teleport']: { base: 'Lightning', UpgradeC: 'Fire' }, [BALL]: { base: 'Lightning', UpgradeC: 'Fire' }, [SPEAR]: { base: 'Lightning', UpgradeC: 'Fire' },
    [UNSTABLE]: 'Lightning', [BLIZZARD]: { base: 'Cold', UpgradeC: 'Lightning' }, [S + 'DeepFreeze']: 'Cold', [S + 'FrostNova']: 'Cold', [S + 'IceArmor']: 'Cold',
    [S + 'FrostBolt']: { base: 'Cold', UpgradeC: 'Lightning' }, [S + 'FrozenOrb']: { base: 'Cold', UpgradeC: 'Fire' }, [BLADES]: { base: 'Cold', UpgradeC: 'Fire' }, [SHARDS]: { base: 'Cold', UpgradeC: 'Lightning' },
    [S + 'FireBolt']: { base: 'Fire', UpgradeC: 'Cold' }, [S + 'Fireball']: { base: 'Fire', UpgradeC: 'Cold' }, [FIREWALL]: { base: 'Fire', UpgradeC: 'Lightning' }, [S + 'FlameShield']: { base: 'Fire', UpgradeC: 'Lightning' },
    [HYDRA]: { base: 'Fire', UpgradeC: 'Cold' }, [INCINERATE]: { base: 'Fire', UpgradeC: 'Lightning' }, [S + 'Inferno']: 'Fire', [METEOR]: { base: 'Fire', UpgradeC: 'Cold' },
    [FAMILIAR]: { base: 'Fire', UpgradeB: 'Lightning', UpgradeC: 'Cold' },
  };
  const ELEMENT = { Fire: 'Pyromancy', Lightning: 'Shock', Cold: 'Frost' };
  const typeOf = (e, id) => { const t = TYPES[id], m = e.mods(id); return !t || typeof t === 'string' ? t : t[Object.keys(t).find((k) => k !== 'base' && m.has(k)) || 'base']; };
  // nguyên tố của skill sau nhánh đã học (Prismatic Familiar: cả 3)
  const elements = (e, id) => (id === FAMILIAR && e.mod(id, 'UpgradeD') ? Object.values(ELEMENT) : [ELEMENT[typeOf(e, id)]]);
  const barElements = (e) => new Set(e.bar.flatMap((id) => elements(e, id)));
  // hệ của từng Enchantment đang trang bị (1 Enchantment có thể rỗng)
  const enchTypes = (e) => e.mechs.filter((m) => m.skill).map((m) => typeOf(e, m.skill));
  // hệ của đòn đang tính
  const dtypeNow = (e) => (e.ctx.dtype && e.ctx.dtype !== 'auto' ? e.ctx.dtype : e.sk ? typeOf(e, e.sk.id) : null);
  const overpower = (e) => +e.ctx.overpower || 0;
  const sumRaw = (e, re) => e.raw.reduce((a, r) => { const m = String(r.text).replace(/,/g, '').match(re); return a + (m ? +m[1] : 0); }, 0);

  const maxMana = (e) => e.maxResource;
  // Critical Strike Damage Bonus của nhân vật (chỉ tính dòng chỉ số)
  const critBonus = (e) => 1.5 * (1 + sumRaw(e, /^\+?([\d.]+)% Critical Strike Damage$/) / 100) * (1 + sumRaw(e, /^x([\d.]+)% Critical Strike Damage Multiplier$|^\+?([\d.]+)%\[x\] Critical Strike Damage$/) / 100) - 1;
  const heads = (e) => N(e.text(HYDRA), /Summon a (\d+)-headed/) + (e.mod(HYDRA, 'Mod3') && e.ctx.healthy ? 1 : 0) + (e.mod(HYDRA, 'Upgrade2') ? Math.floor(overpower(e) / 2) : 0);
  const shards = (e) => N(e.text(SHARDS), /Launch (\d+) icy/) + (e.mod(SHARDS, 'Upgrade3') ? 1 : 0);
  // số Conjuration tối đa cùng lúc
  const conjurations = (e) => {
    const n = { [HYDRA]: e.mod(HYDRA, 'UpgradeB') ? 10 : 1, [BLADES]: 3, [SPEAR]: e.mod(SPEAR, 'UpgradeB') ? 2 : 1, [FAMILIAR]: 6 };
    const extra = e.wears("Conjuration Master's Aspect") ? 1 : 0;
    return Math.min(16, e.bar.reduce((a, id) => a + (n[id] ? n[id] + extra : 0), 0));
  };
  const MAX_CHARGES = 12; // Crackling Energy
  const FORMS_ENERGY = /(?:forms?|generating) (?:an? |\d+ )?Crackling Energy/i;
  const hasEnergy = (e) => e.wears(AZURITE) || e.mech('Sorcerer_Enchantment_Spark') || e.bar.some((id) => e.modKeys(id).some((k) => FORMS_ENERGY.test(e.mod(id, k))));
  // số stack Ferocity tối đa (0 nếu build chưa có nguồn)
  const ferocity = (e) => {
    const GIVES = /(?:grants?|gain) (?:an? |\d+ )(?:stacks? of )?Ferocity|Minimum (?:and Maximum )?Ferocity/i;
    const from = e.powers.some((p) => GIVES.test(P.plain(p.desc))) || e.bar.some((id) => e.modKeys(id).some((k) => GIVES.test(e.mod(id, k))));
    if (!from) return 0;
    const fa = e.aspect('Ferocious Aspect');
    return 4 + (fa ? N(P.plain(fa.desc), /increased by ([\d.]+)/) : 0) + (e.onBar(UNSTABLE) ? N(e.mod(UNSTABLE, 'Upgrade1'), /Ferocity by ([\d.]+)/) : 0);
  };
  // thời gian Mastery còn tác dụng (giây)
  const fireTime = (e) => (e.mod(FIREWALL, 'UpgradeA') ? N(e.mod(FIREWALL, 'UpgradeA'), /increased to ([\d.]+)/) : N(e.text(FIREWALL), /over ([\d.]+) seconds/)) * (1 - N(e.mod(FIREWALL, 'Upgrade2'), /reduced by \+?([\d.]+)%/) / 100);
  const blizTime = (e) => (e.mod(BLIZZARD, 'UpgradeC') ? N(e.mod(BLIZZARD, 'UpgradeC'), /over ([\d.]+) second/) : e.mod(BLIZZARD, 'UpgradeA') ? N(e.mod(BLIZZARD, 'UpgradeA'), /increased to ([\d.]+)/) : N(e.text(BLIZZARD), /over ([\d.]+) second/))
    * (1 + N(e.mod(BLIZZARD, 'Upgrade3'), /increased by ([\d.]+)%/) / 100);
  const activeTime = (e) => ({ [BLIZZARD]: blizTime, [FIREWALL]: fireTime, [METEOR]: (x) => N(x.text(METEOR), /over ([\d.]+) seconds/), [BALL]: (x) => (x.mod(BALL, 'UpgradeC') ? 3 : 5) }[e.id] || (() => 0))(e);
  const cooldown = (e) => { const c = e.id && P.calc.cooldown(e.data.skills[e.id], 1, { raw: e.raw }, e.v); return c ? c.value : 0; };
  // "1-9 additional times" / "1 to 6.2 additional times": trung bình
  const average = (txt) => { const m = P.plain(txt).match(/([\d.]+)\s*(?:-|to)\s*([\d.]+) additional times/); return m ? (+m[1] + +m[2]) / 2 : 0; };
  const chainAgain = (name) => (n) => [[(e) => { const u = e.unique(name); return u ? n[0] * average(u.desc) : 0; }, 'skill:Chain Lightning', null, 'tung thêm, trung bình']];

  // S5. Hiệu ứng từng aspect / unique / node / glyph / bonus set / nhánh skill: n = mọi "N%" trong mô tả, theo thứ tự (đã chia 100).
  // [giá trị | (e) => giá trị, điều kiện, rổ (trống = rổ [x] của nguồn), tên phần]. [] = không vào damage. Không có ở đây → calc.js tự đọc.
  const PYRO = 'elem:Pyromancy', SHOCK = 'elem:Shock', FROST = 'elem:Frost', CONJ = 'tags:Conjuration', ENERGY = 'part:Crackling Energy', SPIKE = 'part:Ice Spike', BURN = 'dot&type:Fire';
  const FX = {
    // --- aspect ---
    'Aspect of Abundant Energy': (n) => [[n[1], ENERGY]],
    "Joltkeeper's Aspect": (n) => [[n[1], ENERGY]],
    'Wildbolt Aspect': (n) => [[n[0]]],
    'Aspect of the Dark Dance': (n) => [[n[1], 'tags:Core']],
    'Aspect of Cold Judgement': (n) => [[n[0], FROST + '&distant']],
    'Aspect of Arrogance': (n) => [[n[0], SHOCK + '&close', null, 'Close'], [n[0], SHOCK + '&cc', null, 'Stunned']],
    'Scornful Aspect': (n) => [[n[0], PYRO + '&cc', null, 'Immobilize'], [n[0], PYRO + '&cc', null, 'Pull']],
    "Duelist's Aspect": (n) => [[n[0] * 10, 'onehand']],
    'Aspect of Frozen Memories': (n) => [[n[0] * 3, 'types:Cold&cc', null, 'Frozen']],
    'Aspect of Biting Cold': (n) => [[n[0], 'types:Cold']],
    'Aspect of Merciless Cold': (n) => [[n[0] * 10, 'types:Cold', null, '10 stacks']],
    'Sunderfrost Aspect': (n) => [[n[0], 'types:Cold&vuln']],
    "Cremator's Aspect": (n) => [[n[0], PYRO + '&op4']],
    'Aspect of the Untarnished Blaze': (n) => [[n[0], PYRO + '&healthy']],
    'Aspect of Combustion': (n) => [[n[0], 'crit&' + PYRO, CRIT, 'quái Burning']],
    'Aspect of Ancient Flame': (n) => [[(e) => n[0] * cooldown(e), PYRO, null, '× giây Cooldown']],
    'Aspect of Searing Impact': () => [], // Burning của Meteorite: ở PARTS
    'Aspect of Piercing Static': (n) => [[n[0] * MAX_CHARGES, 'crit&crackle', CRIT, '12 charges'], [n[1] * MAX_CHARGES, 'crackle', AS, '12 charges']],
    'Aspect of Overwhelming Currents': (n) => [[n[0], SHOCK, null, '1 stack']],
    'Aspect of Splintering Energy': (n) => [[n[0], SHOCK, null, 'lần trúng đầu']],
    "Storm Splitter's Aspect": (n) => [[n[0], SHOCK + '&nochannel'], [n[1], SHOCK + '&nochannel', null, 'tự tung thêm, trung bình']],
    "Conjuration Master's Aspect": (n) => [[n[0], CONJ]],
    "Battle Caster's Aspect": (n) => [[n[1] * 10, CONJ, null, '10 stacks']],
    'Aspect of Armageddon': (n) => [[n[0], 'ultel']],
    'Lingering Aspect': (n) => [[(e) => n[0] * activeTime(e), 'tags:Mastery', null, '× giây còn tác dụng']],
    'Aspect of the Frozen Wake': (n) => [[n[0] * 30, SPIKE, null, '30 stacks']],
    'Blasting Aspect': (n) => [[n[0], 'part:Ice Spike,Meteorite']],
    'Aspect of Piercing Cold': (n) => [[n[1], 'cc']],
    'Vanquishing Aspect': (n) => [[n[0], 'cc']],
    'Writhing Aspect': (n) => [[n[0] * 10, 'dot', null, '10 giây']],
    "Elementalist's Aspect": (n) => [[n[0], null, CC]],
    'Encased Aspect': (n) => [[n[0] * 5, 'barel:Frost', DR, '5 stacks']],
    'Great Storm Aspect': (n) => [[n[1], 'fero', DR]],
    'Aspect of Arcane Ward': (n) => [[n[0], 'bar:Mastery', DR]],
    'Snowveiled Aspect': (n) => [[n[0], null, DR]],
    "Mage-Lord's Aspect": (n) => [[n[0], 'barel:Shock&close', DR]],
    'Aspect of Concentration': (n) => [[n[0], 'bar:Conjuration', DR]],
    'Aspect of Tenuous Survival': (n) => [[n[0], 'nodef', DR]],
    'Aspect of Frenzied Onslaught': () => [], // Summon: Conjuration không phải Summon
    'Hellbent Commander Aspect': () => [],
    'Aspect of Accursed Touch': () => [],
    // --- unique ---
    "Henri's Perquisition": (n) => [[(e) => Math.floor(P.calc.coreTotals(e.raw, 'sorcerer').Dexterity * n[0]), null, 'main_stat']],
    'Strike of Stormhorn': (n) => [[n[0], 'skill:Ball Lightning'], [n[1], 'skill:Ball Lightning', null, 'nổ khi tan']],
    "Shanar's Resonance": (n) => [[n[0], 'skill:Deep Freeze&part:Vụ nổ cuối']],
    'Onyx Soul': (n) => [[n[0], 'skill:Frozen Orb']],
    Orsivane: (n) => [[(e) => n[0] * DEFENSIVE.filter((id) => !e.onBar(id)).length]],
    'Staff of Zerae': (n) => [[n[1], 'other']],
    'Blood-Mad Idol': (n) => [[0.25, null, null, 'Berserking'], [n[1], null, null, 'đang Burning']],
    "Esadora's Overflowing Cameo": (n) => [[n[0], ENERGY]],
    'Fractured Winterglass': (n) => [[(e) => n[1] * conjurations(e), 'bar:Conjuration', null, '× số Conjuration'], [(e) => n[3] * conjurations(e), 'bar:Conjuration', DR]],
    Emberfury: (n) => [[(e) => n[0] * overpower(e), PYRO, null, '× Overpower'], [(e) => n[1] * overpower(e), PYRO, 'resource_cost_inc']],
    'Penitent Greaves': (n) => [[n[0], 'cc']],
    "Esu's Heirloom": (n) => [[(e) => n[0] * Math.min(1, sumRaw(e, /^\+?([\d.]+)% Movement Speed$/) / 100), null, CC]],
    "Bucrani's Tread": (n) => [[(e) => n[0] * Math.min(1, sumRaw(e, /^\+?([\d.]+)% Movement Speed$/) / 100), null, CC]],
    'Melted Heart of Selig': (n) => [[-n[0], null, LIFE]],
    'Raiment of the Infinite': (n) => [[n[0], 'onbar:Teleport', DR]],
    "Bucrani's Will": (n) => [[n[0], 'onbar:Teleport', DR]],
    'Raiment of the Sea': (n) => [[n[0], 'skill:Blizzard&dot', null, 'kéo dài'], [n[1], 'onbar:Blizzard', DR]],
    'Fists of Fate': (n) => [[(n[0] + n[1]) / 2 - 1, null, null, 'trung bình']],
    'Gloves of the Illuminator': (n) => [[n[0] - 1, 'skill:Fireball']],
    Flameweaver: (n) => [[n[0], 'skill:Fire Bolt&onbar:Firewall']],
    "Bucrani's Grip": (n) => [[n[0], 'skill:Fire Bolt&onbar:Firewall']],
    Rimeblood: (n) => [[n[0], 'skill:Frost Bolt']],
    'Sidhe Bindings': (n) => [[n[0], 'skill:Familiar']],
    'Starfall Coronet': (n) => [[n[0], 'skill:Meteor'], [(e) => Math.floor(overpower(e) / 2), 'skill:Meteor&op', null, 'Meteor thêm']],
    'Iceheart Brais': (n) => [[n[0], 'bar:Conjuration']],
    'Axial Conduit': chainAgain('Axial Conduit'),
    "Bucrani's Resolve": chainAgain("Bucrani's Resolve"),
    "[ph_Hope's Respite]": chainAgain("[ph_Hope's Respite]"),
    'Wendigo Brand': (n) => [[n[0], 'other']],
    "Thundergod's Blessing": (n) => [[n[0] * n[1], 'types:Lightning&close', null, 'trung bình']],
    'Blue Rose': (n) => [[n[0], 'makes:Ice Spike']],
    "Tal Rasha's Iridescent Loop": (n) => [[(e) => n[0] * barElements(e).size, null, null, '× số nguyên tố trên bar']],
    [AZURITE]: (n) => [[n[0], 'types:Lightning&barel:Shock']],
    'Molten Band': (n) => [[n[0], 'crit&healthy&' + PYRO, CRIT], [n[1], 'injured&' + PYRO, CC], [n[2], 'other', AS]],
    "Drognan's Anguish": (n) => [[n[1], BURN]],
    'Vox Omnium': (n) => [[n[0], 'tags:Basic&bar:Core']],
    // --- node Legendary ---
    'node:Burning Instinct': (n) => [[n[0], BURN]],
    'node:Searing Heat': (n) => [[n[0], PYRO, CC], [(e) => Math.min(n[2], n[1] * critBonus(e)), 'hit', null, 'theo Critical Strike Damage']],
    'node:Icefall': (n) => [[n[0], FROST], [n[1], 'cc', null, 'Frozen']],
    'node:Static Surge': (n) => [[n[0], 'barel:Shock']],
    'node:Ceaseless Conduit': (n) => [[n[0], 'crackle'], [n[0] * 4, ENERGY + '&crackle', null, 'đủ charges']],
    'node:Elemental Summoner': (n) => [[n[0], CONJ, COST], [n[1], 'conjel']],
    'node:Enchantment Master': (n) => [[(e) => (new Set(enchTypes(e)).size > 1 ? n[1] : n[2]), 'enchel']],
    'node:Fundamental Release': (n) => [[(e) => Math.min(n[1], n[0] * barElements(e).size), 'dot&types:Fire,Lightning,Cold', null, '× số nguyên tố trên bar']],
    // --- glyph ---
    'glyph:Elementalist+': (n) => [[(e) => n[0] * barElements(e).size, null, null, '× số nguyên tố trên bar']],
    'glyph:Adept': (n) => [[n[0], 'tags:Mastery']],
    'glyph:Conjurer': (n) => [[n[0], CONJ]],
    'glyph:Conjurer+': (n) => [[n[0], CONJ, CC]],
    'glyph:Invocation': (n) => [[n[0], CONJ]],
    'glyph:Charged+': (n) => [[n[1], 'crackle']],
    'glyph:Torch+': (n) => [[n[1]]],
    'glyph:Pyromaniac+': (n) => [[n[1], 'types:Fire']],
    'glyph:Tactician+': (n) => [[n[0], 'bar:Defensive']],
    'glyph:Imbiber': (n) => [[n[0], 'healthy']],
    'glyph:Imbiber+': (n) => [[n[2]]],
    'glyph:Reinforced+': (n) => [[n[0], null, DR]],
    'glyph:Territorial+': (n) => [[n[0], 'close', DR]],
    'glyph:Winter+': (n) => [[n[1], 'types:Cold']],
    'glyph:Electrocute+': (n) => [[n[0], 'types:Lightning&cc', CC]],
    'glyph:Destruction+': (n) => [[n[1]]],
    'glyph:Control+': (n) => [[n[1], 'cc', null, 'Stunned / Frozen']],
    'glyph:Exploit+': (n) => [[n[1], 'vuln']],
    'glyph:Stalagmite+': (n) => [[n[0], SPIKE, CC]],
    // --- bonus set ---
    "set:Habacalva's Cauldron:2": (n) => [[n[0] * 15, PYRO, null, '15 Heat']],
    "set:Habacalva's Cauldron:3": (n) => [[n[0] * 15, 'healthy&barel:Pyromancy', DR, '15 Heat']],
    "set:Habacalva's Cauldron:5": (n) => [[n[0], PYRO, null, 'Overheat']],
    'set:Breath of the Frozen Sea:2': () => [], // Frostbite tính từ sát thương trực tiếp: fromHit
    'set:Breath of the Frozen Sea:3': (n) => [[n[0], null, LIFE]],
    'set:Breath of the Frozen Sea:5': (n) => [[n[0], FROST], [n[1], null, COST]],
    "set:Cain's Wild Lightning:2": (n) => [[(n[0] + n[1]) / 2, SHOCK, null, 'trung bình']],
    "set:Cain's Wild Lightning:5": (n) => [[0.01 + (n[0] - 0.01) * 2 / 3 - 0.63, SHOCK, null, null, true]], // thay phần trung bình của 2 món
    "set:Tal Rasha's Threefold Way:5": (n) => [[n[0] * 2, 'types:Fire,Lightning,Cold', null, '2 stacks']],
    "set:Tiraj's Uncanny Insight:2": (n) => [[n[0], CONJ]],
    "set:Tiraj's Uncanny Insight:3": (n) => [[n[1], 'bar:Conjuration', DR]],
    "set:Tiraj's Uncanny Insight:5": (n) => [[n[0], CONJ]],
    // --- nhánh skill ---
    [BALL + ':Upgrade1']: (n) => [[n[0], 'skill:Ball Lightning', null, 'quả thứ 2, trung bình']],
    [BLIZZARD + ':Upgrade4']: (n) => [[n[0] * 5, 'skill:Blizzard', null, '5 Blizzard']],
    [S + 'ChainLightning:UpgradeB']: (n) => [[n[1], 'skill:Chain Lightning']],
    [S + 'ChainLightning:Upgrade2']: (n) => [[n[0], 'skill:Chain Lightning&main']],
    [S + 'ChainLightning:Upgrade3']: (n) => [[n[1], 'skill:Chain Lightning']],
    [S + 'ChainLightning:Upgrade4']: (n) => [[n[0], 'skill:Chain Lightning', CC]],
    [S + 'ChargedBolt:Upgrade3']: (n) => [[n[1], 'skill:Charged Bolts', CS]],
    [S + 'Fireball:Upgrade1']: (n) => [[n[0], 'crit&skill:Fireball', CRIT]],
    [S + 'FrozenOrb:Mod5']: () => [], // data không có con số
    [S + 'FrozenOrb:Upgrade1']: (n) => [[n[0], 'skill:Frozen Orb&dot']],
    [S + 'FrozenOrb:Upgrade3']: (n) => [[n[0], 'skill:Frozen Orb&hit&notpart:Ice Spike']],
    [HYDRA + ':UpgradeB']: (n) => [[(e) => n[0] * (heads(e) - 1), 'skill:Hydra', null, '× số đầu thêm']],
    [S + 'IceArmor:UpgradeA']: (n) => [[(e) => n[0] * (e.wears('Gift of Frost') ? 1.325 : 1), 'onbar:Ice Armor', 'armor_pct']],
    [BLADES + ':Upgrade3']: (n) => [[n[0], 'skill:Ice Blades&cc', CS]],
    [SHARDS + ':UpgradeB']: (n) => [[(e) => n[0] * shards(e), 'skill:Ice Shards', null, '× số mảnh']],
    [SHARDS + ':Upgrade4']: (n) => [[(e) => (e.mod(SHARDS, 'UpgradeB') ? 0 : n[0] * (shards(e) - 1) / 2), 'skill:Ice Shards', null, 'trung bình các mảnh']],
    [INCINERATE + ':Upgrade2']: (n) => [[n[0], 'skill:Incinerate', DR]],
    [INCINERATE + ':Upgrade3']: (n) => [[n[0], 'skill:Incinerate&op', null, 'trung bình']],
    [S + 'Inferno:Upgrade4']: (n) => [[n[0], 'crit&skill:Inferno', CRIT]],
    [SPEAR + ':Upgrade3']: (n) => [[n[0], 'skill:Lightning Spear', null, 'lần trúng đầu']],
    [SPEAR + ':Upgrade4']: (n) => [[n[0], 'skill:Lightning Spear', CC]],
    [METEOR + ':Upgrade1']: (n) => [[(e) => n[0] * Math.max(0, maxMana(e) - N(e.text(METEOR), /Mana Cost: ([\d.]+)/)), 'skill:Meteor', null, '× Mana còn lại']],
    [S + 'Spark:UpgradeA']: (n) => [[n[0], 'other', CC]],
    [S + 'Spark:UpgradeC']: (n) => [[n[1], 'crit&skill:Spark', CRIT]],
    [S + 'Spark:Upgrade4']: (n) => [[n[0], 'skill:Spark', CC]],
    [UNSTABLE + ':UpgradeB']: (n) => [[n[1] * MAX_CHARGES, ENERGY + '&onbar:Unstable Currents', null, '12 lần hấp thụ']],
    [UNSTABLE + ':UpgradeC']: (n) => [[n[0], 'other', null, 'chỉ lần tự kích']],
    [UNSTABLE + ':Upgrade3']: (n) => [[n[0], SHOCK + '&onbar:Unstable Currents']],
  };

  // Nhánh được cho miễn phí: [unique / set, skill, các nhánh, điều kiện khác "đang đeo"]
  const TIRAJ = "Tiraj's Uncanny Insight";
  const FREE = [['Hail of Verglas', SHARDS, ['UpgradeA']], ["Shanar's Resonance", S + 'DeepFreeze', ['UpgradeC']], ['Gift of Frost', S + 'IceArmor', ['UpgradeA']],
    ...[HYDRA, BLADES, SPEAR, FAMILIAR].map((id) => [TIRAJ, id, MAIN_SIDES, (e) => e.setCount(TIRAJ, 2)])];

  // S4. Các đòn của từng skill (mỗi thứ trúng 1 lần, số lần cố định thì nhân)
  const spike = (pct, count = 1) => direct('Ice Spike', pct, { part: 'Ice Spike', type: 'Cold', count });
  const meteorite = (e, pct, count = 1) => {
    const a = e.aspect('Aspect of Searing Impact');
    return [direct('Meteorite', pct, { part: 'Meteorite', type: 'Fire', count }), a && dot('Meteorite · Burning', pct * N(P.plain(a.desc), /deal ([\d.]+)% bonus/) / 100, 4, 'Fire', { part: 'Meteorite', count })];
  };
  const energy = () => direct('Crackling Energy', 80, { part: 'Crackling Energy', type: 'Lightning' }); // data maxroll: 0.8, không theo rank
  const each = (label, pct, count, o) => direct(label, pct, { count, main: true, ...o });
  const dealing = (t) => N(t, /dealing ([\d.]+)%/), deals = (t) => N(t, /deals? ([\d.]+)%/);
  // tooltip Blizzard trong data nhân thời gian 2 lần (1405.8% thay vì 350%) → chia lại; data đã đúng thì giữ nguyên
  const blizFix = (pct, sec, rank1, limit) => (rank1 > limit ? pct / (sec + 1 / 60) : pct);
  const PARTS = {
    [S + 'ArcLash']: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeA') && direct('Lượt quét thứ 2', N(d, DMG))] }),
    [BALL]: (d, t) => ({ hit: t('UpgradeC') ? dealing(t('UpgradeC')) : N(t('UpgradeA') || t('UpgradeB') || d, DMG) }),
    [BLIZZARD]: (d, t, e) => {
      const c = t('UpgradeC'), raw = e.data.skills[BLIZZARD], one = (x) => P.plain(P.calc.rawVals(x)).replace(/,/g, '');
      if (c) {
        const sec = N(c, /over ([\d.]+) second/), r1 = N(one(raw.mods.find((m) => m.key === 'UpgradeC').desc), /deals ([\d.]+)%/);
        return { hit: 0, more: [dot('Sparking', blizFix(deals(c), sec, r1, 530) * blizTime(e) / sec, blizTime(e), 'Lightning')] };
      }
      const sec = N(d, /over ([\d.]+) second/), pct = blizFix(deals(d), sec, N(one(raw.desc), /deals ([\d.]+)%/), 1000);
      return { hit: 0, more: [dot('Frostbite', pct * blizTime(e) / sec, blizTime(e)), t('UpgradeB') && spike(dealing(t('UpgradeB')), e.ctx.vuln ? 2 : 1)] };
    },
    [S + 'ChainLightning']: (d, t) => {
      const chains = (N(d, /chains up to (\d+)/) + N(t('Upgrade1'), /gains (\d+) additional/)) * (t('UpgradeA') ? 2 : 1);
      return { hit: N(d, DMG), more: [!t('UpgradeB') && direct(`${chains} lần chain còn lại (1 mục tiêu)`, N(d, DMG) * N(d, /([\d.]+)%\[x\] of the remaining/) / 100, { count: chains })] };
    },
    [S + 'ChargedBolt']: (d, t, e) => {
      const n = N(d, /Release (\d+)/) + MAIN_SIDES.filter((k) => t(k)).length + (t('UpgradeA') ? 1 + ferocity(e) : 0), c = t('UpgradeC');
      return { hit: 0, more: [each(`${n} bolt`, N(d, DMG), n), c && direct('Nổ khi trúng', N(c, /additional ([\d.]+)%/), { count: n }), t('UpgradeB') && energy()] };
    },
    [S + 'DeepFreeze']: (d, t) => {
      const b = t('UpgradeB'), c = t('UpgradeC'), a = t('UpgradeA'), last = { part: 'Vụ nổ cuối' };
      const more = [a && spike(dealing(a))];
      // tooltip Bonechill ghi tổng 4 giây của đòn liên tục gấp 4 lần buff thật (maxroll 105%)
      if (b) return { hit: 0, more: [...more, dot('Frostbite (mỗi nhịp)', deals(b) / 4, 4), dot('Vụ nổ cuối', N(b, /and ([\d.]+)% damage over/), 4, null, last)] };
      return { hit: c ? dealing(c) : N(d, /dealing ([\d.]+)%/), more: [...more, direct('Vụ nổ cuối', c ? N(c, /and ([\d.]+)% explosion/) : N(d, /additional ([\d.]+)%/), last)] };
    },
    [S + 'FireBolt']: (d, t) => {
      const c = t('UpgradeC');
      if (c) return { hit: dealing(c), more: [dot('Frostbite', N(c, /and ([\d.]+)% Frostbite/), 6)] };
      return { hit: N(d, DMG), more: [dot('Burning', N(d, /additional ([\d.]+)% Burning/), 6), t('UpgradeA') && direct('Bolt thứ 2', dealing(t('UpgradeA'))),
        t('UpgradeB') && direct('Firefly nổ', dealing(t('UpgradeB')), { count: N(t('UpgradeB'), /explodes (\d+) times/) })] };
    },
    [S + 'Fireball']: (d, t) => {
      const hit = N(d, DMG) * (t('UpgradeB') ? N(t('UpgradeB'), /dealing ([\d.]+)%/) / 100 : 1), c = t('UpgradeC');
      return { hit, more: [t('Upgrade2') && dot(c ? 'Frostbite' : 'Burning', hit * N(t('Upgrade2'), /additional ([\d.]+)%/) / 100, 4), c && spike(dealing(c), N(c, /creates (\d+)/))] };
    },
    [FIREWALL]: (d, t, e) => {
      const c = t('UpgradeC'), b = t('UpgradeB'), sec = fireTime(e), k = sec / N(d, /over ([\d.]+) seconds/);
      return { hit: 0, more: [dot(c ? 'Sparking' : 'Burning', (c ? N(c, /deals ([\d.]+)% Sparking/) : dealing(d)) * k, sec), b && dot('Ring of Fire', deals(b) * k, sec), c && direct('Lucky Hit (trung bình)', N(c, /to deal ([\d.]+)%/) * N(c, /Up to a ([\d.]+)% chance/) / 100)] };
    },
    [S + 'FlameShield']: (d, t, e) => {
      const b = t('UpgradeB'), sec = t('Upgrade3') ? N(t('Upgrade3'), /increased to ([\d.]+)/) : N(d, /in flames for ([\d.]+) second/) || 1;
      return { hit: 0, more: [dot(t('UpgradeC') ? 'Sparking' : 'Burning', dealing(d), 4), t('UpgradeA') && direct('Scorch', dealing(t('UpgradeA'))), b && meteorite(e, N(b, /deal ([\d.]+)%/), N(b, /down (\d+)/) * sec)].flat() };
    },
    [S + 'FrostBolt']: (d, t) => {
      const a = t('UpgradeA'), pct = a ? deals(a) : N(d, DMG);
      return { hit: pct, more: [a && direct('Bolt thứ 2', pct), t('UpgradeB') && direct('Shatter (quái Frozen)', N(t('UpgradeB'), /for ([\d.]+)% damage/)), t('UpgradeC') && direct('Arc', dealing(t('UpgradeC')))] };
    },
    [S + 'FrostNova']: (d, t) => ({ hit: 0, more: [t('UpgradeC') && dot('Frostbite', deals(t('UpgradeC')), 4)] }),
    [S + 'FrozenOrb']: (d, t, e) => {
      const c = t('UpgradeC'), a = t('UpgradeA'), b = t('UpgradeB');
      if (c) {
        const boom = N(c, /explodes for ([\d.]+)%/);
        return { hit: boom, more: [dot('Burning', deals(c), 2), overpower(e) > 0 && direct('Nổ thêm', boom, { count: N(c, /explode (\d+) times/) - 1 })] };
      }
      return { hit: N(d, /explode, dealing ([\d.]+)%/), more: [dot('Frostbite', deals(d), 3), a && direct('Vụ nổ thứ 2', dealing(a)), b && spike(dealing(b))] };
    },
    [HYDRA]: (d, t, e) => {
      const n = heads(e), a = t('UpgradeA'), c = t('UpgradeC');
      if (a) return { hit: 0, more: [dot(`${n} đầu · Burning`, N(a, /deal ([\d.]+)% Burning damage over/), 4, null, { count: n }), dot('Lửa quanh Hydra (1 giây)', dealing(a), 1, null, { count: n })] };
      return { hit: 0, more: [t('UpgradeB') ? each('1 đầu', N(d, DMG), 1) : each(`${n} đầu`, c ? deals(c) : N(d, DMG), n)] };
    },
    [S + 'IceArmor']: (d, t) => {
      const b = t('UpgradeB'), sec = t('Upgrade1') ? N(t('Upgrade1'), /increased to ([\d.]+)/) : N(d, /for ([\d.]+) seconds/);
      return { hit: 0, more: [b && spike(N(b, /deal ([\d.]+)%/), N(b, /forms (\d+)/) * sec)] };
    },
    [BLADES]: (d, t) => {
      const c = t('UpgradeC'), a = t('UpgradeA'), b = t('UpgradeB'), hit = c ? deals(c) : N(d, DMG), n = b ? N(b, /with (\d+) Ice Blades/) - 1 : 0;
      return { hit, more: [n > 0 && direct(`${n} Ice Blades còn lại`, hit, { count: n }), a && direct('Ice Crack (nhát thứ 3)', dealing(a))] };
    },
    [SHARDS]: (d, t, e) => (t('UpgradeB') ? { hit: N(d, /dealing ([\d.]+)%/) } : { hit: 0, more: [each(`${shards(e)} mảnh`, t('UpgradeC') ? dealing(t('UpgradeC')) : dealing(d), shards(e))] }),
    [INCINERATE]: (d, t) => {
      const b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: deals(c), more: [direct('Phần chia cho quái xung quanh', N(c, /an additional ([\d.]+)%/))] };
      return { hit: N(d, DMG), more: [dot('Burning', N(d, /additional ([\d.]+)% Burning/), b ? 2 : 4), b && direct('2 tia thêm', N(d, DMG), { count: N(b, /gains (\d+) additional/) })] };
    },
    [S + 'Inferno']: (d, t, e) => {
      const a = t('UpgradeA'), sec = a ? N(a, /increased to ([\d.]+)/) : 4, n = N(d, /up to (\d+) times/), pct = N(d, /for ([\d.]+)% damage/) * sec / 4, b = t('UpgradeB');
      return { hit: deals(d), more: [t('Upgrade4') ? direct(`Burning thành trực tiếp (${n} stacks)`, pct, { count: n }) : dot(`Burning (${n} stacks)`, pct, sec, null, { count: n }), b && meteorite(e, N(b, /deal ([\d.]+)%/))].flat() };
    },
    [SPEAR]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC'), hit = b ? N(b, /deal ([\d.]+)%/) : c ? deals(c) : N(d, DMG);
      return { hit, more: [b && direct('Spear thứ 2', hit), a && direct('Arc', dealing(a)), c && direct('Nổ khi quái Burning', N(c, /explode for ([\d.]+)%/))] };
    },
    [METEOR]: (d, t, e) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (a) return { hit: N(a, /deals ([\d.]+)% impact/), more: [dot('Burning', N(a, /and ([\d.]+)% Burning/), 3)] };
      if (c) return { hit: deals(c), more: [dot('Frostbite', N(c, /inflicts ([\d.]+)% Frostbite/), 3)] };
      return { hit: N(d, DMG), more: [b ? meteorite(e, N(b, /each deal ([\d.]+)%/), N(b, /down (\d+)/)) : dot('Burning', N(d, /additional ([\d.]+)% Burning/), 3)].flat() };
    },
    [S + 'Spark']: (d, t, e) => {
      const lg = e.unique('Levin Grasp'), pct = t('UpgradeC') ? dealing(t('UpgradeC')) : N(d, DMG);
      const n = N(d, /enemy (\d+) times/) + ['UpgradeA', 'Upgrade1', 'Upgrade3'].reduce((x, k) => x + N(t(k), /shocks (\d+) additional/), 0) + (lg ? average(lg.desc) : 0);
      return t('UpgradeB') ? { hit: pct * n } : { hit: 0, more: [each(`${n} lần giật`, pct, n)] };
    },
    [S + 'Teleport']: (d, t) => ({ hit: t('UpgradeC') ? deals(t('UpgradeC')) : N(d, DMG) }),
    [FAMILIAR]: (d, t, e) => {
      const p = t('UpgradeD'), pct = N(p, /apply ([\d.]+)%/);
      return { hit: N(d, DMG), more: [p && dot('Prismatic · Burning', pct, 4, 'Fire'), p && dot('Prismatic · Sparking', pct, 4, 'Lightning'), p && dot('Prismatic · Frostbite', pct, 4, 'Cold'),
        typeOf(e, FAMILIAR) === 'Fire' && dot('Enhanced Familiar (mỗi nhịp)', N(t('Mod0'), /Applies ([\d.]+)% Burning/), 0.05, 'Fire')] };
    },
  };

  P.CLASS.sorcerer = P.kit.define({
    name: 'Sorcerer',
    mainStat: 'int',
    mainStatRate: 0.001625,
    baseStats: { str: 80, dex: 80, int: 110, wil: 90 },
    resource: { name: 'Mana', base: 100, regen: 10 },
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      'Recharging Aspect': (x, B) => [[x(/grants you ([\d.]+) Mana/) * x(/up to ([\d.]+) times/), 'crackle', B.RG]],
      "Prodigy's Aspect": (x, B) => [[x(/grants you ([\d.]+) Mana/), null, B.RG]],
      'Aspect of Elemental Acuity': (x, B) => ['Pyromancy', 'Shock', 'Frost'].map((el) => [x(/grants ([\d.]+) Mana/), 'barel:' + el, B.RG]),
      'node:Static Surge': (x, B) => [[x(/grants ([\d.]+) Mana/), 'barel:Shock', B.RG]],
      'glyph:Unleash+': (x, B) => [[x(/gain ([\d.]+)% increased Mana/) / 100, null, B.RI]],
      "set:Habacalva's Cauldron:5": (x, B) => [[x(/granting you ([\d.]+) Mana/), 'barel:Pyromancy', B.RG]],
      'Sorcerer_Blizzard:Upgrade4': (x, B) => [[x(/up to ([\d.]+) Mana/), 'onbar:Blizzard', B.RG]],
      'Sorcerer_IceArmor:Upgrade4': (x, B) => [[x(/grants ([\d.]+) Mana/), 'onbar:Ice Armor', B.RG]],
      'Sorcerer_DeepFreeze:UpgradeA': (x, B) => [[x(/Barrier grants ([\d.]+) Mana/), 'onbar:Deep Freeze', B.RG]],
    },
    tags: ['Defensive', 'Mastery', 'Conjuration', 'Pyromancy', 'Shock', 'Frost', 'Channeled', 'Mobility'],
    FX, PARTS, TYPES, FREE,
    KIND: { 'Ice Spike': /Ice Spikes?/, Meteorite: /Meteorites?/, 'Crackling Energy': FORMS_ENERGY },
    COND: {
      elem: (e, a) => !!e.sk && elements(e, e.sk.id).some((x) => a.includes(x)),
      barel: (e, a) => [...barElements(e)].some((x) => a.includes(x)),
      crackle: hasEnergy,
      fero: (e) => ferocity(e) > 0,
      op4: (e) => overpower(e) >= 4,
      nodef: (e) => !DEFENSIVE.some((id) => e.onBar(id)),
      conjel: (e) => e.bar.some((id) => e.data.skills[id].category === 'Conjuration' && (id === FAMILIAR && !!e.mod(id, 'UpgradeD') ? !!ELEMENT[dtypeNow(e)] : typeOf(e, id) === dtypeNow(e))),
      ultel: (e) => e.bar.some((id) => e.data.skills[id].category === 'Ultimate' && typeOf(e, id) === dtypeNow(e)),
      enchel: (e) => enchTypes(e).length > 1 && enchTypes(e).includes(dtypeNow(e)), // Enchantment Master: tự xem 2 Enchantment đang trang bị
    },
    COND_LABEL: {
      elem: (a) => a + ' Skill', barel: (a) => 'bar có ' + a + ' Skill', crackle: 'có Crackling Energy', fero: 'có Ferocity', op4: 'Overpower ≥ 4', nodef: 'bar không có Defensive',
      conjel: 'cùng hệ với Conjuration trên bar', ultel: 'cùng hệ với Ultimate trên bar', enchel: 'cùng hệ với Enchantment đang trang bị',
    },
    GLYPH: [[/Conjuration Skills gain .*Critical Strike Damage/, 'crit&tags:Conjuration'], [/Conjuration Skills/, 'tags:Conjuration'], [/Mastery Skills/, 'tags:Mastery'], [/Crackling Energy deals/, ENERGY], [/Ice Spikes deal/, SPIKE],
      [/Burning damage/, BURN], [/Burning targets/, ''], [/Chilled targets/, 'cc'], [/while Healthy/, 'healthy']],
    LINES: [
      [/ (Pyromancy|Shock|Frost) (?:Skill )?Damage$/, 'elem:$1'], [/ Cold Skill Damage$/, FROST], [/ (Mastery|Conjuration|Defensive) (?:Skill )?Damage$/, 'tags:$1'],
      [/ Burning Damage$/, BURN], [/ Crackling Energy Damage$/, ENERGY], [/ Damage to Frozen Enemies$/, 'cc'], [/ Damage while Healthy$/, 'healthy'], [/ (?:Enchantment|Summon) Damage$/, 'other'],
    ],
    // nhánh đổi nguyên tố: bỏ tag nguyên tố cũ
    dropTags: (s, m) => { if (s.id === 'Sorcerer_DeepFreeze' && m.key === 'UpgradeC') return ['Channeled']; const q = P.plain(m.desc).match(/becomes a (Pyromancy|Shock|Frost) Skill/); return q ? ['Pyromancy', 'Shock', 'Frost'].filter((x) => x !== q[1]) : []; },
    extraTags: (e, s) => (s.id === HYDRA && e.wears('Ophidian Iris') ? ['Core'] : []),
    // Breath of the Frozen Sea 2 món: Frostbite tính từ sát thương trực tiếp đã gây ra (không nhân lại các rổ)
    fromHit(e) {
      const name = 'Breath of the Frozen Sea';
      if (!e.sk || !elements(e, e.sk.id).includes('Frost') || !e.setCount(name, 2)) return [];
      const b = Object.values(e.data.charmSets).find((c) => c.name === name).bonuses.find((x) => x.n === 2);
      return [{ label: name + ' (2)', pct: N(P.plain(b.text), /deal ([\d.]+)%/), sec: 12, type: 'Cold' }];
    },
    sources(e) {
      const out = [], add = (key, label, text, value, cond) => out.push({ key, src: 'Buff', label, text, bucket: 'misc_mult_list', value, cond });
      if (e.id === SHARDS) add('buff:shards', 'Ice Shards (Frozen)', e.text(SHARDS), N(e.text(SHARDS), /deals ([\d.]+)%\[x\] increased/) / 100, 'skill:Ice Shards&cc');
      if (e.id === INCINERATE) {
        const a = e.mod(INCINERATE, 'UpgradeA');
        add('buff:intensity', 'Incinerate — Intensity tối đa', a || e.text(INCINERATE), (a ? N(a, /increased to ([\d.]+)%/) : N(e.text(INCINERATE), /up to ([\d.]+)%/)) / 100, 'skill:Incinerate');
      }
      return out;
    },
  });
})(window.P);
