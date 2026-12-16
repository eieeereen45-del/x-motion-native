(function () {
  'use strict';

  // ترتيب الشرح: يبدأ بالأدوات الأهم ثم يشرح كل زر وأداة في الواجهة واحداً واحداً
  const BASE_STEPS = [
    // --- أولاً: الأدوات الأهم ---
    { sel: '#btn-vault-studio',  title: 'خزنة القطع والإضافات (PRO)', desc: 'مكتبة حركات ومؤثرات مدمجة جاهزة بمعاينة حية تُضاف مباشرة إلى التايملاين.' },
    { sel: '#btn-key-scripts',   title: 'المفتاح الذهبي للسكربتات',   desc: 'محرك تحريك جماعي للطبقات بالوقت عبر فيزياء النابض Spring والأقنعة Track Matte.' },
    { sel: '#btn-reel-showcase', title: 'استوديو الوكلاء 9:16 (PRO)', desc: 'عرض وتصدير احترافي 9:16 ببناء آلي للواجهة عبر 7 وكلاء ذكاء اصطناعي.' },
    { sel: '#btn-import-plp',    title: 'استيراد PixelLab (PRO)',    desc: 'استيراد مشاريع .plp كطبقات منفصلة مع الحفاظ على النصوص والخطوط والتنسيقات.' },
    { sel: '#btn-svg-vector',    title: 'محرك SVG المتجه',           desc: 'تحويل الصور والشعارات إلى طبقات SVG متجهة منفصلة بأبعاد ثابتة بلا فقدان جودة.' },
    { sel: '#btn-logo-split',    title: 'عزل الشعار وإزالة الخلفية',  desc: 'فصل ألوان الشعارات إلى طبقات مستقلة أو إزالة خلفية الصور والفيديو.' },
    { sel: '#btn-export',        title: 'التصدير السريع 60fps',       desc: 'تصدير الفيديو عتادياً عبر WebCodecs بجودة عالية ومزامنة صوتية كاملة.' },

    // --- ثانياً: المسرح والتايملاين ---
    { sel: '#stage-canvas',      title: 'مسرح العرض المباشر',        desc: 'منطقة المعاينة الحية 60fps. اسحب الطبقات باللمس أو استخدم المقبض للتكبير والتدوير.' },
    { sel: '.timeline-wrap',     title: 'التايملاين متعدد الطبقات',    desc: 'ترتيب القطع ومنع التداخل والقص الدقيق. لمس أي طبقة يوقف التشغيل تلقائياً.' },

    // --- ثالثاً: عجلة الأدوات واللوحة اليمنى زرّاً بزر ---
    { sel: '#w-media',           title: 'إضافة وسائط (صور وفيديو)',   desc: 'إدراج الصور ومقاطع الفيديو من جهازك مباشرة إلى المسرح والتايملاين.' },
    { sel: '#w-audio',           title: 'إضافة صوت وموسيقى',          desc: 'إدراج ملفات الصوت والمؤثرات الصوتية مع دعم التحكم بالسرعة ومستوى الصوت.' },
    { sel: '#w-shape',           title: 'إضافة طبقة جديدة',           desc: 'إضافة طبقة صورة أو فيديو فوق الطبقات الحالية للدمج والتحريك.' },
    { sel: '#w-text',            title: 'إضافة نص',                   desc: 'كتابة النصوص العربية والإنجليزية مع التحكم بالخط واللون والحجم.' },
    { sel: '#w-quick-fx',        title: 'مكتبة الأكواد السريعة (FX)', desc: 'فتح محرر الأكواد للقطعة المحددة لتطبيق حركات برمجية مخصصة.' },
    { sel: '#btn-play-main',     title: 'التشغيل والإيقاف المؤقت',    desc: 'تشغيل المعاينة الحية للمشروع بالصوت والحركة أو إيقافها في أي لحظة.' },
    { sel: '#btn-zin',           title: 'تكبير التايملاين',           desc: 'تقريب مقياس الزمن في التايملاين للتحكم الدقيق في أجزاء الثانية.' },
    { sel: '#btn-zout',          title: 'تصغير التايملاين',           desc: 'تبعيد مقياس الزمن لرؤية المشروع كاملاً بلمحة واحدة.' },

    // --- رابعاً: باقي أزرار الشريط الأيسر واحداً واحداً ---
    { sel: '#btn-undo',          title: 'تراجع (Undo)',               desc: 'التراجع عن آخر خطوة أو تعديل قمت به في المشروع.' },
    { sel: '#btn-redo',          title: 'إعادة (Redo)',               desc: 'إعادة الخطوة التي تراجعت عنها.' },
    { sel: '#btn-ratio',         title: 'أبعاد العرض (Ratio)',        desc: 'التبديل بين مقاس الفيديو الأفقي 16:9 والعمودي 9:16 والمربع 1:1.' },
    { sel: '#btn-multi',         title: 'التحديد المتعدد',            desc: 'تحديد أكثر من طبقة معاً لتحريكها أو تعديلها ككتلة واحدة.' },
    { sel: '#btn-project-map',   title: 'خريطة المشروع للـ AI',       desc: 'نسخ إحداثيات وأرقام جميع الطبقات لتوليد سكريبتات متطابقة عبر الذكاء الاصطناعي.' },
    { sel: '#btn-snapshot',      title: 'التقاط صورة من المسرح',      desc: 'حفظ الإطار الحالي الظاهر على المسرح كصورة عالية الدقة.' },
    { sel: '#btn-new-proj',      title: 'مشروع جديد',                 desc: 'تنظيف مساحة العمل والبدء في مشروع جديد بالكامل.' },
    { sel: '#btn-exp-xdollar',   title: 'تصدير المشروع بصيغة .x$',    desc: 'حفظ المشروع بالكامل بطبقاته ووسائطه في ملف واحد .x$ للمشاركة.' },
    { sel: '#btn-imp-xdollar',   title: 'فتح مشروع .x$',              desc: 'استيراد ملف مشروع .x$ وإعادة بناء جميع طبقاته ووسائطه فوراً.' },
    { sel: '#btn-save-proj',     title: 'حفظ المشروع',                desc: 'حفظ نسخة من مشروعك الحالي للرجوع إليها وتعديلها لاحقاً.' },
    { sel: '#btn-expand-tl',     title: 'توسيع / تقليص التايملاين',   desc: 'تكبير مساحة التايملاين عند العمل على عدد كبير من الطبقات.' }
  ];

  const css = document.createElement('style');
  css.textContent = `
    #xm-g-ov { position:fixed; inset:0; z-index:99990; display:none; touch-action:none; overflow:hidden; direction:ltr; }
    #xm-g-spot {
      position:fixed; border-radius:12px; border:2.5px solid #2DD4BF; pointer-events:none;
      box-shadow:0 0 0 9999px rgba(4,7,9,0.74), 0 0 26px rgba(45,212,191,0.95), inset 0 0 12px rgba(45,212,191,0.28);
      transition:left .45s cubic-bezier(.22,1,.36,1), top .45s cubic-bezier(.22,1,.36,1), width .45s cubic-bezier(.22,1,.36,1), height .45s cubic-bezier(.22,1,.36,1);
    }
    #xm-g-spot::after {
      content:''; position:absolute; inset:-6px; border-radius:16px; border:1.5px solid rgba(45,212,191,0.55);
      animation:xmPulseRing 1.4s ease-out infinite;
    }
    @keyframes xmPulseRing {
      0% { transform:scale(0.96); opacity:0.9; }
      100% { transform:scale(1.18); opacity:0; }
    }
    #xm-g-cur {
      position:fixed; width:28px; height:28px; pointer-events:none; z-index:99994;
      transform:translate(-4px,-4px); filter:drop-shadow(0 5px 12px rgba(45,212,191,0.9));
      transition:left .48s cubic-bezier(.22,1,.36,1), top .48s cubic-bezier(.22,1,.36,1);
    }
    #xm-g-cur.pop svg { transform:scale(0.78); }
    #xm-g-cur svg { width:100%; height:100%; transition:transform .14s cubic-bezier(.34,1.56,.64,1); }
    .xm-g-rip {
      position:fixed; width:14px; height:14px; border-radius:50%; border:2.5px solid #5EEAD4;
      transform:translate(-50%,-50%) scale(0.4); pointer-events:none; z-index:99993;
      animation:xmGRip .55s cubic-bezier(.16,1,.3,1) forwards;
    }
    @keyframes xmGRip { to { transform:translate(-50%,-50%) scale(3.2); opacity:0; } }
    #xm-g-card {
      position:fixed; left:50%; transform:translateX(-50%) translateY(16px) scale(0.95); opacity:0;
      width:min(74vw, 395px);
      background:linear-gradient(145deg,rgba(14,22,24,0.96),rgba(8,12,14,0.96));
      border:1px solid rgba(45,212,191,0.5); border-radius:16px; padding:12px 15px;
      direction:rtl; pointer-events:none; backdrop-filter:blur(10px);
      box-shadow:0 18px 44px rgba(0,0,0,0.8);
      transition:transform .38s cubic-bezier(.22,1,.36,1), opacity .26s ease, top .32s, bottom .32s;
    }
    #xm-g-card.in { opacity:1; transform:translateX(-50%) translateY(0) scale(1); }
    #xm-g-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:5px; }
    #xm-g-step { font-size:10px; font-weight:800; color:#0B0E0E; background:linear-gradient(90deg,#34D399,#2DD4BF); padding:2px 9px; border-radius:99px; }
    #xm-g-hold { font-size:10px; font-weight:700; color:#FACC15; opacity:0; transition:opacity .15s; }
    #xm-g-title { font-size:14px; font-weight:800; color:#fff; margin-bottom:3px; }
    #xm-g-desc { font-size:11.5px; font-weight:500; color:#CBD5E1; line-height:1.55; }
    #xm-g-bar-wrap { margin-top:9px; height:3.5px; background:rgba(255,255,255,0.1); border-radius:99px; overflow:hidden; }
    #xm-g-bar { height:100%; width:0%; background:linear-gradient(90deg,#34D399,#2DD4BF,#60A5FA); }
    #xm-g-skip {
      position:fixed; top:12px; right:14px; z-index:99996; height:32px; padding:0 14px;
      border-radius:99px; border:1px solid rgba(248,113,113,0.45); background:rgba(15,20,22,0.92);
      color:#F87171; font-size:11px; font-weight:800; cursor:pointer;
    }
  `;
  document.head.appendChild(css);

  const ov = document.createElement('div');
  ov.id = 'xm-g-ov';
  ov.innerHTML = `
    <div id="xm-g-spot"></div>
    <div id="xm-g-cur"><svg viewBox="0 0 32 32" fill="none"><path d="M5 3L12.5 28L16.8 19.2L26 16.2L5 3Z" fill="#0B0E0E" stroke="#2DD4BF" stroke-width="2.4" stroke-linejoin="round"/></svg></div>
    <button type="button" id="xm-g-skip">تخطي ✕</button>
    <div id="xm-g-card">
      <div id="xm-g-head">
        <span id="xm-g-step">1 / 1</span>
        <span id="xm-g-hold">⏸ متوقف — ارفع إصبعك للمتابعة</span>
      </div>
      <div id="xm-g-title"></div>
      <div id="xm-g-desc"></div>
      <div id="xm-g-bar-wrap"><div id="xm-g-bar"></div></div>
    </div>
  `;
  document.body.appendChild(ov);

  const spotEl  = document.getElementById('xm-g-spot');
  const curEl   = document.getElementById('xm-g-cur');
  const cardEl  = document.getElementById('xm-g-card');
  const stepEl  = document.getElementById('xm-g-step');
  const holdEl  = document.getElementById('xm-g-hold');
  const titleEl = document.getElementById('xm-g-title');
  const descEl  = document.getElementById('xm-g-desc');
  const barEl   = document.getElementById('xm-g-bar');
  const skipBtn = document.getElementById('xm-g-skip');

  let active = false, paused = false, idx = 0, elapsed = 0, lastTs = 0, raf = 0, validSteps = [];
  const STEP_MS = 3600;

  function buildAllSteps() {
    const seen = new Set();
    const list = [];

    // 1) إضافة كل الخطوات المرتبة (تبدأ بالأهم)
    BASE_STEPS.forEach(s => {
      const el = document.querySelector(s.sel);
      if (el && el.offsetParent !== null && !seen.has(el)) {
        seen.add(el);
        list.push({ el, sel: s.sel, title: s.title, desc: s.desc });
      }
    });

    // 2) اكتشاف تلقائي لأي زر إضافي في الشريط الأيسر لم يُذكر أعلاه حتى لا يُترك أي زر
    document.querySelectorAll('.left-bar button.ico-btn').forEach(btn => {
      if (btn.id === 'btn-ui-tour' || btn.offsetParent === null || seen.has(btn)) return;
      seen.add(btn);
      const t = (btn.title || btn.getAttribute('aria-label') || btn.textContent || 'أداة مساعدة').trim();
      list.push({ el: btn, sel: btn.id ? ('#' + btn.id) : '', title: t, desc: 'أداة سريعة من شريط الأدوات الجانبي: ' + t + '.' });
    });

    return list;
  }

  function spawnRipple(x, y) {
    const r = document.createElement('div');
    r.className = 'xm-g-rip';
    r.style.left = x + 'px'; r.style.top = y + 'px';
    ov.appendChild(r);
    setTimeout(() => r.remove(), 580);
  }

  function focusStep(item) {
    const el = item.el;
    if (!el) return;

    const leftBar = el.closest('.left-bar');
    if (leftBar) {
      const targetScroll = el.offsetTop - (leftBar.clientHeight / 2) + (el.offsetHeight / 2);
      leftBar.scrollTop = Math.max(0, targetScroll);
    }

    requestAnimationFrame(() => {
      if (!active) return;
      const r = el.getBoundingClientRect();
      const isBig = (item.sel === '#stage-canvas' || item.sel === '.timeline-wrap');
      const pad = isBig ? 2 : 5;

      spotEl.style.left   = Math.max(2, r.left - pad) + 'px';
      spotEl.style.top    = Math.max(2, r.top - pad) + 'px';
      spotEl.style.width  = Math.max(24, r.width + pad * 2) + 'px';
      spotEl.style.height = Math.max(24, r.height + pad * 2) + 'px';

      const curX = r.left + r.width * 0.6;
      const curY = r.top + r.height * 0.6;
      curEl.style.left = curX + 'px';
      curEl.style.top  = curY + 'px';

      setTimeout(() => {
        if (!active) return;
        curEl.classList.add('pop');
        spawnRipple(curX, curY);
        setTimeout(() => curEl.classList.remove('pop'), 150);
      }, 420);

      cardEl.classList.remove('in');
      const isBottom = (r.top + r.height / 2) > window.innerHeight * 0.52;
      cardEl.style.top    = isBottom ? '16px' : 'auto';
      cardEl.style.bottom = isBottom ? 'auto' : '16px';
      stepEl.textContent  = (idx + 1) + ' / ' + validSteps.length;
      titleEl.textContent = item.title;
      descEl.textContent  = item.desc;
      requestAnimationFrame(() => cardEl.classList.add('in'));
    });
  }

  function tick(ts) {
    if (!active) return;
    const dt = lastTs ? Math.min(80, ts - lastTs) : 0;
    lastTs = ts;
    if (!paused) {
      elapsed += dt;
      barEl.style.width = Math.min(100, (elapsed / STEP_MS) * 100) + '%';
      if (elapsed >= STEP_MS) {
        idx++;
        if (idx >= validSteps.length) { stopTour(); return; }
        elapsed = 0;
        focusStep(validSteps[idx]);
      }
    }
    raf = requestAnimationFrame(tick);
  }

  function startTour() {
    validSteps = buildAllSteps();
    if (!validSteps.length) return;
    active = true; paused = false; idx = 0; elapsed = 0; lastTs = 0;
    holdEl.style.opacity = '0';
    ov.style.display = 'block';
    focusStep(validSteps[0]);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function stopTour() {
    active = false; paused = false;
    cancelAnimationFrame(raf);
    cardEl.classList.remove('in');
    ov.style.display = 'none';
  }

  const onHold = (e) => {
    if (e.target && e.target.id === 'xm-g-skip') return;
    paused = true; holdEl.style.opacity = '1';
  };
  const onRelease = () => { paused = false; holdEl.style.opacity = '0'; };
  ov.addEventListener('pointerdown', onHold);
  ov.addEventListener('touchstart', onHold, { passive: true });
  window.addEventListener('pointerup', onRelease);
  window.addEventListener('pointercancel', onRelease);
  window.addEventListener('touchend', onRelease);
  skipBtn.onclick = (e) => { e.stopPropagation(); stopTour(); };

  function mountTourBtn() {
    const old = document.getElementById('btn-ui-tour');
    if (old) old.remove();
    const expBtn = document.getElementById('btn-export');
    const parent = expBtn && expBtn.parentNode;
    if (!parent) return;
    const b = document.createElement('button');
    b.id = 'btn-ui-tour'; b.className = 'ico-btn'; b.title = 'شرح كل أدوات التطبيق';
    b.style.cssText = 'width:28px;height:28px;color:#2DD4BF;background:rgba(45,212,191,0.12);border:1px solid rgba(45,212,191,0.35);border-radius:8px;';
    b.innerHTML = '<i data-lucide="help-circle" style="width:15px;height:15px;"></i>';
    b.onclick = startTour;
    parent.insertBefore(b, expBtn);
    if (window.lucide) lucide.createIcons();
  }
  setTimeout(mountTourBtn, 260);
  window.XGuideTour = { start: startTour, stop: stopTour };
})();
