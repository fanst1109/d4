/* classes/barbarian.js — phần riêng của Barbarian. Mới có số cơ bản (FORMULA §2, §3); data đã có (data/<version>/barbarian.js); chưa có vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.barbarian = {
    name: 'Barbarian',
    ready: false, // bật khi khai báo xong tags / slots / pickWeapons, và bỏ khỏi PENDING trong js/loader.js
    mainStat: 'str',
    mainStatRate: 0.0011,
    baseStats: { str: 110, dex: 90, int: 80, wil: 80 },
    resource: { name: 'Fury', base: 100, regen: 0 },
  };
})(window.P);
