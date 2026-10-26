/* Cobalt Cinema - hero: kinetic variable-font headline + WebGL domain-warped line field.
 * Classic script. Everything here is created once (one canvas context, one rAF loop, one observer set);
 * app.js only calls the small API on window.CineHero when the content or the language changes. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var heroEl = doc.getElementById('top'), h1 = doc.getElementById('h1'), cv = doc.getElementById('gl');
  if (!heroEl || !h1 || !cv || !window.OPT) return;
  var OPT = window.OPT;
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var isAr = function () { return OPT.lang === 'ar'; };
  var isRtl = function () { return root.dir === 'rtl'; };
  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var ready = false, heroScroll = 0, builtKey = '';
  var heroWords = [];
  var ptr = { x: -9999, y: -9999, t: -1e9 };
  var act = 0;

  /* ---------- palette (CSS tokens drive the shader) ---------- */
  var pal = { bg: [0.0196, 0.0275, 0.051], cob: [0.184, 0.373, 0.816], brt: [0.431, 0.584, 0.941] };
  function parseHex(s, fb) {
    var m = /^#([0-9a-f]{3,8})$/i.exec(String(s || '').trim());
    if (!m) return fb;
    var h = m[1];
    if (h.length === 3 || h.length === 4) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (h.length < 6) return fb;
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }
  function readPalette() {
    var cs = window.getComputedStyle(root);
    pal.bg = parseHex(cs.getPropertyValue('--bg'), pal.bg);
    pal.cob = parseHex(cs.getPropertyValue('--c'), pal.cob);
    pal.brt = parseHex(cs.getPropertyValue('--c2'), pal.brt);
  }

  /* ---------- kinetic headline ---------- */
  function wFor(t) { return isAr() ? Math.round(230 + 440 * t) : Math.round(250 + 550 * t); }
  function applyWord(o, t) {
    o.inner.style.fontVariationSettings = isAr()
      ? "'wght' " + wFor(t)
      : "'wght' " + wFor(t) + ", 'wdth' " + Math.round(100 + (o.wEnd - 100) * t);
    o.applied = t;
  }
  function setTitle(text) {
    var key = OPT.lang + '|' + text;
    if (key === builtKey) return;
    builtKey = key;
    h1.textContent = '';
    heroWords = [];
    String(text || '').split(/\s+/).filter(Boolean).forEach(function (w, i, a) {
      var box = el('span', 'hw'), inner = el('span', 'hw-i', w);
      inner.style.setProperty('--i', String(i));
      box.appendChild(inner); h1.appendChild(box);
      if (i < a.length - 1) h1.appendChild(doc.createTextNode(' '));
      heroWords.push({ box: box, inner: inner, cur: 0.55, applied: -1, wEnd: 100, cx: 0, cy: 0 });
    });
    if (ready) {
      heroWords.forEach(function (o) { o.inner.style.transition = 'none'; o.inner.style.transform = 'translateY(112%)'; });
      void h1.offsetWidth;
      heroWords.forEach(function (o) { o.inner.style.transition = ''; o.inner.style.transform = ''; });
      fit();
    }
  }
  function measure() {
    var ar = isAr();
    heroWords.forEach(function (o) {
      var inner = o.inner, fs = parseFloat(getComputedStyle(inner).fontSize) || 16;
      var m = function (t, wd) {
        inner.style.fontVariationSettings = ar ? "'wght' " + wFor(t) : "'wght' " + wFor(t) + ", 'wdth' " + wd;
        return inner.getBoundingClientRect().width;
      };
      var w0 = m(0, 100), max = w0;
      if (!ar) {
        var wh = m(1, 100), wn = m(1, 75);
        o.wEnd = wh - wn > 0.5 ? clamp(75 + 25 * (w0 - wn) / (wh - wn), 75, 100) : 100;
      } else o.wEnd = 100;
      for (var k = 1; k <= 4; k++) { var t = k / 4; max = Math.max(max, m(t, 100 + (o.wEnd - 100) * t)); }
      o.box.style.width = Math.ceil(max + fs * 0.06 + 1) + 'px';
      applyWord(o, o.cur);
    });
  }
  /* long headlines: shrink the whole title by length, then until the widest word fits the column */
  function fit() {
    var inner = heroEl.querySelector('.hero-in');
    var hs = clamp(Math.sqrt(36 / Math.max(h1.textContent.length, 1)), 0.3, 1);
    h1.style.setProperty('--hs', hs.toFixed(3));
    h1.style.maxWidth = hs < 0.999 ? 'none' : '';
    measure();
    if (!inner) return;
    var cs = getComputedStyle(inner);
    var avail = inner.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    for (var k = 0; k < 3 && avail > 0; k++) {
      var maxW = 0;
      heroWords.forEach(function (o) { maxW = Math.max(maxW, o.box.offsetWidth); });
      if (maxW <= avail) break;
      hs = Math.max(0.08, hs * avail / maxW * 0.97);
      h1.style.setProperty('--hs', hs.toFixed(3));
      measure();
    }
  }
  function wordsTick(now, dt) {
    var time = now / 1000, i, o, r;
    var has = now - ptr.t < 3000;
    act += ((has ? 1 : 0) - act) * (1 - Math.exp(-dt * 3));
    var sig = Math.max(240, root.clientWidth * 0.2);
    for (i = 0; i < heroWords.length; i++) {
      o = heroWords[i];
      r = o.box.getBoundingClientRect();
      o.cx = r.left + r.width / 2; o.cy = r.top + r.height / 2;
    }
    for (i = 0; i < heroWords.length; i++) {
      o = heroWords[i];
      var dx = ptr.x - o.cx, dy = (ptr.y - o.cy) * 1.5;
      var k = Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig));
      var wave = 0.5 + 0.42 * Math.sin(time * 0.85 - i * 0.95);
      var target = wave + (0.1 + 0.9 * k - wave) * act;
      target *= 1 - 0.9 * heroScroll;
      o.cur += (target - o.cur) * (1 - Math.exp(-dt * 7));
      if (Math.abs(o.cur - o.applied) > 0.003) applyWord(o, o.cur);
    }
  }
  doc.addEventListener('pointermove', function (e) {
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = performance.now();
  }, { passive: true });
  doc.addEventListener('pointerout', function (e) { if (!e.relatedTarget) ptr.t = -1e9; });

  /* ---------- WebGL domain-warped line field (one context for the life of the page) ---------- */
  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
    'uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse; uniform vec2 uCore; uniform float uScale; uniform float uAct;',
    'uniform vec3 uBg; uniform vec3 uCob; uniform vec3 uBrt;',
    '#ifdef DER', 'float wd(float v){ return fwidth(v); }', '#else', 'float wd(float v){ return 0.08; }', '#endif',
    'float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    ' return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }',
    'float segd(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }',
    'float coreD(vec2 q){ vec2 A = vec2(-0.667, -0.792), B = vec2(0.0, 0.792), C = vec2(0.667, -0.792); return min(segd(q, A, B), segd(q, B, C)) - 0.0875; }',
    'float sqD(vec2 q){ vec2 d = abs(q - vec2(0.0, -0.292)) - vec2(0.208); return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }',
    'void main(){',
    ' vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; float t = uTime;',
    ' vec2 q = (p - uCore) / uScale; float dS = coreD(q) * uScale; float dQ = sqD(q) * uScale; float dC = min(dS, dQ);',
    ' vec2 dm = p - uMouse; float cg = exp(-dot(dm, dm) * 9.0) * uAct;',
    ' vec2 x = p * 2.0 - dm * cg * 0.8;',
    ' vec2 w1 = vec2(fbm(x + vec2(0.0, t * 0.10)), fbm(x + vec2(5.2, 1.3) - t * 0.08));',
    ' vec2 w2 = vec2(fbm(x + 2.4 * w1 + vec2(1.7, 9.2) + t * 0.06), fbm(x + 2.4 * w1 + vec2(8.3, 2.8) - t * 0.05));',
    ' float f = fbm(x + 2.4 * w2);',
    ' f += 1.5 * exp(-max(dC, 0.0) * 5.0); f += 0.45 * cg;',
    ' float v = f * 15.0; float s = abs(fract(v + 0.5) - 0.5); float ln = 1.0 - smoothstep(0.35, 1.3, s / max(wd(v), 0.001));',
    ' float v2 = f * 3.75; float s2 = abs(fract(v2 + 0.5) - 0.5); float ln2 = 1.0 - smoothstep(0.6, 2.0, s2 / max(wd(v2), 0.001));',
    ' float vig = smoothstep(1.25, 0.15, length(p));',
    ' vec3 bg = uBg, cob = uCob, brt = uBrt;',
    ' vec3 col = bg + cob * 0.11 * exp(-length(p - uCore) * 2.0);',
    ' col += mix(cob, brt, clamp(cg * 1.3 + ln2 * 0.35, 0.0, 1.0)) * (ln * 0.34 + ln2 * 0.42) * (0.5 + 1.6 * cg) * (0.35 + 0.65 * vig);',
    ' float aa = 1.5 / uRes.y;',
    ' float inside = 1.0 - smoothstep(-aa, aa, dS); col = mix(col, bg * 1.4 + cob * 0.05, inside * 0.92);',
    ' float edge = 1.0 - smoothstep(0.0, aa * 1.8, abs(dS)); float halo = exp(-max(dS, 0.0) * 38.0);',
    ' col += brt * edge * 0.95 + cob * halo * 0.3 * (0.85 + 0.15 * sin(t * 0.9));',
    ' float sq = 1.0 - smoothstep(-aa, aa, dQ); col = mix(col, cob * 1.05, sq); col += cob * exp(-max(dQ, 0.0) * 30.0) * 0.45 * (1.0 - sq);',
    ' col += (hash(gl_FragCoord.xy + t) - 0.5) / 200.0;',
    ' gl_FragColor = vec4(col, 1.0); }'
  ].join('\n');

  var glx = null, glFail = false, glScale = 0.7, glFrames = 0, dtAvg = 0.016;
  var mouse = { x: 0, y: 0 }, glTime = 0, glU = {};
  function initGL() {
    if (glx || glFail) return;
    var gl = null;
    try { gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false }); } catch (e) { gl = null; }
    if (!gl) { glFail = true; return; }
    var ext = gl.getExtension('OES_standard_derivatives');
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }
    var vs = sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }');
    var fs = sh(gl.FRAGMENT_SHADER, (ext ? '#extension GL_OES_standard_derivatives : enable\n#define DER 1\n' : '') + FRAG);
    if (!vs || !fs) { glFail = true; return; }
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { glFail = true; return; }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uTime', 'uMouse', 'uCore', 'uScale', 'uAct', 'uBg', 'uCob', 'uBrt'].forEach(function (n) { glU[n] = gl.getUniformLocation(prog, n); });
    glx = gl;
    glSize(true);
    root.classList.add('gl-on');
  }
  function glSize(force) {
    if (!glx) return;
    var r = heroEl.getBoundingClientRect();
    /* a very tall hero (huge copy) must not allocate a huge canvas: cap the pixel count */
    var sc = glScale * Math.min(1, Math.sqrt(1.5e6 / Math.max(1, r.width * r.height * glScale * glScale)));
    var w = Math.max(2, Math.round(r.width * sc)), h = Math.max(2, Math.round(r.height * sc));
    if (force || cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; glx.viewport(0, 0, w, h); }
  }
  function glFrame(now, dt) {
    var r = heroEl.getBoundingClientRect();
    var aspect = r.width / Math.max(1, r.height), dir = isRtl() ? -1 : 1;
    var core, scale;
    if (aspect >= 1) { core = [dir * aspect * 0.23, 0.05]; scale = 0.26; }
    else { core = [0, 0.19]; scale = Math.min(0.22, 0.42 * aspect); }
    var has = now - ptr.t < 3000;
    var tx, ty;
    if (has) { tx = (ptr.x - r.left - r.width / 2) / r.height; ty = -(ptr.y - r.top - r.height / 2) / r.height; }
    else { var tt = now / 1000; tx = core[0] + Math.cos(tt * 0.45) * 0.32; ty = core[1] + Math.sin(tt * 0.31) * 0.2; }
    mouse.x += (tx - mouse.x) * (1 - Math.exp(-dt * 6)); mouse.y += (ty - mouse.y) * (1 - Math.exp(-dt * 6));
    glTime += dt;
    glx.uniform2f(glU.uRes, cv.width, cv.height);
    glx.uniform1f(glU.uTime, glTime);
    glx.uniform2f(glU.uMouse, mouse.x, mouse.y);
    glx.uniform2f(glU.uCore, core[0], core[1]);
    glx.uniform1f(glU.uScale, scale);
    glx.uniform1f(glU.uAct, has ? 1 : 0.55);
    glx.uniform3f(glU.uBg, pal.bg[0], pal.bg[1], pal.bg[2]);
    glx.uniform3f(glU.uCob, pal.cob[0], pal.cob[1], pal.cob[2]);
    glx.uniform3f(glU.uBrt, pal.brt[0], pal.brt[1], pal.brt[2]);
    glx.drawArrays(glx.TRIANGLES, 0, 3);
    dtAvg = dtAvg * 0.94 + dt * 0.06;
    if (++glFrames % 90 === 0 && dtAvg > 0.027 && glScale > 0.42) { glScale = Math.max(0.42, glScale * 0.82); glSize(); }
  }
  /* a lost context is restored by the browser: rebuild the program on the same canvas, no second context */
  cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); glx = null; root.classList.remove('gl-on'); });
  cv.addEventListener('webglcontextrestored', function () { if (!RM.matches) { initGL(); drawStill(); } });

  /* ---------- loop ---------- */
  var heroRaf = 0, heroVis = false, lastT = 0;
  function heroFrame(now) {
    heroRaf = requestAnimationFrame(heroFrame);
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    wordsTick(now, dt);
    if (glx) glFrame(now, dt);
  }
  function start() {
    if (heroRaf || !heroVis || RM.matches || doc.hidden || !ready) return;
    lastT = performance.now();
    heroRaf = requestAnimationFrame(heroFrame);
  }
  function stop() { if (heroRaf) cancelAnimationFrame(heroRaf); heroRaf = 0; }
  function drawStill() { if (glx && !heroRaf) { lastT = performance.now(); glFrame(lastT, 0.016); } }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { heroVis = es[0].isIntersecting; if (heroVis) start(); else stop(); }).observe(heroEl);
  } else heroVis = true;
  if ('ResizeObserver' in window) new ResizeObserver(function () { glSize(); }).observe(heroEl);
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); else start(); });

  function onMotionPref() {
    stop();
    if (RM.matches) {
      heroWords.forEach(function (o) { o.cur = 0.6; applyWord(o, 0.6); });
      root.classList.remove('gl-on');
    } else {
      initGL();
      if (glx) root.classList.add('gl-on');
      start();
    }
  }
  if (RM.addEventListener) RM.addEventListener('change', onMotionPref);

  window.CineHero = {
    setTitle: setTitle,
    measure: fit,
    palette: readPalette,
    setScroll: function (p) { heroScroll = p; },
    /* called once, after the fonts are in */
    setReady: function () {
      ready = true;
      readPalette();
      fit();
      if (RM.matches) heroWords.forEach(function (o) { o.cur = 0.6; applyWord(o, 0.6); });
      else { initGL(); start(); }
    },
    start: start,
    stop: stop
  };
})();
