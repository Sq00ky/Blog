/*!
 * field.js: Apple Music style moving colours, sampled from an image.
 *
 * The image is shrunk to 128px and blurred; a WebGL shader swirls five
 * rotating, drifting copies of it into a slow colour field. Every
 * canvas[data-field] on the page (nav bar, page-top band) shows its own slice
 * of one viewport-sized field, so they line up seamlessly.
 *
 * - Settings come from data-* on this <script> (see _layouts/site.html).
 * - The blurred texture, animation time and derived colours are kept in
 *   sessionStorage, so the next page starts exactly where this one left off
 *   (no flash), and only fades when the image actually changes.
 * - Exposes the artwork's hue (--accent-h), average (--tint) and the field's
 *   average colour (--field-base) as CSS custom properties.
 * - prefers-reduced-motion: still image. No WebGL: flat --field-base colour.
 */
(() => {
  'use strict';
  const me = document.currentScript;
  if (!me || !me.dataset.src) return;
  const d = me.dataset;
  const num = (v, def) => (v === undefined || v === '' || isNaN(+v) ? def : +v);
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const OPT = {
    src: d.src,
    fallback: d.fallback || '',
    speed: reduceMotion ? 0 : num(d.speed, 1),
    saturation: num(d.saturation, 1.55),
    dim: num(d.dim, 0.16),
  };
  const TEX = 128;
  const KEY = 'field:v2:';
  const root = document.documentElement;
  const store = {
    get(k) { try { return JSON.parse(sessionStorage.getItem(KEY + k)); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} },
  };

  /* ---------------- artwork -> small blurred texture ---------------- */
  function blurRGBA(px, w, h, r, passes) {
    const n = w * h, a = new Float32Array(n * 3), b = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i*3] = px[i*4]; a[i*3+1] = px[i*4+1]; a[i*3+2] = px[i*4+2]; }
    // mirrored edges, matching the GL MIRRORED_REPEAT wrap
    const mir = (i, m) => { while (i < 0 || i >= m) i = i < 0 ? -i - 1 : 2 * m - i - 1; return i; };
    const k = 1 / (2 * r + 1);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < h; y++) { const row = y * w;
        for (let x = 0; x < w; x++) { let R = 0, G = 0, B = 0;
          for (let o = -r; o <= r; o++) { const j = (row + mir(x + o, w)) * 3; R += a[j]; G += a[j+1]; B += a[j+2]; }
          const q = (row + x) * 3; b[q] = R * k; b[q+1] = G * k; b[q+2] = B * k; } }
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) { let R = 0, G = 0, B = 0;
          for (let o = -r; o <= r; o++) { const j = (mir(y + o, h) * w + x) * 3; R += b[j]; G += b[j+1]; B += b[j+2]; }
          const q = (y * w + x) * 3; a[q] = R * k; a[q+1] = G * k; a[q+2] = B * k; } }
    }
    for (let i = 0; i < n; i++) { px[i*4] = a[i*3]; px[i*4+1] = a[i*3+1]; px[i*4+2] = a[i*3+2]; px[i*4+3] = 255; }
  }
  function stats(dt) {
    let R = 0, G = 0, B = 0;
    for (let i = 0; i < dt.length; i += 4) { R += dt[i]; G += dt[i+1]; B += dt[i+2]; }
    const n = dt.length / 4; R /= n; G /= n; B /= n;
    return { lum: (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255, avg: [R, G, B] };
  }
  function texCanvas() { const c = document.createElement('canvas'); c.width = c.height = TEX; return [c, c.getContext('2d', { willReadFrequently: true })]; }
  function prepImage(img, alreadyBlurred) {
    const [c, x] = texCanvas();
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(TEX / iw, TEX / ih), w = iw * s, h = ih * s;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, (TEX - w) / 2, (TEX - h) / 2, w, h);
    const id = x.getImageData(0, 0, TEX, TEX);          // throws on a non-CORS image
    if (!alreadyBlurred) { blurRGBA(id.data, TEX, TEX, 12, 3); x.putImageData(id, 0, 0); }
    return Object.assign({ canvas: c, data: id.data }, stats(id.data));
  }
  function prepSolid(css) {
    const [c, x] = texCanvas();
    x.fillStyle = css; x.fillRect(0, 0, TEX, TEX);
    return Object.assign({ canvas: c, data: x.getImageData(0, 0, TEX, TEX).data }, stats(x.getImageData(0, 0, 2, 2).data));
  }
  function loadImage(src) {
    return new Promise((res, rej) => {
      const i = new Image();
      if (!/^(data|blob):/.test(src)) i.crossOrigin = 'anonymous';
      i.decoding = 'async';
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('field: could not load ' + src));
      i.src = src;
    });
  }
  // dominant saturated hue of the artwork
  function accentHue(dt) {
    const bins = new Float32Array(36);
    for (let i = 0; i < dt.length; i += 16) {
      const r = dt[i] / 255, g = dt[i+1] / 255, b = dt[i+2] / 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, dd = max - min;
      if (dd < 0.06) continue;
      const s = dd / (1 - Math.abs(2 * l - 1));
      let h = max === r ? ((g - b) / dd) % 6 : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
      h = (h * 60 + 360) % 360;
      bins[Math.floor(h / 10) % 36] += s * s * Math.max(0, 1 - Math.abs(l - 0.5) * 1.4);
    }
    let best = -1, bi = 0;
    for (let k = 0; k < 36; k++) { const v = bins[(k + 35) % 36] * 0.5 + bins[k] + bins[(k + 1) % 36] * 0.5; if (v > best) { best = v; bi = k; } }
    return best > 0 ? bi * 10 + 5 : 225;
  }
  // approximate average of the graded field (pre-paint colour + browser theme colour)
  function fieldBase(prep) {
    let c = prep.avg.map(v => v / 255);
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    c = c.map(v => Math.min(1, Math.max(0, l + (v - l) * OPT.saturation)));
    c = c.map(v => v + (v * v * (3 - 2 * v) - v) * 0.22);
    const k = Math.min(1, 0.46 / Math.max(prep.lum, 0.02)) * (1 - OPT.dim) * 0.9;
    return `rgb(${c.map(v => Math.round(v * k * 255)).join(',')})`;
  }
  function applyVars(prep) {
    const v = { h: accentHue(prep.data), tint: `rgb(${prep.avg.map(Math.round).join(',')})`, base: fieldBase(prep) };
    root.style.setProperty('--accent-h', v.h);
    root.style.setProperty('--tint', v.tint);
    root.style.setProperty('--field-base', v.base);
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.content = v.base;
    store.set('vars', v);
  }

  /* ---------------- WebGL ---------------- */
  const VS = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uFrom; uniform sampler2D uTo; uniform float uMix; uniform float uTime;
