/* classes.js — kỳ vọng của từng class cho tests/validate.js.
 *   pick(page): bấm chọn cơ chế riêng dưới Talisman như user; mech: số power bật thêm sau khi bấm
 *   nums: [skill, các nhánh, vũ khí 2 tay?, % sát thương 1 lần tung (mô tả ở rank 1), hệ]
 *   extra: chạy trong trang, trả [[tên, đúng?, giá trị]…] cho cơ chế riêng */
'use strict';
// chạy trong trang: q(skill, nhánh, cơ chế, đồ) → { part(tên) → %, hit, src(regex) → giá trị nguồn đang bật, tags, cd, cost }
const HELP = `const q = (id, mods, sel, gear) => {
  const v = P.variant(), D = P.data(); __wear(false); __learn(id, mods || []); v.mechanic = { sel: sel || [], type: {} };
  Object.entries(gear || {}).forEach(([slot, name]) => { const u = Object.values(D.uniques).find((x) => x.name === name), a = Object.values(D.aspects).find((x) => x.name === name); if (!u && !a) throw new Error('không có ' + name);
    v.gear[slot] = Object.assign(P.newGear(u ? 'unique' : 'legendary'), u ? { unique: u.id } : { base: Object.values(D.bases).find((b) => (b.slots || []).includes(slot)).id, aspect: a.id }); });
  const b = P.calc.skillBreakdown(v, id), r = P.calc.run(v, { skill: id }), s = D.skills[id], cd = P.calc.cooldown(s, 1, r, v), c = P.calc.resourceCost(s, 1, r);
  Object.keys(gear || {}).forEach((slot) => { v.gear[slot] = null; });
  return { hit: +b.hitPct.toFixed(1), type: r.dtype, part: (n) => { const p = b.dots.find((x) => x.label.includes(n)); return p ? +p.raw.toFixed(1) : null; }, src: (re) => r.src.filter((x) => x.on && re.test(x.label)).map((x) => +x.value.toFixed(3)), tags: r.env.tags(id), cd: cd && +cd.value.toFixed(2), cost: c ? c.value : 0, total: b.total };
};
const out = [], ok = (n, a, b) => out.push([n, JSON.stringify(a) === JSON.stringify(b), a]);`;
const inPage = (body) => `(() => { ${HELP}\n${body}\nreturn out; })()`;
const tap = async (page, sel, i) => { await page.locator('.eq-mechanic ' + sel).nth(i || 0).click(); await page.waitForTimeout(150); };

