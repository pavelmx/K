'use strict';
/* ============ Звук: генеративный SoundEngine (Web Audio API, без внешних файлов) ============
   Публичный API:
     Sound.play(name, arg)   — эффекты: tap, crack, freeze, melt, roll, arpeggio, whoosh, paper, para
      Sound.melt(p, holding)  — прогресс таяния 0..1 (гул нарастает, пока палец греет лёд)
     Sound.toggle()          — вкл/выкл (кнопка 🔊/🔇 в правом верхнем углу)
   Контекст создаётся и запускается при первом касании экрана (политика автоплея браузеров). */
class SoundEngine {
  constructor() {
    this.enabled = typeof SOUND_ON === 'undefined' || !!SOUND_ON;
    if (!(window.AudioContext || window.webkitAudioContext)) this.enabled = false;
    this.ctx = null; this.muted = false;
    this._armed = false; this._swallow = 0; this._susT = 0;
    this._drone = null; this._droneKill = 0; this._lastMelt = 0;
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
    this._route(g, o.wet == null ? 0.4 : o.wet);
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

  }

  melt(p, holding) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!holding || p <= 0) { this._droneOff(); return; }   // выключение — без троттлинга, чтобы гул не «застрял»
    const nw = performance.now(); if (nw - this._lastMelt < 50) return; this._lastMelt = nw;
    this._droneOn(p);
  }
  _droneOn(p) { // нарастающий тёплый гул, пока палец греет лёд
    const c = this.ctx, now = c.currentTime;
    clearTimeout(this._droneKill); this._droneKill = 0;
    if (!this._drone) {
      const g = c.createGain(); g.gain.value = 0;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = 300; f.connect(g);
      const os = [['sine', 73.42, 0, 0.6], ['triangle', 146.83, 6, 0.2], ['triangle', 220, -5, 0.25]].map(([ty, fr, dt, v]) => {
        const o = c.createOscillator(), og = c.createGain(); o.type = ty; o.frequency.value = fr; o.detune.value = dt; og.gain.value = v;
        o.connect(og); og.connect(f); o.start(); return { o, base: fr };
      });
      this._route(g, 0.35);
      this._drone = { g, f, os };
    }
    const d = this._drone, k = 1 + 0.4 * p;
    d.os.forEach(x => x.o.frequency.setTargetAtTime(x.base * k, now, 0.2));
    d.f.frequency.setTargetAtTime(260 + 900 * p, now, 0.2);
    d.g.gain.setTargetAtTime(0.015 + 0.13 * p * p, now, 0.18);
  }
  _droneOff() {
    const d = this._drone; if (!d || this._droneKill) return;
    d.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
    this._droneKill = setTimeout(() => {
      d.os.forEach(x => { try { x.o.stop(); } catch (e) { /* уже остановлен */ } });
      try { d.g.disconnect(); } catch (e) { /* ок */ }
      this._drone = null; this._droneKill = 0;
    }, 1500);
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
    if (Math.random() < 0.3) this._bell(3000 + Math.random() * 3000, t, 0.012 * k, 0.08, { wet: 0.3 });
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
  _fx_freeze(dur) { // стеклянный звон кристаллов
    const t = this.ctx.currentTime, d = dur || 1.6, n = Math.round(10 + d * 6);
    for (let i = 0; i < n; i++) {
      const tt = t + Math.random() * d;
      this._bell(SoundEngine.mtof(this._pick(SoundEngine.GLASS)), tt, 0.018 + Math.random() * 0.03, 0.7 + Math.random() * 0.9, { wet: 0.55, ratio: 2.76, rvol: 0.5 });
      if (Math.random() < 0.5) this._crackAt(tt, 0.35);
    }
  }
  _fx_melt() { // лёд растаял: осыпание корки + тёплое раскрытие
    const t = this.ctx.currentTime;
    this._droneOff();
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
  _fx_whoosh() { // кубик улетает вверх
    const c = this.ctx, t = c.currentTime;
    const s = this._noise(t, 1.2), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2800, t + 1.1);
    this._shape(g, t, 0.12, 0.5, 1.2); s.connect(f); f.connect(g); this._route(g, 0.3);
    for (let i = 0; i < 6; i++) this._bell(SoundEngine.mtof(this._pick(SoundEngine.GLASS)), t + 0.1 + Math.random() * 0.9, 0.025, 1.1, { wet: 0.6, ratio: 2.76, rvol: 0.4 });
  }
  _fx_paper() { // мягкий шелест бумаги
    const c = this.ctx, t = c.currentTime;
    const bs = this._noise(t, 0.95), bf = c.createBiquadFilter(), bg = c.createGain();
    bf.type = 'bandpass'; bf.frequency.value = 1700; bf.Q.value = 0.6;
    this._shape(bg, t, 0.05, 0.35, 0.95); bs.connect(bf); bf.connect(bg); this._route(bg, 0.1);
    for (let i = 0; i < 16; i++) {
      const tt = t + 0.03 + Math.random() * 0.8, dur = 0.025 + Math.random() * 0.07;
      const s = this._noise(tt, dur), f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'bandpass'; f.frequency.value = 1600 + Math.random() * 3000; f.Q.value = 0.7 + Math.random() * 1.2;
      const v = (0.03 + 0.06 * Math.random()) * (1 - Math.abs(tt - t - 0.4) / 0.8 * 0.5);
      g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(v, tt + dur * 0.25); g.gain.linearRampToValueAtTime(0.0001, tt + dur);
      s.connect(f); f.connect(g); this._route(g, 0.1);
    }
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
