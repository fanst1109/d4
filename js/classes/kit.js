/* classes/kit.js — phần lặp lại của các class khai báo bằng bảng (Sorcerer, Druid, Necromancer, Spiritborn, Paladin, Warlock).
 * P.kit.define({ …số liệu…, FX, PARTS, TYPES, LINES, KIND, GRANT, FREE, COND, COND_LABEL }) trả về object cho P.CLASS.<class>.
 * Ý nghĩa từng bảng: js/classes/README.md.
 */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  const kit = P.kit = {};

  // số đầu tiên khớp mẫu (0 nếu không có)
  const N = kit.N = (txt, re) => { const m = String(txt || '').match(re); return m ? parseFloat(m[1]) : 0; };
  kit.DMG = /([\d.]+)% damage/;
  // 1 đòn trực tiếp / 1 phần theo thời gian (Damage Over Time), pct = tổng % trong cả thời gian
  kit.direct = (label, pct, o) => ({ label, pct, burst: true, ...o });
  // Skill không có đòn chính, chỉ bắn ra n viên / mảnh / tia giống nhau: tính 1 viên, người chơi tự nhân (user chốt, FORMULA §7.1c)
  kit.one = (label, n, pct, o) => kit.direct(label + (n > 1 ? ` (tính 1 / ${n})` : ''), pct, { main: true, ...o });
  kit.dot = (label, pct, sec, type, o) => ({ label, pct, sec, ...(type ? { type } : null), ...o });
  kit.pcts = (html) => [...P.plain(P.calc.rawVals(String(html || '').replace(/<br\s*\/?>/gi, ' '))).replace(/,(?=\d)/g, '').matchAll(/([\d.]+)%/g)].map((m) => parseFloat(m[1]) / 100);
  // tên rổ viết tắt cho bảng FX
  Object.assign(kit, { AS: 'as_bucket_1_list', CS: 'as_bucket_2_list', CRIT: 'crit_ind_list', CC: 'crit_chance', DR: 'dr_sources_list', ADD: 'dmg_add_list', LIFE: 'life_pct', COST: 'resource_cost_red', OP: 'overpower_add' });

  // Thorns của build (mọi class): Σ "+N Thorns" × (1 + Σ "+N% Thorns") × Π (1 + [x]). own = phần riêng của class { flat, pct, mult: [[nguồn, giá trị]], lapa: số stack }
  const num = kit.num = (t, re) => N(P.plain(t || '').replace(/,(?=\d{3})/g, ''), re);
  kit.thorns = (e, own = {}) => { // → { total, from: [[nguồn, giá trị]] }
    const flat = new Map(), pct = new Map(), add = (m, n, x) => { if (x) m.set(n, (m.get(n) || 0) + x); }, asp = (n, re) => (e.aspect(n) ? num(e.aspect(n).desc, re) : 0);
    e.raw.forEach((x) => { add(flat, x.label, num(x.text, /^\s*\+?([\d.]+) Thorns\s*$/)); add(pct, x.label, num(x.text, /^\s*\+?([\d.]+)% Thorns\s*$/) / 100); });
    add(flat, 'Aspect of Spiked Armor', asp('Aspect of Spiked Armor', /([\d.]+) Thorns/));
    if (own.lapa) add(flat, "Aspect of Lapa's Scripture (đủ stack)", asp("Aspect of Lapa's Scripture", /grants you ([\d.]+) Thorns/) * asp("Aspect of Lapa's Scripture", /up to (\d+) times/));
    if (e.sk && (e.tags(e.sk.id) || []).includes('Channeled')) add(flat, 'Sticker-thought Aspect', asp('Sticker-thought Aspect', /Gain ([\d.]+) Thorns/));
    (own.flat || []).forEach(([n, x]) => add(flat, n, x));
    (own.pct || []).forEach(([n, x]) => add(pct, n, x));
    const sum = [...flat.values()].reduce((a, x) => a + x, 0), from = [...flat];
    let total = sum;
    pct.forEach((x, n) => { from.push([`${n} (+${Math.round(x * 100)}%)`, sum * x]); total += sum * x; });
    (own.mult || []).forEach(([n, x]) => { if (x) { from.push([`${n} (${Math.round(x * 100)}%[x])`, total * x]); total *= 1 + x; } });
    return { total, from };
  };
  // Block của build (mọi class): chance = Σ "% Block Chance" (tối đa 100%), dr = Σ "% Blocked Damage Reduction". own = phần riêng của class { chance, dr: [[nguồn, giá trị]], resolve: số stack }
  kit.block = (e, own = {}) => { // → { chance, sum, from, dr, drFrom: [[nguồn, giá trị]] }
    const from = new Map(), drFrom = new Map(), add = (m, n, x) => { if (x) m.set(n, (m.get(n) || 0) + x); }, asp = (n, re) => (e.aspect(n) ? num(e.aspect(n).desc, re) / 100 : 0);
    e.raw.forEach((x) => { add(from, x.label, num(x.text, /^\s*\+?([\d.]+)% Block Chance\s*$/) / 100); add(drFrom, x.label, num(x.text, /^\s*\+?([\d.]+)% Blocked Damage Reduction\s*$/) / 100); });
    add(from, 'Aspect of Spiked Armor', asp('Aspect of Spiked Armor', /([\d.]+)% increased Block Chance/));
    add(from, "Bulwark's Aspect", asp("Bulwark's Aspect", /([\d.]+)% Block Chance/));
    add(from, 'Aspect of Reactive Armor', asp('Aspect of Reactive Armor', /([\d.]+)% Block Chance/));
    if (own.resolve) add(from, `Aspect of Interdiction (× ${own.resolve} Resolve)`, asp('Aspect of Interdiction', /([\d.]+)% Block Chance/) * own.resolve);
    add(drFrom, "Bulwark's Aspect", asp("Bulwark's Aspect", /([\d.]+)% Block Damage Reduction/));
    add(drFrom, 'Aspect of Layered Wards', asp('Aspect of Layered Wards', /Reduction is increased by ([\d.]+)%/));
    (own.chance || []).forEach(([n, x]) => add(from, n, x));
    (own.dr || []).forEach(([n, x]) => add(drFrom, n, x));
    const sum = (m) => [...m.values()].reduce((a, x) => a + x, 0);
    return { chance: Math.min(1, sum(from)), sum: sum(from), from: [...from], dr: sum(drFrom), drFrom: [...drFrom] };
  };
  // các đòn tính theo % Thorns (list = các kit.direct): không Crit, trừ khi canCrit (Shield of Retribution); gắn số Thorns vào; build không có Thorns → bỏ
  kit.thornsHits = (list, th, canCrit) => { const l = list.filter((x) => x && x.pct > 0), t = l.length ? th() : null; return t && t.total ? l.map((x) => ({ ...x, part: 'Thorns', ...(canCrit ? null : { noCrit: true }), flat: t.total, flatFrom: t.from })) : []; };

  // 1 dòng bảng FX → nguồn: [[giá trị | (env) => giá trị, điều kiện, rổ, tên phần, cộng vào bonus bậc thấp], …]
  kit.rows = (f, html, bucket) => f(kit.pcts(html)).map(([v, cond, bk, part, addl]) => ({ bucket: bk || bucket, value: typeof v === 'function' ? 0 : Math.round(v * 1e6) / 1e6, cond: cond || null, ...(typeof v === 'function' ? { dyn: v } : null), ...(part ? { part } : null), ...(addl ? { addl: true, subject: '' } : null) }));

  kit.define = function define(o) {
    const { FX = {}, PARTS = {}, TYPES = {}, LINES = [], KIND = {}, GRANT = [], FREE = [], COND = {}, COND_LABEL = {}, GLYPH = [], ...def } = o;
    const isType = (w, list) => list.includes(w.type.replace('2H', '')) || list.includes(w.type);
    const twoHand = (e) => e.worn.some((w) => /2H$|^(Staff|Polearm|Glaive|Quarterstaff)$/.test(w.type));
    const names = (e) => e.bar.map((x) => e.data.skills[x].name);
    const out = {
      ready: true,
      slots: { left: ['Helm', 'Chest', 'Gloves', 'Pants', 'Boots', 'Weapon1'], right: ['Amulet', 'Ring1', 'Ring2', null, null, 'Offhand'] },
      slotLabel: { Weapon1: 'Mainhand', Offhand: 'Offhand' },
      weaponSlots: ['Weapon1', 'Offhand'],
      weaponRows: [['Base Weapon Damage', ['Weapon1', 'Offhand']]],
      pickWeapons: (sk, ws) => ws, // skill dùng mọi vũ khí đang mang (Focus / Totem cũng có Weapon Damage)

      // hệ damage của skill: TYPES[id] = 'Fire' hoặc { base: 'Fire', <nhánh>: 'Cold' }
      dtype(id, mods) {
        const t = TYPES[id];
        if (!t) return 'Physical';
        if (typeof t === 'string') return t;
        const k = Object.keys(t).find((x) => x !== 'base' && mods && mods.has(x));
        return (k && t[k]) || t.base || 'Physical';
      },
      partType: (x, e, main) => x.type || main,
      // PARTS[id] = (d, t, e) => ({ hit, more }): d = mô tả skill theo rank, t(nhánh) = mô tả nhánh đã học ('' nếu chưa)
      parts(e) {
        const f = PARTS[e.id];
        if (!f) return null;
        const r = f(e.text(e.id), (k) => e.mod(e.id, k), e);
        return { hit: r.hit || 0, more: (r.more || []).flat().filter((x) => x && x.pct > 0).map((x) => (x.count > 1 ? { ...x, pct: x.pct * x.count, each: x.pct } : x)) };
      },
      freeMods: (e) => FREE.filter(([u, , , ok]) => (ok ? ok(e) : e.wears(u))),
      // skill tạo ra thứ gì (KIND: tên → mẫu trong mô tả; GRANT: [aspect, skill / tag, thứ])
      makes(e, s, kind) {
        const re = KIND[kind];
        if ((s.tags || []).includes(kind) || (re && re.test(e.text(s.id)))) return true;
        if (re && e.modKeys(s.id).some((k) => re.test(e.mod(s.id, k)))) return true;
        return GRANT.some(([a, who, k]) => k === kind && (who === s.name || (s.tags || []).includes(who)) && e.wears(a));
      },
      // cost sau nhánh đã học
      // COSTS[id][nhánh] = cost mà mô tả nhánh không ghi (đối chiếu công thức cost của maxroll)
      cost(base, txts0, id, keys, e) {
        const c = this.branchCost(base, txts0, id, keys);
        return def.itemCost && e ? def.itemCost(e, id, c) : c;
      },
      branchCost(base, txts0, id, keys) {
        const txts = txts0.filter((t) => !/for each stack|for every|your next|cost is reduced by [\d.]+% while/i.test(t)); // giảm theo tình huống: không tính
        const R = '(?:Mana|Spirit|Essence|Vigor|Faith|Wrath|Dominance)';
        const num = (t, re) => { const m = t.match(new RegExp(re.replace(/RES/g, R), 'i')); return m && +m[1]; };
        const own = (def.COSTS || {})[id] || {};
        let c = base, x;
        // đổi hẳn cost → cộng trừ → nhân %
        (keys || []).forEach((k) => { if (own[k] != null) c = own[k]; });
        for (const t of txts) {
          if ((x = num(t, '\\bcosts? (?:is )?(?:costs )?([\\d.]+) RES')) != null && !/additional/i.test(t.match(/costs.{0,30}/i)[0])) c = x;
          if ((x = num(t, 'RES Cost (?:is |now )?(?:reduced|increased) to ([\\d.]+)')) != null) c = x;
          if (new RegExp(`(?:no longer (?:costs?|has an?)|costs?(?: \\S+)? no|with no|costs [\\d.]+%(?:\\[x\\])? Maximum Life instead of) ${R}`, 'i').test(t)) return 0;
        }
        for (const t of txts) {
          if ((x = num(t, 'costs ([\\d.]+) additional RES')) != null) c += x;
          if ((x = num(t, 'costs ([\\d.]+) less RES')) != null) c -= x;
          if ((x = num(t, 'RES Cost (?:is )?increased by ([\\d.]+)(?![\\d.]*%)')) != null) c += x;
          if ((x = num(t, 'RES Cost is reduced by ([\\d.]+)(?![\\d.]*%)')) != null) c -= x;
          if ((x = num(t, '^Reduces? the RES cost (?:of|for) [^.]*? by ([\\d.]+)(?![\\d.]*%)')) != null) c -= x;
        }
        for (const t of txts) {
          if ((x = num(t, '\\bcost is reduced by ([\\d.]+)%')) != null) c *= 1 - x / 100;
          if ((x = num(t, 'costs ([\\d.]+)% more RES')) != null) c *= 1 + x / 100;
        }
        return Math.max(0, c);
      },

      cond(c, e) {
        const [k, arg] = [c.split(':')[0], c.slice(c.indexOf(':') + 1).split(',')];
        if (COND[k]) return COND[k](e, arg);
        switch (k) {
          case 'op': return +e.ctx.overpower > 0;
          case 'hi': return !!(e.ctx.healthy || e.ctx.injured);
          case 'nochannel': return !!e.sk && !e.sk.tags.includes('Channeled');
          case 'channel': return !!e.sk && e.sk.tags.includes('Channeled');
          case 'onehand': return e.worn.length > 0 && !twoHand(e);
          case 'twohand': return twoHand(e);
          case 'shield': return ((e.v.gear || {}).Offhand ? P.calc.itemType('Offhand', e.v.gear.Offhand, e.data) : '') === 'Shield';
          case 'wt': return e.worn.some((w) => isType(w, arg));
          case 'main': return !e.ctx.part && !e.ctx.extra;
          case 'extra': return !!e.ctx.extra;
          case 'part': return arg.includes(e.ctx.part);
          case 'notpart': return !arg.includes(e.ctx.part);
          case 'skills': return !!e.sk && arg.includes(e.sk.s.name);
          case 'notskill': return !!e.sk && !arg.includes(e.sk.s.name);
          case 'onbar': return names(e).some((n) => arg.includes(n));
          case 'makes': return !!e.sk && arg.some((x) => e.makes(e.sk.s, x));
          case 'has': return e.bar.some((id) => arg.some((x) => e.makes(e.data.skills[id], x)));
          case 'mech': return arg.some((x) => e.mech(x));
          case 'learned': return !!e.mod(arg[0], arg[1]); // learned:<skill id>,<nhánh>
          default: return undefined;
        }
      },
      condLabel(c) {
        const [k, a] = c.split(/:(.*)/), arg = (a || '').replace(/,/g, ' / ');
        if (COND_LABEL[k]) return typeof COND_LABEL[k] === 'function' ? COND_LABEL[k](arg) : COND_LABEL[k];
        return { op: 'có Overpower', hi: 'Healthy / Injured', nochannel: 'không Channeled', channel: 'skill Channeled', onehand: 'vũ khí 1 tay', twohand: 'vũ khí 2 tay', shield: 'có Shield', wt: 'dùng ' + arg,
          main: 'đòn chính', extra: 'đòn phụ', part: 'chỉ ' + arg, notpart: 'trừ ' + arg, skills: arg, notskill: 'trừ ' + arg, onbar: 'bar có ' + arg, makes: 'skill tạo ' + arg, has: 'có ' + arg, mech: 'cơ chế class', learned: 'đã học nhánh' }[k];
      },

      // FX[tên] = (n) => [[giá trị | (env) => giá trị, điều kiện, rổ (trống = rổ [x] của nguồn), tên phần, cộng vào bonus bậc thấp], …]; n = mọi "N%" trong mô tả / 100
      fxNames: Object.keys(FX),
      fx(name, html, bucket) {
        const f = FX[name];
        if (!f) return null;
        return kit.rows(f, html, bucket);
      },
      // "For every 5 <Stat> …": GLYPH = [[mẫu, điều kiện ('' = luôn tính)]]
      glyphCond(t) { const g = GLYPH.find(([re]) => re.test(t)); return g ? g[1] : null; },
      // dòng item riêng: LINES = [[mẫu (đuôi dòng, bắt $1), điều kiện, rổ riêng?]]
      line(t, pct) {
        const mult = /^x|\[x\]| Multiplier$/.test(t), q = t.replace(/ Multiplier$/, '');
        for (const [re, cond, bucket] of LINES) {
          const m = /^[+x]?[\d.]+%/.test(q) && q.match(re);
          if (m) return bucket === null ? [] : [{ bucket: bucket || (mult ? 'misc_mult_list' : 'dmg_add_list'), value: pct, cond: cond ? cond.replace('$1', m[1]) : null }];
        }
        return null;
      },
    };
    return Object.assign(out, def);
  };
})(window.P);
