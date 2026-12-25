'use strict';
/* ============ Неподвижные картинки зимней поляны (рисуются один раз): лес, сугробы, ёлка, места огоньков ============ */
const Scenery = (() => {
  // силуэт ёлки по фото: [доля высоты от макушки, доля наибольшей полуширины]
  const SHAPE = [[0, .01], [.08, .15], [.17, .3], [.25, .37], [.33, .47], [.42, .61], [.5, .67], [.59, .72], [.67, .82], [.76, .88], [.85, 1], [.92, .88], [1, .5]];
  function width(f) {
    for (let i = 1; i < SHAPE.length; i++) {
      const [b, wb] = SHAPE[i];
      if (f <= b) { const [a, wa] = SHAPE[i - 1]; return wa + (wb - wa) * (f - a) / (b - a); }
    }
    return SHAPE[SHAPE.length - 1][1];
  }

  // веточка с иголками по обе стороны
  function sprig(x, px, py, ang, len, nl, color, rnd) {
    const ex = px + Math.cos(ang) * len, ey = py + Math.sin(ang) * len;
    x.strokeStyle = color; x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey);
    for (let i = 1; i <= 8; i++) {
      const k = i / 8.5, bx = px + (ex - px) * k, by = py + (ey - py) * k, l = nl * (1.1 - k * .45) * (.8 + rnd() * .4);
      for (const s of [-1, 1]) {
        const a = ang + s * (.75 + rnd() * .35);
        x.moveTo(bx, by); x.lineTo(bx + Math.cos(a) * l, by + Math.sin(a) * l);
      }
    }
    x.stroke();
  }

  function tree(g, sheet, rnd) {
    const pad = 20, w = g.half * 2 + pad * 2, [cv, x] = sheet(w, g.h + pad * 2), cx = w / 2, u = g.h / 480;
    const pickC = a => a[Math.floor(rnd() * a.length)];
    x.lineCap = 'round';
    x.fillStyle = '#1a120c'; x.fillRect(cx - 7 * u, pad + g.h * .85, 14 * u, g.h * .17); // ствол
    x.fillStyle = 'rgba(5,17,11,.93)'; x.beginPath(); x.moveTo(cx, pad + g.h * .05); // тёмная глубина кроны
    for (let f = .1; f <= .91; f += .05) x.lineTo(cx + width(f) * g.half * (.48 + rnd() * .2), pad + g.h * f);
    for (let f = .91; f >= .1; f -= .05) x.lineTo(cx - width(f) * g.half * (.48 + rnd() * .2), pad + g.h * f);
    x.fill();
    // лапа: изогнутая ветка от (ax, ay) к (bx, by) с веточками по бокам; кончик чуть приподнят
    function bough(ax, ay, bx, by, sag, dark, mid, light) {
      const len = Math.hypot(bx - ax, by - ay), side = bx < ax ? -1 : 1;
      const steps = Math.max(2, Math.round(len / (7 * u)));
      const at = k => [ax + (bx - ax) * k, ay + (by - ay) * k + Math.sin(Math.PI * k * .9) * sag];
      for (const [color, lift, size] of [[dark, 3.5 * u, 1.05], [mid, 0, .85], [light, -1.4 * u, .5]]) {
        x.lineWidth = .7 * u;
        for (let s = 1; s <= steps; s++) {
          if (color === light && s < steps * .45) continue; // свет ложится только на концы
          const k = s / steps, [px, py] = at(k), [qx, qy] = at(k - 1 / steps), ang = Math.atan2(py - qy, px - qx);
          const l = (13 - 4 * k) * u * size;
          for (const d of [-1, 1]) sprig(x, px, py + lift, ang + d * (.6 + rnd() * .35), l * (.8 + rnd() * .5), 6 * u, color, rnd);
          if (s === steps) sprig(x, px - side * 2 * u, py + lift, ang - side * (.05 + rnd() * .3), (17 + rnd() * 9) * u * size, 4.4 * u, color, rnd);
        }
      }
    }
    // ярусы снизу вверх: верхние лапы нависают над нижними
    const TIERS = 19;
    for (let t = TIERS - 1; t >= 0; t--) {
      const f = .09 + t / (TIERS - 1) * .84 + (rnd() - .5) * .035, y = pad + g.h * f, r = width(f) * g.half;
      const n = 4 + Math.round(width(f) * 7);
      for (let i = 0; i < n; i++) {
        const q = ((i + rnd() * .8) / n) * 2 - 1;             // куда смотрит лапа: -1 влево … 1 вправо
        const edge = Math.abs(q) > .62;
        const bx = cx + q * r * (edge ? .82 + rnd() * .36 : .95);
        const by = y + g.h * (.008 + rnd() * .03) + (1 - Math.abs(q)) * g.h * .018;
        const ax = cx + q * r * .22, ay = y - g.h * (.03 + rnd() * .02);
        const front = 1 - Math.abs(q);
        bough(ax, ay, bx, by, g.h * (.012 + rnd() * .014), '#04100a',
          pickC(front > .4 ? ['#132c1a', '#183622', '#1e4028'] : ['#0e2215', '#12291b', '#173220']),
          f < .16 ? '#557d59' : pickC(['#2c5035', '#38603f', '#24452e', '#4a724b']));
      }
    }
    // макушка
    x.lineWidth = 1.2 * u;
    for (let i = 0; i < 9; i++) sprig(x, cx, pad + g.h * (.02 + i * .012), Math.PI / 2 + (i % 2 ? 1 : -1) * (.5 + i * .05), (8 + i * 2) * u, 4.5 * u, '#3f6b48', rnd);
    sprig(x, cx, pad + g.h * .075, -Math.PI / 2, g.h * .07, 5 * u, '#5b845f', rnd);
    // лёгкий иней — связывает ёлку со снежной ночью
    x.fillStyle = 'rgba(214,232,255,.28)';
    for (let i = 0; i < 200; i++) {
      const f = .1 + rnd() * .83, side = rnd() < .5 ? -1 : 1, r = width(f) * g.half * (.5 + rnd() * .48);
      x.beginPath(); x.ellipse(cx + side * r, pad + g.h * f, (1 + rnd() * 1.8) * u, .8 * u, side * .25, 0, 6.29); x.fill();
    }
    return cv;
  }

  // огоньки в экранных координатах; порядок случайный, поэтому каждый вечер прибавляются по всей ёлке
  function lights(g, n, rnd) {
    return Array.from({ length: n }, () => {
      const f = Math.max(.07, Math.pow(rnd(), .62) * .95);
      return { x: g.cx + (rnd() * 2 - 1) * width(f) * g.half * .9, y: g.top + g.h * f,
        r: (1 + rnd() * .8) * Math.max(.8, g.h / 480), sp: 350 + rnd() * 700, ph: rnd() * 6.28 };
    });
  }

  function hill(x, W, Hh, y, amp, phase, top, bottom) {
    const g = x.createLinearGradient(0, y - amp, 0, Hh);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    x.fillStyle = g; x.beginPath(); x.moveTo(-10, Hh + 10);
    for (let px = -10; px <= W + 16; px += 8) x.lineTo(px, y + Math.sin(px / W * 4.2 + phase) * amp + Math.sin(px / W * 11 + phase * 2) * amp * .25);
    x.lineTo(W + 10, Hh + 10); x.fill();
  }
  function firs(x, W, y, size, color, rnd) {
    x.fillStyle = color;
    for (let px = -10; px < W + 20; px += size * (.28 + rnd() * .3)) {
      const h = size * (.55 + rnd() * .75), w = h * .28, base = y + rnd() * 10;
      x.beginPath(); x.moveTo(px, base - h);
      for (let k = 1; k <= 4; k++) { x.lineTo(px + w * k / 4, base - h + h * k / 4); x.lineTo(px + w * k / 9, base - h + h * k / 4 - 3); }
      for (let k = 4; k >= 1; k--) { x.lineTo(px - w * k / 9, base - h + h * k / 4 - 3); x.lineTo(px - w * k / 4, base - h + h * k / 4); }
      x.fill();
    }
  }
  // задний план (лес в дымке и сугробы) и ближний сугроб перед стволом
  function ground(W, Hh, g, sheet, rnd) {
    const [back, b] = sheet(W, Hh), [front, f] = sheet(W, Hh), horizon = g.base - Math.min(96, g.h * .22);
    firs(b, W, horizon, Math.min(80, Hh * .085), 'rgba(52,70,112,.5)', rnd);
    firs(b, W, horizon + 16, Math.min(62, Hh * .066), 'rgba(24,36,66,.85)', rnd);
    hill(b, W, Hh, horizon + 22, 9, 1.2, '#41557f', '#1b2444');
    hill(b, W, Hh, g.base - 26, 8, 3.9, '#7086b2', '#253158');
    b.save(); b.translate(g.cx, g.base + 4); b.scale(1, .18); // тень под ёлкой
    const shade = b.createRadialGradient(0, 0, 0, 0, 0, g.half * 1.1);
    shade.addColorStop(0, 'rgba(10,18,40,.6)'); shade.addColorStop(1, 'rgba(10,18,40,0)');
    b.fillStyle = shade; b.beginPath(); b.arc(0, 0, g.half * 1.1, 0, 6.29); b.fill(); b.restore();
    hill(f, W, Hh, g.base + 9, 5, 5.6, '#8da1c9', '#2c3960');
    f.fillStyle = 'rgba(235,244,255,.7)';
    for (let i = 0; i < 70; i++) f.fillRect(rnd() * W, g.base + 12 + rnd() * (Hh - g.base - 12), 1.2, 1.2); // искорки на снегу
    return [back, front];
  }
  return { tree, lights, ground };
})();
