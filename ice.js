'use strict';
/* ============ Экран 2: лёд из текстуры frost-tint.webp ============
   Слои: #iceBlur (backdrop-blur по маске) → #iceCv (иней cover + тёплая проталина) → #rimCv (мокрая кромка, капли, пар).
   Таяние/замерзание — облачная карта растворения (dissolveMap): мягкий шум Перлина + радиальное расстояние от точки касания,
   считается на грубой сетке (GS px) и растягивается билинейно — резких линий нет. */
const Ice = (() => {
  const scr = $('#s-ice'), cv = $('#iceCv'), rcv = $('#rimCv'), c = cv.getContext('2d'), rc = rcv.getContext('2d');
  const heart = $('#heartWrap'), hint = $('#iceHint'), flash = $('#flash'), blurEl = $('#iceBlur'), warm = scr.querySelector('.warm');
  // центральный портретный кроп текстуры инея, уже подкрашенный в голубой иней (с альфой).
  // Пиксели картинки в коде не читаем: при открытии через file:// getImageData бросает SecurityError.
  const FROST_SRC = 'frost/frost-tint.webp';
  const FREEZE_MS = 3000, REFREEZE_MS = 3400, GS = 4, TAU = Math.PI * 2;
  const mk = () => document.createElement('canvas');
  const fimg = mk(), fc = fimg.getContext('2d');       // подготовленный иней (cover + тонировка)
  const wk = mk(), wkc = wk.getContext('2d');          // тёплый отсвет × маска таяния
  const trail = mk(), trc = trail.getContext('2d');    // влажные дорожки капель
  const lm = mk(), lmc = lm.getContext('2d');          // маска таяния (альфа = степень таяния)
  const wm = mk(), wmc = wm.getContext('2d');          // мокрая кромка
  const img = new Image(); let imgOk = false;
  let W = 0, Hh = 0, dpr = 1, GW = 0, GH = 0, built = false, AMP = 100, SOFT = 80;
  let melt, nzA, nzB, lmd, wmd;
  let progress = 0, holding = false, raf = 0, lastT = 0, hapT = 0, done = false, ox = 0, oy = 0, lastToast = '', nowT = 0;
  let freeze = 1, freezeStart = 0, freezing = false, refreezing = false, growStart = 0, growFrac = 0, p0 = 0;
  let dropT = 0, drops = [], steam = [];

  const ease = f => -(Math.cos(Math.PI * f) - 1) / 2;
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const sstep = x => { x = clamp01(x); return x * x * (3 - 2 * x); };

  /* ----- шум Перлина (2D) + fbm ----- */
  const PERM = (() => {
    let s = 20270101; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    return new Uint8Array(p.concat(p));
  })();
  const GX = [1, -1, 1, -1, 1, -1, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1, -1];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  function perlin(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const g = (h, dx, dy) => { const k = h & 7; return GX[k] * dx + GY[k] * dy; };
    const aa = PERM[PERM[X] + Y], ba = PERM[PERM[X + 1] + Y], ab = PERM[PERM[X] + Y + 1], bb = PERM[PERM[X + 1] + Y + 1];
    const u = fade(xf), v = fade(yf);
    const x1 = g(aa, xf, yf) + u * (g(ba, xf - 1, yf) - g(aa, xf, yf));
    const x2 = g(ab, xf, yf - 1) + u * (g(bb, xf - 1, yf - 1) - g(ab, xf, yf - 1));
    return x1 + v * (x2 - x1);
  }
  function fbm(x, y) { let a = 1, f = 1, s = 0, n = 0; for (let o = 0; o < 4; o++) { s += perlin(x * f, y * f) * a; n += a; a *= .5; f *= 2; } return Math.max(-1, Math.min(1, s / n * 1.6)); }

  /* ----- подготовка слоёв (старт и resize) ----- */
  function prepFrost() {
    const pw = fimg.width, ph = fimg.height; fc.setTransform(1, 0, 0, 1, 0, 0); fc.clearRect(0, 0, pw, ph);
    if (!imgOk) { // запасной вариант, пока картинка не загрузилась
      const g = fc.createLinearGradient(0, 0, pw, ph); g.addColorStop(0, 'rgba(205,225,245,.8)'); g.addColorStop(1, 'rgba(150,185,225,.85)');
      fc.fillStyle = g; fc.fillRect(0, 0, pw, ph); return;
    }
    const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.max(pw / iw, ph / ih); // object-fit: cover
    const sw = pw / k, sh = ph / k;
    fc.imageSmoothingQuality = 'high'; fc.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, pw, ph);
  }
  /* тёплый отсвет только вокруг пальца; остальная проталина прозрачна — сквозь неё виден ночной фон */
  function drawGlow(a) {
    const r = 170 * (W / 440);
    wkc.setTransform(1, 0, 0, 1, 0, 0); wkc.globalCompositeOperation = 'source-over'; wkc.clearRect(0, 0, wk.width, wk.height);
    wkc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = wkc.createRadialGradient(ox, oy, 0, ox, oy, r);
    g.addColorStop(0, 'rgba(255,208,140,.42)'); g.addColorStop(.45, 'rgba(255,165,115,.18)'); g.addColorStop(1, 'rgba(255,150,110,0)');
    wkc.fillStyle = g; wkc.fillRect(ox - r, oy - r, r * 2, r * 2);
    wkc.setTransform(1, 0, 0, 1, 0, 0); wkc.globalCompositeOperation = 'destination-in'; wkc.drawImage(lm, 0, 0, wk.width, wk.height);
    c.globalAlpha = a; c.drawImage(wk, 0, 0, W, Hh); c.globalAlpha = 1;
  }
  function build() {
    W = innerWidth; Hh = innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(W * dpr), ph = Math.round(Hh * dpr), k = W / 440;
    AMP = 95 * k; SOFT = 90 * k;
    for (const n of [cv, rcv, fimg, wk, trail]) { n.width = pw; n.height = ph; }
    for (const x of [c, rc, trc]) x.setTransform(dpr, 0, 0, dpr, 0, 0);
    GW = Math.ceil(W / GS); GH = Math.ceil(Hh / GS);
    for (const n of [lm, wm]) { n.width = GW; n.height = GH; }
    lmd = lmc.createImageData(GW, GH); wmd = wmc.createImageData(GW, GH);
    const N = GW * GH; melt = new Float32Array(N); nzA = new Float32Array(N); nzB = new Float32Array(N);
    prepFrost();
    const sc = 1 / (210 * k);
    for (let gy = 0, i = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++, i++) {
      nzA[i] = fbm(gx * GS * sc, gy * GS * sc); nzB[i] = fbm(gx * GS * sc * 2.3 + 37.3, gy * GS * sc * 2.3 + 91.7);
    }
    built = true;
  }

  /* ----- dissolveMap: прогресс 0..1 → поле таяния melt[0..1] (мягкое облако) ----- */
  const maxT = () => Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, Hh - oy), Math.hypot(W - ox, Hh - oy)) + AMP * 1.3;
  function computeMask(p) {
    const reach = -SOFT + p * (maxT() + 2 * SOFT), SK = 150 * (W / 440), inv = 1 / SOFT;
    const wd = wmd.data, ld = lmd.data;
    for (let gy = 0, i = 0; gy < GH; gy++) {
      const dy = gy * GS + GS / 2 - oy;
      for (let gx = 0; gx < GW; gx++, i++) {
        const dx = gx * GS + GS / 2 - ox, d = Math.sqrt(dx * dx + dy * dy), S = d < SK ? d / SK : 1; // у точки касания — ровный круг
        const T = d + S * (AMP * nzA[i] + AMP * .3 * nzB[i]);
        const m = sstep((reach - T) * inv), b = 4 * m * (1 - m), j = i * 4;
        melt[i] = m; ld[j + 3] = m * 255;
        wd[j] = 214; wd[j + 1] = 232; wd[j + 2] = 255; wd[j + 3] = b * b * 115; // влажный полупрозрачный край
      }
    }
    lmc.putImageData(lmd, 0, 0); wmc.putImageData(wmd, 0, 0);
  }
  const mAt = (x, y) => { const gx = x / GS | 0, gy = y / GS | 0; return gx < 0 || gy < 0 || gx >= GW || gy >= GH ? 1 : melt[gy * GW + gx]; };

  /* ----- капли конденсата: редкие, стекают вниз от влажной кромки и оставляют дорожку ----- */
  let reachNow = 0;
  function clearLayers() { trc.clearRect(0, 0, W, Hh); }
  function spawnDrop() {
    if (drops.length > 8 || progress < .1) return;
    for (let k = 0; k < 10; k++) {
      let th = Math.random() * TAU; if (Math.sin(th) < -.3 && Math.random() < .7) th = -th; // чаще на нижней половине
      const rr = reachNow + (Math.random() - .5) * AMP, x = ox + Math.cos(th) * rr, y = oy + Math.sin(th) * rr;
      if (x < 12 || x > W - 12 || y < 12 || y > Hh - 12) continue;
      const m = mAt(x, y); if (m < .25 || m > .8) continue;
      drops.push({ x, y, px: x, py: y, r: 5 + Math.random() * 4, v: 0, vx: 0, vmax: .045 + Math.random() * .08, stick: 350 + Math.random() * 900 });
      return;
    }
  }
  function stepDrops(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.px = d.x; d.py = d.y;
      if (d.stick > 0) { d.stick -= dt; d.r += .0006 * dt; }
      else {
        const f = dt / 16.7;
        d.v = Math.min(d.vmax, d.v + .00016 * dt);
        d.vx += (Math.random() - .5) * .0016 * dt; d.vx = Math.max(-.03, Math.min(.03, d.vx)) * Math.pow(.985, f);
        if (Math.random() < .005 * f) d.v = Math.min(d.vmax * 1.4, d.v + .02 + Math.random() * .03);
        if (Math.random() < .004 * f) { d.stick = 120 + Math.random() * 450; d.v *= .15; d.vx *= .3; }
        d.y += d.v * dt; d.x += d.vx * dt;
        d.r = Math.max(3, d.r - d.v * dt * .002);
        trc.lineCap = 'round'; trc.strokeStyle = 'rgba(255,255,255,.5)'; trc.lineWidth = Math.max(1.4, d.r * .55);
        trc.beginPath(); trc.moveTo(d.px, d.py); trc.lineTo(d.x, d.y); trc.stroke();
      }
      if (d.y > Hh + 20) drops.splice(i, 1);
    }
  }
  function drawDrops(ctx, a) {
    ctx.save(); ctx.globalAlpha = a;
    for (const d of drops) {
      const x = d.x, y = d.y, r = d.r, ry = r * (1.05 + d.v * 3);
      ctx.fillStyle = 'rgba(40,50,80,.22)'; ctx.beginPath(); ctx.ellipse(x + r * .15, y + ry * .9, r * 1.05, r * .45, 0, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(x - r * .25, y - ry * .3, 0, x, y, ry * 1.15);
      g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(.6, 'rgba(225,238,255,.2)'); g.addColorStop(1, 'rgba(70,90,130,.4)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * .85, ry, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.arc(x, y, r * .72, .25 * Math.PI, .75 * Math.PI); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.ellipse(x - r * .3, y - ry * .42, r * .26, r * .17, -.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  /* ----- пар от точки касания ----- */
  function stepSteam(dt) {
    if (holding && progress < 1) for (let n = Math.random() < dt / 30 ? 1 : 0; n > 0; n--)
      steam.push({ x: ox + (Math.random() - .5) * 40, y: oy + (Math.random() - .5) * 20, vx: (Math.random() - .5) * .015, vy: -(.03 + Math.random() * .045), r: 8 + Math.random() * 9, life: 1, dl: .00032 + Math.random() * .0004, ph: Math.random() * 6 });
    for (let i = steam.length - 1; i >= 0; i--) {
      const s = steam[i]; s.y += s.vy * dt; s.x += s.vx * dt + Math.sin(nowT / 500 + s.ph) * .05; s.r += .007 * dt; s.life -= s.dl * dt;
      if (s.life <= 0) steam.splice(i, 1);
    }
    if (steam.length > 90) steam.splice(0, steam.length - 90);
  }
  function drawSteam(ctx) {
    for (const s of steam) {
      const a = Math.sin(Math.min(1, s.life) * Math.PI) * .13, g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
      g.addColorStop(0, 'rgba(255,248,240,' + a + ')'); g.addColorStop(1, 'rgba(255,248,240,0)');
      ctx.fillStyle = g; ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
  }

  /* ----- кадр ----- */
  function paint(t, p, intro) {
    if (!built) build();
    nowT = t;
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, W, Hh); rc.clearRect(0, 0, W, Hh);
    c.drawImage(fimg, 0, 0, W, Hh);
    const wet = refreezing ? 1 - growFrac : 1;
    reachNow = -SOFT + p * (maxT() + 2 * SOFT);
    if (p > 0) {
      computeMask(p);
      c.globalCompositeOperation = 'destination-out'; c.drawImage(lm, 0, 0, W, Hh);              // иней тает облаком
      c.globalAlpha = .6 * wet; c.drawImage(trail, 0, 0, W, Hh); c.globalAlpha = 1;               // дорожки капель
      c.globalCompositeOperation = 'source-over';
      if (!intro) drawGlow(wet * Math.min(1, p * 5));
      rc.globalAlpha = wet; rc.drawImage(wm, 0, 0, W, Hh); rc.globalAlpha = 1;                    // мокрая полупрозрачная кромка
    }
    blurEl.style.setProperty('--mr', Math.max(0, reachNow) + 'px');
    if (drops.length || steam.length) { drawSteam(rc); drawDrops(rc, wet); }
    const o = clamp01((freeze - .6) / .4) * Math.max(0, 1 - progress * 2.2);
    heart.style.opacity = hint.style.opacity = o;
  }
  function frame(t) { paint(t, freezing ? 1 - ease(freeze) : progress, freezing); }
  function loop(t) {
    if (done) return;
    const dt = Math.min(t - lastT, 50); lastT = t; nowT = t;
    if (freezing) { freeze = Math.min(1, (t - freezeStart) / FREEZE_MS); if (freeze >= 1) freezing = false; }
    else if (refreezing) {
      growFrac = clamp01((t - growStart) / REFREEZE_MS);
      stepDrops(dt); stepSteam(dt);
      progress = p0 * (1 - ease(growFrac));
      if (growFrac >= 1) { refreezing = false; progress = 0; drops = []; steam = []; clearLayers(); }
    } else if (holding) {
      progress = Math.min(1, progress + dt / HOLD_MS);
      hapT += dt;
      if (hapT >= 180) { hapT = 0; H.impact('light'); Sound.play('crack', progress); }
      dropT -= dt; if (dropT <= 0) { dropT = 700 + Math.random() * 1100; spawnDrop(); }
      stepDrops(dt); stepSteam(dt);
      if (progress >= 1) { frame(t); finish(); return; }
    } else if (drops.length || steam.length) { stepDrops(dt); stepSteam(dt); }
    frame(t);
    Sound.melt(progress, holding);
    raf = (freezing || holding || refreezing || progress > 0 || drops.length || steam.length) ? requestAnimationFrame(loop) : 0;
  }
  function kick() { if (!raf && !done) { lastT = performance.now(); raf = requestAnimationFrame(loop); } }
  function down(e) {
    if (done || freezing || refreezing) return;
    if (e.cancelable) e.preventDefault();
    const p = e.touches ? e.touches[0] : e;
    if (progress < 0.02) { ox = p.clientX; oy = p.clientY; blurEl.style.setProperty('--mx', ox + 'px'); blurEl.style.setProperty('--my', oy + 'px'); }
    holding = true; hapT = 180; kick();
  }
  function up() {
    if (!holding || done) return;
    holding = false;
    if (progress > 0.02 && progress < 1) {
      H.notify('warning');
      let t; do { t = pick(TOASTS); } while (t === lastToast && TOASTS.length > 1);
      lastToast = t; toast(t);
      Sound.play('freeze', REFREEZE_MS / 1000);
      refreezing = true; growStart = performance.now(); growFrac = 0; p0 = progress;
    } else { progress = 0; clearLayers(); drops = []; steam = []; }
    kick();
  }
  async function finish() {
    done = true; holding = false;
    H.notify('success'); Sound.play('melt');
    flash.style.opacity = 1;
    FX.burst(innerWidth / 2, innerHeight * .45, 40);
    await sleep(700);
    show(3);
    await sleep(900);
    flash.style.opacity = 0;
  }
  function reset() {
    done = false; holding = false; progress = 0; refreezing = false; drops = []; steam = [];
    if (!built) build();
    clearLayers(); ox = W / 2; oy = Hh * .46;
    blurEl.style.setProperty('--mx', ox + 'px'); blurEl.style.setProperty('--my', oy + 'px');
    flash.style.opacity = 0;
    heart.style.transition = hint.style.transition = 'none'; heart.style.opacity = hint.style.opacity = 0; // без «вспышки» сердца до заморозки
    void heart.offsetWidth; heart.style.transition = hint.style.transition = '';
    cancelAnimationFrame(raf); raf = 0;
    if (TEST && params.has('still')) { // только для проверки: сразу замёрзший экран, ?p=0..1 — степень таяния
      freeze = 1; freezing = false; progress = parseFloat(params.get('p')) || 0;
      paint(1000, progress, false);
      for (let i = 0; i < 500 && progress > 0; i++) { if (i % 50 === 0) spawnDrop(); stepDrops(16); }
      paint(1000, progress, false); return;
    }
    freeze = 0; freezing = true; freezeStart = performance.now();
    frame(freezeStart);
    Sound.play('freeze', FREEZE_MS / 1000);
    lastT = freezeStart; raf = requestAnimationFrame(loop);
  }
  img.onload = () => { imgOk = true; built = false; if (current === 2 && !raf) { build(); frame(performance.now()); } };
  img.src = FROST_SRC;
  scr.addEventListener('touchstart', down, { passive: false });
  scr.addEventListener('touchend', up); scr.addEventListener('touchcancel', up);
  scr.addEventListener('mousedown', down);
  addEventListener('mouseup', up);
  scr.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('resize', () => { built = false; });
  return { reset };
})();
