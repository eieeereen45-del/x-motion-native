/* === x$ Clean New Project Reset (Resets Layer IDs #1, Autosave, and Media Caches) === */
(function () {
  'use strict';
  const getS = () => (typeof S !== 'undefined' ? S : window.S);

  // مراقبة أي طبقة تُضاف بعد تفريغ المشروع لضمان أن الترقيم يبدأ من #1 وليس #6
  function normalizeNewClipNumbers() {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    if (st.clips.length === 0) {
      if (typeof st.nextNum === 'number') st.nextNum = 1;
      if (typeof st.clipSeq === 'number') st.clipSeq = 0;
      window.__xmFreshProject = true;
      return;
    }
    if (window.__xmFreshProject) {
      // إعادة ترقيم نظيفة تبدأ من #1 بالترتيب عند أول إضافات في المشروع الجديد
      st.clips.forEach((c, i) => { c.num = i + 1; });
      if (st.clips.length > 0) window.__xmFreshProject = false;
      if (typeof renderTimeline === 'function') renderTimeline();
    } else {
      // منع أي قفزة غير منطقية في الترقيم عند إضافة طبقة واحدة جديدة
      const maxExisting = st.clips.slice(0, -1).reduce((m, c) => Math.max(m, Number(c.num) || 0), 0);
      const last = st.clips[st.clips.length - 1];
      if (last && (Number(last.num) || 0) > maxExisting + 1) {
        last.num = maxExisting + 1;
        if (typeof renderTimeline === 'function') renderTimeline();
      }
    }
  }

  // مسح الكاش والحفظ التلقائي عند الضغط على زر مشروع جديد
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('#btn-new-proj, #np-confirm, [data-new-proj]') : null;
    if (!btn) return;
    setTimeout(() => {
      const st = getS();
      if (st && Array.isArray(st.clips) && st.clips.length === 0) {
        window.__xmFreshProject = true;
        window.__xmSavedLogoCanvas = null;
        window.__xmSavedLogoEl = null;
        window.__xmDomSplashVid = null;
        window.__xmDomSplashSrc = '';
        if (window.XAutosave && window.XAutosave.clearSaved) window.XAutosave.clearSaved();
      }
    }, 150);
  }, true);

  setInterval(() => { if (!window.__xmEditingActive && !(window.S && window.S.playing)) normalizeNewClipNumbers(); }, 1800);
})();
