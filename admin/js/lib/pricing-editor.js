// The editor for one service (every field of the content model). Built for a fixed list position: the view builds a
// new editor when the selected service moves or changes. All edits go through the working copy; problems are shown
// next to the field in plain language (own checks first, the schema's message as a fallback).
import { arrayMove, badge, bilingual, bindContent, boundText, boundToggle, button, field, h, listEditor, numberInput, select, textInput, toggle } from '../ui.js';
import { MAX_INCLUDES, MAX_QTY_LIMIT, MODES, changePriceMode, defaultQty, groupSuggestions, isSlug, priceProblems, pricingWarnings, qtyProblems, repairGroups, requiredBy, requiresChoices, setPriceField, slugify, uniqueId } from './pricing-model.js';
import { P, fill } from './pricing-text.js';

const NEW_GROUP = '__new__';
const ROOTS = ['id', 'code', 'title', 'text', 'includes', 'badge', 'price', 'unit', 'qty', 'group', 'requires', 'inPriceList', 'inEstimator', 'visible'];
const MODE_KEYS = { range: ['modeRange', 'modeRangeHint'], fixed: ['modeFixed', 'modeFixedHint'], from: ['modeFrom', 'modeFromHint'], ask: ['modeAsk', 'modeAskHint'] };

/**
 * @param {object} ctx view context
 * @param {number} index position of the service in services[]
 * @param {{isAuto: (id: string) => boolean, setAuto: (id: string, on: boolean) => void, willRename: (id: string) => void, duplicate: () => void, remove: () => void, fmt: (n: number) => string}} hooks
 * @returns {HTMLElement}
 */
