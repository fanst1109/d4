/* classes/necromancer.js — mọi thứ RIÊNG của Necromancer. Công thức: data/formula/FORMULA-necromancer.md (đối chiếu hàm tính của maxroll).
 * Khung chung: js/classes/kit.js. `e` = P.calc.classEnv(): build + skill đang tính.
 */
(function (P) {
  'use strict';
  const { kit } = P, { N, direct, one, dot, DMG, AS, CS, CRIT, CC, DR, ADD, LIFE, COST } = kit;
  const S = 'Necromancer_', RIFT = 'X1_Necromancer_Ultimate4';
  const WARRIOR = S + 'SkeletonWarrior', MAGE = S + 'SkeletonMage', GOLEM = S + 'Golem', ARMY = S + 'ArmyoftheDead', SURGE = S + 'BloodSurge', CE = S + 'CorpseExplosion', DECREPIFY = S + 'Decrepify';
  const TARGETS = 10; // "mỗi quái…" không ghi mức tối đa: tính 10 quái (mức cao nhất của maxroll)

  // --- N1. Tag của skill sau nhánh đã học: [tag thêm, tag bỏ] ("becomes a …" = đổi, "is also a …" = thêm) ---
  const RETAG = {
    [S + 'Blight']: { Mod3: ['Blood', 'Darkness'] },
    [S + 'BloodLance']: { Mod3: ['Darkness', 'Blood'] },
    [S + 'BloodMist']: { Mod2: ['Mobility'], Mod3: ['Darkness', 'Blood'] },
    [SURGE]: { Mod3: ['Bone', 'Blood'] },
    [S + 'BloodWave']: { Mod5: ['Darkness', 'Blood'], Mod6: ['Core', 'Ultimate'] },
    [S + 'BonePrison']: { Mod3: ['Darkness', 'Bone'], Mod4: ['Blood', 'Bone'] },
    [S + 'BoneSpear']: { Mod1: ['Blood', 'Bone'], Mod4: ['Darkness', 'Bone'] },
    [S + 'BoneSpirit']: { Mod1: ['Darkness', 'Bone'], Upgrade2: ['Core'] },
    [S + 'BoneSplinters']: { Mod2: ['Blood', 'Bone'], Mod4: ['Darkness', 'Bone'] },
    [S + 'BoneStorm']: { Mod10: ['Darkness', 'Bone'] },
    [CE]: { Mod1: ['Darkness'], Mod3: ['Bone'] },
    [S + 'Decompose']: { Mod3: ['Bone', 'Darkness'] },
    [DECREPIFY]: { Mod1: ['Blood'] },
    [S + 'Hemorrhage']: { Mod3: ['Darkness', 'Blood'] },
    [S + 'IronMaiden']: { Mod2: ['Darkness'], Mod3: ['Blood'] },
    [S + 'Reap']: { Mod2: ['Blood', 'Darkness'] },
    [S + 'Sever']: { Mod2: ['Mobility'] },
    [MAGE]: { Mod27: ['Corpse'] },
  };
  const TYPE_TAG = { Skirmisher: 'Bone', Defender: 'Blood', Reaper: 'Darkness', Shadow: 'Darkness', Cold: 'Darkness', Sacrifice: 'Bone', Bone: 'Bone', Blood: 'Blood', Iron: 'Darkness' };
  const retags = (e, s) => Object.entries(RETAG[s.id] || {}).filter(([k]) => e.mod(s.id, k)).map(([, x]) => x);
  function addedTags(e, s) {
    const out = retags(e, s).map((x) => x[0]);
    if ([WARRIOR, MAGE, GOLEM].includes(s.id)) out.push('Minion', 'Summon', TYPE_TAG[e.minionType(s.id)]);
    if (s.id === ARMY) out.push('Summon');
    if (s.id === WARRIOR) out.push('Corpse');
    if (s.id === GOLEM) out.push('Macabre');
    if (s.id === S + 'BoneSpear' && e.wears("Indira's Memory")) out.push('Blood');
    if (s.id === S + 'BloodWave' && e.wears("Indira's Memory")) out.push('Bone');
    if (s.category === 'Ultimate' && !e.mod(s.id, 'Mod6') && e.setCount("Radament's Desecration", 5)) out.push('Macabre');
    return out;
  }
  function skillTags(e, s) {
    const added = addedTags(e, s), gone = retags(e, s).map((x) => x[1]).filter((t) => t && !added.includes(t));
    return [s.category, ...(s.tags || []), ...added].filter((t) => !gone.includes(t));
  }

  // --- N2. Book of the Dead ---
  const TYPES_OF = { [WARRIOR]: ['Skirmisher', 'Defender', 'Reaper'], [MAGE]: ['Shadow', 'Cold', 'Sacrifice'], [GOLEM]: ['Bone', 'Blood', 'Iron'] };
  const book = (e, g, up) => e.mech(`${g}_${e.minionType(g)}_Passive_${up}`);
  const sacrificed = (e, g) => book(e, g, 'Sacrifice'); // chọn Sacrifice: Warrior / Mage còn nửa số lượng, Golem giảm 50%[x] damage
  const sacBonus = (e) => 1 + aspectN(e, 'Sacrificial Aspect', /increased by ([\d.]+)%/) / 100;
  const active = (e, g) => e.onBar(g);
  const COUNT = {
    [WARRIOR]: (e) => 4 + (e.minionType(WARRIOR) === 'Skirmisher' && book(e, WARRIOR, 'UpgradeA') ? 2 : 0) + (e.mod(WARRIOR, 'Mod26') ? 3 : 0) + (e.wears('The Undercrown') ? 4 : 0) + (e.wears('Deathgrip') ? 1 : 0),
    [MAGE]: (e) => 3 + (e.mod(MAGE, 'Mod26') ? 2 : 0) + (e.wears('The Undercrown') ? 4 : 0) + (e.wears('The Hand of Naz') ? 1 : 0),
    [GOLEM]: (e) => (e.mod(GOLEM, 'Mod4') ? 3 : 1),
  };
  const minions = (e, groups = [WARRIOR, MAGE, GOLEM]) => groups.reduce((a, g) => a + (active(e, g) ? (g !== GOLEM && sacrificed(e, g) ? Math.floor(COUNT[g](e) / 2) : COUNT[g](e)) : 0), 0);

  // --- chỉ số suy ra từ build ---
  const plainOf = (p) => (p ? P.plain(p.desc).replace(/,(?=\d)/g, '') : '');
  const aspectN = (e, name, re) => { const p = e.aspect(name); return p ? N(plainOf(p), re) * (p.k || 1) : 0; };
  const uniqueN = (e, name, re) => N(plainOf(e.unique(name) || e.unique(name + ' (Crucible)')), re);
  const hasNode = (e, name) => ((e.v.paragon || {}).boards || []).some((b) => { const def = e.data.paragon.boards[b.id]; return def && (b.alloc || []).some((i) => (e.data.paragon.nodes[def.cells[i]] || {}).name === name); });
  const sumRaw = (e, re) => e.raw.reduce((a, r) => { const m = String(r.text).match(re); return a + (m ? +m[1] : 0); }, 0);
  const maxEssence = (e) => e.maxResource;
  const resourceExtra = (e) => [
    ['Skeleton Mage (Shadow, Sacrifice)', e.minionType(MAGE) === 'Shadow' && sacrificed(e, MAGE) ? 40 * sacBonus(e) : 0], ['Bone Graft', hasNode(e, 'Bone Graft') ? 10 : 0],
    ['Requiem Aspect', aspectN(e, 'Requiem Aspect', /gain ([\d.]+) Maximum/) * minions(e)], ['Bone Spirit — Maximum Essence', e.onBar(S + 'BoneSpirit') && e.mod(S + 'BoneSpirit', 'Upgrade4') ? 20 : 0],
  ];
  const maxFerocity = (e) => P.calc.stackMax(e, 'Ferocity');
  // Attack Speed + Cast Speed của Minion (node Cult Leader)
  function minionSpeed(e) {
    const g = e.sk ? e.sk.id : null, mod = (id, k, re) => (e.onBar(id) ? N(e.mod(id, k), re) : 0);
    return (sumRaw(e, /^\+?([\d.]+)% (?:(?:Minion|Summon) )?Attack Speed$/) + aspectN(e, 'Aspect of Frenzied Onslaught', /gain \+?([\d.]+)%/) + uniqueN(e, 'Pact of Bone', /gain \+?([\d.]+)%/)
      + (e.wears('Accelerating Aspect') && e.bar.some((id) => skillTags(e, e.data.skills[id]).includes('Core')) ? aspectN(e, 'Accelerating Aspect', /by \+?([\d.]+)%/) : 0)
      + (e.setCount("Rathma's Waking Touch", 5) && e.onBar(ARMY) ? 25 : 0)
      + (e.minionType(WARRIOR) === 'Skirmisher' && sacrificed(e, WARRIOR) ? 10 * sacBonus(e) : 0) + (e.minionType(GOLEM) === 'Bone' && sacrificed(e, GOLEM) ? 10 * sacBonus(e) : 0)
      + mod(DECREPIFY, 'Mod3', /them ([\d.]+)%/) + (g === GOLEM ? mod(GOLEM, 'Mod4', /gain \+?([\d.]+)%/) : active(e, GOLEM) ? mod(GOLEM, 'Mod6', /by ([\d.]+)%/) : 0)) / 100;
  }
  const cursed = (e) => e.onBar(S + 'IronMaiden') || (e.onBar(DECREPIFY) && !e.mod(DECREPIFY, 'Mod3')) || ['Aspect of the Cursed Aura', 'Omen of Pain', 'Blood Moon Breeches'].some(e.wears) || e.setCount("Radament's Desecration", 3);
  const usesCorpse = (e) => ['The Mortacrux', "Indira's Memory", 'Sanguivor, Blade of Zir'].some(e.wears)
    || e.bar.some((id) => id === WARRIOR ? active(e, id) : e.data.skills[id].category === 'Corpse' || e.modKeys(id).some((k) => /(?:consumes?|requires) [^.]*corpse/i.test(e.mod(id, k))));

  // --- N4. Hiệu ứng (bảng FX: xem js/classes/README.md) ---
  const MIN = 'part:Minion', SUM = 'part:Minion,Volatile', DG = 'part:Desecrated Ground', SC = 'types:Shadow,Cold';
  const FX = {
    // cơ chế class
    [`mech:${WARRIOR}_Skirmisher_Passive_UpgradeB`]: () => [],
    [`mech:${WARRIOR}_Skirmisher_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), null, CC], [(e) => n[1] * sacBonus(e), null, AS]],
    [`mech:${WARRIOR}_Reaper_Passive_UpgradeB`]: (n) => [[n[0], 'skill:Skeleton Warrior']],
    [`mech:${WARRIOR}_Reaper_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), 'sk:Core']],
    [`mech:${MAGE}_Cold_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), null, DR]],
    [`mech:${MAGE}_Sacrifice_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), 'op']],
    [`mech:${GOLEM}_Bone_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), null, AS], [-n[1], 'skill:Golem']],
    [`mech:${GOLEM}_Blood_Passive_UpgradeA`]: (n) => [[(e) => Math.min(n[1] * minions(e, [WARRIOR, MAGE]), n[3]), 'skill:Golem']],
    [`mech:${GOLEM}_Blood_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), null, LIFE], [-n[1], 'skill:Golem']],
    [`mech:${GOLEM}_Iron_Passive_Sacrifice`]: (n) => [[(e) => n[0] * sacBonus(e), 'crit', CRIT], [-n[1], 'skill:Golem']],
    // aspect riêng
    'Aspect of Ultimate Shadow': (n) => [[n[0], DG]],
    'Aspect of Debilitating Darkness': (n) => [[n[0], DG]],
    'Aspect of the Great Feast': (n) => [[n[0], SUM + '&minions', null, 'có Minion'], [n[1], 'nominions', null, 'không có Minion']],
    'Inspiring Leader Aspect': (n) => [[n[0], MIN + '&healthy', CC]],
    'Aspect of Frenzied Onslaught': (n) => [[n[0], SUM, AS]],
    'Aspect of Hewed Flesh': (n) => [[n[1], 'sk:Corpse']],
    'Splintering Aspect': (n) => [[n[0], 'sk:Bone&vuln']],
    "Bone Breaker's Aspect": (n) => [[n[0], 'sk:Bone']],
    'Aspect of the Void': (n) => [[n[0], 'sk:Darkness']],
    'Rotting Aspect': (n) => [[n[0], 'skill:Decompose&extra']],
    'Aspect of Coagulation': (n) => [[n[1], null, DR]],
    'Aspect of Coalesced Blood': (n) => [[n[0], 'sk:Blood&healthy']],
    'Aspect of Thickened Blood': (n) => [[n[0], 'sk:Blood']],
    'Necrotic Carapace Aspect': (n) => [[n[0], null, DR]],
    'Aspect of Gloom': (n) => [[n[0] * 4, 'sk:Darkness', null, '4 stacks']],
    'Aspect of Serration': (n) => [[n[0], 'serration', CC], [n[1], 'crit&serration', CRIT]],
    "Unyielding Commander's Aspect": (n) => [[n[1], SUM + '&onbar:Army of the Dead']],
    "Blood Getter's Aspect": (n) => [[(e) => n[0] * N(e.mod(WARRIOR, 'Mod28'), /Chance by \+?([\d.]+)%/) / 100, 'notpart:Minion&army:Warrior', CC, 'Skeleton Priest']],
    "Aspect of Death's Defense": (n) => [[n[0], null, LIFE]],
    'Aspect of Bursting Bones': (n) => [[(e) => n[0] * Math.min(maxEssence(e), 200), 'sk:Bone']],
    'Aspect of Terror': (n) => [[(e) => n[0] * ((e.ctx.cc ? 1 : 0) + (e.ctx.elite ? 1 : 0)), 'sk:Darkness', null, 'Crowd Controlled + Elite']],
    'Aspect of Crippling Darkness': (n) => [[n[0] * n[1], 'type:Shadow', null, 'trung bình']],
    'Aspect of Decay': (n) => [[n[0], 'dot&' + SC]],
    'Tides of Blood Aspect': (n) => [[(e) => n[0] * (e.ctx.healthy ? 2 : 1), 'sk:Blood&op']],
    "Aspect of Rathma's Chosen": (n) => [[n[0], 'sk:Blood', AS]],
    'Aspect of Untimely Death': (n) => [[n[1], 'sk:Blood']],
    'Aspect of Hardened Bones': (n) => [[n[0], null, DR]],
    'Aspect of Reanimation': (n) => [[n[0], SUM]],
    'Cadaverous Aspect': (n) => [[n[1], 'corpse', null, '5 stacks']],
    'Aspect of Rapid Ossification': (n) => [[n[0], 'sk:Bone']],
    'Aspect of Amplified Damage': (n) => [[n[0], 'cursed']],
    'Hellbent Commander Aspect': (n) => [[n[0], SUM]],
    'Aspect of Compound Fracture': (n) => [[n[0], 'sk:Bone']],
    'Aspect of Natural Selection': (n) => [[n[0], MIN + '&onetype']],
    // aspect chung
    'Accelerating Aspect': (n) => [[n[0], 'bar:Core', AS]],
    'Aspect of the Dark Dance': (n) => [[n[1], 'sk:Core']],
    'Aspect of Frozen Memories': (n) => [[n[0] * 3, 'type:Cold&cc', null, 'Frozen']],
    'Aspect of Biting Cold': (n) => [[n[0], 'type:Cold']],
    'Aspect of Piercing Cold': (n) => [[n[1], 'cc']],
    'Aspect of Accursed Touch': () => [],
    'Aspect of the Moonrise': (n) => [[n[0] * 5, 'bar:Basic', AS], [n[1], 'tags:Basic']],
    'Writhing Aspect': (n) => [[n[0] * 10, 'dot', null, '10 giây']],
    "Duelist's Aspect": (n) => [[n[0] * 10, 'onehand', null, '10 stacks']],
    'Encased Aspect': (n) => [[n[0] * 5, 'other', DR]],
    'Everliving Aspect': (n) => [[n[0] * 13, 'cc', DR]],
    'Aspect of Audacity': (n) => [[n[0], 'close', DR]],
    'Snowveiled Aspect': (n) => [[n[0], null, DR]],
    'Aspect of Heavenly Strength': (n) => [[n[0], 'twohand', DR]],
    'Aspect of Might': (n) => [[n[0], 'bar:Basic', DR]],
    'Aspect of Disobedience': (n) => [[n[0] * 30, null, DR]],
    "Aspect of Glynn's Anvil": (n) => [[n[1], null, DR]],
    // unique
    'Mace of King Leoric': (n) => [[n[0], 'skill:Golem&sacrificable']],
    'Black River': (n) => [[n[0] * 4, 'skill:Corpse Explosion', null, '4 Corpse thêm']],
    'Lidless Wall': (n) => [[(e) => Math.min(n[2] * (2 + [WARRIOR, MAGE, GOLEM].filter((g) => sacrificed(e, g)).length), n[3]), 'crit&onbar:Bone Storm', CRIT]],
    'The Gloom Ward': (n) => [[n[0] / 6, 'type:Shadow', null, 'Shadowblight, trung bình 6 đòn']],
    'Bloodless Scream': (n) => [[n[1], 'sk:Darkness&cc']],
    'Red Blessing': (n) => [[n[0], 'sk:Blood&op']],
    'Will of Rathma': (n) => [[n[0], 'afflicted']],
    'Howl from Below': (n) => [[n[0], 'skill:Corpse Explosion']],
    'The Hand of Naz': () => [], // nằm trong đòn shatter (PARTS)
    Deathgrip: (n) => [[n[0], 'skill:Skeleton Warrior'], [n[1], 'skill:Skeleton Warrior', null, 'ra lệnh']],
    "Gravewalker's Hand": (n) => [[(e) => Math.min(n[1] * maxEssence(e), n[2]), 'sk:Bone']],
    'Deathless Visage': (n) => [[n[1], 'crit&skill:Bone Spear', CRIT]], // echo ở PARTS
    "Deathspeaker's Pendant": (n) => [[n[2], 'part:Mini Nova']],
    'The Undercrown': (n) => [[n[0], SUM]],
    'Blood Moon Breeches': (n) => [[n[1], null, DR]],
    "Indira's Memory": (n) => [[n[0], 'sk:Blood&onbar:Blood Wave']],
    'Pact of Bone': (n) => [[n[0], SUM, AS], [n[0], SUM, CC], [n[1], SUM]],
    'Omen of Pain': (n) => [[n[0], 'close']],
    'The Mortacrux': (n) => [[n[0], 'sk:Core']],
    'Sanguivor, Blade of Zir': (n) => [[n[0] * 20, 'skill:Army of the Dead', null, '20 souls']],
    "The Butcher's Cleaver": () => [[1, 'injured', CC, 'chắc chắn Crit']],
    'Fists of Fate': (n) => [[(n[0] + n[1]) / 2 - 1, null, null, 'trung bình']],
    "Henri's Perquisition": (n) => [[(e) => Math.floor(P.calc.coreTotals(e.raw, 'necromancer').Dexterity * n[0]), null, 'main_stat']],
    'Blood-Mad Idol': (n) => [[0.25 + n[1], null, null, 'Berserking']],
    'Wendigo Brand': (n) => [[n[0], 'other']],
    Soulbrand: (n) => [[n[1], null, DR]],
    "Tyrael's Might": (n) => [[n[0], null, DR]],
    // node Legendary
    'node:Cult Leader': (n) => [[(e) => n[0] * Math.min(Math.floor(minionSpeed(e) / n[1] + 1e-6), n[2] / n[1]), MIN]],
    'node:Hulking Monstrosity': (n) => [[n[1], 'skill:Golem'], [n[2], 'skill:Golem&sac:Warrior', null, 'Sacrifice Warrior'], [n[2], 'skill:Golem&sac:Mage', null, 'Sacrifice Mage']],
    'node:Scent of Death': (n) => [[n[0], null, DR], [n[1]]],
    'node:Flesh-eater': (n) => [[n[0], 'corpse']],
    'node:Bloodbath': (n) => [[n[0], 'op'], [n[1], 'op', null, 'vừa thêm / mất stack']],
    'node:Blood Begets Blood': (n) => [[n[1], 'orb', null, '5 stacks']],
    'node:Wither': (n) => [[n[0] * n[1], SC, null, 'trung bình']],
    'node:Bone Graft': (n) => [[n[0], 'sk:Bone']],
    'node:Frailty': (n) => [[n[0], 'cursed']],
    // glyph
    'glyph:Imbiber': (n) => [[n[n.length - 1], 'healthy']],
    'glyph:Imbiber+': (n) => [[n[2]]],
    'glyph:Territorial+': (n) => [[n[0], 'close', DR]],
    'glyph:Undaunted+': (n) => [[n[0], null, DR]],
    'glyph:Warrior+': (n) => [[n[0], SUM]],
    'glyph:Mage+': (n) => [[n[0], SUM]],
    'glyph:Golem+': (n) => [[n[0], 'skill:Golem']],
    'glyph:Gravekeeper': (n) => [[n[n.length - 1], 'hi']],
    'glyph:Gravekeeper+': (n) => [[n[1]]],
    'glyph:Essence+': (n) => [[n[0], 'crit&nothealthy', CRIT]],
    'glyph:Sacrificial+': (n) => [[n[0], 'nominions']],
    'glyph:Blood-drinker+': (n) => [[n[1], 'sk:Blood']],
    'glyph:Deadraiser+': (n) => [[n[1], 'summons', null, '15 stacks']],
    'glyph:Amplify+': (n) => [[n[0], 'cursed']],
    'glyph:Scourge+': (n) => [[n[0], 'corrupted']],
    'glyph:Exploit+': (n) => [[n[1], 'vuln', null, '10 stacks']],
    'glyph:Exhumation': (n) => [[n[n.length - 1], 'healthy']],
    'glyph:Exhumation+': (n) => [[n[0], 'corpse', DR]],
    'glyph:Desecration': (n) => [[n[n.length - 1], DG]],
    'glyph:Desecration+': (n) => [[n[0], 'type:Shadow&has:Desecrated Ground']],
    // bonus set
    "set:Radament's Desecration:2": (n) => [[n[1], 'sk:Profane,Macabre'], [n[0], 'sk:Profane,Macabre', COST]],
    "set:Radament's Desecration:3": (n) => [[n[0], null, DR]],
    "set:Radament's Desecration:5": (n) => [[n[0], 'sk:Profane,Macabre']],
    'set:Art of the Bone Weaver:2': (n) => [[n[0], 'bar:Bone', CC, 'Quintessence'], [n[1], 'crit&bar:Bone', CRIT, 'Quintessence']],
    'set:Art of the Bone Weaver:3': (n) => [[n[0], 'bar:Bone', DR]],
    'set:Art of the Bone Weaver:5': (n) => [[n[1], 'sk:Bone']],
    'set:Word of the Blood Binder:2': (n) => [[n[1], 'sk:Blood']],
    'set:Word of the Blood Binder:3': (n) => [[n[0], null, LIFE]],
    'set:Word of the Blood Binder:5': (n) => [[n[1], 'sk:Blood'], [1, 'sk:Blood&sk:Basic,Core,Ultimate', null, 'kích hoạt 2 lần']],
    'set:Peace of the Black Shroud:2': (n) => [[n[0], 'sk:Darkness', null, 'Corrupting / Frostbite thêm']],
    'set:Peace of the Black Shroud:3': (n) => [[n[0], 'corrupted', DR]],
    'set:Peace of the Black Shroud:5': (n) => [[n[0], SC], [n[2], 'other', null, 'Corrupted quá số máu còn lại']],
    "set:Rathma's Waking Touch:2": (n) => [[n[0], SUM]],
    "set:Rathma's Waking Touch:5": (n) => [[n[0], SUM], [n[2], MIN + '&onbar:Army of the Dead', AS]],
    // nhánh skill
    [ARMY + ':Upgrade1']: (n) => [[(e) => n[0] * minions(e), 'skill:Army of the Dead']],
    [ARMY + ':Mod3']: (n) => [[n[1], MIN + '&onbar:Army of the Dead']],
    [ARMY + ':Mod4']: (n) => [[n[1], 'skill:Army of the Dead', null, '30 stacks']],
    [S + 'Blight:Mod0']: (n) => [[n[0], 'skill:Blight&elite', null, 'Boss']],
    [S + 'Blight:Upgrade1']: (n) => [[n[0], 'skill:Blight&part:Defiled Area']],
    [S + 'BloodLance:Mod2']: (n) => [[n[0] * TARGETS, 'skill:Blood Lance', null, TARGETS + ' quái bị lance'], [n[1], 'skill:Blood Lance', null, 'quái đầu tiên']],
    [S + 'BloodMist:Upgrade1']: (n) => [[n[0], 'onbar:Blood Mist', CC]],
    [SURGE + ':Mod2']: (n) => [[n[2], 'skill:Blood Surge&part:Minion Nova']],
    [SURGE + ':Upgrade4']: (n) => [[n[1], 'skill:Blood Surge&op2']],
    [S + 'BloodWave:Upgrade2']: (n) => [[n[0], 'onbar:Blood Wave', DR]],
    [S + 'BonePrison:Mod4']: (n) => [[n[0], 'onbar:Bone Prison', CS]],
    [S + 'BoneSpear:Upgrade3']: (n) => [[n[0], 'skill:Bone Spear', CC]],
    [S + 'BoneSpear:Upgrade4']: (n) => [[n[1], 'crit&skill:Bone Spear', CRIT, '8 Resolve']],
    [S + 'BoneSpirit:Upgrade2']: (n) => [[(e) => n[0] * maxEssence(e), 'skill:Bone Spirit', null, 'tiêu hết Essence']],
    [S + 'BoneSpirit:Upgrade3']: (n) => [[n[1], 'skill:Bone Spirit', null, '3 stacks']],
    [S + 'BoneStorm:Upgrade1']: (n) => [[n[0], 'onbar:Bone Storm', DR]],
    [S + 'BoneStorm:Mod9']: (n) => [[n[0], 'onbar:Bone Storm', CC], [n[0], 'onbar:Bone Storm', CS]],
    [CE + ':Mod2']: (n) => [[n[1], 'skill:Corpse Explosion']],
    [S + 'CorpseTendrils:Upgrade1']: (n) => [[n[0], 'onbar:Corpse Tendrils', CC]],
    [DECREPIFY + ':Upgrade1']: (n) => [[n[0], 'onbar:Decrepify', CC]],
    [DECREPIFY + ':Mod3']: (n) => [[n[0], MIN + '&onbar:Decrepify', CS]],
    [GOLEM + ':Mod4']: (n) => [[n[1], 'skill:Golem', AS]],
    [GOLEM + ':Mod6']: (n) => [[n[0], MIN + '&notskill:Golem&army:Golem', CS]],
    [S + 'Reap:Upgrade1']: (n) => [[n[0], 'skill:Reap', CC]],
    [S + 'Sever:Upgrade1']: (n) => [[(e) => n[0] + n[1] * minions(e), 'skill:Sever']],
    [S + 'Sever:Upgrade4']: (n) => [[(e) => n[0] * maxFerocity(e), 'skill:Sever', null, 'đủ stack Ferocity']],
    [MAGE + ':Mod28']: (n) => [[(e) => n[0] * maxEssence(e), 'skill:Skeleton Mage', null, 'tiêu hết Essence']],
    [MAGE + ':Upgrade1']: (n) => [[n[2], 'skill:Skeleton Mage', null, '10 giây']],
    [MAGE + ':Upgrade2']: (n) => [[n[0], 'army:Mage', CC]],
    [MAGE + ':Upgrade3']: (n) => [[n[0], 'skill:Skeleton Mage&cc']],
    [WARRIOR + ':Mod28']: (n) => [[n[0], MIN + '&army:Warrior', CC, 'Skeleton Priest']],
    [WARRIOR + ':Upgrade1']: (n) => [[n[0], 'skill:Skeleton Warrior']],
    [RIFT + ':Mod2']: (n) => [[n[0], 'sk:Darkness&onbar:Soulrift']],
  };
  ["The Butcher's Cleaver", 'The Mortacrux', 'Sanguivor, Blade of Zir'].forEach((k) => { FX[k + ' (Crucible)'] = FX[k]; });

  // --- N3. Các đòn của từng skill ---
  const minion = (label, pct, o) => direct(label, pct, { part: 'Minion', ...o });
  const desecrated = (pct, sec = 6) => dot('Desecrated Ground', pct, sec, 'Shadow', { part: 'Desecrated Ground' });
  const volatile = (pct, o) => direct('Volatile Skeleton', pct, { part: 'Volatile', ...o });
  const dealing = (t, re = /dealing ([\d.]+)%/) => N(t, re);
  // % trong Book of the Dead không ghi theo rank nhưng tăng theo rank skill như đòn chính
  const byRank = (e, re) => N(e.text(e.id), re) / (N(P.plain(e.data.skills[e.id].desc), re) || 1);
  const bookDesc = (e, up) => { const id = `${e.id}_${e.minionType(e.id)}_Passive_${up}`, m = e.mechs.find((x) => x.id === id); return m ? P.plain(String(m.desc).replace(/<br\s*\/?>/gi, ' ')) : ''; };
  const mendeln = (e) => { const p = uniqueN(e, 'Ring of Mendeln', /for ([\d.]+)%/); return p ? minion('Ring of Mendeln (trung bình mỗi đòn)', p / 6, { type: 'Physical' }) : null; };
  const rathma = (e) => direct('Will of Rathma', uniqueN(e, 'Will of Rathma', /deal ([\d.]+)% Shadow/), { type: 'Shadow' });
  // Thorns: Bone Prison Mod1 (tính 1 quái bị nhốt), Iron Maiden Mod1. Iron Maiden Mod1 cộng 100% Thorns vào cả 2 đòn (datamine SF14)
  const thorns = (e) => P.kit.thorns(e, { flat: [['Bone Prison — Bramble (1 quái)', e.onBar(S + 'BonePrison') ? P.kit.num(e.mod(S + 'BonePrison', 'Mod1'), /gain ([\d.]+) Thorns/) : 0],
    ['Iron Maiden — Schadenfreude', e.onBar(S + 'IronMaiden') ? P.kit.num(e.mod(S + 'IronMaiden', 'Mod1'), /gain ([\d.]+) Thorns/) : 0]] });
  const ironThorns = (t, e) => { const k = N(t('Mod1'), /increased by ([\d.]+)% of your Thorns/); return P.kit.thornsHits([direct('Thorns · khi quái đánh', k), direct('Thorns · định kỳ (mỗi 2 giây)', k)], () => thorns(e)); };
  const PARTS = {
    [ARMY]: (d, t) => ({ hit: 0, more: [volatile(t('Mod5') ? N(t('Mod5'), /deals ([\d.]+)% Cold/) : dealing(d), { main: true })] }),
    [S + 'Blight']: (d, t, e) => {
      const blood = t('Mod3'), area = dealing(d, /dealing ([\d.]+)% Corrupting/), part = 'Defiled Area';
      return { hit: N(d, /deals ([\d.]+)% damage/), more: [blood ? direct('Defiled Area nổ', dealing(blood), { part }) : dot(t('Mod1') ? 'Defiled Area · Frostbite' : 'Defiled Area · Corrupting', area, 6, null, { part }),
        direct('Ebonpiercer (4 tia)', area * 1.5 * uniqueN(e, 'Ebonpiercer', /dealing ([\d.]+)%/) / 100, { count: 4 })] };
    },
    [S + 'BloodLance']: (d, t, e) => {
      const hit = dealing(d);
      return { hit, more: [t('Mod0') && direct('Lance từ Blood Orb', hit * dealing(t('Mod0')) / 100), t('Mod3') && dot('Corrupting (3 giây)', N(t('Mod3'), /deals ([\d.]+)% Corrupting/) * 3, 3),
        t('Upgrade4') && +e.ctx.overpower >= 2 && direct('Lance thêm (Overpower)', hit * dealing(t('Upgrade4')) / 100)] };
    },
    [S + 'BloodMist']: (d, t) => (t('Mod2') ? { hit: 0 } : { hit: 0, more: [dot('Blood Mist', t('Mod3') ? N(t('Mod3'), /deals ([\d.]+)% Shadow/) : N(d, /deal ([\d.]+)% damage/), 3)] }),
    [SURGE]: (d, t, e) => {
      const nova = N(d, /blood nova, dealing ([\d.]+)%/), c = t('Mod3');
      return { hit: c ? 0 : nova, more: [direct('Hút máu', dealing(d)), c && one('Mảnh xương', 10 + 5, dealing(c)), t('Mod1') && direct('Nova vọng', dealing(t('Mod1'))),
        t('Mod2') && direct('Nova trên Minion', dealing(t('Mod2')), { part: 'Minion Nova' }), direct("Nova trên Minion (Deathspeaker's Pendant)", uniqueN(e, "Deathspeaker's Pendant", /dealing ([\d.]+)%/), { part: 'Mini Nova' }),
        direct("Nova từ 4 Blood Orb (Cruor's Embrace)", nova * uniqueN(e, "Cruor's Embrace", /dealing ([\d.]+)%/) / 100, { count: 4 })] };
    },
    [S + 'BloodWave']: (d, t, e) => ({ hit: t('Mod6') ? N(t('Mod6'), /deals ([\d.]+)%/) : N(d, DMG), more: [t('Mod4') && direct('Sóng thứ 2', dealing(t('Mod4'))), t('Mod5') && desecrated(N(t('Mod5'), /deals ([\d.]+)% Corrupting/)),
      direct("Nổ khi 2 sóng gặp nhau (Kessime's Legacy)", uniqueN(e, "Kessime's Legacy", /exploding for ([\d.]+)%/))] }),
    [S + 'BonePrison']: (d, t, e) => {
      const p = e.unique("Path of Trag'Oul"), n = Math.floor(uniqueN(e, "Path of Trag'Oul", /fires ([\d.]+) Bone Splinters/));
      return { hit: 0, more: [t('Mod3') && desecrated(dealing(t('Mod3'))), ...P.kit.thornsHits([direct('Thorns · 1 khúc xương vỡ', N(t('Mod1'), /deals ([\d.]+)% of your Thorns/))], () => thorns(e)), p && one("Bone Splinters từ Path of Trag'Oul", n, dealing(e.text(S + 'BoneSplinters')), { main: false })] };
    },
    [S + 'BoneSpear']: (d, t, e) => {
      const hit = t('Mod4') ? N(t('Mod4'), /deals ([\d.]+)% Shadow/) : t('Mod1') ? N(t('Mod1'), /deals ([\d.]+)% damage/) : N(d, DMG);
      return { hit, more: [t('Mod0') && direct('3 mảnh xương', dealing(t('Mod0')), { count: 3 }), t('Mod1') && direct('Spear thứ 2 (Corpse)', hit * dealing(t('Mod1')) / 100),
        e.wears("Indira's Memory") && direct("Spear từ Corpse (Indira's Memory)", hit), direct('Echo khi Crit (Deathless Visage)', hit * uniqueN(e, 'Deathless Visage', /dealing ([\d.]+)%/) / 100)] };
    },
    [S + 'BoneSpirit']: (d, t, e) => {
      const hit = t('Mod3') ? N(t('Mod3'), /for ([\d.]+)% damage/) : N(d, DMG);
      return { hit, more: [t('Mod0') && direct('3 spirit nhỏ', N(t('Mod0'), /for ([\d.]+)% damage/), { count: 3 }), t('Mod1') && desecrated(dealing(t('Mod1'))),
        direct('Nổ lần 2 (Vengeful Sinew)', hit * uniqueN(e, 'Vengeful Sinew', /dealing ([\d.]+)%/) / 100)] };
    },
    [S + 'BoneSplinters']: (d, t) => {
      const n = N(d, /Fire ([\d.]+) splinters/) + (t('Upgrade1') ? 1 : 0), a = t('Mod0'), b = t('Mod2'), c = t('Mod4');
      return { hit: 0, more: [one('Splinter', n, a || b || c ? N(a || b || c, /deals ([\d.]+)%/) : dealing(d)), c && direct('Vụ nổ Shadow', dealing(c, /additional ([\d.]+)%/))] };
    },
    [S + 'BoneStorm']: (d, t, e) => {
      const sec = N(d, /over ([\d.]+) seconds/) || 10, more = (t('Upgrade2') ? N(t('Upgrade2'), /up to ([\d.]+) corpses/i) * N(t('Upgrade2'), /by ([\d.]+) seconds/) : 0) + aspectN(e, 'Osseous Gale Aspect', /by up to ([\d.]+) seconds/);
      return { hit: N(d, DMG) * (1 + more / sec), more: [t('Mod10') && dot('Corrupting', N(t('Mod10'), /additional ([\d.]+)% Corrupting/), 2)] };
    },
    [CE]: (d, t, e) => {
      const a = t('Mod1'), c = t('Mod3'), more = t('Upgrade1') ? N(t('Upgrade1'), /up to ([\d.]+) additional/) : 0, howl = e.wears('Howl from Below');
      if (a) return { hit: 0, more: [dot(`Miasma${more ? ` (${1 + more} Corpse)` : ''}`, dealing(a) * (1 + more), 6)] };
      if (c) return { hit: 0, more: [one(`Mảnh xương${more ? ` × ${1 + more} Corpse` : ''}`, 8, dealing(c), { count: 1 + more })] };
      const pct = N(d, DMG);
      if (howl) return { hit: 0, more: [volatile(pct, { count: 1 + more, main: true })] };
      return { hit: pct, more: [more && direct(`${more} Corpse thêm`, pct, { count: more })] };
    },
    [S + 'CorpseTendrils']: (d, t) => ({ hit: t('Mod3') ? N(t('Mod3'), /deals ([\d.]+)%/) : dealing(d) }),
    [S + 'Decompose']: (d, t) => ({ hit: 0, more: [dot('Mỗi giây', N(d, /dealing ([\d.]+)%/), 1), t('Mod1') && direct('Nổ mỗi giây', dealing(t('Mod1'), /additional ([\d.]+)%/))] }),
    [DECREPIFY]: (d, t, e) => ({ hit: 0, more: [!t('Mod3') && rathma(e)] }),
    [GOLEM]: (d, t, e) => {
      const type = e.minionType(GOLEM), g = t('Mod4'), n = g ? 3 : 1, k = g ? N(g, /deal ([\d.]+)% of normal/) / 100 : 1, r = byRank(e, DMG), up = (x) => bookDesc(e, x), many = (l) => (g ? `${l} (3 Golem)` : l);
      const hit = (l, pct, o) => minion(many(l), pct * k, { count: n, ...o });
      return { hit: 0, more: [hit(`${type} Golem`, N(d, DMG), { main: true }),
        type === 'Bone' && hit('Gai xương', dealing(up('UpgradeB')) * r), type === 'Blood' && hit('Hút máu (ra lệnh)', 140 * r),
        type === 'Iron' && hit('Sóng xung kích', dealing(up('UpgradeA')) * r), type === 'Iron' && hit('Slam (ra lệnh)', 200),
        t('Mod5') && hit('Phun trào (ra lệnh)', dealing(t('Mod5'))), mendeln(e)] };
    },
    [S + 'Hemorrhage']: (d, t) => {
      const c = t('Mod3');
      return { hit: c ? N(c, /deals ([\d.]+)% Shadow/) : t('Mod2') ? N(t('Mod2'), /deals ([\d.]+)% Cold/) : N(d, DMG),
        more: [t('Mod1') && direct('Quái xung quanh', N(t('Mod1'), /deals ([\d.]+)%/)), c && volatile(N(c, /that deals ([\d.]+)% damage\.?$/))] };
    },
    [S + 'IronMaiden']: (d, t, e) => ({ hit: N(d, /and ([\d.]+)% damage each time/), more: [direct('Định kỳ (mỗi 2 giây)', N(d, /take ([\d.]+)% damage every/)), t('Mod3') && direct('4 Blood Orb nổ', N(t('Mod3'), /burst for ([\d.]+)%/), { count: 4 }), ...ironThorns(t, e), rathma(e)] }),
    [S + 'Reap']: (d, t) => ({ hit: t('Mod2') ? N(t('Mod2'), /deals ([\d.]+)%/) : t('Mod4') ? N(t('Mod4'), /deals ([\d.]+)%/) : N(d, DMG), more: [t('Mod1') && direct('Quét lần 2', dealing(t('Mod1')))] }),
    [S + 'Sever']: (d, t, e) => ({ hit: N(d, /scythe, dealing ([\d.]+)%/), more: [direct('Lao tới', dealing(d)), t('Mod0') && direct('3 specter thêm', dealing(t('Mod0')), { count: 3 }),
      e.wears('Greaves of the Empty Tomb') && desecrated(uniqueN(e, 'Greaves of the Empty Tomb', /deals ([\d.]+)%/), 2)] }),
    [MAGE]: (d, t, e) => {
      const type = e.minionType(MAGE), pct = N(d, DMG), r = byRank(e, DMG), a = bookDesc(e, 'UpgradeA'), b = bookDesc(e, 'UpgradeB'), dt = { Shadow: 'Shadow', Cold: 'Cold' }[type] || 'Physical';
      const naz = uniqueN(e, 'The Hand of Naz', /dealing ([\d.]+)%/);
      return { hit: 0, more: [minion(`${type === 'Sacrifice' ? 'Bone' : type} Mage`, pct, { main: true, type: dt }),
        type === 'Shadow' && dot('Corrupting', N(a, /additional ([\d.]+)% Corrupting/) * r, 6, 'Shadow', { part: 'Minion' }), type === 'Cold' && dot('Blizzard', N(b, /deals ([\d.]+)% Cold/) * r, 6, 'Cold', { part: 'Minion' }),
        type === 'Sacrifice' && minion('2 tia thêm', pct * N(a, /deal ([\d.]+)% of normal/) / 100, { count: 2, type: dt }), naz && minion('Arch-Mage · đòn vỡ', pct * (1 + naz / 100), { type: dt }),
        dot("Blizzard (Coldbringer's Aspect)", aspectN(e, "Coldbringer's Aspect", /deals ([\d.]+)% Cold/), 8, 'Cold', { part: 'Minion' }), mendeln(e)] };
    },
    [WARRIOR]: (d, t, e) => {
      const type = e.minionType(WARRIOR), re = /deal ([\d.]+)% with each attack/, pct = N(d, re), dt = type === 'Reaper' ? 'Shadow' : 'Physical';
      return { hit: 0, more: [minion(type, pct * (type === 'Skirmisher' ? 1.3 : 1), { main: true, type: dt }), type === 'Reaper' && minion('Reaper · đòn tụ lực (mỗi 10 giây)', 150 * byRank(e, re), { type: 'Physical' }),
        t('Mod27') && minion('Nổ khi chết', dealing(t('Mod27')), { type: 'Physical' }), mendeln(e)] };
    },
    [RIFT]: (d, t, e) => {
      const pct = dealing(d), sec = N(d, /over ([\d.]+) seconds/) || 8, u = e.unique('The Unmaker'), more = u ? uniqueN(e, 'The Unmaker', /up to ([\d.]+) seconds/) : 0;
      return { hit: 0, more: [dot(t('Mod4') ? 'Frostbite' : 'Corrupting', pct * (1 + more / sec), sec + more), t('Mod3') && direct('Hút linh hồn', dealing(t('Mod3'), /deals ([\d.]+)%/)),
        t('Mod4') && direct('Vỡ băng', N(t('Mod4'), /explode for ([\d.]+)%/)), u && direct('Mỗi 30 Essence nhận (The Unmaker)', pct / sec * uniqueN(e, 'The Unmaker', /deals ([\d.]+)%/) / 100)] };
    },
  };

  // hệ damage: mặc định Physical; loại Mage / Golem đổi hệ ở dtype
  const TYPES = {
    [ARMY]: { Mod5: 'Cold' }, [S + 'Blight']: { base: 'Shadow', Mod1: 'Cold', Mod3: 'Physical' }, [S + 'BloodLance']: { Mod3: 'Shadow' }, [S + 'BloodMist']: { Mod3: 'Shadow' }, [S + 'BloodWave']: { Mod5: 'Shadow' },
    [S + 'BonePrison']: { Mod3: 'Shadow' }, [S + 'BoneSpear']: { Mod4: 'Shadow' }, [S + 'BoneSpirit']: { Mod1: 'Shadow' }, [S + 'BoneSplinters']: { Mod4: 'Shadow' }, [S + 'BoneStorm']: { Mod10: 'Shadow' },
    [CE]: { Mod1: 'Shadow' }, [S + 'Decompose']: { base: 'Shadow', Mod3: 'Physical' }, [S + 'Hemorrhage']: { Mod2: 'Cold', Mod3: 'Shadow' }, [S + 'IronMaiden']: { Mod2: 'Shadow' },
    [S + 'Reap']: { base: 'Shadow', Mod2: 'Physical', Mod4: 'Cold' }, [S + 'Sever']: { base: 'Shadow', Mod3: 'Cold' }, [RIFT]: { base: 'Shadow', Mod4: 'Cold' },
  };
  const MINION_TYPE = { Reaper: 'Shadow', Shadow: 'Shadow', Cold: 'Cold', Iron: 'Shadow' };

  const SIDES = ['Upgrade1', 'Upgrade2', 'Upgrade3', 'Upgrade4'];
  const FREE = [...['BoneSplinters', 'Decompose', 'Hemorrhage', 'Reap'].map((k) => ['Gospel of the Devotee', S + k, SIDES]), ['Ring of the Sacrilegious Soul', S + 'CorpseTendrils', SIDES]];

  // skill mà cả đòn là của Minion / Volatile Skeleton (dòng tổng của skill cũng nhận "part:")
  const ownPart = (e) => (!e.sk ? null : [WARRIOR, MAGE, GOLEM].includes(e.sk.id) ? 'Minion' : e.sk.id === ARMY || (e.sk.id === CE && e.wears('Howl from Below') && !e.mod(CE, 'Mod1') && !e.mod(CE, 'Mod3')) ? 'Volatile' : null);
  const partOf = (e) => e.ctx.part || ownPart(e);
  const GROUP = { Warrior: WARRIOR, Mage: MAGE, Golem: GOLEM };
  const COND = {
    part: (e, a) => a.includes(partOf(e)),
    notpart: (e, a) => !a.includes(partOf(e)),
    sk: (e, a) => !!e.sk && (partOf(e) === 'Desecrated Ground' && a.includes('Darkness') || skillTags(e, e.sk.s).some((t) => a.includes(t))),
    op2: (e) => +e.ctx.overpower >= 2,
    nothealthy: (e) => !e.ctx.healthy,
    afflicted: (e) => !!(e.ctx.vuln || e.ctx.cc || e.ctx.dot),
    serration: (e) => !!e.sk && (skillTags(e, e.sk.s).includes('Bone') || [CE, S + 'CorpseTendrils'].includes(e.sk.id)),
    minions: (e) => minions(e) > 0,
    nominions: (e) => minions(e) === 0,
    summons: (e) => minions(e) > 0 || e.onBar(ARMY),
    onetype: (e) => Object.values(GROUP).filter((g) => active(e, g)).length === 1,
    army: (e, a) => a.some((x) => active(e, GROUP[x])),
    sac: (e, a) => a.some((x) => sacrificed(e, GROUP[x])),
    sacrificable: (e) => minions(e, [WARRIOR, MAGE]) > 0,
    cursed, corpse: usesCorpse,
    orb: (e) => e.bar.some((id) => e.makes(e.data.skills[id], 'Blood Orb')) || (active(e, WARRIOR) && e.mech(WARRIOR + '_Defender_Passive_UpgradeB')),
    corrupted: (e) => e.bar.some((id) => e.makes(e.data.skills[id], 'Corrupting')) || (active(e, MAGE) && e.mech(MAGE + '_Shadow_Passive_UpgradeA')) || e.setCount('Peace of the Black Shroud', 2) || e.wears('The Gloom Ward'),
  };
  const COND_LABEL = {
    sk: (a) => a + ' Skills', op2: 'có 2 Overpower', nothealthy: 'quái không Healthy', afflicted: 'Vulnerable / CC / Corrupted', serration: 'Bone / Corpse Skills', minions: 'đang có Minion', nominions: 'không có Minion',
    summons: 'có Summon', onetype: 'chỉ 1 loại Minion', army: (a) => 'đang có ' + a, sac: (a) => 'Sacrifice ' + a, sacrificable: 'có Warrior / Mage', cursed: 'quái bị Curse', corpse: 'có tiêu Corpse', orb: 'có Blood Orb', corrupted: 'quái bị Corrupting / Frostbite',
  };

  P.CLASS = P.CLASS || {};
  P.CLASS.necromancer = kit.define({
    name: 'Necromancer',
    mainStat: 'int',
    mainStatRate: 0.001625,
    baseStats: { str: 80, dex: 80, int: 110, wil: 90 },
    resource: { name: 'Essence', base: 100, regen: 3 }, resourceExtra,
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      "Gravewalker's Hand": (x, B) => [[x(/increased by ([\d.]+)%/) / 100, null, B.RI]],
      'Aspect of Torment': (x, B) => [[x(/Regeneration by ([\d.]+)%/) / 100, 'bar:Bone', B.RI]],
      [MAGE + ':Mod27']: (x, B) => [[(e) => x(/Regeneration by ([\d.]+)%/) / 100 * minions(e, [MAGE]), 'onbar:Skeleton Mage', B.RI]],
      [`mech:${MAGE}_Shadow_Passive_Sacrifice`]: (x, B) => [[(e) => x(/increased by \+?([\d.]+)%/) / 100 * sacBonus(e), null, B.RI]],
      'Necromancer_BonePrison:Mod4': (x, B) => [[x(/increased by ([\d.]+)%/) / 100, 'onbar:Bone Prison', B.GAIN]],
    },
    tags: ['Corpse', 'Macabre', 'Curse', 'Minion', 'Summon', 'Blood', 'Bone', 'Darkness', 'Profane', 'Mobility', 'Channeled'],
    FX, PARTS, TYPES, FREE, COND, COND_LABEL,
    KIND: { 'Blood Orb': /forms? (?:a|up to [\d.]+) Blood Orbs?|chance to form a Blood Orb/, 'Desecrated Ground': /Desecrated Ground/, Corrupting: /Corrupting|Frostbite/ },
    GRANT: [['Aspect of Transfusion', 'Blood', 'Blood Orb'], ['Aspect of the Embalmer', 'Corpse', 'Blood Orb'], ['Mutilator Plate', 'Blood Lance', 'Blood Orb'], ['Greaves of the Empty Tomb', 'Sever', 'Desecrated Ground'], ['Greaves of the Empty Tomb', 'Sever', 'Corrupting']],
    GLYPH: [[/per Overpower/, 'op'], [/Skeletal Warriors/, 'skill:Skeleton Warrior'], [/Skeleton Mages/, 'skill:Skeleton Mage'], [/Golems/, 'skill:Golem'], [/Corrupting and Frostbite/, 'dot&' + SC], [/Shadow and Cold/, SC],
      [/Corpse Skills/, 'sk:Corpse'], [/Desecrated Ground/, DG], [/while Healthy/, 'healthy'], [/while Fortified/, '']],
    LINES: [
      [/^[+x]?[\d.]+% (Blood) Damage\+/, 'sk:$1'], // node ghi 2 dòng liền nhau: chỉ đọc được dòng đầu
      [/ (?:Minion|Summon) Damage$/, SUM], [/ (?:Minion|Summon) Attack Speed$/, SUM, AS], [/ Corpse Attack Speed$/, 'sk:Corpse', AS],
      [/ (Skeleton Warrior|Skeleton Mage|Golem) Damage$/, 'skill:$1'], [/ (Blood|Bone|Darkness|Corpse|Macabre|Curse) (?:Skill )?Damage$/, 'sk:$1'],
      [/ Corrupting Damage$/, 'dot&type:Shadow'], [/ Damage to Corrupted Enemies$/, 'corrupted'], [/ Damage while Healthy$/, 'healthy'], [/ Damage while Fortified$/, ''],
      [/ Damage against Crowd Controlled Enemies$/, 'cc'], [/ Overpower Critical Damage$/, 'crit', ADD],
    ],
    extraTags: addedTags,
    dropTags: Object.fromEntries(Object.entries(RETAG).map(([id, m]) => [id, Object.fromEntries(Object.entries(m).map(([k, x]) => [k, x[1] ? [x[1]] : []]))])),
    dtype(id, mods, e) {
      if (e && TYPES_OF[id]) return MINION_TYPE[e.minionType(id)] || 'Physical';
      const t = TYPES[id] || {}, k = Object.keys(t).find((x) => x !== 'base' && mods && mods.has(x));
      return (k && t[k]) || t.base || 'Physical';
    },
    // Essence Cost sau nhánh đã học
    cost(base, txts) {
      let c = base;
      txts.forEach((t) => {
        let m;
        if ((m = t.match(/costs ([\d.]+) Essence/i))) c = +m[1];
        if ((m = t.match(/Essence Cost is reduced by ([\d.]+)/i))) c -= +m[1];
        if (/no longer has an Essence cost/i.test(t)) c = 0;
      });
      return Math.max(0, c);
    },
    maxEssence, minions, minionSpeed,
    luck: { 'Precision Decay': (t) => ({ value: +(t.match(/increased by \+?([\d.]+)%/) || [])[1] }) }, // Lucky Hit Chance (calc.js luckyHit)
    sources(e) {
      const out = [], d = e.text(SURGE), v = N(d, /up to ([\d.]+)%\[x\]/) / 100;
      if (e.sk && e.sk.id === SURGE && !e.mod(SURGE, 'Mod3') && v) out.push({ key: 'buff:surge', at: 'buff:' + SURGE, src: 'Buff', label: 'Blood Surge (hút máu 10 quái)', text: d, bucket: 'misc_mult_list', value: v, cond: 'skill:Blood Surge&main' });
      return out;
    },
  });
})(window.P);
