// Analytics: key numbers, visits per day, theme comparison and breakdowns of who visited.
// Data: GET /api/admin/stats?range=today|7d|30d|all (the shape is documented in api/admin/stats.mjs).
import { badge, button, card, emptyState, errorState, h, pageHeader, skeleton, stat, table } from '../ui.js';
import { barList, chartWithTable, dailyChart, ensureInsightsCss, exportButtons } from '../lib/insights-dom.js';
import { barWidths, dayLabel } from '../lib/insights-charts.js';
import { formatDuration, labelFor, leaderSentence, pct, themeNameMap, themeRows, topN } from '../lib/insights-format.js';
import { createText } from '../lib/insights-strings.js';

export const meta = { id: 'analytics', group: 'insights', title: { en: 'Analytics', ar: 'الإحصاءات' }, order: 0, icon: 'chart' };

const RANGES = ['today', '7d', '30d', 'all'];
const REFRESH_MS = 30000;
const SHOWN = 8;
let rememberedRange = '7d'; // survives the remount that follows a language change

const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : 0);
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

export async function mount(root, ctx) {
  await ensureInsightsCss();
  const tx = createText(ctx);
  const { api, fmt } = ctx;
  const lang = ctx.lang === 'ar' ? 'ar' : 'en';
  const names = themeNameMap();
  const accents = new Map((Array.isArray(window.THEMES) ? window.THEMES : []).map((t) => [t.id, t.accent]));
  const num = (n) => fmt.number(n);

  let alive = true;
  let range = RANGES.includes(rememberedRange) ? rememberedRange : '7d';
  let seq = 0;
  let lastKey = '';
  let lastLoad = 0;
  let chart = null;

  // ---- toolbar (outside the re-rendered parts, so focus is never lost to a refresh)
  const rangeBox = h('div', { class: 'seg', role: 'group', 'aria-label': tx('a.range') });
  const rangeBtns = RANGES.map((r) =>
    h('button', {
      type: 'button',
      class: 'seg__btn',
      'aria-pressed': String(r === range),
      onclick: () => {
        range = r;
        rememberedRange = r;
        rangeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(RANGES[i] === range)));
        rangeHint.hidden = r !== 'all';
        load();
      },
    }, tx(`a.range.${r}`)),
  );
  rangeBox.append(...rangeBtns);
  const rangeHint = h('p', { class: 'ins-note', hidden: range !== 'all' }, tx('a.range.allHint'));
  const updated = h('span', { class: 'ins-note' });
  const failed = h('p', { class: 'ins-note', role: 'status', hidden: true }, tx('a.refreshFail'));
  const refreshBtn = button(tx('c.refresh'), { kind: 'secondary', icon: 'refresh', onClick: () => load() });
  const toolbar = h('div', { class: 'ins-toolbar' }, h('div', { class: 'ins-toolbar__group' }, rangeBox, refreshBtn), updated);

  const kpiBox = h('div', { class: 'ins-stats-wrap' });
  const detailBox = h('div', { class: 'ins-stack' });

  root.append(
    pageHeader({ title: tx('a.title'), description: tx('a.desc'), actions: exportButtons(ctx, tx, 'visitors') }),
    h('div', { class: 'ins-stack' }, toolbar, rangeHint, failed, kpiBox, detailBox),
  );

  // ---- rendering
  function renderKpis(res) {
    const t = res.totals || {};
    const fresh = whole(t.newVisitors);
    const back = whole(t.returning);
    const live = res.live && Number.isFinite(res.live.now) ? whole(res.live.now) : null;
    kpiBox.replaceChildren(
      h(
        'div',
        { class: 'stats' },
        stat({ label: tx('a.kpi.visits'), value: num(whole(t.visits)), hint: tx('a.kpi.visitsHint') }),
        stat({ label: tx('a.kpi.uniques'), value: num(whole(t.uniques)), hint: tx('a.kpi.uniquesHint') }),
        stat({ label: tx('a.kpi.newRet'), value: `${num(fresh)} / ${num(back)}`, hint: fresh + back > 0 ? tx('a.kpi.newRetHint', { p: num(pct(fresh, fresh + back)) }) : undefined }),
        stat({ label: tx('a.kpi.avg'), value: formatDuration(whole(t.avgDur), lang), hint: tx('a.kpi.avgHint') }),
        live === null ? null : stat({ label: tx('a.kpi.live'), value: num(live), hint: tx('a.kpi.liveHint') }),
      ),
    );
  }

  function dailyCard(byDay) {
    chart = dailyChart({
      days: byDay,
      lang,
      fmtNumber: num,
      labels: {
        visits: tx('a.legend.visits'),
        uniques: tx('a.legend.uniques'),
        tip: (day, v, u) => tx('a.tip', { day, v, u }),
        keys: lang === 'ar' ? 'استخدم السهمين الأيمن والأيسر لقراءة كل يوم.' : 'Use the left and right arrow keys to read each day.',
      },
    });
    const tbl = table({
      caption: tx('a.daily.title'),
      columns: [
        { key: 'day', label: tx('a.col.day'), sortable: true, render: (r) => dayLabel(r.day, lang, 'long') },
        { key: 'visits', label: tx('a.legend.visits'), numeric: true, sortable: true, render: (r) => num(r.visits) },
        { key: 'uniques', label: tx('a.legend.uniques'), numeric: true, sortable: true, render: (r) => num(r.uniques) },
      ],
      rows: byDay,
      rowKey: (r) => r.day,
      sortBy: 'day',
      sortDir: 'desc',
    });
    const legend = h(
      'div',
      { class: 'legend' },
      h('span', { class: 'legend__item' }, h('span', { class: 'legend__line', 'aria-hidden': 'true' }), tx('a.legend.visits')),
      h('span', { class: 'legend__item' }, h('span', { class: 'legend__line legend__line--uniques', 'aria-hidden': 'true' }), tx('a.legend.uniques')),
    );
    return card({ title: tx('a.daily.title'), description: tx('a.daily.desc') }, legend, chartWithTable({ chart, tableNode: tbl, tx }).el);
  }

  function themesCard(themes, visitsTotal) {
    const withNames = list(themes).map((t) => ({ ...t, name: names.get(t.id) || t.id }));
    const rows = themeRows(withNames);
    if (!rows.length) return card({ title: tx('a.themes.title'), description: tx('a.themes.desc') }, h('p', { class: 'muted' }, tx('a.themes.empty')));
    const sentence = leaderSentence(withNames, lang);
    const widths = barWidths(rows.map((r) => r.visits));
    // Per-theme contact events from the stats API (`byEvent`), 0 when a theme has none.
    const byEventOf = (id, name) => {
      const src = withNames.find((t) => t.id === id);
      const n = src && src.byEvent ? Number(src.byEvent[name]) : 0;
      return Number.isFinite(n) ? n : 0;
    };
    const clearLeader = rows.length > 1 && rows[0].visits > rows[1].visits;
    const themeVisits = rows.reduce((s, r) => s + r.visits, 0);
    const items = rows.map((r, i) => {
      const isLeader = i === 0 && clearLeader;
      const accent = accents.get(r.id);
      const swatch = h('span', { class: 'theme__swatch', 'aria-hidden': 'true' });
      if (typeof accent === 'string' && /^#[0-9a-f]{3,8}$/i.test(accent)) swatch.style.setProperty('--sw', accent);
      const fillEl = h('span', { class: 'bars__fill' });
      fillEl.style.setProperty('--w', `${widths[i]}%`);
      const stat1 = (label, value) => h('div', { class: 'theme__stat' }, h('dt', null, label), h('dd', null, value));
      return h(
        'article',
        { class: ['theme', isLeader && 'is-leader'] },
        h('div', { class: 'theme__head' }, swatch, h('span', { class: 'theme__name' }, labelFor('theme', r.id, lang, names)), isLeader ? badge(tx('a.themes.leader'), 'accent') : null, h('span', { class: 'theme__share' }, `${num(r.share)}%`)),
        h('div', { class: 'bars__track', 'aria-hidden': 'true' }, fillEl),
        h(
          'dl',
          { class: 'theme__stats' },
          stat1(tx('a.themes.visits'), num(r.visits)),
          stat1(tx('a.themes.avg'), r.avgDur > 0 ? formatDuration(r.avgDur, lang) : '-'),
          stat1(tx('a.themes.events'), num(r.events)),
          stat1(tx('a.themes.perVisit'), num(r.eventsPerVisit, { maximumFractionDigits: 1 })),
          stat1(tx('a.themes.wa'), num(byEventOf(r.id, 'cta_whatsapp'))),
          stat1(tx('a.themes.mail'), num(byEventOf(r.id, 'cta_email'))),
          stat1(tx('a.themes.est'), num(byEventOf(r.id, 'cta_estimate'))),
          stat1(tx('a.themes.msg'), num(byEventOf(r.id, 'message_sent'))),
        ),
      );
    });
    return card(
      { title: tx('a.themes.title'), description: tx('a.themes.desc') },
      sentence ? h('p', { class: 'themes__lead' }, sentence) : null,
      h('div', { class: 'themes' }, items),
      themeVisits < 20 ? h('p', { class: 'ins-note' }, tx('a.themes.sample')) : null,
      h('p', { class: 'ins-note' }, tx('a.themes.note')),
    );
  }

  function breakdown(titleKey, items, label, total, hintKey) {
    const shown = topN(list(items), SHOWN, tx('a.b.other'));
    return card(
      { title: tx(titleKey), description: hintKey ? tx(hintKey) : undefined },
      barList({ items: shown, total, label, fmtNumber: num, empty: tx('a.b.none') }),
    );
  }

  function renderDetails(res) {
    if (chart) chart.destroy();
    chart = null;
    const totals = res.totals || {};
    const visits = whole(totals.visits);
    const byDay = list(res.byDay).map((d) => ({ day: String(d.day || ''), visits: whole(d.visits), uniques: whole(d.uniques) }));
    if (visits <= 0) {
      detailBox.replaceChildren(
        emptyState({
          icon: 'chart',
          title: tx('a.empty.title'),
          text: tx('a.empty.text'),
          action: ctx.hasView('privacy') ? { label: tx('c.openPrivacy'), onClick: () => ctx.navigate('privacy') } : undefined,
        }),
      );
      return;
    }
    const L = (kind) => (k) => labelFor(kind, k, lang, names);
    detailBox.replaceChildren(
      dailyCard(byDay),
      themesCard(res.themes, visits),
      h(
        'div',
        { class: 'ins-grid' },
        breakdown('a.b.countries', res.countries, L('country'), visits),
        breakdown('a.b.cities', res.cities, L('city'), visits),
        breakdown('a.b.devices', res.devices, L('device'), visits),
        breakdown('a.b.browsers', res.browsers, (k) => k, visits),
        breakdown('a.b.os', res.os, (k) => k, visits),
        breakdown('a.b.languages', res.languages, L('lang'), visits),
        breakdown('a.b.referrers', res.referrers, L('ref'), visits),
        breakdown('a.b.sections', res.sections, L('section'), visits, 'a.b.sectionsHint'),
        breakdown('a.b.events', res.events, L('event'), 0, 'a.b.eventsHint'),
      ),
    );
  }

  // ---- loading
  async function load({ silent = false } = {}) {
    const token = ++seq;
    if (!silent) {
      lastKey = '';
      kpiBox.replaceChildren(skeleton({ lines: 2 }));
      detailBox.replaceChildren(skeleton({ block: true, height: 220 }));
    }
    try {
      const res = await api.get(`/api/admin/stats?range=${range}`);
      if (!alive || token !== seq) return;
      lastLoad = Date.now();
      failed.hidden = true;
      updated.textContent = `${tx('a.updated', { when: fmt.date(lastLoad) })}. ${tx('a.auto')}`;
      const key = JSON.stringify(res);
      if (silent && key === lastKey) return;
      const unchangedDetails = silent && JSON.stringify({ ...res, live: null }) === JSON.stringify({ ...JSON.parse(lastKey || 'null'), live: null });
      lastKey = key;
      renderKpis(res);
      if (unchangedDetails) return; // only the live count moved
      if (silent && detailBox.contains(document.activeElement)) return; // do not pull the chart from under a keyboard user
      renderDetails(res);
    } catch (err) {
      if (!alive || token !== seq) return;
      if (silent && lastKey) {
        failed.hidden = false;
        return;
      }
      kpiBox.replaceChildren();
      detailBox.replaceChildren(
        err.status === 404 || err.status === 501
          ? emptyState({ icon: 'info', title: tx('c.unavailable') })
          : errorState({ title: tx('c.loadFail'), message: err.status === 401 ? '' : err.message, onRetry: () => load() }),
      );
    }
  }

  // ---- auto refresh while the tab is visible
  const timer = setInterval(() => {
    if (!document.hidden) load({ silent: true });
  }, REFRESH_MS);
  const onVisible = () => {
    if (!document.hidden && Date.now() - lastLoad > 10000) load({ silent: true });
  };
  document.addEventListener('visibilitychange', onVisible);

  load();

  return () => {
    alive = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    if (chart) chart.destroy();
  };
}