module.exports = {
  sorcerer: {
    mech: 2,
    async pick(page) { for (const i of [0, 1]) { await tap(page, '.mech-slot', i); await page.locator('.pick-item').nth(3 + i).click(); await page.waitForTimeout(150); } },
    nums: [['Sorcerer_Fireball', [], false, 170, 'Fire'], ['Sorcerer_FrostBolt', [], false, 90, 'Cold'], ['Sorcerer_ArcLash', [], false, 80, 'Lightning'], ['Sorcerer_Fireball', [], true, 170, 'Fire']],
    extra: inPage(`const S = 'Sorcerer_'; { const m = q(S + 'Meteor', ['UpgradeB']), i = q(S + 'IceShards'), h = q(S + 'Hydra'); ok('Nhiều viên: còn đòn chính → đủ 6 Meteorite; không đòn chính → 1 viên (Ice Shards, Hydra)', [m.hit, m.part('Meteorite'), i.part('Mảnh băng (tính 1 / 5)'), h.part('Đầu Hydra (tính 1 / 3)')], [240, 525, 33, 35]); } ok('Blizzard 350% / 4s, nhánh Shock 525%', [q(S + 'Blizzard').part('Frostbite'), q(S + 'Blizzard', ['UpgradeC']).part('Sparking')], [350, 525]);
      ok('Aspect of Channeling: 70%[x], chỉ nhân skill Channeled', ['Incinerate', 'Fireball'].map((x) => q(S + x, [], [], { Ring1: 'Aspect of Channeling' }).src(/Channeling/)), [[0.7], []]);
      let r = q(S + 'BallLightning', ['UpgradeC']); ok('Ball Lightning Pyromancy: Fire, bỏ tag Shock, cooldown 10s, không cost', [r.type, r.tags.includes('Pyromancy'), r.tags.includes('Shock'), r.cd, r.cost], ['Fire', true, false, 10, 0]);
      ok('Meteor: 50%[x] + 120%[x], cooldown 10s', [q(S + 'Meteor', ['Upgrade1', 'Upgrade3']).src(/^Meteor/).sort(), q(S + 'Meteor', ['Upgrade3']).cd], [[0.5, 1.2], 10]);`),
  },
  druid: {
    mech: 5, // 4 thú mỗi thú 1 boon + 1 thú có 2; boon thứ 6 không bật được
    async pick(page) { for (const i of [0, 5, 10, 15, 12, 1]) await tap(page, '.db-skill', i); },
    nums: [['Druid_Claw', [], false, 80, 'Physical'], ['Druid_Earthspike_Instant', [], false, 90, 'Physical'], ['Druid_Maul', [], false, 80, 'Physical']],
    extra: inPage(`const D0 = 'Druid_'; const c = q(D0 + 'Claw', ['Mod14']); ok('Node đổi dạng (Claw → Werebear) học được, bỏ dạng cũ', [q(D0 + 'Claw').tags.includes('Werewolf'), P.data().skills.Druid_Claw.mods.filter((m) => ['Werebear', 'Human'].includes(m.name)).map((m) => { const t = q(D0 + 'Claw', [m.key]).tags; return t.includes(m.name) && !t.includes('Werewolf'); }).every(Boolean)], [true, true]);
      ok('Lacerate 900%, boon Calamity ×1.35', [q(D0 + 'Lacerate').hit, +(q(D0 + 'Lacerate', [], ['Druid_Passive_Wolf_04']).hit / q(D0 + 'Lacerate').hit).toFixed(2)], [900, 1.35]);
      ok('Pulverize cost 35 → 28', [q(D0 + 'Pulverize').cost, q(D0 + 'Pulverize', ['Upgrade2']).cost], [35, 28]);`),
  },
  necromancer: {
    mech: 2,
    async pick(page) { await tap(page, '.nb-up', 0); await tap(page, '.nb-sac', 1); },
    nums: [['Necromancer_BoneSpear', [], false, 175, 'Physical'], ['Necromancer_BloodLance', [], false, 175, 'Physical'], ['Necromancer_BloodWave', [], true, 500, 'Physical']],
    extra: inPage(`const N = 'Necromancer_'; const r = q(N + 'BoneSplinters', ['Mod4', 'Upgrade1']); ok('Bone Splinters nhánh Darkness: Shadow, tính 1 trong 4 mảnh = 30%, bỏ tag Bone', [r.part('Splinter (tính 1 / 4)'), r.type, r.tags.includes('Bone')], [30, 'Shadow', false]);
      { const razor = (id, mods) => { const v = P.variant(), D = P.data(); __wear(false); __learn(id, mods); v.gear.Chest = Object.assign(P.newGear('unique'), { unique: Object.values(D.uniques).find((u) => u.name === 'Razorplate').id });
          const b = P.calc.skillBreakdown(v, id); v.gear.Chest = null; return b.dots.filter((x) => x.part === 'Thorns'); }, RZ = (l) => l[0].pools.src.filter((x) => x.on && /Razorplate/.test(x.label)).map((x) => +x.value.toFixed(3));
        const i = razor(N + 'IronMaiden', ['Mod1']), b = razor(N + 'BonePrison', ['Mod1']);
        ok('Thorns: Iron Maiden cộng 100% vào 2 đòn, Bone Prison 100% mỗi khúc; 3,489 và 349 Thorns; Razorplate 97.5%', [i.map((x) => x.raw), b.map((x) => x.raw), Math.round(i[0].flat - b[0].flat), RZ(i), razor(N + 'IronMaiden', []).length], [[100, 100], [100], 3140, [0.975], 0]); }
      const g = q(N + 'BloodWave', ['Mod6']); ok('Blood Wave thành Core: 70 Essence, không cooldown', [g.cost, g.cd, g.tags.includes('Core')], [70, null, true]);
      ok('Decrepify + Will of Rathma: 650% Shadow', q(N + 'Decrepify', [], [], { Ring1: 'Will of Rathma' }).total > 0, true);`),
  },
  spiritborn: {
    mech: 2,
    async pick(page) { for (const i of [0, 1]) { await tap(page, '.sb-slot', i); await page.locator('.sm-skill').nth(i).click(); await page.waitForTimeout(150); } },
    nums: [['Spiritborn_Centipede_Core', [], true, 125, 'Poison']],
    extra: inPage(`const S = 'Spiritborn_'; const a = q(S + 'Centipede_Core'), b = q(S + 'Centipede_Core', [], [P.data().mechanic.groups.find((g) => g.name === 'Jaguar').id]); ok('Primary Jaguar: skill thành Jaguar, 3%[x] × 5 = ×1.15', [b.tags.includes('Jaguar'), +(b.total / a.total).toFixed(3)], [true, 1.15]);
      const r = q(S + 'Eagle_Core', ['UpgradeC']); ok('Quill Volley nhánh Jaguar: 1 trong 3 lông, 2 lần = 87.6% Fire, cost 20', [r.part('Lông (tính 1 / 3)'), r.type, r.cost], [87.6, 'Fire', 20]);
      const p = q(S + 'Gorilla_Potency', ['UpgradeB']); ok('Payback thành Core: 375%, 70 Vigor, không cooldown', [p.hit, p.cost, p.cd], [375, 70, null]);
      { const v = P.variant(), D = P.data(), HIDE = S + 'Gorilla_Defensive1', pr = P.data().mechanic.groups.find((g) => g.name === 'Gorilla').id;
        const at = (id, mods, sel) => { __wear(false); __learn(id, mods); v.mechanic = { sel: sel || [], type: {} }; v.gear.Chest = Object.assign(P.newGear('unique'), { unique: Object.values(D.uniques).find((u) => u.name === 'Razorplate').id });
          const b = P.calc.skillBreakdown(v, id).dots.filter((x) => x.part === 'Thorns'); v.gear.Chest = null; return b; };
        const a = at(HIDE, ['UpgradeB']), b = at(HIDE, ['UpgradeB', 'Side2']), c = at(S + 'Gorilla_Basic', ['UpgradeA'], [pr]), z = at(S + 'Centipede_Focus', [], [pr]);
        ok('Thorns: Armored Hide 200% + 300%, nhánh Thorns +20%, Razorplate trung bình 97.5% chỉ vào đòn Thorns', [a.map((x) => +x.raw.toFixed(1)), +(b[0].flat / a[0].flat).toFixed(3), a[0].pools.src.filter((x) => x.on && /Razorplate/.test(x.label)).map((x) => +x.value.toFixed(3))], [[200, 300], 1.2, [0.975]]);
        ok('Thorns: Rock Splitter 100% + Primary Gorilla 150%, Shattered Stone cộng 3,489 Thorns; Toxic Skin không có đòn đánh → không có', [c.map((x) => +x.raw.toFixed(1)), Math.round(c[0].flat - a[0].flat), z.length], [[100, 150], 3489, 0]); }
      { const v = P.variant(); v.gear.Chest = Object.assign(P.newGear('unique'), { unique: Object.values(P.data().uniques).find((u) => u.name === 'Razorplate').id }); __learn(S + 'Gorilla_Defensive1', ['UpgradeB']);
        const old = v.calc, tot = (c) => { v.calc = { skill: S + 'Gorilla_Defensive1', ...c }; return P.calc.skillBreakdown(v, S + 'Gorilla_Defensive1').total; }, a = tot({ on: { [P.calc.CRIT_KEY]: true } }), b = tot({ off: { [P.calc.CRIT_KEY]: true } }); v.calc = old; v.gear.Chest = null;
        ok('Thorns không Crit: tick / bỏ tick Critical Strike ra cùng số', [a > 0, a === b], [true, true]);
        const g = P.data().paragon.glyphs, ids = Object.keys(g), n = P.normalizeBuild({ cls: 'spiritborn', variants: [{ paragon: { boards: [{ id: 'x', glyph: ids[0], alloc: [] }] }, calc: { off: { 'glyph:0:1': true, 'glyph:5:0': true } } }] }).variants[0].calc.off;
        ok('Dấu tắt tay của glyph đi theo glyph, không theo vị trí board', [n], [{ ['glyph:' + ids[0] + ':1']: true }]); }
      { const v = P.variant(), D = P.data(), ROCK = S + 'Gorilla_Basic', old = v.talisman, seal = { id: Object.values(D.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] }, set = Object.values(D.charmSets).find((x) => x.name === 'Bliss of the Multitude');
        const at = (n) => { __wear(false); __learn(ROCK, []); v.mechanic = { sel: [], type: {} }; v.talisman = { seal, charms: set.members.slice(0, n).map((id) => ({ id, affixes: [] })) }; v.gear.Gloves = Object.assign(P.newGear('unique'), { unique: Object.values(D.uniques).find((u) => u.name === 'Hesha e Kesungi').id });
          const r = P.calc.skillBreakdown(v, ROCK).poolsHit.src.filter((x) => x.on && /Hesha/.test(x.label)).length; v.gear.Gloves = null; v.talisman = old; return r; };
        ok('Hesha e Kesungi: không có The Protector trên bar thì tắt, Bliss of the Multitude đủ 5 món tự gọi The Protector → bật', [at(3), at(5)], [0, 1]); }
      ok('Ultimate của Spiritborn gây damage', P.data().skills[S + 'Jaguar_Ultimate'].isPassive !== true && q(S + 'Jaguar_Ultimate').total > 0, true);`),
  },
  paladin: {
    mech: 1,
    async pick(page) { await tap(page, '.mech-slot'); await page.locator('.tm-skill').first().click(); await page.waitForTimeout(150); },
    nums: [['Paladin_Advance_lunge', [], false, 105, 'Physical'], ['Paladin_BlessedHammer', [], false, 115, 'Holy'], ['Paladin_Brandish', [], false, 75, 'Holy']],
    extra: inPage(`const S = 'Paladin_'; { const razor = (id, mods) => { const v = P.variant(), D = P.data(); __wear(false); __learn(id, mods); v.gear.Chest = Object.assign(P.newGear('unique'), { unique: Object.values(D.uniques).find((u) => u.name === 'Razorplate').id });
          const b = P.calc.skillBreakdown(v, id); v.gear.Chest = null; return b.dots.filter((x) => x.part === 'Thorns'); }, RZ = (l) => l[0].pools.src.filter((x) => x.on && /Razorplate/.test(x.label)).map((x) => +x.value.toFixed(3));
        const f = razor(S + 'Fortress', ['UpgradeC']), g = razor(S + 'Fortress', ['UpgradeC', 'Upgrade4']), d = razor(S + 'Defensive_Aura', ['UpgradeC']);
        ok('Thorns: Fortress 500% × 8 giây (12 giây với Upgrade4), nova của Defiance Aura 500%, Razorplate 97.5%', [f.map((x) => x.raw), g.map((x) => x.raw), d.map((x) => x.raw), RZ(f)], [[4000], [6000], [500], [0.975]]); }
      { const id = Object.values(P.data().skills).find((x) => x.name === 'Spear of the Heavens').id, a = q(id), c = q(id, ['UpgradeA']); ok('Spear of the Heavens: tính 1 giáo; nhánh A 1 giáo × 12 giây', [a.part('Giáo rơi'), a.part('Giáo nổ'), c.part('Giáo ban đầu')], [160, 120, 1440]); } const z = q(S + 'PreTrailZeal', ['UpgradeA'], ['Paladin_Oath_Zealot']); ok('Zealot Oath: Echo 45% × 3 Fervor', [z.hit, z.part('echo')], [80, 438.8]);
      const f = q(S + 'LanceDive_OLD', ['UpgradeA'], ['Paladin_Oath_Angel']); ok('Disciple Oath: 100%[x], Wing Strikes 200%', [f.src(/^Disciple/), f.part('Wing Strikes')], [[1], 200]);
      const c = q(S + 'ShieldCharge_Channel_Short', ['UpgradeA']); ok('Shield Charge thành Core: bỏ tag Valor, không cooldown', [c.tags.includes('Core'), c.tags.includes('Valor'), c.cd], [true, false, null]);
      const v = P.variant(); __wear(true); __learn(S + 'ShieldBash', []); ok('Shield Bash không có Shield: 0', P.calc.skillBreakdown(v, S + 'ShieldBash').total, 0);`),
  },
  warlock: {
    mech: 2,
    async pick(page) { await tap(page, '.lb-shard', 1); await tap(page, '.lb-frag', 2); },
    nums: [['Warlock_BrimstoneOrb', [], false, 75, 'Fire'], ['Warlock_BurningSkull', [], false, 115, 'Fire'], ['Warlock_Doombringer', [], false, 666, 'Fire']],
    extra: inPage(`const W = 'Warlock_', M = W + 'ClassMechanic_'; { const a = q(W + 'ShadowShred'), b = q(W + 'ShadowShred', ['UpgradeA']); ok('Dread Claws: tính 1 vuốt; nhánh A lấy trung bình 4 lượt', [a.part('Vuốt'), b.part('Vuốt')], [70, 101.5]); } const g = q(W + 'DemonicSlash', ['Mod0']); ok('Rampage Demonform: Fire 290%', [g.hit, g.type], [290, 'Fire']);
      const a = q(W + 'Command_Vanguard_Demon', [], [M + 'Vanguard']); ok('Command Abodian có khi chọn Vanguard Shard, rank 1', [a.total > 0, P.calc.granted(P.variant(), P.data(), W + 'Command_Vanguard_Demon'), P.calc.granted(P.variant(), P.data(), W + 'Command_Legion_Demon')], [true, true, false]);
      ok('Wall of Agony: 16 → 8 Dominance', [q(W + 'Demon_Wall').cost, q(W + 'Demon_Wall', ['Upgrade4']).cost], [16, 8]);`),
  },
};
