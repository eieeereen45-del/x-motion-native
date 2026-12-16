// === XMotion Native PLP Layer Importer (Powered by PixelLabEngine) ===
(function () {
  'use strict';

  const DRAW_REVERSE = false;
  const DPR = 2;
  let importCount = 0;

  function showToast(msg) {
    if (typeof window.toast === 'function') window.toast(msg);
  }

  function basename(p) {
    return p ? String(p).replace(/\\/g, '/').split('/').pop() : '';
  }

  function parseMaybeJson(o) {
    if (typeof o === 'string') {
      try { return JSON.parse(o); } catch (e) { return null; }
    }
    return o;
  }

  function argbToRgba(argb) {
    if (argb === undefined || argb === null || argb === '') return 'rgba(0,0,0,0)';
    const u = Number(argb) >>> 0;
    return `rgba(${(u >> 16) & 255},${(u >> 8) & 255},${u & 255},${(((u >> 24) & 255) / 255).toFixed(3)})`;
  }

  function getTrueCanvasSize(d) {
    if (d._trueW && d._trueH) return { W: parseFloat(d._trueW), H: parseFloat(d._trueH) };
    const ids = d.objectsIds || [];
    for (let i = 0; i < ids.length; i++) {
      const obj = d.objectsBundle && d.objectsBundle[ids[i]];
      if (obj && obj.shapeOldContainerWidth > 50) {
        return { W: parseFloat(obj.shapeOldContainerWidth), H: parseFloat(obj.shapeOldContainerHeight) };
      }
    }
    return { W: 1058, H: 1058 };
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function loadPlpAssetImage(folder, fileName) {
    if (!fileName || typeof Native === 'undefined' || !Native.readPlpAssetDataUrl) return Promise.resolve(null);
    const dataUrl = Native.readPlpAssetDataUrl(folder + '/' + fileName);
    return loadImageFromDataUrl(dataUrl);
  }

  function makeHiDpiCanvas(lw, lh) {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(lw * DPR));
    c.height = Math.max(2, Math.round(lh * DPR));
    c.complete = true;
    try {
      Object.defineProperty(c, 'naturalWidth',  { get: () => c.width });
      Object.defineProperty(c, 'naturalHeight', { get: () => c.height });
    } catch (e) {}
    const g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    return { canvas: c, ctx: g };
  }

  function parseGradientFill(ctx, gradObj, w, h) {
    if (typeof gradObj === 'string' && gradObj.startsWith('v2;')) {
      const parts = gradObj.split(';');
      if (parts.length >= 4) {
        const cols = parts[3].split('/').map(c => argbToRgba(c));
        const g = ctx.createLinearGradient(0, 0, 0, h);
        cols.forEach((col, i) => g.addColorStop(i / Math.max(1, cols.length - 1), col));
        return g;
      }
    }
    const obj = parseMaybeJson(gradObj);
    if (obj && Array.isArray(obj.gradientColors) && obj.gradientColors.length) {
      const g = (obj.gradientMode === 1)
        ? ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.6)
        : ctx.createLinearGradient(0, 0, 0, h);
      obj.gradientColors.forEach((c, i) => g.addColorStop(i / Math.max(1, obj.gradientColors.length - 1), argbToRgba(c)));
      return g;
    }
    return null;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const cr = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + cr, y);
    ctx.arcTo(x + w, y, x + w, y + h, cr);
    ctx.arcTo(x + w, y + h, x, y + h, cr);
    ctx.arcTo(x, y + h, x, y, cr);
    ctx.arcTo(x, y, x + w, y, cr);
    ctx.closePath();
  }

  function findFreeTrack(start, dur) {
    const end = start + dur;
    const clips = (typeof S !== 'undefined' && Array.isArray(S.clips)) ? S.clips : [];
    clips.forEach((c, i) => { if (typeof c.track !== 'number' || !isFinite(c.track)) c.track = i; });
    for (let tr = 0; tr < Math.max(clips.length + 4, 32); tr++) {
      const clash = clips.some(c => c.track === tr && !(end <= c.start + 0.01 || start >= c.start + c.dur - 0.01));
      if (!clash) return tr;
    }
    return clips.length;
  }

  function pushStageClip(opts) {
    const stageW = (typeof canvas !== 'undefined' && canvas.width) ? canvas.width : 540;
    const stageH = (typeof canvas !== 'undefined' && canvas.height) ? canvas.height : 960;
    const el = opts.el;
    const fit = Math.min((stageW * 0.7) / el.width, (stageH * 0.7) / el.height, 1);
    const scaleX = opts.targetW / (el.width * fit);
    const nextNum = Math.max(0, ...S.clips.map(x => x.num || 0)) + 1;

    let dataUrl = '';
    try { dataUrl = el.toDataURL('image/png'); } catch (e) {}

    const clip = {
      id: 'plp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      num: nextNum,
      name: opts.name,
      type: 'image',
      track: findFreeTrack(opts.start, opts.dur),
      start: opts.start,
      dur: opts.dur,
      x: opts.cx,
      y: opts.cy,
      scale: scaleX,
      rot: opts.rot || 0,
      opacity: opts.opacity !== undefined ? opts.opacity : 1,
      color: '#FFFFFF',
      text: '',
      src: dataUrl,
      code: '',
      fontSize: 48,
      vol: 1,
      muted: false,
      speed: 1,
      trimStart: 0,
      crop: { l: 0, t: 0, r: 1, b: 1 },
      _el: el,
      _zOrder: opts.zOrder,
      _plpGroup: opts.groupTag,
      _plpLayerType: opts.layerType,
      _tlCommitted: true
    };
    S.clips.push(clip);
    return clip;
  }

  function sortClipsByZ() {
    if (typeof S === 'undefined' || !Array.isArray(S.clips)) return;
    S.clips.sort((a, b) => {
      const za = typeof a._zOrder === 'number' ? a._zOrder : 0;
      const zb = typeof b._zOrder === 'number' ? b._zOrder : 0;
      if (za === zb) return 0;
      return DRAW_REVERSE ? (zb - za) : (za - zb);
    });
  }

  async function importPlpDataToStage(res) {
    if (typeof S === 'undefined') return;
    const d = JSON.parse(res.dataPlab);
    const folder = res.plpFolder;
    const { W, H } = getTrueCanvasSize(d);

    const stageW = (typeof canvas !== 'undefined' && canvas.width) ? canvas.width : 540;
    const stageH = (typeof canvas !== 'undefined' && canvas.height) ? canvas.height : 960;

    // توسيط التصميم بالكامل داخل مسرح x$ بنفس النسب 1:1
    const k = Math.min(stageW / W, stageH / H);
    const offX = (stageW - W * k) * 0.5;
    const offY = (stageH - H * k) * 0.5;

    const start = Math.max(0, Math.floor((S.time || 0) * 100) / 100);
    const dur = 5.0;
    importCount++;
    const groupTag = 'plp' + importCount;
    let addedCount = 0;

    // 1) طبقة الخلفية (إن لم تكن شفافة bgType=4 بدون صورة)
    const photoSrc = parseMaybeJson(d.bgPhotoSrc);
    const photoPath = (photoSrc && photoSrc.imgSrcPath) ? photoSrc.imgSrcPath : d.bgPhotoPath;
    const hasBgPhoto = !!photoPath;
    const hasBgFill = hasBgPhoto || d.bgType !== 4;
    if (hasBgFill) {
      const bgW = W * k, bgH = H * k;
      const { canvas: bgCv, ctx: g } = makeHiDpiCanvas(bgW, bgH);
      let painted = false;
      if (d.bgType === 2 && d.bgGradientV2) {
        const gr = parseGradientFill(g, d.bgGradientV2, bgW, bgH);
        if (gr) { g.fillStyle = gr; g.fillRect(0, 0, bgW, bgH); painted = true; }
      }
      if (!painted && d.bgColor !== undefined && d.bgType !== 4) {
        g.fillStyle = argbToRgba(d.bgColor);
        g.fillRect(0, 0, bgW, bgH);
        painted = true;
      }
      if (hasBgPhoto) {
        const bgImg = await loadPlpAssetImage(folder, basename(photoPath));
        if (bgImg) { g.drawImage(bgImg, 0, 0, bgW, bgH); painted = true; }
      }
      if (painted) {
        pushStageClip({
          el: bgCv, name: `${groupTag}_خلفية`,
          targetW: bgW, cx: offX + bgW * 0.5, cy: offY + bgH * 0.5,
          rot: 0, opacity: 1, start, dur, zOrder: -95, groupTag, layerType: 'bg'
        });
        addedCount++;
      }
    }

    // 2) كل طبقات objectsIds بنفس ترتيب PixelLab
    const ids = d.objectsIds || [];
    let txtC = 1, imgC = 1, shpC = 1;
    const baseZ = 1 + (importCount - 1) * 50;

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const raw = d.objectsBundle && d.objectsBundle[id];
      if (!raw || raw.objectHidden) continue;

      const cw = W / (parseFloat(raw.shapeOldContainerWidth) || W);
      const ch = H / (parseFloat(raw.shapeOldContainerHeight) || H);
      const imgSrc = parseMaybeJson(raw.shapeImageSrc);
      const zOrder = baseZ + i;

      // أ) طبقة نص مصيّرة أصلياً عبر PixelLabEngine.processAllTextsNatively
      if ('textTextString' in raw && raw._nativePng) {
        const img = await loadPlpAssetImage(folder, raw._nativePng);
        if (!img) continue;

        const boxW = parseFloat(raw._nativeW || img.naturalWidth || 150);
        const boxH = parseFloat(raw._nativeH || img.naturalHeight || 60);
        const inkL = Math.max(0, parseFloat(raw._inkLeft || 0));
        const inkT = Math.max(0, parseFloat(raw._inkTop || 0));
        const inkW = Math.max(4, parseFloat(raw._inkW || boxW));
        const inkH = Math.max(4, parseFloat(raw._inkH || boxH));

        const pad = 2;
        const sxPx = Math.max(0, (inkL - pad) * (img.naturalWidth / Math.max(1, boxW)));
        const syPx = Math.max(0, (inkT - pad) * (img.naturalHeight / Math.max(1, boxH)));
        const swPx = Math.min(img.naturalWidth - sxPx, (inkW + pad * 2) * (img.naturalWidth / Math.max(1, boxW)));
        const shPx = Math.min(img.naturalHeight - syPx, (inkH + pad * 2) * (img.naturalHeight / Math.max(1, boxH)));

        const targetW = Math.max(4, (inkW + pad * 2) * k);
        const targetH = Math.max(4, (inkH + pad * 2) * k);
        const { canvas: tCv, ctx: g } = makeHiDpiCanvas(targetW, targetH);
        g.drawImage(img, sxPx, syPx, Math.max(1, swPx), Math.max(1, shPx), 0, 0, targetW, targetH);

        const hitX = parseFloat(raw.shapeX || 0) * cw + inkL;
        const hitY = parseFloat(raw.shapeY || 0) * ch + inkT;
        const cx = offX + (hitX + inkW * 0.5) * k;
        const cy = offY + (hitY + inkH * 0.5) * k;
        const rot = parseFloat(raw.textRotation ?? raw.shapeRotation ?? 0);
        const op = parseFloat(raw.textOpacity ?? raw.shapeOpacity ?? 100) / 100;
        const cleanTxt = String(raw.textTextString || '').replace(/\s+/g, ' ').trim().slice(0, 14) || (`نص_${txtC++}`);

        pushStageClip({
          el: tCv, name: cleanTxt,
          targetW, cx, cy, rot, opacity: op, start, dur, zOrder, groupTag, layerType: 'text'
        });
        addedCount++;
        continue;
      }

      // ب) طبقة صورة
      if (imgSrc && imgSrc.imgSrcPath) {
        const img = await loadPlpAssetImage(folder, basename(imgSrc.imgSrcPath));
        if (!img) continue;

        const lw = Math.max(4, parseFloat(raw.shapeWidth || img.naturalWidth || 100) * cw);
        const lh = Math.max(4, parseFloat(raw.shapeHeight || img.naturalHeight || 100) * ch);
        const targetW = lw * k;
        const targetH = lh * k;
        const { canvas: iCv, ctx: g } = makeHiDpiCanvas(targetW, targetH);

        const rad = parseFloat(raw.shapeRadius || 0) * Math.min(cw, ch) * k;
        if (rad > 0) {
          drawRoundedRect(g, 0, 0, targetW, targetH, rad);
          g.clip();
        }
        g.drawImage(img, 0, 0, targetW, targetH);

        const x0 = parseFloat(raw.shapeX || 0) * cw;
        const y0 = parseFloat(raw.shapeY || 0) * ch;
        const rot = parseFloat(raw.shapeRotation || 0);
        const op = parseFloat(raw.shapeOpacity ?? 100) / 100;

        pushStageClip({
          el: iCv, name: `صورة_${imgC++}`,
          targetW, cx: offX + (x0 + lw * 0.5) * k, cy: offY + (y0 + lh * 0.5) * k,
          rot, opacity: op, start, dur, zOrder, groupTag, layerType: 'image'
        });
        addedCount++;
        continue;
      }

      // ج) طبقة شكل هندسي
      const lw = Math.max(4, parseFloat(raw.shapeWidth || 100) * cw);
      const lh = Math.max(4, parseFloat(raw.shapeHeight || 100) * ch);
      const targetW = lw * k;
      const targetH = lh * k;
      const strokeW = parseFloat(raw.shapeStrokeWidth || 0) * Math.min(cw, ch) * k;
      const pad = Math.ceil(strokeW) + 2;
      const { canvas: sCv, ctx: g } = makeHiDpiCanvas(targetW + pad * 2, targetH + pad * 2);

      const isCircle = raw.shapeType === 1 || !!raw.shapeIsCircle;
      const rad = parseFloat(raw.shapeRadius || 0) * Math.min(cw, ch) * k;

      g.beginPath();
      if (isCircle) {
        g.ellipse(pad + targetW * 0.5, pad + targetH * 0.5, targetW * 0.5, targetH * 0.5, 0, 0, Math.PI * 2);
      } else {
        drawRoundedRect(g, pad, pad, targetW, targetH, rad);
      }

      let fillStyle = null;
      if (raw.shapeColorOverlayEnabled && raw.shapeColorOverlayColor !== undefined) {
        fillStyle = argbToRgba(raw.shapeColorOverlayColor);
      } else if (raw.shapeFillGradientV2 || raw.shapeGradient) {
        fillStyle = parseGradientFill(g, raw.shapeFillGradientV2 || raw.shapeGradient, targetW, targetH);
      }
      if (!fillStyle) {
        fillStyle = raw.shapeFillColor !== undefined ? argbToRgba(raw.shapeFillColor) : '#DDDDDD';
      }
      g.fillStyle = fillStyle;
      g.fill();

      if (strokeW > 0.2 && raw.shapeStrokeColor !== undefined) {
        g.lineWidth = strokeW;
        g.strokeStyle = argbToRgba(raw.shapeStrokeColor);
        g.stroke();
      }

      const x0 = parseFloat(raw.shapeX || 0) * cw;
      const y0 = parseFloat(raw.shapeY || 0) * ch;
      const rot = parseFloat(raw.shapeRotation || 0);
      const op = parseFloat(raw.shapeOpacity ?? 100) / 100;

      pushStageClip({
        el: sCv, name: `شكل_${shpC++}`,
        targetW: targetW + pad * 2,
        cx: offX + (x0 + lw * 0.5) * k,
        cy: offY + (y0 + lh * 0.5) * k,
        rot, opacity: op, start, dur, zOrder, groupTag, layerType: 'shape'
      });
      addedCount++;
    }

    sortClipsByZ();
    if (start + dur + 1 > S.duration) S.duration = start + dur + 1;
    if (typeof renderTimeline === 'function') renderTimeline();
    if (typeof drawFrame === 'function') requestAnimationFrame(() => drawFrame(performance.now()));
    showToast(`تم استيراد ${addedCount} طبقة من PLP (${groupTag})`);
  }

  // استدعاءات الجسر القادم من MainActivity
  window.__onPlpPicked = function (uriStr) {
    showToast('جاري تفكيك PLP عبر محرك PixelLab...');
    if (typeof Native !== 'undefined' && Native.extractPlpAsync) {
      Native.extractPlpAsync(uriStr);
    }
  };

  window.__onPlpExtracted = function () {
    try {
      const raw = (typeof Native !== 'undefined' && Native.consumePlpJson) ? Native.consumePlpJson() : '';
      if (!raw) return;
      const res = JSON.parse(raw);
      if (!res.ok) {
        showToast('خطأ PLP: ' + (res.error || 'فشل الاستخراج'));
        return;
      }
      importPlpDataToStage(res);
    } catch (e) {
      showToast('خطأ في قراءة طبقات PLP: ' + e.message);
    }
  };

  // واجهة برمجية للاستخدام داخل المفتاح الذهبي (🔑)
  window.PLP = {
    pick() {
      if (typeof Native !== 'undefined' && Native.pickPlp) Native.pickPlp();
      else showToast('جسر PLP غير متوفر');
    },
    group(tag) {
      if (typeof S === 'undefined' || !Array.isArray(S.clips)) return [];
      return S.clips.filter(c => c._plpGroup === tag);
    },
    groups() {
      if (typeof S === 'undefined' || !Array.isArray(S.clips)) return [];
      return Array.from(new Set(S.clips.map(c => c._plpGroup).filter(Boolean)));
    }
  };

  function mountPlpButton() {
    if (document.getElementById('btn-import-plp')) return;
    const groups = document.querySelectorAll('.left-bar .lb-group');
    const targetGroup = groups[1] || groups[0];
    if (!targetGroup) return;

    const btn = document.createElement('button');
    btn.className = 'ico-btn';
    btn.id = 'btn-import-plp';
    btn.title = 'استيراد تصميم PixelLab (.plp) كطبقات';
    btn.style.cssText = 'color:#34D399;background:rgba(52,211,153,0.12);box-shadow:inset 0 0 0 1px rgba(52,211,153,0.38);';
    btn.innerHTML = '<i data-lucide="layers"></i>';

    const vaultBtn = document.getElementById('btn-vault-studio');
    if (vaultBtn && vaultBtn.parentNode === targetGroup) vaultBtn.after(btn);
    else targetGroup.prepend(btn);

    btn.onclick = () => window.PLP.pick();
    if (window.lucide) lucide.createIcons();
  }

  if (document.body) setTimeout(mountPlpButton, 120);
  else document.addEventListener('DOMContentLoaded', () => setTimeout(mountPlpButton, 120));
})();
