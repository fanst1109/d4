/* classes/warlock.js — phần riêng của Warlock. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.warlock = {
    name: 'Warlock',
    ready: false, // bật khi có data/<version>/warlock.js
    mainStat: 'wil',
    mainStatRate: 0.00125,
    baseStats: { str: 80, dex: 80, int: 90, wil: 110 },
    resource: { name: 'Wrath', base: 100, regen: 10 },
  };
})(window.P);
