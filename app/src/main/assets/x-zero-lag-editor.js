/* === x$ Zero-Lag Editor v22 (Safe Edit Isolation + Hysteresis Video Pool + Resilient Proxy Upload) === */
(function () {
  'use strict';

  const getS = () => (typeof S !== 'undefined' ? S : window.S);
  const MAX_ACTIVE_VIDEOS = 3;
  const WAKE_PAD_SEC = 2.5;
  const PARK_PAD_SEC = 8.0;
  const MAX_PROXY_BYTES = 45 * 1024 * 1024;
  const CHUNK_BYTES = 131072;

  function logWarn(tag, err) {
    if (window.console && typeof console.warn === 'function') {
      console.warn('[x-zero-lag:' + tag + ']', err && err.message ? err.message : err);
    }
  }

  let editIsolated = false;
  let isolatedClipId = null;
  let bgCv = null;
  let fgCv = null;
  let origDrawRef = null;
  let releaseTimer = 0;
  let pendingDrag = null;
  let proxyUploading = false;

  // =========================================================================
  // 1) مسبح الفيديوهات النشطة (يعمل فقط عند وجود فيديوهات، بحد أقصى 3 مفككات)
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
    } catch (err) {
      logWarn('poster', err);
    }
  }

  function restoreVideoSrc(c, url, seekSec) {
    const el = c && c._el;
    if (!el || !url) return;
    el.onerror = () => {
      if (c._proxySrc && el.src === c._proxySrc && c._origSrc) {
        c._proxyFailed = true;
        logWarn('proxy-fallback', c.id);
        restoreVideoSrc(c, c._origSrc, seekSec);
      }
    };
    el.src = url;
    el.preload = 'auto';
    el.load();
    c._videoParked = false;
    if (typeof seekSec === 'number' && seekSec >= 0) {
      el.addEventListener('loadedmetadata', () => {
        try {
          el.currentTime = Math.min(seekSec, Math.max(0, (el.duration || 999) - 0.05));
        } catch (err) {
          logWarn('restore-seek', err);
        }
      }, { once: true });
    }
  }

  function parkVideo(c) {
    const el = c && c._el;
    if (!el || c._videoParked || !el.src) return;
    captureVideoPoster(c);
    try {
      if (!el.paused) el.pause();
      el.removeAttribute('src');
      el.load();
      c._videoParked = true;
    } catch (err) {
      logWarn('park', err);
    }
  }

  function manageVideoPool() {
    if (window.__xmExporting || editIsolated) return;
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;

    const videos = [];
    const t = Number(st.time || 0);
    for (let i = 0; i < st.clips.length; i++) {
      const c = st.clips[i];
      if (!c || c.type !== 'video' || !c._el || c._el.tagName !== 'VIDEO') continue;
      if (!c._origSrc && c._el.src && !c._el.src.includes('vproxy_')) c._origSrc = c._el.src;
      const start = Number(c.start || 0);
      const end = start + Number(c.dur || 5);
      const dist = t < start ? (start - t) : (t > end ? (t - end) : 0);
      videos.push({ c, start, dist, selected: st.selectedId === c.id });
    }
    if (!videos.length) return;

    // إيقاظ الفيديوهات القريبة وإيقاف البعيدة جداً فقط (Hysteresis لمنع إعادة التحميل المتكرر)
    for (let i = 0; i < videos.length; i++) {
      const v = videos[i];
      const shouldWake = v.dist <= WAKE_PAD_SEC || v.selected;
      const shouldPark = v.dist > PARK_PAD_SEC && !v.selected;
      if (shouldWake && v.c._videoParked) {
        const useUrl = (!v.c._proxyFailed && v.c._proxySrc) ? v.c._proxySrc : v.c._origSrc;
        const sp = Math.max(0.25, Math.min(4, Number(v.c.speed) || 1));
        const localT = Math.max(0, (t - v.start) * sp + Number(v.c.offset || v.c.inPoint || 0));
        restoreVideoSrc(v.c, useUrl, localT);
      } else if (shouldPark && !v.c._videoParked) {
        parkVideo(v.c);
      }
    }

    // تطبيق سقف المفككات النشطة بطرد الأبعد عن المؤشر أولاً
    const active = videos.filter(v => !v.c._videoParked);
    if (active.length > MAX_ACTIVE_VIDEOS) {
      active.sort((a, b) => (a.selected - b.selected) || (a.dist - b.dist));
      for (let i = active.length - 1; i >= MAX_ACTIVE_VIDEOS; i--) {
        if (!active[i].selected && active[i].dist > 0.25) parkVideo(active[i].c);
      }
    }
  }

  // =========================================================================
  // 2) رفع بروكسي الفيديو في وقت الخمول فقط مع إلغاء آمن وحماية من التجمد
  // =========================================================================
  function attachProxyCallback() {
    if (!window.XNativeBridge || window.XNativeBridge.__xmProxyCb22) return;
    window.XNativeBridge.__xmProxyCb22 = true;
    window.XNativeBridge.onVideoProxyReady = function (clipId, proxyUrl) {
      const st = getS();
      if (!st || !Array.isArray(st.clips) || !proxyUrl) return;
      const c = st.clips.find(x => String(x.id) === String(clipId));
      if (!c) return;
      if (!c._origSrc && c._el && c._el.src && !c._el.src.includes('vproxy_')) c._origSrc = c._el.src;
      c._proxySrc = proxyUrl;
      c._proxyFailed = false;
      if (c._el && !c._videoParked) {
        const prevT = Number(c._el.currentTime || 0);
        restoreVideoSrc(c, proxyUrl, prevT);
        c._el.addEventListener('loadeddata', () => {
          if (typeof window.drawFrame === 'function') requestAnimationFrame(ts => window.drawFrame(ts));
        }, { once: true });
      }
      if (typeof window.toast === 'function') window.toast('تم تفعيل بروكسي سريع للفيديو');
    };
  }

  async function scanAndQueueVideoProxies() {
    attachProxyCallback();
    const st = getS();
    if (proxyUploading || window.__xmExporting || editIsolated || !st || st.playing) return;
    if (!window.XNative || !window.XNative.requestVideoProxy || !window.XNative.saveVideoChunk) return;
    if (!Array.isArray(st.clips) || !st.clips.length) return;

    const target = st.clips.find(c =>
      c && c.type === 'video' && !c._proxyQueued && !c._proxySrc && !c._proxyFailed &&
      (c._savedBlob || (c._el && (c._origSrc || c._el.src)))
    );
    if (!target) return;

    target._proxyQueued = true;
    proxyUploading = true;
    try {
      const srcUrl = target._origSrc || (target._el && target._el.src) || '';
      if (srcUrl && !target._origSrc && !srcUrl.includes('vproxy_')) target._origSrc = srcUrl;
      let blob = target._savedBlob || null;
      if (!blob && srcUrl) blob = await (await fetch(srcUrl)).blob();

      if (!blob || blob.size < 1024 || blob.size > MAX_PROXY_BYTES) {
        if (blob && blob.size > MAX_PROXY_BYTES) {
          target._proxyFailed = true;
          logWarn('proxy-skip-large', Math.round(blob.size / (1024 * 1024)) + 'MB');
        }
        return;
      }

      const u8 = new Uint8Array(await blob.arrayBuffer());
      for (let off = 0; off < u8.length; off += CHUNK_BYTES) {
        if (window.__xmExporting || editIsolated || (getS() && getS().playing)) {
          target._proxyQueued = false;
          return;
        }
        const slice = u8.subarray(off, Math.min(u8.length, off + CHUNK_BYTES));
        let bin = '';
        for (let j = 0; j < slice.length; j += 8192) {
          bin += String.fromCharCode.apply(null, slice.subarray(j, j + 8192));
        }
        window.XNative.saveVideoChunk(String(target.id), btoa(bin), off > 0);
        await new Promise(r => setTimeout(r, 12));
      }
      if (typeof window.XNative.commitVideoUpload === "function") window.XNative.commitVideoUpload(String(target.id));
      window.__xmUploadedVideos = window.__xmUploadedVideos || new Set();
      window.__xmUploadedVideos.add(String(target.id));
      window.XNative.requestVideoProxy(String(target.id));
    } catch (err) {
      target._proxyQueued = false;
      logWarn('proxy-upload', err);
    } finally {
      proxyUploading = false;
    }
  }

  // =========================================================================
  // 3) عزل الطبقة النشطة الآمن (يمنع إخفاء الخزنة/السكريبتات ويمنع سباق __xmProxyActive)
  // =========================================================================
  function hasActiveKeyScripts() {
    try {
      const raw = localStorage.getItem('x_key_scripts_v1');
      if (!raw) return false;
      const arr = JSON.parse(raw);
      return Array.isArray(arr) && arr.some(x => x && x.enabled && x.code && String(x.code).trim());
    } catch (err) {
      logWarn('keyscripts-read', err);
      return false;
    }
  }

  function drawSingleClipFast(ctx, c, W, H, isSelected) {
    if (!c || c.type === 'audio' || (c.opacity !== undefined && c.opacity <= 0.005)) return;
    ctx.save();
    ctx.globalAlpha = c.opacity !== undefined ? c.opacity : 1;
    ctx.translate(Number(c.x || W * 0.5), Number(c.y || H * 0.5));
    if (c.rot) ctx.rotate((Number(c.rot) * Math.PI) / 180);
    const sc = Number(c.scale !== undefined ? c.scale : 1);
    ctx.scale(sc, sc);

    let hw = 80;
    let hh = 45;
    if (c.type === 'text') {
      const sz = Number(c.fontSize || 52);
      ctx.font = '800 ' + sz + "px 'Tajawal', sans-serif";
      ctx.fillStyle = c.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = String(c.text || c.name || '').split('\n');
      const lh = sz * 1.18;
      const totH = lh * lines.length;
      let mw = 40;
      for (let i = 0; i < lines.length; i++) {
        const w0 = ctx.measureText(lines[i]).width;
        if (w0 > mw) mw = w0;
        ctx.fillText(lines[i], 0, -totH * 0.5 + lh * (i + 0.5));
      }
      hw = mw * 0.5 + 12;
      hh = totH * 0.5 + 8;
    } else {
      const el = (c._videoParked && c._posterCv) ? c._posterCv : c._el;
      if (el) {
        const iw = el.videoWidth || el.naturalWidth || el.width || 0;
        const ih = el.videoHeight || el.naturalHeight || el.height || 0;
        if (iw > 0 && ih > 0) {
          const fit = Math.min((W * 0.70) / iw, (H * 0.70) / ih);
          const dw = iw * fit;
          const dh = ih * fit;
          hw = dw * 0.5;
          hh = dh * 0.5;
          try {
            if (c.crop) {
              const sx = c.crop.l * iw;
              const sy = c.crop.t * ih;
              const sw = Math.max(1, (c.crop.r - c.crop.l) * iw);
              const sh = Math.max(1, (c.crop.b - c.crop.t) * ih);
              ctx.drawImage(
                el, sx, sy, sw, sh,
                -hw + c.crop.l * dw, -hh + c.crop.t * dh,
                (c.crop.r - c.crop.l) * dw, (c.crop.b - c.crop.t) * dh
              );
            } else {
              ctx.drawImage(el, -hw, -hh, dw, dh);
            }
          } catch (err) {
            logWarn('draw-clip', err);
          }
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
    if (hasActiveKeyScripts()) return false;

    const selIdx = st.clips.findIndex(c => c.id === st.selectedId);
    if (selIdx < 0) return false;
    const sel = st.clips[selIdx];
    if (!sel || sel.type === 'audio' || sel._isVault || sel._customCode || sel.code) return false;

    const t = Number(st.time || 0);
    const selTrack = Number(sel.track || 0);
    const above = [];
    for (let i = 0; i < st.clips.length; i++) {
      const c = st.clips[i];
      if (!c || c === sel || c.type === 'audio') continue;
      if (Number(c.opacity !== undefined ? c.opacity : 1) <= 0.01) continue;
      if (t < Number(c.start || 0) || t > Number(c.start || 0) + Number(c.dur || 0)) continue;
      const tr = Number(c.track || 0);
      if (tr > selTrack || (tr === selTrack && i > selIdx)) {
        if (c._isVault || c._customCode || c.code) return false;
        above.push({ c, tr, i, op: c.opacity });
      }
    }

    const W = stageCv.width;
    const H = stageCv.height;
    if (W < 4 || H < 4) return false;
    if (!bgCv) bgCv = document.createElement('canvas');
    if (!fgCv) fgCv = document.createElement('canvas');
    bgCv.width = W; bgCv.height = H;
    fgCv.width = W; fgCv.height = H;

    const savedOp = st.clips.map(c => c.opacity);
    const savedSel = st.selectedId;
    const prevProxyActive = window.__xmProxyActive;
    st.selectedId = null;
    window.__xmProxyActive = false;

    try {
      for (let i = 0; i < st.clips.length; i++) {
        const c = st.clips[i];
        const tr = Number(c.track || 0);
        if (c === sel || tr > selTrack || (tr === selTrack && i > selIdx)) c.opacity = 0;
      }
      origDrawRef(performance.now());
      const bgCtx = bgCv.getContext('2d');
      bgCtx.clearRect(0, 0, W, H);
      bgCtx.drawImage(stageCv, 0, 0);

      const fgCtx = fgCv.getContext('2d');
      fgCtx.clearRect(0, 0, W, H);
      above.sort((a, b) => (a.tr - b.tr) || (a.i - b.i));
      for (let k = 0; k < above.length; k++) {
        above[k].c.opacity = above[k].op;
        drawSingleClipFast(fgCtx, above[k].c, W, H, false);
      }

      isolatedClipId = sel.id;
      editIsolated = true;
      return true;
    } catch (err) {
      logWarn('bake-bg-fg', err);
      editIsolated = false;
      return false;
    } finally {
      for (let i = 0; i < st.clips.length; i++) st.clips[i].opacity = savedOp[i];
      st.selectedId = savedSel;
      window.__xmProxyActive = prevProxyActive;
    }
  }

  function startEditIsolation() {
    clearTimeout(releaseTimer);
    window.__xmEditingActive = true;
    if (window.XNative && window.XNative.setEditingActive) window.XNative.setEditingActive(true);
    if (!editIsolated) bakeFrozenBgFg();
  }

  function endEditIsolation() {
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => {
      const was = editIsolated;
      editIsolated = false;
      isolatedClipId = null;
      window.__xmEditingActive = false;
      if (window.XNative && window.XNative.setEditingActive) window.XNative.setEditingActive(false);
      if (was && origDrawRef) {
        requestAnimationFrame(ts => {
          try { origDrawRef(ts); } catch (err) { logWarn('repaint', err); }
        });
      }
      manageVideoPool();
    }, 90);
  }

  function installDrawWrapper() {
    if (typeof window.drawFrame !== 'function' || window.drawFrame.__xmZeroLag22) return;
    origDrawRef = window.drawFrame;
    const wrapped = function (ts) {
      if (editIsolated && isolatedClipId && !window.__xmExporting) {
        const st = getS();
        const stageCv = document.getElementById('stage-canvas');
        const sel = st && st.clips.find(c => c.id === isolatedClipId);
        if (stageCv && sel && bgCv && fgCv && bgCv.width === stageCv.width && bgCv.height === stageCv.height) {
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
    wrapped.__xmZeroLag22 = true;
    window.drawFrame = wrapped;
  }

  // تأجيل العزل على المسرح حتى يبدأ سحب فعلي أكبر من 4px (دون نتعة عند النقر البسيط)
  document.addEventListener('pointerdown', (e) => {
    const tgt = e.target;
    if (!tgt || !tgt.closest) return;
    if (tgt.closest('#stage-canvas')) {
      pendingDrag = { x: e.clientX, y: e.clientY, started: false };
    }
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (!pendingDrag || pendingDrag.started) return;
    const dx = e.clientX - pendingDrag.x;
    const dy = e.clientY - pendingDrag.y;
    if (dx * dx + dy * dy > 16) {
      pendingDrag.started = true;
      startEditIsolation();
    }
  }, { capture: true, passive: true });

  document.addEventListener('input', (e) => {
    const tgt = e.target;
    if (tgt && tgt.matches && tgt.matches('#insp-view input[type="range"], .inspector input[type="range"]')) {
      startEditIsolation();
    }
  }, true);

  const onUp = () => {
    pendingDrag = null;
    endEditIsolation();
  };
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('touchend', onUp, true);

  setTimeout(() => { installDrawWrapper(); attachProxyCallback(); manageVideoPool(); }, 600);
  setTimeout(() => { installDrawWrapper(); attachProxyCallback(); }, 1500);
  setInterval(manageVideoPool, 1000);
  setInterval(scanAndQueueVideoProxies, 3000);
})();
