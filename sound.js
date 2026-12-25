'use strict';
/* ============ Звук: генеративный SoundEngine (Web Audio API; из файла — только мурчание) ============
   Публичный API:
     Sound.play(name, arg)   — эффекты: tap, crack, freeze, melt, roll, arpeggio, whoosh, seal, para
     Sound.toggle()          — вкл/выкл (кнопка 🔊/🔇 в правом верхнем углу)
   Контекст создаётся и запускается при первом касании экрана (политика автоплея браузеров). */
class SoundEngine {
  constructor() {
    this.enabled = typeof SOUND_ON === 'undefined' || !!SOUND_ON;
    if (!(window.AudioContext || window.webkitAudioContext)) this.enabled = false;
    this.ctx = null; this.muted = false;
    this._armed = false; this._swallow = 0; this._susT = 0;
    this._frost = null;
    this._noiseBuf = null;
    if (!this.enabled) return;
    try { this.muted = localStorage.getItem('k_mute') === '1'; } catch (e) { /* без хранилища */ }
    this._unlock = this._unlock.bind(this);
    this._buildButton();
    this._armUnlock();
    document.addEventListener('visibilitychange', () => this._onVis());
  }

  /* ---------- утилиты ---------- */
  static mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  _pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  // огибающая: быстрый подъём (atk) и экспоненциальный спад до тишины к t+dur
  _shape(g, t, vol, atk, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  // на шину эффектов + (по желанию) в реверберацию
  _route(node, wet) {
    node.connect(this.sfx);
    if (wet > 0) { const w = this.ctx.createGain(); w.gain.value = wet; node.connect(w); w.connect(this.sfxWet); }
  }
  _noise(t, dur) {
    const c = this.ctx;
    if (!this._noiseBuf) {
      const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this._noiseBuf = b;
    }
    const s = c.createBufferSource(); s.buffer = this._noiseBuf; s.loop = true;
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return s;
  }
  _impulse(sec, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  }
  /* колокольчик: синус + обертон (ratio), шина эффектов с реверберацией opts.wet */
  _bell(f, t, vol, dur, opts) {
    const c = this.ctx, o = opts || {}, g = c.createGain();
    this._shape(g, t, vol, 0.004, dur);
    const a = c.createOscillator(); a.type = 'sine'; a.frequency.value = f; a.connect(g); a.start(t); a.stop(t + dur + 0.05);
    if (o.ratio) {
      const g2 = c.createGain(); this._shape(g2, t, vol * (o.rvol || 0.3), 0.003, dur * 0.35);
      const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = f * o.ratio; b.connect(g2); g2.connect(g); b.start(t); b.stop(t + dur * 0.4 + 0.05);
    }
    const wet = o.wet == null ? 0.4 : o.wet;
    if (!o.bus) { this._route(g, wet); return; }
    const w = c.createGain(); w.gain.value = wet; g.connect(o.bus[0]); g.connect(w); w.connect(o.bus[1]);
  }
  // мягкий «вдох» аккорда (треугольные волны через lowpass)
  _swell(midis, t, vol, up, dur, cut) {
    const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cut; f.connect(g);
    this._shape(g, t, vol, up, dur);
    midis.forEach(m => {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = SoundEngine.mtof(m);
      o.detune.value = (Math.random() - 0.5) * 12; o.connect(f); o.start(t); o.stop(t + dur + 0.1);
    });
    this._route(g, 0.4);
  }

  /* ---------- кнопка 🔊 / 🔇 ---------- */
  _buildButton() {
    const b = this.btn = document.createElement('button');
    b.id = 'sndBtn'; b.type = 'button'; b.setAttribute('aria-label', 'Звук');
    b.addEventListener('click', e => {
      e.stopPropagation();
      if (this._swallow) { this._swallow = 0; return; } // этот же тап уже запустил звук
      try { H.select(); } catch (err) { /* вне Telegram */ }
      this.toggle();
    });
    document.body.appendChild(b);
    this._icon();
  }
  _icon() {
    if (!this.btn) return;
    this.btn.textContent = this.muted ? '🔇' : '🔊';
    this.btn.classList.toggle('off', this.muted);
    this.btn.setAttribute('aria-pressed', this.muted ? 'false' : 'true');
  }
  toggle() {
    this.muted = !this.muted;
    try { localStorage.setItem('k_mute', this.muted ? '1' : '0'); } catch (e) { /* без хранилища */ }
    this._icon();
    clearTimeout(this._susT);
    if (!this.ctx) { if (!this.muted) { this._start(); setTimeout(() => this.play('tap'), 150); } return; }
    const c = this.ctx, now = c.currentTime;
    this.master.gain.cancelScheduledValues(now);
    if (this.muted) {
      this.master.gain.setTargetAtTime(0, now, 0.08);
      this._susT = setTimeout(() => { if (this.muted) c.suspend().catch(() => {}); }, 500); // экономим батарею
    } else {
      this._start();
      this.master.gain.setTargetAtTime(0.85, now, 0.15);
      setTimeout(() => this.play('tap'), 150);
    }
  }

  /* ---------- запуск по первому касанию ---------- */
  _armUnlock() {
    if (this._armed) return; this._armed = true;
    ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, this._unlock, true));
  }
  _disarm() {
    if (!this._armed) return; this._armed = false;
    ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown'].forEach(ev => document.removeEventListener(ev, this._unlock, true));
  }
  _unlock(e) {
    if (this.muted || document.hidden) return;
    if (!this.ctx && e.target && e.target.closest && e.target.closest('#sndBtn')) { // первый тап пришёлся на саму иконку
      this._swallow = 1; setTimeout(() => { this._swallow = 0; }, 700);
    }
    this._start();
  }
  _start() {
    if (!this.enabled) return;
    if (!this.ctx) {
      try { this._init(); } catch (err) {
        this.enabled = false; this.ctx = null; this._disarm();
        if (this.btn) this.btn.remove();
        return;
      }
    }
    const c = this.ctx, p = c.resume && c.resume();
    if (c.state === 'running') this._disarm();
    if (p && p.then) p.then(() => { if (c.state === 'running') this._disarm(); }).catch(() => {});
  }
  _onVis() {
    const c = this.ctx; if (!c) return;
    if (document.hidden) c.suspend().catch(() => {});
    else if (!this.muted) { const p = c.resume(); if (p && p.catch) p.catch(() => {}); }
  }

  /* ---------- граф ---------- */
  _init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const c = this.ctx = new AC();
    c.onstatechange = () => { if (c.state !== 'running' && !this.muted && !document.hidden) this._armUnlock(); }; // iOS «interrupted»
    this.master = c.createGain(); this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.25;
    this.master.connect(comp); comp.connect(c.destination);
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, c.currentTime, 0.6); // плавное появление звука
    const ir = this._impulse(3.4, 2.6);

    // эффекты: сухой сигнал + реверберация
    // шина эффектов проходит через мягкий lowpass: срезает «шипение» шума и слишком звонкие обертоны (> ~7 кГц)
    this.sfx = c.createGain();
    const sfxLp = c.createBiquadFilter(); sfxLp.type = 'lowpass'; sfxLp.frequency.value = 7000; sfxLp.Q.value = 0.5;
    this.sfx.connect(sfxLp); sfxLp.connect(this.master);
    this.sfxWet = c.createGain();
    const sr = c.createConvolver(); sr.buffer = ir;
    const srg = c.createGain(); srg.gain.value = 0.55;
    this.sfxWet.connect(sr); sr.connect(srg); srg.connect(this.master);
    this._loadPurr(); // заранее, чтобы к пасхалке запись уже была готова
  }

  /* ---------- эффекты ---------- */
  play(name, arg) {
    const c = this.ctx; if (!c || c.state !== 'running' || this.muted) return;
    const fn = this['_fx_' + name];
    if (fn) { try { fn.call(this, arg); } catch (e) { /* звук не должен ломать сцену */ } }
  }
  _crackAt(t, k) { // короткий щелчок ломающейся корки
    const c = this.ctx, s = this._noise(t, 0.06), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 4200; f.Q.value = 1.2 + Math.random() * 3;
    g.gain.setValueAtTime((0.05 + Math.random() * 0.08) * k, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + Math.random() * 0.03);
    s.connect(f); f.connect(g); this._route(g, 0.15);
  }
  _knock(t, k) { // глухой стук кубика о стол
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.1);
    this._shape(g, t, 0.55 * k, 0.003, 0.22); o.connect(g); o.start(t); o.stop(t + 0.3); this._route(g, 0.06);
    const s = this._noise(t, 0.08), lf = c.createBiquadFilter(), g2 = c.createGain();
    lf.type = 'lowpass'; lf.frequency.value = 420; this._shape(g2, t, 0.4 * k, 0.002, 0.07);
    s.connect(lf); lf.connect(g2); this._route(g2, 0.04);
  }
  _fx_tap() {
    const t = this.ctx.currentTime;
    this._bell(SoundEngine.mtof(this._pick([86, 88, 90, 93, 95])), t, 0.05, 1.3, { wet: 0.5, ratio: 4, rvol: 0.2 });
    this._bell(SoundEngine.mtof(this._pick([93, 95, 98])), t + 0.07, 0.025, 0.9, { wet: 0.5, ratio: 4, rvol: 0.2 });
  }
  _fx_crack(p) { // тихий треск корки (вызывается вместе с вибрацией каждые 180 мс)
    const t = this.ctx.currentTime, n = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) this._crackAt(t + Math.random() * 0.1, 0.8 + (p || 0) * 0.6);
  }
  _fx_freeze(dur) { // сухой хруст растущего инея: тихий шорох и мелкие щелчки, которые учащаются и затихают
    const c = this.ctx, t = c.currentTime, d = dur || 1.8;
    this.stopFreeze();
    const bus = this._frost = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 5200; bus.connect(lp); this._route(lp, 0.08);
    const grain = (tt, len, vol, type, freq, q, atk) => {
      const s = this._noise(tt, len), f = c.createBiquadFilter(), g = c.createGain();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      this._shape(g, tt, vol, atk, len); s.connect(f); f.connect(g); g.connect(bus);
    };
    grain(t, d, 0.035, 'bandpass', 2400, 0.7, d * 0.55);                       // шорох
    for (let x = 0; x < 1;) {
      const dens = Math.sin(Math.PI * Math.min(0.95, x + 0.08));                // частота щелчков: растёт и спадает
      grain(t + x * d, 0.014 + Math.random() * 0.022, (0.05 + Math.random() * 0.11) * (0.4 + 0.6 * dens), 'bandpass', 1300 + Math.random() * 2600, 3 + Math.random() * 4, 0.002);
      x += (0.012 + Math.random() * 0.03) / (0.25 + dens);
    }
  }
  stopFreeze() { // палец снова на стекле — хруст сразу стихает
    const b = this._frost; if (!b) return;
    this._frost = null;
    b.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    setTimeout(() => b.disconnect(), 400);
  }
  _fx_melt() { // лёд растаял: осыпание корки + тёплое раскрытие
    const t = this.ctx.currentTime;
    for (let i = 0; i < 10; i++) this._crackAt(t + i * 0.045 + Math.random() * 0.03, 0.7 + Math.random() * 0.5);
    this._swell([50, 57, 62, 66, 69], t, 0.05, 0.5, 3.6, 1500);
    [74, 78, 81, 86].forEach((m, i) => this._bell(SoundEngine.mtof(m), t + 0.12 + i * 0.11, 0.06, 2.8, { wet: 0.6, ratio: 4, rvol: 0.2 }));
  }
  _fx_roll(knocks) { // шорох полёта + 3 затухающих глухих стука в такт отскокам
    const c = this.ctx, t = c.currentTime;
    const s = this._noise(t + 0.15, 1.2), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(500, t + 0.15); f.frequency.exponentialRampToValueAtTime(1600, t + 0.8); f.frequency.exponentialRampToValueAtTime(700, t + 1.3);
    this._shape(g, t + 0.15, 0.05, 0.55, 1.15); s.connect(f); f.connect(g); this._route(g, 0.1);
    const ks = knocks && knocks.length ? knocks : [1320, 1850, 2060];
    ks.forEach((ms, i) => this._knock(t + ms / 1000, [1, 0.52, 0.26][i] || 0.15));
  }
  _fx_arpeggio() { // волшебное арпеджио на шестёрке
    const t = this.ctx.currentTime;
    [74, 78, 81, 86, 90, 93].forEach((m, i) => this._bell(SoundEngine.mtof(m), t + i * 0.09, 0.085, i === 5 ? 3.2 : 1.6, { wet: 0.6, ratio: 4, rvol: 0.25 }));
    for (let i = 0; i < 6; i++) this._bell(SoundEngine.mtof(this._pick(SoundEngine.GLASS)), t + 0.5 + Math.random() * 0.9, 0.02, 1.2, { wet: 0.6, ratio: 2.76, rvol: 0.4 });
    this._swell([50, 57, 62, 66], t, 0.05, 0.4, 3.2, 1400);
  }
  _fx_whoosh(bells) { // кубик улетает вверх; bells === false — только шорох (вращение конверта)
    const c = this.ctx, t = c.currentTime;
    const s = this._noise(t, 1.2), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2800, t + 1.1);
    this._shape(g, t, 0.12, 0.5, 1.2); s.connect(f); f.connect(g); this._route(g, 0.3);
    if (bells !== false) for (let i = 0; i < 6; i++) this._bell(SoundEngine.mtof(this._pick(SoundEngine.GLASS)), t + 0.1 + Math.random() * 0.9, 0.025, 1.1, { wet: 0.6, ratio: 2.76, rvol: 0.4 });
  }
  _fx_seal() { // слом сургуча: трещинка → сухой плотный разлом → редкие крошки (без шелеста)
    const c = this.ctx, t = c.currentTime;
    const out = c.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 3400; this._route(out, 0.06);
    const hit = (tt, type, freq, q, vol, len) => { // короткий шумовой щелчок
      const s = this._noise(tt, len), f = c.createBiquadFilter(), g = c.createGain();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      this._shape(g, tt, vol, 0.002, len); s.connect(f); f.connect(g); g.connect(out);
    };
    const body = (tt, f0, f1, vol, len) => { // «тело» воска: быстро падающий тон
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f0, tt); o.frequency.exponentialRampToValueAtTime(f1, tt + len);
      this._shape(g, tt, vol, 0.002, len); o.connect(g); g.connect(out); o.start(tt); o.stop(tt + len + 0.05);
    };
    // 1. первая трещинка под пальцем
    hit(t, 'bandpass', 1800, 3, 0.35, 0.022);
    body(t, 520, 300, 0.07, 0.035);
    // 2. разлом — в момент, когда половинки расходятся (0.22 с, как в анимации)
    const b = t + 0.22;
    hit(b, 'bandpass', 1400, 1.3, 0.9, 0.05);
    hit(b, 'lowpass', 520, 0.7, 0.6, 0.1);
    body(b, 240, 85, 0.32, 0.11);
    body(b, 820, 540, 0.11, 0.045);
    hit(b + 0.032, 'bandpass', 2200, 3, 0.45, 0.022);
    // 3. крошки сургуча, всё тише
    [0.14, 0.23, 0.35, 0.52].forEach((d, i) => hit(b + d + Math.random() * 0.03, 'bandpass', 1100 + Math.random() * 900, 5, 0.3 - i * 0.055, 0.018));
  }
  _fx_blizzard(sec) { // метель: мягкий порыв ветра и редкий стеклянный перезвон
    const c = this.ctx, t = c.currentTime, d = sec || 4;
    const s = this._noise(t, d), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(1100, t + d * 0.35);
    f.frequency.exponentialRampToValueAtTime(500, t + d * 0.6); f.frequency.exponentialRampToValueAtTime(850, t + d * 0.8);
    f.frequency.exponentialRampToValueAtTime(300, t + d);
    // своя шина (сухая и в реверберацию), чтобы метель можно было плавно заглушить целиком
    const dry = c.createGain(), wet = c.createGain();
    dry.connect(this.sfx); wet.connect(this.sfxWet);
    this._storm = [dry, wet];
    const send = (node, to, v) => { const k = c.createGain(); k.gain.value = v; node.connect(k); k.connect(to); };
    this._shape(g, t, 0.11, 0.7, d); s.connect(f); f.connect(g); g.connect(dry); send(g, wet, 0.25);
    for (let i = 0; i < 12; i++) this._bell(SoundEngine.mtof(this._pick(SoundEngine.GLASS)), t + 0.15 + i * (d - 1.2) / 12 + Math.random() * 0.12, 0.022, 1.1, { bus: [dry, wet], wet: 0.6, ratio: 2.76, rvol: 0.3 });
  }
  stopBlizzard(sec) {
    const bus = this._storm; if (!bus) return;
    this._storm = null;
    const t = this.ctx.currentTime;
    bus.forEach(b => { b.gain.setValueAtTime(1, t); b.gain.exponentialRampToValueAtTime(0.0001, t + sec); });
  }
  /* капля: не звон, а «плюп» — мягкий шлепок о поверхность и короткий пузырёк, тон которого быстро растёт */
  _drop(t, vol) {
    const c = this.ctx, f0 = 420 + Math.random() * 480, len = 0.045 + Math.random() * 0.04;
    const s = this._noise(t, 0.03), lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 1400 + Math.random() * 900;
    this._shape(g, t, vol * 0.9, 0.002, 0.018 + Math.random() * 0.012); s.connect(lp); lp.connect(g); this._route(g, 0);
    const o = c.createOscillator(), g2 = c.createGain(), b = t + 0.008;
    o.type = 'sine'; o.frequency.setValueAtTime(f0, b); o.frequency.exponentialRampToValueAtTime(f0 * (1.5 + Math.random() * 0.6), b + len);
    this._shape(g2, b, vol, 0.006, len); o.connect(g2); this._route(g2, 0); o.start(b); o.stop(b + len + 0.03);
  }
  _fx_drip(sec) { // снег тает: капает вразнобой, то чаще, то реже, без реверберации
    const t = this.ctx.currentTime, d = sec || 4;
    for (let x = 0.05; x < d;) {
      const vol = 0.03 + Math.pow(Math.random(), 2) * 0.09;
      this._drop(t + x, vol);
      if (Math.random() < 0.25) this._drop(t + x + 0.05 + Math.random() * 0.06, vol * 0.5); // следом брызга потише
      x += 0.12 + Math.pow(Math.random(), 1.6) * 0.5;
    }
  }
  _fx_avalanche(fall) { // лавина: нарастающий гул, пока падает, и глухой удар
    const c = this.ctx, t = c.currentTime, d = fall || 1, hit = t + d;
    const noise = (tt, len, freq, vol, atk) => {
      const s = this._noise(tt, len), f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'lowpass'; f.frequency.value = freq; this._shape(g, tt, vol, atk, len);
      s.connect(f); f.connect(g); this._route(g, 0.12);
    };
    noise(t, d + 0.1, 380, 0.22, d * 0.92);   // гул
    noise(hit, 1.3, 240, 0.8, 0.008);         // тело удара
    noise(hit, 0.35, 900, 0.25, 0.005);       // мягкий «пух», слышен и на динамике телефона
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, hit); o.frequency.exponentialRampToValueAtTime(36, hit + 0.45);
    this._shape(g, hit, 0.6, 0.006, 0.8); o.connect(g); o.start(hit); o.stop(hit + 0.85); this._route(g, 0.05);
  }
  /* расчистка сугроба: один непрерывный «хруст», которым управляет палец.
     Нет движения — нет звука; быстрее ведёшь — громче, ярче и чаще хрустит. */
  _snowBuf() { // петля из сотен мягких снежных крупинок разной длины и глухоты
    const c = this.ctx, sr = c.sampleRate, b = c.createBuffer(1, Math.ceil(sr * 1.9), sr), d = b.getChannelData(0), N = d.length;
    for (let k = 0; k < 800; k++) {
      const at = Math.floor(Math.random() * N), n = Math.floor(sr * (0.01 + Math.random() * 0.022));
      const a = 0.35 + Math.random() * 0.65, soft = 0.05 + Math.random() * 0.1;
      let v = 0;
      for (let i = 0; i < n; i++) {
        v += (Math.random() * 2 - 1 - v) * soft;
        d[(at + i) % N] += v * a * Math.pow(Math.sin(Math.PI * i / n), 2); // плавные края — без щелчков
      }
    }
    let peak = 0;
    for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < N; i++) d[i] *= 0.8 / peak;
    return b;
  }
  scrape(speed, fresh) { // speed — px/мс, fresh 0..1 — сколько под пальцем нетронутого снега
    const c = this.ctx; if (!c || c.state !== 'running' || this.muted) return;
    let v = this._scr;
    if (!v) {
      const s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), lp2 = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this._snow || (this._snow = this._snowBuf()); s.loop = true;
      hp.type = 'highpass'; hp.frequency.value = 180;
      lp.type = lp2.type = 'lowpass'; lp.Q.value = lp2.Q.value = 0.5;
      g.gain.value = 0.0001;
      s.connect(hp); hp.connect(lp); lp.connect(lp2); lp2.connect(g); this._route(g, 0);
      s.start(c.currentTime, Math.random());
      v = this._scr = { s, g, lp, lp2 };
    }
    const t = c.currentTime, k = Math.min(1, speed / 2.2);
    const vol = (0.12 + 0.88 * Math.pow(k, 0.7)) * (0.35 + 0.65 * fresh);
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(vol, t, 0.025);
    v.g.gain.setTargetAtTime(0.0001, t + 0.07, 0.045); // палец замер — само затихает
    v.s.playbackRate.setTargetAtTime(0.6 + 0.8 * k, t, 0.05);
    [v.lp, v.lp2].forEach(f => f.frequency.setTargetAtTime(650 + 750 * k, t, 0.05));
  }
  scrapeStop() {
    const v = this._scr; if (!v) return;
    this._scr = null;
    const t = this.ctx.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0.0001, t, 0.04);
    v.s.stop(t + 0.3);
  }
  /* мурчание настоящей кошки: петля sounds/purr.wav (единственный звуковой файл проекта) */
  _loadPurr() {
    if (this._purr || this._purrBusy) return;
    this._purrBusy = true;
    fetch('sounds/purr.wav?v=7')
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(a => new Promise((ok, fail) => this.ctx.decodeAudioData(a, ok, fail))) // колбэки — для старых iOS
      .then(b => { this._purr = b; })
      .catch(() => {}) // не загрузилось — останется синтезированное мурчание
      .then(() => { this._purrBusy = false; });
  }
  purrStart() { // true — запись пошла; false — файла (ещё) нет
    const c = this.ctx; if (!c || c.state !== 'running' || this.muted) return false;
    if (!this._purr) { this._loadPurr(); return false; }
    this.purrStop(0.1);
    const t = c.currentTime, s = c.createBufferSource(), g = c.createGain();
    s.buffer = this._purr; s.loop = true;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.56, t + 0.45);
    s.connect(g); g.connect(this.master); s.start(t); // без фильтров и реверберации: запись как есть
    this._pv = { s, g };
    return true;
  }
  purrStop(sec) {
    const v = this._pv; if (!v) return;
    this._pv = null;
    const t = this.ctx.currentTime, d = sec || 0.15;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setValueAtTime(Math.max(v.g.gain.value, 0.0001), t);
    v.g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    v.s.stop(t + d + 0.05);
  }
  /* одна волна мурлыканья: кошачье «мр-р-р» — это не гул, а частая череда отдельных мягких толчков.
     Считаем волну по сэмплам: каждый толчок — затухающие резонансы груди и горла плюс капля шороха. */
  _purrWave(len, rate) {
    const c = this.ctx, sr = c.sampleRate, b = c.createBuffer(1, Math.ceil(sr * len), sr), d = b.getChannelData(0);
    const RES = [[92, 1, .016], [178, .75, .011], [330, .5, .007], [520, .22, .005]]; // частота, громкость, затухание (с)
    for (let t = 0; t < len;) {
      const x = t / len, hz = rate * (0.94 + 0.12 * Math.sin(Math.PI * x)); // к середине вдоха чуть учащается
      const amp = 0.75 + Math.random() * 0.25, start = Math.floor(t * sr), n = Math.floor(sr * 0.038);
      let noise = 0;
      for (let i = 0; i < n && start + i < d.length; i++) {
        const s = i / sr, atk = Math.min(1, s / 0.004);
        noise += (Math.random() * 2 - 1 - noise) * 0.08; // сглаженный шум — «дыхание»
        let v = noise * 0.9 * Math.exp(-s / 0.012);
        for (const [f, a, tau] of RES) v += a * Math.sin(6.2832 * f * s) * Math.exp(-s / tau);
        d[start + i] += v * atk * amp * 0.4;
      }
      t += (1 + (Math.random() - 0.5) * 0.08) / hz; // живая неровность
    }
    return b;
  }
  _fx_purr(o) {
    const c = this.ctx, t = c.currentTime, w = o || { len: 1.3, rate: 25, vol: 1 };
    const s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this._purrWave(w.len, w.rate);
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.8 * w.vol, t + w.len * 0.3);
    g.gain.exponentialRampToValueAtTime(0.55 * w.vol, t + w.len * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + w.len);
    s.connect(lp); lp.connect(g); this._route(g, 0.03); s.start(t);
  }
  _fx_tiptoe(n) { // шаг котика на цыпочках: точечный «дзынь» бубенчика — два чуть расстроенных тона дрожат друг о друга
    const t = this.ctx.currentTime, f = n % 2 ? 2637 : 2349; // лапы звенят по очереди: ми и ре
    this._bell(f, t, 0.04, 0.34, { wet: 0.18, ratio: 2.41, rvol: 0.22 });
    this._bell(f * 1.012, t, 0.028, 0.26, { wet: 0.18 });
  }
  _fx_hearts() { // двоеточия-сердечки: два тёплых колокольчика
    const t = this.ctx.currentTime;
    [78, 85].forEach((m, i) => this._bell(SoundEngine.mtof(m), t + i * 0.16, 0.06, 1.6, { wet: 0.5, ratio: 2, rvol: 0.15 }));
  }
  _fx_firefly() { // пойманный светлячок: тихие восходящие колокольчики и мягкий тёплый «вдох»
    const t = this.ctx.currentTime;
    [81, 85, 88, 93].forEach((m, i) => this._bell(SoundEngine.mtof(m), t + i * 0.13, 0.05 - i * 0.006, 2.2, { wet: 0.7, ratio: 2, rvol: 0.15 }));
    this._swell([57, 64, 69], t, 0.03, 0.5, 2.6, 1200);
  }
  /* ---------- салют после обнуления (salute.js) ---------- */
  // фильтрованный шум с плавающей частотой
  _wind(t, len, type, q, f0, f1, vol, atk, wet) {
    const c = this.ctx, s = this._noise(t, len), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    this._shape(g, t, vol, atk, len); s.connect(f);
    let node = f;
    for (let i = 0; i < 2; i++) { // срез «шипения»: выше 8 кГц почти ничего не остаётся
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4800; lp.Q.value = 0.5;
      node.connect(lp); node = lp;
    }
    node.connect(g); this._route(g, wet);
  }
  // тон, скользящий от f0 к f1
  _glide(t, len, type, f0, f1, vol, atk, wet) {
    const c = this.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    lp.type = 'lowpass'; lp.frequency.value = 4200;
    this._shape(g, t, vol, atk, len); o.connect(lp); lp.connect(g); o.start(t); o.stop(t + len + 0.05); this._route(g, wet);
  }
  // кусок отфильтрованного шума: lowpass дважды, чтобы взрывы не шипели
  _boom(t, len, freq, vol, atk, wet) {
    const c = this.ctx, s = this._noise(t, len), g = c.createGain();
    let node = s;
    for (let i = 0; i < 2; i++) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = 0.5;
      node.connect(f); node = f;
    }
    this._shape(g, t, vol, atk, len); node.connect(g); this._route(g, wet);
  }
  _crackleBuf() { // петля из сухих щелчков разной силы — треск горящих звёздочек
    const c = this.ctx, sr = c.sampleRate, b = c.createBuffer(1, sr * 2, sr), d = b.getChannelData(0), N = d.length;
    for (let k = 0; k < 130; k++) {
      const at = Math.floor(Math.random() * N), n = Math.floor(sr * (0.004 + Math.random() * 0.012)), a = 0.2 + Math.pow(Math.random(), 2) * 0.8;
      for (let i = 0; i < n; i++) d[(at + i) % N] += (Math.random() * 2 - 1) * a * Math.min(1, i / (sr * 0.001)) * Math.pow(1 - i / n, 3);
    }
    return b;
  }
  _crackle(t, len, vol) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this._crack || (this._crack = this._crackleBuf()); s.loop = true;
    f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = 0.7;
    lp.type = 'lowpass'; lp.frequency.value = 4200;
    this._shape(g, t, vol, len * 0.25, len);
    s.connect(f); f.connect(lp); lp.connect(g); this._route(g, 0.2);
    s.start(t, Math.random() * 2); s.stop(t + len + 0.05);
  }
  _fx_rocket(rise) { // выстрел из мортиры и шипение уходящей вверх ракеты
    const t = this.ctx.currentTime, d = rise || 0.85;
    this._glide(t, 0.16, 'sine', 150, 55, 0.16, 0.004, 0.2);
    this._boom(t, 0.12, 600, 0.22, 0.003, 0.2);
    this._wind(t + 0.04, d, 'bandpass', 1.6, 700, 2400, 0.045, d * 0.55, 0.25);
  }
  _fx_burst(kind) { // разрыв: резкий хлопок, низкий раскат, эхо от домов и треск
    const t = this.ctx.currentTime;
    const k = { pion: 0.64, chrys: 0.64, willow: 0.66, spark: 0.6, grand: 0.82 }[kind] || 0.6;
    this._boom(t, 0.13, 3200, 0.95 * k, 0.002, 0.35);                  // хлопок
    this._boom(t, 0.75, 520, 0.8 * k, 0.006, 0.45);                    // тело взрыва
    this._glide(t, 0.6 + 0.4 * k, 'sine', 105, 34, 0.5 * k, 0.004, 0.2); // удар «в грудь»
    this._boom(t + 0.09, 1.8 + k, 230, 0.42 * k, 0.12, 0.6);           // раскат
    this._boom(t + 0.31, 0.6, 700, 0.17 * k, 0.012, 0.8);              // эхо
    this._boom(t + 0.63, 0.8, 420, 0.1 * k, 0.03, 0.9);
    // гладкие ивы (willow) и пионы горят без треска
    if (kind === 'spark') this._crackle(t + 0.5, 4.2, 0.3);
    else if (kind === 'chrys') this._crackle(t + 0.75, 1.7, 0.3);
    else if (kind === 'grand') { this._crackle(t + 0.6, 4, 0.3); this._crackle(t + 1.1, 2.4, 0.22); }
  }
  _fx_para() { // еле слышный воздушный перезвон при появлении абзаца
    const c = this.ctx, t = c.currentTime, P = SoundEngine.PARA, n = 2 + Math.floor(Math.random() * 2), i0 = Math.floor(Math.random() * P.length);
    for (let k = 0; k < n; k++) this._bell(SoundEngine.mtof(P[(i0 + k * 2) % P.length]), t + k * 0.11, 0.02 + Math.random() * 0.012, 2.4, { wet: 0.8, ratio: 2.76, rvol: 0.3 });
    const s = this._noise(t, 1.2), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'highpass'; f.frequency.value = 3500; this._shape(g, t, 0.006, 0.5, 1.2);
    s.connect(f); f.connect(g); this._route(g, 0.3);
  }
}
// «стеклянные» и «воздушные» ноты эффектов
SoundEngine.GLASS = [88, 91, 93, 95, 98, 100, 103];
SoundEngine.PARA = [91, 93, 95, 98, 100, 103];
const Sound = new SoundEngine();
