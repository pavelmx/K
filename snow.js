'use strict';
/* ============ Экран 1: снег, который скапливается на плашках таймера и тает (пасхалка «метель») ============
   Свой холст поверх #s-wait: сугробы растут по скруглённому верху плашек, потом неровно тают и стекают каплями. */
const Snow = (() => {
  const GROW = 5000, MELT_AT = 6200, MELT = 4200, END = MELT_AT + MELT + 900, MAX_H = 19, R = 18, STEP = 2;
  const scr = $('#s-wait');
  let cv = null, ctx = null, raf = 0, t0 = 0, last = 0, caps = [], drops = [], dripped = false;

  const clamp01 = x => Math.max(0, Math.min(1, x));
  const smooth = x => x * x * (3 - 2 * x);
  // плавный случайный профиль: сумма двух синусов со случайной фазой
  const wave = () => { const a = Math.random() * 6.28, b = Math.random() * 6.28; return x => .5 + .3 * Math.sin(x / 11 + a) + .2 * Math.sin(x / 4.7 + b); };

  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (cv) cv.remove();
    cv = null; caps = []; drops = [];
  }
  function start(tiles) {
    stop();
    if (!tiles[0].offsetHeight) return; // таймер уже скрыт (время пришло)
    cv = document.createElement('canvas'); cv.id = 'snowCv'; cv.setAttribute('aria-hidden', 'true');
    scr.appendChild(cv);
    const dpr = Math.min(window.devicePixelRatio || 1, 2), box = cv.getBoundingClientRect();
    cv.width = box.width * dpr; cv.height = box.height * dpr;
    ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    caps = tiles.map(el => {
      const r = el.getBoundingClientRect();
      return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height, shape: wave(), weak: wave() };
    });
    dripped = false;
    t0 = last = performance.now(); raf = requestAnimationFrame(frame);
  }

  function drawCap(c, grow, melt) {
    const top = [], bottom = [];
    for (let i = 0, n = Math.ceil(c.w / STEP); i <= n; i++) {
      const x = i / n * c.w, dx = x < R ? R - x : x > c.w - R ? x - (c.w - R) : 0;
      const base = c.y + R - Math.sqrt(Math.max(0, R * R - dx * dx));       // повторяем скругление плашки
      const edge = Math.sqrt(clamp01(Math.min(x, c.w - x) / 14));
      const left = clamp01(1 - melt * (1.05 + .9 * c.weak(x)));              // тает пятнами
      const h = MAX_H * grow * (.5 + .7 * c.shape(x)) * edge * left;
      top.push([c.x + x, base - h]);
      bottom.push([c.x + x, base + Math.min(h, 7) * (.4 + .9 * c.weak(x + 40))]); // свес через край
    }
    const g = ctx.createLinearGradient(0, c.y - MAX_H, 0, c.y + R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.6, '#e6f1ff'); g.addColorStop(1, '#a9c8ee');
    ctx.save();
    ctx.globalAlpha = 1 - .35 * melt; ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(185,215,255,.75)'; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.moveTo(top[0][0], top[0][1]);
    for (const [x, y] of top) ctx.lineTo(x, y);
    for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i][0], bottom[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function spawnDrop() {
    const c = pick(caps), x = c.x + 8 + Math.random() * (c.w - 16);
    drops.push({ x, y: c.y + 4, y0: c.y + 4, end: c.y + c.h + 26 + Math.random() * 40, v: .2, r: 2 + Math.random() * 2, a: 1 });
  }
  function drawDrops(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.v = Math.min(3.4, d.v + .045 * dt); d.y += d.v * dt;
      if (d.y > d.end) d.a -= .07 * dt;
      if (d.a <= 0) { drops.splice(i, 1); continue; }
      const tail = Math.max(d.y0, d.y - 34), g = ctx.createLinearGradient(0, tail, 0, d.y);
      g.addColorStop(0, 'rgba(215,236,255,0)'); g.addColorStop(1, `rgba(215,236,255,${.6 * d.a})`);
      ctx.strokeStyle = g; ctx.lineWidth = d.r * .9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(d.x, tail); ctx.lineTo(d.x, d.y); ctx.stroke();
      ctx.fillStyle = `rgba(232,245,255,${.9 * d.a})`;
      ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 1.35, 0, 0, 6.28); ctx.fill();
      ctx.fillStyle = `rgba(255,224,160,${d.a})`; // тёплый блик
      ctx.beginPath(); ctx.arc(d.x - d.r * .3, d.y - d.r * .4, d.r * .35, 0, 6.28); ctx.fill();
    }
  }
  function frame(t) {
    const age = t - t0, dt = Math.min((t - last) / 16.7 || 1, 3); last = t;
    if (age >= END) { stop(); return; }
    raf = requestAnimationFrame(frame);
    const grow = 1 - Math.pow(1 - clamp01(age / GROW), 2), melt = smooth(clamp01((age - MELT_AT) / MELT));
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const c of caps) drawCap(c, grow, melt);
    if (melt > .04 && !dripped) { dripped = true; Sound.play('drip', MELT / 1000); }
    if (melt > .04 && melt < .9 && Math.random() < .28 * dt) spawnDrop();
    drawDrops(dt);
  }
  return { start, stop, active: () => !!raf, END };
})();
