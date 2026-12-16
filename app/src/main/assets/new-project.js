(function () {
  'use strict';

  const DB_NAME = 'x_motion_autosave_db';
  const STORE_NAME = 'projects';
  const KEY_LATEST = 'latest_project_v1';

  // 1) إضافة زر "مشروع جديد" في الشريط الأيسر فوق زر الحفظ
  function ensureNewProjButton() {
    let btn = document.getElementById('btn-new-proj');
    if (btn) return btn;
    const saveBtn = document.getElementById('btn-save-proj');
    const groups = document.querySelectorAll('.left-bar .lb-group');
    const parent = (saveBtn && saveBtn.parentNode) || groups[groups.length - 1] || groups[0];
    if (!parent) return null;

    btn = document.createElement('button');
    btn.className = 'ico-btn';
    btn.id = 'btn-new-proj';
    btn.title = 'مشروع جديد من الصفر';
    btn.style.color = '#38BDF8';
    btn.innerHTML = '<i data-lucide="file-plus-2"></i>';

    if (saveBtn && saveBtn.parentNode === parent) {
      parent.insertBefore(btn, saveBtn);
    } else {
      parent.appendChild(btn);
    }
    return btn;
  }

  // 2) نافذة تأكيد داخلية (تعمل بثبات داخل WebView)
  const oldM = document.getElementById('new-proj-modal');
  if (oldM) oldM.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="new-proj-modal">
    <div class="modal-box" style="max-width:360px;">
      <div class="modal-h">
        <strong style="color:#38BDF8;"><i data-lucide="file-plus-2" style="width:16px;height:16px"></i> مشروع جديد من الصفر</strong>
        <button class="ico-btn" id="np-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>
      <div class="modal-body" style="gap:8px;font-size:12px;color:var(--soft);line-height:1.6;">
        سيتم مسح جميع القطع الحالية وإعادة التايملاين إلى <strong style="color:var(--text);">00:00.00</strong>.<br>
        (ستبقى السكريبتات المحفوظة في زر المفتاح كما هي).
      </div>
      <div class="modal-f">
        <button type="button" class="btn sec" id="np-cancel">إلغاء</button>
        <button type="button" class="btn primary" id="np-confirm" style="background:#EF4444;color:#fff;">بدء من الصفر</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);

  const modal = document.getElementById('new-proj-modal');
  const closeModal = () => modal.classList.remove('open');

  function clearSavedDB() {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) return resolve();
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(KEY_LATEST);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        };
        req.onerror = () => resolve();
      } catch (e) {
        resolve();
      }
    });
  }

  async function startFreshProject() {
    // إيقاف التشغيل والوسائط
    S.playing = false;
    for (const c of S.clips) {
      if (c._el && typeof c._el.pause === 'function') { try { c._el.pause(); } catch (e) {} }
      if (c._chroma && c._chroma.video) { try { c._chroma.video.pause(); } catch (e) {} }
    }

    // تصفير الحالة والتايملاين
    S.clips = [];
    S.time = 0;
    if ('selectedId' in S) S.selectedId = null;
    if (Array.isArray(S.selectedIds)) S.selectedIds = [];
    if ('multiMode' in S) S.multiMode = false;

    // مسح المشروع المحفوظ تلقائياً من IndexedDB
    await clearSavedDB();

    // تحديث الواجهة
    if (typeof renderTimeline === 'function') renderTimeline();
    if (typeof syncScrollToTime === 'function') syncScrollToTime();
    if (typeof updateInspector === 'function') updateInspector();
    if (typeof toast === 'function') toast('تم إنشاء مشروع جديد من الصفر');
    closeModal();
  }

  const btn = ensureNewProjButton();
  if (btn) btn.onclick = () => modal.classList.add('open');

  document.getElementById('np-close').onclick = closeModal;
  document.getElementById('np-cancel').onclick = closeModal;
  document.getElementById('np-confirm').onclick = startFreshProject;

  if (window.lucide) lucide.createIcons();
})();
