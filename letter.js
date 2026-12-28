'use strict';
/* ============ Экран 5: письмо ============ */
const Letter = (() => {
  const scr = $('#s-letter'), sc = $('#lscroll'), box = $('#paras'), nextEl = $('#next'), reply = $('#reply'), sent = $('#sent');
  const title = $('#letterTitle'), eyebrow = $('#letterEyebrow');
  let idx = 0, items = [], busy = false, ready = false, timers = [], lastTap = 0;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const toEnd = () => sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
  // плавно подводим скролл так, чтобы новый абзац был виден целиком (если он выше экрана — хотя бы его начало)
  function follow(p) {
    const r = p.getBoundingClientRect(), s = sc.getBoundingClientRect();
    const d = Math.min(r.bottom - (s.bottom - 120), r.top - (s.top + 84));
    if (d > 0) sc.scrollTo({ top: sc.scrollTop + d, behavior: 'smooth' });
  }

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
      s.style.transitionDelay = (Math.min(i, 46) * 34) + 'ms';
      // неразрывный пробел: короткое слово не повисает в конце строки, тире не уезжает в начало следующей
      const short = /^[а-яё]{1,2}$/i.test(w) && !(isFirst && i === 0);
      p.appendChild(s); p.appendChild(document.createTextNode(short || words[i + 1] === '—' ? '\u00a0' : ' '));
    });
    return p;
  }
  // подпись всегда в одну строку: если не влезает, уменьшаем шрифт ровно насколько нужно
  function fit(p) {
    const k = p.clientWidth / p.scrollWidth;
    if (k < 1) p.style.fontSize = Math.floor(parseFloat(getComputedStyle(p).fontSize) * k * 10 - 2) / 10 + 'px';
  }
  function revealNext(first) {
    if (idx >= items.length) return;
    const last = idx === items.length - 1;
    // уже прочитанные абзацы остаются на листе, но становятся чуть мягче
    box.querySelectorAll('p.in:not(.read)').forEach(o => o.classList.add('read'));
    const p = mkPara(items[idx], last, idx === 0);
    box.appendChild(p); idx++;
    if (last) fit(p);
    Sound.play('para');
    if (!first) H.select();
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('in')));
    later(() => follow(p), 120);
    if (idx >= items.length) {
      Stats.send('📖 Дочитала письмо до конца (раз №' + Stats.hit('letter') + ')\nБросков кубика всего: ' + Stats.hit('roll', 0));
      nextEl.classList.remove('on');                 // на последнем абзаце стрелка исчезает полностью
      later(() => {
        reply.style.display = 'flex';
        requestAnimationFrame(() => requestAnimationFrame(() => reply.classList.add('show')));
        later(toEnd, 500);
      }, 1500);
    }
  }
  /* крупное уведомление по центру: держится NOTICE_MS и тает, тап закрывает раньше */
  const notice = $('#notice'), NOTICE_MS = 2500;
  let noticeT = 0;
  function hideNotice() { clearTimeout(noticeT); notice.classList.remove('show'); }
  function showNotice(head, sub) {
    notice.querySelector('b').textContent = head;
    notice.querySelector('span').textContent = sub;
    notice.classList.add('show');
    clearTimeout(noticeT); noticeT = setTimeout(hideNotice, NOTICE_MS);
  }
  notice.addEventListener('click', hideNotice);
  function reset() {
    timers.forEach(clearTimeout); timers = [];
    hideNotice(); sent.classList.remove('done');
    idx = 0; busy = false; ready = false; box.innerHTML = ''; sent.textContent = '';
    reply.classList.remove('show'); reply.style.display = 'none'; nextEl.classList.remove('on');
    scr.classList.remove('intro'); sc.style.scrollBehavior = 'auto'; sc.scrollTop = 0; sc.style.scrollBehavior = '';
    title.textContent = pick(LETTER_TITLES); eyebrow.textContent = LETTER_EYEBROW;
    items = LETTER.concat([pick(SIGNS)]);
    Paper.build();
    later(() => scr.classList.add('intro'), 500);
    later(() => { ready = true; revealNext(true); }, 1900);
    later(() => { if (idx < items.length) nextEl.classList.add('on'); }, 3800);
    const auto = TEST ? parseInt(params.get('para'), 10) : 0; // только для проверки
    if (auto > 0) for (let k = 1; k < auto; k++) later(() => revealNext(true), 1900 + k * 300);
  }
  function tap(e) {
    if (!ready || e.target.closest('#reply')) return;
    const n = performance.now(); if (n - lastTap < 500) return; lastTap = n;
    revealNext(false);
  }
  function openChat(text) {
    const url = 'https://t.me/' + TG_USERNAME + (text ? '?text=' + encodeURIComponent(text) : '');
    if (tg && tg.openTelegramLink) safe(() => tg.openTelegramLink(url)); else window.open(url, '_blank');
  }
  async function onChip(e) {
    const b = e.target.closest('.chip'); if (!b || busy) return;
    const answer = b.textContent.trim();
    H.notify('success');
    const label = 'Нажала «' + answer + '»';
    // «Написать свой ответ» узнаём по классу, а не по номеру: кнопки с ответами можно добавлять свободно
    if (b.classList.contains('ghost')) { Stats.send('💌 ' + label); await sleep(300); openChat(''); return; }
    busy = true; sent.classList.remove('done'); sent.textContent = 'Отправляю…';
    const ok = await Stats.send('💌 ' + label);
    if (ok) {
      sent.textContent = 'Отправлено ✨'; sent.classList.add('done');
      showNotice('Отправлено', 'Спасибо тебе!');
    } else {
      sent.textContent = 'Открываю чат…';
      showNotice('Открываю чат…', 'Осталось нажать «Отправить»');
      safe(() => navigator.clipboard.writeText(answer));
      await sleep(1400); hideNotice(); openChat(answer);
    }
    busy = false;
  }
  scr.addEventListener('click', tap);
  reply.addEventListener('click', onChip);
  $('#again').addEventListener('click', () => { H.impact('light'); show(2); });
  return { reset };
})();
