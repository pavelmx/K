'use strict';
/* ============ Бумага письма: фактура + линии (Canvas) и разворачивание листа (GSAP) ============
   Одна и та же картинка листа используется в конверте, в полёте и на экране письма — поэтому стыков не видно.
   Лист сложен втрое: в конверте виден оборот верхней трети, затем створки раскрываются.
   Масштаб всегда равномерный, анимируются только transform и opacity. */
const Paper = (() => {
  const stage = $('#sheet');
  let W = 0, Hh = 0, h0 = 0, front = null, back = null, tl = null, el = null;

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // «шёлковая лента»: семейство кривых, плавно перетекающих из первой Безье во вторую
  function ribbon(x, a, b, n, rgb, alpha) {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), p = a.map((v, k) => (v + (b[k] - v) * t) * (k % 2 ? Hh : W));
      x.strokeStyle = `rgba(${rgb},${(alpha * (.45 + .55 * Math.sin(Math.PI * t))).toFixed(3)})`;
      x.beginPath(); x.moveTo(p[0], p[1]); x.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); x.stroke();
    }
  }
  function grain(x, dpr) {
    const n = canvas(256, 256), nx = n.getContext('2d'), d = nx.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const light = Math.random() < .5;
      d.data[i] = light ? 255 : 120; d.data[i + 1] = light ? 255 : 98; d.data[i + 2] = light ? 255 : 66;
      d.data[i + 3] = Math.random() * (light ? 70 : 24);
    }
    nx.putImageData(d, 0, 0);
    x.save(); x.scale(1 / dpr, 1 / dpr); x.fillStyle = x.createPattern(n, 'repeat'); x.fillRect(0, 0, W * dpr, Hh * dpr); x.restore();
    x.lineWidth = .6;                                          // редкие волокна
    for (let i = 0; i < 260; i++) {
      const px = Math.random() * W, py = Math.random() * Hh, a = Math.random() * 6.28, l = 2 + Math.random() * 7;
      x.strokeStyle = 'rgba(140,110,70,' + (.05 + Math.random() * .09).toFixed(3) + ')';
      x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l * .5 + 1.5, py + Math.sin(a) * l * .5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
  }
  const glow = (x, cx, cy, r, rgb, a) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  };
  // сгиб: тень по одну сторону, блик по другую
  function crease(x, y) {
    const g = x.createLinearGradient(0, y - 22, 0, y + 22);
    g.addColorStop(0, 'rgba(120,90,50,0)'); g.addColorStop(.48, 'rgba(120,90,50,.09)');
    g.addColorStop(.52, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, y - 22, W, 44);
  }

  function drawFront(dpr) {
    const c = canvas(Math.round(W * dpr), Math.round(Hh * dpr)), x = c.getContext('2d');
    x.scale(dpr, dpr);
    x.fillStyle = '#FAF7F2'; x.fillRect(0, 0, W, Hh);
    glow(x, W * .2, 0, Hh * .6, '255,255,255', .9);
    glow(x, W * 1.05, Hh * .38, W * .9, '240,208,150', .3);
    glow(x, -W * .05, Hh * .86, W * .95, '236,190,180', .3);
    glow(x, W * .9, Hh * 1.02, W * .8, '190,160,120', .16);
    x.lineWidth = .8;
    ribbon(x, [.34, -.02, .62, .14, .74, .02, 1.04, .2], [.7, -.02, .98, .02, .7, .2, 1.04, .34], 22, '176,138,74', .5);
    ribbon(x, [-.04, .7, .3, .76, .06, .92, .5, 1.02], [-.04, .9, .12, .84, .5, .9, .86, 1.02], 24, '176,138,74', .42);
    ribbon(x, [-.04, .8, .42, .7, .5, 1, 1.04, .84], [-.04, .97, .34, .9, .7, .98, 1.04, .93], 12, '188,116,108', .36);
    ribbon(x, [1.04, .46, .9, .52, 1, .62, .88, .72], [1.04, .5, .97, .58, 1.06, .62, 1.04, .76], 7, '188,116,108', .3);
    grain(x, dpr);
    crease(x, h0); crease(x, h0 * 2);
    const v = x.createLinearGradient(0, 0, W, 0);              // лёгкий объём по краям листа
    v.addColorStop(0, 'rgba(150,115,65,.09)'); v.addColorStop(.07, 'rgba(150,115,65,0)');
    v.addColorStop(.93, 'rgba(150,115,65,0)'); v.addColorStop(1, 'rgba(150,115,65,.11)');
    x.fillStyle = v; x.fillRect(0, 0, W, Hh);
    return c;
  }
  // оборот сложенного письма: треть листа с лентой и маленьким сердцем
  function drawBack(dpr) {
    const c = canvas(Math.round(W * dpr), Math.round(h0 * dpr)), x = c.getContext('2d');
    x.scale(dpr, dpr);
    const g = x.createLinearGradient(0, 0, W * .5, h0);
    g.addColorStop(0, '#fdf8ec'); g.addColorStop(1, '#eee2c9');
    x.fillStyle = g; x.fillRect(0, 0, W, h0);
    x.lineWidth = 1;
    const k = Hh / h0; // ribbon считает y в долях всего листа
    ribbon(x, [-.04, .55 / k, .3, .2 / k, .6, 1.1 / k, 1.04, .5 / k], [-.04, .95 / k, .35, .6 / k, .65, 1 / k, 1.04, .72 / k], 16, '176,138,74', .55);
    x.save(); x.translate(W / 2 - 24, h0 * .36 - 24); x.scale(2, 2);
    x.strokeStyle = 'rgba(176,138,74,.85)'; x.lineWidth = .9;
    x.stroke(new Path2D('M12 21C5 15.5 2 12 2 8.5 2 5.5 4.3 3.5 7 3.5c2 0 3.9 1.1 5 3 1.1-1.9 3-3 5-3 2.7 0 5 2 5 5C22 12 19 15.5 12 21z'));
    x.restore();
    return c;
  }
  // кусок картинки [y, y+h] в новый canvas
  function slice(src, y, h) {
    const k = src.width / W, c = canvas(src.width, Math.round(h * k));
    c.getContext('2d').drawImage(src, 0, Math.round(y * k), src.width, c.height, 0, 0, src.width, c.height);
    return c;
  }
  const div = (cls, parent) => { const d = document.createElement('div'); d.className = cls; parent.appendChild(d); return d; };
  const put = (host, c) => { host.querySelectorAll(':scope > canvas').forEach(n => n.remove()); host.prepend(c); };

  function build() {
    const w = innerWidth, h = innerHeight;
    if (w === W && h === Hh) return;
    W = w; Hh = h; h0 = Math.round(h / 3);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    front = drawFront(dpr); back = drawBack(dpr);
    put($('#s-letter .lbg'), slice(front, 0, Hh));
    const pin = $('#env .paperIn');
    pin.style.aspectRatio = W + ' / ' + h0; put(pin, slice(back, 0, h0));
    stage.innerHTML = '';
    el = { leaf: div('leaf', stage) };
    el.sh = div('sh', el.leaf);
    const panel = (name, y, ph, flap) => {
      const p = div('pn ' + name, el.leaf); p.style.top = y + 'px'; p.style.height = ph + 'px';
      const f = div('face fr', p); put(f, slice(front, y, ph));
      if (flap) { div('shade', f); const b = div('face bk', p); put(b, slice(back, 0, h0)); div('shade', b); }
      return p;
    };
    el.mid = panel('mid', h0, h0 + 1, false);
    el.bot = panel('bot', h0 * 2, Hh - h0 * 2, true);
    el.top = panel('top', 0, h0 + 1, true);
    el.flat = div('flat', el.leaf); put(el.flat, slice(front, 0, Hh));
  }

  function reset() {
    if (tl) { tl.kill(); tl = null; }
    stage.classList.remove('on', 'out');
  }
  /* r — прямоугольник сложенного письма в конверте; промис резолвится, когда лист занял весь экран */
  function unfold(r) {
    build(); reset();
    stage.classList.add('on');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!window.gsap || calm) { el.flat.style.opacity = 1; return sleep(600); }
    const shades = stage.querySelectorAll('.shade');
    gsap.set(el.flat, { opacity: 0 });
    gsap.set(el.leaf, { x: r.left + r.width / 2 - W / 2, y: r.top + r.height / 2 - Hh / 2, scale: r.width / W, rotation: 0, rotationX: 0, rotationY: 0 });
    gsap.set(el.top, { rotationX: -180, z: 2, transformOrigin: '50% ' + h0 + 'px' });
    gsap.set(el.bot, { rotationX: 180, z: 1, transformOrigin: '50% 0px' });
    gsap.set(el.sh, { y: h0, scaleY: 1 / 3, z: -2, transformOrigin: '50% 0px' });   // тень растёт только вслед за створками
    gsap.set(shades, { opacity: 0 });
    return new Promise(res => {
      tl = gsap.timeline({ onComplete: () => { gsap.set(el.flat, { opacity: 1, z: 3 }); res(); } });
      // вылет: поднимается к центру и живо поворачивается
      tl.to(el.leaf, { x: 0, y: 0, scale: .76, rotation: -5, rotationY: 14, rotationX: 7, duration: 1.05, ease: 'power3.out' }, 0)
        // раскрываются створки: сначала верхняя, затем нижняя; на полпути бумага чуть темнее
        .to(el.top, { rotationX: 0, z: 0, duration: .9, ease: 'power2.inOut' }, .75)
        .to(el.bot, { rotationX: 0, z: 0, duration: .9, ease: 'power2.inOut' }, 1.25)
        .to(el.top.querySelectorAll('.shade'), { opacity: 1, duration: .45, ease: 'power1.in', yoyo: true, repeat: 1 }, .75)
        .to(el.bot.querySelectorAll('.shade'), { opacity: 1, duration: .45, ease: 'power1.in', yoyo: true, repeat: 1 }, 1.25)
        .to(el.sh, { y: 0, scaleY: 2 / 3, duration: .45, ease: 'power1.out' }, 1.2)
        .to(el.sh, { scaleY: 1, duration: .45, ease: 'power1.out' }, 1.7)
        .to(el.leaf, { rotation: 2.5, rotationY: -9, rotationX: 3, duration: 1.15, ease: 'power2.inOut' }, 1.05)
        // посадка на весь экран
        .to(el.leaf, { scale: 1, rotation: 0, rotationY: 0, rotationX: 0, duration: 1.2, ease: 'power3.inOut' }, 2.2);
    });
  }
  // двойник растворяется: под ним уже лежит экран письма с той же картинкой
  async function hide() { stage.classList.add('out'); await sleep(900); reset(); }

  addEventListener('resize', () => { if (current >= 4 && !stage.classList.contains('on')) build(); });
  return { build, unfold, hide, reset };
})();
