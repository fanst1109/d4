/* cloud.js — check đồng bộ "Build của tôi" giữa 2 máy (js/cloud.js).
 * Mặc định dùng máy chủ giả cùng giao thức với server/d4-api. Chạy với máy chủ thật: D4_CLOUD="<mã kết nối>" (chỉ đụng các build test tự tạo). */
'use strict';
const http = require('http');
const KEY = 'test-key-0123456789abcdef';

function fake() {
  const rows = new Map();
  const srv = http.createServer((q, s) => {
    const u = new globalThis.URL(q.url, 'http://x'), id = u.searchParams.get('id');
    const out = (c, o) => { s.writeHead(c, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE', 'Content-Type': 'application/json' }); s.end(c === 204 ? '' : JSON.stringify(o)); };
    if (q.method === 'OPTIONS') return out(204);
    if (q.headers.authorization !== 'Bearer ' + KEY) return out(401, { error: 'Sai mã bí mật' });
    let b = '';
    q.on('data', (x) => { b += x; }).on('end', () => {
      const cur = rows.get(id);
      if (q.method === 'GET') return id ? (cur && !cur.deleted ? out(200, cur) : out(404, { error: 'không có' })) : out(200, [...rows.values()].map(({ data, ...x }) => x));
      const row = q.method === 'PUT' ? { ...JSON.parse(b), id, deleted: false } : { id, name: '', cls: '', updated: +u.searchParams.get('updated'), deleted: true };
      if (cur && cur.updated > row.updated) return out(409, { error: 'cũ hơn', updated: cur.updated });
      rows.set(id, row);
      out(200, { id, updated: row.updated });
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ code: `http://127.0.0.1:${srv.address().port}/d4-api/#${KEY}`, close: () => srv.close() })));
}

module.exports = async ({ browser, URL, OUT, check }) => {
  const srv = process.env.D4_CLOUD ? { code: process.env.D4_CLOUD, close() {} } : await fake();
  const errs = [], ctx = [];
  const machine = async () => {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } }), g = await c.newPage();
    ctx.push(c);
    g.on('pageerror', (e) => errs.push(e.message));
    g.on('dialog', (d) => d.accept());
    await g.goto(URL, { waitUntil: 'load' });
    await g.waitForFunction(() => window.P && P.cloud && P.$('.dock'));
    return g;
  };
  const names = (g) => g.evaluate(() => P.store.list().filter((x) => /^Cloud test/.test(x.name)).map((x) => x.name).sort().join());
  const save = (g, name) => g.evaluate(async (n) => { P.build.name = n; P.store.save(); await P.cloud.sync(); return P.store.currentId; }, name);
  const sync = (g) => g.evaluate(() => P.cloud.sync());
  try {
    const a = await machine(), b = await machine();
    const id = await save(a, 'Cloud test 1');
    await a.locator('.dock button', { hasText: 'Build của tôi' }).click();
    const wrong = await a.evaluate((c) => P.cloud.connect(c).then(() => 'ok', (e) => e.message), srv.code.replace(/#.*/, '#' + 'x'.repeat(32)));
    const bad = await a.evaluate(() => P.cloud.connect('http://vi-du.com/#' + 'x'.repeat(32)).then(() => 'ok', (e) => e.message));
    const before = await a.evaluate(() => P.cloud.on());
    await a.locator('.cloud-in input').fill(srv.code);
    await a.locator('.cloud-in button').click();
    await a.waitForFunction(() => /^Đã đồng bộ/.test(P.cloud.state().text));
    await a.locator('.modal .cloud-box', { hasText: 'Đã đồng bộ' }).waitFor();
    await a.locator('.modal').screenshot({ path: OUT + '/15-cloud.png' });
    await a.keyboard.press('Escape');
    check('Đồng bộ: sai mã bí mật / địa chỉ không phải HTTPS thì báo lỗi, không bật', /sai mã/.test(wrong) && /không đúng dạng/.test(bad) && !before, JSON.stringify([wrong, bad, before]));

    await b.evaluate((c) => P.cloud.connect(c), srv.code);
    const got = await b.evaluate((i) => { const x = P.store.list().find((q) => q.id === i); P.store.open(i); return x && x.name; }, id);
    const same = (await a.evaluate((i) => JSON.stringify(P.store.list().find((x) => x.id === i).data), id)) === (await b.evaluate((i) => JSON.stringify(P.store.list().find((x) => x.id === i).data), id));
    check('Đồng bộ: máy 2 dán mã là thấy build của máy 1, nội dung y hệt', got === 'Cloud test 1' && same, JSON.stringify([got, same]));

    await save(b, 'Cloud test 1 sửa');
    await sync(a);
    const open = await a.evaluate(() => [P.build.name, !!P.store.currentId]);
    check('Đồng bộ: máy 2 sửa → máy 1 lên bản mới, build đang mở cũng đổi theo', (await names(a)) === 'Cloud test 1 sửa' && open[0] === 'Cloud test 1 sửa' && open[1], JSON.stringify([await names(a), open]));

    await a.evaluate(() => { P.build.name = 'Cloud test dở'; P.changed('all'); }); // máy 1 đang sửa dở
    await save(b, 'Cloud test 1 sửa 2');
    await sync(a);
    const kept = await a.evaluate(() => [P.build.name, P.store.currentId]);
    const id2 = await save(a, 'Cloud test dở');
    await sync(b);
    check('Đồng bộ: đang sửa dở không bị mất, Lưu thành bản riêng, không đè bản mới của máy kia', kept[0] === 'Cloud test dở' && kept[1] === null && id2 !== id && (await names(b)) === 'Cloud test 1 sửa 2,Cloud test dở' && (await names(a)) === (await names(b)), JSON.stringify([kept, await names(a), await names(b)]));

    await a.evaluate((i) => P.store.remove(i), id);
    await sync(a);
    await sync(b);
    const gone = await names(b);
    await ctx[1].setOffline(true);
    await save(b, 'Cloud test offline');
    const off = await b.evaluate(() => [P.cloud.state(), P.store.list().some((x) => x.name === 'Cloud test offline')]);
    await ctx[1].setOffline(false);
    await sync(b); await sync(a);
    check('Đồng bộ: xoá ở 1 máy thì máy kia xoá theo; mất mạng vẫn lưu được, có mạng lại thì đẩy lên', gone === 'Cloud test dở' && off[0].err && off[1] && /Cloud test offline/.test(await names(a)), JSON.stringify([gone, off, await names(a)]));

    const leak = await a.evaluate(async () => { const k = P.cloud.code().split('#')[1]; return JSON.stringify(P.build).includes(k) || (await P.store.shareUrl()).includes(k); });
    await a.evaluate(async () => { P.store.list().filter((x) => /^Cloud test/.test(x.name)).forEach((x) => P.store.remove(x.id)); await P.cloud.sync(); });
    await a.evaluate(() => P.cloud.disconnect());
    check('Đồng bộ: mã bí mật không nằm trong build / link share; ngắt được; không lỗi JS', !leak && !(await a.evaluate(() => P.cloud.on())) && !errs.length, JSON.stringify([leak, errs.slice(0, 3)]));
  } finally {
    await Promise.all(ctx.map((c) => c.close()));
    srv.close();
  }
};
