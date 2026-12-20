'use strict';
/* ============ Экран 3: кубик ============ */
const Dice = (() => {
  const cube = $('#cube'), scene = $('#scene'), msg = $('#diceMsg'), btn = $('#rollBtn'), openBtn = $('#openBtn'), hintEl = $('#shakeHint');
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const ROT = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }; // [rx, ry]
  let rx = 0, ry = 0, step = 0, busy = false;
  (function build() {
    for (let f = 1; f <= 6; f++) {
      const d = document.createElement('div');
      d.className = 'face f' + f;
      for (let c = 1; c <= 9; c++) {
        if (PIPS[f].includes(c)) { const i = document.createElement('i'); i.style.gridArea = Math.ceil(c / 3) + '/' + ((c - 1) % 3 + 1); d.appendChild(i); }
      }
      cube.appendChild(d);
    }
    cube.style.transform = 'none';
  })();
  function spin(face) {
    const [tx, ty] = ROT[face];
    const nx = Math.ceil((rx - tx) / 360) * 360 + tx + 720;
    const ny = Math.ceil((ry - ty) / 360) * 360 + ty + 1080;
    rx = nx; ry = ny;
    cube.style.transition = 'transform 1.15s cubic-bezier(.2,.7,.2,1)';
    cube.style.transform = `rotateX(${nx}deg) rotateY(${ny}deg)`;
  }
  async function roll() {
    if (busy || step >= DICE_PLAN.length) return;
    busy = true; btn.disabled = true;
    msg.style.opacity = 0;
    const face = DICE_PLAN[step];
    spin(face); Sound.play('roll');
    for (let i = 0; i < 7; i++) { H.impact('light'); await sleep(150); }
    await sleep(120);
    const last = step === DICE_PLAN.length - 1;
    scene.classList.add('settled');
    if (last) { H.notify('success'); scene.classList.add('gold'); FX.burst(innerWidth / 2, innerHeight * .4, 36); Sound.play('chime'); }
    else H.impact('medium');
    msg.classList.toggle('win', last);
    msg.textContent = pick(DICE_MSG[step]); msg.style.opacity = 1;
    step++;
    if (last) {
      shakeStop(); hintEl.style.opacity = 0; btn.style.display = 'none';
      await sleep(2800);
      openBtn.style.display = ''; openBtn.style.opacity = 0; void openBtn.offsetWidth; openBtn.style.opacity = 1;
    } else { await sleep(600); scene.classList.remove('settled'); btn.disabled = false; busy = false; }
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
    safe(() => { tg.onEvent('accelerometerChanged', accTg); tg.Accelerometer.start({ refresh_rate: 50 }); });
    safe(() => addEventListener('devicemotion', accDm));
  }
  function shakeStop() {
    shakeOn = false;
    safe(() => { tg.offEvent('accelerometerChanged', accTg); tg.Accelerometer.stop(); });
    safe(() => removeEventListener('devicemotion', accDm));
  }
  function reset() {
    step = 0; busy = false; btn.disabled = false; btn.style.display = ''; openBtn.style.display = 'none'; hintEl.style.opacity = .45;
    scene.classList.remove('gold', 'settled'); msg.classList.remove('win'); msg.textContent = ''; msg.style.opacity = 1;
    shakeStart();
    cube.style.transition = 'none'; rx = ry = 0; cube.style.transform = 'rotateX(0deg) rotateY(0deg)';
  }
  btn.addEventListener('click', roll);
  scene.addEventListener('click', roll);
  openBtn.addEventListener('click', () => { H.impact('medium'); show(4); });
  if (TEST && params.has('autoroll')) [800, 3200, 5600].forEach(ms => setTimeout(roll, ms)); // только для проверки
  return { reset };
})();
