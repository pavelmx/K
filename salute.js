'use strict';
/* ============ Новогодний салют после обнуления таймера (экран 1, около 29 секунд) ============
   Пионы → хризантемы с треском → золотые ивы (гладкие длинные нити, без треска) →
   искристые ивы (без линий: облака искр и треск) → огромный золотой шар. Холст живёт только во время салюта. */
const Salute = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAU = 6.2832, END = 30600;
  const PAL = { rose: '255,110,150', gold: '255,200,100', amber: '255,170,70', white: '255,248,230', aqua: '110,225,255', green: '130,255,170', violet: '190,140,255', red: '255,85,85' };
  let ctx = null, W = 0, Hh = 0, running = false, bits = [], dust = [];

  const clamp = x => Math.max(0, Math.min(1, x));
  const out3 = t => 1 - Math.pow(1 - clamp(t), 3);
  const expo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t)));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const N = n => (calm ? Math.round(n / 3) : n);
  const R = () => Math.min(W, 440) / 440, V = () => Math.min(Hh, 956) / 956; // масштаб под размер экрана

  const sprites = {};
  function sprite(rgb) {
    if (sprites[rgb]) return sprites[rgb];
    const s = document.createElement('canvas'); s.width = s.height = 64;
    const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(.25, `rgba(${rgb},.6)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (sprites[rgb] = s);
  }
  function glow(x, y, r, rgb, a) {
    if (a <= .005 || r <= 0) return;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(sprite(rgb), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // чёткая искра для последних залпов: плотная точка с узкой кромкой вместо широкого размытого ореола
  const crisps = {};
  function dot(x, y, r, rgb, a) {
    if (a <= .005) return;
    let s = crisps[rgb];
    if (!s) {
      s = crisps[rgb] = document.createElement('canvas'); s.width = s.height = 32;
      const c = s.getContext('2d'), g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(.6, `rgba(${rgb},1)`); g.addColorStop(.78, `rgba(${rgb},.25)`); g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    }
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(s, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  // частица: скорость, тяжесть g, сопротивление drag, время жизни (мс), длина следа trail, shed — сыплет искры
  const bit = (x, y, vx, vy, c, o) => bits.push(Object.assign({ x, y, vx, vy, c, g: .035, drag: .965, life: 1700, age: 0, size: 3.6, trail: 11, step: 1, tick: 0, hist: [] }, o));
  // проекция сферы: искры заполняют весь шар и гуще по краю, а не лежат тонким кольцом
  function ring(x, y, n, v, c, o, jitter = .06) {
    for (let i = 0, m = N(n); i < m; i++) {
      const a = i / m * TAU + rnd(-jitter, jitter), z = Math.random() * .92, s = v * R() * Math.sqrt(1 - z * z) * (1 + rnd(-jitter, jitter));
      bit(x, y, Math.cos(a) * s, Math.sin(a) * s, c, o);
    }
  }
  const pion = (c, c2, v) => (x, y) => { ring(x, y, 130, v, c, { life: 1900 }); ring(x, y, 50, v * .48, c2, { life: 1400 }); };
  const chrys = (c, c2) => (x, y) => {
    ring(x, y, 88, 6.9, c, { trail: 13, life: 2100, g: .029, crackle: true });
    ring(x, y, 54, 4.6, c2, { life: 2000, g: .029, crackle: true });
    ring(x, y, 28, 2.3, PAL.white, { life: 1900, g: .029, crackle: true });
  };
  // золотая ива: гладкие длинные нити; sparks — вместо линий остаётся облако мерцающих искр
  const willow = (n, v, sparks) => (x, y) => {
    for (let i = 0, m = N(n); i < m; i++) {
      const a = i / m * TAU + rnd(-.08, .08), s = (.3 + .7 * Math.sqrt(Math.random())) * v * R();
      bit(x, y, Math.cos(a) * s, Math.sin(a) * s * .8 - 2.2, i % 5 ? PAL.gold : PAL.amber, {
        g: rnd(.07, .095) * V(), drag: .956, life: rnd(4400, 5800), size: rnd(2.4, 3.3),
        trail: sparks ? 0 : 40, step: 3, long: !sparks, shed: sparks ? .36 : 0, crisp: sparks
      });
    }
  };
  function grand(x, y) { // огромный золотой шар на всё небо: искры и треск
    ring(x, y, 230, 10.5, PAL.gold, { trail: 0, shed: .22, life: 4600, g: .03 * V(), drag: .957, crackle: true, crisp: true }, .03);
    ring(x, y, 140, 7.2, PAL.amber, { trail: 0, shed: .2, life: 4000, g: .028, crackle: true, crisp: true }, .08);
    ring(x, y, 100, 4.2, PAL.gold, { trail: 0, shed: .15, life: 3600, g: .025, crackle: true, crisp: true }, .1);
    ring(x, y, 50, 2, PAL.white, { life: 2400, g: .02, crackle: true, crisp: true });
  }

  // at — запуск (мс), rise — подъём ракеты
  const shot = (at, kind, x, y, c, make, rise = 850) => ({ at, kind, x, y, c, make, rise });
  const PROGRAM = [
    shot(200, 'pion', .5, .3, PAL.rose, pion(PAL.rose, PAL.white, 7.6)),
    shot(1900, 'pion', .28, .24, PAL.aqua, pion(PAL.aqua, PAL.white, 6.4)),
    shot(3200, 'pion', .72, .36, PAL.violet, pion(PAL.violet, PAL.gold, 6.4)),
    shot(4300, 'pion', .42, .17, PAL.green, pion(PAL.green, PAL.white, 5.8)),
    shot(6000, 'chrys', .5, .27, PAL.aqua, chrys(PAL.aqua, PAL.violet)),
    shot(7900, 'chrys', .3, .34, PAL.red, chrys(PAL.red, PAL.gold)),
    shot(9200, 'chrys', .72, .22, PAL.violet, chrys(PAL.violet, PAL.green)),
    shot(11400, 'willow', .5, .22, PAL.gold, willow(130, 11.5, false), 1100),
    shot(13800, 'willow', .26, .3, PAL.gold, willow(90, 8.5, false), 1000),
    shot(14500, 'willow', .74, .27, PAL.gold, willow(90, 8.5, false), 1000),
    shot(19200, 'spark', .5, .22, PAL.gold, willow(165, 11, true), 1000),
    shot(20900, 'spark', .24, .31, PAL.amber, willow(100, 8, true)),
    shot(21500, 'spark', .76, .28, PAL.amber, willow(100, 8, true)),
    shot(23900, 'grand', .5, .32, PAL.gold, grand, 1200)
  ];

  function line(h, from, to, alpha, c, width) {
    ctx.strokeStyle = `rgba(${c},${alpha})`; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(h[from], h[from + 1]);
    for (let j = from + 2; j <= to; j += 2) ctx.lineTo(h[j], h[j + 1]);
    ctx.stroke();
  }
  function drawBits(age, dt) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = bits.length - 1; i >= 0; i--) {
      const p = bits[i];
      p.age += dt * 16.7;
      const k = p.age / p.life;
      if (k >= 1) { bits.splice(i, 1); continue; }
      const d = Math.pow(p.drag, dt);
      p.vx *= d; p.vy = p.vy * d + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.trail && (p.tick += dt) >= p.step) {
        p.tick = 0; p.hist.push(p.x, p.y);
        while (p.hist.length > p.trail * 2) p.hist.splice(0, 2);
      }
      if (p.shed && Math.random() < p.shed * dt * (1 - k * .6))
        dust.push({ x: p.x + rnd(-3, 3), y: p.y + rnd(-3, 3), c: p.c, life: 1, fade: rnd(.012, .024), s: rnd(2, 4.6), ph: rnd(0, TAU), crisp: p.crisp });
      const a = 1 - k * k, h = p.hist, m = h.length;
      if (m) {
        if (p.long) { // нить: ярче и толще к голове
          const s1 = Math.floor(m / 6) * 2, s2 = Math.floor(m / 3) * 2;
          line(h, 0, s1, a * .2, p.c, p.size * .35);
          line(h, s1, s2, a * .45, p.c, p.size * .55);
          line(h, s2, m - 2, a * .75, p.c, p.size * .7);
        } else line(h, 0, m - 2, a * .55, p.c, p.size * .45);
        ctx.beginPath(); ctx.moveTo(h[m - 2], h[m - 1]); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      const spark = p.crackle && k > .5 && Math.random() < .14;
      if (p.crisp) { // чёткая точка с белым центром, без ореола
        // моргает, как хризантема с треском, но вспышка — плотная точка с едва заметным ореолом
        if (spark) glow(p.x, p.y, p.size * 2.2, '255,255,240', .35);
        dot(p.x, p.y, p.size * (spark ? 1.7 : .85), spark ? '255,255,240' : p.c, spark ? 1 : a);
        dot(p.x, p.y, p.size * .45, '255,250,235', a);
        continue;
      }
      glow(p.x, p.y, p.size * (spark ? 3.8 : 2.7), spark ? '255,255,240' : p.c, spark ? 1 : a);
      glow(p.x, p.y, p.size * .95, '255,250,235', a * .85); // раскалённое ядро — искры не бледнеют на телефоне
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const s = dust[i];
      if ((s.life -= s.fade * dt) <= 0) { dust.splice(i, 1); continue; }
      s.y += .28 * dt;
      const flash = Math.sin(age / 55 + s.ph * 7) > .86; // искра коротко вспыхивает белым — «треск»
      if (s.crisp) dot(s.x, s.y, s.s * (flash ? 1.15 : .5), flash ? '255,255,240' : s.c, flash ? 1 : s.life * 1.5);
      else glow(s.x, s.y, s.s * (flash ? 2.2 : 1.3), flash ? '255,255,240' : s.c, flash ? s.life * 1.4 : s.life);
    }
  }

  /* on.launch(rise) — ракета пошла; on.burst(kind) — разрыв (звук, вибрация). Промис — когда всё догорело */
  function play(on) {
    running = true; bits = []; dust = [];
    W = innerWidth; Hh = innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = document.createElement('canvas'); cv.id = 'saluteCv'; cv.setAttribute('aria-hidden', 'true');
    cv.width = W * dpr; cv.height = Hh * dpr;
    ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    document.body.insertBefore(cv, document.getElementById('winter') || $('#fx')); // небо: ёлка остаётся перед салютом
    // «камера» смотрит вверх: поляна уходит вниз и размывается; после последнего залпа возвращается (style.css)
    document.body.classList.add('look-up');
    let downAt = Infinity;
    const rockets = PROGRAM.map(r => Object.assign({}, r)), flashes = [];

    return new Promise(done => {
      let t0 = performance.now(), last = t0, age = 0;
      function frame(t) {
        const dt = Math.max(0, Math.min((t - last) / 16.7, 3)); last = t;
        age += dt * 16.7; // свернула приложение — салют ждёт на том же месте
        if (age >= downAt) document.body.classList.remove('look-up');
        if (age >= END) { document.body.classList.remove('look-up'); cv.remove(); running = false; done(); return; }
        ctx.clearRect(0, 0, W, Hh);
        ctx.globalCompositeOperation = 'lighter';
        for (const r of rockets) {
          if (r.done || age < r.at) continue;
          const k = (age - r.at) / r.rise, x = W * r.x, y = Hh * r.y;
          if (!r.fired) { r.fired = true; on.launch(r.rise / 1000); }
          if (k < 1) { // ракета с огненным следом
            for (let i = 14; i >= 0; i--) {
              const q = Math.max(0, k - i * .016);
              glow(x + Math.sin(q * 9) * 3, Hh + 20 - (Hh + 20 - y) * out3(q), i ? 5 - i * .25 : 9, '255,220,160', i ? .5 * (1 - i / 15) : 1);
            }
            continue;
          }
          r.done = true; r.make(x, y); flashes.push({ x, y, c: r.c, t: age, m: r.kind === 'grand' ? 1.9 : 1 }); on.burst(r.kind);
          if (r.kind === 'grand') downAt = age + 2200; // дать шару раскрыться
        }
        for (const f of flashes) { // мягкая подсветка неба из точки разрыва
          const k = (age - f.t) / 650;
          if (k >= 1) continue;
          const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, Hh * .8);
          g.addColorStop(0, `rgba(${f.c},${(calm ? .08 : .18) * f.m * Math.pow(1 - k, 2)})`); g.addColorStop(1, `rgba(${f.c},0)`);
          ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
          glow(f.x, f.y, (40 + 110 * expo(k)) * f.m, '255,250,230', Math.pow(1 - k, 2));
        }
        drawBits(age, dt);
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }
  return { play, busy: () => running };
})();
