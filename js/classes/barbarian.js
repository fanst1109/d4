/* classes/barbarian.js — phần riêng của Barbarian. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.barbarian = {
    name: 'Barbarian',
    ready: false, // bật khi có data/<version>/barbarian.js
    mainStat: 'str',
    mainStatRate: 0.0011,
    baseStats: { str: 110, dex: 90, int: 80, wil: 80 },
    resource: { name: 'Fury', base: 100, regen: 0 },
  };
})(window.P);
