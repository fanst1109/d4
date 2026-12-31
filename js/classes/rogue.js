/* classes/rogue.js — mọi thứ RIÊNG của Rogue (số liệu + cơ chế). Phần chung ở js/calc.js, công thức: FORMULA.md + FORMULA-rogue.md.
 * Thêm class mới: xem js/classes/README.md.
 */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};

  // Imbuement (FORMULA-rogue R2): không tự gây damage, áp lên skill Imbueable
  const ELEM = { Rogue_ShadowImbue: 'Shadow', Rogue_PoisonImbue: 'Poison', Rogue_ColdImbue: 'Cold' };

  P.CLASS.rogue = {
    name: 'Rogue',
    ready: true, // đã có data/<version>/rogue.js
    mainStat: 'dex',
    mainStatRate: 0.0011, // FORMULA §3
    baseStats: { str: 80, dex: 110, int: 90, wil: 80 },
    resource: { name: 'Energy', base: 100, regen: 8 },
    // tag skill riêng của class (tag chung: xem TAGS trong calc.js)
    tags: ['Agility', 'Subterfuge', 'Imbuement', 'Imbued', 'Cutthroat', 'Marksman', 'Trap', 'Grenade', 'Shade', 'Arrow Storm', 'Shadow Clone'],
    // paperdoll như maxroll: 2 vũ khí cận chiến + 1 tầm xa (null = khoảng trống)
    slots: {
      left: ['Helm', 'Chest', 'Gloves', 'Pants', 'Boots', 'Ranged'],
      right: ['Amulet', 'Ring1', 'Ring2', null, 'Weapon1', 'Weapon2'],
    },

    // Vũ khí dùng để tung chiêu (FORMULA-rogue R1): Marksman → tầm xa; còn lại → 2 vũ khí 1 tay
    pickWeapons(sk, ws) {
      const ranged = ws.filter((w) => w.slot === 'Ranged'), melee = ws.filter((w) => w.slot !== 'Ranged');
      const use = sk && sk.tags.includes('Marksman') ? ranged : melee;
      return use.length ? use : ranged.length ? ranged : melee;
    },

    // FORMULA-rogue R3. Shadow Clone thường trực (Legacy of the Sightless 5 món: "Gain a permanent Shadow Clone"): là bản chuẩn, bắt chước skill của nhân vật,
    // KHÔNG phải nhánh Sentry. Đòn = N% đòn của nhân vật (N theo rank Shadow Clone); Overtime của Imbuement = đúng bằng của nhân vật
    // khi có Aspect of Imitated Imbuement, không có aspect thì không có phần đó.
    clone: {
      id: 'Rogue_ShadowClone',
      from(data, setSt) {
        for (const [sid, cs] of Object.entries(data.charmSets || {})) {
          const b = cs.bonuses.find((x) => /permanent Shadow Clone/i.test(P.plain(x.text)));
          if (b && setSt && (setSt.count[sid] || 0) >= setSt.need(b)) return `${cs.name} (${setSt.need(b)})`;
        }
        return null;
      },
      pct: /deals ([\d.]+)% of your damage/i,
      mimicsImbue: (src) => src.some((x) => /Shadow Clones and Shades also mimic the Imbuements/i.test(x.text || '')),
    },

    imbue: {
      ids: Object.keys(ELEM),
      // Imbuement dùng được: các cái trên skill bar. Spellbound Steel (FORMULA-rogue R2, "While Inner Sight is active" luôn tính đủ):
      //   2 món → có thêm Shadow (mặc định) · 5 món → áp MỌI Imbuement, mọi Upgrade miễn phí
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
        const from = (mimic ? 'Aspect of Imitated Imbuement: bắt chước Imbuement của skill · ' : '') + (opt.all ? 'Spellbound Steel 5 món: áp mọi Imbuement, mọi Upgrade miễn phí' : opt.bar.includes(active) ? 'trên bar' : 'Spellbound Steel 2 món: Shadow Imbued mặc định');
        return { imbueable, active, used, list: applied ? used : [], freeUp: opt.all, applied, from, elem: applied ? ELEM[active] : null };
      },
    },
  };
})(window.P);
