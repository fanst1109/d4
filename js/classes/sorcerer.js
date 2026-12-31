/* classes/sorcerer.js — phần riêng của Sorcerer. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.sorcerer = {
    name: 'Sorcerer',
    ready: false, // bật khi có data/<version>/sorcerer.js
    mainStat: 'int',
    mainStatRate: 0.00125,
    baseStats: { str: 80, dex: 80, int: 110, wil: 90 },
    resource: { name: 'Mana', base: 100, regen: 10 },
  };
})(window.P);
