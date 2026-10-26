import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUa } from '../lib/http.mjs';

const UA = {
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  edgeWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  whatsapp: 'WhatsApp/2.23.20.0 A',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  cubot: 'Mozilla/5.0 (Linux; Android 11; CUBOT_X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
};

test('ua parse covers Chrome Android, Safari iPhone, Edge Windows, Firefox Linux, Googlebot, WhatsApp link preview as bot', () => {
  assert.deepEqual(parseUa(UA.chromeAndroid), { device: 'mobile', browser: 'Chrome', os: 'Android', bot: false });
  assert.deepEqual(parseUa(UA.safariIphone), { device: 'mobile', browser: 'Safari', os: 'iOS', bot: false });
  assert.deepEqual(parseUa(UA.edgeWindows), { device: 'desktop', browser: 'Edge', os: 'Windows', bot: false });
  assert.deepEqual(parseUa(UA.firefoxLinux), { device: 'desktop', browser: 'Firefox', os: 'Linux', bot: false });
  assert.equal(parseUa(UA.googlebot).bot, true);
  assert.equal(parseUa(UA.whatsapp).bot, true, 'WhatsApp link previews are not visitors');
});

test('ua parse tells tablets and desktops apart and does not flag real browsers as bots', () => {
  assert.equal(parseUa(UA.ipad).device, 'tablet');
  assert.deepEqual(parseUa(UA.safariMac), { device: 'desktop', browser: 'Safari', os: 'macOS', bot: false });
  assert.equal(parseUa(UA.cubot).bot, false, 'the Cubot phone brand is not a bot');
});

test('ua parse treats empty and tool user agents as bots', () => {
  for (const ua of ['', undefined, null, 'curl/8.4.0', 'python-requests/2.31', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', 'Mozilla/5.0 HeadlessChrome/126.0.0.0 Safari/537.36']) {
    assert.equal(parseUa(ua).bot, true, String(ua));
  }
});
