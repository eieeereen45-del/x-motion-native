
// === [AUTO-PATCH] HiDPI Canvas Fix + Direct Disk Persistence ===
(function () {
  const DISK_DIR = 'xmotion_vault';
  const DISK_FILE = 'vault.json';

  window.__vaultSaveDisk = function (itemsArr) {
    try {
      if (typeof Native !== 'undefined' && typeof Native.saveText === 'function') {
        Native.saveText(DISK_DIR, DISK_FILE, JSON.stringify(itemsArr || [], null, 2));
      }
    } catch (e) {}
  };

  window.__vaultLoadDisk = function () {
    try {
      if (typeof Native !== 'undefined' && typeof Native.readText === 'function') {
        const raw = Native.readText(DISK_DIR, DISK_FILE);
        if (raw && raw.trim().startsWith('[')) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length) return parsed;
        }
      }
    } catch (e) {}
    return null;
  };
})();

// === XMotion Visual Vault & Director v3.0 (Live Square Previews · Lucide Only · Zero Native UI) ===
(function () {
  'use strict';

  const VAULT_KEY = 'x_motion_vault_v1';
  const DRAW_REVERSE = false;
  const DPR = 1;

  const CATS = [
    { id: 'all',        label: 'الكل',     icon: 'layout-grid', z: 0    },
    { id: 'backdrop',   label: 'خلفيات',   icon: 'image',       z: -100 },
    { id: 'piece',      label: 'قطع',      icon: 'box',         z: 10   },
    { id: 'signal',     label: 'إشارات',   icon: 'sparkles',    z: 50   },
    { id: 'transition', label: 'انتقالات', icon: 'layers',      z: 100  }
  ];
  const CAT_LABEL = Object.fromEntries(CATS.map(c => [c.id, c.label]));
  const CAT_ICON  = Object.fromEntries(CATS.map(c => [c.id, c.icon]));
  const CAT_Z     = Object.fromEntries(CATS.map(c => [c.id, c.z]));

  const SIZES = [
    { id: 'full',   label: 'مسرح كامل', icon: 'maximize-2',           w: 0,   h: 0,   full: true  },
    { id: 'card',   label: '440×200',   icon: 'credit-card',          w: 440, h: 200, full: false },
    { id: 'square', label: '320×320',   icon: 'square',               w: 320, h: 320, full: false },
    { id: 'wide',   label: '480×90',    icon: 'rectangle-horizontal', w: 480, h: 90,  full: false }
  ];
  const SIZE_MAP = Object.fromEntries(SIZES.map(s => [s.id, s]));

  let items = [];
  let activeCat = 'all';
  let activeGroup = 'all';
  let searchQ = '';
  let currentView = 'grid'; // 'grid' | 'detail' | 'edit' | 'import'
  let detailItemId = null;
  let editingVaultId = null;
  let editorCat = 'piece';
  let editorSize = 'full';
  let confirmDelId = null;
  let inspectingClip = null;
  let selectMode = false;
  let selectedIds = new Set();
  let confirmBatchDel = false;
  let confirmDelAll = false;
  let visibleIds = new Set();
  let thumbObserver = null;
  let vpPropsMode = 'visual'; // 'visual' | 'json'

  // حلقة معاينة حية للمربعات أثناء فتح نافذة الخزنة فقط
  let previewRaf = null;
  let previewStartTs = 0;
  let lastPreviewTs = 0;

  function showToast(msg) {
    if (typeof window.toast === 'function') window.toast(msg);
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch (e) {}
    }
  }

  function copyText(txt, toastMsg) {
    const s = String(txt || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).catch(() => fallbackCopy(s));
    } else {
      fallbackCopy(s);
    }
    if (toastMsg) showToast(toastMsg);
  }
  function fallbackCopy(s) {
    const ta = document.createElement('textarea');
    ta.value = s; ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function forceRedraw() {
    if (typeof window.drawFrame === 'function') {
      requestAnimationFrame(() => {
        try { window.drawFrame(performance.now()); } catch (e) {}
      });
    }
  }

  function compileCode(code) {
    if (!code || !code.trim()) return { fn: null, err: '' };
    try {
      const fn = new Function('ctx', 'w', 'h', 'lt', 'p', 'dur', 'props', 'M', code);
      return { fn, err: '' };
    } catch (e) {
      return { fn: null, err: e.message };
    }
  }

  function saveVault() {
    const clean = items.map(x => ({
      id: x.id, name: x.name, cat: x.cat, size: x.size || 'full', group: x.group || 'عام', code: x.code
    }));
    try { localStorage.setItem(VAULT_KEY, JSON.stringify(clean));
    try { if (typeof window.__vaultSaveDisk === "function" && typeof items !== "undefined") window.__vaultSaveDisk(items); } catch(e) {} } catch (e) {}
  }

  function loadVault() {
    try {
      const raw = JSON.parse((localStorage.getItem(VAULT_KEY) || (typeof window.__vaultLoadDisk === "function" && window.__vaultLoadDisk() ? JSON.stringify(window.__vaultLoadDisk()) : null)) || '[]');
      items = Array.isArray(raw) ? raw.map(x => {
        const c = compileCode(x.code || '');
        return {
          id: x.id || ('v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
          name: x.name || 'قطعة',
          cat: x.cat || 'piece',
          size: x.size || 'full',
          group: x.group || 'عام',
          code: x.code || '',
          _fn: c.fn, _err: c.err
        };
      }) : [];
    } catch (e) { items = []; }

    if (!items.length) {
      fetch('vault_seed.json').then(r => r.ok ? r.json() : null).then(arr => {
        if (Array.isArray(arr) && arr.length) {
          items = arr.map(x => {
            const c = compileCode(x.code || '');
            return {
              id: x.id || ('v_' + Math.random().toString(36).slice(2, 8)),
              name: x.name, cat: x.cat || 'piece', size: x.size || 'full', code: x.code || '',
              _fn: c.fn, _err: c.err
            };
          });
          saveVault();
          renderVaultGrid();
        }
      }).catch(() => {});
    }
  }

  function findPiece(query) {
    if (!query) return null;
    const q = String(query).trim();
    return items.find(x => x.id === q || x.name === q) || items.find(x => x.name.includes(q)) || null;
  }

  function isVaultClip(c) {
    return !!(c && (c._isVault || c._vaultId || c._vaultName));
  }

  // =========================================================================
  // إنشاء لوحة 2x HiDPI + إيجاد مسار حر (track) لضمان الظهور 100% بالتايملاين
  // =========================================================================
  function createPieceCanvas(sizeKey) {
    const W = (typeof canvas !== 'undefined' && canvas.width) ? canvas.width : 540;
    const H = (typeof canvas !== 'undefined' && canvas.height) ? canvas.height : 960;
    const sp = SIZE_MAP[sizeKey] || SIZE_MAP.full;
    const stageW = (typeof canvas !== "undefined" && canvas && canvas.width > 50) ? canvas.width : (W || 960);
    const stageH = (typeof canvas !== "undefined" && canvas && canvas.height > 50) ? canvas.height : (H || 540);
    const lw = sp.full ? stageW : sp.w;
    const lh = sp.full ? stageH : sp.h;

    const c = document.createElement('canvas');
    c.width = Math.round(lw * DPR);
    c.height = Math.round(lh * DPR);
    c.complete = true;
    try {
      Object.defineProperty(c, 'naturalWidth',  { get: () => c.width });
      Object.defineProperty(c, 'naturalHeight', { get: () => c.height });
    } catch (e) {}

    const fit = Math.min((W * 0.7) / c.width, (H * 0.7) / c.height, 1);
    const scale1to1 = 1 / (DPR * fit);
    const vctx = c.getContext('2d');
    vctx.imageSmoothingEnabled = true;
    vctx.imageSmoothingQuality = 'high';
    return { el: c, ctx: vctx, lw, lh, scale1to1, W, H };
  }

  function findFreeTrack(start, dur) {
    const end = start + dur;
    const clips = (typeof S !== 'undefined' && Array.isArray(S.clips)) ? S.clips : [];
    clips.forEach((c, idx) => {
      if (typeof c.track !== 'number' || !isFinite(c.track)) c.track = idx;
    });
    for (let tr = 0; tr < Math.max(clips.length + 2, 16); tr++) {
      const clash = clips.some(c => c.track === tr && !(end <= c.start + 0.01 || start >= c.start + c.dur - 0.01));
      if (!clash) return tr;
    }
    return clips.length;
  }

  function getClipCodeFn(c) {
    if (c._customCode !== undefined && c._customCode !== null) {
      if (!c._customFn && c._customCode.trim()) {
        const res = compileCode(c._customCode);
        c._customFn = res.fn;
        c._lastErr = res.err;
      }
      return c._customFn;
    }
    const item = findPiece(c._vaultId || c._vaultName);
    return item ? item._fn : null;
  }

  function renderPieceIntoClip(c, lt, p, dur) {
    const fn = getClipCodeFn(c);
    if (!fn || !c._vctx || !c._el) return;
    const g = c._vctx;
    const lw = c._lw || (c._el.width / DPR);
    const lh = c._lh || (c._el.height / DPR);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, lw, lh);
    try {
      fn(g, lw, lh, lt, p, dur, c._vaultProps || {}, window.M);
      c._lastErr = '';
    } catch (e) {
      c._lastErr = e && e.message ? e.message : String(e);
    }
  }

  function getClipZ(c) {
    if (!c) return 0;
    if (typeof c._zOrder === 'number') return c._zOrder;
    if (c._vaultCat && CAT_Z[c._vaultCat] !== undefined) return CAT_Z[c._vaultCat];
    return 0;
  }

  function sortClipsByZ() {
    if (typeof S === 'undefined' || !Array.isArray(S.clips)) return;
    S.clips.sort((a, b) => {
      const za = getClipZ(a), zb = getClipZ(b);
      if (za === zb) return 0;
      return DRAW_REVERSE ? (zb - za) : (za - zb);
    });
  }

  function addPieceToTimeline(pieceOrName, start, end, opts) {
    const item = (typeof pieceOrName === 'object') ? pieceOrName : findPiece(pieceOrName);
    if (!item || typeof S === 'undefined') return null;
    const o = opts || {};

    const safeNow = Math.max(0, Math.floor((S.time || 0) * 100) / 100);
    const st = start !== undefined ? Math.max(0, Number(Number(start).toFixed(2))) : safeNow;
    const en = end !== undefined ? Number(Number(end).toFixed(2)) : Number((st + 3).toFixed(2));
    const dur = Math.max(0.1, Number((en - st).toFixed(2)));

    if (o._placeKey) {
      const existing = S.clips.find(x => x._placeKey === o._placeKey);
      if (existing) {
        let changed = false;
        if (Math.abs(existing.start - st) > 0.01) { existing.start = st; changed = true; }
        if (Math.abs(existing.dur - dur) > 0.01)  { existing.dur = dur;  changed = true; }
        if (o.props) {
          const nextP = JSON.stringify(o.props);
          if (JSON.stringify(existing._vaultProps || {}) !== nextP) {
            existing._vaultProps = Object.assign({}, o.props);
            existing._lastT = -999;
            changed = true;
          }
        }
        if (o.x !== undefined && existing.x !== o.x) { existing.x = o.x; changed = true; }
        if (o.y !== undefined && existing.y !== o.y) { existing.y = o.y; changed = true; }
        if (changed) {
          existing._tlCommitted = true;
          if (typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
        }
        return existing;
      }
    }

    const sizeKey = o.size || item.size || 'full';
    const created = createPieceCanvas(sizeKey);
    const nextNum = Math.max(0, ...S.clips.map(x => x.num || 0)) + 1;
    const freeTr = typeof o.track === 'number' ? o.track : findFreeTrack(st, dur);

    let zOrder = CAT_Z[item.cat] !== undefined ? CAT_Z[item.cat] : 10;
    if (o.back) zOrder = -100;
    if (o.front) zOrder = 100;
    if (typeof o.z === 'number') zOrder = o.z;

    // تهيئة جميع الخصائص القياسية لضمان قبول renderTimeline الأصلي 100%
    const clip = {
      id: 'vc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      num: nextNum,
      name: o.name || item.name,
      type: 'image',
      track: freeTr,
      start: st,
      dur: dur,
      x: o.x !== undefined ? o.x : created.W / 2,
      y: o.y !== undefined ? o.y : created.H / 2,
      scale: o.scale !== undefined ? o.scale : created.scale1to1,
      rot: o.rot || 0,
      opacity: o.opacity !== undefined ? o.opacity : 1,
      color: '#FFFFFF',
      text: '',
      src: '',
      code: '',
      fontSize: 48,
      vol: 1,
      muted: false,
      speed: 1,
      trimStart: 0,
      crop: { l: 0, t: 0, r: 1, b: 1 },
      _el: created.el,
      _vctx: created.ctx,
      _lw: created.lw,
      _lh: created.lh,
      _isVault: true,
      _vaultId: item.id,
      _vaultName: item.name,
      _vaultCat: item.cat || 'piece',
      _vaultSize: sizeKey,
      _vaultProps: o.props ? Object.assign({}, o.props) : {},
      _customCode: item.code,
      _customFn: item._fn,
      _zOrder: zOrder,
      _placeKey: o._placeKey || null,
      _lastT: -999,
      _lastErr: '',
      _tlCommitted: true
    };

    const curT = S.time || 0;
    const initLt = (curT >= st && curT <= st + dur) ? Math.max(0.05, curT - st) : 0.05;
    if (sizeKey === 'full' && typeof canvas !== 'undefined' && canvas && canvas.width > 50 && clip._el && clip._el.width > 0) {
      const fit = Math.min((canvas.width * 0.7) / clip._el.width, (canvas.height * 0.7) / clip._el.height, 1);
      clip.scale = canvas.width / (clip._el.width * fit);
      clip.x = canvas.width * 0.5;
      clip.y = canvas.height * 0.5;
      clip.__fullScaleFixed = true;
    }
    renderPieceIntoClip(clip, initLt, Math.min(1, initLt / dur), dur);

    S.clips.push(clip);
    sortClipsByZ();

    if (st + dur + 1 > S.duration) S.duration = st + dur + 1;
    if (typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
    forceRedraw();
    return clip;
  }

  // =========================================================================
  // أوامر التحكم الكامل في التايملاين من داخل المفتاح الذهبي (TL & Vault)
  // =========================================================================
  function resolveClip(q) {
    if (typeof S === 'undefined') return null;
    if (q && typeof q === 'object') return q;
    if (typeof q === 'number') return S.clips.find(c => c.num === q) || null;
    const s = String(q || '').trim();
    if (s.startsWith('#')) {
      const n = parseInt(s.slice(1), 10);
      return (!isNaN(n) && S.clips.find(c => c.num === n)) || null;
    }
    return S.clips.find(c => c.id === s || c.name === s) || S.clips.find(c => c.name && c.name.includes(s)) || null;
  }

  const TL = {
    add(pieceName, start, end, opts) {
      const o = Object.assign({}, opts || {});
      o._placeKey = o.key || (pieceName + '@' + start + '_' + end);
      return addPieceToTimeline(pieceName, start, end, o);
    },
    cut(target, start, end) {
      const c = resolveClip(target);
      if (!c) return null;
      const st = Math.max(0, Number(start));
      const dur = Math.max(0.05, Number(end) - st);
      let changed = false;
      if (Math.abs(c.start - st) > 0.005) { c.start = st; changed = true; }
      if (Math.abs(c.dur - dur) > 0.005)  { c.dur = dur;  changed = true; }
      c._tlCommitted = true;
      if (st + dur + 1 > S.duration) S.duration = st + dur + 1;
      if (changed && typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
      return c;
    },
    split(target, atSec) {
      const c = resolveClip(target);
      if (!c) return null;
      const cutT = Number(Number(atSec).toFixed(2));
      if (cutT <= c.start + 0.05 || cutT >= c.start + c.dur - 0.05) return null;
      c._splitDone = c._splitDone || {};
      if (c._splitDone[cutT]) return null;
      c._splitDone[cutT] = true;

      const origEnd = c.start + c.dur;
      c.dur = Number((cutT - c.start).toFixed(2));
      c._tlCommitted = true;

      const nextNum = Math.max(0, ...S.clips.map(x => x.num || 0)) + 1;
      const clone = Object.assign({}, c, {
        id: 'sp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        num: nextNum,
        name: c.name + '_2',
        track: typeof c.track === 'number' ? c.track : findFreeTrack(cutT, origEnd - cutT),
        start: cutT,
        dur: Number((origEnd - cutT).toFixed(2)),
        crop: c.crop ? Object.assign({}, c.crop) : { l: 0, t: 0, r: 1, b: 1 },
        _vaultProps: c._vaultProps ? Object.assign({}, c._vaultProps) : {},
        _splitDone: {},
        _tlCommitted: true
      });
      if (isVaultClip(clone)) {
        const created = createPieceCanvas(clone._vaultSize || 'full');
        clone._el = created.el; clone._vctx = created.ctx;
        clone._lw = created.lw; clone._lh = created.lh;
        clone._lastT = -999;
      }
      S.clips.push(clone);
      sortClipsByZ();
      if (typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
      return clone;
    },
    move(target, props) {
      const c = resolveClip(target);
      if (!c || !props) return null;
      if (props.x !== undefined) c.x = props.x;
      if (props.y !== undefined) c.y = props.y;
      if (props.scale !== undefined) c.scale = props.scale;
      if (props.rot !== undefined) c.rot = props.rot;
      if (props.opacity !== undefined) c.opacity = props.opacity;
      c._tlTransformCommitted = true;
      return c;
    },
    prop(target, props) {
      const c = resolveClip(target);
      if (!c || !props) return null;
      const merged = Object.assign({}, c._vaultProps || {}, props);
      if (JSON.stringify(c._vaultProps || {}) !== JSON.stringify(merged)) {
        c._vaultProps = merged;
        c._lastT = -999;
      }
      return c;
    },
    order(target, dir) {
      const c = resolveClip(target);
      if (!c) return null;
      const z = dir === 'back' ? -100 : (dir === 'front' ? 100 : Number(dir) || 0);
      if (c._zOrder !== z) {
        c._zOrder = z;
        sortClipsByZ();
        if (typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
      }
      return c;
    },
    remove(target) {
      const c = resolveClip(target);
      if (!c || typeof S === 'undefined') return false;
      const idx = S.clips.indexOf(c);
      if (idx >= 0) {
        S.clips.splice(idx, 1);
        if (typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
        return true;
      }
      return false;
    },
    duration(sec) {
      if (typeof S !== 'undefined' && S.duration < sec) {
        S.duration = sec;
        if (typeof renderTimeline === 'function') setTimeout(() => renderTimeline(), 0);
      }
    }
  };

  window.TL = TL;
  window.Vault = {
    list: () => items,
    get: findPiece,
    add: (name, start, end, opts) => TL.add(name, start, end, opts)
  };

  // =========================================================================
  // تحديث قطع الخزنة الحية داخل زمنها فقط (60 FPS)
  // =========================================================================
  function hookDrawFrame() {
    if (typeof window.drawFrame !== 'function' || window.drawFrame._vaultHooked) return;
    const prevDraw = window.drawFrame;
    const wrapped = function (ts) {
      if (typeof S !== 'undefined' && Array.isArray(S.clips)) {
        const t = S.time || 0;
        for (let i = 0; i < S.clips.length; i++) {
          const c = S.clips[i];
          if (!isVaultClip(c)) continue;
          if (!c._vctx || !c._el) {
            const created = createPieceCanvas(c._vaultSize || 'full');
            c._el = created.el; c._vctx = created.ctx;
            c._lw = created.lw; c._lh = created.lh;
            c._lastT = -999;
          }
          if (t >= c.start - 0.001 && t <= c.start + c.dur + 0.001) {
            if (c._lastT !== t) {
              const dur = Math.max(0.001, c.dur);
              const lt = Math.max(0, t - c.start);
              const p = Math.max(0, Math.min(1, lt / dur));
              renderPieceIntoClip(c, lt, p, dur);
              c._lastT = t;
            }
          }
        }
      }
      return prevDraw(ts);
    };
    wrapped._vaultHooked = true;
    window.drawFrame = wrapped;
  }

  // =========================================================================
  // ضمان ظهور قطع الخزنة 100% على التايملاين + شارة الكود (Lucide حصراً)
  // =========================================================================
  function getSelectedClip() {
    if (typeof S === 'undefined' || !Array.isArray(S.clips)) return null;
    const cand = S.selId || S.selectedId || S.sel || (S.selected && S.selected.id);
    if (cand) {
      const f = S.clips.find(c => c.id === cand || c === cand);
      if (f) return f;
    }
    const selEl = document.querySelector('.tl-clip.selected');
    if (selEl) {
      const did = selEl.dataset.vaultClipId || selEl.dataset.id || selEl.dataset.cid || selEl.getAttribute('data-clip-id');
      if (did) return S.clips.find(c => String(c.id) === String(did)) || null;
    }
    return null;
  }

  function syncInspectorVaultBar() {
    const insp = document.querySelector('.inspector-view');
    if (!insp) return;
    let bar = document.getElementById('xm-vault-insp-bar');
    const c = getSelectedClip();
    if (!isVaultClip(c)) {
      if (bar) bar.style.display = 'none';
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'xm-vault-insp-bar';
      bar.style.cssText = 'display:flex;flex-direction:column;gap:5px;padding:7px;background:rgba(45,212,191,0.09);border:1px solid rgba(45,212,191,0.35);border-radius:10px;';
      const head = insp.querySelector('.insp-head');
      if (head) head.after(bar);
      else insp.prepend(bar);
    }
    bar.style.display = 'flex';
    const catLbl = CAT_LABEL[c._vaultCat] || 'قطعة';
    bar.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:10px;color:#5EEAD4;font-weight:800;">
        <span>#${c.num} · ${catLbl}</span>
        <span style="direction:ltr;">${c.start.toFixed(2)}s - ${(c.start + c.dur).toFixed(2)}s</span>
      </div>
      <div style="display:flex;gap:5px;">
        <button type="button" class="btn primary" id="xm-vi-open" style="flex:1;height:28px;padding:0 8px;font-size:10px;justify-content:center;">
          <i data-lucide="code-2" style="width:13px;height:13px;"></i> كود ومعلومات
        </button>
        <button type="button" class="btn sec" id="xm-vi-copyid" style="height:28px;padding:0 8px;font-size:10px;">
          <i data-lucide="copy" style="width:12px;height:12px;"></i> #${c.num}
        </button>
      </div>
    `;
    bar.querySelector('#xm-vi-open').onclick = (e) => { e.stopPropagation(); openPieceInspector(c); };
    bar.querySelector('#xm-vi-copyid').onclick = (e) => {
      e.stopPropagation();
      copyText(`layer('#${c.num}')`, `تم نسخ معرف الطبقة: layer('#${c.num}')`);
    };
    refreshIcons();
  }

  function decorateTimelineClipEl(el, c) {
    el.dataset.vaultClipId = c.id;
    el.classList.add('type-vault', 'vcat-' + (c._vaultCat || 'piece'));

    let tag = el.querySelector('.vault-chip-btn');
    if (!tag) {
      tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'vault-chip-btn';
      tag.title = 'فتح كود ومعلومات القطعة';
      el.appendChild(tag);
    }
    tag.innerHTML = `<i data-lucide="code-2" style="width:11px;height:11px;"></i><span>#${c.num}</span>`;
    tag.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      openPieceInspector(c);
    };
  }

  function hookRenderTimeline() {
    if (typeof window.renderTimeline !== 'function' || window.renderTimeline._vaultHooked) return;
    const prevRT = window.renderTimeline;
    const wrapped = function () {
      if (typeof S !== 'undefined' && Array.isArray(S.clips)) {
        S.clips.forEach((c, idx) => {
          if (typeof c.track !== 'number' || !isFinite(c.track)) c.track = idx;
          if (c.code === undefined) c.code = '';
          if (c.src === undefined) c.src = '';
        });
      }
      let r;
      try { r = prevRT.apply(this, arguments); } catch (e) {}

      try {
        if (typeof S !== 'undefined' && Array.isArray(S.clips)) {
          const tlBox = (typeof tlContent !== 'undefined' && tlContent) || document.querySelector('.tl-content');
          const clipEls = Array.from(document.querySelectorAll('.tl-clip:not(.type-keyscript)'));
          const pxPerSec = S.pxPerSec || 60;
          const halfW = (typeof getHalfScrollWidth === 'function') ? getHalfScrollWidth() : 0;

          S.clips.forEach((c) => {
            if (!isVaultClip(c)) return;
            let el = clipEls.find(e =>
              e.dataset.vaultClipId === c.id ||
              e.dataset.id === c.id ||
              e.dataset.cid === c.id ||
              e.getAttribute('data-clip-id') === c.id
            );
            if (!el) {
              el = clipEls.find(e => !e.dataset.vaultClipId && e.textContent && e.textContent.includes(c.name));
            }

            // شبكة أمان: إذا لم يرسم المحرك الأصلي شريطاً للقطعة، نرسمه مباشرة بوضوح وتفاعل كامل
            if (!el && tlBox) {
              const trackEl = document.createElement('div');
              trackEl.className = 'tl-track vault-fallback-track';
              const leftPx = halfW + (c.start || 0) * pxPerSec;
              const widthPx = Math.max(36, (c.dur || 1) * pxPerSec);
              el = document.createElement('div');
              el.className = 'tl-clip type-vault';
              el.dataset.id = c.id;
              el.style.left = leftPx + 'px';
              el.style.width = widthPx + 'px';
              el.innerHTML = `<i data-lucide="${CAT_ICON[c._vaultCat] || 'box'}" style="width:13px;height:13px;flex-shrink:0;opacity:0.85;"></i><span style="overflow:hidden;text-overflow:ellipsis;">${c.name}</span>`;
              el.onclick = (ev) => {
                ev.stopPropagation();
                openPieceInspector(c);
              };
              trackEl.appendChild(el);
              const ksTrack = tlBox.querySelector('.tl-track.ks-track');
              if (ksTrack) tlBox.insertBefore(trackEl, ksTrack);
              else tlBox.appendChild(trackEl);
            }

            if (el) decorateTimelineClipEl(el, c);
          });
        }
        syncInspectorVaultBar();
        refreshIcons();
      } catch (e) {}
      return r;
    };
    wrapped._vaultHooked = true;
    window.renderTimeline = wrapped;
  }

  document.addEventListener('click', (e) => {
    const fxBtn = e.target.closest && e.target.closest('.insp-fx-btn');
    if (fxBtn) {
      const c = getSelectedClip();
      if (isVaultClip(c)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openPieceInspector(c);
        return;
      }
    }
    setTimeout(syncInspectorVaultBar, 40);
  }, true);

  // =========================================================================
  // رسم المعاينة الحية المتحركة داخل مربعات الخزنة وبطاقة التفاصيل
  // =========================================================================
  function renderItemToPreviewCanvas(cv, item, lt, dur, propsObj) {
    if (!cv || !item || !item._fn) return;
    const g = cv.getContext('2d');
    const cw = cv.width, ch = cv.height;
    const sp = SIZE_MAP[item.size] || SIZE_MAP.full;
    const stageW = (typeof canvas !== 'undefined' && canvas.width) ? canvas.width : 540;
    const stageH = (typeof canvas !== 'undefined' && canvas.height) ? canvas.height : 960;
    const lw = sp.full ? stageW : sp.w;
    const lh = sp.full ? stageH : sp.h;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, cw, ch);

    // خلفية شبكية خفيفة جداً للشفافية في القطع غير الخلفيات
    if (item.cat !== 'backdrop') {
      g.fillStyle = '#0D1315';
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = 'rgba(255,255,255,0.035)';
      const st = 14;
      for (let y = 0; y < ch; y += st) {
        for (let x = (Math.floor(y / st) % 2) * st; x < cw; x += st * 2) {
          g.fillRect(x, y, st, st);
        }
      }
    }

    const scale = (item.cat === 'backdrop')
      ? Math.max(cw / lw, ch / lh)
      : Math.min((cw - 14) / lw, (ch - 14) / lh);
    const ox = (cw - lw * scale) / 2;
    const oy = (ch - lh * scale) / 2;

    g.save();
    g.translate(ox, oy);
    g.scale(scale, scale);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    try {
      item._fn(g, lw, lh, lt, Math.min(1, lt / dur), dur, propsObj || {}, window.M);
    } catch (e) {}
    g.restore();
  }

  function setupThumbObserver() {
    if (thumbObserver) {
      try { thumbObserver.disconnect(); } catch (e) {}
      thumbObserver = null;
    }
    visibleIds.clear();
    if (!vGridBox) return;
    const canvases = vGridBox.querySelectorAll('canvas.vs-thumb-cv');
    if (typeof IntersectionObserver === 'function') {
      thumbObserver = new IntersectionObserver((entries) => {
        entries.forEach(en => {
          const vid = en.target.dataset.vid;
          if (!vid) return;
          if (en.isIntersecting) visibleIds.add(vid);
          else visibleIds.delete(vid);
        });
      }, { root: vGridBox, rootMargin: '40px', threshold: 0.05 });
      canvases.forEach(cv => thumbObserver.observe(cv));
    } else {
      canvases.forEach((cv, idx) => { if (idx < 9) visibleIds.add(cv.dataset.vid); });
    }
  }

  function startPreviewLoop() {
    if (previewRaf) return;
    previewStartTs = performance.now();
    lastPreviewTs = 0;
    const loop = (now) => {
      if (!vModal || !vModal.classList.contains('open')) {
        previewRaf = null;
        return;
      }
      // 24 FPS (~42ms) للمعاينة المصغّرة: حركة سلسة تماماً بدون استهلاك المعالج
      if (now - lastPreviewTs >= 42) {
        lastPreviewTs = now;
        const loopDur = 3.0;
        const lt = ((now - previewStartTs) / 1000) % loopDur;

        if (currentView === 'grid') {
          if (visibleIds.size > 0) {
            visibleIds.forEach(vid => {
              const cv = vGridBox && vGridBox.querySelector(`canvas.vs-thumb-cv[data-vid="${vid}"]`);
              const it = items.find(x => x.id === vid);
              if (cv && it) renderItemToPreviewCanvas(cv, it, lt, loopDur, {});
            });
          }
        } else if (currentView === 'detail' && detailItemId) {
          const it = items.find(x => x.id === detailItemId);
          const dCv = document.getElementById('vs-detail-cv');
          const dBar = document.getElementById('vs-detail-prog');
          let pObj = {};
          try {
            const raw = (document.getElementById('vs-detail-props')?.value || '').trim();
            if (raw) pObj = JSON.parse(raw);
          } catch (e) {}
          if (it && dCv) renderItemToPreviewCanvas(dCv, it, lt, loopDur, pObj);
          if (dBar) dBar.style.width = ((lt / loopDur) * 100).toFixed(1) + '%';
        }
      }
      previewRaf = requestAnimationFrame(loop);
    };
    previewRaf = requestAnimationFrame(loop);
  }

  function stopPreviewLoop() {
    if (previewRaf) {
      cancelAnimationFrame(previewRaf);
      previewRaf = null;
    }
  }

  // =========================================================================
  // التصدير والاستيراد الدائم لملف xmotion_vault.json (بدون واجهات أندرويد)
  // =========================================================================
  function exportVaultToDevice() {
    const clean = items.map(x => ({ id: x.id, name: x.name, cat: x.cat, size: x.size || 'full', group: x.group || 'عام', code: x.code }));
    const json = JSON.stringify(clean, null, 2);
    copyText(json);
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'xmotion_vault.json';
      document.body.appendChild(a); a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 400);
      showToast('تم حفظ xmotion_vault.json على جهازك');
    } catch (e) {
      showToast('تم نسخ نسخة الخزنة للحافظة');
    }
  }

  function importVaultJsonText(rawText, groupName) {
    try {
      const arr = JSON.parse(String(rawText || '[]'));
      if (!Array.isArray(arr)) throw new Error('تنسيق JSON غير صالح');
      const grp = (groupName && String(groupName).trim()) ? String(groupName).trim() : '';
      let added = 0;
      arr.forEach(x => {
        if (!x || !x.name || !x.code) return;
        const comp = compileCode(x.code);
        const itemGroup = grp || x.group || 'عام';
        const idx = items.findIndex(o => o.name === x.name && (o.group || 'عام') === itemGroup);
        const it = {
          id: x.id || ('v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
          name: x.name, cat: x.cat || 'piece', size: x.size || 'full', group: itemGroup, code: x.code,
          _fn: comp.fn, _err: comp.err
        };
        if (idx >= 0) items[idx] = it; else items.push(it);
        added++;
      });
      if (grp) activeGroup = grp;
      saveVault();
      switchVaultView('grid');
      showToast('تم استيراد ' + added + ' قطعة في خانة "' + (grp || 'عام') + '"');
    } catch (e) {
      showToast('خطأ في قراءة بيانات الخزنة');
    }
  }

  // =========================================================================
  // بناء واجهة الخزنة (مربعات حية + تفاصيل + محرر مخصص) ونافذة كود القطعة
  // =========================================================================
  let vModal, vGridView, vDetailView, vEditView, vImportView, vGridBox, vCountBadge;
  let vName, vCode, vErr;
  let pModal, pTitle, pMeta, pStart, pDur, pX, pY, pProps, pCode, pErr;

  // =========================================================================
  // استخراج الخصائص تلقائياً من كود القطعة (CONFIG) وبناء واجهة إدخال بصرية
  // =========================================================================
  function extractConfigFromCode(code) {
    if (!code) return {};
    try {
      const m = String(code).match(/(?:const|let|var)\s+CONFIG\s*=\s*(\{[\s\S]*?\});/);
      if (m && m[1]) {
        const obj = (new Function('return (' + m[1] + ')'))();
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      }
    } catch (e) {}
    return {};
  }

  const PROP_LABELS = {
    text: 'النص', title: 'العنوان', sub: 'العنوان الفرعي', name: 'الاسم',
    lead: 'المقدمة', label: 'التسمية', value: 'القيمة', from: 'من', to: 'إلى',
    a: 'الطرف الأول', b: 'الطرف الثاني', bg: 'لون الخلفية', paper: 'لون الخلفية',
    ink: 'لون النص', acc: 'لون التمييز', accentColor: 'لون التمييز', clay: 'اللون الثانوي',
    teal: 'اللون الثانوي', clearBg: 'مسح الخلفية', size: 'حجم الخط', dur: 'المدة (ث)',
    step: 'الفاصل (ث)', stagger: 'التتابع (ث)', every: 'كل (ث)', dwell: 'الثبات (ث)',
    y: 'الموضع Y', x: 'الموضع X', r: 'نصف القطر', n: 'العدد', rows: 'الصفوف',
    cell: 'حجم الخلية', gap: 'الفراغ', stamp: 'الختم', unit: 'الوحدة', currency: 'العملة',
    old: 'السعر القديم', now: 'السعر الجديد', suffix: 'اللاحقة', prefix: 'البادئة',
    underline: 'خط سفلي', blur: 'ضبابية', bounce: 'ارتداد', shine: 'لمعة',
    nib: 'رأس القلم', bar: 'شريط التقدم', plus: 'علامة +', burst: 'خطوط انفجار',
    thought: 'فقاعة تفكير', cmd: 'الأمر', done: 'رسالة الإتمام', note: 'ملاحظة',
    query: 'سؤال البحث', handle: 'المعرّف', likes: 'الإعجابات', surah: 'السورة',
    ayah: 'رقم الآية', accent: 'كلمات التمييز [أرقام]', seq: 'تسلسل التركيز [أرقام]',
    hide: 'كلمات مخفية [أرقام]', words: 'الكلمات [قائمة]', items: 'العناصر [قائمة]',
    data: 'البيانات [قائمة]', shapes: 'الأشكال [قائمة]', stages: 'المراحل [قائمة]',
    labels: 'التسميات [قائمة]', targets: 'الأهداف [قائمة]', spin: 'سرعة الدوران'
  };

  function isHexColor(v) {
    return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
  }

  function expandHex(h) {
    const s = String(h || '#000000').trim();
    if (s.length === 4) return '#' + s[1]+s[1] + s[2]+s[2] + s[3]+s[3];
    return s;
  }

  function renderVisualPropsForm(container, codeStr, propsTextarea) {
    if (!container || !propsTextarea) return;
    let curProps = {};
    try {
      const raw = (propsTextarea.value || '').trim();
      if (raw) curProps = JSON.parse(raw);
    } catch (e) {}

    const baseCfg = extractConfigFromCode(codeStr);
    const merged = Object.assign({}, baseCfg, curProps);
    const keys = Object.keys(merged);

    if (!keys.length) {
      container.innerHTML = `<div style="font-size:11px;color:#8A9498;text-align:center;padding:18px 8px;">لا توجد خصائص تلقائية في كود هذه القطعة.<br>يمكنك إضافة خصائص يدوياً من تبويب JSON.</div>`;
      return;
    }

    const syncToTextarea = () => {
      propsTextarea.value = JSON.stringify(merged, null, 2);
      propsTextarea.dispatchEvent(new Event('input', { bubbles: true }));
    };

    container.innerHTML = '';
    keys.forEach((k) => {
      const val = merged[k];
      const lbl = PROP_LABELS[k] || k;
      const row = document.createElement('div');
      row.className = 'vp-form-row';

      const labelEl = document.createElement('label');
      labelEl.className = 'vp-form-lbl';
      labelEl.textContent = lbl;
      labelEl.title = k;
      row.appendChild(labelEl);

      if (typeof val === 'boolean') {
        const wrap = document.createElement('label');
        wrap.className = 'vp-toggle-wrap';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = val;
        cb.onchange = () => { merged[k] = cb.checked; syncToTextarea(); };
        const sp = document.createElement('span');
        sp.textContent = val ? 'مفعّل' : 'معطّل';
        cb.addEventListener('change', () => { sp.textContent = cb.checked ? 'مفعّل' : 'معطّل'; });
        wrap.appendChild(cb);
        wrap.appendChild(sp);
        row.appendChild(wrap);
      } else if (isHexColor(val)) {
        const wrap = document.createElement('div');
        wrap.className = 'vp-color-wrap';
        const cp = document.createElement('input');
        cp.type = 'color';
        cp.value = expandHex(val);
        const tx = document.createElement('input');
        tx.type = 'text';
        tx.className = 'm-input vp-in-sm';
        tx.value = val;
        tx.style.direction = 'ltr';
        cp.oninput = () => { tx.value = cp.value.toUpperCase(); merged[k] = tx.value; syncToTextarea(); };
        tx.oninput = () => {
          merged[k] = tx.value;
          if (isHexColor(tx.value)) cp.value = expandHex(tx.value);
          syncToTextarea();
        };
        wrap.appendChild(cp);
        wrap.appendChild(tx);
        row.appendChild(wrap);
      } else if (typeof val === 'number') {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = Number.isInteger(val) ? '1' : '0.05';
        inp.className = 'm-input vp-in-sm';
        inp.value = String(val);
        inp.style.direction = 'ltr';
        inp.oninput = () => {
          const n = parseFloat(inp.value);
          if (!isNaN(n)) { merged[k] = n; syncToTextarea(); }
        };
        row.appendChild(inp);
      } else if (typeof val === 'string') {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'm-input vp-in-sm';
        inp.value = val;
        inp.dir = 'auto';
        inp.oninput = () => { merged[k] = inp.value; syncToTextarea(); };
        row.appendChild(inp);
      } else {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'm-input vp-in-sm';
        inp.value = JSON.stringify(val);
        inp.style.direction = 'ltr';
        inp.oninput = () => {
          try { merged[k] = JSON.parse(inp.value); inp.style.borderColor = ''; syncToTextarea(); }
          catch (e) { inp.style.borderColor = '#EF4444'; }
        };
        row.appendChild(inp);
      }
      container.appendChild(row);
    });
  }

  function updateBatchBar() {
    const bar = document.getElementById('vs-batch-bar');
    const selBtn = document.getElementById('vs-select-btn');
    if (selBtn) {
      selBtn.classList.toggle('xm-cat-on', selectMode);
      selBtn.innerHTML = selectMode
        ? `<i data-lucide="x" style="width:13px;height:13px;"></i><span>إلغاء</span>`
        : `<i data-lucide="check-square" style="width:13px;height:13px;"></i><span>تحديد</span>`;
    }
    if (!bar) return;
    bar.style.display = selectMode ? 'flex' : 'none';
    if (!selectMode) {
      confirmBatchDel = false;
      confirmDelAll = false;
      return;
    }
    const delSelBtn = document.getElementById('vs-batch-del-sel');
    const delAllBtn = document.getElementById('vs-batch-del-all');
    if (delSelBtn) {
      delSelBtn.disabled = selectedIds.size === 0;
      delSelBtn.classList.toggle('danger-confirm', confirmBatchDel);
      delSelBtn.innerHTML = confirmBatchDel
        ? `<i data-lucide="alert-triangle" style="width:13px;height:13px;"></i><span>تأكيد حذف (${selectedIds.size})</span>`
        : `<i data-lucide="trash-2" style="width:13px;height:13px;"></i><span>حذف المحدد (${selectedIds.size})</span>`;
    }
    if (delAllBtn) {
      delAllBtn.classList.toggle('danger-confirm', confirmDelAll);
      delAllBtn.innerHTML = confirmDelAll
        ? `<i data-lucide="alert-triangle" style="width:13px;height:13px;"></i><span>تأكيد حذف الكل (${items.length})</span>`
        : `<i data-lucide="trash" style="width:13px;height:13px;"></i><span>حذف الكل</span>`;
    }
    refreshIcons();
  }

  function switchVaultView(view) {
    currentView = view;
    confirmDelId = null;
    vGridView.style.display   = view === 'grid'   ? 'flex' : 'none';
    vDetailView.style.display = view === 'detail' ? 'flex' : 'none';
    vEditView.style.display   = view === 'edit'   ? 'flex' : 'none';
    vImportView.style.display = view === 'import' ? 'flex' : 'none';
    if (view === 'grid') renderVaultGrid();
    previewStartTs = performance.now();
    refreshIcons();
  }

  function renderGroupTabs() {
    const grpBox = document.getElementById('vs-groups');
    if (!grpBox) return;
    const counts = new Map();
    items.forEach(x => {
      const g = x.group || 'عام';
      counts.set(g, (counts.get(g) || 0) + 1);
    });
    if (activeGroup !== 'all' && !counts.has(activeGroup)) activeGroup = 'all';

    const groups = Array.from(counts.keys());
    let html = `<button type="button" class="p-chip vs-pill vs-grp-pill ${activeGroup === 'all' ? 'xm-cat-on' : ''}" data-vgrp="all"><i data-lucide="folders" style="width:11px;height:11px;"></i><span>كل الملفات (${items.length})</span></button>`;
    groups.forEach(g => {
      const on = activeGroup === g ? 'xm-cat-on' : '';
      html += `<button type="button" class="p-chip vs-pill vs-grp-pill ${on}" data-vgrp="${g.replace(/"/g, '&quot;')}"><i data-lucide="folder" style="width:11px;height:11px;"></i><span>${g} (${counts.get(g)})</span></button>`;
    });
    grpBox.innerHTML = html;
    grpBox.querySelectorAll('[data-vgrp]').forEach(b => {
      b.onclick = () => {
        activeGroup = b.dataset.vgrp;
        renderVaultGrid();
      };
    });
  }

  function renderVaultGrid() {
    if (!vGridBox) return;
    if (vCountBadge) vCountBadge.textContent = String(items.length);
    renderGroupTabs();

    const filtered = items.filter(x => {
      const okCat = activeCat === 'all' || x.cat === activeCat;
      const okGrp = activeGroup === 'all' || (x.group || 'عام') === activeGroup;
      const okQ = !searchQ || x.name.toLowerCase().includes(searchQ.toLowerCase());
      return okCat && okGrp && okQ;
    });

    updateBatchBar();

    if (!filtered.length) {
      vGridBox.innerHTML = `
        <div class="vs-empty">
          <i data-lucide="package-open" style="width:28px;height:28px;color:#2DD4BF;opacity:0.7;"></i>
          <div style="font-size:12px;font-weight:800;color:#E5E7EB;">خزنتك فارغة في هذا التصنيف</div>
          <div style="font-size:10px;color:#8A9498;">اضغط على إضافة لإنشاء قطعة برمجية جديدة ومشاهدتها هنا</div>
        </div>`;
      refreshIcons();
      return;
    }

    vGridBox.innerHTML = filtered.map(it => {
      const isSel = selectMode && selectedIds.has(it.id);
      return `
      <div class="vs-card ${isSel ? 'vs-card-selected' : ''}" data-vcard="${it.id}">
        <div class="vs-card-stage">
          <canvas class="vs-thumb-cv" width="360" height="360" data-vid="${it.id}"></canvas>
          <span class="vs-card-cat" title="${CAT_LABEL[it.cat] || ''}">
            <i data-lucide="${CAT_ICON[it.cat] || 'box'}" style="width:11px;height:11px;"></i>
          </span>
          ${selectMode ? `<span class="vs-sel-check ${isSel ? 'on' : ''}"><i data-lucide="${isSel ? 'check' : 'circle'}" style="width:12px;height:12px;"></i></span>` : ''}
        </div>
        <div class="vs-card-foot">
          <span class="vs-card-name">${it.name}</span>
          <span class="vs-card-sub">${CAT_LABEL[it.cat] || ''}</span>
        </div>
      </div>`;
    }).join('');

    vGridBox.querySelectorAll('[data-vcard]').forEach(card => {
      const vid = card.dataset.vcard;
      card.onclick = () => {
        if (selectMode) {
          confirmBatchDel = false;
          if (selectedIds.has(vid)) selectedIds.delete(vid);
          else selectedIds.add(vid);
          const isSel = selectedIds.has(vid);
          card.classList.toggle('vs-card-selected', isSel);
          const chk = card.querySelector('.vs-sel-check');
          if (chk) {
            chk.classList.toggle('on', isSel);
            chk.innerHTML = `<i data-lucide="${isSel ? 'check' : 'circle'}" style="width:12px;height:12px;"></i>`;
          }
          updateBatchBar();
          return;
        }
        openVaultDetail(vid);
      };
    });

    setupThumbObserver();
    refreshIcons();
  }

  function openVaultDetail(id) {
    const it = items.find(x => x.id === id);
    if (!it) return;
    detailItemId = it.id;
    confirmDelId = null;

    const szObj = SIZE_MAP[it.size] || SIZE_MAP.full;
    const st = Math.max(0, Math.floor(((typeof S !== 'undefined' && S.time) ? S.time : 0) * 100) / 100);
    const cmd = `TL.add('${it.name}', ${st}, ${Number((st + 3).toFixed(2))});`;

    document.getElementById('vs-det-name').textContent = it.name;
    document.getElementById('vs-det-cat').innerHTML = `<i data-lucide="${CAT_ICON[it.cat] || 'box'}" style="width:12px;height:12px;"></i><span>${CAT_LABEL[it.cat] || it.cat}</span>`;
    document.getElementById('vs-det-size').innerHTML = `<i data-lucide="${szObj.icon}" style="width:12px;height:12px;"></i><span>${szObj.label} · 2x</span>`;
    document.getElementById('vs-det-cmd').textContent = cmd;
    document.getElementById('vs-detail-props').value = '';

    const delBtn = document.getElementById('vs-det-del');
    delBtn.classList.remove('danger-confirm');
    delBtn.innerHTML = `<i data-lucide="trash-2" style="width:14px;height:14px;"></i><span>حذف</span>`;

    switchVaultView('detail');
  }

  function syncEditorPills() {
    vModal.querySelectorAll('[data-ecat]').forEach(b => {
      b.classList.toggle('xm-cat-on', b.dataset.ecat === editorCat);
    });
    vModal.querySelectorAll('[data-esize]').forEach(b => {
      b.classList.toggle('xm-cat-on', b.dataset.esize === editorSize);
    });
  }

  function openVaultEditor(item) {
    editingVaultId = item ? item.id : null;
    vName.value = item ? item.name : '';
    editorCat   = item ? (item.cat || 'piece') : 'piece';
    editorSize  = item ? (item.size || 'full') : 'full';
    vCode.value = item ? item.code : '';
    vErr.style.display = 'none';
    syncEditorPills();
    switchVaultView('edit');
  }

  function openPieceInspector(clip) {
    if (!clip || !pModal) return;
    inspectingClip = clip;
    const catLbl = CAT_LABEL[clip._vaultCat] || 'قطعة';
    const szObj = SIZE_MAP[clip._vaultSize] || SIZE_MAP.full;
    pTitle.textContent = `${clip.name} (#${clip.num})`;
    pMeta.innerHTML = `
      <span class="vp-meta-pill"><i data-lucide="${CAT_ICON[clip._vaultCat] || 'box'}" style="width:12px;height:12px;"></i> ${catLbl}</span>
      <span class="vp-meta-pill"><i data-lucide="${szObj.icon}" style="width:12px;height:12px;"></i> ${szObj.label} (${clip._lw || 540}×${clip._lh || 960})</span>
      <span class="vp-meta-pill"><i data-lucide="key" style="width:12px;height:12px;"></i> #${clip.num}</span>
      <span class="vp-meta-pill"><i data-lucide="layers" style="width:12px;height:12px;"></i> مسار ${(clip.track ?? 0) + 1}</span>
    `;
    pStart.value = Number(clip.start || 0).toFixed(2);
    pDur.value   = Number(clip.dur || 3).toFixed(2);
    pX.value     = Math.round(clip.x || 0);
    pY.value     = Math.round(clip.y || 0);
    pProps.value = JSON.stringify(clip._vaultProps || {}, null, 2);

    const srcItem = findPiece(clip._vaultId || clip._vaultName);
    pCode.value = (clip._customCode !== undefined && clip._customCode !== null)
      ? clip._customCode
      : (srcItem ? srcItem.code : '');

    if (clip._lastErr) {
      pErr.textContent = 'Runtime Error: ' + clip._lastErr;
      pErr.style.display = 'block';
    } else {
      pErr.style.display = 'none';
    }
    const vForm = document.getElementById('vp-props-visual');
    renderVisualPropsForm(vForm, pCode.value, pProps);
    if (typeof window.__setVpPropsMode === 'function') window.__setVpPropsMode(vpPropsMode);
    pModal.classList.add('open');
    refreshIcons();
  }

  function applyPieceInspector(syncLibrary) {
    const c = inspectingClip;
    if (!c) return;
    const code = pCode.value.trim();
    const compiled = compileCode(code);
    if (compiled.err) {
      pErr.textContent = 'Syntax Error: ' + compiled.err;
      pErr.style.display = 'block';
      return;
    }
    let parsedProps = {};
    try {
      const rawP = pProps.value.trim();
      parsedProps = rawP ? JSON.parse(rawP) : {};
    } catch (e) {
      pErr.textContent = 'خطأ في JSON الخصائص: ' + e.message;
      pErr.style.display = 'block';
      return;
    }
    pErr.style.display = 'none';

    c.start = Math.max(0, parseFloat(pStart.value) || 0);
    c.dur   = Math.max(0.1, parseFloat(pDur.value) || 1);
    c.x     = parseFloat(pX.value) || c.x;
    c.y     = parseFloat(pY.value) || c.y;
    c._vaultProps = parsedProps;
    c._customCode = code;
    c._customFn   = compiled.fn;
    c._lastT      = -999;
    c._tlCommitted = true;

    if (syncLibrary) {
      const libItem = findPiece(c._vaultId || c._vaultName);
      if (libItem) {
        libItem.code = code;
        libItem._fn  = compiled.fn;
        libItem._err = '';
        saveVault();
      }
    }

    const dur = Math.max(0.001, c.dur);
    const lt = Math.max(0, (S.time || 0) - c.start);
    renderPieceIntoClip(c, lt, Math.min(1, lt / dur), dur);
    if (c.start + c.dur + 1 > S.duration) S.duration = c.start + c.dur + 1;
    if (typeof renderTimeline === 'function') renderTimeline();
    forceRedraw();
    pModal.classList.remove('open');
    showToast(syncLibrary ? 'تم تحديث القطعة والمكتبة' : 'تم تحديث القطعة');
  }

  function mountAllUI() {
    if (document.getElementById('vault-studio-modal')) return;

    const badge = document.querySelector('.brand-badge');
    if (badge) badge.textContent = 'x$';

    const groups = document.querySelectorAll('.left-bar .lb-group');
    const targetGroup = groups[1] || groups[0];
    if (targetGroup) {
      const btn = document.createElement('button');
      btn.className = 'ico-btn';
      btn.id = 'btn-vault-studio';
      btn.title = 'خزنة القطع والإضافات';
      btn.style.cssText = 'color:#2DD4BF;background:rgba(45,212,191,0.14);box-shadow:inset 0 0 0 1px rgba(45,212,191,0.45);';
      btn.innerHTML = '<i data-lucide="package-plus"></i>';
      const keyBtn = document.getElementById('btn-key-scripts');
      if (keyBtn && keyBtn.parentNode === targetGroup) keyBtn.after(btn);
      else targetGroup.prepend(btn);
      btn.onclick = () => {
        vModal.classList.add('open');
        switchVaultView('grid');
        startPreviewLoop();
      };
    }

    // 1) نافذة الخزنة المرئية (بدون أي <select> أو إيموجي)
    const vWrap = document.createElement('div');
    vWrap.innerHTML = `
    <div class="modal" id="vault-studio-modal">
      <div class="modal-box vs-modal-wide">
        <div class="modal-h">
          <strong style="color:#2DD4BF;">
            <i data-lucide="package" style="width:16px;height:16px;"></i>
            <span>خزنة القطع والإضافات</span>
            <span id="vs-count-badge" class="vs-count-pill">0</span>
          </strong>
          <div style="display:flex;align-items:center;gap:5px;">
            <button type="button" class="btn sec" id="vs-select-btn" style="height:28px;padding:0 9px;font-size:11px;">
              <i data-lucide="check-square" style="width:13px;height:13px;"></i><span>تحديد</span>
            </button>
            <button type="button" class="btn primary" id="vs-new-btn" style="height:28px;padding:0 10px;font-size:11px;">
              <i data-lucide="plus" style="width:14px;height:14px;"></i><span>جديد</span>
            </button>
            <button type="button" class="ico-btn vs-h-btn" id="vs-export-btn" title="حفظ نسخة على الجهاز">
              <i data-lucide="download" style="width:15px;height:15px;"></i>
            </button>
            <button type="button" class="ico-btn vs-h-btn" id="vs-import-open" title="استيراد خزنة">
              <i data-lucide="upload" style="width:15px;height:15px;"></i>
            </button>
            <button type="button" class="ico-btn vs-h-btn" id="vs-close" title="إغلاق">
              <i data-lucide="x" style="width:16px;height:16px;"></i>
            </button>
          </div>
        </div>

        <!-- العرض 1: الشبكة البصرية بالمربعات المتحركة -->
        <div class="modal-body" id="vs-grid-view" style="gap:8px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <div class="vs-search-wrap">
              <i data-lucide="search" style="width:14px;height:14px;color:#8A9498;"></i>
              <input type="text" id="vs-search" placeholder="ابحث في خزنتك...">
            </div>
            <div class="preset-chips" id="vs-cats" style="flex:1;padding:0;"></div>
          </div>
          <div class="preset-chips" id="vs-groups" style="padding:0;gap:5px;flex-wrap:nowrap;overflow-x:auto;"></div>
          <div class="vs-batch-bar" id="vs-batch-bar" style="display:none;">
            <button type="button" class="btn sec" id="vs-batch-sel-all" style="height:28px;padding:0 9px;font-size:10px;">
              <i data-lucide="check-check" style="width:13px;height:13px;"></i><span>تحديد الكل</span>
            </button>
            <button type="button" class="btn sec vs-del-btn" id="vs-batch-del-sel" style="height:28px;padding:0 9px;font-size:10px;">
              <i data-lucide="trash-2" style="width:13px;height:13px;"></i><span>حذف المحدد (0)</span>
            </button>
            <button type="button" class="btn sec vs-del-btn" id="vs-batch-del-all" style="height:28px;padding:0 9px;font-size:10px;margin-right:auto;">
              <i data-lucide="trash" style="width:13px;height:13px;"></i><span>حذف الكل</span>
            </button>
          </div>
          <div class="vs-grid" id="vs-grid"></div>
        </div>

        <!-- العرض 2: تفاصيل ومعاينة القطعة عند الضغط على المربع -->
        <div class="modal-body" id="vs-detail-view" style="display:none;gap:10px;">
          <div class="vs-detail-layout">
            <div class="vs-detail-preview-box">
              <canvas id="vs-detail-cv" width="480" height="480"></canvas>
              <div class="vs-prog-track"><div id="vs-detail-prog" class="vs-prog-fill"></div></div>
            </div>
            <div class="vs-detail-info">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <div id="vs-det-name" style="font-size:15px;font-weight:900;color:#F3F4F6;"></div>
                <button type="button" class="btn sec" id="vs-det-back" style="height:28px;padding:0 10px;font-size:11px;">
                  <i data-lucide="arrow-right" style="width:14px;height:14px;"></i><span>رجوع</span>
                </button>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span id="vs-det-cat" class="vp-meta-pill"></span>
                <span id="vs-det-size" class="vp-meta-pill"></span>
              </div>
              <div class="vs-cmd-box">
                <i data-lucide="key" style="width:12px;height:12px;color:#FACC15;flex-shrink:0;"></i>
                <code id="vs-det-cmd"></code>
              </div>
              <div>
                <div style="font-size:10px;color:#8A9498;margin-bottom:3px;">خصائص فورية اختيارية (props JSON):</div>
                <input type="text" class="m-input" id="vs-detail-props" placeholder='مثال: {"text":"علّق موشن"}' style="height:32px;font-size:11px;direction:ltr;text-align:left;">
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;">
                <button type="button" class="btn primary" id="vs-det-insert" style="flex:1;justify-content:center;height:34px;font-size:11px;">
                  <i data-lucide="plus-circle" style="width:15px;height:15px;"></i><span>إدراج في المسرح</span>
                </button>
                <button type="button" class="btn sec" id="vs-det-copy" style="height:34px;padding:0 11px;font-size:11px;">
                  <i data-lucide="copy" style="width:14px;height:14px;"></i><span>أمر المفتاح</span>
                </button>
                <button type="button" class="btn sec" id="vs-det-edit" style="height:34px;padding:0 11px;font-size:11px;">
                  <i data-lucide="code-2" style="width:14px;height:14px;"></i><span>تعديل</span>
                </button>
                <button type="button" class="btn sec vs-del-btn" id="vs-det-del" style="height:34px;padding:0 11px;font-size:11px;">
                  <i data-lucide="trash-2" style="width:14px;height:14px;"></i><span>حذف</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- العرض 3: محرر الإضافة والتعديل المخصص (بدون أي <select>) -->
        <div class="modal-body" id="vs-edit-view" style="display:none;gap:8px;">
          <input type="text" class="m-input" id="vs-name" placeholder="اسم القطعة..." style="height:34px;font-size:12px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
              <span style="font-size:10px;color:#8A9498;margin-left:3px;">التصنيف:</span>
              ${CATS.filter(c => c.id !== 'all').map(c =>
                `<button type="button" class="p-chip vs-pill" data-ecat="${c.id}"><i data-lucide="${c.icon}" style="width:12px;height:12px;"></i><span>${c.label}</span></button>`
              ).join('')}
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
              <span style="font-size:10px;color:#8A9498;margin-left:3px;">المقاس:</span>
              ${SIZES.map(s =>
                `<button type="button" class="p-chip vs-pill" data-esize="${s.id}"><i data-lucide="${s.icon}" style="width:12px;height:12px;"></i><span>${s.label}</span></button>`
              ).join('')}
            </div>
          </div>
          <div style="font-size:10px;color:var(--soft);background:#0A0E0F;padding:5px 8px;border-radius:7px;border:1px solid var(--border);direction:ltr;text-align:left;">
            Params: <code>ctx, w, h, lt, p (0..1), dur, props, M</code>
          </div>
          <textarea class="code-area" id="vs-code" spellcheck="false" style="height:145px;" placeholder="// اكتب كود القطعة هنا..."></textarea>
          <div class="code-err" id="vs-err"></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn sec" id="vs-edit-back">
              <i data-lucide="arrow-right" style="width:14px;height:14px;"></i><span>رجوع</span>
            </button>
            <button type="button" class="btn primary" id="vs-save">
              <i data-lucide="check" style="width:14px;height:14px;"></i><span>حفظ في الخزنة</span>
            </button>
          </div>
        </div>

        <!-- العرض 4: استيراد مخصص داخل الواجهة -->
        <div class="modal-body" id="vs-import-view" style="display:none;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span style="font-size:12px;font-weight:800;color:#E5E7EB;">استيراد خزنة محفوظة</span>
            <button type="button" class="btn sec" id="vs-imp-back" style="height:28px;padding:0 10px;font-size:11px;">
              <i data-lucide="arrow-right" style="width:14px;height:14px;"></i><span>رجوع</span>
            </button>
          </div>
          <input type="text" class="m-input" id="vs-imp-group" placeholder="اسم خانة الملف (اختياري — يُؤخذ تلقائياً من اسم ملف JSON)" style="height:32px;font-size:11px;">
          <textarea class="code-area" id="vs-imp-json" spellcheck="false" style="height:130px;" placeholder="الصق محتوى xmotion_vault.json هنا..."></textarea>
          <input type="file" id="vs-file-in" accept=".json,application/json" style="display:none;">
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn sec" id="vs-imp-file">
              <i data-lucide="folder-open" style="width:14px;height:14px;"></i><span>اختيار ملف JSON</span>
            </button>
            <button type="button" class="btn primary" id="vs-imp-apply">
              <i data-lucide="check" style="width:14px;height:14px;"></i><span>استيراد الآن</span>
            </button>
          </div>
        </div>
      </div>
    </div>`;
    document.body.appendChild(vWrap.firstElementChild);

    // 2) نافذة كود ومعلومات القطعة المولدة (Lucide حصراً)
    const pWrap = document.createElement('div');
    pWrap.innerHTML = `
    <div class="modal" id="vault-piece-modal">
      <div class="modal-box vs-modal-wide" style="max-width:580px;">
        <div class="modal-h">
          <strong style="color:#2DD4BF;">
            <i data-lucide="code-2" style="width:16px;height:16px;"></i>
            <span id="vp-title">قطعة برمجية</span>
          </strong>
          <button type="button" class="ico-btn vs-h-btn" id="vp-close">
            <i data-lucide="x" style="width:16px;height:16px;"></i>
          </button>
        </div>
        <div class="modal-body" style="gap:8px;">
          <div id="vp-meta" style="display:flex;flex-wrap:wrap;gap:6px;"></div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn sec" id="vp-copy-num" style="height:30px;padding:0 10px;font-size:11px;color:#5EEAD4;">
              <i data-lucide="copy" style="width:13px;height:13px;"></i><span>نسخ المعرف</span>
            </button>
            <button type="button" class="btn sec" id="vp-copy-layer" style="height:30px;padding:0 10px;font-size:11px;color:#FDE68A;">
              <i data-lucide="key" style="width:13px;height:13px;"></i><span>نسخ layer('#')</span>
            </button>
            <button type="button" class="btn sec" id="vp-to-back" style="height:30px;padding:0 10px;font-size:11px;">
              <i data-lucide="arrow-down-to-line" style="width:13px;height:13px;"></i><span>للخلف</span>
            </button>
            <button type="button" class="btn sec" id="vp-to-front" style="height:30px;padding:0 10px;font-size:11px;">
              <i data-lucide="arrow-up-to-line" style="width:13px;height:13px;"></i><span>للأمام</span>
            </button>
          </div>

          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
            <div><div style="font-size:9px;color:var(--soft);margin-bottom:2px;">البداية (s)</div><input class="m-input" id="vp-start" type="number" step="0.05" style="height:30px;font-size:11px;"></div>
            <div><div style="font-size:9px;color:var(--soft);margin-bottom:2px;">المدة (s)</div><input class="m-input" id="vp-dur" type="number" step="0.05" style="height:30px;font-size:11px;"></div>
            <div><div style="font-size:9px;color:var(--soft);margin-bottom:2px;">X</div><input class="m-input" id="vp-x" type="number" style="height:30px;font-size:11px;"></div>
            <div><div style="font-size:9px;color:var(--soft);margin-bottom:2px;">Y</div><input class="m-input" id="vp-y" type="number" style="height:30px;font-size:11px;"></div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:8px;">
            <div style="display:flex;flex-direction:column;">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                <span style="font-size:10px;color:var(--soft);">خصائص النسخة:</span>
                <div style="display:flex;gap:3px;">
                  <button type="button" class="vp-tab-btn on" id="vp-tab-visual">واجهة سهلة</button>
                  <button type="button" class="vp-tab-btn" id="vp-tab-json">JSON</button>
                </div>
              </div>
              <div id="vp-props-visual" class="vp-props-visual"></div>
              <textarea class="code-area" id="vp-props" spellcheck="false" style="height:155px;font-size:11px;display:none;"></textarea>
            </div>
            <div>
              <div style="font-size:10px;color:var(--soft);margin-bottom:3px;">كود القطعة (مستقل عن المفتاح):</div>
              <textarea class="code-area" id="vp-code" spellcheck="false" style="height:155px;font-size:11px;"></textarea>
            </div>
          </div>
          <div class="code-err" id="vp-err"></div>
        </div>
        <div class="modal-f">
          <button type="button" class="btn sec" id="vp-save-lib">
            <i data-lucide="database" style="width:14px;height:14px;"></i><span>تحديث في المكتبة أيضاً</span>
          </button>
          <button type="button" class="btn primary" id="vp-apply">
            <i data-lucide="check" style="width:14px;height:14px;"></i><span>تطبيق على القطعة</span>
          </button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(pWrap.firstElementChild);

    // ربط العناصر
    vModal      = document.getElementById('vault-studio-modal');
    vGridView   = document.getElementById('vs-grid-view');
    vDetailView = document.getElementById('vs-detail-view');
    vEditView   = document.getElementById('vs-edit-view');
    vImportView = document.getElementById('vs-import-view');
    vGridBox    = document.getElementById('vs-grid');
    vCountBadge = document.getElementById('vs-count-badge');
    vName       = document.getElementById('vs-name');
    vCode       = document.getElementById('vs-code');
    vErr        = document.getElementById('vs-err');

    pModal = document.getElementById('vault-piece-modal');
    pTitle = document.getElementById('vp-title');
    pMeta  = document.getElementById('vp-meta');
    pStart = document.getElementById('vp-start');
    pDur   = document.getElementById('vp-dur');
    pX     = document.getElementById('vp-x');
    pY     = document.getElementById('vp-y');
    pProps = document.getElementById('vp-props');
    pCode  = document.getElementById('vp-code');
    pErr   = document.getElementById('vp-err');

    // أزرار التصنيفات في الشبكة
    const catsBox = document.getElementById('vs-cats');
    catsBox.innerHTML = CATS.map(c =>
      `<button type="button" class="p-chip vs-pill ${c.id === 'all' ? 'xm-cat-on' : ''}" data-vcat="${c.id}">
        <i data-lucide="${c.icon}" style="width:12px;height:12px;"></i><span>${c.label}</span>
      </button>`
    ).join('');
    catsBox.querySelectorAll('[data-vcat]').forEach(b => {
      b.onclick = () => {
        activeCat = b.dataset.vcat;
        catsBox.querySelectorAll('[data-vcat]').forEach(x => x.classList.remove('xm-cat-on'));
        b.classList.add('xm-cat-on');
        renderVaultGrid();
      };
    });

    // أزرار التصنيف والمقاس داخل المحرر
    vModal.querySelectorAll('[data-ecat]').forEach(b => {
      b.onclick = () => { editorCat = b.dataset.ecat; syncEditorPills(); };
    });
    vModal.querySelectorAll('[data-esize]').forEach(b => {
      b.onclick = () => { editorSize = b.dataset.esize; syncEditorPills(); };
    });

    const closeVault = () => { vModal.classList.remove('open'); stopPreviewLoop(); };
    document.getElementById('vs-close').onclick = closeVault;
    vModal.onclick = (e) => { if (e.target === vModal) closeVault(); };

    // حقن أنماط التحسينات الجديدة (التحديد المتعدد + واجهة الخصائص البصرية)
    if (!document.getElementById('xm-vault-v4-css')) {
      const st = document.createElement('style');
      st.id = 'xm-vault-v4-css';
      st.textContent = `
        .vs-grid{display:grid !important;grid-template-columns:repeat(3, minmax(0, 1fr)) !important;gap:10px !important;}
        .vs-batch-bar{display:flex;align-items:center;gap:6px;padding:6px 8px;background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.28);border-radius:10px;flex-wrap:wrap;}
        .vs-card-selected{outline:2px solid #2DD4BF !important;box-shadow:0 0 0 3px rgba(45,212,191,0.22) !important;}
        .vs-sel-check{position:absolute;top:6px;left:6px;width:22px;height:22px;border-radius:50%;background:rgba(13,19,21,0.85);border:1.5px solid rgba(255,255,255,0.35);display:flex;align-items:center;justify-content:center;color:#9CA3AF;z-index:3;}
        .vs-sel-check.on{background:#2DD4BF;border-color:#2DD4BF;color:#0A0E0F;}
        .vs-play-mini{position:absolute;bottom:6px;left:6px;width:22px;height:22px;border-radius:50%;background:rgba(13,19,21,0.78);border:1px solid rgba(255,255,255,0.2);color:#E5E7EB;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:3;padding:0;}
        .vs-play-mini.playing{background:#2DD4BF;color:#0A0E0F;border-color:#2DD4BF;}
        .vp-tab-btn{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:#9CA3AF;font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:6px;cursor:pointer;}
        .vp-tab-btn.on{background:rgba(45,212,191,0.18);border-color:#2DD4BF;color:#5EEAD4;}
        .vp-props-visual{height:155px;overflow-y:auto;background:#0A0E0F;border:1px solid var(--border);border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:6px;}
        .vp-form-row{display:flex;align-items:center;justify-content:space-between;gap:6px;}
        .vp-form-lbl{font-size:10px;color:#CBD5E1;font-weight:700;min-width:68px;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .vp-in-sm{height:26px !important;font-size:11px !important;padding:0 6px !important;flex:1;min-width:0;}
        .vp-color-wrap{display:flex;align-items:center;gap:4px;flex:1;}
        .vp-color-wrap input[type="color"]{width:28px;height:26px;padding:0;border:1px solid var(--border);border-radius:6px;background:transparent;cursor:pointer;flex-shrink:0;}
        .vp-toggle-wrap{display:flex;align-items:center;gap:6px;font-size:10px;color:#5EEAD4;font-weight:700;cursor:pointer;flex:1;}
        .vp-toggle-wrap input[type="checkbox"]{accent-color:#2DD4BF;width:15px;height:15px;cursor:pointer;}
      `;
      document.head.appendChild(st);
    }

    function setVpPropsMode(mode) {
      vpPropsMode = mode;
      const vBox = document.getElementById('vp-props-visual');
      const tVis = document.getElementById('vp-tab-visual');
      const tJsn = document.getElementById('vp-tab-json');
      if (vBox) vBox.style.display = mode === 'visual' ? 'flex' : 'none';
      if (pProps) pProps.style.display = mode === 'json' ? 'block' : 'none';
      if (tVis) tVis.classList.toggle('on', mode === 'visual');
      if (tJsn) tJsn.classList.toggle('on', mode === 'json');
      if (mode === 'visual' && vBox) renderVisualPropsForm(vBox, pCode.value, pProps);
    }
    window.__setVpPropsMode = setVpPropsMode;

    document.getElementById('vp-tab-visual').onclick = () => setVpPropsMode('visual');
    document.getElementById('vp-tab-json').onclick = () => setVpPropsMode('json');

    document.getElementById('vs-select-btn').onclick = () => {
      selectMode = !selectMode;
      selectedIds.clear();
      confirmBatchDel = false;
      confirmDelAll = false;
      if (currentView !== 'grid') switchVaultView('grid');
      else renderVaultGrid();
    };

    document.getElementById('vs-batch-sel-all').onclick = () => {
      const filtered = items.filter(x => (activeCat === 'all' || x.cat === activeCat) && (activeGroup === 'all' || (x.group || 'عام') === activeGroup) && (!searchQ || x.name.toLowerCase().includes(searchQ.toLowerCase())));
      const allSelected = filtered.length > 0 && filtered.every(x => selectedIds.has(x.id));
      if (allSelected) filtered.forEach(x => selectedIds.delete(x.id));
      else filtered.forEach(x => selectedIds.add(x.id));
      confirmBatchDel = false;
      renderVaultGrid();
    };

    document.getElementById('vs-batch-del-sel').onclick = () => {
      if (!selectedIds.size) return;
      if (!confirmBatchDel) {
        confirmBatchDel = true;
        confirmDelAll = false;
        updateBatchBar();
        return;
      }
      const count = selectedIds.size;
      items = items.filter(x => !selectedIds.has(x.id));
      selectedIds.clear();
      selectMode = false;
      confirmBatchDel = false;
      saveVault();
      renderVaultGrid();
      showToast(`تم حذف ${count} قطعة من الخزنة`);
    };

    document.getElementById('vs-batch-del-all').onclick = () => {
      if (!items.length) return;
      if (!confirmDelAll) {
        confirmDelAll = true;
        confirmBatchDel = false;
        updateBatchBar();
        return;
      }
      const count = items.length;
      items = [];
      selectedIds.clear();
      selectMode = false;
      confirmDelAll = false;
      saveVault();
      renderVaultGrid();
      showToast(`تم مسح جميع القطع (${count})`);
    };

    document.getElementById('vs-new-btn').onclick = () => openVaultEditor(null);
    document.getElementById('vs-search').oninput = (e) => { searchQ = e.target.value; renderVaultGrid(); };
    document.getElementById('vs-export-btn').onclick = exportVaultToDevice;
    document.getElementById('vs-import-open').onclick = () => {
      document.getElementById('vs-imp-json').value = '';
      switchVaultView('import');
    };
    document.getElementById('vs-imp-back').onclick = () => switchVaultView('grid');
    document.getElementById('vs-edit-back').onclick = () => switchVaultView('grid');
    document.getElementById('vs-det-back').onclick = () => switchVaultView('grid');

    const fileIn = document.getElementById('vs-file-in');
    document.getElementById('vs-imp-file').onclick = () => fileIn.click();
    fileIn.onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const customGrp = (document.getElementById('vs-imp-group')?.value || '').trim();
      const fileGrp = customGrp || f.name.replace(/\.json$/i, '').trim() || 'ملف_مستورد';
      const r = new FileReader();
      r.onload = () => importVaultJsonText(r.result, fileGrp);
      r.readAsText(f);
      fileIn.value = '';
    };
    document.getElementById('vs-imp-apply').onclick = () => {
      const raw = document.getElementById('vs-imp-json').value.trim();
      if (!raw) return showToast('الصق بيانات JSON أولاً');
      const customGrp = (document.getElementById('vs-imp-group')?.value || '').trim() || 'مستورد';
      importVaultJsonText(raw, customGrp);
    };

    // أحداث شاشة التفاصيل
    document.getElementById('vs-det-insert').onclick = () => {
      const it = items.find(x => x.id === detailItemId);
      if (!it) return;
      let pObj = {};
      const rawP = (document.getElementById('vs-detail-props').value || '').trim();
      if (rawP) {
        try { pObj = JSON.parse(rawP); }
        catch (e) { return showToast('تنسيق props JSON غير صحيح'); }
      }
      const st = Math.max(0, Math.floor(((typeof S !== 'undefined' && S.time) ? S.time : 0) * 100) / 100);
      const clip = addPieceToTimeline(it, st, st + 3, { props: pObj });
      closeVault();
      if (clip) showToast(`تمت إضافة "${it.name}" (#${clip.num})`);
    };

    document.getElementById('vs-det-copy').onclick = () => {
      const cmd = document.getElementById('vs-det-cmd').textContent;
      copyText(cmd, 'تم نسخ أمر المفتاح');
    };

    document.getElementById('vs-det-edit').onclick = () => {
      const it = items.find(x => x.id === detailItemId);
      if (it) openVaultEditor(it);
    };

    document.getElementById('vs-det-del').onclick = () => {
      const delBtn = document.getElementById('vs-det-del');
      if (confirmDelId !== detailItemId) {
        confirmDelId = detailItemId;
        delBtn.classList.add('danger-confirm');
        delBtn.innerHTML = `<i data-lucide="check" style="width:14px;height:14px;"></i><span>تأكيد الحذف</span>`;
        refreshIcons();
        return;
      }
      items = items.filter(x => x.id !== detailItemId);
      saveVault();
      switchVaultView('grid');
      showToast('تم حذف القطعة من الخزنة');
    };

    document.getElementById('vs-save').onclick = () => {
      const code = vCode.value.trim();
      const name = vName.value.trim();
      if (!name || !code) {
        vErr.textContent = 'أدخل اسم القطعة وكودها أولاً';
        vErr.style.display = 'block';
        return;
      }
      const comp = compileCode(code);
      if (comp.err) {
        vErr.textContent = 'Syntax Error: ' + comp.err;
        vErr.style.display = 'block';
        return;
      }
      vErr.style.display = 'none';
      const draft = {
        id: editingVaultId || ('v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
        name, cat: editorCat, size: editorSize, group: (editingVaultId ? (items.find(x => x.id === editingVaultId)?.group || 'عام') : (activeGroup !== 'all' ? activeGroup : 'عام')), code, _fn: comp.fn, _err: ''
      };
      const idx = items.findIndex(x => x.id === draft.id);
      if (idx >= 0) items[idx] = draft; else items.push(draft);
      saveVault();
      switchVaultView('grid');
      showToast('تم حفظ "' + draft.name + '" في الخزنة');
    };

    // أحداث نافذة كود ومعلومات القطعة
    document.getElementById('vp-close').onclick = () => pModal.classList.remove('open');
    pModal.onclick = (e) => { if (e.target === pModal) pModal.classList.remove('open'); };
    document.getElementById('vp-apply').onclick = () => applyPieceInspector(false);
    document.getElementById('vp-save-lib').onclick = () => applyPieceInspector(true);
    document.getElementById('vp-copy-num').onclick = () => {
      if (inspectingClip) copyText('#' + inspectingClip.num, 'تم نسخ المعرف: #' + inspectingClip.num);
    };
    document.getElementById('vp-copy-layer').onclick = () => {
      if (inspectingClip) copyText(`layer('#${inspectingClip.num}')`, `تم النسخ: layer('#${inspectingClip.num}')`);
    };
    document.getElementById('vp-to-back').onclick = () => {
      if (!inspectingClip) return;
      TL.order(inspectingClip, 'back');
      forceRedraw();
      showToast('تم إرسال القطعة للخلف');
    };
    document.getElementById('vp-to-front').onclick = () => {
      if (!inspectingClip) return;
      TL.order(inspectingClip, 'front');
      forceRedraw();
      showToast('تم إحضار القطعة للأمام');
    };

    refreshIcons();
  }

  function init() {
    loadVault();
    mountAllUI();
    hookDrawFrame();
    hookRenderTimeline();
    setTimeout(() => { hookDrawFrame(); hookRenderTimeline(); }, 250);
  }

  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
