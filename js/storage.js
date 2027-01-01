/* storage.js — lưu build trong trình duyệt, không cần server.
 *
 *  1. URL hash   : #b=<build nén deflate + base64url> → copy link là share được.
 *  2. localStorage: danh sách build đã lưu trên máy này + build đang mở (autosave).
 *  3. Export/Import file .json.
 *
 * Mọi chỗ khác chỉ gọi qua P.store.*. Đồng bộ giữa các máy (không bắt buộc): js/cloud.js.
 */
(function (P) {
  'use strict';

  const LS_LIST = 'd4planner.builds';     // [{ id, name, cls, updated, data }]
  const LS_CURRENT = 'd4planner.current'; // { id, data }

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

  P.store = {
    currentId: null,   // id build trong danh sách đã lưu (null = chưa lưu)

    encode, decode,

    async shareUrl() {
      const code = await encode(P.build);
      return location.href.split('#')[0] + '#b=' + code;
    },

    // Cập nhật hash URL (không tạo history entry mới)
    async syncHash() {
      const code = await encode(P.build);
      history.replaceState(null, '', '#b=' + code);
    },

    async loadFromHash() {
      const m = location.hash.match(/[#&]b=([^&]+)/);
      if (!m) return null;
      try { return await decode(m[1]); } catch (e) { console.warn('Hash build lỗi', e); return null; }
    },

    autosave() {
      try { localStorage.setItem(LS_CURRENT, JSON.stringify({ id: this.currentId, data: P.build })); } catch (e) { /* đầy quota */ }
    },
    loadAutosave() {
      try {
        const o = JSON.parse(localStorage.getItem(LS_CURRENT));
        if (o && o.data) { this.currentId = o.id || null; return o.data; }
      } catch (e) { /* bỏ qua */ }
      return null;
    },

    list: readList,

    // Lưu build hiện tại vào danh sách (ghi đè nếu đã có id)
    save(asNew) {
      const list = readList();
      const now = Date.now();
      let item = !asNew && this.currentId && list.find((x) => x.id === this.currentId);
      if (item) {
        Object.assign(item, { name: P.build.name, cls: P.build.cls, updated: now, data: P.clone(P.build) });
      } else {
        item = { id: P.uid(), name: P.build.name, cls: P.build.cls, updated: now, data: P.clone(P.build) };
        list.unshift(item);
        this.currentId = item.id;
      }
      writeList(list);
      this.autosave();
      if (P.cloud) P.cloud.sync();
      return item;
    },

    open(id) {
      const item = readList().find((x) => x.id === id);
      if (!item) return false;
      this.currentId = id;
      P.setBuild(item.data);
      return true;
    },

    remove(id) {
      writeList(readList().filter((x) => x.id !== id));
      if (this.currentId === id) this.currentId = null;
      if (P.cloud) { P.cloud.removed(id); P.cloud.sync(); }
    },

    // Bản mới hơn từ server (o = null: đã xoá ở máy khác)
    applyRemote(id, o) {
      const list = readList(), i = list.findIndex((x) => x.id === id), old = list[i];
      const same = !!old && this.currentId === id && JSON.stringify(old.data) === JSON.stringify(P.build);
      if (i >= 0) list.splice(i, 1);
      if (o) list.push({ id, name: o.name, cls: o.cls, updated: o.updated, data: o.data });
      writeList(list.sort((a, b) => b.updated - a.updated));
      if (this.currentId !== id) return;
      if (o && same) { P.setBuild(P.clone(o.data)); return; } // đang mở, chưa sửa gì → lên bản mới luôn
      this.currentId = null; // đang sửa dở: giữ nguyên, Lưu sẽ thành bản riêng, không đè bản mới
      this.autosave();
      P.toast(o ? 'Build đang mở có bản mới hơn từ máy khác. Bấm Lưu sẽ thành bản riêng.' : 'Build đang mở đã bị xoá ở máy khác. Bấm Lưu để giữ lại.', 'warn');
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
