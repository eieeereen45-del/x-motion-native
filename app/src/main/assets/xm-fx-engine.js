/* === XM_FX Built-in Motion Graphics Engine (50 Moves · Arabic RTL Ready) === */
(function () {
  'use strict';

  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = x => 1 - Math.pow(1 - clamp(x), 3);
  const easeOutExpo = x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x)));
  const easeOutBack = x => {
    const c1 = 1.70158, c3 = c1 + 1, t = clamp(x) - 1;
    return 1 + c3 * t * t * t + c1 * t * t;
  };
  const easeInOut = x => {
    const t = clamp(x);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  const spring = x => {
    const t = clamp(x);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.exp(-7 * t) * Math.cos(t * 14);
  };

  function rr(ctx, x, y, w, h, r) {
    const cr = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + cr, y);
    ctx.arcTo(x + w, y, x + w, y + h, cr);
    ctx.arcTo(x + w, y + h, x, y + h, cr);
    ctx.arcTo(x, y + h, x, y, cr);
    ctx.arcTo(x, y, x + w, y, cr);
    ctx.closePath();
  }

  const FONT = "'Tajawal', 'Plus Jakarta Sans', 'Cairo', sans-serif";

  function fitFont(ctx, text, basePx, maxW, weight = 800) {
    let sz = Math.max(14, basePx);
    ctx.font = `${weight} ${Math.round(sz)}px ${FONT}`;
    const mw = ctx.measureText(String(text || '')).width;
    if (mw > maxW && mw > 0) {
      sz = Math.max(14, sz * (maxW / mw));
      ctx.font = `${weight} ${Math.round(sz)}px ${FONT}`;
    }
    return sz;
  }

  function getWords(c) {
    if (Array.isArray(c.words) && c.words.length) return c.words.map(String);
    const txt = String(c.text || c.title || c.headline || 'حركة موشن احترافية').trim();
    return txt.split(/\s+/).filter(Boolean);
  }

  function isAccent(c, idx) {
    if (Array.isArray(c.accent)) return c.accent.includes(idx);
    if (typeof c.accent === 'number') return c.accent === idx;
    return false;
  }

  function layoutRtlWords(ctx, words, cx, basePx, maxW, gapPx) {
    let sz = basePx;
    let widths = [];
    let totalW = 0;
    for (let pass = 0; pass < 2; pass++) {
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      widths = words.map(w => ctx.measureText(w).width);
      totalW = widths.reduce((a, b) => a + b, 0) + gapPx * Math.max(0, words.length - 1);
      if (totalW > maxW && totalW > 0) {
        sz = Math.max(14, sz * (maxW / totalW));
        gapPx *= 0.85;
      } else break;
    }
    const items = [];
    let curX = cx + totalW / 2;
    for (let i = 0; i < words.length; i++) {
      const ww = widths[i];
      items.push({ word: words[i], x: curX - ww / 2, w: ww, i });
      curX -= (ww + gapPx);
    }
    return { items, sz, totalW };
  }

  function run(ctx, w, h, lt, dur, rawCfg) {
    const c = Object.assign({
      move: 'caption', s: 0, text: 'x$ Motion Studio', size: 96,
      bg: '#F4EFE6', ink: '#1D1C21', acc: '#C66235', clay: '#1E6070',
      clearBg: true, step: 0.45, stagger: 0.16
    }, rawCfg || {});

    const D = Math.max(0.5, Number(dur) || 3);
    const t = Math.max(0, (Number(lt) || 0) - (Number(c.s) || 0));
    const p = clamp(t / D);
    const sc = Math.min(w, h) / 900;
    const basePx = Math.max(18, (Number(c.size) || 96) * sc * 0.92);
    const cx = w * 0.5, cy = h * 0.5;
    const maxW = w * 0.86;
    const words = getWords(c);
    const fullText = words.join(' ');

    ctx.save();
    if (c.clearBg !== false) {
      ctx.fillStyle = c.bg || '#F4EFE6';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';

    const mv = String(c.move || 'caption');

    // === 1) حركات النصوص والكلمات ===
    if (mv === 'caption') {
      const step = Math.max(0.18, Number(c.step) || 0.45);
      const activeIdx = Math.min(words.length - 1, Math.floor(t / step));
      const { items, sz } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      items.forEach(it => {
        const isOn = it.i === activeIdx;
        const k = isOn ? easeOutBack((t - it.i * step) / 0.25) : 1;
        if (isOn) {
          ctx.fillStyle = c.acc;
          rr(ctx, it.x - it.w / 2 - 12 * sc, cy - sz * 0.65, it.w + 24 * sc, sz * 1.3, 14 * sc);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(it.x, cy);
        ctx.scale(isOn ? lerp(0.92, 1.06, k) : 1, isOn ? lerp(0.92, 1.06, k) : 1);
        ctx.fillStyle = isOn ? '#FFFFFF' : (it.i < activeIdx ? c.ink : 'rgba(29,28,33,0.32)');
        ctx.fillText(it.word, 0, 0);
        ctx.restore();
      });
    } else if (mv === 'blurIn' || mv === 'focus') {
      const stg = Math.max(0.08, Number(c.stagger) || 0.2);
      const { items, sz } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      items.forEach(it => {
        const k = easeOutCubic((t - it.i * stg) / 0.55);
        ctx.save();
        ctx.globalAlpha = k;
        if ('filter' in ctx) ctx.filter = `blur(${((1 - k) * 14 * sc).toFixed(1)}px)`;
        ctx.translate(it.x, cy + (1 - k) * 18 * sc);
        const s0 = mv === 'focus' ? lerp(1.35, 1, k) : lerp(0.94, 1, k);
        ctx.scale(s0, s0);
        ctx.fillStyle = isAccent(c, it.i) ? c.acc : c.ink;
        ctx.fillText(it.word, 0, 0);
        ctx.restore();
      });
    } else if (mv === 'riseUp' || mv === 'scrollReveal') {
      const stg = Math.max(0.08, Number(c.stagger) || 0.16);
      const { items, sz } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      items.forEach(it => {
        const k = easeOutExpo((t - it.i * stg) / 0.55);
        ctx.save();
        ctx.beginPath();
        ctx.rect(it.x - it.w / 2 - 12, cy - sz * 0.85, it.w + 24, sz * 1.65);
        ctx.clip();
        ctx.globalAlpha = clamp(k * 1.4);
        ctx.fillStyle = isAccent(c, it.i) ? c.acc : c.ink;
        ctx.fillText(it.word, it.x, cy + (1 - k) * sz * 1.15);
        ctx.restore();
      });
    } else if (mv === 'wordDrop' || mv === 'rubberPop' || mv === 'joinSnap') {
      const stg = Math.max(0.08, Number(c.stagger) || 0.15);
      const { items, sz } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      items.forEach(it => {
        const u = (t - it.i * stg) / 0.58;
        const k = spring(u);
        ctx.save();
        ctx.globalAlpha = clamp(u * 4);
        let dx = 0, dy = 0, sx = 1, sy = 1;
        if (mv === 'wordDrop') { dy = -(1 - k) * 140 * sc; }
        else if (mv === 'rubberPop') { sx = lerp(0.3, 1, k); sy = lerp(1.4, 1, k); }
        else { dx = (it.i % 2 === 0 ? 1 : -1) * (1 - k) * 90 * sc; }
        ctx.translate(it.x + dx, cy + dy);
        ctx.scale(sx, sy);
        ctx.fillStyle = isAccent(c, it.i) ? c.acc : c.ink;
        ctx.fillText(it.word, 0, 0);
        ctx.restore();
      });
    } else if (mv === 'typewriter' || mv === 'terminalType') {
      const isTerm = mv === 'terminalType';
      if (isTerm) {
        rr(ctx, w * 0.08, h * 0.22, w * 0.84, h * 0.56, 18 * sc);
        ctx.fillStyle = '#0D1117'; ctx.fill();
        ctx.strokeStyle = 'rgba(45,212,191,0.4)'; ctx.lineWidth = 2 * sc; ctx.stroke();
        ['#F87171', '#FACC15', '#34D399'].forEach((col, i) => {
          ctx.fillStyle = col; ctx.beginPath();
          ctx.arc(w * 0.13 + i * 20 * sc, h * 0.28, 6 * sc, 0, Math.PI * 2); ctx.fill();
        });
      }
      const chars = Array.from(fullText);
      const shown = Math.floor(clamp(p / 0.72) * chars.length);
      const curTxt = (isTerm ? '> ' : '') + chars.slice(0, shown).join('') + (Math.floor(t * 3) % 2 === 0 ? '|' : '');
      fitFont(ctx, fullText + '   ', isTerm ? basePx * 0.62 : basePx * 0.9, maxW * 0.88);
      ctx.fillStyle = isTerm ? '#34D399' : c.ink;
      ctx.fillText(curTxt, cx, cy + (isTerm ? 14 * sc : 0));
    } else if (mv === 'decrypt') {
      const pool = 'أبتثجحخدذرزسشصضطظعغفقكلمنهوي0123456789#$';
      const chars = Array.from(fullText);
      const locked = Math.floor(clamp(p / 0.75) * chars.length);
      const out = chars.map((ch, i) => {
        if (ch === ' ' || i < locked) return ch;
        return pool[(Math.floor(t * 24) + i * 7) % pool.length];
      }).join('');
      fitFont(ctx, fullText, basePx * 0.9, maxW);
      ctx.fillStyle = locked < chars.length ? c.clay : c.ink;
      ctx.fillText(out, cx, cy);
    } else if (mv === 'highlight' || mv === 'redact') {
      const { items, sz, totalW } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      const k = easeOutExpo(clamp((t - 0.25) / 0.7));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      const bx = cx + totalW / 2 + 14 * sc;
      const bw = (totalW + 28 * sc) * k;
      if (mv === 'highlight') {
        ctx.fillStyle = c.acc;
        rr(ctx, bx - bw, cy - sz * 0.55, bw, sz * 1.12, 10 * sc);
        ctx.fill();
      }
      items.forEach(it => {
        ctx.fillStyle = mv === 'highlight' ? '#FFFFFF' : c.ink;
        ctx.fillText(it.word, it.x, cy);
      });
      if (mv === 'redact') {
        const rev = easeOutExpo(clamp((t - 0.9) / 0.65));
        const remW = (totalW + 28 * sc) * (1 - rev);
        ctx.fillStyle = c.ink;
        ctx.fillRect(cx - totalW / 2 - 14 * sc, cy - sz * 0.58, remW, sz * 1.16);
      }
    } else if (mv === 'strokeFill') {
      const sz = fitFont(ctx, fullText, basePx * 1.05, maxW, 900);
      const k1 = easeOutCubic(clamp(p / 0.45));
      const k2 = easeOutCubic(clamp((p - 0.35) / 0.45));
      ctx.lineWidth = Math.max(2, sz * 0.05);
      ctx.strokeStyle = c.acc;
      ctx.globalAlpha = k1;
      ctx.strokeText(fullText, cx, cy);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, cy + sz * 0.7 - sz * 1.5 * k2, w, sz * 1.5);
      ctx.clip();
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, cy);
      ctx.restore();
    } else if (mv === 'warpWave') {
      const { items, sz } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      items.forEach(it => {
        const wy = Math.sin(t * 5 - it.i * 0.85) * 26 * sc;
        const rot = Math.cos(t * 5 - it.i * 0.85) * 0.09;
        ctx.save();
        ctx.translate(it.x, cy + wy);
        ctx.rotate(rot);
        ctx.fillStyle = isAccent(c, it.i) ? c.acc : c.ink;
        ctx.fillText(it.word, 0, 0);
        ctx.restore();
      });
    } else if (mv === 'echoStack') {
      const sz = fitFont(ctx, fullText, basePx * 0.95, maxW, 900);
      const spread = easeOutBack(clamp(p / 0.55)) * 34 * sc;
      for (let i = 3; i >= 1; i--) {
        ctx.globalAlpha = 0.16 * (4 - i);
        ctx.fillStyle = i % 2 ? c.acc : c.clay;
        ctx.fillText(fullText, cx, cy - i * spread);
        ctx.fillText(fullText, cx, cy + i * spread);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, cy);
    } else if (mv === 'explode') {
      const { items, sz } = layoutRtlWords(ctx, words, cx, basePx, maxW, szGap(basePx));
      const boom = easeOutCubic(clamp((p - 0.5) / 0.4));
      ctx.font = `800 ${Math.round(sz)}px ${FONT}`;
      items.forEach(it => {
        const ang = (it.i * 2.1 + 0.6);
        const dist = boom * 180 * sc;
        ctx.save();
        ctx.globalAlpha = 1 - boom * 0.85;
        ctx.translate(it.x + Math.cos(ang) * dist, cy + Math.sin(ang) * dist);
        ctx.rotate(boom * (it.i % 2 ? 0.6 : -0.6));
        ctx.fillStyle = isAccent(c, it.i) ? c.acc : c.ink;
        ctx.fillText(it.word, 0, 0);
        ctx.restore();
      });
    } else if (mv === 'morphWord' || mv === 'wordSwap') {
      const list = words.length > 1 ? words : ['إبداع', 'سرعة', 'احتراف'];
      const seg = D / list.length;
      const idx = Math.min(list.length - 1, Math.floor(t / seg));
      const loc = (t - idx * seg) / seg;
      const k = easeOutBack(clamp(loc / 0.35));
      const out = clamp((loc - 0.78) / 0.22);
      fitFont(ctx, list[idx], basePx * 1.1, maxW, 900);
      ctx.save();
      ctx.globalAlpha = (1 - out) * clamp(loc * 5);
      ctx.translate(cx, cy + (1 - k) * 40 * sc - out * 40 * sc);
      ctx.scale(lerp(0.8, 1, k), lerp(0.8, 1, k));
      ctx.fillStyle = idx % 2 ? c.acc : c.ink;
      ctx.fillText(list[idx], 0, 0);
      ctx.restore();
    } else if (mv === 'wordPath') {
      const sz = fitFont(ctx, fullText, basePx * 0.72, maxW, 800);
      const r = Math.min(w, h) * 0.28;
      ctx.strokeStyle = 'rgba(198,98,53,0.28)';
      ctx.lineWidth = 3 * sc;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      words.forEach((wd, i) => {
        const ang = -Math.PI / 2 + (i / Math.max(1, words.length)) * Math.PI * 2 + t * 0.9;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
        ctx.fillStyle = isAccent(c, i) ? c.acc : c.ink;
        ctx.fillText(wd, 0, 0);
        ctx.restore();
      });
    } else if (mv === 'videoText') {
      const sz = fitFont(ctx, fullText, basePx * 1.15, maxW, 900);
      const g = ctx.createLinearGradient(cx - w * 0.4, cy - sz, cx + w * 0.4, cy + sz);
      const sh = (t * 0.35) % 1;
      g.addColorStop(0, c.clay);
      g.addColorStop(clamp(sh, 0.05, 0.95), c.acc);
      g.addColorStop(1, '#2DD4BF');
      ctx.fillStyle = g;
      ctx.fillText(fullText, cx, cy);
    }

    // === 2) الحركات العربية والزخرفية ===
    else if (mv === 'kashida' || mv === 'qalamWrite' || mv === 'ijamDrop' || mv === 'ayahCalm') {
      const k = easeOutCubic(clamp(p / 0.65));
      const sz = fitFont(ctx, fullText, basePx * 0.96, maxW, mv === 'ayahCalm' ? 700 : 900);
      ctx.save();
      if (mv === 'qalamWrite') {
        ctx.beginPath();
        ctx.rect(w * (1 - k), 0, w * k, h);
        ctx.clip();
      } else if (mv === 'kashida') {
        ctx.translate(cx, cy);
        ctx.scale(lerp(1.28, 1.0, k), 1);
        ctx.translate(-cx, -cy);
      } else if (mv === 'ayahCalm') {
        ctx.globalAlpha = easeInOut(clamp(p / 0.45));
        ctx.translate(0, (1 - k) * 16 * sc);
      }
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, cy);
      if (mv === 'ijamDrop') {
        const dk = spring(clamp((p - 0.25) / 0.5));
        ctx.fillStyle = c.acc;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(cx + i * 54 * sc, cy - sz * 0.72 - (1 - dk) * 90 * sc, 7 * sc, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      // خط زخرفي سفلي ناعم
      ctx.fillStyle = c.acc;
      const lw = w * 0.38 * k;
      rr(ctx, cx - lw / 2, cy + sz * 0.72, lw, 5 * sc, 3 * sc);
      ctx.fill();
    } else if (mv === 'kufiGrid' || mv === 'girihBloom' || mv === 'palmHold') {
      const k = easeOutBack(clamp(p / 0.6));
      ctx.save();
      ctx.translate(cx, cy);
      if (mv === 'girihBloom') {
        ctx.rotate(t * 0.35);
        for (let i = 0; i < 8; i++) {
          ctx.rotate(Math.PI / 4);
          ctx.strokeStyle = i % 2 ? c.acc : c.clay;
          ctx.lineWidth = 4 * sc;
          ctx.globalAlpha = 0.25;
          ctx.strokeRect(-95 * sc * k, -95 * sc * k, 190 * sc * k, 190 * sc * k);
        }
      } else if (mv === 'kufiGrid') {
        ctx.strokeStyle = 'rgba(30,96,112,0.18)';
        ctx.lineWidth = 2 * sc;
        const step = 36 * sc;
        for (let gx = -w * 0.4; gx <= w * 0.4; gx += step) {
          ctx.beginPath(); ctx.moveTo(gx, -h * 0.32); ctx.lineTo(gx, h * 0.32); ctx.stroke();
        }
      } else {
        // palmHold: أقواس احتواء لطيفة
        ctx.strokeStyle = c.acc; ctx.lineWidth = 6 * sc; ctx.globalAlpha = 0.45;
        ctx.beginPath(); ctx.arc(0, 0, 175 * sc * k, -0.5, 0.5); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 175 * sc * k, Math.PI - 0.5, Math.PI + 0.5); ctx.stroke();
      }
      ctx.restore();
      fitFont(ctx, fullText, basePx * 0.9, maxW, 900);
      ctx.globalAlpha = clamp(p * 3);
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, cy);
    }

    // === 3) البيانات والأرقام والرسوم البيانية ===
    else if (mv === 'counter') {
      const target = Number(c.to ?? c.value ?? c.val ?? 100);
      const from = Number(c.from ?? 0);
      const pref = String(c.prefix || '');
      const suf = String(c.suffix || '+');
      const cur = Math.round(lerp(from, target, easeOutExpo(clamp(p / 0.72))));
      fitFont(ctx, pref + target + suf, basePx * 1.45, maxW, 900);
      ctx.fillStyle = c.acc;
      ctx.fillText(pref + cur.toLocaleString('en-US') + suf, cx, cy - 16 * sc);
      if (c.label || c.text) {
        fitFont(ctx, c.label || c.text, basePx * 0.42, maxW, 700);
        ctx.fillStyle = c.ink;
        ctx.fillText(c.label || c.text, cx, cy + basePx * 0.75);
      }
    } else if (mv === 'ringStat') {
      const pct = clamp((Number(c.percent ?? c.value ?? 84)) / 100, 0.05, 1);
      const k = easeOutCubic(clamp(p / 0.7));
      const r = Math.min(w, h) * 0.27;
      ctx.lineWidth = 22 * sc;
      ctx.strokeStyle = 'rgba(29,28,33,0.12)';
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = c.acc;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct * k);
      ctx.stroke();
      ctx.fillStyle = c.ink;
      ctx.font = `900 ${Math.round(74 * sc)}px ${FONT}`;
      ctx.fillText(Math.round(pct * 100 * k) + '%', cx, cy);
    } else if (mv === 'barChart') {
      const vals = Array.isArray(c.values) && c.values.length ? c.values : [38, 62, 48, 86, 72];
      const maxV = Math.max(1, ...vals);
      const bw = (w * 0.66) / vals.length;
      const baseY = h * 0.76, maxH = h * 0.48;
      vals.forEach((v, i) => {
        const k = easeOutBack(clamp((t - i * 0.1) / 0.55));
        const bh = (v / maxV) * maxH * k;
        const x = w * 0.17 + i * bw + bw * 0.15;
        ctx.fillStyle = i === vals.length - 1 ? c.acc : c.clay;
        rr(ctx, x, baseY - bh, bw * 0.7, bh, 10 * sc);
        ctx.fill();
      });
      ctx.fillStyle = c.ink;
      fitFont(ctx, fullText, basePx * 0.48, maxW, 800);
      ctx.fillText(fullText, cx, h * 0.16);
    } else if (mv === 'lineChartDraw') {
      const vals = Array.isArray(c.values) && c.values.length ? c.values : [20, 45, 35, 70, 58, 92];
      const maxV = Math.max(1, ...vals);
      const k = easeOutCubic(clamp(p / 0.75));
      const pts = vals.map((v, i) => ({
        x: w * 0.14 + (i / Math.max(1, vals.length - 1)) * (w * 0.72),
        y: h * 0.74 - (v / maxV) * (h * 0.44)
      }));
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, w * 0.14 + w * 0.74 * k, h); ctx.clip();
      ctx.strokeStyle = c.acc; ctx.lineWidth = 7 * sc; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.stroke();
      pts.forEach(pt => {
        ctx.fillStyle = c.clay; ctx.beginPath(); ctx.arc(pt.x, pt.y, 9 * sc, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
      fitFont(ctx, fullText, basePx * 0.48, maxW, 800);
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, h * 0.16);
    } else if (mv === 'dotMap' || mv === 'dotMorph' || mv === 'voxelBuild' || mv === 'liquidDrops' || mv === 'beamConnect') {
      const k = easeOutCubic(clamp(p / 0.65));
      const cols = 9, rows = 5;
      const sx = w * 0.7 / cols, sy = h * 0.46 / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const idx = r * cols + col;
          const dk = easeOutBack(clamp((t - idx * 0.015) / 0.4));
          const px = w * 0.19 + col * sx;
          const py = h * 0.30 + r * sy + (mv === 'liquidDrops' ? Math.sin(t * 4 + idx) * 8 * sc : 0);
          ctx.fillStyle = (idx % 5 === 0) ? c.acc : c.clay;
          ctx.globalAlpha = 0.25 + 0.75 * dk;
          if (mv === 'voxelBuild') {
            const s0 = 18 * sc * dk;
            rr(ctx, px - s0 / 2, py - s0 / 2, s0, s0, 4 * sc); ctx.fill();
          } else {
            ctx.beginPath(); ctx.arc(px, py, (mv === 'liquidDrops' ? 11 : 7) * sc * dk, 0, Math.PI * 2); ctx.fill();
          }
          if (mv === 'beamConnect' && col < cols - 1 && idx % 3 === 0) {
            ctx.strokeStyle = c.acc; ctx.lineWidth = 2.5 * sc;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + sx * k, py); ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
      fitFont(ctx, fullText, basePx * 0.56, maxW, 900);
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, h * 0.84);
    }

    // === 4) واجهات وعناصر UI الحديثة ===
    else if (mv === 'lowerThird') {
      const k = easeOutExpo(clamp(p / 0.5));
      const bw = w * 0.72 * k, bh = 110 * sc;
      const bx = w * 0.86 - bw, by = h * 0.68;
      ctx.fillStyle = c.ink;
      rr(ctx, bx, by, bw, bh, 16 * sc); ctx.fill();
      ctx.fillStyle = c.acc;
      rr(ctx, w * 0.86 - 10 * sc, by, 10 * sc, bh, 5 * sc); ctx.fill();
      if (k > 0.35) {
        ctx.globalAlpha = clamp((k - 0.35) / 0.4);
        fitFont(ctx, fullText, basePx * 0.52, bw * 0.84, 800);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(fullText, bx + bw * 0.5, by + bh * 0.5);
      }
    } else if (mv === 'ctaPulse' || mv === 'priceTag') {
      const k = easeOutBack(clamp(p / 0.45));
      const pulse = 1 + Math.sin(t * 6) * 0.04;
      const bw = w * 0.62, bh = 120 * sc;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(k * pulse, k * pulse);
      ctx.fillStyle = c.acc;
      rr(ctx, -bw / 2, -bh / 2, bw, bh, mv === 'ctaPulse' ? 60 * sc : 22 * sc);
      ctx.fill();
      fitFont(ctx, c.price || fullText, basePx * 0.64, bw * 0.86, 900);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(c.price || fullText, 0, 0);
      ctx.restore();
    } else if (mv === 'versus') {
      const k = easeOutBack(clamp(p / 0.55));
      const leftTxt = String(c.left || words[0] || 'قبل');
      const rightTxt = String(c.right || words[1] || 'بعد');
      ctx.fillStyle = c.clay;
      rr(ctx, w * 0.08 - (1 - k) * 90 * sc, cy - 85 * sc, w * 0.36, 170 * sc, 20 * sc); ctx.fill();
      ctx.fillStyle = c.acc;
      rr(ctx, w * 0.56 + (1 - k) * 90 * sc, cy - 85 * sc, w * 0.36, 170 * sc, 20 * sc); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      fitFont(ctx, leftTxt, basePx * 0.52, w * 0.3, 800);
      ctx.fillText(leftTxt, w * 0.26, cy);
      fitFont(ctx, rightTxt, basePx * 0.52, w * 0.3, 800);
      ctx.fillText(rightTxt, w * 0.74, cy);
      ctx.fillStyle = c.ink;
      ctx.beginPath(); ctx.arc(cx, cy, 38 * sc * k, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = `900 ${Math.round(28 * sc)}px ${FONT}`;
      ctx.fillText('VS', cx, cy);
    } else if (mv === 'checklist' || mv === 'pixelList' || mv === 'notifs' || mv === 'receiptPrint') {
      const list = Array.isArray(c.items) && c.items.length ? c.items : (words.length >= 2 ? words.slice(0, 4) : ['العنصر الأول', 'العنصر الثاني', 'العنصر الثالث']);
      const rowH = 84 * sc;
      const startY = cy - ((list.length - 1) * rowH) / 2;
      list.forEach((txt, i) => {
        const k = easeOutBack(clamp((t - i * 0.22) / 0.45));
        const y = startY + i * rowH;
        ctx.save();
        ctx.globalAlpha = clamp(k);
        ctx.translate(0, (1 - k) * 28 * sc);
        rr(ctx, w * 0.14, y - 32 * sc, w * 0.72, 64 * sc, mv === 'pixelList' ? 4 * sc : 16 * sc);
        ctx.fillStyle = '#FFFFFF'; ctx.fill();
        ctx.strokeStyle = 'rgba(29,28,33,0.12)'; ctx.lineWidth = 2 * sc; ctx.stroke();
        ctx.fillStyle = c.acc;
        ctx.beginPath(); ctx.arc(w * 0.80, y, 16 * sc, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFFFFF'; ctx.font = `900 ${Math.round(18 * sc)}px ${FONT}`;
        ctx.fillText(mv === 'notifs' ? '!' : '✓', w * 0.80, y);
        fitFont(ctx, String(txt), basePx * 0.42, w * 0.56, 700);
        ctx.fillStyle = c.ink;
        ctx.fillText(String(txt), w * 0.46, y);
        ctx.restore();
      });
    } else if (mv === 'dynamicIsland' || mv === 'searchBar' || mv === 'speechBubble' || mv === 'postCard' || mv === 'pointerCursor') {
      const k = easeOutBack(clamp(p / 0.5));
      const bw = lerp(180 * sc, w * 0.76, k);
      const bh = mv === 'postCard' ? 220 * sc : 96 * sc;
      ctx.fillStyle = mv === 'dynamicIsland' ? '#0B0E0E' : '#FFFFFF';
      rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, mv === 'postCard' ? 24 * sc : 48 * sc);
      ctx.fill();
      ctx.strokeStyle = mv === 'dynamicIsland' ? '#2DD4BF' : 'rgba(29,28,33,0.15)';
      ctx.lineWidth = 3 * sc; ctx.stroke();
      fitFont(ctx, fullText, basePx * 0.46, bw * 0.84, 800);
      ctx.fillStyle = mv === 'dynamicIsland' ? '#FFFFFF' : c.ink;
      ctx.fillText(fullText, cx, cy);
      if (mv === 'pointerCursor') {
        const px = lerp(w * 0.82, cx + 60 * sc, easeOutCubic(clamp(p / 0.6)));
        const py = lerp(h * 0.82, cy + 28 * sc, easeOutCubic(clamp(p / 0.6)));
        ctx.fillStyle = c.acc;
        ctx.beginPath();
        ctx.moveTo(px, py); ctx.lineTo(px + 10 * sc, py + 34 * sc); ctx.lineTo(px + 20 * sc, py + 22 * sc); ctx.lineTo(px + 34 * sc, py + 18 * sc);
        ctx.closePath(); ctx.fill();
      }
    } else {
      // Fallback احترافي لأي اسم حركة إضافي
      const k = easeOutBack(clamp(p / 0.5));
      fitFont(ctx, fullText, basePx, maxW, 800);
      ctx.globalAlpha = clamp(k);
      ctx.fillStyle = c.ink;
      ctx.fillText(fullText, cx, cy + (1 - k) * 30 * sc);
    }

    ctx.restore();
  }

  function szGap(basePx) {
    return Math.max(8, basePx * 0.28);
  }

  window.XM_FX = { run, version: '2.0-builtin' };
})();
