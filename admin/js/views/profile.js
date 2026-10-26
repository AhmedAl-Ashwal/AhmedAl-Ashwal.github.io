// Profile: who the site is about, how to reach him, links and the headline numbers.
import { boundText, card, h } from '../ui.js';
import { biText, createT, grid, startView, tagPath } from '../lib/content-ui.js';

export const meta = { id: 'profile', group: 'content', title: { en: 'Profile', ar: 'الملف الشخصي' }, order: 10, icon: 'user' };

export function mount(root, ctx) {
  const { content, t } = ctx;
  const T = createT(ctx);
  startView(root, ctx, T, { title: t(meta.title), description: T('profile.desc'), prefixes: ['profile'] });

  const text = (path, opts) => tagPath(boundText(content, path, opts), path);

  const identity = card(
    { title: T('profile.identity') },
    biText(ctx, 'profile.name', { label: T('profile.name') }),
    biText(ctx, 'profile.title', { label: T('profile.jobTitle'), hint: T('profile.jobTitleHint') }),
  );
  const contact = card(
    { title: T('profile.contact'), description: T('profile.contactDesc') },
    grid(
      2,
      text('profile.email', { label: T('profile.email'), type: 'email', inputmode: 'email', autocomplete: 'off', lang: 'en', required: true, placeholder: 'name@example.com' }),
      text('profile.phone', { label: T('profile.phone'), type: 'tel', inputmode: 'tel', lang: 'en', placeholder: '+967 774 007 288' }),
    ),
    text('profile.whatsapp', { label: T('profile.whatsapp'), hint: T('profile.whatsappHint'), inputmode: 'numeric', lang: 'en', placeholder: '967774007288' }),
  );
  const links = card(
    { title: T('profile.links') },
    text('profile.site', { label: T('profile.site'), hint: T('profile.siteHint'), type: 'url', inputmode: 'url', lang: 'en', placeholder: 'https://example.com/' }),
    grid(
      2,
      text('profile.github', { label: 'GitHub', type: 'url', inputmode: 'url', lang: 'en', placeholder: 'https://github.com/name' }),
      text('profile.linkedin', { label: 'LinkedIn', type: 'url', inputmode: 'url', lang: 'en', placeholder: 'https://www.linkedin.com/in/name/' }),
    ),
    text('profile.guidePdf', { label: T('profile.guide'), hint: T('profile.guideHint'), inputmode: 'url', lang: 'en', placeholder: '/assets/files/web-pricing-guide-2026.pdf' }),
  );
  const numbers = card(
    { title: T('profile.numbers'), description: T('profile.numbersDesc') },
    grid(
      2,
      text('profile.years', { label: T('profile.years'), hint: T('profile.yearsHint'), lang: 'en', placeholder: '2+' }),
      text('profile.erpApps', { label: T('profile.erpApps'), hint: T('profile.erpAppsHint'), lang: 'en', placeholder: '18' }),
    ),
  );
  root.append(h('div', { class: 'cstack' }, identity, contact, links, numbers));
}
