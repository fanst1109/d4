/* ui-update.js — check cho: điểm upgrade tự cộng / tự trả, popup chọn skill theo nhóm, tab Compare Build, bố cục điện thoại. */
'use strict';
const fs = require('fs');
const FILE = __dirname + '/rogue-flurry.json';

module.exports = async ({ browser, URL, OUT, check, srv }) => {
  const sample = JSON.parse(fs.readFileSync(FILE, 'utf8')).build;
  const errs = [];
  const open = async (opt) => {
    const c = await browser.newContext(opt), g = await c.newPage();
    g.on('pageerror', (e) => errs.push(e.message));
    await g.goto(URL, { waitUntil: 'load' });
    return g;
  };

  const desk = async () => {
    const g = await open({ viewport: { width: 1500, height: 1000 } });
    // ---- Nguồn lấy Unique / Mythic (maxroll Boss Loot Table) ----
    const src = await g.evaluate(async () => {
      await Promise.all(D4CLASSES.map((c) => D4READY(c)));
      const all = {}; D4CLASSES.forEach((c) => Object.values(D4DATA[c].uniques).forEach((u) => { all[u.name] = u; }));
      const of = (n) => (P.itemSource(all[n]) || []).join(' | ');
      const real = Object.values(all).filter((u) => !/Crucible|PH|ph_/.test(u.name));
      const d = document.createElement('div'); d.innerHTML = P.itemTooltip('Helm', { kind: 'unique', unique: all['Harlequin Crest'].id, affixes: [], tempers: [], transfig: [], gems: [], quality: 25 });
      return { boss: of('Condemnation'), rnd: of('Fists of Fate'), any: of('Harlequin Crest'), s15: of('In-Geom'), miss: real.filter((u) => !P.itemSource(u)).map((u) => u.name),
        unknown: P.rules.SOURCES.flatMap((s) => s.items.split(' | ')).filter((n) => !all[n]), tip: (d.querySelector('.gtip-src') || {}).textContent, none: /Drops from/.test(P.itemTooltip('Gloves', { kind: 'unique', unique: all['Fists of Fate'].id, affixes: [], tempers: [], transfig: [], gems: [], quality: 25 })) };
    });
    check('Unique / Mythic ghi "Drops from" như tooltip maxroll; chưa rõ nguồn thì không ghi',
      src.boss === 'Duriel, King of Maggots' && !src.rnd && !src.s15 && src.any === 'The Butcher | All Lair Bosses (Iconic Mythic)' && !src.unknown.length && src.miss.length < 50 && /^Drops from:The Butcher/.test(src.tip) && !src.none, JSON.stringify(src));
    // ---- Skill tree ----
    await g.evaluate(() => { const b = P.newBuild('rogue'); P.setTab('skills'); P.setBuild(b); });
    await g.waitForTimeout(300);
    const ids = await g.evaluate(() => {
      const t = P.data().skillTree.nodes, at = (power, mod) => t.findIndex((n) => n.power === power && (mod ? n.mod === mod : n.kind === 'skill'));
      return { skill: at('Rogue_Flurry'), up: at('Rogue_Flurry', 'UpgradeA'), other: at('Rogue_Flurry', 'UpgradeB') };
    });
    const press = (i, button, modifiers) => g.evaluate(([k, t, shiftKey]) => { document.querySelector(`.d4t-node[data-i="${k}"]`).dispatchEvent(new MouseEvent(t, { shiftKey, bubbles: true, cancelable: true })); }, [i, button === 'right' ? 'contextmenu' : 'click', !!modifiers]);
    const tree = () => g.evaluate(() => ({ ...P.variant().skills.tree }));
    await press(ids.up);
    const t1 = await tree();
    check('Skill tree: bấm upgrade khi chưa học skill → tự cộng 1 điểm skill chính', t1[ids.up] === 1 && t1[ids.skill] === 1, JSON.stringify(t1));
    await press(ids.other);
    const t2 = await tree();
    await press(ids.up);
    const t2b = await tree();
    check('Skill tree: bấm upgrade khác cùng nhóm → chuyển sang luôn, bỏ nhánh cũ; bấm lại thì chuyển về', t2[ids.other] === 1 && !t2[ids.up] && t2[ids.skill] === 1 && t2b[ids.up] === 1 && !t2b[ids.other], JSON.stringify([t2, t2b]));
    await press(ids.skill, 'left', true);
    await g.evaluate(() => { P.variant().skills.bar[0] = 'Rogue_Flurry'; P.changed('skills'); });
    await press(ids.skill, 'right'); await press(ids.skill, 'right', true); // 6 → 5 → Shift (−5) dừng ở 1 vì còn upgrade
    const t3 = await tree();
    await press(ids.skill, 'right');
    const t4 = await tree(), bar = await g.evaluate(() => P.variant().skills.bar[0]);
    check('Skill tree: bỏ điểm cuối của skill → về 0, trả luôn điểm upgrade, gỡ khỏi thanh skill', t3[ids.skill] === 1 && t3[ids.up] === 1 && !Object.keys(t4).length && !bar, JSON.stringify([t3, t4, bar]));
    const full = await g.evaluate((i) => { // còn đúng 1 điểm → không đủ cho skill + upgrade
      const v = P.variant(), t = P.data().skillTree.nodes;
      let left = P.skilltree.maxPoints() - 1;
      t.forEach((n, k) => { if (n.kind === 'skill' && n.power !== 'Rogue_Flurry' && left > 0) { const r = Math.min(n.maxRank, left); v.skills.tree[k] = r; left -= r; } });
      P.changed('skills');
      document.querySelector(`.d4t-node[data-i="${i}"]`).click();
      return [P.skilltree.maxPoints() - P.skilltree.spent(), v.skills.tree[i] || 0];
    }, ids.up);
    check('Skill tree: không đủ điểm thì không cộng dở dang', full[0] === 1 && full[1] === 0, JSON.stringify(full));

    // ---- Dòng skill của đồ Unique: Quality 25 → Round(gốc × 1.25), Masterwork được ----
    const rank = await g.evaluate(async () => {
      const bad = [];
      let n = 0;
      for (const { id } of P.CLASSES) {
        await window.D4READY(id);
        P.setBuild(P.newBuild(id));
        const d = P.data();
        Object.values(d.uniques).forEach((u) => (u.lines || []).forEach((l, i) => {
          const m = P.plain(l.text).match(/^\+(\d+) to /);
          if (!m || l.id === 'SkillRankBonus_Sorc_Primary_02') return; // affix đời cũ (Bucrani's Grip): công thức game không nhân bonus
          const val = (q, up) => parseInt(P.plain(P.calc.itemLines(u.slots[0], Object.assign(P.newGear('unique'), { unique: u.id, quality: q, custom: true, affixes: u.lines.map((x, j) => ({ id: x.id, upgrade: up && i === j })) }), d).affixes[i].text).slice(1), 10);
          const got = [val(0), val(25), val(25, true)], two = /^(Bow|Crossbow|Staff|Polearm|Glaive|Quarterstaff)|2H$/.test(u.itemType) ? 2 : 1, want = [1, 1.25, 1.75].map((k) => Math.round(m[1] * k) * two); // vũ khí 2 tay ×2
          n++;
          if (got.join() !== want.join()) bad.push([u.name, got, want]);
        }));
      }
      P.setTab('gear'); P.setBuild(P.newBuild('rogue'));
      const u = Object.values(P.data().uniques).find((x) => x.name === "Etna's Lost Dagger");
      P.variant().gear.Weapon1 = Object.assign(P.newGear('unique'), { unique: u.id });
      P.changed('gear');
      return { n, bad: bad.slice(0, 5) };
    });
    await g.locator('[data-slot=Weapon1]').click();
    const line = g.locator('.ed-line', { hasText: 'to Imbuement Skills' });
    const was = await line.locator('.txt').textContent();
    await line.locator('button.upgrade').click();
    const now = await line.locator('.txt').textContent();
    await g.screenshot({ path: OUT + '/13-skill-rank.png' });
    await g.keyboard.press('Escape');
    check('Unique mọi class: dòng "+N to <skill>" lên theo Quality 25 (+2 → +3) và Masterwork được (+2 → +4)', rank.n > 150 && !rank.bad.length && /^\+3 /.test(was) && /^\+4 /.test(now), JSON.stringify([rank, was, now]));

    // ---- Nguồn Attack Speed bị bỏ tick tay: Stats báo và bật lại được ----
    const offAs = await g.evaluate(async () => {
      P.setBuild(P.newBuild('rogue'));
      const v = P.variant(), base = Object.values(P.data().bases).find((x) => (x.slots || []).includes('Boots')).id, as = () => +P.calc.run(v).out.total_attack_speed_bonus.toFixed(3), row = () => document.querySelector('.st-off');
      v.gear.Boots = Object.assign(P.newGear('legendary'), { base, transfig: [{ id: 'X2_Transfiguration_AttackSpeed' }] });
      const key = P.calc.run(v).src.find((s) => s.bucket === 'as_bucket_1_list' && s.on).key, full = as();
      v.calc.off = { [key]: true }; P.changed('all'); await new Promise((r) => setTimeout(r, 100));
      const txt = row() && row().textContent, now = as(); if (row()) row().querySelector('button').click(); await new Promise((r) => setTimeout(r, 100));
      return [full, now, txt, as(), !row()];
    });
    check('Stats: nguồn Attack Speed bị tắt tay được ghi rõ, bấm "bật lại" thì tính lại', offAs[0] === 0.125 && offAs[1] === 0 && /Đã tắt: .*Boots.*12\.5%.*bật lại/.test(offAs[2]) && offAs[3] === 0.125 && offAs[4], JSON.stringify(offAs));

    // ---- Kéo đổi vị trí dòng modifier: chỉ đổi thứ tự, sát thương và nguồn bật / tắt tay giữ nguyên ----
    await g.evaluate(() => {
      P.setBuild(P.newBuild('rogue'));
      const v = P.variant(), t = P.data().skillTree.nodes;
      v.skills.tree = { [t.findIndex((n) => n.power === 'Rogue_Barrage' && n.kind === 'skill')]: 5 }; v.skills.bar = ['Rogue_Barrage', null, null, null, null, null];
      v.gear.Ring1 = Object.assign(P.newGear('legendary'), { base: Object.values(P.data().bases).find((x) => (x.slots || []).includes('Ring1')).id,
        affixes: ['S04_Damage_All', 'S04_CoreStat_Dexterity', 'S04_Damage_to_Vulnerable', 'S04_ResourceGain'].map((id, i) => ({ id, ...(i === 2 ? { greater: true } : {}) })) });
      v.gear.Ranged = Object.assign(P.newGear('legendary'), { base: '2HBow_Legendary_Generic_001' });
      v.calc = { skill: 'Rogue_Barrage', on: {}, off: { 'Ring1:Gear:0:0': true } }; P.changed('all');
    });
    const ordNow = () => g.evaluate(() => { const v = P.variant(), b = P.calc.skillBreakdown(v); return { ids: v.gear.Ring1.affixes.map((x) => x.id.replace(/^S04_/, '') + (x.greater ? '*' : '')).join(), off: Object.keys(v.calc.off).join(), dmg: Math.round(b.total) }; });
    await g.locator('[data-slot=Ring1]').click();
    const ord = [await ordNow()], hands = g.locator('.ed-sec[data-sec=affixes] .drag-handle'), nHand = await hands.count();
    const A = await hands.nth(0).boundingBox(), C = await hands.nth(2).boundingBox();
    await g.mouse.move(A.x + 8, A.y + 10); await g.mouse.down(); await g.mouse.move(A.x + 8, A.y + 40); await g.mouse.move(C.x + 8, C.y + 10);
    await g.screenshot({ path: OUT + '/14-drag-modifier.png' });
    await g.mouse.up(); ord.push(await ordNow());
    await g.keyboard.press('ArrowUp'); ord.push(await ordNow()); // tiêu điểm theo dòng vừa kéo
    await g.keyboard.press('ArrowUp'); ord.push(await ordNow());
    await g.keyboard.press('Escape');
    check('Modifier của trang bị kéo / phím mũi tên đổi vị trí; sát thương và nguồn tắt tay không đổi', nHand === 4 && ord[0].dmg > 0 && ord.every((x) => x.dmg === ord[0].dmg) &&
      ord[1].ids === 'CoreStat_Dexterity,Damage_to_Vulnerable*,Damage_All,ResourceGain' && ord[1].off === 'Ring1:Gear:2:0' && ord[2].off === 'Ring1:Gear:1:0' && JSON.stringify(ord[3]) === JSON.stringify(ord[0]), JSON.stringify([nHand, ord]));

    // ---- Poison Imbuement chỉ lấy Base damage của skill ra đòn (FORMULA-rogue R2) ----
    const poison = await g.evaluate(() => {
      const t = P.data().skillTree.nodes, at = (p, m) => t.findIndex((n) => n.power === p && (m ? n.mod === m : n.kind === 'skill')), TB = 'Rogue_TwistingBlades';
      P.setBuild(P.newBuild('rogue'));
      const v = P.variant();
      v.skills.bar = [TB, 'Rogue_PoisonImbue', null, null, null, null];
      v.gear.Weapon1 = Object.assign(P.newGear('unique'), { unique: Object.values(P.data().uniques).find((x) => x.name === "Etna's Lost Dagger").id });
      const run = (mods, mech) => {
        v.skills.tree = { [at(TB)]: 5, [at('Rogue_PoisonImbue')]: 5 };
        mods.forEach((m) => { v.skills.tree[at(TB, m)] = 1; });
        v.mechanic = { sel: mech ? [mech] : [] };
        P.changed('all');
        const b = P.calc.skillBreakdown(v, TB);
        return [b.hitFinal, b.dotFinal];
      };
      const base = run([]), all = [run(['UpgradeA']), run(['Side3']), run([], 'Rogue_Talent_Mechanic_T1_N3')];
      return { base, all: all.map((x) => [x[0] / base[0], x[1] / base[1]]) };
    });
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    check('Poison Imbuement: Sleight of Hand 75%[x] và Crowd Controlled or Weakened 20%[x], Combo Points 90%[x] của Twisting Blades chỉ tăng đòn đánh, không tăng độc',
      poison.base[1] > 0 && near(poison.all[0][0], 1.75) && near(poison.all[1][0], 1.2) && near(poison.all[2][0], 1.9) && poison.all.every((x) => near(x[1], 1)), JSON.stringify(poison));
    const css = ['skilltree.css', 'app.css', 'mercenary.css'].map((f) => fs.readFileSync(__dirname + '/../css/' + f, 'utf8')).join('');
    check('Ảnh mask nhúng trong CSS (mở index.html bằng file:// vẫn có icon upgrade)', /mask:\s*url\(data:/.test(css) && !/mask(-image)?:\s*url\((?!data:)/.test(css));

    // ---- Popup chọn skill: mọi class ----
    const groups = {};
    for (const cls of await g.evaluate(() => P.CLASSES.map((c) => c.id))) {
      await g.evaluate(async (c) => { await window.D4READY(c); P.setTab('gear'); P.setBuild(P.newBuild(c)); }, cls);
      await g.locator('.skillbar .sk').first().click();
      groups[cls] = await g.evaluate(() => {
        const d = P.data(), G = P.$$('.pick-group').map((x) => x.textContent);
        const right = P.$$('.pick-grid').every((x, i) => P.$$('.pick-name', x).every((n) => Object.values(d.skills).some((s) => s.name === n.firstChild.textContent && s.category === G[i])));
        return [G, right, P.$$('.pick-item').length];
      });
      if (cls === 'rogue') {
        await g.locator('.pick-tab', { hasText: 'Core' }).click();
        groups.only = await g.evaluate(() => P.$$('.pick-group').map((x) => x.textContent));
        await g.locator('.pick-tab').first().click();
        await g.screenshot({ path: OUT + '/12-skill-picker.png' });
      }
      await g.keyboard.press('Escape');
    }
    const list = Object.entries(groups).filter(([k]) => k !== 'only');
    check('Popup chọn skill: chia nhóm Ultimate, Core, Basic… theo từng class, lọc 1 nhóm được', list.length === 8 && list.every(([, x]) => x[0].slice(0, 3).join() === 'Ultimate,Core,Basic' && x[0].length > 4 && x[1] && x[2] > 15) && groups.only.join() === 'Core',
      JSON.stringify(list.map(([k, x]) => [k, x[0].length, x[1], x[2]])));

    // ---- Tooltip: mô tả nhiều dòng không dồn 1 dòng; bonus của bộ Charm hiện đủ mốc ----
    const tips = await g.evaluate(async (rogue) => {
      const scan = () => P.$$('#sec-calc .sk-head, #sec-dmg .dm-row').map((x) => { P.hideTip(); x.dispatchEvent(new MouseEvent('mouseenter')); const t = P.$('.tooltip.show .dm-tip'); return t && [x.textContent, t]; }).filter(Boolean)
        .map(([name, t]) => ({ name, text: t.textContent, tiers: P.$$('.set-b .set-n', t).map((n) => n.textContent).join(), on: P.$$('.set-b.set-on', t).length, lines: P.$$('.tip-l', t).length }));
      await window.D4READY('spiritborn');
      const b = P.newBuild('spiritborn'), v = b.variants[0], D = window.D4DATA.spiritborn, set = Object.values(D.charmSets).find((s) => s.name === "Wumba's Embrace");
      v.talisman.seal = { id: Object.keys(D.seals)[0], affixes: [] };
      v.talisman.charms = set.members.map((id) => ({ id, affixes: [] }));
      v.skills.bar = ['Spiritborn_Gorilla_Basic'];
      P.setTab('gear'); P.setBuild(b);
      const sets = scan().filter((x) => /^Wumba's Embrace/.test(x.name) || /Từ Wumba/.test(x.text));
      // card Stats: Thorns ở Offensive, Block Chance ở Defensive, tooltip nói rõ tác dụng
      const stat = (re) => { const li = P.$$('.stats-card li').find((x) => re.test(x.textContent)); if (!li) return null; P.hideTip(); li.dispatchEvent(new MouseEvent('mouseenter')); return { text: li.textContent, tip: P.$('.tooltip.show').textContent }; };
      const order = P.$('.stats-card').textContent, at = (x) => order.indexOf(x);
      v.skills.bar = ['Spiritborn_Gorilla_Basic', 'Spiritborn_Gorilla_Defensive1']; P.setBuild(b);
      const st = { thorns: stat(/^Thorns/), block: stat(/^Block Chance/), place: at('Offensive') < at('Thorns') && at('Thorns') < at('Defensive') && at('Defensive') < at('Block Chance'), how: P.$('#sec-dmg .dm-extra').textContent };
      // mục Damage Reduction Modifiers: tổng khớp card Stats, Stack Resolve nằm ở đây, tick đổi số
      const R = P.$('#sec-dr'), cell = (re, i) => { const r = P.$$('tr', R).find((x) => re.test(x.cells[0].textContent)); return r && r.cells[i].textContent; }, tick = (re) => P.$('.dm-chk', P.$$('tr', R).find((x) => re.test(x.cells[0].textContent))).click();
      const side = (n) => { const li = P.$$('.stats-card li').find((x) => x.firstChild.textContent === n); return li && li.lastChild.textContent; };
      const snap = () => { const o = P.calc.run(P.variant()).out; return { tot: cell(/^Tổng/, 3), stat: side('All Damage Reduction'), ehp: cell(/^Effective/, 3) === side('Effective Health'), armor: cell(/Armor\(Armor/, 1) === side('Armor'), res: ['Physical', 'Fire', 'Shadow'].every((e) => cell(new RegExp('^' + e), 1) === side(e + ' Resistance')), fire: Math.abs(parseFloat(cell(/^Fire/, 3)) / 100 - (1 - (1 - o.total_dr) * (1 - parseFloat(cell(/^Fire/, 2)) / 100))) < 2e-3 }; };
      const dr = { toc: P.$$('.toc a').some((a) => /Damage Reduction Modifiers/.test(a.textContent)), a: snap(), stk: cell(/Stack Resolve/, 1), none: !/Resolve \(/.test(P.$('#sec-dmg').textContent + P.$('#sec-calc').textContent) };
      tick(/^Wumba's Embrace/); dr.b = snap(); tick(/^Wumba's Embrace/); dr.c = snap(); tick(/^Resolve \(8/); dr.d = snap(); tick(/^Resolve \(8/); dr.e = snap();
      P.setBuild(rogue); const all = scan(); P.hideTip();
      return { st, dr, sets, dots: all.concat(sets).filter((x) => x.text.includes('•')).length, multi: all.filter((x) => x.lines > 1).length, n: all.length };
    }, sample);
    check('Tooltip Calculations / Damage Modifiers: bonus của bộ Charm hiện đủ các mốc, mô tả nhiều dòng giữ xuống dòng như game', tips.sets.length > 0 && tips.sets.every((x) => x.tiers === '(2) Set:,(3) Set:,(5) Set:' && x.on > 0) && !tips.dots && tips.multi > 2, JSON.stringify(tips).slice(0, 700));

    check('Stats: Thorns nằm ở Offensive, Block Chance ở Defensive, tooltip giải thích tác dụng; đòn Thorns của Wumba ghi rõ 525% = 150% × 3.5', tips.st.place && /Phản sát thương/.test(tips.st.thorns.tip) && /^Block Chance\d/.test(tips.st.block.text) && /Luôn có sẵn 30\.0%/.test(tips.st.block.tip) && /150%.*× 3\.5.*= 525\.0% Thorns/.test(tips.st.how), JSON.stringify(tips.st).slice(0, 900));

    { const q = tips.dr, n = (x) => parseFloat(x.tot), ok = (x) => x.tot === x.stat && x.ehp && x.armor && x.res && x.fire;
      check('Damage Reduction Modifiers: tổng / Armor / kháng khớp card Stats, tổng từng hệ nhân thêm kháng; Stack Resolve chỉ ở mục này; tắt nguồn thì tổng giảm, bật lại như cũ', q.toc && q.none && +q.stk >= 8 && [q.a, q.b, q.c, q.d, q.e].every(ok) && n(q.b) < n(q.a) && n(q.d) < n(q.a) && q.c.tot === q.a.tot && q.e.tot === q.a.tot, JSON.stringify(q)); }

    // ---- Compare ----
    const B = JSON.parse(JSON.stringify(sample));
    B.name = 'Build B <b>';
    delete B.variants[0].gear.Ring1;
    fs.writeFileSync(OUT + '/../compare-b.json', JSON.stringify({ build: B }));
    const before = await g.evaluate(() => JSON.stringify(P.build));
    await g.locator('.sec-tab', { hasText: 'Compare' }).click();
    const order = await g.evaluate(() => P.$$('.sec-tab').map((x) => x.dataset.tab).join());
    const [fc] = await Promise.all([g.waitForEvent('filechooser'), g.locator('.cp-A .btn').first().click()]);
    await fc.setFiles([FILE, OUT + '/../compare-b.json']);
    await g.waitForSelector('.cp-sum .cp-bar');
    const cp = await g.evaluate(([a, b]) => {
      const real = (x) => { const keep = P.build; P.build = P.normalizeBuild(x); const r = P.dmgNow(); P.build = keep; return r; };
      const ra = real(a), rb = real(b), rows = P.$$('.cp-row').map((r) => [...r.children].map((x) => x.textContent));
      const f = rows.find((r) => r[0] === ra.skill);
      return { want: [P.fmtDmg(ra.total), P.fmtDmg(rb.total), P.fmtPct(P.dmgPct(rb.total, ra.total))], got: f && f.slice(1), name: document.querySelector('.cp-B .cp-who b').textContent,
        gear: P.$$('.cp-sec').find((s) => /Trang bị/.test(s.textContent)).querySelectorAll('.cp-row').length, hidden: getComputedStyle(document.querySelector('#sec-calc')).display };
    }, [sample, B]);
    check('Compare Build: tab cạnh Mercenary, tải 2 file JSON, sát thương khớp khi mở từng build', /merc,compare$/.test(order) && JSON.stringify(cp.want) === JSON.stringify(cp.got) && cp.name === 'Build B <b>', JSON.stringify([order, cp]));
    check('Compare Build: chỉ hiện món khác nhau, không đụng build đang mở', cp.gear === 1 && cp.hidden === 'none' && before === await g.evaluate(() => JSON.stringify(P.build)), String(cp.gear));
    await g.screenshot({ path: OUT + '/12-compare.png', fullPage: true });
    // tải lại khi data của class 2 build so sánh về chậm (build đang mở là class khác): phải chờ, không báo lỗi
    await g.route('**/rogue.js*', async (r) => { await new Promise((k) => setTimeout(k, 1200)); await r.continue(); });
    await g.reload({ waitUntil: 'commit' });
    await g.waitForSelector('.cp-sum .cp-bar, .boot-err');
    await g.unroute('**/rogue.js*');
    const kept = await g.locator('.cp-sum .cp-bar').count();
    await g.locator('.cp-A .btn', { hasText: 'Dùng build đang mở' }).click();
    await g.waitForFunction(() => /build đang mở/.test(document.querySelector('.cp-A .cp-sub').textContent));
    check('Compare Build: tải lại trang còn 2 build, so được build khác class', kept === 2 && await g.locator('.cp-sec').count() > 4, String(kept));
    await g.context().close();
  };

  // ---- Compare: chọn build theo id trong Danh sách build ----
  const fromList = async () => {
    const mk = (id, name, cls, build) => srv.rows.set(id, { id, name, cls, season: 16, data: { ...build, name, cls }, updated: Date.now() });
    const g = await open({ viewport: { width: 1500, height: 1000 } });
    const other = await g.evaluate(async () => { await D4READY('druid'); return P.newBuild('druid'); });
    const ringless = JSON.parse(JSON.stringify(sample));
    delete ringless.variants[0].gear.Ring1;
    mk('cmplista', 'List A', 'rogue', sample); mk('cmplistb', 'List B', 'rogue', ringless); mk('cmplistd', 'List D', 'druid', other);
    const before = await g.evaluate(() => JSON.stringify(P.build));
    await g.locator('.sec-tab', { hasText: 'Compare' }).click();
    const opts = (k) => g.evaluate((k) => P.$$('.cp-' + k + ' .cp-pick option').map((x) => x.value).filter((x) => /^cmplist/.test(x)).sort().join(), k);
    const has = (k, id) => g.waitForFunction(([k, id]) => P.$('.cp-side.cp-' + k + ' .cp-sub').textContent.endsWith(id), [k, id]);
    await g.waitForFunction(() => P.$('.cp-A .cp-pick option[value="cmplista"]'));
    const all = await opts('A');
    await g.selectOption('.cp-A .cp-pick', 'cmplista'); await has('A', 'cmplista');
    const onlyRogue = await opts('B');
    await g.selectOption('.cp-B .cp-pick', 'cmplistb'); await has('B', 'cmplistb');
    await g.waitForSelector('.cp-sum .cp-bar');
    const rows = await g.evaluate(() => P.$$('.cp-sec').find((s) => /Trang bị/.test(s.textContent)).querySelectorAll('.cp-row').length);
    await g.screenshot({ path: OUT + '/12-compare-list.png' });
    // build B có bản lưu mới trên server → mở lại tab thì lấy bản mới
    srv.rows.set('cmplistb', { ...srv.rows.get('cmplistb'), name: 'List B2', data: { ...ringless, name: 'List B2' }, updated: Date.now() + 5000 });
    await g.locator('.sec-tab', { hasText: 'Equipment' }).click();
    await g.locator('.sec-tab', { hasText: 'Compare' }).click();
    const fresh = await g.waitForFunction(() => P.$('.cp-B .cp-who b').textContent === 'List B2', null, { timeout: 8000 }).then(() => true, () => false);
    await g.selectOption('.cp-A .cp-pick', 'cmplistd'); await has('A', 'cmplistd'); // đổi A sang class khác → bỏ B
    const drop = await g.evaluate(() => [P.$('.cp-B .cp-sub').textContent, P.$$('.cp-sum').length, P.$$('.cp-B .cp-pick option').some((x) => x.value === 'cmplistb')]);
    const clean = before === await g.evaluate(() => JSON.stringify(P.build));
    ['cmplista', 'cmplistb', 'cmplistd'].forEach((id) => srv.rows.delete(id));
    check('Compare Build: chọn build theo id trong danh sách, bên B chỉ hiện build cùng class, có bản lưu mới thì tự lấy lại, đổi A sang class khác thì bỏ B, không đụng build đang mở',
      all === 'cmplista,cmplistb,cmplistd' && onlyRogue === 'cmplista,cmplistb' && rows === 1 && fresh && JSON.stringify(drop) === '["Chưa chọn",0,false]' && clean, JSON.stringify([all, onlyRogue, rows, fresh, drop, clean]));
    await g.context().close();
  };

  // ---- Paragon: toàn màn hình + Total Stats tính cả đồ và gốc, báo node Rare thiếu chỉ số ----
  const paragon = async () => {
    const g = await open({ viewport: { width: 1500, height: 900 } });
    const x = await g.evaluate((b) => {
      P.setBuild(b); P.setTab('paragon');
      const num = (t) => +t.replace(/[^\d.]/g, ''), side = (n) => num(P.$$('.stats-card li').find((e) => e.firstChild.textContent === n).lastChild.textContent);
      const slim = P.$('.pg-core').offsetHeight <= 150 && P.$$('.pg-side, .pg-side .d4t-body, .pg-core-i, .d4t-line').every((e) => e.scrollWidth <= e.clientWidth) && !P.$('.pg-pts') && +P.$('.pg-max').value === 346; // gọn, không tràn ngang, ô điểm tối đa nằm ở thanh trên
      const core = P.$$('.pg-core-i').map((e) => [e.firstChild.textContent, num(e.lastChild.textContent)]), bad = core.filter(([n, v]) => Math.abs(v - side(n)) > 1);
      // mức cần cao nhất của node Rare đã cộng, tính lại bằng chính điều kiện của node
      const want = () => { const v = P.variant(), d = P.data(), c = P.calc.coreTotals(P.calc.run(v).raw, 'rogue'), m = {}; v.paragon.boards.forEach((q, bi) => (q.alloc || []).forEach((i) => { const p = P.calc.paragonNode(q, bi, i, d, c), o = p && p.bonus; if (o && !(m[o.attr] && m[o.attr].need >= o.need)) m[o.attr] = { need: o.need, met: o.met }; })); return ['Strength', 'Intelligence', 'Willpower', 'Dexterity'].filter((k) => m[k]).map((k) => m[k].need + (m[k].met ? 'ok' : 'no')).join(); };
      const got = () => P.$$('.pg-core .pg-need').map((e) => num(e.lastChild.textContent) + (e.matches('.no') ? 'no' : 'ok')).join();
      const a = [got(), want()], v = P.variant();
      // bấm → đúng node cần nhiều nhất, nằm giữa khung
      P.$('.pg-core .pg-need').click();
      const mid = (el) => { const r = el.getBoundingClientRect(), w = P.$('.d4t-ParagonScroll').getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - w.x - w.width / 2, r.y + r.height / 2 - w.y - w.height / 2) < 3; };
      const hit = P.$('.d4t-node.go-flash'); hit.dispatchEvent(new MouseEvent('mouseenter', { clientX: 300, clientY: 200 }));
      const node = [mid(hit), P.$('.tooltip.show .pg-req').textContent.replace(/,/g, '').includes('/ ' + a[0].match(/\d+/)[0] + ' Strength')]; P.hideTip();
      // danh sách board gọn: tên + glyph, bấm glyph → tới ô glyph
      const row = P.$$('.pb-row')[2], rowText = row.textContent, want3 = '3. ' + P.data().paragon.boards[v.paragon.boards[2].id].name + P.data().paragon.glyphs[v.paragon.boards[2].glyph].name;
      row.querySelector('.pb-glyph').click();
      const sock = P.$('.d4t-node.go-flash'), glyph = [sock.matches('.d4t-socket'), mid(sock), rowText === want3, P.$$('.pb-row')[2].matches('.sel'), !P.$('.modal-wrap'), !/For every|Level 150/.test(P.$('.pg-side').textContent)];
      v.gear = {}; v.talisman = { seal: null, charms: [] }; P.changed('all'); // cởi đồ: tụt chỉ số → thiếu
      const c = [got(), want()], text = (P.$('.pg-core .pg-need.no') || {}).textContent || '';
      P.setBuild(b);
      return { bad, slim, n: core.length, a, c, text, node, glyph };
    }, sample);
    const box = () => g.evaluate(() => { const r = P.$('#sec-paragon').getBoundingClientRect(), w = P.$('#sec-paragon .pg-wrap').getBoundingClientRect(); return [r.width, r.height, w.width, w.height].map(Math.round); });
    const small = await box(), y0 = await g.evaluate(() => { scrollTo(0, 260); return scrollY; });
    await g.locator('.zoom-ctl .btn').last().click();
    const big = await box();
    await g.waitForTimeout(200);
    await g.screenshot({ path: OUT + '/12-paragon-full.png' });
    await g.evaluate(() => { P.$('.pb-glyph').click(); P.$('.d4t-node.d4t-socket.go-flash').click(); }); // đổi glyph: bấm ô glyph trên board
    await g.locator('.modal-wrap').waitFor();
    await g.keyboard.press('Escape');
    const keep = await g.evaluate(() => [document.body.classList.contains('full-paragon'), !!P.$('.modal-wrap')]); // Esc đầu chỉ đóng dialog
    await g.keyboard.press('Escape');
    const back = await box(), y1 = await g.evaluate(() => new Promise((r) => setTimeout(() => r(scrollY), 300)));
    await g.locator('#sec-paragon .full-btn').click();
    const leave = await g.evaluate(() => { const a = P.fullTab() === 'paragon'; P.setTab('skills'); return [a, !!P.fullTab()]; });
    // Skills: ⤢ = toàn màn hình, ⌖ = thấy cả cây (không nhảy về Basic); khung Paragon cao bằng khung Skills, dòng board gọn
    await g.waitForTimeout(200);
    const st = () => g.evaluate(() => { const w = P.$('#sec-skills .st-wrap').getBoundingClientRect(), n = P.$$('#sec-skills .d4t-node-root').map((e) => e.getBoundingClientRect()); return { w: Math.round(w.width), h: Math.round(w.height), all: n.every((r) => r.top >= w.top && r.bottom <= w.bottom && r.left >= w.left && r.right <= w.right), full: P.fullTab() }; });
    const sk = [await st()];
    await g.locator('#sec-skills .zoom-ctl .btn').nth(2).click(); sk.push(await st());
    await g.locator('#sec-skills .zoom-ctl .btn').nth(3).click(); sk.push(await st());
    await g.screenshot({ path: OUT + '/12-skills-full.png' });
    await g.keyboard.press('Escape'); sk.push(await st());
    const rowH = await g.evaluate(() => { P.setTab('paragon'); return Math.max(...P.$$('.pb-row').map((e) => e.offsetHeight)); });
    check('Skills: nút vừa khung thấy cả cây, nút toàn màn hình phủ kín cửa sổ, Esc thoát; khung Paragon cao bằng khung Skills, dòng board gọn',
      !sk[0].all && sk[1].all && sk[2].full === 'skills' && sk[2].w === 1500 && sk[2].h > 800 && !sk[3].full && sk[3].all && sk[3].h === sk[0].h && small[3] === sk[0].h && rowH <= 26, JSON.stringify([sk, small, rowH]));
    check('Paragon: nút toàn màn hình phủ kín cửa sổ, Esc đóng dialog trước rồi mới thoát và về đúng chỗ đang cuộn, rời tab cũng thoát',
      y0 === 260 && y1 === 260 && big[0] === 1500 && big[1] === 900 && big[2] > small[2] * 1.4 && JSON.stringify([keep, leave]) === '[[true,false],[true,false]]' && JSON.stringify(back) === JSON.stringify(small), JSON.stringify([small, big, keep, back, leave, y0, y1]));
    check('Paragon Total Stats: 4 chỉ số chính bằng card Stats (gốc + đồ + Paragon), ghi mức Rare node cần cao nhất và thiếu bao nhiêu, bấm tới đúng node',
      x.n === 4 && !x.bad.length && x.a[0] === x.a[1] && x.c[0] === x.c[1] && /no/.test(x.c[0]) && x.node.every(Boolean) && /^Rare node cầnthiếu \d+[\d,]+$/.test(x.text) && x.slim, JSON.stringify(x));
    check('Paragon: danh sách board chỉ ghi tên + glyph, bấm glyph thì tới ô glyph trên board, bấm ô đó để đổi', x.glyph.every(Boolean) && keep[0], JSON.stringify(x.glyph));
    await g.context().close();
  };

  const phone = async (w) => {
    const g = await open({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true });
    const bar = await g.evaluate(() => { const c = P.$('.classbar').getBoundingClientRect(), [x, y] = ['.cb-list', '.cb-new'].map((q) => P.$(q).getBoundingClientRect()); return [x.left >= c.left && y.right <= c.right, Math.round(x.top) === Math.round(y.top)]; });
    check('Điện thoại ' + w + 'px: nút Danh sách build và Build mới nằm gọn 1 hàng trong thanh class', bar.every(Boolean), JSON.stringify(bar));
    await g.evaluate((b) => P.setBuild(b), sample);
    const wide = [];
    for (const t of ['gear', 'skills', 'paragon', 'merc', 'compare']) {
      await g.locator(`.sec-tab[data-tab="${t}"]`).tap();
      await g.waitForTimeout(250);
      const x = await g.evaluate(() => {
        const out = [document.documentElement.scrollWidth - innerWidth];
        // phần tử thò ra ngoài khối chứa nó mà không vuốt ngang được
        P.$$('#sec-calc *, #sec-dmg *, .stats-card *, .eq-slots *, .classbar *').forEach((e) => {
          const r = e.getBoundingClientRect();
          if (!r.width || r.right <= innerWidth + 1) return;
          for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return;
          out.push(e.className + ' ' + Math.round(r.right));
        });
        return out;
      });
      if (x[0] > 0 || x.length > 1) wide.push([t, ...x.slice(0, 4)]);
      if (w === 390) await g.screenshot({ path: `${OUT}/12-phone-${t}.png`, fullPage: true });
    }
    await g.locator('.sec-tab[data-tab="gear"]').tap();
    const look = await g.evaluate(() => {
      const r = (q) => document.querySelector(q).getBoundingClientRect(), cols = P.$$('.eq-col').map((x) => x.getBoundingClientRect());
      const st = document.querySelector('.st-list'), last = [...st.querySelectorAll('li')].pop().getBoundingClientRect();
      return { one: cols[1].top >= cols[0].bottom, calc: r('.calc-content').width > innerWidth * 0.8 && r('.calc-content').height > 200, dock: Math.abs(r('.dock').bottom - innerHeight) < 2, stats: last.bottom <= r('.stats-card').bottom + 1 };
    });
    check(`Điện thoại ${w}px: không tràn ngang ở mọi tab, đồ 1 cột, Calculations hết chiều rộng, Stats không bị cắt, nút lưu ở đáy`, !wide.length && Object.values(look).every(Boolean), JSON.stringify([wide, look]));
    if (w !== 390) { await g.context().close(); return; }

    await g.locator('.skillbar .sk').first().tap();
    const picker = await g.locator('.pick-tab').count();
    await g.locator('.pick-item').first().tap();
    await g.evaluate(() => { P.setBuild(P.newBuild('rogue')); P.setTab('skills'); document.querySelector('#sec-build').scrollIntoView(); });
    await g.waitForTimeout(400);
    const i = await g.evaluate(() => P.$$('.d4t-node-skill-v2').find((e) => { const r = e.getBoundingClientRect(); return r.top > 130 && r.bottom < 420 && r.left > 20 && r.right < 320; }).dataset.i);
    await g.locator(`.d4t-node[data-i="${i}"]`).tap();
    await g.locator('.sheet-foot .btn', { hasText: '+ 5' }).tap();
    await g.locator('.sheet-foot .btn', { hasText: '− 1' }).tap();
    const pts = await g.evaluate((k) => P.variant().skills.tree[k], i);
    await g.screenshot({ path: OUT + '/12-phone-sheet.png' });
    const scale = () => g.evaluate(() => +document.querySelector('.d4t-TreeGraph').style.transform.match(/scale\(([\d.]+)/)[1]);
    await g.locator('.sheet-x').tap();
    const s0 = await scale(), cdp = await g.context().newCDPSession(g);
    const two = (d) => [{ x: 190 - d, y: 260, id: 0 }, { x: 190 + d, y: 260, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(40) });
    for (const d of [50, 60, 80]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(d) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const s1 = await scale();
    check('Điện thoại: chạm ô skill mở popup, chạm node có nút cộng / bỏ điểm, 2 ngón zoom cây', picker > 4 && pts === 4 && Math.abs(s1 / s0 - 2) < 0.05, JSON.stringify([picker, pts, s0, s1]));
    await g.context().close();
  };

  const tablet = async () => {
    const g = await open({ viewport: { width: 820, height: 1100 } });
    await g.evaluate((b) => P.setBuild(b), sample);
    const x = await g.evaluate(() => { const t = P.$$('.sec-tab').pop().getBoundingClientRect(), d = document.querySelector('.dock').getBoundingClientRect(), s = document.querySelector('.stats-card').getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, t.right <= innerWidth, d.top >= s.bottom]; });
    check('Máy tính bảng 820px: không tràn ngang, đủ 5 tab, Profile không đè lên Stats', x[0] <= 0 && x[1] && x[2], JSON.stringify(x));
    await g.context().close();
  };

  await Promise.all([desk(), fromList(), paragon(), phone(390), phone(360), tablet()]);
  check('Skill tree / popup / Compare / điện thoại: không lỗi JS', !errs.length, errs.slice(0, 3).join(' | '));
};
