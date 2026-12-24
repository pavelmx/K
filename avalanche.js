'use strict';
/* ============ Экран 1: лавина (пасхалка «10 тапов») ============
   Сугроб падает сверху с глухим ударом и закрывает весь экран, дальше его надо разгрести свайпами.
   Два холста: snow — сам снег (стирается пальцем), dust — крошка из-под пальца. */
const Avalanche = (() => {
  const FALL_MS = 1050, EDGE = 150, BRUSH = 48, CELL = 22, DONE = .72, OUT_MS = 900;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let box = null, sctx = null, dctx = null, card = null, brush = null;
  let W = 0, Hh = 0, cells = [], left = 0, bits = [], raf = 0, last = 0, landed = false, finishing = false;
  let timers = [], path = 0, fresh = 0;
  const fingers = new Map();
  const rnd = (a, b) => a + Math.random() * (b - a);
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function canvas(h, dpr, cls) {
    const c = document.createElement('canvas');
    c.className = cls; c.width = W * dpr; c.height = h * dpr; c.style.height = h + 'px';
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [c, x];
  }
  function blob(x, cx, cy, r, rgb, a) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.28); x.fill();
  }
  // снег: сплошная масса с комковатым нижним краем, объёмными буграми и зернистостью
  function paint(x) {
    const base = Hh + 40, g = x.createLinearGradient(0, 0, 0, Hh + EDGE);
    g.addColorStop(0, '#dbe8fa'); g.addColorStop(.5, '#eef5ff'); g.addColorStop(1, '#cfe0f7');
    x.fillStyle = g; x.fillRect(0, 0, W, base);
    for (let px = -20; px < W + 40; px += rnd(22, 38)) { x.beginPath(); x.arc(px, base + rnd(-8, 34), rnd(30, 62), 0, 6.28); x.fill(); }
    x.globalCompositeOperation = 'source-atop';
    for (let i = 0, n = W * Hh / 2600; i < n; i++) {
      const cx = rnd(0, W), cy = rnd(0, Hh + EDGE), r = rnd(16, 58);
      blob(x, cx + r * .18, cy + r * .42, r, '112,146,200', .2); // тень под комом
      blob(x, cx, cy, r * .9, '255,255,255', .85);
    }
    for (let i = 0, n = W * Hh / 130; i < n; i++) {
      x.fillStyle = Math.random() < .55 ? 'rgba(255,255,255,.95)' : 'rgba(130,165,215,.35)';
      x.fillRect(rnd(0, W), rnd(0, Hh + EDGE), 1.3, 1.3);
    }
    x.globalCompositeOperation = 'source-over';
  }
  // кисть с рваным краем
  function makeBrush() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    blob(x, 64, 64, 52, '0,0,0', 1);
    x.fillStyle = '#000'; x.beginPath(); x.arc(64, 64, 38, 0, 6.28); x.fill();
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + rnd(-.2, .2); blob(x, 64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44, rnd(10, 19), '0,0,0', 1); }
    return c;
  }
  function puff(x, y, n, power) {
    for (let i = 0; i < n && bits.length < 420; i++) {
      bits.push({ x, y, vx: rnd(-1, 1) * power, vy: rnd(-1.3, .4) * power, r: rnd(1.5, 5.5), life: 1, k: rnd(.015, .035) });
    }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function frame(t) {
    const dt = Math.max(0, Math.min((t - last) / 16.7, 3)); last = t;
    dctx.clearRect(0, 0, W, Hh);
    bits = bits.filter(b => (b.life -= b.k * dt) > 0);
    for (const b of bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vy += .22 * dt;
      dctx.fillStyle = `rgba(190,214,248,${b.life})`;
      dctx.beginPath(); dctx.arc(b.x, b.y, b.r, 0, 6.28); dctx.fill();
    }
    raf = bits.length ? requestAnimationFrame(frame) : 0;
  }
  function land() {
    landed = true;
    H.impact('heavy'); later(() => H.impact('heavy'), 110); later(() => H.impact('medium'), 260);
    if (!calm) {
      $('#app').animate([0, 16, -11, 7, -4, 2, 0].map(y => ({ transform: `translateY(${y}px)` })), { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
      for (let i = 0; i < 9; i++) puff(W * i / 8, Hh - 8, 16, 6);
    }
    card.classList.add('on');
  }
  // стереть круг и отметить расчищенные клетки
  function stamp(x, y) {
    sctx.drawImage(brush, x - BRUSH, y - BRUSH, BRUSH * 2, BRUSH * 2);
    const cols = Math.ceil(W / CELL), R = BRUSH * .85;
    for (let cy = Math.max(0, Math.floor((y - R) / CELL)); cy <= Math.floor((y + R) / CELL); cy++) {
      for (let cx = Math.max(0, Math.floor((x - R) / CELL)); cx < cols && cx <= Math.floor((x + R) / CELL); cx++) {
        const i = cy * cols + cx;
        if (i < cells.length && !cells[i] && Math.hypot((cx + .5) * CELL - x, (cy + .5) * CELL - y) <= R) { cells[i] = 1; left--; }
      }
    }
  }
  function swipe(x0, y0, x1, y1, ms) {
    if (!landed || finishing) return;
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 10)), before = left;
    sctx.globalCompositeOperation = 'destination-out';
    for (let i = 1; i <= n; i++) stamp(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n);
    sctx.globalCompositeOperation = 'source-over';
    if (d > 3) puff(x1, y1, 5, 3.2);
    if (d > .8) { // дрожание стоящего пальца не в счёт
      fresh = left < before ? 1 : fresh * .85;
      Sound.scrape(d / Math.max(8, Math.min(ms, 60)), fresh);
      path += d;
      if (path > 90) { path = 0; H.impact('soft'); } // толчок — по пройденному пути, а не по времени
    }
    const cleared = 1 - left / cells.length;
    if (cleared > .12) card.classList.remove('on'); // плашка прочитана и не мешает разгребать
    if (cleared >= DONE) finish();
  }
  function finish() {
    finishing = true;
    Sound.scrapeStop();
    card.classList.remove('on'); box.classList.add('out');
    H.notify('success'); Sound.play('hearts');
    later(stop, OUT_MS);
  }
  function stop() {
    timers.forEach(clearTimeout); timers = [];
    cancelAnimationFrame(raf); raf = 0;
    Sound.scrapeStop();
    if (box) box.remove();
    box = null; bits = []; fingers.clear();
  }
  function start(text) {
    stop();
    W = innerWidth; Hh = innerHeight; landed = finishing = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    box = document.createElement('div'); box.id = 'avalanche';
    const [snow, sx] = canvas(Hh + EDGE, dpr, 'snow'); sctx = sx; paint(sctx);
    const [dust, dx] = canvas(Hh, dpr, 'dust'); dctx = dx;
    card = document.createElement('div'); card.className = 'avCard'; card.setAttribute('role', 'status');
    const p = document.createElement('p'); p.textContent = text;
    const s = document.createElement('small'); s.textContent = 'Смахивай снег пальцем';
    card.append(p, s);
    box.append(snow, dust, card);
    document.body.appendChild(box);
    brush = brush || makeBrush();
    cells = new Array(Math.ceil(W / CELL) * Math.ceil(Hh / CELL)).fill(0); left = cells.length;

    box.addEventListener('pointerdown', e => {
      fingers.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]);
      swipe(e.clientX, e.clientY, e.clientX, e.clientY, 16);
    });
    box.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId); if (!f) return;
      swipe(f[0], f[1], e.clientX, e.clientY, e.timeStamp - f[2]);
      fingers.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]);
    });
    ['pointerup', 'pointercancel'].forEach(ev => box.addEventListener(ev, e => {
      fingers.delete(e.pointerId);
      if (!fingers.size) Sound.scrapeStop();
    }));
    box.addEventListener('contextmenu', e => e.preventDefault());

    Sound.play('avalanche', FALL_MS / 1000);
    if (calm) { snow.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' }); later(land, 600); return; }
    // разгоняется, как падающая масса
    snow.animate([{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }], { duration: FALL_MS, easing: 'cubic-bezier(.55,0,.85,.45)' });
    later(land, FALL_MS);
  }
  return { start, stop, active: () => !!box };
})();

