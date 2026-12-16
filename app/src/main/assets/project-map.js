(function () {
  'use strict';

  function getState() {
    return (typeof S !== 'undefined' && S) ? S : (window.S || null);
  }

  function getCanvas() {
    return (typeof canvas !== 'undefined' && canvas)
      ? canvas
      : (document.getElementById('stage') || document.querySelector('canvas'));
  }

  // 1) إضافة زر "خريطة المشروع الذكية" في الشريط الأيسر
  function ensureMapButton() {
    let btn = document.getElementById('btn-project-map');
    if (btn) return btn;
    const svgBtn = document.getElementById('btn-svg-vector');
    const groups = document.querySelectorAll('.left-bar .lb-group');
    const parent = (svgBtn && svgBtn.parentNode) || groups[1] || groups[0];
    if (!parent) return null;

    btn = document.createElement('button');
    btn.className = 'ico-btn';
    btn.id = 'btn-project-map';
    btn.title = 'خريطة المشروع الذكية للذكاء الاصطناعي';
    btn.style.color = '#38BDF8';
    btn.innerHTML = '<i data-lucide="map"></i>';

    if (svgBtn && svgBtn.parentNode === parent) {
      parent.insertBefore(btn, svgBtn.nextSibling);
    } else {
      parent.appendChild(btn);
    }
    return btn;
  }

  // 2) نافذة عرض ونسخ الخريطة
  const oldM = document.getElementById('pmap-modal');
  if (oldM) oldM.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="pmap-modal">
    <div class="modal-box" style="max-width:500px;">
      <div class="modal-h">
        <strong style="color:#38BDF8;"><i data-lucide="map" style="width:16px;height:16px"></i> خريطة المشروع الذكية (AI Map)</strong>
        <button class="ico-btn" id="pm-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>

      <div class="modal-body" style="gap:8px;">
        <div id="pm-summary" style="font-size:11px;color:var(--accent-2);font-weight:800;background:#0A0A10;padding:7px 9px;border-radius:8px;border:1px solid var(--border);"></div>
        <textarea id="pm-output" readonly spellcheck="false" style="width:100%;height:240px;background:#07070B;color:#E2E8F0;border:1px solid var(--border);border-radius:8px;padding:8px;font-family:monospace;font-size:10.5px;line-height:1.45;direction:ltr;text-align:left;resize:none;"></textarea>
      </div>

      <div class="modal-f">
        <button type="button" class="btn sec" id="pm-snap" style="color:#38BDF8;">حفظ صورة مرقّمة</button>
        <button type="button" class="btn sec" id="pm-cancel">إغلاق</button>
        <button type="button" class="btn primary" id="pm-copy">نسخ الخريطة</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);

  const modal   = document.getElementById('pmap-modal');
  const outEl   = document.getElementById('pm-output');
  const sumEl   = document.getElementById('pm-summary');

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  // استخراج اللون السائد الحقيقي للطبقة (من SVG أو بتحليل بكسلات الصورة)
  function sampleClipColor(c) {
    if (c._svg && c._svg.fill && c._svg.fill !== 'none') return c._svg.fill;
    if (c.color) return c.color;
    if (!c._el) return null;
    try {
      const el = c._el;
      const w = el.naturalWidth || el.videoWidth || 0;
      const h = el.naturalHeight || el.videoHeight || 0;
      if (!w || !h) return null;
      const sc = document.createElement('canvas');
      sc.width = 24; sc.height = 24;
      const sctx = sc.getContext('2d');
      sctx.drawImage(el, 0, 0, 24, 24);
      const d = sctx.getImageData(0, 0, 24, 24).data;
      const buckets = new Map();
      let bestKey = null, bestCount = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 120) continue;
        // تجميع الألوان المتقاربة بدقة 16
        const qr = d[i] & 0xF0, qg = d[i + 1] & 0xF0, qb = d[i + 2] & 0xF0;
        const key = (qr << 16) | (qg << 8) | qb;
        const entry = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        entry.n++; entry.r += d[i]; entry.g += d[i + 1]; entry.b += d[i + 2];
        buckets.set(key, entry);
        if (entry.n > bestCount) { bestCount = entry.n; bestKey = key; }
      }
      if (bestKey !== null) {
        const b = buckets.get(bestKey);
        return rgbToHex(b.r / b.n, b.g / b.n, b.b / b.n);
      }
    } catch (e) {}
    return null;
  }

  // حساب الحدود البصرية الدقيقة لكل طبقة
  function computeBounds(c, W, H) {
    if (window.M && typeof M.getClipBounds === 'function') {
      try {
        const b = M.getClipBounds(c, W, H);
        if (b && b.visW > 0 && b.visH > 0) {
          return {
            cx: c.x, cy: c.y,
            w: b.visW, h: b.visH,
            minX: c.x - b.visW / 2, maxX: c.x + b.visW / 2,
            minY: c.y - b.visH / 2, maxY: c.y + b.visH / 2
          };
        }
      } catch (e) {}
    }
    let iw = 100, ih = 100;
    if (c._el) {
      iw = c._el.naturalWidth || c._el.videoWidth || 100;
      ih = c._el.naturalHeight || c._el.videoHeight || 100;
    } else if (c.type === 'text') {
      iw = (c.text ? c.text.length : 4) * (c.size || 48) * 0.6;
      ih = (c.size || 48) * 1.2;
    }
    const fit = Math.min((W * 0.7) / iw, (H * 0.7) / ih, 1);
    const sc = Number(c.scale ?? 1);
    const vw = iw * fit * sc;
    const vh = ih * fit * sc;
    return {
      cx: c.x, cy: c.y, w: vw, h: vh,
      minX: c.x - vw / 2, maxX: c.x + vw / 2,
      minY: c.y - vh / 2, maxY: c.y + vh / 2
    };
  }

  let lastAnalysis = null;

  function analyzeProject() {
    const st = getState();
    const cv = getCanvas();
    if (!st || !Array.isArray(st.clips) || !cv) return null;

    const W = cv.width || 1080;
    const H = cv.height || 1920;
    const stageArea = W * H;

    const items = st.clips.map((c, idx) => {
      const num = (typeof c.num === 'number') ? c.num : (idx + 1);
      const isMedia = c.type === 'audio';
      const b = isMedia ? null : computeBounds(c, W, H);
      const area = b ? (b.w * b.h) : 0;
      const color = isMedia ? null : sampleClipColor(c);

      let role = 'ELEMENT';
      if (c.type === 'audio') role = 'AUDIO';
      else if (c.type === 'video') role = area >= stageArea * 0.55 ? 'BG_VIDEO' : 'VIDEO';
      else if (area >= stageArea * 0.55 || /bg|back|خلفية/i.test(c.name || '')) role = 'BG';
      else if (c.type === 'text') role = 'TEXT';

      return {
        num,
        zIndex: idx, // 0 = أسفل الكل، الأعلى = فوق الكل
        name: c.name || ('clip_' + num),
        type: c._svg ? 'svg' : (c.type || 'image'),
        role,
        color,
        track: c.track || 1,
        start: +(Number(c.start || 0).toFixed(2)),
        dur: +(Number(c.dur || 0).toFixed(2)),
        x: Math.round(c.x || 0),
        y: Math.round(c.y || 0),
        nx: +(((c.x || 0) / W).toFixed(3)),
        ny: +(((c.y || 0) / H).toFixed(3)),
        w: b ? Math.round(b.w) : 0,
        h: b ? Math.round(b.h) : 0,
        scale: +(Number(c.scale ?? 1).toFixed(3)),
        rot: Math.round(c.rot || 0),
        opacity: +(Number(c.opacity ?? 1).toFixed(2)),
        hasSvgPath: !!(c._svg && c._svg.d),
        bounds: b,
        clipRef: c
      };
    });

    // تصنيف ذكي للقطع الأمامية (أيقونة / نقطة / صفوف نصية)
    const fg = items.filter(it => it.role === 'ELEMENT' || it.role === 'TEXT');
    if (fg.length) {
      const areas = fg.map(f => f.w * f.h).sort((a, b) => a - b);
      const medArea = areas[Math.floor(areas.length / 2)] || 1;
      fg.forEach(f => {
        const a = f.w * f.h;
        if (a < medArea * 0.28) f.role = 'DOT_ACCENT';
        else if (a > medArea * 2.8) f.role = 'ICON_OR_MAIN';
      });
    }

    // تجميع القطع الأمامية في صفوف أفقية (من الأعلى للأسفل، وكل صف من اليسار لليمين)
    const rows = [];
    const byY = [...fg].sort((a, b) => a.y - b.y);
    for (const f of byY) {
      let placed = false;
      for (const row of rows) {
        const ref = row[0];
        const tolY = Math.max(ref.h, f.h) * 0.65;
        if (Math.abs(f.y - ref.y) <= tolY) {
          row.push(f);
          placed = true;
          break;
        }
      }
      if (!placed) rows.push([f]);
    }
    rows.forEach(r => r.sort((a, b) => a.x - b.x));

    // حدود الشعار الكاملة (القطع الأمامية فقط)
    let fgBounds = null;
    if (fg.length) {
      const minX = Math.min(...fg.map(f => f.bounds.minX));
      const minY = Math.min(...fg.map(f => f.bounds.minY));
      const maxX = Math.max(...fg.map(f => f.bounds.maxX));
      const maxY = Math.max(...fg.map(f => f.bounds.maxY));
      fgBounds = {
        cx: Math.round((minX + maxX) / 2),
        cy: Math.round((minY + maxY) / 2),
        w: Math.round(maxX - minX),
        h: Math.round(maxY - minY),
        minX: Math.round(minX), minY: Math.round(minY),
        maxX: Math.round(maxX), maxY: Math.round(maxY)
      };
    }

    const totalDur = +(Math.max(0, ...items.map(i => i.start + i.dur)).toFixed(2));
    const lines = [];
    lines.push('=== XMOTION PROJECT MAP (PRO 2.0) ===');
    lines.push(`Canvas: ${W}x${H} | Playhead: ${(st.time || 0).toFixed(2)}s | TotalDur: ${totalDur}s | Clips: ${items.length}`);
    if (fgBounds) {
      lines.push(`LogoBounds(FG): cx=${fgBounds.cx}, cy=${fgBounds.cy}, w=${fgBounds.w}, h=${fgBounds.h} [x:${fgBounds.minX}..${fgBounds.maxX}, y:${fgBounds.minY}..${fgBounds.maxY}]`);
    }
    if (rows.length) {
      lines.push('Layout Rows (Top->Bottom, Left->Right):');
      rows.forEach((r, ri) => {
        lines.push(`  Row ${ri + 1}: ` + r.map(f => `#${f.num}(${f.role}${f.color ? ',' + f.color : ''})`).join(' -> '));
      });
    }
    lines.push('');
    lines.push('Layers (Render Order: Bottom -> Top):');
    items.forEach(it => {
      if (it.role === 'AUDIO') {
        lines.push(`  #${it.num} | ${it.name} | AUDIO | t=${it.start}s..${(it.start + it.dur).toFixed(2)}s (dur=${it.dur}s)`);
      } else {
        lines.push(
          `  #${it.num} | ${it.name} | ${it.type.toUpperCase()} | ${it.role}` +
          ` | pos=(${it.x},${it.y}) norm=(${it.nx},${it.ny}) size=${it.w}x${it.h}` +
          ` | color=${it.color || 'N/A'} | scale=${it.scale} rot=${it.rot} op=${it.opacity}` +
          ` | t=${it.start}s..${(it.start + it.dur).toFixed(2)}s`
        );
      }
    });
    lines.push('=====================================');

    return { W, H, items, fg, rows, fgBounds, text: lines.join('\n') };
  }

  // حفظ لقطة مرقّمة للمشهد (Canvas + مربعات وأرقام كل قطعة)
  function saveAnnotatedSnapshot() {
    const cv = getCanvas();
    if (!cv || !lastAnalysis) return;
    const out = document.createElement('canvas');
    out.width = cv.width;
    out.height = cv.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(cv, 0, 0);

    const U = Math.min(out.width, out.height) / 720;
    const palette = ['#38BDF8', '#F43F5E', '#10B981', '#F59E0B', '#A78BFA', '#EC4899'];

    lastAnalysis.fg.forEach((it, idx) => {
      const b = it.bounds;
      if (!b) return;
      const col = palette[idx % palette.length];
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(2, 2.5 * U);
      ctx.setLineDash([6 * U, 4 * U]);
      ctx.strokeRect(b.minX, b.minY, b.w, b.h);
      ctx.setLineDash([]);

      // شارة الرقم فوق القطعة
      const label = '#' + it.num;
      const fontSize = Math.max(16, Math.round(22 * U));
      ctx.font = `900 ${fontSize}px sans-serif`;
      const tw = ctx.measureText(label).width;
      const padX = 7 * U, padY = 4 * U;
      const bx = b.minX;
      const by = Math.max(padY, b.minY - fontSize - padY * 2);

      ctx.fillStyle = col;
      ctx.fillRect(bx, by, tw + padX * 2, fontSize + padY * 2);
      ctx.fillStyle = '#09090D';
      ctx.textBaseline = 'top';
      ctx.fillText(label, bx + padX, by + padY);
      ctx.restore();
    });

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'xmotion_map_' + Date.now() + '.png';
    a.click();
    if (typeof toast === 'function') toast('تم حفظ الصورة المرقّمة بنجاح');
  }

  function copyMapText() {
    const txt = outEl.value || '';
    if (!txt) return;
    const done = () => { if (typeof toast === 'function') toast('تم نسخ خريطة المشروع! الصقها في المحادثة'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done));
    } else {
      fallbackCopy(txt, done);
    }
  }

  function fallbackCopy(txt, cb) {
    outEl.focus();
    outEl.select();
    try { document.execCommand('copy'); } catch (e) {}
    if (cb) cb();
  }

  function openMapModal() {
    lastAnalysis = analyzeProject();
    if (!lastAnalysis) {
      if (typeof toast === 'function') toast('لا توجد طبقات في المشروع حالياً');
      return;
    }
    const bgCount = lastAnalysis.items.filter(i => i.role === 'BG' || i.role === 'BG_VIDEO').length;
    sumEl.textContent = `تم تحليل ${lastAnalysis.items.length} طبقة (${lastAnalysis.fg.length} عناصر شعار + ${bgCount} خلفية) في ${lastAnalysis.rows.length} صفوف`;
    outEl.value = lastAnalysis.text;
    modal.classList.add('open');
  }

  const trigger = ensureMapButton();
  if (trigger) trigger.onclick = openMapModal;
  document.getElementById('pm-close').onclick  = () => modal.classList.remove('open');
  document.getElementById('pm-cancel').onclick = () => modal.classList.remove('open');
  document.getElementById('pm-copy').onclick   = copyMapText;
  document.getElementById('pm-snap').onclick   = saveAnnotatedSnapshot;

  if (window.lucide) lucide.createIcons();
})();
