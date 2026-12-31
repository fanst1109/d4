/* classes/druid.js — phần riêng của Druid. Mới có số cơ bản (FORMULA §2, §3); chưa có data, vũ khí, cơ chế riêng. */
(function (P) {
  'use strict';
  P.CLASS = P.CLASS || {};
  P.CLASS.druid = {
    name: 'Druid',
    ready: false, // bật khi có data/<version>/druid.js
    mainStat: 'wil',
    mainStatRate: 0.00125,
    baseStats: { str: 80, dex: 80, int: 90, wil: 110 },
    resource: { name: 'Spirit', base: 100, regen: 0 },
  };
})(window.P);
