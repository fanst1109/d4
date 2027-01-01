/* cloud.js — đồng bộ "Build của tôi" với API riêng (server/d4-api). Không bắt buộc: chưa kết nối thì build chỉ nằm trong trình duyệt.
 *
 * Mã kết nối: "https://<máy chủ>/d4-api/#<mã bí mật>", nhập 1 lần mỗi máy, lưu localStorage (không bao giờ ghi vào build / link share / repo).
 * sync(): so danh sách 2 bên theo `updated` → bản sửa sau cùng thắng; xoá thì giữ dấu (GONE) để máy khác xoá theo.
 */
(function (P) {
  'use strict';
  const KEY = 'd4planner.cloud', GONE = 'd4planner.cloud.gone';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  let state = { text: '', err: false }, running = null, again = false;

  function parse(code) {
    const m = String(code).trim().match(/^(https:\/\/[^\s#?]+|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/[^\s#?]*)#([\w-]{16,128})$/);
    return m ? { url: m[1].replace(/\/*$/, '/'), key: m[2] } : null;
  }
  async function call(c, method, q, body) {
    let r;
    try {
      r = await fetch(c.url + (q ? '?' + new URLSearchParams(q) : ''), { method, cache: 'no-store', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Bearer ' + c.key, ...(body ? { 'Content-Type': 'application/json' } : null) }, body: body && JSON.stringify(body) });
    } catch (e) { throw new Error('không kết nối được máy chủ'); }
    const o = await r.json().catch(() => null);
    if (r.status === 409) return null; // server vừa có bản mới hơn: lần đồng bộ sau sẽ lấy về
    if (!r.ok || !o) throw new Error(r.status === 401 ? 'sai mã bí mật' : (o && o.error) || 'máy chủ báo lỗi ' + r.status);
    return o;
  }

  async function run(c) {
    const remote = new Map((await call(c, 'GET')).map((x) => [x.id, x]));
    const n = { up: 0, down: 0 };
    for (const [id, t] of Object.entries(read(GONE, {}))) { // xoá ở máy này
      const r = remote.get(id);
      if (r && !r.deleted && r.updated <= t) { await call(c, 'DELETE', { id, updated: t }); r.deleted = true; r.updated = t; n.up++; }
      const left = read(GONE, {});
      if (left[id] === t) { delete left[id]; write(GONE, left); }
    }
    for (const it of P.store.list()) {
      const r = remote.get(it.id);
      if (r && r.updated >= it.updated) continue;
      await call(c, 'PUT', { id: it.id }, { name: String(it.name || ''), cls: it.cls, updated: it.updated, data: it.data });
      n.up++;
    }
    for (const r of remote.values()) {
      const mine = P.store.list().find((x) => x.id === r.id);
      if (mine ? mine.updated >= r.updated : r.deleted || read(GONE, {})[r.id]) continue;
      const full = r.deleted ? null : await call(c, 'GET', { id: r.id });
      P.store.applyRemote(r.id, full);
      n.down++;
    }
    return n;
  }

  // Gọi lúc mở trang, sau khi Lưu / Xoá, khi mở "Build của tôi". Đang chạy dở thì chạy thêm 1 lượt sau đó.
  function sync() {
    const c = read(KEY, null);
    if (!c) return Promise.resolve(null);
    if (running) { again = true; return running; }
    state = { text: 'Đang đồng bộ…', err: false };
    P.emit('cloud');
    running = (async () => {
      try {
        let n;
        do { again = false; n = await run(c); } while (again);
        state = { text: 'Đã đồng bộ lúc ' + new Date().toLocaleTimeString('vi-VN'), err: false };
        return n;
      } catch (e) {
        state = { text: 'Chưa đồng bộ được: ' + e.message + '. Build vẫn còn trên máy này.', err: true };
        return null;
      } finally { running = null; again = false; P.emit('cloud'); }
    })();
    return running;
  }

  P.cloud = {
    on: () => !!read(KEY, null),
    state: () => state,
    sync,
    removed(id) { if (read(KEY, null)) { const g = read(GONE, {}); g[id] = Date.now(); write(GONE, g); } },
    code: () => { const c = read(KEY, null); return c ? c.url + '#' + c.key : ''; },
    async connect(code) {
      const c = parse(code);
      if (!c) throw new Error('mã kết nối không đúng dạng https://…/#…');
      await call(c, 'GET');
      write(KEY, c);
      return sync();
    },
    disconnect() { localStorage.removeItem(KEY); localStorage.removeItem(GONE); state = { text: '', err: false }; P.emit('cloud'); },
  };
})(window.P);
