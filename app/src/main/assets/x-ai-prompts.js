/* === x$ AI Prompt Copier — زر نسخ تعليمات الذكاء الاصطناعي في كل واجهات السكريبت === */
(function () {
  'use strict';

  function copyTxt(text, label) {
    const done = () => {
      if (typeof window.toast === 'function') window.toast('تم نسخ تعليمات AI لـ: ' + label);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
    if (cb) cb();
  }

  // استخراج خريطة سريعة للطبقات الحالية لإرفاقها مع تعليمات المفتاح الذهبي
  function buildLiveMap() {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    const cv = document.getElementById('stage-canvas');
    const W = cv ? cv.width : 960, H = cv ? cv.height : 540;
    if (!st || !Array.isArray(st.clips) || !st.clips.length) {
      return `Canvas: ${W}x${H} | لا توجد طبقات مضافة حالياً.`;
    }
    const lines = [`Canvas: ${W}x${H} | Duration: ${(st.duration || 6.5).toFixed(1)}s | Clips: ${st.clips.length}`];
    st.clips.forEach(c => {
      lines.push(`  #${c.num || '?'} | ${c.name || c.type} | type=${c.type} | pos=(${Math.round(c.x || 0)},${Math.round(c.y || 0)}) | scale=${Number(c.scale || 1).toFixed(2)} | rot=${Math.round(c.rot || 0)} | t=${Number(c.start || 0).toFixed(2)}s..${(Number(c.start || 0) + Number(c.dur || 0)).toFixed(2)}s`);
    });
    return lines.join('\n');
  }

  // قوالب التعليمات المتوافقة 100% مع كل محرر داخل x$
  const PROMPTS = {
    keyScript: () => `أنت مبرمج موشن غرافيك محترف لتطبيق x$ (محرر المفتاح الذهبي — Key Scripts).
اكتب لي كود JavaScript نقي ومباشر بدون تغليفه بـ function (يُنفّذ كل إطار 60fps داخل new Function).

المتغيرات والدوال المتاحة مباشرة:
- t : الزمن الحالي بالثواني
- W, H, ctx : أبعاد المسرح وسياق Canvas2D
- layer('#1') أو clip(1) : جلب طبقة برقمها (خصائصها: x, y, scale, rot, opacity, color, text, start, dur)
- all() : مصفوفة كل الطبقات المرئية
- show('#1', start, end, { fadeIn: 0.3, fadeOut: 0.3 }) : إظهار طبقة خلال فترة محددة
- at(start, end, (lt, p, dur) => { ... }) : تنفيذ حركة بين زمنين (p من 0 إلى 1)
- fade(start, end, inSec, outSec) / between(start, end) / phase(start, len)
- draw((ctx, W, H, t) => { ... }) : رسم عناصر متجهة إضافية فوق الطبقات
- M : محرك الموشن (M.spring, M.ease, M.clamp, M.kf, M.matte, M.trimPath, M.groupBounds)
- SFX : مؤثرات صوتية (SFX.impact, SFX.whoosh, SFX.pop, SFX.click, SFX.chime, SFX.chord)
- TL : التحكم بالتايملاين (TL.add, TL.cut, TL.split, TL.move, TL.order)

قواعد إلزامية:
1) لا تستخدم import/export أو async أو DOM أو alert.
2) تحقّق دائماً أن الطبقة موجودة (!c._missing) قبل تعديلها.
3) اجعل الحركات ناعمة بـ easing أو M.spring واحفظ التنسيق النسبي للطبقات.
4) أخرج الكود جاهزاً للنسخ واللصق فقط بدون مقدمات طويلة.

خريطة المشروع الحالية:
${buildLiveMap()}

طلبي هو: [اكتب فكرة الحركة هنا]`,

    vault: () => `أنت مبرمج موشن غرافيك محترف لتطبيق x$ (محرر قطع الخزنة المرئية — Visual Vault).
اكتب لي كود JavaScript نقي ومباشر بدون تغليفه بـ function (يُنفّذ داخل new Function كل إطار 60fps).

المعاملات المتاحة مباشرة:
- ctx : سياق Canvas2D للرسم
- w, h : أبعاد لوحة القطعة (استخدم نسباً من w و h ليعمل على كل المقاسات)
- lt : الزمن المحلي للقطعة بالثواني (يبدأ من 0)
- p : نسبة التقدم من 0 إلى 1
- dur : المدة الكلية للقطعة بالثواني (يمكنك كتابة تعليق // dur: 5 في أول سطر لضبط المدة التلقائية)
- props : كائن الخصائص القابلة للتعديل من المستخدم (ضع قيماً افتراضية مثل: const P = props || {}; const text = P.text || 'نص تجريبي';)
- M : محرك الموشن المساعد

قواعد إلزامية:
1) لا تستخدم DOM أو window.requestAnimationFrame أو import/export.
2) ارسم داخل (0, 0, w, h) فقط واستخدم خطوطاً عربية نظيفة مثل "'Tajawal', 'Plus Jakarta Sans', sans-serif".
3) استخدم ctx.save() و ctx.restore() ولا تترك أخطاء وقت التشغيل عند p=0 أو p=1.
4) أخرج كود القطعة جاهزاً للصق مباشرة.

طلبي هو: [اكتب وصف القطعة أو الحركة المطلوبة هنا]`,

    fx: () => `أنت مبرمج موشن غرافيك محترف لتطبيق x$ (محرر كود التأثير الخاص للطبقة — Clip FX).
اكتب لي كود JavaScript نقي ومباشر يُنفّذ كل إطار 60fps على الطبقة المحددة فقط.

المتغيرات المتاحة مباشرة في محرر FX:
- t : الزمن المحلي للطبقة بالثواني (0 .. dur)
- dur : مدة الطبقة بالثواني
- p : نسبة التقدم (t / dur من 0 إلى 1)
- s : خصائص الطبقة الحالية (s.x, s.y, s.scale, s.rot, s.opacity, s.color, s.text)
- ctx, W, H : سياق الرسم وأبعاد المسرح
- M : محرك الموشن المساعد

قواعد إلزامية:
1) عدّل خصائص الكائن s مباشرة (مثل s.x += ... أو s.scale *= ... أو s.rot += ... أو s.opacity *= ...).
2) لا تستخدم import/export أو دوال غير متزامنة أو DOM.
3) اجعل الحركة ناعمة ومتوازنة وتعمل بسلاسة عند السحب اليدوي على التايملاين.
4) أخرج الكود جاهزاً للصق فقط.

طلبي هو: [اكتب التأثير المطلوب على هذه الطبقة هنا]`,

    reel: () => `أنت مبرمج موشن غرافيك محترف لتطبيق x$ (محرر استوديو الوكلاء 9:16 — Reel Showcase).
اكتب لي كود JavaScript نقي ومباشر يُنفّذ كل إطار داخل new Function('ctx', 'env', code).

المعاملات المتاحة:
- ctx : سياق Canvas2D للعرض العمودي 9:16
- env : كائن البيئة ويحتوي على:
  * env.W, env.H : أبعاد كانفاس الريل (عادة 720x1280)
  * env.totalT : الزمن الكلي بالثواني
  * env.introDur : مدة مرحلة البناء التمهيدية
  * env.phase : المرحلة الحالية ('build' أو 'play')
  * env.t : زمن تشغيل المسرح الفعلي
  * env.dur : مدة المشروع
  * env.playing : حالة التشغيل (true/false)
  * env.stage : كانفاس المسرح الحقيقي (يمكن رسمه بـ ctx.drawImage(env.stage, ...))
  * env.clips : مصفوفة طبقات المشروع

قواعد إلزامية:
1) لا تستخدم DOM أو requestAnimationFrame أو import/export.
2) اجعل التصميم متناسقاً مع مقاس 9:16 وبهوية داكنة احترافية.
3) أخرج الكود جاهزاً للصق مباشرة داخل تبويب الكود.

طلبي هو: [اكتب فكرة عرض الريل 9:16 هنا]`
  };

  function makeAiBtn(id, title, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'btn sec xm-ai-prompt-btn';
    b.title = title;
    b.style.cssText = 'height:28px;padding:0 10px;font-size:10.5px;gap:5px;color:#5EEAD4;border-color:rgba(45,212,191,0.42);background:rgba(45,212,191,0.10);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;';
    b.innerHTML = '<i data-lucide="sparkles" style="width:13px;height:13px;"></i><span>نسخ تعليمات AI</span>';
    b.onclick = (e) => { e.stopPropagation(); onClick(); };
    return b;
  }

  function injectButtons() {
    let added = false;

    // 1) مفتاح السكريبتات (#ks-edit-view)
    const ksCode = document.getElementById('ks-code');
    if (ksCode && !document.getElementById('xm-ai-btn-ks')) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;';
      bar.innerHTML = '<span style="font-size:10px;color:#94A3B8;">مساعد الذكاء الاصطناعي (مرفق بخريطة الطبقات):</span>';
      bar.appendChild(makeAiBtn('xm-ai-btn-ks', 'نسخ تعليمات AI لمفتاح السكريبتات', () => copyTxt(PROMPTS.keyScript(), 'مفتاح السكريبتات')));
      ksCode.parentNode.insertBefore(bar, ksCode);
      added = true;
    }

    // 2) محرر إضافة/تعديل قطعة في الخزنة (#vs-edit-view)
    const vsCode = document.getElementById('vs-code');
    if (vsCode && !document.getElementById('xm-ai-btn-vs')) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;';
      bar.innerHTML = '<span style="font-size:10px;color:#94A3B8;">برمجة قطعة خزنة متوافقة عبر AI:</span>';
      bar.appendChild(makeAiBtn('xm-ai-btn-vs', 'نسخ تعليمات AI لقطع الخزنة', () => copyTxt(PROMPTS.vault(), 'قطع الخزنة')));
      vsCode.parentNode.insertBefore(bar, vsCode);
      added = true;
    }

    // 3) محرر كود القطعة على التايملاين (#vault-piece-modal)
    const vpCode = document.getElementById('vp-code');
    if (vpCode && !document.getElementById('xm-ai-btn-vp')) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px;';
      bar.innerHTML = '<span style="font-size:10px;color:#94A3B8;">تعديل كود القطعة عبر AI:</span>';
      bar.appendChild(makeAiBtn('xm-ai-btn-vp', 'نسخ تعليمات AI لكود القطعة', () => copyTxt(PROMPTS.vault(), 'كود القطعة')));
      vpCode.parentNode.insertBefore(bar, vpCode);
      added = true;
    }

    // 4) استوديو الوكلاء 9:16 (#rs-code-area)
    const rsCode = document.getElementById('rs-code-area');
    if (rsCode && !document.getElementById('xm-ai-btn-rs')) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;';
      bar.innerHTML = '<span style="font-size:10px;color:#94A3B8;">إنشاء كود عرض 9:16 متوافق عبر AI:</span>';
      bar.appendChild(makeAiBtn('xm-ai-btn-rs', 'نسخ تعليمات AI لاستوديو 9:16', () => copyTxt(PROMPTS.reel(), 'استوديو 9:16')));
      rsCode.parentNode.insertBefore(bar, rsCode);
      added = true;
    }

    // 5) أي محرر سكريبت FX آخر داخل index.html (مثل محرر FX الخاص بالطبقة)
    const allAreas = document.querySelectorAll('textarea.code-area');
    allAreas.forEach((ta, i) => {
      if (['ks-code', 'vs-code', 'vp-code', 'rs-code-area', 'vs-imp-json'].includes(ta.id)) return;
      if (ta.dataset.xmAiHooked) return;
      ta.dataset.xmAiHooked = '1';
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;';
      bar.innerHTML = '<span style="font-size:10px;color:#94A3B8;">إنشاء تأثير FX متوافق عبر AI:</span>';
      bar.appendChild(makeAiBtn('xm-ai-btn-fx-' + i, 'نسخ تعليمات AI لتأثير الطبقة FX', () => copyTxt(PROMPTS.fx(), 'تأثير الطبقة (FX)')));
      ta.parentNode.insertBefore(bar, ta);
      added = true;
    });

    if (added && window.lucide) lucide.createIcons();
  }

  let aiBtnTimer = 0;
  document.addEventListener("click", () => {
    clearTimeout(aiBtnTimer);
    aiBtnTimer = setTimeout(injectButtons, 110);
  }, true);
  setTimeout(injectButtons, 350);
})();
