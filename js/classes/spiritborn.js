/* classes/spiritborn.js — phần riêng của Spiritborn. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.spiritborn = {
    name: 'Spiritborn',
    ready: false, // bật khi có data/<version>/spiritborn.js
    mainStat: 'dex',
    mainStatRate: 0.00125,
    baseStats: { str: 80, dex: 110, int: 80, wil: 90 },
    resource: { name: 'Vigor', base: 100, regen: 0 },
  };
})(window.P);
