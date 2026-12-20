'use strict';
/* ============ Экран 5: письмо ============ */
const Letter = (() => {
  const scr = $('#s-letter'), sc = $('#lscroll'), box = $('#paras'), nextEl = $('#next'), reply = $('#reply'), sent = $('#sent');
  const title = $('#letterTitle'), eyebrow = $('#letterEyebrow');
  let idx = 0, items = [], busy = false, ready = false, timers = [], lastTap = 0;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const toEnd = () => sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });

  function mkPara(text, isSign, isFirst) {
    const p = document.createElement('p');
    if (isSign) p.className = 'sign';
    let words = text.split(/\s+/).filter(Boolean);
    if (isFirst && words.length) {
      const cap = document.createElement('span'); cap.className = 'cap'; cap.textContent = words[0][0];
      p.appendChild(cap); words[0] = words[0].slice(1) || '\u200b'; p.classList.add('first');
    }
    words.forEach((w, i) => {
      const s = document.createElement('span'); s.className = 'w'; s.textContent = w;
      s.style.transitionDelay = (Math.min(i, 46) * 42) + 'ms';
      p.appendChild(s); p.appendChild(document.createTextNode(' '));
    });
    return p;
  }
  function revealNext(first) {
    if (idx >= items.length) return;
    const last = idx === items.length - 1;
    const p = mkPara(items[idx], last, idx === 0);
    box.appendChild(p); idx++;
    if (!first) H.select();
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('in')));
    later(toEnd, 150);
    if (idx >= items.length) {
      nextEl.classList.remove('on');
      later(() => {
        reply.style.display = 'flex';
        requestAnimationFrame(() => requestAnimationFrame(() => reply.classList.add('show')));
        later(toEnd, 500);
      }, 1500);
    }
  }
  function reset() {
    timers.forEach(clearTimeout); timers = [];
    idx = 0; busy = false; ready = false; box.innerHTML = ''; sent.textContent = '';
    reply.classList.remove('show'); reply.style.display = 'none'; nextEl.classList.remove('on');
    scr.classList.remove('intro'); sc.scrollTop = 0;
    title.textContent = pick(LETTER_TITLES); eyebrow.textContent = LETTER_EYEBROW;
    items = LETTER.concat([pick(SIGNS)]);
    later(() => scr.classList.add('intro'), 500);
    later(() => { ready = true; revealNext(true); }, 1900);
    later(() => nextEl.classList.add('on'), 4200);
    const auto = TEST ? parseInt(params.get('para'), 10) : 0; // только для проверки
    if (auto > 0) for (let k = 1; k < auto; k++) later(() => revealNext(true), 1900 + k * 300);
  }
  function tap(e) {
    if (!ready || e.target.closest('#reply')) return;
    const n = performance.now(); if (n - lastTap < 500) return; lastTap = n;
    revealNext(false);
  }
  async function send(text) {
    if (!BOT_TOKEN || BOT_TOKEN === 'BOT_TOKEN') return false;
    try {
      const r = await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: CHAT_ID, text: 'Ответ на поздравление: ' + text })
      });
      const j = await r.json();
      return !!j.ok;
    } catch (e) { return false; }
  }
  function openChat(text) {
    const url = 'https://t.me/' + TG_USERNAME + (text ? '?text=' + encodeURIComponent(text) : '');
    if (tg && tg.openTelegramLink) safe(() => tg.openTelegramLink(url)); else window.open(url, '_blank');
  }
  async function onChip(e) {
    const b = e.target.closest('.chip'); if (!b || busy) return;
    const i = +b.dataset.i;
    H.notify('success');
    if (i === 2) { await sleep(300); openChat(''); return; }
    busy = true; sent.textContent = 'Отправляю...';
    const ok = await send(REPLIES[i]);
    if (ok) { sent.textContent = 'Отправлено ✨ Спасибо тебе!'; }
    else {
      sent.textContent = 'Открываю чат...';
      safe(() => navigator.clipboard.writeText(REPLIES[i]));
      await sleep(600); openChat(REPLIES[i]);
    }
    busy = false;
  }
  scr.addEventListener('click', tap);
  reply.addEventListener('click', onChip);
  $('#again').addEventListener('click', () => { H.impact('light'); show(2); });
  return { reset };
})();
