// Privacy: how visits are counted (privacy.mode), how long records are kept (privacy.retentionDays), the notice
// text (ui['privacy.notice']), what is collected, and a purge button. The settings go through the working copy,
// so Publish applies them; the purge talks to POST /api/admin/purge and takes effect at once.
import { badge, bindContent, button, card, field, h, numberInput, pageHeader, table, textInput, uid } from '../ui.js';
import { ensureInsightsCss } from '../lib/insights-dom.js';
import { createText } from '../lib/insights-strings.js';

export const meta = { id: 'privacy', group: 'system', title: { en: 'Privacy', ar: 'الخصوصية' }, order: 20, icon: 'shield' };

const MODES = ['notice', 'optin', 'off'];
const NOTICE_PATH = ['ui', 'privacy.notice']; // the key contains a dot, so the path is given as segments
const RETENTION_MIN = 30;
const RETENTION_MAX = 730;
const PURGE_MIN = 1;
const PURGE_MAX = 3650;
// What the shell shows when the owner has not written a notice (shared/shell.js).
const BUILTIN = {
  en: 'This site remembers your theme and counts visits with a first-party cookie. No ads, no third parties.',
  ar: 'يتذكر هذا الموقع تصميمك المفضل ويحصي الزيارات بملف تعريف ارتباط خاص به. بلا إعلانات وبلا أطراف ثالثة.',
};
const COOKIES = [
  { name: 'aa_theme', purpose: 'p.cookie.aa_theme', type: 'p.type.functional' },
  { name: 'aa_lang', purpose: 'p.cookie.aa_lang', type: 'p.type.functional' },
  { name: 'aa_vid', purpose: 'p.cookie.aa_vid', type: 'p.type.analytics' },
  { name: 'aa_consent', purpose: 'p.cookie.aa_consent', type: 'p.type.consent' },
];

