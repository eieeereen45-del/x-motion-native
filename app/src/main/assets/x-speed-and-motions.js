(function () {
  'use strict';

  const getS = () => (typeof S !== 'undefined' ? S : window.S);
  const RAW_URLS = [
    'https://raw.githubusercontent.com/kikekreen45-byte/xmotion-keys/refs/heads/main/xmotion',
    'https://raw.githubusercontent.com/kikekreen45-byte/xmotion-keys/refs/heads/main/xmotion.json'
  ];
  const VAULT_KEY = 'x_motion_vault_v1';

  // =========================================================================
  // 1) تسريع وتبطيء الصوت والفيديو (0.25x - 4.0x)
  // =========================================================================
  function getSelected() {
    const st = getS();
    if (!st || !Array.isArray(st.clips) || !st.selectedId) return null;
    return st.clips.find(c => c.id === st.selectedId) || null;
  }

  function applyClipSpeed(clip, newSpeed) {
    if (!clip || (clip.type !== 'audio' && clip.type !== 'video')) return;
    const sp = Math.max(0.25, Math.min(4, Number(newSpeed) || 1));
    const oldSp = Math.max(0.25, Number(clip.speed) || 1);
    if (!clip._baseDur) clip._baseDur = Math.max(0.1, (Number(clip.dur) || 3) * oldSp);

    clip.speed = sp;
    clip.dur = Math.max(0.1, Number((clip._baseDur / sp).toFixed(2)));
    clip._tlCommitted = true;

    if (clip._el && typeof clip._el.playbackRate === 'number') {
      try { clip._el.playbackRate = sp; } catch (e) {}
    }
    if (clip._chroma && clip._chroma.video) {
      try { clip._chroma.video.playbackRate = sp; } catch (e) {}
    }

    const st = getS();
    if (st && clip.start + clip.dur + 1 > st.duration) st.duration = clip.start + clip.dur + 1;
    if (typeof renderTimeline === 'function') renderTimeline();
    if (st && st.playing && clip.type === 'audio' && window.XCoreEngine && window.XCoreEngine.AudioEngine) {
      window.XCoreEngine.AudioEngine.playFrom(st.time || 0);
    }
  }

  function ensureSpeedRow() {
    const insp = document.getElementById('insp-view') || document.querySelector('.inspector-view');
    if (!insp) return;
    let row = document.getElementById('row-speed');
    if (!row) {
      row = document.createElement('div');
      row.id = 'row-speed';
      row.style.cssText = 'display:none;flex-direction:column;gap:5px;';
      row.innerHTML = `
        <div class="prop-row">
          <label>السرعة</label>
          <input type="range" id="p-speed" min="0.25" max="4" step="0.05" value="1">
          <span id="v-speed" style="direction:ltr;">1.00x</span>
        </div>
        <div id="speed-presets" style="display:flex;gap:4px;justify-content:space-between;direction:ltr;">
          ${[0.5, 1, 1.5, 2, 3].map(v =>
            `<button type="button" data-sp="${v}" class="btn sec" style="flex:1;height:24px;padding:0;font-size:10px;justify-content:center;">${v}x</button>`
          ).join('')}
        </div>
      `;
      const volRow = document.getElementById('row-vol') || document.getElementById('row-op');
      if (volRow && volRow.parentNode === insp) volRow.after(row);
      else insp.appendChild(row);

      const sl = row.querySelector('#p-speed');
      const lb = row.querySelector('#v-speed');
      sl.oninput = () => {
        const v = parseFloat(sl.value) || 1;
        lb.textContent = v.toFixed(2) + 'x';
        applyClipSpeed(getSelected(), v);
      };
      row.querySelectorAll('[data-sp]').forEach(btn => {
        btn.onclick = () => {
          const v = parseFloat(btn.dataset.sp) || 1;
          sl.value = v; lb.textContent = v.toFixed(2) + 'x';
          applyClipSpeed(getSelected(), v);
        };
      });
    }
    const c = getSelected();
    const isAV = c && (c.type === 'audio' || c.type === 'video');
    row.style.display = isAV ? 'flex' : 'none';
    if (isAV) {
      const sp = Number(c.speed) || 1;
      const sl = row.querySelector('#p-speed');
      const lb = row.querySelector('#v-speed');
      if (document.activeElement !== sl) sl.value = sp;
      lb.textContent = sp.toFixed(2) + 'x';
    }
  }

  function hookVideoSpeedDraw() {
    if (typeof window.drawFrame !== 'function' || window.drawFrame._speedHooked) return;
    const prev = window.drawFrame;
    const wrapped = function (ts) {
      const st = getS();
      if (st && Array.isArray(st.clips)) {
        const t = st.time || 0;
        for (let i = 0; i < st.clips.length; i++) {
          const c = st.clips[i];
          if (c.type !== 'video') continue;
          const sp = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
          const v = (c._chroma && c._chroma.video) ? c._chroma.video : c._el;
          if (!v || v.tagName !== 'VIDEO') continue;
          if (Math.abs((v.playbackRate || 1) - sp) > 0.01) { try { v.playbackRate = sp; } catch (e) {} }
          if (t >= c.start && t <= c.start + c.dur) {
            const targetT = Math.max(0, (t - c.start) * sp + Number(c.offset || 0));
            const drift = Math.abs((v.currentTime || 0) - targetT);
            if ((!st.playing && drift > 0.06) || (st.playing && drift > 0.28)) {
              try { if (isFinite(v.duration)) v.currentTime = Math.min(v.duration, targetT); } catch (e) {}
            }
          }
        }
      }
      return prev.call(this, ts);
    };
    wrapped._speedHooked = true;
    window.drawFrame = wrapped;
  }

  // =========================================================================
  // 2) ضبط مدة الطبقة مبدئياً بنفس مدة السكريبت
  // =========================================================================
  function detectScriptTiming(code) {
    if (!code || typeof code !== 'string') return null;
    let minS = Infinity, maxE = -Infinity;
    const reRange = /\b(?:at|fade|between)\s*\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)|\b(?:show|TL\.add|TL\.cut)\s*\([^,]+,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/g;
    let m;
    while ((m = reRange.exec(code)) !== null) {
      const s = parseFloat(m[1] !== undefined ? m[1] : m[3]);
      const e = parseFloat(m[2] !== undefined ? m[2] : m[4]);
      if (isFinite(s) && isFinite(e) && e > s) {
        if (s < minS) minS = s;
        if (e > maxE) maxE = e;
      }
    }
    if (isFinite(minS) && isFinite(maxE) && maxE > minS) {
      return { start: minS, dur: Number((maxE - minS).toFixed(2)), hasRange: true };
    }
    const reDur = /(?:(?:const|let|var)\s+(?:dur|duration|totalDur|D)\s*=\s*|\/\/\s*(?:dur|duration)\s*[:=]\s*)(\d+(?:\.\d+)?)/i;
    const dm = reDur.exec(code);
    if (dm) {
      const d = parseFloat(dm[1]);
      if (isFinite(d) && d >= 0.2 && d <= 600) return { start: null, dur: Number(d.toFixed(2)), hasRange: false };
    }
    return null;
  }

  function findClipByRef(clips, ref) {
    const num = parseInt(String(ref).replace('#', ''), 10);
    if (!isNaN(num)) {
      const byNum = clips.find(c => c.num === num);
      if (byNum) return byNum;
    }
    return clips.find(c => c.name === ref || (c.name && c.name.includes(ref))) || null;
  }

  function getVaultItemCode(vid, vname) {
    try {
      if (window.Vault && typeof window.Vault.get === 'function') {
        const it = window.Vault.get(vid || vname);
        if (it && it.code) return it.code;
      }
    } catch (e) {}
    return '';
  }

  function syncScriptDurations() {
    const st = getS();
    if (!st || !Array.isArray(st.clips)) return;
    let changed = false;
    for (let i = 0; i < st.clips.length; i++) {
      const c = st.clips[i];
      const code = c._customCode || c.code || (c._vaultId && getVaultItemCode(c._vaultId, c._vaultName)) || '';
      if (!code || c._autoDurCode === code) continue;
      const timing = detectScriptTiming(code);
      c._autoDurCode = code;
      if (timing && timing.dur > 0.1) {
        c.dur = timing.dur;
        if (timing.hasRange && timing.start !== null && !c._tlCommitted) c.start = timing.start;
        c._tlCommitted = true;
        if (c.start + c.dur + 1 > st.duration) st.duration = c.start + c.dur + 1;
        changed = true;
      }
    }
    try {
      const ksList = JSON.parse(localStorage.getItem('x_key_scripts_v1') || '[]');
      if (Array.isArray(ksList)) {
        ksList.forEach(sc => {
          if (!sc || sc.enabled === false || !sc.code) return;
          const reShow = /\bshow\s*\(\s*['"]?#?([^'",)]+)['"]?\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/g;
          let m;
          while ((m = reShow.exec(sc.code)) !== null) {
            const clip = findClipByRef(st.clips, m[1].trim());
            const s0 = parseFloat(m[2]), e0 = parseFloat(m[3]);
            if (!clip || !isFinite(s0) || !isFinite(e0) || e0 <= s0) continue;
            const sig = `${sc.id}:${s0}:${e0}`;
            if (clip._ksDurSig !== sig) {
              clip.start = s0; clip.dur = Number((e0 - s0).toFixed(2));
              clip._tlCommitted = true; clip._ksDurSig = sig;
              if (e0 + 1 > st.duration) st.duration = e0 + 1;
              changed = true;
            }
          }
        });
      }
    } catch (e) {}
    if (changed && typeof renderTimeline === 'function') renderTimeline();
  }

  // =========================================================================
  // 3) تحميل القطع المدمجة داخل التطبيق فوراً (أوفلاين) + مزامنة جانبية من GitHub للتأثيرات الجديدة
  // =========================================================================
  function compilePiece(it) {
    let fn = null, err = '';
    try { fn = new Function('ctx', 'w', 'h', 'lt', 'p', 'dur', 'props', 'M', it.code); } catch (e) { err = e.message; }
    return Object.assign({}, it, { _fn: fn, _err: err });
  }

  function refreshVaultUI() {
    const activeCat = document.querySelector('#vs-cats .xm-cat-on') || document.querySelector('#vs-cats [data-vcat="all"]');
    if (activeCat) activeCat.click();
  }

  function mergeIntoVault(incoming, defaultGroup, prependNew) {
    if (!Array.isArray(incoming) || !incoming.length) return 0;
    let list = [];
    try {
      const cur = JSON.parse(localStorage.getItem(VAULT_KEY) || '[]');
      if (Array.isArray(cur)) list = cur;
    } catch (e) {}

    let addedOrUpdated = 0;
    const toAdd = [];

    incoming.forEach((x, idx) => {
      if (!x || !x.code) return;
      const item = {
        id: x.id || ('xm_v_' + idx),
        name: String(x.name || ('حركة_' + (idx + 1))).trim(),
        cat: x.cat || 'piece',
        size: x.size || 'full',
        group: String(x.group || defaultGroup).trim(),
        code: x.code
      };
      const exIdx = list.findIndex(o => o && (o.id === item.id || o.name === item.name));
      if (exIdx >= 0) {
        if (list[exIdx].code !== item.code) {
          list[exIdx] = Object.assign({}, list[exIdx], item);
          addedOrUpdated++;
        }
      } else {
        toAdd.push(item);
        addedOrUpdated++;
      }
    });

    if (toAdd.length) {
      list = prependNew ? [...toAdd, ...list] : [...list, ...toAdd];
    }

    if (addedOrUpdated > 0) {
      localStorage.setItem(VAULT_KEY, JSON.stringify(list));
    }

    // مزامنة مصفوفة الخزنة الحية داخل الذاكرة
    const liveArr = (window.Vault && typeof window.Vault.list === 'function') ? window.Vault.list() : null;
    if (Array.isArray(liveArr) && (addedOrUpdated > 0 || liveArr.length < list.length)) {
      liveArr.length = 0;
      list.forEach(it => liveArr.push(compilePiece(it)));
      refreshVaultUI();
    }
    return addedOrUpdated;
  }

  // أ) تهيئة القطع المدمجة داخل التطبيق مباشرة (بدون الحاجة لأي إنترنت)
  function ensureBuiltinVault() {
    if (Array.isArray(window.XM_BUILTIN_VAULT) && window.XM_BUILTIN_VAULT.length) {
      mergeIntoVault(window.XM_BUILTIN_VAULT, 'القطع المدمجة', false);
    }
  }

  // ب) فحص جانبي صامت لـ GitHub في حال إضافة تأثيرات جديدة مستقبلاً
  let syncing = false;
  async function syncRemoteEffectsQuietly() {
    if (syncing || !navigator.onLine) return;
    syncing = true;
    try {
      let incoming = [];
      for (const url of RAW_URLS) {
        try {
          const res = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
          if (res.ok) {
            const parsed = JSON.parse(await res.text());
            if (Array.isArray(parsed) && parsed.length) { incoming = parsed; break; }
          }
        } catch (e) {}
      }
      if (!incoming.length) return;
      const newCount = mergeIntoVault(incoming, 'تأثيرات جديدة', true);
      if (newCount > 0 && typeof toast === 'function') {
        toast('تمت إضافة ' + newCount + ' تأثيرات جديدة للخزنة');
      }
    } catch (e) {}
    finally { syncing = false; }
  }

  // =========================================================================
  // 4) معاينة متحركة للبطاقات الظاهرة داخل الخزنة (24fps)
  // =========================================================================
  let lastAnimTs = 0;
  function animateVisibleVaultCards(ts) {
    requestAnimationFrame(animateVisibleVaultCards);
    const modal = document.getElementById('vault-studio-modal');
    if (!modal || !modal.classList.contains('open')) return;
    const gridView = document.getElementById('vs-grid-view');
    if (!gridView || gridView.style.display === 'none') return;
    if (ts - lastAnimTs < 42) return;
    lastAnimTs = ts;

    const liveArr = (window.Vault && typeof window.Vault.list === 'function') ? window.Vault.list() : null;
    const grid = document.getElementById('vs-grid');
    if (!liveArr || !liveArr.length || !grid) return;

    const gr = grid.getBoundingClientRect();
    const cards = grid.querySelectorAll('.vs-card');
    const sec = (ts * 0.001) % 3.5;
    const p = sec / 3.5;

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const cr = card.getBoundingClientRect();
      if (cr.bottom < gr.top - 20 || cr.top > gr.bottom + 20) continue;
      const cv = card.querySelector('canvas.vs-thumb-cv');
      const nameEl = card.querySelector('.vs-card-name');
      if (!cv || !nameEl) continue;
      const item = liveArr.find(x => x.name === nameEl.textContent.trim());
      if (!item || !item._fn) continue;
      try {
        const g = cv.getContext('2d');
        const cw = cv.width, ch = cv.height;
        const lw = 720, lh = 720;
        const sc = Math.min(cw / lw, ch / lh);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, cw, ch);
        g.fillStyle = '#090D0E';
        g.fillRect(0, 0, cw, ch);
        g.save();
        g.setTransform(sc, 0, 0, sc, (cw - lw * sc) / 2, (ch - lh * sc) / 2);
        item._fn(g, lw, lh, sec, p, 3.5, {}, window.M);
        g.restore();
      } catch (e) {}
    }
  }

  // حقن المدمج فوراً عند تحميل الصفحة
  ensureBuiltinVault();

  setTimeout(() => {
    ensureBuiltinVault();
    hookVideoSpeedDraw();
    ensureSpeedRow();
    requestAnimationFrame(animateVisibleVaultCards);
  }, 240);

  // فحص جانبي مؤجل لـ GitHub بعد استقرار التطبيق (لا يؤثر على الإقلاع)
  setTimeout(syncRemoteEffectsQuietly, 2500);
  window.addEventListener('online', syncRemoteEffectsQuietly);

  setInterval(() => {
    if (window.__xmEditingActive || (window.S && window.S.playing)) return;
    ensureSpeedRow();
    syncScriptDurations();
  }, 2500);

  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#btn-vault-studio')) {
      ensureBuiltinVault();
      setTimeout(syncRemoteEffectsQuietly, 300);
    }
    setTimeout(() => { ensureSpeedRow(); syncScriptDurations(); }, 60);
  }, true);

  window.XSpeedAndMotions = { applyClipSpeed, detectScriptTiming, ensureBuiltinVault, syncRemoteEffectsQuietly };
})();
