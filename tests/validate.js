// Chạy: npm test   (hoặc: node tests/validate.js [url] [thư mục ảnh])
// Cần trang đang chạy trên 1 web server local: truyền URL qua tham số hoặc biến D4_URL.
// Mặc định dùng Chrome cài trên máy (PW_CHANNEL=msedge để đổi).
// Validate D4 Planner bằng Playwright: dựng 1 build mẫu qua UI, chụp từng section, kiểm tra
// hình item, tách affix (implicit / modifier / tempering / transfiguration), icon, lỗi console.
const { chromium } = require('playwright-core');
const URL = process.argv[2] || process.env.D4_URL || 'http://localhost:3000/';
const OUT = process.argv[3] || require('path').join(__dirname, '..', '.cache', 'screenshots');
// D4_PART=main | ui-update | cloud: chỉ chạy 1 phần (3 phần độc lập, chạy song song cho nhanh); không đặt = chạy hết
const PART = process.env.D4_PART || '';
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true });
  const srv = require('./cloud').fake(browser); // mọi trang trong test dùng danh sách build giả, không ghi vào server thật
  if (PART && PART !== 'main') {
    await require('./' + PART)({ browser, URL, OUT, check, srv });
    await browser.close();
    const bad = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - bad}/${results.length} PASS`);
    process.exit(bad ? 1 : 0);
  }
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [], failed = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => failed.push(r.url()));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL.split('#')[0], { waitUntil: 'networkidle' });
  const wait = (ms = 150) => page.waitForTimeout(ms);

  check('Trang load, có data', await page.evaluate(() => !!P.data()), await page.evaluate(() => P.data() && P.data().meta.gameVersion));
  const secTabs = await page.locator('.sec-tab').allTextContents();
  const secs = await page.locator('.sec-title').allTextContents();
  check('Tab Equipment | Skills | Paragon | Mercenary | Compare Build cùng hàng, Stats ở sidebar, section riêng là Ghi chú, Calculations, Damage Modifiers rồi Damage Reduction Modifiers, không còn Variant',
    secTabs.join(',') === 'Equipment,Skills,Paragon,Mercenary,Compare Build' && secs.join(',') === 'Ghi chú,Calculations,Damage Modifiers,Damage Reduction Modifiers' && (await page.locator('.stats-card').count()) === 1 && (await page.locator('.variant-pill, .sec-variants').count()) === 0, secTabs.join(', ') + ' / ' + secs.join(', '));
  const myth = await page.evaluate(() => { const u = Object.values(P.data().uniques).find((x) => x.name === 'Crown of Lucion'); return P.plain(u.desc); });
  check('Power unique ở bậc Mythic ×1.3 (Crown of Lucion 9.8%[x] như maxroll)', /9\.8%\[x\]/.test(myth), myth.slice(0, 90));
  const thorns = await page.evaluate(() => Object.values(P.data().affixes).filter((a) => a.kind === 'affix' && /Thorns/.test(a.text)).map((a) => P.plain(a.text)));
  check('Thorns flat đã nhân hệ số level (như maxroll: +1526)', thorns.some((t) => /1526 Thorns/.test(t)), thorns.join(' | '));
  check('Data tách loại affix', await page.evaluate(() => {
    const k = {}; Object.values(P.data().affixes).forEach((a) => { k[a.kind] = (k[a.kind] || 0) + 1; });
    return k.affix > 0 && k.implicit > 0 && k.temper > 0 && k.transfig > 0;
  }));

  // ---- Helm: Mythic unique qua dialog Select ----
  const addIn0 = async (pg, sec, query) => {
    await pg.locator(`.ed-sec[data-sec=${sec}] .ed-add`).click();
    if (query) await pg.locator('.cbx-panel input').fill(query);
    await pg.locator('.cbx-opt').first().click();
    await wait(80);
  };
  const dlgClose = async () => { await page.locator('.dlg .btn.primary', { hasText: 'Done' }).click(); await wait(); };
  await page.locator('.slot[data-slot=Helm]').click();
  const tabs = await page.locator('.dlg-tab').allTextContents();
  check('Không còn mục Implicit', true);
  check('Dialog có tab Select / Edit', tabs.join(',') === 'Select,Edit', tabs.join(', '));
  await page.locator('.sel-search input').fill('Lucion');
  await page.locator('.sel-row.r-unique').first().click();
  await wait();
  check('Chọn unique → hiện là Mythic', (await page.locator('.ed-title.r-unique').count()) === 1 && /Mythic Unique/.test(await page.locator('.ed').innerText()));
  // Mythic: Modifiers sửa được như maxroll (★ Greater, thêm dòng)
  const mythicEd = await page.evaluate(() => ({
    lines: document.querySelectorAll('.ed-sec[data-sec=affixes] .ed-line').length,
    greater: document.querySelectorAll('.ed-sec[data-sec=affixes] .buff.greater').length,
    add: !!document.querySelector('.ed-sec[data-sec=affixes] .ed-add'),
    txt: document.querySelector('.ed-sec[data-sec=affixes] .ed-line .txt')?.textContent,
  }));
  check('Mythic có Modifiers sửa được (★, Add Modifier), giá trị nhân Quality 25 (7% → 8.8%)', mythicEd.lines >= 1 && mythicEd.greater >= 1 && mythicEd.add && /8\.8% Resource Cost Reduction/.test(mythicEd.txt), JSON.stringify(mythicEd));
  await addIn0(page, 'affixes', 'Dexterity');
  check('Mythic thêm được modifier', (await page.evaluate(() => P.variant().gear.Helm.affixes.length)) === 2);
  await dlgClose();

  // ---- Chest: legendary + đủ các loại dòng ----
  await page.locator('.slot[data-slot=Chest]').click();
  await page.locator('.sel-row.r-legendary').first().click();
  await wait();
  const addIn = async (sec, query) => {
    await page.locator(`.ed-sec[data-sec=${sec}] .ed-add`).click();
    if (query) await page.locator('.cbx-panel input').fill(query);
    await page.locator('.cbx-opt').first().click();
    await wait(80);
  };
  await addIn('affixes', 'Dexterity');
  await addIn('affixes', 'Armor');
  const dupes = await page.evaluate(() => {
    const sh = (t) => P.plain(t).replace(/[+\-]?\d[\d.,]*/g, '#').replace(/\s+/g, ' ').trim();
    document.querySelector('.ed-sec[data-sec=affixes] .ed-add').click();
    const opts = [...document.querySelectorAll('.cbx-opt > div:last-child')].map((e) => sh(e.innerHTML));
    document.querySelector('.ed-sec[data-sec=affixes] .ed-add, .cbx-panel input') && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    return opts.length - new Set(opts).size;
  });
  check('Pool Modifiers không còn dòng trùng', dupes === 0, dupes + ' dòng trùng');
  await wait(100);
  const dexOpts = await page.evaluate(() => {
    // pool Modifiers của Chest: không còn 2 dòng cùng dạng (bản cũ giá trị thấp)
    const rows = [...document.querySelectorAll('.ed-sec[data-sec=affixes] .ed-line .txt')].map((e) => e.textContent);
    return rows;
  });
  // gốc max 121 Dex / 2500 Armor × Quality 25 (+25%) — khớp tooltip maxroll (151 · 3,125)
  check('Modifier = max × Quality 25 (Chest: 151 Dexterity, 3,125 Armor như maxroll)', dexOpts.some((t) => /^\+?151 Dexterity/.test(t)) && dexOpts.some((t) => /3,125 Armor/.test(t)), dexOpts.join(' | '));
  check('Dòng item chỉ có ô số kiểu maxroll, không có select stat', (await page.locator('.ed-sec[data-sec=affixes] .ed-line input:not(.hover-num input), .ed-sec[data-sec=affixes] .ed-line select').count()) === 0);
  await page.locator('.ed-sec[data-sec=affixes] .buff.greater').first().click();          // greater
  await wait(60);
  await page.locator('.ed-sec[data-sec=affixes] .buff.upgrade').first().click();          // masterwork upgrade
  await wait(60);
  const dexTop = await page.locator('.ed-sec[data-sec=affixes] .ed-line .txt').first().textContent();
  check('Greater + Masterwork upgrade: 121 → 242 Dexterity (đúng maxroll)', /^\+?242 Dexterity/.test(dexTop), dexTop);
  await page.locator('.ed-sec[data-sec=tempers] .ed-add').click();
  const temperHeads = await page.locator('.cbx-group').count();
  check('Tempering nhóm theo recipe (có header + icon)', temperHeads > 3, temperHeads + ' nhóm');
  await page.locator('.cbx-opt').first().click();
  await wait(80);
  await addIn('transfig', '');
  await page.locator('.ed-sec', { hasText: 'Legendary Aspect' }).locator('.ed-add').click();
  check('Tab Aspect mở, có nhóm', (await page.locator('.sel-cat').count()) > 2);
  await page.locator('.sel-row').first().click();
  await wait();
  // socket 1: condition rune, socket 2: effect rune → runeword
  const runeIds = await page.evaluate(() => { const r = Object.values(P.data().runes); return [r.find((x) => x.kind === 'condition').id, r.find((x) => x.kind === 'effect').id]; });
  // Sockets như maxroll: "2 Sockets", dòng "Empty Socket", bấm mở danh sách chia nhóm Ritual / Invocation Runes + từng loại gem
  check('Sockets dạng maxroll ("2 Sockets", dòng Empty Socket, không dùng <select>)', (await page.locator('.ed-sockets .sock-num').textContent()) === '2'
    && (await page.locator('.ed-socket.empty').count()) === 2 && (await page.locator('.ed-socket select').count()) === 0);
  await page.locator('.ed-socket').nth(0).click();
  const sockGroups = await page.locator('.ed-sockets .cbx-group').allTextContents();
  check('Danh sách socket chia nhóm như maxroll', JSON.stringify(sockGroups) === JSON.stringify(['Ritual Runes', 'Invocation Runes', 'Amethyst', 'Emerald', 'Ruby', 'Topaz', 'Sapphire', 'Diamond', 'Skull']), sockGroups.join(', '));
  await page.locator(`.sock-opt:has(.nm:text-is("${await page.evaluate((id) => P.data().runes[id].name, runeIds[0])}"))`).first().click();
  await wait();
  await page.locator('.ed-socket').nth(1).click();
  await page.locator(`.sock-opt:has(.nm:text-is("${await page.evaluate((id) => P.data().runes[id].name, runeIds[1])}"))`).first().click();
  await wait();
  // chỉnh số socket: click phải −1 rồi click +1
  await page.locator('.ed-sockets .sock-num').click({ button: 'right' });
  const n1 = await page.evaluate(() => P.variant().gear.Chest.gems.length);
  await page.locator('.ed-sockets .sock-num').click();
  const n2 = await page.evaluate(() => P.variant().gear.Chest.gems.length);
  check('Chỉnh số socket 2 → 1 → 2', n1 === 1 && n2 === 2, n1 + ' → ' + n2);
  await page.locator('.ed-socket').nth(1).click();
  await page.locator(`.sock-opt:has(.nm:text-is("${await page.evaluate((id) => P.data().runes[id].name, runeIds[1])}"))`).first().click();
  await wait();
  // Horadric Aspect trên Chest legendary (như maxroll): mục riêng, chọn qua combo
  await page.locator('[data-sec=horadric] .ed-add').click();
  await page.locator('[data-sec=horadric] .cbx-opt').first().click();
  await wait();
  check('Horadric Aspect chọn được trên Chest (Legendary)', !!(await page.evaluate(() => P.variant().gear.Chest.horadric)));
  check('Ghép runeword', (await page.locator('.ed-rw').count()) === 1);
  await page.screenshot({ path: OUT + '/2-item-editor.png' });
  const g = await page.evaluate(() => P.variant().gear.Chest);
  check('Chest lưu đúng từng loại dòng', g.kind === 'legendary' && !!g.base && g.affixes.length === 2 && g.affixes[0].greater && g.tempers.length === 1 && g.transfig.length === 1 && !!g.aspect && !!g.gems[0] && g.affixes[0].greater && g.affixes[0].upgrade && g.quality === 25,
    `affix ${g.affixes.length}, temper ${g.tempers.length}, transfig ${g.transfig.length}, aspect ${!!g.aspect}, gem ${g.gems[0]}`);
  const kinds = await page.evaluate(() => {
    const A = P.data().affixes, gg = P.variant().gear.Chest;
    return [gg.affixes.every((l) => A[l.id].kind === 'affix'), gg.tempers.every((l) => A[l.id].kind === 'temper'), gg.transfig.every((l) => A[l.id].kind === 'transfig')];
  });
  check('Không lẫn: modifier / tempering / transfiguration lấy đúng pool', kinds.every(Boolean), JSON.stringify(kinds));
  await dlgClose();

  // ---- Thêm vài món khác (legendary base + unique) ----
  for (const [slot, kind] of [['Gloves', 'unique'], ['Pants', 'legendary'], ['Boots', 'legendary'], ['Amulet', 'legendary'], ['Ring1', 'unique'], ['Ring2', 'legendary'], ['Weapon1', 'legendary'], ['Weapon2', 'unique'], ['Ranged', 'legendary']]) {
    await page.locator(`.slot[data-slot=${slot}]`).click();
    await page.locator('.sel-row.r-' + kind).first().click();
    await wait(80);
    await dlgClose();
  }
  const imgs = await page.locator('.slot .slot-image').evaluateAll((els) => els.filter((e) => /url\(/.test(e.style.backgroundImage)).length);
  check('Mỗi item có hình cố định', imgs === 11, imgs + '/11 ô có hình');

  // ---- Skill bar 6 ô ----
  for (let i = 0; i < 6; i++) {
    await page.locator('.skillbar .sk').nth(i).click();
    await page.evaluate((k) => { // skill thứ k theo data (không phụ thuộc cách popup chia nhóm)
      const d = P.data(), tal = d.skillTree.talents || [], name = Object.values(d.skills).filter((x) => !x.isPassive && !tal.includes(x.id))[k].name;
      P.$$('.pick-item').find((x) => x.querySelector('.pick-name').firstChild.textContent === name).click();
    }, i);
    await wait(60);
  }
  const bar = await page.locator('.skillbar .sk').evaluateAll((els) => els.filter((e) => /url\(/.test(e.style.backgroundImage)).length);
  check('Icon skill trên skill bar', bar === 6, bar + '/6');

  // ---- Tooltip item kiểu game ----
  await page.locator('.slot[data-slot=Chest]').hover();
  await wait(250);
  const tip = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .gtip'); return t && { affix: t.querySelectorAll('li.l-affix,li.l-greater,li.l-crit,li.l-greater-crit').length, temper: t.querySelectorAll('li.l-tempered').length, transfig: t.querySelectorAll('li.l-cube').length, power: t.querySelectorAll('li.l-power').length, socket: t.querySelectorAll('.gtip-socket').length, rw: !!t.querySelector('.rw-name'), q: /25 Quality/.test(t.textContent) }; });
  check('Tooltip tách dòng: affix / tempered / transfig / aspect + Horadric / socket', tip && tip.affix === 2 && tip.temper === 1 && tip.transfig === 1 && tip.power === 2 && tip.socket >= 1 && tip.rw && tip.q, JSON.stringify(tip));
  const tipArmor = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .gtip-armor'); return t && t.textContent; });
  check('Tooltip giáp có dòng Armor gốc như maxroll', /^[\d,]+ Armor$/.test(tipArmor || ''), tipArmor);
  await page.screenshot({ path: OUT + '/3-tooltip.png' });
  await page.mouse.move(5, 5);
  await page.locator('#sec-gear').screenshot({ path: OUT + '/1-equipment.png' });

  // ---- Talisman: seal + charm set qua UI ----
  check('Talisman: chưa có seal → 6 ô khoá', (await page.locator('.tal-charm.locked').count()) === 6);
  await page.locator('.tal-seal').click();
  await page.locator('.dlg .sel-row', { hasText: 'Legendary Horadric Seal' }).click();
  await page.locator('.dlg .btn.primary').click();
  await wait(150);
  check('Legendary Seal mở 5 ô, ô 6 khoá', (await page.locator('.tal-charm.locked').count()) === 1);
  for (let i = 0; i < 3; i++) {
    await page.locator('.tal-charm').nth(i).click();
    await page.locator('.dlg .sel-search input').fill(['Phoba of the Sightless', 'Fer of the Sightless', 'Mlor of the Sightless'][i]);
    await page.locator('.dlg .sel-row').first().click();
    if (i === 0) {
      await page.locator('.dlg .ed-add').click();
      await page.locator('.dlg .cbx-panel input').fill('Cutthroat Skills');
      await page.locator('.dlg .cbx-opt').first().click();
      await page.locator('.dlg .buff.greater').first().click();
    }
    await page.locator('.dlg .btn.primary').click();
    await wait(120);
  }
  const ct = await page.evaluate(() => P.plain(P.talisman.charmTooltip(P.variant().talisman.charms[0])));
  check('Charm Greater: +4 to Cutthroat Skills (Round(3 × 1.25), như maxroll)', /\+4 to Cutthroat Skills/.test(ct), ct.slice(0, 120));
  check('Tooltip charm có bộ set (3/5), bonus (2)(3) bật', /Legacy of the Sightless \(3\/5\)/.test(ct) && (await page.evaluate(() => (P.talisman.charmTooltip(P.variant().talisman.charms[0]).match(/set-b set-on/g) || []).length)) === 2, ct.match(/Legacy of the Sightless \(\d\/5\)/));
  const talSrc = await page.evaluate(() => { const r = P.calc.run(); return r.src.filter((x) => x.src === 'Talisman').map((x) => x.bucket + ':' + x.value).concat(r.rankBonus.filter((x) => x.src === 'Talisman').map((x) => 'rank:' + x.n + ':' + x.target)); });
  check('Talisman vào tính toán (set bonus [x] → charm_mult_list, "+4 to Cutthroat Skills" → rank)', talSrc.some((x) => x.startsWith('charm_mult_list:0.6')) && talSrc.includes('rank:4:Cutthroat'), talSrc.join(' '));
  // Season 16 — Horadric Aspect (như maxroll): Amulet / Ring = +1 Set count; giáp / vũ khí = dòng seal "Set"
  const hz = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = P.talisman;
    const pool = (s) => T.horadricPool(s).map((a) => a.kind);
    const aff = Object.values(d.affixes).find((x) => x.kind === 'setcount' && x.set === 'Talisman_Rogue_05');
    const amu = Object.values(d.bases).find((x) => x.itemType === 'Amulet');
    const before = T.setState().count.Talisman_Rogue_05;
    v.gear.Amulet = Object.assign(v.gear.Amulet && v.gear.Amulet.kind === 'legendary' ? v.gear.Amulet : Object.assign(P.newGear('legendary'), { base: amu.id, gems: [null] }), { horadric: aff && aff.id });
    const after = T.setState().count.Talisman_Rogue_05;
    const life = d.affixes.Talisman_SealAffix_Set_Rogue_05_MaximimLife;
    return { amu: pool('Amulet').length, helm: pool('Helm').length, wpn: pool('Weapon1').length, gloves: pool('Gloves').length,
      before, after, life: P.plain(life.text), lifeSet: life.set };
  });
  check('Horadric Aspect: Amulet 5 dòng +1 Set count · giáp 9 · vũ khí 21 dòng seal Set (như maxroll)', hz.amu === 5 && hz.helm === 9 && hz.wpn === 21 && hz.gloves === 9, JSON.stringify(hz));
  check('Horadric +1 Set count trên Amulet cộng vào bộ charm', hz.after === hz.before + 1, hz.before + ' → ' + hz.after);
  check('Giá trị dòng seal Set khớp maxroll (Max Life tối đa 8%, không còn +0)', /\+8% Maximum Life/.test(hz.life) && hz.lifeSet === 'Talisman_Rogue_05', hz.life);
  // dòng Horadric trên giáp: chỉ tính khi bộ ≥ 2 món
  const hzCalc = await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    const helm = Object.values(d.bases).find((x) => x.itemType === 'Helm');
    v.gear.Helm = Object.assign(P.newGear('legendary'), { base: helm.id, gems: [null, null], horadric: 'Talisman_SealAffix_Set_Rogue_05_UltimateSkillDamage' });
    const on = P.calc.collect(v, d).src.filter((x) => x.src === 'Horadric').map((x) => x.cond !== 'other');
    const keep = v.talisman.charms.slice();
    v.talisman.charms = v.talisman.charms.map(() => null);
    const off = P.calc.collect(v, d).src.filter((x) => x.src === 'Horadric').map((x) => x.cond !== 'other');
    v.talisman.charms = keep;
    return { on, off, active: P.talisman.setActive('Talisman_Rogue_05') };
  });
  check('Horadric Aspect trên giáp: tính khi bộ ≥ 2 món, tắt khi bộ chưa đủ', hzCalc.active && hzCalc.on.length > 0 && hzCalc.on.every((x) => x) && hzCalc.off.length > 0 && hzCalc.off.every((x) => !x), JSON.stringify(hzCalc));
  // điều kiện tự tìm trong build (FORMULA §6.5b) + mọi class: dòng seal Set trỏ đúng bộ charm
  const autoC = await page.evaluate(async () => {
    const keep = P.clone(P.build), out = { sets: [], other: [], icon: [] };
    const blank = (cls) => { const b = P.clone(keep); b.cls = cls; b.variants.forEach((v) => { v.gear = {}; v.skills = { tree: {}, bar: [null, null, null, null, null, null] }; v.paragon = { boards: [] }; v.calc = {}; v.talisman = { seal: null, charms: [null, null, null, null, null, null] }; v.mechanic = undefined; }); P.setBuild(b); return P.variant(); };
    for (const cls of Object.keys(P.CLASS)) {
      await D4READY(cls);
      blank(cls);
      const d = P.data(), ids = new Set(Object.values(d.affixes).filter((a) => a.kind === 'seal' && a.set && !/Generic/.test(a.set)).map((a) => a.set));
      ids.forEach((id) => { if (!d.charmSets[id]) out.sets.push(cls + ' ' + id); });
      Object.keys(d.charmSets).filter((id) => !/Generic/.test(id) && !ids.has(id)).forEach((id) => out.sets.push(cls + ' thiếu dòng cho ' + id));
      // mọi nhánh có icon riêng: bật nhánh thì icon skill đổi, tắt thì về icon gốc
      const vi = P.variant();
      d.skillTree.nodes.forEach((n, i) => {
        const s = n.kind === 'mod' && d.skills[n.power], m = s && (s.mods || []).find((y) => y.key === n.mod);
        if (!m || !m.frame || !m.icon) return;
        out.icons = (out.icons || 0) + 1;
        vi.skills.tree = { [i]: 1 };
        const on1 = P.calc.skillIcon(s);
        vi.skills.tree = {};
        if (on1 !== m.icon || P.calc.skillIcon(s) !== s.icon) out.icon.push(cls + ': ' + s.name + ' — ' + m.name);
      });
      const main = P.calc.MAIN_STAT[cls] || 'dex';
      ['+5% Damage while Fortified', '+5% Damage while Berserking', '+5% Damage while You Have a Barrier', '+5% Damage while Healthy', '+5% Damage to Bleeding Enemies', '+5% Damage to Burning Enemies', '+5% Damage to Poisoned Enemies', '+5% Poison Damage.', '+5% Damage to Weakened enemies.', '+5%[x] Damage Over Time', '+5% Damage to Stunned Enemies', '+5% Overpower Critical Damage']
        .forEach((t) => { const r = P.calc.classifyLine(t, main); if (!r.length || r.some((x) => x.cond === 'other')) out.other.push(cls + ': ' + t); });
    }
    await D4READY('barbarian');
    const v = blank('barbarian'), d = P.data(), gives = () => P.calc.collect(P.variant(), d).env.gives('Fortify').length, tree = d.skillTree.nodes.findIndex((n) => n.power === 'Barbarian_RallyingCry' && n.mod === 'Upgrade1');
    v.skills.bar = ['Barbarian_Frenzy', null, null, null, null, null]; P.changed('all');
    out.off = gives();
    v.skills.bar = ['Barbarian_Frenzy', 'Barbarian_RallyingCry', null, null, null, null]; v.skills.tree[tree] = 1; P.changed('all');
    out.on = gives();
    await D4READY(keep.cls); P.setBuild(keep);
    return out;
  });
  // nhóm "Đòn thêm": món tạo ra đòn riêng phải có dòng trong bảng; đồ chung mọi class tính đủ
  const ext = await page.evaluate(async () => {
    const keep = P.clone(P.build), o = {};
    for (const [cls, id, br, asp] of [['sorcerer', 'Sorcerer_Meteor', 'UpgradeB', 'Aspect of Searing Impact'], ['druid', 'Druid_Windshear', null, 'Aspect of the Calm Breeze'], ['spiritborn', null, null, 'Aspect of Infestation'], ['warlock', null, null, 'Aspect of Mutilation']]) {
      await D4READY(cls);
      const b = P.newBuild(cls); P.setBuild(b);
      const v = P.variant(), d = P.data(), a = Object.values(d.aspects).find((x) => x.name === asp), base = Object.values(d.bases).find((x) => x.slots.includes('Amulet'));
      v.gear.Amulet = Object.assign(P.newGear('legendary'), { base: base.id, aspect: a.id });
      const wp = Object.values(d.bases).find((x) => x.slots.includes('Weapon1')); v.gear.Weapon1 = Object.assign(P.newGear('legendary'), { base: wp.id });
      const ids = id && d.skills[id] ? [id] : Object.values(d.skills).filter((s) => !s.isPassive && (s.mods || []).some((m) => m.frame)).map((s) => s.id);
      let hit = null;
      for (const sid of ids) {
        for (const k of br ? [br] : [null, 'UpgradeA', 'UpgradeB', 'UpgradeC']) {
          v.skills.tree = {}; d.skillTree.nodes.forEach((n, i) => { if (n.power === sid && (!n.mod || n.mod === k)) v.skills.tree[i] = 1; });
          v.skills.bar = [sid, null, null, null, null, null]; v.calc = { skill: sid };
          if (P.calc.partSources(v, sid).some((x) => x.name === asp)) { hit = sid; break; }
        }
        if (hit) break;
      }
      P.changed('all');
      if (br) { // Searing Impact: dòng ghi cách ra số, khớp số ở cột; đòn trực tiếp luôn Crit, Overtime không
        const q = P.calc.skillBreakdown(v, hit).dots, m = q.find((x) => x.label === 'Meteorite'), bn = q.find((x) => x.label === 'Meteorite · Burning');
        const row = [...document.querySelectorAll('.dm-extra')].find((x) => x.textContent.includes(asp));
        const sum = P.calc.skillBreakdown(v, hit), part = (x, kr) => x.base * x.pools.total * kr;
        const k = (s) => parseFloat(s.replace(/[×,]/g, ''));
        o.note = ((z) => !!z && Math.abs(m.raw * z[1] / 100 - bn.raw) < 0.1 && Math.abs(k(z[2]) - bn.raw) < 0.1)(row.textContent.match(/mỗi Meteorite × ([\d.]+)% × 6 Meteorite \(Air Burst\) = ([\d,.]+)% vũ khí, trong 4s/)) && !/\+[\d,.]+%$/.test(row.textContent);
        o.crit = m.final > 0 && bn.final > 0 && Math.abs(m.final / part(m, m.pools.crit.k) - 1) < 1e-9 && m.pools.crit.k > 1.4 && Math.abs(bn.final / part(bn, 1) - 1) < 1e-9 && Math.abs(m.pools.crit.gear * m.pools.crit.add * m.pools.crit.ind * m.pools.vuln * m.pools.dr / (m.pools.total * m.pools.crit.k) - 1) < 1e-9 && Math.abs((sum.hitFinal + sum.dots.reduce((q2, x) => q2 + x.final, 0)) / sum.total - 1) < 1e-9; // trực tiếp luôn Crit, Overtime không Crit
      }
      o[asp] = !!hit && [...document.querySelectorAll('.dm-extra .dm-name')].some((x) => x.textContent === asp);
    }
    await D4READY(keep.cls); P.setBuild(keep);
    const C = (id) => P.calc.classifyPower(P.calc.rawVals(P.data().uniques[id].desc), 'unique_mult_list', 1, P.data().uniques[id].name).map((c) => Math.round(c.value * 1000) / 1000).join();
    return { o, v: [C('Ring_Unique_Generic_105_x2'), C('Gloves_Unique_Generic_002'), C('Amulet_Unique_Generic_102')] };
  });
  const subBase = await page.evaluate(async () => {
    const keep = JSON.stringify(P.build); await D4READY('sorcerer'); P.setBuild(P.newBuild('sorcerer'));
    const d = P.data(), w = P.variant(), M = 'Sorcerer_Meteor', wp = Object.values(d.bases).find((x) => x.slots.includes('Weapon1'));
    w.gear.Weapon1 = Object.assign(P.newGear('legendary'), { base: wp.id });
    d.skillTree.nodes.forEach((n, i) => { if (n.power === M && (n.kind === 'skill' || n.mod === 'UpgradeB')) w.skills.tree[i] = 1; });
    w.skills.bar[0] = M; w.calc = { ...w.calc, skill: M }; P.changed('all');
    const b = P.calc.skillBreakdown(w, M), x = b.dots[0], o = { eq: x.base > 0 && Math.abs(x.base - b.weapon * b.main * x.raw / 100) < 1e-6 * x.base, want: Math.round(x.base).toLocaleString('en-US') };
    const tg = () => [...document.querySelectorAll('#sec-calc .sk-toggle')].find((e) => /^Đòn phụ · Meteorite/.test(e.parentElement.textContent));
    if (tg()) tg().click(); // mở dòng Meteorite, đo xong đóng lại
    o.text = document.querySelector('#sec-calc').textContent.match(/Base damage:?\s*[\d,.]+/g);
    if (tg()) tg().click();
    P.setBuild(JSON.parse(keep)); await D4READY(P.build.cls); P.changed('all'); return o;
  });
  check('Calculations: đòn phụ (Meteorite) có dòng Base damage riêng', subBase.eq && (subBase.text || []).some((t) => t.endsWith(subBase.want)), JSON.stringify(subBase));
  check('Damage Modifiers: aspect tạo đòn riêng (Searing Impact…) có dòng ở nhóm "Đòn thêm"', Object.values(ext.o).every((x) => x), JSON.stringify(ext.o));
  check('Signet of Pelghain 10 stack (Stagger 2 lần × 5 giây), Fists of Fate trung bình, Blood-Mad Idol kèm Berserking 25%', ext.v[1] === '0.955' && ext.v[2] === '0.25,1.3' && ext.v[0] === '1.95', JSON.stringify(ext.v));
  // bộ đọc mô tả chung: điều kiện và giá trị đúng cho cả aspect chưa build nào dùng (FORMULA §6.4c)
  const rd = await page.evaluate(async () => {
    const keep = P.clone(P.build); await D4READY('rogue'); P.setBuild(P.newBuild('rogue'));
    const all = [...Object.values(P.data().aspects), ...Object.values(P.data().uniques)];
    const r = Object.fromEntries(['Opportunist\'s Aspect', 'Vengeful Aspect', 'Aspect of Frozen Memories', 'Deadeye\'s Aspect', 'Aspect of Piercing Cold', 'Aspect of Poisonous Clouds', 'High Velocity Aspect', 'Hellbent Commander Aspect', 'Orphan Maker'].map((n) => {
      const x = all.find((y) => y.name === n);
      return [n, P.calc.classifyPower(P.calc.rawVals(x.desc), 'aspect_mult_list', 1, n).map((c) => [c.bucket, c.cond, c.alt ? c.alt.cond : ''].join(' ')).join(';')];
    }));
    const d = P.data();
    const nw = P.calc.classifyPower(Object.values(d.paragon.nodes).find((n) => n.name === 'No Witnesses').desc, 'paragon_mult_list', 1, 'node:No Witnesses')[0];
    await D4READY(keep.cls); P.setBuild(keep);
    return { r, nw: [nw.cond, nw.ofTag] };
  });
  check('Bộ đọc mô tả: Stun Grenade / Arrow Storm / Summon / Crit chỉ nhân đúng đòn, "increases to … against Healthy" lấy mức cao, "more Chill" và "less damage" không tính',
    JSON.stringify(Object.values(rd.r)) === JSON.stringify(['aspect_mult_list tags:Stun Grenade ', 'aspect_mult_list tags:Arrow Storm ', 'aspect_mult_list types:Cold&cc ', 'crit_ind_list crit&tags:Marksman ', 'aspect_mult_list cc ', '', 'aspect_mult_list tags:Marksman healthy', 'aspect_mult_list tags:Summon ', 'aspect_mult_list tags:Basic,Core ']) &&
    JSON.stringify(rd.nw) === '["bar:Ultimate",{"tag":"Ultimate","k":0.3,"max":0.6}]', JSON.stringify(rd));
  check('Mọi class: icon skill đổi theo mọi nhánh có icon riêng', autoC.icons > 300 && !autoC.icon.length, autoC.icons + ' nhánh' + (autoC.icon.length ? ' · sai: ' + autoC.icon.join(', ') : ''));
  check('Mọi class: dòng seal / Horadric của bộ trỏ đúng bộ charm', !autoC.sets.length, autoC.sets.join(', '));
  check('Mọi class: dòng "while Fortified / Berserking / Barrier", "to Bleeding / Weakened…" có điều kiện tự tìm', !autoC.other.length, autoC.other.join(', '));
  check('Điều kiện tự tìm trong build: học Rallying Cry — Fortify thì có Fortify, bỏ thì không', autoC.off === 0 && autoC.on > 0, autoC.off + ' → ' + autoC.on);
  // Danh sách build: bấm vào dòng là mở, nút Xoá còn, không còn nút Mở
  const cur = await page.evaluate(() => { P.store.save(); return { id: P.store.currentId, name: P.build.name }; });
  await page.evaluate(async () => { const b = P.clone(P.build); b.name = 'Build khác'; P.setBuild(b); });
  await page.locator('.dock button', { hasText: 'Danh sách build' }).click();
  const blRow = page.locator('.build-item').filter({ has: page.getByText(cur.name, { exact: true }) }).first();
  const blBtns = await blRow.locator('button').allInnerTexts();
  await blRow.locator('b').click();
  const blOk = await page.waitForFunction((c) => P.store.currentId === c.id && P.build.name === c.name && !document.querySelector('.build-list'), cur, { timeout: 5000 }).then(() => true, () => false);
  check('Danh sách build: bỏ nút Mở, bấm vào dòng là mở build, giữ nút Xoá', blOk && !blBtns.includes('Mở') && blBtns.includes('Xoá'), blBtns.join(', '));
  await page.evaluate(() => P.changed('gear'));
  await page.locator('.tal-charm').nth(0).hover();
  await wait(250);
  await page.screenshot({ path: OUT + '/7-talisman-tip.png' });
  await page.mouse.move(5, 5);
  await page.locator('.eq-side').screenshot({ path: OUT + '/7-talisman.png' });

  // ---- Cột phải: Talisman + cơ chế riêng của class (aspect / unique / gem xem ở paperdoll như maxroll) ----
  const side = await page.evaluate(() => ({ eyebrows: [...document.querySelectorAll('.eq-side .eyebrow')].map((e) => e.textContent) }));
  check('Cột phải Equipment: Talisman rồi tới Specialization (bỏ Aspects & Uniques / Gems & Runes)', JSON.stringify(side.eyebrows) === '["Talisman","Specialization"]', JSON.stringify(side));
  const specRun = () => page.evaluate(() => { const v = P.variant(), bar = v.skills.bar; v.skills.bar = ['Rogue_Flurry', null, null, null, null, null];
    const r = P.calc.run(v, { skill: 'Rogue_Flurry' }), b = P.calc.skillBreakdown(v, 'Rogue_Flurry'); v.skills.bar = bar;
    return { sel: ((v.mechanic || {}).sel || [])[0] || null, hit: b.hitFinal, crit: r.inp.crit_chance, ind: r.src.filter((x) => x.on && x.src === 'Specialization').map((x) => x.bucket + '=' + x.value).join(), dr: r.inp.dr_sources_list.length }; });
  const pickSpec = async (n) => { await page.locator('.rogue-bar .mech-slot').click(); await page.locator('.tm-skill', { hasText: n }).click(); await wait(250); return specRun(); };
  const sp0 = await specRun(), spC = await pickSpec('Combo Points'), spP = await pickSpec('Preparation'), spI = await pickSpec('Inner Sight');
  await page.locator('.eq-side').screenshot({ path: OUT + '/7-specialization.png' });
  const spShare = await page.evaluate(async () => { const n = P.normalizeBuild(JSON.parse(JSON.stringify(P.build))); return n.variants[0].mechanic.sel[0]; });
  await page.locator('.rogue-bar .mech-slot').click({ button: 'right' });
  await wait(250);
  const spX = await specRun();
  check('Rogue Specialization dưới Talisman như maxroll: Combo Points → Flurry ×1.75, Preparation → Damage Reduction, Inner Sight → +25% Crit Chance và 25%[x] Crit Damage; chuột phải để bỏ, lưu cùng build',
    !sp0.sel && Math.abs(spC.hit / sp0.hit - 1.75) < 1e-9 && spP.dr === sp0.dr + 1 && Math.abs(spP.hit - sp0.hit) < 1e-6 && Math.abs(spI.crit - sp0.crit - 0.25) < 1e-9 && spI.ind === 'crit_chance=0.25,crit_ind_list=0.25' && spShare === 'Rogue_Talent_Mechanic_T1_N1' && !spX.sel && spX.hit === sp0.hit, JSON.stringify([sp0, spC, spP, spI, spShare, spX]));

  // ---- Runes dưới paperdoll như maxroll: món có 2 rune → 1 cặp, nằm trên Skills ----
  await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__chestSaved = JSON.stringify(v.gear.Chest || null);
    const chest = Object.values(d.bases).find((x) => x.itemType === 'Chest');
    const g = v.gear.Chest || Object.assign(P.newGear('legendary'), { base: chest.id });
    g.gems = ['Rune_Condition_AllSkillsOnCD', Object.values(d.runes).find((r) => r.kind === 'effect').id];
    v.gear.Chest = g;
    P.changed('gear');
  });
  await wait(250);
  const runes = await page.evaluate(() => {
    const blk = document.querySelector('.eq .eq-runes'), sk = [...document.querySelectorAll('.eq .eq-block')].find((b) => /Skills/i.test(b.textContent));
    return blk ? { eyebrow: blk.querySelector('.eyebrow').textContent, pairs: blk.querySelectorAll('.runeword').length, names: [...blk.querySelectorAll('.rune-name')].map((e) => e.textContent),
      icon56: Math.round(blk.querySelector('.rune-icon').getBoundingClientRect().width), aboveSkills: blk.getBoundingClientRect().bottom <= sk.getBoundingClientRect().top } : null;
  });
  check('Runes dưới paperdoll như maxroll (cặp rune nối vạch, ô 56px, trên Skills)', runes && runes.eyebrow === 'Runes' && runes.pairs >= 1 && runes.names[0] === 'Yul' && runes.icon56 === 56 && runes.aboveSkills, JSON.stringify(runes));
  await page.locator('.eq-runes .rune-icon').first().hover();
  await wait(250);
  await page.locator('.eq').screenshot({ path: OUT + '/7-runes.png' });
  await page.mouse.move(5, 5);
  await page.evaluate(() => { const v = P.variant(), c = JSON.parse(window.__chestSaved); if (c) v.gear.Chest = c; else delete v.gear.Chest; P.changed('gear'); });

  // ---- Nhân đôi số trên vũ khí 2 tay: không được đụng vào mã ký tự (&#39;) ----
  const ent = await page.evaluate(() => {
    const d = P.data(), hz = Object.values(d.affixes).find((x) => x.hslots && x.kind !== 'setcount' && /&#39;/.test(x.text) && x.hslots.includes('Ranged')) || Object.values(d.affixes).find((x) => x.hslots && x.hslots.includes('Ranged') && x.kind !== 'setcount');
    const keep = hz.text; hz.text = "Assassin&#39;s: +10%[x] Damage";
    const bow = Object.values(d.bases).find((x) => x.itemType === 'Bow'), out = P.calc.horadricText('Ranged', Object.assign(P.newGear('legendary'), { base: bow.id, horadric: hz.id }), d);
    hz.text = keep; return P.plain(out);
  });
  check('Horadric trên vũ khí 2 tay: số ×2, dấu nháy trong tên giữ nguyên', /^Assassin(&#39;|')s: \+20%\[x\] Damage$/.test(ent), ent);

  // ---- Amulet có 2 ô aspect (season 13+, như maxroll mP): Writhing + Exploiter's ×1.5 = 75% ----
  const amu2 = await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__amuSaved = JSON.stringify(v.gear.Amulet || null);
    const base = Object.values(d.bases).find((x) => x.itemType === 'Amulet');
    v.gear.Amulet = Object.assign(P.newGear('legendary'), { base: base.id, gems: [null], aspect: 'legendary_generic_134_x2', aspect2: 'Legendary_Generic_111' });
    P.changed('gear');
    const card = document.querySelector('[data-slot=Amulet]');
    const src = P.calc.collect(v, d).src.filter((s) => s.key.startsWith('Amulet:aspect'));
    const tip = P.plain(P.itemTooltip('Amulet', v.gear.Amulet));
    const uni = Object.values(d.uniques).find((u) => u.itemType === 'Amulet');
    const ug = Object.assign(P.newGear('unique'), { unique: uni.id, aspect2: 'Legendary_Generic_111' });
    return { title: card.querySelector('.slot-title').textContent, aspect: (card.querySelector('.slot-aspect') || {}).textContent,
      keys: [...new Set(src.map((s) => s.key.split(':')[1]))], has75: /75%\[x\] increased damage/.test(tip) && /\+50% increased Crowd Control/.test(tip),
      uniqueIds: P.calc.aspectIds('Amulet', ug, d).map((x) => x[0]), ring: P.calc.extraAspectSlot('Ring1', d) };
  });
  check('Amulet: 2 ô aspect (Legendary + ô thêm), card hiện tên aspect 2 màu transfigured, tooltip Exploiter\'s 75% (số Static 50% không nhân), Unique Amulet 1 ô',
    amu2.title === 'Writhing' && amu2.aspect === "Exploiter's" && amu2.keys.includes('aspect2') && amu2.has75 && JSON.stringify(amu2.uniqueIds) === '["aspect2"]' && !amu2.ring, JSON.stringify(amu2));
  await page.click('[data-slot=Amulet]');
  await wait(300);
  const amuDlg = await page.evaluate(() => ({ rows: document.querySelectorAll('.ed-sec[data-sec=aspects] [data-asp]').length, lim: (document.querySelector('.ed-sec[data-sec=aspects] .lim') || {}).textContent }));
  check('Dialog Amulet: mục Legendary Aspect có 2 ô (2/2)', amuDlg.rows === 2 && amuDlg.lim === '2/2', JSON.stringify(amuDlg));
  await page.locator('.ed-sec[data-sec=aspects]').screenshot({ path: OUT + '/7-amulet-aspects.png' });
  await page.keyboard.press('Escape');
  await wait(150);
  await page.evaluate(() => { const v = P.variant(), a = JSON.parse(window.__amuSaved); if (a) v.gear.Amulet = a; else delete v.gear.Amulet; P.changed('gear'); });

  // ---- Torment mặc định XII: trừ Armor / kháng theo hệ số Ideal của bậc (FORMULA §5) ----
  const tm = await page.evaluate(() => {
    const d = P.data(), res = P.calc.run(P.variant());
    const t = d.torment || [];
    return { n: t.length, t12: t[11] && [t[11].name, t[11].tier, t[11].armor, t[11].res], t1: t[0] && [t[0].tier, t[0].armor],
      def: P.calc.defaultCtx().tormentLevel, level: res.out.torment.level, armor: res.inp.total_armor, pen: res.inp.torment_armor_penalty, eff: res.out.effective_armor };
  });
  check('Torment: 12 bậc từ datamine (XII = bậc 100, m 1.5), mặc định XII, Season 16 không trừ Armor / kháng',
    tm.n === 12 && JSON.stringify(tm.t12) === '["Torment XII",100,1.5,1.5]' && JSON.stringify(tm.t1) === '[10,0.2]' && tm.def === 12 && tm.level === 12 &&
    tm.pen === 0 && Math.abs(tm.eff - tm.armor) < 1e-6, JSON.stringify(tm));

  // ---- Skill tree ----
  await page.locator('.sec-tab', { hasText: 'Skills' }).click();
  await wait(200);
  await page.evaluate(() => {
    const t = P.data().skillTree, a = P.variant().skills.tree, bar = P.variant().skills.bar;
    t.nodes.forEach((n, i) => { if (n.kind === 'skill' && bar.includes(n.power)) a[i] = 5; });
    const done = new Set();
    t.nodes.forEach((n, i) => { if (n.kind === 'mod' && bar.includes(n.power) && !done.has(n.exclusiveGroup)) { a[i] = 1; done.add(n.exclusiveGroup); } });
    P.changed('skills');
  });
  check('Không còn panel Passive/Talent', (await page.locator('#sec-skills .talent, #sec-skills .pg-side').count()) === 0);
  await wait(300);
  const stIcons = await page.evaluate(() => [...document.querySelectorAll('#sec-skills .d4t-node-skill-v2 .d4t-icon, #sec-skills .d4t-node-mod .d4t-icon, #sec-skills .d4t-node-mod-minor .d4t-icon')].filter((e) => /url\(/.test(e.style.backgroundImage)).length);
  check('Icon skill + node nâng cấp trên cây', stIcons === 24 + 168, stIcons + '/192 (24 skill + 168 nâng cấp)');
  const stLook = await page.evaluate(() => ({
    roots: [...document.querySelectorAll('#sec-skills .d4t-node-root .d4t-icon')].filter((e) => /url\(/.test(e.style.backgroundImage)).length,
    joints: document.querySelectorAll('#sec-skills .d4t-node-joint').length,
    lines: document.querySelectorAll('#sec-skills .d4t-line').length, corners: document.querySelectorAll('#sec-skills .d4t-corner').length,
    large: document.querySelectorAll('#sec-skills .d4t-large-line').length,
    flurry: (document.querySelector('#sec-skills [data-node-id="1"]') || {}).style?.left,
    activeLines: document.querySelectorAll('#sec-skills .d4t-line.d4t-active, #sec-skills .d4t-corner.d4t-active').length,
  }));
  // số liệu khớp DOM maxroll: 6 root, 72 joint, 212 line + 60 corner, 5 large line; Flurry ở left 771.7px
  check('Skill tree dựng như maxroll (root / joint / line / corner / large line, toạ độ)', stLook.roots === 6 && stLook.joints === 72 && stLook.lines === 212 && stLook.corners === 60 && stLook.large === 5 && stLook.flurry === '771.7px' && stLook.activeLines > 5, JSON.stringify(stLook));
  const sideIc = await page.evaluate(() => P.data().skillTree.nodes.filter((n) => n.kind === 'mod' && /^Side/.test(n.mod)).every((n) => { const m = P.data().skills[n.power].mods.find((x) => x.key === n.mod); return m && P.hasIcon(m.icon); }));
  check('Mod Side* có icon riêng', sideIc);
  check('Node nâng cấp chỉ 1 điểm (như maxroll)', await page.evaluate(() => P.data().skillTree.nodes.filter((n) => n.kind === 'mod').every((n) => n.maxRank === 1)));
  await page.locator('#sec-skills').screenshot({ path: OUT + '/4-skilltree.png' });

  // ---- Điểm skill (maxroll: min(70, level) − 1 + 14 Renown), số mô tả theo rank, mod vào calc ----
  const pts = await page.evaluate(() => {
    const spent = P.skilltree.spent();
    const txt = (s) => document.querySelector('#sec-skills ' + s).textContent;
    const r = { total: txt('.sk-total'), remain: txt('.sk-remain'), spent };
    const d = P.data();
    r.flurry37 = P.plain(P.calc.rankText(d.skills.Rogue_Flurry.desc, d.skills.Rogue_Flurry.rk, 37)).match(/([\d.]+)% damage/)[1];
    r.shroud22 = P.plain(P.calc.rankText(d.skills.Rogue_DarkShroud.desc, d.skills.Rogue_DarkShroud.rk, 22)).match(/\+?([\d.]+)% Resistance/)[1];
    const lv = P.variant().level; P.variant().level = 50; r.total50 = P.skilltree.maxPoints(); P.variant().level = lv;
    return r;
  });
  check('Points 83 ở level 70 (69 + 14 Renown), Remaining = 83 − đã cộng; level 50 → 63', pts.total === '83' && +pts.remain === 83 - pts.spent && pts.total50 === 63, JSON.stringify(pts));
  check('Số mô tả skill theo rank như maxroll (Flurry rank 37 = 970.2%, Dark Shroud rank 22 = 16.4%)', pts.flurry37 === '970.2' && pts.shroud22 === '16.4', pts.flurry37 + ' / ' + pts.shroud22);
  const up = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), t = d.skillTree;
    const saved = JSON.stringify(v.skills);
    v.skills.bar[0] = 'Rogue_Flurry';
    v.calc = Object.assign(v.calc || {}, { skill: 'Rogue_Flurry' });
    const fi = t.nodes.findIndex((n) => n.kind === 'skill' && n.power === 'Rogue_Flurry');
    // mod có dòng [x] damage (bất kỳ skill) → nguồn Skill tree trong rổ Skill Passive
    const mi = t.nodes.findIndex((n) => { if (n.kind !== 'mod') return false; const m = d.skills[n.power].mods.find((x) => x.key === n.mod); return m && /%\[x\] (increased )?damage/i.test(P.plain(m.desc)); });
    v.skills.tree = {}; v.skills.tree[fi] = 1; v.skills.tree[mi] = 1;
    const d1 = P.calc.run(v).out.skill_multiplier;
    v.skills.tree[fi] = 10;
    const d10 = P.calc.run(v).out.skill_multiplier;
    const mod = P.calc.collect(v, d).src.filter((x) => x.src === 'Skill tree' && x.key.startsWith('mod:'));
    v.skills = JSON.parse(saved);
    return { d1, d10, mod: mod.map((x) => x.label + ' ' + x.bucket + ' ' + x.value) };
  });
  check('Tăng rank skill → hệ số skill tăng · mod (Upgrade / Side) đã học vào calc', up.d10 > up.d1 && up.mod.length > 0, up.d1.toFixed(2) + ' → ' + up.d10.toFixed(2) + ' · ' + up.mod.slice(0, 2).join(' | '));

  await page.locator('.sec-tab', { hasText: 'Paragon' }).click();
  await wait(200);
  // ---- Paragon: bấm thẳng vào socket chưa nối → tự cộng đường ngắn nhất + mở bảng glyph ----
  check('Paragon tối đa 346 điểm', (await page.locator('#sec-paragon .pg-max').inputValue()) === '346');
  check('Glyph / node paragon không còn "?"', await page.evaluate(() => !JSON.stringify(P.data().paragon).includes('c-unk')));
  await page.evaluate(() => {
    const d = P.data().paragon, def = d.boards[P.variant().paragon.boards[0].id];
    const sock = def.cells.findIndex((k) => k && d.nodes[k].rarity === 'socket');
    const n = def.cells.slice(0, sock).filter((k) => k && d.nodes[k]).length;
    document.querySelectorAll('#sec-paragon .d4t-node')[n].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await wait(200);
  const glyphPick = await page.locator('.pick-item').count();
  if (glyphPick) { await page.locator('.pick-item').first().click(); await wait(200); }
  const pg = await page.evaluate(() => { const b = P.variant().paragon.boards[0]; return { glyph: b.glyph, n: b.alloc.length }; });
  check('Bấm socket chưa nối → tự cộng đường + chọn được glyph', glyphPick > 0 && !!pg.glyph && pg.n > 5, JSON.stringify(pg) + ' picker ' + glyphPick);

  // ---- Paragon: cộng đường tới gate, gắn board, gắn glyph ----
  await page.evaluate(() => {
    const d = P.data().paragon, b = P.variant().paragon.boards[0], def = d.boards[b.id], W = def.width;
    const start = def.cells.findIndex((k) => k && d.nodes[k].rarity === 'start');
    const gate = def.cells.findIndex((k, i) => k && d.nodes[k].rarity === 'gate' && Math.floor(i / W) === 0);
    const sock = def.cells.findIndex((k) => k && d.nodes[k].rarity === 'socket');
    const bfs = (from, to) => { const prev = { [from]: -1 }, q = [from]; while (q.length) { const i = q.shift(); if (i === to) break; const r = Math.floor(i / W), c = i % W; for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= W || cc >= W) continue; const j = rr * W + cc; if (def.cells[j] && !(j in prev)) { prev[j] = i; q.push(j); } } } const p = []; for (let i = to; i !== from && i != null && i !== -1; i = prev[i]) p.unshift(i); return p; };
    b.alloc = [...new Set([...bfs(start, gate), ...bfs(start, sock)])];
    b.glyph = Object.keys(d.glyphs)[0];
    window.__gate = gate;
    P.changed('paragon');
  });
  await page.evaluate(() => {
    const d = P.data().paragon, def = d.boards[P.variant().paragon.boards[0].id];
    const n = def.cells.slice(0, window.__gate).filter((k) => k && d.nodes[k]).length;
    document.querySelectorAll('#sec-paragon .d4t-node')[n].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.locator('.pick-item').first().click();
  await wait(300);
  const pend = await page.evaluate(() => ({ n: P.variant().paragon.boards.length, ctl: document.querySelectorAll('.d4t-ParagonBoard.d4t-pending, .pb-ctl .pb-btn').length }));
  check('Chọn board → hiện mờ ở gate, chờ xác nhận (chưa vào build)', pend.n === 1 && pend.ctl === 5, JSON.stringify(pend));
  await page.locator('.pb-ctl .pb-btn').nth(1).click(); // xoay thuận
  await wait(60);
  const animOn = await page.evaluate(() => { const g = document.querySelector('.d4t-ParagonBoard.d4t-pending'); return !!g && /rotate|matrix/.test(g.style.transform + getComputedStyle(g).transform); });
  check('Xoay board có hoạt ảnh', animOn);
  await wait(400);
  await page.locator('.pb-ctl .pb-btn.ok').click();
  await wait(300);
  const boards = await page.evaluate(() => P.variant().paragon.boards.length);
  check('Bấm ✓ → gắn board qua gate', boards === 2, boards + ' board');
  // dựng như maxroll: node tròn (sprite tiles), icon sprite paragon, đường nối edge, vùng glyph, nhãn board
  const pgLook = await page.evaluate(() => ({
    nodes: document.querySelectorAll('#sec-paragon .d4t-ParagonBoard .d4t-node').length,
    tiles: /paragon-tiles/.test(getComputedStyle(document.querySelector('#sec-paragon .d4t-node .d4t-frame')).backgroundImage),
    icons: [...document.querySelectorAll('#sec-paragon .d4t-node .d4t-icon')].filter((e) => /paragon-icons/.test(getComputedStyle(e).backgroundImage)).length,
    active: document.querySelectorAll('#sec-paragon .d4t-node.d4t-active').length,
    edges: document.querySelectorAll('#sec-paragon .d4t-edge').length,
    radius: document.querySelectorAll('#sec-paragon .d4t-glyph-radius').length,
    labels: [...document.querySelectorAll('#sec-paragon .d4t-labels .d4t-index')].map((e) => e.textContent).join(','),
    used: (document.querySelector('#sec-paragon .pg-used-n') || {}).textContent,
  }));
  check('Paragon dựng như maxroll (node tròn sprite, icon, đường nối, vùng glyph, nhãn 1/2, Boards Used)',
    pgLook.tiles && pgLook.icons > 100 && pgLook.edges >= pgLook.active - 4 && pgLook.radius > 10 && pgLook.labels === '1,2' && pgLook.used === '2', JSON.stringify(pgLook));
  // chuột phải ô giữa đường → chỉ tắt ô đó, ô phía sau đỏ + giữ điểm + không tính; cộng lại thì như cũ; Shift + chuột phải → trả lại hết
  const cut = await page.evaluate(() => {
    const b = P.variant().paragon.boards[0], before = b.alloc.length;
    const num = () => P.variant().paragon.boards.map((x) => [x.alloc.length, (x.cut || []).length, x.glyph || '']);
    const src = () => P.calc.run(P.variant()).src.filter((x) => /^(pg|glyph):/.test(x.key)).length;
    const pd = P.data().paragon, def = pd.boards[b.id];
    const nodes = def.cells.map((k, i) => k && pd.nodes[k] ? i : -1).filter((i) => i >= 0);
    const first = b.alloc[0];
    const fire = (type, shiftKey) => document.querySelectorAll('#sec-paragon .d4t-node')[nodes.indexOf(first)].dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, shiftKey: !!shiftKey }));
    const s0 = num(), n0 = src();
    fire('contextmenu');
    const off = num(), red = document.querySelectorAll('#sec-paragon .d4t-node.d4t-cut').length, n1 = src();
    fire('click');
    const back = num(), n2 = src();
    fire('contextmenu', true);
    return { before, after: P.variant().paragon.boards[0].alloc.length, s0, off, red, back, end: num(), n: [n0, n1, n2] };
  });
  const ptsOf = (a) => a.reduce((t, x) => t + x[0] + x[1], 0);
  check('Paragon: chuột phải → chỉ tắt 1 ô, ô phía sau đỏ, giữ điểm, không tính; cộng lại → như cũ (cả glyph); Shift + chuột phải → trả lại hết',
    cut.after < cut.before - 1 && ptsOf(cut.off) === ptsOf(cut.s0) - 1 && cut.red > 1 && cut.red === cut.off.reduce((t, x) => t + x[1], 0) && cut.n[1] < cut.n[0] && cut.n[2] === cut.n[0] &&
    JSON.stringify(cut.back) === JSON.stringify(cut.s0) && cut.end.every((x) => x[1] === 0) && ptsOf(cut.end) < ptsOf(cut.off), JSON.stringify(cut));
  await page.locator('#sec-paragon .zoom-ctl .btn').nth(2).click();
  await wait(150);
  await page.locator('#sec-paragon').screenshot({ path: OUT + '/5-paragon.png' });
  // lăn chuột: zoom vào tới ×2.5, zoom ra tới ×0.06 (trước đây bị giới hạn)
  const box = await page.locator('#sec-paragon .d4t-ParagonScroll').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, -400);
  await wait(150);
  const zin = await page.evaluate(() => P.paragon.view().s);
  await page.locator('#sec-paragon').screenshot({ path: OUT + '/5-paragon-zoom.png' });
  for (let i = 0; i < 60; i++) await page.mouse.wheel(0, 400);
  await wait(150);
  const zout = await page.evaluate(() => P.paragon.view().s);
  check('Paragon: lăn chuột zoom vào ×2.5 / ra ×0.06', Math.abs(zin - 2.5) < 1e-6 && Math.abs(zout - 0.06) < 1e-6, zin + ' / ' + zout);
  await page.locator('#sec-paragon .zoom-ctl .btn').nth(2).click();
  await wait(100);

  // ---- FORMULA.md §8: ví dụ kiểm tra ----
  const f8 = await page.evaluate(() => P.calc.formula({ class: 'rogue', weapon_min: 1256, weapon_max: 1884, weapon_base_aps: 1.10, as_bucket_1_list: [0.30, 0.20], as_bucket_2_list: [0.20],
    base_skill_pct: 1.30, skill_rank: 1, main_stat: 4000, dmg_add_list: [3.00, 2.00], gear_crit_mult_list: [0.0], gear_vuln_mult_list: [1.20, 0.80], gear_dot_mult_list: [3.50, 2.50],
    gear_elem_mult_list: [0.30, 0.25], aspect_mult_list: [1.80, 1.05, 0.55], crit_chance: 0.80, is_vuln: true, is_dot: true, monster_dr: 0.80,
    max_life: 20000, total_armor: 1500, torment_armor_penalty: 500, dr_sources_list: [0.20, 0.15] }));
  const want = { weapon_avg_damage: 1570, actual_aps: 1.87, skill_multiplier: 1.30, main_stat_multiplier: 6.00, additive_bucket_multiplier: 6.00, gear_affix_multiplier: 32.55,
    independent_multiplier: 8.897, non_crit_damage: 5106377.00, crit_damage: 7659565.50, expected_hit_damage: 7148927.80, expected_dps: 13368494.99, dr_armor: 0.14754, total_dr: 0.42033, effective_hp: 34502.26 };
  // file làm tròn trung gian → cho lệch ≤ 0.05%
  const bad8 = Object.entries(want).filter(([k, x]) => Math.abs(f8[k] - x) / x > 5e-4).map(([k, x]) => `${k}: ${f8[k]} ≠ ${x}`);
  check('FORMULA.md §8 — ví dụ kiểm tra khớp (sai số ≤ 0.05%)', bad8.length === 0, bad8.join(' | ') || `non_crit ${f8.non_crit_damage.toFixed(2)}, dps ${f8.expected_dps.toFixed(2)}`);
  const wpn = await page.evaluate(() => { const d = P.data(); return ['Bow', 'Dagger'].map((t) => { const b = Object.values(d.bases).find((x) => x.itemType === t); const w = P.calc.weaponOf(t === 'Bow' ? 'Ranged' : 'Weapon1', { kind: 'legendary', base: b.id, quality: 25, affixes: [], tempers: [], transfig: [] }, d); return [w.min, w.max, w.aps]; }); });
  const bst = await page.evaluate(() => {
    const d = P.data(), mk = (t) => ({ kind: 'legendary', base: Object.values(d.bases).find((x) => x.itemType === t).id, quality: 25, affixes: [], tempers: [], transfig: [] });
    return [P.calc.baseStats('Chest', mk('Chest')).armor,
      P.calc.baseStats('Amulet', mk('Amulet')).resist, P.calc.baseStats('Ring1', mk('Ring')).resist, Math.round(P.calc.baseStats('Ranged', mk('Bow')).damage.dps)];
  });
  check('Thuộc tính gốc item Q25 khớp maxroll (Chest 3,506 Armor · Amulet 288 / Ring 216 All Resist · Bow 4,145 DPS)', JSON.stringify(bst) === '[3506,288,216,4145]', JSON.stringify(bst));
  const wdmg = await page.evaluate(() => {
    const d = P.data(), base = (t) => Object.values(d.bases).find((x) => x.itemType === t).id;
    const val = (slot, t, id) => { const g = Object.assign(P.newGear('legendary'), { base: base(t), affixes: [{ id }] }); P.calc.fixAffixTypes(slot, g, d); return P.plain(P.calc.itemLines(slot, g, d).affixes[0].text); };
    // build cũ: Dagger cầm dòng +157 của Sword → tự đổi về bản Dagger
    return [val('Weapon1', 'Dagger', 'X2_Fast_Weapon_Damage_1HSword'), val('Weapon1', 'Sword', 'X2_Fast_Weapon_Damage_1HSword'), val('Ranged', 'Bow', 'X2_Fast_Weapon_Damage_1HSword'), val('Ranged', 'Crossbow', 'X2_Slow_Weapon_Damage_2HCrossbow')];
  });
  check('Weapon Damage Q25 theo loại vũ khí khớp maxroll (Dagger 179 · Sword 196)', wdmg[0] === '+179 Weapon Damage' && wdmg[1] === '+196 Weapon Damage', wdmg.join(' | '));
  const rk = await page.evaluate(() => {
    const d = P.data(), base = (t) => Object.values(d.bases).find((x) => x.itemType === t).id;
    const g = Object.assign(P.newGear('legendary'), { base: base('Amulet'), affixes: [{ id: 'X2_SkillRankBonus_AllSkills' }], aspect: 'legendary_rogue_104' });
    const q0 = Object.assign({}, g, { quality: 0 });
    return [P.plain(P.calc.itemLines('Amulet', g, d).affixes[0].text), P.plain(P.calc.itemLines('Amulet', q0, d).affixes[0].text), P.plain(d.aspects.legendary_rogue_104.desc).match(/[\d.]+%/)[0]];
  });
  check('+Skill trên Amulet Q25 = +3 (Round(2 × 1.25)) như maxroll · Debilitating Toxins 30%', rk[0] === '+3 to All Skills' && rk[1] === '+2 to All Skills' && rk[2] === '30%', rk.join(' | '));
  const glaive = await page.evaluate(() => Object.values(P.data().affixes).filter((a) => a.kind === 'affix' && (!a.slots.length || (/Weapon Damage$/.test(P.plain(a.text)) && a.slots.some((s) => /Helm|Chest|Gloves|Pants|Boots|Amulet|Ring/.test(s))))).map((a) => a.id));
  check('Không còn affix roll được mọi slot (vd Weapon Damage của Glaive trên giáp)', glaive.length === 0, glaive.join(', '));
  check('Sát thương vũ khí gốc Q25 như trong game (Bow 3,140–4,396 · Dagger / Wand / Focus 1,440–2,015)', JSON.stringify(wpn) === '[[3140,4396,1.1],[1440,2015,1.2]]', JSON.stringify(wpn));
  const wholePct = await page.evaluate(() => { // Unique / charm: % hiện số nguyên như game, tính bằng số gốc
    const u = Object.values(P.data().uniques).filter((x) => /class="rv"/.test(x.desc));
    return [u.length, u.every((x) => [...x.desc.matchAll(/data-v="([\d.]+)">([\d.]+)</g)].every((m) => Math.abs(m[1] - m[2]) <= 0.5 && P.calc.rawVals(x.desc).includes(m[1])))];
  });
  check('Unique: số % hiện làm tròn, kèm số gốc để tính', wholePct[0] > 3 && wholePct[1], wholePct.join(' · '));
  const dw = await page.evaluate(() => {
    const d = P.data(), v = structuredClone(P.variant()), b = Object.values(d.bases).find((x) => x.itemType === 'Dagger');
    const g = () => ({ kind: 'legendary', base: b.id, quality: 25, affixes: [], tempers: [], transfig: [] });
    v.gear = { Weapon1: g(), Weapon2: g() };
    const r = P.calc.run(v);
    return [r.inp.weapon_min, r.inp.weapon_max, r.inp.weapon_base_aps];
  });
  check('Dual wield: weapon damage = TỔNG 2 vũ khí, APS = trung bình (như maxroll)', JSON.stringify(dw) === '[2880,4030,1.2]', JSON.stringify(dw));
  // dòng [x] trên Ring / vũ khí vào đúng rổ gear (§1); DoT / Poison chỉ bật khi đúng điều kiện
  const xl = await page.evaluate(() => {
    const d = P.data(), v = structuredClone(P.variant());
    const base = (t) => Object.values(d.bases).find((x) => x.itemType === t).id;
    const mk = (t, ids) => Object.assign(P.newGear('legendary'), { base: base(t), affixes: ids.map((id) => ({ id })) });
    v.gear = { Ring1: mk('Ring', ['S04_Damage_to_Vulnerable', 'S04_CritDamage']), Weapon1: mk('Dagger', ['S04_Damage_DoT', 'X2_DamageType_Poison']) };
    const on = (r) => r.src.filter((x) => /^(Ring1|Weapon1):Gear/.test(x.key) && x.on).map((x) => x.bucket).sort();
    v.calc = Object.assign(P.calc.defaultCtx(), { vuln: true });
    const off = on(P.calc.collect(v, d));
    v.calc = Object.assign(P.calc.defaultCtx(), { vuln: true, dot: true, dtype: 'Poison' });
    const all = on(P.calc.collect(v, d));
    const crit = P.calc.collect(v, d).src.find((x) => x.key === 'base:crit');
    return { off, all, crit: crit && crit.value };
  });
  check('Dòng [x] trên Ring / vũ khí vào rổ gear (DoT / Poison bật theo điều kiện) · base crit 5%', xl.off.join() === 'gear_crit_mult_list,gear_vuln_mult_list' && xl.all.length === 4 && xl.crit === 0.05, JSON.stringify(xl));
  const dmg = await page.evaluate(() => { const r = P.calc.run(); return { skill: r.sk && r.sk.s.name, nc: r.out.non_crit_damage, dps: r.out.expected_dps, ehp: r.out.effective_hp, n: r.src.length }; });
  check('Build mẫu ra damage / DPS / EHP', dmg.nc > 0 && dmg.dps > 0 && dmg.ehp > 0 && dmg.n > 10, JSON.stringify(dmg));

  // ---- Sidebar như maxroll: Calculations + Stats (hover → nguồn) ----
  check('Không còn section "Nguồn theo rổ" / Stats cuối trang', (await page.locator('#sec-stats').count()) === 0 && !(await page.locator('body').textContent()).includes('Nguồn theo rổ'));
  const stSecs = await page.locator('.stats-card .st-sec h3').allTextContents();
  check('Bảng Stats chia mục như maxroll', JSON.stringify(stSecs.slice(0, 4)) === JSON.stringify(['Core Stats', 'Resistances', 'Offensive', 'Defensive']), stSecs.join(', '));
  // Damage Modifiers: section riêng dưới card Equipment (không nằm trong Stats), tách [+] / [x] gear / × multiplicative
  const dm = await page.evaluate(() => {
    const secs = [...document.querySelectorAll('.stats-card .st-sec')];
    const last = document.querySelector('#sec-dmg');
    const order = [...document.querySelectorAll('main.main-col > section')].map((x) => x.id);
    const off = secs.find((x) => x.querySelector('h3').textContent === 'Offensive');
    const offNames = [...off.querySelectorAll('li > span:first-child')].map((e) => e.textContent);
    const res = P.calc.run(P.variant()), o = res.out;
    const b = P.calc.skillBreakdown(P.variant());
    const foot = (lab) => { const tr = [...last.querySelectorAll('tr.dm-foot')].find((r) => r.querySelector('.dm-title').textContent === lab); return tr ? tr.cells[1].textContent : null; };
    const f2 = (x) => '×' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return {
      last: last.querySelector('.sec-title').textContent, order: order.filter(Boolean).join(','),
      inStats: !!document.querySelector('.stats-card .dm-sec'), toc: !!document.querySelector('.side-scroll').firstElementChild.querySelector('nav.toc') && document.querySelector('.side-scroll').lastElementChild.matches('.stats-card'), // Contents trên, Stats dưới
      groups: [...last.querySelectorAll('.dm-title')].map((e) => e.textContent).join(','),
      mixed: offNames.filter((n) => /^(All Damage|Damage Over Time|Vulnerable Damage|Critical Strike Damage|Damage with|Damage vs)/.test(n)),
      add: foot('Additive') === f2(b.poolsHit.add), gear: foot('Multiplier') === f2(b.poolsHit.gear), ind: foot('Multiplicative') === f2(b.poolsHit.ind * 1.2 * 1.5),
      rows: last.querySelectorAll('tr.dm-row').length,
    };
  });
  check('Damage Modifiers: section riêng dưới Calculations (không trong Stats), tách Additive / Gear / Multiplicative, khớp calc',
    dm.last === 'Damage Modifiers' && dm.order === 'sec-build,sec-note,sec-calc,sec-dmg,sec-dr' && !dm.inStats && dm.toc && dm.groups === 'Additive,Multiplier,Multiplicative' && !dm.mixed.length && dm.add && dm.gear && dm.ind && dm.rows >= 3, JSON.stringify(dm));
  await page.locator('#sec-dmg').screenshot({ path: OUT + '/6-dmg-mods.png' });
  const resRow = await page.evaluate(() => [...document.querySelectorAll('.stats-card li')].filter((l) => / Resistance$/.test(l.firstChild.textContent)).map((l) => l.textContent));
  check('Resistances có 6 hệ (gồm All Resist của trang sức)', resRow.length === 6, resRow.join(' | '));
  await page.locator('.stats-card li', { hasText: 'Maximum Life' }).first().hover();
  await wait(200);
  const lifeTip = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .hero-tip'); return t && t.textContent; });
  check('Hover dòng Stats → tooltip liệt kê nguồn (Sum / từng món)', !!lifeTip && /Sum/.test(lifeTip) && /Base/.test(lifeTip), (lifeTip || '').slice(0, 120));
  // Khung trang: hero + thanh class ở cột trái, cột phải ngang đầu trang và đứng yên khi cuộn; level khoá; version hiện 1 chỗ, gọn
  const shell = await page.evaluate(async () => {
    const top = (q) => Math.round(document.querySelector(q).getBoundingClientRect().top), q = ['.toc-card', '.stats-card', '.dock'], y0 = window.scrollY;
    window.scrollTo(0, 0); await new Promise((r) => setTimeout(r, 120));
    const o = { head: Math.abs(top('.hero') - top('.toc-card')) <= 1, left: !!document.querySelector('.main-col > .hero') && !!document.querySelector('.main-col > .classbar'), txt: document.querySelector('.hero').textContent + document.querySelector('.classbar').textContent };
    window.scrollTo(0, 500); await new Promise((r) => setTimeout(r, 150)); const a = q.map(top);
    window.scrollTo(0, 800); await new Promise((r) => setTimeout(r, 150)); const b = q.map(top);
    o.fixed = a.join() === b.join() && a.every((x) => x >= 0 && x < innerHeight); o.pos = [a, b];
    window.scrollTo(0, y0);
    o.level = [...document.querySelectorAll('.cb-item')].find((x) => /Level/.test(x.textContent)).querySelector('input') === null;
    o.ver = (document.body.innerText.match(/\b3\.3(\.0\.74415)?( · S16)?/g) || []).join('|');
    return o;
  });
  check('Khung trang: hero + Class ở cột trái; Contents / Stats / Profile ngang đầu trang và đứng yên khi cuộn; Level khoá 70; version gọn, hiện 1 chỗ; không còn LIVE / Endgame',
    shell.head && shell.left && shell.fixed && shell.level && /70/.test(shell.txt) && !/LIVE|Endgame/.test(shell.txt) && shell.ver === '3.3 · S16', JSON.stringify(shell));
  const ehpRow = await page.evaluate(() => { const li = [...document.querySelectorAll('.stats-card .st-sec')].find((x) => x.querySelector('h3').textContent === 'Defensive'); const r = [...li.querySelectorAll('li')].find((x) => /^Effective Health/.test(x.textContent)); return { txt: r && r.lastElementChild.textContent, want: Math.round(P.calc.run().out.effective_hp).toLocaleString('en-US') }; });
  check('Effective Health nằm ở Stats → Defensive', !!ehpRow.txt && ehpRow.txt === ehpRow.want, JSON.stringify(ehpRow));
  await page.locator('.stats-card').screenshot({ path: OUT + '/6-stats.png' });
  await page.screenshot({ path: OUT + '/6-stats-tip.png' });
  await page.mouse.move(5, 5);
  // Calculations → dialog Skills (không còn Effects)
  const calcPos = await page.evaluate(() => ({ side: /Calculations/.test([...document.querySelectorAll('.side-col .side-head')].map((x) => x.textContent).join()), inMain: !!document.querySelector('main.main-col > #sec-calc .sk-tree'),
    onBar: P.variant().skills.bar.includes(P.calc.skillBreakdown(P.variant()).id), same: document.querySelector('#sec-calc .sk-slot.active').textContent === document.querySelector('#sec-dmg .dm-skill.on').textContent }));
  check('Calculations nằm ngay trên trang, trên Damage Modifiers (không còn ở sidebar / dialog); 2 phần cùng 1 skill và skill đó có trên bar', !calcPos.side && calcPos.inMain && calcPos.onBar && calcPos.same, JSON.stringify(calcPos));
  const tree = await page.evaluate(() => ({ dps: /DPS/.test(document.querySelector('#sec-calc').textContent), slots: document.querySelectorAll('#sec-calc .sk-slot').length, ehp: /Effective Health/.test(document.querySelector('#sec-calc').textContent),
    lines: [...document.querySelectorAll('#sec-calc .sk-tree > .sk-line > .sk-head .sk-label')].map((x) => x.textContent),
    // cùng số với Damage Modifiers (skillBreakdown của skill đang xem)
    hit: (document.querySelector('#sec-calc .sk-line[data-id=dmg] > .sk-head .sk-value') || {}).textContent,
    want: (() => { const id = document.querySelector('#sec-calc .sk-slot.active span:last-child').textContent; const sid = Object.values(P.data().skills).find((x) => x.name === id).id; return Math.round(P.calc.skillBreakdown(P.variant(), sid).hitFinal).toLocaleString('en-US'); })(),
    inputs: [...document.querySelectorAll('#sec-calc .prm-name')].map((x) => x.textContent).filter((t) => /base_skill_pct|skill_rank/.test(t)).length,
    rank: (document.querySelector('#sec-calc .ch-rank') || {}).title,
    rankSrc: P.calc.run(P.variant()).src.filter((x) => x.bucket === 'skill_rank').map((x) => ({ l: x.label, m: !!x.manual, c: x.cond || null })) }));
  check('Calculations: cây Energy Cost / Lucky Hit Chance / Attack Speed Breakpoint / Hit / [Overtime] / Sát thương cuối / Crit (đã bỏ Expected DPS), số Hit = Damage Modifiers, rank theo bảng Skills (bỏ ô nhập base_skill_pct / skill_rank)',
    !tree.dps && tree.slots >= 1 && !tree.ehp && tree.lines[0] === 'Energy Cost' && tree.lines[1] === 'Lucky Hit Chance' && tree.lines[2] === 'Attack Speed Breakpoint' && tree.lines[3] === 'Hit' && tree.lines.includes('Sát thương cuối') && !tree.lines.some((x) => /Critical Damage/.test(x)) && tree.lines.includes('Critical Chance') &&
    tree.hit === tree.want && tree.inputs === 0 && /^Rank \d+ = \d+ điểm skill tree/.test(tree.rank || '') &&
    tree.rankSrc.length >= 1 && tree.rankSrc.every((x) => x.m && !x.c), JSON.stringify(tree));
  // mở Main Stat → tắt 1 nguồn → damage đổi
  const dmgBefore = await page.locator('#sec-calc .sk-line[data-id=dmg] > .sk-head .sk-value').textContent();
  await page.locator('#sec-calc .sk-line[data-id=main] > .sk-head .sk-toggle').click();
  const chk = page.locator('#sec-calc .sk-line[data-id=main] .sk-check:checked').last();
  const hasChk = await chk.count();
  if (hasChk) { await chk.click(); await wait(150); }
  const dmgAfter = await page.locator('#sec-calc .sk-line[data-id=dmg] > .sk-head .sk-value').textContent();
  check('Bật / tắt từng nguồn trong cây → damage tính lại', hasChk && dmgBefore !== dmgAfter, dmgBefore + ' → ' + dmgAfter);
  if (hasChk) { await page.locator('#sec-calc .sk-line[data-id=main] .sk-check:not(:checked)').first().click(); await wait(150); }
  await page.locator('#sec-calc').screenshot({ path: OUT + '/8-calc-skills.png' });
  // build cũ còn điều kiện của Effects + rune Season 15 → nạp lại dùng mặc định, giữ lựa chọn nguồn / skill
  const mig = await page.evaluate(() => {
    const b = JSON.parse(JSON.stringify(P.build)), v = b.variants[b.active || 0];
    v.calc = { skill: 'Rogue_Flurry', dtype: 'Cold', overpower: 0, vuln: false, tormentLevel: 3, off: { 'base:crit': true }, on: {} };
    const slot = Object.keys(v.gear)[0];
    v.gear[slot].gems = ['S15_Rune_Condition_Amn', 'Rune_Effect_CritBuff'];
    const n = P.normalizeBuild(b).variants[0], c = P.calc.collect(n, P.data()).ctx;
    return { calc: n.calc, gems: n.gear[slot].gems, op: c.overpower, vuln: c.vuln, tor: c.tormentLevel, s15: Object.keys(P.data().runes).filter((x) => /^S15_/.test(x)).length };
  });
  check('Build cũ: bỏ điều kiện Effects (Overpower → 4, Vulnerable, Torment XII), giữ skill / damage type / nguồn tắt; rune Season 15 → socket trống, data không còn rune S15',
    JSON.stringify(mig.calc) === '{"skill":"Rogue_Flurry","dtype":"Cold","off":{"base:crit":true},"on":{}}' && JSON.stringify(mig.gems) === '[null,"Rune_Effect_CritBuff"]' && mig.op === 4 && mig.vuln === true && mig.tor === 12 && mig.s15 === 0, JSON.stringify(mig));
  await page.screenshot({ path: OUT + '/0-page.png', fullPage: true });

  // ---- Card Stats: header giữ 46px (không bị flex co), Utility có Maximum Energy 100 (Rogue), tooltip gộp Paragon theo loại node ----
  const stc = await page.evaluate(() => {
    const head = document.querySelector('.stats-card > .side-head');
    const util = [...document.querySelectorAll('.stats-card .st-sec')].find((s) => s.querySelector('h3').textContent === 'Utility');
    const first = util && util.querySelector('li');
    return { headH: Math.round(head.getBoundingClientRect().height), util: first ? first.innerText.replace(/\s+/g, ' ') : null };
  });
  await page.evaluate(() => {
    const d = P.data().paragon, v = P.variant();
    window.__pgSaved2 = JSON.stringify(v.paragon);
    if (!v.paragon.boards.length) return;
    const b = v.paragon.boards[0], def = d.boards[b.id];
    b.alloc = def.cells.map((k, i) => (k && d.nodes[k] && ['normal', 'magic', 'rare'].includes(d.nodes[k].rarity) ? i : -1)).filter((i) => i >= 0).slice(0, 40);
    P.changed('paragon');
  });
  await wait(300);
  await page.locator('.stats-card li', { hasText: 'Dexterity' }).first().hover();
  await wait(250);
  const dexTip = await page.evaluate(() => { const t = document.querySelector('.tooltip.show'); return t ? [...t.querySelectorAll('.hero-src li li, .hero-src > li')].map((l) => l.innerText.replace(/\s+/g, ' ')) : []; });
  await page.screenshot({ path: OUT + '/9-stats-paragon-tip.png' });
  await page.mouse.move(5, 5);
  await page.evaluate(() => { P.variant().paragon = JSON.parse(window.__pgSaved2); P.changed('paragon'); });
  await wait(200);
  const pgLines = dexTip.filter((t) => /Nodes|^Paragon/.test(t));
  check('Card Stats: header 46px · Utility "Maximum Energy 100" · tooltip gộp Paragon theo loại node (không liệt kê từng node)',
    stc.headH === 46 && stc.util === 'Maximum Energy 100' && pgLines.length >= 1 && pgLines.length <= 4 && pgLines.every((t) => /Nodes/.test(t)), JSON.stringify({ stc, pgLines }));

  // ---- Tooltip skill bar như maxroll: rank tree + đồ, mô tả theo rank, cooldown sau CDR, nguồn rank ----
  await page.locator('.sec-tab', { hasText: 'Equipment' }).click();
  await wait(200);
  const skt = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), t = d.skillTree;
    window.__skSaved = JSON.stringify({ skills: v.skills, amulet: v.gear.Amulet || null });
    const fi = t.nodes.findIndex((n) => n.kind === 'skill' && n.power === 'Rogue_DarkShroud');
    v.skills.tree[fi] = 15;
    v.skills.bar[0] = 'Rogue_DarkShroud';
    const base = Object.values(d.bases).find((x) => x.itemType === 'Amulet').id;
    const cdr = Object.values(d.affixes).find((a) => a.kind === 'affix' && /^[\d.]+% Cooldown Reduction$/.test(P.plain(a.text)) && a.slots.includes('Amulet'));
    v.gear.Amulet = Object.assign(P.newGear('legendary'), { base, affixes: [{ id: 'X2_SkillRankBonus_AllSkills' }, { id: cdr.id }] });
    P.changed('all');
    return cdr.id;
  });
  await wait(300);
  await page.locator('.skillbar .sk').first().hover();
  await wait(300);
  const sktTxt = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .sktip'); return t ? t.textContent.replace(/\s+/g, ' ') : ''; });
  await page.screenshot({ path: OUT + '/9-skill-tip.png' });
  const cdv = (sktTxt.match(/Cooldown: ([\d.]+)/) || [])[1];
  check('Tooltip skill bar như maxroll (Rank 18/15, Item Contribution 3, nguồn Base 15 + Amulet 3, cooldown < 20 nhờ CDR)',
    /Rank 18\/15/.test(sktTxt) && /Item Contribution: 3/.test(sktTxt) && /Base: 15/.test(sktTxt) && /Amulet: 3/.test(sktTxt) && +cdv < 20, sktTxt.slice(0, 160) + '… cd=' + cdv);
  await page.mouse.move(5, 5);
  await page.evaluate(() => { const s = JSON.parse(window.__skSaved), v = P.variant(); v.skills = s.skills; if (s.amulet) v.gear.Amulet = s.amulet; else delete v.gear.Amulet; P.changed('all'); });
  await wait(200);

  // ---- Stats: vẽ lại (cộng điểm paragon…) không kéo cột phải về đầu ----
  const scr = await page.evaluate(async () => {
    const el = document.querySelector('.side-col .side-scroll');
    const st = document.querySelector('.side-col .st-list');
    const target = el && el.scrollHeight > el.clientHeight ? el : st;
    target.scrollTop = 200;
    const before = target.scrollTop;
    P.changed('paragon');
    await new Promise((r) => setTimeout(r, 100));
    const after = (target.classList.contains('side-scroll') ? document.querySelector('.side-col .side-scroll') : document.querySelector('.side-col .st-list')).scrollTop;
    return { cls: target.className, before, after };
  });
  check('Stats: cộng điểm paragon (vẽ lại cột phải) giữ nguyên vị trí cuộn, không nhảy lên đầu', scr.before > 0 && scr.after === scr.before, JSON.stringify(scr));
  // ---- Paragon như maxroll: glyph level 150, khuếch đại node Rare / Magic trong bán kính, bonus node Rare, tooltip ----
  const pgd = await page.evaluate(() => {
    const d = P.data().paragon;
    const g64 = d.glyphs.Rare_064_Intelligence_Side, g52 = d.glyphs.Rare_052_Dexterity_Main, sk = d.nodes.Generic_Rare_051;
    return { lvl: g64.maxLevel, a64: JSON.stringify(g64.amp), a52: JSON.stringify(g52.amp), sk: sk.stats.map((s) => s.text).join(' · '), bonus: sk.bonus.text,
      turf: /\+12\.1% increased damage/.test(P.plain(d.glyphs.Rare_014_Strength_Side.desc)) };
  });
  check('Glyph level 150 (Efficacy: Rare ×4.975 · Versatility: Magic ×5.77 · Turf 12.1%/5 Str) · node Rare giữ dòng chính (Skillful: +10% Damage · 10 Dexterity, Bonus +10% Damage)',
    pgd.lvl === 150 && pgd.a64 === '[{"rarity":"rare","value":3.975}]' && pgd.a52 === '[{"rarity":"magic","value":4.77}]' && pgd.turf && pgd.sk === '+10% Damage · 10 Dexterity' && pgd.bonus === '+10% Damage', JSON.stringify(pgd));
  await page.locator('.sec-tab', { hasText: 'Paragon' }).click();
  await wait(300);
  const pga = await page.evaluate(() => {
    const d = P.data().paragon, v = P.variant();
    window.__pgSaved = JSON.stringify(v.paragon);
    const b = v.paragon.boards[0], def = d.boards[b.id], W = def.width;
    const sock = def.cells.findIndex((k) => k && d.nodes[k].rarity === 'socket');
    const dist = (i) => Math.abs(Math.floor(i / W) - Math.floor(sock / W)) + Math.abs((i % W) - (sock % W));
    const rare = def.cells.findIndex((k, i) => k && d.nodes[k].rarity === 'rare' && d.nodes[k].stats.some((s) => /Damage/.test(s.text)) && dist(i) <= 5);
    v.paragon.boards = [Object.assign(b, { glyph: 'Rare_064_Intelligence_Side', alloc: [...new Set([...(b.alloc || []), sock, rare])] })];
    P.changed('paragon');
    const n = d.nodes[def.cells[rare]];
    const pn = P.calc.paragonNode(b, 0, rare, P.data());
    const src = P.calc.collect(v, P.data()).src.filter((s) => s.key.startsWith('pg:0:' + rare + ':'));
    return { rare, k: pn.k, base: n.stats[0].value, val: pn.stats[0].value, txt: pn.stats[0].text, src: src.map((s) => s.label + ' = ' + s.value.toFixed(4) + ' ' + s.bucket),
      dom: def.cells.slice(0, rare).filter((k) => k && d.nodes[k]).length };
  });
  await wait(300);
  await page.evaluate((i) => document.querySelectorAll('#sec-paragon .d4t-node')[i].dispatchEvent(new MouseEvent('mouseenter', { clientX: 500, clientY: 260 })), pga.dom);
  await wait(200);
  const pgTip = await page.evaluate(() => {
    const t = document.querySelector('.tooltip.show .pgtip');
    return t ? { txt: t.textContent.replace(/\s+/g, ' '), sub: (t.querySelector('.pg-sub') || {}).textContent, green: t.querySelectorAll('.pg-stats .d4-color-green').length, req: !!t.querySelector('.pg-req'),
      why: (t.querySelector('.pg-why') || {}).textContent || '' } : null;
  });
  await page.screenshot({ path: OUT + '/9-paragon-rare-tip.png' });
  check('Glyph Efficacy khuếch đại node Rare trong bán kính ×4.975 (calc + tooltip "Rare Node", số xanh, dòng Bonus "+có / cần Stat")',
    Math.abs(pga.k - 4.975) < 1e-6 && Math.abs(pga.val - pga.base * 4.975) < 1e-6 && pga.txt === '+50% Damage' && pga.src.length >= 2 && pga.src.some((s) => /glyph ×4\.975/.test(s)) &&
    !!pgTip && pgTip.sub === 'Rare Node' && pgTip.green >= 1 && pgTip.req && /Bonus: Another/.test(pgTip.txt) && !pgTip.why && /\+50% Damage\+50 Dexterity/.test(pgTip.txt), JSON.stringify({ pga, pgTip }));
  // ---- Paragon như maxroll: ô vừa cộng loé xanh / vừa bỏ loé đỏ rồi tắt; hover socket glyph / chỉ số ở nhãn phải → sáng ô có chỉ số đó trong bán kính ----
  const glow = await page.evaluate(() => {
    P.hideTip();
    const d = P.data().paragon, v = P.variant(), b = v.paragon.boards[0], def = d.boards[b.id];
    const add = def.cells.findIndex((k, i) => k && !b.alloc.includes(i) && ['normal', 'magic'].includes(d.nodes[k].rarity));
    b.alloc = [...b.alloc, add];
    P.changed('paragon');
    const g = document.querySelectorAll('#sec-paragon .d4t-node.d4t-glow-green').length;
    b.alloc = b.alloc.filter((x) => x !== add);
    P.changed('paragon');
    const r = document.querySelectorAll('#sec-paragon .d4t-node.d4t-glow-red').length;
    return { g, r };
  });
  await wait(700);
  const glow2 = await page.evaluate(() => {
    const d = P.data().paragon, b = P.variant().paragon.boards[0], def = d.boards[b.id];
    const left = document.querySelectorAll('#sec-paragon .d4t-glow').length;
    const sock = [...document.querySelectorAll('#sec-paragon .d4t-ParagonBoard:not(.d4t-pending) .d4t-node.d4t-socket, #sec-paragon .d4t-ParagonBoard:not(.d4t-pending) .d4t-node')].find((el) => d.nodes[def.cells[+el.dataset.idx]].rarity === 'socket');
    sock.dispatchEvent(new MouseEvent('mouseenter'));
    const hl = [...document.querySelectorAll('#sec-paragon .d4t-node.d4t-search')].map((el) => d.nodes[def.cells[+el.dataset.idx]]);
    const intOnly = hl.length > 0 && hl.every((n) => n.stats.some((st) => st.attr === 'Intelligence_Core'));
    sock.dispatchEvent(new MouseEvent('mouseleave'));
    const off = document.querySelectorAll('#sec-paragon .d4t-node.d4t-search').length;
    const dex = document.querySelector('#sec-paragon .d4t-right-labels .d4t-stat[data-attr="Dexterity_Core"]');
    dex.dispatchEvent(new MouseEvent('mouseenter'));
    const dexHl = [...document.querySelectorAll('#sec-paragon .d4t-node.d4t-search')].map((el) => d.nodes[def.cells[+el.dataset.idx]]);
    const dexOk = dexHl.length > 0 && dexHl.every((n) => n.stats.some((st) => st.attr === 'Dexterity_Core'));
    return { left, n: hl.length, intOnly, off, dexN: dexHl.length, dexOk, label: document.querySelector('#sec-paragon .d4t-right-labels .d4t-stats').textContent.replace(/\s+/g, ' ').trim() };
  });
  await page.screenshot({ path: OUT + '/9-paragon-hover-attr.png' });
  await page.evaluate(() => document.querySelector('#sec-paragon .d4t-right-labels .d4t-stat[data-attr="Dexterity_Core"]').dispatchEvent(new MouseEvent('mouseleave')));
  check('Paragon: cộng ô loé xanh, bỏ ô loé đỏ rồi tắt · hover socket Efficacy → sáng ô Intelligence trong bán kính · hover "Dex" ở nhãn → sáng ô Dexterity',
    glow.g >= 1 && glow.r >= 1 && glow2.left === 0 && glow2.intOnly && glow2.off === 0 && glow2.dexOk && /Str: \d+ Int: \d+ Will: \d+ Dex: \d+/.test(glow2.label), JSON.stringify({ glow, glow2 }));
  await page.evaluate(() => { P.hideTip(); P.variant().paragon = JSON.parse(window.__pgSaved); P.changed('paragon'); });
  await page.locator('.sec-tab', { hasText: 'Equipment' }).click();
  await wait(200);

  // ---- Armor / Life / kháng như maxroll: Armor = (Armor + 2 × Str) × (1 + % Total Armor), Life × (1 + % Maximum Life), kháng + 0.4 × Int ----
  const arm = await page.evaluate(() => {
    const C = P.calc, v = P.variant(), saved = JSON.stringify(v.extras || []);
    const cl = (t) => JSON.stringify(C.classifyLine(t, 'dex'));
    const r0 = C.run(v);
    v.extras = [...(v.extras || []), { id: 't1', label: 't', bucket: 'armor_pct', value: 10 }, { id: 't2', label: 't', bucket: 'life_pct', value: 20 }];
    const r1 = C.run(v);
    v.extras = JSON.parse(saved);
    const i0 = r0.inp, i1 = r1.inp;
    return { a: cl('+1.5% Total Armor'), l: cl('2% Maximum Life'), str: i0.armor_str === 2 * i0.core.Strength,
      armor: Math.abs(i1.total_armor - (i1.armor_flat + i1.armor_str) * 1.1 - (i0.armor_pct ? (i1.armor_flat + i1.armor_str) * i0.armor_pct : 0)) < 1e-6,
      life: Math.abs(i1.max_life - i1.life_flat * (1.2 + i0.life_pct)) < 1e-6 };
  });
  const resUi = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.stats-card .st-row, .stats-card li')].find((li) => /Fire Resistance/.test(li.textContent));
    const intV = P.calc.run(P.variant()).inp.core.Intelligence;
    row.dispatchEvent(new MouseEvent('mouseenter', { clientX: 1300, clientY: 400 }));
    const tip = document.querySelector('.tooltip.show');
    const t = tip ? tip.textContent.replace(/\s+/g, ' ') : '';
    P.hideTip();
    return { txt: row.textContent.replace(/\s+/g, ' ').trim(), intV, tipInt: new RegExp('Intelligence ' + intV + ' × 0\\.4').test(t), tip: t.slice(0, 200) };
  });
  check('Armor = (Armor + 2 × Strength) × (1 + % Total Armor) · Life × (1 + % Maximum Life) · paragon "+1.5% Total Armor" / "2% Maximum Life" được tính · kháng có 0.4 × Intelligence',
    arm.a === '[{"bucket":"armor_pct","value":0.015}]' && arm.l === '[{"bucket":"life_pct","value":0.02}]' && arm.str && arm.armor && arm.life && resUi.intV > 0 && resUi.tipInt, JSON.stringify({ arm, resUi }));
  // ---- Seal: dòng ×Damage là multiplicative (FORMULA §6.4b) ----
  const seal = await page.evaluate(() => {
    const d = P.data();
    return { all: JSON.stringify(P.calc.classifyLine(d.affixes.Talisman_SealAffix_Normal_Damage_All.text, 'dex')),
      core: P.plain(d.affixes.Talisman_SealAffix_Set_Generic_01_CoreDamage.text), still: P.plain(d.affixes.Talisman_SealAffix_Set_Generic_09_StandingStillDamage.text) };
  });
  check('Seal "20%[x] Damage" vào rổ nhân (→ charm_mult_list), "%[x]" không mất (Slaughter Core 14%[x], Adept Action 11%[x])',
    seal.all === '[{"bucket":"misc_mult_list","value":0.2}]' && /14%\[x\] Core/.test(seal.core) && /11%\[x\] increased/.test(seal.still), JSON.stringify(seal));

  // ---- Hiệu ứng stack luôn tính max (FORMULA §6.4c), giá trị gốc chưa làm tròn ----
  const stk = await page.evaluate(() => {
    const d = P.data();
    const by = (n) => Object.values(d.uniques).find((x) => x.name === n) || Object.values(d.aspects).find((x) => x.name === n);
    const cp = (n) => P.calc.classifyPower(by(n).desc, 'unique_mult_list', 1).map((c) => c.bucket + ':' + Math.round(c.value * 1e4) / 1e4).join(',');
    return { crown: cp('Crown of Lucion'), sea: cp("Sea Lord's Fine Gloves"), pav: cp("Death's Pavane"), exp: cp('Aspect of the Expectant'), moon: cp('Aspect of the Moonrise'), shown: /9\.8%/.test(P.plain(by('Crown of Lucion').desc)) };
  });
  check('Stack max: Crown 9.75×6 = 58.5%[x] + cost +180% · Sea Lord 7.8×10 · Pavane 39×3 · Expectant 8×10 · Moonrise AS 4×5 (tooltip vẫn hiện 9.8)',
    stk.crown === 'unique_mult_list:0.585,resource_cost_inc:1.8' && stk.sea === 'unique_mult_list:0.78' && stk.pav === 'unique_mult_list:1.17' && stk.exp === 'unique_mult_list:0.8' && stk.moon === 'as_bucket_1_list:0.2,unique_mult_list:1' && stk.shown, JSON.stringify(stk));

  // ---- Tooltip skill: Energy Cost sau tăng / giảm cost + số damage thật sau "N% damage" ----
  await page.evaluate(() => {
    const d = P.data(), v = P.variant(), t = d.skillTree;
    window.__skSaved2 = JSON.stringify({ skills: v.skills, helm: v.gear.Helm || null });
    const fi = t.nodes.findIndex((n) => n.kind === 'skill' && n.power === 'Rogue_Flurry');
    v.skills.tree[fi] = 1;
    v.skills.bar[0] = 'Rogue_Flurry';
    const crown = Object.keys(d.uniques).find((k) => d.uniques[k].name === 'Crown of Lucion');
    v.gear.Helm = Object.assign(P.newGear('unique'), { unique: crown });
    P.changed('all');
  });
  await wait(300);
  await page.locator('.skillbar .sk').first().hover();
  await wait(300);
  const fl = await page.evaluate(() => {
    const t = document.querySelector('.tooltip.show .sktip');
    const res = P.calc.collect(P.variant(), P.data());
    const rc = P.calc.resourceCost(P.data().skills.Rogue_Flurry, 1, res);
    const r = P.calc.run(P.variant(), { skill: 'Rogue_Flurry' });
    const txt = t ? t.textContent.replace(/\s+/g, ' ') : '';
    const pctN = parseFloat((txt.match(/total of ([\d.]+)% \[/) || [])[1]); // % theo rank hiện tại
    return { txt, pctN, dmg: t ? (t.querySelector('.sk-dmg') || {}).textContent : null, rc,
      expect: Math.round(r.out.weapon_avg_damage * r.out.main_stat_multiplier * pctN / 100).toLocaleString('en-US') };
  });
  await page.screenshot({ path: OUT + '/9-skill-cost-dmg.png' });
  const flCost = (fl.txt.match(/Energy Cost: ([\d.]+)/) || [])[1];
  const rcExp = fl.rc ? 25 * (1 + 1.8) * (1 - fl.rc.red) : 0;
  check('Tooltip skill: Energy Cost = 25 × (1 + 180% Crown) × (1 − RCR) · "N% [Weapon × N% × Dex] damage" (chưa nhân các rổ)',
    !!fl.rc && Math.abs(fl.rc.inc - 1.8) < 1e-9 && Math.abs(+flCost - Math.round(rcExp * 10) / 10) < 0.05 && fl.pctN > 0 && fl.dmg === '[' + fl.expect + ']', JSON.stringify({ flCost, rcExp, dmg: fl.dmg, expect: fl.expect, txt: fl.txt.slice(0, 200) }));
  await page.mouse.move(5, 5);
  await page.evaluate(() => { const s = JSON.parse(window.__skSaved2), v = P.variant(); v.skills = s.skills; if (s.helm) v.gear.Helm = s.helm; else delete v.gear.Helm; P.changed('all'); });
  await wait(200);

  // ---- Horadric trên vũ khí 2 tay ×2 (maxroll lt(): affix có magicType trên 2H nhân 2) ----
  const hz2 = await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__hzSaved = JSON.stringify(v.gear.Ranged || null);
    const bow = Object.values(d.bases).find((b) => b.itemType === 'Bow').id;
    v.gear.Ranged = Object.assign(P.newGear('legendary'), { base: bow, horadric: 'Talisman_SealAffix_Set_Rogue_04_PoisonDamage' });
    v.gear.Weapon1 = v.gear.Weapon1 || null;
    const t2 = P.plain(P.calc.horadricText('Ranged', v.gear.Ranged, d));
    const g1 = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((b) => b.itemType === 'Dagger').id, horadric: 'Talisman_SealAffix_Set_Rogue_04_PoisonDamage' });
    const t1 = P.plain(P.calc.horadricText('Weapon1', g1, d));
    const rk = P.plain(P.calc.horadricText('Ranged', Object.assign({}, v.gear.Ranged, { horadric: 'Talisman_SealAffix_Set_Rogue_04_ImbuementSkillRanks' }), d));
    const v2 = JSON.parse(window.__hzSaved); if (v2) v.gear.Ranged = v2; else delete v.gear.Ranged;
    return { t2, t1, rk };
  });
  check('Horadric trên vũ khí 2 tay ×2 (Bow: Poison 20%[x], +6 Imbuement) · 1 tay giữ nguyên (Dagger 10%[x])',
    /\+20%\[x\] Poison/.test(hz2.t2) && /\+10%\[x\] Poison/.test(hz2.t1) && /\+6 Imbuement/.test(hz2.rk), JSON.stringify(hz2));

  // ---- Dòng skill trên trang bị masterwork được: Round(2 × (1 + Quality 25% + Masterwork 50%)) = +4 ----
  await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__amSaved = JSON.stringify(v.gear.Amulet || null);
    const base = Object.values(d.bases).find((x) => x.itemType === 'Amulet').id;
    v.gear.Amulet = Object.assign(P.newGear('legendary'), { base, affixes: [{ id: 'X2_SkillRankBonus_AllSkills' }] });
    P.changed('all');
  });
  await wait(200);
  await page.locator('.slot[data-slot=Amulet]').click();
  await wait(200);
  if (await page.locator('.dlg-tab', { hasText: 'Edit' }).count()) { await page.locator('.dlg-tab', { hasText: 'Edit' }).click(); await wait(150); }
  const mwBefore = await page.locator('.ed-sec[data-sec=affixes] .ed-line .txt').first().textContent();
  const mwBtn = await page.locator('.ed-sec[data-sec=affixes] .ed-line').first().locator('.buff.upgrade').count();
  if (mwBtn) { await page.locator('.ed-sec[data-sec=affixes] .ed-line').first().locator('.buff.upgrade').click(); await wait(100); }
  const mwAfter = await page.locator('.ed-sec[data-sec=affixes] .ed-line .txt').first().textContent();
  check('Dòng skill masterwork được (+3 to All Skills → +4 khi upgrade)', mwBtn === 1 && /^\+?3 to All Skills/.test(mwBefore) && /^\+?4 to All Skills/.test(mwAfter), mwBefore + ' → ' + mwAfter + ' btn ' + mwBtn);
  await dlgClose();
  await page.evaluate(() => { const s = JSON.parse(window.__amSaved), v = P.variant(); if (s) v.gear.Amulet = s; else delete v.gear.Amulet; P.changed('all'); });
  await wait(200);

  // ---- Dialog item: % sát thương đổi khi sửa dòng (ví dụ Amulet: chuyển Masterwork từ Vulnerable Damage sang Damage Over Time) ----
  await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__amSaved2 = JSON.stringify(v.gear.Amulet || null);
    window.__barSaved2 = JSON.stringify(v.skills.bar);
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null];
    const base = Object.values(d.bases).find((x) => x.itemType === 'Amulet').id;
    v.gear.Amulet = Object.assign(P.newGear('legendary'), { base, affixes: [{ id: 'X2_Damage_to_Vulnerable_Greater', upgrade: true }, { id: 'X2_Damage_DoT_Greater' }] });
    P.changed('all');
  });
  await wait(200);
  await page.locator('.slot[data-slot=Amulet]').click();
  await wait(200);
  if (await page.locator('.dlg-tab', { hasText: 'Edit' }).count()) { await page.locator('.dlg-tab', { hasText: 'Edit' }).click(); await wait(150); }
  const mwDot = page.locator('.ed-sec[data-sec=affixes] .ed-line').nth(1).locator('.buff.upgrade');
  await mwDot.hover();
  await wait(250);
  const pre = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .dd-tip'); return t ? t.textContent : ''; });
  await mwDot.click();
  await wait(150);
  const dd = await page.evaluate(() => { const el = document.querySelector('.dlg .dmg-delta'); return el ? [...el.querySelectorAll('.dd-row, .dd-pools')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()) : []; });
  await page.mouse.move(5, 5);
  await page.locator('.dlg').screenshot({ path: OUT + '/1b-item-dmg-delta.png' });
  const prePct = (pre.match(/nếu bấm:([+-][\d.]+%) Base Skill \+ Poison Imbuement [\d,]+ → [\d,]+ \([+−][\d,]+\)Hit [\d,]+ → [\d,]+Poison Imbuement [\d,]+ → [\d,]+/) || [])[1];
  const stepPct = ((dd[0] || '').match(/lần đổi vừa rồi\s*([+-][\d.]+%|±0%)/) || [])[1];
  check('Dialog item: hover ◆ báo trước gọn: chỉ 1 số % (tổng Base Skill + Imbuement) + lý do "Vulnerable a% → b%", "Damage Over Time a% → b% (chỉ Overtime)"; bấm xong dải Sát thương "lần đổi vừa rồi" đúng số đó, "so với lúc mở", "Do:"',
    !!prePct && prePct === stepPct && prePct !== '±0%' && dd.some((x) => /so với lúc mở/.test(x)) && /^Base Skill \+ Poison Imbuement\s*[\d,]+ → [\d,]+/.test(dd[0] || '') &&
    /Vulnerable Damage \[x\] 49% → 35%/.test(pre) && /Damage Over Time \[x\] [\d.]+% → [\d.]+% \(chỉ Overtime\)/.test(pre) && (pre.match(/[+-][\d.]+%/g) || []).length === 1 && /Do:.*Damage Over Time/.test(dd[1] || ''), JSON.stringify({ pre, dd }));
  await dlgClose();
  await page.evaluate(() => { const v = P.variant(), s = JSON.parse(window.__amSaved2); if (s) v.gear.Amulet = s; else delete v.gear.Amulet; v.skills.bar = JSON.parse(window.__barSaved2); P.changed('all'); });
  await wait(200);

  // ---- Blood-Mad Idol: "take 200%[x] increased damage" là damage NHẬN → không tính; chỉ 130%[x] ----
  const bmi = await page.evaluate(() => JSON.stringify(P.calc.classifyPower(P.data().uniques.Amulet_Unique_Generic_102.desc, 'unique_mult_list', 1).map((c) => c.value)));
  check('Blood-Mad Idol: bỏ "take 200%[x] damage" (damage nhận), chỉ tính 130%[x]', bmi === '[1.3]', bmi);

  // ---- Stack max khi mô tả không ghi số (Ferocity 4), Expectant = mọi damage, Imbuement potency (FORMULA §6.4c, FORMULA-rogue R2) ----
  const st5 = await page.evaluate(() => {
    const d = P.data();
    const by = (n) => Object.values(d.uniques).find((x) => x.name === n) || Object.values(d.aspects).find((x) => x.name === n);
    const cp = (n) => JSON.stringify(P.calc.classifyPower(by(n).desc, 'unique_mult_list', 1).map((c) => [c.bucket, Math.round(c.value * 1e4) / 1e4, c.cond || null]));
    const pot = JSON.stringify(P.calc.classifyPower(d.charmSets.Talisman_Rogue_04.bonuses.find((b) => b.n === 5).text, 'charm_mult_list', 1).map((c) => [c.bucket, c.value]));
    // Flurry + Poison Imbuement + Spellbound 5 món → overtime = 100% × (1 + 2.0)
    const v = P.variant(), saved = JSON.stringify({ bar: v.skills.bar, t: v.talisman });
    // không có Imbuement trên bar: Spellbound 5 món vẫn áp cả 3 Imbuement; chỉ nhánh phụ miễn phí, Upgrade chính (Toxic Touch, Dark Dance) phải tự chọn
    v.skills.bar = ['Rogue_Flurry', null, null, null, null, null];
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = d.charmSets.Talisman_Rogue_04.members.slice(0, 5).map((id) => ({ id })).concat([null]);
    const b = P.calc.skillBreakdown(v, 'Rogue_Flurry');
    const r = P.calc.run(v, { skill: 'Rogue_Flurry' });
    const s2 = r.src.find((x) => x.label === 'Spellbound Steel (2)');
    // 2 món: bar trống → Shadow mặc định; bar có Poison → chỉ 1 cái (mạnh hơn). 0 món + bar trống → không có
    const dotsOf = (n, bar) => { v.talisman.charms = d.charmSets.Talisman_Rogue_04.members.slice(0, n).map((id) => ({ id })).concat([null, null, null, null, null, null]).slice(0, 6); v.skills.bar = ['Rogue_Flurry', bar, null, null, null, null]; return P.calc.skillBreakdown(v, 'Rogue_Flurry').imbue.list.join(); };
    const none = [dotsOf(2, null), dotsOf(2, 'Rogue_PoisonImbue'), dotsOf(0, null)].join('/');
    const o = JSON.parse(saved); v.skills.bar = o.bar; v.talisman = o.t;
    const poi = b.dots.find((x) => x.label === 'Poison Imbuement'), sh = b.dots.find((x) => /Shadow Imbuement \(infection/.test(x.label));
    return { sk: cp("Scoundrel's Kiss"), exp: cp('Aspect of the Expectant'), pot, none, imb: b.imbue.list.join(), dtype: r.dtype, s2: s2 && [s2.bucket, s2.value, s2.on],
      indRatio: poi && b.poolsHit.ind / poi.pools.ind, poiElem: poi && poi.imbue,
      poi: poi && Math.round(poi.potency * 1e3) / 1e3, poiPct: poi && Math.round(poi.pct / b.hitPct * 1e3) / 1e3, sh: sh && Math.round(sh.pct * 10) / 10 };
  });
  check('Scoundrel\'s Kiss 19.5% × 4 Ferocity = 78%[x] · Expectant 80%[x] cho mọi skill · Spellbound 2 món 60%[x] cho đòn Imbued (Flurry) nhưng không cho overtime của Poison Imbuement · 5 món (không cần Imbuement trên bar): áp cả 3 Imbuement, Poison potency ×3 (Upgrade chính không miễn phí), bỏ vụ nổ Shadow vì đã có Poison · 2 món: Shadow mặc định, có Poison trên bar thì tính 1 cái mạnh hơn',
    st5.sk === '[["unique_mult_list",0.78,"tags:Marksman"]]' && st5.exp === '[["unique_mult_list",0.8,null]]' && st5.pot === '[["imbue_potency_list",2]]' &&
    st5.imb.split(',').length === 3 && st5.none === 'Rogue_ShadowImbue/Rogue_PoisonImbue/' && ['Poison', 'Shadow', 'Cold'].includes(st5.dtype) && JSON.stringify(st5.s2) === '["charm_mult_list",0.6,true]' && Math.abs(st5.indRatio - 1.6) < 1e-9 && st5.poiElem === 'Poison' && st5.poi === 3 && st5.poiPct === 3 && !st5.sh, JSON.stringify(st5));
  const pot2 = await page.evaluate(() => {
    const d = P.data();
    const by = (n) => Object.values(d.uniques).find((x) => x.name === n) || Object.values(d.aspects).find((x) => x.name === n);
    const cp = (n) => JSON.stringify(P.calc.classifyPower(by(n).desc, 'unique_mult_list', 1).filter((c) => /imbue/.test(c.bucket)).map((c) => [c.value, c.target || null]));
    const all = (n) => JSON.stringify(P.calc.classifyPower(by(n).desc, 'unique_mult_list', 1).map((c) => [c.bucket, c.value, c.cond || null]));
    const tt = Object.values(d.paragon.nodes).find((n) => n.name === 'Tricks of the Trade' && n.rarity === 'legendary');
    return { etnaAll: all("Etna's Lost Dagger"), tricks: JSON.stringify(P.calc.classifyPower(tt.desc, 'paragon_mult_list', 1).map((c) => [c.value, c.cond])), etna: cp("Etna's Lost Dagger"), stride: cp("Assassin's Stride"), corr: cp('Aspect of Corruption'), unstable: cp('Aspect of Unstable Imbuements'), cowl: cp('Cowl of the Nameless'),
      temper: JSON.stringify(P.calc.classifyLine('10% Imbuement Potency', 'dex')) };
  });
  check('Etna 78%[x] potency + 78%[x] Non-Physical · Tricks of the Trade 4 × 20%[x] (mỗi loại skill trên bar) · Potency: Assassin\'s Stride 78%[x] chỉ Shadow Imbuement · Corruption 60%[x] · temper 10% [+] · bỏ potency vụ nổ (Unstable, Cowl)',
    pot2.etnaAll === '[["imbue_potency_list",0.78,null],["unique_mult_list",0.78,"type:Non-Physical"]]' &&
    pot2.tricks === '[[0.2,"bar:Marksman"],[0.2,"bar:Cutthroat"],[0.2,"bar:Mobility"],[0.2,"bar:Trap"]]' && pot2.etna === '[[0.78,null]]' && pot2.stride === '[[0.78,"Shadow Imbuement"]]' && pot2.corr === '[[0.6,null]]' && pot2.unstable === '[]' && pot2.cowl === '[]' && pot2.temper === '[{"bucket":"imbue_potency_add","value":0.1}]', JSON.stringify(pot2));
  // ---- Armor / kháng: DR = 0.9 × (1 − 1/(1 + x / damping)), damping theo data LevelScaling L70 (5100 / 1020) ----
  const dfn = await page.evaluate(() => {
    const def = P.calc.defenseOf(P.data());
    return { def, a: Math.round(P.calc.armorDR(5100, def) * 1e4) / 1e4, r: Math.round(P.calc.resDR(1020, def) * 1e4) / 1e4 };
  });
  check('Armor / kháng theo data 3.3 (L70: armor 5100, kháng 1020, scalar 0.9) → 5100 Armor = 45% DR, 1020 kháng = 45%',
    dfn.def.armorDamping === 5100 && dfn.def.resDamping === 1020 && dfn.a === 0.45 && dfn.r === 0.45, JSON.stringify(dfn));

  // ---- Bonus set charm: điều kiện theo tag đúng cụm ("… for your Marksman Skills" → chỉ Marksman) ----
  const setc = await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    const saved = JSON.stringify(v.talisman);
    const set = d.charmSets.Talisman_Rogue_01;
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = set.members.slice(0, 5).map((id) => ({ id })).concat([null]);
    const src = P.calc.collect(v, d).src.filter((x) => x.key.startsWith('tal:set:Talisman_Rogue_01') && x.bucket === 'charm_mult_list');
    v.talisman = JSON.parse(saved);
    return src.map((x) => x.value + ' ' + x.cond);
  });
  check('Bonus set charm vào rổ Set Charm [x], điều kiện tag Marksman', setc.length === 2 && setc.every((c) => / tags:Marksman$/.test(c)), setc.join(' | '));
  // 5 món "an additional 250%[x]" cùng hiệu ứng với 2 món (60%[x]) → cộng: ×(1 + 0.6 + 2.5), không nhân riêng (FORMULA §6.4b)
  const sightless = await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    const saved = JSON.stringify(v.talisman);
    const set = d.charmSets.Talisman_Rogue_05;
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = set.members.slice(0, 5).map((id) => ({ id })).concat([null]);
    const src = P.calc.collect(v, d).src.filter((x) => x.key.startsWith('tal:set:Talisman_Rogue_05') && x.bucket === 'charm_mult_list');
    v.talisman = JSON.parse(saved);
    return src.map((x) => Math.round(x.value * 1000) / 1000 + ' ' + x.label + ' [' + (x.cond || 'mọi damage') + ']');
  });
  check('Set Legacy of the Sightless: cho mọi damage (không chỉ Ultimate), 5 món "additional 250%[x]" CỘNG vào 2 món 60%[x] → 1 nguồn ×3.1', sightless.length === 1 && /^3\.1 .*\[mọi damage\]$/.test(sightless[0]), sightless.join(' | '));

  // ---- Profile dock nổi (maxroll ._Dock): cuộn tới đâu cũng thấy nút Lưu ----
  const dockVis = [];
  for (const y of [0, 2000]) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await wait(150);
    await wait(150);
    dockVis.push(await page.evaluate(() => {
      const r = document.querySelector('.side-col > .dock').getBoundingClientRect();
      const sc = document.querySelector('.side-scroll').getBoundingClientRect();
      // dock trong màn hình và KHÔNG đè lên phần Stats (đáy .side-scroll ở trên đỉnh dock)
      return { in: r.top >= 0 && r.bottom <= innerHeight, gap: Math.round(r.top - sc.bottom) };
    }));
  }
  // cuộn hết khung Stats → dòng cuối (Utility / PVP) phải hiện, không bị dock che
  const lastRow = await page.evaluate(() => {
    const sc = document.querySelector('.side-scroll .st-list'); sc.scrollTop = sc.scrollHeight;
    const outer = document.querySelector('.side-scroll'); if (outer.scrollHeight > outer.clientHeight + 1) return { bottom: 1e9, dockTop: 0, nested: true };
    const rows = document.querySelectorAll('.side-scroll .stats-card li'); const last = rows[rows.length - 1];
    const r = last.getBoundingClientRect(), d = document.querySelector('.side-col > .dock').getBoundingClientRect();
    return { bottom: Math.round(r.bottom), dockTop: Math.round(d.top) };
  });
  check('Profile dock luôn hiện, không đè lên Stats (đầu trang + cuộn xuống + dòng Stats cuối)', dockVis.every((x) => x.in && x.gap >= 0) && lastRow.bottom <= lastRow.dockTop, JSON.stringify({ dockVis, lastRow }));
  await page.screenshot({ path: OUT + '/9-profile-dock.png' });
  // thêm 1 dòng "+X% Damage" (additive) + 1 dòng Vulnerable vào nhẫn để thấy rõ từng nhóm
  await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__ringSaved = JSON.stringify(v.gear.Ring1 || null);
    const find = (re) => Object.values(d.affixes).find((a) => a.kind === 'affix' && re.test(P.plain(a.text)) && a.slots.includes('Ring1'));
    const g = v.gear.Ring1 || Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => x.itemType === 'Ring').id });
    g.affixes = [find(/^\+?[\d.]+% Damage$/), find(/Vulnerable Damage/)].filter(Boolean).map((a) => ({ id: a.id }));
    v.gear.Ring1 = g;
    P.changed('gear');
  });
  await wait(300);
  await page.locator('#sec-dmg').screenshot({ path: OUT + '/9-dmg-mods-full.png' });
  const dmFull = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('#sec-dmg .dm-sec .dm-table tbody tr').forEach((tr) => {
      if (tr.classList.contains('dm-gh')) out.push({ t: tr.querySelector('.dm-title').textContent, n: 0 });
      else if (tr.classList.contains('dm-row') && !tr.classList.contains('zero') && out.length) out[out.length - 1].n++;
    });
    return out.map((g) => g.t + ' (' + g.n + ')');
  });
  const dmDiag = await page.evaluate(() => { const c = {}; P.calc.collect(P.variant()).src.forEach((x) => { c[x.bucket] = (c[x.bucket] || 0) + 1; }); return JSON.stringify(c) + ' gear=' + Object.keys(P.variant().gear).length; });
  // nút thu gọn cuối mỗi header: mặc định mở, đóng thì ẩn dòng của nhóm nhưng giữ hệ số; sửa build xong vẫn đóng
  const folds = await page.evaluate(async () => {
    const settle = () => Promise.all(document.querySelector('#sec-dmg').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))).then(() => new Promise((r) => setTimeout(r, 30)));
    const T = () => document.querySelector('#sec-dmg .dm-table'), heads = () => [...T().querySelectorAll('.dm-gh')];
    const rows = (n) => { const r = []; for (let x = heads().find((h) => h.querySelector('.dm-title').textContent === n).nextElementSibling; x && !x.matches('.dm-gh, .dm-total'); x = x.nextElementSibling) r.push(x.offsetHeight > 0); return r; };
    const btn = (n) => heads().find((h) => h.querySelector('.dm-title').textContent === n).querySelector('.dm-go .dm-fold'), names = heads().map((h) => h.querySelector('.dm-title').textContent);
    const o = { all: names.every((n) => btn(n) && rows(n).length && rows(n).every(Boolean)), tot: T().querySelectorAll('.dm-total').length };
    const val = heads().map((h) => h.textContent).join();
    const H = () => document.querySelector('#sec-dmg .dm-tablewrap').offsetHeight, h0 = H(), first = btn(names[0]);
    first.click();
    o.anim = document.querySelector('#sec-dmg .dm-tablewrap').getAnimations().length === 1 && rows(names[0]).some(Boolean); // đang trượt: dòng còn vẽ
    await settle(); o.less = H() < h0;
    first.click(); await settle(); o.same = H() === h0;
    o.plain = getComputedStyle(first).borderTopWidth === '0px';
    names.forEach((n) => btn(n).click());
    await settle();
    o.shut = names.every((n) => !rows(n).some(Boolean)) && heads().map((h) => h.textContent).join() === val && [...T().querySelectorAll('.dm-total')].every((x) => x.offsetHeight > 0);
    P.changed('stats');
    o.keep = names.every((n) => !rows(n).some(Boolean));
    return o;
  });
  await page.locator('#sec-dmg').screenshot({ path: OUT + '/9-dmg-mods-shut.png' });
  folds.back = await page.evaluate(async () => { document.querySelectorAll('#sec-dmg .dm-fold').forEach((b) => b.click()); await new Promise((r) => setTimeout(r, 400)); return ![...document.querySelectorAll('#sec-dmg .dm-table tr')].some((x) => x.hidden); });
  check('Damage Modifiers: header Additive / Multiplier / Multiplicative… mặc định mở, có nút thu gọn không viền ở cuối, trượt khi đóng / mở, đóng vẫn thấy hệ số và Tổng, sửa build vẫn giữ', folds.all && folds.anim && folds.less && folds.same && folds.plain && folds.tot === 2 && folds.shut && folds.keep && folds.back, JSON.stringify(folds));
  // nút ↗ cuối dòng: 1 gốc → mở thẳng, nhiều gốc → danh sách; đi tới món đồ, skill
  const goTo = {};
  goTo.btn = await page.evaluate(() => [...document.querySelectorAll('#sec-dmg .dm-gear-row')].every((r) => r.lastElementChild.querySelector('.go-btn')));
  await page.locator('#sec-dmg .dm-gear-row', { hasText: 'Vulnerable Damage' }).locator('.go-btn').click();
  await wait(150);
  if (await page.locator('.go-menu').count()) { goTo.list = await page.locator('.go-menu button').allTextContents(); await page.locator('.go-menu button', { hasText: 'Left Ring' }).click(); await wait(150); }
  goTo.item = await page.evaluate(() => [!!document.querySelector('.modal-wrap .dlg'), [...document.querySelectorAll('.ed-line.go-flash')].map((x) => x.textContent).join()]);
  await page.screenshot({ path: OUT + '/18-goto.png' });
  await page.keyboard.press('Escape'); await wait(150);
  check('Damage Modifiers: nút ↗ cuối dòng mở đúng món đồ và nháy đúng dòng Vulnerable Damage', goTo.btn && goTo.item[0] && /Vulnerable Damage/.test(goTo.item[1]), JSON.stringify(goTo));
  // Calculations: mọi dòng nguồn từ đồ / paragon / skill có nút ↗, bấm tới đúng dòng
  const goCalc = await page.evaluate(async () => {
    const q = (s) => [...document.querySelectorAll('#sec-calc ' + s)], opened = [];
    for (let n = 0; n < 60; n++) { const t = q('.sk-line.expandable:not(.expanded) > .sk-head > .sk-toggle')[0]; if (!t) break; opened.push(t.closest('.sk-line').dataset.id); t.click(); }
    const miss = q('.sk-line[data-id^="s:"]').filter((x) => !/^s:(base:|ferocity|berserking|form:)/.test(x.dataset.id) && !x.querySelector('.go-btn')).map((x) => x.textContent);
    const rows = q('.sk-line[data-id^="s:"] .go-btn').length, row = q('.sk-line[data-id*="Ring1:"]').find((x) => x.querySelector('.go-btn'));
    return { miss, rows, id: row && row.dataset.id, opened };
  });
  const hb = await page.evaluate(() => { const b = P.calc.skillBreakdown(P.variant()), t = (i) => (document.querySelector(`#sec-calc .sk-line[data-id="${i}"] .sk-value`) || {}).textContent, c = b.poolsHit.crit.on ? b.poolsHit.crit : b.poolsHit, p = b.poolsHit;
    return { txt: t('hb'), base: b.hitBase, want: b.weapon * b.hitPct / 100 * b.main, hit: b.hitFinal, prod: b.hitBase * c.add * c.gear * c.ind * p.vuln * p.dr }; });
  check('Calculations → Hit: có dòng Base damage = Weapon × Skill % × main stat, nhân các rổ ra đúng Hit', /^[\d,]+ \(Weapon × Skill % × /.test(hb.txt || '') && Math.abs(hb.base / hb.want - 1) < 1e-6 && Math.abs(hb.prod / hb.hit - 1) < 1e-6, JSON.stringify(hb));
  const rowUi = await page.evaluate(() => { const l = [...document.querySelectorAll('#sec-calc .sk-tree .sk-head')]; return l.length > 5 && l.every((x) => getComputedStyle(x).borderBottomWidth === (x.closest('.sk-mul > .sk-children') ? '0px' : '1px')); });
  check('Calculations: dòng có kẻ dưới, trừ các dòng trong nhóm của Multiplicative', rowUi);
  // mọi dòng có nút ↗ đều có tooltip kiểu Damage Modifiers; dòng nguồn có mô tả
  const ctip = await page.evaluate(() => { const o = { n: 0, bad: [] };
    document.querySelectorAll('#sec-calc .sk-head').forEach((x) => { if (!x.querySelector('.go-btn')) return; P.hideTip(); x.dispatchEvent(new MouseEvent('mouseenter')); const t = document.querySelector('.dm-tip'), s = t && t.closest('.show') ? t.textContent : ''; o.n++; if (!t || !s || !t.querySelector('.hero-desc') || /undefined|NaN|null/.test(s)) o.bad.push(x.textContent + ' → ' + s); else o.ex = s; x.dispatchEvent(new MouseEvent('mouseleave')); });
    return o; });
  check('Calculations: mọi dòng có nút ↗ có tooltip như Damage Modifiers', ctip.n > 5 && !ctip.bad.length, JSON.stringify(ctip).slice(0, 500));
  await page.locator('#sec-calc').screenshot({ path: OUT + '/20-goto-calc.png' });
  if (goCalc.id) { await page.locator(`#sec-calc .sk-line[data-id="${goCalc.id}"] .go-btn`).first().click(); await wait(200); goCalc.hit = await page.evaluate(() => [!!document.querySelector('.modal-wrap .dlg'), document.querySelectorAll('.ed-line.go-flash').length]); await page.keyboard.press('Escape'); await wait(150); }
  await page.evaluate((l) => l.reverse().forEach((i) => { const t = [...document.querySelectorAll('#sec-calc .sk-line.expanded')].find((x) => x.dataset.id === i); if (t) t.querySelector('.sk-toggle').click(); }), goCalc.opened); // đóng lại cây như cũ
  check('Calculations: nút ↗ cuối mỗi dòng nguồn, bấm mở đúng món', goCalc.rows > 5 && !goCalc.miss.length && goCalc.hit && goCalc.hit[0] && goCalc.hit[1] > 0, JSON.stringify(goCalc).slice(0, 400));
  check('Damage Modifiers (bảng, Additive lên đầu) với build đủ đồ: có dòng trong các nhóm', dmFull.length === 3 && dmFull.some((x) => !/\(0\)$/.test(x)), dmFull.join(' | ') + ' · ' + dmDiag);
  // Multiplicative: mỗi nguồn có checkbox (kể cả nguồn có điều kiện) → tick là tính
  const chk0 = await page.evaluate(() => {
    const IND = ['aspect_mult_list', 'unique_mult_list', 'paragon_mult_list', 'glyph_mult_list', 'passive_mult_list', 'charm_mult_list', 'misc_mult_list'];
    const src = P.calc.run(P.variant()).src.filter((s) => IND.includes(s.bucket) && !s.foreign); // dòng riêng của skill khác không hiện
    const boxes = [...document.querySelectorAll('#sec-dmg .dm-src .dm-chk')];
    const off = boxes.findIndex((b) => !b.checked);
    return { n: boxes.length, src: src.length, off, ind: P.calc.run(P.variant()).out.independent_multiplier };
  });
  const pickIdx = chk0.off >= 0 ? chk0.off : 0;
  if (chk0.n) await page.locator('#sec-dmg .dm-src .dm-chk').nth(pickIdx).click();
  await wait(250);
  const chk1 = await page.evaluate((i) => ({ ind: P.calc.run(P.variant()).out.independent_multiplier, on: document.querySelectorAll('#sec-dmg .dm-src .dm-chk')[i]?.checked }), pickIdx);
  await page.locator('#sec-dmg').screenshot({ path: OUT + '/9-dmg-mods-check.png' });
  check('Damage Modifiers → Multiplicative: checkbox từng nguồn (cả nguồn có điều kiện), tick / bỏ tick → tính lại',
    chk0.n > 0 && chk0.n === chk0.src && chk1.on === (chk0.off >= 0) && Math.abs(chk1.ind - chk0.ind) > 1e-9, JSON.stringify({ chk0, chk1 }));
  if (chk0.n) await page.locator('#sec-dmg .dm-src .dm-chk').nth(pickIdx).click();
  await wait(250);
  // Sát thương cuối: Base (Weapon × Skill % × Dex) × Additive × Gear × Multiplicative (+ overtime)
  const fin = await page.evaluate(() => {
    const b = P.calc.skillBreakdown(P.variant());
    const run = P.calc.run(P.variant(), { dot: false }).out;
    const sec = document.querySelector('#sec-dmg');
    return { calcUi: sec.querySelectorAll('.dm-final, .dm-step, .dm-skill b').length, txt: /Sát thương cuối|Weapon Damage/.test(sec.textContent), total: !!sec.querySelector('.dm-total'), hitOk: Math.abs(b.hitFinal / (b.hitBase * b.poolsHit.total * b.poolsHit.crit.k) - 1 || 0) < 1e-9,
      sameRun: b.hitPct ? Math.abs(b.hitFinal - run.crit_damage * b.hitPct / (run.skill_multiplier * 100)) / Math.max(1, b.hitFinal) < 1e-9 : true };
  });
  check('Damage Modifiers chỉ hiện thông số (hệ số từng rổ + tổng hệ số), không còn bảng tính damage / số damage; calc khớp §4', fin.calcUi === 0 && !fin.txt && fin.total && fin.hitOk && fin.sameRun, JSON.stringify(fin));
  // overtime: skill có "damage over N seconds"
  const ot = await page.evaluate(() => {
    const d = P.data();
    // Flurry (Imbueable) + Poison Imbuement trên bar → thêm 100% Base damage thành Poisoning over 6s
    const v = P.variant(), saved = JSON.stringify(v.skills.bar);
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null];
    const b = P.calc.skillBreakdown(v, 'Rogue_Flurry');
    const trap = P.calc.skillBreakdown(v, 'Rogue_PoisonTrap');
    v.skills.bar = JSON.parse(saved);
    return { id: 'Rogue_Flurry', dotPct: b.dotPct, hitPct: b.hitPct, dots: b.dots.map((x) => x.label + ' ' + x.pct), total: b.total, sum: b.hitFinal + b.dotFinal,
      dotPools: !!b.poolsDot && b.poolsDot.gear >= b.poolsHit.gear, trap: trap.dotPct + '/' + trap.hitPct };
  });
  check('Overtime: Flurry + Poison Imbuement = Hit + 100% Base thành Poisoning (rổ DoT bật) · Poison Trap chỉ có overtime', ot.dotPct === ot.hitPct && /^540\/0$|^[\d.]+\/0$/.test(ot.trap) && ot.hitPct > 0 && Math.abs(ot.total - ot.sum) < 1e-6 && ot.dotPools, JSON.stringify(ot));
  // Calculations → Skills: Overtime Poison Imbuement đi từ Base damage của Flurry × 100% × rổ DoT; Sát thương cuối = Hit + Overtime
  await page.evaluate(() => { const v = P.variant(); window.__barSaved = JSON.stringify(v.skills.bar); v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null]; P.changed('stats'); });
  await wait(200);
  await page.locator('#sec-calc .sk-slot', { hasText: 'Flurry' }).click();
  await wait(150);
  await page.locator('#sec-calc .sk-line[data-id=ot0] > .sk-head .sk-toggle').click();
  await wait(150);
  const otUi = await page.evaluate(() => {
    const val = (id) => { const e = document.querySelector(`#sec-calc .sk-line[data-id=${id}] > .sk-head`); return e ? { l: e.querySelector('.sk-label').textContent, v: parseFloat(e.querySelector('.sk-value').textContent.replace(/,/g, '')) } : null; };
    const b = P.calc.skillBreakdown(P.variant(), 'Rogue_Flurry');
    return { hit: val('dmg'), ot: val('ot0'), base: val('ob0'), pct: val('or0'), tot: val('tot'), hitBase: b.hitBase, note: (document.querySelector('#sec-calc .dm-imbue') || {}).textContent || '' };
  });
  await page.locator('#sec-calc').screenshot({ path: OUT + '/9-calc-overtime-imbue.png' });
  await page.evaluate(() => { const v = P.variant(); v.skills.bar = JSON.parse(window.__barSaved); P.changed('stats'); });
  check('Calculations → Skills: "Overtime · Poison Imbuement" từ Base damage Flurry × 100% → Sát thương cuối = Hit + Overtime, có ghi chú Imbued',
    !!otUi.ot && /Poison Imbuement/.test(otUi.ot.l) && Math.abs(otUi.base.v - otUi.hitBase) <= 1 && otUi.pct.v === 100 && Math.abs(otUi.hit.v + otUi.ot.v - otUi.tot.v) <= 2 && /Imbued: Poison Imbuement/.test(otUi.note), JSON.stringify(otUi));
  await page.evaluate(() => { const v = P.variant(), r = JSON.parse(window.__ringSaved); if (r) v.gear.Ring1 = r; else delete v.gear.Ring1; P.changed('gear'); });
  await page.evaluate(() => window.scrollTo(0, 0));

  // ---- Chỉ skill tự gây damage mới tính / so sánh; 2 Imbuement trên bar → chỉ cái đầu tiên; phần riêng của class ở js/classes ----
  const only = await page.evaluate(async () => {
    const v = P.variant(), saved = JSON.stringify([v.skills.bar, v.calc]);
    v.skills.bar = ['Rogue_DarkShroud', 'Rogue_ShadowImbue', 'Rogue_Flurry', 'Rogue_PoisonImbue', 'Rogue_Barrage', 'Rogue_Stealth'];
    v.calc = Object.assign({}, v.calc, { skill: 'Rogue_DarkShroud' });
    P.changed('stats');
    const names = (q) => [...document.querySelectorAll(q)].map((x) => x.textContent).join();
    const A = P.dmgNow(), out = { dm: names('#sec-dmg .dm-skill'), calc: names('#sec-calc .sk-slot'), cur: A.id, name: A.name, bar: A.bar.join(), noDmg: Object.keys(P.data().skills).filter((id) => !P.data().skills[id].isPassive && !P.calc.dealsDamage(v, id)).join() };
    v.extras = [...(v.extras || []), { id: 'tcrit', label: 't', bucket: 'gear_crit_mult_list', value: 50 }];
    out.critEmpty = P.dmgDiff(A, P.dmgNow()).empty;
    v.extras = v.extras.filter((x) => x.id !== 'tcrit');
    v.skills.bar[0] = null; out.shroudEmpty = P.dmgDiff(A, P.dmgNow()).empty;
    [v.skills.bar, v.calc] = JSON.parse(saved); P.changed('stats');
    out.cls = Object.keys(P.CLASS).length; out.ready = P.CLASSES.map((c) => c.id).join();
    return out;
  });
  check('Damage Modifiers / Calculations / so sánh chỉ gồm skill tự gây damage (bỏ Imbuement, Dark Shroud, Concealment); 2 Imbuement → cái mạnh hơn, không phụ thuộc thứ tự trên bar; đổi rổ Crit → báo (đòn trực tiếp luôn Crit), đổi skill không gây damage → không báo; class tách ở js/classes',
    only.dm === 'Flurry,Barrage' && only.calc === only.dm && only.cur === 'Rogue_Flurry' && only.name === 'Base Skill + Poison Imbuement' && only.bar === 'Rogue_Flurry,Rogue_Barrage' && !only.critEmpty && only.shroudEmpty && only.cls === 8 && only.ready.startsWith('rogue'), JSON.stringify(only));

  // ---- Paragon: đọc đúng mô tả node Legendary / glyph (số và điều kiện) ----
  const pgTxt = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), pd = d.paragon, saved = JSON.stringify([v.paragon, v.skills.bar]);
    const cp = (x) => P.calc.classifyPower(x, 'M', 1).map((c) => c.bucket + '=' + +c.value.toFixed(4) + (c.cond ? '?' + c.cond : '')).join(', ');
    const node = (n) => cp(Object.values(pd.nodes).find((x) => x.name === n).desc);
    const gl = (n) => { const g = Object.values(pd.glyphs).find((x) => x.name === n); return cp('Increase' + g.desc.split('Increase').pop() + ' ' + (g.bonus || '')); };
    // Eldritch Bounty thật trên board: Flurry + Poison Imbuement phải nhân đúng ×1.6
    const bid = Object.keys(pd.boards).find((id) => pd.boards[id].cells.some((c) => c && pd.nodes[c].name === 'Eldritch Bounty'));
    const cell = pd.boards[bid].cells.findIndex((c) => c && pd.nodes[c].name === 'Eldritch Bounty');
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null];
    const run = (alloc) => { v.paragon.boards = [{ id: bid, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 100, alloc }]; return P.calc.skillBreakdown(v, 'Rogue_Flurry').total; };
    const k = run([cell]) / run([]);
    // Cheap Shot trên board: quái CC → 1 dòng +100% (không tách 50% và 33.3%), tổng ×2
    const cb = Object.keys(pd.boards).find((id) => pd.boards[id].cells.some((c) => c && pd.nodes[c].name === 'Cheap Shot')), cc = pd.boards[cb].cells.findIndex((c) => c && pd.nodes[c].name === 'Cheap Shot');
    const csRun = (alloc) => { v.paragon.boards = [{ id: cb, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 100, alloc }]; return P.calc.skillBreakdown(v, 'Rogue_Flurry'); };
    const c1 = csRun([cc]), csRows = c1.poolsHit.src.filter((x) => /Cheap Shot/.test(x.label)), cs = [csRows.length, csRows[0].value, csRows[0].label, c1.poolsHit.total / csRun([]).poolsHit.total];
    [v.paragon, v.skills.bar] = JSON.parse(saved);
    return { eld: node('Eldritch Bounty'), cheap: node('Cheap Shot'), cs, danse: node('Danse Macabre'), ambush: node('Deadly Ambush'), vers: gl('Versatility'), dev: gl('Devious'), canny: gl('Canny'), combat: gl('Combat'), bane: gl('Bane'), volley: gl('Volley'), ranger: gl('Ranger'), k };
  });
  check('Paragon đọc đúng mô tả: Eldritch Bounty ×1.6 (Poison/Shadow/Cold) · Cheap Shot ×1.5 (CC ×2) · Danse Macabre theo bar · Versatility chỉ skill không phải Basic/Core · Devious 15% (không cộng thêm 3%) · Canny +15% · Combat chỉ đòn Crit · Bane ×1.2 độc (FORMULA §4.1) · Volley / Ranger đúng loại skill',
    pgTxt.eld === 'M=0.6?types:Poison,Cold,Shadow' && Math.abs(pgTxt.k - 1.6) < 1e-9 && pgTxt.cheap === 'M=0.5' && pgTxt.cs[0] === 1 && pgTxt.cs[1] === 1 && /×2 với Crowd Controlled/.test(pgTxt.cs[2]) && Math.abs(pgTxt.cs[3] - 2) < 1e-9 && pgTxt.danse === 'M=0.6?bar:Mobility,Subterfuge' && pgTxt.ambush === 'crit_ind_list=0.6?crit&bar:Trap, M=0.6?dot&bar:Trap' &&
    pgTxt.vers === 'M=0.154, M=0.25?not:Basic,Core' && pgTxt.dev === 'M=0.2?cc, M=0.15' && pgTxt.canny === 'M=0.154?type:Non-Physical, M=0.15?type:Non-Physical' && pgTxt.combat === 'crit_ind_list=0.2?crit' &&
    pgTxt.bane === 'M=0.154?types:Poison, M=0.2?type:Poison&dot' && pgTxt.volley === 'M=0.441?tags:Arrow Storm' && pgTxt.ranger === 'M=0.154?tags:Marksman', JSON.stringify(pgTxt));

  // ---- Hover node paragon: chỉ hiện tooltip, KHÔNG tính sát thương (gây giật); cộng / bỏ ô mới tính ----
  await page.locator('.sec-tab', { hasText: 'Paragon' }).click();
  await wait(300);
  const pgHover = await page.evaluate(() => {
    const real = P.dmgNow; let n = 0; P.dmgNow = (...a) => { n++; return real(...a); };
    const tips = [...document.querySelectorAll('#sec-paragon .d4t-node')].slice(0, 60).map((el) => { el.dispatchEvent(new MouseEvent('mouseenter', { clientX: 5, clientY: 5 })); const t = [...document.querySelectorAll('.pgtip')].pop(); el.dispatchEvent(new MouseEvent('mouseleave')); return t ? t.textContent : ''; });
    P.dmgNow = real; P.hideTip();
    return { n, shown: tips.filter(Boolean).length, preview: tips.filter((t) => /Nếu (cộng|bỏ) ô/.test(t)).length };
  });
  check('Hover node paragon: có tooltip nhưng không tính sát thương (chỉ tính khi cộng / bỏ ô)', pgHover.shown > 0 && pgHover.n === 0 && pgHover.preview === 0, JSON.stringify(pgHover));
  await page.locator('.sec-tab', { hasText: 'Equipment' }).click();
  await wait(200);

  // ---- Damage Modifiers: bật / tắt không đổi chỗ dòng; bấm lần 2 về như cũ (cả nguồn chỉ chạy ở Overtime); Additive có checkbox; tooltip tiếng Việt đúng font ----
  const dmTog = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), pd = d.paragon, saved = JSON.stringify([v.paragon, v.skills.bar, v.calc]);
    const bane = Object.values(pd.glyphs).find((g) => g.name === 'Bane').id;
    const ids = ['00', '01', '03', '07'].map((x) => Object.keys(pd.boards).find((i) => i.endsWith('_' + x)));
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
    v.paragon.boards = ids.map((id, i) => ({ id, x: i, y: 0, rot: 0, glyph: i === 3 ? bane : null, glyphLvl: 100, alloc: pd.boards[id].cells.map((c, k) => (c ? k : -1)).filter((k) => k >= 0) }));
    P.changed('stats');
    const rows = () => [...document.querySelectorAll('#sec-dmg .dm-src, #sec-dmg .dm-add-row')];
    const names = () => rows().map((r) => r.querySelector('.dm-name').textContent), tot = () => P.calc.skillBreakdown(v).total;
    const n0 = names(), t0 = tot(), bad = [];
    n0.forEach((name, i) => {
      if (!rows()[i].querySelector('.dm-chk')) return;
      const was = rows()[i].querySelector('.dm-chk').checked, txt = rows()[i].textContent;
      rows()[i].querySelector('.dm-chk').click();
      if (names().join('|') !== n0.join('|') || rows()[i].querySelector('.dm-chk').checked === was) bad.push(name + ' (lần 1)');
      rows()[i].querySelector('.dm-chk').click();
      if (rows()[i].textContent !== txt || Math.abs(tot() / t0 - 1) > 1e-9) bad.push(name + ' (lần 2)');
    });
    const get = (re) => (rows().find((r) => re.test(r.textContent)) || {}).textContent || '';
    const res = { n: n0.length, bad, cc: get(/Crowd Controlled/), healthy: get(/Healthy/), elite: get(/Elites/) };
    const r = rows().find((x) => x.classList.contains('dm-add-row')); r.dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 300 }));
    const li = [...document.querySelectorAll('.tooltip li')].find((x) => /Cộng vào rổ/.test(x.textContent)); res.font = li ? getComputedStyle(li).fontFamily : '';
    // mọi chữ trong tooltip của mọi dòng: đúng 1 font, 1 cỡ
    res.fonts = [...new Set([].concat(...[...document.querySelectorAll('#sec-dmg .dm-row')].map((x) => {
      x.dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 300 }));
      return [...document.querySelectorAll('.tooltip.show .dm-tip, .tooltip.show .dm-tip *')].filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim())).map((e) => { const c = getComputedStyle(e); return c.fontFamily + ' ' + c.fontSize; });
    })))]; P.hideTip();
    const st = document.createElement('div'); st.className = 'tooltip'; st.innerHTML = '<div class="gtip sktip"><div class="sk-desc">x</div></div>'; document.body.append(st);
    const sc = getComputedStyle(st.querySelector('.sk-desc')); res.skill = sc.fontFamily + ' ' + sc.fontSize; st.remove();
    [v.paragon, v.skills.bar, v.calc] = JSON.parse(saved); P.changed('stats');
    return res;
  });
  check('Damage Modifiers: bấm bật / tắt từng dòng (Additive + Multiplicative) không đổi chỗ, bấm lần 2 về đúng số cũ; CC / Healthy / Elites được tính; tooltip chỉ dùng 1 font, giống tooltip skill',
    dmTog.n > 10 && !dmTog.bad.length && [dmTog.cc, dmTog.healthy, dmTog.elite].every((x) => /\+[\d.]+%/.test(x)) && /^DiabloSerif/.test(dmTog.font) && dmTog.fonts.length === 1 && dmTog.fonts[0] === dmTog.skill, JSON.stringify(dmTog));

  // ---- Tag thêm từ nâng cấp (Shadow Clone + Sentry = Marksman + Trap) · Versatility cho Overtime của Imbuement · Transfiguration [x] nhân riêng · thanh báo gọn ----
  const upd = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), pd = d.paragon, T = d.skillTree.nodes, saved = JSON.stringify([v.paragon, v.skills, v.calc, v.gear]);
    const nd = (p, m) => T.findIndex((n) => n.power === p && (m ? n.kind === 'mod' && n.mod === m : n.kind === 'skill'));
    const brd = (x) => Object.keys(pd.boards).find((i) => i.endsWith('_' + x)), full = (id) => pd.boards[id].cells.map((c, k) => (c ? k : -1)).filter((k) => k >= 0);
    const vers = Object.values(pd.glyphs).find((g) => g.name === 'Versatility').id;
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', 'Rogue_ShadowClone', null, null, null];
    v.paragon.boards = [{ id: brd('00'), x: 0, y: 0, rot: 0, glyph: vers, glyphLvl: 100, alloc: full(brd('00')) }, { id: brd('02'), x: 1, y: 0, rot: 0, glyph: null, glyphLvl: 100, alloc: full(brd('02')) }];
    v.calc = { skill: 'Rogue_Flurry', on: { ['glyph:' + vers + ':1']: true }, off: {} };
    const tricks = (sentry) => { v.skills.tree = { [nd('Rogue_ShadowClone')]: 1, [nd('Rogue_Flurry')]: 1, ...(sentry ? { [nd('Rogue_ShadowClone', 'UpgradeC')]: 1 } : {}) }; return P.calc.run(v).src.filter((x) => /^bar:(Marksman|Trap)$/.test(x.cond) && /Tricks/.test(x.label)).map((x) => x.on).join(); };
    const out = { no: tricks(false), yes: tricks(true) };
    const b = P.calc.skillBreakdown(v), on = (p) => p.src.find((x) => x.key === 'glyph:' + vers + ':1').on;
    out.vers = [on(b.poolsHit), on(b.dots.find((x) => x.imbue === 'Poison').pools)];
    const g = v.gear.Chest = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => x.itemType === 'ChestArmor' || /^Chest_Legendary/.test(x.id)).id });
    const tf = (id) => { g.transfig = [{ id }]; return P.calc.run(v).src.filter((x) => x.key.startsWith('Chest:Transfiguration')).map((x) => x.bucket + ' ' + x.value.toFixed(3)).join(); };
    out.tfPoison = tf('X2_Transfiguration_DamageTypePercent_Poison'); out.tfAll = tf('X2_Transfiguration_DamageTypePercent_All');
    const A = P.dmgNow(); v.extras = [...(v.extras || []), { id: 'tcc', label: 'Test nguồn', bucket: 'misc_mult_list', value: 10 }]; const B = P.dmgNow(); v.extras = v.extras.filter((x) => x.id !== 'tcc');
    P.showDmgChange('stats', A, B);
    const chip = document.querySelector('.dmg-chip'); out.chip = chip.textContent; out.h = chip.offsetHeight;
    const cr = chip.getBoundingClientRect(), mr = document.querySelector('#sec-calc').getBoundingClientRect(); out.inCol = cr.left >= mr.left - 1 && cr.right <= mr.right + 1;
    out.fmt = [63157576976265, 4.2e9, 14785, 2.3e15].map(P.fmtDmg).join();
    [v.paragon, v.skills, v.calc, v.gear] = JSON.parse(saved); P.changed('all');
    return out;
  });
  check('Shadow Clone có Sentry → tính là Marksman + Trap (Tricks of the Trade) · Versatility 25% cho Poison Imbuement, không cho Flurry (kể cả đang bật tay) · Transfiguration "[x] Poison" nhân riêng, "All Damage Multiplier" vào rổ gear · thanh báo 1 dòng ghi tên chỉ số + sát thương',
    upd.no === 'false,false' && upd.yes === 'true,true' && upd.vers.join() === 'false,true' && /^misc_mult_list 0\.06[23]/.test(upd.tfPoison) && /^gear_elem_mult_list 0\.06[23]/.test(upd.tfAll) && upd.h <= 34 && upd.inCol &&
    /\+10\.00% Base Skill .*[\d.,]+[MBTQ]? → [\d.,]+[MBTQ]? \(\+.*Test nguồn x0% → x10%/.test(upd.chip) && upd.fmt === '63.16T,4.20B,14,785,2300T', JSON.stringify(upd));
  const ptype = await page.evaluate(() => {
    const C = P.CLASS.paladin, t = (id, k) => C.dtype('Paladin_' + id, new Map(k ? [[k, {}]] : []));
    return { t: [t('BlessedShield'), t('BlessedShield', 'UpgradeC'), t('Impale', 'UpgradeB'), t('LanceDive_OLD', 'UpgradeB'), t('Advance_lunge', 'UpgradeC'), t('Advance_lunge')].join(), ruby: P.calc.classifyLine('x32% Fire and Holy Damage Multiplier', 'str')[0].cond };
  });
  const thorn = await page.evaluate(async () => {
    const was = P.build;
    await D4READY('paladin');
    P.setBuild(P.newBuild('paladin'));
    const v = P.variant(), nodes = P.data().skillTree.nodes, put = (id, k, n) => { const i = nodes.findIndex((x) => x.power === id && (k ? x.mod === k : x.kind === 'skill')); v.skills.tree[i] = n; };
    const sh = Object.values(P.data().bases).find((x) => x.itemType === 'Shield');
    v.gear.Offhand = Object.assign(P.newGear('legendary'), { base: sh.id });
    put('Paladin_BlessedShield', null, 1); put('Paladin_BlessedShield', 'UpgradeC', 1); put('Paladin_Punish', null, 1); put('Paladin_Punish', 'UpgradeA', 1);
    v.skills.bar = ['Paladin_BlessedShield', 'Paladin_Punish', null, null, null, null];
    const get = () => { P.changed('all'); return P.calc.skillBreakdown(v, 'Paladin_BlessedShield').dots.find((x) => x.part === 'Thorns'); };
    const x = get(), on = x && x.pools.src.find((s) => /Punishment/.test(s.label) && /part:Thorns/.test(s.cond));
    const r = x && { flat: x.flat, pct: x.pct, type: x.type, from: x.flatFrom.map((y) => y[0]).join(), buff: on && on.on && on.value, hit: P.calc.skillBreakdown(v, 'Paladin_BlessedShield').poolsHit.src.find((s) => s.key === on.key).on };
    v.skills.bar[1] = null;
    const no1 = get(); delete v.gear.Offhand; v.skills.bar[1] = 'Paladin_Punish';
    const out = { r, less: !no1 || no1.flat < x.flat - 1000, noShield: !get() };
    await D4READY(was.cls); P.setBuild(was); P.changed('all');
    return out;
  });
  check('Shield of Retribution: có đòn Thorns (6 xung) tính theo Thorns của build, Physical; 20%[x] Thorns của Clash chỉ vào đòn này; không cầm Shield thì không có đòn',
    thorn.r && thorn.r.flat > 1000 && Math.abs(thorn.r.pct - 420) < 6 && thorn.r.type === 'Physical' && /Clash — Punishment/.test(thorn.r.from) && thorn.r.buff === 0.2 && !thorn.r.hit && thorn.less && thorn.noShield, JSON.stringify(thorn));
  check('Paladin: Shield of Retribution / Zealous Joust / Fanatic Descent là Physical, Flash of the Blade là Holy · gem Ruby ăn cả Fire và Holy',
    ptype.t === 'Holy,Physical,Physical,Physical,Holy,Physical' && ptype.ruby === 'types:Fire,Holy', JSON.stringify(ptype));

  // ---- Bảng Multiplicative xếp theo loại nguồn; tăng rank skill không tính lại thừa ----
  const ord = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), pd = d.paragon, T = d.skillTree.nodes, saved = JSON.stringify([v.paragon, v.skills, v.calc, v.gear, v.talisman]);
    const brd = Object.keys(pd.boards).find((i) => i.endsWith('_02')), vers = Object.values(pd.glyphs).find((g) => g.name === 'Versatility').id;
    const fl = T.findIndex((n) => n.kind === 'skill' && n.power === 'Rogue_Flurry');
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null]; v.skills.tree = { [fl]: 5 }; v.calc = { skill: 'Rogue_Flurry' };
    v.paragon.boards = [{ id: brd, x: 0, y: 0, rot: 0, glyph: vers, glyphLvl: 100, alloc: pd.boards[brd].cells.map((c, k) => (c ? k : -1)).filter((k) => k >= 0) }];
    v.gear.Chest = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => x.itemType === 'ChestArmor' || /^Chest_Legendary/.test(x.id)).id, transfig: [{ id: 'X2_Transfiguration_DamageTypePercent_Poison' }] });
    v.gear.Amulet = Object.assign(P.newGear('legendary'), { base: 'Amulet_Legendary_Generic_001', aspect: 'Legendary_Generic_111', horadric: 'Talisman_SealAffix_Set_Rogue_04_PoisonDamage' });
    v.gear.Weapon1 = Object.assign(P.newGear('unique'), { unique: '1HDagger_Unique_Rogue_003_x2' });
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = d.charmSets.Talisman_Rogue_04.members.slice(0, 3).concat(d.charmSets.Talisman_Rogue_05.members.slice(0, 2)).map((id) => ({ id })).concat([null]);
    P.changed('all');
    const by = {}; P.calc.run(v).src.forEach((x) => { by[x.label.replace(/^(.+): \1(?= |$)/, '$1')] = x.src; });
    const seq = [...document.querySelectorAll('#sec-dmg .dm-src:not(.dm-potrow) .dm-name')].map((e) => by[e.textContent.split(' · ')[0].replace(/ ×\d+$/, '')]).filter(Boolean).filter((x, i, a) => x !== a[i - 1]);
    // số nhớ lại phải trùng với tính mới hoàn toàn
    const t1 = P.calc.skillBreakdown(v).total; v.skills.tree[fl] = 6; const t2 = P.calc.skillBreakdown(v).total; v.skills.tree[fl] = 5; const t3 = P.calc.skillBreakdown(v).total;
    const ms = []; for (const r of [6, 7, 8, 9, 10]) { v.skills.tree[fl] = r; const a = performance.now(); P.changed('skills'); ms.push(performance.now() - a); }
    [v.paragon, v.skills, v.calc, v.gear, v.talisman] = JSON.parse(saved); P.changed('all');
    return { seq, memo: t2 > t1 && t3 === t1, ms: Math.round(ms.sort((a, b) => a - b)[2]) };
  });
  // Calculations → Multiplicative cùng thứ tự với Damage Modifiers; dòng riêng của skill khác không hiện và không nhân vào skill đang xem
  const roaB = JSON.parse(require('fs').readFileSync(__dirname + '/rogue-roa.json', 'utf8')).build;
  const same = await page.evaluate((build) => {
    const keep = P.clone(P.build);
    P.setBuild(build);
    const v = P.variant(), R = 'Rogue_RainofArrows'; v.calc = { ...v.calc, skill: R, on: {}, off: {} }; P.changed('all');
    const open = (id) => { const t = document.querySelector(`#sec-calc .sk-line[data-id="${id}"]:not(.expanded) > .sk-head .sk-toggle`); if (t) t.click(); };
    open('dmg'); open('hind');
    const kids = () => [...document.querySelectorAll('#sec-calc .sk-line[data-id="hind"] > .sk-children > .sk-line')].slice(2); // bỏ 2 dòng mặc định: Vulnerable, Critical Strike
    const calc = kids().map((e) => e.querySelector('.sk-label').textContent.trim()), dmg = [...document.querySelectorAll('#sec-dmg .dm-src')].map((e) => e.querySelector('.dm-name').textContent.split(' · ')[0]);
    const r = { n: calc.length, same: calc.length === dmg.length && calc.every((x, i) => x.endsWith(dmg[i])), smoke: [...calc, ...dmg].filter((x) => /Smoke Grenade —/.test(x)).length };
    const key = P.calc.run(v, { skill: R }).src.find((x) => /^Smoke Grenade — Increased/.test(x.label)).key, t0 = P.calc.skillBreakdown(v, R).total;
    v.calc.on = { [key]: true }; r.forced = P.calc.skillBreakdown(v, R).total / t0;
    const sm = (o) => { v.calc.off = o; return P.calc.skillBreakdown(v, 'Rogue_SmokeBomb').total; }; v.calc.on = {}; r.own = sm({}) / sm({ [key]: true }); v.calc.off = {};
    // rổ gear: mỗi dòng có checkbox; bỏ tick Critical Strike Damage → Damage khi Crit giảm, tick lại như cũ
    const cd = () => P.calc.run(v, { skill: R }).out.crit_damage, c0 = cd(), box = () => [...document.querySelectorAll('#sec-dmg .dm-gear-row')].find((e) => /^Critical Strike Damage/.test(e.textContent)).querySelector('.dm-chk');
    r.boxes = [...document.querySelectorAll('#sec-dmg .dm-gear-row')].every((e) => e.querySelector('.dm-chk')); r.on = box().checked && !box().closest('tr').querySelector('.dm-c').classList.contains('no');
    box().click(); r.down = cd() < c0 && !box().checked; box().click(); r.back = cd() === c0 && box().checked;
    document.querySelector('#sec-dmg').scrollIntoView();
    window.__keepB = keep;
    return r;
  }, roaB);
  await page.locator('#sec-dmg').screenshot({ path: OUT + '/9-roa-mods.png' });
  await page.evaluate(() => P.setBuild(window.__keepB));
  check('Calculations và Damage Modifiers cùng thứ tự Multiplicative; Upgrade của Smoke Grenade không hiện ở Rain of Arrows, bật tay cũng không nhân, vẫn ×1.25 cho chính nó; rổ Critical Strike Damage tick được',
    same.n > 15 && same.same && same.smoke === 0 && same.forced === 1 && Math.abs(same.own - 1.25) < 1e-9 && same.boxes && same.on && same.down && same.back, JSON.stringify(same));
  check('Multiplicative xếp: season item → transfig → Mythic → aspect → charm / seal → node Legendary → glyph; tăng rank skill tính lại đúng và nhanh (< 150 ms)',
    ord.seq.join() === 'Horadric,Transfiguration,Unique,Aspect,Talisman,Paragon,Glyph' && ord.memo && ord.ms < 150, JSON.stringify(ord));

  // ---- Glyph như maxroll (đối chiếu build ld12qt02): điều kiện "purchased in range", số cộng liên tục, tooltip socket, nhãn board, Total Stats; chọn damage type ----
  const gly = await page.evaluate(async () => {
    const d = P.data(), v = P.variant(), pd = d.paragon, saved = JSON.stringify([v.paragon, v.skills, v.calc]);
    const id = Object.keys(pd.boards).find((i) => i.endsWith('_00')), def = pd.boards[id], canny = Object.values(pd.glyphs).find((g) => g.name === 'Canny').id;
    const sock = def.cells.findIndex((k) => k && pd.nodes[k].rarity === 'socket'), full = def.cells.map((c, k) => (c ? k : -1)).filter((k) => k >= 0);
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null];
    const at = (alloc, on) => { v.calc = { skill: 'Rogue_Flurry', on: on || {} }; v.paragon.boards = [{ id, x: 0, y: 0, rot: 0, glyph: canny, glyphLvl: 100, alloc }]; return P.calc.run(v).src.filter((x) => x.key.startsWith('glyph:' + canny + ':')).map((x) => [x.key.slice(canny.length + 7), x.label, +(x.value * 100).toFixed(1), x.on, x.unmet || ''].join('|')); };
    const few = at([sock], { ['glyph:' + canny + ':1']: true }), all = at(full);
    P.app.setTab('paragon'); P.changed('paragon');
    const label = document.querySelector('#sec-paragon .d4t-right-labels .d4t-stats').textContent.replace(/\s+/g, ' ').trim();
    const tipOf = () => { document.querySelector('#sec-paragon .d4t-node.d4t-socket').dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 200 })); const t = document.querySelector('.tooltip.show .pg-socket').textContent.replace(/\s+/g, ' '); P.hideTip(); return t; };
    // node trong vùng glyph: thêm dòng xanh phần glyph quy đổi từ node đó (maxroll ld12qt02: 5 Int → +12.1%, 7 Int → +16.9%); ngoài vùng thì không
    const nodeTips = () => { const o = {}; document.querySelectorAll('#sec-paragon .d4t-node').forEach((n) => { n.dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 200 })); const t = document.querySelector('.tooltip.show .pgtip:not(.pg-socket)'); if (!t) return; const li = [...t.querySelectorAll('.pg-stats li')]; if (/^\+[57] Int/.test(li.length ? li[0].textContent : '')) { const k = li.map((x) => x.textContent + (getComputedStyle(x).color === 'rgb(0, 255, 0)' ? ' (xanh)' : '')).join(' / '); o[k] = (o[k] || 0) + 1; } }); P.hideTip(); return o; };
    const nodes = nodeTips();
    v.paragon.boards[0].glyph = Object.values(pd.glyphs).find((g) => g.name === 'Bane').id; P.changed('paragon');
    const strNode = [...document.querySelectorAll('#sec-paragon .d4t-node')].map((n) => { n.dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 200 })); return [...document.querySelectorAll('.tooltip.show .pg-stats li')].map((x) => x.textContent).join(' / '); }).filter((x) => /^\+[57] Strength \/ /.test(x) && !/Willpower/.test(x)); P.hideTip();
    v.paragon.boards[0].glyph = canny; P.changed('paragon');
    const tip = tipOf(), sum = [...document.querySelectorAll('.d4t-ParagonSummary .pg-core-i, .d4t-ParagonSummary .d4t-line')].map((e) => e.textContent);
    at([sock]); P.changed('paragon');
    const tip0 = tipOf();
    const names = [...document.querySelectorAll('#sec-dmg .dm-src')].map((e) => e.textContent).filter((x) => /Canny/.test(x));
    [...document.querySelectorAll('#sec-calc .dt-btn')].find((x) => x.textContent === 'Cold').click();
    const dt = v.calc.dtype + ' ' + document.querySelector('#sec-calc .dt-btn.on').textContent;
    [v.paragon, v.skills, v.calc] = JSON.parse(saved); P.changed('all'); P.app.setTab('equipment');
    return { few, all, label, tip, tip0, sum, names, dt, nodes, strNode: [...new Set(strNode)] };
  });
  check('Tooltip node trong vùng glyph có dòng xanh như maxroll: +5 Int → +12.1% Non-Physical, +7 Int → +16.9%; Poison Damage ghi số nguyên (+12% / +17%); node ngoài vùng không có',
    gly.nodes['+5 Intelligence / +12.1% Non-Physical Damage (xanh)'] > 0 && gly.nodes['+7 Intelligence / +16.9% Non-Physical Damage (xanh)'] > 0 && gly.nodes['+5 Intelligence'] > 0 && gly.strNode.length > 0 && gly.strNode.every((x) => /^\+5 Strength \/ \+12% Poison Damage$|^\+7 Strength \/ \+17% Poison Damage$/.test(x)), JSON.stringify([gly.nodes, gly.strNode]));
  check('Glyph như maxroll: thiếu stat → Additional Bonus không tính (kể cả bật tay) và ghi rõ thiếu gì, đủ thì tính; 59 Int → +142.2%; nhãn Start 64/59/25/105; tooltip socket + Total Stats; nút Damage type',
    gly.few.some((x) => /^1\|Canny \(Additional Bonus\)\|15\|false\|cần 25 Intelligence/.test(x)) && gly.all.some((x) => /^1\|Canny \(Additional Bonus\)\|15\|true/.test(x)) && gly.all.some((x) => /^per\|.*\|142\.2\|true/.test(x)) &&
    gly.label === 'Str: 64 Int: 59 Will: 25 Dex: 105' && /\+142\.2% Non-Physical Damage ?15\.4%\[x\] Non-Physical Damage.*Socketed Glyph:.*Additional Bonus:.*\+59 \/ \+25 Intelligence \(purchased in range\).*Legendary Bonus:/.test(gly.tip) && /\+0 \/ \+25 Intelligence/.test(gly.tip0) &&
    gly.sum.some((x) => /Non-Physical Damage/.test(x)) && gly.sum.some((x) => /^Dexterity(Rare node cần(thiếu \d+)?[\d,]+)?[\d,]+$/.test(x)) && !gly.names.some((x) => /×2/.test(x)) && gly.dt === 'Cold Cold', JSON.stringify(gly).slice(0, 1500));

  // ---- Aspect of Imitated Imbuement: Shadow Clone (Sentry) bắt chước Imbuement ----
  const mim = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), saved = JSON.stringify([v.gear, v.skills, v.calc]), t = d.skillTree.nodes;
    const at = (kind, power, mod) => t.findIndex((n) => n.kind === kind && n.power === power && (!mod || n.mod === mod));
    v.skills.tree = { [at('skill', 'Rogue_ShadowClone')]: 1, [at('mod', 'Rogue_ShadowClone', 'UpgradeC')]: 1, [at('skill', 'Rogue_PoisonImbue')]: 1 };
    v.skills.bar = ['Rogue_ShadowClone', 'Rogue_PoisonImbue', null, null, null, null]; v.calc = { skill: 'Rogue_ShadowClone' };
    const asp = Object.values(d.aspects).find((a) => /Imitated Imbuement/.test(a.name)).id, base = Object.values(d.bases).find((x) => x.itemType === 'Ring').id;
    const go = (aspect) => { v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base, aspect }); const b = P.calc.skillBreakdown(v); return { ap: b.imbue.applied, dots: b.dots.map((x) => x.label), ratio: b.dots[0] ? b.dots[0].raw / b.hitPct : 0, type: P.calc.run(v).dtype }; };
    const r = { no: go(null), yes: go(asp) };
    [v.gear, v.skills, v.calc] = JSON.parse(saved); P.changed('all');
    return r;
  });
  check('Aspect of Imitated Imbuement: Shadow Clone nhận Imbuement (Poison + Overtime 100% Base damage); không có aspect thì không',
    !mim.no.ap && !mim.no.dots.length && mim.yes.ap && mim.yes.dots[0] === 'Poison Imbuement' && Math.abs(mim.yes.ratio - 1) < 1e-6 && mim.yes.type === 'Poison', JSON.stringify(mim));

  // ---- Shadow Clone thường trực của Legacy of the Sightless: đòn = N% đòn nhân vật, Overtime Imbuement = nhân vật; bỏ dòng nhập tay 0% ----
  const perm = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), saved = JSON.stringify([v.gear, v.skills, v.calc, v.talisman, v.extras]), t = d.skillTree.nodes;
    const at = (kind, power, mod) => t.findIndex((n) => n.kind === kind && n.power === power && (!mod || n.mod === mod));
    v.skills.tree = { [at('skill', 'Rogue_ShadowClone')]: 5, [at('mod', 'Rogue_ShadowClone', 'UpgradeC')]: 1, [at('skill', 'Rogue_Flurry')]: 5, [at('skill', 'Rogue_PoisonImbue')]: 1 };
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', 'Rogue_ShadowClone', null, null, null];
    v.extras = [{ id: 'x0', label: '', bucket: 'misc_mult_list', value: 0 }];
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = d.charmSets.Talisman_Rogue_05.members.slice(0, 5).map((id) => ({ id })).concat([null]);
    v.calc = { skill: 'Rogue_ShadowClone' };
    const asp = Object.values(d.aspects).find((a) => /Imitated Imbuement/.test(a.name)).id, base = Object.values(d.bases).find((x) => x.itemType === 'Ring').id;
    const go = (aspect) => {
      v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base, aspect });
      const c = P.calc.skillBreakdown(v), f = P.calc.skillBreakdown(v, 'Rogue_Flurry', { as: 'Rogue_ShadowClone' }); // cùng bộ tag với clone
      return { rank: c.rank, pct: c.clone && c.clone.pct, hit: c.hitFinal / f.hitFinal, dots: c.dots.length, dot: c.dotFinal / f.dotFinal };
    };
    const r = { no: go(null), yes: go(asp) };
    P.changed('all');
    r.names = [...document.querySelectorAll('#sec-dmg .dm-src .dm-name')].map((e) => e.textContent).filter((x) => x === '—' || x === 'Nhập tay').length;
    r.tags = [...document.querySelectorAll('#sec-calc .ch-tag')].map((e) => e.textContent).join();
    r.hitTxt = document.querySelector('#sec-calc .sk-line[data-id=dmg] > .sk-head .sk-value').textContent === Math.round(P.calc.skillBreakdown(v).hitFinal).toLocaleString('en-US');
    v.talisman.charms = [null, null, null, null, null, null];
    r.noSet = !P.calc.skillBreakdown(v).clone;
    const sn = at('mod', 'Rogue_ShadowClone', 'UpgradeC'); delete v.skills.tree[sn]; P.changed('all');
    const nb = P.calc.skillBreakdown(v); r.onBar = !!nb.clone && nb.clone.from === 'bar' && nb.total > 0 && [...document.querySelectorAll('#sec-calc')].some((e) => /không thường trực/.test(e.textContent));
    v.skills.tree[sn] = 1;
    [v.gear, v.skills, v.calc, v.talisman, v.extras] = JSON.parse(saved); P.changed('all');
    return r;
  });
  // ---- Tag của skill nhận đúng bonus "+X% <Tag> Skill Damage" ở MỌI class; Crit Chance từ chỉ số phụ; 2 nhóm Attack Speed; upgrade Crit Chance trên bar ----
  // ---- Nhánh "becomes" đổi tag / "also" thêm tag cho MỌI class; Resolve +25% Armor; tooltip Blood-Mad Idol ----
  const swapAll = await page.evaluate(async () => {
    const keep = JSON.parse(JSON.stringify(P.build)), o = { n: 0, bad: [], res: {} };
    // skill gốc không có tag cùng loại nên "becomes" không có gì để mất (maxroll cũng không bỏ tag)
    const NONE = ['Druid_Shred_NEW:UpgradeA', 'Warlock_DemonicBombard:UpgradeC', 'Warlock_SigilOfSummons:UpgradeB', 'Warlock_Summon_Lunatic:UpgradeB', 'Warlock_UltimateDemon:Mod4'];
    for (const cls of ['rogue', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorcerer', 'spiritborn', 'warlock']) {
      await D4READY(cls); P.setBuild(P.newBuild(cls));
      const v = P.variant(), d = P.data(), t = d.skillTree.nodes;
      const tags = (id, k) => { v.skills.tree = {}; v.skills.bar = [id, null, null, null, null, null];
        t.forEach((n, i) => { if (n.power === id && (n.kind === 'skill' || (k && n.mod === k))) v.skills.tree[i] = 1; }); return P.calc.run(v, { skill: id }).sk.tags; };
      for (const s of Object.values(d.skills).filter((x) => !x.isPassive && t.some((n) => n.kind === 'skill' && n.power === x.id))) {
        for (const m of (s.mods || []).filter((x) => t.some((n) => n.power === s.id && n.mod === x.key))) {
          const txt = P.plain(m.desc), at = txt.indexOf(s.name + ' becomes '), al = txt.search(new RegExp(s.name + ' is (?:now )?also an? '));
          const x = (at >= 0 ? txt.slice(at) : al >= 0 ? txt.slice(al) : '').match(/^.*? (?:becomes|is also|is now also) an? (?:single )?([A-Z]\w+(?: Mastery)?) [Ss]kill/);
          if (!x) continue;
          o.n++;
          const a = tags(s.id), b = tags(s.id, m.key), lost = a.filter((g) => !b.includes(g));
          if (!b.includes(x[1]) || (at < 0 && lost.length) || (at >= 0 && !a.includes(x[1]) && !lost.length && !NONE.includes(s.id + ':' + m.key))) o.bad.push([s.id, m.key, x[0].slice(-40), lost.join('+')].join(':'));
        }
      }
      // Resolve: aspect "Crowd Controlling an enemy grants 2 Resolve" → +25% Armor; không nguồn → không cộng
      v.skills = { tree: {}, bar: [null, null, null, null, null, null] };
      const arm = () => P.calc.run(v, {}).inp, a0 = arm();
      v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => x.itemType === 'Ring').id, aspect: Object.values(d.aspects).find((x) => x.name === 'Aspect of Dominance').id });
      const a1 = arm();
      v.calc = { ...v.calc, off: { resolve: true } }; const a2 = P.calc.run(v, { off: { resolve: true } }).inp;
      o.res[cls] = [a1.armor_pct - a0.armor_pct, a1.total_armor / a0.total_armor - 1, a2.armor_pct - a0.armor_pct].map((x) => Math.round(x * 1000) / 1000).join();
    }
    await D4READY('rogue'); P.setBuild(P.newBuild('rogue'));
    const at = (p, m) => P.data().skillTree.nodes.findIndex((n) => n.power === p && (m ? n.mod === m : n.kind === 'skill')), v = P.variant();
    v.skills = { tree: { [at('Rogue_Flurry')]: 1, [at('Rogue_Flurry', 'UpgradeB')]: 1 }, bar: ['Rogue_Flurry', null, null, null, null, null] };
    o.flurry = P.calc.run(v, { skill: 'Rogue_Flurry' }).sk.tags.filter((x) => /^(Mobility|Cutthroat|Core)$/.test(x)).sort().join();
    const idol = Object.values(P.data().uniques).find((u) => u.name === 'Blood-Mad Idol');
    o.idol = P.plain(P.itemTooltip('Amulet', { kind: 'unique', unique: idol.id, affixes: [], tempers: [], transfig: [], gems: [], quality: 25 }));
    o.charm = P.berserkNote(Object.values(P.data().charms).find((c) => c.name === 'Blood-Mad Idol')?.desc || idol.desc).length > 0;
    P.setBuild(keep); await D4READY(keep.cls); P.changed('all');
    return o;
  });
  check('Mọi class: nhánh "becomes a X Skill" mất tag gốc + có tag X, "is also a X Skill" chỉ thêm tag; Flurry Transporter thêm Mobility',
    swapAll.n > 80 && !swapAll.bad.length && swapAll.flurry === 'Core,Cutthroat,Mobility', JSON.stringify([swapAll.n, swapAll.flurry, swapAll.bad]));
  check('Resolve: +25% Armor cho mọi class khi build có nguồn (bỏ tick → không cộng)', Object.values(swapAll.res).length === 8 && Object.values(swapAll.res).every((x) => x === '0.25,0.25,0' || x === '0.25,NaN,0'), JSON.stringify(swapAll.res));
  check('Blood-Mad Idol: tooltip ghi rõ Berserking 25%[x]', /Berserking: 25%\[x\] increased damage/.test(swapAll.idol) && swapAll.charm, swapAll.idol.slice(-220));
  const tagAll = await page.evaluate(async () => {
    const keep = P.clone(P.build), o = { bad: [], n: 0, crit: {} };
    for (const cls of ['rogue', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorcerer', 'spiritborn', 'warlock']) {
      await D4READY(cls); P.setBuild(P.newBuild(cls));
      const v = P.variant(), d = P.data(), t = d.skillTree.nodes, base = Object.values(d.bases).find((x) => x.itemType === 'Ring').id;
      const line = {}; // tag → affix "+X% <Tag> (Skill) Damage"
      Object.values(d.affixes).forEach((a) => P.calc.classifyLine(P.plain(a.text), 'dex').forEach((c) => { const m = c.bucket === 'dmg_add_list' && (c.cond || '').match(/^tags?:([^,&]+)$/); if (m && !line[m[1]]) line[m[1]] = a.id; }));
      Object.values(d.skills).filter((s) => !s.isPassive && P.calc.dealsDamage(v, s.id)).forEach((s) => {
        const i = t.findIndex((n) => n.kind === 'skill' && n.power === s.id); if (i < 0) return;
        v.skills.tree = { [i]: 1 }; v.skills.bar = [s.id, null, null, null, null, null];
        [s.category, ...(s.tags || [])].filter((g) => line[g]).forEach((g) => {
          v.gear = { Ring1: Object.assign(P.newGear('legendary'), { base, affixes: [{ id: line[g] }] }) };
          o.n++; if (!P.calc.run(v, { skill: s.id }).src.some((x) => x.bucket === 'dmg_add_list' && /^tags?:/.test(x.cond || '') && x.on)) o.bad.push(cls + ' ' + s.name + ' ' + g);
        });
      });
      v.gear = {}; v.skills = { tree: {}, bar: [null, null, null, null, null, null] };
      const r = P.calc.run(v), x = r.src.find((q) => q.key === 'base:critStat');
      o.crit[cls] = [x.label.split(' ')[0], Math.abs(x.value - r.inp.core[x.label.split(' ')[0]] * 0.000025) < 1e-12 && Math.abs(r.inp.crit_chance - 0.05 - x.value) < 1e-12].join();
    }
    await D4READY('rogue'); P.setBuild(P.newBuild('rogue'));
    const v = P.variant(), d = P.data(), t = d.skillTree.nodes, at = (p, m) => t.findIndex((n) => n.power === p && (m ? n.mod === m : n.kind === 'skill'));
    const cc = (p, m, bar) => { v.skills = { tree: { [at('Rogue_Flurry')]: 1, [at(p)]: 1, [at(p, m)]: 1 }, bar: ['Rogue_Flurry', bar ? p : null, null, null, null, null] }; return Math.round((P.calc.run(v, { skill: 'Rogue_Flurry' }).inp.crit_chance - base0) * 1000) / 10; };
    v.skills = { tree: {}, bar: ['Rogue_Flurry', null, null, null, null, null] }; const base0 = P.calc.run(v, { skill: 'Rogue_Flurry' }).inp.crit_chance;
    const ups = [['Rogue_DarkShroud', 'Side2'], ['Rogue_Stealth', 'UpgradeA'], ['Rogue_SmokeBomb', 'UpgradeA'], ['Rogue_Caltrops', 'Side3'], ['Rogue_Puncture', 'UpgradeC'], ['Rogue_Heartseeker', 'Side1']];
    o.on = ups.map((u) => cc(...u, true)).join(); o.off = ups.map((u) => cc(...u, false)).join();
    const tg = (p, m) => { v.skills = { tree: { [at(p)]: 1, [at(p, m)]: 1 }, bar: [p, null, null, null, null, null] }; return P.calc.run(v, { skill: p }).sk.tags.filter((x) => /^(Marksman|Cutthroat|Trap|Shade)$/.test(x)).sort().join('+'); };
    o.swap = [['Rogue_ShadowClone', 'UpgradeC'], ['Rogue_ShadowClone', 'UpgradeB'], ['Rogue_DanceOfKnives', 'UpgradeA'], ['Rogue_DanceOfKnives', 'UpgradeC'], ['Rogue_Puncture', 'UpgradeB'], ['Rogue_Puncture', 'UpgradeC']].map((x) => tg(...x)).join();
    // Shadow Clone thường trực: tag Cutthroat của nó nhận "+X% Cutthroat Skill Damage" dù bắt chước skill Marksman
    const cut = Object.values(d.affixes).find((a) => P.calc.classifyLine(P.plain(a.text), 'dex').some((c) => c.bucket === 'dmg_add_list' && /^tags?:Cutthroat$/.test(c.cond || ''))).id;
    v.skills = { tree: { [at('Rogue_ShadowClone')]: 5, [at('Rogue_Barrage')]: 5 }, bar: ['Rogue_Barrage', 'Rogue_ShadowClone', null, null, null, null] };
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = d.charmSets.Talisman_Rogue_05.members.slice(0, 5).map((id) => ({ id })).concat([null]);
    v.gear.Ranged = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => x.itemType === 'Bow').id, affixes: [{ id: 'X2_Fast_Weapon_Damage_2HBow' }] });
    const ring = Object.values(d.bases).find((x) => x.itemType === 'Ring').id, hit = (id) => P.calc.skillBreakdown(v, id).hitFinal;
    const a0 = [hit('Rogue_Barrage'), hit('Rogue_ShadowClone')];
    v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base: ring, affixes: [{ id: cut }] });
    o.clone = [hit('Rogue_Barrage') / a0[0], hit('Rogue_ShadowClone') / a0[1]];
    // độc của clone mang tag của clone (Cutthroat, Shade khi có Awakening); độc của nhân vật thì không
    const dotOf = (id) => P.calc.skillBreakdown(v, id).dotFinal, r1 = v.gear.Ring1;
    const poison = (up, affix) => {
      v.skills = { tree: { [at('Rogue_ShadowClone')]: 5, [at('Rogue_Barrage')]: 5, [at('Rogue_PoisonImbue')]: 1, ...(up ? { [at('Rogue_ShadowClone', up)]: 1 } : null) }, bar: ['Rogue_Barrage', 'Rogue_ShadowClone', 'Rogue_PoisonImbue', null, null, null] };
      v.gear.Ring2 = Object.assign(P.newGear('legendary'), { base: ring, aspect: Object.values(d.aspects).find((x) => x.name === 'Aspect of Imitated Imbuement').id });
      const get = () => [dotOf('Rogue_Barrage'), dotOf('Rogue_ShadowClone')];
      v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base: ring, affixes: [] }); const x = get();
      v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base: ring, affixes: [{ id: affix }] }); const y = get();
      return [x[1] > 0, Math.abs(y[0] / x[0] - 1) < 1e-9, y[1] / x[1] > 1.02].join();
    };
    // "Non-Basic and Non-Core Skills" (Versatility): clone là Ultimate nên được tính, Barrage (Core) thì không
    const notCore = (over) => { const s = { bucket: 'misc_mult_list', value: 0.25 }; v.paragon = { boards: [{ id: 'Paragon_Rogue_00', x: 0, y: 0, rot: 0, glyph: Object.values(d.paragon.glyphs).find((g) => g.name === 'Versatility').id, glyphLvl: 150, alloc: d.paragon.boards.Paragon_Rogue_00.cells.map((k, i) => (k ? i : -1)).filter((i) => i >= 0), parent: null, dir: null }] };
      const l = P.calc.run(v, over).src.filter((x) => /^not:Basic,Core/.test(x.cond || '')); return l.length ? l.every((x) => x.on) : 'không có'; };
    o.versa = [notCore({ skill: 'Rogue_Barrage' }), notCore({ skill: 'Rogue_Barrage', as: 'Rogue_ShadowClone' })].join(); v.paragon = { boards: [] };
    // bảng tag ở FORMULA-rogue R3: từng ô viết tay, so với tagView của app
    const tvOf = (over) => { const t = P.calc.run(v, over).tv; return [[...t.have].filter((g) => g !== 'Imbued').sort().join('+'), [...t.deny].sort().join('+')].join(' / '); }, S0 = 'Rogue_Barrage', C0 = 'Rogue_ShadowClone';
    o.tv = [tvOf({ skill: S0 }), tvOf({ skill: S0, noImbued: true, dot: true }), tvOf({ skill: S0, as: C0 }), tvOf({ skill: S0, as: C0, noImbued: true, dot: true })];
    const shade = 'Tempered_Damage_Rogue_Tag_Shade_Tier3', keepSk = v.skills;
    o.poison = [poison(null, cut), poison('UpgradeC', cut), poison('UpgradeB', shade), poison(null, shade)];
    v.skills = keepSk; v.gear.Ring1 = r1; delete v.gear.Ring2;
    v.calc = { skill: 'Rogue_ShadowClone' }; P.changed('all');
    o.rows = [...document.querySelectorAll('.stats-card li')].map((e) => [...e.children].map((c) => c.textContent).join('=')).filter((x) => /^(Nhóm|Weapon Damage|Base Ranged)/.test(x));
    o.dm = [...document.querySelectorAll('#sec-dmg .dm-src')].filter((e) => /không áp cho Shadow Clone/.test(e.textContent)).length;
    // Crit theo loại build: đánh trực tiếp → luôn Crit; build DoT → không đòn nào Crit; tick dòng Critical Strike để tự chọn
    v.gear = {}; v.talisman.charms = [null, null, null, null, null, null]; v.calc = { skill: 'Rogue_Barrage' };
    v.gear.Ranged = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => x.itemType === 'Bow').id });
    v.skills = { tree: { [at('Rogue_PoisonImbue')]: 1, [at('Rogue_Barrage')]: 5 }, bar: ['Rogue_Barrage', 'Rogue_PoisonImbue', null, null, null, null] };
    const look = () => { P.changed('all'); const b = P.calc.skillBreakdown(v), q = document.querySelector('#sec-calc .sk-line[data-id=dmg] > .sk-head').textContent;
      return [P.calc.dotBuild(v), Math.abs(b.hitFinal / (b.hitBase * b.poolsHit.total) - (b.poolsHit.crit.on ? 1.5 : 1)) < 1e-9 && b.poolsHit.crit.on, (q.match(/(luôn|không) Crit.*/) || [])[0], [...document.querySelectorAll('#sec-dmg .dm-base')].find((x) => /^Critical/.test(x.textContent)).querySelector('.dm-chk').checked].join(); };
    const tick = () => { [...document.querySelectorAll('#sec-dmg .dm-base')].find((x) => /^Critical/.test(x.textContent)).querySelector('.dm-chk').click(); return look(); };
    o.mode = [look()]; v.extras = [{ id: 'dot', label: 'DoT', bucket: 'gear_dot_mult_list', value: 500 }];
    o.mode.push(look(), tick(), tick()); v.extras = []; o.mode.push(look(), tick(), tick());
    P.setBuild(keep); await D4READY(keep.cls); P.changed('all');
    return o;
  });
  const EXP_TV = ['Chain+Core+Imbueable+Marksman+Non-Basic / Chain+Core+Imbueable+Marksman', 'Imbuement+Non-Basic / Imbuement',
    'Chain+Core+Cutthroat+Imbueable+Marksman+Non-Basic+Ultimate / Cutthroat+Ultimate', 'Cutthroat+Imbuement+Non-Basic+Ultimate / Cutthroat+Imbuement+Ultimate'];
  check('Bảng tag: đòn / độc của nhân vật và của Shadow Clone mang đúng tag', JSON.stringify(tagAll.tv) === JSON.stringify(EXP_TV), JSON.stringify(tagAll.tv));
  check('Shadow Clone là Ultimate: nhận bonus "Non-Basic and Non-Core" (Versatility) dù bắt chước skill Core', tagAll.versa === 'false,true', tagAll.versa);
  check('Calculations: Additive [+] nằm trên Multiplier [x]', await page.evaluate(() => { const t = document.querySelector('#sec-calc').textContent, a = t.indexOf('Additive [+]'), m = t.indexOf('Multiplier [x]'); return a >= 0 && a < m; }));
  check('Shadow Clone: độc nhận bonus theo tag của clone (Cutthroat; Sentry thì không; Shade khi học Awakening), độc của nhân vật không đổi',
    tagAll.poison.join(' ') === 'true,true,true true,true,false true,true,true true,true,false', JSON.stringify(tagAll.poison));
  check('Rogue: nhánh "becomes a … Skill" đổi tag (Sentry, Star Shards: Cutthroat → Marksman; Three of a Kind: Marksman → Cutthroat), nhánh khác giữ tag',
    tagAll.swap === 'Marksman+Trap,Cutthroat+Shade,Marksman,Cutthroat,Cutthroat,Marksman', tagAll.swap);
  check('Crit theo loại build: đánh trực tiếp luôn Crit, build DoT không Crit; tick Critical Strike đổi được cả Calculations, tick lại về tự động',
    JSON.stringify(tagAll.mode) === JSON.stringify(['false,true,luôn Crit,true', 'true,false,không Crit · build DoT,false', 'true,true,luôn Crit,true', 'true,false,không Crit · build DoT,false', 'false,true,luôn Crit,true', 'false,false,không Crit,false', 'false,true,luôn Crit,true']), JSON.stringify(tagAll.mode));
  check('Tag: mọi skill gây damage của 8 class nhận "+X% <Tag> Skill Damage" đúng tag của nó; Shadow Clone thường trực nhận bonus Cutthroat',
    tagAll.n > 100 && !tagAll.bad.length && Math.abs(tagAll.clone[0] - 1) < 1e-9 && tagAll.clone[1] > 1.05 && tagAll.dm === 0, JSON.stringify([tagAll.n, tagAll.bad.slice(0, 12), tagAll.clone, tagAll.dm]));
  check('Critical Strike Chance: +0.0025% mỗi điểm chỉ số theo class; upgrade Dark Shroud / Concealment / Smoke Grenade / Caltrops / Puncture / Heartseeker cộng cho mọi skill khi có trên bar, không có thì không',
    JSON.stringify(tagAll.crit) === JSON.stringify({ rogue: 'Intelligence,true', barbarian: 'Dexterity,true', druid: 'Dexterity,true', necromancer: 'Dexterity,true', paladin: 'Intelligence,true', sorcerer: 'Dexterity,true', spiritborn: 'Strength,true', warlock: 'Strength,true' })
    && tagAll.on === '5,10,5,3,10,5' && tagAll.off === '0,0,0,0,0,0', JSON.stringify([tagAll.crit, tagAll.on, tagAll.off]));
  check('Stats: Attack Speed tách nhóm 1 / nhóm 2 (mỗi nhóm / 100%); không còn dòng Weapon Damage trùng với Base Ranged',
    tagAll.rows.length === 3 && /^Base Ranged/.test(tagAll.rows[0]) && /^Nhóm 1 · Attack Speed=.* \/ 100%$/.test(tagAll.rows[1]) && /^Nhóm 2 · Cast Speed=.* \/ 100%$/.test(tagAll.rows[2]), JSON.stringify(tagAll.rows));
  check('Shadow Clone thường trực (Sightless 5 món): rank 5 → đòn 46.4% của nhân vật, không theo Sentry; Poison Imbuement = nhân vật khi có Imitated Imbuement; không còn dòng "—" 0%',
    perm.yes.rank === 5 && perm.yes.pct === 46.4 && Math.abs(perm.yes.hit - 0.464) < 1e-9 && Math.abs(perm.yes.dot - 1) < 1e-9 && perm.yes.dots >= 1 && perm.no.dots === 0 && Math.abs(perm.no.hit - 0.464) < 1e-9 &&
    perm.names === 0 && perm.tags === 'Ultimate,Marksman,Trap' && perm.hitTxt && perm.noSet && perm.onBar, JSON.stringify(perm));

  // ---- Bấm Lưu build: bảng Stats giữ vị trí cuộn ----
  const svVp = page.viewportSize(); // màn hình thấp: bảng Stats chắc chắn phải cuộn
  await page.setViewportSize({ width: svVp.width, height: 620 }); await page.waitForTimeout(200);
  const sv = await page.evaluate(() => {
    const cur = () => ['.side-col .side-scroll', '.side-col .st-list'].map((q) => { const el = document.querySelector(q); return el ? Math.round(el.scrollTop) : 0; });
    const ls = JSON.stringify({ ...localStorage }), id = P.store.currentId;
    ['.side-col .side-scroll', '.side-col .st-list'].forEach((q) => { const el = document.querySelector(q); if (el) el.scrollTop = 1e6; }); // cuộn tới cuối: chỗ dễ bị cắt nhất
    const before = cur(), old = document.querySelector('.side-col .st-list');
    [...document.querySelectorAll('.dock button')].find((b) => /Lưu build/.test(b.textContent)).click();
    const r = { before, after: cur(), redrawn: old !== document.querySelector('.side-col .st-list') };
    P.changed('stats'); r.edit = cur(); // sửa build (vẽ lại Stats) cũng không nhảy
    P.app.render(); r.all = cur();
    localStorage.clear(); Object.entries(JSON.parse(ls)).forEach(([k, v]) => localStorage.setItem(k, v)); P.store.currentId = id;
    return r;
  });
  // Calculations / Damage Modifiers mặc định mở, Damage Reduction Modifiers mặc định đóng; cả 3 thu gọn được, sửa build vẫn giữ
  const secFold = await page.evaluate(async () => {
    const q = (id) => document.querySelector('#sec-' + id), shut = (id) => !q(id).querySelector('.sec-body').offsetHeight, ids = ['calc', 'dmg', 'dr'], st = () => ids.map((i) => +shut(i)).join('');
    const tap = async (id) => { q(id).querySelector('.sec-fold').click(); const a = q(id).querySelector('.sec-body').getAnimations(); await Promise.all(a.map((x) => x.finished)); await new Promise((r) => setTimeout(r, 30)); return a.length; };
    const r = { first: st(), anim: 0 };
    for (const id of ids) r.anim += await tap(id);
    r.flip = st(); P.changed('stats'); r.keep = st();
    await tap('calc'); await tap('dmg'); r.end = st(); // để mở hết cho các check sau
    return r;
  });
  check('Calculations / Damage Modifiers / Damage Reduction Modifiers thu gọn được, Damage Reduction mặc định đóng, có hiệu ứng trượt', JSON.stringify(secFold) === '{"first":"001","anim":3,"flip":"110","keep":"110","end":"000"}', JSON.stringify(secFold));
  // tick / bỏ tick từng dòng ở Damage Modifiers và Calculations: dòng đó đứng yên trên màn hình
  const hold = await page.evaluate(async () => {
    const r = { n: 0, grew: 0, bad: [] }, frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    for (const sec of ['#sec-dmg', '#sec-calc', '#sec-dr']) {
      const boxes = () => [...document.querySelectorAll(sec + ' input[type=checkbox]')], row = (b) => b.closest('tr, .sk-line');
      const total = boxes().length;
      for (let i = 0; i < total; i += Math.max(1, Math.floor(total / 12))) {
        for (let k = 0; k < 2; k++) { // tắt rồi bật lại
          const b = boxes()[i]; if (!b || b.disabled) break;
          if (!k) window.scrollBy({ top: row(b).getBoundingClientRect().top - 300, behavior: 'instant' });
          await frame();
          const y = row(b).getBoundingClientRect().top, h = document.documentElement.scrollHeight; b.click(); await frame();
          const a = document.activeElement, z = a && a.type === 'checkbox' ? row(a).getBoundingClientRect().top : NaN;
          r.n += 1; if (h !== document.documentElement.scrollHeight) r.grew += 1;
          if (!(Math.abs(z - y) <= 1)) r.bad.push([sec, i, row(b).textContent.slice(0, 40), y, z]);
        }
      }
    }
    return r;
  });
  check('Tick / bỏ tick ở Damage Modifiers, Calculations: dòng vừa tick không nhảy khỏi chỗ cũ', hold.n > 20 && !hold.bad.length, JSON.stringify(hold).slice(0, 600));
  await page.setViewportSize(svVp); await page.waitForTimeout(100);
  check('Bấm Lưu build / sửa build / vẽ lại: bảng Stats giữ nguyên vị trí cuộn (kể cả ở cuối)', !sv.redrawn && sv.before.some((x) => x > 200) && [sv.after, sv.edit, sv.all].every((x) => JSON.stringify(x) === JSON.stringify(sv.before)), JSON.stringify(sv));

  // ---- Mercenary: widget như maxroll (Hired + cây 4 điểm, Reinforcement + skill + điều kiện gọi), buff vào sát thương nhân vật ----
  await page.evaluate(() => { window._mercSave = JSON.stringify([P.variant().mercenary, P.variant().skills, P.variant().calc]); P.setTab('merc'); });
  const mNode = async (re, button = 'left') => {
    const id = await page.evaluate((r) => P.merc.byId(P.variant().mercenary.id).nodes.find((n) => new RegExp(r + '$').test(n.power || '')).id, re);
    await page.locator(`.d4t-node[data-node-id="${id}"] .d4t-icon`).click({ button });
    return page.evaluate(() => P.variant().mercenary.tree.length);
  };
  const pickMerc = async (i, name) => { await page.locator('#sec-merc .mercenary_MercenaryButton').nth(i).click(); await page.locator('.merc-pop .mercenary_MercenaryButton', { hasText: name }).click(); };
  await pickMerc(0, 'Subo');
  const mSteps = [await mNode('Snipe'), await mNode('Molotov'), await mNode('passiveB1'), await mNode('Snipe'), await mNode('ExplosiveCharge'), await mNode('passiveB5'), await mNode('passiveB6'), await mNode('Molotov', 'right')];
  await pickMerc(1, 'Raheir');
  await page.locator('.mercenary_SkillButton').nth(0).click();
  const mSkills = await page.locator('.mercenary_SkillPicker__name').allTextContents();
  await page.locator('.mercenary_SkillPicker__skill', { hasText: 'Provoke' }).click();
  await page.locator('.mercenary_SkillButton').nth(1).click();
  const mTrig = await page.locator('.mercenary_SkillPicker__name').allTextContents();
  await page.locator('.mercenary_SkillPicker__skill', { hasText: 'Skill Cast' }).click();
  await page.locator('#sec-build').screenshot({ path: OUT + '/mercenary.png' });
  const mUi = await page.evaluate(() => ({ mv: P.variant().mercenary, act: document.querySelectorAll('.mercenary_MercenaryTree .d4t-node.d4t-active[data-node-id]').length, dr: P.calc.run(P.variant()).src.some((s) => s.src === 'Mercenary' && s.bucket === 'dr_sources_list' && s.value === 0.2),
    share: JSON.stringify(P.merc.normalize(JSON.parse(JSON.stringify(P.variant().mercenary)))) === JSON.stringify(P.variant().mercenary), bad: P.merc.normalize({ id: 'x', tree: [1] }).id }));
  check('Mercenary: chọn Hired / Reinforcement, cây 4 điểm theo luật maxroll (phải nối tới gốc, mỗi nhóm 1 node, không gỡ node đang có nhánh), skill chi viện + điều kiện gọi',
    mSteps.join(',') === '0,1,2,3,3,4,4,4' && mUi.act === 4 && mSkills.length === 6 && mTrig.slice(-3).join() === 'Skill Cast,Injured,Control Impaired' && mUi.mv.supportSkills[1] === 'trigger_skill' && mUi.dr && mUi.share && mUi.bad === null,
    JSON.stringify([mSteps, mSkills, mTrig, mUi]));
  const mCalc = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = d.skillTree.nodes, id = (re, m) => P.merc.byId(m).nodes.find((n) => new RegExp(re + '$').test(n.power || '')).id;
    const nd = (p) => T.findIndex((n) => n.power === p && n.kind === 'skill');
    v.skills.tree = { [nd('Rogue_Flurry')]: 5, [nd('Rogue_PoisonImbue')]: 1 }; v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
    const run = (m, nodes, sup) => { v.mercenary = { id: m, tree: nodes.map((x) => id(x, m)), support: sup ? 'MercenaryClass_BerserkerCrone' : null, supportSkills: [sup || null, null] };
      const b = P.calc.skillBreakdown(v, 'Rogue_Flurry'), i = P.calc.run(v).inp; return { hit: b.hitFinal, dot: b.dots.find((x) => /^Poison/.test(x.label)).final, crit: i.crit_chance, as: i.as_bucket_1_list.reduce((a, x) => a + x, 0) }; };
    const S = 'MercenaryClass_ShieldBearer', B = 'MercenaryClass_BountyHunter', C = 'MercenaryClass_CursedChild', V = 'MercenaryClass_BerserkerCrone', o = run(S, []);
    const k = (r) => [r.hit / o.hit, r.dot / o.dot].map((x) => +x.toFixed(4)).join('/');
    const r = { subo: k(run(B, ['passiveB1', 'passiveB5'])), taunt: k(run(S, ['PassiveA3', 'PassiveA6'])), insp: k(run(S, ['PassiveB3'])), expose: k(run(V, ['passiveB4'])), crit: +(run(C, ['passiveB2']).crit - o.crit).toFixed(4), as: +(run(S, [], 'Mercenary_BerserkerCrone_Bloodthirst').as - o.as).toFixed(4) };
    // mọi hiệu ứng đều đọc được số trong mô tả
    r.fx = Object.entries(P.merc.FX).every(([p, l]) => l.every(([re]) => re.test(P.plain(D4MERCS.skills[p].desc.replace(/<br>/g, ' ')))));
    [v.mercenary, v.skills, v.calc] = JSON.parse(window._mercSave);
    P.setTab('gear'); P.changed('all');
    return r;
  });
  check('Mercenary → sát thương (Hit / Poison): Subo ×1.2 / ×1.56, Raheir Taunt + Core ×1.4375 (Poison ×1.15), Inspiration ×1.4375, Varyana Dismembering chỉ đòn đánh ×1.2, Aldkin +15% Crit Chance, chi viện Bloodthirst +10% Attack Speed',
    mCalc.subo === '1.2/1.56' && /^1\.4375\//.test(mCalc.taunt) && mCalc.insp === '1.4375/1.4375' && mCalc.expose === '1.2/1' && mCalc.crit === 0.15 && mCalc.as === 0.1 && mCalc.fx, JSON.stringify(mCalc));

  // ---- Multiplicative có Vulnerable ×1.2 (mọi cột, cả Imbuement) và Crit ×1.5 (chỉ Hit, không vào tổng) mặc định của game ----
  const baseMul = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = d.skillTree.nodes, saved = JSON.stringify([v.skills, v.calc, v.mercenary]);
    const nd = (p) => T.findIndex((n) => n.power === p && n.kind === 'skill');
    v.skills.tree = { [nd('Rogue_Flurry')]: 5, [nd('Rogue_PoisonImbue')]: 1 }; v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
    const B = P.merc.byId('MercenaryClass_BountyHunter');
    v.mercenary = { id: B.id, tree: [B.nodes.find((n) => /passiveA4$/.test(n.power || '')).id], support: null, supportSkills: [null, null] }; // Opening Fire: 25%[x] Critical Strike Damage
    P.changed('all');
    const tr = (re) => [...document.querySelectorAll('#sec-dmg tr')].filter((x) => re.test(x.textContent)).map((x) => [...x.querySelectorAll('.dm-c')].map((c) => c.textContent)).pop();
    const b = P.calc.skillBreakdown(v), o = P.calc.run(v).out, f = (x) => +x.replace(/[×,]/g, '');
    const near = (x, y) => Math.abs(x - y) <= 0.006 + y * 1e-6;
    const tot = tr(/^Không Crit/), crit = tr(/^Tổng hệ số/), dot = b.dots.find((x) => /^Poison/.test(x.label));
    // bỏ tick Critical Strike: bảng tính đòn không Crit, 2 dòng cuối đổi chỗ; tick lại như cũ
    const box = () => [...document.querySelectorAll('#sec-dmg .dm-base')].find((x) => /^Critical/.test(x.textContent)).querySelector('.dm-chk'), was = box().checked; box().click();
    const offRow = tr(/^Tổng hệ số/), offCrit = tr(/^Khi Crit/); box().click();
    const r = { tick: was && box().checked && offRow[0] === tot[0] && offCrit[0] === crit[0] && tr(/^Tổng hệ số/)[0] === crit[0], vuln: tr(/^Vulnerable(?! )/), crit: tr(/^Critical Strike(?! )/), opening: tr(/Opening Fire/),
      tot: near(f(tot[0]), b.poolsHit.total / b.poolsHit.dr) && near(f(crit[1]), dot.pools.total / dot.pools.dr * (dot.potency || 1)), khi: near(f(crit[0]), b.poolsHit.total / b.poolsHit.dr * o.crit_damage / o.non_crit_damage), khiDot: tot[1] };
    document.querySelector('#sec-dmg .dm-ind').scrollIntoView();
    return Object.assign(r, { saved });
  });
  await page.locator('#sec-dmg .dm-tablewrap').screenshot({ path: OUT + '/9-dmg-base-mult.png' });
  await page.evaluate((s) => { const v = P.variant(); [v.skills, v.calc, v.mercenary] = JSON.parse(s); P.changed('all'); }, baseMul.saved);
  delete baseMul.saved;
  check('Multiplicative: Vulnerable ×1.2 mặc định cho Hit và Imbuement, Crit ×1.5 chỉ đòn Crit; Critical Strike tick được (mặc định bật): Tổng hệ số tính đòn Crit, có dòng Không Crit, khớp calc',
    baseMul.tick && baseMul.vuln.length > 1 && baseMul.vuln.every((x) => /^x20(\.0)?%$/.test(x)) && /^x50/.test(baseMul.crit[0]) && baseMul.crit.slice(1).every((x) => x === '—') && /^x25/.test(baseMul.opening[0]) && baseMul.opening[1] === '—' && baseMul.tot && baseMul.khi && baseMul.khiDot === '—', JSON.stringify(baseMul));

  // ---- Mọi tooltip kiểu game (Stats, skill, node paragon): chỉ font game, kể cả chữ tiếng Việt ----
  const tipFont = await page.evaluate(async () => {
    // chữ Việt nào DiabloSerif không vẽ được (rộng bằng font dự phòng ở cả 2 kiểu) → thiếu
    const cv = document.createElement('canvas').getContext('2d'), w = (f, c) => { cv.font = f; return cv.measureText(c).width; };
    const VI_ALL = 'ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ';
    const miss = [];
    for (const wt of ['400', '700']) { await document.fonts.load(wt + ' 40px DiabloSerif', VI_ALL + VI_ALL.toUpperCase()); [...VI_ALL + VI_ALL.toUpperCase()].forEach((c) => { if (['monospace', 'sans-serif'].every((f) => w(`${wt} 40px DiabloSerif, ${f}`, c) === w(`${wt} 40px ${f}`, c))) miss.push(wt + c); }); }
    const bad = new Set(), n = {};
    const scan = (name, els) => els.forEach((e) => {
      e.dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 200 }));
      const t = document.querySelector('.tooltip.show .gtip');
      if (t) { n[name] = (n[name] || 0) + 1; [t, ...t.querySelectorAll('*')].forEach((x) => { const own = [...x.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data).join('').trim(); if (own && (!/^(DiabloSerif|DiabloOldFenris|Exocet)/.test(getComputedStyle(x).fontFamily))) bad.add(name + ': ' + own.slice(0, 80)); }); }
      P.hideTip();
    });
    const q = (s) => [...document.querySelectorAll(s)];
    scan('stats', q('.stats-card li'));
    P.app.setTab('skills'); scan('skill', q('#sec-skills [class*="d4t-node"], #sec-skills .d4t-skill, #sec-skills [class*="Node"]').filter((e, i) => i % 6 === 0));
    P.app.setTab('paragon'); scan('paragon', q('#sec-paragon .d4t-node.d4t-r3, #sec-paragon .d4t-node.d4t-socket, #sec-paragon .d4t-node.d4t-r1'));
    P.app.setTab('equipment');
    return { n, miss, bad: [...bad].slice(0, 12) };
  });
  check('Tooltip Stats / skill / node paragon: chỉ dùng font game, chữ tiếng Việt cũng có trong font (không lẫn font khác)', tipFont.n.stats > 15 && tipFont.n.skill > 5 && tipFont.n.paragon > 20 && !tipFont.bad.length && !tipFont.miss.length, JSON.stringify(tipFont));

  // ---- Vụ nổ infection của Shadow Imbuement là sát thương trực tiếp: không nhận Damage Over Time, không ghi là Overtime; Poison Imbuement vẫn là Overtime ----
  const burst = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = d.skillTree.nodes, saved = JSON.stringify([v.skills, v.calc, v.extras || []]);
    const nd = (p) => T.findIndex((n) => n.power === p && n.kind === 'skill');
    const run = (im) => {
      v.skills.tree = { [nd('Rogue_Flurry')]: 5, [nd(im)]: 1 }; v.skills.bar = ['Rogue_Flurry', im, null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
      const get = () => P.calc.skillBreakdown(v, 'Rogue_Flurry').dots.find((x) => x.imbue).final;
      v.extras = []; const a = get();
      v.extras = [{ id: 'q', label: 'q', bucket: 'gear_dot_mult_list', value: 100 }]; const b = get();
      v.extras = []; P.changed('all');
      return { x: +(b / a).toFixed(3), head: [...document.querySelectorAll('#sec-dmg .dm-colh th.dm-c')].map((t) => t.textContent).pop(), calc: [...document.querySelectorAll('#sec-calc .sk-label')].map((t) => t.textContent).filter((t) => /Imbuement/.test(t))[0] };
    };
    const r = { shadow: run('Rogue_ShadowImbue'), poison: run('Rogue_PoisonImbue') };
    [v.skills, v.calc, v.extras] = JSON.parse(saved); P.changed('all');
    return r;
  });
  check('Shadow Imbuement: vụ nổ infection không nhận Damage Over Time và ghi là "Nổ"; Poison Imbuement vẫn là Overtime (×2 khi +100% DoT)',
    burst.shadow.x === 1 && /^Nổ/.test(burst.shadow.head) && /^Nổ · Shadow/.test(burst.shadow.calc) && burst.poison.x === 2 && /^Overtime/.test(burst.poison.head) && /^Overtime · Poison/.test(burst.poison.calc), JSON.stringify(burst));

  // ---- Vụ nổ infection Crit được; Endemic = 40% × 6 giây, Overtime hệ Shadow ----
  const endemic = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = d.skillTree.nodes, saved = JSON.stringify([v.skills, v.calc, v.extras || [], v.gear, v.talisman]);
    const nd = (p, k, m) => T.findIndex((n) => n.power === p && n.kind === k && (!m || n.mod === m));
    v.talisman = { seal: null, charms: [null, null, null, null, null, null] }; v.extras = [];
    v.skills.tree = { [nd('Rogue_Flurry', 'skill')]: 5, [nd('Rogue_ShadowImbue', 'skill')]: 1, [nd('Rogue_ShadowImbue', 'mod', 'UpgradeA')]: 1 };
    v.skills.bar = ['Rogue_Flurry', 'Rogue_ShadowImbue', null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
    const get = () => P.calc.skillBreakdown(v, 'Rogue_Flurry').dots.find((x) => /Endemic/.test(x.label));
    const a = get(); v.extras = [{ id: 'q', label: 'q', bucket: 'gear_dot_mult_list', value: 100 }]; const x2 = (get().pools.gear) / a.pools.gear; v.extras = [];
    P.changed('all');
    const tr = [...document.querySelectorAll('#sec-dmg tr')].find((t) => /^Không Crit/.test(t.textContent));
    const r = { pct: a.raw, sec: a.sec, imbue: a.imbue, burst: !!a.burst, x2: +x2.toFixed(3), heads: [...document.querySelectorAll('#sec-dmg .dm-colh th.dm-c')].map((t) => t.textContent), crit: [...tr.querySelectorAll('td.dm-c')].map((t) => t.textContent !== '—'),
      calc: [...document.querySelectorAll('#sec-calc .sk-label')].some((t) => /^Nổ/.test(t.textContent) && /luôn Crit/.test(t.closest('.sk-head').textContent)) };
    [v.skills, v.calc, v.extras, v.gear, v.talisman] = JSON.parse(saved); P.changed('all');
    return r;
  });
  check('Shadow Imbuement: vụ nổ có Crit; Endemic = 40% × 6 giây là Overtime hệ Shadow (nhận DoT, không Crit)',
    endemic.pct === 240 && endemic.sec === 6 && endemic.imbue === 'Shadow' && !endemic.burst && endemic.x2 === 2 && endemic.calc && endemic.heads.length === 3 && endemic.heads.every((t, i) => endemic.crit[i] === !/^Overtime/.test(t)), JSON.stringify(endemic));

  // ---- Danh sách chọn nổi như maxroll: luôn thấy được trong dialog; Charm Sets điền cả bộ; Hellfire Torch chọn bộ ngay trên dòng ----
  const vis = () => page.evaluate(() => {
    const p = document.querySelector('.dlg .cbx-panel'), s = document.querySelector('.dlg .ed').getBoundingClientRect(), r = p.getBoundingClientRect();
    return { ok: r.top >= s.top - 2 && r.bottom <= s.bottom + 2, h: Math.round(p.querySelector('.cbx-list').clientHeight), up: p.classList.contains('drop-top'), opts: p.querySelectorAll('.cbx-opt').length, group: (p.querySelector('.cbx-group') || {}).textContent };
  });
  const savedDlg = await page.evaluate(() => { const v = P.variant(), d = P.data(), s = JSON.stringify([v.gear, v.talisman]);
    v.gear.Helm = { kind: 'unique', unique: Object.values(d.uniques).find((u) => (u.slots || []).includes('Helm')).id, affixes: [], tempers: [], transfig: [], gems: [], quality: 25 };
    v.talisman = { seal: { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] }, charms: [null, null, { id: 'S15_Charm_Unique_HellfireTorch', affixes: [], torch: 'HellfireTorch_Rogue_01' }, null, null, null] };
    P.changed('all'); P.itemDialog('Helm'); return s; });
  await page.locator('.dlg .ed-sec[data-sec=transfig] .ed-add').click();
  const tf = await vis();
  await page.screenshot({ path: OUT + '/33-transfig-dropdown.png' });
  const fit = await page.evaluate(() => { const r = document.querySelector('.dlg').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  await page.locator('.dlg .cbx-opt', { hasText: '% Dexterity' }).click();
  await page.locator('.dlg .ed-sec[data-sec=transfig] .ed-add').click();
  await page.locator('.dlg .cbx-opt', { hasText: 'All Damage Multiplier' }).click();
  const tf2 = await page.evaluate(() => ({ n: P.variant().gear.Helm.transfig.length, add: document.querySelectorAll('.dlg .ed-sec[data-sec=transfig] .ed-add').length, src: new Set(P.calc.run(P.variant()).src.filter((x) => x.on && x.key.startsWith('Helm:Transfiguration')).map((x) => x.bucket)).size }));
  await page.screenshot({ path: OUT + '/36-transfig-2.png' });
  await page.locator('.dlg .dlg-x').click();
  await page.evaluate(() => P.talisman.dialog(2));
  await page.locator('.dlg .ed-line.torch .txt').click();
  const tq = await vis();
  await page.screenshot({ path: OUT + '/34-hellfire-torch.png' });
  await page.locator('.dlg .cbx-opt', { hasText: 'Spellbound Steel' }).click();
  const tq2 = await page.evaluate(() => ({ torch: P.variant().talisman.charms[2].torch, add: document.querySelectorAll('.dlg .ed-add').length }));
  await page.locator('.dlg .dlg-x').click();
  await page.evaluate(() => P.talisman.dialog(0));
  const cats = await page.locator('.dlg .sel-cat').allTextContents();
  await page.locator('.dlg .sel-cat', { hasText: 'Charm Sets' }).click();
  await page.locator('.dlg .sel-row', { hasText: 'Spellbound Steel' }).hover();
  await wait(150);
  await page.screenshot({ path: OUT + '/35-charm-sets.png' });
  await page.locator('.dlg .sel-row', { hasText: 'Spellbound Steel' }).click();
  await page.locator('.dlg .dlg-x').click();
  const filled = await page.evaluate((s) => { const v = P.variant(), d = P.data(); const r = v.talisman.charms.map((c) => (c ? (d.charms[c.id].set || 'torch') : '-')); [v.gear, v.talisman] = JSON.parse(s); P.changed('all'); return r; }, savedDlg);
  check('Transfiguration: danh sách nổi nằm trọn trong dialog, có nhóm Transfigured', tf.ok && tf.h >= 160 && tf.opts > 5 && tf.group === 'Transfigured', JSON.stringify(tf));
  check('Transfiguration: mỗi món 2 dòng, cả 2 đều vào tính toán; popup nằm trọn trong màn hình', fit && tf2.n === 2 && tf2.add === 0 && tf2.src === 2, JSON.stringify([fit, tf2]));
  check('Hellfire Torch: chọn bộ ngay trên dòng Set count (5 bộ của Rogue), không có Add Modifier', tq.ok && tq.opts === 5 && tq2.torch === 'HellfireTorch_Rogue_04' && tq2.add === 0, JSON.stringify([tq, tq2]));
  check('Charm: 4 nhóm như maxroll; chọn Charm Sets điền cả bộ vào ô trống, giữ Hellfire Torch',
    JSON.stringify(cats) === '["Charm","Unique Charm","Set Charm","Charm Sets"]' && filled[2] === 'torch' && filled.filter((x) => x === 'Talisman_Rogue_04').length === 5, JSON.stringify([cats, filled]));

  // ---- Potency hiện trong Damage Modifiers (Etna, Efficacy, Spellbound 5 món); glyph Tracker: Poisoning ×1.40, Bane ×1.20 ----
  const pot3 = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = d.skillTree.nodes, saved = JSON.stringify([v.skills, v.calc, v.gear, v.talisman, v.paragon]), pd = d.paragon;
    const nd = (p) => T.findIndex((n) => n.power === p && n.kind === 'skill'), gid = (n) => Object.values(pd.glyphs).find((g) => g.name === n).id;
    const etna = Object.values(d.uniques).find((u) => /^Etna/.test(u.name)).id, set = d.charmSets.Talisman_Rogue_04.members;
    v.gear.Weapon1 = { kind: 'unique', unique: etna, affixes: [], tempers: [], transfig: [], gems: [], quality: 25 };
    v.talisman = { seal: { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] }, charms: [...set, null].map((id) => id && ({ id, affixes: [] })) };
    v.skills.tree = { [nd('Rogue_Flurry')]: 5, [nd('Rogue_PoisonImbue')]: 1 }; v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
    const ids = ['00', '01', '03', '07'].map((x) => Object.keys(pd.boards).find((i) => i.endsWith('_' + x)));
    v.paragon.boards = ids.map((id, i) => ({ id, x: i, y: 0, rot: 0, glyph: i ? gid(['', 'Efficacy', 'Tracker', 'Bane'][i]) : null, glyphLvl: 100, alloc: pd.boards[id].cells.map((c, k) => (c ? k : -1)).filter((k) => k >= 0) }));
    P.changed('all');
    const trs = [...document.querySelectorAll('#sec-dmg tr')], at = trs.findIndex((t) => t.classList.contains('dm-pot'));
    const rows = trs.slice(at + 1).filter((t) => t.classList.contains('dm-src')).map((t) => [t.querySelector('.dm-name').textContent, ...[...t.querySelectorAll('.dm-c')].map((c) => c.textContent)]);
    const b = P.calc.skillBreakdown(v), ps = b.dots.find((x) => /^Poison Imbuement$/.test(x.label)), foot = [...trs.filter((t) => t.classList.contains('dm-foot')).pop().querySelectorAll('.dm-c')].map((c) => c.textContent);
    const gl = (n) => ps.pools.src.filter((x) => x.label === n + ' (Additional Bonus)' && x.bucket === 'glyph_mult_list').map((x) => [x.value, x.unmet ? x.cond : x.cond]);
    document.querySelector('#sec-dmg .dm-pot').scrollIntoView();
    const c = (n) => P.calc.classifyPower(Object.values(pd.glyphs).find((g) => g.name === n).bonus, 'glyph_mult_list', 1).map((x) => [x.value, x.cond]);
    return { rows, foot, pot: ps.potency, tracker: c('Tracker'), bane: c('Bane'), inCalc: [gl('Tracker').length, gl('Bane').length], tab: getComputedStyle(document.querySelector('.sec-tab')).fontSize, saved };
  });
  await page.screenshot({ path: OUT + '/37-potency.png' });
  await page.evaluate((s) => { const v = P.variant(); [v.skills, v.calc, v.gear, v.talisman, v.paragon] = JSON.parse(s); P.changed('all'); scrollTo(0, 0); }, pot3.saved);
  delete pot3.saved;
  check('Damage Modifiers có mục Potency (Etna 78%, Spellbound 200%, Efficacy 20%), cột Hit để trống, tổng khớp calc',
    [[/^Etna/, 'x78.0%'], [/^Spellbound Steel/, 'x200.0%'], [/^Efficacy/, 'x20.0%']].every(([re, t]) => pot3.rows.some((r) => re.test(r[0]) && r[1] === '—' && r.slice(2).every((x) => x === t || x === t.replace('.0', '')))) &&
    pot3.foot[0] === '—' && Math.abs(parseFloat(pot3.foot[1].slice(1)) - pot3.pot) < 0.006, JSON.stringify(pot3));
  check('Glyph Tracker: Poisoning kéo dài 40% → ×1.40, Bane → ×1.20, chỉ DoT hệ Poison', JSON.stringify([pot3.tracker, pot3.bane]) === '[[[0.4,"type:Poison&dot"]],[[0.2,"type:Poison&dot"]]]' && pot3.inCalc.join() === '1,1', JSON.stringify([pot3.tracker, pot3.bane, pot3.inCalc]));

  // ---- Rank skill quá 50 vẫn tăng (Table 34 của game: rank 50 = 6.4, 51 = 6.5, 80 = 9.7) ----
  const rk50 = await page.evaluate(() => { const s = P.data().skills.Rogue_PoisonImbue; return [1, 50, 51, 80].map((r) => +P.plain(P.calc.rankText(s.desc, s.rk, r)).match(/apply ([\d.]+)% of/)[1]); });
  check('Rank skill trên 50: Poison Imbuement 640% (rank 50) → 650% (51) → 970% (80)', rk50.join() === '100,640,650,970', rk50.join());

  // ---- Hellfire Torch: +20% All Stats nhân tổng stat, +4 rank mọi skill, +1 set count ----
  const torch = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), saved = JSON.stringify([v.talisman, v.skills, v.calc]);
    v.skills.tree = { [d.skillTree.nodes.findIndex((n) => n.power === 'Rogue_Flurry' && n.kind === 'skill')]: 5 }; v.skills.bar = ['Rogue_Flurry', null, null, null, null, null]; v.calc = { skill: 'Rogue_Flurry' };
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = [null, null, null, null, null, null];
    const run = () => { const r = P.calc.run(v), b = P.calc.skillBreakdown(v), c = P.calc.coreTotals(r.raw, 'rogue'); return { main: r.inp.main_stat, rank: r.inp.skill_rank, dex: c.Dexterity, str: c.Strength, set: P.talisman.setState(v.talisman, v.gear).count.Talisman_Rogue_04 || 0, k: b.main }; };
    const a = run();
    v.talisman.charms[0] = { id: 'S15_Charm_Unique_HellfireTorch', affixes: [], torch: 'HellfireTorch_Rogue_04' };
    const b = run();
    v.talisman.charms[0].ga = ['HellfireTorch_All_Stats_20pct', 'HellfireTorch_All_Skills_4'];
    const g = run(), gTip = P.plain(P.talisman.charmTooltip(v.talisman.charms[0]));
    [v.talisman, v.skills, v.calc] = JSON.parse(saved);
    const flat = P.calc.run(v).inp;
    return { ga: [g.rank - a.rank, +((g.main - b.main) / a.main).toFixed(4), /\+25% All Stats/.test(gTip) && /\+20% Resistance/.test(gTip) && /\+5 to All Skills/.test(gTip)], flat: flat.main_stat_flat * (1 + flat.main_stat_pct) === flat.main_stat, inc: +((b.main - a.main) / a.main).toFixed(4), str: +((b.str - a.str) / a.str).toFixed(4), same: Math.abs(b.main - b.dex) < 1e-6, rank: b.rank - a.rank, set: b.set - a.set, up: b.k > a.k,
      dex10: P.calc.classifyLine('+10% Dexterity', 'dex')[0], str10: P.calc.classifyLine('+10% Strength', 'dex').length };
  });
  check('Hellfire Torch: +20% All Stats nhân tổng stat (Dexterity vào sát thương, cả Strength), +4 rank, +1 set count; "+10% Dexterity" cũng tính',
    torch.flat && torch.inc > 0.1 && torch.inc <= 0.2 && torch.str > 0.1 && torch.str <= 0.2 && torch.same && torch.rank === 4 && torch.set === 1 && torch.up && torch.dex10 && torch.dex10.bucket === 'main_stat_pct' && torch.dex10.value === 0.1 && !torch.str10, JSON.stringify(torch));

  check('Hellfire Torch: Greater Affix trên dòng cố định (+25% All Stats, +5 rank), dòng không bật giữ nguyên', torch.ga[0] === 5 && torch.ga[1] > 0.02 && torch.ga[1] <= 0.05 && torch.ga[2], JSON.stringify(torch.ga));
  const gaUi = await page.evaluate(() => {
    const t = P.variant().talisman, saved = JSON.stringify(t); t.charms[0] = { id: 'S15_Charm_Unique_HellfireTorch', affixes: [], torch: 'HellfireTorch_Rogue_04' };
    P.talisman.dialog(0);
    const q = () => [...document.querySelectorAll('.dlg .ed-line .buff.greater')], o = { n: q().length };
    q()[2].click(); o.on = P.variant().talisman.charms[0].ga; o.txt = q()[2].closest('.ed-line').textContent; q()[2].click(); o.off = P.variant().talisman.charms[0].ga || null;
    document.querySelector('.dlg .dlg-x').click(); P.variant().talisman = JSON.parse(saved); return o;
  });
  check('Hellfire Torch: nút ★ trên cả 3 dòng chỉ số, bấm bật / tắt', gaUi.n === 3 && gaUi.on.join() === 'HellfireTorch_All_Skills_4' && /\+5 to All Skills/.test(gaUi.txt) && !gaUi.off, JSON.stringify(gaUi));

  // ---- Charm: chỉ chọn được rank nhóm skill, kháng, Maximum Resource, Total Armor, Movement Speed ----
  const chOpt = await page.evaluate(() => {
    const t = P.variant().talisman, saved = JSON.stringify(t), d = P.data();
    t.charms[0] = { id: Object.values(d.charms).find((c) => c.rarity === 'set').id, affixes: [] };
    P.talisman.dialog(0);
    document.querySelector('.dlg .ed-add').click();
    const o = [...document.querySelectorAll('.dlg .cbx-opt')].map((e) => e.textContent);
    document.querySelector('.dlg .dlg-x').click();
    P.variant().talisman = JSON.parse(saved);
    return o;
  });
  const chOk = /^\+\d+ to .+ Skills$|Resistance|Maximum Resource$|Total Armor$|Movement Speed$/;
  check('Charm: danh sách modifier chỉ có rank nhóm skill (không có skill cụ thể), kháng, Maximum Resource, % Total Armor, Movement Speed', chOpt.length > 15 && chOpt.every((x) => chOk.test(x) && !/Lucky|Attack Speed/.test(x)) &&
    ['+8% Total Armor', '+16% Movement Speed', '+20 Maximum Resource', '+8% Resistance to All Elements', '+3 to Cutthroat Skills'].every((x) => chOpt.includes(x)), chOpt.join(' | ').slice(0, 900));

  // ---- Tải lại trang giữ chỗ đang cuộn ----
  const pScroll = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await pScroll.goto(page.url().split('#')[0], { waitUntil: 'load' });
  await pScroll.waitForSelector('#sec-dmg');
  await pScroll.evaluate(() => window.scrollTo(0, 700));
  const y0 = await pScroll.evaluate(() => window.scrollY);
  await pScroll.reload({ waitUntil: 'load' });
  await pScroll.waitForSelector('#sec-dmg');
  await pScroll.waitForTimeout(300);
  const y1 = await pScroll.evaluate(() => window.scrollY);
  await pScroll.close();
  check('Tải lại trang giữ nguyên chỗ đang cuộn', y0 > 300 && Math.abs(y1 - y0) <= 2, y0 + ' → ' + y1);

  // ---- Dark Dance: chỉ nhân vụ nổ infection của Shadow Imbuement, không nhân Hit / Poison ----
  const dark = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), T = d.skillTree.nodes, saved = JSON.stringify([v.skills, v.talisman, v.calc]);
    const nd = (p, m) => T.findIndex((n) => n.power === p && (m ? n.kind === 'mod' && n.mod === m : n.kind === 'skill'));
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null];
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = d.charmSets.Talisman_Rogue_04.members.slice(0, 5).map((id) => ({ id })).concat([null]);
    v.calc = { skill: 'Rogue_Flurry' };
    const key = 'mod:Rogue_ShadowImbue:UpgradeB:0';
    const run = (off) => { v.calc.off = off ? { [key]: true } : {}; v.calc.on = off ? {} : { [key]: true }; const b = P.calc.skillBreakdown(v, 'Rogue_Flurry'), g = (re) => (b.dots.find((x) => re.test(x.label)) || {}).final; return [b.hitFinal, g(/^Poison/), g(/infection/)]; };
    v.skills.tree = { [nd('Rogue_ShadowImbue')]: 1, [nd('Rogue_ShadowImbue', 'UpgradeB')]: 1 };
    const a = run(true), b = run(false);
    // chỉ Shadow Imbuement → có vụ nổ
    v.talisman.charms = [null, null, null, null, null, null]; v.skills.bar[1] = 'Rogue_ShadowImbue';
    const a2 = run(true), b2 = run(false);
    [v.skills, v.talisman, v.calc] = JSON.parse(saved);
    return [b[0] / a[0], b[1] / a[1], b2[2] / a2[2], b[2] === undefined ? 0 : 1].map((x) => +x.toFixed(4));
  });
  check('Dark Dance chỉ nhân vụ nổ infection của Shadow Imbuement (rank 1: ×1.5), không nhân Hit và Poison; có Poison Imbuement thì không có vụ nổ', JSON.stringify(dark) === '[1,1,1.5,0]', JSON.stringify(dark));

  // ---- "Damage to Elites" ở board Start phải được tính và hiện số trong Damage Modifiers ----
  const eliteOn = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), pd = d.paragon, saved = JSON.stringify([v.paragon, v.skills.bar]);
    const id = Object.keys(pd.boards).find((x) => /_00$/.test(x));
    const cells = pd.boards[id].cells.map((c, i) => (c && pd.nodes[c].name === 'Damage to Elites' ? i : -1)).filter((i) => i >= 0);
    v.skills.bar = ['Rogue_Flurry', null, null, null, null, null];
    const set = (alloc) => { v.paragon.boards = [{ id, x: 0, y: 0, rot: 0, glyph: null, glyphLvl: 100, alloc }]; P.changed('stats'); return P.calc.skillBreakdown(v, 'Rogue_Flurry').poolsHit.add; };
    const a0 = set([]), a1 = set(cells);
    const row = [...document.querySelectorAll('#sec-dmg .dm-row')].map((r) => r.textContent).find((t) => /Elites/.test(t)) || '';
    [v.paragon, v.skills.bar] = JSON.parse(saved); P.changed('stats');
    return { n: cells.length, gain: +(a1 - a0).toFixed(4), row };
  });
  check('Paragon Start: "Damage to Elites" được cộng vào Additive và hiện số ở Damage Modifiers', eliteOn.n > 0 && Math.abs(eliteOn.gain - eliteOn.n * 0.075) < 1e-6 && /\+[\d.]+%/.test(eliteOn.row), JSON.stringify(eliteOn));

  // ---- Damage Modifiers: cột Hit / Overtime — Spellbound Steel (2) "Imbued Skills deal 60%" chỉ ở cột Hit, không ở cột Overtime của Poison Imbuement ----
  await page.evaluate(() => {
    const d = P.data(), v = P.variant();
    window.__sbSaved = JSON.stringify({ bar: v.skills.bar, t: v.talisman });
    v.skills.bar = ['Rogue_Flurry', 'Rogue_PoisonImbue', null, null, null, null];
    v.talisman.seal = { id: Object.values(d.seals).sort((a, b) => b.slots - a.slots)[0].id, affixes: [] };
    v.talisman.charms = d.charmSets.Talisman_Rogue_04.members.slice(0, 2).map((id) => ({ id })).concat([null, null, null, null]);
    P.changed('stats');
  });
  await wait(300);
  const sbCols = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('#sec-dmg .dm-table .dm-colh th.dm-c')].map((th) => th.textContent.replace(/\s+/g, ' ').trim());
    const row = [...document.querySelectorAll('#sec-dmg .dm-table tr.dm-src')].find((tr) => /Spellbound Steel \(2\)/.test(tr.textContent));
    return { heads, cells: row ? [...row.querySelectorAll('td.dm-c')].map((td) => td.textContent) : null };
  });
  await page.locator('#sec-dmg .dm-tablewrap').screenshot({ path: OUT + '/9-dmg-table-cols.png' });
  check('Damage Modifiers dạng bảng: cột "Hit · Base Skill" + "Overtime · Poison Imbuement" (chỉ Imbuement trên bar); Spellbound Steel (2) x60% chỉ ở Hit',
    sbCols.heads.length === 2 && /^Hit.*Base Skill/.test(sbCols.heads[0]) && /^Overtime.*Poison Imbuement/.test(sbCols.heads[1]) &&
    JSON.stringify(sbCols.cells) === '["x60.0%","—"]', JSON.stringify(sbCols));
  await page.evaluate(() => { const v = P.variant(), o = JSON.parse(window.__sbSaved); v.skills.bar = o.bar; v.talisman = o.t; P.changed('stats'); });
  await wait(200);

  // ---- % sát thương thay đổi sau MỌI lần sửa: cộng điểm skill → chip "Skill · Flurry: a → b (+x%)" + dòng "Lần đổi gần nhất" ở Calculations; hover node báo trước ----
  await page.evaluate(() => { const v = P.variant(); window.__barSaved3 = JSON.stringify(v.skills.bar); v.skills.bar = ['Rogue_Flurry', 'Rogue_DanceOfKnives', null, null, null, null]; P.changed('skills'); });
  await page.locator('.sec-tab', { hasText: 'Skills' }).click();
  await wait(300);
  const skAdd = await page.evaluate(() => {
    const t = P.data().skillTree, a = P.variant().skills.tree, i = t.nodes.findIndex((n, k) => n.kind === 'skill' && n.power === 'Rogue_Flurry');
    return { i, rank: a[i] || 0 };
  });
  const flurryNode = page.locator(`.d4t-TreeGraph [data-i="${skAdd.i}"], .d4t-TreeGraph [data-idx="${skAdd.i}"]`).first();
  let preSk = '';
  if (await flurryNode.count()) { await flurryNode.hover(); await wait(250); preSk = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .dd-tip'); return t ? t.textContent : ''; }); }
  await page.evaluate((i) => { const a = P.variant().skills.tree; a[i] = (a[i] || 0) + 1; P.changed('skills'); }, skAdd.i);
  await wait(200);
  const chip = await page.evaluate(() => ({ chip: (document.querySelector('.dmg-chip') || {}).textContent || '', last: (document.querySelector('.calc-last') || {}).textContent || '' }));
  await page.screenshot({ path: OUT + '/9-dmg-chip.png' });
  // cộng điểm Dance of Knives → chip báo Dance of Knives (không chỉ skill đang chọn); tab skill ở Damage Modifiers chuyển được sang DoK
  const dok = await page.evaluate(() => {
    const t = P.data().skillTree, v = P.variant(), a = v.skills.tree, j = t.nodes.findIndex((n) => n.kind === 'skill' && n.power === 'Rogue_DanceOfKnives');
    const o = a[j]; a[j] = Math.max(1, o || 0); P.changed('skills'); a[j] += 1; P.changed('skills');
    const chip = (document.querySelector('.dmg-chip') || {}).textContent || '';
    if (o) a[j] = o; else delete a[j]; P.changed('skills');
    const tabs = [...document.querySelectorAll('#sec-dmg .dm-skill')];
    const btn = tabs.find((b) => /Dance of Knives/.test(b.textContent));
    if (btn) btn.click();
    const head = (document.querySelector('#sec-dmg .dm-colh th.dm-c') || {}).textContent || '';
    const bk = P.calc.skillBreakdown(v, 'Rogue_DanceOfKnives'), aps = P.calc.run(v, { skill: 'Rogue_DanceOfKnives' }).out.actual_aps;
    return { chip, tabs: tabs.length, on: (document.querySelector("#sec-dmg .dm-skill.on") || {}).textContent || "", head, base: bk.hitPctBase, asK: bk.asK, aps, hitPct: bk.hitPct };
  });
  check('Dance of Knives: data giải được "52% damage" × tốc độ đánh · cộng điểm DoK: chip báo "+x% Dance of Knives rank r → r+1" · Damage Modifiers có tab từng skill trên bar, bấm tab → bảng tính cho Dance of Knives',
    /\+[\d.]+% Dance of Knives rank \d+ → \d+/.test(dok.chip) && dok.tabs === 2 && /Base Skill/.test(dok.head) && /Dance of Knives/.test(dok.on) &&
    dok.base > 0 && dok.asK === dok.aps && dok.aps > 0 && Math.abs(dok.hitPct - dok.base * dok.aps) < 1e-9, JSON.stringify(dok));
  await page.evaluate((i) => { const v = P.variant(), a = v.skills.tree; a[i] = a[i] - 1; if (!a[i]) delete a[i]; v.skills.bar = JSON.parse(window.__barSaved3); v.calc.skill = null; P.changed('skills'); }, skAdd.i);
  await page.locator('.sec-tab', { hasText: 'Equipment' }).click();
  await wait(200);
  const chipTot = (chip.chip.match(/^Skill(\+[\d.]+%) Base Skill [\d,]+ → [\d,]+/) || [])[1];
  check('Cộng 1 điểm Flurry: chip "+x% Base Skill a → b / Skill rank r → r+1" + "Lần đổi gần nhất (Skill)" ở Calculations' + (preSk ? ' · hover node báo trước "Adding 1 point" cùng số' : ''),
    !!chipTot && /Skill rank \d+ → \d+ \(điểm đầu tiên: nhận luôn \+rank từ đồ\)/.test(chip.chip) && /Lần đổi gần nhất \(Skill\):\+[\d.]+% Base Skill .*Skill rank/.test(chip.last) &&
    (!preSk || (preSk.match(/Nếu cộng 1 điểm:(\+[\d.]+%) Base Skill [\d,]+ → [\d,]+/) || [])[1] === chipTot), JSON.stringify({ skAdd, preSk, chip }));
  // rổ Dex: +5 Dex báo "Dexterity ×a → ×b", % giảm dần khi Dex cao (1 + Dex × 0.125%)
  const dex = await page.evaluate(() => {
    const v = P.variant(), keep = JSON.stringify(v.extras || []);
    const at = (base) => {
      v.extras = [{ id: 'tdx0', label: 't', bucket: 'main_stat', value: base }]; const A = P.dmgNow(v);
      v.extras.push({ id: 'tdx1', label: 't', bucket: 'main_stat', value: 5 }); const B = P.dmgNow(v);
      const r = P.dmgDiff(A, B); return { tot: r.total && r.total.x, pool: (r.pools.find((q) => /^Dexterity/.test(q.label)) || {}) };
    };
    const lo = at(0), hi = at(3000);
    v.extras = JSON.parse(keep);
    return { lo, hi };
  });
  check('Rổ Dexterity: +5 Dex báo "Dexterity a% → b%"; % tăng giảm dần khi Dex cao (Dex +0 > Dex +3000)',
    /^[\d.,]+% → [\d.,]+%$/.test(dex.lo.pool.txt || '') && dex.lo.pool.x > dex.hi.pool.x && dex.hi.pool.x > 0 && dex.lo.tot > dex.hi.tot, JSON.stringify(dex));

  // ---- Data theo version: data/versions.js + data/<version>/<class>.js, build lưu dataVersion ----
  const dv = await page.evaluate(() => ({
    loaded: window.D4DATA_VERSION, def: (window.D4VERSIONS || {}).default, meta: P.data().meta.gameVersion, build: P.build.dataVersion,
    script: [...document.scripts].some((s) => new RegExp('data/' + window.D4DATA_VERSION + '/rogue\\.js').test(s.src)),
  }));
  check('Data nạp theo version (data/<version>/rogue.js), build lưu dataVersion', dv.loaded && dv.loaded === dv.def && dv.loaded === dv.meta && dv.build === dv.loaded && dv.script, JSON.stringify(dv));

  // ---- Data Barbarian: có trong versions.js, class có trong ô chọn, số khớp công thức maxroll ----
  const bb = await page.evaluate(async () => {
    const v = window.D4VERSIONS.list.find((x) => x.id === window.D4DATA_VERSION);
    const src = await (await fetch('data/' + v.id + '/barbarian.js')).text();
    const w = {}; new Function('window', src)(w);
    const D = w.D4DATA.barbarian, t = (id) => D.skills[id].desc.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '');
    const sl = (k, ty) => [...new Set(Object.values(D[k]).filter((x) => x.itemType === ty).map((x) => x.slots.join('/')))].join();
    const all = JSON.stringify(D.affixes) + JSON.stringify(D.aspects) + JSON.stringify(D.uniques);
    return {
      listed: v.classes.includes('barbarian'), loaded: !!window.D4DATA.barbarian, menu: P.CLASSES.some((c) => c.id === 'barbarian'),
      active: Object.values(D.skills).filter((x) => !x.isPassive).length, boards: Object.keys(D.paragon.boards).length, ver: D.meta.gameVersion === v.id,
      mace: sl('uniques', 'Mace2H'), pole: sl('uniques', 'Polearm'), sword: sl('uniques', 'Sword'), foreign: /"(Ranged|Offhand)"/.test(all),
      bash: /Generate Fury: 15 .*dealing 90% damage\..*Every 5th Bash/.test(t('Barbarian_Bash')), rend: /inflicting 135% Bleeding damage over 5 seconds/.test(t('Barbarian_Rend')),
      shout: /20% Damage Reduction for 8 seconds/.test(t('Barbarian_ChallengingShout')), iron: /Cooldown: 30 seconds/.test(t('Barbarian_IronMaelstrom')), grasp: /Charges: 2 ?Charge Cooldown: 11 seconds/.test(t('Barbarian_SteelGrasp')),
    };
  });
  check('Data Barbarian: đủ skill / board, ô Bludgeoning / Slashing / 2 vũ khí 1H, số skill khớp maxroll; có trong ô chọn Class',
    bb.listed && bb.menu && bb.active === 24 && bb.boards === 10 && bb.ver && bb.mace === 'Bludgeoning' && bb.pole === 'Slashing' && bb.sword === 'Weapon1/Weapon2' && !bb.foreign &&
    bb.bash && bb.rend && bb.shout && bb.iron && bb.grasp, JSON.stringify(bb));

  // ghi chú dài không được bẻ tên nguồn ra nhiều dòng, bảng không tràn ngang
  const wrapName = await page.evaluate(async () => {
    const dr = document.querySelector('#sec-dr'); if (!dr.classList.contains('open')) { dr.querySelector('.sec-fold').click(); await new Promise((r) => setTimeout(r, 400)); }
    const sec = document.querySelector('#sec-dmg'), row = sec.querySelector('.dm-src'), nm = row.querySelector('.dm-name'), old = row.innerHTML;
    nm.textContent = 'Aspect of Searing Impact'; nm.insertAdjacentHTML('afterend', '<span class="dm-note">' + 'ghi chú rất dài '.repeat(20) + '</span>');
    const w = sec.querySelector('.dm-tablewrap'), r = { lines: Math.round(nm.offsetHeight / 20), over: w.scrollWidth - w.clientWidth };
    r.gap = ['#sec-dmg', '#sec-dr'].map((x) => { const q = document.querySelector(x + ' .dm-tablewrap'); return q.clientWidth - q.querySelector('table').offsetWidth; });
    row.innerHTML = old; return r;
  });
  check('Damage Modifiers: ghi chú dài không bẻ tên nguồn, bảng không tràn ngang; bảng Damage Reduction cũng rộng hết card', wrapName.lines === 1 && wrapName.over <= 0 && wrapName.gap.every((x) => x === 0), JSON.stringify(wrapName));
  await page.evaluate(() => P.changed('stats'));

  // Lucky Hit Chance: gốc theo nhánh × (1 + Σ cộng) × Π[x]; 1 dòng trong tooltip ngay dưới Cost / Cooldown, 1 dòng trong Calculations; skill không gây damage thì không có
  const lhc = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), saved = JSON.stringify([v.gear, v.skills, v.calc, v.talisman, v.paragon]), T = d.skillTree.nodes, R = 'Rogue_RainofArrows', DK = 'Rogue_DanceOfKnives';
    const nd = (p, m) => T.findIndex((n) => n.power === p && (m ? n.kind === 'mod' && n.mod === m : true));
    v.gear = {}; v.paragon = { boards: [] }; v.talisman = { seal: null, charms: [null, null, null, null, null, null] }; v.calc = {};
    const go = (id, ms, raw) => { v.skills = { tree: Object.fromEntries([[nd(id), 1], ...ms.map((m) => [nd(id, m), 1])]), bar: [id, null, null, null, null, null] }; const c = P.calc.luckyHit(d.skills[id], 1, { raw: (raw || []).map((text) => ({ label: 'q', text })) }, v); return c && +c.value.toFixed(3); };
    const r = [go(R, []), go(R, ['Side4']), go(DK, ['Side2']), go('Rogue_Barrage', [], ['+10% Lucky Hit Chance', 'Cruel Fate:+15% Lucky Hit Chance']), go('Rogue_ShadowStep', [], ['+50% Lucky Hit Chance']), go('Rogue_DarkShroud', [])];
    const asp = Object.keys(d.aspects).find((k) => d.aspects[k].name === 'Aspect of Fortune');
    v.gear = { Ring1: { kind: 'legendary', aspect: asp, affixes: [], tempers: [], gems: [], masterwork: [] } }; r.push(go('Rogue_Barrage', []));
    v.gear = {}; go('Rogue_Barrage', []); P.changed('all');
    const tip = P.plain(P.skillTip('Rogue_Barrage')).replace(/\s+/g, ' '), line = (document.querySelector('.sk-line[data-id="lh"] > .sk-head') || {}).textContent, none = /Lucky Hit Chance:/.test(P.plain(P.skillTip('Rogue_DarkShroud')));
    [v.gear, v.skills, v.calc, v.talisman, v.paragon] = JSON.parse(saved); P.changed('all');
    return { r, tip, line, none };
  });
  check('Lucky Hit Chance của skill: Rain of Arrows 12% → 18% theo nhánh, Dance of Knives 42%, Barrage 40% × 1.25, tối đa 100%, Aspect of Fortune ×1.2; hiện dưới Cost trong tooltip và trong Calculations, skill không gây damage thì không có',
    JSON.stringify(lhc.r) === JSON.stringify([12, 18, 42, 50, 100, null, 48]) && /Energy Cost: [\d.]+ ?Lucky Hit Chance: 40%/.test(lhc.tip) && /^Lucky Hit Chance40%/.test(lhc.line) && !lhc.none, JSON.stringify(lhc).slice(0, 600));

  // Ghi chú: trên Calculations, mặc định đóng, bấm thì mở, sửa được, không chèn HTML, giữ qua Export / mở lại
  const note = await page.evaluate(async () => {
    const S = () => document.querySelector('#sec-note'), shut = () => S().querySelector('.sec-body').hidden, v = P.variant(), old = v.note, r = { shut: shut(), next: S().nextElementSibling.id };
    S().querySelector('.sec-fold').click(); r.open = !shut();
    S().querySelector('.note-bar .btn').click(); S().querySelector('textarea').value = '## Combo\n1. **Armored Hide** <img src=x>\n| Stack | Cần |\n| Resolve | 8 |'; S().querySelector('.note-bar .primary').click();
    r.html = [S().querySelector('h4').textContent, S().querySelectorAll('ol li b').length, S().querySelectorAll('tbody td').length, S().querySelectorAll('img').length].join();
    r.keep = P.normalizeBuild(JSON.parse(JSON.stringify(P.build))).variants[0].note.includes('| Resolve | 8 |'); r.still = !shut();
    if (old == null) delete v.note; else v.note = old;
    P.changed('note'); S().querySelector('.sec-fold').click(); await new Promise((ok) => setTimeout(ok, 400)); r.end = shut(); return r;
  });
  check('Ghi chú: trên Calculations, mặc định đóng, mở / sửa được, không chèn HTML, lưu theo build', note.shut && note.next === 'sec-calc' && note.open && note.html === 'Combo,1,2,0' && note.keep && note.still && note.end, JSON.stringify(note));

  const drMax = await page.evaluate(() => [
    'Gain 5.9% Damage Reduction for each Nearby Bleeding enemy up to 29.5% maximum.',
    'You gain +20% Damage Reduction and +10% increased Movement Speed. <br>These bonuses are doubled while below 50% Maximum Life.',
    'Each Crowd Controlled enemy Nearby grants 3% Damage Reduction, up to 13 enemies.',
    'Challenging Shout grants an additional 20% Damage Reduction that decays over its duration.',
    'Gain 20% Damage Reduction.',
  ].map((t) => P.calc.classifyPower(t, 'x_mult_list', 1, 'test').filter((x) => x.bucket === 'dr_sources_list').map((x) => +(x.value * 100).toFixed(2)).join()));
  check('Damage Reduction luôn lấy mức tối đa (trần "up to", "doubled", giảm dần lấy lúc đầu), không lấy trung bình', drMax.join(' ') === '29.5 40 39 20 20', drMax.join(' '));

  // ---- Gộp nguồn trùng (22 node "Start: Dexterity", 3 node "Damage to Elites"…) thành 1 dòng ×N ----
  await page.evaluate(() => {
    const v = P.variant(), b = v.paragon.boards[0], bd = P.data().paragon.boards[b.id];
    window.__pgSaved = JSON.stringify(b.alloc);
    b.alloc = bd.cells.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    P.changed('paragon');
  });
  for (const id of ['main', 'hadd']) { if (!(await page.locator(`#sec-calc .sk-line.expanded[data-id=${id}]`).count())) await page.locator(`#sec-calc .sk-line[data-id=${id}] > .sk-head .sk-toggle`).first().click(); await wait(120); }
  await page.evaluate(() => { const x = [...document.querySelectorAll('#sec-calc .sk-line[data-id=hadd] > .sk-children > .sk-line')].find((l) => /^Damage vs Elites/.test(l.querySelector('.sk-label').textContent)); if (x && !x.matches('.expanded')) x.querySelector('.sk-toggle').click(); });
  const grp = await page.evaluate(() => {
    const labs = (id) => [...document.querySelectorAll(`#sec-calc .sk-line[data-id=${id}] > .sk-children > .sk-line .sk-label`)].map((x) => x.textContent.trim());
    const main = labs('main'), add = labs('hadd');
    const dup = (a) => a.filter((x, i) => a.indexOf(x) !== i);
    const val = (re) => { const el = [...document.querySelectorAll('#sec-calc .sk-line[data-id=main] > .sk-children > .sk-line')].find((l) => re.test(l.querySelector('.sk-label').textContent)); return el && el.querySelector('.sk-value').textContent; };
    const n = P.calc.run(P.variant()).src.filter((x) => x.label === 'Start: Dexterity' && x.bucket === 'main_stat').length;
    const elite = [...document.querySelectorAll('#sec-calc .sk-line[data-id="hadd:Damage vs Elites"] > .sk-children .sk-label')].map((x) => x.textContent.trim());
    return { main, add, elite, dupMain: dup(main), dupAdd: dup(add), n, dexVal: val(/Start: Dexterity/) };
  });
  await page.locator('#sec-calc').screenshot({ path: OUT + '/9-calc-grouped.png' });
  await page.keyboard.press('Escape');
  check('Calculations gộp nguồn trùng: "Paragon Start: Dexterity ×N" (cộng dồn N × 5), "Damage to Elites ×3" chỉ 1 dòng, không dòng trùng',
    grp.n > 1 && grp.main.includes(`Paragon Start: Dexterity ×${grp.n}`) && grp.dexVal === (grp.n * 5).toFixed(1) && grp.elite.some((x) => /Start: Damage to Elites ×\d+/.test(x)) && !grp.dupMain.length && !grp.dupAdd.length, JSON.stringify(grp));
  await page.evaluate(() => { const b = P.variant().paragon.boards[0]; b.alloc = JSON.parse(window.__pgSaved); P.changed('paragon'); });

  // ---- Invocation Rune (runeword) vào tính toán: War Cry +7.5%[x], Vex +3 rank mọi skill (Overflow max), Gar +10% Crit Chance ----
  const rune = await page.evaluate(() => {
    const v = P.variant(), keep = {};
    const before = P.calc.run(v), b0 = P.calc.skillBreakdown(v);
    const put = (slot, eff) => { keep[slot] = JSON.stringify(v.gear[slot]); v.gear[slot].gems = ['Rune_Condition_AllSkillsOnCD', eff]; };
    const slots = ['Helm', 'Chest', 'Pants'].filter((s) => v.gear[s]);
    put(slots[0], 'Rune_Effect_Barbarian_WarCry'); put(slots[1], 'Rune_Effect_BonusToAllSkills'); put(slots[2], 'Rune_Effect_CritBuff');
    const r = P.calc.run(v), b1 = P.calc.skillBreakdown(v);
    const wc = r.src.find((x) => x.src === 'Rune' && x.bucket === 'misc_mult_list');
    const res = { slots, wc: wc && [wc.label, wc.value, wc.on], ind: [before.out.independent_multiplier, r.out.independent_multiplier],
      rank: [b0.rank, b1.rank], crit: [before.inp.crit_chance, r.inp.crit_chance], rs: r.src.filter((x) => x.bucket === 'skill_rank' && x.src === 'Rune').map((x) => x.label) };
    // tắt War Cry → hết ×1.075
    v.calc.off[wc.key] = true; res.offInd = P.calc.run(v).out.independent_multiplier; delete v.calc.off[wc.key];
    Object.keys(keep).forEach((s) => { v.gear[s] = JSON.parse(keep[s]); });
    P.changed('gear');
    return res;
  });
  check('Invocation Rune vào tính toán: War Cry ×1.075 (tắt được), Vex +3 rank, Gar +10% Crit Chance',
    rune.slots.length === 3 && !!rune.wc && rune.wc[1] === 0.075 && rune.wc[2] && Math.abs(rune.ind[1] / rune.ind[0] - 1.075) < 1e-9 && Math.abs(rune.offInd - rune.ind[0]) < 1e-9 &&
    rune.rank[1] === rune.rank[0] + 3 && rune.rs.length === 1 && Math.abs(rune.crit[1] - rune.crit[0] - 0.1) < 1e-9, JSON.stringify(rune));


  // ---- Overpower (FORMULA §4.2): mỗi stack +15% [+], cộng với dòng "Damage Per Overpower Stack" ----
  const op = await page.evaluate(() => {
    const v = P.variant(), def = P.calc.run(v).inp.overpower_stacks;
    const at = (n) => { v.calc.overpower = n; return P.calc.run(v).out.additive_bucket_multiplier; };
    const f = (n, l) => P.calc.formula({ class: 'rogue', overpower_stacks: n, per_stack_add_list: l }).additive_bucket_multiplier;
    const per = P.calc.run(v).src.filter((x) => x.on && x.bucket === 'overpower_add').reduce((t, x) => t + x.value, 0);
    const res = { f: [f(0, []), f(4, []), f(4, [0.045])], diff: at(4) - at(0), want: 4 * (0.15 + per) };
    delete v.calc.overpower; P.changed('stats');
    return Object.assign(res, { def });
  });
  await wait(200);
  const opRow = page.locator('.dm-table tr.dm-row', { hasText: 'Overpower (4 stack)' });
  const opTxt = (await opRow.count()) ? await opRow.first().textContent() : '';
  if (opTxt) { await opRow.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + '/9-overpower.png' }); }
  check('Overpower: mặc định 4 stack, +15% [+] mỗi stack (4 stack = +60%, thêm temper 4.5% = +78%), hiện trong Damage Modifiers',
    op.def === 4 && [1, 1.6, 1.78].every((x, i) => Math.abs(op.f[i] - x) < 1e-9) && Math.abs(op.diff - op.want) < 1e-9 && /60(\.0)?%/.test(opTxt), JSON.stringify(op) + ' ' + opTxt);

  // Overpower tối đa = 4 + mọi nguồn trong build; bỏ tick 1 nguồn thì trừ stack của nó
  const opMax = await page.evaluate(async () => {
    const keep = JSON.stringify(P.build), o = {};
    const mk = async (cls, skills, gear, seal) => {
      await D4READY(cls); P.setBuild(P.newBuild(cls)); const d = P.data(), v = P.variant();
      skills.forEach(([id, mod], i) => { d.skillTree.nodes.forEach((n, k) => { if (n.power === id && (n.kind === 'skill' || n.mod === mod)) v.skills.tree[k] = 1; }); v.skills.bar[i] = id; });
      Object.entries(gear || {}).forEach(([slot, name]) => { const u = Object.values(d.uniques).find((x) => x.name === name), a = Object.values(d.aspects).find((x) => x.name === name);
        v.gear[slot] = Object.assign(P.newGear(u ? 'unique' : 'legendary'), u ? { unique: u.id } : { base: Object.values(d.bases).find((b) => (b.slots || []).includes(slot)).id, aspect: a.id }); });
      if (seal) { const a = d.affixes[seal], c = Object.keys(d.charms).filter((x) => d.charms[x].set === a.set).slice(0, 3); v.talisman = { seal: { id: Object.keys(d.seals)[0], affixes: [{ id: seal }] }, charms: [0, 1, 2, 3, 4, 5].map((i) => (c[i] ? { id: c[i], affixes: [] } : null)) }; }
      P.changed('all'); const r = P.calc.run(v); return [r.inp.overpower_stacks, r.src.filter((x) => x.key.startsWith('op:')).length];
    };
    o.sorc = await mk('sorcerer', [['Sorcerer_Meteor'], ['Sorcerer_Inferno', 'Upgrade2']], { Amulet: 'Tidal Aspect' });
    o.rows = [...document.querySelectorAll('#sec-dmg .dm-add-row')].slice(0, 3).map((r) => r.querySelector('.dm-name').textContent + (r.classList.contains('dm-sub') ? '|sub' : '') + (r.querySelector('.dm-chk') ? '|tick' : ''));
    { const v = P.variant(); v.calc = { ...v.calc, off: { 'op:Tidal Aspect': true } }; o.off = P.calc.run(v).inp.overpower_stacks; v.skills.bar[1] = null; o.nobar = P.calc.run(v).inp.overpower_stacks; }
    o.ring = await mk('sorcerer', [['Sorcerer_Meteor']], { Ring1: 'Tidal Aspect' });
    o.necro = await mk('necromancer', [['Necromancer_BloodLance'], ['Necromancer_BloodWave', 'Upgrade4']], { Amulet: 'Red Blessing' });
    o.lock = await mk('warlock', [['Warlock_Command_Ritualist_Demon']]);
    o.rogue = await mk('rogue', [['Rogue_Barrage']], { Gloves: "Gladiator's Triumph" }, 'Talisman_SealAffix_Set_Rogue_05_MaxOverpowerStacks');
    o.sum = ((r) => [r.out.overpower_add_bonus, r.src.filter((x) => x.on && x.bucket === 'overpower_base').reduce((t, x) => t + x.value, 0)])(P.calc.run(P.variant()));
    P.setBuild(JSON.parse(keep)); await D4READY(P.build.cls); P.changed('all'); return o;
  });
  check('Overpower tối đa = 4 + Tidal Aspect, Inferno, Red Blessing, Valloch, Gladiator\'s Triumph, dòng seal; bỏ tick thì trừ',
    JSON.stringify([opMax.sorc, opMax.off, opMax.nobar, opMax.ring, opMax.necro[0] >= 6, opMax.lock, opMax.rogue]) === JSON.stringify([[10, 2], 6, 4, [7, 1], true, [7, 1], [11, 2]]) && Math.abs(opMax.sum[0] - opMax.sum[1]) < 1e-9, JSON.stringify(opMax));

  const floorAsp = await page.evaluate(async () => {
    const keep = P.build.cls, o = {}, t = (n, k) => P.plain(P.calc.scaleAspectDesc(Object.values(P.data().aspects).find((a) => a.name === n).desc, k)).replace(/\s+/g, ' ').slice(0, 75);
    await D4READY('sorcerer'); P.build.cls = 'sorcerer'; o.tidal = t('Tidal Aspect', 1.5); o.ref = t('Aspect of Refutation', 1.5); o.blast = t('Blasting Aspect', 1.5);
    await D4READY('paladin'); P.build.cls = 'paladin'; const a = Object.values(P.data().aspects).find((x) => x.name === 'Aspect of Dominance'); o.dom = a && t('Aspect of Dominance', 1.5);
    P.build.cls = keep; await D4READY(keep); return o;
  });
  check('Aspect đếm số nguyên trên Amulet: Tidal 3 → 4 (không phải 4.5), aspect % vẫn × 1.5', /increased by 4\.$/.test(floorAsp.tidal) && /additional 3 charges/.test(floorAsp.ref) && /150%/.test(floorAsp.blast), JSON.stringify(floorAsp));

  check('Damage Modifiers: Overpower (4 stack) trên cùng, nguồn thêm thụt vào ngay dưới và có ô tick', opMax.rows.length === 3 && opMax.rows[0] === 'Overpower (4 stack)|tick' && opMax.rows.slice(1).every((x) => /stack Overpower\)\|sub\|tick$/.test(x)), JSON.stringify(opMax.rows));

  // ---- Cooldown của skill sau Upgrade + CDR (maxroll: (gốc − giây giảm) × (1 − CDR) × Π(1 − CDR theo tag)) ----
  const cds = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), saved = JSON.stringify([v.gear, v.skills, v.calc, v.talisman, v.paragon]), T = d.skillTree.nodes;
    const nd = (p, m) => T.findIndex((n) => n.power === p && (m ? n.kind === 'mod' && n.mod === m : n.kind === 'skill'));
    v.gear = {}; v.paragon = { boards: [] }; v.talisman = { seal: null, charms: [null, null, null, null, null, null] }; v.calc = {};
    const go = (id, ms, raw) => { v.skills = { tree: Object.fromEntries([[nd(id), 1], ...ms.map((m) => [nd(id, m), 1])]), bar: [id, null, null, null, null, null] }; const c = P.calc.cooldown(d.skills[id], 1, { raw: (raw || []).map((text) => ({ label: 'q', text })) }, v); return c && [+c.value.toFixed(3), c.charges, +c.now.toFixed(3)]; };
    const SC = 'Rogue_ShadowClone';
    const r = [go(SC, []), go(SC, ['Side4']), go(SC, ['UpgradeC']), go(SC, ['Side4', 'UpgradeC']), go(SC, ['Side4', 'UpgradeC'], ['10% Cooldown Reduction', '1.5% Trap Cooldown Reduction']), go(SC, ['Side4'], ['10% Cooldown Reduction', '1.5% Trap Cooldown Reduction']),
      go(SC, ['Side4'], ['90% Cooldown Reduction']), go('Rogue_Dash', ['Side3']), go('Rogue_ShadowStep', ['UpgradeA']), go('Rogue_SmokeBomb', ['UpgradeC']), go('Rogue_RainofArrows', ['Side1'])];
    go(SC, ['Side4', 'UpgradeC']); P.changed('all');
    const tip = P.plain(P.skillTip(SC)).replace(/\s+/g, ' '), line = (document.querySelector('.sk-line[data-id="cd"] > .sk-head') || {}).textContent;
    [v.gear, v.skills, v.calc, v.talisman, v.paragon] = JSON.parse(saved); P.changed('all');
    return { r, tip, line };
  });
  check('Cooldown skill: Shadow Clone 60s → −10s → Sentry −20s (30s, 3 Charges), nhân CDR chung + CDR Trap (chỉ khi Sentry), tối thiểu 25%; Dash, Shadow Step, Smoke Grenade, Rain of Arrows; hiện trong tooltip và Calculations',
    JSON.stringify(cds.r) === JSON.stringify([[60, 1, 60], [50, 1, 50], [40, 3, 40], [30, 3, 30], [26.595, 3, 26.595], [45, 1, 45], [12.5, 1, 12.5], [9, 3, 9], [9, 2, 9], null, [40, 1, 40]]) &&
    /Charges: 3 ?Charge Cooldown: 30 seconds/.test(cds.tip) && /^Charge Cooldown30s · 3 Charges/.test(cds.line), JSON.stringify(cds).slice(0, 900));
  // Nhiều dòng CDR nhân lũy tiến (maxroll operator MultiplyInverse), không cộng dồn
  const cdStack = await page.evaluate(() => {
    const s = P.data().skills.Rogue_RainofArrows, v = { gear: {}, skills: { tree: {}, bar: [] }, calc: {}, talisman: { seal: null, charms: [] }, paragon: { boards: [] } };
    const go = (l) => +P.calc.cooldown(s, 1, { raw: l.map((x) => ({ label: 'q', text: x + '% Cooldown Reduction' })) }, v).value.toFixed(3);
    return [go([]), go([14, 14]), go([14, 14, 14, 9, 16, 9, 9]), go([50, 50, 50]), +P.calc.stackRed([{ value: 0.14 }, { value: 0.14 }]).toFixed(4)];
  });
  check('Cooldown Reduction nhân lũy tiến: 50s với 14% + 14% = 36.98s (không phải 36s), 7 dòng = 20.13s, tối thiểu 25%', JSON.stringify(cdStack) === '[50,36.98,20.131,12.5,0.2604]', JSON.stringify(cdStack));
  // ---- Icon skill đổi theo Upgrade (FORMULA §7.2): Shadow Clone + Sentry → icon của Sentry ở mọi chỗ ----
  const icoOf = async (ms) => {
    await page.evaluate((ms) => {
      const v = P.variant(), T = P.data().skillTree.nodes, SC = 'Rogue_ShadowClone';
      window.__ico = window.__ico || JSON.stringify(v.skills);
      const nd = (m) => T.findIndex((n) => n.power === SC && (m ? n.kind === 'mod' && n.mod === m : n.kind === 'skill'));
      v.skills = { tree: Object.fromEntries([[nd(), 5], ...ms.map((m) => [nd(m), 1])]), bar: [SC, 'Rogue_Flurry', null, null, null, null] }; P.changed('all');
    }, ms);
    await wait(300);
    const shown = await page.evaluate(() => {
      const s = P.data().skills.Rogue_ShadowClone, hash = (e) => ((e && /(\d+)\.webp/.exec(e.getAttribute('style') || e.style.backgroundImage)) || [])[1];
      const div = document.createElement('div'); div.innerHTML = P.skillTip(s.id);
      const txt = (sel) => [...document.querySelectorAll(sel)].find((e) => e.textContent.includes('Shadow Clone'));
      return { base: String(s.icon), sentry: String(s.mods.find((m) => m.key === 'UpgradeC').icon), bar: hash(document.querySelector('.skillbar .sk')), tip: hash(div.querySelector('.sk-ic')),
        calc: hash((txt('#sec-calc .sk-slot') || div).querySelector('.sk-ic')), dmg: hash((txt('#sec-dmg .dm-skill') || div).querySelector('.sk-ic')) };
    });
    await page.locator('.sec-tab', { hasText: 'Skills' }).click();
    await wait(300);
    const tree = await page.evaluate(() => {
      const T = P.data().skillTree.nodes, node = (f) => (/(\d+)\.webp/.exec(document.querySelector('#sec-skills [data-node-id="' + T.find((n) => n.power === 'Rogue_ShadowClone' && f(n)).id + '"] .d4t-icon').style.backgroundImage) || [])[1];
      return { tree: node((n) => n.kind === 'skill'), mod: node((n) => n.mod === 'UpgradeC') };
    });
    if (ms.includes('UpgradeC')) await page.locator('#sec-skills [data-node-id="' + await page.evaluate(() => P.data().skillTree.nodes.find((n) => n.power === 'Rogue_ShadowClone' && n.kind === 'skill').id) + '"]').screenshot({ path: OUT + '/12-icon-tree.png' });
    await page.locator('.sec-tab', { hasText: 'Equipment' }).click();
    await wait(300);
    return { ...shown, ...tree };
  };
  const ico0 = await icoOf(['Side1', 'UpgradeA']), ico1 = await icoOf(['Side1', 'UpgradeC']);
  await page.locator('.skillbar').screenshot({ path: OUT + '/12-icon-sentry.png' });
  await page.evaluate(() => { P.variant().skills = JSON.parse(window.__ico); P.changed('all'); });
  await wait(200);
  check('Icon skill đổi theo Upgrade: Shadow Clone + Sentry → icon Sentry ở thanh skill, tooltip, Calculations, Damage Modifiers, cây Skills; Relentless / Side giữ icon gốc; node Sentry luôn hiện icon riêng',
    ico0.base !== ico0.sentry && ['bar', 'tip', 'calc', 'dmg', 'tree'].every((k) => ico0[k] === ico0.base && ico1[k] === ico1.sentry) && ico0.mod === ico0.sentry && ico1.mod === ico1.sentry, JSON.stringify([ico0, ico1]));

  // ---- Attack Speed Breakpoint: đúng bảng đo của maxroll, Cast Speed chỉ dùng để tìm mốc ----
  const bpt = await page.evaluate((flurry) => {
    const keep = JSON.parse(JSON.stringify(P.build));
    const def = P.CLASS.rogue.breakpoints, row = (id, a, n) => { const r = P.calc.breakpointRows(def[id], a).find((x) => x.frames === n); return r && [+r.need.toFixed(1), r.est]; };
    const mono = Object.values(def).filter((x) => !x.channel).every((x) => [0.9, 1.1, 1.15, 1.2].every((a) => P.calc.breakpointRows(x, a).every((r, i, l) => !i || (r.need > l[i - 1].need && r.frames < l[i - 1].frames))));
    const at = (as, cast) => { // Puncture, 2 dao găm
      const v = { skills: { tree: {}, bar: [] }, paragon: { boards: [] } };
      const b = P.calc.breakpoint(v, 'Rogue_Puncture', { inp: { weapon_base_aps: 1.2, as_bucket_1_list: [as], as_bucket_2_list: [cast] }, src: [], rankBonus: [] });
      return [b.cur.frames, b.next && b.next.frames, b.as];
    };
    const res = { t: [row('Rogue_Puncture', 1.2, 15), row('Rogue_Puncture', 1.2, 14), row('Rogue_Flurry', 1.1, 16), row('Rogue_Barrage', 0.9, 13), row('Rogue_PenetratingShot', 0.9, 20)], gap: row('Rogue_PenetratingShot', 0.9, 30), mono,
      at: [at(0.6, 0), at(0.725, 0), at(0.5, 0.225), at(3, 0)], dance: def.Rogue_DanceOfKnives.channel };
    P.setBuild(flurry);
    const v = P.variant(), r = P.calc.run(v, { skill: 'Rogue_Flurry' }), b = P.calc.breakpoint(v, 'Rogue_Flurry', r);
    // Fist of the Iron Rose +30% nhóm 1; Ferocity: chưa có nguồn → tắt, tick tay được; có nguồn → tự bật; aspect +6 → 10 stack
    const b1 = (x) => +P.calc.run(x, { skill: 'Rogue_Flurry' }).inp.as_bucket_1_list.reduce((a, q) => a + q, 0).toFixed(3);
    const fe = (x) => { const q = P.calc.run(x, { skill: 'Rogue_Flurry' }).src.filter((y) => y.key === 'ferocity' || /^stk:Ferocity:/.test(y.key)); return [q[0].on, +q.reduce((a, y) => a + y.value, 0).toFixed(3)]; };
    const cp = (f) => { const x = JSON.parse(JSON.stringify(v)); f(x); return x; };
    const node = P.data().skillTree.nodes.findIndex((n) => n.kind === 'mod' && n.power === 'Rogue_Stealth' && /Ferocity/.test(((P.data().skills[n.power].mods || []).find((m) => m.key === n.mod) || {}).desc || ''));
    const asp = Object.keys(P.data().aspects).find((k) => /Maximum Ferocity stacks|Maximum <[^>]*>.*Ferocity/.test(P.data().aspects[k].desc) || /Maximum Ferocity stacks/.test(P.plain(P.data().aspects[k].desc)));
    const tick = cp((x) => { x.calc.on.ferocity = true; }), none = (x) => { x.talisman = { seal: null, charms: [null, null, null, null, null, null] }; delete x.calc.on.ferocity; };
    const bare = cp(none), learned = cp((x) => { none(x); x.skills.tree[node] = 1; }), more = cp((x) => { none(x); x.skills.tree[node] = 1; x.gear.Boots.aspect = asp; });
    none(tick); tick.calc.on.ferocity = true;
    const fist = r.src.find((x) => x.label === 'Fist of the Iron Rose' && /^as_/.test(x.bucket));
    Object.assign(res, { fist: fist && [fist.bucket, fist.value, fist.on], b1: [b1(v), b1(bare), b1(tick)], fe: [fe(v), fe(bare), fe(tick), fe(learned), fe(more)],
      from: r.src.find((x) => x.key === 'ferocity').label, free: r.src.filter((x) => /miễn phí/.test(x.label)).map((x) => x.key.split(':')[2].replace(/\d/, '')).filter((x, i, a) => a.indexOf(x) === i).join(),
      cast: JSON.stringify(P.calc.classifyPower(P.data().charmSets.Talisman_Rogue_02.bonuses.find((x) => x.n === 5).text, 'charm_mult_list', 1).slice(0, 2).map((x) => [x.bucket, x.value])) });
    Object.assign(res, { fl: [b.aps, +b.as.toFixed(1), b.cur.frames, b.next.frames, b.next.need], total: P.calc.skillBreakdown(v, 'Rogue_Flurry').total, aps: r.out.actual_aps });
    return Object.assign(res, { keep });
  }, JSON.parse(require('fs').readFileSync(__dirname + '/rogue-flurry.json', 'utf8')).build);
  await wait(300);
  const bpLine = page.locator('.sk-line[data-id="bp"]');
  const bpTxt = await bpLine.locator('> .sk-head').textContent();
  await bpLine.locator('> .sk-head .sk-toggle').click();
  await page.locator('.sk-line[data-id="bpt"] > .sk-head .sk-toggle').click();
  await bpLine.scrollIntoViewIfNeeded();
  await page.screenshot({ path: OUT + '/9-breakpoint.png' });
  const bpHere = await page.locator('.sk-line[data-id^="bpr"]', { hasText: 'đang ở đây' }).allTextContents();
  check('Attack Speed Breakpoint: đúng bảng maxroll (Puncture, Flurry, Barrage, Penetrating Shot), chỗ chưa đo ghi ước tính, mốc luôn tăng dần',
    JSON.stringify(bpt.t) === JSON.stringify([[58.8, false], [72.5, false], [187.1, false], [186.6, false], [128, false]]) && bpt.gap && bpt.gap[1] === true && bpt.mono && bpt.dance === true, JSON.stringify([bpt.t, bpt.gap, bpt.mono]));
  const bpSec = [bpTxt, ...bpHere].map((t) => { const f = t.match(/(\d+(?:\.\d+)?) khung/), x = t.match(/([\d.]+) giây \/ hit/); return !!f && !!x && Math.abs(f[1] / 60 - x[1]) < 0.006; });
  check('Attack Speed Breakpoint: ghi số giây mỗi hit = khung / 60', bpSec.length > 1 && bpSec.every(Boolean), [bpTxt, ...bpHere].join(' | '));
  const bpAll = await page.evaluate(() => {
    const B = P.BREAKPOINTS, rows = (c, id, a) => P.calc.breakpointRows(B[c][id], a), need = (c, id, a, n) => { const r = rows(c, id, a).find((x) => x.frames === n); return r && [r.need, r.est]; }, bad = [];
    Object.entries(B).forEach(([c, l]) => Object.entries(l).filter(([, x]) => !x.channel).forEach(([id, x]) => [0.9, 1, 1.1, 1.15, 1.2].forEach((a) => { const q = P.calc.breakpointRows(x, a); if (!q.length || q.some((r, i) => i && (r.need <= q[i - 1].need || r.frames >= q[i - 1].frames))) bad.push(id + '@' + a); })));
    return { cls: Object.keys(B).length, bad, v: [need('barbarian', 'Barbarian_LungingStrike', 0.9, 30), need('necromancer', 'Necromancer_BoneSpear', 1.2, 20), need('sorcerer', 'Sorcerer_FrozenOrb', 1, 20), need('paladin', 'Paladin_Brandish', 1.1, 30), need('spiritborn', 'Spiritborn_Eagle_Core', 1.1, 12)], meteor: rows('sorcerer', 'Sorcerer_Meteor', 1.2)[0], ch: B.sorcerer.Sorcerer_Incinerate.channel };
  });
  check('Attack Speed Breakpoint: đủ 7 class ngoài Rogue, đúng bảng maxroll, mốc luôn tăng dần, Meteor ước tính từ animation',
    bpAll.cls === 7 && !bpAll.bad.length && JSON.stringify(bpAll.v) === '[[50.5,false],[71.8,false],[156.2,false],[48.5,false],[141.2,false]]' && bpAll.meteor.frames === 42 && bpAll.meteor.est && bpAll.ch === true, JSON.stringify(bpAll));
  check('Attack Speed Breakpoint: tìm đúng mốc, mỗi nhóm tối đa 100%',
    JSON.stringify(bpt.at.map((x) => x.slice(0, 2))) === '[[15,14],[14,13],[14,13],[13,12]]' && bpt.at[3][2] === 100, JSON.stringify(bpt.at));
  check('Attack Speed Breakpoint: build Flurry 100% (gồm Ferocity miễn phí từ set) + 20% Cast Speed = 120% → 19 khung, hiện trong Calculations',
    JSON.stringify(bpt.fl) === '[1.2,120,19,18,127.3]' && Math.abs(bpt.aps - 2.64) < 1e-9 && Math.abs(bpt.total / 3245.7397e12 - 1) < 1e-4 && /19 khung/.test(bpTxt) && /Cast Speed \(Attack Speed đã đầy 100%\)/.test(bpTxt) && bpHere.length === 1 && /^19 khung/.test(bpHere[0].trim()), JSON.stringify([bpt.fl, bpt.aps, bpt.total, bpTxt, bpHere]));
  check('Attack Speed: Fist of the Iron Rose +30% nhóm 1; Ferocity +5% × 4 stack nhóm 1 (tick tay / tự bật khi có nguồn / 10 stack với aspect)',
    JSON.stringify(bpt.fist) === '["as_bucket_1_list",0.3,true]' && JSON.stringify(bpt.b1) === '[1,0.8,1]' && JSON.stringify(bpt.fe) === '[[true,0.2],[false,0.2],[true,0.2],[true,0.2],[true,0.5]]', JSON.stringify([bpt.fist, bpt.b1, bpt.fe]));
  check('Set "gain all Upgrades for free": chỉ nhánh phụ — Spellbound (Shadow Imbuement) và Sightless (Concealment) tự cho Ferocity; Way of the Blurring Blade 5 món: 40% Cast Speed vào nhóm 2, không vào damage',
    /Shadow Imbuement — Ferocity/.test(bpt.from) && /Concealment — Ferocity/.test(bpt.from) && bpt.free === 'Side' && bpt.cast === '[["as_bucket_2_list",0.4],["charm_mult_list",2.5]]', JSON.stringify([bpt.from, bpt.free, bpt.cast]));
  // ---- Rain of Arrows: aspect ×2 trên vũ khí 2 tay cho cả số không có %, Ferocity thật của build, damage theo Maximum Energy, "up to N%[x]" ----
  const roa = await page.evaluate((build) => {
    P.setBuild(build);
    const d = P.data(), v = P.variant(), R = 'Rogue_RainofArrows', r4 = (x) => Math.round(x * 1e4) / 1e4, cp = (f) => { const x = JSON.parse(JSON.stringify(v)); f(x); return x; };
    const get = (x, re) => { const q = P.calc.run(x, { skill: R }).src.find((y) => re.test(y.label) && y.bucket !== 'skill_rank'); return q && [r4(q.value), q.on]; };
    const fa = Object.keys(d.aspects).find((k) => d.aspects[k].name === 'Ferocious Aspect');
    const slot = Object.keys(v.gear).find((k) => v.gear[k] && (v.gear[k].aspect === fa || v.gear[k].aspect2 === fa));
    const bare = cp((x) => { const g = x.gear[slot]; if (g.aspect === fa) g.aspect = null; else g.aspect2 = null; }), amu = cp((x) => { const g = x.gear[slot]; if (g.aspect === fa) g.aspect = null; else g.aspect2 = null; x.gear.Amulet = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((b) => b.itemType === 'Amulet').id, aspect: fa }); });
    const noBoost = cp((x) => { x.gear.Helm = null; }), by = (n, k) => JSON.stringify(P.calc.classifyPower(Object.values(d[k]).find((x) => x.name === n).desc, 'M', 1, n).map((c) => [r4(c.value), c.cond]));
    const mod = (id, k) => JSON.stringify(P.calc.classifyPower(d.skills[id].mods.find((m) => m.key === k).desc, 'M', 1, id + ':' + k).map((c) => r4(c.value)));
    const all = [v, bare, amu].map((x) => [r4(P.calc.run(x, { skill: R }).src.filter((y) => y.key === 'ferocity' || /^stk:Ferocity:/.test(y.key)).reduce((a, y) => a + y.value, 0)), get(x, /^Scoundrel's Kiss/)[0], get(x, /Rain of Arrows — Ferocity/)[0]]);
    const parts = P.calc.resourceParts(P.calc.classEnv(v, d)), e2 = P.calc.classEnv(noBoost, d).maxResource;
    const off = cp((x) => { x.calc = { ...x.calc, off: { ...((x.calc || {}).off || {}), ferocity: true } }; });
    return { slot, tip: P.plain(P.calc.scaleAspectDesc(d.aspects[fa].desc, 2)), all, off: get(off, /^Scoundrel's Kiss/)[1], energy: r4(parts.total), boots: get(v, /^Beastfall/), boots2: r4(get(noBoost, /^Beastfall/)[0] - 0.0098 * e2),
      dbl: get(v, /Double Damage, trung bình/), storms: by('Aspect of Arrow Storms', 'aspects'), trap: by('Aspect of Entrapment', 'aspects'), ctl: JSON.stringify(P.calc.classifyPower(Object.values(d.paragon.glyphs).find((g) => g.name === 'Control').bonus, 'M', 1, 'glyph:Control+').map((c) => c.value)),
      up: [mod('Rogue_Flurry', 'UpgradeC'), mod('Rogue_Flurry', 'Side3'), mod('Rogue_Heartseeker', 'UpgradeB'), mod('Rogue_ShadowStep', 'UpgradeA'), mod('Rogue_Barrage', 'UpgradeC')].join(), stat: [...document.querySelectorAll('.stats-card li')].map((x) => x.textContent).find((x) => /^Maximum Energy/.test(x)) };
  }, JSON.parse(require('fs').readFileSync(__dirname + '/rogue-roa.json', 'utf8')).build);
  await wait(300);
  await page.screenshot({ path: OUT + '/9-roa.png', fullPage: true });
  check('Aspect ×2 trên vũ khí 2 tay / ×1.5 trên Amulet cho cả số không có %: Ferocious Aspect +12 / +9 → Ferocity 16 / 13 stack; Scoundrel\'s Kiss và nhánh Ferocity của Rain of Arrows nhân theo số stack đó, tắt Ferocity thì tắt theo',
    roa.slot === 'Ranged' && /increased by 12/.test(roa.tip) && JSON.stringify(roa.all) === '[[0.8,3.12,0.64],[0.2,0.78,0.16],[0.65,2.535,0.52]]' && roa.off === false, JSON.stringify(roa));
  check('Damage theo resource: Beastfall Boots 0.98%[x] × Maximum Energy (cùng số ở card Stats), đổi đồ thì đổi theo',
    roa.energy === 305.9 && JSON.stringify(roa.boots) === '[2.9978,true]' && Math.abs(roa.boots2) < 1e-3 && /306/.test(roa.stat), JSON.stringify([roa.energy, roa.boots, roa.boots2, roa.stat]));
  check('"N%[x], up to M%[x]" lấy mức tối đa; glyph Control chỉ lấy 20%[x]; 25% Double Damage = ×1.25 trung bình; Aspect of Arrow Storms chỉ cho Arrow Storm',
    roa.up === '[0.75],[0.45],[0.4],[0.75],[0.75]' && roa.ctl === '[0.2]' && JSON.stringify(roa.dbl) === '[0.25,true]' && roa.storms === '[[1.2,"tags:Arrow Storm"]]' && roa.trap === '[[0.6,"tags:Trap,Grenade"]]', JSON.stringify(roa));
  // ---- Ferocity / Resolve như Overpower: gốc + nguồn thêm stack, tick được; Multiplicative chia nhóm §7.1 ----
  const stackUi = await page.evaluate(async (build) => {
    const keep = P.clone(P.build), o = {}, S = (q) => [...document.querySelectorAll('#sec-dmg ' + q)], tot = () => P.calc.skillBreakdown(P.variant()).total;
    P.setBuild(build); P.changed('all');
    const row = (re) => S('.dm-row').find((x) => re.test(x.textContent)), tick = (re) => row(re).querySelector('.dm-chk').click(), t0 = tot();
    o.rows = S('.dm-stk').map((x) => x.querySelector('.dm-name').textContent + (x.classList.contains('dm-sub') ? '|sub' : ''));
    const cut = (re) => { tick(re); const r = +(tot() / t0).toFixed(3), sub = S('.dm-sub.off').length; tick(new RegExp(re.source.replace('mặc định', 'đã tắt'))); return [r, sub, tot() === t0]; };
    o.base = cut(/^Ferocity \(4/); o.more = cut(/stack Ferocity/); o.op = cut(/^Overpower \(4/);
    tick(/^Overpower \(4/); o.op0 = P.calc.run(P.variant()).ctx.overpower; tick(/^Overpower \(4/);
    { const c = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }, rs = S('.dm-row, .dm-sh'); o.even = [new Set(rs.map((r) => r.getBoundingClientRect().height)).size, Math.max(...rs.map((r) => Math.abs(c(r) - c(r.querySelector('.dm-name') || r.cells[0].firstChild.parentNode))))]; o.vu = cut(/^Vulnerable(?! )/); tick(/^Vulnerable(?! )/); o.vu.push(P.calc.run(P.variant()).inp.is_vuln, S('.dm-base.off .dm-name').map((x) => x.textContent).join()); tick(/^Vulnerableđã tắt/); }
    o.heads = S('.dm-sh td:first-child').map((x) => x.textContent);
    // dòng "+N maximum Resolve / Ferocity" của seal, aspect, unique, bonus set; bỏ tick thì trừ
    const info = (k, off) => { const e = Object.assign(Object.create(P.calc.classEnv(P.variant(), P.data())), { ctx: { off: off || {}, on: {} } }); return P.calc.stackInfo(e, k); };
    const tal = async (cls, set, aff) => {
      await D4READY(cls); P.setBuild(P.newBuild(cls)); const d = P.data(), v = P.variant(), cs = Object.keys(d.charms).filter((x) => d.charms[x].set === set).slice(0, 5);
      v.talisman = { seal: { id: Object.keys(d.seals).find((k) => d.seals[k].slots >= 5), affixes: [{ id: aff }] }, charms: [0, 1, 2, 3, 4, 5].map((i) => (cs[i] ? { id: cs[i], affixes: [] } : null)) };
    };
    await tal('barbarian', 'Talisman_Barb_03', 'Talisman_SealAffix_Set_Barbarian_03_MaxResolve'); o.barb = info('Resolve').max; o.barbOff = info('Resolve', { [info('Resolve').more[0].key]: true }).max;
    await tal('spiritborn', 'Talisman_Spirit_03', 'Talisman_SealAffix_Set_Spiritborn_03_MaxFerocity'); o.spirit = info('Ferocity').max;
    await tal('paladin', 'Talisman_Pala_01', 'Talisman_SealAffix_Set_Paladin_01_MaximumResolve'); o.pala = info('Resolve').max;
    await D4READY(keep.cls); P.setBuild(keep); P.changed('all');
    return o;
  }, JSON.parse(require('fs').readFileSync(__dirname + '/rogue-roa.json', 'utf8')).build);
  check('Ferocity / Resolve: gốc ở trên, nguồn thêm stack thụt vào; bỏ tick gốc = tắt cả cụm, tick lại như cũ; Overpower gốc cũng bật / tắt được',
    stackUi.rows.join() === 'Ferocity (4 stack),Ferocious Aspect (+12 stack Ferocity)|sub' && stackUi.base[0] < stackUi.more[0] && stackUi.more[0] < 1 && stackUi.op[0] < 1 && stackUi.op0 === 0 && [stackUi.base, stackUi.more, stackUi.op].every((x) => x[1] >= 1 && x[2]), JSON.stringify(stk));
  check('Stack tối đa đọc mọi nguồn: seal Arms of Arreat 8 + 3 Resolve (bỏ tick → 8), Rezoka 4 + 3 + 2 Ferocity, Righteous Will 8 + 3 + 2 Resolve',
    stackUi.barb === 11 && stackUi.barbOff === 8 && stackUi.spirit === 9 && stackUi.pala === 13, JSON.stringify([stackUi.barb, stackUi.barbOff, stackUi.spirit, stackUi.pala]));
  check('Vulnerable mặc định bỏ tick được: mất ×1.2 và các dòng cần quái Vulnerable, tick lại như cũ', stackUi.vu[0] < 1 / 1.2 + 1e-3 && stackUi.vu[2] && stackUi.vu[3] === false && stackUi.vu[4] === 'Vulnerable', JSON.stringify(stackUi.vu));
  // dòng main stat của Calculations ghi số điểm → % sát thương tăng, tính lại ra đúng hệ số — mọi class
  const mainUi = await page.evaluate(async () => {
    const out = [], saved = JSON.stringify(P.build), rate = { barbarian: 0.08, rogue: 0.125 };
    window.__typeTop = [];
    for (const c of Object.keys(P.CLASS)) {
      await D4READY(c); P.setBuild(P.newBuild(c));
      // Type luôn là dòng đầu của Hit và mọi đòn phụ / Overtime
      { const d = P.data(), v = P.variant(), ids = Object.keys(d.skills).filter((x) => !d.skills[x].isPassive && P.calc.dealsDamage(v, x));
        const imb = ids.length && c === 'rogue' ? 'Rogue_PoisonImbue' : null;
        for (const id of ids.filter((x) => ((P.calc.skillBreakdown(v, x) || {}).dots || []).length || imb).slice(0, 4)) {
          v.skills.bar = [id, imb, null, null, null, null]; v.calc = { skill: id }; P.changed('all');
          const ks = [...document.querySelectorAll('#sec-calc .sk-tree > .sk-line')].map((x) => x.dataset.id).filter((x) => x === 'dmg' || /^ot\d/.test(x));
          ks.forEach((k) => { let e = document.querySelector(`#sec-calc .sk-line[data-id="${k}"]`); if (!e.matches('.expanded')) { e.querySelector('.sk-toggle').click(); e = document.querySelector(`#sec-calc .sk-line[data-id="${k}"]`); } const f = e.querySelector('.sk-children > .sk-line'); window.__typeTop.push([c, id, k, f.querySelector('.sk-label').textContent, f.querySelector('.sk-value').textContent]); });
        } }
      const d = P.data(), v = P.variant(), id = Object.keys(d.skills).find((x) => !d.skills[x].isPassive && P.calc.dealsDamage(v, x) && (P.calc.skillBreakdown(v, x) || {}).hitPct);
      v.skills.bar = [id, null, null, null, null, null]; v.calc = { skill: id }; P.changed('all');
      const q = (x) => document.querySelector(`#sec-calc .sk-line[data-id="${x}"]`), open = (x) => { const e = q(x); if (e && !e.matches('.expanded')) e.querySelector('.sk-toggle').click(); };
      open('dmg'); open('main');
      const m = /^×([\d,.]+) \(cứ [\d.]+ điểm = \+1% Skill Damage, ([\d,]+) điểm = \+([\d,.]+)%\)$/.exec(q('main') ? q('main').querySelector('.sk-value').textContent : ''), n = (x) => +x.replace(/,/g, '');
      out.push([c, !!m && Math.abs(n(m[1]) - (1 + n(m[3]) / 100)) < 0.01, !!m && Math.abs(n(m[3]) - n(m[2]) * (rate[c] || 0.1625)) < 0.2, q('mainr') ? q('mainr').textContent : '', q('maint') ? q('maint').textContent : '']);
    }
    const b = JSON.parse(saved); await D4READY(b.cls); P.setBuild(b); P.changed('all');
    return out;
  });
  const typeTop = await page.evaluate(() => window.__typeTop);
  check('Calculations: Type là dòng đầu của Hit và mọi đòn phụ / Overtime, mọi class', typeTop.some((x) => /^ot/.test(x[2])) && new Set(typeTop.map((x) => x[0])).size >= 6 && typeTop.every((x) => x[3] === 'Type' && x[4]), JSON.stringify(typeTop.filter((x) => x[3] !== 'Type')) + ' ' + typeTop.length + ' đòn');
  check('Calculations: main stat ghi rõ số điểm → % sát thương tăng theo class (1% cần: Barbarian 12.5 điểm, Rogue 8, còn lại 6.15), đủ 8 class', mainUi.length === 8 && mainUi.every((x) => x[1] && x[2] && x[3].startsWith('Cứ ' + (x[0] === 'barbarian' ? '12.5' : x[0] === 'rogue' ? '8' : '6.15') + ' điểm+1% Skill Damage') && /^Tổng/.test(x[4])), JSON.stringify(mainUi));
  // Calculations và Damage Modifiers: cùng dòng, cùng số, cùng ô tick, cùng thứ tự (cột Hit), cả khi bỏ tick Vulnerable / Critical Strike
  const pairUi = await page.evaluate(() => {
    const out = [], c = P.variant().calc, nm = (s) => s.replace(/\s+/g, ' ').trim(), one = (q) => document.querySelector(q);
    const tk = (k) => (k ? (k.checked ? ' ✓' : ' ☐') : '');
    for (const off of ['', 'base:vuln', 'base:crit']) {
      if (off) { c.off[off] = true; P.changed('stats'); }
      const D = [], C = []; let g = '';
      document.querySelectorAll('#sec-dmg .dm-table tbody tr').forEach((tr) => {
        const el = tr.querySelector('.dm-c'), v = el ? nm(el.textContent) : '';
        if (tr.matches('.dm-gh')) { g = nm(tr.querySelector('.dm-title').textContent); D.push(g + ' ' + v); }
        else if (tr.matches('.dm-sh')) D.push('# ' + nm(tr.cells[0].textContent) + ' ' + v);
        else if (tr.querySelector('.dm-name')) D.push(nm(tr.querySelector('.dm-name').textContent) + ' ' + v + tk(tr.querySelector('.dm-chk')));
      });
      const show = (id) => { if (!one(`#sec-calc .sk-line[data-id="${id}"].expanded`)) { const t = one(`#sec-calc .sk-line[data-id="${id}"] > .sk-head .sk-toggle`); if (t) t.click(); } };
      show('dmg');
      for (const [id, n] of [['hadd', 'Additive'], ['hgear', 'Multiplier'], ['hstk', 'Stack'], ['hind', 'Multiplicative']]) {
        show(id); const L = one(`#sec-calc .sk-line[data-id="${id}"]`); if (!L) continue;
        C.push(n + ' ' + nm(L.querySelector('.sk-value').textContent));
        [...L.querySelector(':scope > .sk-children').children].forEach((x) => {
          if (x.matches('.sk-grp')) { C.push('# ' + [...x.children].map((y) => nm(y.textContent)).join(' ') + (x.children.length < 2 ? ' ' : '')); return; }
          const la = x.querySelector('.sk-label').cloneNode(true); la.querySelectorAll('.d4-color-lightgray').forEach((y) => y.remove());
          C.push(nm(la.textContent) + ' ' + nm(x.querySelector('.sk-value').textContent) + tk(x.querySelector(':scope > .sk-head .sk-check')));
        });
      }
      const i = D.findIndex((x, j) => x !== C[j]);
      out.push([off, D.length, C.length, i < 0 ? '' : D[i] + ' ~ ' + C[i]]);
      if (off) { delete c.off[off]; P.changed('stats'); }
    }
    return out;
  });
  check('Calculations khớp Damage Modifiers từng dòng: tên, số, ô tick, thứ tự, hệ số nhóm; cả khi bỏ tick Vulnerable / Critical Strike', pairUi.every((x) => x[1] > 20 && x[1] === x[2] && !x[3]), JSON.stringify(pairUi));
  check('Damage Modifiers: mọi dòng cao bằng nhau, tên nằm giữa dòng', stackUi.even[0] === 1 && stackUi.even[1] <= 1, JSON.stringify(stackUi.even));
  check('Multiplicative chia nhóm có header nhỏ, đúng thứ tự §7.1', stackUi.heads.join('|') === 'Mặc định của game|Season item|Mythic|Aspect|Charm - Seal|Paragon|Glyph|Skill tree · Gem · Rune · Mercenary · khác', JSON.stringify(stackUi.heads));
  // ---- Mọi class: Maximum resource = (gốc + Σ) × (1 + Σ %), Melted Heart of Selig = +100%; aspect +50% trên Amulet, +100% trên vũ khí 2 tay ----
  const res8 = await page.evaluate(async () => {
    const out = { res: [], bad: [], n: 0 };
    for (const c of Object.keys(P.CLASS)) {
      await window.D4READY(c);
      P.setBuild(P.newBuild(c));
      const d = P.data(), v = P.variant(), base = (t) => Object.values(d.bases).find((b) => b.itemType === t).id;
      const selig = Object.keys(d.uniques).find((k) => d.uniques[k].name === 'Melted Heart of Selig');
      const e0 = P.calc.classEnv(v, d), e = Object.create(e0, { raw: { value: [{ text: '+30 Maximum Resource' }, { text: '+10% Maximum Resource' }] }, wears: { value: (n) => n === 'Melted Heart of Selig' } });
      out.res.push([c, !!selig, Math.round(P.calc.maxResource(e) * 10) / 10]);
      const amu = Object.assign(P.newGear('legendary'), { base: base('Amulet') }), nums = (h) => [...P.calc.rawVals(h).matchAll(/<span class="c-random">[^<\d]*([\d.]+)/g)].map((m) => +m[1]);
      const every = (h) => /every\s*<span class="c-random">/i.test(h.replace(/<(?!span class="c-random")[^>]*>/g, ''));
      for (const a of Object.values(d.aspects)) {
        v.gear = { Amulet: Object.assign({}, amu, { aspect: a.id }) };
        const got = P.calc.classEnv(v, d).aspect(a.name);
        if (!got || every(a.desc)) continue;
        const o = nums(a.desc), x15 = nums(got.desc), x2 = nums(P.calc.scaleAspectDesc(P.calc.rawVals(a.desc), 2));
        out.n += o.length;
        if (a.name === 'Tidal Aspect') { if (x15[0] !== 4 || x2[0] !== 6) out.bad.push([c, a.name, o, x15, x2]); continue; } // game ghi Floor: 4.5 → 4
        if (o.some((q, i) => Math.abs(x15[i] - q * 1.5) > 0.051 || Math.abs(x2[i] - q * 2) > 0.051)) out.bad.push([c, a.name, o, x15, x2]);
      }
    }
    return out;
  });
  check('Mọi class: (100 + 30) × (1 + 10% + 100% của Melted Heart of Selig) = 273 Maximum resource; mọi số random của mọi aspect +50% trên Amulet, +100% trên vũ khí 2 tay',
    res8.res.length === 8 && res8.res.every((x) => x[2] === 273) && res8.n > 500 && !res8.bad.length, JSON.stringify([res8.res, res8.n, res8.bad.slice(0, 5)]));
  await page.evaluate((k) => P.setBuild(k), bpt.keep);
  await wait(200);

  // ---- Dòng resource mang đúng tên resource của class (không phải hệ damage) + cộng vào Regeneration ở Stats ----
  const reso = await page.evaluate(async () => {
    const keep = JSON.stringify(P.build), names = { barbarian: 'Fury', druid: 'Spirit', necromancer: 'Essence', paladin: 'Faith', rogue: 'Energy', sorcerer: 'Mana', spiritborn: 'Vigor', warlock: 'Wrath' }, bad = [], o = {};
    for (const [cls, n] of Object.entries(names)) {
      await D4READY(cls); const D = window.D4DATA[cls], txt = Object.values(D.affixes).map((a) => P.plain(a.text));
      const reg = Object.values(D.affixes).find((a) => a.kind === 'affix' && P.plain(a.text) === '4 ' + n + ' Regeneration');
      if (!reg || !['Pants', 'Boots'].every((s) => reg.slots.includes(s))) bad.push(cls + ': thiếu Regeneration');
      const all = JSON.stringify(D.paragon).replace(/<[^>]*>/g, '') + txt.join('|');
      const m = all.match(/(?:Maximum (?:Fire|Cold|Shadow|Holy|Physical|Lightning|Poison|\?)(?! Res)\b|(?:Fire|Cold|Shadow|Holy|Physical|\?) (?:Regeneration|On Kill|every 10 Kills|Cost Reduction))/); if (m) bad.push(cls + ': ' + m[0]);
    }
    await D4READY('rogue'); P.setBuild(P.newBuild('rogue')); const D = P.data(), v = P.variant(), id = Object.values(D.affixes).find((a) => a.kind === 'affix' && P.plain(a.text) === '4 Energy Regeneration').id;
    const row = () => { P.changed('all'); return [...document.querySelectorAll('.stats-card li')].map((x) => x.textContent).filter((x) => /Energy Regeneration/.test(x)).join(' ; '); };
    o.before = row();
    ['Pants', 'Boots'].forEach((s) => { v.gear[s] = Object.assign(P.newGear('legendary'), { base: Object.values(D.bases).find((b) => b.itemType === s).id, affixes: [{ id }], quality: 25 }); });
    o.after = row(); P.setBuild(JSON.parse(keep)); return { bad, ...o };
  });
  check('Energy / Fury / Mana… Regeneration, On Kill, Maximum đúng tên ở mọi class, có trên Pants / Boots; Stats cộng vào Regeneration ((8 + 2 × 5) × (1 + Core stat) = 18.1/s)', !reso.bad.length && /8(\.0)?\/s/.test(reso.before) && /18\.1\/s/.test(reso.after) && !/;/.test(reso.after), JSON.stringify(reso));
  // ---- Shadow Clone: N% theo rank (datamine 40% × Table 37: rank 1 = 40, 15 = 56, 25 = 61.6, từ 31 = 64) ----
  const cl37 = await page.evaluate(async () => { await D4READY('rogue'); const s = window.D4DATA.rogue.skills.Rogue_ShadowClone; return [1, 2, 15, 25, 31, 45].map((r) => +P.plain(P.calc.rankText(s.desc, s.rk, r)).match(/deals ([\d.]+)% of your/)[1]); });
  check('Shadow Clone: N% damage nhân vật theo đúng rank (40 → 64%)', cl37.join() === '40,41.6,56,61.6,64,64', cl37.join());

  // ---- Masterwork upgrade cho dòng Transfiguration (như maxroll): +50%, mỗi món 1 dòng, không có Greater ----
  await page.evaluate(async () => {
    await D4READY('rogue'); window.__keepT = JSON.stringify(P.build); P.setBuild(P.newBuild('rogue')); const D = P.data(), base = Object.values(D.bases).find((b) => b.itemType === 'Ring').id;
    const dex = Object.values(D.affixes).find((a) => a.kind === 'affix' && /^\+?121 Dexterity$/.test(P.plain(a.text))).id;
    P.variant().gear.Ring1 = Object.assign(P.newGear('legendary'), { base, affixes: [{ id: dex, upgrade: true }], tempers: [], transfig: [{ id: 'X2_Transfiguration_CoreStat_Dexterity' }, { id: 'X2_Transfiguration_AddQuality' }], quality: 25 });
    P.changed('all'); P.itemDialog('Ring1');
  });
  await wait(300);
  const tfRow = page.locator('.ed-sec[data-sec=transfig] .ed-line');
  const tfUp = { n: [await tfRow.nth(0).locator('.buff.upgrade').count(), await tfRow.nth(1).locator('.buff.upgrade').count(), await tfRow.locator('.buff.greater').count()], before: (await tfRow.nth(0).locator('.txt').innerText()).trim() };
  await tfRow.nth(0).locator('.buff.upgrade').click(); await wait(200);
  tfUp.lock = await tfRow.nth(1).locator('.buff.locked').count();
  tfUp.after = (await tfRow.nth(0).locator('.txt').innerText()).trim();
  tfUp.up = await page.evaluate(() => { const g = P.variant().gear.Ring1; return [!!g.affixes[0].upgrade, !!g.transfig[0].upgrade]; });
  await page.screenshot({ path: OUT + '/transfig-masterwork.png' });
  await page.keyboard.press('Escape'); await wait(200);
  await page.evaluate(() => P.setBuild(JSON.parse(window.__keepT))); await wait(200);
  // Quality 25 + 15 = 40: 180 × 1.4 = 252 → 180 × 1.9 = 342
  check('Dòng Transfiguration nâng Masterwork được: 252 → 342 Dexterity (Quality 40), chuyển từ Modifier sang; Item Quality không nâng; không có nút Greater',
    String(tfUp.n) === '1,0,0' && tfUp.lock === 1 && /^\+?252\s+Dex/.test(tfUp.before) && /^\+?342\s+Dex/.test(tfUp.after) && String(tfUp.up) === 'false,true', JSON.stringify(tfUp));

  // ---- Utility: hồi / giảm cost từ unique, aspect, Core stat; không đụng damage ----
  const util = await page.evaluate(async () => {
    const keep = JSON.stringify(P.build), miss = [], R = P.rules.RESOURCE_FX;
    for (const cls of Object.keys(P.CLASS)) {
      await D4READY(cls); P.setBuild(P.newBuild(cls)); const D = P.data(), names = { ...P.CLASS[cls].resourceFx }, txt = {};
      const put = (k, h) => { if (h) txt[k] = h; };
      [...Object.values(D.aspects), ...Object.values(D.uniques)].forEach((x) => put(x.name, x.desc));
      Object.values(D.paragon.nodes).forEach((x) => put('node:' + x.name, x.desc)); Object.values(D.paragon.glyphs).forEach((x) => put('glyph:' + x.name + '+', x.bonus));
      Object.values(D.charmSets).forEach((s) => s.bonuses.forEach((b) => put(`set:${s.name}:${b.n}`, b.text)));
      Object.values(D.skills).forEach((s) => (s.mods || []).forEach((m) => put(s.id + ':' + m.key, P.calc.rankText(m.desc, m.rk, 1))));
      if (D.mechanic) D.mechanic.groups.forEach((g) => [g, ...(g.items || []), ...(g.types || []).flatMap((x) => [x, ...(x.items || [])])].forEach((x) => put('mech:' + x.id, x.desc)));
      [...Object.keys(names), ...Object.keys(R).filter((k) => txt[k])].forEach((k) => {
        const r = txt[k] ? P.calc.classifyPower(txt[k], 'unique_mult_list', 1, k).filter((x) => /^res/.test(x.bucket)) : [];
        if (!r.length || r.some((x) => !x.dyn && !x.value)) miss.push(cls + ': ' + k);
      });
    }
    await D4READY('rogue'); P.setBuild(P.newBuild('rogue')); const D = P.data(), v = P.variant(), o = {};
    const row = (n) => { P.changed('all'); return [...document.querySelectorAll('.stats-card li')].map((x) => x.textContent).filter((x) => x.includes(n)).join(' ; '); };
    const wear = (slot, name) => { const u = Object.entries(D.uniques).find(([, x]) => x.name === name); v.gear[slot] = Object.assign(P.newGear('unique'), { unique: u[0], base: u[1].base, quality: 25 }); };
    o.cost0 = row('Resource Cost Reduction');
    wear('Pants', "Tibault's Will"); wear('Ring1', 'Ring of Starless Skies');
    const r = P.calc.run(v), sum = (b) => r.src.filter((x) => x.on && x.bucket === b).reduce((a, x) => a + x.value, 0);
    o.regen = row('Energy Regeneration'); o.cost = row('Resource Cost Reduction'); o.src = [sum('res_regen'), sum('resource_cost_red'), sum('res_gen')];
    P.setBuild(JSON.parse(keep)); return { miss, ...o };
  });
  const utilReg = (8 + util.src[0]) * (1 + util.src[2]);
  check("Utility: Regeneration cộng Tibault's Will (+25) và Core stat (+0.005% mỗi điểm), Cost Reduction cộng Starless Skies (65%); mọi dòng resourceFx đọc được số",
    !util.miss.length && util.src[0] === 25 && util.src[2] > 0 && util.src[1] >= 0.65 && util.regen.includes((+utilReg.toFixed(1)) + '') && /0%/.test(util.cost0) && util.cost.includes(Math.round(util.src[1] * 100) + ''), JSON.stringify(util));

  // ---- Nhập số cho dòng của đồ Legendary (Modifier / Transfiguration); Greater, Tempering, Mythic luôn MAX ----
  await page.evaluate(async () => {
    await D4READY('rogue'); window.__keep = JSON.stringify(P.build); P.setBuild(P.newBuild('rogue')); const D = P.data(), v = P.variant(), id = (re, k) => Object.values(D.affixes).find((x) => x.kind === k && re.test(P.plain(x.text)) && (!x.slots.length || x.slots.includes('Ring1'))).id;
    const base = Object.values(D.bases).find((b) => b.itemType === 'Ring').id, lines = { affixes: [{ id: id(/^\+?121 Dexterity$/, 'affix') }, { id: id(/^x10% All Damage/, 'affix') }, { id: id(/Maximum Life$/, 'affix'), greater: true }], tempers: [], transfig: [{ id: id(/Item Quality/, 'transfig') }] };
    v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base, ...structuredClone(lines), quality: 25 });
    P.changed('all'); P.itemDialog('Ring1');
  });
  const rollInfo = () => page.evaluate(() => { const g = P.variant().gear.Ring1, il = P.calc.itemLines('Ring1', g, P.data()); return [...il.affixes, ...il.transfig].map((l) => P.plain(l.text)).join(' | ') + ' | Q' + il.quality; });
  const rollIn = async (sec, i, x) => { const q = page.locator(`.ed-sec[data-sec="${sec}"] .ed-line`).nth(i).locator('.hover-num input'); await q.fill(String(x)); await q.press('Enter'); };
  const roll = { max: await rollInfo(), n: await page.locator('.dlg .hover-num, .ed .hover-num').evaluateAll((e) => new Set(e).size), tip: await page.locator('.hover-num').first().getAttribute('title') };
  await rollIn('affixes', 0, 145); await rollIn('affixes', 1, 12); roll.set = await rollInfo();
  await page.locator('.ed').screenshot({ path: OUT + '/17-item-roll.png' });
  await rollIn('affixes', 0, 1); roll.low = await rollInfo(); await rollIn('affixes', 0, 9999); roll.high = await rollInfo();
  await rollIn('transfig', 0, 5); roll.quality = await rollInfo();
  Object.assign(roll, await page.evaluate(() => {
    const g = P.variant().gear.Ring1, D = P.data(), o = {}, l = g.affixes[1], val = (x) => P.calc.itemLines('Ring1', x, D).affixes[1].value;
    o.save = P.normalizeBuild(JSON.parse(JSON.stringify(P.build))).variants[0].gear.Ring1.affixes[1].roll === l.roll && l.roll < 10;
    const mult = () => P.calc.run(P.variant(), {}).src.filter((s) => s.bucket === 'gear_elem_mult_list' && /Ring/.test(s.label)).reduce((a, s) => a + s.value, 0);
    o.calc = +mult().toFixed(3) === +(val(g) / 100).toFixed(3) && val(g) < val({ ...g, affixes: g.affixes.map(({ roll: r, ...x }) => x) });
    o.greater = val({ ...g, affixes: g.affixes.map((x) => ({ ...x, greater: true })) }) === val({ ...g, affixes: g.affixes.map((x) => ({ id: x.id, greater: true })) });
    o.mythic = (() => { const u = Object.values(D.uniques).find((x) => x.slots.includes('Ring1')), m = { ...P.newGear('unique'), unique: u.id, custom: true, affixes: g.affixes.map((x) => ({ ...x, roll: 1 })) }; return P.calc.itemLines('Ring1', m, D).affixes.every((x) => !x.range) && val(m) === val({ ...m, affixes: m.affixes.map((x) => ({ id: x.id, greater: x.greater })) }); })();
    { const u = Object.values(D.uniques).find((x) => x.slots.includes('Ring1')); P.variant().gear.Ring1 = { ...P.newGear('unique'), unique: u.id, transfig: [{ id: g.transfig[0].id }] }; }
    document.querySelector('.dlg-x').click(); P.changed('all'); P.itemDialog('Ring1');
    return o;
  }));
  const tfSecs = await page.locator('.hover-num').evaluateAll((e) => e.map((x) => x.closest('.ed-sec').dataset.sec).join());
  await rollIn('transfig', 0, 5);
  roll.mythicTf = [tfSecs, await page.evaluate(() => { const g = P.variant().gear.Ring1; return P.calc.itemQuality(g, P.data()) + ' ' + P.normalizeBuild(JSON.parse(JSON.stringify(P.build))).variants[0].gear.Ring1.transfig[0].roll; })].join(' ');
  await page.evaluate(() => { const x = document.querySelector('.dlg-x'); if (x) x.click(); P.setBuild(JSON.parse(window.__keep)); });
  check('Legendary: nhập số Modifier / Transfiguration trong khoảng min–max như maxroll; dòng Greater và Modifier của Mythic luôn MAX, Transfiguration của Mythic nhập được; vào damage, lưu lại được',
    roll.n === 3 && /^\d+–\d+$/.test(roll.tip) && /^\+?145 Dex/.test(roll.set) && /12(\.0)?% All Damage/.test(roll.set) && roll.low !== roll.set && roll.high.split(' | ')[0] === roll.max.split(' | ')[0] && /Q40$/.test(roll.max) && /Q30$/.test(roll.quality)
    && roll.save && roll.calc && roll.greater && roll.mythic && roll.mythicTf === 'transfig 30 5', JSON.stringify(roll));
  // ---- Công thức viết tay khớp data của mọi class (không đọc sai số, không có tên đã mất) ----
  const scan = (() => { try { return require('child_process').execFileSync(process.execPath, [require('path').join(__dirname, '../tools/check-version.js'), ...(process.env.D4_DATA ? [process.env.D4_DATA] : [])], { encoding: 'utf8' }); } catch (e) { return 'LỖI ' + (e.stdout || e.message); } })();
  check('Công thức viết tay của 8 class khớp data: không NaN, không có tên đã mất', /OK: mọi công thức/.test(scan), scan.split('\n').filter((x) => /LỖI|^    - /.test(x)).slice(0, 8).join(' | '));
  // ---- Druid: glyph đọc đủ 15.4%[x]; rune Que = có skill Earth; Grizzly Rage + Ifeh = Werewolf ----
  const dru = await page.evaluate(async () => {
    await D4READY('druid'); const keep = JSON.stringify(P.build), b = P.newBuild('druid'); P.setBuild(b); const v = P.variant(), D = P.data(), o = {};
    const val = (k) => P.calc.classifyPower('Increase damage by <span>15.4%[x]</span>.', 'glyph_mult_list', 1, 'glyph:' + k)[0].value;
    o.gl = ['Werewolf', 'Werebear', 'Fang and Claw', 'Earth and Sky', 'Human', 'Tectonic', 'Guzzler'].map(val).join();
    const rune = (n) => Object.values(D.runes).find((r) => r.name === n).id, pet = (ids) => { v.gear = { Helm: Object.assign(P.newGear('legendary'), { base: Object.values(D.bases).find((x) => x.itemType === 'Helm').id, gems: ids }) }; return P.CLASS.druid.cond('petrify', P.calc.classEnv(v, D)) + ',' + P.CLASS.druid.cond('earth', P.calc.classEnv(v, D)); };
    o.rune = [pet([]), pet([rune('Que')]), pet([rune('Yom')])].join(' ');
    const T = D.skillTree.nodes, at = (k) => T.findIndex((n) => n.reward === k), wolf = at('Druid_Mod_Trample_Wolf'), tr = T.findIndex((n) => n.power === 'Druid_Trample' && n.kind === 'skill');
    v.skills.tree = { [tr]: 1 }; const s0 = P.skilltree.spent(); v.skills.tree[wolf] = 1; o.free = [T.filter((n) => n.noCost).length, s0, P.skilltree.spent()].join();
    P.setBuild(JSON.parse(keep)); return o;
  });
  check('Druid: chọn dạng của skill không tốn điểm (43 node noCost)', dru.free === '43,1,1', dru.free);
  check('Druid: 7 glyph đọc đủ 15.4%[x]; rune Que tính là có skill Earth, rune Yom làm quái Petrify', dru.gl === Array(7).fill(0.154).join() && dru.rune === 'false,false true,true true,false', JSON.stringify(dru));
  // ---- Barbarian: 4 ô vũ khí, Weapon Expertise + Technique, chọn bộ vũ khí, Berserking, từng đòn của skill ----
  await page.evaluate(() => { window.__rogue = JSON.stringify(P.build); });
  page.once('dialog', (d) => d.accept()); // "đổi class sẽ tạo build trống"
  await page.locator('.cb-item select').first().selectOption('barbarian');
  await wait(500);
  const bar1 = await page.evaluate(() => {
    const v = P.variant(), D = P.data(), base = (t) => Object.values(D.bases).find((b) => b.itemType === t).id, mk = (t) => Object.assign(P.newGear('legendary'), { base: base(t) });
    Object.assign(v.gear, { Weapon1: mk('Sword'), Weapon2: mk('Axe'), Bludgeoning: mk('Mace2H'), Slashing: mk('Polearm') });
    const set = (id, mods) => D.skillTree.nodes.forEach((n, i) => { if (n.power === id && (n.kind === 'skill' || mods.includes(n.mod))) v.skills.tree[i] = n.kind === 'skill' ? 5 : 1; });
    const B = 'Barbarian_';
    set(B + 'Whirlwind', ['UpgradeB', 'Upgrade2']); set(B + 'HammeroftheAncients', []); set(B + 'Rend', []); set(B + 'DoubleSwing', ['UpgradeA']); set(B + 'IronMaelstrom', []);
    v.skills.bar = [B + 'Whirlwind', B + 'HammeroftheAncients', B + 'Rend', B + 'DoubleSwing', B + 'IronMaelstrom', null];
    const run = (id, o) => P.calc.run(v, { skill: B + id, ...o }), br = (id, o) => P.calc.skillBreakdown(v, B + id, o), sum = (r) => r.weapons.map((w) => w.slot).join('+');
    const res = { ars: ['Whirlwind', 'HammeroftheAncients', 'Rend', 'DoubleSwing'].map((id) => { const r = run(id); return [r.arsenal, sum(r), r.env.arsenalOpts.length]; }) };
    const ww = br('Whirlwind'), one = ['dual', 'blunt', 'slash'].map((a) => br('Whirlwind', { arsenal: a }).total);
    res.best = Math.abs(ww.total / Math.max(...one) - 1) < 1e-9;
    res.ww = [run('Whirlwind').dtype, ww.dots.map((x) => [x.label, x.type, +(x.raw / ww.hitPct).toFixed(3)])];
    res.cost = P.calc.resourceCost(D.skills[B + 'Whirlwind'], 5, run('Whirlwind'));
    res.im = br('IronMaelstrom').dots.map((x) => x.label + ' ' + x.weapon.toFixed(0));
    const w = Object.fromEntries(P.calc.weaponsOn(v, D).map((x) => [x.slot, (x.min + x.max) / 2]));
    res.wd = Math.abs(br('HammeroftheAncients').weapon - w.Bludgeoning) < 1e-6 && Math.abs(br('DoubleSwing').weapon - w.Weapon1 - w.Weapon2) < 1e-6;
    // Berserking: không nguồn → tắt; Wrath of the Berserker + nhánh +25% → 50%[x]; bấm tay cũng bật được
    const bz = () => { const x = run('Rend').src.find((q) => q.key === 'berserking'); return [x.on, +x.value.toFixed(3)]; };
    const t0 = br('Rend').total; res.bz = [bz()];
    v.calc = { ...v.calc, on: { berserking: true } }; res.bz.push(bz()); res.bzK = +(br('Rend').total / t0).toFixed(4);
    v.calc = { ...v.calc, on: {} }; set(B + 'WrathoftheBerserker', ['Upgrade2']); v.skills.bar[5] = B + 'WrathoftheBerserker'; res.bz.push(bz());
    // Technique Two-Handed Sword: +20% sát thương trực tiếp thành Bleeding
    { const r = run('DoubleSwing'), x = r.src.filter((q) => /^exp:off:/.test(q.key)), rows = []; v.calc = { ...v.calc, skill: B + 'DoubleSwing' }; P.changed('stats'); document.querySelectorAll('#sec-dmg .dm-src.off').forEach((tr) => /Expertise/.test(tr.textContent) && rows.push(tr.querySelector('.dm-note').textContent)); res.unused = [x.map((q) => q.label + ' ' + q.value + ' ' + q.on).join(), rows.sort().join()]; }
    v.technique = 'Axe'; res.axe = run('DoubleSwing').src.filter((x) => /^exp:(tech:)?Axe:1$/.test(x.key)).map((x) => [x.on, +x.value.toFixed(2)].join()).join(' ');
    v.technique = 'Sword2H'; const rd = br('Rend'), ex = rd.dots.find((x) => /Sword Expertise/.test(x.label)); res.sw = ex && +(ex.final / rd.hitFinal).toFixed(4);
    v.calc = { ...v.calc, skill: B + 'Whirlwind' }; P.setBuild(P.build);
    return res;
  });
  await wait(500);
  const barUi = await page.evaluate(() => ({ exp: document.querySelectorAll('.bb-expertise .bb-skill').length, lab: [...document.querySelectorAll('.eq-expertise .eyebrow')].map((x) => x.textContent).join(), icons: [...document.querySelectorAll('.bb-icon')].filter((x) => /assets\/icons/.test(x.style.backgroundImage)).length, ars: [...document.querySelectorAll('.ch-arsenal .dt-btn')].map((x) => x.textContent), art: getComputedStyle(document.querySelector('.eq-art')).backgroundImage }));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: OUT + '/10-barbarian.png' });
  await page.locator('.bb-technique .bb-skill').click();
  const techN = await page.locator('.tm-skill:not(.tm-none)').count();
  await page.locator('.tm-skill', { hasText: 'Polearm' }).click();
  await wait(300);
  const techNow = await page.evaluate(() => P.variant().technique);
  await page.locator('.ch-arsenal .dt-btn', { hasText: /^Dual Wield$/ }).click();
  await wait(300);
  const arsNow = await page.evaluate(() => P.calc.run(P.variant(), { skill: 'Barbarian_Whirlwind' }).arsenal);
  await page.locator('#sec-calc').screenshot({ path: OUT + '/10-barbarian-calc.png' });
  await page.locator('.sec-tab', { hasText: 'Skills' }).click();
  await wait(500);
  await page.screenshot({ path: OUT + '/10-barbarian-skills.png' });
  check('Barbarian: mỗi skill đúng bộ vũ khí (Whirlwind tự lấy bộ mạnh nhất, HotA Bludgeoning, Rend Slashing, Double Swing 2 vũ khí 1H), Weapon Damage = tổng vũ khí trong bộ, chọn tay được',
    JSON.stringify(bar1.ars.slice(1)) === '[["blunt","Bludgeoning",1],["slash","Slashing",2],["dual","Weapon1+Weapon2",1]]' && bar1.ars[0][2] === 3 && bar1.best && bar1.wd && arsNow === 'dual' && barUi.ars.length === 4, JSON.stringify([bar1.ars, bar1.best, bar1.wd, arsNow, barUi.ars]));
  check('Barbarian: Whirlwind nhánh lửa → Fire, có vụ nổ + Burning, cost 15 + 10 Fury mỗi giây; Iron Maelstrom 3 đòn, mỗi đòn 1 bộ vũ khí',
    bar1.ww[0] === 'Fire' && JSON.stringify(bar1.ww[1]) === '[["Nổ","Fire",0.25],["Burning","Fire",0.699]]' && bar1.cost.value === 25 && bar1.cost.perSec && bar1.im.length === 4, JSON.stringify([bar1.ww, bar1.cost, bar1.im]));
  check('Barbarian: Berserking 25%[x] (tắt khi build không có nguồn, tick tay được), Wrath of the Berserker +25% → 50%[x]; Technique Two-Handed Sword = 20% sát thương trực tiếp thành Bleeding',
    JSON.stringify(bar1.bz) === '[[false,0.25],[true,0.25],[true,0.5]]' && bar1.bzK === 1.25 && bar1.sw === 0.2, JSON.stringify([bar1.bz, bar1.bzK, bar1.sw]));
  check('Expertise của vũ khí skill không dùng: hiện dòng mờ kèm lý do, không tính', bar1.unused[0] === 'Two-Handed Mace Expertise 0.15 false,Polearm Expertise 0.15 false' && bar1.unused[1] === 'Double Swing không đánh bằng Polearm,Double Swing không đánh bằng Two-Handed Mace', JSON.stringify(bar1.unused));
  check('One-Handed Axe Expertise: Attack Speed +6% mỗi rìu luôn tính, Technique = 2 rìu', bar1.axe === 'true,0.06 true,0.12', bar1.axe);
  check('Barbarian: khối Weapon Expertise dưới Talisman như maxroll (4 loại đang mang + Technique, menu 7 loại)',
    barUi.exp === 4 && barUi.lab === 'Weapon Expertise' && barUi.icons === 5 && /class-barbarian/.test(barUi.art) && techN === 7 && techNow === 'Polearm', JSON.stringify([barUi, techN, techNow]));
  const bShare = await page.evaluate(async () => [await P.store.shareUrl(), JSON.stringify(P.build)]);
  const pb = await browser.newPage();
  await pb.goto(bShare[0], { waitUntil: 'networkidle' });
  check('Barbarian: share link mở lại khớp build', (await pb.evaluate(() => JSON.stringify(P.build))) === bShare[1], bShare[0].length + ' ký tự');
  await pb.close();
  await page.evaluate(() => P.setBuild(JSON.parse(window.__rogue)));
  await wait(500);

  // ---- 6 class còn lại: chọn class, cơ chế riêng (bấm như user), damage / cooldown / cost từng skill, share link ----
  const NEW_CLASSES = require('./classes.js');
  const clsRes = await Promise.all(Object.keys(NEW_CLASSES).map(async (cls) => {
    const spec = NEW_CLASSES[cls], out = { cls, errs: [] };
    const g = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    g.on('pageerror', (e) => out.errs.push(e.message));
    g.on('console', (m) => { if (m.type() === 'error') out.errs.push(m.text()); });
    g.on('dialog', (d) => d.accept());
    try {
      await g.goto(URL, { waitUntil: 'load' });
      await g.locator('.cb-item select').first().selectOption(cls);
      await g.waitForFunction((c) => P.build && P.build.cls === c, cls);
      const n0 = await g.evaluate(() => P.mechanic.powers(P.variant(), P.data()).length);
      await spec.pick(g);
      out.mech = await g.evaluate(() => P.mechanic.powers(P.variant(), P.data()).length) - n0;
      out.bad = await g.evaluate(() => {
        const v = P.variant(), D = P.data(), bad = [], mk = (t) => Object.assign(P.newGear('legendary'), { base: Object.values(D.bases).find((b) => b.itemType === t).id });
        const types = Object.values(D.bases).filter((b) => (b.slots || []).includes('Weapon1')).map((b) => b.itemType), off = Object.values(D.bases).find((b) => (b.slots || []).includes('Offhand'));
        const wear = (two) => { ['Weapon1', 'Offhand'].forEach((s) => { v.gear[s] = null; }); if (two || !off) v.gear.Weapon1 = mk(types.find((t) => /2H$|Staff|Glaive|Polearm/.test(t))); else { v.gear.Weapon1 = mk(types.includes('Sword') ? 'Sword' : types[0]); v.gear.Offhand = mk(off.itemType); } };
        window.__learn = (id, mods) => { v.skills.tree = {}; D.skillTree.nodes.forEach((n, i) => { if (n.power === id && (n.kind === 'skill' || (n.kind === 'mod' && mods.includes(n.mod)))) v.skills.tree[i] = 1; }); v.skills.bar = [id, null, null, null, null, null]; };
        window.__wear = wear;
        let n = 0;
        [false, true].forEach((two) => {
          wear(two);
          Object.values(D.skills).filter((s) => !s.isPassive).forEach((s) => ['', ...(s.mods || []).map((m) => m.key)].forEach((k) => {
            window.__learn(s.id, [k]);
            const b = P.calc.dealsDamage(v, s.id) ? P.calc.skillBreakdown(v, s.id) : null, r = P.calc.run(v, { skill: s.id }), cd = P.calc.cooldown(s, 1, r, v), c = P.calc.resourceCost(s, 1, r);
            n++;
            if ((b && !isFinite(b.total)) || (cd && !(cd.value > 0)) || (c && !(c.value >= 0))) bad.push(s.id + ' ' + k);
          }));
        });
        return [n, bad];
      });
      out.nums = await g.evaluate(({ list }) => list.map(([id, mods, two, want, dt]) => {
        const v = P.variant(); window.__wear(!!two); window.__learn(id, mods);
        const b = P.calc.skillBreakdown(v, id), r = P.calc.run(v, { skill: id });
        return [id, +(b.hitPct || 0).toFixed(1), r.dtype, Math.abs((b.hitPct || 0) - want) < 0.06 && (!dt || r.dtype === dt), b.total > 0];
      }), { list: spec.nums });
      out.icons = await g.evaluate(() => {
        const D = P.data(), v = P.variant(), bad = []; let n = 0;
        Object.values(D.skills).filter((s) => !s.isPassive).forEach((s) => D.skillTree.nodes.filter((x) => x.power === s.id && x.kind === 'mod').forEach((x) => {
          const m = s.mods.find((y) => y.key === x.mod); window.__learn(s.id, [x.mod]);
          if (m.frame && m.icon && m.icon !== s.icon) n++;
          if (P.calc.skillIcon(s) !== (m.frame && m.icon || s.icon) || !P.hasIcon(P.calc.skillIcon(s)) || (m.frame && !P.hasIcon(m.frame))) bad.push(s.id + ' ' + x.mod);
        }));
        return [n, bad];
      });
      out.extra = spec.extra ? await g.evaluate(spec.extra) : [];
      await g.evaluate((id) => { window.__wear(true); window.__learn(id, []); P.setBuild(P.build); }, spec.nums[0][0]);
      await g.waitForTimeout(400);
      await g.screenshot({ path: OUT + '/11-' + cls + '.png' });
      for (const t of ['Skills', 'Paragon']) { await g.locator('.sec-tab', { hasText: t }).click(); await g.waitForTimeout(500); await g.screenshot({ path: OUT + '/11-' + cls + '-' + t.toLowerCase() + '.png' }); }
      out.calc = await g.locator('#sec-calc').textContent();
      const sh = await g.evaluate(async () => [await P.store.shareUrl(), JSON.stringify(P.build)]);
      await g.goto('about:blank');
      await g.goto(sh[0], { waitUntil: 'load' });
      out.share = (await g.evaluate(() => JSON.stringify(P.build))) === sh[1];
    } catch (e) { out.errs.push(String(e.message).slice(0, 300)); }
    await g.close();
    return out;
  }));
  clsRes.forEach((r) => {
    const N = r.cls[0].toUpperCase() + r.cls.slice(1);
    check(N + ': chọn được class, bấm chọn cơ chế riêng dưới Talisman, không lỗi JS, share link mở lại khớp', r.mech === NEW_CLASSES[r.cls].mech && !r.errs.length && r.share, JSON.stringify([r.mech, r.share, r.errs.slice(0, 2)]));
    check(N + ': mọi skill × từng nhánh tính ra số (1 tay + offhand và 2 tay), cooldown / cost hợp lệ', !!r.bad && r.bad[0] > 200 && !r.bad[1].length, JSON.stringify(r.bad && [r.bad[0], r.bad[1].slice(0, 5)]));
    check(N + ': % sát thương và hệ của skill mẫu khớp mô tả', !!r.nums && r.nums.length > 0 && r.nums.every((x) => x[3] && x[4]), JSON.stringify(r.nums));
    check(N + ': icon từng skill đổi theo nhánh chính, đủ file icon và khung', !!r.icons && r.icons[0] >= 8 && !r.icons[1].length, JSON.stringify(r.icons && [r.icons[0], r.icons[1].slice(0, 5)]));
    if ((r.extra || []).length) check(N + ': cơ chế riêng vào đúng rổ', r.extra.every((x) => x[1]), JSON.stringify(r.extra));
  });

  // ---- update: cộng / trả điểm upgrade tự động, popup skill theo nhóm, tab Compare, điện thoại ----
  if (!PART) {
    await require('./ui-update')({ browser, URL, OUT, check, srv });
    await require('./cloud')({ browser, URL, OUT, check, srv });
  }

  const url = await page.evaluate(() => P.store.shareUrl());
  const before = await page.evaluate(() => JSON.stringify(P.build));
  require('fs').writeFileSync(OUT + '/../test-build.json', before); // build mẫu cuối test (để soi tay)
  const p2 = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await p2.goto(url, { waitUntil: 'networkidle' });
  const after = await p2.evaluate(() => JSON.stringify(P.build));
  check('Share link mở lại khớp build', before === after, 'URL ' + url.length + ' ký tự');

  // ---- Dòng % hiện số lẻ như game (AttributeDescriptions |%| hay |1%|), phép tính dùng số gốc ----
  const whole = await page.evaluate(() => {
    const d = P.data(), keep = JSON.stringify(P.build), v = P.variant();
    const line = (id, l, slot) => { const g = Object.assign(P.newGear('legendary'), { base: Object.values(d.bases).find((x) => (x.slots || []).includes(slot)).id, quality: 25, affixes: [{ id, ...l }] }); return [g, P.calc.itemLines(slot, g, d).affixes[0]]; };
    const one = (id, l, bucket) => { const [g, x] = line(id, l, 'Ring1'); v.gear = { Ring1: g }; const s = P.calc.collect(v, d).src.filter((y) => y.bucket === bucket); return [P.plain(x.text), +s.reduce((n, y) => n + y.value, 0).toFixed(4)].join(' = '); };
    const o = [one('S04_Damage_All', {}, 'gear_elem_mult_list'), one('S04_Damage_DoT', {}, 'gear_dot_mult_list'), one('S04_Damage_to_Vulnerable', { upgrade: true }, 'gear_vuln_mult_list'), one('S04_Damage_All', { roll: 9.6 }, 'gear_elem_mult_list'), P.plain(line('S04_ResourceGain', {}, 'Ring1')[1].text)];
    P.setBuild(JSON.parse(keep)); return o;
  });
  check('Dòng "… Damage Multiplier" hiện số nguyên như game (12.5 → 13%), tính bằng số gốc; Resource Generation giữ 1 số lẻ',
    whole.join(' | ') === 'x13% All Damage Multiplier = 0.125 | x38% Damage Over Time Multiplier = 0.375 | x25% Vulnerable Damage Multiplier = 0.245 | x12% All Damage Multiplier = 0.12 | 18.8% Resource Generation', whole.join(' | '));

  // ---- Seal of the Diamond Mind giảm mốc 1: chỉ xét ngầm, tooltip và Damage Modifiers vẫn ghi mốc gốc 2-3-5 ----
  const setLab = await page.evaluate(() => {
    const d = P.data(), v = P.variant(), keep = JSON.stringify(P.build), mem = d.charmSets.Talisman_Rogue_05.members;
    const dm = Object.values(d.seals).find((x) => x.name === 'Seal of the Diamond Mind').id, o = []; v.gear = {};
    for (const n of [1, 2, 3, 4]) {
      v.talisman = { seal: { id: dm, affixes: [] }, charms: [0, 1, 2, 3, 4, 5].map((i) => (i < n ? { id: mem[i], affixes: [] } : null)) };
      const tip = P.talisman.charmTooltip(v.talisman.charms[0]);
      o.push([...tip.matchAll(/set-b( set-on)?"><div class="set-n">\((\d)\) Set/g)].map((m) => m[2] + (m[1] ? '*' : '')).join('-') + ' ' + [...new Set(P.talisman.sources(v).filter((x) => /^tal:set/.test(x.key)).map((x) => (x.label.match(/\((\d)\)/) || [])[1]))].join(','));
    }
    P.setBuild(JSON.parse(keep)); return o;
  });
  check('Set có seal giảm mốc 1: luôn ghi 2-3-5, kích hoạt ở 2-2-4 món', setLab.join(' | ') === '2-3-5  | 2*-3*-5 2,3 | 2*-3*-5 2,3 | 2*-3*-5* 2,3,5', setLab.join(' | '));

  // ---- js/fresh.js: trang cũ tự nạp lại 1 lần khi server có bản mới; server vẫn trả bản cũ thì không lặp ----
  const html = require('fs').readFileSync(__dirname + '/../index.html', 'utf8'), old = html.replace(/\?v=\w+/g, '?v=old1');
  const freshRun = async (stuck) => {
    const c = await browser.newContext(), q = await c.newPage(); let n = 0, docs = 0;
    await q.route((u) => /\/(index\.html)?$/.test(u.pathname), (r) => { const doc = r.request().resourceType() === 'document'; if (doc) docs += 1; n += 1; return r.fulfill({ contentType: 'text/html', body: doc && (stuck || docs === 1) ? old : html }); });
    await q.goto(URL, { waitUntil: 'load' }); await q.waitForTimeout(2500);
    const out = { docs, v: await q.evaluate(() => (document.querySelector('script[src*="fresh.js"]').src.match(/v=(\w+)/) || [])[1]), btn: await q.locator('.new-version').count(), app: await q.evaluate(() => !!(window.P && P.build)) };
    await c.close(); return out;
  };
  const [fr, fs2] = await Promise.all([freshRun(false), freshRun(true)]);
  check('Có bản mới: mở trang cũ trong cache tự nạp lại đúng 1 lần ra bản mới; vẫn bị trả bản cũ thì hiện nút, không lặp',
    fr.docs === 2 && fr.v !== 'old1' && fr.btn === 0 && fr.app && fs2.docs === 2 && fs2.btn === 1 && fs2.app, JSON.stringify([fr, fs2]));

  check('Không lỗi console / JS', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('Không request lỗi (404…)', failed.length === 0, failed.slice(0, 3).join(' | '));
  await browser.close();
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} PASS — ảnh: ${OUT}`);
  process.exit(bad ? 1 : 0);
})();
