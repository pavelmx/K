'use strict';
/* ============ Экран 4: конверт ============ */
const Env = (() => {
  const wrap = $('#envWrap'), scr = $('#s-env'), paper = wrap.querySelector('.paperIn'), sheet = $('#sheet');
  let opened = false;
  async function open() {
    if (opened) return; opened = true;
    H.impact('medium'); Sound.play('paper');
    scr.classList.add('opening'); wrap.classList.add('open');
    await sleep(700); H.impact('light');           // бумага начинает выезжать
    await sleep(1400);
    const r = paper.getBoundingClientRect(), w = wrap.getBoundingClientRect();   // лист раскрывается из конверта на весь экран
    const visH = Math.max(20, Math.min(r.height, w.top + w.height * .5 - r.top)); // видна только часть над карманом
    sheet.style.transition = 'none';
    sheet.style.left = r.left + 'px'; sheet.style.top = r.top + 'px';
    sheet.style.width = r.width + 'px'; sheet.style.height = visH + 'px';
    sheet.style.borderRadius = '4px'; sheet.style.opacity = 1;
    sheet.classList.add('on'); void sheet.offsetWidth;
    sheet.style.transition = '';
    document.body.classList.add('paper'); setChrome('#FAF8F5');
    wrap.classList.add('gone'); sheet.classList.add('full');
    sheet.style.left = '0px'; sheet.style.top = '0px'; sheet.style.width = '100%'; sheet.style.height = '100%'; sheet.style.borderRadius = '0px';
    H.impact('soft');
    await sleep(1150);
    show(5);
    await sleep(450);
    sheet.style.opacity = 0;
    await sleep(1000);
    sheet.classList.remove('on', 'full');
  }
  function reset() {
    opened = false; scr.classList.remove('opening'); wrap.classList.remove('open', 'gone');
    sheet.classList.remove('on', 'full');
  }
  wrap.addEventListener('click', open);
  if (TEST && params.has('autoopen')) setTimeout(open, 1200); // только для проверки
  return { reset };
})();
