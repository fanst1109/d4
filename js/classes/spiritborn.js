/* classes/spiritborn.js — mọi thứ RIÊNG của Spiritborn. Công thức: data/formula/FORMULA-spiritborn.md (đối chiếu hàm tính của maxroll).
 * Khung chung: js/classes/kit.js. `e` = P.calc.classEnv(): build + skill đang tính.
 */
(function (P) {
  'use strict';
  const { DMG, direct, one, dot, AS, CS, CRIT, CC, DR, ADD, LIFE, COST } = P.kit;
  const { N } = P.kit;
  const CROZIER = 'Sunstained War-Crozier';
  const S = 'Spiritborn_', J = S + 'Jaguar_', E = S + 'Eagle_', G = S + 'Gorilla_', C = S + 'Centipede_';
  const THRASH = J + 'Basic', RAKE = J + 'Core', COUNTER = J + 'Defensive', RAVAGER = J + 'Focus', RUSHING = J + 'Potency', HUNTER = J + 'Ultimate';
  const SPIKE = E + 'Basic', QUILL = E + 'Core', VORTEX = E + 'Focus', SOAR = E + 'Focus2', RAZOR = E + 'Potency1', SEEKER = E + 'Ultimate';
  const ROCK = G + 'Basic', HAND = G + 'Core', HIDE = G + 'Defensive1', STOMP = G + 'Defensive2', PAYBACK = G + 'Potency', PROTECTOR = G + 'Ultimate';
  const FIST = C + 'Basic', STINGER = C + 'Core', SCOURGE = C + 'Defensive', TOXIC = C + 'Focus', TOUCH = C + 'Potency', DEVOURER = C + 'Ultimate';
  const ARMOR = 'armor_pct', POISON_DOT = 'dot&type:Poison';

  // SB1. Spirit Hall: [thú, Primary, Secondary, Ultimate]
  const HALL = [['Jaguar', 'spiritborn_jaguar_sun_passive', 'spiritborn_jaguar_moon_passive', HUNTER], ['Eagle', 'spiritborn_eagle_sun_passive_alternate', 'spiritborn_eagle_moon_passive_alternate', SEEKER],
    ['Gorilla', 'spiritborn_gorilla_sun_passive', 'spiritborn_gorilla_moon_passive', PROTECTOR], ['Centipede', 'spiritborn_centipede_sun_passive', 'spiritborn_centipede_moon_passive', DEVOURER]];
  const SPIRITS = HALL.map((x) => x[0]);
  const ULT_TYPE = { [HUNTER]: 'Mobility', [SEEKER]: 'Focus', [PROTECTOR]: 'Defensive', [DEVOURER]: 'Potency' }; // Wushe Nak Pa
  const matched = (e) => HALL.find((x) => e.mech(x[1]) && e.mech(x[2])) || null; // 2 lựa chọn cùng thú (Loyalty's Mantle)
  const potency = (e) => (e.wears("Loyalty's Mantle") && matched(e) ? 2 : 1);
  const spiritsOf = (e) => SPIRITS.filter((x) => e.sk && e.sk.tags.includes(x)).length;
  const barSpirits = (e) => SPIRITS.filter((x) => e.bar.some((id) => e.tags(id).includes(x))).length;

  // SB2. Ferocity: số stack tối đa do calc.js đọc (stackInfo); ở đây chỉ thêm các nguồn CHO Ferocity riêng của class
  const MORE_FEROCITY = /(?:\b(?:grants?|granting|gains?|gaining)(?: you)? (?:a stack of|\d+)|Minimum) Ferocity/i;
  const rawSum = (e, re) => e.raw.reduce((a, r) => { const m = String(r.text).match(re); return a + (m ? +m[1] : 0); }, 0);
  const modTexts = (e) => e.bar.flatMap((id) => e.modKeys(id).map((k) => e.mod(id, k)));
  function ferocityFrom(e) {
    const out = [], moon = e.mech(HALL[0][2]), name = (id) => e.data.skills[id].name;
    if (moon) out.push(e.mechs.find((p) => p.id === HALL[0][2]).name);
    if (e.onBar(RAVAGER)) out.push(name(RAVAGER));
    e.bar.forEach((id) => e.modKeys(id).forEach((k) => { if (MORE_FEROCITY.test(e.mod(id, k)) || P.calc.GIVES_FEROCITY.test(e.mod(id, k))) out.push(`${name(id)} — ${e.modName(id, k)}`); }));
    e.powers.forEach((p) => { const t = P.plain(p.desc); if (MORE_FEROCITY.test(t) || P.calc.GIVES_FEROCITY.test(t)) out.push(p.name); });
    return out;
  }
  function ferocity(e) {
    const own = e.raw.some((r) => /1 Ferocity stack/.test(r.text)) || e.mechs.some((p) => P.calc.GIVES_FEROCITY.test(P.plain(p.desc))) || ferocityFrom(e).length > 0;
    return { on: !(e.ctx.off || {}).ferocity && (!!(e.ctx.on || {}).ferocity || own), max: P.calc.stackMax(e, 'Ferocity') };
  }
  const fero = (e) => { const f = ferocity(e); return f.on ? f.max : 0; };

  // SB3. Resolve
  const GIVES_RESOLVE = /\b(?:grants?|gains?|gaining|generates?|gives you)(?: a stack of| \d+)?(?: stacks? of)? Resolve\b/i;
  function resolve(e) {
    const on = e.wears('Band of First Breath') || [...e.bar.map(e.text), ...modTexts(e), ...e.powers.filter((p) => p.name !== "Peacemonger's Signet" || fero(e)).map((p) => P.plain(p.desc))].some((t) => GIVES_RESOLVE.test(t));
    if (!on) return 0;
    return P.calc.stackMax(e, 'Resolve');
  }

  // SB6. Chỉ số khác của build
  const maxVigor = (e) => e.maxResource;
  const resourceExtra = (e) => [['Ring of the Midday Hunt', e.wears('Ring of the Midday Hunt') ? 0.5 : 0, true]];
  // Block Chance: dòng đồ / Paragon / seal + aspect + bộ Wumba + skill trên bar (tính lúc hiệu ứng đang bật, như Paladin)
  const block = (e) => {
    const k = (id, key, re) => (e.onBar(id) ? N(e.mod(id, key), re) / 100 : 0);
    return P.kit.block(e, { resolve: resolve(e),
      chance: [["Wumba's Embrace (3)", e.setCount("Wumba's Embrace", 3) ? 0.3 : 0], ['Armored Hide (lúc bật)', e.onBar(HIDE) ? N(e.text(HIDE), /gaining \+?([\d.]+)% Block Chance/) / 100 : 0],
        ['Rock Splitter — Block and Vigor (lúc bật)', k(ROCK, 'Side1', /Block Chance by \+?([\d.]+)%/)], ['Payback (lúc bật)', k(PAYBACK, 'Side4', /grants \+?([\d.]+)% Block Chance/)]],
      dr: [['Armored Hide — Blocked Damage Reduction (lúc bật)', k(HIDE, 'Side1', /gain \+?([\d.]+)% Blocked/)]] });
  };
  const blockChance = (e) => block(e).chance;
  const moveSpeed = (e) => 1 + Math.min(1, rawSum(e, /^\+?([\d.]+)% Movement Speed$/) / 100);
  const baseArmor = (e) => Object.entries(e.v.gear || {}).reduce((a, [slot, g]) => a + (P.calc.baseStats(slot, g, e.data).armor || 0), 0);
  const circlePotency = (e) => 1 + ((e.v.paragon || {}).boards || []).reduce((a, b, i) => { const g = P.calc.glyphInfo(b, i, e.data); return a + (g && g.active && g.per && g.g.name === 'Ritual' ? g.per.value / 100 : 0); }, 0);
  // Convergence: Σ phần tăng damage của 6 hệ = Π(1 + [+]) (1 + rổ gear [x]) − 1
  const typeBonus = (e) => ['Physical', 'Fire', 'Lightning', 'Cold', 'Poison', 'Shadow'].reduce((a, t) => {
    const who = t === 'Physical' ? t : `(?:${t}|Non-Physical)`;
    return a + (1 + rawSum(e, new RegExp(`^\\+?([\\d.]+)% ${who} Damage$`, 'i')) / 100) * (1 + rawSum(e, new RegExp(`^\\+?([\\d.]+)%\\[x\\] ${who} Damage$`, 'i')) / 100)
      * (1 + rawSum(e, new RegExp(`^x([\\d.]+)% (?:${who}|All) Damage Multiplier$`, 'i')) / 100) - 1;
  }, 0);

  // SB7. Thorns. Datamine: Thorns_Flat_Total = Σ "+N Thorns" × (1 + Σ "+N% Thorns"); các dòng [x] nhân riêng
  const { num } = P.kit;
  function thorns(e) {
    const on = (id, k) => (e.onBar(id) ? e.mod(id, k) : ''), wumba = e.setCount("Wumba's Embrace", 2), name = (id, k) => `${e.data.skills[id].name} — ${(e.data.skills[id].mods.find((m) => m.key === k) || {}).name}`;
    const from = (id, k, re, d = 1, more = '') => [name(id, k) + more, num(on(id, k), re) / d];
    const spiney = ((e.v.paragon || {}).boards || []).some((b) => { const d = e.data.paragon.boards[b.id]; return d && (b.alloc || []).some((i) => d.cells[i] === 'Spiritborn_Legendary_002'); });
    return P.kit.thorns(e, { lapa: resolve(e) > 0,
      flat: [["Wumba's Embrace (2)", wumba ? 10000 : 0], from(ROCK, 'UpgradeA', /Thorns by ([\d.]+)/), from(SCOURGE, 'UpgradeC', /gaining ([\d.]+) Thorns/, 1, ' (1 quái)')],
      pct: [from(DEVOURER, 'Side4', /([\d.]+)% increased Thorns/, 100), from(HIDE, 'Side2', /Thorns by ([\d.]+)%/, 100), from(PAYBACK, 'UpgradeC', /Thorns by ([\d.]+)%/, 100), ['Spiney Skin', spiney ? 1 : 0]],
      mult: [from(TOXIC, 'Side2', /Thorns by ([\d.]+)%/, 100), ["Wumba's Embrace (2)", wumba ? 0.6 : 0]] });
  }
  // Primary Gorilla: đánh bằng skill Gorilla gây thêm 150% Thorns. Wumba's Embrace (5) cho miễn phí, +250% potency
  const gorillaHall = (e) => { // → [% Thorns, cách ra số đó]
    const src = '150% (Spirit Hall Primary Gorilla)';
    if (e.setCount("Wumba's Embrace", 5)) return [150 * 3.5, src + " × 3.5 (Wumba's Embrace (5): +250% potency)"];
    const k = e.mech(HALL[2][1]) ? potency(e) : 0;
    return [150 * k, k > 1 ? `${src} × ${k} (Loyalty's Mantle)` : src];
  };
  // Các đòn Thorns của 1 lần tung skill (không gồm phần tự nổ khi bị đánh / Block / né)
  function thornsParts(e, t, hits) { // hits: skill có đòn đánh
    const list = [], hit = (label, pct, count, how) => pct && list.push(direct(label, pct, { count, how }));
    if (e.id === ROCK) hit('Thorns · đòn thứ 3', num(t('UpgradeA'), /deals ([\d.]+)% of your Thorns/));
    if (e.id === HAND) hit('Thorns', num(t('UpgradeB'), /and ([\d.]+)% of your Thorns/));
    if (e.id === SCOURGE && t('UpgradeC')) hit('Thorns (The Beast Within)', num(t('UpgradeC'), /dealing ([\d.]+)% against/), 1 + Math.floor(num(t('UpgradeC'), /for ([\d.]+) seconds?\.?\s*$/) / num(t('UpgradeC'), /every ([\d.]+) seconds?/) + 1e-6));
    if (e.id === HIDE && t('UpgradeB')) { hit('Thorns · lúc bật', num(t('UpgradeB'), /Activating Armored Hide deals ([\d.]+)%/)); hit('Thorns · Evade xuyên qua quái', num(t('UpgradeB'), /you deal ([\d.]+)% of your Thorns/)); }
    if (e.id === PAYBACK && e.aspect('Aspect of Bristling Vengeance')) hit('Thorns (Bristling Vengeance)', num(e.aspect('Aspect of Bristling Vengeance').desc, /deals ([\d.]+)% of your Thorns/));
    if (e.id === PROTECTOR && t('Side4')) hit('Thorns (mỗi 1.5 giây)', num(t('Side4'), /deals ([\d.]+)%/), Math.floor((num(e.text(PROTECTOR), /for ([\d.]+) seconds/) + num(t('UpgradeA'), /additional ([\d.]+) seconds/)) / 1.5 + 1e-6));
    if ((hits || list.length) && e.tags(e.id).includes('Gorilla')) { const [pct, how] = gorillaHall(e); hit('Thorns · Spirit Hall Gorilla', pct, undefined, how); }
    const maxt = e.unique("Balazan's Maxtlatl");
    if (maxt) { const k = num(maxt.desc, /for ([\d.]+)% of your Thorns/); hit("Thorns · Balazan's Maxtlatl", k); list.push(dot("Thorns · Balazan's Maxtlatl (độc, đủ stack)", k * num(maxt.desc, /deals ([\d.]+)% of this damage/) / 100 * 4, 3, 'Poison', { how: `${k}% × ${num(maxt.desc, /deals ([\d.]+)% of this damage/)}% × 4 stack` })); }
    return P.kit.thornsHits(list, () => thorns(e)).map((x) => ({ type: 'Physical', ...x }));
  }

  // Skill tạo ra Pestilent Swarm / Spirit Storm / độc / Spark / Weaken / Knock Down
  const KIND = { 'Pestilent Swarm': /Pestilent\sSwarm/, 'Spirit Storm': /Spirit\sStorm/, Poison: /Poison(?:ing|s|ed)? (?:damage|them|enemies)|Poisoning them|trail of poison/i, Spark: /Sparks enemies|Sparking damage|Spirit\sStorm/,
    Weaken: /\bWeakens?\b|\bWeakening\b|\bare Weakened\b/, 'Knock Down': /\bKnocks? Down\b|\bKnocking Down\b/ };

  // SB5. Hiệu ứng: n = mọi số "N%" trong mô tả, theo thứ tự (đã chia 100). Dòng = [giá trị | (e) => giá trị, điều kiện, rổ, tên phần]. [] = không vào damage của skill
  const FX = {
    // --- Spirit Hall ---
    'mech:spiritborn_jaguar_sun_passive': (n) => [[n[1] * 5]],
    'mech:spiritborn_eagle_moon_passive_alternate': (n) => [[(e) => n[0] * potency(e), 'vuln'], [(e) => n[1] * potency(e), null, CC]],
    'mech:spiritborn_gorilla_moon_passive': (n) => [[(e) => n[0] * potency(e), 'resolve', ARMOR]],
    'mech:spiritborn_centipede_sun_passive': (n) => [[n[0] * 8, null, DR]],
    // --- aspect ---
    'Neurotoxic Aspect': (n) => [[n[0], 'type:Non-Physical&hinder']],
    'Accelerating Aspect': (n) => [[n[0], 'bar:Core', AS]],
    'Aspect of the Moonrise': (n) => [[n[0] * 5, 'bar:Basic', AS], [n[1], 'tags:Basic']],
    'Wildbolt Aspect': (n) => [[n[0]]],
    'Aspect of the Dark Dance': (n) => [[n[1], 'tags:Core']],
    'Great Storm Aspect': (n) => [[n[1], 'fero', DR]],
    "Cremator's Aspect": (n) => [[n[0], 'op&type:Fire']],
    'Aspect of Accursed Touch': () => [],
    'Writhing Aspect': (n) => [[n[0] * 10, 'dot']],
    'Aspect of Frenzied Onslaught': () => [],
    'Aspect of Reanimation': (n) => [[n[0], 'tags:Summon']],
    'Hellbent Commander Aspect': (n) => [[n[0], 'tags:Summon']],
    'Aspect of Spiked Armor': (n) => [[n[0], null, ARMOR]],
    "Aspect of Glynn's Anvil": (n) => [[(e) => Math.min(n[0] * resolve(e), n[1]), 'resolve', DR]],
    'Aspect of Heavenly Strength': (n) => [[n[0], 'twohand', DR]],
    'Aspect of Debilitating Toxins': (n) => [[n[0], null, DR], [n[1], 'poisoned', DR]],
    'Vanquishing Aspect': (n) => [[n[0], 'cc']],
    'Ruthless Aspect': (n) => [[n[0], 'tags:Jaguar', CC], [n[1], 'tags:Jaguar&injured']],
    'Aspect of Rallying Reversal': (n) => [[n[0], null, DR]],
    'Aspect of Wild Claws': (n) => [[n[1], 'tags:Jaguar']],
    'Aspect of Unyielding Hits': (n) => [[(e) => Math.min(2000, n[0] * baseArmor(e)), 'bar:Gorilla', 'weapon_flat']],
    'Aspect of Combined Strikes': (n) => [[(e) => n[0] * e.bar.filter((id) => e.tags(id).includes('Basic')).length, 'bar:Basic']],
    'Aspect of Infestation': () => [], // đòn riêng (PARTS)
    'Aspect of Endless Talons': () => [],
    'Aspect of Falling Feathers': () => [],
    "Reaper's Aspect": (n) => [[n[1], 'tags:Eagle&poisoned', CC], [n[2], 'tags:Eagle&poisoned']],
    'Unrelenting Aspect': (n) => [[n[0], 'has:Knock Down']],
    'Rebounding Aspect': (n) => [[n[1], null, CC]],
    'Aspect of Pestilence': (n) => [[n[0], 'part:Pestilent Swarm']],
    'Insatiable Aspect': (n) => [[n[0], 'tags:Centipede&nocc'], [n[1], 'tags:Centipede&cc', null, 'Crowd Controlled']],
    'Aspect of Redirected Force': (n) => [[(e) => n[0] * blockChance(e) * 2, 'crit', CRIT]],
    'Aspect of Fleet Wings': (n) => [[(e) => n[0] * moveSpeed(e), 'tags:Eagle']],
    'Aspect of Plains Power': (n) => [[(e) => n[1] * fero(e) * circlePotency(e), 'bar:Jaguar&fero']],
    'Aspect of Forest Power': (n) => [[(e) => n[2] * circlePotency(e), 'bar:Gorilla', ARMOR]],
    'Aspect of Endurance': (n) => [[n[1], null, DR]],
    'Aspect of Kinetic Suppression': (n) => [[n[0], 'tags:Defensive&resolve']],
    'Aspect of Turbulence': (n) => [[n[0], 'skill:Soar&notpart:Vortex']],
    'Aspect of Apprehension': (n) => [[n[1], 'cc']],
    'Aspect of Potent Exchange': (n) => [[n[0], 'tags:Potency&resolve']],
    'Aspect of Supremacy': (n) => [[n[0] * 5, 'bar:Ultimate']],
    // --- unique ---
    "Arioc's Needle": (n) => [[n[0] * n[1]]],
    'Blood-Mad Idol': (n) => [[0.25, null, null, 'Berserking'], [n[1], null, null, 'Burning']],
    "Sunbird's Gorget": () => [],
    'Protean Heart': (n) => [[n[1], 'base:Gorilla', DR], [n[2], 'base:Jaguar', AS], [n[4], 'spirits2', 'main_stat_pct']],
    "Widow's Web": (n) => [[(e) => e.crit * (n[0] - 1), POISON_DOT]],
    'Scorn of the Earth': (n) => [[n[0], 'skill:Soar&notpart:Vortex']],
    "Tyrael's Might": (n) => [[n[0], null, DR]],
    'Jacinth Shell': (n) => [[(e) => Math.min(0.9, n[0] * e.bar.filter((id) => /Cooldown:/.test(e.text(id))).length), null, DR]],
    'Wushe Nak Pa': () => [[0.15, 'hunterhall', null, 'Spirit Hall Jaguar']],
    'Nesekem, the Herald': () => [[1, null, CC]],
    'Fists of Fate': (n) => [[(n[0] + n[1]) / 2 - 1]],
    'Craze of the Dead God': (n) => [[-n[0], 'hit']],
    'Hesha e Kesungi': (n) => [[n[0], 'tags:Gorilla&protector&nocc'], [n[0] * 2, 'tags:Gorilla&protector&cc', null, 'Knocked Down / Boss']],
    'Harmony of Ebewaka': (n) => [[(e) => n[0] * spiritsOf(e)]],
    "Loyalty's Mantle": (n) => [[n[2], 'loyal'], [n[1], 'loyal', COST]],
    'Protection of the Prime': (n) => [[n[0], null, DR]],
    [CROZIER]: (n) => [[n[1], 'tags:Potency&bar:Focus']],
    'Rod of Kepeleke': (n) => [[(e) => n[0] * maxVigor(e), 'crit&tags:Core', CRIT], [1, 'tags:Core', CC, 'chắc chắn Crit'], [1, 'tags:Core', COST]],
    'Wendigo Brand': (n) => [[n[0] * 50, 'other']],
    "Thundergod's Blessing": (n) => [[n[0] * n[1], 'type:Lightning&close']],
    'Band of First Breath': (n) => [[n[0]]],
    "Peacemonger's Signet": (n) => [[n[0], 'fero'], [n[1], 'fero', ARMOR]],
    'Ring of the Midday Hunt': (n) => [[n[1], POISON_DOT + '&fero']],
    // --- node Legendary ---
    'node:Viscous Shield': (n) => [[n[0] * 100]],
    'node:Bitter Medicine': (n) => [[n[2], POISON_DOT]],
    'node:Revealing': (n) => [[n[1], 'nocc'], [n[1] * 2, 'cc', null, 'Crowd Controlled']],
    'node:Drive': (n) => [[n[0] * 20]],
    'node:Convergence': (n) => [[(e) => Math.min(n[1], n[0] * typeBonus(e))]],
    'node:Swarm of Storms': (n) => [[n[0], 'makes:Pestilent Swarm,Spirit Storm'], [n[1], 'part:Storm Feather']],
    // --- glyph: phần chính · "+" = Additional Bonus ---
    'glyph:Guzzler': (n) => [[n[0], 'healthy']],
    'glyph:Guzzler+': (n) => [[n[2]]],
    'glyph:Turf+': (n) => [[n[0], 'close', DR]],
    'glyph:Revenge+': (n) => [[n[1]]],
    'glyph:Fulminate+': (n) => [[n[0], 'type:Lightning&hi']],
    'glyph:Outmatch': (n) => [[n[0], 'healthy']],
    'glyph:Spirit+': (n) => [[n[1]]],
    'glyph:Menagerist': (n) => [[n[0], 'tags:Incarnate']],
    'glyph:Menagerist+': (n) => [[(e) => n[0] * barSpirits(e)]],
    'glyph:Hone+': (n) => [[n[1], 'bar:Jaguar', CC]],
    'glyph:Consumption+': (n) => [[(e) => n[0] * 3 * ((e.onBar(TOUCH) ? 1 : 0) + (e.bar.some((id) => e.makes(e.data.skills[id], 'Pestilent Swarm')) ? 1 : 0))]],
    'glyph:Ritual+': (n) => [[n[0], 'circle'], [n[1], 'circle', DR]],
    'glyph:Jagged Plume': (n) => [[n[0], 'tags:Eagle']],
    'glyph:Innate+': (n) => [[n[0], 'bar:Incarnate', DR]],
    'glyph:Colossal+': (n) => [[(e) => n[0] * resolve(e), 'resolve']],
    'glyph:Talon+': (n) => [[n[0], 'crit&tags:Eagle', CRIT]],
    'glyph:Fester+': (n) => [[n[0], 'tags:Centipede&cc']],
    // --- bonus set (đủ N món) ---
    "set:Balazan's Bite:2": (n) => [[n[0], POISON_DOT, null, 'kéo dài']],
    "set:Balazan's Bite:3": (n) => [[n[0], null, LIFE]],
    "set:Balazan's Bite:5": (n) => [[n[0], 'onbar:Scourge&type:Poison']],
    "set:Wumba's Embrace:3": (n) => [[n[1], null, DR]],
    "set:Wumba's Embrace:5": (n) => [[n[0], 'tags:Gorilla']],
    "set:Rezoka's Rage:2": (n) => [[(e) => n[0] * 5 * prowess(e), 'tags:Jaguar', CS], [(e) => n[1] * 5 * prowess(e), 'crit&tags:Jaguar', CRIT]],
    "set:Rezoka's Rage:3": (n) => [[(e) => n[1] * 5 * prowess(e), null, DR]],
    "set:Rezoka's Rage:5": (n) => [[(e) => n[1] * fero(e), 'tags:Jaguar&fero']],
    "set:Kwatli's Grace:2": (n) => [[n[0], 'tags:Eagle']],
    "set:Kwatli's Grace:3": (n) => [[n[0], null, DR]],
    "set:Kwatli's Grace:5": (n) => [[n[1], 'tags:Eagle']],
    'set:Bliss of the Multitude:2': (n) => [[(e) => n[0] * spiritsOf(e)]],
    'set:Bliss of the Multitude:5': (n) => [[n[1]]],
    // --- nhánh skill: "<skill>:<nhánh>" ---
    [THRASH + ':UpgradeA']: (n) => [[n[2], 'part:Wanton Rampage']],
    [THRASH + ':UpgradeB']: (n) => [[n[0], 'skill:Thrash&part:3rd Attack']],
    [THRASH + ':Side4']: (n) => [[n[1], 'skill:Thrash']],
    [RAKE + ':Side4']: (n) => [[(e) => n[0] * fero(e), 'skill:Rake&main&fero'], [(e) => N(e.mod(RAKE, 'Side4'), /reduced by ([\d.]+)/) * fero(e) / N(e.text(RAKE), /Vigor Cost: ([\d.]+)/), 'skill:Rake&fero', COST]],
    [RAVAGER + ':UpgradeA']: (n) => [[n[0], 'skill:Ravager&nonelite'], [n[1], 'skill:Ravager&elite', null, 'Elite / Boss']],
    [RUSHING + ':Side1']: (n) => [[n[1], 'skill:Rushing Claw']],
    [RUSHING + ':UpgradeB']: (n) => [[(e) => n[0] * (N(e.mod(RUSHING, 'UpgradeB'), /has (\d+) Maximum/) + (e.mod(RUSHING, 'Side2') ? 1 : 0) + (e.wears(CROZIER) ? 1 : 0)), 'skill:Rushing Claw']],
    [HUNTER + ':UpgradeB']: (n) => [[(e) => n[0] * fero(e), 'skill:The Hunter&fero']],
    [SPIKE + ':Side3']: (n) => [[n[0], 'skill:Thunderspike&has:Spark']],
    [QUILL + ':Side1']: (n) => [[n[0], 'skill:Quill Volley&vuln']],
    [QUILL + ':UpgradeB']: (n) => [[n[1], 'crit&skill:Quill Volley', CRIT]],
    [VORTEX + ':UpgradeB']: (n) => [[n[0], 'skill:Vortex'], [n[2], 'onbar:Vortex', DR]],
    [SOAR + ':Side4']: (n) => [[n[0], 'skill:Soar&notpart:Vortex']],
    [RAZOR + ':UpgradeA']: (n) => [[n[1] * 5, 'skill:Razor Wings']],
    [RAZOR + ':Side2']: (n) => [[n[1], 'skill:Razor Wings']],
    [SEEKER + ':UpgradeB']: (n) => [[n[1], 'skill:The Seeker']],
    [HAND + ':Side1']: (n) => [[n[1], 'skill:Crushing Hand']],
    [STOMP + ':UpgradeA']: (n) => [[n[0], 'onbar:Concussive Stomp', DR]],
    [STOMP + ':UpgradeB']: (n) => [[n[0], 'skill:Concussive Stomp&elite']],
    [STOMP + ':Side4']: (n) => [[n[0], 'skill:Concussive Stomp']],
    [PAYBACK + ':UpgradeA']: (n) => [[n[0], 'onbar:Payback', DR]],
    [PAYBACK + ':Side1']: (n) => [[n[1], 'skill:Payback']],
    [PROTECTOR + ':Side1']: (n) => [[n[0], 'skill:The Protector']],
    [PROTECTOR + ':UpgradeB']: (n) => [[n[1] * 3, 'skill:The Protector&resolve']],
    [PROTECTOR + ':Side4']: () => [], // Thorns
    [FIST + ':UpgradeB']: (n) => [[n[1], 'skill:Withering Fist&dot']],
    [STINGER + ':UpgradeA']: (n) => [[n[0], 'skill:Stinger&poisoned']],
    [STINGER + ':Side2']: (n) => [[n[0], 'skill:Stinger&main']],
    [STINGER + ':Side4']: (n) => [[n[0], 'skill:Stinger&weaken']],
    [SCOURGE + ':UpgradeA']: (n) => [[n[0], 'onbar:Scourge', DR]],
    [SCOURGE + ':UpgradeB']: (n) => [[n[1], 'skill:Scourge&extra&vuln']],
    [TOXIC + ':UpgradeB']: (n) => [[n[0], 'onbar:Toxic Skin', ARMOR]],
    [TOXIC + ':UpgradeC']: () => [], // Critical Strike Damage [+]: sources
    [TOUCH + ':Side2']: (n) => [[n[0], 'skill:Touch of Death&weaken']],
    [DEVOURER + ':UpgradeA']: (n) => [[n[1], 'onbar:The Devourer&type:Poison']],
    [DEVOURER + ':Side2']: (n) => [[n[0], 'onbar:The Devourer&' + POISON_DOT]],
  };
  const prowess = (e) => (e.setCount("Rezoka's Rage", 5) ? 1.25 : 1);

  // Hệ damage theo thú, nhánh C đổi hệ
  const TYPES = {
    [THRASH]: { base: 'Fire', UpgradeC: 'Lightning' }, [RAKE]: { base: 'Fire', UpgradeC: 'Physical' }, [COUNTER]: { base: 'Fire', UpgradeC: 'Poison' }, [RAVAGER]: { base: 'Fire', UpgradeC: 'Physical' },
    [RUSHING]: { base: 'Fire', UpgradeC: 'Lightning' }, [HUNTER]: 'Fire',
    [SPIKE]: { base: 'Lightning', UpgradeC: 'Poison' }, [QUILL]: { base: 'Lightning', UpgradeC: 'Fire' }, [VORTEX]: { base: 'Lightning', UpgradeC: 'Poison' }, [SOAR]: { base: 'Lightning', UpgradeC: 'Fire' },
    [RAZOR]: { base: 'Lightning', UpgradeC: 'Physical' }, [SEEKER]: 'Lightning',
    [ROCK]: { base: 'Physical', UpgradeC: 'Fire' }, [HAND]: { base: 'Physical', UpgradeC: 'Poison' }, [HIDE]: { base: 'Physical', UpgradeC: 'Fire' }, [STOMP]: { base: 'Physical', UpgradeC: 'Lightning' },
    [PAYBACK]: { base: 'Physical', UpgradeC: 'Poison' }, [PROTECTOR]: 'Physical',
    [FIST]: { base: 'Poison', UpgradeC: 'Physical' }, [STINGER]: { base: 'Poison', UpgradeC: 'Lightning' }, [SCOURGE]: 'Poison', [TOXIC]: { base: 'Poison', UpgradeC: 'Fire' }, [TOUCH]: { base: 'Poison', UpgradeC: 'Lightning' }, [DEVOURER]: 'Poison',
  };

  // SB4. Các đòn của từng skill
  const scaled = (e, name, re) => { const a = e.aspect(name); return a ? N(P.plain(a.desc), re) / 100 : 0; };
  const swarm = (e, pct, count = 1, label = 'Pestilent Swarm') => [direct(label, pct, { part: 'Pestilent Swarm', type: 'Poison', count }),
    dot(label + ' · Infestation', pct * scaled(e, 'Aspect of Infestation', /deal ([\d.]+)%/), 6, 'Poison', { part: 'Pestilent Swarm', count })];
  const storm = (e, pct, count = 1) => [dot('Spirit Storm', pct, 2, 'Lightning', { part: 'Spirit Storm', count }),
    dot('Spirit Storm · Endless Talons', pct * scaled(e, 'Aspect of Endless Talons', /additional ([\d.]+)%/), 3, 'Lightning', { part: 'Spirit Storm', count })];
  const sparks = (txt) => N(txt, /Sparks? enemies for ([\d.]+)%/i);
  const every = (txt, sec) => Math.floor(sec / N(txt, /every ([\d.]+) seconds?/) + 1e-6);
  // Basic Skill: đòn thường + đòn thứ 3. Sepazontec: luôn là đòn thứ 3, cứ 3 lần tung có 1 lần đánh 3 nhịp → trung bình × 5/3
  function combo(e, normal, third, rest, only) {
    const sep = e.wears('Sepazontec'), k = sep ? 5 / 3 : 1;
    const own = third.filter(Boolean).map((x) => ({ ...x, part: '3rd Attack', main: true }));
    return { hit: sep || only ? 0 : normal, more: [...own, ...(rest || []).flat().filter(Boolean)].map((x) => ({ ...x, pct: x.pct * k })) };
  }
  const third = (pct, count) => direct('Đòn thứ 3', pct, { count });
  const landingVortex = (e) => (e.wears('Aspect of Turbulence') || e.wears('Scorn of the Earth')) && direct('Vortex (chỗ đáp)', N(e.text(VORTEX), /deals ([\d.]+)% damage/), { part: 'Vortex', type: 'Lightning' });
  const PARTS = {
    [THRASH]: (d, t, e) => {
      const c = t('UpgradeC'), a = t('UpgradeA'), last = c ? N(c, /deals ([\d.]+)% damage/) : N(d, /a total of ([\d.]+)%/), odds = N(a, /have a ([\d.]+)% chance/);
      return combo(e, N(d, DMG), [third(last)], [a && !e.wears('Sepazontec') && direct(`Đòn thứ 3 từ đòn 1 / 2 (${odds}% cơ hội)`, last * odds / 100, { part: 'Wanton Rampage' }), c && storm(e, sparks(c))], !!t('UpgradeB'));
    },
    [RAKE]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      if (c) return { hit: N(c, /dealing ([\d.]+)% damage/) };
      return { hit: N(d, /dealing ([\d.]+)% damage/), more: [direct('Nổ', N(d, /additional ([\d.]+)% damage/)), b && direct('Đòn kéo', N(b, /again for ([\d.]+)%/)),
        a && direct('Spirit Jaguar', N(a, /dealing ([\d.]+)% damage/)), a && direct('Spirit Jaguar · nổ', N(a, /exploding for ([\d.]+)%/))] };
    },
    [COUNTER]: (d, t, e) => {
      const b = t('UpgradeB'), c = t('UpgradeC'), sec = N(c, /second for ([\d.]+) seconds/) + (t('Side4') ? 1 : 0);
      return { hit: N(d, DMG), more: [b && direct('Trả đòn diện rộng', N(b, DMG)), c && swarm(e, N(c, /deal ([\d.]+)% damage each second/), N(c, /Send out (\d+)/) * sec, `Pestilent Swarm (3 con × ${sec} giây)`)] };
    },
    [RAVAGER]: (d, t) => ({ hit: N(d, /additional ([\d.]+)% damage/), more: [t('UpgradeB') && direct('Khi 1 skill hồi xong', N(t('UpgradeB'), /deal ([\d.]+)% damage/)), t('UpgradeC') && direct('Khi nhận Resolve', N(t('UpgradeC'), /deal ([\d.]+)% damage/))] }),
    [RUSHING]: (d, t, e) => ({ hit: N(d, /total of ([\d.]+)%/), more: [(t('UpgradeA') || (!t('UpgradeB') && !t('UpgradeC') && e.wears('Rip and Tear Aspect'))) && direct('Nhát thêm (4+ Charge)', N(d, /total of ([\d.]+)%/) / 2)] }),
    [HUNTER]: (d, t) => ({ hit: N(d, DMG), more: [direct(`Các nhát chém (${N(d, /over (\d+) strikes/) + N(t('UpgradeB'), /additional (\d+) times/)})`, N(d, /area for ([\d.]+)% total/) * (1 + N(t('UpgradeB'), /additional (\d+) times/) / N(d, /over (\d+) strikes/))), t('UpgradeC') && direct('Gorilla', N(t('UpgradeC'), /dealing ([\d.]+)% Physical/), { type: 'Physical' })] }),
    [SPIKE]: (d, t, e) => {
      const a = t('UpgradeA'), c = t('UpgradeC');
      return combo(e, N(d, DMG), [third(N(d, /further, dealing ([\d.]+)%/)), a && direct('Đòn thứ 3 · kéo về', N(a, /again for ([\d.]+)%/))], [c && dot('Vệt độc', N(c, /deals ([\d.]+)% damage over/), 6)]);
    },
    [QUILL]: (d, t) => {
      const c = t('UpgradeC'), a = t('UpgradeA');
      if (c) return { hit: 0, more: [one('Lông', N(c, /out (\d+) piercing/), N(c, /deal ([\d.]+)% damage twice/) * 2)] };
      const n = N(d, /Hurl (\d+) feathers/) + N(t('Side2'), /out (\d+) additional/) + N(t('Side2'), /shoot out (\d+) more/);
      return { hit: 0, more: [one('Lông', n, N(d, /each dealing ([\d.]+)%/) * (t('Side3') ? 2 : 1)), a && direct('Lông nổ', N(a, /dealing ([\d.]+)%/))] };
    },
    [VORTEX]: (d, t) => {
      const a = t('UpgradeA'), c = t('UpgradeC');
      return { hit: N(d, DMG), more: [a && dot('Spark', sparks(a), 2), c && direct('Đàn côn trùng', N(c, /dealing ([\d.]+)% damage/)), c && dot('Poison nova', N(c, /for ([\d.]+)% damage over/), 5)] };
    },
    [SOAR]: (d, t, e) => {
      const b = t('UpgradeB'), c = t('UpgradeC'), sec = N(b, /for ([\d.]+) seconds after landing/);
      return { hit: c ? N(c, /dealing ([\d.]+)% damage twice/) * 2 : N(d, DMG), more: [b && dot(`Đám mây (${sec} giây)`, N(b, /deals ([\d.]+)% Sparking/) * sec, sec), b && storm(e, N(b, /enemies for ([\d.]+)%/), N(b, /conjures (\d+)/)), landingVortex(e)] };
    },
    [RAZOR]: (d, t, e) => (t('UpgradeC') ? { hit: N(t('UpgradeC'), /dealing ([\d.]+)% damage every/) } : { hit: N(d, /dealing ([\d.]+)% damage each way/) * 2, more: [t('UpgradeA') && storm(e, sparks(t('UpgradeA')))] }),
    [SEEKER]: (d, t, e) => ({ hit: N(d, DMG), more: [direct('Cất cánh', N(d, /off dealing ([\d.]+)%/)), t('UpgradeA') && storm(e, sparks(t('UpgradeA'))),
      t('UpgradeC') && direct('Jaguar · chém', N(t('UpgradeC'), /dealing ([\d.]+)% Fire/), { type: 'Fire', count: N(t('UpgradeC'), /slashing (\d+) times/) })] }),
    [ROCK]: (d, t, e) => {
      const c = t('UpgradeC');
      return combo(e, N(d, DMG), [c ? third(N(c, /dealing ([\d.]+)% damage each/), 2 + (fero(e) >= 4 ? 1 : 0)) : third(N(d, /around you, dealing ([\d.]+)%/))]);
    },
    [HAND]: (d, t) => {
      const a = t('UpgradeA'), b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: b ? N(b, /dealing ([\d.]+)% damage/) : N(d, /each deal ([\d.]+)%/) * N(d, /creating (\d+) shockwaves/), more: [a && direct('Đập thêm (mỗi lần thứ 3, chia đều)', N(a, /dealing ([\d.]+)%/) / 3, { count: N(a, /smashes (\d+) additional/) }),
        c && dot('Poisoning', N(c, /for ([\d.]+)% damage over/), 6)] };
    },
    [HIDE]: (d, t) => ({ hit: N(t('UpgradeC'), /dealing ([\d.]+)% damage twice/) * 2 }),
    [STOMP]: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeC') && dot('Spark', sparks(t('UpgradeC')) || N(t('UpgradeC'), /enemies for ([\d.]+)%/), 2)] }),
    [PAYBACK]: (d, t) => ({ hit: t('UpgradeB') ? N(t('UpgradeB'), /deals ([\d.]+)% damage/) : N(d, DMG), more: [t('UpgradeC') && dot('Poisoning', N(t('UpgradeC'), /for ([\d.]+)% damage over/), 6)] }),
    [PROTECTOR]: (d, t, e) => {
      const sec = N(d, /for ([\d.]+) seconds/) + N(t('UpgradeA'), /additional ([\d.]+) seconds/), n = every(d, sec), b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: N(d, DMG) * n, more: [b && direct(`Quanh người (${n} nhịp)`, N(b, DMG), { count: n }), c && dot(`Poisoning (${sec} giây)`, N(c, /for ([\d.]+)% damage each second/) * sec, sec, 'Poison'), c && swarm(e, N(c, /that deal ([\d.]+)%/))] };
    },
    [FIST]: (d, t, e) => {
      const r = combo(e, N(d, DMG), [t('UpgradeC') && direct('Đòn thứ 3 · sóng chấn động', N(t('UpgradeC'), /deals ([\d.]+)% damage/))], [dot('Poisoning', N(d, /applying ([\d.]+)%/), t('Side4') ? 8 : 6)]);
      return { ...r, hit: r.hit || N(d, DMG) * 5 / 3 };
    },
    [STINGER]: (d, t, e) => {
      const b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: c ? N(c, /dealing ([\d.]+)% damage/) : N(d, DMG), more: [b && swarm(e, N(b, /deal ([\d.]+)%/), N(b, /spawns (\d+)/)), c && storm(e, sparks(c)), c && direct('Spirit Storm khác nổ', N(c, /also deal ([\d.]+)%/), { part: 'Spirit Storm' })] };
    },
    [SCOURGE]: (d, t) => ({ hit: 0, more: [dot('Poisoning', N(d, /applying ([\d.]+)%/), 6), t('UpgradeB') && direct('Scourge Commander', N(t('UpgradeB'), /extra ([\d.]+)%/))] }),
    [TOXIC]: (d, t) => {
      const c = t('UpgradeC');
      const n = c ? Math.floor((N(c, /seconds for ([\d.]+) seconds/) + (t('Side4') ? 2 : 0)) / N(c, /every ([\d.]+) seconds/) + 1e-6) : 0;
      return { hit: 0, more: [dot('Độc trên da', N(d, /for ([\d.]+)% damage over/), 6), t('UpgradeA') && dot('Toxic Glob', N(t('UpgradeA'), /apply ([\d.]+)%/), 6), c && direct(`Tự chém (${n} nhịp)`, N(c, /for ([\d.]+)% damage every/), { count: n })] };
    },
    [TOUCH]: (d, t, e) => {
      const c = t('UpgradeC'), a = t('UpgradeA'), sec = N(d, /seeks enemies for ([\d.]+) seconds/);
      if (c) return { hit: N(c, /dealing ([\d.]+)% damage/), more: [storm(e, sparks(c))] };
      return { hit: N(d, DMG), more: [dot('Infection', N(d, /applying ([\d.]+)%/), 9), direct('Swarm', N(d, /dealing ([\d.]+)% damage per hit/)), a && dot(`Swarm nổ độc (${sec} lần)`, N(a, /applying ([\d.]+)%/), 6, null, { count: sec })] };
    },
    [DEVOURER]: (d, t) => {
      const a = t('UpgradeA'), c = t('UpgradeC'), sec = N(d, /Lasts for ([\d.]+)/);
      if (t('UpgradeB')) return { hit: N(t('UpgradeB'), /dealing ([\d.]+)%/) };
      return { hit: N(d, DMG), more: [direct('Phun', N(d, /others for ([\d.]+)%/)), a && dot('Toxic Glob', N(a, /apply ([\d.]+)%/), 6), c && dot(`Lightning Storm (${sec} giây)`, sparks(c) * sec, sec, 'Lightning')] };
    },
  };

  // mọi skill: thêm các đòn Thorns vào sau đòn riêng của skill
  Object.keys(PARTS).forEach((id) => { const f = PARTS[id]; PARTS[id] = (d, t, e) => { const x = f(d, t, e); return { ...x, more: [...(x.more || []), ...thornsParts(e, t, x.hit > 0 || (x.more || []).flat().some((y) => y && y.burst && y.pct > 0))] }; }; });

  const SPIRIT = SPIRITS.join('|');
  const def = P.CLASS.spiritborn = P.kit.define({
    name: 'Spiritborn',
    mainStat: 'dex',
    mainStatRate: 0.001625,
    baseStats: { str: 80, dex: 110, int: 80, wil: 90 },
    resource: { name: 'Vigor', base: 100, regen: 0 }, resourceExtra,
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      'Spiritborn_Centipede_Focus:Side1': (x, B) => [[x(/generates ([\d.]+) Vigor/), 'onbar:Toxic Skin', B.RG]],
      'Spiritborn_Centipede_Basic:Side1': (x, B) => [[x(/up to ([\d.]+)/), 'onbar:Withering Fist', B.RG]],
      'Spiritborn_Jaguar_Focus:Side2': (x, B) => [[x(/gain ([\d.]+)% increased Vigor/) / 100, 'onbar:Ravager', B.GEN]],
    },
    tags: ['Defensive', 'Focus', 'Potency', ...SPIRITS, 'Incarnate', 'Mobility', 'Summon'],
    // 1 vũ khí 2 tay (Quarterstaff / Glaive / Polearm), không có Offhand
    slots: { left: ['Helm', 'Chest', 'Gloves', 'Pants', 'Boots', 'Weapon1'], right: ['Amulet', 'Ring1', 'Ring2'] },
    slotLabel: { Weapon1: 'Weapon' },
    weaponSlots: ['Weapon1'],
    weaponRows: [['Base Weapon Damage', ['Weapon1']]],
    thorns, block, FX, PARTS, TYPES, KIND, ownResolve: true, ferocityFrom, mechPotency: potency,
    FREE: [TOXIC, VORTEX, SOAR, RAVAGER].map((id) => [CROZIER, id, ['Side1', 'Side2', 'Side3', 'Side4']]),
    COND: {
      fero: (e) => fero(e) > 0,
      resolve: (e) => resolve(e) > 0,
      weaken: (e) => e.wears('Wyrdskin') || e.setCount("Balazan's Bite", 2) || e.bar.some((id) => e.makes(e.data.skills[id], 'Weaken')),
      hinder: (e) => !!e.ctx.cc || def.cond('weaken', e),
      poisoned: (e) => e.mech(HALL[3][1]) || e.bar.some((id) => e.makes(e.data.skills[id], 'Poison')),
      nocc: (e) => !e.ctx.cc,
      nonelite: (e) => !e.ctx.elite,
      base: (e, a) => !!e.sk && e.sk.s.tags.includes(a[0]),
      loyal: (e) => { const m = matched(e); return !!m && !!e.sk && e.sk.s.tags.includes(m[0]); },
      spirits2: (e) => SPIRITS.filter((x) => e.bar.some((id) => e.data.skills[id].tags.includes(x))).length > 1,
      // The Protector có mặt: trên bar, hoặc Bliss of the Multitude (5) tự gọi khi tung skill Gorilla
      protector: (e) => e.onBar(PROTECTOR) || (e.setCount('Bliss of the Multitude', 5) && e.bar.some((id) => e.tags(id).includes('Gorilla'))),
      circle: (e) => ['Plains', 'Forest', 'Soil', 'Sky'].some((x) => e.wears(`Aspect of ${x} Power`)),
      hunterhall: (e) => e.onBar(HUNTER) && !e.mech(HALL[0][1]),
    },
    COND_LABEL: { fero: 'có Ferocity', resolve: 'có Resolve', weaken: 'quái Weakened', hinder: 'quái Hindered / Weakened', poisoned: 'quái dính độc', nocc: 'quái không bị CC', nonelite: 'không phải Elite', base: (a) => 'Base Spirit ' + a,
      loyal: '2 Spirit Hall cùng thú, skill của thú đó', spirits2: 'bar có 2 Base Spirit', protector: 'có The Protector', circle: 'có Mystic Circle', hunterhall: 'bar có The Hunter' },
    GLYPH: [[/while Healthy/, 'healthy'], [/Pestilent Swarms/, 'part:Pestilent Swarm'], [/Storm Feather/, 'part:Storm Feather'], [/Mystic Circle/, 'other']],
    LINES: [
      [new RegExp(` (${SPIRIT}|Incarnate|Focus|Potency|Mobility|Defensive|Summon) (?:Skill )?Damage$`), 'tags:$1'],
      [new RegExp(` (${SPIRIT}) Skill Cast Speed$`), 'tags:$1', CS], [new RegExp(` (${SPIRIT}) Skill Critical Strike Chance$`), 'tags:$1', CC],
      [/ Damage while Healthy$/, 'healthy'], [/ Damage to Weakened enemies\.?$/i, 'weaken'], [/ Poison Damage\.$/, 'type:Poison'], [/ Damage when Spending Resolve$/, 'resolve'],
    ],

    extraTags(e, s) {
      const out = [], wushe = e.wears('Wushe Nak Pa'), core = s.category === 'Core' || ((s.id === TOUCH || s.id === PAYBACK) && !!e.mod(s.id, 'UpgradeB'));
      HALL.forEach(([spirit, sun, moon, ult]) => {
        // Primary Spirit Hall, set / unique cho Primary, Secondary với Harmony of Ebewaka, Ultimate đang bật với Bliss of the Multitude
        if (e.mech(sun) || (spirit === 'Gorilla' && e.setCount("Wumba's Embrace", 5)) || (wushe && e.onBar(ult)) || (e.mech(moon) && e.wears('Harmony of Ebewaka')) || (e.onBar(ult) && e.setCount('Bliss of the Multitude', 2))) out.push(spirit);
      });
      if (s.id === QUILL && e.mod(QUILL, 'UpgradeC')) out.push('Jaguar');
      if (s.id === DEVOURER) out.push('Summon');
      if (wushe && ULT_TYPE[s.id]) out.push(ULT_TYPE[s.id]);
      if (core && e.wears('Rod of Kepeleke')) out.push('Basic');
      return out;
    },

    luck: { 'Focal Point': (t, c) => c.env.worn.some((w) => w.type === 'Glaive') && { value: +(t.match(/Glaive: \+?([\d.]+)%/) || [])[1] * (c.env.bar.some((id) => c.env.tags(id).includes('Focus')) ? 2 : 1) } }, // Lucky Hit Chance (calc.js luckyHit)
    sources(e) {
      const out = [], add = (key, label, text, bucket, value, cond, dyn) => out.push({ key, src: 'Buff', label, text, bucket, value, cond: cond || null, ...(dyn ? { dyn } : null) });
      const r = resolve(e);
      if (r) add('resolve', `Resolve (${r} stack)`, `Có Resolve: +${P.calc.guarded(e) ? 50 : 25}% Armor`, ARMOR, P.calc.guarded(e) ? 0.5 : 0.25);
      const soul = e.onBar(TOXIC) && e.mod(TOXIC, 'UpgradeC');
      if (soul) add('buff:fierysoul', 'Toxic Skin — Fiery Soul', soul, ADD, N(soul, /up to \+?([\d.]+)%/) / 100, 'crit');
      return out;
    },
  });
  // "+30%[x] Damage Over Time" (seal): [x] riêng, không phải dòng "x30% Damage Over Time Multiplier" của vũ khí
  const line = def.line;
  def.line = (t, pct) => (/^x[\d.]+% Damage Over Time$/.test(t) ? [{ bucket: 'misc_mult_list', value: pct, cond: 'dot' }] : line(t, pct));
})(window.P);
