'use strict';
/* ============ УТИЛИТЫ ============ */
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pick = a => a[Math.floor(Math.random() * a.length)];
const pad = n => String(n).padStart(2, '0');
const params = new URLSearchParams(location.search);
const TEST = params.get('test') === TEST_KEY;
if (TEST && params.has('still')) document.body.classList.add('notrans'); // только для скриншотов

/* ============ Telegram (безопасная обёртка) ============ */
const tg = (window.Telegram && window.Telegram.WebApp) || null;
const safe = fn => { try { return fn(); } catch (e) { return undefined; } };
// возможности Bot API зависят от версии клиента: не зовём неподдерживаемое (иначе SDK спамит предупреждениями в консоль)
const tgVer = v => !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(v));
const H = {
  impact: s => { if (tgVer('6.1')) safe(() => tg.HapticFeedback.impactOccurred(s)); },
  notify: t => { if (tgVer('6.1')) safe(() => tg.HapticFeedback.notificationOccurred(t)); },
  select: () => { if (tgVer('6.1')) safe(() => tg.HapticFeedback.selectionChanged()); }
};
function setChrome(color) {
  if (tgVer('6.1')) { safe(() => tg.setHeaderColor(color)); safe(() => tg.setBackgroundColor(color)); }
  if (tgVer('7.10')) safe(() => tg.setBottomBarColor(color));
}
safe(() => { tg.ready(); tg.expand(); if (tgVer('7.7')) tg.disableVerticalSwipes(); });
setChrome('#0d1117');

