// Messages: the inbox of the site's contact form. Unread first; read/unread toggle, delete, mark all as read;
// reply links only when the contact looks like a phone number (WhatsApp) or an e-mail address.
// Data: GET|PATCH|DELETE /api/admin/messages (see api/admin/messages.mjs).
import { badge, button, emptyState, errorState, h, icon, pageHeader, skeleton } from '../ui.js';
import { copyText, ensureInsightsCss, exportButtons, timeEl, viewToggle } from '../lib/insights-dom.js';
import { labelFor, mailtoHref, messageModel, sortMessages, themeNameMap } from '../lib/insights-format.js';
import { createText } from '../lib/insights-strings.js';

export const meta = { id: 'messages', group: 'insights', title: { en: 'Messages', ar: 'الرسائل' }, order: 2, icon: 'mail' };

const PAGE = 200; // the API maximum

export async function mount(root, ctx) {
  await ensureInsightsCss();
  const tx = createText(ctx);
  const { api, fmt } = ctx;
  const lang = ctx.lang === 'ar' ? 'ar' : 'en';
  const names = themeNameMap();
  const num = (n) => fmt.number(n);

  let alive = true;
  let seq = 0;
  let items = [];
  let total = 0;
  let unread = 0;
  let filter = 'all';
  let busy = false;

  // ---- toolbar
  const filterToggle = viewToggle({
    label: tx('m.filter'),
    options: [
      { id: 'all', label: tx('m.filter.all') },
      { id: 'unread', label: tx('m.filter.unread') },
    ],
    value: filter,
    onChange: (v) => {
      filter = v;
      renderList();
    },
  });
  const countBadge = h('span', { class: 'ins-chips', role: 'status' });
  const markAllBtn = button(tx('m.markAll'), { icon: 'check', onClick: () => markAll() });
  const refreshBtn = button(tx('c.refresh'), { icon: 'refresh', onClick: () => load() });
  const toolbar = h('div', { class: 'ins-toolbar' }, h('div', { class: 'ins-toolbar__group' }, filterToggle, countBadge), h('div', { class: 'ins-toolbar__group' }, markAllBtn, refreshBtn));
  const listBox = h('div', { class: 'ins-stack' });
  const moreBox = h('div', { class: 'ins-pager', hidden: true });

  root.append(
    pageHeader({ title: tx('m.title'), description: tx('m.desc'), actions: exportButtons(ctx, tx, 'messages') }),
    h('div', { class: 'ins-stack' }, toolbar, listBox, moreBox),
  );

  function renderCount() {
    countBadge.replaceChildren(unread > 0 ? badge(tx('m.unread', { n: num(unread) }), 'accent') : badge(tx('m.allRead'), 'neutral'), h('span', { class: 'ins-note' }, tx('m.total', { n: num(total) })));
    markAllBtn.disabled = busy || unread === 0;
  }

  // ---- one message
  function card(m) {
    const reply = [];
    if (m.waHref) {
      reply.push(h('a', { class: 'btn btn--secondary', href: m.waHref, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), h('span', { class: 'btn__text' }, tx('m.replyWa'))));
    }
    const mail = mailtoHref(m.contact, tx('m.replySubject'));
    if (mail) {
      reply.push(h('a', { class: 'btn btn--secondary', href: mail }, icon('mail'), h('span', { class: 'btn__text' }, tx('m.replyMail'))));
    }
    const chips = [];
    if (m.lang) chips.push(badge(`${tx('m.lang')}: ${labelFor('lang', m.lang, lang)}`));
    if (m.theme) chips.push(badge(`${tx('m.theme')}: ${labelFor('theme', m.theme, lang, names)}`));
    return h(
      'article',
      { class: ['msg', m.unread && 'is-unread'], dataset: { id: m.id } },
      h('header', { class: 'msg__head' }, h('h2', { class: 'msg__name', dir: 'auto' }, m.name || tx('m.anon')), m.unread ? badge(tx('m.new'), 'accent') : null, h('span', { class: 'msg__time' }, timeEl(ctx, m.ts))),
      chips.length ? h('div', { class: 'msg__meta' }, chips) : null,
      m.contact
        ? h(
            'div',
            { class: 'msg__contact' },
            h('span', { class: 'ins-note' }, `${tx('m.contact')}:`),
            h('span', { class: 'msg__contact-value', dir: 'auto' }, m.contact),
            button(tx('m.copyContact'), { kind: 'ghost', icon: 'copy', onClick: async () => ctx.toast((await copyText(m.contact)) ? tx('c.copied') : tx('c.copyFail'), 'info', { timeout: 1800 }) }),
          )
        : null,
      h('p', { class: 'msg__text', dir: 'auto' }, m.message),
      m.estimate ? h('div', null, h('p', { class: 'msg__estimate-title' }, tx('m.estimate')), h('pre', { class: 'msg__estimate', dir: 'auto' }, m.estimate)) : null,
      h(
        'div',
        { class: 'msg__actions' },
        reply,
        h('span', { class: 'msg__spacer' }),
        button(m.unread ? tx('m.markRead') : tx('m.markUnread'), { icon: m.unread ? 'check' : 'eye', className: 'msg__toggle', onClick: () => toggleRead(m) }),
        button(tx('m.delete'), { kind: 'danger', icon: 'trash', className: 'msg__delete', onClick: () => remove(m) }),
      ),
    );
  }

  /** Re-render the list; `focusId` names the message whose toggle button should keep the focus (or the next one). */
  function renderList(focusId = null, fallbackIndex = 0) {
    renderCount();
    const shown = sortMessages(items).filter((m) => filter === 'all' || m.unread);
    if (!shown.length) {
      listBox.replaceChildren(
        filter === 'unread' && items.length
          ? emptyState({ icon: 'check', title: tx('m.noUnread.title'), text: tx('m.noUnread.text') })
          : emptyState({ icon: 'mail', title: tx('m.empty.title'), text: tx('m.empty.text') }),
      );
    } else {
      listBox.replaceChildren(h('div', { class: 'msg-list', role: 'list', 'aria-label': tx('m.list') }, shown.map((m) => h('div', { role: 'listitem' }, card(m)))));
    }
    if (focusId !== null) {
      const cards = [...listBox.querySelectorAll('.msg')];
      const same = cards.find((c) => c.dataset.id === focusId) || cards[Math.min(fallbackIndex, cards.length - 1)];
      const target = same ? same.querySelector('.msg__toggle') : filterToggle.querySelector('button');
      if (target) target.focus({ preventScroll: true });
    }
    if (items.length < total) {
      moreBox.replaceChildren(h('span', { class: 'ins-pager__info' }, tx('m.showing', { n: num(items.length), total: num(total) })), button(tx('m.loadMore'), { onClick: () => load({ more: true }) }));
      moreBox.hidden = false;
    } else {
      moreBox.hidden = true;
    }
  }

  // ---- actions
  const fail = (err) => {
    if (err && err.status === 401) return;
    ctx.toast(tx('m.fail', { msg: err && err.message ? err.message : '' }), 'error');
  };
  const takeUnread = (res) => {
    if (res && Number.isFinite(res.unread)) unread = res.unread;
    else unread = items.filter((x) => x.unread).length;
  };

  async function toggleRead(m) {
    const wantRead = m.unread; // an unread message becomes read
    try {
      const res = await api.patch('/api/admin/messages', { id: m.id, read: wantRead });
      if (!alive) return;
      m.unread = !wantRead;
      takeUnread(res);
      renderList(m.id);
    } catch (err) {
      fail(err);
      if (err && err.status === 404 && alive) load();
    }
  }

  async function remove(m) {
    const ok = await ctx.confirm({ title: tx('m.delete.title'), message: tx('m.delete.text', { name: m.name || tx('m.anon') }), confirmLabel: tx('m.delete'), danger: true });
    if (!ok || !alive) return;
    try {
      const res = await api.del(`/api/admin/messages?id=${encodeURIComponent(m.id)}`);
      if (!alive) return;
      const shownBefore = sortMessages(items).filter((x) => filter === 'all' || x.unread);
      const at = Math.max(0, shownBefore.findIndex((x) => x.id === m.id));
      items = items.filter((x) => x.id !== m.id);
      total = Math.max(0, total - 1);
      takeUnread(res);
      renderList('', at);
      ctx.toast(tx('m.delete.done'), 'success', { timeout: 2500 });
    } catch (err) {
      fail(err);
      if (err && err.status === 404 && alive) load();
    }
  }

  async function markAll() {
    const todo = items.filter((m) => m.unread);
    if (!todo.length || busy) return;
    busy = true;
    markAllBtn.disabled = true;
    let done = 0;
    try {
      for (const m of todo) {
        if (!alive) return;
        const res = await api.patch('/api/admin/messages', { id: m.id, read: true });
        m.unread = false;
        done++;
        takeUnread(res);
      }
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
    if (!alive) return;
    renderList();
    filterToggle.querySelector('button').focus({ preventScroll: true }); // the button that had focus is now disabled
    ctx.toast(done === todo.length ? tx('m.markAll.done', { n: num(done) }) : tx('m.markAll.partial', { done: num(done), n: num(todo.length) }), done === todo.length ? 'success' : 'warn');
  }

  // ---- loading
  async function load({ more = false } = {}) {
    const token = ++seq;
    if (!more) {
      listBox.replaceChildren(skeleton({ lines: 5 }));
      moreBox.hidden = true;
    }
    try {
      const offset = more ? items.length : 0;
      const res = await api.get(`/api/admin/messages?limit=${PAGE}&offset=${offset}`);
      if (!alive || token !== seq) return;
      const got = (Array.isArray(res && res.items) ? res.items : []).map(messageModel);
      items = more ? [...items, ...got.filter((g) => !items.some((x) => x.id === g.id))] : got;
      total = Number.isFinite(res && res.total) ? res.total : items.length;
      unread = Number.isFinite(res && res.unread) ? res.unread : items.filter((m) => m.unread).length;
      renderList();
    } catch (err) {
      if (!alive || token !== seq) return;
      listBox.replaceChildren(
        err.status === 404 || err.status === 501
          ? emptyState({ icon: 'info', title: tx('c.unavailable') })
          : errorState({ title: tx('c.loadFail'), message: err.status === 401 ? '' : err.message, onRetry: () => load() }),
      );
    }
  }

  renderCount();
  load();

  return () => {
    alive = false;
  };
}
