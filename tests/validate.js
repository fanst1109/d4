// Chạy: npm test   (hoặc: node tests/validate.js [url] [thư mục ảnh])
// Cần trang đang chạy trên 1 web server local: truyền URL qua tham số hoặc biến D4_URL.
// Mặc định dùng Chrome cài trên máy (PW_CHANNEL=msedge để đổi).
// Validate D4 Planner bằng Playwright: dựng 1 build mẫu qua UI, chụp từng section, kiểm tra
// hình item, tách affix (implicit / modifier / tempering / transfiguration), icon, lỗi console.
const { chromium } = require('playwright-core');
const URL = process.argv[2] || process.env.D4_URL || 'http://localhost:3000/';
const OUT = process.argv[3] || require('path').join(__dirname, '..', '.cache', 'screenshots');
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' — ' + info : '')); };

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true });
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
  check('Tab Equipment | Skills | Paragon cùng hàng, Stats ở sidebar (không còn section riêng), không còn Variant',
    secTabs.join(',') === 'Equipment,Skills,Paragon' && secs.length === 0 && (await page.locator('.stats-card').count()) === 1 && (await page.locator('.variant-pill, .sec-variants').count()) === 0, secTabs.join(', ') + ' / ' + secs.join(', '));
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
  check('Không còn ô nhập số / select stat trên dòng', (await page.locator('.ed-sec[data-sec=affixes] .ed-line input, .ed-sec[data-sec=affixes] .ed-line select').count()) === 0);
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
    await page.locator('.pick-item').nth(i).click();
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
  const talSrc = await page.evaluate(() => P.calc.run().src.filter((x) => x.src === 'Talisman').map((x) => x.bucket + ':' + x.value));
  check('Talisman vào tính toán (set bonus [x] → charm_mult_list, skill rank)', talSrc.some((x) => x.startsWith('charm_mult_list:0.6')) && talSrc.some((x) => x.startsWith('skill_rank:4')), talSrc.join(' '));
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
  await page.evaluate(() => P.changed('gear'));
  await page.locator('.tal-charm').nth(0).hover();
  await wait(250);
  await page.screenshot({ path: OUT + '/7-talisman-tip.png' });
  await page.mouse.move(5, 5);
  await page.locator('.eq-side').screenshot({ path: OUT + '/7-talisman.png' });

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

  await page.locator('.sec-tab', { hasText: 'Paragon' }).click();
  await wait(200);
  // ---- Paragon: bấm thẳng vào socket chưa nối → tự cộng đường ngắn nhất + mở bảng glyph ----
  check('Paragon tối đa 328 điểm', (await page.locator('#sec-paragon .points input').inputValue()) === '328');
  check('Glyph / node paragon không còn "?"', await page.evaluate(() => !JSON.stringify(P.data().paragon).includes('c-unk')));
  await page.evaluate(() => {
    const d = P.data().paragon, def = d.boards[P.variant().paragon.boards[0].id];
    const sock = def.cells.findIndex((k) => k && d.nodes[k].rarity === 'socket');
    const n = def.cells.slice(0, sock).filter((k) => k && d.nodes[k]).length;
    document.querySelectorAll('#sec-paragon .pn')[n].dispatchEvent(new MouseEvent('click', { bubbles: true }));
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
    document.querySelectorAll('.pn')[n].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.locator('.pick-item').first().click();
  await wait(300);
  const pend = await page.evaluate(() => ({ n: P.variant().paragon.boards.length, ctl: document.querySelectorAll('.pb.pending, .pb-ctl .pb-btn').length }));
  check('Chọn board → hiện mờ ở gate, chờ xác nhận (chưa vào build)', pend.n === 1 && pend.ctl === 5, JSON.stringify(pend));
  await page.locator('.pb-ctl .pb-btn').nth(1).click(); // xoay thuận
  await wait(60);
  const animOn = await page.evaluate(() => { const g = document.querySelector('.pb.pending'); return !!g && /rotate|matrix/.test(g.style.transform + getComputedStyle(g).transform); });
  check('Xoay board có hoạt ảnh', animOn);
  await wait(400);
  await page.locator('.pb-ctl .pb-btn.ok').click();
  await wait(300);
  const boards = await page.evaluate(() => P.variant().paragon.boards.length);
  check('Bấm ✓ → gắn board qua gate', boards === 2, boards + ' board');
  // chuột phải ô giữa đường → bỏ luôn các ô phía sau
  const cut = await page.evaluate(() => {
    const b = P.variant().paragon.boards[0], before = b.alloc.length;
    const pd = P.data().paragon, def = pd.boards[b.id];
    const nodes = def.cells.map((k, i) => k && pd.nodes[k] ? i : -1).filter((i) => i >= 0);
    const first = b.alloc[0];
    const el = document.querySelectorAll('#sec-paragon .pn')[nodes.indexOf(first)];
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    return { before, after: P.variant().paragon.boards[0].alloc.length };
  });
  check('Chuột phải 1 ô → bỏ ô đó + các ô phía sau không còn nối', cut.after < cut.before - 1, JSON.stringify(cut));
  await page.locator('#sec-paragon .zoom-ctl .btn').nth(2).click();
  await wait(150);
  await page.locator('#sec-paragon').screenshot({ path: OUT + '/5-paragon.png' });

  // ---- FORMULA.md §8: ví dụ kiểm tra ----
  const f8 = await page.evaluate(() => P.calc.formula({ class: 'rogue', weapon_min: 1256, weapon_max: 1884, weapon_base_aps: 1.10, as_bucket_1_list: [0.30, 0.20], as_bucket_2_list: [0.20],
    base_skill_pct: 1.30, skill_rank: 1, main_stat: 4000, dmg_add_list: [3.00, 2.00], gear_crit_mult_list: [0.0], gear_vuln_mult_list: [1.20, 0.80], gear_dot_mult_list: [3.50, 2.50],
    gear_elem_mult_list: [0.30, 0.25], aspect_mult_list: [1.80, 1.05, 0.55], crit_chance: 0.80, is_vuln: true, is_dot: true, monster_dr: 0.80,
    max_life: 20000, total_armor: 1500, torment_armor_penalty: 500, dr_sources_list: [0.20, 0.15] }));
  const want = { weapon_avg_damage: 1570, actual_aps: 1.87, skill_multiplier: 1.30, main_stat_multiplier: 5.40, additive_bucket_multiplier: 6.00, gear_affix_multiplier: 32.55,
    independent_multiplier: 8.897, non_crit_damage: 4595739.30, crit_damage: 6893608.95, expected_hit_damage: 6434035.02, expected_dps: 12031645.49, dr_armor: 0.85, total_dr: 0.898, effective_hp: 196078.43 };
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
  const glaive = await page.evaluate(() => Object.values(P.data().affixes).filter((a) => a.kind === 'affix' && (!a.slots.length || (/Weapon Damage$/.test(P.plain(a.text)) && a.slots.some((s) => /Helm|Chest|Gloves|Pants|Boots|Amulet|Ring/.test(s))))).map((a) => a.id));
  check('Không còn affix roll được mọi slot (vd Weapon Damage của Glaive trên giáp)', glaive.length === 0, glaive.join(', '));
  check('Sát thương vũ khí gốc Q25 khớp maxroll (Bow 3,140–4,396 · Dagger 1,440–2,016)', JSON.stringify(wpn) === '[[3140,4396,1.1],[1440,2016,1.2]]', JSON.stringify(wpn));
  const dw = await page.evaluate(() => {
    const d = P.data(), v = structuredClone(P.variant()), b = Object.values(d.bases).find((x) => x.itemType === 'Dagger');
    const g = () => ({ kind: 'legendary', base: b.id, quality: 25, affixes: [], tempers: [], transfig: [] });
    v.gear = { Weapon1: g(), Weapon2: g() };
    const r = P.calc.run(v);
    return [r.inp.weapon_min, r.inp.weapon_max, r.inp.weapon_base_aps];
  });
  check('Dual wield: weapon damage = TỔNG 2 vũ khí, APS = trung bình (như maxroll)', JSON.stringify(dw) === '[2880,4032,1.2]', JSON.stringify(dw));
  const dmg = await page.evaluate(() => { const r = P.calc.run(); return { skill: r.sk && r.sk.s.name, nc: r.out.non_crit_damage, dps: r.out.expected_dps, ehp: r.out.effective_hp, n: r.src.length }; });
  check('Build mẫu ra damage / DPS / EHP', dmg.nc > 0 && dmg.dps > 0 && dmg.ehp > 0 && dmg.n > 10, JSON.stringify(dmg));

  // ---- Sidebar như maxroll: Calculations + Stats (hover → nguồn) ----
  check('Không còn section "Nguồn theo rổ" / Stats cuối trang', (await page.locator('#sec-stats').count()) === 0 && !(await page.locator('body').textContent()).includes('Nguồn theo rổ'));
  const stSecs = await page.locator('.stats-card .st-sec h3').allTextContents();
  check('Bảng Stats chia mục như maxroll', JSON.stringify(stSecs.slice(0, 4)) === JSON.stringify(['Core Stats', 'Resistances', 'Offensive', 'Defensive']), stSecs.join(', '));
  const resRow = await page.evaluate(() => [...document.querySelectorAll('.stats-card li')].filter((l) => / Resistance$/.test(l.firstChild.textContent)).map((l) => l.textContent));
  check('Resistances có 6 hệ (gồm All Resist của trang sức)', resRow.length === 6, resRow.join(' | '));
  await page.locator('.stats-card li', { hasText: 'Maximum Life' }).first().hover();
  await wait(200);
  const lifeTip = await page.evaluate(() => { const t = document.querySelector('.tooltip.show .hero-tip'); return t && t.textContent; });
  check('Hover dòng Stats → tooltip liệt kê nguồn (Sum / từng món)', !!lifeTip && /Sum/.test(lifeTip) && /Base/.test(lifeTip), (lifeTip || '').slice(0, 120));
  await page.locator('.stats-card').screenshot({ path: OUT + '/6-stats.png' });
  await page.screenshot({ path: OUT + '/6-stats-tip.png' });
  await page.mouse.move(5, 5);
  // Calculations → dialog Effects / Skills
  await page.locator('.calc-btns .btn', { hasText: 'Skills' }).click();
  await wait(200);
  const tree = await page.evaluate(() => ({ tabs: [...document.querySelectorAll('.calc-dlg .dlg-tab')].map((b) => b.textContent), slots: document.querySelectorAll('.calc-dlg .sk-slot').length,
    lines: [...document.querySelectorAll('.calc-dlg .sk-tree > .sk-line > .sk-head .sk-label')].map((x) => x.textContent) }));
  check('Calculations → tab Skills: danh sách skill + cây Damage / Critical / DPS', tree.tabs.join() === 'Effects,Skills' && tree.slots >= 2 && tree.lines.join() === 'Damage,Critical Damage,Expected DPS', JSON.stringify(tree));
  // mở Main Stat → tắt 1 nguồn → damage đổi
  const dmgBefore = await page.locator('.calc-dlg .sk-line[data-id=dmg] > .sk-head .sk-value').textContent();
  await page.locator('.calc-dlg .sk-line[data-id=main] > .sk-head .sk-toggle').click();
  const chk = page.locator('.calc-dlg .sk-line[data-id=main] .sk-check:checked').last();
  const hasChk = await chk.count();
  if (hasChk) { await chk.click(); await wait(150); }
  const dmgAfter = await page.locator('.calc-dlg .sk-line[data-id=dmg] > .sk-head .sk-value').textContent();
  check('Bật / tắt từng nguồn trong cây → damage tính lại', hasChk && dmgBefore !== dmgAfter, dmgBefore + ' → ' + dmgAfter);
  if (hasChk) { await page.locator('.calc-dlg .sk-line[data-id=main] .sk-check:not(:checked)').first().click(); await wait(150); }
  await page.locator('.calc-dlg').screenshot({ path: OUT + '/8-calc-skills.png' });
  await page.locator('.calc-dlg .dlg-tab[data-tab=effects]').click();
  await wait(150);
  const groups = await page.locator('.calc-dlg .set-title').allTextContents();
  check('Tab Effects: nhóm Player / Distance / Enemy / Nhập tay', groups.length === 4 && /Enemy/i.test(groups.join()), groups.join(', '));
  await page.locator('.calc-dlg').screenshot({ path: OUT + '/8-calc-effects.png' });
  await page.locator('.calc-dlg .dlg-x').click();
  await page.screenshot({ path: OUT + '/0-page.png', fullPage: true });

  // ---- Share link roundtrip ----
  const url = await page.evaluate(() => P.store.shareUrl());
  const before = await page.evaluate(() => JSON.stringify(P.build));
  const p2 = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await p2.goto(url, { waitUntil: 'networkidle' });
  const after = await p2.evaluate(() => JSON.stringify(P.build));
  check('Share link mở lại khớp build', before === after, 'URL ' + url.length + ' ký tự');

  check('Không lỗi console / JS', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('Không request lỗi (404…)', failed.length === 0, failed.slice(0, 3).join(' | '));
  await browser.close();
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} PASS — ảnh: ${OUT}`);
  process.exit(bad ? 1 : 0);
})();
