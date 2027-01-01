/* state.js — cấu trúc build + các thao tác thay đổi build.
 *
 * Build = {
 *   v, name, cls, active,                 // active = index variant đang xem
 *   variants: [ Variant ]
 * }
 * Variant = {
 *   name, level,
 *   gear:   { [slot]: GearItem },
 *   skills: { bar: [powerId|null ×6], tree: { [nodeIndex]: rank } },
 *   paragon:{ boards: [ { id, x, y, rot, glyph, glyphLvl, alloc: [cellIndex] } ] },
 *   extras: [ { id, label, bucket, value } ] // nhập tay vào 1 rổ của FORMULA.md (bảng Stats)
 *   technique: loại vũ khí (vd 'Axe')      // Barbarian: Weapon Expertise gắn ở ô Technique
 *   mechanic: { sel: [id…], type: {} }      // cơ chế riêng của class (js/mechanic.js)
 *   calc:   { skill, vuln, dot, close, …, off:{}, on:{} } // điều kiện tính damage
 * }
 * GearItem = {
 *   kind: 'legendary' | 'unique',            // 'unique' hiển thị là Mythic (luôn ở bậc max)
 *   base,                                  // id base item (data.bases) — legendary
 *   aspect, unique,                        // id aspect / unique
 *   affixes:   [ Line ],                   // Modifiers (unique: mặc định = dòng cố định của item)
 *   custom:    bool,                       // unique đã chỉnh Modifiers (không dùng mặc định nữa)
 *   tempers:   [ Line ],                   // Tempering — tối đa 1, luôn Greater
 *   transfig:  [ Line ],                   // Transfiguration
 *   gems:      [ gemId | runeId | null ],  // socket: gem (data.gems) hoặc rune (data.runes)
 *   quality:   0..25                       // Masterwork / Quality (maxroll 3.3), mặc định 25
 * }
 * Line = { id, greater?, upgrade?, roll? (số gốc user nhập, Modifier của Legendary, Transfiguration của mọi món; không có = MAX) } — text + giá trị lấy từ data (max) rồi nhân
 *        Greater / Quality / 2H trong P.calc.itemLines()
 */
