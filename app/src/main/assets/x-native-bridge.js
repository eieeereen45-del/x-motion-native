/* === x$ Native Hybrid Bridge v14 (Full Live Stage + 120Hz Decoupled Timeline + QuickJS 100fps Export) === */
(function () {
  'use strict';
  if (!window.XNative) return;

  const getS = () => (typeof S !== 'undefined' ? S : window.S);
  const syncedImages = new Set();
  const uploadedAssets = new Set();
  const uploadedAudios = new Set();
  const trackedWebImages = new Map();

  // تتبّع تلقائي لأي new Image() تستخدمه السكريبتات (مثل أيقونات Iconify)
  (function hookImageTracker() {
    const OrigImage = window.Image;
    if (!OrigImage || OrigImage.__xmTracked) return;
    const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    function TrackedImage(w, h) {
      const im = new OrigImage(w, h);
      if (desc && desc.set) {
        Object.defineProperty(im, "src", {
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

  function rasterizeAndUpload(key, imgEl, maxDim) {
    if (!key || !imgEl || uploadedAssets.has(key)) return;
    const w = imgEl.naturalWidth || imgEl.width || 0;
    const h = imgEl.naturalHeight || imgEl.height || 0;
    if (w < 2 || h < 2) return;
    try {
      const sc = Math.min(1, (maxDim || 384) / Math.max(w, h));
      const cv = document.createElement("canvas");
      cv.width = Math.max(2, Math.round(w * sc));
      cv.height = Math.max(2, Math.round(h * sc));
      cv.getContext("2d").drawImage(imgEl, 0, 0, cv.width, cv.height);
      const b64 = (cv.toDataURL("image/png").split(",")[1]) || "";
      if (b64) {
        window.XNative.registerAssetBitmap(String(key), b64);
        uploadedAssets.add(key);
      }
    } catch (e) {}
  }

  async function prepareExportAssets() {
    // أ) رفع كل أيقونات وصور السكريبتات المحمّلة (Iconify + الكاشات العالمية)
    trackedWebImages.forEach((im, url) => {
      if (im && im.complete && im.naturalWidth > 0) rasterizeAndUpload(url, im, 384);
    });
    for (const k of Object.keys(window)) {
      if (!k.startsWith("__xm")) continue;
      const obj = window[k];
      if (obj && typeof obj === "object" && !obj.tagName) {
        for (const sub of Object.values(obj)) {
          if (sub && sub.tagName === "IMG" && sub.complete && sub.naturalWidth > 0 && sub.src) {
            rasterizeAndUpload(sub.src, sub, 384);
          }
        }
      }
    }
    // ب) رفع صور الطبقات والصوتيات غير المرفوعة بعد
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    for (const c of st.clips) {
      if ((c.type === "image" || c.type === "video") && c._el) {
        rasterizeAndUpload(String(c.id), c._el, 1080);
      } else if (c.type === "audio" && !uploadedAudios.has(c.id)) {
        try {
          let blob = c._savedBlob || null;
          if (!blob && c._el && c._el.src) {
            blob = await (await fetch(c._el.src)).blob();
          }
          if (blob) {
            const buf = new Uint8Array(await blob.arrayBuffer());
            const chunkSz = 393216; // 384KB لكل دفعة
            for (let off = 0; off < buf.length; off += chunkSz) {
              const slice = buf.subarray(off, Math.min(buf.length, off + chunkSz));
              let bin = "";
              for (let j = 0; j < slice.length; j += 8192) {
                bin += String.fromCharCode.apply(null, slice.subarray(j, j + 8192));
              }
              window.XNative.saveAudioChunk(String(c.id), btoa(bin), off > 0);
            }
            uploadedAudios.add(c.id);
          }
        } catch (e) {}
      }
    }
  }

  // إبقاء #stage-canvas ظاهراً 100% لتعمل جميع السكريبتات والصور والخزنة دون أي شاشة سوداء
  const stEl = document.createElement('style');
  stEl.textContent = `
    #stage-canvas { visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; }
    .timeline-wrap > * { display: none !important; pointer-events: none !important; }
    body.xm-tour-active .timeline-wrap > * { display: block !important; }
    #btn-play-main, .play-btn { transform: translateY(-12px) !important; }
    #toast, .toast { display: none !important; opacity: 0 !important; pointer-events: none !important; }
  `;
  document.head.appendChild(stEl);

  window.__xmProxyActive = false;
  (function hookProxyDrawSkip() {
    var installed = false;
    function tryWrap() {
      if (installed || typeof window.drawFrame !== "function") return;
      installed = true;
      var origDraw = window.drawFrame;
      window.drawFrame = function () {
        if (window.__xmProxyActive) return;
        return origDraw.apply(this, arguments);
      };
    }
    tryWrap();
    setTimeout(tryWrap, 400);
    setTimeout(tryWrap, 1200);
  })();

  window.toast = function (msg) {
    try { window.XNative.showToast(String(msg || '')); } catch (e) {}
  };

  // منع تايملاين HTML المخفي من استهلاك CPU أثناء التشغيل
  const origSyncScroll = window.syncScrollToTime;
  window.syncScrollToTime = function () {
    if (!document.body.classList.contains('xm-tour-active')) return;
    if (typeof origSyncScroll === 'function') return origSyncScroll.apply(this, arguments);
  };

  function silenceAllWebAudio() {
    try { if (window.XTurboAudio && window.XTurboAudio.stopAllAudio) window.XTurboAudio.stopAllAudio(); } catch (e) {}
    try { if (window.XCoreEngine && window.XCoreEngine.AudioEngine) window.XCoreEngine.AudioEngine.stop(); } catch (e) {}
    try { document.querySelectorAll('audio, video').forEach(el => { if (!el.paused) el.pause(); }); } catch (e) {}
  }

  function forcePauseWeb() {
    const st = getS();
    if (st && st.playing) {
      st.playing = false;
      const playBtn = document.getElementById('btn-play-main') || document.querySelector('.play-btn');
      if (playBtn) {
        playBtn.classList.remove('playing', 'active');
        if (playBtn.querySelector('[data-lucide="pause"]')) {
          playBtn.innerHTML = '<i data-lucide="play"></i>';
          if (window.lucide) try { window.lucide.createIcons(); } catch (e) {}
        }
      }
    }
    silenceAllWebAudio();
  }

  function reportStageBounds() {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const stCv = document.getElementById("stage-canvas");
    if (stCv && window.XNative.setStageNorm) {
      const r = stCv.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        window.XNative.setStageNorm(r.left / vw, r.top / vh, r.width / vw, r.height / vh);
      }
    }
  }
  function reportTimelineBounds() {
    reportStageBounds();
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const tlEl = document.querySelector('.timeline-wrap');
    if (tlEl) {
      const r = tlEl.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        window.XNative.setTimelineNorm(r.left / vw, r.top / vh, r.width / vw, r.height / vh);
      }
    }
  }

  let wasTourOpen = false;
  let lastModalState = null;
  function checkModals() {
    let open = false;
    let tourOpen = false;
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;

    const tourOv = document.getElementById('xm-g-ov');
    if (tourOv && getComputedStyle(tourOv).display !== 'none') {
      open = true;
      tourOpen = true;
    }

    if (tourOpen !== wasTourOpen) {
      wasTourOpen = tourOpen;
      document.body.classList.toggle('xm-tour-active', tourOpen);
      if (tourOpen && typeof window.renderTimeline === 'function') {
        try { window.renderTimeline(); } catch (e) {}
      }
    }

    if (!open) {
      const splash = document.querySelector('#x-splash-ov, #splash-ov, .splash-ov, video[src*="splash"]');
      if (splash) {
        const cs = getComputedStyle(splash);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05 && splash.offsetWidth > 50) {
          open = true;
        }
      }
    }

    if (!open) {
      const candidates = document.querySelectorAll('.modal, .modal-ov, .overlay, [id$="-modal"], [id$="-ov"], [id*="modal"], .popup, .sheet');
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.05) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 100 && r.height > 80 && r.left < vw && r.top < vh) {
          open = true;
          break;
        }
      }
    }

    if (open !== lastModalState) {
      lastModalState = open;
      window.XNative.setModalOpen(open);
    }
  }

  function uploadClipImageOnce(c) {
    if (!c) return;
    const el = c._el;
    if (!el) return;
    const key = c.id + '_' + (el.src ? el.src.length : 0);
    if (syncedImages.has(key)) return;
    if (el.tagName === 'IMG' && (!el.complete || !el.naturalWidth)) return;
    if (el.tagName === 'VIDEO' && el.readyState < 2) return;
    try {
      const w = el.naturalWidth || el.videoWidth || el.width || 0;
      const h = el.naturalHeight || el.videoHeight || el.height || 0;
      if (w < 2 || h < 2) return;
      const sc = Math.min(1, 1080 / Math.max(w, h));
      const cv = document.createElement('canvas');
      cv.width = Math.max(2, Math.round(w * sc));
      cv.height = Math.max(2, Math.round(h * sc));
      cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
      const b64 = (cv.toDataURL('image/png').split(',')[1]) || '';
      if (b64) {
        syncedImages.add(key);
        window.XNative.registerClipBitmap(String(c.id), b64);
      }
    } catch (e) {}
  }

  function detectRatioIdx(st, sw, sh) {
    const r = String(st.ratio || st.aspect || '');
    if (r === '9:16' || sh > sw) return 1;
    if (r === '1:1' || Math.abs(sw - sh) < 10) return 2;
    return 0;
  }

  let lastSyncSig = '';
  function syncToNative(force) {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    if (!force && st.playing) return;

    const stageCv = document.getElementById('stage-canvas');
    const sw = (stageCv && stageCv.width) ? stageCv.width : 960;
    const sh = (stageCv && stageCv.height) ? stageCv.height : 540;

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
          try { const vi = window.Vault.get(c._vaultId || c._vaultName); if (vi && vi.code) clipCode = vi.code; } catch (e) {}
        }
        if (!clipCode && (c.type === 'image' || c.type === 'video')) uploadClipImageOnce(c);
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
          propsJson: (function () { try { return JSON.stringify(c._props || {}); } catch (e) { return '{}'; } })(),
          isVault: !!c._isVault,
          lw: Number(c._lw || 0),
          lh: Number(c._lh || 0)
        };
      }),
      keyScripts: (() => {
        try { return JSON.parse(localStorage.getItem('x_key_scripts_v1') || '[]'); } catch (e) { return []; }
      })()
    };

    const json = JSON.stringify(payload);
    if (!force && json === lastSyncSig) return;
    lastSyncSig = json;
    trackedWebImages.forEach((im, url) => {
      if (im && im.complete && im.naturalWidth > 0 && !uploadedAssets.has(url)) rasterizeAndUpload(url, im, 384);
    });
    window.XNative.syncState(json);
  }

  let rafDrawQueued = false;
  function requestStageRepaint() {
    if (rafDrawQueued) return;
    rafDrawQueued = true;
    requestAnimationFrame(ts => {
      rafDrawQueued = false;
      if (typeof window.drawFrame === 'function') {
        try { window.drawFrame(ts); } catch (e) {}
      }
    });
  }

  window.XNativeBridge = {
    onProxyDisplayState(active) {
      window.__xmProxyActive = !!active;
      if (!active) requestStageRepaint();
    },
    onForcePause() {
      forcePauseWeb();
      syncToNative(true);
    },
    onTimeChanged(sec, isScrub) {
      const st = getS();
      if (!st) return;
      st.time = sec;
      if (isScrub) silenceAllWebAudio();
      requestStageRepaint();
    },
    onSelectClip(id) {
      const st = getS();
      if (!st) return;
      st.selectedId = id || null;
      if (typeof window.selectClip === 'function') {
        try { window.selectClip(id || null); } catch (e) {}
      } else if (typeof window.updateInspector === 'function') {
        try { window.updateInspector(); } catch (e) {}
      }
      requestStageRepaint();
      setTimeout(reportTimelineBounds, 40);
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
      if (window.XAutosave && typeof window.XAutosave.saveNow === 'function') {
        window.XAutosave.saveNow(false);
      }
    },
    onExportProgress(pct, spd, rem) {
      const bar = document.getElementById('xnb-bar');
      const txt = document.getElementById('xnb-stat');
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.textContent = `${pct}% · ${spd} fps · متبقي ~${rem}ث`;
    },
    onExportDone(path) {
      const ov = document.getElementById('xm-native-exp-modal');
      if (ov) ov.style.display = 'none';
      checkModals();
      window.toast('تم التصدير العتادي بنجاح: ' + path);
    },
    onExportError(err) {
      const ov = document.getElementById('xm-native-exp-modal');
      if (ov) ov.style.display = 'none';
      checkModals();
      window.toast(err || 'فشل التصدير');
    }
  };

  // نافذة التصدير العتادي QuickJS + MediaCodec Surface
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

  expModal.querySelector('#xnb-close').onclick = () => { expModal.style.display = 'none'; checkModals(); };
  expModal.querySelector('#xnb-cancel').onclick = () => { window.XNative.cancelExport(); };
  expModal.querySelectorAll('[data-exp]').forEach(btn => {
    btn.onclick = async () => {
      forcePauseWeb();
      const [fps, shortSide, br] = btn.dataset.exp.split(',').map(Number);
      expModal.querySelector('#xnb-pick').style.display = 'none';
      expModal.querySelector('#xnb-prog').style.display = 'flex';
      document.getElementById('xnb-bar').style.width = '2%';
      document.getElementById('xnb-stat').textContent = 'تجهيز الأيقونات والصوت...';
      await prepareExportAssets();
      syncToNative(true);
      document.getElementById('xnb-stat').textContent = 'تشغيل QuickJS + MediaCodec...';
      window.XNative.startExport(fps, shortSide, br);
    };
  });

  window.addEventListener('click', (e) => {
    const expBtn = e.target && e.target.closest ? e.target.closest('#btn-export, .export-btn') : null;
    if (expBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const st = getS();
      const hasKs = (() => { try { return JSON.parse(localStorage.getItem('x_key_scripts_v1') || '[]').some(x => x.enabled && x.code); } catch (e) { return false; } })();
      if ((!st || !Array.isArray(st.clips) || !st.clips.length) && !hasKs) {
        window.toast('أضف طبقة أو سكريبت واحد على الأقل قبل التصدير');
        return;
      }
      forcePauseWeb();
      syncToNative(true);
      expModal.querySelector('#xnb-pick').style.display = 'flex';
      expModal.querySelector('#xnb-prog').style.display = 'none';
      expModal.style.display = 'flex';
      checkModals();
      return;
    }
    setTimeout(() => { checkModals(); reportTimelineBounds(); syncToNative(false); }, 80);
  }, true);

  // مراقبة تلقائية لحالة التشغيل S.playing لبدء/إيقاف ساعة Kotlin 120Hz فوراً
  let lastObservedPlaying = false;
  setInterval(() => {
    const st = getS();
    if (!st) return;
    const nowPlaying = !!st.playing;
    if (nowPlaying !== lastObservedPlaying) {
      lastObservedPlaying = nowPlaying;
      if (nowPlaying) {
        syncToNative(true);
        window.XNative.setPlaying(true, Number(st.time || 0));
      } else {
        window.XNative.setPlaying(false, Number(st.time || 0));
        silenceAllWebAudio();
      }
    }
  }, 50);

  window.addEventListener('resize', () => { reportTimelineBounds(); checkModals(); });
  setInterval(() => {
    checkModals();
    const st = getS();
    if (!st || !st.playing) {
      reportTimelineBounds();
      syncToNative(false);
    }
  }, 550);

  setTimeout(() => { checkModals(); reportTimelineBounds(); syncToNative(true); requestStageRepaint(); }, 300);
  setTimeout(() => { checkModals(); reportTimelineBounds(); syncToNative(true); requestStageRepaint(); }, 1000);
})();
