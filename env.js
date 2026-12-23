'use strict';
/* ============ Экран 4: конверт ============ */
const Env = (() => {
  const wrap = $('#envWrap'), scr = $('#s-env'), paper = wrap.querySelector('.paperIn'), sheet = $('#sheet'), seal = $('#seal');
  let opened = false, nudgeT = 0;

  // осколки сургуча: разлетаются и растворяются при растрескивании
  function mkShards() {
    seal.querySelectorAll('.shard').forEach(n => n.remove());
    for (let i = 0; i < 9; i++) {
      const s = document.createElement('i'); s.className = 'shard';
      const side = i % 2 ? 1 : -1, w = 7 + Math.random() * 9;
      s.style.width = w + '%';
      s.style.marginLeft = (-w / 2 + (Math.random() - .5) * 30) + '%';
      s.style.marginTop = (-w / 2 + (Math.random() - .5) * 30) + '%';
      s.style.setProperty('--dx', (side * (14 + Math.random() * 52)) + 'px');
      s.style.setProperty('--dy', (18 + Math.random() * 78) + 'px');
      s.style.setProperty('--r', ((Math.random() - .5) * 380) + 'deg');
      s.style.animationDelay = (.22 + Math.random() * .08) + 's';
      seal.appendChild(s);
    }
  }
  // тап мимо печати: печать подпрыгивает и подсказывает, куда нажимать
  function nudge() {
    if (opened) return;
    H.impact('soft');
    seal.classList.remove('nudge'); void seal.offsetWidth; seal.classList.add('nudge');
    clearTimeout(nudgeT); nudgeT = setTimeout(() => seal.classList.remove('nudge'), 650);
  }
  /* ----- пасхалка: конверт крутится пальцем в 3D; на лицевой стороне — кому он ----- */
  const spinEl = $('#envSpin'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let angle = 0, vel = 0, spinRaf = 0, drag = null, dragged = false, peekT = 0;
  $('#envTo').textContent = ENVELOPE_TO;
  const applyAngle = () => { spinEl.style.transform = angle ? `rotateY(${angle}deg)` : ''; };
  const stopSpin = () => { cancelAnimationFrame(spinRaf); spinRaf = 0; clearTimeout(peekT); };
  // доводим до ближайшей стороны (с учётом инерции) пружинистой кривой back.out
  function settle(target, dur = 800) {
    stopSpin();
    const from = angle, t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / dur), u = t - 1;
      angle = from + (target - from) * (1 + u * u * (2.4 * u + 1.4));
      applyAngle();
      spinRaf = t < 1 ? requestAnimationFrame(step) : 0;
      if (t >= 1) { angle = ((target % 360) + 360) % 360; applyAngle(); }
    };
    spinRaf = requestAnimationFrame(step);
  }
  // подсказка после прилёта: конверт чуть качнётся и покажет край другой стороны
  function peek() {
    if (opened || drag || calm || current !== 4 || !spinEl.animate) return;
    spinEl.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(34deg)', offset: .4 }, { transform: 'rotateY(-6deg)', offset: .75 }, { transform: 'rotateY(0deg)' }],
      { duration: 1500, easing: 'cubic-bezier(.45,.05,.35,1)' });
  }
  scr.addEventListener('pointerdown', e => {
    if (opened || e.target.closest('#sndBtn')) return;
    stopSpin(); dragged = false;
    drag = { x: e.clientX, a: angle, lastX: e.clientX, t: performance.now() }; vel = 0;
  });
  addEventListener('pointermove', e => {
    if (!drag || opened) return;
    const dx = e.clientX - drag.x, now = performance.now();
    if (!dragged && Math.abs(dx) < 8) return;          // мелкое дрожание — это всё ещё тап по печати
    if (!dragged) { dragged = true; spinEl.getAnimations && spinEl.getAnimations().forEach(a => a.cancel()); H.select(); }
    vel = (e.clientX - drag.lastX) / Math.max(8, now - drag.t); drag.lastX = e.clientX; drag.t = now;
    angle = drag.a + dx * .6; applyAngle();
  });
  function release() {
    if (!drag) return;
    const flick = performance.now() - drag.t < 90 ? Math.max(-1.6, Math.min(1.6, vel)) * 130 : 0;
    drag = null;
    const target = Math.round((angle + flick) / 180) * 180;
    if (target !== angle) { settle(target); if (dragged) { H.impact('light'); Sound.play('whoosh', false); } }   // только шорох, без колокольчиков
  }
  addEventListener('pointerup', release); addEventListener('pointercancel', release);
  const faceDown = () => Math.cos(angle * Math.PI / 180) < .9;   // печать не видна или конверт ещё крутится

  async function open() {
    if (opened || faceDown()) return; opened = true;
    stopSpin(); spinEl.getAnimations && spinEl.getAnimations().forEach(a => a.cancel()); angle = 0; applyAngle();
    // 1. печать трескается и растворяется
    H.impact('heavy'); Sound.play('paper');
    mkShards();
    wrap.classList.add('cracked');
    const sr = seal.getBoundingClientRect();
    FX.burst(sr.left + sr.width / 2, sr.top + sr.height / 2, 12);
    await sleep(240); H.impact('rigid');
    await sleep(260); H.impact('light');
    await sleep(300);
    // 2. клапан открывается, лист выезжает
    // плавно останавливаем «парение» конверта, а не обрываем его рывком
    wrap.style.translate = getComputedStyle(wrap).translate;
    scr.classList.add('opening'); wrap.classList.add('open');
    void wrap.offsetWidth; wrap.style.translate = '0px 0px';
    H.impact('medium');
    await sleep(700); H.impact('light');           // лист начинает выезжать
    await sleep(1250);                             // лист полностью вышел из конверта (~1.9 с)
    // 3. настоящий лист подменяется «двойником» (#sheet) ровно в том же месте и с тем же фоном —
    // шва не видно. Двойник зумится на весь экран, а пустой конверт уходит вниз и растворяется.
    // Фон страницы (body.paper) включаем только когда лист уже закрыл весь экран: тёмный фон
    // не успевает «серить» на переходе.
    // GSAP-таймлайн: лист (full-size, transform-origin 0 0) «вырастает» из позиции в конверте на весь экран только через transform
    const r = paper.getBoundingClientRect();
    sheet.style.transition = 'none'; sheet.style.opacity = 1;
    sheet.classList.add('on'); paper.style.visibility = 'hidden';
    wrap.classList.add('gone'); sheet.classList.add('full');
    H.impact('soft');
    if (window.gsap) {
      await new Promise(res => gsap.timeline({ onComplete: res })
        .fromTo(sheet, { x: r.left, y: r.top, scaleX: r.width / innerWidth, scaleY: r.height / innerHeight, transformOrigin: '0 0' },
          { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: 1.2, ease: 'power3.inOut' }));
    } else await sleep(1200);                      // лист занял весь экран
    sheet.style.transition = '';
    document.body.classList.add('paper'); setChrome('#FAF7F2');
    show(5);
    await sleep(900);                              // письмо проявилось под листом (фон у них одинаковый)
    sheet.style.opacity = 0;
    await sleep(1000);
    sheet.classList.remove('on', 'full'); if (window.gsap) gsap.set(sheet, { clearProps: 'all' }); sheet.removeAttribute('style'); paper.style.visibility = '';
  }
  let pending = null;
  function arriveFrom(x, y) { pending = { x, y }; }   // конверт прилетает с места, где был кубик
  function reset() {
    opened = false; stopSpin(); drag = null; dragged = false; angle = 0; applyAngle(); peekT = setTimeout(peek, 2100);
    scr.classList.remove('opening'); wrap.classList.remove('open', 'gone', 'cracked'); wrap.style.translate = '';
    seal.classList.remove('nudge'); seal.querySelectorAll('.shard').forEach(n => n.remove());
    sheet.classList.remove('on', 'full'); sheet.removeAttribute('style'); paper.style.visibility = '';
    wrap.getAnimations && wrap.getAnimations().forEach(a => { if (a.constructor.name !== 'CSSAnimation') a.cancel(); });
    if (pending && wrap.animate) {
      const p = pending; pending = null;
      const w = wrap.getBoundingClientRect(), dx = p.x - (w.left + w.width / 2), dy = p.y - (w.top + w.height / 2);
      wrap.animate([
        { transform: `translate(${dx}px,${dy}px) scale(.2) rotate(-18deg)`, opacity: 0, filter: 'blur(12px)' },
        { opacity: 1, filter: 'blur(0px)', offset: .4 },
        { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1, filter: 'blur(0px)' }
      ], { duration: 1300, delay: 120, easing: 'cubic-bezier(.2,.85,.25,1.04)', fill: 'backwards' });
      setTimeout(() => { if (current === 4) { FX.burst(w.left + w.width / 2, w.top + w.height / 2, 22); H.impact('light'); } }, 1450);
    }
  }
  // открывает только касание печати; тап по остальному конверту лишь «подсказывает»
  wrap.addEventListener('click', e => {
    if (dragged) { dragged = false; return; }          // это был свайп, а не тап
    if (faceDown()) return;
    if (e.target.closest('#seal')) open(); else nudge();
  });
  if (TEST && params.has('autoopen')) setTimeout(open, 1200); // только для проверки
  return { reset, arriveFrom };
})();
