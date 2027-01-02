/* note.js — section Ghi chú trên Calculations: mặc định đóng, bấm tiêu đề thì mở. Chữ lưu ở variant.note (đi theo build, link share, Export).
 * Cú pháp: "## tiêu đề" · "- gạch đầu dòng" · "1. bước" · "| ô | ô |" (dòng đầu là tiêu đề bảng) · **đậm**. Dựng bằng DOM, không chèn HTML. */
(function (P) {
  'use strict';
  const { h } = P;
  let editing = null, draft = ''; // variant đang sửa + chữ đang gõ dở

  const bold = (s) => s.split(/\*\*(.+?)\*\*/).map((t, i) => (i % 2 ? h('b', t) : t));
  function view(text) {
    const out = [];
    let kind = '', rows = [];
    const flush = () => {
      if (kind === '|') out.push(h('div.note-wrap', h('table.note-table', h('thead', h('tr', rows[0].map((c) => h('th', bold(c))))), h('tbody', rows.slice(1).map((r) => h('tr', r.map((c) => h('td', bold(c)))))))));
      else if (kind) out.push(h(kind === '-' ? 'ul' : 'ol', rows.map((r) => h('li', bold(r)))));
      kind = ''; rows = [];
    };
    const item = (k, v) => { if (kind !== k) flush(); kind = k; rows.push(v); };
    String(text || '').split('\n').map((l) => l.trim()).forEach((l) => {
      let m;
      if (/^\|.*\|$/.test(l)) item('|', l.slice(1, -1).split('|').map((c) => c.trim()));
      else if ((m = l.match(/^- (.+)/))) item('-', m[1]);
      else if ((m = l.match(/^\d+\. (.+)/))) item('1', m[1]);
      else { flush(); if ((m = l.match(/^## (.+)/))) out.push(h('h4', bold(m[1]))); else if (l) out.push(h('p', bold(l))); }
    });
    flush();
    return out;
  }

  P.renderNote = function renderNote(el) {
    const v = P.variant(), draw = () => P.renderNote(el);
    if (editing && editing !== v) editing = null;
    if (el.hidden) { el.replaceChildren(); return; } // đang đóng: mở ra mới dựng
    if (editing) {
      const old = el.querySelector('.note-edit');
      if (old && old.isConnected) return; // đang gõ: đổi đồ không vẽ lại ô
      const ta = h('textarea.note-edit', { rows: 18, oninput: () => { draft = ta.value; }, placeholder: '## Skill gây sát thương chính\n- …\n## Combo\n1. …' });
      ta.value = draft;
      el.replaceChildren(ta, h('div.note-bar', h('span.muted.sm.grow', '## tiêu đề · - gạch đầu dòng · 1. bước · | ô | ô | · **đậm**'),
        h('button.btn.sm', { onclick: () => { editing = null; el.replaceChildren(); draw(); } }, 'Huỷ'),
        h('button.btn.sm.primary', { onclick: () => { v.note = ta.value.trim(); editing = null; el.replaceChildren(); P.changed('note'); } }, 'Xong')));
      ta.focus({ preventScroll: true });
      return;
    }
    el.replaceChildren(h('div.note-view', v.note ? view(v.note) : h('p.muted', 'Build này chưa có ghi chú.')),
      h('div.note-bar', h('span.grow'), h('button.btn.sm', { onclick: () => { editing = v; draft = v.note || ''; draw(); } }, v.note ? 'Sửa ghi chú' : 'Viết ghi chú')));
  };
})(window.P);
