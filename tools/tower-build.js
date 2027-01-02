/* tools/tower-build.js — lấy build của 1 run trên bảng xếp hạng Tower (helltides.com) thành file JSON để Import vào trang.
 *   node tools/tower-build.js list <class> [skill]              danh sách run, xếp theo tier rồi thời gian
 *   node tools/tower-build.js get <class> <run id> <build mẫu.json> <file ra.json>
 * Nguồn: /api/tower/getAll?season=N (danh sách) và /api/tower/getRun?id=… (chi tiết). API không công bố chính thức: chỉ gọi khi cần, không gọi lặp.
 * Nguồn KHÔNG có: rank skill, lính đánh thuê, Technique / cơ chế riêng class → rank chia theo thứ tự bên dưới, phần còn lại lấy từ build mẫu.
 * Mới kiểm với Barbarian. Id nào app chưa có thì in ra, không tự bỏ qua. */
'use strict';
const fs = require('fs'), path = require('path');
const API = 'https://helltides.com/api/tower/', SEASON = 16, VERSION = '3.3.0.74415';
const [cmd, cls, a1, a2, a3] = process.argv.slice(2);
const getJson = async (u) => { const r = await fetch(u); if (!r.ok) throw Error(r.status + ' ' + u); return r.json(); };

// affix của game → affix cùng nghĩa trong data (data gộp mọi loại vũ khí 2 tay)
const SAME = { S04_CritChanceJewelry: 'S04_CritChance', X2_AddQuality: 'X2_Transfiguration_AddQuality', X2_Slow_Weapon_Damage_2HPolearm: 'X2_Slow_Weapon_Damage_2HAxe', X2_Slow_Weapon_Damage_2HMace: 'X2_Slow_Weapon_Damage_2HAxe', X2_Slow_Weapon_Damage_2HSword: 'X2_Slow_Weapon_Damage_2HAxe' };
const SKIP = new Set(['Indestructible']); // không ảnh hưởng chỉ số
const SLOT = { Helm: 'Helm', 'Chest Armor': 'Chest', Gloves: 'Gloves', Boots: 'Boots', Pants: 'Pants', 'Ring I': 'Ring1', 'Ring II': 'Ring2', Amulet: 'Amulet' };
const BARB_WEAPON = { 465: 'Bludgeoning', 466: 'Slashing', 467: 'Weapon1', 468: 'Weapon2' };

