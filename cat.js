'use strict';
/* ============ Чёрный котик под ёлкой ============
   С вечера CAT_FROM его зовёт мурчание: приходит от правого края и засыпает. Дальше спит там при каждом заходе,
   каждый вечер в новой позе, изредка потягивается и приоткрывает глаза. Пока идёт — на каждый шаг «дзынь».
    Мурчание, когда он уже спит, — подходит вплотную и лижет экран (флаг CAT_LICK).
   Если тыкать в спящего больше пяти раз подряд — нервничает: открывает глаза и машет хвостом.
   Координаты поз: земля y = 0, ширина кота около 100 единиц, голова слева. */
const Cat = (() => {
  const WALK = 7000, SETTLE = 1400, STRIDE = 7; // STRIDE — путь тела (в единицах кота) на радиан фазы шага
  const TAPS = 6, TAP_GAP = 2000, NERVE = 3200, FLICKS = 5; // какой тап злит, пауза сброса счёта, длина и число взмахов
  let box = null, taps = 0, tapT = 0, nerveT = -Infinity; // box — где сейчас лежит спящий кот (экранные px)
  const APPEAR_WAIT = 900, APPEAR = 2400; // проступает так же, как ёлка, и чуть позже неё
  let shownT = 0, drawnT = -Infinity;
  const layer = document.createElement('canvas'), lx = layer.getContext('2d');
  // без контуров и плоских заливок, в духе ёлки: мягкий объём и лунный свет только по внешнему краю
  const MOON = '160,180,232', SHEEN = '140,156,212';
  const FUR = ['#2e3147', '#171622', '#0a090f'], FAR = ['#181924', '#0d0c13', '#07060b'], PAW = ['#2c2e43', '#1a1a27', '#0f0e16'];
  let walk0 = 0, c = null, feet = 0; // feet — сколько касаний лап уже прозвучало

  const clamp = x => Math.max(0, Math.min(1, x));
  const inOut = t => { t = clamp(t); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  const out3 = t => 1 - Math.pow(1 - clamp(t), 3);

  /* Кот — одно тело: части складываются в общую маску (швов между ними нет), и уже маска целиком получает
     тон, лунный свет по внешнему краю и шерсть. Объём — мягкие тени и блики внутри силуэта. */
  const mask = document.createElement('canvas'), mx = mask.getContext('2d');
  const body = document.createElement('canvas'), bx = body.getContext('2d');
  const rim = document.createElement('canvas'), rx = rim.getContext('2d');
  const rnd = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); }; // шерсть не мерцает

  // контур из кубических кривых: старт, затем тройки «опорная, опорная, конец»
  function curve(d, n = 14) {
    const p = [[d[0], d[1]]];
    for (let i = 2; i < d.length; i += 6) {
      const [ax, ay] = p[p.length - 1];
      for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t;
        p.push([a * ax + b * d[i] + e * d[i + 2] + f * d[i + 4], a * ay + b * d[i + 1] + e * d[i + 3] + f * d[i + 5]]);
      }
    }
    return p;
  }
  // лапа или хвост: плавная трубка по точкам [x, y, радиус] (сплайн Катмулла — Рома)
  function tube(q) {
    const p = [];
    for (let i = 0; i < q.length - 1; i++) {
      const a = q[Math.max(0, i - 1)], b = q[i], d = q[i + 1], e = q[Math.min(q.length - 1, i + 2)];
      for (let k = i ? 1 : 0; k <= 10; k++) {
        const t = k / 10;
        p.push([0, 1, 2].map(j => .5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t * t * t)));
      }
    }
    const n = p.length - 1, left = [], right = [];
    let first = 0, last = 0;
    p.forEach(([x, y, r], i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)], dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const nx = -Math.sin(dir) * r, ny = Math.cos(dir) * r;
      left.push([x + nx, y + ny]); right.push([x - nx, y - ny]);
      if (!i) first = dir;
      if (i === n) last = dir;
    });
    const cap = (at, from) => Array.from({ length: 9 }, (_, i) => {
      const a = from - Math.PI * i / 8;
      return [at[0] + Math.cos(a) * at[2], at[1] + Math.sin(a) * at[2]];
    });
    return left.concat(cap(p[n], last + Math.PI / 2), right.reverse(), cap(p[0], first - Math.PI / 2));
  }
  // часть тела в маску: заливка и пряди по краю, зачёсанные назад (вправо и чуть вниз)
  function part(p, fur = 1.05) {
    c.beginPath();
    p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath(); c.fill();
    let area = 0, run = 0, id = 0;
    p.forEach(([x, y], i) => { const [u, v] = p[(i + 1) % p.length]; area += x * v - u * y; });
    const side = area > 0 ? 1 : -1;
    c.beginPath();
    p.forEach(([x, y], i) => {
      const [u, v] = p[(i + 1) % p.length], len = Math.hypot(u - x, v - y);
      if (!len) return;
      const tx = (u - x) / len, ty = (v - y) / len, nx = ty * side, ny = -tx * side;
      for (; run < len; run += .85) {
        const px = x + tx * run, py = y + ty * run, L = fur * (.35 + rnd(++id) * .95) * (1 - Math.max(0, ny) * .7); // на брюшке мех прижат к снегу
        c.moveTo(px - tx * .8 - nx * .5, py - ty * .8 - ny * .5);
        c.lineTo(px + nx * L + L * .75, py + ny * L + L * .3);
        c.lineTo(px + tx * .8 - nx * .5, py + ty * .8 - ny * .5);
        c.closePath();
      }
      run -= len;
    });
    c.fill('nonzero');
  }
  // голова с ушами — один контур
  const HEAD = curve([0, -11, 2, -11.2, 4, -10.8, 5.6, -10, 7.6, -14.6, 10.6, -18.4, 13.2, -19.6, 15, -16, 15.6, -10, 14.4, -5,
    16.6, -2, 17.6, 2.4, 16, 5.4, 15, 9.6, 8, 12.4, 0, 12.4, -8, 12.4, -15, 9.6, -16, 5.4, -17.6, 2.4, -16.6, -2, -14.4, -5,
    -15.6, -10, -15, -16, -13.2, -19.6, -10.6, -18.4, -7.6, -14.6, -5.6, -10, -4, -10.8, -2, -11.2, 0, -11], 9);
  const headAt = h => HEAD.map(([u, v]) => [h.x + u * Math.cos(h.rot) - v * Math.sin(h.rot), h.y + u * Math.sin(h.rot) + v * Math.cos(h.rot)]);

  // собрать тело: shapes рисует части в маску, inner — тени и блики только внутри силуэта
  function coat(shapes, inner, tone = FUR, moon = .8) {
    const dst = c, m = dst.getTransform(), w = dst.canvas.width, h = dst.canvas.height;
    for (const n of [mask, body, rim]) if (n.width !== w || n.height !== h) { n.width = w; n.height = h; }
    for (const x of [mx, bx, rx]) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); }
    c = mx; c.setTransform(m); c.fillStyle = '#000'; shapes();
    rx.drawImage(mask, 0, 0); rx.globalCompositeOperation = 'source-in'; rx.fillStyle = `rgba(${MOON},${moon})`; rx.fillRect(0, 0, w, h);
    c = bx; c.drawImage(mask, 0, 0); c.globalCompositeOperation = 'source-in'; c.setTransform(m);
    const g = c.createLinearGradient(0, -48, 0, 2);
    g.addColorStop(0, tone[0]); g.addColorStop(.5, tone[1]); g.addColorStop(1, tone[2]);
    c.fillStyle = g; c.fillRect(-110, -90, 220, 110);
    c.globalCompositeOperation = 'source-atop';
    c.lineCap = 'round'; c.lineWidth = .45; // ворс: короткие штрихи по росту шерсти
    for (let i = 0; i < 420; i++) {
      const x = -64 + rnd(i + 1) * 134, y = -62 + rnd(i + 501) * 64, a = .35 + Math.sin(x / 15) * .5 + rnd(i + 907) * .3;
      c.strokeStyle = i % 3 ? `rgba(${SHEEN},.13)` : 'rgba(0,0,0,.35)';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2); c.stroke();
    }
    if (inner) inner();
    c = dst;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(rim, 0, -.85 * Math.hypot(m.c, m.d)); c.drawImage(body, 0, 0);
    c.restore();
  }
  function glint(x, y, gw, gh, a, rgb = SHEEN) { // мягкий отсвет или тень, без границ
    c.save(); c.translate(x, y); c.scale(gw, gh);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 6.29); c.fill(); c.restore();
  }
  // складка тела (бедро, лопатка, край лапы): свет и тень под ним, к концам сходят на нет
  function fold(p, a = .34) {
    c.lineCap = 'round';
    for (let i = 1; i < p.length; i++) {
      const k = Math.sin(Math.PI * (i - .5) / (p.length - 1)), [x, y] = p[i - 1], [u, v] = p[i];
      for (const [dy, w, col] of [[-2.6, 6, `rgba(0,0,0,${a * .24 * k})`], [-1.4, 2.8, `rgba(0,0,0,${a * .4 * k})`], [2.4, 5.5, `rgba(${SHEEN},${a * .08 * k})`], [1.2, 2.4, `rgba(${SHEEN},${a * .1 * k})`], [.4, .9, `rgba(${SHEEN},${a * .16 * k})`]]) {
        c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y + dy); c.lineTo(u, v + dy); c.stroke();
      }
    }
  }
  const upper = (p, a = .08, b = .42) => p.slice(Math.round(p.length * a), Math.round(p.length * b)); // край трубки для складки
  function line(color, w, pts) { // тонкая черта: старт, затем пары «опорная — конец»
    c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 4) c.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
    c.stroke();
  }
  function toes(x, y, rot = 0) { // две тени между пальцами
    c.save(); c.translate(x, y); c.rotate(rot);
    for (const s of [-1, 1]) line('rgba(150,168,220,.3)', .6, [-3.6, s * 1.1, -2.2, s * 1.5, -.6, s * 1.2]);
    c.restore();
  }
  function eye(x, y, open, s) { // s: -1 левый, 1 правый — внешний уголок чуть приподнят
    c.save(); c.translate(x, y); c.rotate(-s * .12);
    if (open < .08) { line('rgba(150,166,214,.8)', .9, [-3.6, 0, 0, 2.6, 3.6, -.4]); c.restore(); return; }
    const h = 3.9 * open;
    const almond = () => { c.beginPath(); c.moveTo(-4.3, 0); c.quadraticCurveTo(-.4, -h * 1.35, 4.3, -.4); c.quadraticCurveTo(.4, h * 1.25, -4.3, 0); };
    const g = c.createRadialGradient(0, .6, 0, 0, 0, 4.6);
    g.addColorStop(0, '#f0dc7a'); g.addColorStop(.62, '#b4bc58'); g.addColorStop(1, '#4d5c33');
    c.fillStyle = g; almond(); c.fill(); c.clip();
    c.fillStyle = '#07060a'; c.beginPath(); c.ellipse(0, 0, 1.1, 3.3, 0, 0, 6.29); c.fill();
    c.fillStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.arc(-1.2, -1.1 * open, .7, 0, 6.29); c.fill();
    c.restore();
  }
  function face(h) { // уши изнутри, глаза, нос, усы — поверх шерсти
    c.save(); c.translate(h.x, h.y); c.rotate(h.rot);
    for (const s of [-1, 1]) {
      const g = c.createLinearGradient(0, -17, 0, -7);
      g.addColorStop(0, 'rgba(146,100,128,.8)'); g.addColorStop(1, 'rgba(146,100,128,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(s * 7.4, -9.4); c.quadraticCurveTo(s * 9.6, -15, s * 12.6, -17.2); c.quadraticCurveTo(s * 13.6, -12, s * 12.8, -6.6); c.quadraticCurveTo(s * 10, -9.4, s * 7.4, -9.4); c.fill();
    }
    eye(-6.6, -.4, h.open, -1); eye(6.6, -.4, h.open, 1);
    c.fillStyle = '#8a5e72'; c.beginPath(); c.moveTo(-1.9, 4); c.quadraticCurveTo(0, 3, 1.9, 4); c.quadraticCurveTo(.6, 6, 0, 6.1); c.quadraticCurveTo(-.6, 6, -1.9, 4); c.fill();
    for (const s of [-1, 1]) {
      line('rgba(136,150,196,.6)', .55, [0, 6.1, s * .5, 8.4, s * 3, 8]);
      for (const [y0, x1, y1] of [[5.8, 23, 3], [7.2, 24, 8], [8.4, 20, 12]]) line('rgba(206,218,248,.36)', .4, [s * 5, y0, s * 13, (y0 + y1) / 2 - 1.4, s * x1, y1]);
    }
    c.restore();
  }
  // спящий кот: тело с головой одним силуэтом, затем лицо; голова отделяется светом, а не обводкой
  function cat(h, parts, inner) {
    const hp = headAt(h), n = hp.length;
    coat(() => { parts.forEach(p => part(p)); part(hp, .9); }, () => {
      inner();
      fold(hp.slice(0, Math.round(n * .4)), .42); fold(hp.slice(Math.round(n * .6)), .42);
      glint(h.x - 2, h.y - 6, 13, 8, .2); glint(h.x, h.y + 7, 10, 6, .14);
    });
    face(h);
  }
  // хвост гнётся вокруг основания: чем дальше точка от корня, тем сильнее поворот (a — радианы у кончика)
  function bend(q, a) {
    const [x0, y0] = q[0];
    return q.map(([x, y, r], i) => {
      const k = a * i / (q.length - 1), dx = x - x0, dy = y - y0;
      return [x0 + dx * Math.cos(k) - dy * Math.sin(k), y0 + dx * Math.sin(k) + dy * Math.cos(k), r];
    });
  }

  // позы сна: br — дыхание (-1…1), tw — дёрганье уха, fl — потягивание (хвост, лапы), o — приоткрытые глаза (0…1),
  // wg — нервный взмах хвоста (0…1)
  const POSES = [
    (br, tw, fl, o, wg) => { // клубочек: хвост обнимает спереди
      const tl = tube(bend([[40, -20, 7], [39, -6, 6.6], [20, -3.6, 5.6], [0, -3.4, 4.6], [-18 - fl * 5, -4 - fl * 3, 2.6]], wg * .6));
      cat({ x: -22, y: -16, rot: -.2 + tw * .12, open: o }, [
        curve([-32, -4, -38, -22, -24, -34 - br, -6, -36 - br, 6, -44 - br, 32, -44 - br, 40, -28, 48, -14, 46, -1, 30, 0, 12, 1, -20, 2, -32, -4]), tl
      ], () => {
        glint(6, -35 - br, 24, 11, .24); glint(27, -20, 17, 16, .2);
        fold(curve([15, -5, 9, -22, 24, -33, 39, -25]), .36);
        fold(upper(tl, .1, .46), .5);
      });
    },
    (br, tw, fl, o, wg) => { // буханка: лапки подобраны под грудку
      const tl = tube(bend([[36, -14, 6], [44 + fl * 3, -4, 5.6], [28, -2.6, 4.8], [8, -2.8, 3]], -wg * .7));
      cat({ x: -20, y: -33 - br * .5, rot: tw * .1, open: o }, [
        curve([-31, -2, -40, -12, -34, -30, -18, -32, -6, -42 - br, 16, -45 - br, 28, -37 - br, 44, -28, 48, -8, 38, -1, 20, 1, -12, 1, -31, -2]),
        tube([[-26, -10, 6], [-28, -3.6, 4.6]]), tube([[-10, -10, 6], [-11, -3.6, 4.6]]), tl
      ], () => {
        glint(6, -35 - br, 27, 10, .24); glint(25, -17, 18, 15, .18); glint(-20, -14, 12, 11, .16);
        fold(curve([14, -6, 8, -24, 24, -36, 40, -24]), .32);
        fold(curve([-33, -3, -34, -10, -22, -11, -21, -3]), .5); fold(curve([-17, -3, -18, -10, -5, -11, -4, -3]), .5);
        fold(upper(tl, .08, .46), .46);
        toes(-28, -3); toes(-11, -3);
      });
    },
    (br, tw, fl, o, wg) => { // на боку, лапы вытянуты
      const tl = tube(bend([[38, -14, 6], [52, -6, 4.8], [62, -10, 4], [66, -19 - fl * 6, 2.6]], -wg * .9));
      const fore = tube([[-12, -15, 8], [-27, -6, 4.4], [-43 - fl * 3, -3.4, 3.4], [-49 - fl * 4, -3.4, 3.7]]);
      const hind = tube([[24, -15, 11], [33, -6, 6], [48, -3.4, 3.4], [56 + fl * 4, -3.4, 3.8]]);
      cat({ x: -31, y: -19, rot: -.4 + tw * .12, open: o }, [
        curve([-30, -8, -30, -24, -12, -29 - br, 4, -25 - br, 14, -26, 24, -34 - br, 36, -29, 48, -22, 48, -4, 34, -2, 16, 0, -14, 3, -30, -8]), fore, hind, tl
      ], () => {
        glint(28, -23 - br, 17, 11, .24); glint(-8, -21 - br, 17, 9, .2);
        fold(curve([18, -5, 14, -22, 28, -31, 42, -22]), .34);
        fold(upper(hind, .1, .42), .44); fold(upper(fore, .12, .42), .4);
        toes(-49, -3); toes(56, -3, Math.PI);
      });
    },
    (br, tw, fl, o, wg) => { // пузом вверх, лапки согнуты
      const legs = [
        [[-11, -15, 7.5], [-15, -28 - fl * 2, 4.6], [-15, -35 - fl * 4, 3.8], [-12, -37 - fl * 4, 4]],
        [[1, -15, 7], [0, -26, 4.2], [2, -31 - fl * 3, 3.5], [5, -32 - fl * 3, 3.7]],
        [[22, -13, 10], [18, -27, 5.6], [19, -35 - fl * 4, 3.9], [23, -37 - fl * 4, 4.1]],
        [[32, -11, 9], [41, -22, 5.4], [47 + fl * 3, -27, 3.8], [51 + fl * 3, -27, 4]]
      ].map(tube);
      const tl = tube(bend([[38, -9, 6], [52, -3, 4.8], [63 + fl * 4, -6, 3.8], [66 + fl * 4, -15, 2.6]], -wg * .9));
      cat({ x: -32, y: -15, rot: -.8 + tw * .12, open: o }, [
        curve([-30, -8, -30, -24, -10, -26 - br, 6, -23 - br, 20, -28 - br, 38, -27, 43, -15, 46, -4, 36, 0, 18, 0, -2, 1, -24, 2, -30, -8]), ...legs, tl
      ], () => {
        glint(2, -20 - br, 27, 10, .24); glint(28, -9, 17, 10, .14); // светлое пузико и бедро
        legs.forEach(l => fold(upper(l, .08, .4), .3));
        fold(curve([14, -5, 12, -19, 28, -23, 38, -13]), .3);
        toes(-12, -37, 2); toes(5, -32, 2.1); toes(23, -37, 2.1); toes(51, -27, 2.6);
      });
    },
    (br, tw, fl, o, wg) => { // лапа на носу: передняя лапа тянется от груди и накрывает мордочку
      const tl = tube(bend([[40, -18, 6.6], [39, -5, 6], [22, -3.2, 5], [4 - fl * 6, -3.2, 2.8]], wg * .75));
      cat({ x: -22, y: -18, rot: .08 + tw * .12, open: o }, [
        curve([-30, -5, -36, -24, -22, -36 - br, -4, -36 - br, 10, -45 - br, 34, -43 - br, 41, -27, 48, -13, 45, -1, 30, 0, 12, 1, -18, 2, -30, -5]), tl
      ], () => {
        glint(8, -35 - br, 24, 11, .24); glint(27, -20, 17, 15, .2);
        fold(curve([16, -5, 10, -22, 25, -32, 39, -24]), .34);
        fold(upper(tl, .1, .46), .48);
      });
      const arm = tube([[4, -10, 7], [-7, -7, 5.8], [-16, -9.6, 4.9], [-21, -14, 5.2]]);
      coat(() => part(arm, .8), () => { glint(-23, -17, 7, 6, .3); fold(upper(arm, .12, .46), .3); }, PAW, .4);
      toes(-22, -14.5, 1.1);
    }
  ];

  /* Шаг влево. Опорная лапа уезжает под телом назад (вправо) ровно со скоростью тела и не скользит,
     поднятая — переносится вперёд (влево) */
  function walking(step, sitting) {
    const reach = STRIDE * Math.PI / 2;
    const bob = Math.abs(Math.sin(step)) * 1.4 * (1 - sitting);
    const leg = (x, ph, hind) => {
      const p = (((step + ph) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const air = p >= Math.PI, q = (p % Math.PI) / Math.PI;
      const dx = (air ? reach - 2 * reach * inOut(q) : -reach + 2 * reach * q) * (1 - sitting);
      const lift = air ? Math.sin(Math.PI * q) * 6 * (1 - sitting) : 0;
      const paw = [x + dx - 2, -2.8 - lift, 3];
      return tube(hind // задняя — с широким бедром и скакательным суставом, передняя — почти прямая
        ? [[x - 2, -29 - bob, 9], [x - 4 + dx * .25, -19 - bob, 5.6], [x + 4 + dx * .65, -10 - lift * .7, 2.8], [x + dx + 1, -3.6 - lift, 2.6], paw]
        : [[x + 1, -30 - bob, 7], [x + 1.5 + dx * .25, -18 - bob - lift * .3, 4], [x + dx * .7, -9 - lift * .8, 2.8], [x + dx, -3.6 - lift, 2.6], paw]);
    };
    const far = [leg(-9, Math.PI, false), leg(28, 0, true)];
    coat(() => far.forEach(p => part(p, .6)), null, FAR, .4);
    const tl = tube([[32, -34 - bob, 5.4], [44, -38 - bob, 4.4], [50, -48, 3.8], [46 + Math.sin(step / 2) * 5, -59, 3.4], [39 + Math.sin(step / 2) * 8, -61, 2.4]]);
    cat({ x: -30, y: -41 - bob, rot: 0, open: 1 }, [ // спина с лопаткой и крупом, подтянутый живот, пушистая грудка
      curve([-30, -36 - bob, -20, -44 - bob, -12, -42 - bob, -6, -40 - bob, 6, -36 - bob, 14, -38 - bob, 22, -42 - bob,
        34, -43 - bob, 40, -32 - bob, 34, -23 - bob, 24, -18 - bob, 12, -22 - bob, 2, -21 - bob, -10, -17 - bob, -20, -17 - bob, -26, -26 - bob, -30, -30, -36, -32 - bob, -30, -36 - bob]),
      tl, leg(-17, 0, false), leg(21, Math.PI, true)
    ], () => {
      glint(-8, -37 - bob, 15, 8, .22); glint(26, -36 - bob, 15, 10, .24); glint(-20, -24 - bob, 10, 10, .14);
      fold(curve([14, -15 - bob, 8, -32 - bob, 24, -42 - bob, 37, -31 - bob]), .34);
      fold(curve([-21, -18, -22, -30 - bob, -17, -36 - bob, -7, -34 - bob]), .24);
    });
  }


  const onCat = (x, y) => !!box && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
  // тап по спящему: шестой подряд выводит из себя; пока машет хвостом, тапы не копятся
  function tap(x, y) {
    const now = performance.now();
    if (!onCat(x, y) || now - nerveT < NERVE) return;
    taps = now - tapT < TAP_GAP ? taps + 1 : 1; tapT = now;
    if (taps < TAPS) return;
    taps = 0; nerveT = now;
    H.impact('medium');
  }

  function draw(ctx, t, ms, geo, state) {
    box = null;
    const test = TEST && (params.has('cat') || params.has('catwalk') || params.has('catpose'));
    if (TEST && params.has('catwalk') && !walk0) walk0 = t + 600;
    if (!state.cat && !walk0 && !test) return;
    c = ctx;
    const s = Math.max(.7, geo.half / 125), home = geo.cx - geo.half * .34, y = geo.base + 20;
    const evening = state.cat && Clock.ready() ? Math.floor((Clock.now() - Date.parse(TREE_FROM)) / 864e5) : 0;
    const pose = TEST && params.has('catpose') ? +params.get('catpose') % POSES.length : Math.max(0, evening) % POSES.length;
    const age = walk0 ? t - walk0 : Infinity;
    if (age < 0) return;
    // вернулась на экран (или зашла заново) — котик проступает вслед за ёлкой, а не выскакивает
    if (t - drawnT > 500) shownT = t;
    drawnT = t;
    const appear = TEST && params.has('still') ? 1 : out3((t - shownT - APPEAR_WAIT) / APPEAR);
    if (!appear) return;
    away += ((licking ? 1 : 0) - away) * Math.min(1, ms / 220);
    const vis = appear * (1 - away);
    // кот собирается на отдельном холсте: полупрозрачный, он остаётся цельным, без просвечивающих стыков
    const place = (x, alpha, fn, sx = 1, sy = 1) => {
      const m = ctx.getTransform().a, w = Math.ceil(220 * s * m), h = Math.ceil(110 * s * m);
      if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
      c = lx;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
      c.setTransform(m * s, 0, 0, m * s, w / 2, 90 * s * m); c.scale(sx, sy);
      glint(6, 0, 56, 7, .6, '10,18,42'); // тень на снегу
      fn();
      ctx.globalAlpha = alpha * vis;
      ctx.drawImage(layer, x - 110 * s, y - 90 * s + (1 - appear) * 10, 220 * s, 110 * s);
      ctx.globalAlpha = 1; c = ctx;
    };
    if (age < WALK) {
      const from = innerWidth + 60 * s, x = from + (home - from) * inOut(age / WALK);
      const step = (from - x) / (STRIDE * s), foot = Math.floor(step / Math.PI); // каждые полцикла лапа встаёт на снег
      if (foot > feet && x - 50 * s < innerWidth && age < WALK - 500) Sound.play('tiptoe', foot);
      feet = foot;
      place(x, 1, () => walking(step, clamp((age - WALK + 900) / 900)));
      return;
    }
    const k = inOut((age - WALK) / SETTLE); // ложится: один силуэт мягко перетекает в другой
    if (k < 1) place(home, 1 - k, () => walking(0, 1), 1, 1 - .18 * k);
    const br = Math.sin(t / 900);
    const cycle = t % 23000, stretch = cycle < 2600 ? Math.sin(Math.PI * cycle / 2600) : 0; // потягивается
    const tw = t % 7300 < 260 ? Math.sin(Math.PI * (t % 7300) / 260) * .35 : 0;
    const peek = (t + 9000) % 13000, open = peek < 3200 ? clamp(Math.sin(Math.PI * peek / 3200) * 1.8) : 0; // сонный взгляд
    if (k >= 1) box = { x0: home - 52 * s, x1: home + 68 * s, y0: y - 58 * s, y1: y + 8 * s };
    // нервничает: несколько взмахов хвостом, глаза открыты, ухо дёргается; вход и выход плавные
    const q = (performance.now() - nerveT) / NERVE;
    const nerve = q < 1 ? clamp(Math.sin(Math.PI * q) * 3) : 0;
    const wag = nerve ? nerve * Math.pow(Math.sin(Math.PI * FLICKS * q), 2) : 0; // в покое q = ∞: sin дал бы NaN и хвост пропал бы
    const ear = Math.max(tw, nerve * .3 * Math.abs(Math.sin(t / 130))), look = Math.max(open, nerve);
    place(home, k, () => POSES[pose](br, ear, stretch, look, wag), 1 + .08 * stretch, 1 - .06 * stretch);
    // «z z z» — сон; пока глаза открыты, буквы гаснут
    c.save(); c.fillStyle = '#eaf2ff'; c.font = 'italic 600 ' + Math.round(14 * s) + 'px "Cormorant Garamond", serif';
    for (let i = 0; i < 3; i++) {
      const q = (t / 3600 + i / 3) % 1;
      c.globalAlpha = Math.sin(Math.PI * q) * .75 * k * (1 - look) * vis;
      c.fillText('z', home - 52 * s - q * 14 * s, y - (32 + q * 36) * s);
    }
    c.restore();
  }

  /* Лижет экран: крупная мордочка вырастает снизу, LICKS лизков за LICK мс, на «стекле» остаются влажные следы.
     Мордочка рисуется один раз в два спрайта (глаза открыты и зажмурены), дальше двигаются только они. */
  const LICK = 3000, LICKS = 3, LICK_WAIT = 600, LICK_IN = 450, LICK_OUT = 550;
  const FRAME = { x: -34, y: -50, w: 68, h: 74 }; // рамка спрайта в единицах кота; центр головы — (0, -25)
  let licking = 0, away = 0; // away 0..1 — спящий под ёлкой растворяется, пока кот у самого экрана

  function lickSprite(k, open) { // k — пикселей холста на единицу кота
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(FRAME.w * k); cv.height = Math.ceil(FRAME.h * k);
    c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, -FRAME.x * k, -FRAME.y * k);
    // увеличенный спящий кот дал бы «пилу» вместо меха, поэтому крупный план — с тонкими волосками
    const chest = curve([-12, -18, -20, -10, -27, 4, -29, 24, -10, 24, 10, 24, 29, 24, 27, 4, 20, -10, 12, -18, 4, -14, -4, -14, -12, -18]);
    const shapes = [chest, headAt({ x: 0, y: -25, rot: 0 })];
    const trace = p => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
    const hair = (x, y, dx, dy, color) => { c.strokeStyle = color; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + dx * .6, y + dy * .4, x + dx, y + dy); c.stroke(); };
    c.lineCap = 'round';
    shapes.forEach((p, n) => {
      const g = c.createLinearGradient(0, -45, 0, 20);
      g.addColorStop(0, FUR[0]); g.addColorStop(.55, FUR[1]); g.addColorStop(1, FUR[2]);
      c.save(); c.shadowColor = `rgba(${MOON},.7)`; c.shadowBlur = k * .9; c.fillStyle = g; trace(p); c.fill(); c.restore();
      c.lineWidth = .09; // пушистый край
      p.forEach(([x, y], i) => {
        const [u, v] = p[(i + 1) % p.length];
        for (let j = 0; j < 7; j++) {
          const f = (j + rnd(i * 7 + j)) / 7, px = x + (u - x) * f, py = y + (v - y) * f;
          const ox = px, oy = py - (n ? -25 : 4), d = Math.hypot(ox, oy) || 1, L = .5 + rnd(i * 13 + j) * 1.3;
          hair(px - ox / d * .5, py - oy / d * .5, ox / d * L + .25, oy / d * L + .35, j % 3 ? FUR[1] : `rgba(${MOON},.55)`);
        }
      });
      c.save(); trace(p); c.clip(); c.lineWidth = .11; // ворс растёт от носа в стороны
      for (let i = 0; i < 2600; i++) {
        const x = -30 + rnd(i + 3) * 60, y = -46 + rnd(i + 2003) * 68, d = Math.hypot(x, y + 20) || 1, L = .8 + rnd(i + 4001) * 1.5;
        hair(x, y, x / d * L, (y + 20) / d * L + .4, i % 3 ? `rgba(${SHEEN},.17)` : 'rgba(0,0,0,.3)');
      }
      c.restore();
    });
    glint(0, -36, 13, 9, .16); glint(0, -17, 11, 7, .2);
    face({ x: 0, y: -25, rot: 0, open });
    // грудка растворяется книзу, без края
    const fade = c.createLinearGradient(0, -6, 0, 23);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000');
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = fade; c.fillRect(FRAME.x, -6, FRAME.w, 32);
    return cv;
  }
  // язык прижат к стеклу: растёт от рта (0, 8) вверх на длину len, half — полуширина кончика
  function tongue(x, len, half) {
    const w = Math.min(half, len * .45), tip = 8 - len;
    x.fillStyle = '#2a0d18'; x.beginPath(); x.ellipse(0, 8.3, 3.2, Math.min(2, len * .3), 0, 0, 6.29); x.fill();
    const g = x.createLinearGradient(0, tip, 0, 9);
    g.addColorStop(0, '#ffabc0'); g.addColorStop(1, '#d4587a');
    x.fillStyle = g; x.beginPath(); x.moveTo(-2.6, 8);
    x.bezierCurveTo(-3.2, 8 - len * .4, -w, 8 - len * .7, -w, tip + w);
    x.bezierCurveTo(-w, tip - w * .35, w, tip - w * .35, w, tip + w);
    x.bezierCurveTo(w, 8 - len * .7, 3.2, 8 - len * .4, 2.6, 8);
    x.quadraticCurveTo(0, 10, -2.6, 8); x.fill();
    x.strokeStyle = 'rgba(160,48,84,.55)'; x.lineWidth = .35; x.lineCap = 'round';
    x.beginPath(); x.moveTo(0, 7.6); x.lineTo(0, tip + w * 1.1); x.stroke();
    x.fillStyle = 'rgba(255,228,235,.5)'; // шершавинки
    for (let i = 0; i < 22; i++) {
      const v = rnd(i + 31), px = (rnd(i + 77) - .5) * w * 1.3, py = tip + w * .4 + v * Math.max(0, len - w * 2);
      x.beginPath(); x.arc(px, py, .22, 0, 6.29); x.fill();
    }
  }
  // влажный след: полоса от y0 вверх до y1 с каплями по краям (экранные px)
  function wet(x, px, y0, y1, u, alpha, seed) {
    x.lineCap = 'round';
    for (const [w, a] of [[10, .09], [7.4, .08], [3, .07]]) {
      x.strokeStyle = `rgba(206,230,255,${a * alpha})`; x.lineWidth = w * u;
      x.beginPath(); x.moveTo(px, y0); x.quadraticCurveTo(px + u * 1.6, (y0 + y1) / 2, px, y1); x.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const dx = (rnd(seed + i) - .5) * 11 * u, dy = y1 + (y0 - y1) * rnd(seed + i + 40), r = (.25 + rnd(seed + i + 80) * .55) * u;
      x.fillStyle = `rgba(190,220,255,${.3 * alpha})`; x.beginPath(); x.arc(px + dx, dy, r, 0, 6.29); x.fill();
      x.fillStyle = `rgba(255,255,255,${.8 * alpha})`; x.beginPath(); x.arc(px + dx - r * .3, dy - r * .3, r * .3, 0, 6.29); x.fill();
    }
  }
  function lick() {
    if (licking) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const W = innerWidth, Hh = innerHeight, d = Math.min(window.devicePixelRatio || 1, 2);
    const S = Math.min(W * .88 / 36, Hh * .5 / 45), cy = Hh * .6, per = LICK / LICKS, total = LICK_IN + LICK + LICK_OUT;
    const cv = document.createElement('canvas'); cv.id = 'catLick'; cv.setAttribute('aria-hidden', 'true');
    cv.width = W * d; cv.height = Hh * d;
    const x = cv.getContext('2d');
    const faces = [lickSprite(S * d, 1), lickSprite(S * d, 0)];
    const start = performance.now() + LICK_WAIT, side = [-2.5, 2.5, 0], tilt = [-.07, .08, -.02];
    let buzzed = -1;
    document.body.appendChild(cv);
    const end = () => { cancelAnimationFrame(licking); licking = 0; cv.remove(); };
    const frame = now => {
      licking = requestAnimationFrame(frame);
      const age = now - start;
      if (current !== 1 || age >= total) { end(); return; }
      if (age < 0) return;
      const run = age - LICK_IN, on = run >= 0 && run < LICK;
      const i = on ? Math.floor(run / per) : 0, u = on ? run / per - i : 0;
      if (on && i !== buzzed) { buzzed = i; H.impact('soft'); }
      // выход снизу с лёгким перелётом (back.out), уход — плавно вниз
      const q = clamp(age / LICK_IN) - 1, come = 1 + 2.5 * q * q * q + 1.5 * q * q;
      const seen = age < LICK_IN ? come : 1 - inOut((run - LICK) / LICK_OUT);
      const swing = Math.sin(Math.PI * u), sweep = inOut((u - .12) / .7), out = clamp(swing * 2.2);
      const ox = side[i] * S * swing, lift = calm ? 0 : swing * 3.5 * S, oy = calm ? 0 : (1 - seen) * Hh * .55;
      x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, Hh);
      x.globalAlpha = clamp(age / 250) * clamp((total - age) / 300);
      x.save();
      x.translate(W / 2 + ox, cy + oy - lift); x.rotate(calm ? 0 : tilt[i] * swing);
      x.drawImage(faces[out > .3 ? 1 : 0], FRAME.x * S, (FRAME.y + 25) * S, FRAME.w * S, FRAME.h * S);
      x.restore();
      for (let n = 0; n < LICKS; n++) { // следы остаются на стекле и высыхают
        const t = run - n * per, grow = inOut((t / per - .12) / .7);
        if (!grow) continue;
        const dry = 1 - clamp((t - per * .8) / 1100), bottom = cy + 5 * S;
        if (dry) wet(x, W / 2 + side[n] * S, bottom, bottom - 17 * S * grow, S, dry, n * 100 + 5);
      }
      if (out) {
        x.save();
        x.translate(W / 2 + ox, cy + oy - lift); x.rotate(calm ? 0 : tilt[i] * swing); x.scale(S, S);
        tongue(x, (4 + 11 * sweep) * out, 3.4 + 1.4 * sweep);
        x.restore();
      }
    };
    licking = requestAnimationFrame(frame);
  }

  // мурчание: пока кота нет — зовёт его (только при стоящей ёлке и один раз), пришедшего и уснувшего — заставляет лизнуть экран
  function purr(state, save, tree) {
    if (box) { if (CAT_LICK) lick(); return; }
    if (!tree || state.cat || walk0) return;
    walk0 = performance.now() + 900;
    state.cat = Math.round(Clock.ready() ? Clock.now() : Date.now()); save();
    Stats.send('🐈 Позвала котика мурчанием — он пришёл спать под ёлку');
  }
  return { draw, purr, tap, onCat };
})();
