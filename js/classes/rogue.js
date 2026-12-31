/* classes/rogue.js — mọi thứ RIÊNG của Rogue (số liệu + cơ chế). Phần chung ở js/calc.js, công thức: FORMULA.md.
 * Thêm class mới: xem js/classes/README.md.
 */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};

  // Imbuement (FORMULA §6.4d): không tự gây damage, áp lên skill Imbueable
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

    // Vũ khí dùng để tung chiêu (FORMULA §4 bước 1): Marksman → tầm xa; còn lại → 2 vũ khí 1 tay
    pickWeapons(sk, ws) {
      const ranged = ws.filter((w) => w.slot === 'Ranged'), melee = ws.filter((w) => w.slot !== 'Ranged');
      const use = sk && sk.tags.includes('Marksman') ? ranged : melee;
      return use.length ? use : ranged.length ? ranged : melee;
    },

    imbue: {
      ids: Object.keys(ELEM),
      // Chỉ tính 1 Imbuement trên skill bar (user chốt). Có nhiều cái: collect() chọn cái mạnh nhất vào ctx.imbue
      onBar: (v, data) => (v.skills.bar || []).filter((x, i, a) => x && ELEM[x] && data.skills[x] && a.indexOf(x) === i),
      active(v, data, ctx) { const l = this.onBar(v, data); return ctx && l.includes(ctx.imbue) ? ctx.imbue : l[0] || null; },
      // Skill phải Imbueable, hoặc Basic khi có "Basic Skills are now Imbueable" (Etna's Lost Dagger).
      // Spellbound Steel 5 món: mọi Upgrade của Imbuement đang dùng được miễn phí.
      info(v, data, sk, setSt, src, ctx) {
        const id = this.active(v, data, ctx);
        const freeUp = !!setSt && Object.entries(data.charmSets || {}).some(([sid, cs]) => cs.bonuses.some((b) => b.n === 5 &&
          /Imbuements gain all Upgrades for free/i.test(P.plain(b.text)) && (setSt.count[sid] || 0) >= setSt.need(b)));
        const basicOk = src.some((x) => /Basic Skills are now Imbueable/i.test(x.text || ''));
        const imbueable = !!sk && (sk.tags.includes('Imbueable') || (basicOk && sk.s.category === 'Basic'));
        const applied = imbueable && !!id;
        return { imbueable, active: id, list: applied ? [id] : [], freeUp, applied, elem: applied ? ELEM[id] : null };
      },
    },
  };
})(window.P);
