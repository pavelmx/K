'use strict';
/* ============ Экран 1: пасхалки ============
   hold   — удержать плашку таймера 1,5 с: иней, неровная вибрация, фраза;
   storm  — 5 быстрых тапов по фону в одно место: метель, снег копится на таймере и тает (snow.js);
   avalanche — не остановилась и настучала 10: лавина, которую разгребают свайпами (avalanche.js);
   title  — 3 тапа по надписи под таймером;
   purr   — удержать пустой фон 3 с: мурчание и тёплое свечение (purr.js);
   hearts — тап по двоеточию: двоеточия превращаются в сердечки;
   shake  — трясти телефон не меньше секунды: «снежный шар»;
   night  — ночная подпись (показывает core.js, здесь только учёт).
   Подсказки про ненайденные пасхалки приносит светящаяся снежинка (hint.js). */
const Eggs = (() => {
  const KEY = 'k_eggs', PRESS_MS = 1500, PRESS_SLOP = 18, TAPS = 5, TAP_GAP = 450, TAP_RADIUS = 56;
  const FROST_MS = 2200, LINE_MS = 3000, STORM_MS = 6500, STORM_LINE_MS = 5000, MELT = 700;
  const AVALANCHE_TAPS = 10, TITLE_GAP = 600, PURR_MS = 3000, BADGE_DELAY = 1400, BADGE_MS = 4200;
  const LINE_GAP = 12, LINE_MIN_FONT = 20; // зазор между фразой и таймером, самый мелкий кегль фразы
  // «неровная» вибрация: длинной в Telegram нет, поэтому собираем из толчков разной силы
  const SHIVER = [[0, 'soft'], [110, 'medium'], [270, 'soft'], [340, 'light'], [540, 'soft'], [720, 'light'], [960, 'soft']];
  const scr = $('#s-wait'), line = $('#eggLine'), timerEl = $('#timer');
  const tiles = [...timerEl.querySelectorAll('.tu')], seps = [...timerEl.querySelectorAll('.tsep')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // found: 1 — найдена до появления наград (наградим при повторе), 2 — учтена; hinted — про какие была подсказка
  const state = { held: 0, knocked: 0, found: {}, hinted: null, hintAt: 0, lastHint: '', lastHold: '', lastTitle: '' };
  if (!TEST) safe(() => Object.assign(state, JSON.parse(localStorage.getItem(KEY))));
  if (!state.hinted) state.hinted = state.lastHint ? { [state.lastHint]: 1 } : {}; // раньше помнили только последнюю
  let press = null, tap = null, taps = { n: 0, x: 0, y: 0, t: 0 };
  let lineTimers = [], fxTimers = [], loveT = 0, lineOn = false, stormUntil = 0;

  const save = () => { if (!TEST) safe(() => localStorage.setItem(KEY, JSON.stringify(state))); };
  const stormOn = () => performance.now() < stormUntil || Snow.active() || Avalanche.active();
  const busy = () => (typeof Salute !== 'undefined' && Salute.busy()) || lineOn || stormOn() || Purr.active();
  const ready = () => scr.classList.contains('ready');
  const buzz = list => list.forEach(([ms, s]) => fxTimers.push(setTimeout(() => H.impact(s), ms)));

  // награда за самостоятельную находку: стеклянная плашка внизу и золотые искры
  const badge = document.createElement('p');
  badge.id = 'ownBadge'; badge.setAttribute('role', 'status'); badge.textContent = OWN_FIND_TEXT;
  scr.appendChild(badge);
  let badgeTimers = [];
  function hideBadge() {
    badgeTimers.forEach(clearTimeout); badgeTimers = [];
    badge.classList.remove('on');
  }
  function reward(delay) {
    hideBadge();
    badgeTimers.push(setTimeout(() => {
      if (Avalanche.active()) { reward(600); return; } // сначала пусть разгребёт снег
      badge.classList.add('on');
      const r = badge.getBoundingClientRect();
      FX.burst(r.left + 16, r.top + r.height / 2, 22); FX.burst(r.right - 16, r.top + r.height / 2, 22);
      H.notify('success'); Sound.play('firefly');
      badgeTimers.push(setTimeout(hideBadge, BADGE_MS));
    }, delay));
  }
  // первая находка каждой пасхалки — уведомление тебе
  function found(id) {
    if (state.found[id] === 2) return;
    const first = !state.found[id], own = id !== 'night' && !state.hinted[id]; // ночная подпись находится сама
    state.found[id] = 2; save();
    const ids = Object.keys(EGGS), name = EGGS[id].name, mark = own ? ', без подсказки' : '';
    if (first) Stats.send('🥚 Нашла пасхалку — ' + name + mark + ' (' + ids.filter(k => state.found[k]).length + ' из ' + ids.length + ')');
    else if (own) Stats.send('🏅 Повторила пасхалку, найденную без подсказки — ' + name);
    if (own) reward(BADGE_DELAY);
  }

  function hideLine() {
    lineTimers.forEach(clearTimeout); lineTimers = [];
    lineOn = false; line.textContent = '';
    line.style.fontSize = line.style.left = line.style.right = '';
  }
  // фраза над таймером: низ блока чуть выше плашек; длинной уменьшаем шрифт, пока не поместится
  function liftOverTimer() {
    const safeTop = Math.max(0, parseFloat(getComputedStyle(scr).paddingTop) - innerHeight * .12 || 0);
    const room = timerEl.offsetTop - LINE_GAP - safeTop - 4;
    line.style.left = line.style.right = '56px'; // не заезжать под кнопку звука
    for (let size = parseFloat(getComputedStyle(line).fontSize); line.offsetHeight > room && size > LINE_MIN_FONT;) {
      line.style.fontSize = (size = Math.max(LINE_MIN_FONT, size - 1)) + 'px';
    }
    const h = line.offsetHeight;
    if (h <= room) { line.style.top = timerEl.offsetTop - LINE_GAP - h / 2 + 'px'; return; } // y — середина блока
    line.style.fontSize = line.style.left = line.style.right = '';
    line.style.top = below() + 'px'; // совсем низкий экран: показываем под таймером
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
    if (!ready() && y < timerEl.offsetTop + timerEl.offsetHeight) liftOverTimer();
    // без filter: blur — в WebView он обрезает свечение по рамке слова (видны жёлтые прямоугольники)
    const shown = { opacity: 1, transform: 'translateY(0) scale(1)' };
    words.forEach((s, i) => s.animate([
      { opacity: 0, transform: `translateY(${22 * k}px) scale(${1 - .12 * k})` }, shown
    ], { duration: 700, delay: i * 70, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'forwards' }));
    lineTimers.push(setTimeout(() => words.forEach((s, i) => s.animate([
      shown, { opacity: 0, transform: `translateY(${-24 * k}px) scale(1)` }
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
  /* ----- не остановилась на пяти: на десятом тапе — лавина ----- */
  function avalanche() {
    cancelPurr(); Firefly.stop();
    // метель и её перезвон стихают, пока падает сугроб; шапки на плашках и фразу убираем уже под ним
    FX.calmStorm(1600); Sound.stopBlizzard(1);
    fxTimers.push(setTimeout(() => { Snow.stop(); hideLine(); }, 1200));
    stormUntil = 0;
    Avalanche.start(AVALANCHE_EGG_TEXT);
    found('avalanche');
  }
  // счёт идёт и во время метели: 5-й тап поднимает метель, 10-й в той же серии обрушивает лавину
  scr.addEventListener('pointerdown', e => {
    // тапы по спящему котику — его собственные (cat.js), метель и лавину они не копят
    if (e.target.closest('#timer, #openIce, #waitText') || (typeof Winter !== 'undefined' && Winter.onCat(e.clientX, e.clientY))) { taps.n = 0; return; }
    const now = performance.now();
    const same = taps.n && now - taps.t < TAP_GAP && Math.hypot(e.clientX - taps.x, e.clientY - taps.y) < TAP_RADIUS;
    if (same) taps.n++; else taps = { n: 1, x: e.clientX, y: e.clientY, t: now };
    taps.t = now;
    if (taps.n === TAPS && !stormOn()) storm();
    if (taps.n >= AVALANCHE_TAPS) { taps.n = 0; avalanche(); }
  });

  /* ----- три тапа по надписи под таймером ----- */
  const title = $('#waitText');
  let knocks = { n: 0, t: 0 };
  title.addEventListener('pointerdown', e => {
    if (ready()) return;
    const now = performance.now();
    knocks = { n: now - knocks.t < TITLE_GAP ? knocks.n + 1 : 1, t: now };
    if (!calm) title.animate([{ transform: 'scale(1)' }, { transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    if (knocks.n < 3) return;
    knocks.n = 0;
    FX.burst(e.clientX, e.clientY, 30);
    H.notify('success');
    Sound.play('hearts');
    const text = state.knocked ? (state.lastTitle = pick(TITLE_EGG_RANDOM.filter(p => p !== state.lastTitle))) : TITLE_EGG_TEXT;
    state.knocked++; save();
    say(text, below(), STORM_LINE_MS);
    found('title');
  });

  /* ----- удержание пустого фона: мурчание ----- */
  let pet = null;
  function cancelPurr() {
    if (!pet) return;
    clearTimeout(pet.timer); pet = null;
  }
  scr.addEventListener('pointerdown', e => {
    cancelPurr();
    if (e.target.closest('#timer, #openIce, #waitText') || Avalanche.active()) return; // десятый тап уже обрушил лавину
    const x = e.clientX, y = e.clientY;
    pet = { id: e.pointerId, x, y, timer: setTimeout(() => {
      taps.n = 0;
      Purr.start(x, y);
      if (typeof Winter !== 'undefined') Winter.purr(); // зовёт котика под ёлку
      say(PURR_EGG_TEXT, y > innerHeight / 2 ? above() : below(), LINE_MS + 1000);
      found('purr');
    }, PURR_MS) };
  });
  addEventListener('pointermove', e => {
    if (pet && !Purr.active() && e.pointerId === pet.id && Math.hypot(e.clientX - pet.x, e.clientY - pet.y) > PRESS_SLOP) cancelPurr();
  }, { passive: true });
  ['pointerup', 'pointercancel'].forEach(ev => addEventListener(ev, e => {
    if (pet && e.pointerId === pet.id) { cancelPurr(); Purr.release(); }
  }));
  scr.addEventListener('contextmenu', e => e.preventDefault());

  /* ----- тряска: «снежный шар» -----
     Толчок — резкая разница соседних замеров (гравитация при вычитании уходит). Нужна серия толчков длиной
     не меньше секунды: поворот в руке даёт малую разницу, а «положила на стол» — один короткий всплеск. */
  const SHAKE_D = 15, SHAKE_GAP = 400, SHAKE_MS = 1000, SHAKE_N = 6, SAMPLE_MS = 50, GLOBE_MS = 9000;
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
    if (d < SHAKE_D || current !== 1 || stormOn() || (typeof Salute !== 'undefined' && Salute.busy())) return;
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
    cancelPress(); cancelPurr(); hideBadge(); hideLine(); motionStop(); Snow.stop(); Avalanche.stop(); Purr.stop();
    fxTimers.forEach(clearTimeout); fxTimers = [];
    clearTimeout(loveT); seps.forEach(s => s.classList.remove('love'));
    tiles.forEach(t => t.classList.remove('frost'));
    stormUntil = 0; taps.n = 0;
    FX.blizzard(0); Sound.stopBlizzard(0.3);
  }
  return { busy, stop, say, found, above, below, state, save, ready, night: () => found('night') };
})();
