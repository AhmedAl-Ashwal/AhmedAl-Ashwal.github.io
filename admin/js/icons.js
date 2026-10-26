// Inline line icons (24 grid, 1.75 stroke). Drawn from path data, so there is no icon font and no image request.
// `sw` overrides the stroke width (used for dot-style icons).
const ICONS = {
  home: ['M3 11 12 3l9 8', 'M5 10v10h5v-6h4v6h5V10'],
  history: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 7v5l3 2'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 4-6 8-6s8 2 8 6'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v6', 'M12 7.5v.01'],
  spark: ['M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.8-2.7z'],
  tools: ['M14.5 6.5a4 4 0 0 0-5 5L3 18l3 3 6.5-6.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z'],
  folder: ['M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  timeline: ['M12 3v18', 'M12 7h7', 'M12 17h7', 'M5 12h7'],
  text: ['M4 7V5h16v2', 'M12 5v14', 'M9 19h6'],
  layout: ['M3 4h18v16H3z', 'M3 10h18', 'M9 10v10'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'm21 21-4.3-4.3'],
  tag: ['M3 12V4h8l10 10-8 8z', 'M7.5 8.5v.01'],
  palette: ['M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a4 4 0 0 0 4-4c0-5-4.5-8-9-8z', 'M7.5 11v.01', 'M10.5 7.5v.01', 'M15 8v.01'],
  chart: ['M4 20V10', 'M10 20V4', 'M16 20v-8', 'M22 20H2'],
  users: ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M2 21c0-3.5 3-6 7-6s7 2.5 7 6', 'M17 4a4 4 0 0 1 0 7', 'M22 21c0-3-2-5-5-5.7'],
  mail: ['M3 5h18v14H3z', 'm3 7 9 7 9-7'],
  shield: ['M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6z'],
  undo: ['M9 14 4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
  redo: ['M15 14l5-5-5-5', 'M20 9H10a6 6 0 0 0 0 12h3'],
  eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  upload: ['M12 16V4', 'm7 9 5-5 5 5', 'M4 20h16'],
  download: ['M12 4v12', 'm7 11 5 5 5-5', 'M4 20h16'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  copy: ['M8 8h12v12H8z', 'M16 8V4H4v12h4'],
  up: ['m6 15 6-6 6 6'],
  down: ['m6 9 6 6 6-6'],
  chevron: ['m9 6 6 6-6 6'],
  grip: { sw: 3, p: ['M9 6v.01', 'M9 12v.01', 'M9 18v.01', 'M15 6v.01', 'M15 12v.01', 'M15 18v.01'] },
  check: ['m5 12 5 5 9-10'],
  alert: ['M12 3 2 20h20z', 'M12 10v5', 'M12 18v.01'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  moon: ['M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'],
  logout: ['M9 4H5v16h4', 'M16 8l4 4-4 4', 'M20 12H9'],
  refresh: ['M20 11a8 8 0 0 0-14-4L4 9', 'M4 4v5h5', 'M4 13a8 8 0 0 0 14 4l2-2', 'M20 20v-5h-5'],
  external: ['M14 4h6v6', 'M20 4 10 14', 'M18 14v6H4V6h6'],
  globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3c3 3 3 15 0 18', 'M12 3c-3 3-3 15 0 18'],
  file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
  lock: ['M6 11h12v10H6z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  edit: ['M4 20l1-4L16 5l3 3L8 19z'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6v.01', 'M3 12v.01', 'M3 18v.01'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19 12l2-1-2-4-2 .5-1.5-1L15 4h-4l-.5 2.5-1.5 1L7 7l-2 4 2 1v2l-2 1 2 4 2-.5 1.5 1L11 20h4l.5-2.5 1.5-1 2 .5 2-4-2-1z'],
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Names of the available icons (views may pass any of them as `meta.icon`). */
export const ICON_NAMES = Object.keys(ICONS);

/**
 * @param {string} name
 * @param {{size?: number, label?: string, flip?: boolean}} [opts] label makes the icon announced; flip mirrors it in RTL
 * @returns {SVGSVGElement}
 */
export function icon(name, { size = 18, label = '', flip = false } = {}) {
  const def = ICONS[name] || ICONS.info;
  const paths = Array.isArray(def) ? def : def.p;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(Array.isArray(def) ? 1.75 : def.sw));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', flip ? 'icon icon--flip' : 'icon');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  }
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

/**
 * The Keystone mark, exactly as in BRIEF-COMMON.md (same path, rect, viewBox and colours), on the ink tile.
 * @param {{size?: number}} [opts] rendered size of the mark; the tile is larger
 */
export function keystone({ size = 28 } = {}) {
  const tile = document.createElement('span');
  tile.className = 'keystone';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Ahmed Alashwal');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M8 43 24 5l16 38');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', '#F2F5FA');
  path.setAttribute('stroke-width', '4.2');
  path.setAttribute('stroke-linejoin', 'miter');
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '19');
  rect.setAttribute('y', '26');
  rect.setAttribute('width', '10');
  rect.setAttribute('height', '10');
  rect.setAttribute('fill', '#2F5FD0');
  svg.append(path, rect);
  tile.append(svg);
  return tile;
}
