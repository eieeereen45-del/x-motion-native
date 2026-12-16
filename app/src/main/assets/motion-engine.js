(function () {
  'use strict';

  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => (a === b ? 0 : clamp((v - a) / (b - a)));
  const remap = (inA, inB, outA, outB, v) => lerp(outA, outB, invLerp(inA, inB, v));

  // =========================================================================
  // 1) منحنيات Cubic Bezier الحقيقية (Newton-Raphson + Bisection)
  // =========================================================================
  function cubicBezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sampleX = u => ((ax * u + bx) * u + cx) * u;
    const sampleY = u => ((ay * u + by) * u + cy) * u;
    const sampleDerivX = u => (3 * ax * u + 2 * bx) * u + cx;

    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let u = x;
      for (let i = 0; i < 6; i++) {
        const err = sampleX(u) - x;
        if (Math.abs(err) < 1e-5) return sampleY(u);
        const d = sampleDerivX(u);
        if (Math.abs(d) < 1e-6) break;
        u -= err / d;
      }
      let lo = 0, hi = 1;
      u = x;
      for (let i = 0; i < 12; i++) {
        const sx = sampleX(u);
        if (Math.abs(sx - x) < 1e-5) break;
        if (sx < x) lo = u; else hi = u;
        u = (lo + hi) * 0.5;
      }
      return sampleY(u);
    };
  }

  const EASE_LIB = {
    linear: x => clamp(x),
    in: cubicBezier(0.42, 0, 1, 1),
    out: cubicBezier(0, 0, 0.2, 1),
    inOut: cubicBezier(0.42, 0, 0.58, 1),
    aeSmooth: cubicBezier(0.33, 0, 0.15, 1),
    snappy: cubicBezier(0.16, 1, 0.3, 1),
    whip: cubicBezier(0.76, 0, 0.24, 1),
    swift: cubicBezier(0.22, 1, 0.36, 1),
    anticipate: cubicBezier(0.36, -0.35, 0.2, 1.2),
    expoOut: x => { const k = clamp(x); return k === 1 ? 1 : 1 - Math.pow(2, -10 * k); },
    expoIn: x => { const k = clamp(x); return k === 0 ? 0 : Math.pow(2, 10 * k - 10); },
    expoInOut: x => {
      const k = clamp(x);
      if (k === 0 || k === 1) return k;
      return k < 0.5 ? Math.pow(2, 20 * k - 10) / 2 : (2 - Math.pow(2, -20 * k + 10)) / 2;
    },
    quintInOut: x => { const k = clamp(x); return k < 0.5 ? 16 * k * k * k * k * k : 1 - Math.pow(-2 * k + 2, 5) / 2; },
    backOut: x => { const k = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); },
    backIn: x => { const k = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return c3 * k * k * k - c1 * k * k; },
    elastic: x => {
      const k = clamp(x);
      if (k === 0 || k === 1) return k;
      return Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    },
    bounceOut: x => {
      let k = clamp(x);
      const n1 = 7.5625, d1 = 2.75;
      if (k < 1 / d1) return n1 * k * k;
      if (k < 2 / d1) return n1 * (k -= 1.5 / d1) * k + 0.75;
      if (k < 2.5 / d1) return n1 * (k -= 2.25 / d1) * k + 0.9375;
      return n1 * (k -= 2.625 / d1) * k + 0.984375;
    }
  };

  // =========================================================================
  // 2) فيزياء النابض التحليلية (Deterministic Spring)
  // =========================================================================
  function spring(elapsed, opts = {}) {
    if (elapsed <= 0) return 0;
    const k = opts.stiffness || 220;
    const c = opts.damping || 18;
    const m = opts.mass || 1;
    const v0 = opts.velocity || 0;

    const w0 = Math.sqrt(k / m);
    const zeta = c / (2 * Math.sqrt(k * m));
    const t = elapsed;

    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      const env = Math.exp(-zeta * w0 * t);
      const val = 1 - env * (Math.cos(wd * t) + ((zeta * w0 - v0) / wd) * Math.sin(wd * t));
      return Math.abs(1 - val) < 0.0004 && t > 1.5 ? 1 : val;
    } else if (Math.abs(zeta - 1) < 1e-4) {
      const env = Math.exp(-w0 * t);
      return 1 - env * (1 + (w0 - v0) * t);
    } else {
      const s = Math.sqrt(zeta * zeta - 1);
      const r1 = -w0 * (zeta - s);
      const r2 = -w0 * (zeta + s);
      const c2 = (r1 + v0) / (r1 - r2);
      const c1 = 1 - c2;
      return 1 - (c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t));
    }
  }

  // =========================================================================
  // 3) محرك الألوان والمفاتيح (Keyframes Engine)
  // =========================================================================
  function hexToRgb(hex) {
    const clean = String(hex).replace('#', '').trim();
    const n = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function lerpColor(c1, c2, f) {
    const a = Array.isArray(c1) ? c1 : hexToRgb(c1);
    const b = Array.isArray(c2) ? c2 : hexToRgb(c2);
    const k = clamp(f);
    return `rgb(${Math.round(lerp(a[0], b[0], k))},${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))})`;
  }

  function interpValue(a, b, f) {
    if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, f);
    if (typeof a === 'string' && a.startsWith('#') && typeof b === 'string' && b.startsWith('#')) {
      return lerpColor(a, b, f);
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.map((v, i) => lerp(v, b[i] !== undefined ? b[i] : v, f));
    }
    return f < 0.5 ? a : b;
  }

  function kf(t, keys) {
    if (!keys || !keys.length) return 0;
    if (t <= keys[0].t) return keys[0].v;
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.v;
    for (let i = 0; i < keys.length - 1; i++) {
      const k0 = keys[i], k1 = keys[i + 1];
      if (t >= k0.t && t <= k1.t) {
        const raw = (t - k0.t) / Math.max(1e-5, k1.t - k0.t);
        const ef = typeof k1.ease === 'function' ? k1.ease : (EASE_LIB[k1.ease] || EASE_LIB.aeSmooth);
        return interpValue(k0.v, k1.v, ef(raw));
      }
    }
    return last.v;
  }

  // =========================================================================
  // 4) عشوائية وضوضاء ثابتة (Deterministic Random & 2D Value Noise)
  // =========================================================================
  function rand(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function noise(x, y = 0) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const h = (a, b) => rand(a * 57.0 + b * 113.0);
    const n00 = h(xi, yi), n10 = h(xi + 1, yi);
    const n01 = h(xi, yi + 1), n11 = h(xi + 1, yi + 1);
    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 2 - 1;
  }

  function shake(t, intensity = 10, freq = 18, seed = 1) {
    return {
      x: noise(t * freq, seed * 13.7) * intensity,
      y: noise(t * freq, seed * 29.3 + 7.1) * intensity,
      rot: noise(t * freq * 0.7, seed * 41.9) * (intensity * 0.008)
    };
  }

  // =========================================================================
  // 5) مخزن الطبقات الخلفية والأقنعة (Offscreen Layer Pool & Track Mattes)
  // =========================================================================
  const layerPool = new Map();

  function layer(id, w, h, clear = true) {
    const cw = Math.max(2, Math.round(w));
    const ch = Math.max(2, Math.round(h));
    let item = layerPool.get(id);
    if (!item) {
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      item = { canvas: c, ctx: c.getContext('2d') };
      layerPool.set(id, item);
    } else if (item.canvas.width !== cw || item.canvas.height !== ch) {
      item.canvas.width = cw; item.canvas.height = ch;
    }
    if (clear) {
      item.ctx.setTransform(1, 0, 0, 1, 0, 0);
      item.ctx.globalAlpha = 1;
      item.ctx.globalCompositeOperation = 'source-over';
      item.ctx.clearRect(0, 0, cw, ch);
    }
    return item;
  }

  // قناع Track Matte حقيقي (alpha أو alphaInv)
  function matte(targetCtx, contentFn, maskFn, mode = 'alpha', w = null, h = null) {
    const W = w || targetCtx.canvas.width;
    const H = h || targetCtx.canvas.height;
    const Lc = layer('__xm_matte_content', W, H, true);
    const Lm = layer('__xm_matte_mask', W, H, true);

    Lc.ctx.save(); contentFn(Lc.ctx, W, H); Lc.ctx.restore();
    Lm.ctx.save(); maskFn(Lm.ctx, W, H); Lm.ctx.restore();

    Lc.ctx.save();
    Lc.ctx.globalCompositeOperation = mode === 'alphaInv' ? 'destination-out' : 'destination-in';
    Lc.ctx.drawImage(Lm.canvas, 0, 0);
    Lc.ctx.restore();

    targetCtx.drawImage(Lc.canvas, 0, 0);
  }

  // =========================================================================
  // 6) رسم القطع المتقدم 1:1 (مع دعم القص، التمدد، الإمالة، التلوين، والتوهج)
  // =========================================================================
  function getClipBounds(c, W, H) {
    const el = (c._chroma && c._chroma.canvas) ? c._chroma.canvas : c._el;
    const iw = el ? (el.videoWidth || el.naturalWidth || el.width || 100) : 100;
    const ih = el ? (el.videoHeight || el.naturalHeight || el.height || 100) : 100;
    const fit = Math.min((W * 0.7) / iw, (H * 0.7) / ih, 1);
    const cr = c.crop || { l: 0, t: 0, r: 1, b: 1 };
    const dw = (c._baseW > 0 ? c._baseW : iw * fit) * c.scale;
  const dh = (c._baseH > 0 ? c._baseH : ih * fit) * c.scale;
    return {
      el, iw, ih, fit, dw, dh,
      sx: cr.l * iw, sy: cr.t * ih,
      sw: Math.max(1, (cr.r - cr.l) * iw),
      sh: Math.max(1, (cr.b - cr.t) * ih),
      visW: (cr.r - cr.l) * dw,
      visH: (cr.b - cr.t) * dh,
      left: c.x - dw / 2 + cr.l * dw,
      right: c.x - dw / 2 + cr.r * dw,
      top: c.y - dh / 2 + cr.t * dh,
      bottom: c.y - dh / 2 + cr.b * dh
    };
  }

  function groupBounds(list, W, H) {
    const arr = (list || []).filter(Boolean).map(c => ({ c, ...getClipBounds(c, W, H) }));
    if (!arr.length) return { minX: W / 2, maxX: W / 2, minY: H / 2, maxY: H / 2, cx: W / 2, cy: H / 2, w: 100, h: 100, items: [] };
    const minX = Math.min(...arr.map(b => b.left));
    const maxX = Math.max(...arr.map(b => b.right));
    const minY = Math.min(...arr.map(b => b.top));
    const maxY = Math.max(...arr.map(b => b.bottom));
    return {
      minX, maxX, minY, maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
      items: arr
    };
  }

  function drawClip(ctx, c, opts = {}) {
    if (!c) return;
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const b = getClipBounds(c, W, H);
    if (!b.el) return;
    if (b.el.tagName === 'IMG' && (!b.el.complete || !b.el.naturalWidth)) return;

    const x = opts.x !== undefined ? opts.x : c.x;
    const y = opts.y !== undefined ? opts.y : c.y;
    const rotDeg = opts.rot !== undefined ? opts.rot : (c.rot || 0);
    const sx = (opts.scaleX !== undefined ? opts.scaleX : 1) * (opts.scale !== undefined ? opts.scale : 1);
    const sy = (opts.scaleY !== undefined ? opts.scaleY : 1) * (opts.scale !== undefined ? opts.scale : 1);
    const alpha = opts.opacity !== undefined ? opts.opacity : 1;
    if (alpha <= 0.002 || Math.abs(sx) < 0.002 || Math.abs(sy) < 0.002) return;

    const dx = -b.dw / 2 + (c.crop ? c.crop.l * b.dw : 0);
    const dy = -b.dh / 2 + (c.crop ? c.crop.t * b.dh : 0);

    ctx.save();
    ctx.globalAlpha *= alpha;
    if (opts.blendMode) ctx.globalCompositeOperation = opts.blendMode;
    if (opts.blur > 0) ctx.filter = `blur(${opts.blur}px)`;
    if (opts.glowBlur > 0 && opts.glowColor) {
      ctx.shadowColor = opts.glowColor;
      ctx.shadowBlur = opts.glowBlur;
    }

    ctx.translate(x, y);
    if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
    if (opts.skewX || opts.skewY) ctx.transform(1, Math.tan((opts.skewY || 0) * Math.PI / 180), Math.tan((opts.skewX || 0) * Math.PI / 180), 1, 0, 0);
    ctx.scale(sx, sy);

    if (opts.tint) {
      const tw = Math.max(2, Math.ceil(b.visW));
      const th = Math.max(2, Math.ceil(b.visH));
      const L = layer('__xm_tint', tw, th, true);
      L.ctx.drawImage(b.el, b.sx, b.sy, b.sw, b.sh, 0, 0, tw, th);
      L.ctx.globalCompositeOperation = 'source-in';
      L.ctx.fillStyle = opts.tint;
      L.ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(L.canvas, dx, dy, b.visW, b.visH);
    } else {
      ctx.drawImage(b.el, b.sx, b.sy, b.sw, b.sh, dx, dy, b.visW, b.visH);
    }
    ctx.restore();
  }

  // =========================================================================
  // 7) محرك المسارات المتجهة (Trim Paths + Tapered Strokes) و Motion Blur
  // =========================================================================
  function sampleCubic(p0, p1, p2, p3, steps = 32) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, inv = 1 - u;
      pts.push({
        x: inv*inv*inv*p0.x + 3*inv*inv*u*p1.x + 3*inv*u*u*p2.x + u*u*u*p3.x,
        y: inv*inv*inv*p0.y + 3*inv*inv*u*p1.y + 3*inv*u*u*p2.y + u*u*u*p3.y
      });
    }
    return pts;
  }

  function trimPath(ctx, pts, start = 0, end = 1, opts = {}) {
    if (!pts || pts.length < 2) return;
    const s = clamp(Math.min(start, end)), e = clamp(Math.max(start, end));
    if (e - s <= 0.0005) return;

    const lens = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      lens.push(total);
    }
    if (total <= 0) return;

    const d0 = s * total, d1 = e * total;
    const sub = [];
    for (let i = 1; i < pts.length; i++) {
      const l0 = lens[i - 1], l1 = lens[i];
      if (l1 < d0 || l0 > d1) continue;
      const segLen = Math.max(1e-5, l1 - l0);
      const t0 = clamp((d0 - l0) / segLen), t1 = clamp((d1 - l0) / segLen);
      if (!sub.length) {
        sub.push({ x: lerp(pts[i - 1].x, pts[i].x, t0), y: lerp(pts[i - 1].y, pts[i].y, t0) });
      }
      sub.push({ x: lerp(pts[i - 1].x, pts[i].x, t1), y: lerp(pts[i - 1].y, pts[i].y, t1) });
    }
    if (sub.length < 2) return;

    ctx.save();
    ctx.lineCap = opts.cap || 'round';
    ctx.lineJoin = opts.join || 'round';
    if (opts.glowBlur > 0) {
      ctx.shadowColor = opts.glowColor || opts.color || '#FFFFFF';
      ctx.shadowBlur = opts.glowBlur;
    }

    if (opts.taper) {
      const baseW = opts.width || 6;
      for (let i = 1; i < sub.length; i++) {
        const f = i / (sub.length - 1);
        ctx.strokeStyle = typeof opts.color === 'function' ? opts.color(f) : (opts.color || '#FFFFFF');
        ctx.lineWidth = Math.max(0.8, baseW * (opts.taper === 'head' ? f : (opts.taper === 'tail' ? (1 - f) : Math.sin(f * Math.PI))));
        ctx.beginPath();
        ctx.moveTo(sub[i - 1].x, sub[i - 1].y);
        ctx.lineTo(sub[i].x, sub[i].y);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = opts.color || '#FFFFFF';
      ctx.lineWidth = opts.width || 6;
      ctx.beginPath();
      ctx.moveTo(sub[0].x, sub[0].y);
      for (let i = 1; i < sub.length; i++) ctx.lineTo(sub[i].x, sub[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ضبابية حركة حقيقية متعددة العينات (Multi-Sample Motion Blur)
  function motionBlur(ctx, t, samples, shutterSec, renderFn) {
    const n = Math.max(1, Math.min(12, Math.round(samples || 5)));
    if (n === 1 || shutterSec <= 0) {
      renderFn(ctx, t, 1);
      return;
    }
    for (let i = 0; i < n; i++) {
      const frac = i / (n - 1);
      const st = t - shutterSec * (1 - frac);
      ctx.save();
      ctx.globalAlpha *= (i === n - 1 ? 0.55 : (0.45 / (n - 1)));
      renderFn(ctx, st, frac);
      ctx.restore();
    }
  }

  // كاميرا افتراضية (Zoom / Pan / Rotate / Shake)
  function withCam(ctx, cam, fn) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    if (cam.rot) ctx.rotate((cam.rot * Math.PI) / 180);
    const z = cam.zoom !== undefined ? cam.zoom : 1;
    ctx.scale(z, z);
    ctx.translate(-W / 2 - (cam.x || 0), -H / 2 - (cam.y || 0));
    fn(ctx);
    ctx.restore();
  }

  // ضبط تلقائي لمدة القطع على التايملاين بدون تكرار
  const syncedKeys = new Set();
  function syncTimeline(totalDur, clipList, tag = 'auto') {
    const list = (clipList || []).filter(Boolean);
    const key = `${tag}_${totalDur.toFixed(2)}_${list.length}`;
    if (syncedKeys.has(key)) return;
    let changed = false;
    for (const c of list) {
      if (c.start !== 0) { c.start = 0; changed = true; }
      if (c.dur < totalDur) { c.dur = totalDur; changed = true; }
    }
    if (window.S && S.duration < totalDur + 0.8) { S.duration = totalDur + 0.8; changed = true; }
    syncedKeys.add(key);
    if (changed && typeof window.renderTimeline === 'function') {
      setTimeout(() => window.renderTimeline(), 0);
    }
  }

  // =========================================================================
  // 8) المحرك الصوتي الاستوديو المدمج (M.sfx — Web Audio API)
  // =========================================================================
  const sfxState = { ac: null, master: null, noiseBuf: null, lastT: -1, wasPlaying: false };

  function getAudio() {
    try {
      if (!sfxState.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        const ac = new AC();
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 16; comp.ratio.value = 6;
        const master = ac.createGain();
        master.gain.value = 0.80;
        master.connect(comp);
        comp.connect(ac.destination);
        sfxState.ac = ac;
        sfxState.master = master;

        const sr = ac.sampleRate;
        const buf = ac.createBuffer(1, sr * 2.0, sr);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
        sfxState.noiseBuf = buf;
      }
      if (sfxState.ac.state === 'suspended') sfxState.ac.resume().catch(() => {});
      return sfxState.ac;
    } catch (e) { return null; }
  }

  const SFX = {
    // يُستدعى تلقائياً كل إطار من key-scripts.js لتحديث نافذة المزامنة
    _frameStart(t, playing) {
      if (playing) {
        if (!sfxState.wasPlaying || t < sfxState.lastT) sfxState.lastT = t - 0.02;
        this._prevT = sfxState.lastT;
        this._curT = t;
        this._active = true;
      } else {
        this._active = false;
        sfxState.wasPlaying = false;
        sfxState.lastT = t;
      }
    },
    _frameEnd(t, playing) {
      if (playing) { sfxState.lastT = t; sfxState.wasPlaying = true; }
    },
    cue(cueTime, fn) {
      if (!this._active) return false;
      if (this._prevT < cueTime && this._curT >= cueTime && (this._curT - this._prevT) < 0.25) {
        try { fn(); } catch (e) {}
        return true;
      }
      return false;
    },
    pop(f0 = 320, f1 = 680, vol = 0.24, dur = 0.13) {
      const ac = getAudio(); if (!ac) return;
      const now = ac.currentTime, osc = ac.createOscillator(), g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + dur * 0.52);
      osc.frequency.exponentialRampToValueAtTime(f1 * 0.94, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g); g.connect(sfxState.master); osc.start(now); osc.stop(now + dur + 0.02);
    },
    click(freq = 1500, vol = 0.22, dur = 0.05) {
      const ac = getAudio(); if (!ac) return;
      const now = ac.currentTime, osc = ac.createOscillator(), g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.25, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g); g.connect(sfxState.master); osc.start(now); osc.stop(now + dur + 0.02);
    },
    whoosh(dur = 0.42, f0 = 300, fPeak = 2400, f1 = 420, vol = 0.24) {
      const ac = getAudio(); if (!ac || !sfxState.noiseBuf) return;
      const now = ac.currentTime, src = ac.createBufferSource(); src.buffer = sfxState.noiseBuf;
      const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.Q.value = 2.6;
      flt.frequency.setValueAtTime(f0, now);
      flt.frequency.exponentialRampToValueAtTime(fPeak, now + dur * 0.45);
      flt.frequency.exponentialRampToValueAtTime(f1, now + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(flt); flt.connect(g); g.connect(sfxState.master); src.start(now); src.stop(now + dur + 0.03);
    },
    impact(vol = 0.36, dur = 0.26) {
      const ac = getAudio(); if (!ac) return;
      const now = ac.currentTime, sub = ac.createOscillator(), g = ac.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(165, now);
      sub.frequency.exponentialRampToValueAtTime(46, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      sub.connect(g); g.connect(sfxState.master); sub.start(now); sub.stop(now + dur + 0.03);
    },
    chime(freqs = [880, 1318.5, 1760], vol = 0.11, dur = 0.48) {
      const ac = getAudio(); if (!ac) return;
      const now = ac.currentTime;
      freqs.forEach((f, i) => {
        const osc = ac.createOscillator(), g = ac.createGain();
        osc.type = 'sine'; const st = now + i * 0.02;
        osc.frequency.setValueAtTime(f, st);
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(vol / (i + 1), st + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        osc.connect(g); g.connect(sfxState.master); osc.start(st); osc.stop(st + dur + 0.04);
      });
    },
    chord(notes = [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5], vol = 0.075, dur = 1.2) {
      const ac = getAudio(); if (!ac) return;
      const now = ac.currentTime;
      notes.forEach((f, i) => {
        const osc = ac.createOscillator(), g = ac.createGain();
        osc.type = i < 2 ? 'triangle' : 'sine'; const st = now + i * 0.022;
        osc.frequency.setValueAtTime(f, st);
        g.gain.setValueAtTime(0.0001, st);
        g.gain.linearRampToValueAtTime(i === 0 ? vol * 1.4 : vol, st + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        osc.connect(g); g.connect(sfxState.master); osc.start(st); osc.stop(st + dur + 0.05);
      });
    },
    riser(dur = 0.7, f0 = 220, f1 = 1200, vol = 0.14) {
      const ac = getAudio(); if (!ac) return;
      const now = ac.currentTime, osc = ac.createOscillator(), g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + dur * 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g); g.connect(sfxState.master); osc.start(now); osc.stop(now + dur + 0.03);
    }
  };

  window.M = {
    version: '2.0-Pro',
    clamp, lerp, invLerp, remap,
    bezier: cubicBezier,
    ease: EASE_LIB,
    spring,
    kf,
    hexToRgb, lerpColor,
    rand, noise, shake,
    layer, matte,
    getClipBounds, groupBounds, drawClip,
    sampleCubic, trimPath,
    motionBlur, withCam,
    syncTimeline,
    sfx: SFX
  };
})();
