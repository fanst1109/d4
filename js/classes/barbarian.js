/* classes/barbarian.js — mọi thứ RIÊNG của Barbarian. Công thức: data/formula/FORMULA-barbarian.md (đối chiếu hàm tính của maxroll).
 * Phần chung ở js/calc.js. `env` = P.calc.classEnv(): build + skill đang tính (mods đã học, vũ khí dùng, Berserking…).
 */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  const B = 'Barbarian_';
  const LEAP = B + 'Leap', IM = B + 'IronMaelstrom', FRENZY = B + 'Frenzy', WRATH = B + 'WrathoftheBerserker', CALL = B + 'CalloftheAncients';

  // B1. Bộ vũ khí (Arsenal): mỗi đòn dùng 1 bộ
  const SETS = { dual: ['Weapon1', 'Weapon2'], blunt: ['Bludgeoning'], slash: ['Slashing'] };
  const ARSENAL_NAME = { dual: 'Dual Wield', blunt: 'Two-Handed Bludgeoning', slash: 'Two-Handed Slashing' };
  // skill bắt buộc loại vũ khí nào (maxroll "requires"); không ghi = bộ nào cũng được
  const NEED = {
    [B + 'Bash']: 'mace', [B + 'HammeroftheAncients']: 'blunt', [B + 'Rend']: 'slashing', [B + 'Maim']: 'slashing', [B + 'Rupture']: 'slashing',
    [B + 'DoubleSwing']: 'dual', [FRENZY]: 'dual', [B + 'Upheaval']: 'two', [IM]: 'blunt',
  };
  const isMace = (w) => /^Mace/.test(w.type), isEdge = (w) => /^(Sword|Axe|Polearm)/.test(w.type);
  const meets = {
    mace: (id, ws) => ws.every(isMace), blunt: (id) => id === 'blunt', slashing: (id, ws) => ws.every(isEdge),
    dual: (id, ws) => id === 'dual' && ws.length === 2, two: (id) => id !== 'dual',
  };

  // B2. Weapon Expertise ở rank 10. n = số vũ khí loại đó mà skill dùng, all = số đang mang. [bucket, giá trị, điều kiện, ghi chú]
  const EXPERTISE = {
    Axe: (n, all) => [['crit_chance', 0.10 * n], ['as_bucket_1_list', 0.06 * all, null, 'Lucky Hit khi Crit']],
    Mace: (n) => [['passive_mult_list', 0.10 * n, 'cc']],
    Sword: (n, all) => [['as_bucket_1_list', 0.15 * all, 'other', 'sau khi giết quái bị khống chế']],
    Axe2H: (n) => [['passive_mult_list', 0.10 * n, 'vuln'], ['crit_chance', 0.05 * n, 'vuln']],
    Mace2H: (n) => [['crit_ind_list', 0.15 * n, 'crit&berserk']],
    Polearm: (n) => [['passive_mult_list', 0.15 * n, 'healthy']],
    Sword2H: (n) => [['passive_mult_list', 0.15 * n, 'dot&type:Physical']],
  };

  // B3. Berserking
  const BERSERK = 0.25;
  const GIVES_BERSERK = /(?:\bgrants?|\bgain(?:s|ing)?|seconds of|\bBecome|\balways)\b(?:(?!\bwhile\b|\.)[^•])*?\bBerserk(?:ing)?\b/i;
  const PASSIVE_BERSERK = /When you gain Berserking/gi; // chỉ là điều kiện, không cho Berserking

  // Skill tạo ra Earthquake / Dust Devil / Iron Shrapnel / Ancient
  const KIND = { Earthquake: /Earthquake/, 'Dust Devil': /Dust Devil/, 'Iron Shrapnel': /Iron Shrapnel/, Ancient: /\bAncients?\b|\bTalic\b|\bMadawc\b|\bKorlic\b/ };
  // aspect cho skill tạo thêm thứ đó
  const GRANT = [['Aspect of Earthquakes', 'Ground Stomp', 'Earthquake'], ['Aspect of Bul-Kathos', 'Leap', 'Earthquake'], ["Dust Devil's Aspect", 'Whirlwind', 'Dust Devil'],
    ['Windlasher Aspect', 'Double Swing', 'Dust Devil'], ['Aspect of Fierce Winds', 'Shout', 'Dust Devil'], ['Aspect of Ancestral Charge', 'Charge', 'Ancient'],
    ['Aspect of Ancestral Echoes', 'Leap', 'Ancient'], ['Aspect of Ancestral Echoes', 'Upheaval', 'Ancient'], ['Aspect of Ancestral Echoes', 'Whirlwind', 'Ancient']];

  // B5. Hiệu ứng từng aspect / unique / node / glyph / bonus set / nhánh skill: n = mọi số "N%" trong mô tả, theo thứ tự (đã chia 100).
  // Dòng = [giá trị | (env) => giá trị, điều kiện, rổ (bỏ trống = rổ [x] của nguồn), tên phần]. [] = không vào damage.
  // Tên không có ở đây → calc.js tự đọc mô tả.
  const MAKES3 = 'makes:Earthquake,Dust Devil,Iron Shrapnel', MAKES2 = 'makes:Earthquake,Dust Devil', AS = 'as_bucket_1_list', CS = 'as_bucket_2_list', CRIT = 'crit_ind_list', CC = 'crit_chance';
  const crucible = (o) => ({ ...o, ...Object.fromEntries(['Ramaladni\'s Magnum Opus', 'Sabre of Tsasgal', 'The Third Blade'].map((k) => [k + ' (Crucible)', o[k]])) });
  const FX = crucible({
    // --- aspect ---
    'Aspect of Limitless Rage': (n) => [[n[0] * 350]],
    "Executioner's Aspect": (n) => [[n[1], 'part:Earthquake']],
    'Aspect of the Warpath': (n) => [[n[0], 'blud&op']],
    'Aspect of Earthquakes': (n) => [[n[0], 'has:Earthquake', null, 'đứng trong Earthquake'], [n[1], 'part:Earthquake', null, 'Earthquake']],
    'Aspect of Walloping': (n) => [[n[0], 'blud&vuln']],
    "Weapon Master's Aspect": (n) => [[n[0], 'tags:Weapon Mastery']],
    'Cut to the Bone Aspect': (n) => [[n[0], 'dot&vuln']],
    "Duelist's Aspect": (n) => [[n[0] * 10, 'onehand']],
    'Heavy Hitting Aspect': (n) => [[n[0], MAKES3]],
    'Aspect of Ancestral Echoes': (n) => [[n[1], 'part:Ancient']],
    "Earthstriker's Aspect": (n) => [[n[0], 'op']],
    "Progenitor's Aspect": (n) => [[n[0], 'tags:Ancient']],
    "Dust Devil's Aspect": (n) => [[n[0], 'onbar:Whirlwind']],
    'Aspect of Encroaching Wrath': (n) => [[n[0], 'tags:Brawling']],
    'Aspect of the Relentless Armsmaster': () => [],
    'Aspect of the Dire Whirlwind': (n) => [[n[1], 'crit&skill:Whirlwind', CRIT]],
    "Veteran Brawler's Aspect": (n) => [[n[1], 'skills:Charge,Leap,Kick']],
    'Battle-Mad Aspect': (n) => [[n[0], 'berserk']],
    'Aspect of Ancestral Charge': (n) => [[n[1], 'part:Ancient']],
    'Wanton Rupture Aspect': (n) => [[n[0], 'dot', null, 'damage'], [n[0], 'dot', null, 'kéo dài']],
    'Aspect of Fierce Winds': () => [[0.25, 'part:Dust Devil']],
    'Aspect of Incendiary Fissures': (n) => [[n[0], 'part:Earthquake']],
    'Aspect of Delayed Extinction': (n) => [[n[0], 'skills:Mighty Throw,Steel Grasp'], [n[1], 'tags:Weapon Mastery', null, 'Weapon Mastery'], [(e) => e.cdr, 'skills:Mighty Throw,Steel Grasp', null, 'Cooldown Reduction']],
    "Cremator's Aspect": (n) => [[n[0], 'op&type:Fire']],
    'Aspect of Frenzied Onslaught': () => [],
    'Aspect of Reanimation': (n) => [[n[0], 'part:Ancient']],
    'Hellbent Commander Aspect': (n) => [[n[0], 'part:Ancient']],
    // --- unique ---
    "Ramaladni's Magnum Opus": (n) => [[(e) => n[0] * e.maxResource]],
    'Sabre of Tsasgal': (n) => [[(e) => (n[0] + n[1]) * e.damaging.length]],
    "Ancients' Oath": (n) => [[n[0], 'onbar:Steel Grasp']],
    'Battle Trance': (n) => [[n[0], 'onbar:Frenzy'], [n[1], 'onbar:Frenzy&notskill:Frenzy', AS]],
    'Fields of Crimson': () => [],
    'Fields of Crimson (Crucible)': (n) => [[n[0], 'onbar:Rupture']],
    'Unbroken Chain': (n) => [[n[0] * 3, 'skill:Iron Maelstrom']],
    'Emblem of Staalbreak': () => [], // cộng vào damage của Berserking (sources)
    "Dark Stalker's Medallion": (n) => [[n[0] * 3], [n[1], null, AS]],
    "Nomad's Longing Heart": (n) => [[n[0] * 2, 'tags:Core&hi'], [n[1], 'tags:Core', 'resource_cost_inc']],
    'The Open Eye of Gorgorra': (n) => [[(e) => e.crit * n[0], 'dot']],
    '100,000 Steps': (n) => [[n[1], 'skill:Ground Stomp']],
    'The Relentless Heart': (n) => [[n[0] * 3, 'skill:Hammer of the Ancients']],
    'Twin Strikes': (n) => [[n[0], 'skill:Double Swing&main', null, 'đòn đầu'], [n[1], 'skill:Double Swing&extra', null, 'các đòn sau']],
    'Might of Qual-Kehk': (n) => [[(e) => e.cdr * n[0], 'skill:Mighty Throw']],
    'Tuskhelm of Joritz the Mighty': (n) => [[n[0], 'berserk']],
    'Ugly Bastard Helm': (n) => [[n[0], 'type:Fire&onbar:Wrath of the Berserker']],
    "Arreat's Bearing": (n) => [[n[0], 'tags:Ancient']],
    'Chainscourged Mail': (n) => [[(e) => n[0] * Math.max(0, e.damaging.filter((x) => e.tags(x).includes('Brawling')).length - 1), 'tags:Brawling']],
    'Ring of Red Furor': (n) => [[n[0], 'crit&tags:Core,Weapon Mastery&nochannel', CRIT], [1, 'tags:Core,Weapon Mastery&nochannel', CC, 'chắc chắn Crit']],
    'The Third Blade': (n) => [[n[1] - 1, 'tags:Weapon Mastery']],
    // --- node Legendary ---
    'node:Force of Nature': (n) => [[n[0], MAKES2]],
    'node:Hemorrhage': (n) => [[n[0], 'dot&vuln']],
    'node:Blood Rage': (n) => [[n[1], 'berserk']],
    'node:Carnage': (n) => [[n[0], 'berserk', AS], [n[1], 'types:Physical,Fire']],
    'node:Decimator': (n) => [[n[0], 'vuln', null, 'Vulnerable'], [n[1], 'op', null, 'Overpower']],
    'node:Bone Breaker': (n) => [[n[1], 'tags:Ultimate&op']],
    'node:Flawless Technique': (n) => [[n[0], null, CC], [n[1], 'crit', CRIT]],
    'node:Weapons Master': (n) => [[n[0], 'hi']],
    // --- glyph: phần chính · "+" = Additional Bonus ---
    'glyph:Imbiber': (n) => [[n[0], 'healthy']],
    'glyph:Imbiber+': (n) => [[n[2]]],
    'glyph:Ambidextrous+': (n) => [[n[0], 'onehand']],
    'glyph:Might': (n) => [[n[n.length - 1], 'hi']],
    'glyph:Might+': (n) => [[n[0], 'twohand']],
    'glyph:Cleaver+': (n) => [[n[0], 'crit&wt:Axe', CRIT]],
    'glyph:Crusher+': (n) => [[n[0], 'wt:Mace&op']],
    'glyph:Executioner+': (n) => [[n[0], 'wt:Polearm']],
    'glyph:Weapon Master': (n) => [[n[n.length - 1], 'tags:Weapon Mastery']],
    'glyph:Revenge+': (n) => [[n[1]]],
    'glyph:Disembowel+': (n) => [[n[0], 'dot']],
    'glyph:Brawl': (n) => [[n[n.length - 1], 'tags:Brawling']],
    'glyph:Brawl+': (n) => [[n[0], 'tags:Brawling']],
    'glyph:Twister': (n) => [[n[0], 'part:Dust Devil']],
    'glyph:Twister+': (n) => [[n[0], 'has:Dust Devil']],
    'glyph:Rumble': (n) => [[n[0], 'part:Earthquake']],
    'glyph:Rumble+': (n) => [[n[1], 'has:Earthquake&cc']],
    // --- bonus set (đủ N món) ---
    "set:Sescheron's Fury:2": (n) => [[-n[0], null, CS], [n[2]]],
    "set:Sescheron's Fury:5": (n) => [[n[n.length - 1] - 0.8, null, null, null, true]], // 80%[x] → 500%[x]: cộng phần chênh vào bonus 2 món
    "set:Sescheron's Fury:3": (n) => [[n[0], null, 'life_pct']],
    "set:Berserker's Crucible:2": (n) => [[n[1], 'berserk', CS]],
    "set:Berserker's Crucible:3": (n) => [[n[0], 'berserk', 'dr_sources_list']],
    "set:Berserker's Crucible:5": (n) => [[n[0], 'berserk'], [n[1], 'berserk', 'resource_cost_red'], [n[3], 'berserk&elite', null, 'Elite']],
    'set:Arms of Arreat:2': (n) => [[n[0]]],
    'set:Arms of Arreat:5': (n) => [[n[1]]],
    "set:Bloodletter's Flow:2": (n) => [[n[0], 'dot&type:Physical', null, 'kéo dài']],
    "set:Bloodletter's Flow:5": (n) => [[n[2], 'dot&type:Physical'], [n[0] * n[1], 'dot&type:Physical', null, 'Rupture, trung bình']],
    "set:Bul-Kathos' Pride:2": (n) => [[n[2], 'tags:Ancient'], [n[0], 'tags:Ancient', 'resource_cost_red']],
    "set:Bul-Kathos' Pride:5": (n) => [[n[0], 'tags:Ancient']],
    // --- nhánh skill: "<skill>:<Upgrade>" ---
    [CALL + ':Upgrade1']: () => [],
    [CALL + ':Upgrade2']: (n) => [[(e) => n[0] * e.ancients, 'onbar:Call of the Ancients', AS], [(e) => n[1] * e.ancients, 'onbar:Call of the Ancients']],
    [CALL + ':Upgrade3']: (n) => [[(e) => n[0] * e.ancients, 'onbar:Call of the Ancients']],
    [CALL + ':Upgrade4']: (n) => [[(e) => n[0] * e.ancients, 'onbar:Call of the Ancients', 'dr_sources_list']],
    [B + 'ChallengingShout:UpgradeC']: (n) => [[n[1], 'onbar:Challenging Shout']],
    [B + 'ChallengingShout:Upgrade4']: (n) => [[n[0], 'onbar:Challenging Shout']],
    [B + 'Charge:Upgrade4']: (n) => [[n[1], 'skill:Charge']],
    [B + 'DeathBlow:UpgradeA']: (n) => [[n[1], 'skill:Death Blow']],
    [B + 'DoubleSwing:UpgradeC']: (n) => [[n[n.length - 1] * 8, 'skill:Double Swing', CS]],
    [B + 'DoubleSwing:Upgrade1']: (n) => [[n[0], 'skill:Double Swing']],
    [B + 'DoubleSwing:Upgrade3']: (n) => [[n[0], 'skill:Double Swing']],
    [B + 'GroundStomp:UpgradeC']: (n) => [[n[1], 'skill:Ground Stomp']],
    [B + 'HammeroftheAncients:Upgrade1']: () => [[(e) => Math.min(Math.floor(e.maxResource / 20), 10) * 0.02, 'skill:Hammer of the Ancients', CC]],
    [B + 'HammeroftheAncients:Upgrade4']: (n) => [[n[0], 'skill:Hammer of the Ancients&op']],
    [IM + ':Upgrade2']: (n) => [[n[0], 'crit&skill:Iron Maelstrom&ars:blunt', CRIT, 'Bludgeoning'], [n[1], 'skill:Iron Maelstrom&ars:slash&vuln', null, 'Slashing'], [n[2], 'skill:Iron Maelstrom&ars:dual', CS, 'Dual Wield']],
    [B + 'Kick:UpgradeA']: (n) => [[(e) => n[1] * Math.min(e.maxResource, 150), 'skill:Kick']],
    [B + 'Kick:Upgrade1']: (n) => [[n[0], 'skill:Kick']],
    [B + 'LungingStrike:UpgradeA']: (n) => [[n[2], 'skill:Lunging Strike']],
    [B + 'LungingStrike:Upgrade4']: (n) => [[n[0], 'skill:Lunging Strike', CC]],
    [B + 'Rupture:UpgradeB']: (n) => [[n[1], 'onbar:Rupture', AS]],
    [B + 'Upheaval:Upgrade3']: (n) => [[n[1], 'skill:Upheaval&op']],
    [B + 'WarCry:UpgradeC']: (n) => [[n[1], 'onbar:War Cry']],
    [B + 'Whirlwind:UpgradeC']: (n) => [[n[0] * 20, 'skill:Whirlwind']],
    [WRATH + ':Upgrade1']: (n) => [[n[0], 'onbar:Wrath of the Berserker', AS]],
    [WRATH + ':Upgrade2']: () => [], // cộng vào damage của Berserking (sources)
    'X1_Barbarian_WeaponThrow:Upgrade4': (n) => [[n[0], 'skill:Mighty Throw&op']],
  });

  // Nhánh được unique cho miễn phí: [unique, skill, các nhánh]
  const FREE = [['Hellhammer', B + 'Upheaval', ['UpgradeB']], ['Overkill', B + 'DeathBlow', ['Upgrade1', 'Upgrade2', 'Upgrade3', 'Upgrade4']], ['Battle Trance', FRENZY, ['UpgradeB']]];
  // Nhánh đổi hệ damage của skill sang Fire
  const FIRE = { [B + 'Whirlwind']: 'UpgradeB', [B + 'Charge']: 'UpgradeC', [B + 'DeathBlow']: 'UpgradeC', [B + 'GroundStomp']: 'UpgradeC', [B + 'Kick']: 'UpgradeB',
    [FRENZY]: 'UpgradeC', [B + 'Upheaval']: 'UpgradeA', [B + 'HammeroftheAncients']: 'UpgradeC', [B + 'Rend']: 'UpgradeC' };

  // B4. Các đòn của từng skill: hit = % đòn chính; more = đòn phụ / Bleeding / Burning (mỗi thứ tính 1 lần trúng, như bảng của maxroll).
  // t(khoá) = mô tả nhánh đã học theo rank ('' nếu chưa học), d = mô tả skill
  const N = (txt, re) => { const m = txt.match(re); return m ? parseFloat(m[1]) : 0; };
  const direct = (label, pct, o) => ({ label, pct, burst: true, ...o });
  const quake = (pct) => direct('Earthquake', pct, { part: 'Earthquake', phys: true });
  const dust = (pct, count = 1) => direct('Dust Devil', pct, { part: 'Dust Devil', phys: true, count });
  const shrapnel = (pct) => direct('Iron Shrapnel', pct, { part: 'Iron Shrapnel', phys: true });
  const ancient = (label, pct, count = 1, o) => direct(label, pct, { part: 'Ancient', count, ...o });
  const bleed = (pct, sec, label = 'Bleeding', o) => ({ label, pct, sec, type: 'Physical', ...o });
  const burn = (pct, sec, label = 'Burning', o) => ({ label, pct, sec, type: 'Fire', ...o });
  const DMG = /([\d.]+)% damage/, dealing = (txt) => N(txt, /dealing ([\d.]+)%/);
  const bleedOf = (txt) => N(txt, /inflicting ([\d.]+)% Bleeding/);
  const PARTS = {
    [B + 'Bash']: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeC') && direct('Atomic Blast (đòn clobber)', N(t('UpgradeC'), /deals ([\d.]+)% Fire/), { type: 'Fire' })] }),
    [CALL]: (d, t, e) => {
      const a = t('UpgradeA');
      return { hit: 0, more: [ancient('Korlic · nhảy', N(d, /leaps at enemies, dealing ([\d.]+)%/)), ancient('Korlic · Frenzy', N(d, /frenzy, dealing ([\d.]+)%/)),
        ancient('Talic · Whirlwind', N(d, /attacking enemies for ([\d.]+)%/)), ancient('Madawc · Upheaval', N(d, /upheaves the ground, dealing ([\d.]+)%/)),
        a && quake(N(a, /Earthquake that deals ([\d.]+)%/)), a && dust(N(a, /Dust Devils that deal ([\d.]+)%/))] };
    },
    [B + 'ChallengingShout']: (d, t) => ({ hit: 0, more: [t('UpgradeB') && ancient('Talic · Whirlwind', N(t('UpgradeB'), /for ([\d.]+)% damage/)), t('UpgradeC') && burn(dealing(t('UpgradeC')), 8)] }),
    [B + 'Charge']: (d, t) => {
      const c = t('UpgradeC');
      return c ? { hit: N(c, /deals ([\d.]+)% Fire/), more: [burn(N(c, /inflicts ([\d.]+)% Burning/), 3)] }
        : { hit: N(d, DMG), more: [t('UpgradeB') && ancient('Phalanx (2 Ancient)', N(t('UpgradeB'), /for ([\d.]+)%/), 2)] };
    },
    [B + 'DeathBlow']: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeB') && direct('Sonic Boom', N(t('UpgradeB'), /deals ([\d.]+)%/)), t('UpgradeC') && burn(N(t('UpgradeC'), /additional ([\d.]+)% Burning/), 5)] }),
    [B + 'DoubleSwing']: (d, t, e) => ({ hit: N(d, DMG), more: [
      t('UpgradeA') && direct(`Flurry (${e.berserk ? 3 : 1} đòn thêm)`, dealing(t('UpgradeA')), { count: e.berserk ? 3 : 1 }),
      t('UpgradeB') && dust(N(t('UpgradeB'), /deals ([\d.]+)%/)), t('UpgradeC') && direct('Slice and Dice', N(t('UpgradeC'), /for ([\d.]+)% damage/))] }),
    [FRENZY]: (d, t) => {
      const b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: b ? dealing(b) : N(d, DMG), more: [b && shrapnel(N(b, /Shrapnel, dealing ([\d.]+)%/)), b && bleed(bleedOf(b), 5, 'Iron Shrapnel · Bleeding', { part: 'Iron Shrapnel' }), c && burn(dealing(c), 5)] };
    },
    [B + 'GroundStomp']: (d, t) => (t('UpgradeC') ? { hit: N(t('UpgradeC'), /dealing ([\d.]+)%/), more: [] }
      : { hit: N(d, DMG), more: [t('UpgradeA') && direct('Đòn vọng', N(t('UpgradeA'), /dealing ([\d.]+)%/)), t('UpgradeB') && quake(N(t('UpgradeB'), /deals ([\d.]+)%/))] }),
    [B + 'HammeroftheAncients']: (d, t) => {
      const c = t('UpgradeC');
      return { hit: N(d, DMG), more: [t('UpgradeA') && direct('Explosive', N(t('UpgradeA'), /deals ([\d.]+)%/)), t('UpgradeB') && direct('Fissure', N(t('UpgradeB'), /deals ([\d.]+)%/)),
        c && ancient('2 Ancient', N(c, /for ([\d.]+)% damage each/), 2), c && direct('Nổ khi quái Burning', N(c, /explodes, dealing ([\d.]+)%/))] };
    },
    [IM]: (d, t, e) => {
      // 3 đòn, mỗi đòn 1 bộ vũ khí. Hidden Technique / Mastered Weapon: chỉ 1 đòn theo bộ vũ khí đang dùng
      const one = t('UpgradeB') || t('UpgradeC') ? e.arsenal : null, a = t('UpgradeA'), use = (k) => !one || one === k;
      return { hit: 0, more: [
        use('blunt') && direct('Bludgeoning', N(d, /slams into the ground, dealing ([\d.]+)%/), { ars: 'blunt', main: true }), use('blunt') && a && quake(N(a, /Earthquake that deals ([\d.]+)%/)),
        use('slash') && direct('Slashing', N(d, /swipes in front of you, dealing ([\d.]+)%/), { ars: 'slash', main: true }), use('slash') && bleed(bleedOf(d), 5, 'Slashing · Bleeding', { ars: 'slash' }),
        use('slash') && a && { ...shrapnel(N(a, /Shrapnel dealing ([\d.]+)%/)), ars: 'slash' }, use('slash') && a && bleed(bleedOf(a), 5, 'Iron Shrapnel · Bleeding', { ars: 'slash', part: 'Iron Shrapnel' }),
        use('dual') && direct('Dual Wield', N(d, /swing around you, dealing ([\d.]+)%/), { ars: 'dual', main: true }), use('dual') && a && { ...dust(N(a, /each deal ([\d.]+)%/)), ars: 'dual' }] };
    },
    [B + 'IronSkin']: (d, t) => ({ hit: 0, more: t('UpgradeC') ? [shrapnel(N(t('UpgradeC'), /dealing ([\d.]+)%/)), bleed(bleedOf(t('UpgradeC')), 5, 'Iron Shrapnel · Bleeding', { part: 'Iron Shrapnel' })] : [] }),
    [B + 'Kick']: (d, t) => {
      const b = t('UpgradeB');
      if (b) return { hit: N(b, /deals ([\d.]+)% Fire/), more: [burn(N(b, /inflicts ([\d.]+)% Burning/), 4), direct('Nổ khi văng vào tường', N(b, /for ([\d.]+)% damage/))] };
      return { hit: t('UpgradeC') ? N(t('UpgradeC'), /deals ([\d.]+)%/) : t('UpgradeA') ? N(t('UpgradeA'), /deals ([\d.]+)%/) : N(d, /deals ([\d.]+)%/), more: [] };
    },
    [LEAP]: (d, t) => {
      const b = t('UpgradeB');
      return { hit: b ? N(b, /deals ([\d.]+)% damage/) : t('UpgradeA') ? N(t('UpgradeA'), /and ([\d.]+)% damage/) : N(d, DMG),
        more: [b && quake(N(b, /Earthquake that deals ([\d.]+)%/)), t('UpgradeC') && ancient('3 Ancient', N(t('UpgradeC'), /deal ([\d.]+)%/), 3)] };
    },
    [B + 'LungingStrike']: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeC') && dust(N(t('UpgradeC'), /deals ([\d.]+)%/))] }),
    [B + 'Maim']: (d, t) => ({ hit: N(d, DMG), more: [bleed(bleedOf(d) * (t('Upgrade2') ? 2 : 1), 5 + (t('Upgrade2') ? 5 : 0) - (t('UpgradeA') ? 2 : 0)), t('UpgradeC') && bleed(N(t('UpgradeC'), /inflicts ([\d.]+)% Bleeding/), 5, 'The Flayer')] }),
    [B + 'RallyingCry']: (d, t) => ({ hit: 0, more: [t('UpgradeB') && ancient('Madawc · Upheaval', N(t('UpgradeB'), /dealing ([\d.]+)%/))] }),
    [B + 'Rend']: (d, t, e) => {
      const c = t('UpgradeC'), more = e.wears('Ring of the Ravenous') ? 10.4 : 0, k = 1 + more / 5; // nhẫn kéo dài Bleeding, sát thương mỗi giây giữ nguyên
      return c ? { hit: dealing(c), more: [burn(N(c, /additional ([\d.]+)% Burning/) * k, 5 + more)] } : { hit: N(d, DMG), more: [bleed(bleedOf(d) * k, 5 + more)] };
    },
    [B + 'Rupture']: (d, t) => {
      const c = t('UpgradeC');
      return { hit: N(d, DMG), more: [c ? ancient('Rút vũ khí', N(c, /deals ([\d.]+)% as direct/)) : bleed(bleedOf(d), 5),
        t('UpgradeA') && bleed(N(t('UpgradeA'), /dealing ([\d.]+)% Bleeding/), 5, 'Gore'), t('UpgradeB') && bleed(bleedOf(t('UpgradeB')), 5, 'Blood Pool')] };
    },
    [B + 'SteelGrasp']: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeA') && direct('Dây xích thêm', N(t('UpgradeA'), /for ([\d.]+)%/)), t('UpgradeB') && dust(N(t('UpgradeB'), /dealing ([\d.]+)%/))] }),
    [B + 'Upheaval']: (d, t) => ({ hit: N(d, DMG), more: [t('UpgradeA') && burn(N(t('UpgradeA'), /additional ([\d.]+)%/), 4), t('UpgradeB') && shrapnel(dealing(t('UpgradeB'))), t('UpgradeB') && bleed(bleedOf(t('UpgradeB')), 5, 'Iron Shrapnel · Bleeding', { part: 'Iron Shrapnel' })] }),
    [B + 'WarCry']: (d, t) => ({ hit: 0, more: [t('UpgradeB') && ancient('Korlic · nhảy', N(t('UpgradeB'), /dealing ([\d.]+)%/))] }),
    [B + 'Whirlwind']: (d, t) => {
      const b = t('UpgradeB'), c = t('UpgradeC');
      return { hit: N(d, DMG), more: [t('UpgradeA') && dust(N(t('UpgradeA'), /each deal ([\d.]+)%/)), b && direct('Nổ', N(b, /dealing ([\d.]+)% Fire/)), b && burn(N(b, /inflicting ([\d.]+)% Burning/), 5),
        c && shrapnel(N(c, /each dealing ([\d.]+)%/)), c && bleed(bleedOf(c), 5, 'Iron Shrapnel · Bleeding', { part: 'Iron Shrapnel' })] };
    },
    [WRATH]: (d, t) => ({ hit: 0, more: [t('UpgradeB') && direct('Nổ lửa', N(t('UpgradeB'), /for ([\d.]+)% damage/), { type: 'Fire' }), t('UpgradeC') && direct('Vòng lửa', N(t('UpgradeC'), /deals ([\d.]+)% damage/), { type: 'Fire' }), t('UpgradeC') && burn(N(t('UpgradeC'), /for ([\d.]+)% damage over/), 5)] }),
    X1_Barbarian_WeaponThrow: (d, t) => {
      const c = t('UpgradeC'), a = t('UpgradeA');
      if (c) return { hit: N(c, /for ([\d.]+)% damage/), more: [] };
      return { hit: N(d, /dealing ([\d.]+)%/), more: [direct('Nhịp đập (4 lần)', N(d, /deals ([\d.]+)% damage every second/), { count: 4 }),
        a && direct('Vũ khí thêm', N(a, /dealing ([\d.]+)%/)), a && direct('Vũ khí thêm · nhịp đập (4 lần)', N(a, /pulses for ([\d.]+)%/), { count: 4 }), t('UpgradeB') && direct('Nhịp đập khi đổi vũ khí', N(t('UpgradeB'), /for ([\d.]+)% damage/))] };
    },
  };

  // dòng item riêng của Barbarian: [mẫu, điều kiện, rổ khi có [x] / rổ thường]
  const LINES = [
    [/ Damage with Two-Handed Bludgeoning Weapons$/, 'ars:blunt'], [/ Damage with Two-Handed Slashing Weapons$/, 'ars:slash'], [/ Damage with Dual-Wielded Weapons$/, 'ars:dual'],
    [/ Earthquake Damage$/, 'part:Earthquake'], [/ Dust Devil Damage$/, 'part:Dust Devil'], [/ Summon Damage$/, 'part:Ancient'], [/ Bleeding Damage$/, 'dot&type:Physical'], [/ Rupture Damage$/, 'skill:Rupture'],
    [/ Direct Damage$/, 'hit'], [/ Elite Damage$/, 'elite'], [/ Damage while Healthy$/, 'healthy'], [/ Damage while Berserking$/, 'berserk'],
    [/ (Ancient|Brawling|Weapon Mastery|Defensive) (?:Skill )?Damage$/, 'tags:$1'],
  ];

  const barNames = (e) => e.bar.map((x) => e.data.skills[x].name);
  P.CLASS.barbarian = {
    name: 'Barbarian',
    ready: true, // đã có data/<version>/barbarian.js
    mainStat: 'str',
    mainStatRate: 0.0008, // FORMULA §3
    baseStats: { str: 110, dex: 90, int: 80, wil: 80 },
    resource: { name: 'Fury', base: 100, regen: 0 },
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      'Aspect of Berserk Fury': (x, B) => [[x(/gain ([\d.]+) Fury per second/), 'berserk', B.RG]],
      'Tuskhelm of Joritz the Mighty': (x, B) => [[x(/([\d.]+) Fury per second/), 'berserk', B.RG]],
      "set:Berserker's Crucible:5": (x, B) => [[x(/([\d.]+) Fury Per Second/), 'berserk', B.RG]],
      'Barbarian_HammeroftheAncients:Upgrade3': (x, B) => [[x(/up to \+?([\d.]+)%/) / 100, 'onbar:Hammer of the Ancients', B.GEN]],
      'Barbarian_RallyingCry:UpgradeA': (x, B) => [[x(/Resource Generation by ([\d.]+)%/) / 100, 'onbar:Rallying Cry', B.GAIN]],
      'Barbarian_WrathoftheBerserker:Upgrade1': (x, B) => [[x(/Fury Generation by ([\d.]+)%/) / 100, 'onbar:Wrath of the Berserker', B.GAIN]],
    },
    tags: ['Defensive', 'Brawling', 'Weapon Mastery', 'Bludgeoning', 'Slashing', 'Dual Wield', 'Shout', 'Mobility', 'Ancient', 'Channeled', 'Martial', 'Combat'],
    // paperdoll như maxroll: Bludgeoning + Mainhand bên trái, Slicing + Offhand bên phải
    slots: {
      left: ['Helm', 'Chest', 'Gloves', 'Pants', 'Boots', 'Bludgeoning', 'Weapon1'],
      right: ['Amulet', 'Ring1', 'Ring2', null, null, 'Slashing', 'Weapon2'],
    },
    slotLabel: { Weapon1: 'Mainhand', Weapon2: 'Offhand' },
    weaponSlots: ['Weapon1', 'Weapon2', 'Bludgeoning', 'Slashing'],
    weaponRows: [['Base Dual Wielded Weapon Damage', SETS.dual], ['Base Two-Handed Bludgeoning Weapon Damage', SETS.blunt], ['Base Two-Handed Slashing Weapon Damage', SETS.slash]],
    arsenalName: ARSENAL_NAME,
    expertise: EXPERTISE,

    // Bộ vũ khí skill dùng được (đang mang đủ + đúng loại). Nhiều bộ → calc.js lấy bộ mạnh nhất, hoặc bộ user chọn
    arsenals(sk, ws, one) {
      const has = (id) => ws.filter((w) => SETS[id].includes(w.slot));
      let need = NEED[sk && sk.id];
      if (sk && sk.id === IM && one) need = null; // chỉ 1 đòn, theo vũ khí đang dùng
      return Object.keys(SETS).map((id) => ({ id, weapons: has(id) })).filter((o) => o.weapons.length && (!need || meets[need](o.id, o.weapons)));
    },
    arsenalWeapons: (id, ws) => ws.filter((w) => (SETS[id] || []).includes(w.slot)),
    singleAttack: (id, mods) => id === IM && (mods.has('UpgradeB') || mods.has('UpgradeC')),

    // hệ damage của skill (tự động): nhánh đổi sang Fire
    dtype: (id, mods) => (FIRE[id] && mods.has(FIRE[id]) ? 'Fire' : 'Physical'),
    // hệ của 1 đòn phụ: Earthquake / Dust Devil / Iron Shrapnel là Physical (Aspect of Incendiary Fissures: Earthquake → Fire)
    partType: (x, e, main) => (x.type || (x.part === 'Earthquake' && e.wears('Aspect of Incendiary Fissures') ? 'Fire' : x.phys ? 'Physical' : main)),
    parts(e) {
      const f = PARTS[e.id];
      if (!f) return null;
      const r = f(e.text(e.id), (k) => e.mod(e.id, k), e);
      return { hit: r.hit, more: r.more.filter((x) => x && x.pct > 0).map((x) => (x.count > 1 ? { ...x, pct: x.pct * x.count, each: x.pct } : x)) };
    },
    // Bleeding tính từ sát thương trực tiếp đã gây ra (không nhân lại các rổ): Two-Handed Sword Expertise 20%, Aspect of Berserk Ripping
    fromHit(e) {
      const out = [], n = e.weapons.filter((w) => w.type === 'Sword2H').length + (e.v.technique === 'Sword2H' ? 1 : 0);
      if (n) out.push({ label: 'Two-Handed Sword Expertise', pct: 20 * n, sec: 5 });
      const rip = e.aspect('Aspect of Berserk Ripping');
      if (rip && e.berserk) out.push({ label: 'Aspect of Berserk Ripping', pct: N(P.plain(rip.desc), /inflicts ([\d.]+)%/) * rip.k, sec: 5 });
      return out;
    },
    freeMods: (e) => FREE.filter(([u]) => e.wears(u)),
    // tag thêm: The Third Blade (Weapon Mastery cũng là Core), Mastered Weapon, Kick Madness, skill có nhánh / aspect gọi Ancient
    extraTags(e, s) {
      const out = [], has = (k) => !!e.mod(s.id, k);
      if (s.id === IM && has('UpgradeC')) out.push('Weapon Mastery');
      if (s.id === B + 'Kick' && has('UpgradeC')) out.push('Mobility');
      if (e.makes(s, 'Ancient')) out.push('Ancient');
      const left = has('UpgradeC') && /WeaponThrow|SteelGrasp/.test(s.id); // Mightiest → Ultimate, Solo Chain → Basic: không còn Weapon Mastery
      if (((s.category === 'Weapon Mastery' && !left) || out.includes('Weapon Mastery')) && e.wears('The Third Blade')) out.push('Core');
      return out;
    },
    makes(e, s, kind) {
      const re = KIND[kind];
      if ((s.tags || []).includes(kind) || (kind !== 'Ancient' && re.test(e.text(s.id)))) return true;
      if (e.modKeys(s.id).some((k) => re.test(e.mod(s.id, k).split(s.name).join(' ')))) return true;
      return GRANT.some(([a, who, k]) => k === kind && (who === s.name || (s.tags || []).includes(who)) && e.wears(a));
    },
    // cooldown mô tả không ghi: Kick thành Core Skill tốn Fury → không cooldown; Call of the Ancients gọi 1 Ancient thường trực → 2s (maxroll)
    cooldownOf: (id, keys) => (id === B + 'Kick' && keys.includes('UpgradeA') ? 0 : id === CALL && keys.includes('UpgradeC') ? 2 : null),
    // Fury Cost sau nhánh đã học
    cost(base, txts) {
      let c = base;
      txts.forEach((t) => {
        let m;
        if ((m = t.match(/costs ([\d.]+) additional Fury/i))) c += +m[1];
        if ((m = t.match(/Skill which costs ([\d.]+) Fury/i))) c = +m[1];
        if (/Fury Cost is replaced/i.test(t)) c = 0;
        if ((m = t.match(/Fury cost is reduced to ([\d.]+)/i))) c = +m[1];
        if ((m = t.match(/Fury Cost is reduced by ([\d.]+)/i))) c -= +m[1];
      });
      return c;
    },

    // điều kiện riêng (undefined = để calc.js tự xét)
    cond(c, e) {
      const [k, arg] = [c.split(':')[0], c.slice(c.indexOf(':') + 1).split(',')], wt = e.weapons.map((w) => w.type);
      switch (k) {
        case 'berserk': return e.berserk;
        case 'op': return +e.ctx.overpower > 0;
        case 'hi': return !!(e.ctx.healthy || e.ctx.injured);
        case 'nochannel': return !!e.sk && !e.sk.tags.includes('Channeled');
        case 'blud': return wt.length > 0 && e.weapons.every((w) => /^(Mace|Flail)/.test(w.type));
        case 'onehand': return e.arsenal === 'dual';
        case 'twohand': return e.arsenal === 'blunt' || e.arsenal === 'slash';
        case 'ars': return arg.includes(e.arsenal);
        case 'wt': return wt.some((t) => arg.includes(t.replace('2H', '')));
        case 'main': return !e.ctx.part && !e.ctx.extra;
        case 'extra': return !!e.ctx.extra;
        case 'part': return arg.includes(e.ctx.part) || (arg[0] === 'Ancient' && !!e.sk && e.sk.id === CALL);
        case 'skills': return !!e.sk && arg.includes(e.sk.s.name);
        case 'notskill': return !!e.sk && !arg.includes(e.sk.s.name);
        case 'onbar': return barNames(e).some((n) => arg.includes(n));
        case 'makes': return !!e.sk && arg.some((x) => e.makes(e.sk.s, x));
        case 'has': return e.bar.some((id) => arg.some((x) => e.makes(e.data.skills[id], x)));
        default: return undefined;
      }
    },
    condLabel(c) {
      const [k, a] = c.split(/:(.*)/);
      const arg = (a || '').replace(/,/g, ' / ');
      return { berserk: 'Berserking', op: 'có Overpower', hi: 'Healthy / Injured', nochannel: 'không Channeled', blud: 'vũ khí Bludgeoning', onehand: 'vũ khí 1 tay', twohand: 'vũ khí 2 tay',
        ars: 'vũ khí ' + (ARSENAL_NAME[a] || arg), wt: 'dùng ' + arg, main: 'đòn đầu', extra: 'đòn sau', part: 'chỉ ' + arg, skills: arg, notskill: 'trừ ' + arg, onbar: 'bar có ' + arg, makes: 'skill tạo ' + arg, has: 'có ' + arg }[k];
    },

    // text → nguồn. name: tên aspect / unique, "node:…", "glyph:…", "set:<bộ>:<số món>", "<skill>:<nhánh>"
    fxNames: Object.keys(FX),
    fx(name, html, bucket) {
      const f = FX[name];
      if (!f) return null;
      const n = [...P.plain(P.calc.rawVals(String(html || '').replace(/<br\s*\/?>/gi, ' '))).replace(/,(?=\d)/g, '').matchAll(/([\d.]+)%/g)].map((m) => parseFloat(m[1]) / 100);
      return f(n).map(([v, cond, bk, part, addl]) => ({ bucket: bk || bucket, value: typeof v === 'function' ? 0 : Math.round(v * 1e6) / 1e6, cond: cond || null, ...(typeof v === 'function' ? { dyn: v } : null), ...(part ? { part } : null), ...(addl ? { addl: true, subject: '' } : null) }));
    },
    // "For every 5 <Stat> …, you deal +N% increased damage while wielding an Axe"
    glyphCond(t) {
      const w = t.match(/wielding an? (Axe|Sword|Mace|Polearm)/i);
      if (w) return 'wt:' + w[1];
      if (/Berserking/.test(t)) return 'berserk';
      if (/Healthy/.test(t)) return 'healthy';
      if (/Bleeding damage/.test(t)) return 'dot&type:Physical';
      if (/Dust Devils/.test(t)) return 'part:Dust Devil';
      if (/Earthquakes/.test(t)) return 'part:Earthquake';
      if (/per Overpower/.test(t)) return 'op';
      if (/Bleeding targets|Fortified|swap to/.test(t)) return ''; // luôn tính đủ
      return null;
    },
    line(t, pct) {
      const mult = /^x|\[x\]| Multiplier$/.test(t), q = t.replace(/ Multiplier$/, '');
      if (/^\+?[\d.]+% Attack Speed while Berserking$/.test(q)) return [{ bucket: 'as_bucket_1_list', value: pct, cond: 'berserk' }];
      if (/^\+?[\d.]+% Damage Reduction while Berserking$/.test(q)) return [{ bucket: 'dr_sources_list', value: pct, cond: 'berserk' }];
      for (const [re, cond] of LINES) {
        const m = /^[+x]?[\d.]+%/.test(q) && q.match(re);
        if (m) return [{ bucket: mult ? 'misc_mult_list' : 'dmg_add_list', value: pct, cond: cond.replace('$1', m[1]) }];
      }
      return null;
    },

    // nguồn cho Berserking trong build
    berserkFrom(e) {
      const from = [], read = (label, t) => { if (GIVES_BERSERK.test(P.plain(String(t || '').replace(/<br\s*\/?>/gi, ' • ')).replace(PASSIVE_BERSERK, '')) && !from.includes(label)) from.push(label); };
      e.bar.forEach((id) => {
        const s = e.data.skills[id];
        if (id === WRATH) from.push(s.name);
        e.modKeys(id).forEach((k) => read(`${s.name} — ${e.modName(id, k)}`, e.mod(id, k)));
      });
      e.powers.forEach((p) => read(p.name, p.desc));
      e.expertise.forEach((t) => { if (t === 'Mace') from.push('One-Handed Mace Expertise'); });
      return from;
    },
    // nguồn riêng: Berserking, Weapon Expertise, buff của skill trên bar
    luck: { 'Luckbringer Aspect': (t, c) => Object.keys(c.v.skills.tree || {}).some((i) => c.v.skills.tree[i] && (c.env.data.skills[c.env.data.skillTree.nodes[i].power] || {}).name === 'Walking Arsenal') && { value: +(t.match(/([\d.]+)%/) || [])[1] } }, // Lucky Hit Chance (calc.js luckyHit)
    sources(e) {
      const out = [], add = (key, src, label, text, bucket, value, cond, dyn) => out.push({ key, src, label, text, bucket, value, cond: cond || null, ...(dyn ? { dyn } : null) });
      // Berserking 25%[x] + Σ "Berserking's damage bonus is increased by" = 1 hệ số
      const plus = [];
      if (e.onBar(WRATH) && e.mod(WRATH, 'Upgrade2')) plus.push(['Wrath of the Berserker — Berserking', BERSERK]);
      const eb = e.unique('Emblem of Staalbreak');
      if (eb) plus.push([eb.name, N(P.plain(eb.desc), /increased by \+?([\d.]+)%/) / 100]);
      if (e.setCount("Berserker's Crucible", 2)) plus.push(["Berserker's Crucible (2)", 0.5]);
      const bonus = BERSERK + plus.reduce((a, x) => a + x[1], 0);
      add('berserking', 'Buff', `Berserking (${e.berserkFrom.length ? e.berserkFrom.join(', ') : 'build chưa có nguồn'})`,
        `Berserking 25%[x]${plus.map(([l, x]) => ` + ${Math.round(x * 1000) / 10}% (${l})`).join('')} damage, +15% Movement Speed`, 'misc_mult_list', bonus, 'berserk');
      // Weapon Expertise rank 10: vũ khí skill dùng; Technique: thêm 1 bộ cho mọi skill
      const all = (t) => e.worn.filter((w) => w.type === t).length;
      const push = (t, n, a, tech) => (EXPERTISE[t] ? EXPERTISE[t](n, a) : []).forEach(([bucket, value, cond, note], j) => {
        const x = (e.data.expertise || []).find((q) => q.itemType === t) || { name: t, desc: '' };
        if (value) add(`exp:${tech ? 'tech:' : ''}${t}:${j}`, 'Expertise', x.name + (tech ? ' (Technique)' : n > 1 ? ' ×2' : '') + (note ? ` (${note})` : ''), P.plain(x.desc.replace(/<br\s*\/?>/gi, ' ')), bucket, value, cond);
      });
      e.expertise.forEach((t) => push(t, e.weapons.filter((w) => w.type === t).length, all(t)));
      // vũ khí đang mang mà skill không đánh bằng nó: vẫn hiện dòng damage, mờ, ghi lý do
      const used = new Set(e.weapons.map((w) => w.type));
      if (e.sk) e.expertise.filter((t) => !used.has(t) && t !== e.v.technique).forEach((t) => EXPERTISE[t] && EXPERTISE[t](all(t), all(t)).forEach(([bucket, value], j) => {
        const x = (e.data.expertise || []).find((q) => q.itemType === t);
        if (x && /mult|crit_ind/.test(bucket)) out.push({ key: `exp:off:${t}:${j}`, src: 'Expertise', label: x.name, text: P.plain(x.desc.replace(/<br\s*\/?>/gi, ' ')), bucket, value, cond: null, unmet: `${e.sk.s.name} không đánh bằng ${x.name.replace(/ Expertise$/, '')}` });
      }));
      if (e.v.technique) { const k = /2H|Polearm/.test(e.v.technique) ? 1 : 2; push(e.v.technique, k, k, true); }
      // buff của skill trên bar
      const buff = (id, label, text, bucket, value, cond) => { if (e.onBar(id) && value) add('buff:' + id + ':' + bucket, 'Buff', label, text, bucket, value, cond); };
      const wc = B + 'WarCry', cs = B + 'ChallengingShout', rc = B + 'RallyingCry', is = B + 'IronSkin';
      buff(wc, 'War Cry', e.text(wc), 'misc_mult_list', N(e.text(wc), /damage dealt by ([\d.]+)%/) / 100 * (e.mod(wc, 'UpgradeA') ? 1.2 : 1));
      buff(WRATH, 'Wrath of the Berserker', e.text(WRATH), 'misc_mult_list', N(e.text(WRATH), /gaining ([\d.]+)%/) / 100);
      if (!e.mod(cs, 'UpgradeC')) buff(cs, 'Challenging Shout', e.text(cs), 'dr_sources_list', N(e.text(cs), /gain ([\d.]+)% Damage Reduction/) / 100);
      if (e.mod(rc, 'UpgradeC')) buff(rc, 'Rallying Cry — The World', e.mod(rc, 'UpgradeC'), 'as_bucket_1_list', N(e.text(rc), /Movement Speed by ([\d.]+)%/) / 100 * (e.mod(rc, 'Upgrade4') ? 1.2 : 1));
      buff(is, 'Iron Skin', e.text(is), 'life_pct', e.mod(is, 'Upgrade4') ? 0.15 : 0.10);
      // Frenzy: +10% Cast Speed mỗi stack, tối đa 5 (+5 Barrage, +2 Upgrade, +2 Battle Trance)
      if (e.sk && e.sk.id === FRENZY) {
        const n = 5 + (e.mod(FRENZY, 'UpgradeA') ? 5 : 0) + (e.mod(FRENZY, 'Upgrade3') ? 2 : 0) + (e.wears('Battle Trance') ? 2 : 0);
        add('buff:frenzy', 'Buff', `Frenzy (${n} stacks)`, e.text(FRENZY), 'as_bucket_2_list', 0.1 * n);
      }
      return out;
    },
    ancients: (e) => (e.mod(CALL, 'UpgradeB') || e.mod(CALL, 'UpgradeC') ? 1 : 3) + (e.setCount("Bul-Kathos' Pride", 5) ? 1 : 0),
    resourceExtra: (e) => [["Sescheron's Fury (5)", e.setCount("Sescheron's Fury", 5) ? 50 : 0]],
  };
})(window.P);
