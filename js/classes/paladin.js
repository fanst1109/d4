/* classes/paladin.js — phần riêng của Paladin. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.paladin = {
    name: 'Paladin',
    ready: false, // bật khi có data/<version>/paladin.js
    mainStat: 'str',
    mainStatRate: 0.00125,
    baseStats: { str: 110, dex: 80, int: 80, wil: 90 },
    resource: { name: 'Faith', base: 100, regen: 1.5 },
  };
})(window.P);