export function buildItemEditor(ctx, index, hooks) {
  const { content } = ctx;
  const T = (key, vars) => fill(ctx.t(P[key]), vars);
  const base = `services.${index}`;
  const get = (sub) => content.get(sub ? `${base}.${sub}` : base);
  const set = (sub, value) => content.set(`${base}.${sub}`, value);
  const all = () => content.get('services') || [];
  const myId = () => (get('id') || '');
  const schemaError = (sub) => (content.issues(`${base}.${sub}`).errors[0] || {}).message || '';
  const maxQty = () => (typeof content.get('pricing.maxQty') === 'number' ? content.get('pricing.maxQty') : 20);
  const currency = content.get('pricing.currency.code') || '';
  const syncs = [];

  // One undo step for a change that touches several services (group repair after a group or estimator change).
  function commit(mapOne) {
    const next = all().map((s, i) => (i === index ? mapOne(s) : s));
    const fixed = repairGroups(next);
    content.set('services', fixed.services);
    if (fixed.dissolved.length) ctx.toast(fixed.dissolved.map((name) => T('tDissolved', { name })).join(' '), 'info');
  }

  const section = (title, ...kids) => h('section', { class: 'pr-sec' }, h('h3', { class: 'pr-sec__title' }, title), h('div', { class: 'pr-sec__body' }, kids));

  // ---------------------------------------------------------------- header and notices
  const titleEl = h('h2', { class: 'pr-editor__title' });
  const badges = h('div', { class: 'pr-editor__badges' });
  const notices = h('div', { class: 'pr-notices' });
  const head = h(
    'header',
    { class: 'pr-editor__head' },
    h('div', { class: 'pr-editor__heading' }, h('p', { class: 'pr-editor__kicker' }, T('editing')), titleEl, badges),
    h('div', { class: 'btn-row' }, button(T('duplicate'), { icon: 'copy', onClick: hooks.duplicate }), button(T('remove'), { kind: 'danger', icon: 'trash', onClick: hooks.remove })),
  );
  syncs.push(() => {
    const s = get();
    if (!s) return;
    titleEl.textContent = (s.title && (s.title[ctx.lang] || s.title.en)) || T('noTitle');
    badges.replaceChildren(...[s.inPriceList && badge(T('badgeList'), 'accent'), s.inEstimator && badge(T('badgeEstimator'), 'accent'), !s.visible && badge(T('badgeHidden'), 'warn')].filter(Boolean));
    const items = [];
    if (!s.visible) {
      items.push(h('div', { class: 'pr-notice pr-notice--warn' }, h('span', null, T('hiddenNote')), button(T('showNow'), { kind: 'secondary', onClick: () => set('visible', true) })));
    }
    for (const w of pricingWarnings(all()).filter((x) => x.id === s.id)) {
      const key = w.code === 'neverAvailable' ? 'warnNever' : w.code === 'zeroPrice' ? 'warnZero' : 'warnQtyGroup';
      const other = all().find((x) => x.id === w.other);
      items.push(h('p', { class: 'pr-notice pr-notice--warn', role: 'status' }, T(key, { other: other ? other.title[ctx.lang] || other.title.en : w.other })));
    }
    const { errors } = content.issues(base);
    for (const e of errors.filter((x) => !ROOTS.some((r) => x.path === `${base}.${r}` || x.path.startsWith(`${base}.${r}.`)))) {
      items.push(h('p', { class: 'pr-notice pr-notice--error', role: 'alert' }, e.message));
    }
    notices.replaceChildren(...items);
  });

  // ---------------------------------------------------------------- basics
  const idInput = textInput({ value: myId(), maxLength: 40, autocomplete: 'off', onInput: (raw) => commitId(raw) });
  idInput.classList.add('input--mono');
  idInput.setAttribute('dir', 'ltr');
  const idFromTitle = button(T('fIdFromTitle'), { kind: 'ghost', onClick: () => {
    hooks.setAuto(myId(), false);
    renameTo(uniqueId(slugify(get('title.en'), 'item'), all().filter((_, i) => i !== index).map((s) => s.id)));
  } });
  const idField = field(T('fId'), h('div', { class: 'pr-id' }, idInput, idFromTitle), { hint: T('fIdHint') });
  const cleanId = (raw) => String(raw).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/^-+/, '').slice(0, 40);
  function renameTo(next) {
    const cur = myId();
    if (next === cur || !isSlug(next)) return;
    hooks.willRename(next);
    set('id', next);
  }
  function commitId(raw) {
    const next = cleanId(raw);
    if (next !== raw) idInput.value = next;
    if (next === '') return idField.setError('');
    if (all().some((s, i) => i !== index && s.id === next)) return idField.setError(T('fIdTaken'));
    idField.setError('');
    hooks.setAuto(myId(), false);
    renameTo(next);
  }
  idInput.addEventListener('blur', () => {
    idInput.setValue(myId());
    idField.setError(schemaError('id'));
  });
  syncs.push(() => {
    const locked = requiredBy(all(), myId()).length > 0;
    idInput.disabled = locked;
    idFromTitle.hidden = locked;
    idField.setHint(locked ? T('fIdLocked') : T('fIdHint'));
    if (document.activeElement !== idInput) {
      idInput.setValue(myId());
      idField.setError(schemaError('id'));
    }
  });
  const code = boundText(content, `${base}.code`, { label: T('fCode'), hint: T('fCodeHint'), maxLength: 24 });
  const titleBi = bilingual(content, `${base}.title`, { label: T('fTitle'), maxLength: 160 });
  // while a new service still has its automatic id, the id follows the English name
  titleBi.addEventListener('input', (ev) => {
    if (!ev.target || ev.target.lang !== 'en' || !hooks.isAuto(myId())) return;
    renameTo(uniqueId(slugify(get('title.en'), 'new-service'), all().filter((_, i) => i !== index).map((s) => s.id)));
  });
  const textBi = bilingual(content, `${base}.text`, { label: T('fText'), multiline: true, rows: 3, maxLength: 2000 });

  // ---------------------------------------------------------------- price
  const modeSelect = select({
    options: MODES.map((m) => ({ value: m, label: T(MODE_KEYS[m][0]) })),
    value: (get('price') || {}).mode || 'ask',
    onChange: (mode) => {
      const cur = get('price');
      if (mode === 'ask' && cur.mode !== 'ask') memory = { min: cur.min, max: cur.max };
      set('price', changePriceMode(cur, mode, memory));
    },
  });
  let memory = null;
  const modeField = field(T('fMode'), modeSelect);
  const priceMsg = (p, price) => {
    const msg = { negative: 'pNegative', fraction: 'pFraction', tooLarge: 'pTooLarge', maxMissing: 'pMaxMissing', order: 'pOrder' }[p.code];
    return msg ? T(msg, { limit: hooks.fmt(p.limit || 0), min: hooks.fmt(price.min) }) : '';
  };
  const minInput = numberInput({ value: null, min: 0, max: 10_000_000, integer: true, unit: currency, onChange: (n) => set('price', setPriceField(get('price'), 'min', n)) });
  const minField = field(T('fMin'), minInput);
  const maxInput = numberInput({ value: null, min: 0, max: 10_000_000, integer: true, allowEmpty: true, unit: currency, onChange: (n) => set('price', setPriceField(get('price'), 'max', n)) });
  const maxField = field(T('fMax'), maxInput);
  const priceRow = h('div', { class: 'pr-grid' }, minField, maxField);
  syncs.push(() => {
    const price = get('price') || { mode: 'ask', min: 0, max: null };
    modeSelect.setValue(price.mode);
    modeField.setHint(T(MODE_KEYS[price.mode][1]));
    priceRow.hidden = price.mode === 'ask';
    maxField.hidden = price.mode !== 'range';
    minField.querySelector('label').textContent = T(price.mode === 'range' ? 'fMin' : price.mode === 'from' ? 'fFrom' : 'fPrice');
    minInput.setValue(price.min);
    maxInput.setValue(price.max);
    const probs = priceProblems(price);
    const forField = (name, sub) => {
      const p = probs.find((x) => x.field === name);
      return p ? priceMsg(p, price) : schemaError(`price.${sub}`);
    };
    minField.setError(forField('min', 'min'));
    maxField.setError(price.mode === 'range' ? forField('max', 'max') : '');
  });

  function optionalPair(key, toggleLabel, hint, label, seed) {
    const sw = toggle({ checked: get(key) !== null && get(key) !== undefined, label: toggleLabel, onChange: (on) => set(key, on ? { ...seed } : null) });
    const bi = bilingual(content, `${base}.${key}`, { label, maxLength: 160 });
    const root = h('div', { class: 'pr-optional' }, sw, hint ? h('p', { class: 'field__hint' }, hint) : null, bi);
    syncs.push(() => {
      const on = get(key) !== null && get(key) !== undefined;
      sw.setValue(on);
      bi.hidden = !on;
    });
    return root;
  }
  const unitBox = optionalPair('unit', T('fUnitOn'), T('fUnitHint'), T('fUnit'), { en: 'per unit', ar: 'للوحدة' });

  // ---------------------------------------------------------------- quantity
  const qtyField = (name, label, extra = {}) => {
    const input = numberInput({ value: null, min: 0, max: MAX_QTY_LIMIT, integer: true, onChange: (n) => set('qty', { ...get('qty'), [name]: n }) });
    const f = field(label, input, { hint: extra.hint });
    return { f, input, name };
  };
  const qMin = qtyField('min', T('qMin'), { hint: T('qMinHint') });
  const qMax = qtyField('max', T('qMax'));
  const qStep = qtyField('step', T('qStep'));
  const qDef = qtyField('default', T('qDefault'));
  const raiseBtn = button('', { kind: 'secondary', onClick: () => {
    const q = get('qty');
    if (!q) return;
    content.set('pricing.maxQty', Math.min(MAX_QTY_LIMIT, q.max));
    ctx.toast(T('tLimit', { n: hooks.fmt(Math.min(MAX_QTY_LIMIT, q.max)) }), 'success');
  } });
  const qtySwitch = toggle({ checked: Boolean(get('qty')), label: T('qtyOn'), onChange: (on) => set('qty', on ? defaultQty(maxQty()) : null) });
  const qtyGrouped = h('p', { class: 'field__hint', hidden: true }, T('qtyGrouped'));
  const qtyGrid = h('div', { class: 'pr-grid pr-grid--4' }, qMin.f, qMax.f, qStep.f, qDef.f);
  const qtyBox = h('div', { class: 'pr-optional' }, qtySwitch, h('p', { class: 'field__hint' }, T('qtyHint')), qtyGrouped, qtyGrid, h('div', { class: 'btn-row' }, raiseBtn));
  const qtyMsgKeys = { negative: 'qNegative', fraction: 'qFraction', order: 'qOrder', step: 'qStepBad', defaultRange: 'qDefaultRange', overLimit: 'qOverLimit' };
  syncs.push(() => {
    const q = get('qty');
    const grouped = Boolean(get('group'));
    qtySwitch.setValue(Boolean(q));
    qtySwitch.querySelector('input').disabled = grouped && !q;
    qtyGrouped.hidden = !(grouped && !q);
    qtyGrid.hidden = !q;
    raiseBtn.hidden = true;
    if (!q) return;
    const probs = qtyProblems(q, maxQty());
    for (const part of [qMin, qMax, qStep, qDef]) {
      part.input.setValue(q[part.name]);
      const p = probs.find((x) => x.field === part.name);
      part.f.setError(p ? T(qtyMsgKeys[p.code], { min: hooks.fmt(q.min), limit: hooks.fmt(maxQty()) }) : schemaError(`qty.${part.name}`));
    }
    if (probs.some((p) => p.code === 'overLimit') && q.max <= MAX_QTY_LIMIT) {
      raiseBtn.hidden = false;
      raiseBtn.querySelector('.btn__text').textContent = T('qRaise', { n: hooks.fmt(q.max) });
    }
  });

  // ---------------------------------------------------------------- group and requirements
  const groupSelect = select({ options: [], value: '', onChange: (v) => {
    if (v === NEW_GROUP) {
      newGroupBox.hidden = false;
      newGroupInput.focus();
      return;
    }
    newGroupBox.hidden = true;
    commit((s) => ({ ...s, group: v === '' ? null : v }));
  } });
  const newGroupInput = textInput({ value: '', maxLength: 40, autocomplete: 'off', onInput: () => preview() });
  newGroupInput.setAttribute('dir', 'ltr');
  const newGroupHint = h('p', { class: 'field__hint' });
  const useNew = button(T('groupNewOk'), { kind: 'secondary', onClick: () => useGroup() });
  newGroupInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      useGroup();
    }
  });
  const newGroupBox = h('div', { class: 'pr-newgroup', hidden: true }, field(T('groupNewName'), newGroupInput), newGroupHint, useNew);
  const slugOfNew = () => slugify(newGroupInput.value, '');
  function preview() {
    const slug = slugOfNew();
    newGroupHint.textContent = slug ? T('groupNewHint', { slug }) : '';
    useNew.disabled = !slug;
  }
  function useGroup() {
    const slug = slugOfNew();
    if (!slug) return;
    newGroupBox.hidden = true;
    newGroupInput.value = '';
    commit((s) => ({ ...s, group: slug }));
  }
  const groupField = field(T('fGroup'), groupSelect, { hint: T('fGroupHint') });
  syncs.push(() => {
    const current = get('group') || '';
    const names = groupSuggestions(all());
    const opts = [{ value: '', label: T('groupNone') }, ...names.map((g) => ({ value: g.name, label: g.count === 1 ? T('groupOne', { name: g.name }) : T('groupItem', { name: g.name, n: hooks.fmt(g.count) }) })), { value: NEW_GROUP, label: T('groupNew') }];
    const sig = opts.map((o) => `${o.value}|${o.label}`).join('\n');
    if (groupSelect.dataset.sig !== sig) {
      groupSelect.dataset.sig = sig;
      groupSelect.select.replaceChildren(...opts.map((o) => h('option', { value: o.value }, o.label)));
    }
    if (newGroupBox.hidden) groupSelect.setValue(current);
    groupSelect.select.disabled = Boolean(get('qty'));
    groupField.setError(schemaError('group'));
    if (get('qty')) groupField.setHint(T('groupLockedQty'));
    else groupField.setHint(T('fGroupHint'));
  });
  preview();

  const reqList = h('div', { class: 'pr-reqs' });
  const reqField = h('fieldset', { class: 'pr-reqfield' }, h('legend', { class: 'field__label' }, T('fRequires')), h('p', { class: 'field__hint' }, T('fRequiresHint')), reqList, h('p', { class: 'field__error', hidden: true, role: 'alert' }));
  let reqSig = '';
  syncs.push(() => {
    const services = all();
    const choices = requiresChoices(services, myId());
    const titleOf = (id) => {
      const s = services.find((x) => x.id === id);
      return s ? s.title[ctx.lang] || s.title.en || id : id;
    };
    const rows = choices.map((c) => {
      const s = services.find((x) => x.id === c.id);
      return { ...c, title: titleOf(c.id), live: Boolean(s.inEstimator && s.visible) };
    });
    const sig = JSON.stringify(rows);
    if (sig !== reqSig) {
      reqSig = sig;
      const focusId = document.activeElement && reqList.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      reqList.replaceChildren(
        ...(rows.length === 0
          ? [h('p', { class: 'muted' }, T('reqNone'))]
          : rows.map((r) => {
              const input = h('input', { type: 'checkbox', checked: r.selected, disabled: r.blocked, dataset: { id: r.id }, onchange: () => {
                const chosen = new Set(get('requires') || []);
                if (input.checked) chosen.add(r.id);
                else chosen.delete(r.id);
                set('requires', all().map((s) => s.id).filter((id) => chosen.has(id)));
              } });
              return h('label', { class: ['pr-req', r.blocked && 'is-blocked'] }, input, h('span', { class: 'pr-req__text' }, h('span', { class: 'pr-req__title' }, r.title), ' ', h('code', null, r.id), r.live ? null : h('span', { class: 'pr-req__tag' }, T('reqNotEst')), r.blocked ? h('span', { class: 'pr-req__why' }, T('reqCycle')) : null));
            })),
      );
      if (focusId) reqList.querySelector(`[data-id="${CSS.escape(focusId)}"]`)?.focus();
    }
    const err = reqField.querySelector('.field__error');
    const msg = schemaError('requires');
    err.textContent = msg;
    err.hidden = !msg;
  });

  // ---------------------------------------------------------------- includes and badge
  const includesList = listEditor({
    items: get('includes') || [],
    label: T('fIncludes'),
    addLabel: T('includesAdd'),
    emptyText: T('includesEmpty'),
    max: MAX_INCLUDES,
    collapsible: false,
    renderItem: (_item, j) => bilingual(content, `${base}.includes.${j}`, { label: T('bullet', { n: j + 1 }), maxLength: 2000 }),
    onAdd: () => set('includes', [...(get('includes') || []), { en: '', ar: '' }]),
    onRemove: (j) => set('includes', (get('includes') || []).filter((_, k) => k !== j)),
    onMove: (from, to) => set('includes', arrayMove(get('includes') || [], from, to)),
  });
  syncs.push(() => includesList.update(get('includes') || []));
  const badgeBox = optionalPair('badge', T('fBadgeOn'), T('fBadgeHint'), T('fBadge'), { en: 'Popular', ar: 'الأكثر طلبًا' });

  // ---------------------------------------------------------------- where it appears
  const visible = boundToggle(content, `${base}.visible`, { label: T('fVisible'), hint: T('fVisibleHint') });
  const inList = boundToggle(content, `${base}.inPriceList`, { label: T('fInList') });
  const inEst = toggle({ checked: Boolean(get('inEstimator')), label: T('fInEst'), onChange: (on) => commit((s) => ({ ...s, inEstimator: on })) });
  const inEstBox = h('div', { class: 'field field--switch' }, inEst, h('p', { class: 'field__hint' }, T('fInEstHint')));
  syncs.push(() => inEst.setValue(Boolean(get('inEstimator'))));

  const root = h(
    'div',
    { class: 'pr-editor' },
    head,
    notices,
    section(T('secBasics'), h('div', { class: 'pr-grid' }, idField, code), titleBi, textBi),
    section(T('secPrice'), modeField, priceRow, unitBox),
    section(T('secQty'), qtyBox),
    section(T('secRules'), groupField, newGroupBox, reqField),
    section(T('secIncludes'), h('div', { class: 'field__label' }, T('fIncludes')), h('p', { class: 'field__hint' }, T('fIncludesHint')), includesList, badgeBox),
    section(T('secWhere'), visible, inList, inEstBox),
  );
  bindContent(content, root, () => {
    if (!get()) return;
    for (const fn of syncs) fn();
  });
  return root;
}
