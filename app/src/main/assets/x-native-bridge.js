/* === x$ Native Hybrid Bridge (Original x$ UI + Native 120Hz Timeline + 80fps MediaCodec) === */
(function () {
  'use strict';
  if (!window.XNative) return;

  const getS = () => (typeof S !== 'undefined' ? S : window.S);
  const syncedImages = new Set();

  // 1) جعل خلفية المسرح والتايملاين شفافتين ليظهر تحتهما محرك Kotlin الأصلي
  const style = document.createElement('style');
  style.textContent = `
    html, body, .main-area, .stage-wrap, .timeline-wrap {
      background: transparent !important;
    }
    #stage-canvas {
      opacity: 0 !important;
      pointer-events: none !important;
    }
    .timeline-wrap {
      border-top: 1px solid #1B2629 !important;
    }
    .timeline-wrap > * {
      opacity: 0 !important;
      pointer-events: none !important;
    }
    /* إبقاء الأشرطة واللوحة اليمنى والنوافذ المنبثقة معتمة وواضحة 100% */
    .left-bar, .right-panel {
      background: #101517 !important;
      position: relative;
      z-index: 20;
    }
  `;
  document.head.appendChild(style);

  // 2) إبلاغ Kotlin بإحداثيات المسرح والتايملاين لتوجيه اللمس بسرعة 120Hz
  function reportLayoutBounds() {
    const dpr = window.devicePixelRatio || 1;
    const stCv = document.getElementById('stage-canvas') || document.querySelector('.stage-wrap');
    const tlEl = document.querySelector('.timeline-wrap');
    if (stCv) {
      const r = stCv.getBoundingClientRect();
      window.XNative.setStageRect(
        Math.round(r.left * dpr), Math.round(r.top * dpr),
        Math.round(r.width * dpr), Math.round(r.height * dpr)
      );
    }
    if (tlEl) {
      const r = tlEl.getBoundingClientRect();
      window.XNative.setTimelineRect(
        Math.round(r.left * dpr), Math.round(r.top * dpr),
        Math.round(r.width * dpr), Math.round(r.height * dpr)
      );
    }
  }

  // 3) كشف فتح أي نافذة منبثقة (مفتاح السكريبتات، الخزنة، القص، PLP...) لتحويل اللمس للواجهة
  function checkModals() {
    let open = false;
    const modals = document.querySelectorAll('.modal, .modal-ov, .overlay, [id$="-modal"], [id$="-ov"]');
    for (let i = 0; i < modals.length; i++) {
      const el = modals[i];
      const cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05) {
        if (el.offsetWidth > 80 && el.offsetHeight > 80) { open = true; break; }
      }
    }
    window.XNative.setModalOpen(open);
  }

  // 4) رفع صور الطبقات مرة واحدة إلى GPU Bitmap داخل Kotlin
  function uploadClipImageOnce(c) {
    if (!c || syncedImages.has(c.id)) return;
    const el = c._el;
    if (!el) return;
    if (el.tagName === 'IMG' && (!el.complete || !el.naturalWidth)) return;
    if (el.tagName === 'VIDEO' && el.readyState < 2) return;
    try {
      const w = el.naturalWidth || el.videoWidth || el.width || 0;
      const h = el.naturalHeight || el.videoHeight || el.height || 0;
      if (w < 2 || h < 2) return;
      const maxDim = 1080;
      const sc = Math.min(1, maxDim / Math.max(w, h));
      const cv = document.createElement('canvas');
      cv.width = Math.max(2, Math.round(w * sc));
      cv.height = Math.max(2, Math.round(h * sc));
      cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
      const dataUrl = cv.toDataURL('image/png');
      const b64 = dataUrl.split(',')[1] || '';
      if (b64) {
        syncedImages.add(c.id);
        window.XNative.registerClipBitmap(String(c.id), b64);
      }
    } catch (e) {}
  }

  // 5) مزامنة حالة المشروع من واجهة x$ إلى المحرك الأصلي
  let lastSyncSig = '';
  function syncToNative(force) {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    const stageCv = document.getElementById('stage-canvas');
    const sw = (stageCv && stageCv.width) ? stageCv.width : 960;
    const sh = (stageCv && stageCv.height) ? stageCv.height : 540;

    const payload = {
      ratioIdx: st.ratioIdx || 0,
      duration: Number(st.duration || 20),
      time: Number(st.time || 0),
      selectedId: st.selectedId || '',
      pxPerSec: Number(st.pxPerSec || 90),
      playing: !!st.playing,
      clips: st.clips.map(c => {
        if (c.type === 'image' || c.type === 'video' || c._isVault) uploadClipImageOnce(c);
        const nx = (typeof c.x === 'number') ? (c.x > 1.5 || c.x < -0.5 ? c.x / sw : c.x) : 0.5;
        const ny = (typeof c.y === 'number') ? (c.y > 1.5 || c.y < -0.5 ? c.y / sh : c.y) : 0.5;
        return {
          id: String(c.id),
          num: Number(c.num || 1),
          name: String(c.name || 'طبقة'),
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
          speed: Number(c.speed || 1)
        };
      }),
      keyScripts: (() => {
        try { return JSON.parse(localStorage.getItem('x_key_scripts_v1') || '[]'); } catch (e) { return []; }
      })()
    };

    const json = JSON.stringify(payload);
    if (!force && json === lastSyncSig) return;
    lastSyncSig = json;
    window.XNative.syncState(json);
  }

  // 6) استقبال التحديثات الفورية من التايملاين والمسرح الأصلي (120Hz) إلى واجهة x$
  window.XNativeBridge = {
    onTimeChanged(sec) {
      const st = getS();
      if (st) st.time = sec;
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
    },
    onClipTransformed(id, nx, ny, startSec) {
      const st = getS();
      if (!st || !Array.isArray(st.clips)) return;
      const c = st.clips.find(x => String(x.id) === String(id));
      if (!c) return;
      const stageCv = document.getElementById('stage-canvas');
      const sw = (stageCv && stageCv.width) ? stageCv.width : 960;
      const sh = (stageCv && stageCv.height) ? stageCv.height : 540;
      if (nx >= 0) c.x = nx * sw;
      if (ny >= 0) c.y = ny * sh;
      if (startSec >= 0) c.start = startSec;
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
      if (typeof toast === 'function') toast('تم التصدير العتادي بنجاح: ' + path);
    },
    onExportError(err) {
      const ov = document.getElementById('xm-native-exp-modal');
      if (ov) ov.style.display = 'none';
      checkModals();
      if (typeof toast === 'function') toast(err || 'فشل التصدير');
    }
  };

  // 7) نافذة تصدير مصممة بنفس هوية x$ الزمردية (بدون AlertDialog أندرويد)
  const expModal = document.createElement('div');
  expModal.id = 'xm-native-exp-modal';
  expModal.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147483640;background:rgba(7,10,12,0.88);align-items:center;justify-content:center;direction:rtl;font-family:Tajawal,sans-serif;';
  expModal.innerHTML = `
    <div style="width:min(90vw,360px);background:#101517;border:1px solid rgba(52,211,153,0.45);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:10px;color:#fff;box-shadow:0 20px 50px rgba(0,0,0,0.8);">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <strong style="color:#34D399;font-size:14px;">تصدير عتادي أصلي (MediaCodec Surface)</strong>
        <button id="xnb-close" style="background:none;border:none;color:#94A3B8;font-size:18px;cursor:pointer;">✕</button>
      </div>
      <div id="xnb-pick" style="display:flex;flex-direction:column;gap:8px;">
        <button data-exp="60,1080,12000000" style="padding:11px;border-radius:10px;border:1px solid #34D399;background:rgba(52,211,153,0.16);color:#A7F3D0;font-weight:800;font-size:12.5px;cursor:pointer;text-align:right;">Full HD 1080p · 60fps (عتادي فائق السرعة)</button>
        <button data-exp="30,1080,8000000" style="padding:11px;border-radius:10px;border:1px solid #2DD4BF;background:rgba(45,212,191,0.12);color:#E2E8F0;font-weight:700;font-size:12.5px;cursor:pointer;text-align:right;">Full HD 1080p · 30fps (متوازن وسريع)</button>
        <button data-exp="30,720,5000000" style="padding:10px;border-radius:10px;border:1px solid #233336;background:#141B1D;color:#CBD5E1;font-weight:700;font-size:12px;cursor:pointer;text-align:right;">HD 720p · 30fps (حجم خفيف)</button>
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
    btn.onclick = () => {
      syncToNative(true);
      const [fps, shortSide, br] = btn.dataset.exp.split(',').map(Number);
      expModal.querySelector('#xnb-pick').style.display = 'none';
      expModal.querySelector('#xnb-prog').style.display = 'flex';
      document.getElementById('xnb-bar').style.width = '0%';
      document.getElementById('xnb-stat').textContent = 'تشغيل مشفّر MediaCodec...';
      window.XNative.startExport(fps, shortSide, br);
    };
  });

  // اعتراض زر التصدير الأصلي وزر التشغيل الأصلي
  document.addEventListener('click', (e) => {
    const expBtn = e.target && e.target.closest ? e.target.closest('#btn-export') : null;
    if (expBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      expModal.querySelector('#xnb-pick').style.display = 'flex';
      expModal.querySelector('#xnb-prog').style.display = 'none';
      expModal.style.display = 'flex';
      checkModals();
      return;
    }
    const playBtn = e.target && e.target.closest ? e.target.closest('#btn-play-main, .play-btn') : null;
    if (playBtn) {
      setTimeout(() => {
        const st = getS();
        if (st) window.XNative.setPlaying(!!st.playing);
      }, 25);
    }
  }, true);

  // مراقبة تغيرات الواجهة وتحديث الإحداثيات والمزامنة
  const mo = new MutationObserver(() => { checkModals(); reportLayoutBounds(); });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

  window.addEventListener('resize', reportLayoutBounds);
  setInterval(() => { syncToNative(false); checkModals(); }, 180);
  setTimeout(() => { reportLayoutBounds(); checkModals(); syncToNative(true); }, 300);
  setTimeout(() => { reportLayoutBounds(); syncToNative(true); }, 1000);
})();
