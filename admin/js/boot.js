// Classic script, loaded before first paint: applies the saved colour scheme and language so the page does not
// flash the wrong look. (An inline script would be blocked by the CSP, so this is a file.)
(function () {
  try {
    var root = document.documentElement;
    var scheme = localStorage.getItem('aa-admin-scheme');
    if (scheme === 'light' || scheme === 'dark') root.setAttribute('data-scheme', scheme);
    var lang = localStorage.getItem('aa-admin-lang');
    if (lang !== 'ar' && lang !== 'en') lang = (navigator.language || 'en').toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en';
    root.setAttribute('lang', lang);
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  } catch (e) {
    /* storage blocked: the stylesheet follows the system setting */
  }
})();
