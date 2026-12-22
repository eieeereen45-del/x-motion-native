/* === x$ Native Hybrid Bridge v23 (Low-Reflow Tools + Adaptive Frame Pacing + Guaranteed Video Export Upload) === */
(function () {
  'use strict';
  if (!window.XNative) return;

  const getS = () => (typeof S !== 'undefined' ? S : window.S);
  const uploadedAssets = new Set();
  const uploadedClipBmps = new Map();
  const uploadedAudios = new Set();
  const trackedWebImages = new Map();
  window.__xmUploadedVideos = window.__xmUploadedVideos || new Set();
  window.__xmExporting = false;
  window.__xmEditingActive = false;
  window.__xmProxyActive = false;

  function logWarn(tag, err) {
    if (window.console && typeof console.warn === 'function') {
      console.warn('[x-bridge:' + tag + ']', err && err.message ? err.message : err);
    }
  }

  (function hookImageTracker() {
    const OrigImage = window.Image;
    if (!OrigImage || OrigImage.__xmTracked) return;
    const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    function TrackedImage(w, h) {
      const im = new OrigImage(w, h);
      if (desc && desc.set) {
        Object.defineProperty(im, 'src', {
          get() { return desc.get.call(this); },
          set(v) {
            if (v) trackedWebImages.set(String(v), im);
            return desc.set.call(this, v);
          },
          configurable: true
        });
      }
      return im;
    }
    TrackedImage.prototype = OrigImage.prototype;
    TrackedImage.__xmTracked = true;
    window.Image = TrackedImage;
  })();

  function rasterizeAsset(key, imgEl, maxDim, isClipBitmap) {
    if (!key || !imgEl) return;
    if (imgEl.tagName === 'IMG' && (!imgEl.complete || !imgEl.naturalWidth)) return;
    if (imgEl.tagName === 'VIDEO' && imgEl.readyState < 2) return;

    const sig = String(imgEl.src ? imgEl.src.length : 0) + '_' + (imgEl.naturalWidth || imgEl.videoWidth || imgEl.width || 0);
    if (isClipBitmap) {
      if (uploadedClipBmps.get(key) === sig) return;
    } else {
      if (uploadedAssets.has(key)) return;
    }

    const w = imgEl.naturalWidth || imgEl.videoWidth || imgEl.width || 0;
    const h = imgEl.naturalHeight || imgEl.videoHeight || imgEl.height || 0;
    if (w < 2 || h < 2) return;

    try {
      const sc = Math.min(1, (maxDim || 384) / Math.max(w, h));
      const cv = document.createElement('canvas');
      cv.width = Math.max(2, Math.round(w * sc));
      cv.height = Math.max(2, Math.round(h * sc));
      cv.getContext('2d').drawImage(imgEl, 0, 0, cv.width, cv.height);
      const b64 = (cv.toDataURL('image/png').split(',')[1]) || '';
      if (!b64) return;
      if (isClipBitmap) {
        uploadedClipBmps.set(key, sig);
        window.XNative.registerClipBitmap(String(key), b64);
      } else {
        uploadedAssets.add(key);
        window.XNative.registerAssetBitmap(String(key), b64);
      }
    } catch (err) {
      logWarn('rasterize', err);
    }
  }

  async function uploadBinaryChunks(clipId, blob, chunkFnName, commitFnName, onChunk) {
    if (!blob || !window.XNative[chunkFnName]) return false;
    const u8 = new Uint8Array(await blob.arrayBuffer());
    const chunkSz = 262144;
    for (let off = 0; off < u8.length; off += chunkSz) {
      const slice = u8.subarray(off, Math.min(u8.length, off + chunkSz));
      let bin = '';
      for (let j = 0; j < slice.length; j += 8192) {
        bin += String.fromCharCode.apply(null, slice.subarray(j, j + 8192));
      }
      window.XNative[chunkFnName](String(clipId), btoa(bin), off > 0);
      if (onChunk) onChunk(Math.min(1, (off + slice.length) / Math.max(1, u8.length)));
      await new Promise(r => setTimeout(r, 2));
    }
    if (commitFnName && typeof window.XNative[commitFnName] === 'function') {
      window.XNative[commitFnName](String(clipId));
    }
    return true;
  }

  async function prepareExportAssets(onStatus) {
    trackedWebImages.forEach((im, url) => {
      if (im && im.complete && im.naturalWidth > 0) rasterizeAsset(url, im, 384, false);
    });
    for (const k of Object.keys(window)) {
      if (!k.startsWith('__xm')) continue;
      const obj = window[k];
      if (obj && typeof obj === 'object' && !obj.tagName) {
        for (const sub of Object.values(obj)) {
          if (sub && sub.tagName === 'IMG' && sub.complete && sub.naturalWidth > 0 && sub.src) {
            rasterizeAsset(sub.src, sub, 384, false);
          }
        }
      }
    }

    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;

    for (const c of st.clips) {
      if (!c) continue;
      if (c.type === 'image' && c._el) {
        rasterizeAsset(String(c.id), c._el, 1080, true);
      } else if (c.type === 'video') {
        if (c._el) rasterizeAsset(String(c.id), c._el, 720, true);
        if (!window.__xmUploadedVideos.has(String(c.id)) && window.XNative.saveVideoChunk) {
          try {
            let vBlob = c._savedBlob || null;
            const vUrl = c._origSrc || (c._el && c._el.src) || '';
            if (!vBlob && vUrl) vBlob = await (await fetch(vUrl)).blob();
            if (vBlob && vBlob.size > 1024 && vBlob.size < 260 * 1024 * 1024) {
              if (onStatus) onStatus('تجهيز فيديو الطبقة #' + (c.num || '') + ' للتصدير...');
              const ok = await uploadBinaryChunks(c.id, vBlob, 'saveVideoChunk', 'commitVideoUpload');
              if (ok) window.__xmUploadedVideos.add(String(c.id));
            }
          } catch (err) {
            logWarn('export-video-upload', err);
          }
        }
      } else if (c.type === 'audio' && !uploadedAudios.has(String(c.id))) {
        try {
          let blob = c._savedBlob || null;
          if (!blob && c._el && c._el.src) blob = await (await fetch(c._el.src)).blob();
          if (blob && blob.size > 128) {
            if (onStatus) onStatus('تجهيز الصوت للتصدير...');
            const ok = await uploadBinaryChunks(c.id, blob, 'saveAudioChunk', null);
            if (ok) uploadedAudios.add(String(c.id));
          }
        } catch (err) {
          logWarn('export-audio-upload', err);
        }
      }
    }
  }

  const stEl = document.createElement('style');
  stEl.textContent = `
    #stage-canvas { visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; transform: translateZ(0); will-change: transform; }
    .timeline-wrap > * { display: none !important; pointer-events: none !important; }
    body.xm-tour-active .timeline-wrap > * { display: block !important; }
    #btn-play-main, .play-btn { transform: translateY(-12px) !important; }
    #toast, .toast { display: none !important; opacity: 0 !important; pointer-events: none !important; }
  `;
  document.head.appendChild(stEl);

  (function hookProxyDrawSkip() {
    let installed = false;
    function tryWrap() {
      if (installed || typeof window.drawFrame !== 'function') return;
      installed = true;
      const origDraw = window.drawFrame;
      window.drawFrame = function () {
        if (window.__xmProxyActive && !window.__xmEditingActive) return;
        return origDraw.apply(this, arguments);
      };
    }
    tryWrap();
    setTimeout(tryWrap, 400);
    setTimeout(tryWrap, 1200);
  })();

  window.toast = function (msg) {
    try { window.XNative.showToast(String(msg || '')); } catch (err) { logWarn('toast', err); }
  };

  const origSyncScroll = window.syncScrollToTime;
  window.syncScrollToTime = function () {
    if (!document.body.classList.contains('xm-tour-active')) return;
    if (typeof origSyncScroll === 'function') return origSyncScroll.apply(this, arguments);
  };

  let audioSilenced = false;
  function silenceAllWebAudio(force) {
    if (!force && audioSilenced) return;
    audioSilenced = true;
    try { if (window.XTurboAudio && window.XTurboAudio.stopAllAudio) window.XTurboAudio.stopAllAudio(); } catch (err) { logWarn('turbo-audio', err); }
    try { if (window.XCoreEngine && window.XCoreEngine.AudioEngine) window.XCoreEngine.AudioEngine.stop(); } catch (err) { logWarn('core-audio', err); }
    try { document.querySelectorAll('audio, video').forEach(el => { if (!el.paused) el.pause(); }); } catch (err) { logWarn('media-pause', err); }
  }

  function forcePauseWeb() {
    const st = getS();
    let wasPlaying = false;
    if (st && st.playing) {
      wasPlaying = true;
      st.playing = false;
      const playBtn = document.getElementById('btn-play-main') || document.querySelector('.play-btn');
      if (playBtn) {
        playBtn.classList.remove('playing', 'active');
        if (playBtn.querySelector('[data-lucide="pause"]')) {
          playBtn.innerHTML = '<i data-lucide="play"></i>';
          if (window.lucide) try { window.lucide.createIcons(); } catch (err) { logWarn('lucide', err); }
        }
      }
    }
    silenceAllWebAudio(wasPlaying);
    return wasPlaying;
  }

  let lastBoundsSig = '';
  function reportLayoutBounds(force) {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const stCv = document.getElementById('stage-canvas') || document.querySelector('.stage-wrap');
    const tlEl = document.querySelector('.timeline-wrap');
    let sig = vw + 'x' + vh;
    if (stCv && window.XNative.setStageNorm) {
      const r = stCv.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        sig += `|s:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
        if (force || sig !== lastBoundsSig) {
          window.XNative.setStageNorm(r.left / vw, r.top / vh, r.width / vw, r.height / vh);
        }
      }
    }
    if (tlEl && window.XNative.setTimelineNorm) {
      const r = tlEl.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        sig += `|t:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
        if (force || sig !== lastBoundsSig) {
          window.XNative.setTimelineNorm(r.left / vw, r.top / vh, r.width / vw, r.height / vh);
        }
      }
    }
    lastBoundsSig = sig;
  }

  let wasTourOpen = false;
  let lastModalState = null;
  let lastModalCheckAt = 0;
  function checkModals(force) {
    const now = performance.now();
    if (!force && now - lastModalCheckAt < 140) return;
    lastModalCheckAt = now;

    let open = false;
    let tourOpen = false;

    const expEl = document.getElementById('xm-native-exp-modal');
    if (expEl && expEl.style.display === 'flex') open = true;

    const tourOv = document.getElementById('xm-g-ov');
    if (tourOv && tourOv.style.display !== 'none' && getComputedStyle(tourOv).display !== 'none') {
      open = true;
      tourOpen = true;
    }

    if (tourOpen !== wasTourOpen) {
      wasTourOpen = tourOpen;
      document.body.classList.toggle('xm-tour-active', tourOpen);
      if (tourOpen && typeof window.renderTimeline === 'function') {
        try { window.renderTimeline(); } catch (err) { logWarn('tour-tl', err); }
      }
    }

    if (!open) {
      const splash = document.querySelector('#x-splash-ov, #splash-ov, .splash-ov');
      if (splash && splash.style.display !== 'none') {
        const cs = getComputedStyle(splash);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05) {
          open = true;
        }
      }
    }

    // مسار سريع: معظم النوافذ المنبثقة تستخدم .modal.open بدون قراءة getBoundingClientRect
    if (!open && document.querySelector('.modal.open, .modal-ov.open, .popup.open, .sheet.open')) {
      open = true;
    }

    if (!open) {
      const dynamicOvs = document.querySelectorAll('[id$="-modal"], [id$="-ov"]');
      for (let i = 0; i < dynamicOvs.length; i++) {
        const el = dynamicOvs[i];
        if (el.id === 'xm-native-exp-modal' || el.id === 'xm-g-ov') continue;
        if (el.classList.contains('open')) { open = true; break; }
        const sd = el.style.display;
        if (sd && sd !== 'none') { open = true; break; }
      }
    }

    if (open !== lastModalState) {
      lastModalState = open;
      window.XNative.setModalOpen(open);
    }
  }

  function detectRatioIdx(st, sw, sh) {
    const r = String(st.ratio || st.aspect || '');
    if (r === '9:16' || sh > sw) return 1;
    if (r === '1:1' || Math.abs(sw - sh) < 10) return 2;
    return 0;
  }

  let lastKeyScriptsRaw = '';
  let cachedKeyScripts = [];
  function getCachedKeyScripts() {
    try {
      const raw = localStorage.getItem('x_key_scripts_v1') || '[]';
      if (raw !== lastKeyScriptsRaw) {
        lastKeyScriptsRaw = raw;
        const arr = JSON.parse(raw);
        cachedKeyScripts = Array.isArray(arr) ? arr : [];
      }
    } catch (_) {
      cachedKeyScripts = [];
    }
    return cachedKeyScripts;
  }

  let lastSyncSig = '';
  function syncToNative(force) {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    if (!force && (st.playing || window.__xmEditingActive || window.__xmExporting)) return;

    const stageCv = document.getElementById('stage-canvas');
    const sw = (stageCv && stageCv.width) ? stageCv.width : 960;
    const sh = (stageCv && stageCv.height) ? stageCv.height : 540;

    // بصمة خفيفة قبل تشغيل JSON.stringify الكامل
    const ksList = getCachedKeyScripts();
    const cheapSig = `${sw}x${sh}|${st.duration}|${st.selectedId || ''}|${st.pxPerSec || 90}|${lastKeyScriptsRaw.length}|` +
      st.clips.map(c => `${c.id}:${c.track}:${c.start}:${c.dur}:${Math.round(c.x || 0)}:${Math.round(c.y || 0)}:${c.scale}:${c.rot}:${c.opacity}:${(c.text || '').length}:${(c._customCode || c.code || '').length}`).join(',');
    if (!force && cheapSig === lastSyncSig) return;
    lastSyncSig = cheapSig;

    const payload = {
      ratioIdx: detectRatioIdx(st, sw, sh),
      duration: Number(st.duration || 20),
      time: Number(st.time || 0),
      selectedId: st.selectedId || st.selId || '',
      pxPerSec: Number(st.pxPerSec || 90),
      playing: !!st.playing,
      clips: st.clips.map(c => {
        let clipCode = String(c._customCode || c.code || '');
        if (!clipCode && c._vaultId && window.Vault && typeof window.Vault.get === 'function') {
          try { const vi = window.Vault.get(c._vaultId || c._vaultName); if (vi && vi.code) clipCode = vi.code; } catch (err) { logWarn('vault-get', err); }
        }
        if (force && !clipCode && c.type === 'image' && c._el) rasterizeAsset(String(c.id), c._el, 1080, true);
        const nx = (typeof c.x === 'number' && isFinite(c.x)) ? (c.x / sw) : 0.5;
        const ny = (typeof c.y === 'number' && isFinite(c.y)) ? (c.y / sh) : 0.5;
        return {
          id: String(c.id),
          num: Number(c.num || 1),
          name: String(c.name || c.text || 'طبقة'),
          type: String(c.type || 'image').toUpperCase(),
          track: Number(c.track || 0),
          start: Number(c.start || 0),
          dur: Number(c.dur || 5),
          offset: Number(c.offset || c.inPoint || 0),
          x: nx,
          y: ny,
          scale: Number(c.scale !== undefined ? c.scale : 1),
          rot: Number(c.rot || 0),
          opacity: Number(c.opacity !== undefined ? c.opacity : 1),
          color: String(c.color || '#FFFFFF'),
          text: String(c.text || ''),
          fontSize: Number(c.fontSize || 52),
          volume: Number(c.volume !== undefined ? c.volume : 1),
          speed: Number(c.speed || 1),
          customCode: clipCode,
          propsJson: (function () { try { return JSON.stringify(c._props || {}); } catch (_) { return '{}'; } })(),
          isVault: !!c._isVault,
          lw: Number(c._lw || 0),
          lh: Number(c._lh || 0)
        };
      }),
      keyScripts: ksList
    };

    window.XNative.syncState(JSON.stringify(payload));
  }

  let rafDrawQueued = false;
  let lastReportedFrameMs = 0;
  let lastReportAt = 0;
  function requestStageRepaint() {
    if (rafDrawQueued) return;
    rafDrawQueued = true;
    requestAnimationFrame(ts => {
      rafDrawQueued = false;
      if (typeof window.drawFrame === 'function') {
        const t0 = performance.now();
        try { window.drawFrame(ts); } catch (err) { logWarn('repaint', err); }
        const dt = Math.round(performance.now() - t0);
        const now = performance.now();
        if (window.XNative.notifyJsFrameMs && (Math.abs(dt - lastReportedFrameMs) >= 12 || now - lastReportAt >= 280)) {
          lastReportedFrameMs = dt;
          lastReportAt = now;
          window.XNative.notifyJsFrameMs(dt);
        }
      }
    });
  }

  window.XNativeBridge = Object.assign(window.XNativeBridge || {}, {
    onProxyDisplayState(active) {
      window.__xmProxyActive = !!active;
      if (!active) requestStageRepaint();
    },
    onForcePause() {
      const wasPlaying = forcePauseWeb();
      if (wasPlaying) syncToNative(false);
    },
    onTimeChanged(sec, isScrub) {
      const st = getS();
      if (!st) return;
      st.time = sec;
      if (isScrub) silenceAllWebAudio(false);
      requestStageRepaint();
    },
    onSelectClip(id) {
      const st = getS();
      if (!st) return;
      st.selectedId = id || null;
      if (typeof window.selectClip === 'function') {
        try { window.selectClip(id || null); } catch (err) { logWarn('select', err); }
      } else if (typeof window.updateInspector === 'function') {
        try { window.updateInspector(); } catch (err) { logWarn('inspector', err); }
      }
      requestStageRepaint();
    },
    onClipTiming(id, startSec, durSec, offsetSec) {
      const st = getS();
      if (!st || !Array.isArray(st.clips)) return;
      const c = st.clips.find(x => String(x.id) === String(id));
      if (!c) return;
      c.start = Number(startSec);
      c.dur = Math.max(0.2, Number(durSec));
      c.offset = Math.max(0, Number(offsetSec));
      c.inPoint = c.offset;
      c._tlCommitted = true;
      if (c.start + c.dur + 2 > (st.duration || 20)) st.duration = c.start + c.dur + 2;
      requestStageRepaint();
    },
    onExportProgress(pct, spd, rem) {
      const bar = document.getElementById('xnb-bar');
      const txt = document.getElementById('xnb-stat');
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.textContent = `${pct}% · ${spd} fps · متبقي ~${rem}ث`;
    },
    onExportDone(path) {
      window.__xmExporting = false;
      const ov = document.getElementById('xm-native-exp-modal');
      if (ov) ov.style.display = 'none';
      checkModals(true);
      window.toast('تم التصدير العتادي بنجاح: ' + path);
    },
    onExportError(err) {
      window.__xmExporting = false;
      const ov = document.getElementById('xm-native-exp-modal');
      if (ov) ov.style.display = 'none';
      checkModals(true);
      window.toast(err || 'فشل التصدير');
    }
  });

  const expModal = document.createElement('div');
  expModal.id = 'xm-native-exp-modal';
  expModal.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147483640;background:rgba(7,10,12,0.88);align-items:center;justify-content:center;direction:rtl;font-family:Tajawal,sans-serif;';
  expModal.innerHTML = `
    <div style="width:min(90vw,360px);background:#101517;border:1px solid rgba(52,211,153,0.45);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:10px;color:#fff;box-shadow:0 20px 50px rgba(0,0,0,0.8);">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <strong style="color:#34D399;font-size:14px;">تصدير عتادي QuickJS + MediaCodec</strong>
        <button id="xnb-close" style="background:none;border:none;color:#94A3B8;font-size:18px;cursor:pointer;">✕</button>
      </div>
      <div id="xnb-pick" style="display:flex;flex-direction:column;gap:8px;">
        <button data-exp="60,1080,12000000" style="padding:11px;border-radius:10px;border:1px solid #34D399;background:rgba(52,211,153,0.16);color:#A7F3D0;font-weight:800;font-size:12.5px;cursor:pointer;text-align:right;">Full HD 1080p · 60fps (عتادي فائق السرعة)</button>
        <button data-exp="30,1080,8000000" style="padding:11px;border-radius:10px;border:1px solid #2DD4BF;background:rgba(45,212,191,0.12);color:#E2E8F0;font-weight:700;font-size:12.5px;cursor:pointer;text-align:right;">Full HD 1080p · 30fps (متوازن وسريع)</button>
        <button data-exp="30,720,5000000" style="padding:10px;border-radius:10px;border:1px solid #233336;background:#141B1D;color:#CBD5E1;font-weight:700;font-size:12px;cursor:pointer;text-align:right;">HD 720p · 30fps (خفيف وسريع)</button>
      </div>
      <div id="xnb-prog" style="display:none;flex-direction:column;gap:10px;align-items:center;">
        <div style="width:100%;height:8px;background:#1E293B;border-radius:99px;overflow:hidden;">
          <div id="xnb-bar" style="width:0%;height:100%;background:linear-gradient(90deg,#34D399,#2DD4BF);"></div>
        </div>
        <div id="xnb-stat" style="font-size:12px;color:#CBD5E1;font-weight:700;">جاري التحضير...</div>
        <button id="xnb-cancel" style="padding:6px 18px;border-radius:99px;border:1px solid rgba(248,113,113,0.5);background:rgba(248,113,113,0.12);color:#F87171;font-size:11px;font-weight:800;cursor:pointer;">إلغاء التصدير</button>
      </div>
    </div>
  `;
  document.body.appendChild(expModal);

  expModal.querySelector('#xnb-close').onclick = () => { expModal.style.display = 'none'; checkModals(true); };
  expModal.querySelector('#xnb-cancel').onclick = () => {
    window.__xmExporting = false;
    window.XNative.cancelExport();
  };
  expModal.querySelectorAll('[data-exp]').forEach(btn => {
    btn.onclick = async () => {
      window.__xmExporting = true;
      forcePauseWeb();
      const [fps, shortSide, br] = btn.dataset.exp.split(',').map(Number);
      expModal.querySelector('#xnb-pick').style.display = 'none';
      expModal.querySelector('#xnb-prog').style.display = 'flex';
      const bar = document.getElementById('xnb-bar');
      const stat = document.getElementById('xnb-stat');
      if (bar) bar.style.width = '2%';
      if (stat) stat.textContent = 'تجهيز الوسائط للتصدير...';
      try {
        await prepareExportAssets(msg => { if (stat) stat.textContent = msg; });
        syncToNative(true);
        if (stat) stat.textContent = 'تشغيل QuickJS + MediaCodec...';
        window.XNative.startExport(fps, shortSide, br);
      } catch (err) {
        window.__xmExporting = false;
        expModal.style.display = 'none';
        checkModals(true);
        window.toast('خطأ التجهيز: ' + (err && err.message ? err.message : err));
      }
    };
  });

  let lastObservedPlaying = false;
  function notifyPlayState(nowPlaying, st) {
    if (nowPlaying === lastObservedPlaying) return;
    lastObservedPlaying = nowPlaying;
    if (nowPlaying) {
      audioSilenced = false;
      syncToNative(true);
      window.XNative.setPlaying(true, Number((st && st.time) || 0));
    } else {
      window.XNative.setPlaying(false, Number((st && st.time) || 0));
      silenceAllWebAudio(true);
    }
  }

  function hookPlayingProperty() {
    const st = getS();
    if (!st || st.__xmPlayHooked) return;
    st.__xmPlayHooked = true;
    let val = !!st.playing;
    try {
      Object.defineProperty(st, 'playing', {
        configurable: true,
        enumerable: true,
        get() { return val; },
        set(v) {
          const next = !!v;
          if (val !== next) {
            val = next;
            notifyPlayState(next, st);
          }
        }
      });
    } catch (err) {
      logWarn('play-hook', err);
    }
  }

  let uiSyncTimer = 0;
  function scheduleUiSync(delayMs) {
    clearTimeout(uiSyncTimer);
    uiSyncTimer = setTimeout(() => {
      checkModals(false);
      if (!window.__xmEditingActive && !window.__xmExporting) {
        syncToNative(false);
      }
    }, delayMs);
  }

  window.addEventListener('click', (e) => {
    const expBtn = e.target && e.target.closest ? e.target.closest('#btn-export, .export-btn') : null;
    if (expBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const st = getS();
      const hasKs = getCachedKeyScripts().some(x => x && x.enabled && x.code);
      if ((!st || !Array.isArray(st.clips) || !st.clips.length) && !hasKs) {
        window.toast('أضف طبقة أو سكريبت واحد على الأقل قبل التصدير');
        return;
      }
      forcePauseWeb();
      syncToNative(true);
      expModal.querySelector('#xnb-pick').style.display = 'flex';
      expModal.querySelector('#xnb-prog').style.display = 'none';
      expModal.style.display = 'flex';
      checkModals(true);
      return;
    }
    scheduleUiSync(160);
  }, true);

  window.addEventListener('change', () => scheduleUiSync(180), true);
  window.addEventListener('resize', () => { reportLayoutBounds(true); checkModals(true); });

  setInterval(() => {
    hookPlayingProperty();
    const st = getS();
    if (st) notifyPlayState(!!st.playing, st);
    checkModals(false);
    if (!window.__xmEditingActive && !window.__xmExporting && (!st || !st.playing)) {
      syncToNative(false);
    }
  }, 3000);

  setTimeout(() => { hookPlayingProperty(); checkModals(true); reportLayoutBounds(true); syncToNative(true); requestStageRepaint(); }, 300);
  setTimeout(() => { hookPlayingProperty(); checkModals(true); reportLayoutBounds(true); syncToNative(false); }, 1100);
})();
