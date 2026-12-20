'use strict';
/* ============ Экран 2: лёд ============ */
const Ice = (() => {
  const scr = $('#s-ice'), cv = $('#iceCv'), rcv = $('#rimCv'), c = cv.getContext('2d'), rc = rcv.getContext('2d');
  const heart = $('#heartWrap'), hint = $('#iceHint'), flash = $('#flash'), warm = scr.querySelector('.warm');
  const tex = document.createElement('canvas'), tc = tex.getContext('2d');
  const FREEZE_MS = 2600;
  let W = 0, Hh = 0, dpr = 1, built = false;
  let progress = 0, holding = false, raf = 0, lastT = 0, hapT = 0, done = false, ox = 0, oy = 0, lastToast = '';
  let freeze = 1, freezeStart = 0, freezing = false, warmT = 0;

  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const rnd = mulberry(20270101);
  const RP = [3, 5, 8, 13, 21].map((f, i) => ({ f, a: [.075, .055, .04, .028, .016][i], p: rnd() * 6.28, s: (rnd() - .5) * .0008 }));
  const BL = Array.from({ length: 7 }, () => ({ a: rnd() * 6.28, d: .85 + rnd() * .55, b: .07 + rnd() * .12, p: rnd() * 6.28 }));
  const ease = f => -(Math.cos(Math.PI * f) - 1) / 2;
  const clamp01 = x => Math.max(0, Math.min(1, x));

  /* ----- текстура инея (рисуется один раз) ----- */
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
  function build() {
    W = innerWidth; Hh = innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const n of [cv, rcv, tex]) { n.width = Math.round(W * dpr); n.height = Math.round(Hh * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); rc.setTransform(dpr, 0, 0, dpr, 0, 0); tc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = mulberry(7), k = W / 440;
    let g = tc.createLinearGradient(0, 0, W, Hh);
    g.addColorStop(0, 'rgba(222,240,255,.86)'); g.addColorStop(.5, 'rgba(188,218,248,.84)'); g.addColorStop(1, 'rgba(160,198,240,.88)');
    tc.fillStyle = g; tc.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 38; i++) {
      const x = r() * W, y = r() * Hh, rad = (40 + r() * 120) * k, gg = tc.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, 'rgba(255,255,255,' + (.10 + r() * .16) + ')'); gg.addColorStop(1, 'rgba(255,255,255,0)');
      tc.fillStyle = gg; tc.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g = tc.createRadialGradient(W / 2, Hh * .46, Math.min(W, Hh) * .22, W / 2, Hh * .46, Math.hypot(W, Hh) * .55);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.72)');
    tc.fillStyle = g; tc.fillRect(0, 0, W, Hh);
    const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    const seeds = [];
    for (let i = 0; i < 11; i++) {
      seeds.push([r() * W, 0, Math.PI / 2 + (r() - .5) * .7, 1]); seeds.push([r() * W, Hh, -Math.PI / 2 + (r() - .5) * .7, 1]);
    }
    for (let i = 0; i < 20; i++) {
      seeds.push([0, r() * Hh, (r() - .5) * .7, 1]); seeds.push([W, r() * Hh, Math.PI + (r() - .5) * .7, 1]);
    }
    seeds.push([0, 0, .78, 1.5], [W, 0, 2.36, 1.5], [0, Hh, -.78, 1.5], [W, Hh, -2.36, 1.5]);
    for (let i = 0; i < 26; i++) {
      const e = r() * .16, side = r() * 4 | 0;
      const x = side < 2 ? r() * W : (side === 2 ? W * e : W * (1 - e)), y = side < 2 ? (side ? Hh * (1 - e) : Hh * e) : r() * Hh;
      seeds.push([x, y, r() * 6.28, .45]);
    }
    for (const s of seeds) fern(paths, s[0], s[1], s[2], (70 + r() * 120) * k * s[3], 3, r);
    tc.lineCap = 'round';
    for (let d = 0; d < 4; d++) {
      tc.strokeStyle = 'rgba(205,232,255,.16)'; tc.lineWidth = 3.6 + d * .6; tc.stroke(paths[d]);
      tc.strokeStyle = 'rgba(255,255,255,' + (.42 + d * .12) + ')'; tc.lineWidth = .5 + d * .55; tc.stroke(paths[d]);
    }
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * Hh, s = .6 + r() * 1.6;
      tc.fillStyle = 'rgba(255,255,255,' + (.25 + r() * .6) + ')'; tc.beginPath(); tc.arc(x, y, s, 0, 6.28); tc.fill();
    }
    const nt = document.createElement('canvas'); nt.width = nt.height = 128;
    const nc = nt.getContext('2d'), id = nc.createImageData(128, 128);
    for (let i = 0; i < id.data.length; i += 4) { id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = r() * 70; }
    nc.putImageData(id, 0, 0);
    tc.fillStyle = tc.createPattern(nt, 'repeat'); tc.fillRect(0, 0, W, Hh);
    g = tc.createLinearGradient(0, 0, W, Hh * .6);
    g.addColorStop(.25, 'rgba(255,255,255,0)'); g.addColorStop(.42, 'rgba(255,255,255,.2)'); g.addColorStop(.55, 'rgba(255,255,255,0)');
    tc.fillStyle = g; tc.fillRect(0, 0, W, Hh);
    built = true;
  }

  /* ----- рваная «проталина» ----- */
  function rad(th, t) { let k = 1; for (const q of RP) k += q.a * Math.sin(q.f * th + q.p + q.s * t); return k; }
  function poly(ctx, cx, cy, r, t) {
    const N = r > 160 ? 110 : 64;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const th = i / N * 6.2832, rr = r * rad(th, t);
      i ? ctx.lineTo(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr) : ctx.moveTo(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr);
    }
    ctx.closePath();
  }
  function hole(ctx, cx, cy, r, t) {
    if (r < 1) return;
    ctx.globalCompositeOperation = 'destination-out';
    for (const [k, a] of [[1.12, .28], [1.06, .4], [1, 1]]) { ctx.fillStyle = 'rgba(0,0,0,' + a + ')'; poly(ctx, cx, cy, r * k, t); ctx.fill(); }
    for (const b of BL) {
      const bx = cx + Math.cos(b.a) * r * b.d, by = cy + Math.sin(b.a) * r * b.d, br = r * b.b;
      if (br < 3) continue;
      for (const [k, a] of [[1.3, .35], [1, 1]]) { ctx.fillStyle = 'rgba(0,0,0,' + a + ')'; poly(ctx, bx, by, br * k, t + b.p * 900); ctx.fill(); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function ring(ctx, cx, cy, r, t, cool) {
    if (r < 2) return;
    ctx.lineJoin = 'round';
    poly(ctx, cx, cy, r * 1.04, t);
    ctx.strokeStyle = cool ? 'rgba(190,225,255,.35)' : 'rgba(255,196,110,.3)'; ctx.lineWidth = 9;
    ctx.shadowColor = cool ? 'rgba(170,215,255,.9)' : 'rgba(255,180,80,.95)'; ctx.shadowBlur = 24; ctx.stroke();
    ctx.strokeStyle = cool ? 'rgba(255,255,255,.75)' : 'rgba(255,244,214,.8)'; ctx.lineWidth = 2.2; ctx.shadowBlur = 10; ctx.stroke();
    ctx.shadowBlur = 0;
  }
  const maxR = () => Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, Hh - oy), Math.hypot(W - ox, Hh - oy)) * 1.1;

  function paint(t) {
    if (!built) build();
    c.clearRect(0, 0, W, Hh); rc.clearRect(0, 0, W, Hh);
    c.drawImage(tex, 0, 0, W, Hh);
    if (freeze < 1) {
      const fr = (1 - ease(freeze)) * Math.hypot(W, Hh) * .62;
      hole(c, W / 2, Hh * .46, fr, t);
      if (freeze > .02) ring(rc, W / 2, Hh * .46, fr, t, true);
    } else if (progress > 0) {
      const r = progress * maxR();
      hole(c, ox, oy, r, t);
      if (progress < .98) ring(rc, ox, oy, r, t, false);
    }
    const o = clamp01((freeze - .6) / .4) * Math.max(0, 1 - progress * 2.2);
    heart.style.opacity = hint.style.opacity = o;
  }
  function loop(t) {
    if (done) return;
    const dt = Math.min(t - lastT, 50); lastT = t;
    if (freezing) { freeze = Math.min(1, (t - freezeStart) / FREEZE_MS); if (freeze >= 1) freezing = false; }
    else if (holding) {
      progress = Math.min(1, progress + dt / HOLD_MS);
      hapT += dt;
      if (hapT >= 180) { hapT = 0; H.impact('light'); Sound.play('crack'); }
      if (progress >= 1) { paint(t); finish(); return; }
    } else if (progress > 0) progress = Math.max(0, progress - dt / 1400);
    paint(t);
    raf = (freezing || holding || progress > 0) ? requestAnimationFrame(loop) : 0;
  }
  function kick() { if (!raf && !done) { lastT = performance.now(); raf = requestAnimationFrame(loop); } }
  function down(e) {
    if (done || freezing) return;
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
    }
    kick();
  }
  async function finish() {
    done = true; holding = false;
    H.notify('success'); Sound.play('chime');
    flash.style.opacity = 1;
    FX.burst(innerWidth / 2, innerHeight * .45, 40);
    await sleep(700);
    show(3);
    await sleep(900);
    flash.style.opacity = 0;
  }
  function reset() {
    done = false; holding = false; progress = 0;
    if (!built || W !== innerWidth || Hh !== innerHeight) build();
    ox = W / 2; oy = Hh * .46;
    warm.style.transition = 'none'; scr.classList.remove('warmed'); void warm.offsetWidth; warm.style.transition = '';
    clearTimeout(warmT); warmT = setTimeout(() => scr.classList.add('warmed'), 700);
    flash.style.opacity = 0;
    cancelAnimationFrame(raf); raf = 0;
    if (TEST && params.has('still')) { // только для проверки: сразу замёрзший экран, ?p=0..1 — степень таяния
      freeze = 1; freezing = false; progress = parseFloat(params.get('p')) || 0;
      warm.style.transition = 'none'; scr.classList.add('warmed');
      paint(1000); return;
    }
    freeze = 0; freezing = true; freezeStart = performance.now(); paint(freezeStart);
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
