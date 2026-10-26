// Hero: headline, intro, the two buttons and the availability line, with a plain-text read of the result.
import { bindContent, boundToggle, card, h } from '../ui.js';
import { biText, createT, limitMeter, startView } from '../lib/content-ui.js';

export const meta = { id: 'hero', group: 'content', title: { en: 'Hero', ar: 'الواجهة الرئيسية' }, order: 20, icon: 'spark' };

export function mount(root, ctx) {
  const { content } = ctx;
  const T = createT(ctx);
  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('hero.desc'), prefixes: ['hero', 'status'] });

  const headline = card(
    { title: T('hero.headline') },
    biText(ctx, 'hero.title', { label: T('hero.title'), hint: T('hero.titleHint'), meter: limitMeter(ctx.schema.LIMITS.title) }),
    biText(ctx, 'hero.lede', { label: T('hero.lede'), multiline: true, rows: 4, meter: limitMeter(ctx.schema.LIMITS.paragraph) }),
  );
  const buttons = card(
    { title: T('hero.buttons'), description: T('hero.buttonsDesc') },
    biText(ctx, 'hero.ctaEstimate', { label: T('hero.ctaEstimate'), hint: T('hero.ctaEstimateHint') }),
    biText(ctx, 'hero.ctaProjects', { label: T('hero.ctaProjects'), hint: T('hero.ctaProjectsHint') }),
  );
  const status = card(
    { title: T('hero.availability'), description: T('hero.availabilityDesc') },
    boundToggle(content, 'status.on', { label: T('hero.statusOn') }),
    biText(ctx, 'status.available', { label: T('hero.available'), hint: T('hero.availableHint') }),
  );

  // plain-text read of the hero as visitors get it, one card per language
  const side = (lang) => {
    const title = h('p', { class: 'chero__title' });
    const lede = h('p', { class: 'chero__lede' });
    const b1 = h('span', { class: 'chero__btn chero__btn--primary' });
    const b2 = h('span', { class: 'chero__btn' });
    const avail = h('p', { class: 'chero__avail' }, h('span', { class: 'chero__dot', 'aria-hidden': 'true' }), h('span', { class: 'chero__availtext' }));
    const el = h('div', { class: 'chero', lang, dir: lang === 'ar' ? 'rtl' : 'ltr' }, h('span', { class: 'chero__tag' }, lang === 'ar' ? 'العربية' : 'English'), title, lede, h('div', { class: 'chero__btns' }, b1, b2), avail);
    bindContent(content, el, () => {
      title.textContent = content.get(`hero.title.${lang}`) || '';
      lede.textContent = content.get(`hero.lede.${lang}`) || '';
      b1.textContent = content.get(`hero.ctaEstimate.${lang}`) || '';
      b2.textContent = content.get(`hero.ctaProjects.${lang}`) || '';
      avail.hidden = content.get('status.on') === false;
      avail.querySelector('.chero__availtext').textContent = content.get(`status.available.${lang}`) || '';
    });
    return el;
  };
  const read = card({ title: T('hero.read'), description: T('hero.readDesc') }, h('div', { class: 'cgrid cgrid--2' }, side('en'), side('ar')));

  root.append(h('div', { class: 'cstack' }, headline, buttons, status, read));
}
