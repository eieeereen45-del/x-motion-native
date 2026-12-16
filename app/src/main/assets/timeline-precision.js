(function () {
  'use strict';

  function getState() {
    return (typeof S !== 'undefined' && S) ? S : (window.S || null);
  }

  function getSelectedClip() {
    const st = getState();
    if (!st || !Array.isArray(st.clips)) return null;

    // 1) البحث في خصائص التحديد الشائعة داخل S
    const raw = st.sel ?? st.selId ?? st.selectedId ?? st.selected ?? st.activeId ?? st.currentId ?? window.__xmLastSelId;
    if (raw && typeof raw === 'object' && raw.id) return raw;
    if (raw) {
      const found = st.clips.find(c => c.id === raw);
      if (found) return found;
    }
    if (Array.isArray(st.selectedIds) && st.selectedIds.length) {
      const found = st.clips.find(c => c.id === st.selectedIds[0]);
      if (found) return found;
    }

    // 2) خطة بديلة: قراءة رقم الطبقة الظاهر في أعلى لوحة الخصائص (مثل #4)
    const header = document.querySelector('#prop-title, .prop-title, .inspector-title, .insp-head');
    if (header) {
      const m = (header.textContent || '').match(/#(\d+)/);
      if (m) {
        const num = Number(m[1]);
        const byNum = st.clips.find(c => c.num === num);
        if (byNum) return byNum;
      }
    }

    // 3) خطة بديلة: الطبقة المحددة بصرياً على التايملاين
    const selEl = document.querySelector('.clip.selected, .tl-clip.selected, .clip.active, .tl-clip.active');
    if (selEl && selEl.dataset && selEl.dataset.id) {
      return st.clips.find(c => c.id === selEl.dataset.id) || null;
    }
    return null;
  }

  function exactSplitAtPlayhead() {
    const st = getState();
    const c = getSelectedClip();
    if (!st || !c) {
      if (typeof toast === 'function') toast('حدّد طبقة للقص أولاً');
      return;
    }

    const splitT = Number(st.time || 0);
    const origStart = Number(c.start || 0);
    const origEnd = origStart + Number(c.dur || 0);

    if (splitT <= origStart + 0.03 || splitT >= origEnd - 0.03) {
      if (typeof toast === 'function') toast('حرّك المؤشر الأحمر داخل الطبقة للقص');
      return;
    }

    if (typeof pushUndo === 'function') pushUndo();

    const leftDur = splitT - origStart;
    const rightDur = origEnd - splitT;
    c.dur = leftDur;

    const copy = Object.assign({}, c, {
      id: typeof uid === 'function' ? uid() : ('c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      start: splitT,
      dur: rightDur
    });

    const sp = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
  const baseOff = Math.max(0, Number(c.offset ?? c.inPoint ?? c.trimStart ?? 0));
  c.offset = baseOff;
  c.inPoint = baseOff;
  c.trimStart = baseOff;
  copy.offset = Number((baseOff + leftDur * sp).toFixed(4));
  copy.inPoint = copy.offset;
  copy.trimStart = copy.offset;
  if (c._baseDur) {
    c._baseDur = Number((leftDur * sp).toFixed(3));
    copy._baseDur = Number((rightDur * sp).toFixed(3));
  }
  // فصل عنصر الفيديو/الصوت للقطعة الجديدة لمنع تعارض currentTime بين النصفين
  if (c.type === "video" && c._el && c._el.src) {
    const v2 = document.createElement("video");
    v2.src = c._el.src;
    v2.playsInline = true;
    v2.preload = "auto";
    v2.muted = !!c._el.muted;
    v2.playbackRate = sp;
    try { v2.currentTime = copy.offset; } catch (e) {}
    copy._el = v2;
  } else if (c.type === "audio" && c._el && c._el.src) {
    const a2 = new Audio();
    a2.src = c._el.src;
    a2.preload = "auto";
    a2.muted = true; // Web Audio Buffer Engine يتولى التشغيل الفعلي
    a2.play = () => Promise.resolve();
    copy._el = a2;
  }
    if (c.crop) copy.crop = Object.assign({}, c.crop);

    const idx = st.clips.indexOf(c);
    st.clips.splice(idx + 1, 0, copy);

    if (typeof selectClip === 'function') selectClip(copy.id);
    if (typeof renderTimeline === 'function') renderTimeline();
    if (typeof updateInspector === 'function') updateInspector();
    if (st.playing && window.XCoreEngine && window.XCoreEngine.AudioEngine) {
    window.XCoreEngine.AudioEngine.playFrom(st.time || 0);
  }
  if (typeof drawFrame === "function") requestAnimationFrame(() => drawFrame(performance.now()));
  if (typeof toast === "function") toast("تم قص المحتوى بدقة عند " + splitT.toFixed(2) + "s");
  }

  // اعتراض زر "قص" (مع استبعاد "قص المساحة")
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;
    const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt === 'قص' || btn.id === 'btn-split') {
      e.preventDefault();
      e.stopImmediatePropagation();
      exactSplitAtPlayhead();
    }
  }, true);

  // مغناطيس التايملاين
  let dragging = false;
  let lastSnapFlash = 0;

  function flashPlayhead() {
    const now = performance.now();
    if (now - lastSnapFlash < 120) return;
    lastSnapFlash = now;
    const ph = document.querySelector('.playhead, #playhead, .tl-playhead');
    if (ph) {
      ph.style.boxShadow = '0 0 12px #00FFA3';
      setTimeout(() => { ph.style.boxShadow = ''; }, 140);
    }
  }

  function applyMagnetSnap() {
    const st = getState();
    const c = getSelectedClip();
    if (!st || !c || !Array.isArray(st.clips)) return;

    const pps = st.pps || st.pxPerSec || 60;
    const threshold = Math.max(0.08, Math.min(0.28, 14 / pps));

    const targets = [Number(st.time || 0), 0];
    for (const other of st.clips) {
      if (other === c) continue;
      targets.push(other.start, other.start + other.dur);
    }

    const startT = c.start;
    const endT = c.start + c.dur;
    let snapped = false;

    let bestStartDiff = threshold, bestStartTarget = null;
    for (const tgt of targets) {
      const d = Math.abs(startT - tgt);
      if (d < bestStartDiff) { bestStartDiff = d; bestStartTarget = tgt; }
    }

    let bestEndDiff = threshold, bestEndTarget = null;
    for (const tgt of targets) {
      const d = Math.abs(endT - tgt);
      if (d < bestEndDiff) { bestEndDiff = d; bestEndTarget = tgt; }
    }

    if (bestStartTarget !== null && (bestEndTarget === null || bestStartDiff <= bestEndDiff)) {
      if (Math.abs(c.start - bestStartTarget) > 0.0005) {
        c.start = Math.max(0, bestStartTarget);
        snapped = true;
      }
    } else if (bestEndTarget !== null) {
      const newStart = Math.max(0, bestEndTarget - c.dur);
      if (Math.abs(c.start - newStart) > 0.0005) {
        c.start = newStart;
        snapped = true;
      }
    }

    if (snapped) {
      flashPlayhead();
      if (typeof renderTimeline === 'function') renderTimeline();
    }
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('.tl-clip.selected')) {
      dragging = true;
    }
  }, true);

  let _lastMag = 0; document.addEventListener('pointermove', () => { if (!dragging) return; const now = performance.now(); if (now - _lastMag < 48) return; _lastMag = now; applyMagnetSnap(); }, { passive: true });
  document.addEventListener('pointerup', () => {
    if (!dragging) return;
    applyMagnetSnap();
    dragging = false;
  }, false);

  
