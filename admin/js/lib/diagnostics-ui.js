// The Overview "System check" card: a button that calls POST /api/admin/diagnostics and shows the answer (store kind,
// one row per store command, which settings are present). Never runs by itself. Text lives here as {en, ar} pairs,
// rendered with ctx.t; `summarize` turns the API answer into what the card shows (pure, tested in node).
import { badge, button, card, errorState, h, icon, replaceChildren, skeleton } from '../ui.js';
import { countNoun } from './insights-charts.js';
import { fill } from './insights-strings.js';

const E = (en, ar) => ({ en, ar });

export const S = {
  'd.title': E('System check', 'فحص النظام'),
  'd.desc': E(
    'Tests every storage command against the live database and shows which settings are present. It leaves no data behind.',
    'يختبر كل أوامر التخزين على قاعدة البيانات الفعلية ويعرض الإعدادات الموجودة. لا يترك أي بيانات خلفه.',
  ),
  'd.run': E('Run check', 'تشغيل الفحص'),
  'd.rerun': E('Run again', 'إعادة الفحص'),
  'd.running': E('Running…', 'جارٍ الفحص…'),
  'd.allGood': E('All good', 'كل شيء سليم'),
  'd.needsAttention': E('Needs attention', 'يحتاج إلى انتباه'),
  'd.goodText': E('Storage works and the settings are in place.', 'التخزين يعمل والإعدادات في مكانها.'),
  'd.badText': E('Something needs fixing before you go live. Details below.', 'هناك ما يجب إصلاحه قبل الإطلاق. التفاصيل أدناه.'),
  'd.lastRun': E('Last run {when}', 'آخر فحص {when}'),
  'd.store': E('Storage', 'التخزين'),
  'd.store.upstash': E('Upstash Redis', 'Upstash Redis'),
  'd.store.memory': E('Memory (temporary)', 'الذاكرة (مؤقتة)'),
  'd.store.other': E('Unknown', 'غير معروف'),
  'd.store.memoryWarn': E(
    'Memory loses all data on every cold start: published content, messages and analytics will disappear. Connect Upstash Redis before going live.',
    'تفقد الذاكرة كل البيانات عند كل تشغيل بارد: سيختفي المحتوى المنشور والرسائل والإحصاءات. اربط Upstash Redis قبل الإطلاق.',
  ),
  'd.checks': E('Storage commands', 'أوامر التخزين'),
  'd.checksCount': E('{ok} of {total} passed', 'نجح {ok} من {total}'),
  'd.passed': E('Passed', 'نجح'),
  'd.failed': E('Failed', 'فشل'),
  'd.info': E('For your information', 'للعلم'),
  'd.ms': E('{n} ms', '{n} ms'),
  'd.env': E('Settings', 'الإعدادات'),
  'd.env.redis': E('Redis connected', 'قاعدة Redis متصلة'),
  'd.env.password': E('Admin password set (12+ characters)', 'كلمة مرور الإدارة مضبوطة (12 حرفاً فأكثر)'),
  'd.env.secret': E('Session secret set (16+ characters)', 'مفتاح الجلسة مضبوط (16 حرفاً فأكثر)'),
  'd.env.production': E('Production deployment', 'نشر إنتاجي'),
  'd.fix.redis': E(
    'No Redis database is connected, so the site would keep its data in memory. Add KV_REST_API_URL and KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN) in the Vercel project settings, then redeploy.',
    'لا توجد قاعدة Redis متصلة، لذلك سيحتفظ الموقع ببياناته في الذاكرة. أضف KV_REST_API_URL وKV_REST_API_TOKEN (أو UPSTASH_REDIS_REST_URL وUPSTASH_REDIS_REST_TOKEN) في إعدادات مشروع Vercel ثم أعد النشر.',
  ),
  'd.fix.passwordMissing': E(
    'ADMIN_PASSWORD is not set. Add it in the Vercel project settings (12 or more characters), then redeploy.',
    'لم يُضبط ADMIN_PASSWORD. أضفه في إعدادات مشروع Vercel (12 حرفاً فأكثر) ثم أعد النشر.',
  ),
  'd.fix.passwordShort': E(
    'ADMIN_PASSWORD is shorter than 12 characters, so sign-in stays switched off on the live site. Use a longer one, then redeploy.',
    'ADMIN_PASSWORD أقصر من 12 حرفاً، لذلك يبقى تسجيل الدخول معطلاً على الموقع الفعلي. استخدم كلمة أطول ثم أعد النشر.',
  ),
  'd.fix.secretMissing': E(
    'SESSION_SECRET is not set. Add a random value of 16 or more characters in the Vercel project settings, then redeploy.',
    'لم يُضبط SESSION_SECRET. أضف قيمة عشوائية من 16 حرفاً فأكثر في إعدادات مشروع Vercel ثم أعد النشر.',
  ),
  'd.fix.secretShort': E(
    'SESSION_SECRET is shorter than 16 characters, so sign-in stays switched off. Use a longer random value, then redeploy.',
    'SESSION_SECRET أقصر من 16 حرفاً، لذلك يبقى تسجيل الدخول معطلاً. استخدم قيمة عشوائية أطول ثم أعد النشر.',
  ),
  'd.fix.production': E(
    'This is a preview or local run, not the live site. That is fine for testing; run the check again on the production address before you go live.',
    'هذا تشغيل تجريبي أو محلي وليس الموقع الفعلي. لا بأس بذلك للاختبار؛ أعد الفحص على العنوان الإنتاجي قبل الإطلاق.',
  ),
  'd.fail': E('The system check could not run', 'تعذر تشغيل فحص النظام'),
  'd.rateLimited': E('Too many checks in a short time. Try again in {wait}.', 'عدد مرات الفحص كبير في وقت قصير. حاول مرة أخرى بعد {wait}.'),
  'd.badResponse': E('The server answered, but not in the expected shape.', 'ردّ الخادم بصيغة غير متوقعة.'),
};

