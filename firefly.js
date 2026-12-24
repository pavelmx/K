'use strict';
/* ============ Экран 1: светлячок с секретом ============
   Раз в день (по Минску, время сервера) один огонёк фона светится ярче и пульсирует. Поймала — вылетает фраза
   из FIREFLY_PHRASES. Показанные фразы и день поимки лежат в localStorage (k_firefly).
   В тестовом режиме (?test=...) память не пишется и огонёк загорается снова. */
const Firefly = (() => {
  const KEY = 'k_firefly', HIT = 32, HOLD = 3600, MELT = 1200;
  const scr = $('#s-wait'), line = $('#whisper');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { day: -1, seen: [] };
  if (!TEST) safe(() => Object.assign(state, JSON.parse(localStorage.getItem(KEY))));
  let showing = false, pauseUntil = 0, timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const today = () => Math.floor((Clock.now() + 3 * 36e5) / 864e5); // сутки по Минску
  const unseen = () => FIREFLY_PHRASES.filter(p => !state.seen.includes(p));

  function available() {
    if (current !== 1 || showing || Eggs.busy() || !Clock.ready() || performance.now() < pauseUntil) return false;
    return !!unseen().length && (TEST || state.day !== today());
  }
  // свободные полосы над и под содержимым экрана: огонёк и фраза не наезжают на таймер, надписи и кнопки
  function zones() {
    const els = ['#timer', '#waitText', '#waitSub', '#openIce']
      .map(s => $(s)).filter(el => el.offsetHeight && getComputedStyle(el).visibility !== 'hidden');
    const top = Math.min(...els.map(el => el.offsetTop));
    const bottom = Math.max(...els.map(el => el.offsetTop + el.offsetHeight));
    const x0 = 56, x1 = innerWidth - 56;
    return [{ x0, x1, y0: 100, y1: top - 44 }, { x0, x1, y0: bottom + 44, y1: innerHeight - 56 }]
      .filter(z => z.y1 > z.y0);
  }
  let zone = 0;
  function update() {
    if (current !== 1 && showing) stop();
    const z = available() ? zones() : [];
    if (!z.length) { FX.lure(null); zone = -1; return; }
    if (zone < 0 || zone >= z.length) zone = Math.floor(Math.random() * z.length);
    FX.lure(z[zone]);
  }
  function stop() {
    timers.forEach(clearTimeout); timers = [];
    showing = false; line.textContent = '';
  }
  // слова проступают по очереди, держатся и тают вверх, рассыпаясь искрами
  function whisper(text, y) {
    line.textContent = '';
    line.style.top = y + 'px';
    const words = text.split(' ').map((w, i) => {
      const s = document.createElement('span'); s.textContent = w;
      if (i) line.appendChild(document.createTextNode(' '));
      line.appendChild(s);
      return s;
    });
    const dy = calm ? 0 : 1; // без filter: blur — он обрезает свечение по рамке слова
    words.forEach((s, i) => s.animate([
      { opacity: 0, transform: `translateY(${18 * dy}px) scale(${1 - .15 * dy})` },
      { opacity: 1, transform: 'translateY(0) scale(1)' }
    ], { duration: 900, delay: 150 + i * 110, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }));
    later(() => {
      words.forEach((s, i) => {
        s.animate([
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: `translateY(${-28 * dy}px) scale(${1 + .08 * dy})` }
        ], { duration: MELT, delay: i * 90, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' });
        if (!calm) later(() => { const r = s.getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top + r.height / 2, 4); }, i * 90 + 250);
      });
    }, HOLD);
    later(() => { stop(); pauseUntil = performance.now() + 2500; }, HOLD + MELT + words.length * 90);
  }
  function catchIt(pos) {
    const phrase = pick(unseen()), z = zones()[zone];
    showing = true;
    state.seen.push(phrase); state.day = today();
    if (!TEST) safe(() => localStorage.setItem(KEY, JSON.stringify(state)));
    FX.lure(null);
    FX.burst(pos.x, pos.y, 28);
    H.impact('soft');
    setTimeout(() => Sound.play('firefly'), 120); // на первом касании звук ещё только просыпается
    whisper(phrase, z ? (z.y0 + z.y1) / 2 : innerHeight * .2);
    Stats.send('✨ Открыла светлячок — «' + phrase + '»');
  }
  // фаза захвата на #app: пойманный тап не доходит до обычного «тапа по экрану» (искры и перезвон)
  $('#app').addEventListener('pointerdown', e => {
    // во время пасхалки огонёк не ловится: иначе он съедает тап из серии и его фраза наезжает на чужую
    if (current !== 1 || Eggs.busy() || !scr.contains(e.target) || e.target.closest('#openIce')) return;
    const p = FX.lurePos();
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > HIT) return;
    e.stopPropagation();
    catchIt(p);
  }, true);
  setInterval(update, 400);
  return { update, stop };
})();