function convert(run, base) {
  const P = require('./app-env')(cls, VERSION), d = P.data(), has = (id) => known.includes('"' + id + '"'), known = JSON.stringify(d), miss = [];
  const need = (id, where) => { if (!has(id)) miss.push(where + ': ' + id); return id; };
  const uniq = Object.values(d.uniques).filter((u) => !/Crucible\)$/.test(u.name));
  const fix = (id) => SAME[id] || id;

  // dòng "+1 Set count" của nhẫn / amulet chỉ ghi số sno → tra trong datamine
  const dir = path.join(__dirname, '../.cache/d4data/json/base/meta/Affix');
  const setCount = {};
  fs.readdirSync(dir).filter((f) => /^HellfireTorch_\w+_IQM\.aff\.json$/.test(f)).forEach((f) => { setCount['sno' + JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).__snoID__] = f.replace('.aff.json', ''); });

  const gear = {};
  Object.values(run.equipment).forEach((e) => {
    const slot = SLOT[e.slot_label] || (cls === 'barbarian' && BARB_WEAPON[e.slot]);
    if (!slot) { miss.push('ô ' + e.slot_label); return; }
    const line = (s, keep) => Object.assign({ id: need(fix(s.codename), slot) }, keep && s.is_greater ? { greater: true } : {}, s.is_masterwork_crit ? { upgrade: true } : {});
    const L = e.statlines.filter((s) => !SKIP.has(s.codename)), pw = e.aspect_power || {}, it = { kind: 'legendary', base: null, aspect: null, aspect2: null, unique: null };
    if (/Unique/.test(e.rarity)) {
      const u = uniq.find((x) => x.name === e.name && x.slots.includes(slot));
      if (!u) miss.push(slot + ': unique ' + e.name);
      it.kind = 'unique'; it.unique = u ? u.id : null;
    } else {
      const b = Object.values(d.bases).find((x) => /Legendary/.test(x.id) && (slot.startsWith('Ring') ? /^Ring/.test(x.id) : x.slots ? x.slots.includes(slot) && (!BARB_WEAPON[e.slot] || x.itemType === e.base_type.replace(/^Two-Handed (.+)$/, '$12H')) : false));
      if (!b) miss.push(slot + ': loại đồ ' + e.base_type);
      it.base = b ? b.id : null;
      const asp = (setCount[pw.codename] || /^sno\d+$/.test(pw.codename) ? [] : [pw.codename]).concat((pw.additional || []).map((x) => x.codename)).map((x) => need(x, slot));
      it.aspect = asp[0] || null; it.aspect2 = asp[1] || null;
    }
    it.affixes = L.filter((s) => !s.is_temper && !s.is_transfigured && s.category !== 7).map((s) => line(s, true));
    it.tempers = L.filter((s) => s.is_temper).map((s) => line(s));
    it.transfig = L.filter((s) => s.is_transfigured).map((s) => line(s));
    it.gems = (e.sockets || []).map((s) => need(s.codename, slot));
    it.quality = 25;
    if (it.kind === 'unique') it.custom = true;
    const hor = L.find((s) => s.category === 7);
    if (hor) it.horadric = need(hor.codename, slot);
    else if (setCount[pw.codename]) it.horadric = setCount[pw.codename];
    gear[slot] = it;
  });

  const aff = (s) => Object.assign({ id: need(s.codename, 'Talisman') }, s.is_greater ? { greater: true } : {});
  const talisman = {
    seal: { id: need(run.talismans.seal.codename, 'Talisman'), affixes: run.talismans.seal.statlines.filter((s) => s.seal_tier !== 'Ancestral').map(aff) },
    charms: run.talismans.charms.map((c) => {
      const torch = c.statlines.find((s) => /^HellfireTorch_[A-Z][a-z]+_\d\d$/.test(s.codename));
      return torch ? { id: need(c.codename, 'Talisman'), affixes: [], torch: need(torch.codename, 'Talisman') } : { id: need(c.codename, 'Talisman'), affixes: c.statlines.map(aff) };
    }),
  };

  // ---- Skill: nhánh theo tên; rank: skill gây damage (base.calc.skill) → Ultimate → War Cry… đầy 15 trước, còn dư chia tiếp ----
  const N = d.skillTree.nodes, tree = {}, nameOf = (s) => s.name.toLowerCase().replace(/[^a-z]/g, '');
  const bar = run.skillsSNO.map((s) => {
    const sk = Object.values(d.skills).find((x) => !x.isPassive && nameOf(x) === nameOf(s));
    if (!sk) { miss.push('skill ' + s.name); return null; }
    tree[N.findIndex((n) => n.kind === 'skill' && n.power === sk.id)] = 1;
    s.modifiers.forEach((m) => {
      const k = (sk.mods.find((x) => x.name === m.name) || {}).key, i = N.findIndex((n) => n.kind === 'mod' && n.power === sk.id && n.mod === k);
      if (i < 0) miss.push(`nhánh ${s.name}: ${m.name}`); else tree[i] = 1;
    });
    return sk.id;
  }).filter(Boolean);
  const main = base.calc.skill, MAXP = P.rules.maxLevel - 1 + 14;
  const order = [main, ...bar.filter((x) => d.skills[x].category === 'Ultimate'), ...['Barbarian_WarCry', 'Barbarian_ChallengingShout', 'Barbarian_RallyingCry'].filter((x) => bar.includes(x))];
  const at = (id) => N.findIndex((n) => n.kind === 'skill' && n.power === id), caps = [15, 15, 15, 10, 15];
  order.forEach((id, i) => { const left = MAXP - Object.values(tree).reduce((x, y) => x + y, 0); tree[at(id)] += Math.max(0, Math.min((caps[i] || 15) - 1, left)); });

  // ---- Paragon: nguồn ghi toạ độ SAU khi xoay (rot × 90° theo chiều kim đồng hồ) → xoay ngược về lưới gốc 21 × 21, số ô = hàng × 21 + cột ----
  const cell = (r, c, rot) => { for (let i = 0; i < rot; i++) [r, c] = [20 - c, r]; return r * 21 + c; };
  const lay = run.paragonLayout.boards.map((b) => ({ ...b, info: run.paragon.boards.find((x) => x.slot === b.slot) }));
  const boards = lay.map((b) => {
    const at2 = b.info.attached_to, p = at2 ? lay.findIndex((x) => x.slot === at2.slot) : null, q = at2 && lay[p].position;
    const g = b.glyph && Object.values(d.paragon.glyphs).find((x) => x.name === b.glyph.name);
    if (b.glyph && !g) miss.push('glyph ' + b.glyph.name);
    const dir = q ? (b.position.x > q.x ? 'right' : b.position.x < q.x ? 'left' : b.position.y < q.y ? 'up' : 'down') : null;
    return { id: need(b.info.codename, 'Paragon'), x: b.position.x * 21, y: b.position.y * 21, rot: b.info.rotation, glyph: g ? g.id : null, glyphLvl: b.glyph ? b.glyph.level : 0,
      alloc: b.nodes.filter((n) => n.allocated && n.kind !== 'start').map((n) => cell(n.row, n.col, b.info.rotation)).sort((x, y) => x - y), parent: p, dir };
  });

  const v = { ...base, name: '', level: P.rules.maxLevel, gear, skills: { bar: [main, ...bar.filter((x) => x !== main)], tree, talents: {}, max: 0 }, paragon: { ...base.paragon, boards }, talisman, calc: { skill: main, dtype: 'auto', off: {}, on: {} } };
  return { v, miss };
}

