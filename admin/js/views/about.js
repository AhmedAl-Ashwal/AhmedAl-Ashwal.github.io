// About: the two paragraphs of the About section, with live character counters against the schema limit.
import { card, h } from '../ui.js';
import { biText, createT, limitMeter, startView } from '../lib/content-ui.js';

export const meta = { id: 'about', group: 'content', title: { en: 'About', ar: 'نبذة' }, order: 30, icon: 'info' };

export function mount(root, ctx) {
  const T = createT(ctx);
  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('about.desc', { n: ctx.fmt.number(ctx.schema.LIMITS.paragraph) }), prefixes: ['about'] });
  const meter = limitMeter(ctx.schema.LIMITS.paragraph);
  const para = (key) => card({ title: T(`about.${key}`), description: T(`about.${key}Desc`) }, biText(ctx, `about.${key}`, { label: T(`about.${key}`), multiline: true, rows: 7, meter }));
  root.append(h('div', { class: 'cstack' }, para('p1'), para('p2')));
}
