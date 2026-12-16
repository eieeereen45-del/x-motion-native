/* === XCoreEngine v1.0 — Production Media, Memory, Audio, Export & .x$ Architecture === */
(function () {
  'use strict';

  const getS = () => (typeof S !== 'undefined' ? S : window.S);

  // =========================================================================
  // 1) مخزن الوسائط المنفصل (Content-Addressed Asset Store) لتحمل 100MB+ بلا لاق
  // =========================================================================
  const AssetStore = (() => {
    const DB = 'x_core_assets_v1';
    const STORE = 'blobs';
    let dbPromise = null;

    function open() {
      if (!dbPromise) {
        dbPromise = new Promise((res, rej) => {
          const r = indexedDB.open(DB, 1);
          r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
      }
      return dbPromise;
    }

    return {
      async put(id, blob) {
        if (!id || !blob) return;
        const db = await open();
        return new Promise((res, rej) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(blob, id);
          tx.oncomplete = () => res(true);
          tx.onerror = () => rej(tx.error);
        });
      },
      async get(id) {
        if (!id) return null;
        const db = await open();
        return new Promise((res, rej) => {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).get(id);
          req.onsuccess = () => res(req.result || null);
          req.onerror = () => rej(req.error);
        });
      }
    };
  })();

  // =========================================================================
  // 2) مدير الذاكرة بنافذة الزمن (Time-Window Culling) — يحافظ على 60fps مع 100MB
  // =========================================================================
  const MemoryManager = {
    WINDOW_BEFORE: 2.0, WINDOW_AFTER: 3.0,

    sweep() {
      const st = getS();
      if (!st || !Array.isArray(st.clips)) return;
      const t = st.time || 0;

      for (let i = 0; i < st.clips.length; i++) {
        const c = st.clips[i];
        const start = Number(c.start) || 0;
        const end = start + (Number(c.dur) || 0);
        const inWindow = (end >= t - this.WINDOW_BEFORE) && (start <= t + this.WINDOW_AFTER);

        // تفريغ لوحة قطعة الخزنة إذا كانت بعيدة عن نافذة الزمن (يحرر عشرات الميجابايت فوراً)
        if (!inWindow && (c._isVault || c._vaultId) && c._el && c._el.tagName === 'CANVAS') {
          c._el.width = 1;
          c._el.height = 1;
          c._el = null;
          c._vctx = null;
          c._lastT = -999;
        }

        // ترقية الصور الظاهرة في النافذة إلى GPU ImageBitmap بحجم المعاينة
        if (inWindow && c.type === 'image' && !c._isVault && !c._svg && !c._bmpReady && !c._bmpBusy && c._el instanceof HTMLImageElement) {
          if (c._el.complete && c._el.naturalWidth > 0 && typeof createImageBitmap === 'function') {
            c._bmpBusy = true;
            const maxDim = 1080;
            const sc = Math.min(1, maxDim / Math.max(c._el.naturalWidth, c._el.naturalHeight));
            const opts = sc < 1 ? { resizeWidth: Math.round(c._el.naturalWidth * sc), resizeHeight: Math.round(c._el.naturalHeight * sc), resizeQuality: 'medium' } : undefined;
            createImageBitmap(c._el, opts).then(bmp => {
              c._origEl = c._el;
              c._el = bmp;
              c._bmpReady = true;
            }).catch(() => {}).finally(() => { c._bmpBusy = false; });
          }
        }

        // فك تشفير الصوت مسبقاً قبل وصول المؤشر إليه
        if (inWindow && c.type === 'audio' && !c._audioBuf && !c._decAudio) {
          AudioEngine.decode(c);
        }

        // إيقاف أي فيديو خارج نطاق الزمن لتفادي استهلاك فك التشفير العتادي
        if (!inWindow && c.type === 'video' && c._el && !c._el.paused) {
          try { c._el.pause(); } catch (e) {}
        }
      }
    }
  };

  setInterval(() => MemoryManager.sweep(), 700);

  // =========================================================================
  // 3) محرك الصوت المستقل (Web Audio Buffer Engine — صفر لاق مع تعدد المسارات)
  // =========================================================================
  const AudioEngine = (() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ac = null, master = null;
    const playingNodes = new Set();

    function ensureCtx() {
      if (!ac || ac.state === 'closed') {
        ac = new AC({ latencyHint: 'interactive' });
        master = ac.createGain();
        master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }

    async function decode(clip) {
      if (!clip || clip.type !== 'audio' || clip._audioBuf || clip._decAudio) return clip && clip._audioBuf;
      clip._decAudio = true;
      try {
        let ab = null;
        if (clip._savedBlob) ab = await clip._savedBlob.arrayBuffer();
        else if (clip._el && clip._el.src) ab = await (await fetch(clip._el.src)).arrayBuffer();
        if (ab) {
          clip._audioBuf = await ensureCtx().decodeAudioData(ab);
          if (clip._el) {
            try { clip._el.pause(); clip._el.muted = true; clip._el.play = () => Promise.resolve(); } catch (e) {}
          }
          // حفظ النسخة الثنائية مرة واحدة في المخزن المنفصل
          if (clip._savedBlob) AssetStore.put('aud_' + clip.id, clip._savedBlob).catch(() => {});
        }
      } catch (e) {} finally { clip._decAudio = false; }
      return clip._audioBuf;
    }

    function stop() {
      playingNodes.forEach(n => { try { n.stop(); n.disconnect(); } catch (e) {} });
      playingNodes.clear();
    }

    async function playFrom(sec) {
      stop();
      const st = getS();
      if (!st || !Array.isArray(st.clips)) return;
      const ctx = ensureCtx();
      const now = ctx.currentTime;
      const audios = st.clips.filter(c => c.type === 'audio' && !c.muted);
      await Promise.all(audios.map(decode));
      for (const c of audios) {
        if (!c._audioBuf) continue;
        const cs = Number(c.start) || 0;
        const cd = Number(c.dur) || c._audioBuf.duration;
        if (cs + cd <= sec) continue;
        const src = ctx.createBufferSource();
        src.buffer = c._audioBuf;
        const g = ctx.createGain();
        g.gain.value = typeof c.volume === 'number' ? c.volume : 1;
        src.connect(g); g.connect(master);
        const sp = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
        src.playbackRate.value = sp;
        const off = Number(c.offset || c.inPoint || 0);
        if (cs >= sec) {
          const w = now + (cs - sec);
          src.start(w, off);
          src.stop(w + cd);
        } else {
          const rem = Math.max(0.01, cd - (sec - cs));
          const bOff = off + (sec - cs) * sp;
          if (bOff < c._audioBuf.duration) { src.start(now, bOff); src.stop(now + rem); }
        }
        playingNodes.add(src);
        src.onended = () => playingNodes.delete(src);
      }
    }

    async function renderOfflineMix(clips, totalDur, sr = 48000) {
      const audios = clips.filter(c => c.type === 'audio' && !c.muted);
      if (!audios.length) return null;
      await Promise.all(audios.map(decode));
      const offline = new OfflineAudioContext(2, Math.ceil(totalDur * sr), sr);
      for (const c of audios) {
        if (!c._audioBuf) continue;
        const src = offline.createBufferSource(); src.buffer = c._audioBuf;
        const g = offline.createGain(); g.gain.value = typeof c.volume === 'number' ? c.volume : 1;
        src.connect(g); g.connect(offline.destination);
        const sp = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
        src.playbackRate.value = sp;
        const cs0 = Math.max(0, Number(c.start) || 0);
        const cd0 = Number(c.dur) || (c._audioBuf.duration / sp);
        src.start(cs0, Number(c.offset || 0));
        src.stop(cs0 + cd0);
      }
      return await offline.startRendering();
    }

    return { decode, stop, playFrom, renderOfflineMix };
  })();

  // =========================================================================
  // 4) إيقاف الفيديو والصوت فوراً عند لمس/تحريك منطقة الطبقات
  // =========================================================================
  function pauseAllNow() {
    const st = getS();
    if (!st || !st.playing) return;
    st.playing = false;
    st.lastTs = 0;
    AudioEngine.stop();
    if (Array.isArray(st.clips)) {
      for (let i = 0; i < st.clips.length; i++) {
        const c = st.clips[i];
        if ((c.type === 'video' || c.type === 'audio') && c._el && !c._el.paused) {
          try { c._el.pause(); } catch (e) {}
        }
      }
    }
    if (typeof updatePlayIcon === 'function') { try { updatePlayIcon(); } catch (e) {} }
  }

  const TL_SEL = '.timeline-wrap, .tl-scroll, .tl-content, .tl-track, .tl-clip, .tl-ruler-bar';
  const onTouchTL = (e) => { if (e.target && e.target.closest && e.target.closest(TL_SEL)) pauseAllNow(); };
  document.addEventListener('pointerdown', onTouchTL, { capture: true, passive: true });
  document.addEventListener('touchstart', onTouchTL, { capture: true, passive: true });

  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#btn-play-main')) {
      setTimeout(() => {
        const st = getS();
        if (!st) return;
        if (st.playing) AudioEngine.playFrom(st.time || 0);
        else AudioEngine.stop();
      }, 15);
    }
  }, true);

  // تجميع renderTimeline في إطار واحد (منع تجميد DOM أثناء السحب)
  setTimeout(() => {
    if (typeof window.renderTimeline === 'function' && !window.renderTimeline._xcore) {
      const orig = window.renderTimeline;
      let queued = false;
      const fn = function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; orig(); });
      };
      fn._xcore = true;
      window.renderTimeline = fn;
    }
  }, 150);

  // =========================================================================
  // 5) الحفظ الثنائي المقسّم + التصدير العتادي Offline 60fps + صيغة .x$
  // =========================================================================
  async function saveU8Native(folder, fileName, u8) {
    if (window.Native && typeof Native.saveBase64Chunk === 'function') {
      const CHUNK = 196608;
      let savedPath = '';
      for (let off = 0; off < u8.length; off += CHUNK) {
        const sl = u8.subarray(off, Math.min(u8.length, off + CHUNK));
        let bin = '';
        for (let i = 0; i < sl.length; i++) bin += String.fromCharCode(sl[i]);
        savedPath = Native.saveBase64Chunk(folder, fileName, btoa(bin), off > 0);
        if (!savedPath) throw new Error('فشل الحفظ على الجهاز');
      }
      if (typeof Native.scanSavedFile === 'function') Native.scanSavedFile(savedPath);
      return savedPath;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([u8])); a.download = fileName; a.click();
    return fileName;
  }

  async function exportMP4({ fps = 60, bitrate = 10000000, onProgress } = {}) {
    const st = getS();
    const cvs = document.getElementById('stage-canvas') || document.querySelector('canvas');
    if (!st || !Array.isArray(st.clips) || !st.clips.length || !cvs) throw new Error('لا توجد طبقات للتصدير');
    if (typeof VideoEncoder === 'undefined' || typeof Mp4Muxer === 'undefined') throw new Error('WebCodecs غير مدعوم على هذا WebView');

    const totalDur = Math.max(1, ...st.clips.map(c => (Number(c.start) || 0) + (Number(c.dur) || 0)));
    const totalFrames = Math.ceil(totalDur * fps);
    const W = cvs.width - (cvs.width % 2), H = cvs.height - (cvs.height % 2);

    const audioMix = await AudioEngine.renderOfflineMix(st.clips, totalDur, 48000);
    const hasAudio = !!audioMix && typeof AudioEncoder !== 'undefined';

    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: W, height: H },
      audio: hasAudio ? { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 } : undefined,
      fastStart: 'in-memory'
    });

    const vEnc = new VideoEncoder({ output: (ch, m) => muxer.addVideoChunk(ch, m), error: e => console.error(e) });
    vEnc.configure({ codec: 'avc1.640028', width: W, height: H, bitrate, framerate: fps, hardwareAcceleration: 'prefer-hardware' });

    const prevPlaying = st.playing, prevTime = st.time;
    st.playing = false; st.selectedId = null; AudioEngine.stop();

    for (let f = 0; f < totalFrames; f++) {
      st.time = f / fps;
      if (typeof drawFrame === 'function') drawFrame(performance.now());
      const vf = new VideoFrame(cvs, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
      vEnc.encode(vf, { keyFrame: f % (fps * 2) === 0 });
      vf.close();
      if (vEnc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 2));
      if (onProgress && f % 4 === 0) onProgress(Math.round((f / totalFrames) * 88));
    }
    await vEnc.flush(); vEnc.close();

    if (hasAudio) {
      const aEnc = new AudioEncoder({ output: (ch, m) => muxer.addAudioChunk(ch, m), error: e => console.error(e) });
      aEnc.configure({ codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 });
      const L = audioMix.getChannelData(0), R = audioMix.getChannelData(1);
      for (let off = 0; off < audioMix.length; off += 48000) {
        const len = Math.min(48000, audioMix.length - off);
        const planar = new Float32Array(len * 2);
        planar.set(L.subarray(off, off + len), 0);
        planar.set(R.subarray(off, off + len), len);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round((off / 48000) * 1e6), data: planar });
        aEnc.encode(ad); ad.close();
      }
      await aEnc.flush(); aEnc.close();
    }

    muxer.finalize();
    st.time = prevTime; st.playing = prevPlaying;
    const name = 'x_pro_' + Date.now() + '.mp4';
    await saveU8Native('x_motion_exports', name, new Uint8Array(muxer.target.buffer));
    if (onProgress) onProgress(100);
    return name;
  }

  // صيغة مشاركة المشاريع .x$
  const MAGIC = new Uint8Array([0x58, 0x24, 0x50, 0x52, 0x4F, 0x31]);
  const toDU = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = rej; r.readAsDataURL(b); });
  async function gz(str) {
    const raw = new TextEncoder().encode(str);
    if (typeof CompressionStream === 'undefined') return raw;
    const cs = new CompressionStream('gzip'), w = cs.writable.getWriter();
    w.write(raw); w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }
  async function ungz(u8) {
    if (typeof DecompressionStream === 'undefined') return new TextDecoder().decode(u8);
    const ds = new DecompressionStream('gzip'), w = ds.writable.getWriter();
    w.write(u8); w.close();
    return await new Response(ds.readable).text();
  }

  async function exportXDollar(name = 'xmotion_project') {
    const st = getS();
    if (!st || !Array.isArray(st.clips) || !st.clips.length) throw new Error('المشروع فارغ');
    const assets = {}, clips = [];
    for (const c of st.clips) {
      const cp = { ...c };
      delete cp._el; delete cp._origEl; delete cp._vctx; delete cp._audioBuf; delete cp._fn; delete cp._bmpReady; delete cp._bmpBusy; delete cp._decAudio;
      if (c._savedBlob) { assets['a_' + c.id] = await toDU(c._savedBlob); cp._assetRef = 'a_' + c.id; }
      else if (c._origEl && c._origEl.src && c._origEl.src.startsWith('data:')) { assets['a_' + c.id] = c._origEl.src; cp._assetRef = 'a_' + c.id; }
      delete cp._savedBlob; clips.push(cp);
    }
    const pkg = {
      format: 'x$', version: 1, duration: st.duration || 20, clips, assets,
      vault: JSON.parse(localStorage.getItem('x_motion_vault_v1') || '[]'),
      keyScripts: JSON.parse(localStorage.getItem('x_key_scripts_v1') || '[]')
    };
    const body = await gz(JSON.stringify(pkg));
    const out = new Uint8Array(MAGIC.length + body.length);
    out.set(MAGIC, 0); out.set(body, MAGIC.length);
    const fn = name.replace(/[^\w\u0600-\u06FF-]+/g, '_') + '.x$';
    await saveU8Native('x_motion_projects', fn, out);
    if (typeof toast === 'function') toast('تم حفظ ملف المشروع: ' + fn);
  }

  async function importXDollar(file) {
    const st = getS();
    const u8 = new Uint8Array(await file.arrayBuffer());
    for (let i = 0; i < MAGIC.length; i++) if (u8[i] !== MAGIC[i]) throw new Error('ملف .x$ غير صالح');
    const pkg = JSON.parse(await ungz(u8.subarray(MAGIC.length)));
    if (Array.isArray(pkg.vault)) localStorage.setItem('x_motion_vault_v1', JSON.stringify(pkg.vault));
    if (Array.isArray(pkg.keyScripts)) localStorage.setItem('x_key_scripts_v1', JSON.stringify(pkg.keyScripts)); if (typeof window.XKeyScriptsReload === 'function') window.XKeyScriptsReload();
    const list = [];
    for (const c of (pkg.clips || [])) {
      const cl = { ...c };
      const du = cl._assetRef && pkg.assets ? pkg.assets[cl._assetRef] : null;
      if (du) {
        const bl = await (await fetch(du)).blob();
        cl._savedBlob = bl; const url = URL.createObjectURL(bl);
        if (cl.type === 'image') { const im = new Image(); im.src = url; cl._el = im; }
        else if (cl.type === 'audio') { cl._el = new Audio(url); AudioEngine.decode(cl); }
        else if (cl.type === 'video') { const v = document.createElement('video'); v.src = url; v.muted = true; cl._el = v; }
      }
      if (typeof compileClipCode === 'function') compileClipCode(cl);
      list.push(cl);
    }
    st.clips = list; st.duration = pkg.duration || 20; st.time = 0;
    if (typeof renderTimeline === 'function') renderTimeline();
    if (typeof toast === 'function') toast('تم فتح مشروع .x$ (' + list.length + ' طبقة)');
  }

  // واجهة التصدير النظيفة + زرا .x$
  const ov = document.createElement('div');
  ov.style.cssText = 'display:none;position:fixed;inset:0;z-index:99999;background:rgba(7,9,14,0.94);flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#fff;font-family:sans-serif;';
  ov.innerHTML = '<div style="font-size:15px;font-weight:800;color:#2DD4BF;">تصدير عتادي 60fps (XCore WebCodecs)</div>'
    + '<div style="width:240px;height:8px;background:#1E293B;border-radius:99px;overflow:hidden;"><div id="xc-bar" style="width:0%;height:100%;background:linear-gradient(90deg,#2DD4BF,#60A5FA);"></div></div>'
    + '<div id="xc-pct" style="font-size:13px;font-weight:700;color:#94A3B8;">0%</div>';
  document.body.appendChild(ov);

  document.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('#btn-export') : null;
    if (!btn) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ov.style.display = 'flex';
    const bar = document.getElementById('xc-bar'), pct = document.getElementById('xc-pct');
    try {
      const f = await exportMP4({ fps: 60, onProgress: p => { bar.style.width = p + '%'; pct.textContent = p + '%'; } });
      ov.style.display = 'none';
      if (typeof toast === 'function') toast('تم الحفظ في Download/x_motion_exports/' + f);
    } catch (err) {
      ov.style.display = 'none';
      if (typeof toast === 'function') toast('خطأ التصدير: ' + (err.message || err));
    }
  }, true);

  const saveBtn = document.getElementById('btn-save-proj');
  if (saveBtn && saveBtn.parentNode && !document.getElementById('btn-exp-xdollar')) {
    const bExp = document.createElement('button');
    bExp.id = 'btn-exp-xdollar'; bExp.className = 'ico-btn'; bExp.title = 'تصدير .x$';
    bExp.innerHTML = '<span style="font-size:10px;font-weight:900;color:#2DD4BF;">.x$↑</span>';
    bExp.onclick = () => exportXDollar('project_' + Date.now()).catch(e => toast(e.message));

    const inp = document.createElement('input'); inp.type = 'file'; inp.style.display = 'none';
    inp.onchange = ev => { if (ev.target.files[0]) importXDollar(ev.target.files[0]).catch(err => toast(err.message)); ev.target.value = ''; };
    document.body.appendChild(inp);

    const bImp = document.createElement('button');
    bImp.id = 'btn-imp-xdollar'; bImp.className = 'ico-btn'; bImp.title = 'فتح .x$';
    bImp.innerHTML = '<span style="font-size:10px;font-weight:900;color:#FACC15;">.x$↓</span>';
    bImp.onclick = () => inp.click();

    saveBtn.parentNode.insertBefore(bExp, saveBtn);
    saveBtn.parentNode.insertBefore(bImp, saveBtn);
  }

  // عزل طبقة GPU للـ Canvas والتايملاين
  const css = document.createElement('style');
  css.textContent = '#stage-canvas{transform:translateZ(0);will-change:transform;}.tl-scroll{will-change:scroll-position;}.tl-track,.tl-clip{contain:layout style;}';
  document.head.appendChild(css);

  window.XCoreEngine = { AssetStore, MemoryManager, AudioEngine, exportMP4, exportXDollar, importXDollar, pauseAllNow };
})();
