/* rules/3.3.js — mọi thứ ĐỔI THEO VERSION GAME của bản 3.3 (Season 16) và dùng chung mọi class: hằng số, rune, aspect / unique
 * viết tay, món không tính vào damage. Bộ máy tính nằm ở js/calc.js, phần riêng từng class ở js/classes/<class>.js.
 * Lên version mới: tạo js/rules/<major.minor>.js có `base: '3.3'`, chỉ ghi chỗ khác. Các bước: tools/UPGRADE.md.
 * Nguồn số: data/formula/FORMULA.md.
 */
window.P.defineRules('3.3', (P) => {
  'use strict';
  // Boss chỉ bị Frozen lúc Stagger: tính 2 lần Stagger, mỗi lần 5 giây (FORMULA §4.2)
  const STAGGER_SECONDS = 5, STAGGER_TIMES = 2;
  return {
    season: 16,
    // Nguồn tăng Lucky Hit Chance ngoài dòng chỉ số: tên → (mô tả, c) => { value (%), mult ([x]) } | null. Mục tiêu mặc định là Elite. Passive riêng ở js/classes
    LUCK: {
      'Aspect of Fortune': (t) => ({ value: +(t.match(/([\d.]+)%\[x\] Lucky Hit Chance/) || [])[1], mult: true }),
      'Aphotic Aspect': (t, c) => c.type('Shadow') && { value: +(t.match(/([\d.]+)%\[x\] increased Lucky Hit Chance/) || [])[1], mult: true },
    },
    maxLevel: 70,
    renownSkillPoints: 14,
    maxParagon: 346, // user chốt 2027-01-01
    maxQuality: 25, // Masterwork / Quality
    greaterBonus: 0.25, upgradeBonus: 0.5,
    // max gốc chốt tay: datamine ghi công thức 4–6 nhưng giới hạn (tValueRange) 4–5; trong game Quality 25 = 6.3% (user chốt 4–5)
    affixMax: [[/^X2_Transfiguration_DamageTypePercent_/, 5]],
    extraAmuletAspect: true, // Amulet có thêm 1 ô aspect (từ Season 13)
    removedIds: /^S15_Rune_/, // rune của season cũ: build cũ mở lại thì bỏ

    baseLife: 400,
    baseCrit: 0.05, // user xác nhận; FORMULA.md chưa ghi
    // §5: DR = scalar × (1 − 1 / (1 + giá trị / damping)) — dùng khi data không có meta.defense
    defense: { level: 70, armorScalar: 0.9, armorDamping: 5100, resScalar: 0.9, resDamping: 1020 },
    monsterDr: 0.80, // §0 / §1
    critFactor: 1.50, // §4.1
    overpowerBase: 4, overpowerCap: 16, // §4.2: tối đa 4 stack gốc, đồ / skill cộng thêm
    overpowerPerStack: 0.15, // §4.2: mỗi Overpower stack +15% [+]
    vulnFactor: 1.20, // §4.2
    tormentLevel: 12,
    // chỉ số phụ mỗi điểm (maxroll Core_Stat_Minor_Benefit_Scalar_*)
    coreMinor: { armorPerStr: 2, resPerInt: 0.3999023, critPerPoint: 0.000025, resGenPerPoint: 0.00005 },
    ferocityAs: 0.05, // mỗi stack +5% Attack Speed (datamine Spiritborn_Plains_Passive SF_4)
    resolveArmor: 0.25, // có Resolve: +25% Armor, không nhân theo stack (§6.5c)
    seasonSrc: ['Horadric'], // nguồn riêng của season → nhóm Season item (§7.1); season mới thêm tên `src` vào đây
    // stack tối đa của cơ chế mà mô tả không ghi số
    maxStacks: { Ferocity: 4 },
    stackBase: { Ferocity: 4, Resolve: 8 }, stackCap: { Resolve: 30 }, // §6.5c: mức tối đa gốc và trần

    // Hiệu ứng Invocation Rune (runeword = 1 Ritual + 1 Invocation trong cùng món), số như maxroll, lấy MAX (đủ stack).
    // Bật mặc định, tắt được ở Calculations. Cùng 1 rune ở 2 món không cộng dồn (cùng 1 buff).
    //   b: các dòng vào rổ calc · raw: dòng hiển thị ở bảng Stats · rank: +N rank mọi skill
    RUNE_FX: {
      Rune_Effect_Barbarian_WarCry: { b: [['misc_mult_list', 0.075]], note: 'War Cry: +7.5%[x] damage' },
      Rune_Effect_ResourceToDamage: { b: [['misc_mult_list', 1]], note: 'tiêu hết Primary Resource: tối đa +100%[x] damage trong 1s' },
      Rune_Effect_BonusToAllSkills: { rank: 3, note: '+3 rank mọi skill (Overflow tối đa 3)' },
      Rune_Effect_CritBuff: { b: [['crit_chance', 0.10]], raw: ['+10% Critical Strike Chance'], note: '+2% Crit Chance × 5 stack' },
      Rune_Effect_MaxHPIncrease: { b: [['life_pct', 0.20]], raw: ['+20% Maximum Life'] },
      Rune_Effect_Barbarian_ChallengingShout: { b: [['dr_sources_list', 0.40]], raw: ['+40% Damage Reduction'] },
      Rune_Effect_Rogue_DarkShroud: { b: [['dr_sources_list', 0.20]], raw: ['+40% Resistance to All Elements', '+20% Damage Reduction'], note: '5 shadow: +8% kháng mỗi shadow, đủ 5 → +20% DR' },
      Rune_Effect_Rogue_Concealment: { raw: ['+60% Movement Speed'] },
      Rune_Effect_MobilityBuff: { raw: ['+50% Movement Speed'], note: '+10% × 5 stack' },
      Rune_Effect_Paladin_Rally: { raw: ['+20% Movement Speed'] },
    },

    // Đồ dùng chung mọi class mà câu mô tả đọc máy sẽ sai điều kiện: (b = rổ [x] của nguồn, n = mọi số "N%" theo thứ tự, đã chia 100)
    COMMON_FX: {
      Razorplate: (b, n) => [{ bucket: b, value: n[0] * n[1], cond: 'part:Thorns', part: 'trung bình' }], // chỉ đòn Thorns
      "Locran's Talisman": (b, n) => [{ bucket: 'crit_ind_list', value: n[0], cond: 'crit' }, { bucket: 'crit_chance', value: -n[1], cond: null }],
      "Banished Lord's Talisman": (b, n) => [{ bucket: 'crit_ind_list', value: n[0], cond: 'crit' }],
      'Ring of Starless Skies': (b, n) => [{ bucket: b, value: n[1], cond: null }], // đủ stack
      'Fists of Fate': (b, n) => [{ bucket: b, value: (n[0] + n[1]) / 2 - 1, cond: null, part: 'trung bình' }], // 1% → 390%
      // "permanently take N%[x] increased Cold damage for each second they are Frozen": 1 stack mỗi giây, tối đa 100 (§6.4c)
      'Signet of Pelghain': (b, n) => [{ bucket: b, value: n[0] * Math.min(100, STAGGER_SECONDS * STAGGER_TIMES), cond: 'types:Cold&cc', part: `Stagger ${STAGGER_TIMES} lần = ${STAGGER_SECONDS * STAGGER_TIMES} giây` }],
      // luôn Berserking (25%[x]) + đang Burning. Class có cơ chế Berserking riêng thì phần 25% nằm ở dòng Berserking
      'Blood-Mad Idol': (b, n) => [...((P.CLASS[P.build.cls] || {}).berserkFrom ? [] : [{ bucket: b, value: 0.25, cond: null, part: 'Berserking' }]), { bucket: b, value: n[1], cond: null, part: 'Burning' }],
      'Melted Heart of Selig': (b, n) => [{ bucket: 'life_pct', value: -n[0], cond: null }],
      "Prepared Assailant's Aspect": (b, n) => [{ bucket: 'armor_pct', value: n[0], cond: 'resolve' }],
      "Aspect of Glynn's Anvil": (b, n) => [{ bucket: 'dr_sources_list', value: 0, dyn: (e) => Math.min(n[1], n[0] * e.resolveMax), cond: 'resolve' }],
      'Aspect of Frozen Memories': (b, n) => [{ bucket: b, value: n[0] * 3, cond: 'types:Cold&cc', part: 'Frozen' }],
      'Aspect of Biting Cold': (b, n) => [{ bucket: b, value: n[0], cond: 'types:Cold' }],
      'Aspect of Piercing Cold': (b, n) => [{ bucket: b, value: n[1], cond: 'cc' }],
      'Writhing Aspect': (b, n) => [{ bucket: b, value: n[0] * 10, cond: 'dot', part: '10 giây' }],
      'Aspect of Channeling': (b, n) => [{ bucket: b, value: n[0], cond: 'tags:Channeled' }],
      'Aspect of Crippling Darkness': (b, n) => [{ bucket: b, value: n[0] * n[1], cond: 'type:Shadow', part: 'trung bình' }],
      'Hellbent Commander Aspect': (b, n) => [{ bucket: b, value: n[0], cond: 'tags:Summon' }],
      'Aspect of Reanimation': (b, n) => [{ bucket: b, value: n[0], cond: 'tags:Summon' }],
      'Aspect of Frenzied Onslaught': () => [], // Attack Speed của Summon
      'Aspect of Accursed Touch': () => [], // damage của linh hồn Vampiric Curse
      'Wendigo Brand': (b, n) => [{ bucket: b, value: n[0], cond: 'other' }], // khi giết quái
      'Aspect of Creeping Death': (b, n) => n.map((value) => ({ bucket: b, value, cond: 'dot' })),
    },

    // Ghi đè / thêm hiệu ứng của 1 class cho riêng version này (cùng cú pháp bảng FX trong js/classes): { rogue: { 'Tên aspect': (n) => [[…]] } }
    CLASS_FX: {},

    // Hồi / giảm cost resource từ món dùng chung mọi class (riêng từng class: resourceFx trong js/classes), theo maxroll, lấy MAX.
    // (x = (mẫu) => số đầu tiên khớp) => [[giá trị, điều kiện, rổ]]; rổ: RG = +N mỗi giây · RI = +% Regeneration · GEN = +% Generation (nhân cả Regeneration) · GAIN = chỉ Generation · COST
    RESOURCE_FX: {
      "Tibault's Will": (x, B) => [[x(/gain ([\d.]+) Primary Resource Regeneration/), null, B.RG]],
      "Vulpine's Aspect": (x, B) => [[x(/Gain ([\d.]+) Primary Resource per second/), 'st:Barrier', B.RG]],
      'Aspect of Anger Management': (x, B) => [[-x(/lose ([\d.]+) Primary Resource Regeneration/), null, B.RG]],
      'Aspect of Vocalized Empowerment': (x, B) => [[(e) => x(/grant you ([\d.]+) Primary/) * e.bar.filter((id) => (e.data.skills[id].tags || []).includes('Shout')).length, 'bar:Shout', B.RG]],
      'Starlight Aspect': (x, B) => [[x(/grants you ([\d.]+)% Primary Resource Cost/) / 100, null, B.COST]],
      'Ring of Starless Skies': (x, B) => [[x(/up to ([\d.]+)%/) / 100, null, B.COST]],
    },

    // Có ghi %[x] damage nhưng KHÔNG nhân vào skill đang tính → hiện dòng mờ kèm lý do ở Damage Modifiers: [số thứ mấy trong mô tả, lý do]
    NOTES: {
      'Aspect of Redirected Force': [0, 'theo Block Chance, app chưa tính Block Chance'],
      'Aspect of Unstable Imbuements': [0, 'vụ nổ riêng khi tung Imbuement, chưa tính'],
      'Cowl of the Nameless': [2, 'vụ nổ riêng (Lucky Hit), chưa tính'],
      'Rogue_TwistingBlades:Side2': [0, 'chỉ tăng lúc dao quay về, chưa tính phần này'],
      'node:Constricting Tendrils': [1, 'gây độc riêng (Lucky Hit), không tăng damage của skill'],
      'glyph:Retribution+': [0, 'chỉ tăng Retribution, app không tính Retribution'],
      "Sunbird's Gorget": [0, 'chỉ tăng vùng lửa của Storm Feather, chưa tính'],
    },
  };
});
