(function() {
  'use strict';
  let seeThroughOn = false;

  // زر في الشريط الأيسر
  const lbGroups = document.querySelectorAll('.left-bar .lb-group');
  const lb = lbGroups[1] || lbGroups[0];
  if (lb && !document.getElementById('btn-see-all')) {
    let btn = document.getElementById('btn-see-all');
  if (!btn) { btn = document.createElement('button'); btn.className = 'ico-btn'; btn.id = 'btn-see-all'; btn.innerHTML = '<i data-lucide="eye"></i>'; lb.prepend(btn); }
    if (window.lucide) lucide.createIcons();
    btn.onclick = () => {
      seeThroughOn = !seeThroughOn;
      window._seeThrough = seeThroughOn;
      btn.classList.toggle('active', seeThroughOn);
      toast(seeThroughOn ? '👁️ وضع الرؤية الكاملة: مفعّل' : 'وضع الرؤية الكاملة: معطّل');
    };
  }

  // حساب التراكب كل إطار (في الخلفية)
  function updateOverlap() {
    if (window._seeThrough) {
      for (const c of S.clips) {
        if (c.type === 'audio' || S.time < c.start || S.time > c.start + c.dur) {
          c._overlapped = false; continue;
        }
        let ov = false;
        const bc = getClipHalfBox(c);
        for (const o of S.clips) {
          if (o.id === c.id || o.type === 'audio' || o.track <= c.track) continue;
          if (S.time < o.start || S.time > o.start + o.dur) continue;
          const bo = getClipHalfBox(o);
          if (Math.abs(c.x - o.x) < (bc.hw + bo.hw) * 0.8 &&
              Math.abs(c.y - o.y) < (bc.hh + bo.hh) * 0.8) { ov = true; break; }
        }
        c._overlapped = ov;
      }
    } else if (window._seeThrough !== false) {
      for (const c of S.clips) c._overlapped = false;
    }
    /* disabled by XCoreEngine */
  }
  /* disabled by XCoreEngine */

  // أزرار ترتيب الطبقات في لوحة الخصائص
  setTimeout(() => {
    const grid = document.querySelector('.insp-grid');
    if (!grid || document.getElementById('act-zfwd')) return;
    grid.insertAdjacentHTML('beforeend',
      '<button class="insp-act" id="act-zfwd"><i data-lucide="arrow-up"></i><span>تقديم</span></button>' +
      '<button class="insp-act" id="act-zbwd"><i data-lucide="arrow-down"></i><span>تأخير</span></button>'
    );
    document.getElementById('act-zfwd').onclick = () => {
      const c = getSelected(); if (!c) return;
      pushUndo(); c.track++; renderTimeline();
    };
    document.getElementById('act-zbwd').onclick = () => {
      const c = getSelected(); if (!c) return;
      pushUndo(); c.track = Math.max(0, c.track - 1); renderTimeline();
    };
    if (window.lucide) lucide.createIcons();
  }, 200);
})();
