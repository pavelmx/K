'use strict';
/* ============ Экран 2: лёд из текстуры frost-tint.webp ============
   Слои: #iceBlur (backdrop-blur по маске) → #iceCv (иней cover + тёплая проталина) → #rimCv (мокрая кромка, капли, пар).
   Таяние/замерзание — облачная карта растворения (dissolveMap): мягкий шум Перлина + радиальное расстояние от точки касания,
   считается на грубой сетке (GS px) и растягивается билинейно — резких линий нет. */
const Ice = (() => {
  const scr = $('#s-ice'), cv = $('#iceCv'), rcv = $('#rimCv'), c = cv.getContext('2d'), rc = rcv.getContext('2d');
  const flash = $('#flash'), blurEl = $('#iceBlur'), warm = $('#warm');
  warm.textContent = WARM_TEXT;
  // центральный портретный кроп текстуры инея, уже подкрашенный в голубой иней (с альфой).
  // Пиксели картинки в коде не читаем: при открытии через file:// getImageData бросает SecurityError.
  const FROST_SRC = 'frost/frost-tint.webp';
  const FREEZE_MS = 1800, REFREEZE_MS = 1800, CLOSE_MS = 300, WRITE_MS = 1800, GS = 4, TAU = Math.PI * 2;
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
  let streams = 0, drops = [], steam = [];
  let closing = null, writeT = 0;                      // быстрое затягивание старой проталины; время «письма пальцем»
  const ink = mk(), ic = ink.getContext('2d');         // надпись пальцем по инею
  const edge = mk(), ec = edge.getContext('2d');       // светлая кромка надписи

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
    for (const n of [cv, rcv, fimg, wk, trail, ink, edge]) { n.width = pw; n.height = ph; }
    for (const x of [c, rc, trc, ic]) x.setTransform(dpr, 0, 0, dpr, 0, 0);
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
  const STREAM_AT = [.12, .2, .28, .37, .46, .56, .66], STREAM_ANG = [.5, .28, .72, .4, .82, .18, .6]; // доли прогресса и направления (нижняя дуга)
  function spawnStream(k) {
    const th = Math.PI * STREAM_ANG[k] + (Math.random() - .5) * .2, rr = reachNow + SOFT * (Math.random() * .4 - .1); // с самой кромки, чтобы прорезать иней
    const x = Math.max(14, Math.min(W - 14, ox + Math.cos(th) * rr)), y = Math.max(14, Math.min(Hh - 90, oy + Math.sin(th) * rr));
    drops.push({ x, y, pts: [{ x, y }], r: 6 + Math.random() * 3.5, v: .16, vx: 0, vmax: .3 + Math.random() * .14, stick: Math.random() * 160, ph: Math.random() * 6 });
  }
  const TAIL = 120;                                    // длина мокрого хвоста за каплей, px
  /* хвост перерисовывается каждый кадр: бежит за каплей и растворяется к дальнему концу */
  function drawTails() {
    clearLayers(); trc.lineCap = trc.lineJoin = 'round';
    for (const d of drops) {
      const tail = d.pts[0];
      if (d.y - tail.y < 2) continue;
      const g = trc.createLinearGradient(0, tail.y, 0, d.y);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.6, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,.9)');
      trc.strokeStyle = g; trc.lineWidth = Math.max(2.2, d.r * .75);
      trc.beginPath(); trc.moveTo(tail.x, tail.y);
      for (const q of d.pts) trc.lineTo(q.x, q.y);
      trc.lineTo(d.x, d.y); trc.stroke();
    }
  }
  function stepDrops(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (d.stick > 0) { d.stick -= dt; d.r += .0006 * dt; }
      else {
        const f = dt / 16.7;
        d.v = Math.min(d.vmax, d.v + .0008 * dt);
        d.vx += (Math.random() - .5) * .004 * dt; d.vx = Math.max(-.05, Math.min(.05, d.vx)) * Math.pow(.98, f);
        if (Math.random() < .005 * f) d.v = Math.min(d.vmax * 1.4, d.v + .02 + Math.random() * .03);
        if (Math.random() < .004 * f) { d.stick = 120 + Math.random() * 450; d.v *= .15; d.vx *= .3; }
        d.y += d.v * dt; d.x += (d.vx + (Math.sin(d.y / 31 + d.ph) * .18 + Math.sin(d.y / 11.3 + d.ph * 2.7) * .14) * d.v) * dt; // извилистый, неровный путь
        d.r = Math.max(3.5, d.r - d.v * dt * .001);
        const last = d.pts[d.pts.length - 1];
        if (d.y - last.y >= 3) d.pts.push({ x: d.x, y: d.y });
        while (d.pts.length > 1 && d.y - d.pts[0].y > TAIL) d.pts.shift();
      }
      if (d.y > Hh + TAIL) drops.splice(i, 1);          // хвост успевает убежать за край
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

  /* ----- надпись пальцем: сердечко штрихом, затем слова слева направо; сквозь линии видна ночь ----- */
  const HEART_D = 'M12 21C5 15.5 2 12 2 8.5 2 5.5 4.3 3.5 7 3.5c2 0 3.9 1.1 5 3 1.1-1.9 3-3 5-3 2.7 0 5 2 5 5C22 12 19 15.5 12 21z';
  const heartPath = new Path2D(HEART_D);
  const heartLen = (() => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', HEART_D); return safe(() => p.getTotalLength()) || 64; })();
  function drawInk(a) {
    const w = writeT / WRITE_MS;
    if (a <= 0 || w <= 0) return;
    const k = W / 440, cx = W / 2, cy = Hh * .43, s = 7.6 * k;
    ic.clearRect(0, 0, W, Hh);
    ic.strokeStyle = ic.fillStyle = '#fff'; ic.lineCap = ic.lineJoin = 'round';
    ic.shadowColor = 'rgba(255,255,255,.9)'; ic.shadowBlur = 5 * dpr;     // мягкий талый край
    ic.save(); ic.translate(cx - 12 * s, cy - 12 * s); ic.scale(s, s);
    ic.lineWidth = 11 * k / s; ic.setLineDash([heartLen * ease(clamp01(w / .5)), heartLen * 2]); ic.stroke(heartPath);
    ic.restore();
    const tw = ease(clamp01((w - .45) / .55));
    if (tw > 0) {
      ic.save(); ic.font = '700 ' + Math.round(62 * k) + 'px Caveat, cursive'; ic.textAlign = 'center'; ic.textBaseline = 'middle';
      const half = ic.measureText(ICE_WORDS).width / 2 + 10, ty = cy + 122 * k;
      ic.beginPath(); ic.rect(cx - half, ty - 60 * k, half * 2 * tw, 120 * k); ic.clip();
      ic.translate(cx, ty); ic.rotate(-.04);
      ic.lineWidth = 2 * k; ic.strokeText(ICE_WORDS, 0, 0); ic.fillText(ICE_WORDS, 0, 0);
      ic.restore();
    }
    ec.clearRect(0, 0, edge.width, edge.height); ec.drawImage(ink, 0, 1.8 * dpr);
    ec.globalCompositeOperation = 'destination-out'; ec.drawImage(ink, 0, 0); ec.globalCompositeOperation = 'source-over';
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = .93 * a; c.drawImage(ink, 0, 0, W, Hh);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    rc.globalAlpha = .9 * a; rc.drawImage(edge, 0, 0, W, Hh); rc.globalAlpha = 1;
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
      drawTails();
      c.globalCompositeOperation = 'destination-out'; c.drawImage(lm, 0, 0, W, Hh);              // иней тает облаком
      c.globalAlpha = .8 * wet; c.drawImage(trail, 0, 0, W, Hh); c.globalAlpha = 1;               // дорожки капель
      c.globalCompositeOperation = 'source-over';
      if (!intro) drawGlow(wet * Math.min(1, p * 5));
      rc.globalAlpha = wet; rc.drawImage(wm, 0, 0, W, Hh); rc.globalAlpha = .2 * wet; rc.drawImage(trail, 0, 0, W, Hh); rc.globalAlpha = 1; // мокрая кромка и блеск воды в ручейках
    }
    blurEl.style.setProperty('--mr', Math.max(0, reachNow) + 'px');
    if (drops.length || steam.length) { drawSteam(rc); drawDrops(rc, wet); }
    drawInk(Math.max(0, 1 - progress * 2.2));
  }
  function frame(t) { paint(t, freezing ? 1 - ease(freeze) : progress, freezing); }
  function loop(t) {
    if (done) return;
    const dt = Math.max(0, Math.min(t - lastT, 50)); lastT = t; nowT = t;
    if (freezing) { freeze = clamp01((t - freezeStart) / FREEZE_MS); if (freeze >= 1) freezing = false; }
    if ((!freezing || freeze > .6) && writeT < WRITE_MS) writeT = Math.min(WRITE_MS, writeT + dt);
    if (closing) {                       // палец в новом месте: старая проталина быстро затягивается
      const f = clamp01((t - closing.t0) / CLOSE_MS);
      progress = closing.from * (1 - ease(f));
      stepDrops(dt); stepSteam(dt);
      if (f >= 1) { setOrigin(closing.x, closing.y); closing = null; wipe(); }
    } else if (refreezing) {
      growFrac = clamp01((t - growStart) / REFREEZE_MS);
      stepDrops(dt); stepSteam(dt);
      progress = p0 * (1 - ease(growFrac));
      if (growFrac >= 1) { refreezing = false; wipe(); }
    } else if (holding) {
      progress = Math.min(1, progress + dt / HOLD_MS);
      hapT += dt;
      if (hapT >= 180) { hapT = 0; H.impact('light'); Sound.play('crack', progress); }
      while (streams < STREAM_AT.length && progress >= STREAM_AT[streams]) spawnStream(streams++);
      stepDrops(dt); stepSteam(dt);
      if (progress >= 1) { frame(t); finish(); return; }
    } else if (drops.length || steam.length) { stepDrops(dt); stepSteam(dt); }
    frame(t);
    raf = (freezing || holding || refreezing || closing || progress > 0 || writeT < WRITE_MS || drops.length || steam.length) ? requestAnimationFrame(loop) : 0;
  }
  function kick() { if (!raf && !done) { lastT = performance.now(); raf = requestAnimationFrame(loop); } }
  function wipe() { progress = 0; streams = 0; drops = []; steam = []; clearLayers(); }
  function setOrigin(x, y) { ox = x; oy = y; blurEl.style.setProperty('--mx', x + 'px'); blurEl.style.setProperty('--my', y + 'px'); }
  /* нажимать можно в любой момент: на том же месте таяние продолжается, в другом — старая проталина затягивается за 0.3 с */
  function down(e) {
    if (done) return;
    if (e.cancelable) e.preventDefault();
    const p = e.touches ? e.touches[0] : e, x = p.clientX, y = p.clientY;
    holding = true; hapT = 180;
    Sound.stopFreeze();
    if (closing) { closing.x = x; closing.y = y; kick(); return; }
    const intro = freezing;
    if (intro) { progress = 1 - ease(freeze); freezing = false; freeze = 1; }
    const same = !intro && Math.hypot(x - ox, y - oy) < Math.max(90, reachNow * .7);
    refreezing = false;
    if (progress < .02) { setOrigin(x, y); wipe(); }
    else if (!same) closing = { from: progress, t0: performance.now(), x, y };
    kick();
  }
  function up() {
    if (!holding || done) return;
    holding = false;
    if (!closing && progress > .02 && progress < 1) {
      H.notify('warning');
      let t; do { t = pick(TOASTS); } while (t === lastToast && TOASTS.length > 1);
      lastToast = t; toast(t);
      Sound.play('freeze', REFREEZE_MS / 1000);
      refreezing = true; growStart = performance.now(); growFrac = 0; p0 = progress;
    } else if (!closing) wipe();
    kick();
  }
  async function finish() {
    done = true; holding = false; hideToast();
    H.notify('success'); Sound.play('melt');
    flash.style.opacity = 1;
    FX.burst(innerWidth / 2, innerHeight * .45, 40);
    await sleep(700);
    // тёплое сообщение на ночном фоне: лёд и вспышка уходят, текст держится WARM_MS, дальше — кубик
    scr.classList.add('warmed');
    flash.style.opacity = 0;
    H.impact('soft');
    await sleep(WARM_MS);
    show(3);
  }
  function reset() {
    done = false; holding = false; refreezing = false; closing = null; writeT = 0;
    if (!built) build();
    wipe(); setOrigin(W / 2, Hh * .46);
    flash.style.opacity = 0;
    scr.classList.remove('warmed');
    cancelAnimationFrame(raf); raf = 0;
    if (TEST && params.has('still')) { // только для проверки: сразу замёрзший экран, ?p=0..1 — степень таяния
      freeze = 1; freezing = false; writeT = WRITE_MS; progress = parseFloat(params.get('p')) || 0;
      paint(1000, progress, false);
      for (let i = 0; i < 500 && progress > 0; i++) { if (i % 60 === 0 && streams < 7) spawnStream(streams++); stepDrops(16); }
      paint(1000, progress, false); return;
    }
    freeze = 0; freezing = true; freezeStart = performance.now();
    frame(freezeStart);
    Sound.play('freeze', FREEZE_MS / 1000);
    lastT = freezeStart; raf = requestAnimationFrame(loop);
  }
  img.onload = () => { imgOk = true; built = false; if (current === 2 && !raf) { build(); frame(performance.now()); } };
  img.src = FROST_SRC;
  safe(() => document.fonts.load('700 40px Caveat', ICE_WORDS));   // рукописный шрифт нужен холсту заранее
  scr.addEventListener('touchstart', down, { passive: false });
  scr.addEventListener('touchend', up); scr.addEventListener('touchcancel', up);
  scr.addEventListener('mousedown', down);
  addEventListener('mouseup', up);
  scr.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('resize', () => { built = false; });
  return { reset };
})();
