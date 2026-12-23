'use strict';
/* ============ Уведомления и простая статистика (без своего сервера) ============
   Сообщения уходят тебе в Telegram прямо из приложения через Bot API.
   Счётчики лежат в localStorage на её устройстве и приезжают вместе с сообщениями.
   В тестовом режиме (?test=...) сообщения помечаются 🧪, а счётчики не растут. */
const Stats = (() => {
  const KEY = 'k_stats';
  const d = { open: 0, roll: 0, letter: 0 };
  safe(() => Object.assign(d, JSON.parse(localStorage.getItem(KEY))));
  function hit(name, add = 1) {
    if (!TEST) { d[name] += add; safe(() => localStorage.setItem(KEY, JSON.stringify(d))); }
    return d[name];
  }
  async function send(text) {
    if (!BOT_TOKEN || BOT_TOKEN === 'BOT_TOKEN') return false;
    const who = safe(() => tg.initDataUnsafe.user.first_name);
    try {
      // URLSearchParams — «простой» запрос без preflight; keepalive — доедет, даже если приложение сразу закрыли
      const r = await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage', {
        method: 'POST', keepalive: true,
        body: new URLSearchParams({ chat_id: CHAT_ID, text: (TEST ? '🧪 ' : '') + text + (who ? '\n— ' + who : '') })
      });
      return !!(await r.json()).ok;
    } catch (e) { return false; }
  }
  function opened() {
    const n = hit('open'), now = Clock.now();
    const left = now === null ? 0 : new Date(OPEN_AT).getTime() - now;
    const wait = left > 0 ? '\nДо Нового года: ' + Math.floor(left / 864e5) + ' д ' + Math.floor(left % 864e5 / 36e5) + ' ч' : '';
    send('📱 Открыла миниапп (раз №' + n + ')\nДо этого: письмо дочитано — ' + d.letter + ', бросков кубика — ' + d.roll + wait);
  }
  return { hit, send, opened };
})();
