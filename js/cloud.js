/* cloud.js — danh sách build chung trên server (server/d4-api). Không cần đăng nhập: ai mở trang cũng xem, lưu, xoá được.
 *
 * Lưu: ghi localStorage trước (js/storage.js), rồi đẩy lên server. Mất mạng → giữ dấu `dirty`, lần mở trang sau đẩy lại.
 * `base` = giờ (theo server) của bản mình đang sửa. Server có bản khác → không đè, bản của mình thành build riêng.
 * Build có sẵn trong trình duyệt từ trước KHÔNG tự đưa lên, chỉ lên khi bấm Lưu / Đưa lên.
 */
(function (P) {
  'use strict';
  const API = 'https://duytrinh.info.vn/d4-api/';
  let rows = null, queue = Promise.resolve(); // rows: danh sách trên server lần tải gần nhất
  ['d4planner.cloud', 'd4planner.cloud.gone'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } }); // mã kết nối bản cũ

  async function call(method, q, body) {
    let r;
    try {
      r = await fetch(API + (q ? '?' + new URLSearchParams(q) : ''), { method, cache: 'no-store', signal: AbortSignal.timeout(15000),
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : null) });
    } catch (e) { throw new Error('không kết nối được máy chủ'); }
    const o = await r.json().catch(() => null);
    if (!r.ok || !o) throw Object.assign(new Error((o && o.error) || 'máy chủ báo lỗi ' + r.status), { status: r.status });
    return o;
  }

  async function pushOne(id) {
    let it = P.store.list().find((x) => x.id === id);
    if (!it) return;
    const send = () => call('PUT', { id: it.id }, { name: String(it.name || ''), cls: it.cls, season: P.seasonOf(it.data.dataVersion), base: it.base || 0, data: it.data });
    let r;
    try {
      r = await send();
    } catch (e) {
      if (e.status !== 409) throw e;
      it = P.store.fork(id); // người khác vừa lưu bản mới hơn
      r = await send();
      P.toast('"' + it.name + '" đã có người khác sửa. Bản của bạn được lưu thành build riêng.', 'warn');
    }
    P.store.pushed(it.id, it.updated, r.updated);
    if (rows) rows = [{ id: it.id, name: it.name, cls: it.cls, season: P.seasonOf(it.data.dataVersion), updated: r.updated }, ...rows.filter((x) => x.id !== it.id)];
  }

  P.cloud = {
    API,
    rows: () => rows,
    async load() { rows = await call('GET'); return rows; },
    get: (id) => call('GET', { id }),
    // Đẩy lần lượt từng build; trả về true nếu lên hết
    push(ids) {
      queue = queue.then(async () => {
        try { for (const id of ids) await pushOne(id); return true; } catch (e) {
          P.toast('Đã lưu trên máy này, chưa đưa lên danh sách chung: ' + e.message, 'err');
          return false;
        }
      });
      return queue;
    },
    // Chờ các lần đẩy đang chạy xong, rồi đẩy nốt build còn dirty
    async flush() { await queue; const ids = P.store.list().filter((x) => x.dirty).map((x) => x.id); return ids.length ? this.push(ids) : true; },
    async remove(id) { await call('DELETE', { id }); if (rows) rows = rows.filter((x) => x.id !== id); },
  };
})(window.P);
