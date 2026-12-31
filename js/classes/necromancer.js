/* classes/necromancer.js — phần riêng của Necromancer. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.necromancer = {
    name: 'Necromancer',
    ready: false, // bật khi có data/<version>/necromancer.js
    mainStat: 'int',
    mainStatRate: 0.00125,
    baseStats: { str: 80, dex: 80, int: 110, wil: 90 },
    resource: { name: 'Essence', base: 100, regen: 3 },
  };
})(window.P);
