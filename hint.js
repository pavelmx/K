'use strict';
/* ============ Экран 1: светящаяся снежинка-подсказка ============
   Раз в 4 часа прилетает и ждёт, пока её поймают. Тап — подсказка про ещё не найденную пасхалку на 5 секунд
   и уведомление тебе. Всё найдено — снежинка больше не появляется. */
const Hint = (() => {
  const EVERY = 4 * 36e5, SHOW_MS = 5000, FIRST_MS = 6000;
  const scr = $('#s-wait'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const born = performance.now();
  const el = document.createElement('button');
  el.id = 'hintFlake'; el.type = 'button'; el.setAttribute('aria-label', 'Снежинка с подсказкой');
  el.innerHTML = '<svg viewBox="-32 -32 64 64" aria-hidden="true">' + [0, 60, 120, 180, 240, 300]
    .map(a => `<path transform="rotate(${a})" d="M0 0V-27M0 -15L-7 -22M0 -15L7 -22M0 -7L-4 -11M0 -7L4 -11"/>`).join('') + '</svg>';
  scr.appendChild(el);
  let raf = 0;

  // пасхалки с таймером недоступны, когда таймер уже скрыт
  const left = () => Object.keys(EGGS).filter(id => !Eggs.state.found[id] && !(Eggs.ready() && EGGS[id].timer));
  function due() {
    if (current !== 1 || !Clock.ready() || Eggs.busy() || $('#whisper').textContent) return false;
    return performance.now() - born > FIRST_MS && Clock.now() - Eggs.state.hintAt >= EVERY && left().length > 0;
  }
  // неспешно гуляет в нижней свободной полосе
  function fly(t) {
    raf = requestAnimationFrame(fly);
    const sub = Eggs.ready() ? $('#openIce') : $('#waitSub');
    const top = Math.min(sub.offsetTop + sub.offsetHeight + 56, innerHeight - 100), bottom = innerHeight - 64;
    const s = calm ? 0 : t / 1000, w = innerWidth / 2 - 56;
    const x = innerWidth / 2 + Math.sin(s * .37) * w, y = (top + bottom) / 2 + Math.sin(s * .61 + 2) * Math.max(0, bottom - top) / 2;
    el.style.transform = `translate(${x}px,${y}px)`;
  }
  function visible(on) {
    if (on === el.classList.contains('on')) return;
    el.classList.toggle('on', on);
    cancelAnimationFrame(raf); raf = 0;
    if (on) fly(performance.now());
  }
  el.addEventListener('pointerdown', e => {
    e.stopPropagation(); // не считать за обычный тап по фону
    if (!due()) return;
    const ids = left(), id = pick(ids.length > 1 ? ids.filter(k => k !== Eggs.state.lastHint) : ids);
    const r = el.getBoundingClientRect();
    Eggs.state.hintAt = Clock.now(); Eggs.state.lastHint = id; Eggs.state.hinted[id] = 1; Eggs.save();
    visible(false);
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, 24);
    H.impact('soft');
    setTimeout(() => Sound.play('firefly'), 120);
    Eggs.say(EGGS[id].hint, Eggs.below(), SHOW_MS);
    Stats.send('💡 Получила подсказку — ' + EGGS[id].name);
  });
  setInterval(() => visible(due()), 400);
  return {};
})();
