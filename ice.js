'use strict';
/* ============ Экран 2: лёд (кинематографичный, многослойный Canvas 2D) ============ */
const Ice = (() => {
  const scr = $('#s-ice'), cv = $('#iceCv'), rcv = $('#rimCv'), c = cv.getContext('2d'), rc = rcv.getContext('2d');
  const heart = $('#heartWrap'), hint = $('#iceHint'), flash = $('#flash'), warm = scr.querySelector('.warm');
  const tex = document.createElement('canvas'), tc = tex.getContext('2d');
  const FREEZE_MS = 2600, TAU = Math.PI * 2;
  let W = 0, Hh = 0, dpr = 1, built = false;
  let progress = 0, holding = false, raf = 0, lastT = 0, hapT = 0, done = false, ox = 0, oy = 0, lastToast = '';
  let freeze = 1, freezeStart = 0, freezing = false, warmT = 0;
  const frost = document.createElement('canvas'), fc = frost.getContext('2d'); // кристаллы повторного замерзания
  const trail = document.createElement('canvas'), trc = trail.getContext('2d'); // влажные дорожки капель
  const REFREEZE_MS = 2600;
  let dropT = 0, drops = [], steam = [], branches = [], refreezing = false, nowT = 0;
  let holeR = 0, holeT = 0, growStart = 0, growFrac = 0, p0 = 0;

  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const rnd = mulberry(20270101);
  // сумма синусоид по углу — «языки» тепла
  const RP = [2, 3, 5, 8, 13, 21].map((f, i) => ({ f, a: [.07, .09, .06, .045, .03, .016][i], p: rnd() * 6.28, s: (rnd() - .5) * .0045 / Math.sqrt(f) }));
  const BL = Array.from({ length: 7 }, () => ({ a: rnd() * 6.28, d: .85 + rnd() * .55, b: .07 + rnd() * .12, p: rnd() * 6.28 }));
  const ease = f => -(Math.cos(Math.PI * f) - 1) / 2;
  const clamp01 = x => Math.max(0, Math.min(1, x));

  /* ----- текстура ледяной корки (рисуется один раз) ----- */
  function fern(paths, x, y, ang, len, depth, r) {
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len, P = paths[depth];
    P.moveTo(x, y); P.lineTo(x2, y2);
    if (depth <= 0 || len < 5) return;
    const n = 3 + (r() * 2 | 0);
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1), bx = x + (x2 - x) * t, by = y + (y2 - y) * t, bl = len * (.44 - .2 * t) * (.8 + .4 * r());
      fern(paths, bx, by, ang + 1.05 + (r() - .5) * .3, bl, depth - 1, r);
      fern(paths, bx, by, ang - 1.05 + (r() - .5) * .3, bl, depth - 1, r);
    }
  }
  function noiseTile(n, r, amax, tint) {
    const t = document.createElement('canvas'); t.width = t.height = n;
    const x = t.getContext('2d'), id = x.createImageData(n, n);
    for (let i = 0; i < id.data.length; i += 4) {
      id.data[i] = tint ? 200 + r() * 55 : 255; id.data[i + 1] = tint ? 225 + r() * 30 : 255; id.data[i + 2] = 255; id.data[i + 3] = r() * amax;
    }
    x.putImageData(id, 0, 0); return t;
  }
  function facets(r, k) {
    tc.lineJoin = 'round';
    for (let i = 0; i < 34; i++) {
      const cx = r() * W, cy = r() * Hh, n = 3 + (r() * 3 | 0), a0 = r() * TAU, rr = (40 + r() * 130) * k;
      tc.beginPath();
      for (let j = 0; j < n; j++) {
        const a = a0 + j / n * TAU + (r() - .5) * .8, d = rr * (.55 + r() * .6);
        j ? tc.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d) : tc.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      }
      tc.closePath();
      const g = tc.createLinearGradient(cx - rr, cy - rr, cx + rr, cy + rr), al = .06 + r() * .12;
      g.addColorStop(0, 'rgba(255,255,255,' + al + ')'); g.addColorStop(.5, 'rgba(170,215,255,' + al * .3 + ')'); g.addColorStop(1, 'rgba(255,255,255,' + al * .8 + ')');
      tc.fillStyle = g; tc.fill();
      tc.strokeStyle = 'rgba(255,255,255,' + (.14 + r() * .22) + ')'; tc.lineWidth = .6 + r() * .8; tc.stroke();
    }
  }
  function glints(r, k) {
    tc.globalCompositeOperation = 'lighter'; tc.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = r() * W, y = r() * Hh, s = (3 + r() * 9) * k;
      tc.strokeStyle = r() < .6 ? 'rgba(150,215,255,.55)' : 'rgba(255,200,230,.4)'; tc.lineWidth = .8;
      tc.shadowColor = 'rgba(170,225,255,.9)'; tc.shadowBlur = 6;
      tc.beginPath(); tc.moveTo(x - s, y); tc.lineTo(x + s, y); tc.moveTo(x, y - s * .8); tc.lineTo(x, y + s * .8); tc.stroke();
      tc.fillStyle = 'rgba(255,255,255,.9)'; tc.beginPath(); tc.arc(x, y, .9 + r() * .8, 0, TAU); tc.fill();
    }
    tc.shadowBlur = 0; tc.globalCompositeOperation = 'source-over';
  }
  function build() {
    W = innerWidth; Hh = innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const n of [cv, rcv, tex, frost, trail]) { n.width = Math.round(W * dpr); n.height = Math.round(Hh * dpr); }
    for (const x of [c, rc, tc, fc, trc]) x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = mulberry(7), k = W / 440;
    let g = tc.createLinearGradient(0, 0, W, Hh);
    g.addColorStop(0, 'rgba(214,236,255,.80)'); g.addColorStop(.5, 'rgba(176,210,246,.78)'); g.addColorStop(1, 'rgba(146,188,238,.84)');
    tc.fillStyle = g; tc.fillRect(0, 0, W, Hh);
    tc.imageSmoothingEnabled = true; tc.globalAlpha = .22; tc.drawImage(noiseTile(40, r, 255, true), 0, 0, W, Hh); tc.globalAlpha = 1; // морозная дымка
    for (let i = 0; i < 38; i++) {
      const x = r() * W, y = r() * Hh, rad = (40 + r() * 120) * k, gg = tc.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, 'rgba(255,255,255,' + (.08 + r() * .14) + ')'); gg.addColorStop(1, 'rgba(255,255,255,0)');
      tc.fillStyle = gg; tc.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    facets(r, k);
    g = tc.createRadialGradient(W / 2, Hh * .46, Math.min(W, Hh) * .2, W / 2, Hh * .46, Math.hypot(W, Hh) * .55);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(240,250,255,.74)');
    tc.fillStyle = g; tc.fillRect(0, 0, W, Hh);
    const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()], seeds = [];
    for (let i = 0; i < 12; i++) {
      seeds.push([r() * W, 0, Math.PI / 2 + (r() - .5) * .7, 1], [r() * W, Hh, -Math.PI / 2 + (r() - .5) * .7, 1]);
    }
    for (let i = 0; i < 22; i++) {
      seeds.push([0, r() * Hh, (r() - .5) * .7, 1], [W, r() * Hh, Math.PI + (r() - .5) * .7, 1]);
    }
    seeds.push([0, 0, .78, 1.5], [W, 0, 2.36, 1.5], [0, Hh, -.78, 1.5], [W, Hh, -2.36, 1.5]);
    for (let i = 0; i < 30; i++) {
      const e = r() * .16, side = r() * 4 | 0;
      const x = side < 2 ? r() * W : (side === 2 ? W * e : W * (1 - e)), y = side < 2 ? (side ? Hh * (1 - e) : Hh * e) : r() * Hh;
      seeds.push([x, y, r() * TAU, .45]);
    }
    for (const s of seeds) fern(paths, s[0], s[1], s[2], (70 + r() * 120) * k * s[3], 3, r);
    tc.lineCap = 'round';
    for (let d = 0; d < 4; d++) {
      tc.strokeStyle = 'rgba(150,205,255,.18)'; tc.lineWidth = 4 + d * .7; tc.shadowColor = 'rgba(150,210,255,.8)'; tc.shadowBlur = 8; tc.stroke(paths[d]);
      tc.shadowBlur = 0; tc.strokeStyle = 'rgba(255,255,255,' + (.42 + d * .12) + ')'; tc.lineWidth = .5 + d * .55; tc.stroke(paths[d]);
    }
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * Hh, s = .6 + r() * 1.6;
      tc.fillStyle = 'rgba(255,255,255,' + (.25 + r() * .6) + ')'; tc.beginPath(); tc.arc(x, y, s, 0, TAU); tc.fill();
    }
    tc.fillStyle = tc.createPattern(noiseTile(128, r, 90, false), 'repeat'); tc.fillRect(0, 0, W, Hh); // зернистость инея
    g = tc.createLinearGradient(0, 0, W, Hh * .6);
    g.addColorStop(.25, 'rgba(255,255,255,0)'); g.addColorStop(.42, 'rgba(255,255,255,.2)'); g.addColorStop(.55, 'rgba(255,255,255,0)');
    tc.fillStyle = g; tc.fillRect(0, 0, W, Hh);
    glints(r, k);
    built = true;
  }
  /* ----- живая проталина: радиус модулирован суммой синусоид по углу ----- */
  function rad(th, t) { let k = 1; for (const q of RP) k += q.a * Math.sin(q.f * th + q.p + q.s * t); return k; }
  function polyPath(ctx, cx, cy, r, t) {
    const N = r > 160 ? 120 : 72;
    for (let i = 0; i <= N; i++) {
      const th = i / N * TAU, rr = r * rad(th, t), x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  function poly(ctx, cx, cy, r, t) { ctx.beginPath(); polyPath(ctx, cx, cy, r, t); }
  // мягкая кисть: destination-out, несколько слоёв — мягкий край
  // размытая заливка: фигура рисуется далеко за экраном, на холст попадает только её тень со смещением
  const FAR = 6000;
  function softFill(ctx, cx, cy, r, t, blur, a) {
    ctx.save();
    ctx.fillStyle = '#000'; ctx.shadowColor = 'rgba(0,0,0,' + a + ')';
    ctx.shadowBlur = blur * dpr; ctx.shadowOffsetX = FAR * dpr; ctx.shadowOffsetY = 0;
    poly(ctx, cx - FAR, cy, r, t); ctx.fill();
    ctx.restore();
  }
  function hole(ctx, cx, cy, r, t) {
    if (r < 1) return;
    const b = 16 + Math.min(r * .09, 30); // ширина размытия края
    ctx.globalCompositeOperation = 'destination-out';
    softFill(ctx, cx, cy, r * 1.04, t, b * 1.7, .7);
    softFill(ctx, cx, cy, r * .98, t, b, 1);
    for (const q of BL) {
      const bx = cx + Math.cos(q.a) * r * q.d, by = cy + Math.sin(q.a) * r * q.d, br = r * q.b;
      if (br < 6) continue;
      softFill(ctx, bx, by, br, t + q.p * 900, Math.max(6, b * .7), 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // кромка: «мокрый» блик воды + тёплое янтарное свечение (cool — для замерзания)
  function ring(ctx, cx, cy, r, t, cool) {
    if (r < 2) return;
    // мягкое «дышащее» свечение без чёткой линии: широкие размытые штрихи со смещением за экран
    const pulse = .85 + .15 * Math.sin(t / 380), b = 18 + Math.min(r * .09, 30);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.shadowOffsetX = FAR * dpr;
    const pass = (k, lw, blur, col) => {
      ctx.beginPath(); polyPath(ctx, cx - FAR, cy, r * k, t);
      ctx.lineWidth = lw; ctx.strokeStyle = '#000'; ctx.shadowColor = col; ctx.shadowBlur = blur * dpr; ctx.stroke();
    };
    pass(1.02, b * 1.1, b * 2.2, cool ? 'rgba(110,175,255,' + .5 * pulse + ')' : 'rgba(255,150,50,' + .55 * pulse + ')');
    pass(1.0, b * .5, b * 1.1, cool ? 'rgba(190,230,255,' + .55 * pulse + ')' : 'rgba(255,205,120,' + .6 * pulse + ')');
    pass(.99, b * .22, b * .6, 'rgba(255,248,230,' + .35 * pulse + ')'); // влажный мягкий блик воды
    ctx.restore();
  }
  const maxR = () => Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, Hh - oy), Math.hypot(W - ox, Hh - oy)) * 1.1;

  /* ----- капли конденсата: стекают вниз и прорезают влажную дорожку ----- */
  function clearLayers() { fc.clearRect(0, 0, W, Hh); trc.clearRect(0, 0, W, Hh); }
  function spawnDrop(t) {
    if (drops.length > 40 || holeR < 25) return;
    let th = Math.random() * TAU; if (Math.sin(th) < -.3 && Math.random() < .7) th = -th; // чаще на нижней половине
    const rr = holeR * rad(th, t) * 1.01, x = ox + Math.cos(th) * rr, y = oy + Math.sin(th) * rr;
    drops.push({ x, y, px: x, py: y, r: 5.5 + Math.random() * 4.5, v: 0, vx: 0, vmax: .05 + Math.random() * .09, stick: 250 + Math.random() * 700 });
  }
  function stepDrops(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.px = d.x; d.py = d.y;
      if (d.stick > 0) { d.stick -= dt; d.r += .0007 * dt; }
      else {
        const f = dt / 16.7;
        d.v = Math.min(d.vmax, d.v + .00016 * dt);
        d.vx += (Math.random() - .5) * .0016 * dt; d.vx = Math.max(-.03, Math.min(.03, d.vx)) * Math.pow(.985, f); // случайный снос в сторону
        if (Math.random() < .005 * f) d.v = Math.min(d.vmax * 1.4, d.v + .02 + Math.random() * .03); // рывок вниз
        if (Math.random() < .004 * f) { d.stick = 120 + Math.random() * 450; d.v *= .15; d.vx *= .3; } // «залипание» на стекле
        d.y += d.v * dt; d.x += d.vx * dt;
        d.r = Math.max(3, d.r - d.v * dt * .002);
        trc.lineCap = 'round'; trc.strokeStyle = 'rgba(255,255,255,.55)'; trc.lineWidth = Math.max(1.2, d.r * .5);
        trc.beginPath(); trc.moveTo(d.px, d.py); trc.lineTo(d.x, d.y); trc.stroke();
      }
      if (d.y > Hh + 20) drops.splice(i, 1);
    }
  }
  function drawDrops(ctx, a) {
    ctx.save(); ctx.globalAlpha = a;
    for (const d of drops) {
      const x = d.x, y = d.y, r = d.r, ry = r * (1.05 + d.v * 3);
      ctx.fillStyle = 'rgba(70,30,40,.22)'; ctx.beginPath(); ctx.ellipse(x + r * .15, y + ry * .9, r * 1.05, r * .45, 0, 0, TAU); ctx.fill(); // мягкая тень снизу
      const g = ctx.createRadialGradient(x - r * .25, y - ry * .3, 0, x, y, ry * 1.15);
      g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(.6, 'rgba(255,230,220,.2)'); g.addColorStop(1, 'rgba(90,60,90,.38)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * .85, ry, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = .8; ctx.beginPath(); ctx.arc(x, y, r * .72, .25 * Math.PI, .75 * Math.PI); ctx.stroke(); // отсвет снизу
      ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.ellipse(x - r * .3, y - ry * .42, r * .26, r * .17, -.5, 0, TAU); ctx.fill(); // блик сверху
    }
    ctx.restore();
  }

  /* ----- пар от точки касания ----- */
  function stepSteam(dt) {
    if (holding && progress < 1) for (let n = Math.random() < dt / 24 ? 1 : 0; n > 0; n--)
      steam.push({ x: ox + (Math.random() - .5) * 40, y: oy + (Math.random() - .5) * 20, vx: (Math.random() - .5) * .015, vy: -(.03 + Math.random() * .045), r: 8 + Math.random() * 9, life: 1, dl: .00032 + Math.random() * .0004, ph: Math.random() * 6 });
    for (let i = steam.length - 1; i >= 0; i--) {
      const s = steam[i]; s.y += s.vy * dt; s.x += s.vx * dt + Math.sin(nowT / 500 + s.ph) * .05; s.r += .007 * dt; s.life -= s.dl * dt;
      if (s.life <= 0) steam.splice(i, 1);
    }
    if (steam.length > 120) steam.splice(0, steam.length - 120);
  }
  function drawSteam(ctx) {
    for (const s of steam) {
      const a = Math.sin(Math.min(1, s.life) * Math.PI) * .13, g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
      g.addColorStop(0, 'rgba(255,248,240,' + a + ')'); g.addColorStop(1, 'rgba(255,248,240,0)');
      ctx.fillStyle = g; ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
  }

  /* ----- повторное замерзание: рост ледяных дендритов (source-over) ----- */
  const STEP = 6;
  function startRefreeze(t) {
    Sound.play('freeze', REFREEZE_MS / 1000);
    refreezing = true; growStart = t; growFrac = 0; holeT = t; holeR = progress * maxR(); p0 = progress;
    branches = []; fc.clearRect(0, 0, W, Hh);
    const n = 25 + (Math.random() * 6 | 0); // 25–30 основных ветвей
    for (let i = 0; i < n; i++) {
      const th = (i + Math.random() * .7) / n * TAU, rr = holeR * rad(th, holeT), x = ox + Math.cos(th) * rr, y = oy + Math.sin(th) * rr;
      const len = rr * (.95 + Math.random() * .15);
      branches.push({ x, y, a: Math.atan2(oy - y, ox - x) + (Math.random() - .5) * .5, left: len, w: 2 + Math.random() * .8, d: 0, acc: 0, sp: len / (REFREEZE_MS * .75), sg: 0, gap: 20 + Math.random() * 12, alive: true });
    }
  }
  function stepBranches(dt) {
    const n0 = branches.length;
    for (let i = 0; i < n0; i++) {
      const b = branches[i]; if (!b.alive) continue;
      b.acc += b.sp * dt;
      while (b.acc >= STEP && b.left > 0) {
        b.acc -= STEP;
        const nx = b.x + Math.cos(b.a) * STEP, ny = b.y + Math.sin(b.a) * STEP;
        fc.lineCap = 'round';
        fc.strokeStyle = 'rgba(150,210,255,.26)'; fc.lineWidth = b.w * 3.2; fc.beginPath(); fc.moveTo(b.x, b.y); fc.lineTo(nx, ny); fc.stroke();
        fc.strokeStyle = 'rgba(255,255,255,.92)'; fc.lineWidth = b.w; fc.beginPath(); fc.moveTo(b.x, b.y); fc.lineTo(nx, ny); fc.stroke();
        b.left -= STEP; b.sg += STEP;
        if (b.sg >= b.gap && b.d < 2 && branches.length < 900) { // боковые отростки под ±50°
          b.sg = 0;
          for (const s of [-1, 1]) {
            const L = Math.min(b.left * .42, b.d ? 46 : 90);
            if (L > 10) branches.push({ x: nx, y: ny, a: b.a + s * 0.873, left: L, w: b.w * .62, d: b.d + 1, acc: 0, sp: b.sp * .8, sg: 0, gap: b.gap * .8, alive: true });
          }
        }
        b.x = nx; b.y = ny; b.a += (Math.random() - .5) * .38; // ломаная траектория
        if (b.d === 0) { let da = Math.atan2(oy - b.y, ox - b.x) - b.a; da = Math.atan2(Math.sin(da), Math.cos(da)); b.a += da * .06; }
      }
      if (b.left <= 0) b.alive = false;
    }
  }
  function drawTips(ctx) { // мерцающие кончики растущих кристаллов
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#bfe8ff';
    let n = 0;
    for (let i = 0; i < branches.length && n < 110; i++) {
      const b = branches[i]; if (!b.alive || b.d > 1) continue; n++;
      const tw = .75 + .5 * Math.sin(nowT / 60 + i * 1.7);
      ctx.shadowBlur = 10 + 10 * tw; ctx.globalAlpha = .75 + .25 * tw;
      ctx.beginPath(); ctx.arc(b.x, b.y, (b.w * .9 + .8) * tw + .4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function startIntro() { // кристаллы растут от краёв экрана к центру
    branches = []; fc.clearRect(0, 0, W, Hh);
    const cx = W / 2, cy = Hh * .46, n = 46, per = 2 * (W + Hh);
    for (let i = 0; i < n; i++) {
      let s = (i + Math.random() * .8) / n * per, x, y;
      if (s < W) { x = s; y = 0; } else if ((s -= W) < Hh) { x = W; y = s; } else if ((s -= Hh) < W) { x = W - s; y = Hh; } else { x = 0; y = Hh - (s - W); }
      const len = Math.hypot(cx - x, cy - y) * (.8 + Math.random() * .25);
      branches.push({ x, y, a: Math.atan2(cy - y, cx - x) + (Math.random() - .5) * .6, left: len, w: 2.2 + Math.random() * .9, d: 0, acc: 0, sp: len / (FREEZE_MS * .75), sg: 0, gap: 22 + Math.random() * 14, alive: true });
    }
  }
  function finishRefreeze() {
    tc.drawImage(frost, 0, 0, W, Hh); // кристаллы остаются на льду
    fc.clearRect(0, 0, W, Hh); trc.clearRect(0, 0, W, Hh);
    branches = []; drops = []; steam = []; refreezing = false; progress = 0; holeR = 0;
  }

  /* ----- кадр ----- */
  function paint(t) {
    if (!built) build();
    nowT = t;
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.clearRect(0, 0, W, Hh); rc.clearRect(0, 0, W, Hh);
    if (freeze >= 1) c.drawImage(tex, 0, 0, W, Hh);
    const wetA = refreezing ? 1 - growFrac : 1;
    if (freeze < 1) {
      // первое замерзание: кристаллы растут от краёв, затем проступает корка
      const fa = clamp01((freeze - .3) / .7);
      c.globalAlpha = fa * fa; c.drawImage(tex, 0, 0, W, Hh);
      c.globalAlpha = 1 - fa * fa * .9; c.drawImage(frost, 0, 0, W, Hh); c.globalAlpha = 1;
      drawTips(rc);
    } else if (refreezing) {
      hole(c, ox, oy, holeR, holeT);
      wetTrails(.6 * wetA);
      const fa = clamp01((growFrac - .3) / .7); // лёд «затягивает» проталину
      if (fa > 0) { c.save(); poly(c, ox, oy, holeR * 1.1, holeT); c.clip(); c.globalAlpha = fa * fa; c.drawImage(tex, 0, 0, W, Hh); c.restore(); }
      c.drawImage(frost, 0, 0, W, Hh);
      rc.save(); rc.globalAlpha = wetA; ring(rc, ox, oy, holeR, holeT, true); rc.restore();
      drawTips(rc);
    } else if (progress > 0) {
      hole(c, ox, oy, holeR, t);
      wetTrails(.6);
      if (progress < .98) ring(rc, ox, oy, holeR, t, false);
    }
    if (drops.length || steam.length) { drawSteam(rc); drawDrops(rc, wetA); }
    const o = clamp01((freeze - .6) / .4) * Math.max(0, 1 - progress * 2.2);
    heart.style.opacity = hint.style.opacity = o;
  }
  function wetTrails(a) { // влажные дорожки в инее
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = a; c.drawImage(trail, 0, 0, W, Hh);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  function loop(t) {
    if (done) return;
    const dt = Math.min(t - lastT, 50); lastT = t; nowT = t;
    if (freezing) {
      freeze = Math.min(1, (t - freezeStart) / FREEZE_MS); stepBranches(dt);
      if (freeze >= 1) { freezing = false; branches = []; fc.clearRect(0, 0, W, Hh); }
    }
    else if (refreezing) {
      growFrac = clamp01((t - growStart) / REFREEZE_MS);
      stepBranches(dt); stepDrops(dt); stepSteam(dt);
      progress = p0 * (1 - ease(growFrac));
      if (growFrac >= 1) finishRefreeze();
    } else if (holding) {
      progress = Math.min(1, progress + dt / HOLD_MS); holeR = progress * maxR();
      hapT += dt;
      if (hapT >= 180) { hapT = 0; H.impact('light'); Sound.play('crack', progress); }
      dropT -= dt; if (dropT <= 0) { dropT = 160 + Math.random() * 300; spawnDrop(t); }
      stepDrops(dt); stepSteam(dt);
      if (progress >= 1) { paint(t); finish(); return; }
    } else if (drops.length || steam.length) { stepDrops(dt); stepSteam(dt); }
    paint(t);
    Sound.melt(progress, holding);
    raf = (freezing || holding || refreezing || progress > 0 || drops.length || steam.length) ? requestAnimationFrame(loop) : 0;
  }
  function kick() { if (!raf && !done) { lastT = performance.now(); raf = requestAnimationFrame(loop); } }
  function down(e) {
    if (done || freezing || refreezing) return;
    if (e.cancelable) e.preventDefault();
    const p = e.touches ? e.touches[0] : e;
    if (progress < 0.02) { ox = p.clientX; oy = p.clientY; }
    holding = true; hapT = 180; kick();
  }
  function up() {
    if (!holding || done) return;
    holding = false;
    if (progress > 0.02 && progress < 1) {
      H.notify('warning');
      let t; do { t = pick(TOASTS); } while (t === lastToast && TOASTS.length > 1);
      lastToast = t; toast(t);
      startRefreeze(performance.now());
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
    done = false; holding = false; progress = 0; refreezing = false; drops = []; steam = []; branches = []; holeR = 0;
    build(); // свежая корка (без кристаллов прошлого прохода)
    ox = W / 2; oy = Hh * .46;
    warm.style.transition = 'none'; scr.classList.remove('warmed'); void warm.offsetWidth; warm.style.transition = '';
    clearTimeout(warmT); warmT = setTimeout(() => scr.classList.add('warmed'), 700);
    flash.style.opacity = 0;
    heart.style.transition = hint.style.transition = 'none'; heart.style.opacity = hint.style.opacity = 0; // без «вспышки» сердца до заморозки
    void heart.offsetWidth; heart.style.transition = hint.style.transition = '';
    cancelAnimationFrame(raf); raf = 0;
    if (TEST && params.has('still')) { // только для проверки: сразу замёрзший экран, ?p=0..1 — степень таяния
      freeze = 1; freezing = false; progress = parseFloat(params.get('p')) || 0; holeR = progress * maxR();
      warm.style.transition = 'none'; scr.classList.add('warmed');
      for (let i = 0; i < 160 && progress > 0; i++) { if (i % 6 === 0) spawnDrop(1000); stepDrops(16); }
      paint(1000); return;
    }
    freeze = 0; freezing = true; freezeStart = performance.now(); startIntro(); paint(freezeStart);
    Sound.play('freeze', FREEZE_MS / 1000);
    lastT = freezeStart; raf = requestAnimationFrame(loop);
  }
  scr.addEventListener('touchstart', down, { passive: false });
  scr.addEventListener('touchend', up); scr.addEventListener('touchcancel', up);
  scr.addEventListener('mousedown', down);
  addEventListener('mouseup', up);
  scr.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('resize', () => { built = false; });
  return { reset };
})();
