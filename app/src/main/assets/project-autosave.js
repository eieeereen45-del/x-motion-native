/* === x$ Reliable Autosave & Full Vault/Media Restore === */
(function () {
  'use strict';

  const DB_NAME = 'x_motion_autosave_db';
  const STORE_NAME = 'projects';
  const KEY_LATEST = 'latest_project_v2';
  const getS = () => (typeof S !== 'undefined' ? S : window.S);

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbPut(key, val) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function dbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const r = tx.objectStore(STORE_NAME).get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(r.error);
    });
  }

  async function dbDelete(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function extractClipBlob(c) {
    if (!c || c._isVault || c._vaultId) return null; // قطع الخزنة تُبنى برمجياً ولا تحتاج حفظ كانفاس ثقيل
    if (c._savedBlob instanceof Blob) return c._savedBlob;
    try {
      const src = (c._chroma && c._chroma.video && c._chroma.video.src)
        || (c._el && c._el.src)
        || c.src || '';
      if (src && (src.startsWith('blob:') || src.startsWith('data:'))) {
        const b = await (await fetch(src)).blob();
        c._savedBlob = b;
        return b;
      }
      if (c._el && c._el.tagName === 'CANVAS' && c._el.width > 1) {
        const b = await new Promise(res => c._el.toBlob(res, 'image/png'));
        if (b) c._savedBlob = b;
        return b;
      }
    } catch (e) {}
    return null;
  }

  let saving = false;
  let dirty = false;

  async function saveProjectNow(showMsg = false) {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    if (saving) { dirty = true; return; }
    saving = true;
    try {
      const serialized = [];
      for (const c of st.clips) {
        const blob = await extractClipBlob(c);
        serialized.push({
          id: c.id,
          num: c.num,
          type: c.type,
          name: c.name,
          track: c.track,
          start: Number(c.start || 0),
          dur: Number(c.dur || 3),
          offset: Number(c.offset || c.inPoint || 0),
          inPoint: Number(c.offset || c.inPoint || 0),
          speed: Number(c.speed || 1),
          x: c.x, y: c.y, scale: c.scale, rot: c.rot,
          opacity: c.opacity, volume: c.volume, color: c.color,
          text: c.text, font: c.font, fontSize: c.fontSize,
          code: c.code || '',
          crop: c.crop || null,
          _tlCommitted: !!c._tlCommitted,
          // خصائص قطع الخزنة المرئية
          _isVault: !!c._isVault,
          _vaultId: c._vaultId || null,
          _vaultName: c._vaultName || '',
          _customCode: c._customCode || '',
          _props: c._props || null,
          _lw: c._lw || 0,
          _lh: c._lh || 0,
          _svgLayout: c._svgLayout || null,
          _svg: c._svg ? { svgText: c._svg.svgText, fill: c._svg.fill, d: c._svg.d, bw: c._svg.bw, bh: c._svg.bh } : null,
          blob: blob || null,
          chromaCfg: c._chroma ? {
            targets: c._chroma.targets, maxDist: c._chroma.maxDist,
            softBand: c._chroma.softBand, smoothLevel: c._chroma.smoothLevel,
            isRemove: c._chroma.isRemove, edgeOnly: c._chroma.edgeOnly
          } : null
        });
      }

      await dbPut(KEY_LATEST, {
        version: 2,
        savedAt: Date.now(),
        ratioIdx: st.ratioIdx || 0,
        duration: st.duration || 20,
        time: st.time || 0,
        clips: serialized,
        keyScripts: JSON.parse(localStorage.getItem("x_key_scripts_v1") || "[]"),
        vault: JSON.parse(localStorage.getItem("x_motion_vault_v1") || "[]")
      });

      if (showMsg && typeof toast === 'function') toast('تم حفظ المشروع بالكامل ✓');
    } catch (e) {
      if (showMsg && typeof toast === 'function') toast('تعذر حفظ المشروع');
    } finally {
      saving = false;
      if (dirty) { dirty = false; saveProjectNow(false); }
    }
  }

  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (!window.__xmEditingActive && !window.__xmExporting && !(window.S && window.S.playing)) saveProjectNow(false); }, 2500);
  }

  async function clearSavedProject() {
    clearTimeout(saveTimer);
    try { await dbDelete(KEY_LATEST); } catch (e) {}
    try { await dbDelete('latest_project_v1'); } catch (e) {}
  }

  async function restoreProject() {
    const st = getS();
    if (!st) return;
    try {
      const data = (await dbGet(KEY_LATEST)) || (await dbGet('latest_project_v1'));
      if (!data || !Array.isArray(data.clips) || !data.clips.length) return;

      if (typeof data.ratioIdx === 'number' && typeof RATIOS !== 'undefined' && RATIOS[data.ratioIdx]) {
        st.ratioIdx = data.ratioIdx;
        const r = RATIOS[st.ratioIdx];
        const cv = document.getElementById('stage-canvas');
        if (cv) {
          cv.width = r.w; cv.height = r.h;
          cv.style.aspectRatio = r.w + ' / ' + r.h;
        }
        const hud = document.getElementById('hud-ratio');
        if (hud) hud.textContent = r.label;
      }

      const stageCv = document.getElementById('stage-canvas');
      const sw = stageCv ? stageCv.width : 960;
      const sh = stageCv ? stageCv.height : 540;
      const restored = [];

      for (const item of data.clips) {
        const c = {
          id: item.id,
          num: item.num,
          type: item.type,
          name: item.name,
          track: item.track,
          start: Number(item.start || 0),
          dur: Number(item.dur || 3),
          offset: Number(item.offset || item.inPoint || 0),
          inPoint: Number(item.offset || item.inPoint || 0),
          speed: Number(item.speed || 1),
          x: item.x, y: item.y, scale: item.scale, rot: item.rot,
          opacity: item.opacity !== undefined ? item.opacity : 1,
          volume: item.volume !== undefined ? item.volume : 1,
          color: item.color, text: item.text, font: item.font, fontSize: item.fontSize,
          code: item.code || '',
          crop: item.crop || null,
          _tlCommitted: !!item._tlCommitted,
          _savedBlob: item.blob || null,
          _el: null
        };

        // استعادة قطع الخزنة بشكل كامل ونشط
        if (item._isVault || item._vaultId) {
          c._isVault = true;
          c._vaultId = item._vaultId;
          c._vaultName = item._vaultName || item.name;
          c._customCode = item._customCode || '';
          c._props = item._props || {};
          c._lw = item._lw || sw;
          c._lh = item._lh || sh;
          const vcv = document.createElement('canvas');
          vcv.width = c._lw;
          vcv.height = c._lh;
          c._el = vcv;
          c._vctx = vcv.getContext('2d');
          c._lastT = -999;
          if (c._customCode) {
            try { c._customFn = new Function('ctx', 'w', 'h', 'lt', 'p', 'dur', 'props', 'M', c._customCode); } catch (e) {}
          }
        } else if (item.blob) {
          const url = URL.createObjectURL(item.blob);
          if (item.chromaCfg) {
            const v = document.createElement('video');
            v.src = url; v.playsInline = true; v.preload = 'auto'; v.muted = false;
            const outCv = document.createElement('canvas');
            outCv.width = 480; outCv.height = 480;
            v.onloadedmetadata = () => {
              const vw = v.videoWidth || 480, vh = v.videoHeight || 480;
              const sc = Math.min(480 / vw, 480 / vh, 1);
              outCv.width = Math.max(8, Math.round(vw * sc));
              outCv.height = Math.max(8, Math.round(vh * sc));
            };
            c._el = outCv;
            c._chroma = { video: v, canvas: outCv, ctx: outCv.getContext('2d', { willReadFrequently: true }), ...item.chromaCfg, lastRenderedT: -1 };
          } else if (c.type === 'image') {
            const img = new Image();
            img.onload = () => { if (typeof drawFrame === 'function') requestAnimationFrame(ts => drawFrame(ts)); };
            img.src = url;
            c._el = img;
          } else if (c.type === 'video') {
            const v = document.createElement('video');
            v.src = url; v.playsInline = true; v.preload = 'auto';
            c._el = v;
          } else if (c.type === 'audio') {
            const aud = new Audio();
            aud.src = url; aud.preload = 'auto';
            c._el = aud;
            if (window.XCoreEngine && window.XCoreEngine.AudioEngine && window.XCoreEngine.AudioEngine.decode) {
              window.XCoreEngine.AudioEngine.decode(c);
            }
          }
        }

        if (item._svgLayout) c._svgLayout = item._svgLayout;
        if (item._svg) c._svg = Object.assign({}, item._svg, { path2d: item._svg.d ? new Path2D(item._svg.d) : null });
        if (typeof compileClipCode === 'function') compileClipCode(c);
        restored.push(c);
      }

      st.playing = false;
      st.selectedId = null;
      if (Array.isArray(data.keyScripts)) localStorage.setItem("x_key_scripts_v1", JSON.stringify(data.keyScripts));
      if (Array.isArray(data.vault) && data.vault.length) localStorage.setItem("x_motion_vault_v1", JSON.stringify(data.vault));
      if (typeof window.XKeyScriptsReload === "function") window.XKeyScriptsReload();
      st.clips = restored;
      st.duration = Math.max(data.duration || 20, ...restored.map(x => (x.start || 0) + (x.dur || 0) + 2));
      st.time = Math.max(0, data.time || 0);

      if (typeof renderTimeline === 'function') renderTimeline();
      if (typeof syncScrollToTime === 'function') syncScrollToTime();
      if (typeof updateInspector === 'function') updateInspector();
      if (typeof drawFrame === 'function') requestAnimationFrame(ts => drawFrame(ts));
      if (typeof toast === 'function') toast('تم استعادة مشروعك (' + restored.length + ' قطع)');
    } catch (e) {
      console.error('restoreProject:', e);
    }
  }

  const saveBtn = document.getElementById('btn-save-proj');
  if (saveBtn) {
    const origSave = saveBtn.onclick;
    saveBtn.onclick = () => {
      saveProjectNow(true);
      if (typeof origSave === 'function') { try { origSave(); } catch (e) {} }
    };
  }

  window.addEventListener('pointerup', scheduleSave, true);
  window.addEventListener('change', scheduleSave, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveProjectNow(false);
  });
  window.addEventListener('pagehide', () => saveProjectNow(false));
  window.addEventListener('blur', () => saveProjectNow(false));
  window.addEventListener('beforeunload', () => saveProjectNow(false));

  window.XAutosave = { saveNow: saveProjectNow, clearSaved: clearSavedProject, restore: restoreProject };
  setTimeout(restoreProject, 220);
})();
