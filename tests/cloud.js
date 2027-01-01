/* cloud.js — check danh sách build chung (js/cloud.js) giữa 2 máy.
 * fake(browser): chặn mọi lần gọi API, trả lời bằng danh sách trong bộ nhớ cùng giao thức với server/d4-api.
 * Chạy với server thật: gọi không có `srv` (chỉ đụng các build test tự tạo, xoá khi xong). */
'use strict';
const API = 'https://duytrinh.info.vn/d4-api/';

function fake(browser) {
  const srv = { rows: new Map(), down: false }, make = browser.newContext.bind(browser);
  let clock = Date.now();
  const handle = (route) => {
    if (srv.down) return route.abort();
    const q = route.request(), id = new globalThis.URL(q.url()).searchParams.get('id'), cur = srv.rows.get(id);
    const out = (status, o) => route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(o) });
    if (q.method() === 'GET') return id ? (cur ? out(200, cur) : out(404, { error: 'không có' })) : out(200, [...srv.rows.values()].map(({ data, ...x }) => x));
    if (q.method() === 'DELETE') { srv.rows.delete(id); return out(200, { id }); }
    const b = q.postDataJSON();
    if (cur && cur.updated !== b.base) return out(409, { error: 'bản khác', updated: cur.updated });
    srv.rows.set(id, { id, name: b.name, cls: b.cls, season: b.season || (cur && cur.season) || null, data: b.data, updated: ++clock });
    return out(200, { id, updated: clock });
  };
  browser.newContext = async (o) => { const c = await make(o); await c.route(API + '**', handle);
    if (process.env.D4_DATA) await c.addInitScript((v) => localStorage.setItem('d4planner.dataVersion', v), process.env.D4_DATA); // ghim version data (tools/UPGRADE.md)
    return c; }; // newPage cũng đi qua đây
  return srv;
}