(async () => {
  if (cmd === 'list') {
    const l = (await getJson(`${API}getAll?season=${SEASON}`)).filter((x) => x.class === cls && (!a1 || x.skills.some((s) => s && s.includes(a1.toLowerCase())))).sort((x, y) => y.tier - x.tier || x.run_time_ms - y.run_time_ms);
    l.slice(0, 10).forEach((x) => console.log(x.tier, (x.run_time_ms / 60000).toFixed(2) + ' phút', x.playerName, x.id, x.skills.join()));
  } else if (cmd === 'get') {
    const run = fs.existsSync(a1) ? JSON.parse(fs.readFileSync(a1, 'utf8')) : await getJson(`${API}getRun?id=${a1}&season=${SEASON}`);
    const b = JSON.parse(fs.readFileSync(a2, 'utf8')), build = b.data || b, r = convert(run, build.variants[build.active || 0]);
    const sk = run.skillsSNO.map((s) => s.name), main = r.v.calc.skill, title = Object.values(require('./app-env')(cls, VERSION).data().skills).find((s) => s.id === main).name;
    const name = `${sk.includes(title) ? title : main} ${cls[0].toUpperCase() + cls.slice(1)} - Top 1 Tower ${run.tier} (${run.playerName})`;
    r.v.name = name;
    fs.writeFileSync(a3, JSON.stringify({ v: build.v, name, cls, dataVersion: VERSION, active: 0, variants: [r.v] }));
    console.log(name, '→', a3);
    console.log(r.miss.length ? 'App CHƯA CÓ:\n  ' + r.miss.join('\n  ') : 'Khớp hết id với data');
  } else console.log('node tools/tower-build.js list <class> [skill] | get <class> <run id> <build mẫu.json> <file ra.json>');
})().catch((e) => { console.error(e.message); process.exit(1); });