(function (P) {
  'use strict';

  P.BUILD_VERSION = 1;

  // class + slot lấy từ js/classes/<class>.js
  P.CLASSES = Object.entries(P.CLASS).filter(([, c]) => c.ready).map(([id, c]) => ({ id, name: c.name }));

  P.SLOTS = Object.fromEntries(Object.entries(P.CLASS).filter(([, c]) => c.slots).map(([id, c]) => [id, c.slots]));
  P.SLOT_LABEL = {
    Helm: 'Helm', Chest: 'Chest Armor', Gloves: 'Gloves', Pants: 'Pants',
    Boots: 'Boots', Amulet: 'Amulet', Ring1: 'Left Ring', Ring2: 'Right Ring',
    Weapon1: 'Dual-Wield Weapon 1', Weapon2: 'Dual-Wield Weapon 2', Ranged: 'Ranged Weapon', Offhand: 'Offhand',
    Bludgeoning: 'Bludgeoning Weapon', Slashing: 'Slicing Weapon',
  };
  // loại item trong data → tên như maxroll (Sword2H → Two-Handed Sword)
  P.typeName = (t) => String(t || '').replace(/^(\w+)2H$/, 'Two-Handed $1');
  // tên ô theo class (Barbarian: Mainhand / Offhand)
  P.slotLabel = (slot) => ((P.CLASS[P.build && P.build.cls] || {}).slotLabel || {})[slot] || P.SLOT_LABEL[slot] || slot;
  // Số ô socket tối đa theo slot
  P.SLOT_SOCKETS = {
    Helm: 2, Chest: 2, Gloves: 0, Pants: 2, Boots: 0, Amulet: 1, Ring1: 1, Ring2: 1,
    Weapon1: 1, Weapon2: 1, Ranged: 2, Offhand: 1, Bludgeoning: 2, Slashing: 2,
  };
  P.SLOT_AFFIXES = 4;   // Modifiers
  P.SLOT_TEMPERS = 1;   // Tempering (1 dòng, luôn Greater — user chốt)
  P.SLOT_TRANSFIG = 2;  // Transfiguration: mỗi món transfigure được 2 lần
  P.MAX_LEVEL = P.rules.maxLevel; // khoá ở level tối đa

  P.newGear = (kind) => ({ kind: kind || 'legendary', base: null, aspect: null, aspect2: null, unique: null,
    affixes: [], tempers: [], transfig: [], gems: [], quality: 25 });

  P.newVariant = function newVariant(name) {
    return {
      name: name || 'Variant 1',
      level: P.MAX_LEVEL,
      gear: {},
      skills: { bar: [null, null, null, null, null, null], tree: {}, talents: {}, max: 0 },
      paragon: { boards: [] },
      // Talisman: seal ở giữa (quyết định số ô charm) + 6 ô charm. Dòng random: { id, greater }
      talisman: { seal: null, charms: [null, null, null, null, null, null] },
      // Mercenary (js/mercenary.js): Hired + cây 4 điểm, Reinforcement + [skill chi viện, điều kiện gọi]
      mercenary: { id: null, tree: [], support: null, supportSkills: [null, null] },
      extras: [],   // nhập tay: { id, label, bucket, value }
      calc: {},     // điều kiện tính damage (P.calc.defaultCtx)
    };
  };

  P.newBuild = function newBuild(cls) {
    return {
      v: P.BUILD_VERSION,
      name: 'Build mới',
      cls: cls || 'rogue',
      dataVersion: window.D4DATA_VERSION || null, // version data game build dùng (data/<version>/)
      active: 0,
      variants: [P.newVariant('Variant 1')],
    };
  };

  // Chuẩn hoá build đọc từ link / storage (thiếu field thì bổ sung)
  // Build đến từ người khác (danh sách chung, link share, file): bỏ ký tự có thể thành thẻ HTML, bỏ key __proto__ (id, tag trong data không có các ký tự này)
  const clean = (v) => (typeof v === 'string' ? v.replace(/[<>"]/g, '') : Array.isArray(v) ? v.map(clean)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== '__proto__').map(([k, x]) => [clean(k), clean(x)])) : v);

  P.normalizeBuild = function normalizeBuild(b) {
    if (b && typeof b === 'object') b = { ...clean(b), ...(b.name == null ? null : { name: String(b.name) }) }; // tên luôn hiện dạng chữ thuần
    if (!b || typeof b !== 'object') return P.newBuild();
    const out = Object.assign(P.newBuild(b.cls), b);
    if (!Array.isArray(out.variants) || !out.variants.length) out.variants = [P.newVariant()];
    // Bỏ Variant: chỉ giữ bộ đang mở
    out.variants = [out.variants[out.active] || out.variants[0]];
    out.active = 0;
    out.variants = out.variants.map((v, i) => {
      const nv = Object.assign(P.newVariant('Variant ' + (i + 1)), v);
      nv.level = P.MAX_LEVEL; // level khoá (user chốt)
      nv.skills = Object.assign({ bar: [], tree: {}, talents: {}, max: 0 }, nv.skills);
      while (nv.skills.bar.length < 6) nv.skills.bar.push(null);
      nv.paragon = Object.assign({ boards: [] }, nv.paragon);
      nv.gear = nv.gear || {};
      // bản cũ: 'rare' → legendary; bổ sung field mới
      for (const [slot, g] of Object.entries(nv.gear)) {
        if (!g) { delete nv.gear[slot]; continue; }
        if (g.kind === 'rare') g.kind = 'legendary';
        const ng = Object.assign(P.newGear(g.kind), g);
        delete ng.masterwork; delete ng.implicits; // bản cũ: Masterwork 0/12, implicit
        ng.tempers = (ng.tempers || []).slice(0, P.SLOT_TEMPERS);
        if (ng.setcount) { ng.horadric = ng.horadric || ng.setcount; delete ng.setcount; } // bản cũ: Horadric chỉ trên trang sức
        if (ng.kind !== 'legendary') delete ng.horadric; // như maxroll: Unique / Mythic không có Horadric Aspect
        if (P.calc && P.calc.fixAffixTypes) P.calc.fixAffixTypes(slot, ng); // dòng của loại vũ khí khác → đúng loại
        if (ng.gems) ng.gems = ng.gems.map((id) => (P.rules.removedIds.test(id || '') ? null : id)); // rune của season cũ
        nv.gear[slot] = ng;
      }
      if (P.merc) nv.mercenary = P.merc.normalize(nv.mercenary);
      nv.extras = (nv.extras || []).filter((e) => !e.stat || e.bucket); // bản cũ: stat mẫu → bỏ
      // chỉ giữ lựa chọn còn chỉnh được trên UI; bỏ điều kiện của dialog Effects cũ (vuln, overpower, Torment…) → dùng mặc định
      const oc = nv.calc || {};
      nv.calc = {};
      ['skill', 'dtype', 'arsenal', 'off', 'on'].forEach((k) => { if (k in oc) nv.calc[k] = oc[k]; });
      // dấu tick tay của glyph: bản cũ nhớ theo vị trí board → theo glyph đang gắn ở đó (đổi glyph thì dấu cũ không dính sang)
      ['off', 'on'].forEach((k) => Object.keys(nv.calc[k] || {}).forEach((x) => {
        const m = x.match(/^glyph:(\d+):(.+)$/), g = m && (nv.paragon.boards[m[1]] || {}).glyph;
        if (m) { nv.calc[k] = { ...nv.calc[k] }; delete nv.calc[k][x]; if (g) nv.calc[k][`glyph:${g}:${m[2]}`] = true; }
      }));
      const t = nv.talisman = Object.assign({ seal: null, charms: [] }, nv.talisman);
      t.charms = (t.charms || []).slice(0, 6);
      while (t.charms.length < 6) t.charms.push(null);
      return nv;
    });
    if (out.active >= out.variants.length) out.active = 0;
    // build cũ (trước khi tách data theo version) hoặc version không còn → dùng bản đang nạp
    if (!out.dataVersion || !P.dataVersions().some((x) => x.id === out.dataVersion)) out.dataVersion = window.D4DATA_VERSION || null;
    return out;
  };

  // ---- State toàn cục ----
  P.build = P.newBuild();

  // số chốt tay đè lên data của version (rules affixMax), mỗi class làm 1 lần
  const fixed = new WeakSet();
  P.fixData = (d) => {
    if (!d || fixed.has(d)) return d;
    fixed.add(d);
    (P.rules.affixMax || []).forEach(([re, max]) => Object.values(d.affixes || {}).forEach((a) => { if (re.test(a.id)) a.text = a.text.replace(/[\d.]+(?=%)/, max); }));
    return d;
  };
  P.data = () => P.fixData((window.D4DATA || {})[P.build.cls] || null);

  // ---- Version data game (js/loader.js nạp data/<version>/<class>.js) ----
  P.dataVersions = () => ((window.D4VERSIONS || {}).list || []);
  P.seasonOf = (id) => (P.dataVersions().find((x) => x.id === id) || {}).season || null; // season của 1 version data
  // Đổi version: build hiện tại đổi theo (dataVersion), lưu tự động rồi tải lại trang với data mới
  P.setDataVersion = function setDataVersion(id) {
    if (!P.dataVersions().some((x) => x.id === id) || id === window.D4DATA_VERSION) return;
    P.build.dataVersion = id;
    try { localStorage.setItem(window.D4DATA_KEY, id); } catch (e) { /* */ }
    if (P.store) { P.store.autosave(); }
    const u = new URL(location.href);
    u.searchParams.delete('data');
    location.replace(u.toString());
  };
  // Build mở từ link / storage dùng version khác bản đang nạp (và bản đó còn) → chuyển sang version của build.
  // Chặn lặp: mỗi version chỉ tự chuyển 1 lần mỗi phiên.
  P.ensureDataVersion = function ensureDataVersion(b) {
    const want = b && b.dataVersion;
    if (!want || want === window.D4DATA_VERSION || !P.dataVersions().some((x) => x.id === want)) return false;
    const guard = 'd4planner.switched.' + want;
    try { if (sessionStorage.getItem(guard)) return false; sessionStorage.setItem(guard, '1'); localStorage.setItem(window.D4DATA_KEY, want); } catch (e) { return false; }
    location.reload();
    return true;
  };
  P.variant = () => P.build.variants[P.build.active];

  // Gọi sau mọi thay đổi: lưu + render lại
  P.changed = function changed(what) {
    P.emit('change', what || 'all');
  };

  P.setBuild = function setBuild(b) {
    P.build = P.normalizeBuild(b);
    P.emit('build');
    P.changed('all');
  };

  // ---- Variant ----
  P.addVariant = function addVariant(copyFrom) {
    const v = copyFrom != null ? P.clone(P.build.variants[copyFrom]) : P.newVariant();
    v.name = copyFrom != null ? v.name + ' (copy)' : 'Variant ' + (P.build.variants.length + 1);
    P.build.variants.push(v);
    P.build.active = P.build.variants.length - 1;
    P.changed('variant');
  };
  P.removeVariant = function removeVariant(i) {
    if (P.build.variants.length <= 1) return;
    P.build.variants.splice(i, 1);
    if (P.build.active >= P.build.variants.length) P.build.active = P.build.variants.length - 1;
    P.changed('variant');
  };
})(window.P);