module.exports = async ({ browser, URL, OUT, check, srv }) => {
  const errs = [], ctx = [], made = new Set();
  const machine = async () => {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } }), g = await c.newPage();
    ctx.push(c);
    g.on('pageerror', (e) => errs.push(e.message));
    g.on('dialog', (d) => d.accept());
    await g.goto(URL, { waitUntil: 'load' });
    await g.waitForFunction(() => window.P && P.cloud && P.$('.dock'));
    return g;
  };
  const save = async (g, name) => { const id = await g.evaluate(async (n) => { P.build.name = n; P.store.save(); await P.cloud.flush(); return P.store.currentId; }, name); made.add(id); return id; };
  const names = (g) => g.evaluate(async () => (await P.cloud.load()).filter((x) => /^Cloud test/.test(x.name)).map((x) => x.name).sort().join());
  const list = async (g) => { await g.locator('.dock button', { hasText: 'Danh sách build' }).click(); await g.locator('.modal p', { hasText: /Danh sách chung:|Chưa tải được/ }).waitFor(); };
  const item = (g, name) => g.locator('.build-item').filter({ has: g.getByText(name, { exact: true }) });
  const data = (g) => g.evaluate(() => JSON.stringify(P.build));
  try {
    const [a, b] = await Promise.all([machine(), machine()]);
    await a.evaluate(() => { P.build.name = 'Cloud test 1'; });
    await a.locator('.dock button', { hasText: 'Lưu build' }).click();
    await a.evaluate(() => P.cloud.flush());
    const id = await a.evaluate(() => P.store.currentId);
    made.add(id);
    await list(b);
    const head = await b.locator('.build-head').allTextContents();
    await item(b, 'Cloud test 1').locator('b').click();
    await b.waitForFunction((i) => P.store.currentId === i && !P.$('.modal-wrap'), id);
    check('Danh sách chung: bấm Lưu ở máy 1, máy 2 thấy ngay (không cần mã), chia theo class, mở ra y hệt', head.some((x) => /^Rogue\d+$/.test(x)) && (await data(a)) === (await data(b)), JSON.stringify(head));

    // season: lưu kèm season của data, hiện nhãn và lọc được (kể cả build chưa rõ season)
    const sea = await a.evaluate(async ([api, i]) => { const o = (await P.cloud.load()).find((x) => x.id === i);
      await fetch(api + '?id=cloudtestsea', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Cloud test season', cls: 'rogue', base: 0, data: P.clone(P.build) }) });
      return [o.season, P.seasonOf(P.build.dataVersion)]; }, [API, id]);
    made.add('cloudtestsea');
    await list(a);
    const tagS = await item(a, 'Cloud test 1').textContent(), chips = a.locator('.build-season button');
    await chips.filter({ hasText: 'Chưa rõ season' }).click();
    const only0 = [await item(a, 'Cloud test 1').count(), await item(a, 'Cloud test season').count()];
    await a.locator('.modal').screenshot({ path: OUT + '/20-season.png' });
    await chips.filter({ hasText: 'S' + sea[1] }).click();
    const only1 = [await item(a, 'Cloud test 1').count(), await item(a, 'Cloud test season').count()];
    await chips.first().click();
    const fitBox = await a.evaluate(() => { // 40 build: khung vừa màn hình, mỗi build 1 dòng, chỉ danh sách cuộn
      const ul = P.$('.builds .build-list'), it = P.$('.build-item', ul), m = P.$('.modal').getBoundingClientRect.bind(P.$('.modal'));
      for (let i = 0; i < 40; i++) ul.append(it.cloneNode(true));
      const w = P.$('.modal-wrap'); return { when: /\d{2}:\d{2}/.test(P.$('.build-meta', it).textContent) && /\d{2}\/\d{2}\/\d{4}/.test(P.$('.build-meta', it).textContent), row: it.offsetHeight, fit: m().bottom <= innerHeight, page: w.scrollHeight <= w.clientHeight, scroll: ul.scrollHeight > ul.clientHeight }; });
    check('Danh sách build: mỗi build 1 dòng có ngày giờ lưu, khung vừa màn hình, chỉ danh sách cuộn', fitBox.when && fitBox.row <= 40 && fitBox.fit && fitBox.page && fitBox.scroll, JSON.stringify(fitBox));
    await a.keyboard.press('Escape');
    await a.evaluate((api) => fetch(api + '?id=cloudtestsea', { method: 'DELETE' }), API);
    check('Danh sách chung: lưu kèm season, hiện nhãn và lọc theo season', sea[0] > 0 && sea[0] === sea[1] && tagS.includes('S' + sea[1] + ' · ') && only0.join() === '0,1' && only1.join() === '1,0', JSON.stringify([sea, tagS, only0, only1]));

    await save(b, 'Cloud test 2');
    const id2 = await save(a, 'Cloud test 3'); // máy 1 còn giữ bản cũ
    const n1 = await names(a), stay = await a.evaluate(() => P.build.name);
    await save(a, 'Cloud test 3b');
    check('Danh sách chung: 2 máy cùng sửa 1 build thì không đè nhau, bản lưu sau thành build riêng; lưu tiếp vẫn vào bản đó', id2 !== id && n1 === 'Cloud test 2,Cloud test 3' && stay === 'Cloud test 3' && (await names(a)) === 'Cloud test 2,Cloud test 3b', JSON.stringify([n1, stay, await names(a)]));

    // link ngắn: mở ra đúng build, sửa + lưu thì người mở lại link thấy bản mới, đang sửa dở không bị mất
    const hash = await a.evaluate(() => location.hash), want = await data(a);
    await a.locator('.hero button', { hasText: 'Share' }).click();
    const short = await a.locator('.share-row input').first().inputValue(), rows = await a.locator('.share-row').count();
    await a.locator('.modal').screenshot({ path: OUT + '/16-share.png' });
    await a.keyboard.press('Escape');
    const c = await machine();
    const go = async (u) => { await c.goto('about:blank'); await c.goto(u, { waitUntil: 'load' }); await c.waitForFunction(() => window.P && P.$('.dock')); };
    await go(short);
    const first = (await data(c)) === want && await c.evaluate(() => !P.store.edited());
    await save(a, 'Cloud test 3c');
    await go(short); // đã mở từ trước, chưa sửa → lên bản mới
    await c.waitForFunction(() => P.build.name === 'Cloud test 3c', null, { timeout: 8000 }).catch(() => {});
    const fresh = await c.evaluate(() => P.build.name);
    await c.evaluate(() => { P.build.name = 'Cloud test đang sửa'; P.changed('meta'); P.store.autosave(); });
    await save(a, 'Cloud test 3b');
    await go(short); // đang sửa dở: vẫn hiện bản mới nhất, bản sửa dở cất lại, lấy lại được
    await c.locator('.sync-bar').waitFor({ timeout: 8000 }).catch(() => {});
    const seen = await c.evaluate(() => P.build.name);
    await c.locator('.hero').screenshot({ path: OUT + '/17-sync.png' });
    await c.locator('.sync-bar button', { hasText: 'Mở bản đang sửa' }).click();
    await c.waitForFunction(() => P.build.name === 'Cloud test đang sửa');
    await c.evaluate(() => P.store.autosave());
    await go(short); // đã chọn giữ bản của mình → không bị thay lần nữa
    await c.waitForTimeout(1200);
    const mine = await c.evaluate(() => P.build.name);
    // chỉ đổi skill đang xem / tick ở Calculations: không tính là sửa, lên thẳng bản mới, không hiện thanh báo
    await c.evaluate((i) => P.store.open(i), id2).catch(() => {});
    await c.evaluate(async (i) => { const o = await P.cloud.get(i); P.store.show(i, o.updated, o.data); P.variant().calc.overpower = 2; P.changed('stats'); P.store.autosave(); }, id2);
    await save(a, 'Cloud test 3d');
    await go(short);
    await c.waitForFunction(() => P.build.name === 'Cloud test 3d', null, { timeout: 8000 }).catch(() => {});
    const view = await c.evaluate(() => P.build.name + (P.$('.sync-bar') ? ' +thanh' : ''));
    // đang mở trang và đang sửa, người khác lưu: chỉ báo, không tự đổi; bấm Xem bản mới mới đổi
    await c.evaluate(() => { P.build.name = 'Cloud test sửa 2'; P.changed('meta'); });
    await save(a, 'Cloud test 3b');
    await c.evaluate(() => P.store.refresh());
    const live = [await c.evaluate(() => P.build.name), await c.locator('.sync-bar').count()];
    await c.locator('.sync-bar button', { hasText: 'Xem bản mới' }).click();
    await c.waitForFunction(() => P.build.name === 'Cloud test 3b', null, { timeout: 8000 }).catch(() => {});
    live.push(await c.evaluate(() => P.build.name + '|' + P.store.draft().data.name));
    check('Build chung: reload thấy bản mới nhất người khác vừa lưu, kể cả khi đang sửa dở (bản dở cất lại, mở lại được); đổi skill đang xem không tính là sửa; đang ngồi sửa thì chỉ báo',
      seen === 'Cloud test 3b' && view === 'Cloud test 3d' && live.join() === 'Cloud test sửa 2,1,Cloud test 3b|Cloud test sửa 2', JSON.stringify([seen, mine, view, live]));
    await c.evaluate(() => { P.store.currentId = null; P.setBuild(P.newBuild('rogue')); P.store.autosave(); });
    const empty = await c.evaluate(() => location.hash);
    await c.locator('.hero button', { hasText: 'Share' }).click();
    await c.locator('.share-save button').waitFor();
    const only = await c.locator('.share-row').count();
    await c.evaluate(() => { P.build.name = 'Cloud test share'; });
    await c.locator('.share-save button').click();
    await c.waitForFunction(() => P.$$('.share-row').length === 2);
    made.add(await c.evaluate(() => P.store.currentId));
    await c.evaluate(async () => { await P.store.remove(P.store.currentId); });
    await c.evaluate((u) => { location.href = u; }, short.replace(/#.*/, '#id=khongco'));
    await c.locator('.toast', { hasText: 'Không mở được build trong link' }).waitFor();
    await c.waitForFunction(() => P.$('.dock'));
    check('Link ngắn #id=: thanh địa chỉ gọn, mở ra đúng build và bản mới nhất, sửa dở không mất; chưa lưu thì Share nhắc Lưu; link sai vẫn vào được trang',
      hash === '#id=' + id2 && short.endsWith(hash) && rows === 2 && first && fresh === 'Cloud test 3c' && mine === 'Cloud test đang sửa' && empty === '' && only === 1, JSON.stringify([hash, short, rows, first, fresh, mine, empty, only]));

    // Lưu bản mới: bắt buộc tên mới, không trùng
    await a.locator('.dock button', { hasText: 'Lưu bản mới' }).click();
    const box = a.locator('.modal input'), sure = a.locator('.modal-foot button', { hasText: 'Lưu bản mới' }), lock = [await sure.isDisabled()], n0 = await a.evaluate(() => P.store.list().length), id0 = await a.evaluate(() => P.store.currentId);
    for (const s of ['   ', 'cloud  TEST 2', 'Cloud test bản mới']) { await box.fill(s); lock.push(await sure.isDisabled()); }
    await a.locator('.modal').screenshot({ path: OUT + '/19-save-new.png' });
    await box.press('Enter');
    await a.evaluate(() => P.cloud.flush());
    const nw = await a.evaluate(() => [P.build.name, P.$('.hero-title').value, P.store.list().length, P.store.currentId]);
    made.add(nw[3]);
    check('Lưu bản mới: phải đặt tên khác (trống / tên cũ / trùng build khác thì không cho lưu), bản cũ giữ nguyên',
      lock.join() === 'true,true,true,false' && nw[0] === 'Cloud test bản mới' && nw[1] === nw[0] && nw[2] === n0 + 1 && nw[3] !== id0 && /Cloud test 3b/.test(await names(a)), JSON.stringify([lock, nw, n0]));
    await a.evaluate(async (i) => { await P.store.remove(P.store.currentId); await P.cloud.load(); await P.store.open(i); }, id0);

    // build lưu từ trước khi có danh sách chung: không tự đưa lên
    await b.evaluate(() => { const l = P.store.list(); l.push({ id: 'cloudtestold', name: 'Cloud test cũ', cls: 'rogue', updated: 1, data: P.clone(P.build) }); localStorage.setItem('d4planner.builds', JSON.stringify(l)); });
    made.add('cloudtestold');
    await list(b);
    const before = await names(b), tag = await item(b, 'Cloud test cũ').textContent();
    await b.locator('.modal').screenshot({ path: OUT + '/15-cloud.png' });
    await item(b, 'Cloud test cũ').getByText('Đưa lên').click();
    await item(b, 'Cloud test cũ').getByText('Đưa lên').waitFor({ state: 'detached' });
    check('Danh sách chung: build cũ trong trình duyệt không tự đưa lên, bấm "Đưa lên" mới lên', !/cũ/.test(before) && /chỉ có trên máy này/.test(tag) && /cũ/.test(await names(a)), JSON.stringify([before, tag]));

    await item(b, 'Cloud test 2').getByText('Xoá').click();
    await item(b, 'Cloud test 2').waitFor({ state: 'detached' });
    await b.keyboard.press('Escape');
    const gone = await names(a);
    const net = async (off) => { if (srv) srv.down = off; else await ctx[0].setOffline(off); };
    await net(true);
    await save(a, 'Cloud test offline');
    await list(a);
    const off = [await item(a, 'Cloud test offline').textContent(), await a.locator('.modal > .modal-body p').textContent()];
    await a.keyboard.press('Escape');
    await net(false);
    await a.reload({ waitUntil: 'load' });
    await a.waitForFunction(() => window.P && P.cloud && P.$('.dock') && !P.store.list().some((x) => x.dirty));
    check('Danh sách chung: xoá thì mất ở mọi máy; mất mạng vẫn lưu được, mở lại trang thì tự đẩy lên', !/Cloud test 2/.test(gone) && /chưa đưa lên được/.test(off[0]) && /Chưa tải được/.test(off[1]) && /Cloud test offline/.test(await names(b)), JSON.stringify([gone, off]));

    // build độc / hỏng do người lạ đẩy lên
    ['cloudtestbad', 'cloudtestxss', 'cloudtestcls'].forEach((i) => made.add(i));
    const evil = await b.evaluate(async (api) => {
      const x = '<img src=x onerror="window.HACK=1">';
      const poison = (v, k) => (typeof v === 'string' && !['cls', 'dataVersion', 'kind'].includes(k) ? v + x : Array.isArray(v) ? v.map((y) => poison(y)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([j, y]) => [j, poison(y, j)])) : v);
      const put = (id, cls, d) => fetch(api + '?id=' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Cloud test ' + id + x, cls, base: 0, data: d }) });
      await put('cloudtestbad', 'rogue', { cls: 'rogue' });
      await put('cloudtestcls', 'hacker', { cls: 'hacker' });
      await put('cloudtestxss', 'rogue', poison(P.clone(P.build)));
      await P.cloud.load();
      const cur = P.store.currentId, r = {};
      r.bad = await P.store.open('cloudtestbad').then(() => 'mở', (e) => e.message);
      r.kept = P.store.currentId === cur;
      r.hidden = !P.store.all().some((q) => q.cls === 'hacker');
      r.xss = await P.store.open('cloudtestxss').then(() => 'mở', (e) => e.message);
      await new Promise((ok) => setTimeout(ok, 500));
      r.tag = document.querySelectorAll('img[src="x"]').length;
      return r;
    }, API);
    await list(b);
    const hack = await b.evaluate(() => [!!window.HACK, document.querySelectorAll('img[src="x"]').length]);
    check('Danh sách chung: build hỏng không làm hỏng trang, build chèn HTML không chạy được mã; không lỗi JS', evil.bad === 'build này bị hỏng' && evil.kept && evil.hidden && !evil.tag && !hack[0] && !hack[1] && !errs.length, JSON.stringify([evil, hack, errs.slice(0, 3)]));
    await a.evaluate(async ([api, ids]) => { for (const i of ids) await fetch(api + '?id=' + i, { method: 'DELETE' }); }, [API, [...made]]);
  } finally {
    await Promise.all(ctx.map((c) => c.close()));
  }
};
module.exports.fake = fake;