/**
 * What the card shows for an API answer, or null when the answer is not a diagnostics result.
 * `items` are the settings rows; `info` rows never turn the banner red.
 * @param {any} data body of POST /api/admin/diagnostics
 */
export function summarize(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.checks) || !data.env || typeof data.env !== 'object') return null;
  const env = data.env;
  const checks = data.checks
    .filter((c) => c && typeof c.name === 'string')
    .map((c) => ({ name: c.name, ok: c.ok === true, ms: Number.isFinite(c.ms) ? c.ms : 0, error: typeof c.error === 'string' ? c.error : '' }));
  const memory = data.store === 'memory';
  const passwordOk = env.adminPasswordSet === true && env.adminPasswordLongEnough === true;
  const secretOk = env.sessionSecretSet === true && env.sessionSecretLongEnough === true;
  const items = [
    { id: 'redis', label: 'd.env.redis', ok: env.redisConfigured === true && data.store === 'upstash', fix: 'd.fix.redis', info: false },
    { id: 'password', label: 'd.env.password', ok: passwordOk, fix: env.adminPasswordSet === true ? 'd.fix.passwordShort' : 'd.fix.passwordMissing', info: false },
    { id: 'secret', label: 'd.env.secret', ok: secretOk, fix: env.sessionSecretSet === true ? 'd.fix.secretShort' : 'd.fix.secretMissing', info: false },
    { id: 'production', label: 'd.env.production', ok: env.production === true, fix: 'd.fix.production', info: true },
  ];
  const failedChecks = checks.filter((c) => !c.ok).length;
  const failedItems = items.filter((i) => !i.ok && !i.info).length;
  return {
    store: memory ? 'memory' : data.store === 'upstash' ? 'upstash' : 'other',
    memory,
    checks,
    passed: checks.length - failedChecks,
    failedChecks,
    items,
    failedItems,
    ok: checks.length > 0 && failedChecks === 0 && failedItems === 0,
    at: typeof data.time === 'string' ? Date.parse(data.time) : NaN,
  };
}

// Layout that the shared stylesheet has no class for. Design tokens only; logical properties so it follows RTL.
const LIST = { listStyle: 'none', margin: '0', padding: '0', display: 'grid', gap: 'var(--space-xs)' };
const ROW = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-xs)', padding: 'var(--space-xxs) var(--space-xs)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)', background: 'var(--surface-2)', minWidth: '0' };
const HEADING = { fontSize: 'var(--text-label)', fontWeight: '600', color: 'var(--ink-muted)' };

/** Last answer of this page load, so switching the language (which rebuilds the view) does not lose it. */
let last = null;

/**
 * @param {any} ctx admin context (t, tr, fmt, api)
 * @param {() => boolean} [alive] false once the view is gone, so a late answer is dropped
 * @returns {HTMLElement}
 */
