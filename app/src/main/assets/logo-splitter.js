(function () {
  'use strict';

  function ensureLogoButton() {
    let btn = document.getElementById('btn-logo-split');
    if (!btn) {
      const groups = document.querySelectorAll('.left-bar .lb-group');
      const targetGroup = groups[1] || groups[0];
      if (!targetGroup) return null;
      btn = document.createElement('button');
      btn.className = 'ico-btn';
      btn.id = 'btn-logo-split';
      btn.title = 'عزل الشعار / إزالة الخلفية';
      btn.innerHTML = '<i data-lucide="scan"></i>';
      const ratioBtn = document.getElementById('btn-ratio');
      if (ratioBtn && ratioBtn.parentNode === targetGroup) {
        targetGroup.insertBefore(btn, ratioBtn);
      } else {
        targetGroup.prepend(btn);
      }
    }
    btn.style.color = 'var(--accent-2)';
    return btn;
  }

  const oldModal = document.getElementById('logo-modal');
  if (oldModal) oldModal.remove();

  const modalWrap = document.createElement('div');
  modalWrap.innerHTML = `
  <div class="modal" id="logo-modal">
    <div class="modal-box" style="max-width:470px;">
      <div class="modal-h">
        <strong><i data-lucide="scan" style="width:16px;height:16px"></i> عزل الشعار وإزالة الخلفية</strong>
        <button class="ico-btn" id="ls-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>
      <div class="modal-body" style="gap:8px;">
        <input type="file" id="ls-file" accept="image/*,video/*" style="display:none">

        <div id="ls-step1" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;gap:6px;background:#0A0A10;padding:4px;border-radius:10px;border:1px solid var(--border);">
            <button type="button" id="ls-mode-keep" class="btn primary" style="flex:1;height:30px;justify-content:center;font-size:11px;padding:0 8px;">عزل ألوان الشعار</button>
            <button type="button" id="ls-mode-remove" class="btn sec" style="flex:1;height:30px;justify-content:center;font-size:11px;padding:0 8px;">إزالة لون (خلفية)</button>
          </div>

          <label id="ls-edge-wrap" style="display:none;align-items:center;gap:7px;font-size:11px;font-weight:800;color:var(--gold);background:rgba(250,204,21,0.08);border:1px solid rgba(250,204,21,0.28);padding:6px 9px;border-radius:8px;cursor:pointer;">
            <input type="checkbox" id="ls-edge-only" checked style="accent-color:var(--gold);width:15px;height:15px;">
            <span>حماية الداخل (إزالة الخلفية من الحواف فقط)</span>
          </label>

          <button type="button" class="btn sec" id="ls-pick-img" style="width:100%;justify-content:center;">
            <i data-lucide="image-plus" style="width:15px;height:15px"></i> اختر صورة أو فيديو
          </button>

          <div id="ls-preview-box" style="display:none;flex-direction:column;align-items:center;gap:6px;background:#07070B;padding:8px;border-radius:10px;border:1px solid var(--border);">
            <div style="display:flex;width:100%;gap:5px;align-items:center;">
              <button type="button" id="ls-view-orig" class="btn primary" style="flex:1;height:26px;font-size:10px;justify-content:center;padding:0 6px;">الأصل (لالتقاط اللون)</button>
              <button type="button" id="ls-view-res" class="btn sec" style="flex:1;height:26px;font-size:10px;justify-content:center;padding:0 6px;">معاينة النتيجة</button>
            </div>
            <span id="ls-tap-hint" style="font-size:10px;color:var(--accent-2);font-weight:800;">اضغط فوق أي لون لالتقاطه</span>
            <canvas id="ls-pick-canvas" style="max-width:100%;max-height:185px;border-radius:6px;cursor:crosshair;touch-action:manipulation;background-image:linear-gradient(45deg,#222 25%,transparent 25%),linear-gradient(-45deg,#222 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#222 75%),linear-gradient(-45deg,transparent 75%,#222 75%);background-size:14px 14px;background-position:0 0,0 7px,7px -7px,-7px 0;background-color:#333;"></canvas>
            <div id="ls-vid-bar" style="display:none;width:100%;align-items:center;gap:6px;font-size:10px;color:var(--soft);">
              <span>الإطار</span>
              <input type="range" id="ls-vid-seek" min="0" max="1" step="0.02" value="0" style="flex:1;accent-color:var(--accent-2);">
              <span id="ls-vid-time" style="min-width:34px;text-align:left;color:var(--text);">0.0s</span>
            </div>
          </div>

          <div style="display:flex;gap:6px;align-items:center;">
            <input type="text" id="ls-hex-input" class="m-input" placeholder="أدخل كود اللون مثلاً #FFFFFF" maxlength="7" style="flex:1;height:36px;font-family:monospace;direction:ltr;text-align:left;">
            <button type="button" id="ls-add-hex" class="btn primary" style="height:36px;padding:0 14px;flex-shrink:0;">إضافة</button>
          </div>

          <div id="ls-colors-wrap" style="display:flex;flex-wrap:wrap;gap:6px;min-height:30px;padding:6px;background:#0A0A10;border-radius:8px;border:1px solid var(--border);">
            <span style="font-size:10px;color:var(--soft);">اضغط على المعاينة أو أدخل كود HEX</span>
          </div>

          <div class="prop-row">
            <label style="width:68px;">التسامح</label>
            <input type="range" id="ls-tol" min="5" max="95" value="28" step="1">
            <span id="ls-tol-val">28</span>
          </div>

          <div class="prop-row">
            <label style="width:68px;">تنعيم الحواف</label>
            <input type="range" id="ls-smooth" min="0" max="10" value="4" step="1">
            <span id="ls-smooth-val">4</span>
          </div>
        </div>

        <div id="ls-step2" style="display:none;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span id="ls-count-lbl" style="font-size:11px;color:var(--gold);font-weight:900;"></span>
            <span style="font-size:10px;color:var(--soft);">اضغط على القطع لتحديدها</span>
          </div>
          <div id="ls-thumbs" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-height:210px;overflow-y:auto;padding:8px;background:#07070B;border-radius:10px;border:1px solid var(--border);"></div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn sec" id="ls-merge-all" style="flex:1;justify-content:center;font-size:11px;color:var(--accent-2);">دمج الكل</button>
            <button type="button" class="btn sec" id="ls-merge" style="flex:1;justify-content:center;font-size:11px;">دمج المحدد</button>
            <button type="button" class="btn sec" id="ls-del" style="flex:1;justify-content:center;font-size:11px;color:#F87171;">حذف المحدد</button>
          </div>
        </div>
      </div>

      <div class="modal-f">
        <button type="button" class="btn sec" id="ls-back" style="display:none;">رجوع</button>
        <button type="button" class="btn sec" id="ls-cancel">إلغاء</button>
        <button type="button" class="btn primary" id="ls-process" disabled>تقسيم الشعار</button>
        <button type="button" class="btn primary" id="ls-confirm" style="display:none;">إضافة كطبقات</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(modalWrap.firstElementChild);

  const state = {
    mode: 'keep',
    viewMode: 'orig',   // 'orig' | 'res'
    mediaType: 'image',
    videoEl: null,
    videoUrl: null,
    videoName: 'فيديو',
    srcCanvas: null,
    displayRatio: 1,
    colors: [],
    pieces: []
  };

  const modal = document.getElementById('logo-modal');
  const fileInp = document.getElementById('ls-file');
  const pickCanvas = document.getElementById('ls-pick-canvas');
  const hexInput = document.getElementById('ls-hex-input');
  const colorsWrap = document.getElementById('ls-colors-wrap');
  const tolSlider = document.getElementById('ls-tol');
  const tolVal = document.getElementById('ls-tol-val');
  const smoothSlider = document.getElementById('ls-smooth');
  const smoothVal = document.getElementById('ls-smooth-val');
  const btnModeKeep = document.getElementById('ls-mode-keep');
  const btnModeRem = document.getElementById('ls-mode-remove');
  const btnViewOrig = document.getElementById('ls-view-orig');
  const btnViewRes = document.getElementById('ls-view-res');
  const edgeWrap = document.getElementById('ls-edge-wrap');
  const edgeOnlyChk = document.getElementById('ls-edge-only');
  const tapHint = document.getElementById('ls-tap-hint');
  const vidBar = document.getElementById('ls-vid-bar');
  const vidSeek = document.getElementById('ls-vid-seek');
  const vidTime = document.getElementById('ls-vid-time');
  const btnProcess = document.getElementById('ls-process');
  const btnConfirm = document.getElementById('ls-confirm');
  const btnBack = document.getElementById('ls-back');
  const step1 = document.getElementById('ls-step1');
  const step2 = document.getElementById('ls-step2');

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function normalizeHex(raw) {
    let s = (raw || '').trim().toUpperCase();
    if (!s) return null;
    if (!s.startsWith('#')) s = '#' + s;
    return /^#[0-9A-F]{6}$/.test(s) ? s : null;
  }

  // تطبيق العزل والتنعيم على ImageData لمعاينة النتيجة الحية
  function applyChromaToImageData(imgData, w, h, targets, maxDist, softBand, smoothLevel, isRem, edgeOnly) {
    const d = imgData.data;
    const total = w * h;
    if (isRem && edgeOnly) {
      const distArr = new Float32Array(total);
      const bgMask = new Uint8Array(total);
      for (let i = 0; i < total; i++) {
        const k = i * 4;
        if (d[k + 3] < 25) { distArr[i] = 0; continue; }
        let minD = 9999;
        for (let c = 0; c < targets.length; c++) {
          const t = targets[c];
          const dist = Math.hypot(d[k] - t.r, d[k + 1] - t.g, d[k + 2] - t.b);
          if (dist < minD) minD = dist;
        }
        distArr[i] = minD;
      }
      const q = new Int32Array(total);
      let head = 0, tail = 0;
      const seed = (idx) => {
        if (!bgMask[idx] && (d[idx * 4 + 3] < 35 || distArr[idx] <= maxDist)) { bgMask[idx] = 1; q[tail++] = idx; }
      };
      for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + (w - 1)); }
      while (head < tail) {
        const cur = q[head++];
        const cx = cur % w, cy = (cur - cx) / w;
        if (cx > 0) seed(cur - 1);
        if (cx < w - 1) seed(cur + 1);
        if (cy > 0) seed(cur - w);
        if (cy < h - 1) seed(cur + w);
      }
      for (let i = 0; i < total; i++) {
        const k = i * 4;
        if (bgMask[i]) {
          d[k + 3] = 0;
        } else if (softBand > 0 && distArr[i] < maxDist + softBand) {
          const cx = i % w, cy = (i - cx) / w;
          if ((cx > 0 && bgMask[i - 1]) || (cx < w - 1 && bgMask[i + 1]) || (cy > 0 && bgMask[i - w]) || (cy < h - 1 && bgMask[i + w])) {
            d[k + 3] = Math.round(d[k + 3] * Math.max(0, Math.min(1, (distArr[i] - maxDist) / softBand)));
          }
        }
      }
    } else {
      for (let i = 0; i < total; i++) {
        const k = i * 4;
        let minD = 9999;
        for (let c = 0; c < targets.length; c++) {
          const t = targets[c];
          const dist = Math.hypot(d[k] - t.r, d[k + 1] - t.g, d[k + 2] - t.b);
          if (dist < minD) minD = dist;
        }
        if (isRem) {
          if (minD <= maxDist) d[k + 3] = 0;
          else if (softBand > 0 && minD < maxDist + softBand) {
            d[k + 3] = Math.round(d[k + 3] * ((minD - maxDist) / softBand));
          }
        } else {
          if (minD > maxDist + softBand) d[k + 3] = 0;
          else if (softBand > 0 && minD > maxDist) {
            d[k + 3] = Math.round(d[k + 3] * (1 - (minD - maxDist) / softBand));
          }
        }
      }
    }
    if (smoothLevel > 0) refinePieceEdges(imgData, w, h, Math.min(4, smoothLevel));
  }

  function renderPreview() {
    if (!state.srcCanvas) return;
    const pctx = pickCanvas.getContext('2d');
    const pw = pickCanvas.width, ph = pickCanvas.height;
    pctx.clearRect(0, 0, pw, ph);
    pctx.drawImage(state.srcCanvas, 0, 0, pw, ph);

    if (state.viewMode === 'res' && state.colors.length > 0) {
      const imgData = pctx.getImageData(0, 0, pw, ph);
      const sm = Number(smoothSlider.value) || 0;
      applyChromaToImageData(
        imgData, pw, ph,
        state.colors.map(hexToRgb),
        Number(tolSlider.value) * 1.85,
        sm > 0 ? (16 + sm * 7.5) : 0,
        sm,
        state.mode === 'remove',
        state.mode === 'remove' && edgeOnlyChk && edgeOnlyChk.checked
      );
      pctx.putImageData(imgData, 0, 0);
    }
  }

  function updateUI() {
    const isRem = state.mode === 'remove';
    btnModeKeep.className = isRem ? 'btn sec' : 'btn primary';
    btnModeRem.className = isRem ? 'btn primary' : 'btn sec';
    edgeWrap.style.display = isRem ? 'flex' : 'none';

    btnViewOrig.className = state.viewMode === 'orig' ? 'btn primary' : 'btn sec';
    btnViewRes.className = state.viewMode === 'res' ? 'btn primary' : 'btn sec';

    if (state.viewMode === 'res') {
      tapHint.textContent = 'معاينة النتيجة الحية (اضغط «الأصل» لالتقاط لون إضافي)';
    } else if (isRem) {
      tapHint.textContent = 'اضغط فوق لون الخلفية لحذفه ومشاهدة النتيجة فوراً';
    } else {
      tapHint.textContent = 'اضغط فوق ألوان الشعار للاحتفاظ بها';
    }

    if (state.mediaType === 'video') {
      btnProcess.textContent = 'إضافة الفيديو المعزول';
    } else {
      btnProcess.textContent = isRem ? 'متابعة وإضافة' : 'تقسيم الشعار';
    }
    btnProcess.disabled = !(state.srcCanvas && state.colors.length > 0);
  }

  function addColor(rawHex) {
    const clean = normalizeHex(rawHex);
    if (!clean) {
      if (typeof toast === 'function') toast('أدخل كود HEX صحيح مثل #FFFFFF');
      return false;
    }
    if (!state.colors.includes(clean)) {
      state.colors.push(clean);
      // عند إزالة الخلفية، نعرض النتيجة تلقائياً فور اختيار اللون
      if (state.mode === 'remove') state.viewMode = 'res';
      renderColors();
      renderPreview();
    }
    return true;
  }

  function renderColors() {
    if (!state.colors.length) {
      const hint = state.mode === 'remove'
        ? 'اضغط على لون الخلفية أو أدخل كود HEX لحذفه'
        : 'اضغط على المعاينة أو أدخل كود HEX';
      colorsWrap.innerHTML = `<span style="font-size:10px;color:var(--soft);">${hint}</span>`;
    } else {
      colorsWrap.innerHTML = state.colors.map((hex, i) => `
        <div style="display:inline-flex;align-items:center;gap:5px;background:var(--panel-2);border:1px solid ${state.mode === 'remove' ? 'rgba(248,113,113,0.45)' : 'var(--border)'};padding:3px 8px;border-radius:7px;">
          <span style="width:14px;height:14px;border-radius:4px;background:${hex};border:1px solid rgba(255,255,255,0.35);"></span>
          <span style="font-family:monospace;font-size:11px;color:#fff;">${hex}</span>
          <button type="button" data-del-col="${i}" style="background:none;border:none;color:#F87171;font-weight:900;font-size:14px;cursor:pointer;padding:0 2px;">×</button>
        </div>
      `).join('');
      colorsWrap.querySelectorAll('[data-del-col]').forEach(b => {
        b.onclick = () => {
          state.colors.splice(Number(b.dataset.delCol), 1);
          if (!state.colors.length) state.viewMode = 'orig';
          renderColors();
          renderPreview();
        };
      });
    }
    updateUI();
  }

  btnModeKeep.onclick = () => { state.mode = 'keep'; renderColors(); renderPreview(); };
  btnModeRem.onclick = () => { state.mode = 'remove'; renderColors(); renderPreview(); };
  btnViewOrig.onclick = () => { state.viewMode = 'orig'; updateUI(); renderPreview(); };
  btnViewRes.onclick = () => {
    if (!state.colors.length) { if (typeof toast === 'function') toast('اختر لوناً أولاً للمعاينة'); return; }
    state.viewMode = 'res'; updateUI(); renderPreview();
  };
  edgeOnlyChk.onchange = () => { if (state.viewMode === 'res') renderPreview(); };

  let prevTimer = null;
  function scheduleLivePreview() {
    if (state.colors.length > 0 && state.mode === 'remove') state.viewMode = 'res';
    updateUI();
    clearTimeout(prevTimer);
    prevTimer = setTimeout(renderPreview, 50);
  }
  tolSlider.oninput = () => { tolVal.textContent = tolSlider.value; scheduleLivePreview(); };
  smoothSlider.oninput = () => { smoothVal.textContent = smoothSlider.value; scheduleLivePreview(); };

  function resetAll() {
    state.srcCanvas = null;
    state.videoEl = null;
    state.videoUrl = null;
    state.mediaType = 'image';
    state.viewMode = 'orig';
    state.displayRatio = 1;
    state.colors = [];
    state.pieces = [];
    hexInput.value = '';
    document.getElementById('ls-preview-box').style.display = 'none';
    vidBar.style.display = 'none';
    step1.style.display = 'flex';
    step2.style.display = 'none';
    btnProcess.style.display = 'inline-flex';
    btnConfirm.style.display = 'none';
    btnBack.style.display = 'none';
    renderColors();
  }

  function openModal() { resetAll(); modal.classList.add('open'); }
  function closeModal() { modal.classList.remove('open'); }

  const triggerBtn = ensureLogoButton();
  if (triggerBtn) triggerBtn.onclick = openModal;
  document.getElementById('ls-close').onclick = closeModal;
  document.getElementById('ls-cancel').onclick = closeModal;
  document.getElementById('ls-pick-img').onclick = () => fileInp.click();

  document.getElementById('ls-add-hex').onclick = () => { if (addColor(hexInput.value)) hexInput.value = ''; };
  hexInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (addColor(hexInput.value)) hexInput.value = ''; } };

  fileInp.onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    state.viewMode = 'orig';

    if (f.type.startsWith('video/')) {
      state.mediaType = 'video';
      state.videoUrl = url;
      state.videoName = f.name.replace(/\.[^/.]+$/, '').slice(0, 12) || 'فيديو';
      const v = document.createElement('video');
      v.src = url; v.playsInline = true; v.muted = true; v.preload = 'auto';
      state.videoEl = v;

      const drawVidFrame = () => {
        if (!v.videoWidth || !v.videoHeight) return;
        const maxSide = 440;
        const scRatio = Math.min(maxSide / v.videoWidth, maxSide / v.videoHeight, 1);
        const w = Math.max(2, Math.round(v.videoWidth * scRatio));
        const h = Math.max(2, Math.round(v.videoHeight * scRatio));
        const sc = document.createElement('canvas');
        sc.width = w; sc.height = h;
        sc.getContext('2d').drawImage(v, 0, 0, w, h);
        state.srcCanvas = sc;
        pickCanvas.width = w; pickCanvas.height = h;
        document.getElementById('ls-preview-box').style.display = 'flex';
        vidBar.style.display = 'flex';
        renderPreview();
        updateUI();
      };

      v.onloadedmetadata = () => {
        const dur = (isFinite(v.duration) && v.duration > 0) ? v.duration : 5;
        vidSeek.max = dur.toFixed(2);
        vidSeek.value = 0;
        vidTime.textContent = '0.0s';
        state.mode = 'remove';
        renderColors();
        try { v.currentTime = Math.min(0.1, dur * 0.05); } catch (err) { drawVidFrame(); }
      };
      v.onseeked = drawVidFrame;
      v.onloadeddata = drawVidFrame;
    } else {
      state.mediaType = 'image';
      state.videoEl = null;
      vidBar.style.display = 'none';
      const img = new Image();
      img.onload = () => {
        const dispMaxW = Math.floor(canvas.width * 0.65);
        const dispMaxH = Math.floor(canvas.height * 0.65);
        const dispScale = Math.min(dispMaxW / img.width, dispMaxH / img.height, 1);
        const dispW = Math.max(1, Math.round(img.width * dispScale));

        const hiMax = 1280;
        const hiScale = Math.min(hiMax / img.width, hiMax / img.height, dispScale * 2, 1);
        const w = Math.max(1, Math.round(img.width * hiScale));
        const h = Math.max(1, Math.round(img.height * hiScale));

        const sc = document.createElement('canvas');
        sc.width = w; sc.height = h;
        const sctx = sc.getContext('2d');
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(img, 0, 0, w, h);

        state.srcCanvas = sc;
        state.displayRatio = dispW / w;

        // معاينة سريعة بحجم أقصى 460px
        const pScale = Math.min(460 / w, 460 / h, 1);
        pickCanvas.width = Math.max(2, Math.round(w * pScale));
        pickCanvas.height = Math.max(2, Math.round(h * pScale));
        document.getElementById('ls-preview-box').style.display = 'flex';
        renderPreview();
        updateUI();
        URL.revokeObjectURL(url);
      };
      img.src = url;
    }
    e.target.value = '';
  };

  vidSeek.oninput = () => {
    if (!state.videoEl) return;
    const tVal = parseFloat(vidSeek.value) || 0;
    vidTime.textContent = tVal.toFixed(1) + 's';
    try { state.videoEl.currentTime = tVal; } catch (e) {}
  };

  let tapStart = null;
  pickCanvas.addEventListener('pointerdown', (e) => { tapStart = { x: e.clientX, y: e.clientY }; });
  pickCanvas.addEventListener('pointerup', (e) => {
    if (!state.srcCanvas || !tapStart) return;
    if (Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 12) return;
    tapStart = null;
    if (state.viewMode === 'res') {
      state.viewMode = 'orig';
      updateUI();
      renderPreview();
      if (typeof toast === 'function') toast('تم الرجوع للأصل — اضغط لالتقاط لون');
      return;
    }
    const rect = pickCanvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (state.srcCanvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (state.srcCanvas.height / rect.height));
    if (x < 0 || y < 0 || x >= state.srcCanvas.width || y >= state.srcCanvas.height) return;
    const px = state.srcCanvas.getContext('2d').getImageData(x, y, 1, 1).data;
    if (px[3] < 20) { if (typeof toast === 'function') toast('هذه المنطقة شفافة'); return; }
    const hex = rgbToHex(px[0], px[1], px[2]);
    addColor(hex);
    if (typeof toast === 'function') toast((state.mode === 'remove' ? 'معاينة إزالة: ' : 'تم التقاط اللون: ') + hex);
  });

  function refinePieceEdges(outImg, bw, bh, smoothLevel) {
    if (smoothLevel <= 0) return;
    const d = outImg.data, size = bw * bh;
    let aCur = new Float32Array(size), rCur = new Float32Array(size), gCur = new Float32Array(size), bCur = new Float32Array(size);
    const aOrig = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const k = i * 4;
      rCur[i] = d[k]; gCur[i] = d[k + 1]; bCur[i] = d[k + 2]; aCur[i] = d[k + 3]; aOrig[i] = d[k + 3];
    }
    const passes = smoothLevel <= 3 ? 1 : (smoothLevel <= 7 ? 2 : 3);
    const blend = Math.min(0.92, 0.32 + smoothLevel * 0.065);
    let aTmp = new Float32Array(size), rTmp = new Float32Array(size), gTmp = new Float32Array(size), bTmp = new Float32Array(size);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < bh; y++) {
        const y0 = y > 0 ? y - 1 : 0, y2 = y < bh - 1 ? y + 1 : bh - 1;
        for (let x = 0; x < bw; x++) {
          const x0 = x > 0 ? x - 1 : 0, x2 = x < bw - 1 ? x + 1 : bw - 1;
          const idx = y * bw + x;
          const idxs = [y0*bw+x0, y0*bw+x, y0*bw+x2, y*bw+x0, idx, y*bw+x2, y2*bw+x0, y2*bw+x, y2*bw+x2];
          const wts = [1, 2, 1, 2, 4, 2, 1, 2, 1];
          let aSum = 0, rSum = 0, gSum = 0, bSum = 0, cW = 0;
          for (let n = 0; n < 9; n++) {
            const ni = idxs[n], wt = wts[n], na = aCur[ni];
            aSum += na * wt;
            if (na > 6) {
              const cw = na * wt * (aOrig[ni] > 215 ? 3.5 : 1.0);
              rSum += rCur[ni] * cw; gSum += gCur[ni] * cw; bSum += bCur[ni] * cw; cW += cw;
            }
          }
          aTmp[idx] = aSum / 16;
          if (aOrig[idx] > 215) { rTmp[idx] = rCur[idx]; gTmp[idx] = gCur[idx]; bTmp[idx] = bCur[idx]; }
          else if (cW > 0) { rTmp[idx] = rSum / cW; gTmp[idx] = gSum / cW; bTmp[idx] = bSum / cW; }
          else { rTmp[idx] = rCur[idx]; gTmp[idx] = gCur[idx]; bTmp[idx] = bCur[idx]; }
        }
      }
      let t;
      t = aCur; aCur = aTmp; aTmp = t; t = rCur; rCur = rTmp; rTmp = t;
      t = gCur; gCur = gTmp; gTmp = t; t = bCur; bCur = bTmp; bTmp = t;
    }
    const low = 0.08, high = Math.max(0.76, 0.91 - smoothLevel * 0.012), span = Math.max(0.05, high - low);
    for (let i = 0; i < size; i++) {
      const aFinal = aOrig[i] * (1 - blend) + aCur[i] * blend;
      let f = (aFinal / 255 - low) / span;
      if (f <= 0) f = 0; else if (f >= 1) f = 1; else f = f * f * (3 - 2 * f);
      const k = i * 4;
      d[k] = Math.round(rCur[i]); d[k + 1] = Math.round(gCur[i]); d[k + 2] = Math.round(bCur[i]); d[k + 3] = Math.round(f * 255);
    }
  }

  function findFreeTrack(st, d) {
    for (let tr = 1; tr <= 60; tr++) {
      const busy = S.clips.some(c => c.track === tr && !(st + d <= c.start + 0.02 || st >= c.start + c.dur - 0.02));
      if (!busy) return tr;
    }
    return 1;
  }

  function processVideoChromaFrame(clip) {
    const cfg = clip._chroma, v = cfg.video;
    if (!v || v.readyState < 2) return;
    const cw = cfg.canvas.width, ch = cfg.canvas.height, cctx = cfg.ctx;
    cctx.clearRect(0, 0, cw, ch);
    cctx.drawImage(v, 0, 0, cw, ch);
    const imgData = cctx.getImageData(0, 0, cw, ch);
    applyChromaToImageData(imgData, cw, ch, cfg.targets, cfg.maxDist, cfg.softBand, cfg.smoothLevel, cfg.isRemove, cfg.edgeOnly);
    cctx.putImageData(imgData, 0, 0);
  }

  const prevDrawFrame = drawFrame;
  drawFrame = function (ts) {
    for (const c of S.clips) {
      if (!c._chroma) continue;
      const v = c._chroma.video;
      const active = S.time >= c.start && S.time <= c.start + c.dur;
      if (active) {
        const localT = Math.max(0, S.time - c.start);
        if (S.playing) {
          if (v.paused) {
            if (Math.abs(v.currentTime - localT) > 0.25) { try { v.currentTime = localT; } catch (e) {} }
            v.play().catch(() => {});
          }
          processVideoChromaFrame(c);
        } else {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - localT) > 0.08) { try { v.currentTime = localT; } catch (e) {} }
          if (c._chroma.lastRenderedT !== v.currentTime && v.readyState >= 2) {
            processVideoChromaFrame(c);
            c._chroma.lastRenderedT = v.currentTime;
          }
        }
      } else if (!v.paused) { v.pause(); }
    }
    prevDrawFrame(ts);
  };

  btnProcess.onclick = () => {
    if (!state.srcCanvas || !state.colors.length) return;

    // 1) مسار الفيديو
    if (state.mediaType === 'video' && state.videoEl) {
      if (typeof pushUndo === 'function') pushUndo();
      const origV = state.videoEl;
      const liveV = document.createElement('video');
      liveV.src = state.videoUrl; liveV.playsInline = true; liveV.preload = 'auto'; liveV.muted = false;

      const vw = origV.videoWidth || state.srcCanvas.width;
      const vh = origV.videoHeight || state.srcCanvas.height;
      const outScale = Math.min(480 / vw, 480 / vh, 1);
      const cw = Math.max(8, Math.round(vw * outScale));
      const ch = Math.max(8, Math.round(vh * outScale));

      const outCanvas = document.createElement('canvas');
      outCanvas.width = cw; outCanvas.height = ch;
      outCanvas.naturalWidth = cw; outCanvas.naturalHeight = ch;

      const dur = (isFinite(origV.duration) && origV.duration > 0) ? Math.min(60, origV.duration) : 6.5;
      const startTime = S.time || 0;
      const tr = findFreeTrack(startTime, dur);
      const sm = Number(smoothSlider.value) || 0;

      const clip = {
        id: uid(), type: 'image', name: 'فيديو_' + state.videoName, track: tr,
        start: startTime, dur, x: canvas.width / 2, y: canvas.height / 2,
        scale: 1, rot: 0, opacity: 1, code: '', _el: outCanvas,
        _chroma: {
          video: liveV, canvas: outCanvas, ctx: outCanvas.getContext('2d', { willReadFrequently: true }),
          targets: state.colors.map(hexToRgb), maxDist: Number(tolSlider.value) * 1.85,
          softBand: sm > 0 ? (16 + sm * 7.5) : 0, smoothLevel: sm,
          isRemove: state.mode === 'remove',
          edgeOnly: state.mode === 'remove' && edgeOnlyChk && edgeOnlyChk.checked,
          lastRenderedT: -1
        }
      };
      liveV.onloadeddata = () => { processVideoChromaFrame(clip); clip._chroma.lastRenderedT = liveV.currentTime; };
      S.clips.push(clip);
      selectClip(clip.id);
      closeModal();
      if (typeof toast === 'function') toast('تمت إضافة الفيديو المعزول بنجاح');
      return;
    }

    // 2) مسار الصورة
    const w = state.srcCanvas.width, h = state.srcCanvas.height;
    const data = state.srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const targets = state.colors.map(hexToRgb);
    const maxDist = Number(tolSlider.value) * 1.85;
    const smoothLevel = Number(smoothSlider.value) || 0;
    const softBand = smoothLevel > 0 ? (16 + smoothLevel * 7.5) : 0;
    const isRemove = state.mode === 'remove';
    const edgeOnly = isRemove && edgeOnlyChk && edgeOnlyChk.checked;

    const totalPx = w * h;
    const mask = new Uint8Array(totalPx), bgMask = new Uint8Array(totalPx);
    const distArr = new Float32Array(totalPx), bestCol = new Uint8Array(totalPx);

    for (let i = 0; i < totalPx; i++) {
      const idx = i * 4;
      if (data[idx + 3] < 25) { distArr[i] = isRemove ? 0 : 9999; continue; }
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      let minD = 9999, bi = 0;
      for (let c = 0; c < targets.length; c++) {
        const t = targets[c];
        const dist = Math.hypot(r - t.r, g - t.g, b - t.b);
        if (dist < minD) { minD = dist; bi = c; }
      }
      distArr[i] = minD; bestCol[i] = bi;
    }

    if (!isRemove) {
      for (let i = 0; i < totalPx; i++) { if (data[i * 4 + 3] >= 35 && distArr[i] <= maxDist) mask[i] = 1; }
    } else if (edgeOnly) {
      const q = new Int32Array(totalPx);
      let head = 0, tail = 0;
      const trySeed = (idx) => {
        if (!bgMask[idx] && (data[idx * 4 + 3] < 35 || distArr[idx] <= maxDist)) { bgMask[idx] = 1; q[tail++] = idx; }
      };
      for (let x = 0; x < w; x++) { trySeed(x); trySeed((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { trySeed(y * w); trySeed(y * w + (w - 1)); }
      while (head < tail) {
        const cur = q[head++], cx = cur % w, cy = (cur - cx) / w;
        if (cx > 0) trySeed(cur - 1); if (cx < w - 1) trySeed(cur + 1);
        if (cy > 0) trySeed(cur - w); if (cy < h - 1) trySeed(cur + w);
      }
      for (let i = 0; i < totalPx; i++) { if (!bgMask[i] && data[i * 4 + 3] >= 35) mask[i] = 1; }
    } else {
      for (let i = 0; i < totalPx; i++) {
        if (data[i * 4 + 3] < 35 || distArr[i] <= maxDist) bgMask[i] = 1; else mask[i] = 1;
      }
    }

    const visited = new Uint8Array(totalPx), queue = new Int32Array(totalPx), found = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const startIdx = y * w + x;
        if (!mask[startIdx] || visited[startIdx]) continue;
        let head = 0, tail = 0; queue[tail++] = startIdx; visited[startIdx] = 1;
        let minX = x, maxX = x, minY = y, maxY = y; const pixels = [];
        while (head < tail) {
          const cur = queue[head++], cx = cur % w, cy = (cur - cx) / w;
          pixels.push(cur);
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy; if (ny < 0 || ny >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx + dx; if (nx < 0 || nx >= w) continue;
              const nIdx = ny * w + nx;
              if (mask[nIdx] && !visited[nIdx]) { visited[nIdx] = 1; queue[tail++] = nIdx; }
            }
          }
        }
        if (pixels.length < 10) continue;
        const pad = smoothLevel > 0 ? (4 + Math.ceil(smoothLevel / 2)) : 3;
        const bx = Math.max(0, minX - pad), by = Math.max(0, minY - pad);
        const bw = Math.min(w - bx, (maxX - minX + 1) + pad * 2);
        const bh = Math.min(h - by, (maxY - minY + 1) + pad * 2);
        const pc = document.createElement('canvas'); pc.width = bw; pc.height = bh;
        const pctx = pc.getContext('2d'), outImg = pctx.createImageData(bw, bh), outD = outImg.data;
        const localSeen = new Uint8Array(bw * bh);

        for (let k = 0; k < pixels.length; k++) {
          const pIdx = pixels[k], px = pIdx % w, py = (pIdx - px) / w;
          const lIdx = (py - by) * bw + (px - bx); localSeen[lIdx] = 1;
          const dst = lIdx * 4, src = pIdx * 4; let alphaVal = data[src + 3];
          if (isRemove && smoothLevel > 0 && softBand > 0 && distArr[pIdx] < maxDist + softBand) {
            let touchesBg = false;
            for (let dy = -2; dy <= 2 && !touchesBg; dy++) {
              const ny = py + dy; if (ny < 0 || ny >= h) continue;
              for (let dx = -2; dx <= 2; dx++) {
                const nx = px + dx; if (nx < 0 || nx >= w) continue;
                if (bgMask[ny * w + nx]) { touchesBg = true; break; }
              }
            }
            if (touchesBg) alphaVal = Math.round(alphaVal * Math.max(0.05, Math.min(1, (distArr[pIdx] - maxDist) / softBand)));
          }
          outD[dst] = data[src]; outD[dst + 1] = data[src + 1]; outD[dst + 2] = data[src + 2]; outD[dst + 3] = alphaVal;
        }
        if (!isRemove && smoothLevel > 0 && softBand > 0) {
          for (let k = 0; k < pixels.length; k++) {
            const pIdx = pixels[k], px = pIdx % w, py = (pIdx - px) / w;
            for (let dy = -1; dy <= 1; dy++) {
              const ny = py + dy; if (ny < by || ny >= by + bh) continue;
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nx = px + dx; if (nx < bx || nx >= bx + bw) continue;
                const lIdx = (ny - by) * bw + (nx - bx); if (localSeen[lIdx]) continue;
                const nIdx = ny * w + nx; if (mask[nIdx]) continue;
                const dist = distArr[nIdx];
                if (dist > maxDist && dist < maxDist + softBand) {
                  localSeen[lIdx] = 1;
                  const src = nIdx * 4, dst = lIdx * 4, softF = 1 - (dist - maxDist) / softBand;
                  const tCol = targets[bestCol[nIdx]], mix = 0.72;
                  outD[dst] = Math.round(data[src] * (1 - mix) + tCol.r * mix);
                  outD[dst + 1] = Math.round(data[src + 1] * (1 - mix) + tCol.g * mix);
                  outD[dst + 2] = Math.round(data[src + 2] * (1 - mix) + tCol.b * mix);
                  outD[dst + 3] = Math.round(data[src + 3] * softF);
                }
              }
            }
          }
        }
        if (smoothLevel > 0) refinePieceEdges(outImg, bw, bh, smoothLevel);
        pctx.putImageData(outImg, 0, 0);
        found.push({ canvas: pc, bx, by, bw, bh, srcW: w, srcH: h, selected: false });
      }
    }
    if (!found.length) {
      if (typeof toast === 'function') toast(isRemove ? 'لم يتبقَّ عنصر، قلّل التسامح' : 'لم يتم العثور على أجزاء، ارفع التسامح');
      return;
    }
    found.sort((a, b) => a.bx - b.bx);
    state.pieces = found;
    step1.style.display = 'none'; step2.style.display = 'flex';
    btnProcess.style.display = 'none'; btnConfirm.style.display = 'inline-flex'; btnBack.style.display = 'inline-flex';
    renderThumbs();
  };

  function renderThumbs() {
    const wrap = document.getElementById('ls-thumbs');
    document.getElementById('ls-count-lbl').textContent = 'عدد الأجزاء المستخرجة: ' + state.pieces.length;
    wrap.innerHTML = '';
    state.pieces.forEach((p, idx) => {
      const card = document.createElement('div');
      card.style.cssText = `background:#13131A;border:2px solid ${p.selected ? 'var(--gold)' : 'var(--border)'};border-radius:8px;padding:5px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;min-height:66px;`;
      const img = document.createElement('img'); img.src = p.canvas.toDataURL('image/png');
      img.style.cssText = 'max-width:100%;max-height:44px;object-fit:contain;';
      const lbl = document.createElement('span'); lbl.textContent = '#' + (idx + 1);
      lbl.style.cssText = 'font-size:10px;font-weight:800;color:' + (p.selected ? 'var(--gold)' : 'var(--soft)');
      card.appendChild(img); card.appendChild(lbl);
      card.onclick = () => { p.selected = !p.selected; renderThumbs(); };
      wrap.appendChild(card);
    });
  }

  function mergeList(sel, keepRest) {
    const minX = Math.min(...sel.map(p => p.bx)), minY = Math.min(...sel.map(p => p.by));
    const maxX = Math.max(...sel.map(p => p.bx + p.bw)), maxY = Math.max(...sel.map(p => p.by + p.bh));
    const bw = maxX - minX, bh = maxY - minY;
    const mc = document.createElement('canvas'); mc.width = bw; mc.height = bh;
    const mctx = mc.getContext('2d');
    sel.forEach(p => mctx.drawImage(p.canvas, p.bx - minX, p.by - minY));
    const merged = { canvas: mc, bx: minX, by: minY, bw, bh, srcW: sel[0].srcW, srcH: sel[0].srcH, selected: false };
    state.pieces = keepRest ? state.pieces.filter(p => !p.selected) : [];
    state.pieces.push(merged); state.pieces.sort((a, b) => a.bx - b.bx);
    renderThumbs();
  }

  document.getElementById('ls-merge-all').onclick = () => { if (state.pieces.length >= 2) { mergeList(state.pieces, false); if (typeof toast === 'function') toast('تم دمج الكل'); } };
  document.getElementById('ls-merge').onclick = () => { const sel = state.pieces.filter(p => p.selected); if (sel.length >= 2) { mergeList(sel, true); if (typeof toast === 'function') toast('تم دمج المحدد'); } };
  document.getElementById('ls-del').onclick = () => { state.pieces = state.pieces.filter(p => !p.selected); renderThumbs(); };
  btnBack.onclick = () => { step2.style.display = 'none'; step1.style.display = 'flex'; btnConfirm.style.display = 'none'; btnBack.style.display = 'none'; btnProcess.style.display = 'inline-flex'; };

  btnConfirm.onclick = () => {
    if (!state.pieces.length) return;
    if (typeof pushUndo === 'function') pushUndo();
    const srcW = state.pieces[0].srcW || state.srcCanvas.width;
    const srcH = state.pieces[0].srcH || state.srcCanvas.height;
    const ratio = state.displayRatio || 1;
    const stageCX = canvas.width / 2, stageCY = canvas.height / 2;
    const startTime = S.time || 0, dur = 6.5;
    let loadedCount = 0; const total = state.pieces.length;
    const prefix = state.mode === 'remove' ? 'عنصر_' : 'جزء_';

    state.pieces.forEach((p, idx) => {
      const img = new Image();
      const tr = findFreeTrack(startTime, dur);
      const pieceFit = Math.min((canvas.width * 0.7) / p.bw, (canvas.height * 0.7) / p.bh, 1);
      const clip = {
        id: uid(), type: 'image', name: prefix + (idx + 1), track: tr, start: startTime, dur,
        x: stageCX + (p.bx + p.bw / 2 - srcW / 2) * ratio,
        y: stageCY + (p.by + p.bh / 2 - srcH / 2) * ratio,
        scale: ratio / pieceFit, rot: 0, opacity: 1, code: '', _el: img
      };
      S.clips.push(clip);
      img.onload = () => { loadedCount++; if (loadedCount === total) { selectClip(clip.id); if (typeof toast === 'function') toast('تمت إضافة ' + total + ' طبقات بنجاح'); } };
      img.src = p.canvas.toDataURL('image/png');
    });
    closeModal();
  };

  if (window.lucide) lucide.createIcons();
})();