uniform vec2 uView; uniform vec2 uShift; uniform float uLumFrom; uniform float uLumTo;
uniform float uSat; uniform float uDim;
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }
vec3 tap(sampler2D t, vec2 p, vec2 c, float sc, float a, vec2 off){ return texture2D(t, rot(p - c, a) * (0.5 / sc) + 0.5 + off).rgb; }
float blob(vec2 p, vec2 c, float r){ return 1.0 - smoothstep(0.0, r, length(p - c)); }
vec3 scene(sampler2D t, vec2 p, float T){
  vec2 w = p;
  w += 0.10 * vec2(sin(1.6*w.y + 0.23*T), sin(1.4*w.x - 0.19*T));
  w += 0.05 * vec2(sin(2.9*w.y - 0.31*T + 1.7), sin(2.5*w.x + 0.27*T + 0.6));
  vec3 col = tap(t, w, vec2(0.0), 1.6, 0.045*T, vec2(0.0));
  vec2 c1 = vec2(-0.75, 0.45) + vec2(0.30*sin(0.11*T), 0.22*cos(0.13*T));
  vec2 c2 = vec2( 0.80,-0.40) + vec2(0.28*cos(0.09*T + 1.0), 0.25*sin(0.12*T));
  vec2 c3 = vec2( 0.15, 0.70) + vec2(0.35*sin(0.07*T + 2.0), 0.20*cos(0.10*T + 0.5));
  vec2 c4 = vec2(-0.20,-0.75) + vec2(0.30*cos(0.08*T + 3.0), 0.18*sin(0.14*T + 1.2));
  col = mix(col, tap(t, w, c1, 0.85, -0.070*T + 1.0, vec2( 0.18, 0.14)), 0.90*blob(w, c1, 1.15));
  col = mix(col, tap(t, w, c2, 0.95,  0.060*T + 2.5, vec2(-0.20,-0.12)), 0.90*blob(w, c2, 1.20));
  col = mix(col, tap(t, w, c3, 0.70, -0.050*T + 4.0, vec2( 0.10,-0.24)), 0.80*blob(w, c3, 0.95));
  col = mix(col, tap(t, w, c4, 0.80,  0.055*T + 5.5, vec2(-0.16, 0.22)), 0.80*blob(w, c4, 1.00));
  return col;
}
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 fc = gl_FragCoord.xy + uShift;
  vec2 p = (2.0*fc - uView) / min(uView.x, uView.y);
  vec3 col = scene(uTo, p, uTime);
  if (uMix < 0.999) col = mix(scene(uFrom, p, uTime), col, uMix);
  float lum = mix(uLumFrom, uLumTo, uMix);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = clamp(mix(vec3(l), col, uSat), 0.0, 1.0);
  col = mix(col, col*col*(3.0 - 2.0*col), 0.22);
  col *= min(1.0, 0.46 / max(lum, 0.02)) * (1.0 - uDim);
  col *= 1.0 - 0.22 * smoothstep(0.5, 2.0, length(p));
  col += (hash(gl_FragCoord.xy + fract(uTime*7.0)*100.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

  function startGL(first) {
    const glc = document.createElement('canvas');
    const gl = glc.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uFrom', 'uTo', 'uMix', 'uTime', 'uView', 'uShift', 'uLumFrom', 'uLumTo', 'uSat', 'uDim'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
    gl.uniform1i(U.uFrom, 0); gl.uniform1i(U.uTo, 1);
    gl.uniform1f(U.uSat, OPT.saturation); gl.uniform1f(U.uDim, OPT.dim);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const mk = unit => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
    const up = (t, unit, src) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); };
    const tFrom = mk(0), tTo = mk(1);
    let from = first, to = first, mix = 1, trans = null;
    up(tFrom, 0, from.canvas); up(tTo, 1, to.canvas);
    const targets = [...document.querySelectorAll('canvas[data-field]')].map(c => ({ c, ctx: c.getContext('2d'), sig: '' }));
    let last = 0, lastDraw = 0;

    function frame(now) {
      requestAnimationFrame(frame);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
      T += dt * OPT.speed;
      if (trans) { const k = (now - trans) / 1400; if (k >= 1) { trans = null; mix = 1; } else mix = k < .5 ? 4*k*k*k : 1 - Math.pow(-2*k + 2, 3) / 2; }
      if (now - lastDraw < 1000 / 60 - 1) return;          // the motion is slow: 60 fps is plenty on 120+ Hz screens
      lastDraw = now;
      const vw = innerWidth, vh = innerHeight, s = Math.min(1, 1200 / Math.max(vw, vh));
      const jobs = [];
      for (const t of targets) {
        const r = t.c.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= vh) continue;   // off screen: skip
        const bw = Math.max(1, Math.round(r.width * s)), bh = Math.max(1, Math.round(r.height * s));
        const ox = r.left * s, oy = (vh - r.bottom) * s;
        const sig = `${bw}x${bh}|${ox.toFixed(1)},${oy.toFixed(1)}|${vw}x${vh}`;
        if (!OPT.speed && !trans && sig === t.sig) continue;                        // still image: redraw on layout change only
        if (t.c.width !== bw || t.c.height !== bh) { t.c.width = bw; t.c.height = bh; }
        jobs.push({ t, bw, bh, ox, oy, sig });
      }
      if (!jobs.length) return;
      const nw = Math.max(...jobs.map(j => j.bw)), nh = Math.max(...jobs.map(j => j.bh));
      if (glc.width < nw || glc.height < nh) { glc.width = Math.max(glc.width, nw); glc.height = Math.max(glc.height, nh); }
      const GH = glc.height;
      gl.uniform1f(U.uMix, mix); gl.uniform1f(U.uTime, T);
      gl.uniform2f(U.uView, vw * s, vh * s);
      gl.uniform1f(U.uLumFrom, from.lum); gl.uniform1f(U.uLumTo, to.lum);
      for (const j of jobs) {
        gl.viewport(0, GH - j.bh, j.bw, j.bh);
        gl.uniform2f(U.uShift, j.ox, j.oy - (GH - j.bh));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        j.t.ctx.drawImage(glc, 0, 0, j.bw, j.bh, 0, 0, j.bw, j.bh);
        j.t.sig = j.sig;
      }
    }
    requestAnimationFrame(frame);
    return prep => {
      if (trans && mix < 1) {           // mid-fade: bake the current blend so nothing pops
        const [c, x] = texCanvas();
        x.drawImage(from.canvas, 0, 0); x.globalAlpha = mix; x.drawImage(to.canvas, 0, 0);
        from = { canvas: c, lum: from.lum + (to.lum - from.lum) * mix };
      } else from = to;
      to = prep; mix = 0; trans = performance.now();
      up(tFrom, 0, from.canvas); up(tTo, 1, to.canvas);
    };
  }

  /* ---------------- boot ---------------- */
  let T;
  const t0 = store.get('time');
  T = t0 && isFinite(t0.T) ? t0.T + Math.min(86400, Math.max(0, (Date.now() - t0.at) / 1000)) * OPT.speed : 30 + Math.random() * 300;
  const saveTime = () => store.set('time', { T, at: Date.now() });
  addEventListener('pagehide', saveTime);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveTime(); });

  async function boot() {
    // start from the previous page's artwork (no flash), else from a neutral colour
    const cached = store.get('tex');
    let start = null;
    if (cached && cached.data) { try { start = prepImage(await loadImage(cached.data), true); } catch (e) { start = null; } }
    let push = null;
    try { push = startGL(start || prepSolid('#1f2d33')); } catch (e) { push = null; }
    if (!push) root.classList.add('no-gl');
    if (start && cached.src === OPT.src) return;            // same artwork as the last page: keep going

    let prep = null, used = OPT.src;
    try { prep = prepImage(await loadImage(OPT.src), false); }
    catch (e) {
      if (OPT.fallback && OPT.fallback !== OPT.src) {
        used = OPT.fallback;
        if (start && cached.src === used) return;
        try { prep = prepImage(await loadImage(used), false); } catch (e2) { prep = null; }
      }
    }
    if (!prep) return;
    applyVars(prep);
    if (push) push(prep);
    try { store.set('tex', { src: used, data: prep.canvas.toDataURL('image/jpeg', 0.92) }); } catch (e) {}
  }
  boot();
})();