const isWhole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export async function mount(root, ctx) {
  await ensureInsightsCss();
  const tx = createText(ctx);
  const { content, api, fmt } = ctx;
  const num = (n) => fmt.number(n);

  root.append(pageHeader({ title: tx('p.title'), description: tx('p.desc') }));
  const stack = h('div', { class: 'ins-stack' }, h('p', { class: 'ins-note' }, tx('p.applies')));
  root.append(stack);

  // ---- mode
  const modeName = uid('pmode');
  const publishedNote = h('p', { class: 'ins-note' });
  const radios = MODES.map((mode) => {
    const input = h('input', { type: 'radio', name: modeName, value: mode, onchange: () => content.set('privacy.mode', mode) });
    const label = h('label', { class: 'choice' }, input, h('span', null, h('span', { class: 'choice__title' }, tx(`p.mode.${mode}`)), h('br'), h('span', { class: 'choice__text' }, tx(`p.mode.${mode}Text`))));
    return { mode, input, label };
  });
  const modeCard = card(
    { title: tx('p.mode.title'), description: tx('p.mode.desc') },
    h('fieldset', { class: 'choices' }, h('legend', { class: 'sr-only' }, tx('p.mode.title')), radios.map((r) => r.label)),
    publishedNote,
  );

  // ---- retention
  const retention = numberInput({
    value: content.get('privacy.retentionDays') ?? 180,
    min: RETENTION_MIN,
    max: RETENTION_MAX,
    step: 30,
    integer: true,
    unit: tx('p.retention.unit'),
    onChange: (n) => {
      if (isWhole(n, RETENTION_MIN, RETENTION_MAX)) {
        content.set('privacy.retentionDays', n);
        retentionField.setError('');
      } else {
        retentionField.setError(tx('p.retention.error'));
      }
    },
  });
  const retentionField = field(tx('p.retention.label'), retention, { hint: tx('p.retention.hint') });
  const retentionCard = card({ title: tx('p.retention.title') }, retentionField);

  // ---- notice text
  const enInput = textInput({ value: '', lang: 'en', multiline: true, rows: 3, placeholder: BUILTIN.en, onInput: () => applyNotice() });
  const arInput = textInput({ value: '', lang: 'ar', multiline: true, rows: 3, placeholder: BUILTIN.ar, onInput: () => applyNotice() });
  const enField = field(tx('p.notice.en'), enInput);
  const arField = field(tx('p.notice.ar'), arInput);
  const resetBtn = button(tx('p.notice.builtin'), { kind: 'ghost', icon: 'undo', onClick: () => content.set(NOTICE_PATH, undefined) });
  const noticeCard = card(
    { title: tx('p.notice.title'), description: tx('p.notice.desc') },
    h('div', { class: 'bi__cols' }, enField, arField),
    h('div', { class: 'btn-row' }, resetBtn),
  );
  function applyNotice() {
    const en = enInput.value;
    const ar = arInput.value;
    if (!en.trim() && !ar.trim()) content.set(NOTICE_PATH, undefined);
    else content.set(NOTICE_PATH, { en, ar });
  }

  // ---- what is collected
  const collected = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => h('li', null, tx(`p.collected.${n}`)));
  const never = [1, 2, 3].map((n) => h('li', null, tx(`p.never.${n}`)));
  const collectedCard = card({ title: tx('p.collected.title'), description: tx('p.collected.desc') }, h('ul', { class: 'plain-list' }, collected));
  const neverCard = card({ title: tx('p.never.title') }, h('ul', { class: 'plain-list' }, never));

  // ---- cookies
  const cookieTable = table({
    caption: tx('p.cookies.caption'),
    columns: [
      { key: 'name', label: tx('p.cookies.name'), render: (r) => h('code', null, r.name) },
      { key: 'purpose', label: tx('p.cookies.purpose'), render: (r) => tx(r.purpose) },
      { key: 'life', label: tx('p.cookies.life'), render: () => tx('p.life.year') },
      { key: 'type', label: tx('p.cookies.type'), render: (r) => badge(tx(r.type), r.type === 'p.type.analytics' ? 'accent' : 'neutral') },
    ],
    rows: COOKIES,
    rowKey: (r) => r.name,
  });
  const cookieCard = card({ title: tx('p.cookies.title'), description: tx('p.cookies.desc') }, cookieTable);

  // ---- purge now
  let purgeDays = Math.min(RETENTION_MAX, Math.max(RETENTION_MIN, Number(content.get('privacy.retentionDays')) || 180));
  const purgeResult = h('p', { class: 'ins-result', role: 'status', hidden: true });
  const purgeBtn = button(tx(purgeDays === 1 ? 'p.purge.btn1' : 'p.purge.btn', { n: num(purgeDays) }), { kind: 'danger', icon: 'trash', onClick: () => purge() });
  const purgeInput = numberInput({
    value: purgeDays,
    min: PURGE_MIN,
    max: PURGE_MAX,
    integer: true,
    unit: tx('p.retention.unit'),
    ariaLabel: tx('p.purge.label'),
    onChange: (n) => {
      const ok = isWhole(n, PURGE_MIN, PURGE_MAX);
      purgeField.setError(ok ? '' : tx('p.purge.error'));
      purgeBtn.disabled = !ok;
      if (ok) {
        purgeDays = n;
        purgeBtn.querySelector('.btn__text').textContent = tx(n === 1 ? 'p.purge.btn1' : 'p.purge.btn', { n: num(n) });
      }
    },
  });
  const purgeField = field(tx('p.purge.label'), purgeInput);
  const purgeCard = card({ title: tx('p.purge.title'), description: tx('p.purge.desc') }, h('div', { class: 'ins-inline' }, purgeField, purgeBtn), purgeResult);

  async function purge() {
    if (!isWhole(purgeDays, PURGE_MIN, PURGE_MAX)) return;
    const days = purgeDays;
    const ok = await ctx.confirm({ title: tx('p.purge.title'), message: tx(days === 1 ? 'p.purge.confirm1' : 'p.purge.confirm', { n: num(days) }), confirmLabel: tx('p.purge.ok'), danger: true });
    if (!ok) return;
    purgeBtn.disabled = true;
    try {
      const res = await api.post('/api/admin/purge', { days });
      const text = tx('p.purge.done', { v: num((res && res.visitors) || 0), e: num((res && res.visits) || 0), d: num((res && res.days) || days) });
      purgeResult.textContent = text;
      purgeResult.hidden = false;
      ctx.toast(text, 'success');
    } catch (err) {
      if (err.status !== 401) ctx.toast(tx('p.purge.fail', { msg: err.message }), 'error');
    } finally {
      purgeBtn.disabled = !isWhole(purgeDays, PURGE_MIN, PURGE_MAX);
    }
  }

  // ---- public page
  const publicCard = card(
    { title: tx('p.public.title') },
    h('p', null, tx('p.public.text')),
    h('div', { class: 'btn-row' }, h('a', { class: 'btn btn--secondary', href: '/privacy.html', target: '_blank', rel: 'noopener' }, h('span', { class: 'btn__text' }, tx('p.public.link')))),
  );

  stack.append(modeCard, retentionCard, noticeCard, h('div', { class: 'ins-grid' }, collectedCard, neverCard), cookieCard, purgeCard, publicCard);

  // ---- keep the controls in step with the working copy (undo, redo, publish, reload)
  const publishedMode = () => {
    const pub = ctx.published && ctx.published.content && ctx.published.content.privacy;
    return pub && MODES.includes(pub.mode) ? pub.mode : 'notice';
  };
  bindContent(content, stack, () => {
    const mode = content.get('privacy.mode');
    radios.forEach((r) => (r.input.checked = r.mode === mode));
    publishedNote.textContent = tx('p.mode.published', { mode: tx(`p.mode.name.${publishedMode()}`) });
    const days = content.get('privacy.retentionDays');
    retention.setValue(days ?? null);
    const outside = Number.isFinite(days) && !isWhole(days, RETENTION_MIN, RETENTION_MAX);
    retentionField.setHint(outside ? tx('p.retention.outside', { n: num(days) }) : tx('p.retention.hint'));
    const pair = content.get(NOTICE_PATH);
    const en = pair && typeof pair.en === 'string' ? pair.en : '';
    const ar = pair && typeof pair.ar === 'string' ? pair.ar : '';
    if (document.activeElement !== enInput) enInput.setValue(en);
    if (document.activeElement !== arInput) arInput.setValue(ar);
    resetBtn.disabled = !pair;
    const half = pair && Boolean(en.trim()) !== Boolean(ar.trim());
    const err = content.issues('ui.privacy.notice').errors[0];
    const message = half ? tx('p.notice.missing') : err ? err.message : '';
    enField.setError(half && !en.trim() ? message : '');
    arField.setError(half && !ar.trim() ? message : !half ? message : '');
    const modeErr = content.issues('privacy.mode').errors[0];
    publishedNote.classList.toggle('field__error', Boolean(modeErr));
    if (modeErr) publishedNote.textContent = modeErr.message;
  });

  return undefined;
}
