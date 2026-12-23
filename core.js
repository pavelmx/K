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
  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (document.body.classList.contains('paper') && !sparks.length) { ctx.clearRect(0, 0, W, H_); return; }
    const dt = Math.min((t - last) / 16.7 || 1, 3); last = t;
    ctx.clearRect(0, 0, W, H_);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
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
  return { burst };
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
function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ============ Экран 1: ожидание ============ */
const Wait = (() => {
  let target = new Date(OPEN_AT).getTime();
  let targetSet = false;
  let timer = null;
  function sub(left) {
    const d = left / 864e5;
    if (d > 3) return 'Ещё немного, и начнётся что-то особенное';
    if (d > 1) return 'Осталось всего пару дней';
    if (d > 0.25) return 'Уже совсем скоро ✨';
    if (left > 36e5) return 'Последние часы ожидания';
    return 'Ещё чуть-чуть...';
  }
  let opened = false;
  function ready() { // время пришло: не замораживаем стекло сразу, а показываем кнопку
    if (opened) return;
    opened = true;
    $('#waitText').innerHTML = 'Время пришло ✨<br>Лёд ждёт твоего тепла';
    $('#waitSub').textContent = '';
    $('#s-wait').classList.add('ready');
    H.notify('success');
  }
  let lastBuzz = 0;
  function tick() {
    if (opened) return;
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
    $('#waitSub').textContent = sub(left);
    // последние 10 секунд: толчок каждую секунду, на последних трёх сильнее
    if (s <= 10 && s !== lastBuzz) { lastBuzz = s; H.impact(s <= 3 ? 'heavy' : 'light'); }
  }
  function start() {
    show(1); tick();
    if (opened) return;
    timer = setInterval(() => {
      if (!Clock.ready()) Clock.sync().then(tick);
      tick();
    }, 500);
  }
  $('#s-wait').addEventListener('pointerdown', e => {
    FX.burst(e.clientX, e.clientY, 16); H.impact('light'); Sound.play('tap');
  });
  $('#openIce').addEventListener('click', () => { if (!opened) return; H.impact('medium'); Sound.play('tap'); show(2); });
  return { start };
})();
