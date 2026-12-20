/* === x$ Zero-Lag Editor v19 (Frozen BG/FG Layer Isolation + Active-Window Video Pool + Auto Video Proxy) === */
(function () {
  'use strict';

  const getS = () => (typeof S !== 'undefined' ? S : window.S);
  const VIDEO_WINDOW_SEC = 1.8;

  // =========================================================================
  // 1) مسبح الفيديوهات النشطة (Active-Window Video Pool)
  // يُبقي فقط الفيديوهات القريبة من المؤشر مفتوحة ويُفرّغ البعيدة لتفادي حد مفككات H.264
  // =========================================================================
  function captureVideoPoster(c) {
    const el = c && c._el;
    if (!el || el.tagName !== 'VIDEO' || el.readyState < 2 || !el.videoWidth) return;
    try {
      const sc = Math.min(1, 360 / Math.max(el.videoWidth, el.videoHeight));
      const cv = c._posterCv || document.createElement('canvas');
      cv.width = Math.max(2, Math.round(el.videoWidth * sc));
      cv.height = Math.max(2, Math.round(el.videoHeight * sc));
      cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
      c._posterCv = cv;
    } catch (e) {}
  }

  function manageVideoPool() {
    if (window.__xmExporting) return;
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    const t = Number(st.time || 0);

    for (let i = 0; i < st.clips.length; i++) {
      const c = st.clips[i];
      if (!c || c.type !== 'video' || !c._el || c._el.tagName !== 'VIDEO') continue;
      const el = c._el;
      if (!c._origSrc && el.src && !el.src.includes('vproxy_')) {
        c._origSrc = el.src;
      }

      const start = Number(c.start || 0);
      const end = start + Number(c.dur || 5);
      const near = (t >= start - VIDEO_WINDOW_SEC && t <= end + VIDEO_WINDOW_SEC) || (st.selectedId === c.id);

      if (!near) {
        if (!c._videoParked && el.src) {
          captureVideoPoster(c);
          try {
            if (!el.paused) el.pause();
            el.removeAttribute('src');
            el.load();
            c._videoParked = true;
          } catch (e) {}
        }
      } else {
        if (c._videoParked) {
          const targetSrc = c._proxySrc || c._origSrc;
          if (targetSrc) {
            try {
              el.src = targetSrc;
              el.load();
              c._videoParked = false;
              const sp = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
              const localT = Math.max(0, (t - start) * sp + Number(c.offset || c.inPoint || 0));
              el.addEventListener('loadedmetadata', () => {
                try { el.currentTime = Math.min(localT, Math.max(0, (el.duration || 999) - 0.05)); } catch (e) {}
              }, { once: true });
            } catch (e) {}
          }
        }
      }
    }
  }

  // =========================================================================
  // 2) طلب بروكسي 480p تلقائياً لكل فيديو مستورد عبر MediaCodec في Kotlin
  // =========================================================================
  let proxyUploading = false;
  async function scanAndQueueVideoProxies() {
    if (proxyUploading || window.__xmExporting || !window.XNative || !window.XNative.requestVideoProxy) return;
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;

    const target = st.clips.find(c =>
      c && c.type === 'video' && !c._proxyQueued && !c._proxySrc &&
      (c._savedBlob || (c._el && (c._origSrc || c._el.src)))
    );
    if (!target) return;

    target._proxyQueued = true;
    proxyUploading = true;
    try {
      const srcUrl = target._origSrc || (target._el && target._el.src) || '';
      if (srcUrl && !target._origSrc && !srcUrl.includes('vproxy_')) target._origSrc = srcUrl;

      let blob = target._savedBlob || null;
      if (!blob && srcUrl) {
        blob = await (await fetch(srcUrl)).blob();
      }
      // حد أقصى آمن 120MB للبروكسي السريع
      if (blob && blob.size > 1024 && blob.size < 125 * 1024 * 1024) {
        const u8 = new Uint8Array(await blob.arrayBuffer());
        const chunkSz = 393216; // 384KB
        for (let off = 0; off < u8.length; off += chunkSz) {
          const slice = u8.subarray(off, Math.min(u8.length, off + chunkSz));
          let bin = '';
          for (let j = 0; j < slice.length; j += 8192) {
            bin += String.fromCharCode.apply(null, slice.subarray(j, j + 8192));
          }
          window.XNative.saveVideoChunk(String(target.id), btoa(bin), off > 0);
          // إعطاء نفس للواجهة بين الدفعات لمنع أي تقطيع
          await new Promise(r => setTimeout(r, 4));
        }
        window.XNative.requestVideoProxy(String(target.id));
      }
    } catch (e) {
    } finally {
      proxyUploading = false;
    }
  }

  // استقبال رابط البروكسي الجاهز من Kotlin
  function attachProxyCallback() {
    if (!window.XNativeBridge) return;
    window.XNativeBridge.onVideoProxyReady = function (clipId, proxyUrl) {
      const st = getS();
      if (!st || !Array.isArray(st.clips)) return;
      const c = st.clips.find(x => String(x.id) === String(clipId));
      if (!c || !proxyUrl) return;
      if (!c._origSrc && c._el && c._el.src) c._origSrc = c._el.src;
      c._proxySrc = proxyUrl;
      if (c._el && !c._videoParked) {
        const prevT = Number(c._el.currentTime || 0);
        c._el.src = proxyUrl;
        c._el.load();
        c._el.addEventListener('loadeddata', () => {
          try { c._el.currentTime = prevT; } catch (e) {}
          if (typeof window.drawFrame === 'function') requestAnimationFrame(ts => window.drawFrame(ts));
        }, { once: true });
      }
      if (typeof window.toast === 'function') window.toast('تم تفعيل بروكسي سريع للفيديو ⚡');
    };
  }

  // =========================================================================
  // 3) عزل الطبقة النشطة أثناء التعديل (Frozen BG / FG Layers -> 3 Draw Calls Only)
  // =========================================================================
  let bgCv = null, fgCv = null;
  let editIsolated = false;
  let isolatedClipId = null;
  let origDrawRef = null;
  let releaseTimer = 0;

  function drawSingleClipFast(ctx, c, W, H, isSelected) {
    if (!c || c.type === 'audio' || (c.opacity !== undefined && c.opacity <= 0.005)) return;
    ctx.save();
    ctx.globalAlpha = c.opacity !== undefined ? c.opacity : 1;
    ctx.translate(Number(c.x || W * 0.5), Number(c.y || H * 0.5));
    if (c.rot) ctx.rotate((Number(c.rot) * Math.PI) / 180);
    const sc = Number(c.scale !== undefined ? c.scale : 1);
    ctx.scale(sc, sc);

    let hw = 80, hh = 45;
    if (c.type === 'text') {
      const sz = Number(c.fontSize || 52);
      ctx.font = `800 ${sz}px 'Tajawal', sans-serif`;
      ctx.fillStyle = c.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = String(c.text || c.name || '').split('\n');
      const lh = sz * 1.18;
      const totH = lh * lines.length;
      let mw = 40;
      lines.forEach((ln, idx) => {
        const w0 = ctx.measureText(ln).width;
        if (w0 > mw) mw = w0;
        ctx.fillText(ln, 0, -totH * 0.5 + lh * (idx + 0.5));
      });
      hw = mw * 0.5 + 12;
      hh = totH * 0.5 + 8;
    } else {
      const el = (c._videoParked && c._posterCv) ? c._posterCv : c._el;
      if (el) {
        const iw = el.videoWidth || el.naturalWidth || el.width || 0;
        const ih = el.videoHeight || el.naturalHeight || el.height || 0;
        if (iw > 0 && ih > 0) {
          const fit = Math.min((W * 0.70) / iw, (H * 0.70) / ih);
          const dw = iw * fit, dh = ih * fit;
          hw = dw * 0.5; hh = dh * 0.5;
          try {
            if (c.crop) {
              const sx = c.crop.l * iw, sy = c.crop.t * ih;
              const sw = Math.max(1, (c.crop.r - c.crop.l) * iw);
              const sh = Math.max(1, (c.crop.b - c.crop.t) * ih);
              ctx.drawImage(el, sx, sy, sw, sh, -hw + c.crop.l * dw, -hh + c.crop.t * dh, (c.crop.r - c.crop.l) * dw, (c.crop.b - c.crop.t) * dh);
            } else {
              ctx.drawImage(el, -hw, -hh, dw, dh);
            }
          } catch (e) {}
        }
      }
    }

    if (isSelected) {
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = Math.max(2, 2 / Math.max(0.2, Math.abs(sc)));
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
    }
    ctx.restore();
  }

  function bakeFrozenBgFg() {
    const st = getS();
    const stageCv = document.getElementById('stage-canvas');
    if (!st || !stageCv || !origDrawRef || st.playing || !st.selectedId || st.clips.length < 2) return false;

    const sel = st.clips.find(c => c.id === st.selectedId);
    if (!sel || sel.type === 'audio' || sel._isVault || sel._customCode) return false;

    const W = stageCv.width, H = stageCv.height;
    if (W < 4 || H < 4) return false;

    if (!bgCv) bgCv = document.createElement('canvas');
    if (!fgCv) fgCv = document.createElement('canvas');
    bgCv.width = W; bgCv.height = H;
    fgCv.width = W; fgCv.height = H;

    const selTrack = Number(sel.track || 0);
    const savedOp = st.clips.map(c => c.opacity);
    const savedSel = st.selectedId;
    st.selectedId = null; // إخفاء إطار التحديد أثناء التقاط الخلفية والأمامية

    try {
      // 1) التقاط كل الطبقات أسفل الطبقة النشطة (BG)
      for (let i = 0; i < st.clips.length; i++) {
        const c = st.clips[i];
        if (c === sel || Number(c.track || 0) > selTrack) c.opacity = 0;
      }
      origDrawRef(performance.now());
      bgCv.getContext('2d').clearRect(0, 0, W, H);
      bgCv.getContext('2d').drawImage(stageCv, 0, 0);

      // 2) التقاط الطبقات التي فوق الطبقة النشطة فقط (FG) مع الحفاظ على شفافيتها
      const fgCtx = fgCv.getContext('2d');
      fgCtx.clearRect(0, 0, W, H);
      const t = Number(st.time || 0);
      const above = st.clips
        .filter((c, idx) => c !== sel && c.type !== 'audio' && Number(c.track || 0) > selTrack && savedOp[idx] > 0.01 && t >= c.start && t <= c.start + c.dur)
        .sort((a, b) => Number(a.track || 0) - Number(b.track || 0));
      for (let i = 0; i < above.length; i++) {
        const ac = above[i];
        ac.opacity = savedOp[st.clips.indexOf(ac)];
        drawSingleClipFast(fgCtx, ac, W, H, false);
      }

      isolatedClipId = sel.id;
      editIsolated = true;
      return true;
    } catch (e) {
      editIsolated = false;
      return false;
    } finally {
      for (let i = 0; i < st.clips.length; i++) st.clips[i].opacity = savedOp[i];
      st.selectedId = savedSel;
    }
  }

  function startEditIsolation() {
    clearTimeout(releaseTimer);
    if (window.XNative && window.XNative.setEditingActive) window.XNative.setEditingActive(true);
    if (!editIsolated) bakeFrozenBgFg();
  }

  function endEditIsolation() {
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => {
      const was = editIsolated;
      editIsolated = false;
      isolatedClipId = null;
      if (window.XNative && window.XNative.setEditingActive) window.XNative.setEditingActive(false);
      if (was && origDrawRef) {
        requestAnimationFrame(ts => { try { origDrawRef(ts); } catch (e) {} });
      }
    }, 90);
  }

  function installDrawWrapper() {
    if (typeof window.drawFrame !== 'function' || window.drawFrame.__xmZeroLag19) return;
    origDrawRef = window.drawFrame;
    const wrapped = function (ts) {
      if (editIsolated && isolatedClipId && !window.__xmExporting) {
        const st = getS();
        const stageCv = document.getElementById('stage-canvas');
        const sel = st && st.clips.find(c => c.id === isolatedClipId);
        if (stageCv && sel && bgCv && fgCv) {
          const ctx = stageCv.getContext('2d');
          ctx.clearRect(0, 0, stageCv.width, stageCv.height);
          ctx.drawImage(bgCv, 0, 0);
          drawSingleClipFast(ctx, sel, stageCv.width, stageCv.height, true);
          ctx.drawImage(fgCv, 0, 0);
          return;
        }
      }
      return origDrawRef.apply(this, arguments);
    };
    wrapped.__xmZeroLag19 = true;
    window.drawFrame = wrapped;
  }

  // تفعيل العزل الفوري عند لمس المسرح أو مزلقات الخصائص
  const EDIT_SEL = '#stage-canvas, #insp-view input[type="range"], .inspector input[type="range"]';
  document.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest(EDIT_SEL)) startEditIsolation();
  }, true);
  document.addEventListener('touchstart', (e) => {
    if (e.target && e.target.closest && e.target.closest(EDIT_SEL)) startEditIsolation();
  }, { capture: true, passive: true });
  window.addEventListener('pointerup', endEditIsolation, true);
  window.addEventListener('pointercancel', endEditIsolation, true);
  window.addEventListener('touchend', endEditIsolation, true);

  setTimeout(() => { installDrawWrapper(); attachProxyCallback(); manageVideoPool(); }, 350);
  setTimeout(() => { installDrawWrapper(); attachProxyCallback(); }, 1200);
  setInterval(manageVideoPool, 220);
  setInterval(scanAndQueueVideoProxies, 1800);
})();