export function diagnosticsCard(ctx, alive = () => true) {
  const T = (key, vars) => fill(ctx.t(Object.hasOwn(S, key) ? S[key] : { en: key, ar: key }), vars);
  const { fmt } = ctx;
  const body = h('div', { 'aria-live': 'polite', 'aria-busy': 'false', style: { display: 'grid', gap: 'var(--space-sm)', minWidth: '0' } });
  const runBtn = button(T('d.run'), { kind: 'secondary', icon: 'shield', onClick: () => run() });
  const labelOf = (text) => {
    runBtn.querySelector('.btn__text').textContent = text;
  };
  const el = card({ title: T('d.title'), description: T('d.desc'), actions: runBtn }, body);
  el.style.gridColumn = '1 / -1';
  body.hidden = true;

  const mark = (state, label) => h('span', { style: { display: 'inline-flex', flex: 'none', color: state === 'ok' ? 'var(--ok)' : state === 'bad' ? 'var(--danger)' : 'var(--ink-subtle)' } }, icon(state === 'ok' ? 'check' : state === 'bad' ? 'close' : 'info', { size: 16, label }));
  const heading = (text, extra) => h('h3', { style: { ...HEADING, display: 'flex', flexWrap: 'wrap', gap: 'var(--space-xs)', alignItems: 'baseline' } }, text, extra ? h('span', { class: 'muted', style: { fontWeight: '400' } }, extra) : null);

  function checkRow(c) {
    return h(
      'li',
      { style: { ...ROW, ...(c.ok ? {} : { gridColumn: '1 / -1', borderColor: 'var(--danger)' }) } },
      mark(c.ok ? 'ok' : 'bad', c.ok ? T('d.passed') : T('d.failed')),
      h('code', { class: 'mono', style: { overflowWrap: 'anywhere' } }, c.name),
      h('span', { class: 'muted small', dir: 'ltr', style: { marginInlineStart: 'auto' } }, T('d.ms', { n: fmt.number(c.ms) })),
      c.ok || !c.error ? null : h('span', { class: 'small', style: { flexBasis: '100%', overflowWrap: 'anywhere' } }, c.error),
    );
  }

  function itemRow(i) {
    const state = i.ok ? 'ok' : i.info ? 'info' : 'bad';
    return h(
      'li',
      { style: { ...ROW, ...(state === 'bad' ? { borderColor: 'var(--danger)' } : {}) } },
      mark(state, i.ok ? T('d.passed') : i.info ? T('d.info') : T('d.failed')),
      h('span', null, T(i.label)),
      i.ok ? null : h('span', { class: state === 'bad' ? 'small' : 'muted small', style: { flexBasis: '100%' } }, T(i.fix)),
    );
  }

  function show(vm) {
    const kindLabel = vm.store === 'memory' ? T('d.store.memory') : vm.store === 'upstash' ? T('d.store.upstash') : T('d.store.other');
    replaceChildren(
      body,
      h('div', { class: 'overview__state' }, badge(vm.ok ? T('d.allGood') : T('d.needsAttention'), vm.ok ? 'ok' : 'danger'), h('p', { class: 'muted' }, vm.ok ? T('d.goodText') : T('d.badText'))),
      Number.isFinite(vm.at) ? h('p', { class: 'muted small' }, T('d.lastRun', { when: fmt.relative(vm.at) })) : null,
      h('div', { style: { display: 'grid', gap: 'var(--space-xs)' } }, h('div', { class: 'overview__state' }, h('span', { style: HEADING }, T('d.store')), badge(kindLabel, vm.memory ? 'warn' : vm.store === 'upstash' ? 'ok' : 'neutral')), vm.memory ? h('p', { class: 'field__error' }, T('d.store.memoryWarn')) : null),
      h('div', { style: { display: 'grid', gap: 'var(--space-xs)' } }, heading(T('d.checks'), T('d.checksCount', { ok: fmt.number(vm.passed), total: fmt.number(vm.checks.length) })), h('ul', { style: { ...LIST, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 156px), 1fr))' } }, vm.checks.map(checkRow))),
      h('div', { style: { display: 'grid', gap: 'var(--space-xs)' } }, heading(T('d.env')), h('ul', { style: LIST }, vm.items.map(itemRow))),
    );
  }

  function setBusy(busy) {
    runBtn.disabled = busy;
    body.setAttribute('aria-busy', String(busy));
  }

  async function run() {
    setBusy(true);
    labelOf(T('d.running'));
    body.hidden = false;
    body.replaceChildren(skeleton({ lines: 3 }));
    try {
      const data = await ctx.api.post('/api/admin/diagnostics', {});
      if (!alive()) return;
      const vm = summarize(data);
      if (!vm) throw new Error(T('d.badResponse'));
      last = data;
      show(vm);
    } catch (err) {
      if (!alive()) return;
      const message = err && err.status === 401 ? '' : err && err.status === 429 ? T('d.rateLimited', { wait: countNoun(ctx.lang, Math.max(1, Math.ceil((err.retryAfter || 60) / 60)), ['minute', 'minutes'], ['دقيقة واحدة', 'دقيقتين', 'دقائق', 'دقيقة']) }) : (err && err.message) || '';
      body.replaceChildren(errorState({ title: T('d.fail'), message, onRetry: run }));
    } finally {
      if (alive()) {
        setBusy(false);
        labelOf(T('d.rerun'));
      }
    }
  }

  const vm = last && summarize(last);
  if (vm) {
    body.hidden = false;
    show(vm);
    labelOf(T('d.rerun'));
  }
  return el;
}
