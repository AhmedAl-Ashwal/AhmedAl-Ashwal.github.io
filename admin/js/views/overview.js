// Overview: where the site stands (published / draft / checks), key numbers, unread messages, availability and default theme.
import { diffPaths } from '../store.js';
import { diagnosticsCard } from '../lib/diagnostics-ui.js';
import { badge, bindContent, boundToggle, button, card, errorState, field, h, pageHeader, replaceChildren, select, skeleton, stat } from '../ui.js';

export const meta = { id: 'overview', group: 'start', title: { en: 'Overview', ar: 'نظرة عامة' }, order: 0, icon: 'home' };

const RANGES = ['today', '7d', '30d'];
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export function mount(root, ctx) {
  const { content, tr, t, fmt, api } = ctx;
  let alive = true;

  // ---- content state card
  const stateBadge = h('span', { class: 'overview__badge' });
  const stateText = h('p', { class: 'muted' });
  const metaLine = h('p', { class: 'muted small' });
  const checks = h('div', { class: 'overview__checks' });
  const publishBtn = button(tr('app.publish'), { kind: 'primary', icon: 'upload', onClick: () => ctx.publish() });
  const reviewBtn = button(tr('publish.title'), { kind: 'secondary', onClick: () => ctx.publish() });
  const stateCard = card({ title: tr('overview.state') }, h('div', { class: 'overview__state' }, stateBadge, stateText), metaLine, checks, h('div', { class: 'btn-row' }, publishBtn));

  function renderState() {
    const pub = ctx.published;
    const res = content.validate();
    const changes = content.dirty ? diffPaths(content.baseline(), content.get()).length : 0;
    const errs = res.errors.length;
    let kind = 'ok';
    let label = tr('overview.published');
    let text = tr('overview.cleanText');
    if (!pub.published) {
      kind = 'accent';
      label = tr('overview.neverPublished');
      text = tr('overview.neverText');
    }
    if (content.dirty) {
      kind = 'warn';
      label = tr('overview.draft');
      text = tr('overview.draftText', { n: fmt.number(changes) });
    }
    stateBadge.replaceChildren(badge(label, kind));
    stateText.textContent = text;
    metaLine.replaceChildren();
    if (pub.updatedAt) {
      const when = new Date(pub.updatedAt).getTime();
      metaLine.append(tr('overview.lastPublished', { when: fmt.relative(when) }), ' ', h('time', { class: 'muted', datetime: pub.updatedAt, title: fmt.date(when) }, `(${fmt.date(when)})`));
      if (pub.etag) metaLine.append(' ', h('code', { class: 'mono' }, String(pub.etag).slice(0, 8)));
    }
    replaceChildren(
      checks,
      errs ? badge(tr('overview.invalid', { n: fmt.number(errs) }), 'danger') : badge(tr('overview.valid'), 'ok'),
      res.warnings && res.warnings.length ? badge(tr('overview.warn', { n: fmt.number(res.warnings.length) }), 'warn') : null,
    );
    publishBtn.hidden = !(!errs && (content.dirty || !pub.published));
    reviewBtn.hidden = !errs;
    if (errs && !reviewBtn.isConnected) publishBtn.parentElement.append(reviewBtn);
  }
  // ---- availability
  const availCard = card({ title: tr('overview.availability') }, boundToggle(content, 'status.on', { label: tr('overview.availSwitch'), hint: tr('overview.availHint') }));

  // ---- default theme
  const themeNames = new Map((Array.isArray(window.THEMES) ? window.THEMES : []).map((x) => [x.id, t({ en: x.en, ar: x.ar })]));
  const nameOf = (id) => themeNames.get(id) || id;
  const themeSelect = select({ options: [], value: content.get('themes.default') || '', onChange: (v) => content.set('themes.default', v), ariaLabel: tr('overview.theme') });
  const themeWarn = h('p', { class: 'field__error', hidden: true });
  function renderThemes() {
    const enabled = content.get('themes.enabled') || [];
    const current = content.get('themes.default');
    const ids = [...new Set([...enabled, ...(current && current !== 'random' ? [current] : [])])];
    const sel = themeSelect.select;
    sel.replaceChildren(h('option', { value: 'random' }, tr('overview.themeRandom')), ...ids.map((id) => h('option', { value: id }, nameOf(id))));
    themeSelect.setValue(current || '');
    const bad = current && current !== 'random' && !enabled.includes(current);
    themeWarn.hidden = !bad;
    themeWarn.textContent = bad ? tr('overview.themeDisabled') : '';
  }
  const themeField = field(tr('overview.theme'), themeSelect, { hint: tr('overview.themeHint') });
  const themeCard = card({ title: tr('overview.theme') }, themeField, themeWarn);

  // ---- messages
  const msgBody = h('div', { class: 'overview__messages' }, skeleton({ lines: 2 }));
  const msgCard = card({ title: tr('overview.messages') }, msgBody);
  async function loadMessages() {
    try {
      const res = await api.get('/api/admin/messages?limit=1');
      if (!alive) return;
      const unread = isNum(res && res.unread) ? res.unread : 0;
      const total = isNum(res && res.total) ? res.total : 0;
      replaceChildren(
        msgBody,
        h('p', { class: 'overview__big' }, unread ? tr('overview.unread', { n: fmt.number(unread) }) : tr('overview.noUnread')),
        h('p', { class: 'muted small' }, tr('overview.total', { n: fmt.number(total) })),
        ctx.hasView('messages') ? button(tr('overview.openInbox'), { kind: unread ? 'primary' : 'secondary', onClick: () => ctx.navigate('messages') }) : null,
      );
    } catch (err) {
      if (!alive) return;
      msgBody.replaceChildren(err.status === 404 || err.status === 501 ? h('p', { class: 'muted' }, tr('overview.messagesOff')) : errorState({ title: tr('ui.error'), message: err.message, onRetry: () => {
        msgBody.replaceChildren(skeleton({ lines: 2 }));
        loadMessages();
      } }));
    }
  }

  // ---- visitor numbers
  let range = '7d';
  let statsSeq = 0;
  const statsBody = h('div', { class: 'overview__stats' });
  const rangeBox = h('div', { class: 'seg', role: 'group', 'aria-label': tr('overview.visitors') });
  const rangeBtns = RANGES.map((r) => {
    const b = h('button', { type: 'button', class: 'seg__btn', 'aria-pressed': String(r === range), onclick: () => {
      range = r;
      rangeBtns.forEach((x, i) => x.setAttribute('aria-pressed', String(RANGES[i] === range)));
      loadStats();
    } }, tr(`overview.range.${r}`));
    return b;
  });
  rangeBox.append(...rangeBtns);
  const statsCard = card({ title: tr('overview.visitors'), actions: rangeBox }, statsBody);
  async function loadStats() {
    const token = ++statsSeq;
    statsBody.replaceChildren(skeleton({ lines: 2 }));
    try {
      const res = await api.get(`/api/admin/stats?range=${range}`);
      if (!alive || token !== statsSeq) return;
      const totals = (res && res.totals) || {};
      const live = res && res.live && isNum(res.live.now) ? res.live.now : null;
      statsBody.replaceChildren(
        h(
          'div',
          { class: 'stats' },
          stat({ label: tr('overview.visits'), value: fmt.number(isNum(totals.visits) ? totals.visits : 0) }),
          stat({ label: tr('overview.uniques'), value: fmt.number(isNum(totals.uniques) ? totals.uniques : 0) }),
          stat({ label: tr('overview.avgDur'), value: fmt.duration(totals.avgDur) }),
          live === null ? null : stat({ label: tr('overview.live'), value: fmt.number(live), kind: live > 0 ? 'ok' : 'neutral' }),
        ),
      );
    } catch (err) {
      if (!alive || token !== statsSeq) return;
      statsBody.replaceChildren(err.status === 404 || err.status === 501 ? h('p', { class: 'muted' }, tr('overview.statsOff')) : errorState({ title: tr('overview.statsFail'), message: err.status === 401 ? '' : err.message, onRetry: loadStats }));
    }
  }

  // ---- system check (runs only when the owner presses the button)
  const systemCard = diagnosticsCard(ctx, () => alive);

  root.append(pageHeader({ title: tr('overview.title'), description: tr('overview.desc') }), h('div', { class: 'grid grid--overview' }, stateCard, statsCard, availCard, themeCard, msgCard, systemCard));

  bindContent(content, root, () => {
    renderState();
    renderThemes();
  });
  loadStats();
  loadMessages();

  return () => {
    alive = false;
  };
}