/* ============ Абсолютное время (по заголовку Date сервера) ============ */
const Clock = (() => {
  let base = null; // {server, perf}
  const isHttp = /^https?:$/.test(location.protocol);
  async function sync() {
    if (!isHttp) { base = { server: Date.now(), perf: performance.now() }; return true; }
    try {
      const t0 = performance.now();
      const r = await fetch(location.pathname + '?_=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
      const d = r.headers.get('Date');
      const t1 = performance.now();
      if (!d) throw 0;
      const s = new Date(d).getTime();
      if (isNaN(s)) throw 0;
      base = { server: s + (t1 - t0) / 2, perf: t1 };
      return true;
    } catch (e) { return false; }
  }
  const now = () => base ? base.server + (performance.now() - base.perf) : null;
  return { sync, now, ready: () => !!base };
})();

/* ============ Фон: светлячки и снежинки ============ */
const FX = (() => {
  const cv = $('#fx'), ctx = cv.getContext('2d');
  let W = 0, H_ = 0, dpr = 1, parts = [], sparks = [];
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H_ = innerHeight;
    cv.width = W * dpr; cv.height = H_ * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function mk() {
    const gold = Math.random() < .6;
    return { x: Math.random() * W, y: Math.random() * H_, r: 1 + Math.random() * 2.6,
      vx: (Math.random() - .5) * .18, vy: gold ? (Math.random() - .5) * .2 : .15 + Math.random() * .3,
      ph: Math.random() * 6.28, sp: .4 + Math.random() * .9, c: gold ? '255,214,140' : '170,210,255' };
  }
  function init() { resize(); parts = Array.from({ length: 46 }, mk); }
  function burst(x, y, n = 14) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = 1 + Math.random() * 3;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .6, life: 1, r: 1.5 + Math.random() * 2 });
    }
  }
  /* метель (пасхалка eggs.js): снежинки и золотые искры косым потоком; спрайты рисуются один раз */
  let storm = null; // {t0, dur, list}
  function sprite(draw) {
    const s = document.createElement('canvas'); s.width = s.height = 64;
    const x = s.getContext('2d'); x.translate(32, 32); draw(x); return s;
  }
  const flakeImg = sprite(x => {
    x.strokeStyle = 'rgba(232,244,255,.95)'; x.lineWidth = 3.5; x.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -27);
      x.moveTo(0, -15); x.lineTo(-7, -22); x.moveTo(0, -15); x.lineTo(7, -22); x.stroke();
      x.rotate(Math.PI / 3);
    }
  });
  const goldImg = sprite(x => {
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 32);
    g.addColorStop(0, 'rgba(255,248,220,1)'); g.addColorStop(.25, 'rgba(255,210,120,.8)'); g.addColorStop(1, 'rgba(255,180,80,0)');
    x.fillStyle = g; x.fillRect(-32, -32, 64, 64);
  });
  const glintImg = sprite(x => { // четырёхлучевая искра
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 12);
    g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(1, 'rgba(255,205,110,0)');
    x.fillStyle = g; x.fillRect(-12, -12, 24, 24);
    x.fillStyle = 'rgba(255,236,180,.95)';
    x.beginPath(); x.moveTo(0, -31);
    [[3, -3], [31, 0], [3, 3], [0, 31], [-3, 3], [-31, 0], [-3, -3]].forEach(([px, py]) => x.lineTo(px, py));
    x.fill();
  });
  // globe — «снежный шар»: снег взлетает снизу, кружится вихрем и медленно оседает, в нём поблёскивают искры
  function blizzard(ms, globe) {
    if (!ms) { storm = null; return; }
    const slow = still ? .25 : 1;
    storm = { t0: performance.now(), dur: ms, globe, list: Array.from({ length: still ? 80 : globe ? 680 : 620 }, (_, i) => {
      const gold = i % 5 === 0, z = .25 + Math.random() * .75; // z — «близость»: крупнее и быстрее
      const f = { gold, x: Math.random() * W * 1.6 - W * .6, y: Math.random() * H_ * 1.7 - H_ * 1.2,
        size: gold ? 6 + 14 * z : 4 + 20 * z * z, vx: (1.5 + 4 * z) * slow, vy: (3 + 7 * z) * slow,
        a: .45 + .55 * z, rot: Math.random() * 6.28, vr: (Math.random() - .5) * .06 * slow, ph: Math.random() * 6.28 };
      if (globe) {
        f.x = Math.random() * W; f.y = H_ * (.45 + Math.random() * .65); f.vx = (Math.random() - .5) * 8 * slow; f.vy = -(3 + Math.random() * 13) * slow;
        if (i % 11 === 1) { f.glint = true; f.size = 10 + 18 * z; }
      }
      return f;
    }) };
  }
  function drawStorm(t, dt) {
    const age = t - storm.t0;
    if (age >= storm.dur) { storm = null; return; }
    const env = Math.max(0, Math.min(1, age / 350, (storm.dur - age) / (storm.globe ? 2000 : 900))); // плавно налетает и стихает
    const swirl = storm.globe && !still ? Math.max(0, 1 - age / (storm.dur * .8)) : 0; // сила вихря, постепенно гаснет
    for (const f of storm.list) {
      f.x += (f.vx + Math.sin(t / 310 + f.ph) * .9) * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
      if (storm.globe) { // взлёт гаснет, дальше снег кружится и оседает
        const drag = Math.pow(.965, dt);
        f.vx = f.vx * drag + Math.sin(t / 600 + f.ph) * .07 * dt;
        f.vy = f.vy * drag + .05 * f.a * (1 - .8 * swirl) * dt;
        const dx = f.x - W / 2, dy = f.y - H_ / 2, r = Math.hypot(dx, dy) || 1, push = .2 * swirl * f.a * dt;
        f.vx += -dy / r * push - dx * .00012 * swirl * dt; // по кругу и чуть к центру
        f.vy += dx / r * push - dy * .00012 * swirl * dt;
      } else if (f.y > H_ + 20) { f.y = -20; f.x = Math.random() * W * 1.6 - W * .6; }
      // искра большую часть времени едва видна и коротко вспыхивает
      const shine = f.glint ? .08 + .92 * Math.pow(Math.max(0, Math.sin(t / 260 + f.ph * 3)), 6) : f.gold ? .65 + .35 * Math.sin(t / 110 + f.ph) : 1;
      ctx.globalAlpha = env * (f.glint ? 1 : f.a) * shine;
      ctx.save(); ctx.translate(f.x, f.y); if (!f.glint) ctx.rotate(f.rot);
      ctx.drawImage(f.glint ? glintImg : f.gold ? goldImg : flakeImg, -f.size / 2, -f.size / 2, f.size, f.size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  /* «особенный» огонёк (firefly.js): один из золотых светится ярче, пульсирует и летает внутри свободной области box */
  let glow = null; // {p, box, t0}
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function lure(box) {
    if (!box) { glow = null; return; }
    if (glow) { glow.box = box; return; }
    const p = parts.find(q => q.c === '255,214,140') || parts[0];
    glow = { p, box, t0: performance.now() };
  }
  // экранные координаты особенного огонька (с учётом сдвига параллакса)
  function lurePos() {
    if (!glow) return null;
    const r = cv.getBoundingClientRect();
    return { x: glow.p.x + r.left, y: glow.p.y + r.top };
  }
  function drawGlow(t, dt) {
    const p = glow.p, b = glow.box, s = still ? 0 : t / 1000;
    // плавно летит к точке, которая сама неспешно гуляет по области
    const tx = (b.x0 + b.x1) / 2 + Math.sin(s * .42) * (b.x1 - b.x0) / 2;
    const ty = (b.y0 + b.y1) / 2 + Math.sin(s * .67 + 1) * (b.y1 - b.y0) / 2;
    const k = Math.min(1, .025 * dt);
    p.x += (tx - p.x) * k; p.y += (ty - p.y) * k;
    const pulse = still ? .5 : .5 + .5 * Math.sin(t / 420);
    const show = Math.min(1, Math.max(0, (t - glow.t0) / 1500)); // разгорается постепенно
    const R = 24 + 10 * pulse;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
    g.addColorStop(0, `rgba(255,246,214,${(.8 + .2 * pulse) * show})`);
    g.addColorStop(.18, `rgba(255,218,135,${(.55 + .25 * pulse) * show})`);
    g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 6.28); ctx.fill();
  }
  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (document.body.classList.contains('paper') && !sparks.length) { ctx.clearRect(0, 0, W, H_); return; }
    const dt = Math.min((t - last) / 16.7 || 1, 3); last = t;
    ctx.clearRect(0, 0, W, H_);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of document.body.classList.contains('winter') ? [] : parts) { // на зимней поляне вместо них снег
      if (glow && p === glow.p) continue; // особенный рисуется отдельно
      p.x += (p.vx + Math.sin(t / 2000 * p.sp + p.ph) * .12) * dt;
      p.y += p.vy * dt;
      if (p.y > H_ + 10) { p.y = -10; p.x = Math.random() * W; }
      if (p.y < -10) p.y = H_ + 10;
      if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10;
      const a = .35 + .35 * Math.sin(t / 900 * p.sp + p.ph);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
      g.addColorStop(0, `rgba(${p.c},${a})`); g.addColorStop(1, `rgba(${p.c},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 5, 0, 6.28); ctx.fill();
    }
    if (glow) drawGlow(t, dt);
    if (storm) drawStorm(t, dt);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += .05 * dt; s.life -= .02 * dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 4);
      g.addColorStop(0, `rgba(255,236,190,${s.life})`); g.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 4, 0, 6.28); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  addEventListener('resize', resize);
  init(); requestAnimationFrame(frame);
  // метель не обрывается, а стихает за ms
  const calmStorm = ms => { if (storm) storm.dur = Math.min(storm.dur, performance.now() - storm.t0 + ms); };
  return { burst, lure, lurePos, blizzard, calmStorm };
})();

/* ============ Параллакс фона: 4 слоя с разной амплитудой, сглаживание gsap.quickTo ============
   pointermove (десктоп/палец) + deviceorientation (наклон телефона). Слои: небо #bg → звёзды #stars → туман #fog → светлячки #fx */
const Parallax = (() => {
  if (!window.gsap || matchMedia('(prefers-reduced-motion: reduce)').matches) return {};
  const L = [['#bg', 5], ['#stars', 12], ['#fog', 22], ['#fx', 34]].map(([s, a]) => {
    const el = $(s); return { a, x: gsap.quickTo(el, 'x', { duration: 1.4, ease: 'power3.out' }), y: gsap.quickTo(el, 'y', { duration: 1.4, ease: 'power3.out' }) };
  });
  const move = (nx, ny) => L.forEach(l => { l.x(-nx * l.a); l.y(-ny * l.a); }); // nx, ny ∈ [-1, 1]
  addEventListener('pointermove', e => move(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });
  addEventListener('deviceorientation', e => {
    if (e.gamma == null || e.beta == null) return;
    move(Math.max(-1, Math.min(1, e.gamma / 30)), Math.max(-1, Math.min(1, (e.beta - 45) / 30)));
  }, { passive: true });
  return {};
})();

/* ============ Звук: см. sound.js (const Sound) ============ */

/* ============ Экраны ============ */
const screens = { 1: '#s-wait', 2: '#s-ice', 3: '#s-dice', 4: '#s-env', 5: '#s-letter' };
let current = 0;
function show(n) {
  current = n;
  if (n !== 1) Eggs.stop();
  // фоновой музыки нет: звуки — только эффекты (sound.js)
  for (const k in screens) $(screens[k]).classList.toggle('active', +k === n);
  if (n < 5) { document.body.classList.remove('paper'); setChrome('#0d1117'); }
  else { document.body.classList.add('paper'); setChrome('#FAF7F2'); }
  if (n === 2) Ice.reset();
  if (n === 3) Dice.reset();
  if (n === 4) Env.reset();
  if (n === 5) Letter.reset();
  if (!TEST && n >= 2 && n <= 4) safe(() => localStorage.setItem('k_stage', String(n)));
}
// уведомление в стиле подсказки от снежинки (Eggs.say): слова всплывают по очереди, потом тают вверх
function hideToast() { clearTimeout(toast._t); $('#toast').classList.remove('show'); }
function toast(text) {
  const t = $('#toast'), k = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
  clearTimeout(toast._t);
  t.textContent = '';
  t.classList.add('show');
  text.split(/ +/).forEach((w, i) => {
    const s = document.createElement('span'); s.textContent = w;
    if (i) t.appendChild(document.createTextNode(' '));
    t.appendChild(s);
    s.animate([
      { opacity: 0, transform: `translateY(${22 * k}px) scale(${1 - .12 * k})` }, { opacity: 1, transform: 'translateY(0) scale(1)' }
    ], { duration: 700, delay: i * 70, easing: 'cubic-bezier(.2,1.4,.4,1)', fill: 'backwards' });
  });
  toast._t = setTimeout(hideToast, 2600);
}

/* ============ Искра по контуру кнопки «Открыть» ============ */
const Spark = (() => {
  const cv = $('#openSpark'), ctx = cv.getContext('2d');
  const W = 268, Hc = 108, R = 29.5, X = 24.5, Y = 24.5, S = 219 - 2 * R; // S — прямой участок
  const ARC = Math.PI * R, LEN = 2 * S + 2 * ARC, LOOP_MS = 3800, TAIL = 96, N = 48;
  let raf = 0, embers = [], last = 0;
  // точка на контуре-«таблетке» по пройденной длине (по часовой стрелке)
  function at(d) {
    d = ((d % LEN) + LEN) % LEN;
    if (d < S) return [X + R + d, Y];
    d -= S;
    if (d < ARC) { const a = d / R - Math.PI / 2; return [X + R + S + Math.cos(a) * R, Y + R + Math.sin(a) * R]; }
    d -= ARC;
    if (d < S) return [X + R + S - d, Y + 2 * R];
    const a = (d - S) / R + Math.PI / 2;
    return [X + R + Math.cos(a) * R, Y + R + Math.sin(a) * R];
  }
  function glow(x, y, r, rgb, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill();
  }
  function frame(t) {
    if (current !== 1) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    const dt = Math.min((t - last) / 16.7 || 1, 3); last = t;
    const head = (t % LOOP_MS) / LOOP_MS * LEN; // непрерывный цикл — линейно
    ctx.clearRect(0, 0, W, Hc);
    ctx.globalCompositeOperation = 'lighter';
    // хвост: короткие отрезки, которые тают и утончаются к концу
    for (let i = N - 1; i >= 0; i--) {
      const k = 1 - i / N, a = at(head - (i + 1) * TAIL / N), b = at(head - i * TAIL / N);
      ctx.strokeStyle = `rgba(255,${Math.round(170 + 70 * k)},${Math.round(90 + 130 * k)},${(k * k).toFixed(3)})`;
      ctx.lineWidth = .4 + 1.6 * k;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    const [x, y] = at(head), tw = .75 + .25 * Math.sin(t / 70) * Math.sin(t / 113); // мерцание
    glow(x, y, 16, '255,180,90', .5 * tw);
    glow(x, y, 6, '255,240,205', .95);
    ctx.lineWidth = .8; ctx.strokeStyle = `rgba(255,246,222,${.8 * tw})`; // лучики
    const l = 9 * tw;
    ctx.beginPath(); ctx.moveTo(x - l, y); ctx.lineTo(x + l, y); ctx.moveTo(x, y - l); ctx.lineTo(x, y + l); ctx.stroke();
    // отлетающие крупинки
    if (Math.random() < .22 * dt) embers.push({ x, y, vx: (Math.random() - .5) * .7, vy: (Math.random() - .5) * .7, life: 1 });
    embers = embers.filter(e => (e.life -= .025 * dt) > 0);
    for (const e of embers) { e.x += e.vx * dt; e.y += e.vy * dt; e.vy += .012 * dt; glow(e.x, e.y, 2.4, '255,220,150', e.life); }
    ctx.globalCompositeOperation = 'source-over';
  }
  function start() {
    if (raf || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = W * dpr; cv.height = Hc * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    embers = []; raf = requestAnimationFrame(frame);
  }
  return { start };
})();

/* ============ Экран 1: ожидание ============ */
const Wait = (() => {
  let target = new Date(OPEN_AT).getTime();
  let targetSet = false;
  let timer = null;
  function sub(left) {
    const d = left / 864e5;
    if (d > 3) return 'Придётся подождать';
    if (d > 1) return 'Осталось всего пару дней';
    if (d > 0.25) return 'Уже совсем скоро';
    if (left > 36e5) return 'Последние часы ожидания';
    return 'Терпение, ещё немного';
  }
  // ночь по Минску (UTC+3): с 00:00 до 06:00; &night — проверка в тестовом режиме
  const isNight = n => (n + 3 * 36e5) % 864e5 < 6 * 36e5 || (TEST && params.has('night'));
  // фраза на ночь: все заходы одной ночи видят одну и ту же, следующей ночью — следующая по списку (по кругу)
  const nightMem = { day: 0, i: -1 };
  if (!TEST) safe(() => Object.assign(nightMem, JSON.parse(localStorage.getItem('k_night'))));
  function nightText(n) {
    const day = Math.floor((n + 3 * 36e5) / 864e5); // сутки по Минску
    if (nightMem.day !== day) {
      nightMem.day = day; nightMem.i++;
      if (!TEST) safe(() => localStorage.setItem('k_night', JSON.stringify(nightMem)));
    }
    return NIGHT_TEXTS[Math.max(0, nightMem.i) % NIGHT_TEXTS.length];
  }

  let opened = false, due = false;
  function finale() { // время пришло: не замораживаем стекло сразу, а показываем кнопку
    if (opened) return;
    opened = true;
    $('#waitText').innerHTML = 'Время пришло ✨<br>Проверим?';
    $('#waitSub').textContent = '';
    $('#waitSub').classList.remove('night');
    $('#s-wait').classList.add('ready');
    Spark.start();
    H.notify('success');
  }
  /* салют: один раз за эту дату — в полночь или, если SALUTE_IF_LATE, при первом заходе после неё.
     Досмотренным считается только до конца: закрыла посередине — в следующий раз покажется снова */
  const testRun = DEBUG_WAIT_SEC > 0 || TEST;
  async function ready() {
    if (opened || due) return;
    due = true;
    const late = Clock.now() - target > 60000;
    const seen = !testRun && safe(() => localStorage.getItem('k_salute')) === OPEN_AT;
    if (seen || (late && !SALUTE_IF_LATE) || current !== 1) { finale(); return; }
    await salute();
    if (!testRun) safe(() => localStorage.setItem('k_salute', OPEN_AT));
    finale();
  }
  let saluting = false;
  async function salute() {
    if (saluting) return;
    saluting = true;
    Eggs.stop(); Firefly.stop();
    document.body.classList.add('salute');
    Stats.send('🎆 Смотрит новогодний салют');
    await Salute.play({
      launch: rise => Sound.play('rocket', rise),
      burst: kind => { Sound.play('burst', kind); H.impact(kind === 'grand' ? 'heavy' : 'medium'); }
    });
    document.body.classList.remove('salute');
    saluting = false;
  }
  let lastBuzz = 0;
  function tick() {
    if (opened || due) return;
    const n = Clock.now();
    if (n === null) { $('#waitSub').textContent = 'Нужен интернет, чтобы свериться с часами ✨'; return; }
    if (DEBUG_WAIT_SEC > 0 && !targetSet) { target = n + DEBUG_WAIT_SEC * 1000; targetSet = true; } // тестовый таймер от запуска
    const left = target - n;
    if (left <= 0) { clearInterval(timer); ready(); return; }
    const s = Math.ceil(left / 1000);
    $('#t-d').textContent = pad(Math.floor(s / 86400));
    $('#t-h').textContent = pad(Math.floor(s % 86400 / 3600));
    $('#t-m').textContent = pad(Math.floor(s % 3600 / 60));
    $('#t-s').textContent = pad(s % 60);
    const night = isNight(n);
    if (!night) $('#waitSub').textContent = sub(left);
    else if (current === 1 && !document.hidden) $('#waitSub').textContent = nightText(n); // пока экран не виден, фразу не тратим
    $('#waitSub').classList.toggle('night', night);
    if (night && current === 1) Eggs.night();
    // последние 10 секунд: толчок каждую секунду, на последних трёх сильнее
    if (s <= 10 && s !== lastBuzz) { lastBuzz = s; H.impact(s <= 3 ? 'heavy' : 'light'); }
  }
  function start() {
    show(1); tick();
    if (TEST && params.has('salute')) setTimeout(salute, 600);
    if (opened) return;
    timer = setInterval(() => {
      if (!Clock.ready()) Clock.sync().then(tick);
      tick();
    }, 500);
  }
  // вернулась в приложение после сна телефона — заново сверяем время
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !opened && !due) Clock.sync().then(tick); });
  $('#s-wait').addEventListener('pointerdown', e => {
    // на спящем котике искр нет: они закрывали бы его самого
    if (!(typeof Winter !== 'undefined' && Winter.onCat(e.clientX, e.clientY))) FX.burst(e.clientX, e.clientY, 16);
    H.impact('light'); Sound.play('tap');
  });
  $('#openIce').addEventListener('click', () => { if (!opened) return; H.impact('medium'); Sound.play('tap'); show(2); });
  return { start };
})();
