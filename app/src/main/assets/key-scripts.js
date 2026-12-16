(function () {
  'use strict';

  const STORAGE_KEY = 'x_key_scripts_v1';

  const KEY_PRESETS = [
    {
      name: 'ظهور واختفاء تدريجي (2s-3s)',
      code:
`// إظهار الطبقة #1 من الثانية 2 إلى 3 مع شفافية تدريجية دخولاً وخروجاً
show('#1', 2, 3, { fadeIn: 0.35, fadeOut: 0.35 });`
    },
    {
      name: 'دخول نابض بفترة محددة',
      code:
`// تنفيذ حركة نابض على كل الطبقات بين الثانية 0.5 و 2.5
at(0.5, 2.5, (lt, p) => {
  all().forEach((c, i) => {
    const sp = M.spring(lt - i * 0.08, { stiffness: 240, damping: 16 });
    c.y += (1 - sp) * 110;
    c.scale *= Math.max(0.01, sp);
    c.opacity *= M.clamp((lt - i * 0.08) * 6);
  });
});`
    },
    {
      name: 'اهتزاز كاميرا (1s-2s)',
      code:
`// اهتزاز سينمائي يتلاشى تلقائياً بين الثانية 1 و 2
at(1, 2, (lt, p) => {
  const amp = (1 - p) * 16;
  const dx = Math.sin(lt * 58) * amp;
  const dy = Math.cos(lt * 49) * amp;
  all().forEach(c => { c.x += dx; c.y += dy; });
});`
    },
    {
      name: 'قناع كشف (Track Matte)',
      code:
`// كشف الشعار بقناع دائري ناعم
const list = all();
const b = M.groupBounds(list, W, H);
list.forEach(c => c.opacity = 0);
const r = M.kf(t, [{ t: 0.1, v: 0 }, { t: 0.9, v: Math.hypot(b.w, b.h), ease: 'snappy' }]);
draw((ctx) => {
  M.matte(ctx,
    (cCtx) => list.forEach(c => M.drawClip(cCtx, c)),
    (mCtx) => { mCtx.fillStyle = '#fff'; mCtx.beginPath(); mCtx.arc(b.cx, b.cy, r, 0, Math.PI * 2); mCtx.fill(); }
  );
});`
    },
    {
      name: 'مسار مضيء (Trim Path)',
      code:
`// خط متجه متدرج العرض يلتف حول الشعار
const b = M.groupBounds(all(), W, H);
const pts = M.sampleCubic(
  { x: b.minX - 60, y: b.cy + 80 },
  { x: b.cx - 80, y: b.minY - 120 },
  { x: b.cx + 80, y: b.maxY + 120 },
  { x: b.maxX + 60, y: b.cy - 80 }, 48
);
const head = M.ease.snappy(phase(0.1, 1.1));
const tail = M.ease.expoInOut(phase(0.35, 1.1));
draw((ctx) => {
  M.trimPath(ctx, pts, tail, head, { color: '#00FFA3', width: 10, taper: 'both', glowBlur: 18 });
});`
    }
  ];

  const EASE = {
    clamp: (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
    out: (x) => { const k = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - k, 3); },
    inOut: (x) => { const k = Math.max(0, Math.min(1, x)); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; },
    back: (x) => {
      const k = Math.max(0, Math.min(1, x));
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
    },
    elastic: (x) => {
      const k = Math.max(0, Math.min(1, x));
      if (k === 0 || k === 1) return k;
      return Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    }
  };

  let scripts = [];
  let editingId = null;

  function extractTimeRanges(code) {
    if (!code) return [];
    const ranges = [];
    const re = /\b(?:at|fade|between)\s*\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)|\b(?:show|TL\.add|TL\.cut)\s*\([^,]+,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/g;
    let m;
    while ((m = re.exec(code)) !== null) {
      const s = parseFloat(m[1] !== undefined ? m[1] : m[3]);
      const e = parseFloat(m[2] !== undefined ? m[2] : m[4]);
      if (isFinite(s) && isFinite(e) && e > s) ranges.push({ start: s, end: e });
    }
    return ranges;
  }

  function compileKeyScript(sc) {
    sc._ranges = extractTimeRanges(sc.code);
    if (!sc.code || !sc.code.trim()) { sc._fn = null; sc._err = ''; return null; }
    try {
      sc._fn = new Function(
        't', 'globalT',
        'clips', 'clip', 'layer', 'all',
        'at', 'fade', 'show', 'between',
        'ctx', 'W', 'H', 'ease', 'phase', 'draw', 'S', 'M', 'SFX',
        sc.code
      );
      sc._err = '';
      return null;
    } catch (e) {
      sc._fn = null;
      sc._err = e.message;
      return e.message;
    }
  }

  function loadScripts() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      scripts = Array.isArray(raw) ? raw.map(item => {
        const sc = {
          id: item.id || ('ks_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
          name: item.name || 'سكريبت موشن',
          code: item.code || '',
          enabled: item.enabled !== false,
          _fn: null,
          _err: '',
          _ranges: []
        };
        compileKeyScript(sc);
        return sc;
      }) : [];
    } catch (e) { scripts = []; }
  }

  function saveScripts() {
    const clean = scripts.map(s => ({ id: s.id, name: s.name, code: s.code, enabled: s.enabled }));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) {}
    updateKeyButtonState();
    if (typeof renderTimeline === 'function') renderTimeline();
  }

  function ensureKeyButton() {
    let btn = document.getElementById('btn-key-scripts');
    if (!btn) {
      const groups = document.querySelectorAll('.left-bar .lb-group');
      const targetGroup = groups[1] || groups[0];
      if (!targetGroup) return null;
      btn = document.createElement('button');
      btn.className = 'ico-btn';
      btn.id = 'btn-key-scripts';
      btn.title = 'مفتاح السكريبتات (Pro Engine)';
      btn.style.color = 'var(--gold)';
      btn.innerHTML = '<i data-lucide="key"></i>';
      targetGroup.prepend(btn);
    }
    return btn;
  }

  function updateKeyButtonState() {
    const btn = document.getElementById('btn-key-scripts');
    if (!btn) return;
    const activeCount = scripts.filter(s => s.enabled && s._fn).length;
    if (activeCount > 0) {
      btn.style.background = 'rgba(250,204,21,0.16)';
      btn.style.boxShadow = 'inset 0 0 0 1.5px rgba(250,204,21,0.55)';
      btn.style.color = 'var(--gold)';
    } else {
      btn.style.background = 'transparent';
      btn.style.boxShadow = 'none';
      btn.style.color = 'var(--gold)';
    }
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  // نسخ الوقت الحالي عند الضغط على الشارة الحمراء (#hud-time)
  function bindCopyTimeOnHud() {
    const hudTime = document.getElementById('hud-time');
    if (!hudTime || hudTime._copyTimeBound) return;

    hudTime._copyTimeBound = true;
    hudTime.style.cursor = 'pointer';
    hudTime.style.pointerEvents = 'auto';
    hudTime.style.transition = 'transform 0.12s, background 0.15s, color 0.15s';
    hudTime.title = 'اضغط لنسخ الوقت الحالي';

    hudTime.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    }, true);

    hudTime.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const sec = Number((S.time || 0).toFixed(2));
      const formatted = (typeof fmtTime === 'function') ? fmtTime(S.time || 0) : (sec + 's');
      copyToClipboard(String(sec));

      hudTime.style.transform = 'scale(0.92)';
      hudTime.style.background = '#00FFA3';
      hudTime.style.color = '#09090D';
      setTimeout(() => {
        hudTime.style.transform = '';
        hudTime.style.background = '';
        hudTime.style.color = '';
      }, 180);

      if (typeof toast === 'function') toast('تم نسخ الوقت: ' + sec + 's (' + formatted + ')');
    }, true);
  }

  const oldModal = document.getElementById('key-scripts-modal');
  if (oldModal) oldModal.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="key-scripts-modal">
    <div class="modal-box" style="max-width:560px;">
      <div class="modal-h">
        <strong style="color:var(--gold);"><i data-lucide="key" style="width:16px;height:16px"></i> مفتاح السكريبتات <span style="font-size:10px;background:rgba(0,255,163,0.15);color:var(--accent-2);padding:2px 6px;border-radius:5px;margin-right:4px;">PRO 3.1</span></strong>
        <button class="ico-btn" id="ks-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>

      <div class="modal-body" style="gap:9px;">
        <div id="ks-list-view" style="display:flex;flex-direction:column;gap:8px;">
          <button type="button" class="btn primary" id="ks-new-btn" style="width:100%;justify-content:center;">
            <i data-lucide="plus" style="width:16px;height:16px"></i> إضافة سكريبت جديد
          </button>
          <div id="ks-list" style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;"></div>
        </div>

        <div id="ks-edit-view" style="display:none;flex-direction:column;gap:8px;">
          <input type="text" class="m-input" id="ks-name" placeholder="اسم السكريبت" style="height:36px;">
          <div style="font-size:10px;color:var(--soft);line-height:1.6;background:#0A0A12;padding:6px 8px;border-radius:7px;border:1px solid var(--border);">
            دوال الوقت في الكود: <code>show('#1', 2, 3, {fadeIn:0.35, fadeOut:0.35})</code> · <code>at(2, 3, (lt, p) =&gt; {})</code> · <code>fade(2, 3)</code> · <code>layer('#1')</code> · <code>M</code>
          </div>
          <div id="ks-clip-chips" class="preset-chips" style="padding-bottom:2px;"></div>
          <div id="ks-presets" class="preset-chips"></div>
          <textarea class="code-area" id="ks-code" spellcheck="false" style="height:185px;" placeholder="// اكتب الوقت والتحكم مباشرة داخل الكود..."></textarea>
          <div class="code-err" id="ks-err"></div>
        </div>
      </div>

      <div class="modal-f" id="ks-footer-list">
        <button type="button" class="btn sec" id="ks-done">إغلاق</button>
      </div>
      <div class="modal-f" id="ks-footer-edit" style="display:none;">
        <button type="button" class="btn sec" id="ks-back">رجوع</button>
        <button type="button" class="btn sec" id="ks-clear">مسح</button>
        <button type="button" class="btn primary" id="ks-save">حفظ وتفعيل</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);

  const modal = document.getElementById('key-scripts-modal');
  const listView = document.getElementById('ks-list-view');
  const editView = document.getElementById('ks-edit-view');
  const footList = document.getElementById('ks-footer-list');
  const footEdit = document.getElementById('ks-footer-edit');
  const listBox = document.getElementById('ks-list');
  const nameInp = document.getElementById('ks-name');
  const codeInp = document.getElementById('ks-code');
  const errEl = document.getElementById('ks-err');

  function showListView() {
    editingId = null;
    editView.style.display = 'none'; footEdit.style.display = 'none';
    listView.style.display = 'flex'; footList.style.display = 'flex';
    renderList();
  }

  function insertAtCursor(textarea, text) {
    const start = textarea.selectionStart || 0, end = textarea.selectionEnd || 0;
    textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
    textarea.selectionStart = textarea.selectionEnd = start + text.length;
    textarea.focus();
  }

  function renderClipChips() {
    const box = document.getElementById('ks-clip-chips');
    const vis = S.clips.filter(c => c.type !== 'audio').sort((a, b) => (a.num || 0) - (b.num || 0));
    if (!vis.length) {
      box.innerHTML = '<span style="font-size:10px;color:var(--soft);">لا توجد قطع مرئية حالياً</span>';
      return;
    }
    box.innerHTML = vis.map(c =>
      `<button type="button" class="p-chip" data-cnum="${c.num || 1}" style="border-color:rgba(250,204,21,0.35);color:var(--gold);">#${c.num || 1} ${c.name}</button>`
    ).join('');
    box.querySelectorAll('[data-cnum]').forEach(b => {
      b.onclick = () => insertAtCursor(codeInp, `layer('#${b.dataset.cnum}')`);
    });
  }

  function renderPresets() {
    const box = document.getElementById('ks-presets');
    box.innerHTML = KEY_PRESETS.map((p, i) => `<button type="button" class="p-chip" data-pidx="${i}">${p.name}</button>`).join('');
    box.querySelectorAll('[data-pidx]').forEach(b => {
      b.onclick = () => {
        const p = KEY_PRESETS[Number(b.dataset.pidx)];
        if (!nameInp.value.trim()) nameInp.value = p.name;
        codeInp.value = p.code;
      };
    });
  }

  function openEditor(sc) {
    editingId = sc ? sc.id : null;
    nameInp.value = sc ? sc.name : '';
    codeInp.value = sc ? sc.code : '';
    errEl.style.display = 'none';
    renderClipChips();
    renderPresets();
    listView.style.display = 'none'; footList.style.display = 'none';
    editView.style.display = 'flex'; footEdit.style.display = 'flex';
  }

  function renderList() {
    if (!scripts.length) {
      listBox.innerHTML = '<div style="padding:18px;text-align:center;color:var(--soft);font-size:11px;background:#0A0A10;border-radius:10px;border:1px solid var(--border);">لا توجد سكريبتات بعد.</div>';
      return;
    }
    listBox.innerHTML = scripts.map(sc => {
      const statusColor = sc._err ? '#F87171' : (sc.enabled ? 'var(--accent-2)' : 'var(--soft)');
      const rangeBadge = (sc._ranges && sc._ranges.length)
        ? `<span style="color:var(--gold);margin-right:6px;">⏱ ${sc._ranges.map(r => `${r.start}s→${r.end}s`).join(' , ')}</span>`
        : '';
      const statusText = sc._err ? ('خطأ: ' + sc._err) : ((sc.enabled ? 'مفعّل' : 'متوقف') + rangeBadge);
      return `
      <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:#0D0D14;border:1px solid ${sc.enabled ? 'rgba(0,255,163,0.3)' : 'var(--border)'};border-radius:10px;">
        <button type="button" data-toggle="${sc.id}" title="تشغيل/إيقاف" style="width:30px;height:30px;border-radius:8px;border:1px solid ${sc.enabled ? 'rgba(0,255,163,0.45)' : 'var(--border)'};background:${sc.enabled ? 'rgba(0,255,163,0.16)' : 'var(--panel-2)'};color:${sc.enabled ? 'var(--accent-2)' : 'var(--soft)'};display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;">
          <i data-lucide="power" style="width:15px;height:15px;"></i>
        </button>
        <div style="flex:1;min-width:0;cursor:pointer;" data-edit="${sc.id}">
          <div style="font-size:12px;font-weight:900;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${sc.name}</div>
          <div style="font-size:10px;font-weight:700;color:${statusColor};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${statusText}</div>
        </div>
        <button type="button" class="ico-btn" data-edit="${sc.id}" title="تعديل" style="width:30px;height:30px;color:var(--gold);"><i data-lucide="code-2"></i></button>
        <button type="button" class="ico-btn" data-del="${sc.id}" title="حذف" style="width:30px;height:30px;color:#F87171;"><i data-lucide="trash-2"></i></button>
      </div>`;
    }).join('');

    listBox.querySelectorAll('[data-toggle]').forEach(b => {
      b.onclick = () => {
        const sc = scripts.find(x => x.id === b.dataset.toggle);
        if (!sc) return;
        sc.enabled = !sc.enabled;
        saveScripts(); renderList();
        if (typeof toast === 'function') toast(sc.enabled ? 'تم تفعيل: ' + sc.name : 'تم إيقاف: ' + sc.name);
      };
    });
    listBox.querySelectorAll('[data-edit]').forEach(b => {
      b.onclick = () => { const sc = scripts.find(x => x.id === b.dataset.edit); if (sc) openEditor(sc); };
    });
    listBox.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = () => { scripts = scripts.filter(x => x.id !== b.dataset.del); saveScripts(); renderList(); if (typeof toast === 'function') toast('تم حذف السكريبت'); };
    });
    if (window.lucide) lucide.createIcons();
  }

  function closeModal() { modal.classList.remove('open'); }
  const keyBtn = ensureKeyButton();
  if (keyBtn) keyBtn.onclick = () => { showListView(); modal.classList.add('open'); };
  document.getElementById('ks-close').onclick = closeModal;
  document.getElementById('ks-done').onclick = closeModal;
  document.getElementById('ks-new-btn').onclick = () => openEditor(null);
  document.getElementById('ks-back').onclick = showListView;
  document.getElementById('ks-clear').onclick = () => { codeInp.value = ''; errEl.style.display = 'none'; };

  document.getElementById('ks-save').onclick = () => {
    const code = codeInp.value.trim();
    if (!code) { errEl.textContent = 'اكتب كود السكريبت أولاً'; errEl.style.display = 'block'; return; }
    const name = nameInp.value.trim() || ('سكريبت #' + (scripts.length + 1));
    const draft = {
      id: editingId || ('ks_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      name, code, enabled: true, _fn: null, _err: '', _ranges: []
    };
    const err = compileKeyScript(draft);
    if (err) { errEl.textContent = 'Syntax Error: ' + err; errEl.style.display = 'block'; return; }
    errEl.style.display = 'none';
    const idx = scripts.findIndex(x => x.id === draft.id);
    if (idx !== -1) scripts[idx] = draft; else scripts.push(draft);
    saveScripts(); showListView();
    if (typeof toast === 'function') toast('تم حفظ وتفعيل: ' + draft.name);
  };

  // عرض مؤشرات زمنية تلقائية على التايملاين مستخرجة من الكود نفسه
  function injectTimelineStyles() {
    if (document.getElementById('ks-tl-style')) return;
    const st = document.createElement('style');
    st.id = 'ks-tl-style';
    st.textContent = `
      .tl-track.ks-track {
        background: rgba(250, 204, 21, 0.04);
        border: 1px dashed rgba(250, 204, 21, 0.18);
      }
      .tl-clip.type-keyscript {
        background: linear-gradient(90deg, #3b1d5e, #581c87);
        border: 1.5px solid rgba(250, 204, 21, 0.65);
        color: #FDE68A;
        cursor: pointer;
      }
      .tl-clip.type-keyscript.ks-now {
        border-color: #00FFA3;
        box-shadow: 0 0 10px rgba(0, 255, 163, 0.55);
      }
    `;
    document.head.appendChild(st);
  }

  const prevRenderTimeline = renderTimeline;
  renderTimeline = function () {
    prevRenderTimeline();
    const bars = [];
    for (const sc of scripts) {
      if (!sc.enabled || !sc._ranges || !sc._ranges.length) continue;
      for (const r of sc._ranges) bars.push({ sc, start: r.start, end: r.end });
    }
    if (!bars.length || typeof tlContent === 'undefined') return;

    injectTimelineStyles();
    const maxEnd = Math.max(0, ...bars.map(b => b.end + 4));
    if (maxEnd > S.duration) {
      S.duration = maxEnd;
      const halfW = (typeof getHalfScrollWidth === 'function') ? getHalfScrollWidth() : 0;
      tlContent.style.width = (Math.ceil(maxEnd * S.pxPerSec) + halfW * 2) + 'px';
    }

    const track = document.createElement('div');
    track.className = 'tl-track ks-track';
    track.innerHTML = bars.map(b => {
      const left = b.start * S.pxPerSec;
      const width = Math.max(26, (b.end - b.start) * S.pxPerSec);
      const isNow = S.time >= b.start && S.time <= b.end;
      return `<div class="tl-clip type-keyscript ${isNow ? 'ks-now' : ''}" data-ksid="${b.sc.id}" data-s="${b.start}" data-e="${b.end}" style="left:${left}px;width:${width}px">
        <span>🔑 ${b.sc.name} (${b.start}–${b.end}s)</span>
      </div>`;
    }).join('');
    tlContent.appendChild(track);

    track.querySelectorAll('.tl-clip.type-keyscript').forEach(el => {
      el.onclick = (e) => {
        e.stopPropagation();
        const sc = scripts.find(x => x.id === el.dataset.ksid);
        if (sc) { modal.classList.add('open'); openEditor(sc); }
      };
    });
  };

  // محرك الرندر 60fps: تنفيذ غير مدمّر للطبقات عبر الوقت المحدد داخل الكود
  const prevDrawFrame = drawFrame;
  drawFrame = function (ts) {
    const t = S.time;

    if (!S.playing && !window.__xmExporting) { document.querySelectorAll(".tl-clip.type-keyscript").forEach(el => { const s = parseFloat(el.dataset.s), e = parseFloat(el.dataset.e); el.classList.toggle("ks-now", t >= s && t <= e); }); }

    const activeScripts = scripts.filter(sc => sc.enabled && sc._fn);
    if (!activeScripts.length) {
      prevDrawFrame(ts);
      return;
    }

    const M = window.M;
    if (M && M.sfx) M.sfx._frameStart(t, S.playing);

    const backups = S.clips.map(c => ({
      c, x: c.x, y: c.y, scale: c.scale, rot: c.rot,
      opacity: c.opacity, color: c.color, text: c.text,
      start: c.start, dur: c.dur
    }));

    const postDraws = [];
    const drawHook = (fn) => { if (typeof fn === 'function') postDraws.push(fn); };
    const visClips = S.clips.filter(c => c.type !== 'audio').sort((a, b) => (a.num || 0) - (b.num || 0));
    const clipByNum = (n) => {
      const numVal = Number(String(n).replace('#', '').trim());
      return S.clips.find(c => c.num === numVal) || null;
    };
    const dummyClip = () => ({ x: 0, y: 0, scale: 1, rot: 0, opacity: 1, color: '#FFFFFF', text: '', _missing: true });
    const layerFn = (q) => {
      if (q === undefined || q === null) return dummyClip();
      if (typeof q === 'number') return S.clips.find(c => c.num === q) || dummyClip();
      const s = String(q).trim();
      if (s.startsWith('#')) {
        const n = parseInt(s.slice(1), 10);
        return (!isNaN(n) && S.clips.find(c => c.num === n)) || dummyClip();
      }
      return S.clips.find(c => c.name === s) || S.clips.find(c => c.name && c.name.includes(s)) || dummyClip();
    };
    const allFn = () => visClips;

    const betweenFn = (start, end) => t >= start && t <= end;

    const fadeFn = (start, end, inSec = 0.35, outSec = 0.35) => {
      if (t < start || t > end) return 0;
      const inK = inSec > 0 ? EASE.inOut(EASE.clamp((t - start) / inSec)) : 1;
      const outK = outSec > 0 ? EASE.inOut(EASE.clamp((end - t) / outSec)) : 1;
      return inK * outK;
    };

    const atFn = (start, end, fn) => {
      if (t < start || t > end) return false;
      const dur = Math.max(0.0001, end - start);
      const localT = t - start;
      const p = EASE.clamp(localT / dur);
      if (typeof fn === 'function') fn(localT, p, dur);
      return true;
    };

    const showFn = (target, start, end, opts) => {
      const c = (target && typeof target === 'object') ? target : layerFn(target);
      if (!c || c._missing) return c;
      const o = opts || {};
      const fIn = o.fadeIn !== undefined ? o.fadeIn : (o.in !== undefined ? o.in : 0);
      const fOut = o.fadeOut !== undefined ? o.fadeOut : (o.out !== undefined ? o.out : 0);
      if (t < start || t > end) {
        c.opacity = 0;
        return c;
      }
      if (t < c.start || t > c.start + c.dur) {
        c.start = start;
        c.dur = Math.max(0.05, end - start);
      }
      c.opacity *= fadeFn(start, end, fIn, fOut);
      return c;
    };

    const phaseFn = (start, length) => {
      const d = Math.max(0.0001, length || 1);
      return Math.max(0, Math.min(1, (t - (start || 0)) / d));
    };

    for (const sc of activeScripts) {
      try {
        sc._fn(
          t, t,
          visClips, clipByNum, layerFn, allFn,
          atFn, fadeFn, showFn, betweenFn,
          ctx, canvas.width, canvas.height, EASE, phaseFn, drawHook, S, M, M ? M.sfx : null
        );
        sc._err = '';
      } catch (e) {
        sc._err = e && e.message ? e.message : String(e);
      }
    }

    try {
      prevDrawFrame(ts);
      if (postDraws.length) {
        for (const fn of postDraws) {
          ctx.save();
          try { fn(ctx, canvas.width, canvas.height, t); } catch (e) {}
          ctx.restore();
        }
      }
    } finally {
      if (M && M.sfx) M.sfx._frameEnd(t, S.playing);
      for (const b of backups) {
        if (!b.c._tlTransformCommitted) { b.c.x = b.x; b.c.y = b.y; b.c.scale = b.scale; b.c.rot = b.rot; b.c.opacity = b.opacity; }
        b.c.color = b.color; b.c.text = b.text;
        if (!b.c._tlCommitted) { b.c.start = b.start; b.c.dur = b.dur; }
      }
    }
  };

  loadScripts();
window.XKeyScriptsReload = function () { loadScripts(); updateKeyButtonState(); if (typeof renderTimeline === "function") renderTimeline(); };
  updateKeyButtonState();
  bindCopyTimeOnHud();
  window.addEventListener('DOMContentLoaded', bindCopyTimeOnHud);
  setTimeout(bindCopyTimeOnHud, 200);
  if (typeof renderTimeline === 'function') renderTimeline();
  if (window.lucide) lucide.createIcons();
})();
