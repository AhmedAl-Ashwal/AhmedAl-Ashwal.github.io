// SEO and contact: the title and description search engines and chat apps show, previews of both, and the contact block.
import { bindContent, boundText, card, h, icon } from '../ui.js';
import { searchSnippet, seoHint, shareCard } from '../lib/content-ops.js';
import { biText, createT, grid, infoRow, startView, tagPath } from '../lib/content-ui.js';

export const meta = { id: 'seo', group: 'content', title: { en: 'SEO and contact', ar: 'محركات البحث والتواصل' }, order: 100, icon: 'search' };

const STATE = { empty: 'muted', short: 'warn', good: 'ok', long: 'warn' };

export function mount(root, ctx) {
  const { content, fmt } = ctx;
  const T = createT(ctx);
  const n = (v) => fmt.number(v);
  let previewLang = ctx.lang === 'ar' ? 'ar' : 'en';

  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('seo.desc'), prefixes: ['seo', 'contact'] });

  /** "52 / 60 · A good length" under each language of a field. */
  const meter = (kind) => (value) => {
    const hint = seoHint(kind, value);
    const note = hint.state === 'long' ? T('seo.long', { n: n(hint.over) }) : T(`seo.${hint.state}`);
    return { text: `${n(hint.length)} / ${n(hint.max)} · ${note}`, state: hint.length > hint.hardLimit ? 'over' : STATE[hint.state] };
  };

  const listing = card(
    { title: T('seo.listing'), description: T('seo.listingDesc') },
    biText(ctx, 'seo.title', { label: T('seo.title'), hint: T('seo.titleHint', { n: n(60) }), meter: meter('title') }),
    biText(ctx, 'seo.description', { label: T('seo.description'), hint: T('seo.descriptionHint', { n: n(160) }), multiline: true, rows: 3, meter: meter('description') }),
    tagPath(boundText(content, 'seo.ogImage', { label: T('seo.ogImage'), hint: T('seo.ogHint'), lang: 'en', inputmode: 'url', placeholder: '/assets/images/share.png' }), 'seo.ogImage'),
  );

  // ---- previews
  const langBtns = ['en', 'ar'].map((lang) =>
    h('button', { type: 'button', class: 'seg__btn', 'aria-pressed': String(lang === previewLang), onclick: () => {
      previewLang = lang;
      langBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(['en', 'ar'][i] === previewLang)));
      refresh();
    } }, lang === 'en' ? 'English' : 'العربية'),
  );
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': T('seo.previewLang') }, langBtns);

  const gHost = h('p', { class: 'cgoogle__host', dir: 'ltr' });
  const gTitle = h('p', { class: 'cgoogle__title' });
  const gDesc = h('p', { class: 'cgoogle__desc' });
  const google = h('div', { class: 'cgoogle' }, h('div', { class: 'cgoogle__top' }, h('span', { class: 'cgoogle__fav', 'aria-hidden': 'true' }, icon('globe', { size: 14 })), gHost), gTitle, gDesc);

  const wImg = h('div', { class: 'cshare__img' });
  const wTitle = h('p', { class: 'cshare__title' });
  const wDesc = h('p', { class: 'cshare__desc' });
  const wHost = h('p', { class: 'cshare__host', dir: 'ltr' });
  const share = h('div', { class: 'cshare' }, wImg, h('div', { class: 'cshare__body' }, wTitle, wDesc, wHost));
  const wUrl = h('p', { class: 'cshare__url', dir: 'ltr' });

  function refresh() {
    const seo = content.get('seo') || {};
    const site = content.get('profile.site') || '';
    const snip = searchSnippet(seo, site, previewLang);
    for (const el of [google, share]) {
      el.lang = previewLang;
      el.dir = previewLang === 'ar' ? 'rtl' : 'ltr';
    }
    gHost.textContent = snip.crumbs || T('seo.noSite');
    gTitle.textContent = snip.title || T('seo.noTitle');
    gDesc.textContent = snip.description || T('seo.noDescription');
    gTitle.classList.toggle('is-empty', !snip.title);
    gDesc.classList.toggle('is-empty', !snip.description);
    const card2 = shareCard(seo, site, previewLang);
    wTitle.textContent = card2.title || T('seo.noTitle');
    wDesc.textContent = card2.description || T('seo.noDescription');
    wHost.textContent = card2.host || T('seo.noSite');
    wUrl.textContent = site;
    const local = /^\/(?![/\\])/.test(card2.image); // a same-site path only: the admin CSP allows no other image source
    wImg.replaceChildren(local ? h('img', { src: card2.image, alt: '', loading: 'lazy' }) : h('span', { class: 'cshare__noimg' }, icon('file', { size: 20 }), h('span', null, card2.image ? T('seo.imgExternal') : T('seo.imgNone'))));
  }

  const googleCard = card({ title: T('seo.google'), description: T('seo.googleDesc'), actions: seg }, google);
  const waCard = card({ title: T('seo.whatsapp'), description: T('seo.whatsappDesc') }, h('div', { class: 'cshare__bubble' }, wUrl, share));
  bindContent(content, googleCard, refresh);

  // ---- contact block and the profile mirrors
  const email = h('span');
  const phone = h('span');
  const mirrors = h(
    'div',
    { class: 'cstack' },
    infoRow(T('seo.email'), email),
    infoRow(T('seo.phone'), phone),
    ctx.hasView('profile') ? h('p', { class: 'small' }, h('a', { href: '#/profile' }, T('seo.editProfile'))) : null,
  );
  bindContent(content, mirrors, () => {
    email.textContent = content.get('profile.email') || '-';
    phone.textContent = content.get('profile.phone') || '-';
  });
  const contactCard = card(
    { title: T('seo.contact'), description: T('seo.contactDesc') },
    biText(ctx, 'contact.title', { label: T('seo.contactTitle') }),
    biText(ctx, 'contact.lede', { label: T('seo.contactLede'), multiline: true, rows: 3 }),
    h('div', { class: 'cmirror' }, h('h3', { class: 'csub' }, T('seo.mirrors')), grid(1, mirrors)),
  );

  root.append(h('div', { class: 'cstack' }, listing, h('div', { class: 'cgrid cgrid--2 cgrid--top' }, googleCard, waCard), contactCard));
}
