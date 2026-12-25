'use strict';
/* ============ Экран 1: зимняя поляна ============
   Слои одного холста: сияние → лес и дальние сугробы → мелкий снег → ёлка и огоньки → ближний сугроб →
   котик (cat.js) → снег чёткий и крупный размытый. Небо и звёзды остаются от общего фона.
   Тесты: &day=0..6 (вечер ёлки), &cat / &catwalk, &catpose=0..4, &aurora */
const Winter = (() => {
  const KEY = 'k_winter', REVEAL = 4500, IGNITE = 7000, HOUR = 36e5;
  const BACK_REVEAL = 2400, BACK_IGNITE = 3200, TREE_WAIT = 500; // повторный заход: короче, но не рывком
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas'); cv.id = 'winter'; cv.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(cv, $('#fx'));
  const ctx = cv.getContext('2d');
  const state = { lit: 0, tree: 0, cat: 0, auroraAt: 0, night: 0, nights: 0 };
  if (!TEST) safe(() => Object.assign(state, JSON.parse(localStorage.getItem(KEY))));
  const save = () => { if (!TEST) safe(() => localStorage.setItem(KEY, JSON.stringify(state))); };

  const clamp = x => Math.max(0, Math.min(1, x));
  const out3 = t => 1 - Math.pow(1 - clamp(t), 3);
  const seeded = a => () => { // один и тот же рисунок ёлки и огоньков при каждом заходе
    a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };

  let W = 0, Hh = 0, dpr = 1, geo = null, back = null, front = null, tree = null, lights = [], flakes = [];
  let raf = 0, last = 0, treeT = 0, litFrom = 0, litT = 0, snowK = 1, auroraK = 0, watched = 0;
  let reveal = REVEAL, ignite = IGNITE, drawn = 0;
  const instant = TEST && params.has('still'); // для скриншотов: всё сразу на месте
  const auroraAfter = 60000 + Math.random() * 30000;

  function sheet(w, h) {
    const c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [c, x];
  }
  const dot = (rgb, stops) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    stops.forEach(([at, a]) => g.addColorStop(at, `rgba(${rgb},${a})`));
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return c;
  };
  const bulb = dot('255,228,170', [[0, 1], [.14, .95], [.3, .3], [1, 0]]);
  const core = dot('255,253,240', [[0, 1], [.55, .95], [1, 0]]);
  const sharp = dot('232,242,255', [[0, 1], [.5, .85], [1, 0]]);
  const soft = dot('215,232,255', [[0, .8], [.35, .5], [1, 0]]);

  /* ---------- время ---------- */
  const now = () => (Clock.ready() ? Clock.now() : null);
  function evening() { // номер вечера с появления ёлки: −1 — ещё рано
    if (TEST && params.has('day')) return +params.get('day');
    const n = now();
    if (n === null) return -1;
    const d = Math.floor((n - Date.parse(TREE_FROM)) / 864e5);
    return d < 0 ? -1 : Math.min(d, TREE_LIGHTS.length - 1);
  }

  /* ---------- размеры ---------- */
  function measure() {
    W = innerWidth; Hh = innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = Hh * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sub = $('#waitSub'), safeB = Math.max(0, parseFloat(getComputedStyle($('#s-wait')).paddingBottom) - 28 || 0);
    const base = Hh - safeB - Math.max(30, Hh * .048);
    const top = Math.max(sub.offsetTop + sub.offsetHeight + 26, Hh * .44);
    const h = Math.max(200, Math.min(base - top, Hh * .52, W * .9 / .72));
    geo = { base, h, half: h * .36, cx: W * .53, top: base - h };
    [back, front] = Scenery.ground(W, Hh, geo, sheet, seeded(7));
    tree = Scenery.tree(geo, sheet, seeded(2027));
    lights = Scenery.lights(geo, TREE_LIGHTS[TREE_LIGHTS.length - 1], seeded(31));
    flakes = Array.from({ length: calm ? 60 : 170 }, (_, i) => {
      const layer = i < 100 ? 0 : i < 155 ? 1 : 2; // дальний, средний, ближний в блюре
      return { layer, x: Math.random() * W, y: Math.random() * Hh, ph: Math.random() * 6.28,
        r: [.9 + Math.random() * .8, 1.8 + Math.random() * 1.4, 6 + Math.random() * 9][layer],
        v: [.25, .55, 1][layer] * (.8 + Math.random() * .5), a: [.5, .85, .3][layer] };
    });
  }

  /* ---------- сияние: тихо, без звука, снег на это время стихает ---------- */
  function auroraOn(n) {
    if (TEST && params.has('aurora')) return true;
    if (n === null) return false;
    const len = AURORA_MIN * 6e4, forced = Date.parse(AURORA_AT);
    if (n >= forced && n < forced + len) return true; // ручной запуск из config.js
    if (n >= state.auroraAt && n < state.auroraAt + len) return true; // уже идёт: продолжается и после перезахода
    const hour = Math.floor((n + 3 * HOUR) / HOUR) % 24, night = Math.floor((n + 3 * HOUR - 12 * HOUR) / 864e5);
    if (!(hour >= AURORA_HOURS[0] || hour < AURORA_HOURS[1]) || watched < auroraAfter) return false;
    if (state.night !== night) { state.night = night; state.nights = 0; }
    if (state.nights >= AURORA_PER_NIGHT || n - state.auroraAt < len + HOUR) return false;
    state.nights++; state.auroraAt = n; save();
    Stats.send('🌌 Над ёлкой появилось северное сияние');
    return true;
  }
  const HUES = ['70,235,165', '80,205,225', '150,130,255'];
  const curtains = HUES.map(rgb => { // яркий низ, высокий прозрачный верх
    const c = document.createElement('canvas'); c.width = 1; c.height = 512; // высокий: растяжение по вертикали небольшое
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    // мягкость заложена в самом градиенте (без острого пика внизу), а не в растяжении картинки
    [[0, 0], [.3, .08], [.6, .35], [.74, .72], [.82, .94], [.86, .98], [.9, .82], [.95, .35], [1, 0]]
      .forEach(([at, a]) => g.addColorStop(at, `rgba(${rgb},${a})`));
    x.fillStyle = g; x.fillRect(0, 0, 1, 512);
    return c;
  });
  // сияние рисуется прямо на основном холсте полосками по 1 пикселю, без растягивания картинки:
  // iPhone плохо сглаживает растяжение, и на наклонах волны видна лесенка (ctx.filter в iOS нет)
  function drawAurora(t) {
    if (auroraK < .01) return;
    const s = calm ? 0 : t;
    [[.34, .3, .34, 90, 2600, 0], [.27, .22, .26, 62, -2100, 2.1], [.46, .24, .2, 120, 3400, 4.4]].forEach(([y, hh, a, f, sp, ph], n) => {
      for (let x = 0; x < W; x++) { // столбцы встык: нахлёст давал бы линии
        const u = x / f + ph, bottom = Hh * y + Math.sin(u + s / sp) * 30 + Math.sin(u * 2.3 - s / 1900) * 14;
        const h = Hh * hh * (.7 + .3 * Math.sin(u * 1.7 + s / 1500));
        const fold = .82 + .18 * Math.sin(x / 38 + ph * 3 + Math.sin(x / 70 - s / 1800) * 2); // широкие складки
        ctx.globalAlpha = a * auroraK * fold;
        ctx.drawImage(curtains[n], x, bottom - h, 1, h);
      }
    });
    ctx.globalAlpha = 1;
  }

  function drawSnow(t, dt, layers) {
    for (const f of flakes) {
      if (!layers.includes(f.layer)) continue;
      const k = calm ? .15 : 1;
      f.y += f.v * dt * k; f.x += (Math.sin(t / 1400 + f.ph) * .25 + .08) * f.v * dt * k;
      if (f.y > Hh + f.r) { f.y = -f.r; f.x = Math.random() * W; }
      if (f.x > W + f.r) f.x = -f.r;
      ctx.globalAlpha = f.a * snowK;
      ctx.drawImage(f.layer === 2 ? soft : sharp, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- ёлка: проступает из дымки, огоньки загораются по одному ---------- */
  function drawTree(t, ev) {
    if (ev < 0) return;
    const target = TREE_LIGHTS[ev];
    if (!treeT) {
      const seen = !!state.tree, fresh = seen && state.lit < target; // fresh — с прошлого захода прибавились огоньки
      reveal = seen ? BACK_REVEAL : REVEAL; ignite = seen && !fresh ? BACK_IGNITE : IGNITE;
      treeT = t + TREE_WAIT; litFrom = fresh ? state.lit : 0; litT = treeT + (seen ? 800 : 2000);
      if (instant) { treeT = t - reveal; litT = t - ignite; }
      if (!seen) Stats.send('🎄 Увидела, как появилась ёлка');
      state.tree = 1; state.lit = target; save();
    }
    if (state.lit !== target) { litFrom = state.lit; litT = t; ignite = IGNITE; state.lit = target; save(); } // наступил новый вечер
    const a = out3((t - treeT) / reveal), rise = (1 - a) * 18;
    ctx.globalAlpha = a;
    ctx.drawImage(tree, geo.cx - tree.width / dpr / 2, geo.top - 20 + rise, tree.width / dpr, tree.height / dpr);
    const lit = litFrom + (target - litFrom) * clamp((t - litT) / ignite);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < lit && i < lights.length; i++) {
      const l = lights[i], tw = calm ? 1 : .78 + .22 * Math.sin(t / l.sp + l.ph), r = l.r * (.9 + .15 * tw);
      ctx.globalAlpha = a * tw * clamp((lit - i) * .5);
      ctx.drawImage(bulb, l.x - r * 3.4, l.y - r * 3.4 + rise, r * 6.8, r * 6.8);
      ctx.drawImage(core, l.x - r, l.y - r + rise, r * 2, r * 2);
    }
    if (ev === TREE_LIGHTS.length - 1) { // последний вечер: тёплая макушка
      ctx.globalAlpha = a * (.8 + .2 * Math.sin(t / 600));
      ctx.drawImage(bulb, geo.cx - 34, geo.top - 34 + rise, 68, 68);
      ctx.drawImage(core, geo.cx - 4, geo.top - 4 + rise, 8, 8);
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - last < 30) return; // 30 кадров в секунду хватает и бережёт батарею
    const ms = Math.min(t - last, 100), dt = ms / 16.7; last = t;
    if (current === 1) watched += ms;
    const sky = auroraOn(now());
    auroraK += ((sky ? 1 : 0) - auroraK) * Math.min(1, ms / 2500);
    snowK += ((sky ? 0 : 1) - snowK) * Math.min(1, ms / 2500);
    ctx.clearRect(0, 0, W, Hh);
    drawAurora(t);
    ctx.drawImage(back, 0, 0, W, Hh);
    drawSnow(t, dt, [0]);
    drawTree(t, evening());
    ctx.drawImage(front, 0, 0, W, Hh);
    Cat.draw(ctx, t, ms, geo, state, save);
    drawSnow(t, dt, [1, 2]);
    // проявляем холст, только когда кадр уже нарисован: иначе тяжёлая первая отрисовка «съедает» переход
    if (drawn < 2 && ++drawn === 2) cv.classList.add('on');
  }
  // зима живёт только на экране таймера
  setInterval(() => {
    const on = current === 1;
    if (current) document.body.classList.toggle('winter', on); // пока экран не выбран (сверяем время), раскладку не трогаем
    if (on && !raf) { if (!geo || W !== innerWidth || Hh !== innerHeight) measure(); last = performance.now(); raf = requestAnimationFrame(frame); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; drawn = 0; cv.classList.remove('on'); }
  }, 200);
  $('#s-wait').addEventListener('pointerdown', e => { if (!e.target.closest('#timer, #openIce, #waitText')) Cat.tap(e.clientX, e.clientY); });
  addEventListener('resize', () => { if (geo) measure(); });
  document.fonts && document.fonts.ready.then(() => { if (geo) measure(); });
  return { purr: () => Cat.purr(state, save, evening() >= 0), onCat: Cat.onCat, state };
})();
