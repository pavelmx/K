'use strict';
/* ============ Экран 1: режим мурчания (пасхалка «подержать котёнка») ============
   Тёплое золотое свечение в точке касания и вибрация волнами «вдох — выдох».
   Мурчит, пока держат палец (не меньше MIN_MS и не дольше MAX_MS). */
const Purr = (() => {
  const MIN_MS = 4200, MAX_MS = 15000, PAUSE = 150, FADE = 900;
  // вдох короче и плотнее, выдох длиннее и мягче: длина, частота «тр-тр» (Гц), громкость, толчок и шаг вибрации
  const BREATHS = [
    { len: 1100, rate: 27, vol: .8, strength: 'light', step: 55 },
    { len: 1550, rate: 23, vol: 1, strength: 'soft', step: 65 }
  ];
  // границы вдохов и выдохов в записи sounds/purr.wav, мс: по ним идут вибрация и свечение
  const MARKS = [0, 920, 1700, 2720, 3560, 4600, 5460, 6420, 7340, 8400, 9270];
  const LOOP = MARKS[MARKS.length - 1], CYCLE = LOOP / (MARKS.length - 1) * 2;
  const scr = $('#s-wait');
  let el = null, timers = [], born = 0, held = false, phase = 0;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function stop() {
    timers.forEach(clearTimeout); timers = [];
    Sound.purrStop();
    if (el) el.remove();
    el = null; held = false;
  }
  function fade() {
    const node = el;
    node.classList.add('out');
    Sound.purrStop(FADE / 1000);
    later(stop, FADE);
  }
  const over = () => { const age = performance.now() - born; return (!held && age >= MIN_MS) || age >= MAX_MS; };
  const buzz = (len, strength, step) => { for (let t = 0; t < len; t += step) later(() => H.impact(strength), t); };
  // запись играет петлёй сама, здесь — только вибрация в такт и проверка, не пора ли затихать
  function follow(i) {
    if (over()) { fade(); return; }
    const k = i % (MARKS.length - 1), len = MARKS[k + 1] - MARKS[k], b = BREATHS[k % 2];
    buzz(len - 90, b.strength, b.step);
    later(() => follow(i + 1), len);
  }
  function breath() {
    if (over()) { fade(); return; }
    const b = BREATHS[phase++ % 2];
    buzz(b.len, b.strength, b.step);
    Sound.play('purr', { len: b.len / 1000, rate: b.rate, vol: b.vol }); // звук считает в секундах
    later(breath, b.len + PAUSE);
  }
  function start(x, y) {
    stop();
    el = document.createElement('div'); el.id = 'purrGlow'; el.setAttribute('aria-hidden', 'true');
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.innerHTML = '<i></i><b></b><b></b><b></b>';
    scr.appendChild(el);
    born = performance.now(); held = true; phase = 0;
    if (Sound.purrStart()) { el.style.setProperty('--br', CYCLE / 1000 + 's'); follow(0); }
    else breath();
  }
  const release = () => { held = false; };
  return { start, stop, release, active: () => !!el };
})();
