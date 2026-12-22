/* === x$ Layer Order Controller (Fixed Live Stage Repaint + Track & Z-Order Sync) === */
(function () {
  'use strict';

  const getS = () => (typeof S !== 'undefined' ? S : window.S);

  window.__xmLastSelId = window.__xmLastSelId || null;
  if (typeof window.selectClip === 'function' && !window.selectClip.__xmWrapped) {
    const origSelect = window.selectClip;
    window.selectClip = function (id) {
      window.__xmLastSelId = (id && typeof id === 'object') ? id.id : (id || null);
      const res = origSelect.apply(this, arguments);
      setTimeout(injectOrderBar, 0);
      return res;
    };
    window.selectClip.__xmWrapped = true;
  }

  function getSelectedClip() {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return null;
    const raw = st.sel ?? st.selId ?? st.selectedId ?? st.selected ?? st.activeId ?? st.currentId ?? window.__xmLastSelId;
    if (raw && typeof raw === 'object' && raw.id) return raw;
    if (raw) {
      const found = st.clips.find(c => c.id === raw);
      if (found) return found;
    }
    if (Array.isArray(st.selectedIds) && st.selectedIds.length) {
      return st.clips.find(c => c.id === st.selectedIds[0]) || null;
    }
    return null;
  }
  window.__xmGetSelectedClip = getSelectedClip;

  // مزامنة أرقام _zOrder والمسارات لضمان تطابق العرض مع التايملاين
  function syncOrderMetadata(st) {
    let z = 0;
    for (let i = 0; i < st.clips.length; i++) {
      const c = st.clips[i];
      if (!c || c.type === 'audio') continue;
      c._zOrder = z++;
    }
  }

  function forceStageRepaint() {
    if (typeof renderTimeline === 'function') renderTimeline();
    if (typeof updateInspector === 'function') updateInspector();
    if (typeof drawFrame === 'function') {
      try { drawFrame(performance.now()); } catch (e) {}
      requestAnimationFrame(ts => { try { drawFrame(ts); } catch (e) {} });
    }
    if (window.XAutosave && typeof window.XAutosave.saveNow === 'function') {
      setTimeout(() => window.XAutosave.saveNow(false), 120);
    }
  }

  function moveSelectedLayer(dir) {
    const st = getS();
    const c = getSelectedClip();
    if (!st || !c || c.type === 'audio') {
      if (typeof toast === 'function') toast('حدّد طبقة مرئية أولاً');
      return;
    }
    const idx = st.clips.indexOf(c);
    if (idx === -1) return;

    if (typeof pushUndo === 'function') pushUndo();

    const vis = st.clips.filter(x => x && x.type !== 'audio');
    const maxTrack = vis.reduce((m, x) => Math.max(m, Number(x.track) || 0), 0);
    const minTrack = vis.reduce((m, x) => Math.min(m, Number(x.track) || 0), 0);

    if (dir === 'top') {
      st.clips.splice(idx, 1);
      st.clips.push(c);
      // وضع الطبقة في أعلى مسار مرئي (إن كانت تشارك مساراً أو كانت أسفل)
      c.track = maxTrack + 1;
      if (typeof toast === 'function') toast('تم رفع الطبقة فوق الكل');
    } else if (dir === 'bottom') {
      st.clips.splice(idx, 1);
      st.clips.unshift(c);
      // إزاحة باقي الطبقات المرئية خطوة ووضع هذه الطبقة في المسار 0
      vis.forEach(x => { if (x !== c) x.track = (Number(x.track) || 0) + 1; });
      c.track = Math.max(0, minTrack);
      if (typeof toast === 'function') toast('تم إنزال الطبقة تحت الكل');
    } else if (dir === 'up') {
      let target = -1;
      for (let i = idx + 1; i < st.clips.length; i++) {
        if (st.clips[i] && st.clips[i].type !== 'audio') { target = i; break; }
      }
      if (target !== -1) {
        const other = st.clips[target];
        st.clips.splice(idx, 1);
        st.clips.splice(target, 0, c);
        const tmpT = c.track;
        c.track = other.track;
        other.track = tmpT;
        if (typeof toast === 'function') toast('تم رفع الطبقة للأعلى');
      } else if (typeof toast === 'function') {
        toast('الطبقة بالفعل فوق الجميع');
      }
    } else if (dir === 'down') {
      let target = -1;
      for (let i = idx - 1; i >= 0; i--) {
        if (st.clips[i] && st.clips[i].type !== 'audio') { target = i; break; }
      }
      if (target !== -1) {
        const other = st.clips[target];
        st.clips.splice(idx, 1);
        st.clips.splice(target, 0, c);
        const tmpT = c.track;
        c.track = other.track;
        other.track = tmpT;
        if (typeof toast === 'function') toast('تم إنزال الطبقة للأسفل');
      } else if (typeof toast === 'function') {
        toast('الطبقة بالفعل تحت الجميع');
      }
    }

    // إعادة ضمان ظهور الطبقة إذا كانت مخفية بشفافية 0 عن طريق الخطأ
    if (c.opacity === 0) c.opacity = 1;

    syncOrderMetadata(st);
    forceStageRepaint();
  }

  function injectOrderBar() {
    const actionBtn = Array.from(document.querySelectorAll('button')).find(b => {
      if (b.offsetParent === null) return false;
      const txt = (b.textContent || '').trim();
      return txt === 'حذف' || txt === 'قص' || txt === 'نسخ';
    });

    const existing = document.getElementById('xm-layer-order-bar');
    const sel = getSelectedClip();

    if (!actionBtn || !actionBtn.parentElement || (sel && sel.type === 'audio')) {
      if (existing) existing.style.display = 'none';
      return;
    }

    const row = actionBtn.parentElement;
    const host = row.parentElement;
    if (!host) return;

    if (existing && existing.parentElement === host) {
      existing.style.display = 'grid';
      return;
    }
    if (existing) existing.remove();

    const bar = document.createElement('div');
    bar.id = 'xm-layer-order-bar';
    bar.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:6px 0;width:100%;';
    bar.innerHTML = `
      <button type="button" class="btn sec" id="lo-top" style="height:30px;padding:0 2px;font-size:10px;justify-content:center;gap:2px;">
        <span style="color:var(--accent-2);font-weight:900;">⤒</span><span>فوق الكل</span>
      </button>
      <button type="button" class="btn sec" id="lo-up" style="height:30px;padding:0 2px;font-size:10px;justify-content:center;gap:2px;">
        <span style="color:var(--accent-2);font-weight:900;">↑</span><span>فوق</span>
      </button>
      <button type="button" class="btn sec" id="lo-down" style="height:30px;padding:0 2px;font-size:10px;justify-content:center;gap:2px;">
        <span style="color:var(--gold);font-weight:900;">↓</span><span>تحت</span>
      </button>
      <button type="button" class="btn sec" id="lo-bot" style="height:30px;padding:0 2px;font-size:10px;justify-content:center;gap:2px;">
        <span style="color:var(--gold);font-weight:900;">⤓</span><span>تحت الكل</span>
      </button>
    `;

    host.insertBefore(bar, row.nextSibling);

    const bind = (id, dir) => {
      const el = bar.querySelector(id);
      if (!el) return;
      el.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        moveSelectedLayer(dir);
      };
    };
    bind('#lo-top',  'top');
    bind('#lo-up',   'up');
    bind('#lo-down', 'down');
    bind('#lo-bot',  'bottom');
  }

  let loTimer = 0;
  function scheduleOrderBar() {
    if (window.__xmEditingActive) return;
    clearTimeout(loTimer);
    loTimer = setTimeout(injectOrderBar, 70);
  }
  document.addEventListener("click", scheduleOrderBar, true);
  document.addEventListener("pointerup", scheduleOrderBar, { capture: true, passive: true });
  setTimeout(injectOrderBar, 400);
  window.XLayerOrder = { moveSelectedLayer };
})();
