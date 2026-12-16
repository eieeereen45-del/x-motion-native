(function () {
  'use strict';

  // 1) إضافة زر "قص الإطار" في لوحة الخصائص
  const inspGrid = document.querySelector('#insp-view .insp-grid');
  if (inspGrid && !document.getElementById('act-crop')) {
    const btn = document.createElement('button');
    btn.className = 'insp-act';
    btn.id = 'act-crop';
    btn.style.cssText = 'grid-column: span 3; color: var(--accent-2); border-color: rgba(0,255,163,0.35);';
    btn.innerHTML = '<i data-lucide="crop"></i><span>قص المساحة (سحب الأطراف)</span>';
    inspGrid.appendChild(btn);
  }

  // إظهار الزر فقط للصور والفيديو
  const prevUpdateInsp = updateInspector;
  updateInspector = function () {
    prevUpdateInsp();
    const btn = document.getElementById('act-crop');
    if (!btn) return;
    const c = getSelected();
    const show = !S.multiMode && c && (c.type === 'image' || c.type === 'video');
    btn.style.display = show ? 'flex' : 'none';
  };

  // 2) إنشاء نافذة القص بسحب الأطراف
  const oldM = document.getElementById('crop-modal');
  if (oldM) oldM.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="crop-modal">
    <div class="modal-box" style="max-width:480px;">
      <div class="modal-h">
        <strong><i data-lucide="crop" style="width:16px;height:16px"></i> قص المساحة (اسحب الأطراف)</strong>
        <button class="ico-btn" id="cr-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>
      <div class="modal-body" style="align-items:center;gap:10px;">
        <span style="font-size:10px;color:var(--soft);font-weight:800;">اسحب أي طرف أو زاوية صفراء لقص الصورة أو الفيديو</span>
        <div style="width:100%;display:flex;justify-content:center;background:#07070B;padding:10px;border-radius:10px;border:1px solid var(--border);">
          <canvas id="cr-canvas" style="max-width:100%;max-height:52vh;border-radius:6px;touch-action:none;cursor:grab;"></canvas>
        </div>
      </div>
      <div class="modal-f">
        <button type="button" class="btn sec" id="cr-reset">إعادة ضبط</button>
        <button type="button" class="btn sec" id="cr-cancel">إلغاء</button>
        <button type="button" class="btn primary" id="cr-apply">تطبيق القص</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);

  const modal = document.getElementById('crop-modal');
  const crCanvas = document.getElementById('cr-canvas');
  const crCtx = crCanvas.getContext('2d');

  let targetClip = null;
  let srcEl = null;
  let box = { l: 0, t: 0, r: 1, b: 1 }; // نسب 0..1
  let dragMode = null; // 'l','r','t','b','tl','tr','bl','br','move'
  let dragStart = null;

  function getElSize(el) {
    if (!el) return { w: 300, h: 300 };
    if (el.videoWidth) return { w: el.videoWidth, h: el.videoHeight };
    if (el.naturalWidth) return { w: el.naturalWidth, h: el.naturalHeight };
    return { w: el.width || 300, h: el.height || 300 };
  }

  function renderCropCanvas() {
    if (!srcEl) return;
    const W = crCanvas.width, H = crCanvas.height;
    crCtx.clearRect(0, 0, W, H);
    crCtx.drawImage(srcEl, 0, 0, W, H);

    const x1 = box.l * W, y1 = box.t * H;
    const x2 = box.r * W, y2 = box.b * H;
    const cw = x2 - x1, ch = y2 - y1;

    // تظليل المنطقة المقصوصة خارج الإطار
    crCtx.fillStyle = 'rgba(0,0,0,0.62)';
    crCtx.fillRect(0, 0, W, y1);
    crCtx.fillRect(0, y2, W, H - y2);
    crCtx.fillRect(0, y1, x1, ch);
    crCtx.fillRect(x2, y1, W - x2, ch);

    // إطار القص الأصفر + خطوط التثليث الخفيفة
    crCtx.strokeStyle = '#FACC15';
    crCtx.lineWidth = 2.5;
    crCtx.strokeRect(x1, y1, cw, ch);

    crCtx.strokeStyle = 'rgba(255,255,255,0.22)';
    crCtx.lineWidth = 1;
    crCtx.beginPath();
    crCtx.moveTo(x1 + cw / 3, y1); crCtx.lineTo(x1 + cw / 3, y2);
    crCtx.moveTo(x1 + (cw * 2) / 3, y1); crCtx.lineTo(x1 + (cw * 2) / 3, y2);
    crCtx.moveTo(x1, y1 + ch / 3); crCtx.lineTo(x2, y1 + ch / 3);
    crCtx.moveTo(x1, y1 + (ch * 2) / 3); crCtx.lineTo(x2, y1 + (ch * 2) / 3);
    crCtx.stroke();

    // مقابض سحب الأطراف الأربعة (مستطيلات بارزة في منتصف كل ضلع)
    crCtx.fillStyle = '#00FFA3';
    crCtx.strokeStyle = '#09090D';
    crCtx.lineWidth = 2;
    const barL = Math.min(34, Math.max(14, cw * 0.25));
    const barV = Math.min(34, Math.max(14, ch * 0.25));
    const thick = 8;

    const drawBar = (x, y, w, h) => {
      crCtx.beginPath(); crCtx.roundRect(x, y, w, h, 4); crCtx.fill(); crCtx.stroke();
    };
    drawBar((x1 + x2) / 2 - barL / 2, y1 - thick / 2, barL, thick); // أعلى
    drawBar((x1 + x2) / 2 - barL / 2, y2 - thick / 2, barL, thick); // أسفل
    drawBar(x1 - thick / 2, (y1 + y2) / 2 - barV / 2, thick, barV); // يسار
    drawBar(x2 - thick / 2, (y1 + y2) / 2 - barV / 2, thick, barV); // يمين

    // مقابض الزوايا الأربع
    crCtx.fillStyle = '#FACC15';
    [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].forEach(([px, py]) => {
      crCtx.beginPath(); crCtx.arc(px, py, 7, 0, Math.PI * 2); crCtx.fill(); crCtx.stroke();
    });
  }

  function openCropModal() {
    const c = getSelected();
    if (!c || (c.type !== 'image' && c.type !== 'video') || !c._el) {
      if (typeof toast === 'function') toast('حدد صورة أو فيديو أولاً');
      return;
    }
    targetClip = c;
    srcEl = c._el;
    const sz = getElSize(srcEl);
    const maxS = 420;
    const sc = Math.min(maxS / sz.w, maxS / sz.h, 1);
    crCanvas.width = Math.max(60, Math.round(sz.w * sc));
    crCanvas.height = Math.max(60, Math.round(sz.h * sc));
    box = c.crop ? { ...c.crop } : { l: 0, t: 0, r: 1, b: 1 };
    renderCropCanvas();
    modal.classList.add('open');
  }

  const cropBtn = document.getElementById('act-crop');
  if (cropBtn) cropBtn.onclick = openCropModal;

  function closeCrop() { modal.classList.remove('open'); dragMode = null; }
  document.getElementById('cr-close').onclick = closeCrop;
  document.getElementById('cr-cancel').onclick = closeCrop;
  document.getElementById('cr-reset').onclick = () => { box = { l: 0, t: 0, r: 1, b: 1 }; renderCropCanvas(); };
  document.getElementById('cr-apply').onclick = () => {
    if (!targetClip) return;
    if (typeof pushUndo === 'function') pushUndo();
    const isFull = box.l <= 0.005 && box.t <= 0.005 && box.r >= 0.995 && box.b >= 0.995;
    targetClip.crop = isFull ? null : { ...box };
    closeCrop();
    if (typeof toast === 'function') toast(isFull ? 'تم إلغاء القص' : 'تم تطبيق قص المساحة');
  };

  function getNormPt(e) {
    const rect = crCanvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
      px: (e.clientX - rect.left) * (crCanvas.width / rect.width),
      py: (e.clientY - rect.top) * (crCanvas.height / rect.height)
    };
  }

  crCanvas.addEventListener('pointerdown', (e) => {
    const pt = getNormPt(e);
    const W = crCanvas.width, H = crCanvas.height;
    const x1 = box.l * W, y1 = box.t * H, x2 = box.r * W, y2 = box.b * H;
    const hit = 26;

    const nearL = Math.abs(pt.px - x1) < hit;
    const nearR = Math.abs(pt.px - x2) < hit;
    const nearT = Math.abs(pt.py - y1) < hit;
    const nearB = Math.abs(pt.py - y2) < hit;

    if (nearL && nearT) dragMode = 'tl';
    else if (nearR && nearT) dragMode = 'tr';
    else if (nearL && nearB) dragMode = 'bl';
    else if (nearR && nearB) dragMode = 'br';
    else if (nearL && pt.py >= y1 - hit && pt.py <= y2 + hit) dragMode = 'l';
    else if (nearR && pt.py >= y1 - hit && pt.py <= y2 + hit) dragMode = 'r';
    else if (nearT && pt.px >= x1 - hit && pt.px <= x2 + hit) dragMode = 't';
    else if (nearB && pt.px >= x1 - hit && pt.px <= x2 + hit) dragMode = 'b';
    else if (pt.px > x1 && pt.px < x2 && pt.py > y1 && pt.py < y2) dragMode = 'move';
    else dragMode = null;

    if (dragMode) {
      dragStart = { x: pt.x, y: pt.y, box: { ...box } };
      crCanvas.setPointerCapture && crCanvas.setPointerCapture(e.pointerId);
    }
  });

  crCanvas.addEventListener('pointermove', (e) => {
    if (!dragMode || !dragStart) return;
    const pt = getNormPt(e);
    const dx = pt.x - dragStart.x;
    const dy = pt.y - dragStart.y;
    const b0 = dragStart.box;
    const minGap = 0.08;

    if (dragMode === 'move') {
      const w = b0.r - b0.l, h = b0.b - b0.t;
      let nl = Math.max(0, Math.min(1 - w, b0.l + dx));
      let nt = Math.max(0, Math.min(1 - h, b0.t + dy));
      box = { l: nl, t: nt, r: nl + w, b: nt + h };
    } else {
      if (dragMode.includes('l')) box.l = Math.max(0, Math.min(box.r - minGap, b0.l + dx));
      if (dragMode.includes('r')) box.r = Math.min(1, Math.max(box.l + minGap, b0.r + dx));
      if (dragMode.includes('t')) box.t = Math.max(0, Math.min(box.b - minGap, b0.t + dy));
      if (dragMode.includes('b')) box.b = Math.min(1, Math.max(box.t + minGap, b0.b + dy));
    }
    renderCropCanvas();
  });

  crCanvas.addEventListener('pointerup', () => { dragMode = null; dragStart = null; });

  // 3) تطبيق القص غير المدمّر داخل محرك الرندر 60fps للصور والفيديو
  const origDrawImage = CanvasRenderingContext2D.prototype.drawImage;
  const prevDrawFrame = drawFrame;

  drawFrame = function (ts) {
    // نمرّر القص عبر خطاف خفيف حول drawImage فقط للقطع التي تملك c.crop
    const croppedMap = new Map();
    for (const c of S.clips) {
      if (c.crop && c._el && (c.type === 'image' || c.type === 'video')) {
        croppedMap.set(c._el, c.crop);
      }
    }
    if (!croppedMap.size) {
      prevDrawFrame(ts);
      return;
    }

    ctx.drawImage = function (el, ...args) {
      const cr = croppedMap.get(el);
      if (cr && args.length === 4) {
        const [dx, dy, dw, dh] = args;
        const sz = getElSize(el);
        const sx = cr.l * sz.w;
        const sy = cr.t * sz.h;
        const sw = Math.max(1, (cr.r - cr.l) * sz.w);
        const sh = Math.max(1, (cr.b - cr.t) * sz.h);
        const ndx = dx + cr.l * dw;
        const ndy = dy + cr.t * dh;
        const ndw = (cr.r - cr.l) * dw;
        const ndh = (cr.b - cr.t) * dh;
        return origDrawImage.call(this, el, sx, sy, sw, sh, ndx, ndy, ndw, ndh);
      }
      return origDrawImage.apply(this, [el, ...args]);
    };

    try {
      prevDrawFrame(ts);
    } finally {
      delete ctx.drawImage;
    }
  };

  if (window.lucide) lucide.createIcons();
})();
