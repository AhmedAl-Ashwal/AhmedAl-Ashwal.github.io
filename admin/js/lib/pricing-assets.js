// Loads what the pricing view needs from outside the module graph, once per page:
// its stylesheet, and the classic script /shared/estimator.js (the engine the live site uses -> window.EstimatorEngine).
// Both are same-origin, so the admin CSP (script-src 'self') allows them.

/**
 * Append <link rel="stylesheet"> to the head the first time. Resolves when it has loaded (or failed, or after 1.5 s),
 * so a view can wait for its styles before it draws; later calls resolve at once.
 */
export function ensureStylesheet(href) {
  const known = [...document.head.querySelectorAll('link[rel="stylesheet"]')].find((l) => l.getAttribute('href') === href);
  if (known) return known.sheet ? Promise.resolve() : new Promise((resolve) => {
    known.addEventListener('load', resolve, { once: true });
    known.addEventListener('error', resolve, { once: true });
    setTimeout(resolve, 1500);
  });
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true });
    setTimeout(resolve, 1500);
    document.head.append(link);
  });
}

let enginePromise = null;

/** Resolves with window.EstimatorEngine; rejects (and allows a retry) when the script cannot be loaded. */
export function loadEstimator() {
  if (window.EstimatorEngine && typeof window.EstimatorEngine.create === 'function') return Promise.resolve(window.EstimatorEngine);
  if (enginePromise) return enginePromise;
  enginePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/shared/estimator.js';
    script.async = true;
    script.addEventListener('load', () => {
      if (window.EstimatorEngine && typeof window.EstimatorEngine.create === 'function') resolve(window.EstimatorEngine);
      else {
        enginePromise = null;
        reject(new Error('The estimator script loaded but did not define EstimatorEngine.'));
      }
    });
    script.addEventListener('error', () => {
      script.remove();
      enginePromise = null;
      reject(new Error('The estimator script could not be loaded.'));
    });
    document.head.append(script);
  });
  return enginePromise;
}
