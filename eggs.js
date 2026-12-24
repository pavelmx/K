'use strict';
/* ============ Экран 1: пасхалки ============
   hold   — удержать плашку таймера 1,5 с: иней, неровная вибрация, фраза;
   storm  — 5 быстрых тапов по фону в одно место: метель, снег копится на таймере и тает (snow.js);
   hearts — тап по двоеточию: двоеточия превращаются в сердечки;
   shake  — трясти телефон не меньше секунды: «снежный шар»;
   night  — ночная подпись (показывает core.js, здесь только учёт).
   Подсказки про ненайденные пасхалки приносит светящаяся снежинка (hint.js). */
const Eggs = (() => {
  const KEY = 'k_eggs', PRESS_MS = 1500, PRESS_SLOP = 18, TAPS = 5, TAP_GAP = 450, TAP_RADIUS = 56;
  const FROST_MS = 2200, LINE_MS = 3000, STORM_MS = 6500, STORM_LINE_MS = 5000, MELT = 700;
  // «неровная» вибрация: длинной в Telegram нет, поэтому собираем из толчков разной силы
  const SHIVER = [[0, 'soft'], [110, 'medium'], [270, 'soft'], [340, 'light'], [540, 'soft'], [720, 'light'], [960, 'soft']];
  const scr = $('#s-wait'), line = $('#eggLine'), timerEl = $('#timer');
  const tiles = [...timerEl.querySelectorAll('.tu')], seps = [...timerEl.querySelectorAll('.tsep')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { held: 0, found: {}, hintAt: 0, lastHint: '', lastHold: '' };
  if (!TEST) safe(() => Object.assign(state, JSON.parse(localStorage.getItem(KEY))));
  let press = null, tap = null, taps = { n: 0, x: 0, y: 0, t: 0 };
  let lineTimers = [], fxTimers = [], loveT = 0, lineOn = false, stormUntil = 0;

  const save = () => { if (!TEST) safe(() => localStorage.setItem(KEY, JSON.stringify(state))); };
  const stormOn = () => performance.now() < stormUntil || Snow.active();
  const busy = () => lineOn || stormOn();
  const ready = () => scr.classList.contains('ready');
  const buzz = list => list.forEach(([ms, s]) => fxTimers.push(setTimeout(() => H.impact(s), ms)));

  // первая находка каждой пасхалки — уведомление тебе
  function found(id) {
    if (state.found[id]) return;
    state.found[id] = 1; save();
    const ids = Object.keys(EGGS);
    Stats.send('🥚 Нашла пасхалку — ' + EGGS[id].name + ' (' + ids.filter(k => state.found[k]).length + ' из ' + ids.length + ')');
  }

  function hideLine() {
    lineTimers.forEach(clearTimeout); lineTimers = [];
    lineOn = false; line.textContent = '';
  }
  // слова всплывают по очереди, держатся ms и тают вверх
  function say(text, y, ms) {
    Firefly.stop();
    hideLine();
    lineOn = true;
    line.style.top = y + 'px';
    const words = text.split(/ +/).map((w, i) => {
      const s = document.createElement('span'); s.textContent = w;
      if (i) line.appendChild(document.createTextNode(' '));
      line.appendChild(s);
      return s;
    });
    const k = calm ? 0 : 1;
    const shown = { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0px)' };
    words.forEach((s, i) => s.animate([
      { opacity: 0, transform: `translateY(${22 * k}px) scale(${1 - .12 * k})`, filter: `blur(${9 * k}px)` }, shown
    ], { duration: 700, delay: i * 70, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'forwards' }));
    lineTimers.push(setTimeout(() => words.forEach((s, i) => s.animate([
      shown, { opacity: 0, transform: `translateY(${-24 * k}px) scale(1)`, filter: `blur(${10 * k}px)` }
    ], { duration: MELT, delay: i * 40, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' })), ms));
    lineTimers.push(setTimeout(hideLine, ms + MELT + words.length * 40));
  }
  // место для фразы: над таймером (или над заголовком, когда таймер скрыт) и под подписью
  const above = () => Math.max(110, (ready() ? $('#waitText') : timerEl).offsetTop - 74);
  function below() {
    const el = ready() ? $('#openIce') : $('#waitSub');
    return Math.min(innerHeight - 110, el.offsetTop + el.offsetHeight + 110);
  }

  /* ----- удержание плашки: две фразы по порядку, дальше случайные из списка ----- */
  function cancelPress() {
    if (!press) return;
    clearTimeout(press.timer); press.el.classList.remove('hold'); press = null;
  }
  function holdText() {
    if (state.held < HOLD_EGG_TEXTS.length) return HOLD_EGG_TEXTS[state.held];
    return (state.lastHold = pick(HOLD_EGG_RANDOM.filter(p => p !== state.lastHold)));
  }
  function frost() {
    cancelPress(); tap = null;
    const text = holdText();
    state.held++; save();
    fxTimers.forEach(clearTimeout); fxTimers = [];
    tiles.forEach(t => t.classList.add('frost'));
    fxTimers.push(setTimeout(() => tiles.forEach(t => t.classList.remove('frost')), FROST_MS));
    buzz(SHIVER);
    Sound.play('freeze', 1.2);
    say(text, above(), LINE_MS);
    found('hold');
  }

  /* ----- двоеточия → сердечки: короткий тап по двоеточию ----- */
  function hearts() {
    clearTimeout(loveT);
    seps.forEach(s => s.classList.add('love'));
    loveT = setTimeout(() => seps.forEach(s => s.classList.remove('love')), 2200);
    buzz([[0, 'soft'], [160, 'soft']]); // «тук-тук»
    Sound.play('hearts');
    found('hearts');
  }
  const nearSep = (x, y) => seps.some(s => {
    const r = s.getBoundingClientRect();
    return Math.abs(x - r.left - r.width / 2) <= 22 && Math.abs(y - r.top - r.height / 2) <= 40;
  });

  timerEl.addEventListener('pointerdown', e => {
    cancelPress();
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    const el = e.target.closest('.tu');
    if (!el) return;
    el.classList.add('hold');
    press = { el, id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(frost, PRESS_MS) };
  });
  addEventListener('pointermove', e => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > PRESS_SLOP) cancelPress();
  }, { passive: true });
  addEventListener('pointerup', e => {
    if (tap && e.pointerId === tap.id && performance.now() - tap.t < 400 && nearSep(tap.x, tap.y) && nearSep(e.clientX, e.clientY)) hearts();
  });
  ['pointerup', 'pointercancel'].forEach(ev => addEventListener(ev, e => {
    if (press && e.pointerId === press.id) cancelPress();
    if (tap && e.pointerId === tap.id) tap = null;
  }));
  timerEl.addEventListener('contextmenu', e => e.preventDefault()); // долгое нажатие не должно открывать меню

  /* ----- пять быстрых тапов по фону: метель ----- */
  function storm() {
    stormUntil = performance.now() + STORM_MS;
    FX.blizzard(STORM_MS);
    Snow.start(tiles);
    Sound.play('blizzard', STORM_MS / 1000);
    H.notify('success');
    say(STORM_EGG_TEXT, below(), STORM_LINE_MS);
    found('storm');
  }
  scr.addEventListener('pointerdown', e => {
    if (e.target.closest('#timer, #openIce') || stormOn()) { taps.n = 0; return; }
    const now = performance.now();
    const same = taps.n && now - taps.t < TAP_GAP && Math.hypot(e.clientX - taps.x, e.clientY - taps.y) < TAP_RADIUS;
    if (same) taps.n++; else taps = { n: 1, x: e.clientX, y: e.clientY, t: now };
    taps.t = now;
    if (taps.n >= TAPS) { taps.n = 0; storm(); }
  });

  /* ----- тряска: «снежный шар» -----
     Толчок — резкая разница соседних замеров (гравитация при вычитании уходит). Нужна серия толчков длиной
     не меньше секунды: поворот в руке даёт малую разницу, а «положила на стол» — один короткий всплеск. */
  const SHAKE_D = 15, SHAKE_GAP = 400, SHAKE_MS = 1000, SHAKE_N = 6, SAMPLE_MS = 50, GLOBE_MS = 6000;
  let prev = null, sampled = 0, series = { n: 0, first: 0, last: 0 }, motionOn = false, tgMotion = false;
  function globe() {
    stormUntil = performance.now() + GLOBE_MS;
    FX.blizzard(GLOBE_MS, true);
    Sound.play('whoosh');
    buzz([[0, 'medium'], [140, 'light'], [320, 'soft'], [560, 'soft']]);
    say(SHAKE_EGG_TEXT, above(), LINE_MS + 1000);
    found('shake');
  }
  function onAcc(x, y, z) {
    const now = performance.now();
    if (now - sampled < SAMPLE_MS - 5) return;
    const d = prev && now - sampled < 200 ? Math.hypot(x - prev[0], y - prev[1], z - prev[2]) : 0;
    prev = [x, y, z]; sampled = now;
    if (d < SHAKE_D || current !== 1 || stormOn()) return;
    if (now - series.last > SHAKE_GAP) series = { n: 0, first: now, last: now };
    series.n++; series.last = now;
    if (series.n >= SHAKE_N && now - series.first >= SHAKE_MS) { series.n = 0; series.last = 0; globe(); }
  }
  // Telegram Accelerometer (Bot API 8.0+), запасной вариант — devicemotion; вместе их не смешиваем
  const accTg = () => { const a = tg && tg.Accelerometer; if (a) { tgMotion = true; onAcc(a.x, a.y, a.z); } };
  const accDm = e => { const a = e.accelerationIncludingGravity; if (a && !tgMotion) onAcc(a.x || 0, a.y || 0, a.z || 0); };
  function motionStart() {
    if (motionOn) return; motionOn = true; prev = null;
    if (tgVer('8.0')) safe(() => { tg.onEvent('accelerometerChanged', accTg); tg.Accelerometer.start({ refresh_rate: SAMPLE_MS }); });
    safe(() => addEventListener('devicemotion', accDm));
  }
  function motionStop() {
    if (!motionOn) return; motionOn = false;
    if (tgVer('8.0')) safe(() => { tg.offEvent('accelerometerChanged', accTg); tg.Accelerometer.stop(); });
    safe(() => removeEventListener('devicemotion', accDm));
  }
  setInterval(() => { if (current === 1) motionStart(); }, 400);

  // уход с экрана 1: всё гасим
  function stop() {
    cancelPress(); hideLine(); motionStop(); Snow.stop();
    fxTimers.forEach(clearTimeout); fxTimers = [];
    clearTimeout(loveT); seps.forEach(s => s.classList.remove('love'));
    tiles.forEach(t => t.classList.remove('frost'));
    stormUntil = 0; taps.n = 0;
    FX.blizzard(0);
  }
  return { busy, stop, say, found, above, below, state, save, ready, night: () => found('night') };
})();
