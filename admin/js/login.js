// Sign-in screen. Shown full page at start, and as a layer over the running app when the session expires
// (the working copy stays in memory and in localStorage, so nothing typed is lost).
import { button, h, keystone, textInput, field } from './ui.js';

/**
 * @param {{api: ReturnType<typeof import('./api.js').createApi>, i18n: ReturnType<typeof import('./i18n.js').createI18n>, onSuccess: () => void}} deps
 */
export function createLogin({ api, i18n, onSuccess }) {
  const { tr } = i18n;
  let blocked = false; // admin not configured: nothing to submit
  let notice = { key: '', vars: null, kind: 'error' };
  let busy = false;

  const title = h('h1', { class: 'login__title', tabindex: '-1' });
  const lede = h('p', { class: 'login__lede' });
  const input = textInput({ type: 'password', autocomplete: 'current-password', name: 'password' });
  const pwField = field('', input, {});
  const msg = h('p', { class: 'login__msg', role: 'alert' });
  const submit = button('', { kind: 'primary', type: 'submit' });
  const langBtn = h('button', { type: 'button', class: 'btn btn--ghost login__lang' });
  const form = h('form', { class: 'login__form', novalidate: true }, pwField, msg, submit);
  const card = h('div', { class: 'login__card' }, h('div', { class: 'login__brand' }, keystone({ size: 36 })), title, lede, form);
  const el = h('div', { class: 'login', hidden: true }, langBtn, card);

  function relabel() {
    title.textContent = tr('login.title');
    lede.textContent = tr('login.lede');
    pwField.querySelector('label').textContent = tr('login.password');
    submit.querySelector('.btn__text').textContent = busy ? tr('login.working') : tr('login.submit');
    langBtn.textContent = tr('app.lang');
    langBtn.title = tr('app.langTitle');
    langBtn.setAttribute('lang', i18n.lang === 'ar' ? 'en' : 'ar');
    msg.textContent = notice.key ? tr(notice.key, notice.vars) : '';
    msg.classList.toggle('is-info', notice.kind === 'info');
    input.disabled = blocked;
    submit.disabled = blocked || busy;
  }
  const say = (key, vars = null, kind = 'error') => {
    notice = { key, vars, kind };
    relabel();
  };
  i18n.subscribe(relabel);
  langBtn.addEventListener('click', () => i18n.toggle());

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy || blocked) return;
    const password = input.value;
    if (!password) {
      say('login.empty');
      input.focus();
      return;
    }
    busy = true;
    say('', null);
    try {
      await api.post('/api/login', { password }, { silent: true });
      input.value = '';
      busy = false;
      say('', null);
      onSuccess();
    } catch (err) {
      busy = false;
      if (err.status === 401) say('login.wrong');
      else if (err.status === 429) say(err.retryAfter ? 'login.tooMany' : 'login.tooManyShort', { n: Math.max(1, Math.ceil(err.retryAfter / 60)) });
      else if (err.status === 503 && err.code === 'admin_not_configured') {
        blocked = true;
        say('login.notConfigured');
      } else if (err.status === 0) say('login.network');
      else say('login.unavailable');
      input.select();
      input.focus();
    }
  });

  relabel();
  return {
    el,
    /** @param {{expired?: boolean, notConfigured?: boolean}} [o] */
    show({ expired = false, notConfigured = false } = {}) {
      blocked = notConfigured;
      if (notConfigured) say('login.notConfigured');
      else if (expired) say('login.expired', null, 'info');
      else say('', null);
      el.hidden = false;
      document.documentElement.classList.add('has-login');
      title.focus({ preventScroll: true });
      if (!blocked) input.focus();
    },
    hide() {
      el.hidden = true;
      document.documentElement.classList.remove('has-login');
    },
    get visible() {
      return !el.hidden;
    },
    relabel,
  };
}