// تحديث offset تلقائياً عند سحب الحافة اليسرى (.trim-h.l) للصوت أو الفيديو
let __xmLeftTrimOffset = null;
document.addEventListener("pointerdown", (e) => {
  const h = e.target && e.target.closest ? e.target.closest(".trim-h.l") : null;
  if (!h) return;
  const clipEl = h.closest(".tl-clip");
  const st = getState();
  if (!st || !Array.isArray(st.clips)) return;
  const c = (clipEl && clipEl.dataset && clipEl.dataset.id)
    ? st.clips.find(x => x.id === clipEl.dataset.id)
    : getSelectedClip();
  if (c && (c.type === "audio" || c.type === "video")) {
    const baseOff = Math.max(0, Number(c.offset ?? c.inPoint ?? c.trimStart ?? 0));
    __xmLeftTrimOffset = { clip: c, initStart: Number(c.start || 0), initOff: baseOff };
  }
}, true);

function syncLeftTrimOffset() {
  if (!__xmLeftTrimOffset) return;
  const { clip, initStart, initOff } = __xmLeftTrimOffset;
  const sp = Math.max(0.25, Math.min(4, Number(clip.speed) || 1));
  const delta = (Number(clip.start || 0) - initStart) * sp;
  const nextOff = Math.max(0, Number((initOff + delta).toFixed(4)));
  clip.offset = nextOff;
  clip.inPoint = nextOff;
  clip.trimStart = nextOff;
}
document.addEventListener("pointermove", syncLeftTrimOffset, false);
document.addEventListener("pointerup", () => {
  if (!__xmLeftTrimOffset) return;
  syncLeftTrimOffset();
  __xmLeftTrimOffset = null;
}, false);

window.__xmGetSelectedClip = getSelectedClip;
})();
