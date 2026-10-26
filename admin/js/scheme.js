// Colour scheme: follows the system setting until the person picks one with the toggle; the choice is kept.
const KEY = 'aa-admin-scheme';

/** @param {{storage?: Storage|null, root?: HTMLElement, matchMedia?: typeof window.matchMedia}} [opts] */
export function createScheme({ storage = null, root = document.documentElement, matchMedia = (q) => window.matchMedia(q) } = {}) {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const subs = new Set();
  const read = () => {
    try {
      const v = storage ? storage.getItem(KEY) : null;
      return v === 'light' || v === 'dark' ? v : null;
    } catch {
      return null;
    }
  };
  let chosen = read();
  const effective = () => chosen || (mq.matches ? 'dark' : 'light');
  const apply = () => {
    if (chosen) root.setAttribute('data-scheme', chosen);
    else root.removeAttribute('data-scheme');
    for (const fn of [...subs]) fn(effective());
  };
  mq.addEventListener('change', apply);
  apply();
  return {
    get effective() {
      return effective();
    },
    toggle() {
      chosen = effective() === 'dark' ? 'light' : 'dark';
      try {
        if (storage) storage.setItem(KEY, chosen);
      } catch {
        /* kept for this page only */
      }
      apply();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
