/* classes/rogue.js — mọi thứ RIÊNG của Rogue (số liệu + cơ chế). Phần chung ở js/calc.js, công thức: FORMULA.md + FORMULA-rogue.md.
 * Thêm class mới: xem js/classes/README.md.
 */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};

  // Imbuement (FORMULA-rogue R2): không tự gây damage, áp lên skill Imbueable
  const ELEM = { Rogue_ShadowImbue: 'Shadow', Rogue_PoisonImbue: 'Poison', Rogue_ColdImbue: 'Cold' };

  // Mốc Attack Speed (breakpoint), đo tay trong game: { Weapon Speed: { số khung hình: % Attack Speed cần } }.
  // Nguồn: maxroll.gg/d4/resources/attack-speed-mechanics (bản 21/07/2026). Forceful Arrow, Heartseeker, Barrage chung animation nên chung bảng.
  const BOW = {
    0.9: { 36: 0, 35: 2.5, 34: 6.3, 33: 8.8, 32: 11.3, 31: 15.2, 30: 20, 29: 23.8, 28: 28.8, 27: 33.8, 26: 40, 25: 45, 24: 50, 23: 57.5, 22: 65, 21: 72.5, 20: 82.3, 19: 93.5, 18: 104.8, 17: 117.5, 16: 127.5, 15: 145, 14: 163.8, 13: 186.6 },
    1.1: { 30: 0, 29: 1.3, 28: 5.4, 27: 9.5, 26: 14.5, 25: 18.6, 24: 22.7, 23: 28.9, 22: 35, 21: 41.1, 20: 49.2, 19: 58.3, 18: 67.6, 17: 78, 16: 86.1, 15: 100.5, 14: 115.8, 13: 134.5, 12: 156.3, 11: 183 },
  };

  // R6. Specialization (chọn 1, ô dưới Talisman). Combo Points: % sát thương thêm khi tiêu đủ 3 điểm (maxroll)
  const COMBO = { Flurry: 0.75, Barrage: 0.6, 'Penetrating Shot': 0.9, 'Twisting Blades': 0.9, 'Dance of Knives': 0.9, 'Rapid Fire': 0.4 };
  const combo = (e) => (!e.sk ? 0 : e.sk.id === 'Rogue_SmokeBomb' ? (e.mod(e.sk.id, 'UpgradeC') ? 0.75 : 0) : COMBO[e.sk.s.name] || 0);
  // Maximum Energy của Rogue: số nằm trong mô tả aspect / unique (không phải dòng chỉ số)
  const num = (txt, re) => { const m = String(txt || '').match(re); return m ? parseFloat(m[1]) : 0; };
  const resourceExtra = (e) => {
    const slash = e.aspect("Galvanized Slasher's  Aspect") || e.aspect("Galvanized Slasher's Aspect"), sea = e.unique("Sea Lord's Fine Gloves");
    return [["Galvanized Slasher's Aspect", slash ? num(P.plain(slash.desc), /Maximum Energy is increased by ([\d.]+)/) : 0],
      ["Sea Lord's Fine Gloves (10 Momentum)", sea ? num(P.plain(sea.desc), /([\d.]+)% Maximum Energy/) / 100 * num(P.plain(sea.desc), /up to (\d+)/) : 0, true]];
  };
  const FX = {
    // tiêu hết Energy: luôn tính lúc Energy đầy (Maximum Energy)
    'Beastfall Boots': (b, n) => [{ bucket: b, value: 0, dyn: (e) => n[0] * e.maxResource, cond: 'tags:Ultimate&nochannel', part: '× Maximum Energy' }],
    // "10%[x] per Skill Rank of the Imbued Skill": damage của Shadow Imbuement × rank skill đang tính
    'Aspect of Volatile Shadows': (b, n) => [{ bucket: b, value: 0, dyn: (e) => n[0] * e.rank, cond: 'skill:Shadow Imbuement', part: '× Skill Rank' }],
    // "their damage" = damage của Arrow Storm, không phải mọi skill; đủ stack 120%[x]
    'Aspect of Arrow Storms': (b, n) => [{ bucket: b, value: n[1], cond: 'tags:Arrow Storm' }],
    'Orphan Maker': (b, n) => [{ bucket: b, value: n[0], cond: 'tags:Basic,Core' }], // Reload Skills = Basic và Core
    "Pitfighter's Gull": (b, n) => [{ bucket: b, value: n[1], cond: 'tags:Grenade' }],
    'Aspect of Imitated Imbuement': (b, n) => [{ bucket: b, value: n[0], cond: 'bar:Imbuement&type:Non-Physical' }],
    'Impairing Aspect': (b, n) => [{ bucket: b, value: n[0] * n[1], cond: 'tags:Marksman', part: 'trung bình' }], // tỉ lệ × phần tăng
    'glyph:Grenadier+': (b, n) => [{ bucket: b, value: n[1], cond: 'tags:Grenade&not:Ultimate' }],
    // 30% của tổng "Ultimate Damage", tối đa 60%[x]; tung Ultimate xong thì mọi skill khác cũng nhận
    'node:No Witnesses': (b, n) => [{ bucket: b, value: 0, ofTag: { tag: 'Ultimate', k: n[0], max: n[n.length - 1] }, cond: 'bar:Ultimate' }],
    'Rogue_DeathTrap:UpgradeA': (b, n) => [{ bucket: b, value: n[n.length - 1], cond: 'skill:Death Trap' }],
    'Rogue_DeathTrap:Mod9': (b, n) => [{ bucket: b, value: n[0], cond: 'tags:Trap&onbar:Death Trap' }],
    'Rogue_PoisonTrap:Mod10': (b, n) => [{ bucket: b, value: n[0], cond: 'type:Non-Physical&onbar:Poison Trap' }],
    'Rogue_ShadowImbue:Mod7': (b, n) => [{ bucket: 'crit_chance', value: n[0], cond: 'onbar:Shadow Imbuement' }],
    // 20%[x] + 25% cơ hội gây gấp đôi = trung bình ×1.25
    'Rogue_RainofArrows:Side2': (b, n) => [{ bucket: b, value: n[0], cond: 'skill:Rain of Arrows' }, { bucket: b, value: n[1], cond: 'skill:Rain of Arrows', part: 'Double Damage, trung bình' }],
    'mech:Rogue_Talent_Mechanic_T1_N3': () => [{ bucket: 'passive_mult_list', value: 0, dyn: combo, cond: 'combo', part: '3 điểm' }],
    'mech:Rogue_Talent_Mechanic_T1_N2': () => [{ bucket: 'dr_sources_list', value: 0.15, cond: null }],
    'mech:Rogue_Talent_Mechanic_T1_N1': () => [{ bucket: 'crit_chance', value: 0.25, cond: null }, { bucket: 'crit_ind_list', value: 0.25, cond: 'crit' }],
  };

  P.CLASS.rogue = {
    name: 'Rogue',
    ready: true,
    // Lucky Hit Chance (calc.js luckyHit)
    luck: {
      "Alchemist's Fortune": (t, c) => c.type('Non-Physical') && { value: +(t.match(/([\d.]+)% increased Lucky/) || [])[1] },
      'Alchemical Advantage': (t, c) => c.on('Alchemical Advantage') && { value: +(t.match(/up to \+?([\d.]+)%/) || [])[1] },
      'Aspect of Alchemical Advantage': (t, c) => c.on('Aspect of Alchemical Advantage') && { value: +(t.match(/up to \+?([\d.]+)%/) || [])[1] },
      'Spellbound Steel': (t, c) => c.env.bar.some((id) => /Imbue/.test(id)) && { value: +(t.match(/([\d.]+)% Lucky Hit Chance/) || [])[1] },
    }, // đã có data/<version>/rogue.js
    mainStat: 'dex',
    mainStatRate: 0.00125, // FORMULA §3
    baseStats: { str: 80, dex: 110, int: 90, wil: 80 },
    resource: { name: 'Energy', base: 100, regen: 8 },
    // Hồi / giảm cost resource ngoài các dòng trên đồ (rules RESOURCE_FX ghi ý nghĩa rổ), số và điều kiện theo maxroll
    resourceFx: {
      "Sea Lord's Fine Gloves": (x, B) => [[x(/([\d.]+)%\[x\] Energy Regeneration/) / 100 * 10, null, B.RI]], // 10 stack Momentum
      'glyph:Fluidity+': (x, B) => [[x(/gain ([\d.]+)%\[x\] increased Energy/) / 100, 'bar:Agility', B.RI]],
      'Rogue_DarkShroud:UpgradeB': (x, B) => [[x(/grants you ([\d.]+)%/) / 100 * 5, 'onbar:Dark Shroud', B.RI]], // 5 shadow
      'Rogue_PoisonImbue:UpgradeC': (x, B) => [[x(/up to ([\d.]+)%/) / 100, 'onbar:Poison Imbuement', B.RI]],
      'Rogue_ColdImbue:UpgradeB': (x, B) => [[x(/Energy costs by ([\d.]+)%/) / 100, 'onbar:Cold Imbuement', B.COST]],
    },
    baseCooldown: { Rogue_ShadowStep: 9 }, // mô tả trong data không ghi Cooldown (giá trị: maxroll)
    // tag skill riêng của class (tag chung: xem TAGS trong calc.js)
    tags: ['Agility', 'Subterfuge', 'Imbuement', 'Imbued', 'Cutthroat', 'Marksman', 'Trap', 'Grenade', 'Shade', 'Arrow Storm', 'Shadow Clone'],
    // paperdoll như maxroll: 2 vũ khí cận chiến + 1 tầm xa (null = khoảng trống)
    slots: {
      left: ['Helm', 'Chest', 'Gloves', 'Pants', 'Boots', 'Ranged'],
      right: ['Amulet', 'Ring1', 'Ring2', null, 'Weapon1', 'Weapon2'],
    },

    resourceExtra,
    fxNames: Object.keys(FX),
    fx: (name, html, bucket) => { const f = FX[name && name.replace(/ \(Crucible\)$/, '')]; return f ? f(bucket, P.kit.pcts(html)) : null; },
    line: (t, pct) => (/% Damage per Combo Point Spent$/.test(t) ? [{ bucket: 'dmg_add_list', value: pct * 3, cond: 'combospend' }] : null), // tiêu đủ 3 điểm
    cond: (c, e) => (c === 'combospend' ? e.mech('Rogue_Talent_Mechanic_T1_N3') && !e.ctx.noImbued && combo(e) > 0 : c === 'nochannel' ? !!e.sk && !e.sk.tags.includes('Channeled') : c === 'combo' ? !e.ctx.noImbued && combo(e) > 0 : undefined), // Overtime của Imbuement không nhận Combo Points (R2)
    condLabel: (c) => ({ combo: 'skill dùng Combo Points', combospend: 'skill dùng Combo Points', nochannel: 'không phải Channeled' })[c],

    // Vũ khí dùng để tung chiêu (FORMULA-rogue R1): Marksman → tầm xa; còn lại → 2 vũ khí 1 tay
    pickWeapons(sk, ws) {
      const ranged = ws.filter((w) => w.slot === 'Ranged'), melee = ws.filter((w) => w.slot !== 'Ranged');
      const use = sk && sk.tags.includes('Marksman') ? ranged : melee;
      return use.length ? use : ranged.length ? ranged : melee;
    },

    // Mốc Attack Speed từng skill. base = khung hình gốc (60 fps, từ animation trong datamine) để ƯỚC TÍNH chỗ chưa ai đo;
    // channel = giữ để tung, không có mốc.
    breakpoints: {
      Rogue_ForcefulArrow: { base: 32, table: BOW },
      Rogue_Heartseeker: { base: 32, table: BOW },
      Rogue_Barrage: { base: 32, table: BOW },
      Rogue_BladeShift: { base: 20, table: {
        1.1: { 19: 0, 18: 3.8, 17: 10, 16: 16, 15: 24.9, 14: 35.6, 13: 44.7, 12: 59.2, 11: 72.4, 10: 93.4, 9: 120.7, 8: 145.2, 7: 190.3 },
        1.15: { 18: 0, 17: 5.2, 16: 10.9, 15: 19.5, 14: 29.7, 13: 38.4, 12: 52.2, 11: 64.9, 10: 85, 9: 111.1, 8: 134.6, 7: 177.7 },
        1.2: { 18: 0, 17: 0.8, 16: 6.3, 15: 14.5, 14: 24.3, 13: 32.6, 12: 45.9, 11: 58, 10: 77.3, 9: 102.3, 8: 124.8, 7: 166.1 },
      } },
      Rogue_InvigoratingStrike: { base: 36, table: {
        1.1: { 33: 0, 32: 2.5, 31: 7.5, 30: 10.5, 29: 14.5, 28: 18.7, 27: 22.7, 26: 28.4, 25: 32.3, 24: 39.1, 23: 44.5, 22: 52.7, 21: 57.6, 20: 67.8, 19: 78.7, 18: 86.9, 17: 100.2, 16: 111.1, 15: 127.5, 14: 141.1, 13: 164.3, 12: 182.3 },
        1.15: { 32: 0, 31: 2.8, 30: 5.7, 29: 9.6, 28: 13.5, 27: 17.4, 26: 22.8, 25: 26.6, 24: 33, 23: 38.3, 22: 46.1, 21: 50.8, 20: 60.5, 19: 70.9, 18: 78.7, 17: 91.5, 16: 101.9, 15: 117.6, 14: 130.6, 13: 152.8, 12: 170.1 },
        1.2: { 31: 0, 30: 1.3, 29: 5, 28: 8.8, 27: 12.5, 26: 17.7, 25: 21.3, 24: 27.5, 23: 32.5, 22: 40, 21: 44.5, 20: 53.8, 19: 63.8, 18: 71.3, 17: 83.5, 16: 93.5, 15: 108.5, 14: 121, 13: 142.3, 12: 158.8, 11: 188.8 },
      } },
      Rogue_Puncture: { base: 28, table: {
        1.1: { 26: 0, 25: 3.8, 24: 6.3, 23: 11.8, 22: 18.6, 21: 23.5, 20: 30.9, 19: 36.4, 18: 45.9, 17: 52.7, 16: 63.6, 15: 73.2, 14: 88.2, 13: 105.4, 12: 120.6, 11: 146.5, 10: 165.9 },
        1.15: { 25: 0, 24: 1.6, 23: 7, 22: 13.5, 21: 18.2, 20: 25.2, 19: 30.4, 18: 39.6, 17: 46.1, 16: 56.5, 15: 65.7, 14: 80, 13: 96.4, 12: 111, 11: 135.8, 10: 154.3, 9: 192.7 },
        1.2: { 24: 0, 23: 2.5, 22: 8.7, 21: 13.3, 20: 20, 19: 25, 18: 33.8, 17: 40, 16: 50, 15: 58.8, 14: 72.5, 13: 88.3, 12: 102.3, 11: 126, 10: 143.8, 9: 180.5 },
      } },
      Rogue_Flurry: { base: 48, table: {
        1.1: { 43: 0, 42: 3, 41: 5.5, 40: 7, 39: 9.3, 38: 15.1, 37: 16.2, 36: 18.8, 35: 24.1, 34: 26.9, 33: 29.9, 32: 33.1, 31: 40, 30: 43.7, 29: 47.5, 28: 55.9, 27: 60.5, 26: 65.4, 25: 76, 24: 81.9, 23: 94.8, 22: 109.9, 21: 118.3, 20: 127.3, 19: 148, 18: 159.7, 17: 172.8, 16: 187.1 },
        1.15: { 42: 0, 41: 0.9, 40: 2.3, 39: 4.5, 38: 10.1, 37: 11.1, 36: 13.6, 35: 18.7, 34: 21.4, 33: 24.3, 32: 27.3, 31: 33.9, 30: 37.4, 29: 41.1, 28: 49.1, 27: 53.5, 26: 58.2, 25: 68.3, 24: 73.9, 23: 80, 22: 86.4, 21: 100.8, 20: 117.5, 19: 137.2, 18: 148.5, 17: 161, 16: 174.6 },
        1.2: { 40: 0, 39: 0.2, 38: 5.5, 37: 6.5, 36: 8.9, 35: 13.8, 34: 16.3, 33: 19.1, 32: 22, 31: 28.3, 30: 31.7, 29: 35.2, 28: 42.9, 27: 47.1, 26: 51.6, 25: 61.3, 24: 66.7, 23: 72.5, 22: 78.6, 21: 92.4, 20: 100.1, 19: 108.4, 18: 127.3, 17: 138.1, 16: 150.1, 15: 163.2, 14: 194.2 },
      } },
      Rogue_PenetratingShot: { base: 40, table: {
        0.9: { 45: 0, 44: 1.25, 43: 3.75, 42: 6.3, 41: 8.8, 40: 11.3, 39: 13.8, 38: 17.5, 20: 128, 19: 139.2, 18: 151, 17: 171, 16: 187 },
        1.1: { 20: 86.5, 19: 95.7, 18: 105.4, 17: 121.7, 16: 134.8, 15: 148.5, 14: 173.7, 13: 193 },
      } },
      Rogue_RapidFire: { base: 60, table: {
        0.9: { 67: 0, 66: 1.3, 65: 2.5, 64: 3.8, 63: 5, 62: 8.7, 61: 10, 60: 11.3, 59: 13, 58: 15, 57: 17, 56: 19, 55: 21.2, 54: 23.5, 53: 26, 52: 28.8, 51: 30.7, 50: 33.6, 49: 37.2, 48: 39, 47: 42, 46: 45, 45: 48.2, 44: 52, 43: 55, 42: 59, 41: 63, 40: 67, 39: 71, 38: 76, 37: 80.5, 36: 85.5, 35: 91, 34: 96.5, 33: 102.3, 32: 108.5, 31: 116.2, 30: 125, 29: 135, 28: 142.5, 27: 152.5, 26: 162.8, 25: 172.6, 24: 184.8, 23: 197 },
        1.1: { 55: 0, 54: 1, 53: 3.1, 52: 5.4, 51: 6.9, 50: 9.3, 49: 12.3, 48: 13.7, 47: 16.2, 46: 18.6, 45: 21.3, 44: 24.4, 43: 26.8, 42: 30.1, 41: 33.4, 40: 36.6, 39: 39.9, 38: 44, 37: 47.7, 36: 51.8, 35: 56.3, 34: 60.8, 33: 65.5, 32: 70.6, 31: 76.9, 30: 84.1, 29: 92.3, 28: 98.4, 27: 106.6, 26: 115, 25: 123, 24: 133, 23: 143, 22: 154, 21: 166.8, 20: 180.5, 19: 196 },
      } },
      Rogue_TwistingBlades: { base: 30, table: {
        1.1: { 28: 0, 27: 1.3, 26: 6.3, 25: 10.3, 24: 16.3, 23: 20, 22: 26.3, 21: 32.3, 20: 40.2, 19: 45.6, 18: 55.2, 17: 65.5, 16: 73.2, 15: 86.8, 14: 102.1, 13: 120.9, 12: 134.8, 11: 159.9, 10: 191 },
        1.15: { 27: 0, 26: 1.6, 25: 5.5, 24: 11.2, 23: 14.8, 22: 20.8, 21: 26.5, 20: 34.1, 19: 39.3, 18: 48.4, 17: 58.3, 16: 65.7, 15: 78.7, 14: 93.3, 13: 111.3, 12: 124.6, 11: 148.6, 10: 178.3 },
        1.2: { 26: 0, 25: 1.1, 24: 6.6, 23: 10, 22: 15.7, 21: 21.3, 20: 28.5, 19: 33.5, 18: 42.3, 17: 51.8, 16: 58.8, 15: 71.3, 14: 85.3, 13: 102.5, 12: 115.3, 11: 138.3, 10: 166.8 },
      } },
      Rogue_DeathTrap: { base: 20, table: {
        0.9: { 23: 0, 22: 2.2, 21: 7.1, 20: 14, 19: 20.1, 18: 27, 17: 34.7, 16: 43.4, 15: 53.4, 14: 64.7, 13: 77.8, 12: 93.3, 11: 111.7, 10: 140.3, 9: 169.9 },
        1.1: { 19: 0, 18: 3.9, 17: 10.2, 16: 17.3, 15: 25.5, 14: 34.8, 13: 45.5, 12: 58.1, 11: 73.2, 10: 96.6, 9: 120.8, 8: 150.8, 7: 190.9 },
        1.15: { 18: 0, 17: 5.42, 16: 12.23, 15: 20.05, 14: 28.9, 13: 39.15, 12: 51.28, 11: 65.68, 10: 88.06, 9: 111.2, 8: 139.9, 7: 178.25 },
        1.2: { 18: 0, 17: 1.03, 16: 7.55, 15: 15.05, 14: 23.53, 13: 33.35, 12: 44.98, 11: 58.78, 10: 80.23, 9: 102.4, 8: 129.9, 7: 166.66 },
      } },
      Rogue_RainofArrows: { base: 70 },
      Rogue_PoisonTrap: { base: 40 },
      Rogue_Caltrops: { base: 28 },
      Rogue_SmokeBomb: { base: 28 },
      Rogue_ShadowStep: { base: 60 },
      Rogue_DanceOfKnives: { channel: true },
    },

    // FORMULA-rogue R3. Shadow Clone thường trực (Legacy of the Sightless 5 món: "Gain a permanent Shadow Clone"): là bản chuẩn, bắt chước skill của nhân vật,
    // KHÔNG phải nhánh Sentry. Đòn = N% đòn của nhân vật (N theo rank Shadow Clone); Overtime của Imbuement = đúng bằng của nhân vật
    // khi có Aspect of Imitated Imbuement, không có aspect thì không có phần đó.
    // "<skill> becomes a Marksman / Cutthroat Skill": ĐỔI tag, bỏ tag cũ (datamine removeTags) — Shadow Clone Sentry, Dance of Knives Star Shards,
    // Puncture Three of a Kind. "is also a …" chỉ thêm tag
    dropTags: (s, m) => {
      const t = P.plain(m.desc), q = t.slice(Math.max(0, t.indexOf(s.name))).match(/^[\w ]*? becomes an? (Marksman|Cutthroat)\b/);
      return q ? ['Marksman', 'Cutthroat'].filter((x) => x !== q[1]) : [];
    },
    clone: {
      id: 'Rogue_ShadowClone',
      ownAttack: 'UpgradeC', // Sentry: bắn tên riêng, không bắt chước
      from(data, setSt) {
        for (const [sid, cs] of Object.entries(data.charmSets || {})) {
          const b = cs.bonuses.find((x) => /permanent Shadow Clone/i.test(P.plain(x.text)));
          if (b && setSt && (setSt.count[sid] || 0) >= setSt.need(b)) return `${cs.name} (${b.n})`;
        }
        return null;
      },
      pct: /deals ([\d.]+)% of your damage/i,
      mimicsImbue: (src) => src.some((x) => /Shadow Clones and Shades also mimic the Imbuements/i.test(x.text || '')),
    },

    imbue: {
      ids: Object.keys(ELEM),
      // Imbuement dùng được: các cái trên skill bar. Spellbound Steel (FORMULA-rogue R2, "While Inner Sight is active" luôn tính đủ):
      //   2 món → có thêm Shadow (mặc định) · 5 món → áp MỌI Imbuement, mọi nhánh phụ miễn phí (freeSides trong calc.js)
      // Không có 5 món thì chỉ tính 1 cái (user chốt): collect() chọn cái mạnh nhất vào ctx.imbue.
      options(v, data, setSt) {
        const setOn = (n, re) => !!setSt && Object.entries(data.charmSets || {}).some(([sid, cs]) =>
          cs.bonuses.some((b) => b.n === n && re.test(P.plain(b.text)) && (setSt.count[sid] || 0) >= setSt.need(b)));
        const all = setOn(5, /apply all Imbuements/i), shadow = setOn(2, /Shadow Imbued by default/i);
        const bar = (v.skills.bar || []).filter((x) => x && ELEM[x]);
        const ids = [...new Set([...bar, ...(shadow ? ['Rogue_ShadowImbue'] : []), ...(all ? Object.keys(ELEM) : [])])].filter((x) => data.skills[x]);
        return { ids, bar, all };
      },
      // Skill phải Imbueable, hoặc Basic khi có "Basic Skills are now Imbueable" (Etna's Lost Dagger),
      // hoặc là Shadow Clone / Shade khi có Aspect of Imitated Imbuement ("Shadow Clones and Shades also mimic the Imbuements").
      // opt: options(); active: cái quyết định damage type của đòn đánh; used: các cái được tính
      info(opt, active, sk, src) {
        const used = opt.all ? opt.ids : active ? [active] : [];
        const basicOk = src.some((x) => /Basic Skills are now Imbueable/i.test(x.text || ''));
        const mimic = !!sk && !sk.tags.includes('Imbueable') && (sk.id === 'Rogue_ShadowClone' || sk.tags.includes('Shade')) && src.some((x) => /Shadow Clones and Shades also mimic the Imbuements/i.test(x.text || ''));
        const imbueable = !!sk && (mimic || sk.tags.includes('Imbueable') || (basicOk && sk.s.category === 'Basic'));
        const applied = imbueable && !!active;
        const from = (mimic ? 'Aspect of Imitated Imbuement: bắt chước Imbuement của skill · ' : '') + (opt.all ? 'Spellbound Steel 5 món: áp mọi Imbuement, mọi nhánh phụ miễn phí' : opt.bar.includes(active) ? 'trên bar' : 'Spellbound Steel 2 món: Shadow Imbued mặc định');
        return { imbueable, active, used, list: applied ? used : [], applied, from, elem: applied ? ELEM[active] : null };
      },
    },
  };
})(window.P);
