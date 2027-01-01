/* classes/warlock.js — mọi thứ RIÊNG của Warlock. Công thức: data/formula/FORMULA-warlock.md (đối chiếu hàm tính của maxroll).
 * Khung chung: js/classes/kit.js. `e` = môi trường skill đang tính (P.calc.classEnv).
 */
(function (P) {
  'use strict';
  const { N, DMG, direct, one: only, dot, define, AS, CS, CRIT, CC, DR, LIFE, COST } = P.kit;
  const W = 'Warlock_', INC = 'resource_cost_inc';
  const META = W + 'ArchDemon', BOMB = W + 'BrimstoneOrb', SCREAM = W + 'BurningSkull', CHAINS = W + 'ChainLash', PRISON = W + 'ChainTotem', AEGROM = W + 'Command_Legion_Demon', LAALISH = W + 'Command_Mastermind_Demon',
    VALLOCH = W + 'Command_Ritualist_Demon', ABODIAN = W + 'Command_Vanguard_Demon', WRETCH = W + 'DemonDefender', WALL = W + 'Demon_Wall', BOMBARD = W + 'DemonicBombard', GRASP = W + 'DemonicGrasp', RAMPAGE = W + 'DemonicSlash',
    BREATH = W + 'Demonic_Breath', EYE = W + 'Demonic_Drain', APOC = W + 'Doombringer', FRACTURE = W + 'Fissure', SWARM = W + 'HellStorm', DOOM = W + 'HexCast', CLAWS = W + 'ShadowShred', CHAOS = W + 'SigilOfFlames',
    SUBVERSION = W + 'SigilOfShadows', SUMMONS = W + 'SigilOfSummons', FALLEN = W + 'Summon_Lunatic', STING = W + 'TailWhip', FIEND = W + 'UltimateDemon', NETHER = W + 'WraithStep';
  const M = W + 'ClassMechanic_', LEGION = M + 'Legion', VANGUARD = M + 'Vanguard', MASTERMIND = M + 'Mastermind', RITUALIST = M + 'Ritualist';
  const FORM = { [GRASP]: 'Mod0', [RAMPAGE]: 'Mod0', [BREATH]: 'Mod0', [EYE]: 'Mod4' }; // nhánh Demonform của skill Archfiend

  // ---- đọc build ----
  const plain = (h) => P.plain(P.calc.rawVals(String(h || '').replace(/<br\s*\/?>/gi, ' ')));
  // unique đang mang hoặc đang gắn dạng charm → mô tả
  const owned = (e, name) => {
    const u = e.unique(name);
    if (u) return plain(u.desc);
    const c = ((e.v.talisman || {}).charms || []).map((x) => x && e.data.charms[x.id]).find((x) => x && x.name === name);
    return c ? plain(c.desc || c.power) || name : '';
  };
  // nhánh đã cộng điểm ở cây skill (không qua e.mod vì freeMods cũng gọi)
  const picked = (e, id, key) => { const a = (e.v.skills && e.v.skills.tree) || {}; return e.data.skillTree.nodes.some((n, i) => n.kind === 'mod' && n.power === id && n.mod === key && a[i] > 0); };
  const pickedMain = (e, id) => (e.data.skills[id].mods || []).some((m) => /^(Upgrade[A-C]|Mod\d+)$/.test(m.key) && picked(e, id, m.key));
  const mechText = (e, id) => { const m = e.mechs.find((x) => x.id === id); return m ? plain(m.desc) : ''; };
  const rawSum = (e, re) => e.raw.reduce((a, r) => { const m = String(r.text).replace(/,/g, '').match(re); return a + (m ? +m[1] : 0); }, 0);
  const onlyIf = (e, id, key) => e.onBar(id) && !!e.mod(id, key);

  // W1. Tag skill: Summon không có trong data; nhánh thêm / bỏ tag. TAG[id][nhánh] = [thêm, bỏ]
  const SUMMON = [AEGROM, LAALISH, VALLOCH, ABODIAN, WRETCH, WALL, BOMBARD, RAMPAGE, BREATH, EYE, SWARM, SUMMONS, FALLEN, FIEND];
  const TO_ABYSS = [['Abyss'], ['Hellfire']], TO_FIRE = [['Hellfire'], ['Abyss']];
  const TAG = {
    [META]: { UpgradeC: TO_ABYSS },
    [BOMB]: { UpgradeB: [['Demonology', 'Lesser Demon', 'Summon'], ['Occult']], UpgradeC: TO_ABYSS },
    [SCREAM]: { UpgradeA: [['Lesser Demon']], UpgradeB: [['Channeled', 'Summon']], Mod8: [['Abyss', 'Recast', 'Channeled', 'Summon'], ['Hellfire']] },
    [CHAINS]: { UpgradeC: TO_FIRE },
    [PRISON]: { UpgradeB: [['Recast', 'Sigil']], UpgradeC: TO_FIRE },
    [WRETCH]: { UpgradeC: [['Abyss', 'Occult', 'Recast'], ['Greater Demon', 'Summon', 'Demonology']] },
    [BOMBARD]: { UpgradeC: [['Hellfire']] },
    [GRASP]: { Mod1: [['Abyss', 'Recast', 'Summon'], ['Hellfire']] },
    [RAMPAGE]: { Mod0: [['Hellfire', 'Mobility'], ['Eviscerate']], Mod1: [['Abyss', 'Recast'], ['Eviscerate']] },
    [BREATH]: { Mod0: [['Channeled']], UpgradeC: [['Abyss', 'Recast'], ['Hellfire']] },
    [EYE]: { Mod4: [['Hellfire'], ['Abyss', 'Recast']], UpgradeB: [[], ['Recast']] },
    [APOC]: { UpgradeA: [['Channeled']], UpgradeC: TO_ABYSS },
    [FRACTURE]: { UpgradeC: TO_ABYSS },
    [SWARM]: { Mod5: [['Recast']], UpgradeC: TO_FIRE },
    [DOOM]: { UpgradeC: TO_FIRE },
    [CLAWS]: { UpgradeC: [['Lesser Demon', 'Eviscerate'], ['Abyss', 'Greater Demon']] },
    [CHAOS]: { UpgradeC: TO_ABYSS },
    [SUBVERSION]: { UpgradeC: TO_FIRE },
    [SUMMONS]: { UpgradeB: [['Abyss']], UpgradeC: [['Greater Demon'], ['Lesser Demon']] },
    [FALLEN]: { UpgradeB: [['Hellfire']], UpgradeC: [['Abyss', 'Recast']] },
    [STING]: { UpgradeC: [['Hellfire', 'Greater Demon', 'Archfiend'], ['Lesser Demon']] },
    [FIEND]: { Mod4: [['Hellfire']], Mod5: [['Abyss', 'Recast']] },
  };
  const branch = (e, id, i) => Object.entries(TAG[id] || {}).filter(([k]) => e.mod(id, k)).flatMap(([, x]) => x[i] || []);
  const tagsOf = (e, id, tags) => { const drop = branch(e, id, 1); return (tags || e.tags(id)).filter((t) => !drop.includes(t)); };
  const is = (e, ...a) => { if (!e.sk) return false; const t = tagsOf(e, e.sk.id, e.sk.tags); return a.some((x) => t.includes(x)); };
  const barHas = (e, ...a) => e.bar.filter((id) => { const t = tagsOf(e, id); return a.every((x) => t.includes(x)); });

  // W2. Trạng thái: tự bật khi build có nguồn, tắt / bật tay bằng dòng cùng key ở Calculations
  const state = (key, from) => (e) => !(e.ctx.off || {})[key] && (!!(e.ctx.on || {})[key] || from(e).length > 0);
  const list = (...a) => a.filter(([ok]) => ok).map(([, l]) => l);
  const demonFrom = (e) => list([e.onBar(META), 'Metamorphosis'], [e.onBar(ABODIAN), 'Command Abodian'], [e.onBar(STING) && picked(e, STING, 'UpgradeC'), 'Hellion Sting'],
    ...Object.entries(FORM).map(([id, k]) => [e.onBar(id) && picked(e, id, k), e.data.skills[id].name]));
  const volFrom = (e) => list([e.onBar(CHAOS), 'Sigil of Chaos'], [e.wears('Hellbrand Signet'), 'Hellbrand Signet'], [onlyIf(e, FRACTURE, 'Upgrade1'), 'Hell Fracture'], [onlyIf(e, RAMPAGE, 'Mod0'), 'Rampage'],
    [onlyIf(e, BREATH, 'Upgrade2') && barHas(e, 'Lesser Demon').length, 'Infernal Breath'], [onlyIf(e, META, 'UpgradeB'), 'Metamorphosis'], [e.mech(RITUALIST) && barHas(e, 'Occult', 'Hellfire').length, 'Ritualist Shard'],
    [e.wears('Aspect of Lava') && brimBar(e), 'Aspect of Lava']);
  const shadowFrom = (e) => list([e.onBar(NETHER), 'Nether Step'], [e.wears('Footfalls of the Waning World'), 'Footfalls of the Waning World'], [e.onBar(SUBVERSION) && !e.mod(SUBVERSION, 'UpgradeC'), 'Sigil of Subversion'],
    [onlyIf(e, BOMB, 'UpgradeC'), 'Molten Bomb'], [onlyIf(e, META, 'UpgradeC'), 'Metamorphosis'], [e.onBar(LAALISH), 'Command Laalish']);
  const hexFrom = (e) => list([e.onBar(DOOM), 'Doom'], [e.onBar(SUBVERSION), 'Sigil of Subversion'], [e.mech(MASTERMIND + '_B') && barHas(e, 'Recast').length, 'Mastermind Shard'],
    [e.mech(RITUALIST) && barHas(e, 'Occult', 'Abyss').length, 'Ritualist Shard']);
  const demonform = state('demonform', demonFrom), volatile = state('volatility', volFrom), shadowform = state('shadowform', shadowFrom), hexed = state('hex', hexFrom);
  const alwaysVol = (e) => e.mech(RITUALIST + '_B') && is(e, 'Occult'); // "Occult Hellfire Skills are always empowered"
  const empowered = (e) => is(e, 'Hellfire') && (volatile(e) || alwaysVol(e));
  const BRIM = /Brimstone at the impact|Brimstones which deal|Each Brimstone deals/;
  const brimBar = (e) => e.bar.some((id) => e.modKeys(id).some((k) => BRIM.test(e.mod(id, k)))) || (e.mech(VANGUARD + '_A') && e.onBar(ABODIAN));
  const metaUp = (e) => e.onBar(META) || (!!owned(e, 'Hand of Apotheosis') && demonform(e));

  // số liệu phụ thuộc build
  const pot = (e) => 1 + N(owned(e, 'The Hemat Stone'), /have \+?([\d.]+)% increased Potency/) / 100; // Command Valloch, Ritualist Shard và Fragment
  const metaPot = (e) => 1 + N(owned(e, 'Hand of Apotheosis'), /\+?([\d.]+)% more potent/) / 100;
  const rictus = (e) => !!owned(e, 'Rictus of Terror');
  const hexStacks = (e) => (e.mech(RITUALIST + '_A') ? 4 : 3);
  const shadowMax = (e) => Math.min(14, 6 + (e.aspect('Aspect of Deeper Shadows') ? Math.floor(N(plain(e.aspect('Aspect of Deeper Shadows').desc), /stacks increased by ([\d.]+)/)) : 0) + (rictus(e) ? 8 : e.mech(MASTERMIND + '_A') ? 4 : 0));
  const missing = (e) => (e.ctx.injured ? 1 : e.ctx.healthy ? 0.2 : 0.65); // phần máu quái đã mất nhiều nhất còn đúng trạng thái đang chọn
  const hexGlyph = (e) => ((e.v.paragon || {}).boards || []).reduce((a, b, i) => { const g = P.calc.glyphInfo(b, i, e.data); return a + (g && g.active && g.per && g.g.name === 'Destruction' ? g.per.value / 100 : 0); }, 0);
  const hexBonus = (e) => 0.15 + rawSum(e, /^\+?([\d.]+)% Hex Damage Bonus$/) / 100 + hexGlyph(e);
  const sinDemon = (e) => (onlyIf(e, META, 'UpgradeA') ? 0.5 : 0);
  const wrathMax = (e) => e.maxResource;
  const resourceExtra = (e) => [['Ritualist', e.mech(RITUALIST) ? 40 * pot(e) : 0], ['Metamorphosis — Sin Demon', sinDemon(e), true]];
  const domMax = (e) => (30 + rawSum(e, /^\+?([\d.]+) Maximum Dominance$/) + (e.aspect('Aspect of Authority') ? N(plain(e.aspect('Aspect of Authority').desc), /\+?([\d.]+) Maximum Dominance/) : 0))
    * (1 + rawSum(e, /^\+?([\d.]+)% Maximum Dominance$/) / 100 + sinDemon(e));
  const bonusLife = (e) => (P.calc.BASE_LIFE + rawSum(e, /^\+?([\d.]+) Maximum Life$/)) * (1 + rawSum(e, /^\+?([\d.]+)% Maximum Life$/) / 100 + (demonform(e) ? 0.2 : 0)) - P.calc.BASE_LIFE;
  const resDR = (e, el, own) => {
    const flat = rawSum(e, new RegExp(`^\\+?([\\d.]+) (?:${el} Resistance|Resistance to All Elements|All Resist\\w*)$`)), pct = rawSum(e, new RegExp(`^\\+?([\\d.]+)% (?:${el} Resistance|Resistance to All Elements|All Resist\\w*)$`)) / 100;
    return P.calc.resDR((flat + P.calc.CORE_MINOR.resPerInt * P.calc.coreTotals(e.raw, 'warlock').Intelligence) * (1 + pct + (e.wears(own) ? 0.5 : 0)), P.calc.defenseOf(e.data));
  };
  // số quỷ triệu hồi đang có, theo skill trên bar (tối đa 15 như maxroll)
  const demons = (e) => Math.min(15, barHas(e, 'Summon').reduce((a, id) => a + (id === WALL ? wallCount(e) : id === SUMMONS ? (e.mod(id, 'UpgradeA') ? 5 : e.mod(id, 'UpgradeB') ? 2 : e.mod(id, 'UpgradeC') ? 1 : 3)
    : id === FALLEN ? (e.mod(id, 'UpgradeB') ? 5 : e.mod(id, 'UpgradeC') ? 3 : 1) : id === BOMB ? 6 : id === BOMBARD ? 0 : 1), 0));
  const wallCount = (e) => (e.mod(WALL, 'Upgrade4') ? N(e.mod(WALL, 'Upgrade4'), /spawns (\d+) demons/) : e.mod(WALL, 'UpgradeB') ? N(e.mod(WALL, 'UpgradeB'), /summons (\d+) demons/) : N(e.text(WALL), /fuse (\d+)/));
  const horazon = (e) => e.setCount('Chains of Horazon', 5);

  // W3. Hiệu ứng: n = mọi số "N%" trong mô tả (đã chia 100). Dòng = [giá trị | (e) => giá trị, điều kiện, rổ, tên phần]. [] = không vào damage
  const skill = (id, key, f) => ({ [id + ':' + key]: f });
  const FX = {
    // --- Soul Shard ---
    ['mech:' + LEGION]: (n) => [[n[0], 'is:Lesser Demon&baris:Greater Demon', CS]],
    ['mech:' + LEGION + '_A']: (n) => [[n[0], "skill:Command Ae'grom&main", null, 'Cleave']],
    ['mech:' + LEGION + '_B']: (n) => [[n[0], 'is:Demonology&baris:Lesser Demon']],
    ['mech:' + VANGUARD]: () => [],
    ['mech:' + VANGUARD + '_A']: (n) => [[n[0], 'skill:Command Abodian', CS]],
    ['mech:' + VANGUARD + '_B']: (n) => [[n[0], 'demonform&is:Hellfire&is:Demonology']],
    ['mech:' + VANGUARD + '_C']: () => [], // fromHit
    ['mech:' + MASTERMIND]: (n) => [[n[0], 'shadowform&is:Abyss']],
    ['mech:' + MASTERMIND + '_A']: (n) => [[(e) => (rictus(e) ? 0 : n[0]), 'is:Abyss&isnot:Recast']],
    ['mech:' + MASTERMIND + '_B']: (n) => [[n[1], 'hex&is:Abyss&is:Summon'], [n[0], 'is:Recast', COST]],
    ['mech:' + MASTERMIND + '_C']: (n) => [[(e) => n[0] * domMax(e), 'is:Abyss&is:Greater Demon&is:Summon']],
    ['mech:' + RITUALIST]: (n) => [[(e) => n[0] * pot(e) * (+e.ctx.overpower || 0), 'is:Occult']],
    ['mech:' + RITUALIST + '_A']: () => [], // fromHit
    ['mech:' + RITUALIST + '_B']: (n) => [[(e) => n[1] * pot(e) * 3, 'volatile']],
    ['mech:' + RITUALIST + '_C']: (n) => [[(e) => n[0] * pot(e), 'hex&is:Occult&is:Hellfire']],
    // --- aspect ---
    "Duelist's Aspect": (n) => [[n[0] * 10, 'onehand']],
    "Cremator's Aspect": (n) => [[n[0], 'op&type:Fire']],
    'Aspect of the Dark Dance': (n) => [[n[1], 'tags:Core']],
    'Aspect of Accursed Touch': () => [],
    'Aspect of Crippling Darkness': (n) => [[n[0] * n[1], 'type:Shadow', null, 'trung bình']],
    "Sickfoot's Aspect": (n) => [[n[0] * 25, 'dot']],
    'Writhing Aspect': (n) => [[n[0] * 10, 'dot']],
    'Aspect of Frenzied Onslaught': () => [],
    'Hellbent Commander Aspect': (n) => [[n[0], 'is:Summon']],
    'Brutal Aspect': (n) => [[(e) => n[0] * Math.min(1, rawSum(e, /^\+?([\d.]+)% Attack Speed$/) / 100)]],
    'Malicious Aspect': (n) => [[n[1], 'demonform&close']],
    'Insidious Aspect': (n) => [[n[0], 'is:Abyss']],
    'Aspect of Calamity': (n) => [[(e) => n[0] * hexStacks(e), 'hex', CC]],
    'Remorseless Aspect': (n) => [[n[0], 'other']],
    'Aggressive Aspect': (n) => [[n[1]]],
    'Ominous Aspect': (n) => [[n[1], 'is:Greater Demon']],
    'Overwhelming Aspect': (n) => [[(e) => n[0] * (+e.ctx.overpower || 0) * (hexed(e) ? 2 : 1), 'is:Occult&elite']],
    'Demonic Aspect': (n) => [[n[1], 'is:Demonology']],
    'Aspect of Scorching Heat': (n) => [[(e) => n[0] * resDR(e, 'Fire', 'Aspect of Immolation'), 'is:Hellfire']],
    'Aspect of Fathomless Dark': (n) => [[(e) => n[0] * resDR(e, 'Shadow', 'Aspect of Deeper Shadows'), 'is:Abyss']],
    'Aspect of Heresy': (n) => [[(e) => n[0] * Math.min(4, barHas(e, 'Occult').length), 'baris:Occult']],
    'Aspect of Mutilation': () => [], // PARTS
    'Aspect of Ignition': (n) => [[n[0], 'volatile']],
    'Aspect of Peril': (n) => [[n[1], 'vuln']],
    'Aspect of Scorn': (n) => [[n[0], null, DR]],
    'Aspect of Diabolical Armor': (n) => [[n[0] + n[2], 'demonform', DR]],
    'Gorefeast Aspect': (n) => [[n[2], 'dot&type:Physical']],
    'Aspect of Fiendish Oppression': (n) => [[n[0], 'is:Lesser Demon&cc']],
    'Pyroclastic Aspect': (n) => [[n[1], 'part:Brimstone']],
    'Aspect of Authority': (n) => [[n[0], 'is:Greater Demon']],
    'Aspect of Ritual Synthesis': (n) => [[n[1], 'is:Occult&baris:Abyss', COST]],
    // --- unique ---
    "Henri's Perquisition": (n) => [[(e) => Math.floor(n[0] * P.calc.coreTotals(e.raw, 'warlock').Dexterity), null, 'main_stat']],
    'Infernal Homunculus': (n) => [[n[0], 'is:Archfiend']],
    'Eye of Baal': (n) => [[n[0], 'is:Soul Shard'], [n[2], 'baris:Soul Shard', null, 'đủ stack']],
    'Dirge of Odium': (n) => [[(e) => n[0] * wrathMax(e), 'tags:Basic']],
    'Scepter of the Three': (n) => [[n[1], 'tags:Ultimate']],
    'Anathema of the Primes': (n) => [[n[1], 'bar:Core']],
    'Seed of Horazon': (n) => [[(e) => n[0] * wrathMax(e), 'is:Demonology'], [(e) => n[1] * domMax(e), null, DR]],
    "Moloch's Beating Flame": (n) => [[(e) => n[0] * Math.min(4, barHas(e, 'Hellfire').length), 'volatile'], [n[2], 'volstate&baris:Hellfire', 'main_stat_pct']],
    'Night Terror': (n) => [[(e) => n[0] * (1 + n[1]) * shadowMax(e), 'shadowform&is:Abyss']],
    'The Hemat Stone': (n) => [[n[1], 'is:Occult']],
    "Hellhound's Sabatons": (n) => [[n[0], 'skill:Command Abodian']],
    'Fleshwrit Carapace': (n) => [[n[0], 'is:Sigil']],
    "Ae'grom's Schism": (n) => [[n[0], "skill:Command Ae'grom"]],
    'Gauntlets of Sheol': (n) => [[n[1], 'skill:Fiend of Abaddon']],
    'Hands of the Worldbreaker': (n) => [[n[0], 'skill:Apocalypse&onbar:Sigil of Chaos']],
    // 260%[x] luôn có; phần cộng thêm theo giây khi hoá Lunatic (Evade) mặc định tắt
    'Cage of Madness': (n) => [[n[2], 'skill:Command Fallen'], [(1 + n[0] * 16) / (1 + n[0]) - 1, 'other', null, 'hoá Lunatic đủ 15 giây']],
    'Rictus of Terror': (n) => [[n[0], 'skill:Command Laalish'], [0.2 * (1 + n[1]), 'is:Abyss&isnot:Recast', null, 'Unfathomable Fragment']],
    "Bridle of Tor'Baalos": (n) => [[n[0], 'bombs']],
    'Sashes of the Wretched': (n) => [[n[1], 'onbar:Tortured Wretch'], [n[2], 'onbar:Tortured Wretch', DR]],
    'Bindings of Attrition': (n) => [[n[1], 'onbar:Dark Prison', DR]],
    'Morlu Fleshward': (n) => [[n[1], 'tags:Defensive']],
    'Hecaton Chasm': (n) => [[n[0], "skill:Tyrant's Grasp"]],
    'Hellbrand Signet': (n) => [[n[0], 'is:Occult&onbar:Sigil of Chaos']],
    'The Eightfold Idol': (n) => [[n[0], 'trail']],
    // --- node Legendary ---
    'node:Fathomless': (n) => [[n[1], 'baris:Summon']],
    'node:Demonic Spicules': (n) => [[n[2], 'baris:Demonology']],
    'node:Dynamism': (n) => [[(e) => n[0] * domMax(e), 'demonform&is:Demonology', null, 'Demonform'], [n[1], 'noform&is:Summon', null, 'ngoài Demonform']],
    'node:Pyrosis': (n) => [[n[0], 'is:Hellfire&healthy']],
    'node:Overmind': (n) => [[(e) => n[0] * (e.ctx.elite ? 1 + n[1] : 1), 'is:Abyss&cc']],
    'node:Greater Hex': (n) => [[n[1], 'debuff']],
    'node:Ritualism': (n) => [[n[0], 'baris:Sigil']],
    'node:Chaos': (n) => [[n[0], 'is:Occult&op']],
    'node:Dominion': (n) => [[n[1], 'spend'], [n[0], 'spend&is:Demonology&wrathcost', COST]],
    // --- glyph: phần chính · "+" = Additional Bonus ---
    'glyph:Guzzler': (n) => [[n[0], 'healthy']],
    'glyph:Guzzler+': (n) => [[n[2]]],
    'glyph:Blood Frenzy+': (n) => [[n[0], 'evis']],
    'glyph:Eliminator': (n) => [[n[0], 'is:Demonology']],
    'glyph:Eliminator+': (n) => [[n[0], 'is:Demonology']],
    'glyph:Occultist': (n) => [[n[0], 'is:Occult']],
    'glyph:Occultist+': (n) => [[n[0], 'op']],
    'glyph:Hellforge': (n) => [[n[0], 'is:Hellfire']],
    'glyph:Hellforge+': (n) => [[n[0], 'volatile']],
    'glyph:Abyssal': (n) => [[n[0], 'is:Abyss']],
    'glyph:Ichor Carapace': (n) => [[n[0], 'is:Demonology']],
    'glyph:Eldritch Sight+': (n) => [[n[1], 'vuln']],
    'glyph:Entropy': (n) => [[n[0], 'volatile']],
    'glyph:Entropy+': (n) => [[n[0], 'volatile']],
    'glyph:Vanguard': (n) => [[n[0], 'demonform&is:Demonology']],
    'glyph:Mastermind': (n) => [[n[0], 'is:Abyss']],
    'glyph:Mastermind+': (n) => [[n[0], 'shadowform']],
    'glyph:Archfiend': (n) => [[n[0], 'is:Archfiend']],
    'glyph:Archfiend+': (n) => [[n[0], 'demonform&is:Demonology']],
    'glyph:Control+': (n) => [[n[1], 'cc']], // 15% hoặc 30%, không cộng cả hai
    'glyph:Destruction+': (n) => [[(e) => n[0] * hexStacks(e) * missing(e), 'hex&is:Abyss']],
    'glyph:Attrition+': (n) => [[n[1], 'baris:Archfiend']],
    'glyph:Demonologist': (n) => [[n[0], 'is:Demonology']],
    'glyph:Demonologist+': (n) => [[n[0], 'baris:Greater Demon']],
    'glyph:Empowered+': (n) => [[n[0], 'is:Occult&op']],
    'glyph:Superiority+': (n) => [[n[0], null, DR]],
    // --- bonus set (đủ N món) ---
    'set:Fulcrum of Mefis:2': (n) => [[n[1], 'baris:Summon']],
    'set:Fulcrum of Mefis:5': (n) => [[n[0] * 100, 'is:Demonology']],
    'set:Flesh of Abaddon:2': (n) => [[(e) => n[1] * 100 * (e.setCount('Flesh of Abaddon', 5) ? 2.5 : 1), 'demonform']],
    'set:Flesh of Abaddon:3': (n) => [[n[0], 'demonform', LIFE], [(e) => n[1] * 100 * (e.setCount('Flesh of Abaddon', 5) ? 2.5 : 1), 'demonform', LIFE, 'Demonic Strength']],
    'set:Flesh of Abaddon:5': (n) => [[n[1], 'volatile']],
    'set:Shadow of Harash:3': (n) => [[n[0], 'shadowform', DR]],
    'set:Shadow of Harash:5': (n) => [[n[0], 'shadowform&is:Abyss'], [n[1], 'shadowform&is:Abyss', null, 'quái bị Dominated / Staggered']],
    'set:Rite of the Nameless:2': (n) => [[n[1], 'baris:Sigil']],
    'set:Rite of the Nameless:3': (n) => [[n[1], 'baris:Sigil', DR]],
    'set:Rite of the Nameless:5': (n) => [[n[0], 'baris:Sigil'], [(1 + 2 * n[0]) / (1 + n[0]) - 1, 'other', null, 'Power Within']],
    'set:Chains of Horazon:2': (n) => [[(e) => n[0] * barHas(e, 'Greater Demon', 'Summon').length, 'shard:Legion'], [n[1], 'shard:Vanguard', AS]],
    'set:Chains of Horazon:3': (n) => [[(e) => n[0] * (horazon(e) ? 4 : 1), null, DR]],
    'set:Chains of Horazon:5': (n) => [[n[0], 'baris:Soul Shard'], [n[1], 'is:Soul Shard', COST]],
    // --- nhánh skill: "<skill>:<nhánh>" ---
    ...skill(META, 'UpgradeA', (n) => [[(e) => n[1] * demons(e), 'onbar:Metamorphosis']]),
    ...skill(META, 'UpgradeB', (n) => [[n[0] * 20, 'onbar:Metamorphosis&is:Hellfire']]),
    ...skill(META, 'Upgrade1', (n) => [[(e) => n[0] * metaPot(e) * bonusLife(e) / (N(e.mod(META, 'Upgrade1'), /each ([\d.]+) bonus/) || 1499), 'meta&is:Greater Demon']]),
    ...skill(META, 'Upgrade2', (n) => [[(e) => n[0] * metaPot(e), 'meta', LIFE]]),
    ...skill(META, 'Upgrade3', (n) => [[(e) => n[0] * metaPot(e), 'meta&domcost', COST]]),
    ...skill(SCREAM, 'Upgrade2', (n) => [[n[0], 'skill:Blazing Scream', COST]]),
    ...skill(SCREAM, 'Upgrade3', (n) => [[n[1], 'skill:Blazing Scream']]),
    ...skill(SCREAM, 'Upgrade4', (n) => [[n[1], 'skill:Blazing Scream&main&brim']]),
    ...skill(PRISON, 'UpgradeB', (n) => [[n[2] * 4, 'skill:Dark Prison']]),
    ...skill(WRETCH, 'Upgrade3', () => []),
    ...skill(WALL, 'UpgradeC', (n) => [[n[1], 'onbar:Wall of Agony', DR]]),
    ...skill(WALL, 'Upgrade2', (n) => [[n[0], 'skill:Wall of Agony', COST], [(e) => n[1] * demons(e), 'skill:Wall of Agony', INC]]),
    ...skill(WALL, 'Upgrade3', (n) => [[(e) => n[0] * domMax(e), 'skill:Wall of Agony']]),
    ...skill(BOMBARD, 'Upgrade1', (n) => [[n[0] * 5, 'skill:Bombardment']]),
    ...skill(BOMBARD, 'Upgrade4', (n) => [[n[1], 'skill:Bombardment']]),
    ...skill(GRASP, 'Upgrade1', (n) => [[n[0], "skill:Tyrant's Grasp"]]),
    ...skill(RAMPAGE, 'Upgrade1', (n) => [[n[0], 'other']]),
    ...skill(BREATH, 'Mod0', (n) => [[n[1], 'skill:Infernal Breath&volstate', COST]]),
    ...skill(BREATH, 'UpgradeB', (n) => [[n[1] * 10, 'part:Explosive Death']]),
    ...skill(BREATH, 'Upgrade1', (n) => [[n[1], 'skill:Infernal Breath']]),
    ...skill(BREATH, 'Upgrade4', (n) => [[n[0], 'skill:Infernal Breath&main']]),
    ...skill(EYE, 'UpgradeA', (n) => [[n[0] * 5, 'skill:Profane Sentinel']]),
    ...skill(APOC, 'UpgradeA', (n) => [[n[1], 'skill:Apocalypse&main']]),
    ...skill(APOC, 'UpgradeB', (n) => [[n[1] * 200, 'part:Annihilation']]),
    ...skill(APOC, 'Upgrade1', (n) => [[n[0], 'skill:Apocalypse&main']]),
    ...skill(APOC, 'Upgrade2', (n) => [[n[0] * 12, 'onbar:Apocalypse']]),
    ...skill(APOC, 'Upgrade3', (n) => [[(e) => (empowered(e) ? n[1] : n[0]), 'skill:Apocalypse&main']]),
    ...skill(FRACTURE, 'Upgrade2', (n) => [[n[0], 'skill:Hell Fracture', COST]]),
    ...skill(FRACTURE, 'Upgrade3', (n) => [[n[0] * 4, 'skill:Hell Fracture&bar:Basic'], [n[1] * 4, 'skill:Hell Fracture&bar:Basic', INC]]),
    ...skill(SWARM, 'Upgrade2', (n) => [[n[0], 'onbar:Terror Swarm&is:Archfiend&vuln']]),
    ...skill(DOOM, 'Upgrade1', (n) => [[n[1], 'skill:Doom']]),
    ...skill(CLAWS, 'UpgradeA', () => []), // PARTS
    ...skill(CLAWS, 'Upgrade1', (n) => [[n[1], 'skill:Dread Claws']]),
    ...skill(CLAWS, 'Upgrade2', (n) => [[n[1], 'other', COST]]),
    ...skill(CHAOS, 'Upgrade4', (n) => [[n[0], 'skill:Sigil of Chaos&main', null, 'trung bình']]),
    ...skill(SUMMONS, 'UpgradeA', (n) => [[n[1], 'other', CS]]),
    ...skill(SUMMONS, 'UpgradeC', (n) => [[n[0], 'onbar:Sigil of Summons&is:Lesser Demon&is:Summon&notskill:Sigil of Summons']]),
    ...skill(SUMMONS, 'Upgrade1', (n) => [[n[0], 'onbar:Sigil of Summons&is:Lesser Demon']]),
    ...skill(FALLEN, 'Upgrade1', (n) => [[n[1], 'skill:Command Fallen']]),
    ...skill(FALLEN, 'Upgrade3', (n) => [[n[1], 'skill:Command Fallen']]),
    ...skill(FIEND, 'UpgradeA', (n) => [[n[0] * 10, 'skill:Fiend of Abaddon']]),
    ...skill(FIEND, 'Upgrade1', (n) => [[n[1], 'skill:Fiend of Abaddon']]),
    ...skill(FIEND, 'Upgrade2', (n) => [[n[0], 'onbar:Fiend of Abaddon&is:Lesser Demon']]),
    ...skill(NETHER, 'Upgrade1', (n) => [[n[0], 'onbar:Nether Step', DR]]),
  };

  // W4. Các đòn của từng skill: hit = % đòn chính; more = đòn phụ. t(khoá) = mô tả nhánh đã học ('' nếu chưa)
  const dealing = (txt) => N(txt, /dealing (?:up to )?([\d.]+)%/), deals = (txt) => N(txt, /deals? ([\d.]+)% damage/);
  const brim = (pct, count) => direct('Brimstone' + (count > 1 ? ` (${count})` : ''), pct, { part: 'Brimstone', type: 'Fire', count });
  // Eviscerate: Bleeding 12 giây, nhân tỉ lệ kích (trung bình). Aspect of Mutilation: không kích thì 30% trong 3 giây
  // Legion Fragment: skill Lesser Demon thêm tỉ lệ lên quái đang bị Eviscerate
  const evis = (e, chance, pct) => {
    const c = Math.min(1, chance + (e.mech(LEGION + '_C') && is(e, 'Lesser Demon') ? N(mechText(e, LEGION + '_C'), /gain a ([\d.]+)% chance/) / 100 : 0)), a = e.aspect('Aspect of Mutilation');
    return [dot(`Eviscerate (tỉ lệ ${Math.round(c * 1000) / 10}%)`, pct * c, 12, 'Physical'), a && dot('Aspect of Mutilation', pct * (1 - c) * N(plain(a.desc), /apply ([\d.]+)%/) / 100, 3, 'Physical')];
  };
  const chanceOf = (txt) => N(txt, /([\d.]+)% chance (?:per hit )?to Eviscerate/) / 100, evisPct = (txt) => N(txt, /to Eviscerate enemies for ([\d.]+)%/);
  const scale = (e) => { const b = N(plain(e.data.skills[e.id].desc), DMG); return b ? N(e.text(e.id), DMG) / b : 1; }; // đòn của cơ chế tăng theo rank skill
  const BASE = {
    [META]: (d, t) => ({ hit: t('UpgradeB') || t('UpgradeC') ? 0 : deals(d) }),
    [BOMB]: (d, t) => {
      const c = t('UpgradeC');
      return c ? { hit: 0, more: [only('Cluster', N(c, /cluster of (\d+)/), N(c, /each deal ([\d.]+)%/), { main: false })] }
        : { hit: N(d, DMG), more: [t('UpgradeA') && brim(deals(t('UpgradeA')), 1), t('UpgradeB') && direct('Demon Turret', dealing(t('UpgradeB').replace('each dealing', 'dealing')))] };
    },
    [SCREAM]: (d, t, e) => {
      const hit = t('Mod8') ? N(t('Mod8'), /take ([\d.]+)% damage/) : t('UpgradeB') ? deals(t('UpgradeB')) : N(d, DMG), a = t('UpgradeA');
      return { hit, more: [a && direct('Skull Splitter', e.wears('Elegy') && (t('Mod8') || t('UpgradeB')) ? hit : N(a, /deal ([\d.]+)%/))] };
    },
    [CHAINS]: (d, t) => {
      const sec = N(d, /for (\d+) seconds/), a = t('UpgradeA'), c = t('UpgradeC');
      return { hit: N(d, DMG), more: [direct(`Xích (${sec} giây)`, N(d, /take ([\d.]+)% damage per second/), { count: sec }), a && direct('Chain Burst', N(a, /for ([\d.]+)% damage/)), c && direct(`Chain Whips (${sec} giây)`, dealing(c), { count: sec })] };
    },
    [PRISON]: (d, t) => ({ hit: N(t('UpgradeB'), /take ([\d.]+)% damage/) }),
    [AEGROM]: (d, t, e) => {
      const cleave = dealing(d), n = e.wears("Ae'grom's Schism") ? 2 : 1;
      // Vile Child (không ghi trong mô tả): 65 / 75 và 15 / 75 của đòn cleave, theo công thức skill
      return { hit: cleave, more: [n > 1 && direct('Cleave (nửa thứ 2)', cleave), ...(e.mech(LEGION + '_A') ? [direct('Lesser Demon nổ', N(d, /explode all of your Lesser Demons, dealing ([\d.]+)%/))]
        : [direct('Phun Vile Child', cleave * 65 / 75), direct('Vile Child cào', cleave * 15 / 75)])] };
    },
    [LAALISH]: (d) => { const n = N(d, /Terror Realm for (\d+)/); return { hit: N(d, /bite them, dealing ([\d.]+)%/), more: [direct(`Terror Realm (${n} giây)`, N(d, /within Terror Realm, dealing ([\d.]+)%/), { count: n })] }; },
    [ABODIAN]: (d, t, e) => {
      const n = Math.floor(N(d, /Demonform for ([\d.]+) seconds/) / 0.5);
      return { hit: N(d, /Close to you, dealing ([\d.]+)%/), more: [direct(`Kéo lê (${n} lần)`, N(d, /behind you, dealing ([\d.]+)%/), { count: n }), direct('Đập đất khi xuống', N(d, /slams the ground, dealing ([\d.]+)%/)),
        e.mech(VANGUARD + '_A') && brim(N(d, /Brimstones launched deal ([\d.]+)%/), N(mechText(e, VANGUARD + '_A'), /and (\d+) when dismounting/))] };
    },
    [WRETCH]: (d, t, e) => {
      const a = t('UpgradeA'), c = t('UpgradeC');
      return { hit: c ? N(c, /take ([\d.]+)% damage/) : N(d, DMG), more: [a && direct('Death Saws', dealing(a)), a && evis(e, chanceOf(a), evisPct(a)), t('UpgradeB') && direct('Nổ khi chết', dealing(t('UpgradeB'))), t('Upgrade3') && direct('Enrage', N(t('Upgrade3'), /taking ([\d.]+)% damage/))].flat() };
    },
    [WALL]: (d, t, e) => ({ hit: dealing(d) * wallCount(e) }),
    [BOMBARD]: (d, t, e) => {
      const n = N(d, /Smash down (\d+)/) + (t('UpgradeA') ? N(t('UpgradeA'), /up to (\d+) additional/) : 0) + (t('Upgrade2') ? 1 : 0), one = N(d, DMG), b = t('UpgradeB'), u = e.unique('The Blade of Sight Aflame');
      return { hit: 0, more: [only('Quỷ ném xuống', n, one), b && direct('Mangled Demon (trung bình)', dealing(b) * N(b, /has a ([\d.]+)% chance/) / 100), u && direct('Lesser Demon nổ', one * N(plain(u.desc), /for ([\d.]+)%/) / 100)] };
    },
    [GRASP]: (d, t, e) => { const hit = t('Mod1') ? dealing(t('Mod1')) : N(d, DMG); return { hit, more: [e.wears('Hecaton Chasm') && direct('5 bàn tay thêm', hit, { count: 5 })] }; },
    [RAMPAGE]: (d, t, e) => {
      const leap = t('Mod0'), titan = t('Mod1'), two = t('UpgradeA') ? 2 : 1;
      if (leap) return { hit: dealing(leap) };
      if (titan) return { hit: deals(titan), more: [direct('Nhảy (Recast)', N(titan, /battlefield, dealing ([\d.]+)%/))] };
      return { hit: N(d, DMG), more: [two > 1 && direct('Shockwave', N(d, DMG)), ...evis(e, t('Upgrade3') && e.ctx.elite !== false ? 1 : chanceOf(d), evisPct(d) * two)] };
    },
    [BREATH]: (d, t) => {
      const b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: t('Mod0') ? dealing(t('Mod0')) : N(d, DMG), more: [c && direct('Abyssal Torrent (3 phát)', N(c, /times for ([\d.]+)%/), { count: N(c, /blast enemies (\d+) times/) }), b && direct('Explosive Death', dealing(b), { part: 'Explosive Death' })] };
    },
    [EYE]: (d, t, e) => { const hit = t('Mod4') ? dealing(t('Mod4')) : t('UpgradeB') ? N(t('UpgradeB'), /deal ([\d.]+)%/) : dealing(d); return { hit, more: [e.wears('Seal of the Ophanim') && direct('Mắt thêm', hit)] }; },
    [APOC]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: c ? N(c, /each deal ([\d.]+)%/) : N(d, DMG), more: [a && brim(N(a, /which deal ([\d.]+)%/), 1), b && direct('Annihilation (200 stack)', deals(b), { part: 'Annihilation' })] };
    },
    [FRACTURE]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (b) return { hit: 0, more: [only('Brimstone', N(b, /into (\d+) Brimstones/), deals(b), { main: false, part: 'Brimstone', type: 'Fire' })] };
      const hit = c ? dealing(c) : N(d, DMG), n = N(d, /up to (\d+) more times/) + (t('Upgrade4') ? 1 : 0);
      return { hit, more: [direct(`Nổ lại (${n} lần)`, hit, { count: n }), a && direct('Lava Fissures', N(a, /for ([\d.]+)% damage/))] };
    },
    [SWARM]: (d, t) => ({ hit: N(d, /deals ([\d.]+)% damage/), more: [direct('Cắn', t('UpgradeC') ? dealing(t('UpgradeC')) : t('Mod5') ? dealing(t('Mod5')) : N(d, /deals ([\d.]+)% damage per bite/), { main: true })] }),
    [DOOM]: (d, t, e) => {
      const hit = N(d, DMG), c = t('UpgradeC'), u = e.unique('Cowl of Malefic Torment');
      return { hit, more: [c && direct('Hex hết hạn', deals(c)), t('Upgrade4') && direct('Echo', hit * N(t('Upgrade4'), /echoes ([\d.]+)%/) / 100), u && direct('Doom mỗi giây (Cowl)', hit * N(plain(u.desc), /dealing ([\d.]+)%/) / 100)] };
    },
    [CLAWS]: (d, t, e) => {
      const n = N(d, /forth (\d+)/), one = N(d, DMG), a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: dealing(c), more: evis(e, N(c, /up to \+?([\d.]+)%/) / 100, evisPct(c)) };
      if (b) return { hit: 0, more: [only('Vuốt', n, dealing(b.replace('each dealing', 'dealing')))] };
      if (!a) return { hit: 0, more: [only('Vuốt', n, one)] };
      const step = N(a, /deals ([\d.]+)%/) / 100, all = n + N(a, /out (\d+) additional/); // 4 lượt, lượt sau hơn lượt trước 30%
      return { hit: 0, more: [only('Vuốt, trung bình 4 lượt', all, one * (4 + 6 * step) / 4)] };
    },
    [CHAOS]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: N(d, DMG), more: [a && direct('Diabolic Rebuke', N(a, /deal ([\d.]+)%/)), b && direct('Lesser Demon nổ', N(b, /for ([\d.]+)% damage/)), c && direct('Smoke Tendril (2)', N(c, /deal ([\d.]+)%/), { count: N(c, /out (\d+) tendrils/) })] };
    },
    [SUBVERSION]: (d, t) => ({ hit: N(t('UpgradeC'), /periodically deal ([\d.]+)%/), more: [t('UpgradeC') && brim(N(t('UpgradeC'), /Brimstones which deal ([\d.]+)%/) * N(t('UpgradeC'), /have a ([\d.]+)% chance/) / 100, 1)] }),
    [SUMMONS]: (d, t) => {
      const b = t('UpgradeB');
      return b ? { hit: dealing(b), more: [direct('Bloodstar khi quái đánh', N(b, /additional ([\d.]+)% damage/))] } : { hit: t('UpgradeC') ? 0 : dealing(d) };
    },
    [FALLEN]: (d, t) => {
      const a = t('UpgradeA'), c = t('UpgradeC');
      if (a) return { hit: deals(a), more: [direct('Mini Lunatic (3)', N(a, /each deal ([\d.]+)%/), { count: N(a, /into (\d+) Mini/) })] };
      return { hit: c ? N(c, /which deal ([\d.]+)%/) * N(c, /up to (\d+) Fallen/) : N(d, DMG) };
    },
    [STING]: (d, t, e) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC'), one = N(d, DMG), n = a ? N(a, /up to (\d+) total/) : 1, ch = chanceOf(d) * (t('Upgrade3') ? 1 + N(t('Upgrade3'), /has ([\d.]+)%/) / 100 : 1);
      return { hit: one * n * (c ? 0.75 : 1), more: [b && direct('Tail Spikes', dealing(b)), c && direct('Cleave (đòn thứ 4, trung bình)', N(c, /for ([\d.]+)% damage/) / 4), ...evis(e, ch, evisPct(d) * n)] };
    },
    [FIEND]: (d, t) => { const m = t('Mod4') || t('Mod5'); return { hit: m ? N(m, /attacks for ([\d.]+)%/) : dealing(d), more: [t('Mod5') && direct('Colossus Smash (Recast)', N(t('Mod5'), /explodes for ([\d.]+)%/))] }; },
  };
  // Vanguard Shard: Archfiend trong Demonform gọi thêm quỷ. [nhãn, mẫu số %, số lượng]
  const EXTRA = { [RAMPAGE]: ['Brute', /swipes at enemies, dealing ([\d.]+)%/, 1], [BREATH]: ['Đầu quỷ', /spews flames, dealing ([\d.]+)%/, 1], [GRASP]: ['2 bàn tay thêm', /each deal ([\d.]+)%/, 2], [EYE]: ['Mắt thêm', /blasts enemies, dealing ([\d.]+)%/, 1] };
  const PARTS = Object.fromEntries(Object.entries(BASE).map(([id, f]) => [id, (d, t, e) => {
    const r = f(d, t, e), more = (r.more || []).flat().filter(Boolean), x = EXTRA[id], lava = e.aspect('Aspect of Lava'), tags = tagsOf(e, id);
    if (x && e.mech(VANGUARD) && demonform(e)) more.push(direct(x[0] + ' (Vanguard Shard)', N(mechText(e, VANGUARD), x[1]) * scale(e), { count: x[2] }));
    if (lava) more.filter((q) => q.part === 'Brimstone').forEach((q) => more.push(dot('Aspect of Lava', q.pct * (q.count || 1) * N(plain(lava.desc), /dealing ([\d.]+)%/) / 100, 5, 'Fire', { part: 'Brimstone' })));
    if ((r.hit || more.length) && e.mech(RITUALIST + '_C') && tags.includes('Occult') && tags.includes('Abyss') && volatile(e)) more.push(direct('Volatile Explosion', N(mechText(e, RITUALIST + '_C'), /dealing ([\d.]+)%/) * pot(e) * scale(e)));
    return { hit: r.hit, more };
  }]));

  // hệ damage; nhánh đổi hệ
  const TYPES = {
    [META]: { base: 'Fire', UpgradeC: 'Shadow' }, [BOMB]: { base: 'Fire', UpgradeC: 'Shadow' }, [SCREAM]: { base: 'Fire', Mod8: 'Shadow' }, [CHAINS]: { base: 'Shadow', UpgradeC: 'Fire' }, [PRISON]: { base: 'Shadow', UpgradeC: 'Fire' },
    [LAALISH]: 'Shadow', [ABODIAN]: 'Fire', [WRETCH]: { UpgradeC: 'Shadow' }, [BOMBARD]: { UpgradeC: 'Fire' }, [GRASP]: { base: 'Fire', Mod1: 'Shadow' }, [RAMPAGE]: { Mod0: 'Fire', Mod1: 'Shadow' }, [BREATH]: { base: 'Fire', UpgradeC: 'Shadow' },
    [EYE]: { base: 'Shadow', Mod4: 'Fire' }, [APOC]: { base: 'Fire', UpgradeC: 'Shadow' }, [FRACTURE]: { base: 'Fire', UpgradeC: 'Shadow' }, [SWARM]: { base: 'Shadow', UpgradeC: 'Fire' }, [DOOM]: { base: 'Shadow', UpgradeC: 'Fire' },
    [CLAWS]: { base: 'Shadow', UpgradeC: 'Physical' }, [CHAOS]: { base: 'Fire', UpgradeC: 'Shadow' }, [SUBVERSION]: { base: 'Shadow', UpgradeC: 'Fire' }, [SUMMONS]: { UpgradeB: 'Shadow' }, [FALLEN]: { UpgradeB: 'Fire', UpgradeC: 'Shadow' },
    [STING]: { UpgradeC: 'Fire' }, [FIEND]: { Mod4: 'Fire', Mod5: 'Shadow' }, [NETHER]: 'Shadow',
  };

  // Nhánh miễn phí: [nguồn, skill, nhánh, điều kiện (trống = đang mang unique đó)]
  const lesser = (e) => !!owned(e, 'Infernal Homunculus');
  const FREE = [
    ['Scourge of Duriel', CHAINS, ['UpgradeB']], ['Elegy', SCREAM, ['UpgradeA']], ['Thrice-Woven Nightmare', SWARM, ['UpgradeB']], ["Kabraxis' Will", WALL, ['UpgradeA']], ['Sire of Sin', BREATH, ['UpgradeB']], ['Hellbrand Signet', CHAOS, ['UpgradeA']],
    ['Hand of Apotheosis', META, ['Upgrade1', 'Upgrade2', 'Upgrade3', 'Upgrade4'], (e) => !!owned(e, 'Hand of Apotheosis') && demonFrom(e).length > 0],
    ...[GRASP, RAMPAGE, BREATH, EYE].map((id) => ['Infernal Homunculus', id, ['Upgrade2'], lesser]),
    // Metamorphosis (trừ nhánh B / C): mọi skill Archfiend thành bản Demonform, khi chưa chọn nhánh chính khác
    ...Object.entries(FORM).map(([id, k]) => ['Metamorphosis', id, [k], (e) => e.onBar(META) && !picked(e, META, 'UpgradeB') && !picked(e, META, 'UpgradeC') && !pickedMain(e, id)]),
  ];

  const COND = {
    is: (e, a) => is(e, ...a),
    isnot: (e, a) => !!e.sk && !is(e, ...a),
    baris: (e, a) => a.some((x) => barHas(e, x).length > 0),
    demonform, shadowform, hex: hexed, volatile: empowered, volstate: volatile,
    noform: (e) => !demonform(e),
    meta: metaUp,
    brim: brimBar,
    bombs: (e) => e.ctx.part === 'Brimstone' || (!!e.sk && e.sk.id === BOMB),
    debuff: (e) => !!e.ctx.vuln || hexed(e),
    weak: (e) => onlyIf(e, PRISON, 'Upgrade1') || onlyIf(e, EYE, 'Mod4') || onlyIf(e, SUMMONS, 'UpgradeB') || e.onBar(LAALISH),
    evis: (e) => e.bar.some((id) => tagsOf(e, id).includes('Eviscerate') || !!(id === WRETCH && e.mod(id, 'UpgradeA'))),
    shard: (e, [x]) => e.mech(M + x) || horazon(e),
    spend: (e) => barHas(e, 'Summon').some((id) => /Dominance Cost/.test(e.text(id))),
    domcost: (e) => !!e.sk && /Dominance Cost/.test(e.text(e.sk.id)),
    wrathcost: (e) => !!e.sk && /Wrath Cost/.test(e.text(e.sk.id)),
    // vệt của Sigil of Subversion / Blazing Scream: Shadow cho Abyss, Lava cho Hellfire
    trail: (e) => [[SUBVERSION, (id) => (e.mod(id, 'UpgradeC') ? 'Hellfire' : 'Abyss')], [SCREAM, (id) => (e.mod(id, 'Mod8') ? 'Abyss' : 'Hellfire')]].some(([id, f]) => e.onBar(id) && is(e, f(id))),
  };
  const COND_LABEL = {
    is: (a) => 'skill ' + a, isnot: (a) => 'không ' + a, baris: (a) => 'bar có skill ' + a, demonform: 'Demonform', noform: 'ngoài Demonform', shadowform: 'Shadowform', hex: 'quái bị Hex', volatile: 'Hellfire có Volatility', volstate: 'có Volatility',
    meta: 'Metamorphosis', brim: 'bar có Brimstone', bombs: 'Brimstone / Molten Bomb', debuff: 'Hex / Vulnerable / Weakened', weak: 'quái bị Weakened', evis: 'bar có Eviscerate', shard: (a) => a + ' Shard', spend: 'bar có Summon tốn Dominance', domcost: 'skill tốn Dominance', wrathcost: 'skill tốn Wrath', trail: 'quái đứng trên vệt',
  };

  const TAGS = 'Occult|Abyss|Archfiend|Demonology|Hellfire|Sigil|Summon|Soul Shard|Lesser Demon|Greater Demon|Recast';
  const LINES = [
    [new RegExp(` (${TAGS})(?: Skill)? Damage$`), 'is:$1'], [/ Demonform Damage Bonus$/, 'demonform&is:Demonology'], [/ Damage while (?:in Shadowform|Shadowform is Active)$/, 'shadowform'], [/ Volatility Damage Bonus$/, 'volatile'],
    [/ Damage Reduction while in Demonform$/, 'demonform', DR], [/ Damage Reduction while in Shadowform$/, 'shadowform', DR], [/ Hex Damage Bonus$/, null, null], [/ Damage while Healthy$/, 'healthy'], [/ Damage to Weakened enemies\.?$/i, 'weak'], [/ Soul Shard Skill Cost Reduction$/, 'is:Soul Shard', COST],
  ];
  const GLYPH = [
    [/per stack/, 'op'], [/Bleeding targets/, 'evis'], [/while Healthy/, 'healthy'], [/empowered by Volatility/, 'volatile'], [/Demonform damage bonus/, 'demonform&is:Demonology'], [/Hex damage bonus/, 'other'], // vào hệ số Hex
    ...['Occult', 'Hellfire', 'Abyss', 'Demonology', 'Archfiend'].map((x) => [new RegExp(`with ${x} Skills`), 'is:' + x]),
  ];

  const K = P.CLASS.warlock = define({
    name: 'Warlock',
    mainStat: 'wil',
    mainStatRate: 0.001625,
    baseStats: { str: 80, dex: 80, int: 90, wil: 110 },
    resource: { name: 'Wrath', base: 100, regen: 10 }, resourceExtra,
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      'glyph:Unbound+': (x, B) => [[x(/gain ([\d.]+)% increased Wrath/) / 100, null, B.RI]],
      'Warlock_TailWhip:Upgrade2': (x, B) => [[x(/up to ([\d.]+)%/) / 100, 'onbar:Hellion Sting', B.RI]],
    },
    tags: ['Defensive', 'Archfiend', 'Sigil', 'Soul Shard', 'Occult', 'Abyss', 'Hellfire', 'Demonology', 'Lesser Demon', 'Greater Demon', 'Summon', 'Recast', 'Mobility', 'Channeled'],
    FX, PARTS, TYPES, FREE, COND, COND_LABEL, LINES, GLYPH,

    dropTags: Object.fromEntries(Object.entries(TAG).map(([id, m]) => [id, Object.fromEntries(Object.entries(m).map(([k, x]) => [k, x[1] || []]))])),
    // skill của Soul Shard: không có trên cây, có sẵn khi chọn Shard (đủ 5 món Chains of Horazon: cả 4)
    grantedSkills: { [AEGROM]: LEGION, [ABODIAN]: VANGUARD, [LAALISH]: MASTERMIND, [VALLOCH]: RITUALIST },
    grantedAll: (count) => count('Chains of Horazon') >= 5,
    extraTags(e, s) {
      const out = [...(SUMMON.includes(s.id) ? ['Summon'] : []), ...(s.id === META ? ['Archfiend'] : []), ...branch(e, s.id, 0)], add = (id, ok, ...t) => { if (s.id === id && ok()) out.push(...t); };
      add(CHAINS, () => e.wears('Scourge of Duriel'), 'Demonology', 'Greater Demon');
      add(SCREAM, () => e.wears('Elegy'), 'Archfiend');
      add(LAALISH, () => rictus(e), 'Ultimate');
      add(APOC, () => e.wears('Hands of the Worldbreaker'), 'Sigil');
      add(SUMMONS, () => e.wears('The Fecund Seal'), 'Occult');
      add(VALLOCH, () => e.mech(RITUALIST + '_C'), 'Abyss', 'Hellfire');
      if (FORM[s.id] && e.mod(s.id, FORM[s.id]) && owned(e, 'Anathema of the Primes')) out.push('Core');
      return out;
    },
    // damage tính từ sát thương trực tiếp đã gây ra (không nhân lại các rổ)
    fromHit(e) {
      const out = [];
      if (e.mech(VANGUARD + '_C') && is(e, 'Hellfire') && volatile(e) && demonform(e)) out.push({ label: 'Vanguard Shard: toả lửa', pct: N(mechText(e, VANGUARD + '_C'), /dealing ([\d.]+)% of that/), sec: 2, type: 'Fire' });
      if (e.mech(RITUALIST + '_A') && is(e, 'Occult') && is(e, 'Abyss') && hexed(e)) out.push({ label: 'Ritualist Shard: Echo khi đủ 4 Hex', pct: N(mechText(e, RITUALIST + '_A'), /stacks, ([\d.]+)% of the/) * pot(e), type: 'Shadow' });
      return out;
    },
    // trạng thái của class: 1 dòng mỗi trạng thái, key trùng với state() để bật / tắt tay
    sources(e) {
      const from = (f) => { const l = f(e); return l.length ? l.join(', ') : 'build chưa có nguồn'; }, row = (key, label, text, bucket, cond, dyn, value = 0) => ({ key, src: 'Buff', label, text, bucket, value, cond, ...(dyn ? { dyn } : null) });
      return [
        row('demonform', `Demonform (${from(demonFrom)})`, '+30% Demonology Skill damage, +20% Maximum Life', 'dmg_add_list', 'demonform', (x) => (is(x, 'Demonology') ? 0.3 : 0)),
        row('demonform:life', 'Demonform', '+20% Maximum Life', LIFE, 'demonform', null, 0.2),
        row('volatility', `Volatility (${from(volFrom)})`, 'Hellfire Skill được empower: +50% damage', 'dmg_add_list', alwaysVol(e) ? 'volatile' : 'volstate', (x) => (is(x, 'Hellfire') ? 0.5 : 0)),
        row('hex', `Hex (${hexStacks(e)} stack · ${from(hexFrom)})`, 'Mỗi stack: Abyss Skill damage +15%[x] (cộng Hex Damage Bonus) × phần máu quái đã mất', 'misc_mult_list', 'hex', (x) => (is(x, 'Abyss') ? hexBonus(x) * hexStacks(x) * missing(x) : 0)),
      ];
    },
  });
  // "While standing still, you deal N%[x] increased damage" (seal)
  const line = K.line;
  K.line = (t, pct) => (/^While standing still, you deal [\d.]+%\[x\]/.test(t) ? [{ bucket: 'misc_mult_list', value: pct, cond: null }] : line(t, pct));
})(window.P);
