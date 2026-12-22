(function () {
  'use strict';

  // تثبيت تنسيق شبكة الخزنة لمنع انضغاط البطاقات الـ 50 في الشاشات الأفقية
  const css = document.createElement('style');
  css.textContent = `
    .xm-vault-grid-fixed {
      display: grid !important;
      grid-auto-rows: max-content !important;
      align-content: start !important;
      align-items: start !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      flex: 1 1 0% !important;
      min-height: 0 !important;
      gap: 10px !important;
      padding: 8px 4px 16px !important;
      -webkit-overflow-scrolling: touch !important;
    }
    .xm-vault-grid-fixed > * {
      min-height: 148px !important;
      height: auto !important;
      flex-shrink: 0 !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
    }
    .xm-vault-grid-fixed canvas {
      min-height: 86px !important;
    }
  `;
  document.head.appendChild(css);

  function repairVaultGrids() {
    const modals = document.querySelectorAll('.modal, .modal-ov, [id*="vault"], [id*="vs-"]');
    modals.forEach(m => {
      const grids = m.querySelectorAll('div');
      for (let i = 0; i < grids.length; i++) {
        const el = grids[i];
        if (el.children.length < 4) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'grid' && cs.gridTemplateColumns && cs.gridTemplateColumns.split(' ').length >= 2) {
          el.classList.add('xm-vault-grid-fixed');
          if (el.parentElement) {
            el.parentElement.style.minHeight = '0';
            if (getComputedStyle(el.parentElement).display === 'flex') {
              el.parentElement.style.overflow = 'hidden';
            }
          }
        }
      }
    });
  }

  document.addEventListener('click', () => {
    setTimeout(repairVaultGrids, 60);
    setTimeout(repairVaultGrids, 250);
  }, true);

  // تم إيقاف المؤقت المتكرر والاكتفاء بمستمع النقر لتحسين استجابة اللمس
  setTimeout(repairVaultGrids, 300);
})();
