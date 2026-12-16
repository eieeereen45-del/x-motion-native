(function () {
  'use strict';

  // 1) إضافة زر "محرك SVG / تحويل صورة إلى متجه" في الشريط الأيسر
  function ensureSvgButton() {
    let btn = document.getElementById('btn-svg-vector');
    if (btn) return btn;
    const splitBtn = document.getElementById('btn-logo-split');
    const groups = document.querySelectorAll('.left-bar .lb-group');
    const parent = (splitBtn && splitBtn.parentNode) || groups[1] || groups[0];
    if (!parent) return null;

    btn = document.createElement('button');
    btn.className = 'ico-btn';
    btn.id = 'btn-svg-vector';
    btn.title = 'محرك عزل وتحويل SVG عالي الدقة';
    btn.style.color = '#A78BFA';
    btn.innerHTML = '<i data-lucide="pen-tool"></i>';

    if (splitBtn && splitBtn.parentNode === parent) {
      parent.insertBefore(btn, splitBtn.nextSibling);
    } else {
      parent.prepend(btn);
    }
    return btn;
  }

  // 2) نافذة الأداة
  const oldM = document.getElementById('svg-modal');
  if (oldM) oldM.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="svg-modal">
    <div class="modal-box" style="max-width:485px;">
      <div class="modal-h">
        <strong style="color:#A78BFA;"><i data-lucide="pen-tool" style="width:16px;height:16px"></i> محرك عزل وتحويل SVG <span style="font-size:10px;background:rgba(167,139,250,0.16);color:#C4B5FD;padding:2px 6px;border-radius:5px;margin-right:4px;">PRO HD</span></strong>
        <button class="ico-btn" id="sv-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>

      <div class="modal-body" style="gap:8px;">
        <input type="file" id="sv-file" accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" style="display:none">

        <button type="button" class="btn sec" id="sv-pick" style="width:100%;justify-content:center;border-color:rgba(167,139,250,0.4);color:#C4B5FD;">
          <i data-lucide="upload" style="width:15px;height:15px"></i> اختر صورة (PNG/JPG) أو ملف SVG
        </button>

        <!-- منطقة المعاينة الحية -->
        <div id="sv-preview-wrap" style="display:none;flex-direction:column;align-items:center;gap:6px;background:#07070B;padding:8px;border-radius:10px;border:1px solid var(--border);">
          <div style="display:flex;width:100%;gap:5px;">
            <button type="button" id="sv-tab-svg" class="btn primary" style="flex:1;height:26px;font-size:10px;justify-content:center;padding:0 6px;">معاينة SVG المتجه</button>
            <button type="button" id="sv-tab-orig" class="btn sec" style="flex:1;height:26px;font-size:10px;justify-content:center;padding:0 6px;">الأصل (لالتقاط الخلفية)</button>
          </div>
          <span id="sv-hint" style="font-size:10px;color:var(--accent-2);font-weight:800;"></span>
          <div id="sv-stage" style="width:100%;max-height:195px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:6px;background-image:linear-gradient(45deg,#1d1d26 25%,transparent 25%),linear-gradient(-45deg,#1d1d26 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1d1d26 75%),linear-gradient(-45deg,transparent 75%,#1d1d26 75%);background-size:14px 14px;background-position:0 0,0 7px,7px -7px,-7px 0;background-color:#282834;min-height:120px;">
            <canvas id="sv-orig-canvas" style="display:none;max-width:100%;max-height:190px;cursor:crosshair;touch-action:manipulation;"></canvas>
            <img id="sv-svg-img" style="display:none;max-width:100%;max-height:190px;object-fit:contain;">
          </div>
        </div>

        <!-- خيارات ملف SVG الجاهز -->
        <div id="sv-svg-opts" style="display:none;flex-direction:column;gap:7px;">
          <label style="display:flex;align-items:center;gap:7px;background:#0A0A10;padding:7px 9px;border-radius:8px;border:1px solid var(--border);font-size:11px;cursor:pointer;color:var(--text);font-weight:800;">
            <input type="checkbox" id="sv-split-compound" checked style="accent-color:#A78BFA;width:15px;height:15px;">
            <span>تفكيك المسارات المركّبة (فصل الحروف المدمجة مع حماية الثقوب)</span>
          </label>
        </div>

        <!-- إعدادات تحويل الصورة إلى SVG -->
        <div id="sv-trace-opts" style="display:none;flex-direction:column;gap:7px;">
          <div style="display:flex;align-items:center;justify-content:space-between;background:#0A0A10;padding:6px 8px;border-radius:8px;border:1px solid var(--border);font-size:11px;">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--text);font-weight:800;">
              <input type="checkbox" id="sv-rm-bg" checked style="accent-color:#A78BFA;width:15px;height:15px;">
              <span>إزالة الخلفية تلقائياً</span>
            </label>
            <div style="display:flex;align-items:center;gap:5px;">
              <span id="sv-bg-swatch" style="width:16px;height:16px;border-radius:4px;border:1px solid rgba(255,255,255,0.4);background:#FFFFFF;"></span>
              <span id="sv-bg-hex" style="font-family:monospace;font-size:10px;color:var(--soft);">#FFFFFF</span>
            </div>
          </div>

          <div class="prop-row">
            <label style="width:74px;">عدد الألوان</label>
            <input type="range" id="sv-colors" min="1" max="8" value="3" step="1">
            <span id="sv-colors-val">3</span>
          </div>

          <div class="prop-row">
            <label style="width:74px;">نعومة الخط</label>
            <input type="range" id="sv-smooth" min="1" max="10" value="3" step="1">
            <span id="sv-smooth-val">3</span>
          </div>

          <div class="prop-row">
            <label style="width:74px;">تسامح الخلفية</label>
            <input type="range" id="sv-bgtol" min="6" max="90" value="30" step="1">
            <span id="sv-bgtol-val">30</span>
          </div>
        </div>

        <div id="sv-stats" style="display:none;font-size:11px;color:var(--gold);font-weight:800;text-align:center;"></div>
      </div>

      <div class="modal-f">
        <button type="button" class="btn sec" id="sv-download" style="display:none;color:#C4B5FD;">حفظ .SVG</button>
        <button type="button" class="btn sec" id="sv-cancel">إلغاء</button>
        <button type="button" class="btn primary" id="sv-apply" disabled>إضافة كطبقات SVG</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);

  const modal = document.getElementById('svg-modal');
  const fileInp = document.getElementById('sv-file');
  const prevWrap = document.getElementById('sv-preview-wrap');
  const svgOpts = document.getElementById('sv-svg-opts');
  const splitCompoundChk = document.getElementById('sv-split-compound');
  const traceOpts = document.getElementById('sv-trace-opts');
  const origCanvas = document.getElementById('sv-orig-canvas');
  const svgImg = document.getElementById('sv-svg-img');
  const tabSvg = document.getElementById('sv-tab-svg');
  const tabOrig = document.getElementById('sv-tab-orig');
  const hintEl = document.getElementById('sv-hint');
  const statsEl = document.getElementById('sv-stats');
  const rmBgChk = document.getElementById('sv-rm-bg');
  const bgSwatch = document.getElementById('sv-bg-swatch');
  const bgHexEl = document.getElementById('sv-bg-hex');
  const colSlider = document.getElementById('sv-colors');
  const colVal = document.getElementById('sv-colors-val');
  const smSlider = document.getElementById('sv-smooth');
  const smVal = document.getElementById('sv-smooth-val');
  const tolSlider = document.getElementById('sv-bgtol');
  const tolVal = document.getElementById('sv-bgtol-val');
  const btnDownload = document.getElementById('sv-download');
  const btnApply = document.getElementById('sv-apply');

  const st = {
    sourceType: null,
    viewTab: 'svg',
    srcCanvas: null,
    bgColor: { r: 255, g: 255, b: 255 },
    rawSvgText: '',
    fullSvgText: '',
    pieces: [],
    fileName: 'logo'
  };

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function updateBgUI() {
    const hex = rgbToHex(st.bgColor.r, st.bgColor.g, st.bgColor.b);
    bgSwatch.style.background = hex;
    bgHexEl.textContent = hex;
  }

  function setViewTab(tab) {
    st.viewTab = tab;
    tabSvg.className = tab === 'svg' ? 'btn primary' : 'btn sec';
    tabOrig.className = tab === 'orig' ? 'btn primary' : 'btn sec';
    if (tab === 'svg') {
      origCanvas.style.display = 'none';
      svgImg.style.display = 'block';
      hintEl.textContent = 'معاينة النتيجة المتجهة (SVG) بدقة لا نهائية';
    } else {
      svgImg.style.display = 'none';
      origCanvas.style.display = 'block';
      hintEl.textContent = 'اضغط على لون الخلفية لتحديده ثم ارجع لمعاينة SVG';
    }
  }

  // =========================================================================
  // 1) خوارزمية تحويل الصور (PNG/JPG) إلى مسارات متجهة عالية الدقة
  // =========================================================================
  function quantizeColors(pixels, indices, k) {
    if (!indices.length) return [];
    const step = Math.max(1, Math.floor(indices.length / 3600));
    const samples = [];
    for (let i = 0; i < indices.length; i += step) {
      const p = indices[i] * 4;
      samples.push([pixels[p], pixels[p + 1], pixels[p + 2]]);
    }
    const K = Math.min(k, samples.length);
    const centers = [samples[0].slice()];
    while (centers.length < K) {
      let bestIdx = 0, bestD = -1;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        let minD = 1e9;
        for (let c = 0; c < centers.length; c++) {
          const d = (s[0] - centers[c][0]) ** 2 + (s[1] - centers[c][1]) ** 2 + (s[2] - centers[c][2]) ** 2;
          if (d < minD) minD = d;
        }
        if (minD > bestD) { bestD = minD; bestIdx = i; }
      }
      centers.push(samples[bestIdx].slice());
    }
    for (let iter = 0; iter < 12; iter++) {
      const sum = Array.from({ length: K }, () => [0, 0, 0, 0]);
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        let bi = 0, bd = 1e9;
        for (let c = 0; c < K; c++) {
          const d = (s[0] - centers[c][0]) ** 2 + (s[1] - centers[c][1]) ** 2 + (s[2] - centers[c][2]) ** 2;
          if (d < bd) { bd = d; bi = c; }
        }
        sum[bi][0] += s[0]; sum[bi][1] += s[1]; sum[bi][2] += s[2]; sum[bi][3]++;
      }
      for (let c = 0; c < K; c++) {
        if (sum[c][3] > 0) {
          centers[c][0] = sum[c][0] / sum[c][3];
          centers[c][1] = sum[c][1] / sum[c][3];
          centers[c][2] = sum[c][2] / sum[c][3];
        }
      }
    }
    return centers.map(c => ({ r: Math.round(c[0]), g: Math.round(c[1]), b: Math.round(c[2]) }));
  }

  function traceMaskContours(mask, w, h) {
    const outMap = new Map();
    const addEdge = (x1, y1, x2, y2) => {
      const key = y1 * 4096 + x1;
      let arr = outMap.get(key);
      if (!arr) { arr = []; outMap.set(key, arr); }
      arr.push({ x2, y2, used: false });
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        if (y === 0 || !mask[(y - 1) * w + x]) addEdge(x, y, x + 1, y);
        if (x === w - 1 || !mask[y * w + (x + 1)]) addEdge(x + 1, y, x + 1, y + 1);
        if (y === h - 1 || !mask[(y + 1) * w + x]) addEdge(x + 1, y + 1, x, y + 1);
        if (x === 0 || !mask[y * w + (x - 1)]) addEdge(x, y + 1, x, y);
      }
    }

    const loops = [];
    for (const [startKey, edges] of outMap.entries()) {
      for (const e of edges) {
        if (e.used) continue;
        const pts = [];
        let curKey = startKey;
        let curEdge = e;
        let guard = 0;
        while (curEdge && !curEdge.used && guard++ < 350000) {
          curEdge.used = true;
          const x1 = curKey % 4096, y1 = Math.floor(curKey / 4096);
          pts.push({ x: x1, y: y1 });
          const nx = curEdge.x2, ny = curEdge.y2;
          const nextKey = ny * 4096 + nx;
          if (nextKey === startKey) break;
          const nextEdges = outMap.get(nextKey);
          curEdge = nextEdges ? nextEdges.find(ne => !ne.used) : null;
          curKey = nextKey;
        }
        if (pts.length >= 4) loops.push(pts);
      }
    }
    return loops;
  }

  function polySignedArea(pts) {
    let a = 0;
    for (let i = 0, n = pts.length; i < n; i++) {
      const p1 = pts[i], p2 = pts[(i + 1) % n];
      a += p1.x * p2.y - p2.x * p1.y;
    }
    return a * 0.5;
  }

  function pointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi + 1e-9) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function removeCollinear(pts) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
      if ((b.x - a.x) * (c.y - b.y) !== (b.y - a.y) * (c.x - b.x)) out.push(b);
    }
    return out.length >= 3 ? out : pts;
  }

  // تنعيم الدرج البكسلي المقيد (Sub-pixel Relaxation) قبل قياس الزوايا
  function relaxClosedContour(pts, passes) {
    let cur = pts.map(p => ({ x: p.x, y: p.y }));
    const orig = pts;
    const n = cur.length;
    if (n < 5) return cur;
    for (let pass = 0; pass < passes; pass++) {
      const next = new Array(n);
      for (let i = 0; i < n; i++) {
        const p = cur[(i - 1 + n) % n];
        const c = cur[i];
        const q = cur[(i + 1) % n];
        let nx = c.x * 0.5 + (p.x + q.x) * 0.25;
        let ny = c.y * 0.5 + (p.y + q.y) * 0.25;
        // تقييد الإزاحة القصوى بنصف بكسل حتى لا تنكمش الخطوط الرفيعة
        const dx = nx - orig[i].x, dy = ny - orig[i].y;
        const d = Math.hypot(dx, dy);
        if (d > 0.48) {
          nx = orig[i].x + (dx / d) * 0.48;
          ny = orig[i].y + (dy / d) * 0.48;
        }
        next[i] = { x: nx, y: ny };
      }
      cur = next;
    }
    return cur;
  }

  function rdpOpen(pts, eps) {
    if (pts.length <= 2) return pts;
    const a = pts[0], b = pts[pts.length - 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let maxD = -1, idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      let d;
      if (len2 === 0) d = Math.hypot(p.x - a.x, p.y - a.y);
      else {
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
        d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
      const left = rdpOpen(pts.slice(0, idx + 1), eps);
      const right = rdpOpen(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [a, b];
  }

  function simplifyClosed(rawPts, eps, smoothLvl) {
    const clean = removeCollinear(rawPts);
    if (clean.length <= 4) return clean;
    const relaxed = relaxClosedContour(clean, Math.min(4, Math.max(1, Math.round(smoothLvl * 0.45))));
    let farIdx = 1, maxD = -1;
    const p0 = relaxed[0];
    for (let i = 1; i < relaxed.length; i++) {
      const d = (relaxed[i].x - p0.x) ** 2 + (relaxed[i].y - p0.y) ** 2;
      if (d > maxD) { maxD = d; farIdx = i; }
    }
    const h1 = rdpOpen(relaxed.slice(0, farIdx + 1), eps);
    const h2 = rdpOpen(relaxed.slice(farIdx).concat([p0]), eps);
    const res = h1.slice(0, -1).concat(h2.slice(0, -1));
    return res.length >= 3 ? res : relaxed;
  }

  function polyToSmoothPath(pts, ox = 0, oy = 0) {
    const n = pts.length;
    if (n < 3) return '';
    const f = v => (Math.round(v * 100) / 100);
    const mid = (a, b) => ({ x: (a.x + b.x) * 0.5 - ox, y: (a.y + b.y) * 0.5 - oy });
    const m0 = mid(pts[n - 1], pts[0]);
    let d = `M${f(m0.x)} ${f(m0.y)}`;

    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const mNext = mid(curr, next);

      const v1x = curr.x - prev.x, v1y = curr.y - prev.y;
      const v2x = next.x - curr.x, v2y = next.y - curr.y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      const cosA = (l1 > 0 && l2 > 0) ? ((v1x * v2x + v1y * v2y) / (l1 * l2)) : 1;

      if (cosA < 0.42) {
        d += `L${f(curr.x - ox)} ${f(curr.y - oy)}L${f(mNext.x)} ${f(mNext.y)}`;
      } else {
        d += `Q${f(curr.x - ox)} ${f(curr.y - oy)} ${f(mNext.x)} ${f(mNext.y)}`;
      }
    }
    return d + 'Z';
  }

  function runImageTrace() {
    if (!st.srcCanvas) return;
    const w = st.srcCanvas.width, h = st.srcCanvas.height;
    const data = st.srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const total = w * h;
    const rmBg = rmBgChk.checked;
    const bgTol = Number(tolSlider.value) * 1.75;
    const numColors = Number(colSlider.value);
    const smoothLvl = Number(smSlider.value);
    const eps = 0.45 + smoothLvl * 0.24;

    // 1) تحديد بكسلات التصميم غير الخلفية مع عزل البكسلات الداخلية النقية للتجميع اللوني
    const coreIndices = [];
    const fgIndices = [];
    const isFg = new Uint8Array(total);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const k = i * 4;
        if (data[k + 3] < 115) continue;
        if (rmBg) {
          const dist = Math.hypot(data[k] - st.bgColor.r, data[k + 1] - st.bgColor.g, data[k + 2] - st.bgColor.b);
          if (dist <= bgTol) continue;
          if (dist > bgTol * 1.45 && data[k + 3] > 235) coreIndices.push(i);
        } else if (data[k + 3] > 235) {
          coreIndices.push(i);
        }
        isFg[i] = 1;
        fgIndices.push(i);
      }
    }

    if (fgIndices.length < 12) {
      statsEl.style.display = 'block';
      statsEl.textContent = 'لم يتم اكتشاف عناصر — قلّل تسامح الخلفية أو اختر لون خلفية آخر';
      btnApply.disabled = true;
      return;
    }

    // 2) تجميع الألوان من البكسلات الداخلية النقية لمنع هالات الحواف الممزوجة
    const sampleSource = coreIndices.length >= 24 ? coreIndices : fgIndices;
    const palette = quantizeColors(data, sampleSource, numColors);
    const labelMap = new Int8Array(total).fill(-1);
    for (let idx = 0; idx < fgIndices.length; idx++) {
      const i = fgIndices[idx], k = i * 4;
      let bi = 0, bd = 1e9;
      for (let c = 0; c < palette.length; c++) {
        const p = palette[c];
        const d = (data[k] - p.r) ** 2 + (data[k + 1] - p.g) ** 2 + (data[k + 2] - p.b) ** 2;
        if (d < bd) { bd = d; bi = c; }
      }
      labelMap[i] = bi;
    }

    // تنظيف النقاط المعزولة (1 بكسل) لتقليل الضوضاء
    const cleanedMap = new Int8Array(labelMap);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const cur = labelMap[i];
        if (cur === -1) continue;
        const n1 = labelMap[i - 1], n2 = labelMap[i + 1], n3 = labelMap[i - w], n4 = labelMap[i + w];
        if (n1 !== cur && n2 !== cur && n3 !== cur && n4 !== cur && n1 === n2 && n1 >= 0) {
          cleanedMap[i] = n1;
        }
      }
    }

    // 3) استخراج المسارات المتجهة لكل طبقة لون وربط الثقوب بأشكالها
    const pieces = [];
    const fullPaths = [];
    const minArea = Math.max(8, total * 0.00009);

    for (let c = 0; c < palette.length; c++) {
      const mask = new Uint8Array(total);
      let count = 0;
      for (let i = 0; i < total; i++) {
        if (cleanedMap[i] === c) { mask[i] = 1; count++; }
      }
      if (count < minArea) continue;

      const loops = traceMaskContours(mask, w, h);
      const outers = [];
      const holes = [];

      for (const lp of loops) {
        const area = polySignedArea(lp);
        if (Math.abs(area) < minArea) continue;
        const simp = simplifyClosed(lp, eps, smoothLvl);
        let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        for (const p of simp) {
          if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
        }
        const obj = { pts: simp, area, minX, minY, maxX, maxY, holes: [] };
        if (area > 0) outers.push(obj);
        else holes.push(obj);
      }

      for (const hObj of holes) {
        let parent = null, bestArea = 1e12;
        const testPt = hObj.pts[0];
        for (const oObj of outers) {
          if (testPt.x < oObj.minX || testPt.x > oObj.maxX || testPt.y < oObj.minY || testPt.y > oObj.maxY) continue;
          if (oObj.area < bestArea && pointInPoly(testPt, oObj.pts)) {
            bestArea = oObj.area;
            parent = oObj;
          }
        }
        if (parent) parent.holes.push(hObj);
      }

      const hex = rgbToHex(palette[c].r, palette[c].g, palette[c].b);

      for (const oObj of outers) {
        const pad = 2;
        const bx = Math.max(0, Math.floor(oObj.minX - pad));
        const by = Math.max(0, Math.floor(oObj.minY - pad));
        const bw = Math.max(2, Math.ceil(oObj.maxX - bx + pad));
        const bh = Math.max(2, Math.ceil(oObj.maxY - by + pad));

        let localD = polyToSmoothPath(oObj.pts, bx, by);
        let globalD = polyToSmoothPath(oObj.pts, 0, 0);
        for (const hObj of oObj.holes) {
          localD += ' ' + polyToSmoothPath(hObj.pts, bx, by);
          globalD += ' ' + polyToSmoothPath(hObj.pts, 0, 0);
        }

        const scaleUp = Math.max(2, Math.min(4, Math.round(900 / Math.max(w, h))));
    const outW = Math.max(2, Math.round(bw * scaleUp));
    const outH = Math.max(2, Math.round(bh * scaleUp));
    const pieceSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bw} ${bh}" width="${outW}" height="${outH}"><path d="${localD}" fill="${hex}" stroke="${hex}" stroke-width="0.75" stroke-linejoin="round" fill-rule="evenodd"/></svg>`;
        fullPaths.push(`<path d="${globalD}" fill="${hex}" fill-rule="evenodd"/>`);
        pieces.push({ svgText: pieceSvg, bx, by, bw, bh, srcW: w, srcH: h, fill: hex, pathD: localD });
      }
    }

    pieces.sort((a, b) => a.bx - b.bx);
    st.pieces = pieces;
    st.fullSvgText = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${fullPaths.join('')}</svg>`;

    const blob = new Blob([st.fullSvgText], { type: 'image/svg+xml;charset=utf-8' });
    const oldUrl = svgImg.dataset.blobUrl;
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const url = URL.createObjectURL(blob);
    svgImg.dataset.blobUrl = url;
    svgImg.src = url;

    statsEl.style.display = 'block';
    statsEl.textContent = `تم التحويل بدقة عالية (${pieces.length} عناصر متجهة)`;
    btnDownload.style.display = pieces.length ? 'inline-flex' : 'none';
    btnApply.disabled = !pieces.length;
  }

  // =========================================================================
  // 2) تفكيك المسارات المركّبة (M/m) مع الحفاظ على كل منحنيات Bézier والأقواس
  // =========================================================================
  function splitPathSubpaths(dAttr) {
    if (!dAttr) return [];
    const tokens = dAttr.match(/([MmZzLlHhVvCcSsQqTtAa])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g);
    if (!tokens) return [];

    const paramCounts = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
    const subpaths = [];
    let curSub = [];
    let curX = 0, curY = 0;
    let subStartX = 0, subStartY = 0;
    let cmd = '';
    let i = 0;

    const isCmd = (tok) => /^[A-Za-z]$/.test(tok);

    while (i < tokens.length) {
      if (isCmd(tokens[i])) {
        cmd = tokens[i++];
      }
      const upper = cmd.toUpperCase();
      const rel = cmd !== upper;
      const need = paramCounts[upper];
      if (need === undefined) break;

      if (upper === 'Z') {
        curX = subStartX;
        curY = subStartY;
        curSub.push('Z');
        cmd = '';
        continue;
      }

      if (i + need > tokens.length) break;
      const nums = [];
      for (let k = 0; k < need; k++) {
        if (isCmd(tokens[i])) break;
        nums.push(parseFloat(tokens[i++]));
      }
      if (nums.length < need) break;

      if (upper === 'M') {
        if (curSub.length) {
          subpaths.push(curSub.join(' '));
          curSub = [];
        }
        curX = rel ? curX + nums[0] : nums[0];
        curY = rel ? curY + nums[1] : nums[1];
        subStartX = curX;
        subStartY = curY;
        curSub.push(`M ${curX} ${curY}`);
        // الأزواج اللاحقة بعد M/m تُعامل كـ L/l ضمنياً حسب مواصفات W3C SVG
        cmd = rel ? 'l' : 'L';
      } else if (upper === 'L') {
        curX = rel ? curX + nums[0] : nums[0];
        curY = rel ? curY + nums[1] : nums[1];
        curSub.push(`${cmd} ${nums[0]} ${nums[1]}`);
      } else if (upper === 'H') {
        curX = rel ? curX + nums[0] : nums[0];
        curSub.push(`${cmd} ${nums[0]}`);
      } else if (upper === 'V') {
        curY = rel ? curY + nums[0] : nums[0];
        curSub.push(`${cmd} ${nums[0]}`);
      } else if (upper === 'C') {
        curX = rel ? curX + nums[4] : nums[4];
        curY = rel ? curY + nums[5] : nums[5];
        curSub.push(`${cmd} ${nums.join(' ')}`);
      } else if (upper === 'S' || upper === 'Q') {
        curX = rel ? curX + nums[2] : nums[2];
        curY = rel ? curY + nums[3] : nums[3];
        curSub.push(`${cmd} ${nums.join(' ')}`);
      } else if (upper === 'T') {
        curX = rel ? curX + nums[0] : nums[0];
        curY = rel ? curY + nums[1] : nums[1];
        curSub.push(`${cmd} ${nums.join(' ')}`);
      } else if (upper === 'A') {
        curX = rel ? curX + nums[5] : nums[5];
        curY = rel ? curY + nums[6] : nums[6];
        curSub.push(`${cmd} ${nums.join(' ')}`);
      }
    }

    if (curSub.length) subpaths.push(curSub.join(' '));
    return subpaths;
  }

  function samplePathPolygon(pathEl, samples = 28) {
    try {
      const totalLen = pathEl.getTotalLength();
      if (!totalLen || !isFinite(totalLen)) return [];
      const pts = [];
      for (let i = 0; i < samples; i++) {
        const pt = pathEl.getPointAtLength((totalLen * i) / samples);
        pts.push({ x: pt.x, y: pt.y });
      }
      return pts;
    } catch (e) {
      return [];
    }
  }

  function resolveUseElements(cloneRoot) {
    const uses = Array.from(cloneRoot.querySelectorAll('use'));
    for (const u of uses) {
      const href = u.getAttribute('href') || u.getAttribute('xlink:href') || '';
      if (!href.startsWith('#')) continue;
      const target = cloneRoot.querySelector(href);
      if (!target) continue;
      const cloned = target.cloneNode(true);
      cloned.removeAttribute('id');
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const ux = parseFloat(u.getAttribute('x')) || 0;
      const uy = parseFloat(u.getAttribute('y')) || 0;
      const utf = u.getAttribute('transform') || '';
      const tfs = [];
      if (utf) tfs.push(utf);
      if (ux || uy) tfs.push(`translate(${ux} ${uy})`);
      if (tfs.length) g.setAttribute('transform', tfs.join(' '));
      for (const attr of ['fill', 'stroke', 'stroke-width', 'opacity', 'style', 'class', 'fill-rule']) {
        const val = u.getAttribute(attr);
        if (val) g.setAttribute(attr, val);
      }
      g.appendChild(cloned);
      u.replaceWith(g);
    }
  }

  // =========================================================================
  // 3) استيراد ملف SVG وتقسيمه بدقة 1:1 (CTM + CSS + Compound Subpaths)
  // =========================================================================
  function parseClientSvg(svgRaw) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgRaw, 'image/svg+xml');
    const root = doc.querySelector('svg');
    if (!root) {
      if (typeof toast === 'function') toast('ملف SVG غير صالح');
      return;
    }

    let vb = root.getAttribute('viewBox');
    let vx = 0, vy = 0;
    let vw = parseFloat(root.getAttribute('width')) || 512;
    let vh = parseFloat(root.getAttribute('height')) || 512;
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        [vx, vy, vw, vh] = parts;
      }
    }

    // حاوية قياس بأبعاد viewBox الحقيقية لضمان دقة CTM و getComputedStyle
    const probe = document.createElement('div');
    probe.style.cssText = `position:fixed;left:-12000px;top:-12000px;width:${vw}px;height:${vh}px;overflow:visible;opacity:0;pointer-events:none;`;
    const cloneRoot = root.cloneNode(true);
    cloneRoot.setAttribute('width', vw);
    cloneRoot.setAttribute('height', vh);
    cloneRoot.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
    probe.appendChild(cloneRoot);
    document.body.appendChild(probe);

    resolveUseElements(cloneRoot);

    // جمع جميع تعريفات <defs> و <style> في كامل الملف
    const sharedBlocks = [];
    cloneRoot.querySelectorAll('defs, style').forEach(node => {
      if (node.tagName.toLowerCase() === 'style' && node.closest('defs')) return;
      sharedBlocks.push(node.outerHTML);
    });
    const sharedDefsHtml = sharedBlocks.join('');

    const splitCompound = splitCompoundChk ? splitCompoundChk.checked : true;
    const rawShapes = Array.from(cloneRoot.querySelectorAll('path,rect,circle,ellipse,polygon,polyline'));
    const workItems = [];

    for (const el of rawShapes) {
      if (el.closest('defs,clipPath,mask')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if ((cs.fill === 'none' || cs.fill === 'transparent') && (cs.stroke === 'none' || cs.stroke === 'transparent')) continue;

      const tag = el.tagName.toLowerCase();
      if (tag === 'path' && splitCompound) {
        const subDs = splitPathSubpaths(el.getAttribute('d') || '');
        if (subDs.length > 1) {
          // قياس كل مسار فرعي لتمييز الأشكال الخارجية عن الثقوب الداخلية (مثل فتحة D و e)
          const subInfos = [];
          for (const sd of subDs) {
            const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            tmp.setAttribute('d', sd);
            el.parentNode.insertBefore(tmp, el);
            let bb = null;
            try { bb = tmp.getBBox(); } catch (e) {}
            const poly = samplePathPolygon(tmp, 28);
            tmp.remove();
            if (bb && (bb.width > 0.15 || bb.height > 0.15)) {
              subInfos.push({
                d: sd,
                bbox: bb,
                area: Math.max(0.01, bb.width * bb.height),
                poly,
                holes: []
              });
            }
          }

          // فرز من الأكبر للأصغر لاختبار الاحتواء (Hole Detection)
          subInfos.sort((a, b) => b.area - a.area);
          const outers = [];
          for (const item of subInfos) {
            let parentOuter = null;
            const probePt = item.poly[0] || { x: item.bbox.x + item.bbox.width * 0.5, y: item.bbox.y + item.bbox.height * 0.5 };
            for (let oi = outers.length - 1; oi >= 0; oi--) {
              const cand = outers[oi];
              const b1 = cand.bbox, b2 = item.bbox;
              const boxInside = b2.x >= b1.x - 0.5 && b2.y >= b1.y - 0.5 &&
                                (b2.x + b2.width) <= (b1.x + b1.width + 0.5) &&
                                (b2.y + b2.height) <= (b1.y + b1.height + 0.5);
              if (boxInside && cand.poly.length >= 3 && pointInPoly(probePt, cand.poly)) {
                parentOuter = cand;
                break;
              }
            }
            if (parentOuter) {
              parentOuter.holes.push(item);
            } else {
              outers.push(item);
            }
          }

          for (const outItem of outers) {
            const mergedD = [outItem.d, ...outItem.holes.map(h => h.d)].join(' ');
            const cloneEl = el.cloneNode(false);
            cloneEl.setAttribute('d', mergedD);
            if (outItem.holes.length > 0 && !cloneEl.getAttribute('fill-rule')) {
              cloneEl.setAttribute('fill-rule', 'evenodd');
            }
            el.parentNode.insertBefore(cloneEl, el);
            workItems.push({ el: cloneEl, temp: true });
          }
          continue;
        }
      }

      workItems.push({ el, temp: false });
    }

    const pieces = [];
    const rctm = cloneRoot.getCTM();

    for (const item of workItems) {
      const el = item.el;
      let bbox;
      try { bbox = el.getBBox(); } catch (e) { if (item.temp) el.remove(); continue; }
      if (!bbox || (bbox.width < 0.25 && bbox.height < 0.25)) { if (item.temp) el.remove(); continue; }

      const cs = getComputedStyle(el);
      const strokeW = (cs.stroke && cs.stroke !== 'none') ? (parseFloat(cs.strokeWidth) || 0) : 0;

      // تغليف العنصر بجميع تحويلات وخصائص المجموعات الأبوية
      let wrapped = el.outerHTML;
      let p = el.parentElement;
      const inheritedAttrs = ['transform', 'fill', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'style', 'class'];
      while (p && p !== cloneRoot) {
        const attrs = [];
        for (const aName of inheritedAttrs) {
          const val = p.getAttribute(aName);
          if (val) attrs.push(`${aName}="${val.replace(/"/g, '&quot;')}"`);
        }
        if (attrs.length) wrapped = `<g ${attrs.join(' ')}>${wrapped}</g>`;
        p = p.parentElement;
      }

      // إسقاط الزوايا الأربعة عبر CTM لحساب الإحداثيات الفعلية بدقة الكسر العشري
      let minX = bbox.x, minY = bbox.y, maxX = bbox.x + bbox.width, maxY = bbox.y + bbox.height;
      try {
        const ctm = el.getCTM();
        if (ctm && rctm) {
          const m = rctm.inverse().multiply(ctm);
          const corners = [
            [bbox.x, bbox.y],
            [bbox.x + bbox.width, bbox.y],
            [bbox.x + bbox.width, bbox.y + bbox.height],
            [bbox.x, bbox.y + bbox.height]
          ].map(([x, y]) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }));
          minX = Math.min(...corners.map(pt => pt.x));
          maxX = Math.max(...corners.map(pt => pt.x));
          minY = Math.min(...corners.map(pt => pt.y));
          maxY = Math.max(...corners.map(pt => pt.y));
        }
      } catch (e) {}

      // هامش أمان يشمل سماكة الحد (Stroke) لمنع قصّ الحواف
      const pad = Math.max(1.5, strokeW * 0.85, Math.max(vw, vh) * 0.004);
      const bx = minX - pad;
      const by = minY - pad;
      const bw = Math.max(1, (maxX - minX) + pad * 2);
      const bh = Math.max(1, (maxY - minY) + pad * 2);
      const scaleOut = Math.max(1, 520 / Math.max(bw, bh));
      const outW = Math.max(4, Math.round(bw * scaleOut));
      const outH = Math.max(4, Math.round(bh * scaleOut));

      const pieceSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bx} ${by} ${bw} ${bh}" width="${outW}" height="${outH}">${sharedDefsHtml}${wrapped}</svg>`;
      pieces.push({
        svgText: pieceSvg,
        bx: bx - vx,
        by: by - vy,
        bw,
        bh,
        srcW: vw,
        srcH: vh,
        fill: (cs.fill && cs.fill !== 'none') ? cs.fill : (cs.stroke || '#000000'),
        pathD: el.tagName.toLowerCase() === 'path' ? (el.getAttribute('d') || '') : ''
      });

      if (item.temp) el.remove();
    }

    document.body.removeChild(probe);

    pieces.sort((a, b) => a.bx - b.bx);
    st.pieces = pieces;
    st.fullSvgText = svgRaw;

    const blob = new Blob([svgRaw], { type: 'image/svg+xml;charset=utf-8' });
    const oldUrl = svgImg.dataset.blobUrl;
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const url = URL.createObjectURL(blob);
    svgImg.dataset.blobUrl = url;
    svgImg.src = url;

    prevWrap.style.display = 'flex';
    svgOpts.style.display = 'flex';
    traceOpts.style.display = 'none';
    tabOrig.style.display = 'none';
    setViewTab('svg');
    statsEl.style.display = 'block';
    statsEl.textContent = `ملف SVG جاهز — تم عزل ${pieces.length} عنصر متجه بدقة 1:1`;
    btnDownload.style.display = 'none';
    btnApply.disabled = !pieces.length;
  }

  // أحداث التحكم
  let traceTimer = null;
  function scheduleTrace() {
    clearTimeout(traceTimer);
    traceTimer = setTimeout(runImageTrace, 70);
  }

  colSlider.oninput = () => { colVal.textContent = colSlider.value; scheduleTrace(); };
  smSlider.oninput = () => { smVal.textContent = smSlider.value; scheduleTrace(); };
  tolSlider.oninput = () => { tolVal.textContent = tolSlider.value; scheduleTrace(); };
  rmBgChk.onchange = () => scheduleTrace();
  splitCompoundChk.onchange = () => {
    if (st.sourceType === 'svg' && st.rawSvgText) parseClientSvg(st.rawSvgText);
  };

  tabSvg.onclick = () => setViewTab('svg');
  tabOrig.onclick = () => setViewTab('orig');

  origCanvas.addEventListener('pointerup', (e) => {
    if (!st.srcCanvas) return;
    const rect = origCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(st.srcCanvas.width - 1, Math.floor((e.clientX - rect.left) * (st.srcCanvas.width / rect.width))));
    const y = Math.max(0, Math.min(st.srcCanvas.height - 1, Math.floor((e.clientY - rect.top) * (st.srcCanvas.height / rect.height))));
    const px = st.srcCanvas.getContext('2d').getImageData(x, y, 1, 1).data;
    st.bgColor = { r: px[0], g: px[1], b: px[2] };
    rmBgChk.checked = true;
    updateBgUI();
    runImageTrace();
    setViewTab('svg');
    if (typeof toast === 'function') toast('تم تحديث لون الخلفية ومعاينة SVG');
  });

  fileInp.onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    st.fileName = f.name.replace(/\.[^/.]+$/, '') || 'logo';

    if (f.type === 'image/svg+xml' || f.name.toLowerCase().endsWith('.svg')) {
      st.sourceType = 'svg';
      const reader = new FileReader();
      reader.onload = () => {
        st.rawSvgText = String(reader.result || '');
        parseClientSvg(st.rawSvgText);
      };
      reader.readAsText(f);
    } else {
      st.sourceType = 'image';
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const maxSide = 920;
        const sc = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const w = Math.max(16, Math.round(img.width * sc));
        const h = Math.max(16, Math.round(img.height * sc));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx2 = c.getContext('2d');
        ctx2.imageSmoothingEnabled = true;
        ctx2.imageSmoothingQuality = 'high';
        ctx2.drawImage(img, 0, 0, w, h);
        st.srcCanvas = c;

        origCanvas.width = w; origCanvas.height = h;
        origCanvas.getContext('2d').drawImage(c, 0, 0);

        const corner = c.getContext('2d').getImageData(1, 1, 1, 1).data;
        if (corner[3] < 40) {
          rmBgChk.checked = false;
        } else {
          st.bgColor = { r: corner[0], g: corner[1], b: corner[2] };
          rmBgChk.checked = true;
        }
        updateBgUI();

        prevWrap.style.display = 'flex';
        svgOpts.style.display = 'none';
        traceOpts.style.display = 'flex';
        tabOrig.style.display = 'inline-flex';
        setViewTab('svg');
        runImageTrace();
        URL.revokeObjectURL(url);
      };
      img.src = url;
    }
    e.target.value = '';
  };

  btnDownload.onclick = () => {
    if (!st.fullSvgText) return;
    const blob = new Blob([st.fullSvgText], { type: 'image/svg+xml;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = st.fileName + '_vector.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    if (typeof toast === 'function') toast('تم حفظ ملف SVG بنجاح');
  };

  function findFreeTrack(startT, dur) {
    for (let tr = 1; tr <= 80; tr++) {
      const busy = S.clips.some(c => c.track === tr && !(startT + dur <= c.start + 0.02 || startT >= c.start + c.dur - 0.02));
      if (!busy) return tr;
    }
    return 1;
  }

  // إسقاط الطبقات المعزولة على التايملاين بمواقعها الدقيقة 1:1
  btnApply.onclick = () => {
    if (!st.pieces.length) return;
    if (typeof pushUndo === "function") pushUndo();

    const srcW = st.pieces[0].srcW;
    const srcH = st.pieces[0].srcH;
    // مقياس ثابت مستقل تماماً عن أبعاد العرض (16:9 أو 9:16 أو 1:1)
    const dispScale = 360 / Math.max(1, srcW, srcH);
    const stageCX = canvas.width / 2;
    const stageCY = canvas.height / 2;
    const startTime = S.time || 0;
    const dur = 6.5;

    let loaded = 0;
    const total = st.pieces.length;

    st.pieces.forEach((p, idx) => {
      const blob = new Blob([p.svgText], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      const tr = findFreeTrack(startTime, dur);

      const offCX = (p.bx + p.bw / 2) - srcW / 2;
      const offCY = (p.by + p.bh / 2) - srcH / 2;

      const clip = {
        id: uid(),
        type: "image",
        name: "SVG_" + (idx + 1),
        track: tr,
        start: startTime,
        dur,
        x: stageCX + offCX * dispScale,
        y: stageCY + offCY * dispScale,
        scale: 1,
        rot: 0,
        opacity: 1,
        code: "",
        _baseW: p.bw * dispScale,
        _baseH: p.bh * dispScale,
        _el: img,
        _savedBlob: blob,
        _svg: {
          svgText: p.svgText,
          fill: p.fill,
          d: p.pathD,
          bw: p.bw,
          bh: p.bh,
          path2d: p.pathD ? new Path2D(p.pathD) : null
        }
      };
      S.clips.push(clip);

      img.onload = () => {
        loaded++;
        if (loaded === total) {
          selectClip(clip.id);
          if (typeof renderTimeline === "function") renderTimeline();
          if (typeof drawFrame === "function") requestAnimationFrame(() => drawFrame(performance.now()));
          if (typeof toast === "function") toast("تمت إضافة " + total + " طبقات SVG بأبعاد ثابتة 100%");
        }
      };
      img.src = url;
    });

    modal.classList.remove("open");
  };

  function openModal() {
    st.pieces = [];
    st.fullSvgText = '';
    st.rawSvgText = '';
    prevWrap.style.display = 'none';
    svgOpts.style.display = 'none';
    traceOpts.style.display = 'none';
    statsEl.style.display = 'none';
    btnDownload.style.display = 'none';
    btnApply.disabled = true;
    modal.classList.add('open');
  }

  const trigger = ensureSvgButton();
  if (trigger) trigger.onclick = openModal;
  document.getElementById('sv-close').onclick = () => modal.classList.remove('open');
  document.getElementById('sv-cancel').onclick = () => modal.classList.remove('open');
  document.getElementById('sv-pick').onclick = () => fileInp.click();

  if (window.lucide) lucide.createIcons();
})();
