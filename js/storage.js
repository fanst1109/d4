/* storage.js — lưu build trong trình duyệt.
 *
 *  1. Link: #id=<id> = build trong danh sách chung (luôn là bản mới nhất); #b=<build nén deflate + base64url> = link cố định, chứa cả build.
 *  2. localStorage: danh sách build đã lưu trên máy này + build đang mở (autosave).
 *  3. Export/Import file .json.
 *
 * Mọi chỗ khác chỉ gọi qua P.store.*. Danh sách chung trên server: js/cloud.js.
 */
(function (P) {
  'use strict';

  const LS_LIST = 'd4planner.builds';     // [{ id, name, cls, updated, data, base, dirty }] — base / dirty: xem js/cloud.js
  const LS_CURRENT = 'd4planner.current'; // { id, base, sum, core, skip, data }
  const LS_DRAFT = 'd4planner.draft';     // { id, base, over, at, data } — bản sửa dở cất lại khi mở bản mới hơn từ server

  // ---- nén / giải nén ----
  const b64url = {
    enc(bytes) {
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    dec(str) {
      const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    },
  };

  async function streamBytes(bytes, stream) {
    const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await res.arrayBuffer());
  }

  // Prefix 'z' = deflate-raw, 'j' = JSON thô (trình duyệt không có CompressionStream)
  async function encode(build) {
    const json = new TextEncoder().encode(JSON.stringify(build));
    if (typeof CompressionStream !== 'undefined') {
      return 'z' + b64url.enc(await streamBytes(json, new CompressionStream('deflate-raw')));
    }
    return 'j' + b64url.enc(json);
  }

  async function decode(str) {
    const kind = str[0];
    const bytes = b64url.dec(str.slice(1));
    const raw = kind === 'z' ? await streamBytes(bytes, new DecompressionStream('deflate-raw')) : bytes;
    return JSON.parse(new TextDecoder().decode(raw));
  }

  // ---- localStorage ----
  function readList() {
    try { return JSON.parse(localStorage.getItem(LS_LIST)) || []; } catch (e) { return []; }
  }
  function writeList(list) {
    localStorage.setItem(LS_LIST, JSON.stringify(list));
  }

  const sum = (b) => { const s = JSON.stringify(b); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return s.length + '.' + h; };

  // như sum nhưng bỏ phần chỉ để xem (skill đang chọn, bật / tắt nguồn ở Calculations): đổi cái đó không tính là sửa build
  const core = (b) => sum({ ...b, active: 0, variants: (b.variants || []).map((v) => ({ ...v, calc: 0 })) });

  P.store = {
    currentId: null,   // id build trong danh sách đã lưu (null = chưa lưu)
    currentBase: 0,    // giờ bản trên server mà build đang mở dựa vào (0 = chưa có trên server)

    savedSum: '',      // dấu của nội dung lúc mở / lưu: khác → đang có sửa chưa lưu

    savedCore: '',     // như savedSum, không kể phần chỉ để xem
    skip: 0,           // bản trên server user đã xem nhưng chọn giữ bản của mình
    newer: 0,          // server có bản mới hơn trong lúc đang sửa dở (chờ user bấm xem)

    encode, decode,

    edited() { return !this.currentId || sum(P.build) !== this.savedSum; },
    touched() { return this.savedCore ? core(P.build) !== this.savedCore : this.edited(); },
    onServer() { const it = readList().find((x) => x.id === this.currentId); return !!this.currentId && this.currentBase > 0 && !(it && it.dirty); },
    shortUrl() { return location.href.split('#')[0] + '#id=' + this.currentId; },
    idFromHash() { const m = location.hash.match(/^#id=([\w-]{1,64})$/); return m ? m[1] : null; },

    async shareUrl() {
      const code = await encode(P.build);
      return location.href.split('#')[0] + '#b=' + code;
    },

    // Thanh địa chỉ: link ngắn của build đã lưu, build chưa lưu thì để trống (không tạo history entry mới)
    syncHash() {
      history.replaceState(null, '', location.pathname + location.search + (this.currentId ? '#id=' + this.currentId : ''));
    },

    async loadFromHash() {
      const m = location.hash.match(/[#&]b=([^&]+)/);
      if (!m) return null;
      try { return await decode(m[1]); } catch (e) { console.warn('Hash build lỗi', e); return null; }
    },

    autosave() {
      try { localStorage.setItem(LS_CURRENT, JSON.stringify({ id: this.currentId, base: this.currentBase, sum: this.savedSum, core: this.savedCore, skip: this.skip, data: P.build })); } catch (e) { /* đầy quota */ }
      this.syncHash();
    },
    loadAutosave() {
      try {
        const o = JSON.parse(localStorage.getItem(LS_CURRENT));
        if (o && o.data) { this.currentId = o.id || null; this.currentBase = o.base || 0; this.savedSum = o.sum || ''; this.savedCore = o.core || ''; this.skip = o.skip || 0; return o.data; }
      } catch (e) { /* bỏ qua */ }
      return null;
    },

    list: readList,

    // Lưu build hiện tại vào danh sách (ghi đè nếu đã có id)
    save(asNew) {
      const list = readList();
      const now = Date.now();
      const id = (!asNew && this.currentId) || P.uid();
      if (id !== this.currentId) this.currentBase = 0;
      this.currentId = id;
      let item = list.find((x) => x.id === id);
      if (!item) list.unshift(item = { id });
      Object.assign(item, { name: P.build.name, cls: P.build.cls, updated: now, data: P.clone(P.build), base: this.currentBase, dirty: true });
      writeList(list);
      this.savedSum = sum(P.build);
      this.savedCore = core(P.build);
      this.newer = 0;
      this.autosave();
      if (P.cloud) P.cloud.push([id]);
      return item;
    },

    // Đã lên server: nhớ giờ của server; đã Lưu thêm lần nữa trong lúc đẩy thì vẫn còn dirty
    pushed(id, sent, at) {
      const list = readList(), it = list.find((x) => x.id === id);
      if (it) {
        it.base = at;
        if (it.updated === sent) { it.updated = at; delete it.dirty; }
        writeList(list);
      }
      if (this.currentId === id) { this.currentBase = at; this.autosave(); }
    },

    // Tách bản trên máy này thành build riêng (id mới)
    fork(id) {
      const list = readList(), it = list.find((x) => x.id === id);
      Object.assign(it, { id: P.uid(), base: 0, dirty: true });
      writeList(list);
      if (this.currentId === id) { this.currentId = it.id; this.currentBase = 0; this.autosave(); }
      return it;
    },

    // Danh sách chung + build chỉ có trên máy này
    all() {
      const seasonOf = (x) => P.seasonOf((x.data || {}).dataVersion);
      const local = new Map(readList().map((x) => [x.id, x])), known = (c) => P.CLASSES.some((x) => x.id === c);
      const out = ((P.cloud && P.cloud.rows()) || []).filter((r) => known(r.cls)).map((r) => {
        const l = local.get(r.id);
        local.delete(r.id);
        return l && l.dirty ? { ...l, season: seasonOf(l), remote: r.updated } : { ...r, remote: r.updated };
      });
      return out.concat([...local.values()].filter((x) => known(x.cls)).map((x) => ({ ...x, season: seasonOf(x) }))).sort((a, b) => b.updated - a.updated);
    },

    // Mở bản trên server nếu mới hơn bản trên máy; lỗi thì ném Error. fromLink: mở từ link #id= (chưa tải danh sách)
    async open(id, fromLink) {
      const r = ((P.cloud && P.cloud.rows()) || []).find((x) => x.id === id), list = readList();
      let it = list.find((x) => x.id === id);
      if (fromLink ? !(it && it.dirty) : r && !(it && (it.dirty || it.base === r.updated))) {
        const o = await P.cloud.get(id).catch((e) => { if (fromLink && it) return null; throw e; }); // link: không tải được thì dùng bản trên máy
        if (o) {
          const row = { id, name: o.name, cls: o.cls, updated: o.updated, data: o.data, base: o.updated };
          if (it) { Object.assign(it, row); writeList(list); } // chỉ cập nhật bản đã có trên máy, không chép build người khác về
          it = row;
        }
      }
      const b = it && it.data;
      if (!b || !Array.isArray(b.variants) || !b.variants.length || !P.CLASSES.some((c) => c.id === b.cls)) throw new Error('build này bị hỏng');
      if (fromLink && P.ensureDataVersion(b)) return;
      if (window.D4READY) await window.D4READY(b.cls);
      this.show(id, it.base || 0, b);
    },

    show(id, base, b) {
      const old = [P.build, this.currentId, this.currentBase, this.savedSum];
      this.currentId = id;
      this.currentBase = base;
      try { P.setBuild(b); } catch (e) {
        console.warn(e);
        [, this.currentId, this.currentBase, this.savedSum] = old;
        P.setBuild(old[0]);
        throw new Error('build này bị hỏng');
      }
      this.savedSum = sum(P.build);
      this.savedCore = core(P.build);
      this.skip = this.newer = 0;
      this.autosave();
      P.emit('store');
    },

    // Mở lại trang (boot) / quay lại tab: server có bản mới hơn của build đang mở → lên bản mới.
    // Đang sửa dở: mở lại trang → vẫn hiện bản mới, bản sửa dở cất vào draft, bấm là lấy lại được; đang ngồi sửa → chỉ báo, không tự đổi.
    async refresh(boot) {
      const id = this.currentId, base = this.currentBase, it0 = readList().find((x) => x.id === id);
      if (!id || (it0 && it0.dirty)) return;
      let o;
      try { o = await P.cloud.get(id); } catch (e) {
        if (boot && base && e.status !== 404) P.toast('Chưa tải được bản mới nhất (' + e.message + '). Đang xem bản lưu trên máy này.', 'warn');
        return;
      }
      if (o.updated === base || o.updated === this.skip || this.currentId !== id || this.currentBase !== base) return;
      if (this.touched() && !boot) { if (this.newer !== o.updated) { this.newer = o.updated; P.emit('store'); } return; }
      await this.takeServer(o);
    },

    async takeServer(o) {
      const id = o.id || this.currentId;
      if (this.touched()) { try { localStorage.setItem(LS_DRAFT, JSON.stringify({ id, base: this.currentBase, over: o.updated, at: Date.now(), data: P.build })); } catch (e) { return; } } // không cất được thì không thay
      const list = readList(), it = list.find((x) => x.id === id);
      if (it) { Object.assign(it, { name: o.name, cls: o.cls, updated: o.updated, data: o.data, base: o.updated }); writeList(list); }
      if (window.D4READY) await window.D4READY(o.cls);
      if (this.currentId !== id) return;
      this.show(id, o.updated, o.data);
      P.toast('Đã cập nhật bản mới nhất của "' + P.build.name + '"');
    },

    // bản sửa dở đã cất của build đang mở
    draft() { try { const d = JSON.parse(localStorage.getItem(LS_DRAFT)); return d && d.id === this.currentId && d.data ? d : null; } catch (e) { return null; } },
    dropDraft() { localStorage.removeItem(LS_DRAFT); P.emit('store'); },
    async openDraft() {
      const d = this.draft();
      if (!d) return;
      if (window.D4READY) await window.D4READY(d.data.cls);
      this.currentBase = d.base; // base cũ: bấm Lưu thì thành build riêng, không đè bản của người kia
      this.skip = d.over;
      this.savedSum = this.savedCore = 'draft';
      P.setBuild(d.data);
      localStorage.removeItem(LS_DRAFT);
      this.autosave();
      P.emit('store');
    },

    async remove(id) {
      if (P.cloud && (P.cloud.rows() || []).some((x) => x.id === id)) await P.cloud.remove(id);
      writeList(readList().filter((x) => x.id !== id));
      if (this.currentId === id) { this.currentId = null; this.currentBase = 0; this.autosave(); }
    },

    exportFile() {
      const blob = new Blob([JSON.stringify({ d4planner: P.BUILD_VERSION, build: P.build }, null, 2)], { type: 'application/json' });
      const a = P.h('a', { href: URL.createObjectURL(blob), download: (P.build.name || 'build').replace(/[^\w\-]+/g, '_') + '.json' });
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    },

    importFile() {
      return new Promise((resolve) => {
        const input = P.h('input', { type: 'file', accept: '.json,application/json' });
        input.onchange = async () => {
          const f = input.files[0];
          if (!f) return resolve(false);
          try {
            const o = JSON.parse(await f.text());
            this.currentId = null;
            P.setBuild(o.build || o);
            resolve(true);
          } catch (e) {
            P.toast('File không hợp lệ', 'err');
            resolve(false);
          }
        };
        input.click();
      });
    },
  };
})(window.P);
