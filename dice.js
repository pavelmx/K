'use strict';
/* ============ Экран 3: кубик ============ */
const Dice = (() => {
  const scene = $('#scene'), msg = $('#diceMsg'), btn = $('#rollBtn'), openBtn = $('#openBtn'), hintEl = $('#shakeHint');
  const shadow = $('#tshadow'), title = $('#diceTitle'), halo = $('#halo');
  /* Физика подброса: [мс, смещение Y (px), scaleX, scaleY, easing до следующей точки]
     замах (сжатие) → подлёт с приближением к камере → падение → 3 затухающих отскока */
  const OUT = 'cubic-bezier(.2,.6,.35,1)', IN = 'cubic-bezier(.5,0,.9,.55)';
  const THROW_MS = 2250, LAND1 = 1320;
  const PTS = [
    [0,    0,    1,    1,    'ease-in-out'],
    [220,  6,    1.07, .88,  OUT],   // замах
    [820,  -190, 1.5,  1.5,  IN],    // верхняя точка: ближе к камере
    [1320, 5,    1.16, .82,  OUT],   // удар о «стол»
    [1600, -54,  1.04, 1.04, IN],    // отскок 1
    [1850, 3,    1.08, .92,  OUT],
    [1960, -22,  1.02, 1.02, IN],    // отскок 2
    [2060, 2,    1.04, .96,  OUT],
    [2130, -8,   1,    1,    IN],    // отскок 3
    [2200, 0,    1.02, .98,  'ease-out'],
    [2250, 0,    1,    1]
  ];
  const LANDINGS = [[1320, 'heavy'], [1850, 'medium'], [2060, 'light'], [2200, 'soft']]; // вибрация синхронно с ударами
  let timers = [], flying = false;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  function throwCube() {
    const kf = PTS.map(p => ({ offset: p[0] / THROW_MS, easing: p[4] || 'linear',
      transform: `translateY(${p[1]}px) scale(${p[2]},${p[3]})` }));
    const sk = PTS.map(p => { const k = 1 / (1 + Math.max(0, -p[1]) / 120);
      return { offset: p[0] / THROW_MS, easing: p[4] || 'linear', opacity: .9 * k, transform: `scale(${k * (1 + (p[2] - 1) * .5)},${k})` }; });
    if (scene.animate) { scene.animate(kf, { duration: THROW_MS }); shadow.animate(sk, { duration: THROW_MS }); }
    for (let t = 260; t < LAND1 - 100; t += 140) later(() => H.impact('light'), t); // дребезг в полёте
    LANDINGS.forEach(([t, s]) => later(() => H.impact(s), t));
  }
  const ROT = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }; // [rx, ry]
  let rx = 0, ry = 0, step = 0, busy = false, plan = [];
  // два случайных разных числа (кроме выигрышного), третьим — выигрышное
  function makePlan() {
    const rest = [1, 2, 3, 4, 5, 6].filter(n => n !== DICE_WIN);
    const first = pick(rest);
    return [first, pick(rest.filter(n => n !== first)), DICE_WIN];
  }
  /* ----- поза кубика: твины с нелинейной кривой + лёгкое шевеление в простое ----- */
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TILT = { x: -20, y: 26, s: 1 };
  const pose = { x: 0, y: 0, tx: TILT.x, ty: TILT.y, s: 1, gold: 0, idle: 0 };
  const out3 = t => 1 - Math.pow(1 - t, 3);
  let tweens = [], raf = 0, goldAt = 0;
  function tween(to, dur, delay = 0) {
    tweens = tweens.filter(w => !Object.keys(to).some(k => k in w.to));
    tweens.push({ to, from: null, t0: performance.now() + delay, dur });
  }
  function render(now) {
    raf = current === 3 ? requestAnimationFrame(render) : 0;
    tweens = tweens.filter(w => {
      if (now < w.t0) return true;
      if (!w.from) { w.from = {}; for (const k in w.to) w.from[k] = pose[k]; }
      const t = Math.min(1, (now - w.t0) / w.dur);
      for (const k in w.to) pose[k] = w.from[k] + (w.to[k] - w.from[k]) * out3(t);
      return t < 1;
    });
    // «дыхание», как у конверта; перед броском плавно затухает
    pose.idle += ((busy || calm ? 0 : 1) - pose.idle) * .05;
    const win = scene.classList.contains('gold'), k = pose.idle, w = now / 1000 * Math.PI / 2; // период 4 с
    Cube.el.style.translate = `0px ${((win && !calm ? 1 : k) * 5 * Math.sin(w)).toFixed(2)}px`;
    const sway = win ? 0 : k; // выпавшая шестёрка смотрит строго в камеру
    const m = Cube.rot(Cube.rot(new DOMMatrix(), pose.tx + sway * 3 * Math.sin(w * .8 + 1), pose.ty + sway * 7 * Math.sin(w * .6)), pose.x, pose.y);
    Cube.draw(m, pose.s, pose.gold, win ? -160 + 320 * Math.min(1, Math.max(0, (now - goldAt - 350) / 1500)) : -999);
  }
  /* появление экрана: вопрос → кубик влетает снизу → кнопка и подсказка */
  function intro() {
    const appear = (el, delay, dur, dy, blur) => el.animate && el.animate(
      [{ opacity: 0, transform: `translateY(${dy}px)`, filter: `blur(${blur}px)`, offset: 0 }],
      { duration: dur, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    appear(title, 250, 1000, 28, 8);
    appear(btn, 1750, 800, 26, 0);
    appear(hintEl, 2000, 800, 12, 0);
    const FLY = 750, DUR = 1150;
    if (calm || !scene.animate) { appear(scene, FLY, 800, 0, 0); return; }
    busy = true;
    const from = innerHeight - scene.getBoundingClientRect().top + 90; // из-за нижнего края экрана
    scene.animate([
      { transform: `translateY(${from}px) scale(1.5)`, easing: 'cubic-bezier(.16,.7,.3,1)' },
      { transform: 'translateY(-22px) scale(1.08)', offset: .62, easing: 'cubic-bezier(.5,0,.9,.55)' },
      { transform: 'translateY(4px) scale(1.08,.9)', offset: .82, easing: 'cubic-bezier(.2,.6,.35,1)' },
      { transform: 'translateY(-9px) scale(1)', offset: .91, easing: 'cubic-bezier(.5,0,.9,.55)' },
      { transform: 'translateY(0) scale(1)' }
    ], { duration: DUR, delay: FLY, fill: 'backwards' });
    shadow.animate([{ opacity: 0, transform: 'scale(.2)' }, { opacity: 0, transform: 'scale(.3)', offset: .4 }, { opacity: .9, transform: 'scale(1)' }],
      { duration: DUR, delay: FLY, fill: 'backwards' });
    pose.x = -360; pose.y = -540; tween({ x: 0, y: 0 }, DUR, FLY);
    later(() => Sound.play('whoosh'), FLY);
    later(() => H.impact('medium'), FLY + DUR * .82);
    later(() => { busy = false; }, FLY + DUR);
  }
  function spin(face) {
    const [tx, ty] = ROT[face];
    const nx = Math.ceil((rx - tx) / 360) * 360 + tx + 720;
    const ny = Math.ceil((ry - ty) / 360) * 360 + ty + 1080;
    rx = nx; ry = ny;
    tween({ x: nx, y: ny }, LAND1); // вращение заканчивается к первому удару
  }
  async function roll() {
    if (busy || step >= plan.length) return;
    busy = true; btn.disabled = true;
    Stats.hit('roll');
    msg.style.opacity = 0;
    const face = plan[step];
    spin(face); Sound.play('roll', LANDINGS.slice(0, 3).map(l => l[0])); throwCube(); // 3 глухих стука — ровно в моменты ударов
    await sleep(THROW_MS + 40);
    const last = step === plan.length - 1;
    scene.classList.add('settled');
    if (last) { goldAt = performance.now(); tween({ tx: 0, ty: 0, s: 1.16, gold: 1 }, 1000); } else tween({ tx: -6, ty: 8, s: 1.12 }, 800);
    if (last) { H.notify('success'); scene.classList.add('gold'); FX.burst(innerWidth / 2, innerHeight * .4, 36); Sound.play('arpeggio'); }
    else H.impact('medium');
    msg.classList.toggle('win', last);
    msg.textContent = pick(DICE_MSG[step]); msg.style.opacity = 1;
    step++;
    if (last) {
      shakeStop(); hintEl.style.opacity = 0; btn.style.display = 'none';
      await sleep(1200);                 // через 1.2 с плавно показываем стеклянную кнопку, на конверт сами не переходим
      if (current === 3) openBtn.classList.add('show');
    } else { await sleep(600); scene.classList.remove('settled'); tween({ tx: TILT.x, ty: TILT.y, s: 1 }, 800); btn.disabled = false; busy = false; }
  }
  /* встряска телефона: Telegram Accelerometer (Bot API 8.0+), запасной вариант — devicemotion */
  let prev = null, lastShake = 0;
  function onAcc(x, y, z) {
    if (prev) {
      const d = Math.abs(x - prev[0]) + Math.abs(y - prev[1]) + Math.abs(z - prev[2]);
      const now = performance.now();
      if (d > 22 && now - lastShake > 1500 && !busy && current === 3) { lastShake = now; roll(); }
    }
    prev = [x, y, z];
  }
  const accTg = () => { const a = tg && tg.Accelerometer; if (a) onAcc(a.x, a.y, a.z); };
  const accDm = e => { const a = e.accelerationIncludingGravity; if (a) onAcc(a.x || 0, a.y || 0, a.z || 0); };
  let shakeOn = false;
  function shakeStart() {
    if (shakeOn) return; shakeOn = true; prev = null;
    if (tgVer('8.0')) safe(() => { tg.onEvent('accelerometerChanged', accTg); tg.Accelerometer.start({ refresh_rate: 50 }); });
    safe(() => addEventListener('devicemotion', accDm));
  }
  function shakeStop() {
    shakeOn = false;
    if (tgVer('8.0')) safe(() => { tg.offEvent('accelerometerChanged', accTg); tg.Accelerometer.stop(); });
    safe(() => removeEventListener('devicemotion', accDm));
  }
  /* «Забрать письмо»: кубик улетает вверх в расфокус и растворяется в искрах, на его место прилетает конверт */
  async function fly() {
    if (flying || !openBtn.classList.contains('show')) return;
    flying = true; busy = true;
    H.impact('medium'); Sound.play('whoosh');
    openBtn.classList.remove('show'); msg.style.opacity = 0; title.style.opacity = 0;
    const r = scene.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const rise = innerHeight * .4, G = 'drop-shadow(0 0 22px rgba(255,200,100,.7)) ';
    if (halo.animate) halo.animate([
      { opacity: 1, transform: 'translateY(0) scale(1)' },
      { opacity: 0, transform: `translateY(${-rise}px) scale(2)` }
    ], { duration: 1000, easing: 'ease-in', fill: 'forwards' });
    if (scene.animate) {
      scene.animate([
        { transform: 'translateY(0) scale(1) rotate(0deg)', filter: G + 'blur(0px)', opacity: 1 },
        { transform: `translateY(${-rise * .45}px) scale(1.7) rotate(-6deg)`, filter: G + 'blur(3px)', opacity: 1, offset: .45 },
        { transform: `translateY(${-rise}px) scale(3) rotate(12deg)`, filter: G + 'blur(20px)', opacity: 0 }
      ], { duration: 1150, easing: 'cubic-bezier(.45,.05,.6,.95)', fill: 'forwards' });
      shadow.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 450, fill: 'forwards' });
    }
    for (let i = 0; i < 9; i++) {         // шлейф искр вдоль траектории
      const k = i / 9;
      later(() => { FX.burst(cx, cy - rise * k * k * 1.1, 8); if (i % 3 === 0) H.impact('light'); }, i * 110);
    }
    later(() => { FX.burst(cx, cy - rise * .9, 46); H.notify('success'); }, 900); // растворение
    await sleep(1150);
    Env.arriveFrom(cx, cy);
    show(4);
  }
  function reset() {
    timers.forEach(clearTimeout); timers = [];
    scene.getAnimations && scene.getAnimations().forEach(a => a.cancel());
    shadow.getAnimations && shadow.getAnimations().forEach(a => a.cancel());
    halo.getAnimations && halo.getAnimations().forEach(a => { if (a.constructor.name !== 'CSSAnimation') a.cancel(); });
    flying = false; title.style.opacity = '';
    step = 0; plan = makePlan(); busy = false; btn.disabled = false; btn.style.display = ''; openBtn.classList.remove('show'); hintEl.style.opacity = .45;
    scene.classList.remove('gold', 'settled'); msg.classList.remove('win'); msg.textContent = ''; msg.style.opacity = 1;
    shakeStart();
    [title, btn, hintEl].forEach(el => el.getAnimations && el.getAnimations().forEach(a => a.cancel()));
    rx = ry = 0; tweens = []; Object.assign(pose, { x: 0, y: 0, tx: TILT.x, ty: TILT.y, s: 1, gold: 0, idle: 0 });
    if (!raf) raf = requestAnimationFrame(render);
    if (!(TEST && params.has('still'))) intro();
  }
  btn.addEventListener('click', roll);
  scene.addEventListener('click', roll);
  openBtn.addEventListener('click', fly);
  if (TEST && params.has('autoroll')) [2800, 6000, 9200].forEach(ms => setTimeout(roll, ms)); // только для проверки
  if (TEST && params.has('autofly')) setTimeout(fly, 9200 + THROW_MS + 1200 + 1800);        // только для проверки
  return { reset };
})();
