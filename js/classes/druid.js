/* classes/druid.js — mọi thứ RIÊNG của Druid. Công thức: data/formula/FORMULA-druid.md (đối chiếu hàm tính của maxroll).
 * Khung chung: js/classes/kit.js. `e` = P.calc.classEnv(): build + skill đang tính.
 */
(function (P) {
  'use strict';
  const kit = P.kit, { N, DMG, direct, one, dot, AS, CS, CRIT, CC, DR, ADD, LIFE, COST } = kit;
  const D = 'Druid_', ARMOR = 'armor_pct';
  const HOWL = D + 'BloodHowl', BOULDER = D + 'Boulder', CATA = D + 'Cataclysm', CLAW = D + 'Claw', CYCLONE = D + 'CycloneArmor', ROAR = D + 'DebilitatingRoar', BULWARK = D + 'EarthenBulwark',
    SPIKE = D + 'Earthspike_Instant', GRIZZLY = D + 'GrizzlyRage', HURRICANE = D + 'Hurricane', LACERATE = D + 'Lacerate', LSTORM = D + 'LightningStorm', MAUL = D + 'Maul', PETRIFY = D + 'Petrify',
    PULVERIZE = D + 'Pulverize', RABIES = D + 'Rabies', RAVENS = D + 'Ravens', SHRED = D + 'Shred_NEW', STONE = D + 'StoneBurst', STRIKE = D + 'StormStrike', TORNADO = D + 'Tornado', TRAMPLE = D + 'Trample',
    CREEPER = D + 'VineCreeper', SHEAR = D + 'WindShear', WOLVES = D + 'WolfPack', LANDSLIDE = D + 'landslide';
  const COMPANIONS = [WOLVES, RAVENS, CREEPER], FORMS = ['Human', 'Werebear', 'Werewolf'];

  const op = (e) => +e.ctx.overpower || 0;
  const flat = (html) => P.plain(P.calc.rawVals(String(html || '').replace(/<br\s*\/?>/gi, ' ')));
  // unique mặc trên người hoặc charm cùng tên
  const charms = (e) => { const t = e.v.talisman || {}, seal = t.seal && e.data.seals[t.seal.id]; return seal ? (t.charms || []).slice(0, seal.slots).map((c) => c && e.data.charms[c.id]).filter(Boolean) : []; };
  const has = (e, n) => e.wears(n) || charms(e).some((c) => c.name === n);
  const power = (e, n) => { const p = e.powers.find((x) => x.name === n || x.name === n + ' (Crucible)') || charms(e).find((c) => c.name === n); return p ? flat(p.desc) : ''; };
  const rawSum = (e, re) => e.raw.reduce((a, r) => { const m = String(r.text).replace(/,/g, '').match(re); return a + (m ? +m[1] / 100 : 0); }, 0);

  // D2. Dạng của skill. Nhánh "… becomes a Werebear / Werewolf Skill" đổi dạng; skill Versatile không có dạng
  const turned = (e, id) => [...e.mods(id).values()].filter((m) => FORMS.includes(m.name) && /becomes an?/.test(P.plain(m.desc))).map((m) => m.name);
  function formsOf(e, id) {
    const to = turned(e, id), tags = e.data.skills[id].tags || [];
    if (to.length) return to;
    if (id === GRIZZLY && e.wears("Ifeh's Dire Totem")) return ['Werewolf'];
    const out = FORMS.filter((f) => tags.includes(f));
    if ((id === ROAR && (e.wears('Dark Howl') || e.wears('Aspect of the Dark Howl'))) || (id === WOLVES && e.mod(WOLVES, 'UpgradeB'))) out.push('Werewolf');
    return out;
  }
  // build có tung skill Earth: skill trên bar, hoặc rune Que ("Invoke the Druid's Earthen Bulwark Skill")
  const rune = (e, name) => Object.values(e.v.gear || {}).some((g) => g && (g.gems || []).some((id) => ((e.data.runes || {})[id] || {}).name === name));
  const earthCast = (e) => rune(e, 'Que') || e.bar.some((id) => e.tags(id).includes('Earth'));
  const versatile = (e, id) => (e.data.skills[id].tags || []).includes('Versatile');
  const barForms = (e) => [...new Set(e.bar.filter((id) => !versatile(e, id)).flatMap((id) => formsOf(e, id)))];
  // dạng của nhân vật lúc gây damage: dạng của skill; Versatile giữ nguyên dạng đang có (mọi dạng trên bar)
  function inForms(e) {
    if (!e.sk) return barForms(e);
    if (e.onBar(GRIZZLY) && e.mod(GRIZZLY, 'UpgradeC') && !shifted(e, e.id) && ['Earth', 'Storm'].some((t) => e.sk.tags.includes(t))) return [e.wears("Ifeh's Dire Totem") ? 'Werewolf' : 'Werebear'];
    if (versatile(e, e.id)) { const b = barForms(e); return b.length ? b : ['Human']; }
    return formsOf(e, e.id);
  }
  const shifted = (e, id) => !versatile(e, id) && formsOf(e, id).some((f) => f !== 'Human');

  // D6. Companion: số con của từng loại
  function countOf(e, id) {
    const d = e.text(id), extra = (e.wears('Aspect of the Stampede') ? 1 : 0) + (has(e, 'Accord of the Wilds') ? 1 : 0) + (e.setCount("Nafain's Bestiary", 5) ? 1 : 0);
    const more = (k) => N(e.mod(id, k), /(\d+) additional/);
    if (id === WOLVES) return N(d, /Summon (\d+) wolf/) + more('Upgrade3') * (e.mod(WOLVES, 'UpgradeA') ? 2 : 1) + extra;
    if (id === RAVENS) return N(d, /Summon (\d+) Raven/) + more('Upgrade4') + more('UpgradeA') + extra;
    return N(d, /Summon (\d+) poison/) + more('Upgrade1') + extra;
  }
  const bears = (e) => (e.setCount("Nafain's Bestiary", 2) ? 1 : 0) + (e.setCount("Nafain's Bestiary", 5) ? 1 : 0);
  const companions = (e) => COMPANIONS.filter((id) => e.onBar(id) || has(e, 'Accord of the Wilds')).reduce((a, id) => a + countOf(e, id), 0) + bears(e);

  // D7. Chỉ số khác của build
  const maxSpirit = (e) => e.maxResource;
  const resourceExtra = (e) => [['Deer', e.mech(D + 'Passive_Deer_02') ? 100 : 0]];
  const maxResolve = (e) => P.calc.stackMax(e, 'Resolve');
  // Lacerate: mô tả trong data đã gồm sẵn boon Calamity (10 nhát × 1.35 = 13.5) → bỏ ra, chỉ nhân khi chọn boon
  const CALAMITY = 1.35;
  const strikes = (e) => (N(e.text(LACERATE), /dash ([\d.]+) times/) / CALAMITY + N(e.mod(LACERATE, 'Upgrade1'), /gains (\d+) additional/) + N(e.mod(LACERATE, 'UpgradeA'), /gains (\d+) additional/)) * (e.mech(D + 'Passive_Wolf_04') ? CALAMITY : 1);
  const pillars = (e) => N(e.text(LANDSLIDE), /with (\d+) pillars/) + N(e.mod(LANDSLIDE, 'UpgradeA'), /Gain (\d+) additional/) + N(e.mod(LANDSLIDE, 'Upgrade2'), /Gain (\d+) additional/) + (e.mod(LANDSLIDE, 'Upgrade4') ? Math.min(2, op(e)) : 0);
  const chains = (e) => (N(e.text(STRIKE), /up to (\d+) times/) + N(e.mod(STRIKE, 'UpgradeA'), /chains (\d+) additional/) + N(e.mod(STRIKE, 'Upgrade2'), /chain (\d+) additional/)) * (e.wears("Airidah's Inexorable Will") ? 2 : 1);
  // Lightning Storm: số tia tối đa cùng lúc
  const bolts = (e) => N(e.text(LSTORM), /maximum of (\d+) strikes/) + N(e.mod(LSTORM, 'Upgrade2'), /Gain (\d+) additional/) + N(e.mod(LSTORM, 'Upgrade2'), /maximum of (\d+) additional/) + (e.wears("Unsung Ascetic's Wraps") ? N(e.text(LSTORM), /grow up to (\d+) times/) : 0);
  const poisons = (e) => e.onBar(RABIES) || e.onBar(CREEPER) || has(e, 'Accord of the Wilds') || (e.onBar(CLAW) && !!e.mod(CLAW, 'UpgradeA')) || (e.onBar(HOWL) && !!e.mod(HOWL, 'UpgradeC'))
    || (e.onBar(SHEAR) && (e.wears('Aspect of the Calm Breeze') || e.wears('Autumnal Crown'))) || (e.onBar(PULVERIZE) && e.wears('Rotting Lightbringer'));
  // Deadly Strike (maxroll): đòn may mắn ×2, trung bình = 1 + chance × (2 × (1 + Deadly Strike Damage) − 1)
  const deadly = (e) => (e.mech(D + 'Passive_Deer_04') ? 0.25 : 0);

  // D5. Hiệu ứng từng boon / aspect / unique / node / glyph / bonus set / nhánh skill: n = mọi số "N%" trong mô tả (đã chia 100).
  // Dòng = [giá trị | (e) => giá trị, điều kiện, rổ (trống = rổ [x] của nguồn), tên phần]. [] = không vào damage. Không có ở đây → calc.js tự đọc.
  const gibbous = (n) => [[n[0], 'skill:Shred'], [n[1] + n[1] ** 2 + n[1] ** 3 + n[1] ** 4, 'skill:Shred', null, 'đòn thêm, trung bình']];
  const cleaver = () => [[1, 'injured', CC]];
  const arioc = (n) => [[(e) => (n[0] + deadly(e)) * (2 * (1 + n[1]) - 1), null, null, 'Deadly Strike, trung bình']];
  const FX = {
    // --- Spirit Boons ---
    'mech:Druid_Passive_Deer_03': (n) => [[n[0], 'elite', DR]],
    'mech:Druid_Passive_Deer_04': () => [[(e) => (has(e, "Arioc's Needle") ? 0 : deadly(e)), null, null, 'Deadly Strike, trung bình']],
    'mech:Druid_Passive_Eagle_01': (n) => [[n[0], null, CC]],
    'mech:Druid_Passive_Eagle_02': (n) => [[n[0], null, LIFE]],
    'mech:Druid_Passive_Eagle_04': (n) => [[n[0], 'crit', CRIT]],
    'mech:Druid_Passive_Snake_01': (n) => [[(e) => n[0] * op(e), 'tags:Earth&op']],
    'mech:Druid_Passive_Snake_02': (n) => [[n[1], 'tags:Storm', CS]],
    'mech:Druid_Passive_Snake_03': (n) => [[n[0], 'tags:Shapeshifting&berserk']],
    // --- aspect ---
    "Lightning Dancer's Aspect": (n) => [[n[0], 'part:Dancing Bolt']],
    'Neurotoxic Aspect': (n) => [[n[0], 'type:Non-Physical&cc']],
    '(REDESIGN) of Metamorphic Stone Aspect': (n) => [[n[0] - 1, 'skill:Boulder']],
    'Accelerating Aspect': (n) => [[n[0], 'bar:Core', AS]],
    'Aspect of the Dark Dance': (n) => [[n[1], 'tags:Core']],
    "Duelist's Aspect": (n) => [[n[0] * 10, 'onehand']],
    'Aspect of the Unsatiated': (n) => [[n[0], 'kind:Werewolf']],
    'Aspect of the Shapeshifter': (n) => [[n[0], 'shift']],
    'Aspect of the Followed Path': (n) => [[n[0], 'baseform']],
    'Crashstone Aspect': (n) => [[n[0], 'tags:Earth&cc']],
    'Aspect of Natural Balance': (n) => [[n[0], 'crit&tags:Earth&bar:Storm', CRIT], [n[1], 'tags:Storm&bar:Earth', CC]],
    "Aspect of the Changeling's Debt": (n) => [[n[0], 'kind:Werebear&poisoned', null, 'Werebear'], [n[0], 'kind:Werewolf&cc', null, 'Werewolf']],
    'Seismic-shift Aspect': (n) => [[n[0], 'tags:Earth&healthy']],
    'Great Storm Aspect': (n) => [[n[1], 'type:Lightning', DR]],
    'Aspect of Human Ingenuity': (n) => [[n[0], 'kind:Human']],
    'Envenomed Aspect': (n) => [[n[0], 'poisoned', ADD]],
    "Nature's Reach Aspect": (n) => [[n[0], 'kind:Human&distant']],
    "Shepherd's Aspect": (n) => [[(e) => n[0] * companions(e), 'tags:Companion']],
    'Vigorous Aspect': (n) => [[n[0], 'in:Werewolf,Human', DR]],
    "Archdruid's Aspect": (n) => [[n[0], 'in:Human&distant', null, 'Human'], [n[1], 'crit&in:Werewolf&close', CRIT, 'Werewolf'], [n[2], 'in:Werebear', null, 'Werebear']],
    "Shifter's Aspect": (n) => [[n[1], null, DR]],
    "Stormchaser's Aspect": (n) => [[n[0] + n[1], 'skill:Tornado']],
    "Stoneworker's Aspect": (n) => [[n[0], 'part:Tectonic Spike']],
    'Powershifting Aspect': (n) => [[n[0] * 4, 'shift']],
    'Subterranean Aspect': (n) => [[n[0], 'tags:Earth&poisoned']],
    'Virulent Aspect': (n) => [[n[0], 'onbar:Rabies']],
    'Aspect of Fevered Mauling': (n) => [[n[0] * 5, 'skill:Maul', AS], [n[1] * 5, 'onbar:Maul', DR]],
    "Aspect of Wolf's Rain": () => [], // đòn riêng của Hurricane (PARTS)
    'Aspect of the Calm Breeze': () => [], // độc của Wind Shear (PARTS)
    'Aspect of Might': (n) => [[n[0], 'bar:Basic', DR]],
    'Aspect of Disobedience': (n) => [[n[0] * 30, 'poisoned', DR]],
    'Aspect of the Expectant': (n) => [[n[0] * 10, 'bar:Basic']],
    'Aspect of Audacity': (n) => [[n[0], 'close', DR]],
    'Aspect of the Moonrise': (n) => [[n[0] * 5, 'bar:Basic', AS], [n[1], 'tags:Basic']],
    'Aspect of Accursed Touch': () => [],
    'Everliving Aspect': (n) => [[n[0] * 13, 'cc', DR]],
    "Sickfoot's Aspect": (n) => [[n[0] * 25, 'dot']],
    'Writhing Aspect': (n) => [[n[0] * 10, 'dot']],
    'Aspect of Frenzied Onslaught': () => [],
    'Aspect of Coagulation': (n) => [[n[1], null, DR]],
    'Aspect of Reanimation': (n) => [[n[0], 'tags:Companion']],
    'Hellbent Commander Aspect': (n) => [[n[0], 'tags:Companion']],
    "Aspect of Glynn's Anvil": (n) => [[(e) => Math.min(n[1], n[0] * maxResolve(e)), 'resolve', DR]],
    'Aspect of Heavenly Strength': (n) => [[n[0], 'twohand', DR]],
    'Aspect of Debilitating Toxins': (n) => [[n[0], null, DR], [n[1], 'poisoned', DR, 'quái dính độc']],
    'Snowveiled Aspect': (n) => [[n[0], null, DR]],
    'Vanquishing Aspect': (n) => [[n[0], 'cc']],
    'Aspect of Rallying Reversal': (n) => [[n[0], 'cc', DR]],
    // --- unique ---
    'Waxing Gibbous': gibbous,
    'Waxing Gibbous (Crucible)': gibbous,
    "The Butcher's Cleaver": cleaver,
    "The Butcher's Cleaver (Crucible)": cleaver,
    'Fleshrender': (n) => [[n[0], 'skill:Tornado']],
    "Ifeh's Dire Totem": (n) => [[n[0], 'crit&onbar:Grizzly Rage', CRIT], [n[1], 'dot&type:Poison&onbar:Grizzly Rage', null, 'Poisoning'], [Math.min(1, n[1]), 'onbar:Grizzly Rage', COST]],
    'Rotting Lightbringer': () => [], // vũng độc của Pulverize (PARTS)
    'Purified Lightbringer': (n) => [[n[1], 'skill:Pulverize']],
    "Arioc's Needle": arioc,
    'Dolmen Stone': (n) => [[n[0], 'skill:Boulder']],
    'Malefic Crescent': (n) => [[n[0], 'barform:Werewolf']],
    'Melted Heart of Selig': (n) => [[-n[0], null, LIFE]],
    'Blood-Mad Idol': (n) => [[n[1], 'berserk']],
    'Wildheart Hunger': (n) => [[n[2], 'skill:Rabies']],
    'Heart of Azgar': (n) => [[n[0] * 5, 'skill:Maul', AS], [n[1] * 5, 'skill:Maul']],
    'Soulbrand': (n) => [[n[1], null, DR]],
    "Tyrael's Might": (n) => [[n[0], null, DR]],
    'Dark Howl': (n) => [[n[0], 'onbar:Debilitating Roar&in:Werewolf']],
    'Fists of Fate': (n) => [[(n[0] + n[1]) / 2 - 1, null, null, 'trung bình']],
    'Autumnal Crown': () => [],
    'Will of Stone': () => [],
    "Gathlen's Birthright": (n) => [[n[0], 'in:Human', DR]],
    "Storm's Companion": (n) => [[n[0], 'skill:Wolves']],
    "Hunter's Zenith": () => [], // vụ nổ của Hurricane (PARTS)
    'Dirge of Airidah': (n) => [[(e) => n[0] * (e.ctx.vuln || e.ctx.cc ? 2 : 1), 'tags:Storm']],
    "Greenwalker's Signet": (n) => [[n[1], 'kind:Human']],
    'Fractured Runestone': (n) => [[(e) => n[op(e) >= 4 ? 1 : 0], 'crit&tags:Earth', CRIT]],
    'Accord of the Wilds': (n) => [[n[0], 'tags:Companion']],
    'Mark of the Old Wolf': (n) => [[n[0], 'dot&type:Poison', ADD],
      [(e) => Math.min(n[2], n[1] * (n[0] + rawSum(e, /^[+x]?([\d.]+)%(?:\[x\])? Damage Over Time(?: Multiplier)?$/))), 'hit&kind:Werewolf', null, 'direct'],
      [(e) => Math.min(n[4], n[3] * (e.crit + rawSum(e, /^\+?([\d.]+)% Attack Speed$/) + (e.mech(D + 'Passive_Eagle_03') ? 0.2 : 0))), 'dot&type:Poison&kind:Werewolf', null, 'Poison']],
    'Fury of the Wilds': () => [], // cộng vào damage của Berserking (sources)
    'Might of the Ursine': (n) => [[(e) => n[0] * maxResolve(e), 'in:Werebear']],
    'Earthbreaker': (n) => [[n[1], 'skill:Landslide&main', null, 'nhân đôi pillar, trung bình']],
    'Mjölnic Ryng': (n) => [[n[0], 'onbar:Cataclysm']],
    'Wendigo Brand': (n) => [[n[0] * 50, 'other', null, 'khi giết quái']],
    "Thundergod's Blessing": (n) => [[n[0] * n[1], 'type:Lightning&close', null, 'trung bình']],
    'The Basilisk': (n) => [[n[0], 'petrify', CC], [n[1], 'petrify']],
    'Stone of Vehemen': (n) => [[n[1], 'skill:Stone Burst&main']],
    // --- node Legendary ---
    'node:Howling Thunder': (n) => [[n[0], 'crit&kind:Storm,Werewolf', CRIT], [n[1], null, CC]],
    'node:Devastation': (n) => [[n[0], 'kind:Earth,Werebear&elite']],
    'node:Survival Instincts': (n) => [[n[0], 'barform:Werebear'], [n[1], 'barform:Werebear', DR]],
    'node:Lust for Carnage': (n) => [[n[0], 'barform:Werewolf&poisoned']],
    'node:Heightened Malice': (n) => [[n[0] + n[1] * 10]],
    'node:Inner Beast': (n) => [[n[0], 'tags:Shapeshifting'], [n[2], 'bar:Shapeshifting', COST]],
    'node:Constricting Tendrils': () => [], // Lucky Hit gây độc riêng, không tăng damage của skill
    'node:Ancestral Guidance': (n) => [[n[0], 'tags:Core,Wrath']],
    'node:Untamed': (n) => [[n[1], 'tags:Companion']],
    // --- glyph: phần chính · "+" = Additional Bonus ---
    'glyph:Guzzler': (n) => [[n[0], 'healthy']],
    'glyph:Guzzler+': (n) => [[n[2]]],
    'glyph:Protector+': (n) => [[n[0], null, DR]],
    'glyph:Territorial+': (n) => [[n[0], 'close', DR]],
    'glyph:Undaunted+': (n) => [[n[0], null, DR]],
    'glyph:Dominate+': (n) => [[(e) => n[0] * op(e), 'op']],
    'glyph:Fang and Claw': (n) => [[n[0], 'in:Werebear,Werewolf']],
    'glyph:Fang and Claw+': (n) => [[n[0], 'in:Werebear,Werewolf&close']],
    'glyph:Earth and Sky': (n) => [[n[0], 'tags:Nature Magic']],
    'glyph:Earth and Sky+': (n) => [[n[0], 'tags:Nature Magic&ccvuln']],
    'glyph:Wilds+': (n) => [[n[0], 'part:Companion Passive']],
    'glyph:Werebear': (n) => [[n[0], 'in:Werebear']],
    'glyph:Werebear+': (n) => [[n[0], 'in:Werebear', DR]],
    'glyph:Werewolf': (n) => [[n[0], 'in:Werewolf']],
    'glyph:Werewolf+': (n) => [[n[0], 'in:Werewolf', DR]],
    'glyph:Human': (n) => [[n[0], 'tags:Nature Magic']],
    'glyph:Human+': (n) => [[n[0], 'in:Human'], [n[0], 'in:Human', DR]],
    'glyph:Keeper+': (n) => [[n[0], 'baseform']],
    'glyph:Fulminate+': (n) => [[n[0], 'type:Lightning&hi']],
    'glyph:Outmatch+': (n) => [[n[0], 'type:Physical']],
    'glyph:Spirit+': (n) => [[n[1]]],
    'glyph:Shapeshifter+': (n) => [[n[0] * 6, 'bar:Shapeshifting', CC], [n[0] * 6, 'crit&bar:Shapeshifting', CRIT]],
    'glyph:Tectonic': (n) => [[n[0], 'tags:Earth']],
    'glyph:Electrocution+': (n) => [[n[0], 'has:Dancing Bolt']],
    // --- bonus set (đủ N món) ---
    "set:Storm Shepherd's Call:2": (n) => [[n[0], 'tags:Storm'], [n[1] + 2 * n[2], 'tags:Storm', null, 'Double / Triple Cast, trung bình']],
    "set:Storm Shepherd's Call:3": (n) => [[n[0], null, DR]],
    "set:Storm Shepherd's Call:5": (n) => [[(e) => Math.min(n[1], n[0] * maxSpirit(e)), 'tags:Storm']],
    'set:Song of the Old Mountain:2': (n) => [[n[1] * 3, 'earth', null, 'Fossilize, 3 stack'], [n[2], 'crit&earth', CRIT, 'Petrify']],
    'set:Song of the Old Mountain:3': (n) => [[n[0], 'earth', DR]],
    'set:Song of the Old Mountain:5': (n) => [[n[0], 'other', null, 'nổ khi Petrify hết hạn']],
    'set:Might of the Den Mother:2': (n) => [[n[0] * 20, 'barform:Werebear', null, 'Stoicism, 20 stack']],
    'set:Might of the Den Mother:3': (n) => [[n[0], 'in:Werebear', DR], [n[1], 'in:Werebear&berserk', DR, 'Berserking']],
    'set:Might of the Den Mother:5': (n) => [[n[0], 'kind:Werebear']],
    'set:Rush of the Red Wolf Moon:2': (n) => [[n[0], 'kind:Werewolf'], [n[1], 'barform:Werewolf', AS, 'Blood Hunt']],
    'set:Rush of the Red Wolf Moon:3': (n) => [[n[0], 'in:Werewolf', DR]],
    'set:Rush of the Red Wolf Moon:5': (n) => [[n[0], 'barform:Werewolf', CS, 'Feral Rage'], [n[1], 'kind:Werewolf']],
    "set:Nafain's Bestiary:2": (n) => [[n[1], 'tags:Companion', null, 'Battle Roar']],
    "set:Nafain's Bestiary:5": (n) => [[n[0], 'tags:Companion']],
    'set:Slaughter:2': (n) => [[n[0], null, DR], [n[1]]],
    'set:Slaughter:3': (n) => [[n[0], 'elite', DR], [n[1], 'elite']],
    // --- nhánh skill ---
    [HOWL + ':UpgradeC']: () => [], // 10%[x] chỉ cho người chơi khác
    [BOULDER + ':Upgrade1']: (n) => [[n[0], 'skill:Boulder', CC]],
    [BOULDER + ':Upgrade2']: (n) => [[n[0], 'skill:Boulder', null, 'Boulder thêm, trung bình']],
    [CATA + ':UpgradeB']: (n) => [[n[0], 'part:Twister']],
    [CLAW + ':Upgrade4']: (n) => [[n[0], 'skill:Claw', CC]],
    [BULWARK + ':Mod15']: (n) => [[n[0], 'onbar:Earthen Bulwark', COST]],
    [SPIKE + ':UpgradeA']: (n) => [[n[0] * 3, 'skill:Earth Spike']],
    [SPIKE + ':Upgrade2']: (n) => [[n[0], 'skill:Earth Spike', CC]],
    [GRIZZLY + ':UpgradeC']: (n) => [[n[0], 'tags:Earth,Storm&onbar:Grizzly Rage']],
    [HURRICANE + ':Upgrade2']: (n) => [[n[0] + n[1] * 4, 'skill:Hurricane', CC]],
    [HURRICANE + ':UpgradeA']: (n) => [[(e) => n[0] * N(e.text(HURRICANE), /over ([\d.]+) seconds/), 'skill:Hurricane']],
    [LACERATE + ':UpgradeB']: () => [],
    [LACERATE + ':UpgradeC']: (n) => [[n[1], 'skill:Lacerate']],
    [LACERATE + ':Upgrade2']: (n) => [[(e) => n[0] * (strikes(e) - 1) / 2, 'skill:Lacerate', null, 'trung bình các nhát']],
    [LACERATE + ':Upgrade3']: (n) => [[n[1], 'skill:Lacerate']],
    [LSTORM + ':Upgrade1']: (n) => [[n[0], 'skill:Lightning Storm&novuln'], [n[1], 'skill:Lightning Storm&vuln', null, 'Vulnerable']],
    [LSTORM + ':UpgradeB']: (n) => [[(e) => n[1] * bolts(e), 'skill:Lightning Storm', null, 'gộp mọi tia']],
    [MAUL + ':UpgradeB']: (n) => [[n[0], 'skill:Maul']],
    [PETRIFY + ':Mod1']: () => [],
    [PETRIFY + ':Mod10']: () => [], // cộng vào nguồn của Petrify (sources)
    [PULVERIZE + ':UpgradeA']: (n) => [[n[1], 'skill:Pulverize']],
    [PULVERIZE + ':Upgrade1']: (n) => [[(e) => n[0] + n[1] * Math.min(2, op(e)), 'skill:Pulverize']],
    [PULVERIZE + ':Upgrade4']: (n) => [[(e) => n[e.berserk ? 1 : 0], 'skill:Pulverize']],
    [RABIES + ':Mod2']: (n) => [[n[0], 'skill:Rabies&part:Infection', null, 'cuối thời gian bệnh']],
    [RABIES + ':UpgradeB']: (n) => [[n[0], 'skill:Rabies&part:Infection']],
    [RABIES + ':UpgradeC']: (n) => [[(e) => n[e.berserk ? 1 : 0], 'crit&skill:Rabies&part:Infection', CRIT]],
    [RAVENS + ':UpgradeA']: () => [], // tốc độ của Raven, tính vào số đòn (PARTS)
    [RAVENS + ':Upgrade2']: (n) => [[n[0], 'skill:Ravens&part:Companion']],
    [SHRED + ':UpgradeC']: (n) => [[n[0], 'skill:Shred&main', CC], [n[1], 'crit&skill:Shred&main', ADD]],
    [STONE + ':UpgradeA']: (n) => [[n[1] * 3, 'skill:Stone Burst&main']],
    [STONE + ':Upgrade3']: (n) => [[n[0], 'skill:Stone Burst', ARMOR]],
    [STRIKE + ':UpgradeA']: (n) => [[(e) => n[0] * chains(e), 'skill:Storm Strike', null, 'lần nảy cuối']],
    [STRIKE + ':UpgradeC']: (n) => [[n[0], 'skill:Storm Strike&extra']],
    [STRIKE + ':Upgrade1']: (n) => [[n[0], 'onbar:Storm Strike', ARMOR]],
    [TORNADO + ':Upgrade1']: (n) => [[n[0], 'skill:Tornado', null, 'Tornado thêm, trung bình']],
    [TORNADO + ':UpgradeA']: (n) => [[(e) => n[0] * (N(e.text(TORNADO), /for ([\d.]+) seconds/) + N(e.mod(TORNADO, 'Upgrade2'), /by ([\d.]+) second/)), 'skill:Tornado'], [n[1], 'skill:Tornado', CC]],
    [TRAMPLE + ':UpgradeA']: (n) => [[n[0], 'skill:Trample']],
    [WOLVES + ':UpgradeB']: (n) => [[n[0], 'skill:Wolves']],
    [WOLVES + ':Upgrade1']: (n) => [[(e) => n[0] * (e.mod(WOLVES, 'UpgradeA') ? 2 : 1), 'skill:Wolves']],
    [WOLVES + ':Upgrade4']: (n) => [[(e) => n[0] * (e.mod(WOLVES, 'UpgradeA') ? 2 : 1), 'onbar:Wolves', AS]],
    [LANDSLIDE + ':UpgradeB']: (n) => [[(e) => { const i = pillars(e); let s = 0; for (let k = 0; k < i; k++) s += Math.max(0, n[0] - n[1] * k); return i ? s / i : 0; }, 'skill:Landslide&main', null, 'trung bình các pillar']],
    [LANDSLIDE + ':UpgradeC']: (n) => [[n[0], 'skill:Landslide&main']],
    [LANDSLIDE + ':Upgrade3']: (n) => [[n[0] + n[1], 'skill:Landslide', CC]],
    [LANDSLIDE + ':Upgrade1']: (n) => [[n[0], 'skill:Landslide&main', null, 'quái đầu tiên']],
  };

  // D4. Các đòn của từng skill: hit = % đòn chính; more = đòn phụ / độc. t(khoá) = mô tả nhánh đã học theo rank ('' nếu chưa), d = mô tả skill
  const bolt = (pct, count, label = 'Dancing Bolt') => direct(label, pct, { part: 'Dancing Bolt', type: 'Lightning', count });
  const tectonic = (pct, o) => direct('Tectonic Spike', pct, { part: 'Tectonic Spike', type: 'Physical', ...o });
  const active = (label, pct, o) => direct(label, pct, { part: 'Companion', main: true, ...o });
  const passive = (label, pct, count) => direct(label, pct, { part: 'Companion Passive', main: true, count });
  const PARTS = {
    [HOWL]: (d, t) => ({ hit: 0, more: [t('UpgradeC') && dot('Berserking Howl', N(t('UpgradeC'), /deal ([\d.]+)% Poison/), 4, 'Poison')] }),
    [BOULDER]: (d, t) => { const hit = N(d, DMG); return { hit, more: [t('UpgradeC') && direct('Rơi trúng', hit * N(t('UpgradeC'), /deals ([\d.]+)% bonus/) / 100)] }; },
    [CATA]: (d, t) => {
      const a = t('UpgradeA'), n = a ? 2 : 1, light = N(d, /strikes wildly dealing ([\d.]+)%/);
      return { hit: light, more: [a && direct('Lightning thêm', light), direct('Twister', N(d, /enemies dealing ([\d.]+)%/), { part: 'Twister', count: n }),
        a && bolt(N(a, /deal ([\d.]+)% damage/) * N(a, /have a ([\d.]+)% chance/) / 100, 3 * n, 'Dancing Bolt (2–4 tia, trung bình)'), t('UpgradeC') && tectonic(N(t('UpgradeC'), /dealing ([\d.]+)% Physical/))] };
    },
    [CLAW]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC'), two = a && N(a, /deals ([\d.]+)% damage/);
      return { hit: two || (b && N(b, /deals ([\d.]+)% Lightning/)) || (c && N(c, /deals ([\d.]+)% damage/)) || N(d, /dealing ([\d.]+)% Physical/),
        more: [a && direct('Đòn thứ 2', two), a && dot('Viper Strikes (2 đòn)', N(a, /additional ([\d.]+)% Poison/), 6, 'Poison', { count: 2 }),
          b && bolt(N(b, /deal ([\d.]+)% damage each/) * N(b, /have a ([\d.]+)% chance/) / 100, N(b, /spawn (\d+) Dancing/), 'Dancing Bolt (trung bình)')] };
    },
    [CYCLONE]: (d, t) => ({ hit: N(d, DMG) * (1 + N(t('UpgradeA'), /increased by ([\d.]+)%/) / 100 + N(t('Upgrade1'), /increased by ([\d.]+)%/) / 100) * (1 + N(t('Mod14'), /increased by ([\d.]+)%/) / 100), more: [] }),
    [BULWARK]: (d, t) => ({ hit: 0, more: [t('UpgradeB') && direct('Earthen Shrapnel', N(t('UpgradeB'), /dealing ([\d.]+)%/), { main: true }), t('UpgradeC') && tectonic(N(t('UpgradeC'), /deal ([\d.]+)% total/), { main: true })] }),
    [SPIKE]: (d, t, e) => {
      const hit = N(d, DMG) * (N(t('UpgradeB'), /dealing ([\d.]+)% of/) || 100) / 100, w = power(e, 'Will of Stone');
      return { hit, more: [t('UpgradeC') && direct('Aftershock', hit * N(t('UpgradeC'), /dealing ([\d.]+)% of/) / 100),
        w && direct('Will of Stone · trúng đích', N(w, DMG)), w && direct('Will of Stone · Earth Spike thêm (2–4, trung bình 3)', hit, { count: 3 })] };
    },
    [HURRICANE]: (d, t, e) => {
      const hit = N(d, DMG), sec = N(d, /over ([\d.]+) seconds/), b = t('UpgradeB'), rain = e.onBar(WOLVES) && power(e, "Aspect of Wolf's Rain"), z = power(e, "Hunter's Zenith");
      return { hit, more: [b && bolt(N(b, /deal ([\d.]+)% Lightning/) * N(b, /have a ([\d.]+)% chance/) / 100, 2 * sec * N(b, /spawn (\d+) Dancing/), 'Dancing Bolt (trung bình)'),
        rain && direct(`Wolf's Rain (${countOf(e, WOLVES)} Wolf)`, hit * N(rain, /deals ([\d.]+)% of/) / 100, { count: countOf(e, WOLVES) }), z && direct("Hunter's Zenith · nổ", hit * N(z, /dealing ([\d.]+)%/) / 100)] };
    },
    [LACERATE]: (d, t, e) => ({ hit: N(d, /up to ([\d.]+)% total/) / N(d, /dash ([\d.]+) times/) * strikes(e), more: [] }),
    [LANDSLIDE]: (d, t, e) => ({ hit: 0, more: [one('Pillar', pillars(e), N(t('UpgradeA'), /increased to ([\d.]+)%/) || N(d, DMG)), e.wears('Earthbreaker') && tectonic(N(power(e, 'Earthbreaker'), /deal ([\d.]+)% Physical/))] }),
    [LSTORM]: (d, t) => ({ hit: N(t('UpgradeC'), /deals ([\d.]+)% damage/) || N(d, DMG), more: [] }),
    [MAUL]: (d, t) => ({ hit: N(t('UpgradeA'), /increased to ([\d.]+)%/) || N(t('UpgradeC'), /dealing ([\d.]+)% damage/) || N(d, DMG), more: [] }),
    [PETRIFY]: (d, t) => ({ hit: N(t('UpgradeB'), /take ([\d.]+)% damage/), more: [] }),
    [PULVERIZE]: (d, t, e) => {
      const hit = N(d, DMG), b = t('UpgradeB'), puddle = kit.pcts(power(e, 'Rotting Lightbringer'));
      return { hit: b ? 0 : N(t('UpgradeC'), /dealing ([\d.]+)% damage/) || hit, more: [b && tectonic(N(b, /deals ([\d.]+)% damage/), { main: true }),
        puddle.length && dot('Vũng độc', hit * puddle[0], 6, 'Poison'), puddle.length && direct('Vũng độc bắn ra', hit * puddle[0] * puddle[1], { type: 'Poison' })] };
    },
    [RABIES]: (d, t) => {
      const pct = N(d, /additional ([\d.]+)% Poison/), sec = N(d, /over ([\d.]+) seconds/);
      return { hit: N(d, DMG), more: [t('UpgradeC') ? direct('Malaise', pct, { type: 'Poison', part: 'Infection' }) : dot('Rabies', pct, t('Upgrade2') ? sec / 2 : sec, 'Poison', { part: 'Infection' })] };
    },
    [RAVENS]: (d, t, e) => {
      const n = countOf(e, RAVENS), k = t('UpgradeA') ? 1 + N(t('UpgradeA'), /speed by ([\d.]+)%/) / 100 : 1;
      return { hit: 0, more: [active('Active', N(d, /ravens, dealing ([\d.]+)%/)), passive(`Passive (${n} Raven${k > 1 ? ', đánh ×' + k : ''})`, N(d, /enemies for ([\d.]+)%/), n * k)] };
    },
    [SHRED]: (d, t) => ({ hit: N(d, /1st Attack: Deal ([\d.]+)%/), more: [direct('Đòn 2', N(d, /2nd Attack: Deal ([\d.]+)%/)), direct('Đòn 3', N(t('UpgradeB'), /deals ([\d.]+)%/) || N(d, /move dealing ([\d.]+)%/))] }),
    [STONE]: (d) => ({ hit: N(d, /detonate them dealing ([\d.]+)%/), more: [direct('Channel (1 nhịp)', N(d, /Channeling deals ([\d.]+)%/))] }),
    [STRIKE]: (d, t, e) => {
      const hit = N(t('UpgradeB'), /deals ([\d.]+)% Lightning/) || N(d, DMG);
      return { hit, more: [t('UpgradeC') && direct('Nảy lại cùng mục tiêu', hit, { count: chains(e) })] };
    },
    [TORNADO]: (d, t) => ({ hit: N(d, DMG) * (1 + N(t('UpgradeC'), /deal \+?([\d.]+)% bonus/) / 100), more: [t('UpgradeB') && direct('Mini-Tornado', N(t('UpgradeB'), /dealing ([\d.]+)%/), { count: N(t('UpgradeB'), /into (\d+) Mini/) })] }),
    [TRAMPLE]: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeB') && direct('Rock Pillar', N(t('UpgradeB'), /deal ([\d.]+)%/))] }),
    [CREEPER]: (d, t, e) => {
      const n = countOf(e, CREEPER), sec = N(d, /damage over ([\d.]+) seconds\.?$/) || 2, k = (sec + N(t('Upgrade2'), /by ([\d.]+) seconds/)) / sec, c = t('UpgradeC');
      return { hit: 0, more: [dot(c ? 'Active · Toxic Vegetation' : 'Active', (c ? N(c, /dealing ([\d.]+)% total/) : N(d, /them for ([\d.]+)%/)) * k, c ? N(c, /for ([\d.]+) seconds/) : sec * k, 'Poison', { part: 'Companion' }),
        t('UpgradeB') && active('Active · Carnivorous', N(t('UpgradeB'), /deals ([\d.]+)% direct/) * k), dot(`Passive (${n} con)`, N(d, /applying ([\d.]+)%/), 6, 'Poison', { part: 'Companion Passive', count: n })] };
    },
    [SHEAR]: (d, t, e) => {
      const hit = N(d, DMG), a = t('UpgradeA'), b = t('UpgradeB'), p = ['Autumnal Crown', 'Aspect of the Calm Breeze'].find((x) => e.wears(x));
      return { hit, more: [a && direct('Quay về', hit * (1 + N(a, /deals ([\d.]+)% bonus/) / 100)), b && direct('Lưỡi gió thêm', N(b, /deal ([\d.]+)% damage/), { count: N(b, /Launch (\d+)/) }),
        t('UpgradeC') && bolt(N(t('UpgradeC'), /dealing ([\d.]+)%/)), p && dot(p, N(power(e, p), /deals ([\d.]+)% Poison/), 4, 'Poison')] };
    },
    [WOLVES]: (d, t, e) => {
      const n = countOf(e, WOLVES);
      return { hit: 0, more: [active(`Feral Dash (${n} Wolf)`, N(d, /target dealing ([\d.]+)%/), { count: n }), passive(`Passive (${n} Wolf)`, N(d, /enemies for ([\d.]+)%/), n)] };
    },
  };

  const TYPES = { [HOWL]: 'Poison', [CATA]: 'Lightning', [LSTORM]: 'Lightning', [STRIKE]: 'Lightning', [RABIES]: 'Poison', [CREEPER]: 'Poison',
    [CLAW]: { UpgradeA: 'Physical', UpgradeB: 'Lightning' }, [SHRED]: { UpgradeA: 'Lightning' }, [RAVENS]: { UpgradeB: 'Lightning' } };

  // dòng item riêng: [đuôi dòng, điều kiện, rổ riêng]
  const LINES = [
    [/ Attack Speed while Berserking$/, 'berserk', AS], [/ Damage while Berserking$/, 'berserk'], [/ Damage while in (Werebear|Werewolf|Human) form$/, 'in:$1'],
    [/ (Human|Werebear|Werewolf) (?:Skill )?Damage$/, 'kind:$1'], [/ (Earth|Storm|Nature Magic|Versatile|Shapeshifting|Defensive|Wrath) (?:Skill )?Damage$/, 'tags:$1'], [/ Summon Damage$/, 'tags:Companion'],
    [/ Damage while Healthy$/, 'healthy'], [/ Damage Reduction while Healthy$/, 'healthy', DR], [/ Poison Damage\.$/, 'type:Poison'], [/^x[\d.]+% Damage Over Time$/, 'dot'],
  ];

  // D3. Berserking
  const BERSERK = 0.25;
  const GIVES_BERSERK = /(?:\bgrants?|\bgain(?:s|ing)?|seconds of|\bbecom(?:e|ing)|\balways)\b(?:(?!\bwhile\b|\.)[^•])*?\bBerserk(?:ing)?\b/i;

  const cls = kit.define({
    name: 'Druid',
    mainStat: 'wil',
    mainStatRate: 0.001625, // FORMULA §3
    baseStats: { str: 80, dex: 80, int: 90, wil: 110 },
    resource: { name: 'Spirit', base: 100, regen: 0 }, resourceExtra,
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      'Mangled Aspect': (x, B) => [[x(/gain \+?([\d.]+)% increased Spirit/) / 100, 'bar:Shapeshifting', B.GAIN]],
    },
    tags: ['Defensive', 'Wrath', 'Nature Magic', 'Earth', 'Storm', 'Shapeshifting', 'Werebear', 'Werewolf', 'Human', 'Versatile', 'Mobility', 'Shout', 'Trap', 'Channeled'],
    FX, PARTS, LINES,
    KIND: { 'Dancing Bolt': /Dancing Bolt/, 'Tectonic Spike': /Tectonic Spike/ },
    GRANT: [['Earthbreaker', 'Landslide', 'Tectonic Spike']],
    GLYPH: [
      [/in Werebear form/, 'in:Werebear'], [/in Werewolf form/, 'in:Werewolf'], [/in Human form/, 'in:Human'], [/Companion Skills/, 'tags:Companion'], [/Dancing Bolts/, 'part:Dancing Bolt'],
      [/Earth Skills gain .*Critical Strike Damage/, 'crit&tags:Earth'], [/while Healthy/, 'healthy'], [/while Fortified/, ''], [/Poisoned targets/, 'poisoned'],
    ],
    COND: {
      berserk: (e) => e.berserk,
      kind: (e, arg) => !!e.sk && arg.some((x) => (FORMS.includes(x) ? formsOf(e, e.id).includes(x) : e.sk.tags.includes(x))),
      in: (e, arg) => inForms(e).some((f) => arg.includes(f)),
      barform: (e, arg) => barForms(e).some((f) => arg.includes(f)),
      baseform: (e) => !!e.sk && !turned(e, e.id).length,
      shift: (e) => barForms(e).length > 1,
      poisoned: (e) => poisons(e),
      earth: (e) => earthCast(e),
      petrify: (e) => e.onBar(PETRIFY) || rune(e, 'Yom') || earthCast(e),
      novuln: (e) => !e.ctx.vuln,
      ccvuln: (e) => !!(e.ctx.cc || e.ctx.vuln),
      stoic: (e) => e.setCount('Might of the Den Mother', 2),
    },
    COND_LABEL: { berserk: 'Berserking', kind: (a) => 'skill ' + a, in: (a) => 'đang ở dạng ' + a, barform: (a) => 'bar có skill ' + a, baseform: 'skill giữ dạng gốc', shift: 'bar có ≥ 2 dạng', poisoned: 'quái dính độc',
      petrify: 'quái bị Petrify', earth: 'bar có skill Earth / rune Que', novuln: 'quái không Vulnerable', ccvuln: 'CC hoặc Vulnerable', stoic: 'có Stoicism' },

    dtype(id, mods, e) {
      if (e && e.wears('Aspect of the Rabid Beast') && shifted(e, id)) return 'Poison'; // damage trực tiếp khi Shapeshift đổi thành Poison
      if (id === WOLVES && e && e.wears("Storm's Companion")) return 'Lightning';
      const t = TYPES[id];
      return typeof t === 'string' ? t : (t && t[Object.keys(t).find((k) => mods && mods.has(k))]) || 'Physical';
    },
    partType: (x, e, main) => (x.burst && e.wears('Aspect of the Rabid Beast') && shifted(e, e.id) ? 'Poison' : x.type || main),

    freeMods(e) {
      const out = [];
      if (e.wears('Greatstaff of the Crone')) out.push(['Greatstaff of the Crone', CLAW, ['UpgradeA', 'UpgradeB', 'UpgradeC']]);
      if (e.wears("Greenwalker's Oath")) out.push(["Greenwalker's Oath", CREEPER, ['UpgradeA']]);
      if (e.wears('Khamsin Steppewalkers')) out.push(['Khamsin Steppewalkers', BULWARK, ['UpgradeB']]);
      if (e.setCount("Nafain's Bestiary", 5)) COMPANIONS.forEach((id) => out.push(["Nafain's Bestiary 5 món", id, ['Upgrade1', 'Upgrade2', 'Upgrade3', 'Upgrade4']]));
      return out;
    },
    // Dolmen's Will: Wrath → Core, Hero of the Storm: bật tắt, hết Channeled (datamine, mô tả không ghi)
    dropTags: (s, m) => (s.id === BOULDER && m.key === 'UpgradeB' ? ['Wrath'] : s.id === D + 'LightningStorm' && m.key === 'UpgradeC' ? ['Channeled'] : FORMS.includes(m.name) && /becomes an?/.test(P.plain(m.desc)) ? FORMS.filter((f) => f !== m.name) : []),
    extraTags(e, s) {
      const out = [], id = s.id, to = turned(e, id);
      if (id === CLAW && e.mod(id, 'UpgradeC')) out.push('Mobility');
      if (to.some((f) => f !== 'Human')) out.push(...to, 'Shapeshifting');
      e.modKeys(id).forEach((k) => { const m = e.mod(id, k).split(s.name + ' ').slice(1).join(' ').match(/(?:^|\s)(?:is|becomes)(?: now)?(?: also)? an? (Storm|Earth|Core|Trap|Werewolf) Skill/); if (m) out.push(m[1]); });
      if (id === BOULDER && (e.mod(id, 'UpgradeB') || e.wears('Dolmen Stone') || e.wears('(REDESIGN) of Metamorphic Stone Aspect'))) out.push('Core');
      if (id === LACERATE && e.wears("Mad Wolf's Glee")) out.push('Core');
      if (id === WOLVES && e.wears("Storm's Companion")) out.push('Storm');
      out.push(...formsOf(e, id).filter((f) => f === 'Werewolf'));
      return [...new Set(out)];
    },
    COSTS: { [SHRED]: { UpgradeB: 25 } },
    // cost do đồ đổi (mô tả của món)
    itemCost: (e, id, c) => (id === BOULDER && e.wears('Dolmen Stone') ? 30 : id === BOULDER && e.wears('(REDESIGN) of Metamorphic Stone Aspect') ? 40 : id === LACERATE && e.wears("Mad Wolf's Glee") ? 100 : c),


    // Berserking bật khi build có nguồn (hoặc tick tay)
    state(e) { e.berserk = !(e.ctx.off || {}).berserking && (!!(e.ctx.on || {}).berserking || e.berserkFrom.length > 0); },
    berserkFrom(e) {
      const from = [], read = (label, html) => { if (GIVES_BERSERK.test(flat(html)) && !from.includes(label)) from.push(label); };
      e.bar.forEach((id) => {
        if (id === GRIZZLY) from.push('Grizzly Rage');
        e.modKeys(id).forEach((k) => read(`${e.data.skills[id].name} — ${e.modName(id, k)}`, e.mod(id, k)));
      });
      [...e.powers, ...charms(e)].forEach((p) => read(p.name, p.desc));
      return from;
    },
    // nguồn riêng: Berserking, bonus dạng, buff của skill trên bar
    luck: { 'Scythe Talons': (t) => ({ value: +(t.match(/([\d.]+)%\[x\] increased Lucky/) || [])[1], mult: true }) }, // Lucky Hit Chance (calc.js luckyHit)
    sources(e) {
      const out = [], add = (key, label, text, bucket, value, cond) => { if (value) out.push({ key, src: 'Buff', label, text, bucket, value, cond: cond || null }); };
      const fury = has(e, 'Fury of the Wilds') ? N(power(e, 'Fury of the Wilds'), /bonus is increased by \+?([\d.]+)%/) / 100 : 0;
      add('berserking', `Berserking (${e.berserkFrom.length ? e.berserkFrom.join(', ') : 'build chưa có nguồn'})`, `Berserking 25%[x]${fury ? ` + ${Math.round(fury * 1000) / 10}% (Fury of the Wilds)` : ''} damage, +15% Movement Speed`, 'misc_mult_list', BERSERK + fury, 'berserk');
      // bonus dạng (Shapeshifting): Werewolf +20% Attack Speed · Werebear 15% Damage Reduction, 20% Maximum Life; Shifter's Aspect tăng [x]
      const sh = e.aspect("Shifter's Aspect"), k = 1 + (sh ? N(flat(sh.desc), /increased by ([\d.]+)%/) / 100 : 0), at = e.wears('Aspect of the Shapeshifter') ? 'barform:' : 'in:', note = k > 1 ? ` (Shifter's ×${Math.round(k * 100) / 100})` : '';
      add('form:wolf', 'Dạng Werewolf' + note, 'Dạng Werewolf: +20% Attack Speed, +15% Movement Speed', AS, 0.2 * k, at + 'Werewolf');
      add('form:bear:dr', 'Dạng Werebear' + note, 'Dạng Werebear: 15% Damage Reduction, 20% Maximum Life', DR, 0.15 * k, at + 'Werebear');
      add('form:bear:life', 'Dạng Werebear' + note, 'Dạng Werebear: 15% Damage Reduction, 20% Maximum Life', LIFE, 0.2 * k, at + 'Werebear');
      const buff = (id, part, bucket, value, cond) => { if (e.onBar(id)) add(`buff:${id}:${bucket}`, e.data.skills[id].name + (part ? ` (${part})` : ''), e.text(id), bucket, value, cond); };
      const g = e.text(GRIZZLY);
      buff(GRIZZLY, 'đủ stack', 'misc_mult_list', (N(g, /max\. ([\d.]+)%/) + N(e.mod(GRIZZLY, 'UpgradeB'), /another ([\d.]+)%/)) / 100);
      if (!e.wears("Ifeh's Dire Totem")) buff(GRIZZLY, '', ARMOR, (N(g, /gaining \+?([\d.]+)% bonus Armor/) + N(e.mod(GRIZZLY, 'Upgrade2'), /additional \+?([\d.]+)%/)) / 100);
      buff(PETRIFY, '', CRIT, (N(e.text(PETRIFY), /take ([\d.]+)%\[x\] bonus Critical/) + N(e.mod(PETRIFY, 'Mod10'), /Gain \+?([\d.]+)%/)) / 100, 'crit');
      const boom = 1 + N(e.mod(ROAR, 'UpgradeA'), /increased by ([\d.]+)%/) / 100;
      buff(ROAR, '', DR, (N(e.text(ROAR), /damage dealt by ([\d.]+)%/) + N(e.mod(ROAR, 'Mod16'), /additional ([\d.]+)%/)) / 100 * boom);
      buff(ROAR, '', LIFE, N(e.mod(ROAR, 'Upgrade3'), /allies ([\d.]+)% bonus Maximum Life/) / 100 * boom);
      return out;
    },
  });
  // dòng cần tính theo số Companion / stack Stoicism / đứng yên
  const line = cls.line;
  cls.line = (t, pct) => {
    if (/% Damage Reduction per Companion\.?$/.test(t)) return [{ bucket: DR, value: 0, dyn: (e) => Math.min(0.9, pct * companions(e)), cond: null }];
    if (/% Damage Reduction per stack of Stoicism$/.test(t)) return [{ bucket: DR, value: pct * 20, cond: 'stoic' }];
    if (/^While standing still, you deal [\d.]+%\[x\] increased damage/.test(t)) return [{ bucket: 'misc_mult_list', value: pct, cond: null }];
    return line(t, pct);
  };
  P.CLASS.druid = cls;
})(window.P);
