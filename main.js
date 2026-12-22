'use strict';
/* ============ Старт ============ */
(async function main() {
  const sc = parseInt(params.get('screen'), 10);
  if (TEST && sc >= 1 && sc <= 5) { await Clock.sync(); if (sc === 1) Wait.start(); else show(sc); if (sc === 5) document.body.classList.add('paper'); return; }
  if (TEST) { show(2); return; }
  await Clock.sync();
  if (DEBUG_WAIT_SEC > 0) { Wait.start(); return; }
  Wait.start(); // если время уже вышло, первый экран сам покажет кнопку «Открыть»
})();
