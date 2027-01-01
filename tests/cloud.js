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
    srv.rows.set(id, { id, name: b.name, cls: b.cls, data: b.data, updated: ++clock });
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
    check('Danh sách chung: bấm Lưu ở máy 1, máy 2 thấy ngay (không cần mã), chia theo class, mở ra y hệt', head.includes('Rogue') && (await data(a)) === (await data(b)), JSON.stringify(head));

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
    await go(short);
    await c.waitForTimeout(1500);
    const mine = await c.evaluate(() => P.build.name);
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
