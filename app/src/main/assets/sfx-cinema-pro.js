(function () {
  'use strict';

  let ac = null;
  let masterIn = null;
  let reverbSend = null;
  let pinkNoiseBuf = null;

  function getAC() {
    if (!ac || ac.state === 'closed') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      buildMasterBus(ac);
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  // توليد استجابة صدى قاعة ستيريو ناعمة (Studio Hall Impulse Response)
  function createHallIR(ctx, seconds = 2.1, decay = 2.8) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // انعكاسات مبكرة + ذيل صدى ناعم مفلتر (بدون حدة معدنية)
        const env = Math.pow(1 - t, decay) * (i < rate * 0.03 ? (i / (rate * 0.03)) : 1);
        const white = Math.random() * 2 - 1;
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env * 0.55;
      }
    }
    return buf;
  }

  // توليد عينة Pink Noise عضوية لـ Whoosh و Impact Air
  function getPinkNoise(ctx) {
    if (pinkNoiseBuf && pinkNoiseBuf.sampleRate === ctx.sampleRate) return pinkNoiseBuf;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.055;
      b6 = w * 0.115926;
    }
    pinkNoiseBuf = buf;
    return buf;
  }

  // منحنى تشبع تناظري ناعم (Warm Analog Saturation)
  function makeWarmCurve(amount = 1.6) {
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    return curve;
  }

  function buildMasterBus(ctx) {
    masterIn = ctx.createGain();
    masterIn.gain.value = 0.95;

    // 1) مسار الصدى المكاني (Reverb Send)
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.34;
    const conv = ctx.createConvolver();
    conv.buffer = createHallIR(ctx, 2.0, 2.7);
    const revLP = ctx.createBiquadFilter();
    revLP.type = 'lowpass';
    revLP.frequency.value = 3400;

    // 2) تشبع تناظري دافئ + ضاغط ديناميكي (Master Limiter)
    const sat = ctx.createWaveShaper();
    sat.curve = makeWarmCurve(1.45);
    sat.oversample = '2x';

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;

    const outGain = ctx.createGain();
    outGain.gain.value = 0.92;

    masterIn.connect(sat);
    reverbSend.connect(conv);
    conv.connect(revLP);
    revLP.connect(sat);

    sat.connect(comp);
    comp.connect(outGain);
    outGain.connect(ctx.destination);
  }

  function route(node, wet = 0.35) {
    node.connect(masterIn);
    if (wet > 0 && reverbSend) {
      const sendG = ac.createGain();
      sendG.gain.value = wet;
      node.connect(sendG);
      sendG.connect(reverbSend);
    }
  }

  // =========================================================================
  // 1) IMPACT — ضربة سينمائية متعددة الطبقات (Sub-Bass + Punch + Air)
  // =========================================================================
  function cinemaImpact(vol = 0.35, dur = 0.35) {
    const ctx = getAC();
    if (!ctx) return;
    const now = ctx.currentTime;
    const d = Math.max(0.28, dur * 1.8);

    // طبقة 1: Sub-Bass عميق
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    sub.frequency.exponentialRampToValueAtTime(28, now + d);

    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(vol * 1.15, now + 0.008);
    subG.gain.exponentialRampToValueAtTime(0.0008, now + d);

    sub.connect(subG);
    route(subG, 0.22);
    sub.start(now);
    sub.stop(now + d + 0.05);

    // طبقة 2: لكمة صدرية سريعة (Mid Punch)
    const punch = ctx.createOscillator();
    const punchG = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(240, now);
    punch.frequency.exponentialRampToValueAtTime(55, now + 0.065);
    punchG.gain.setValueAtTime(vol * 0.75, now);
    punchG.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    punch.connect(punchG);
    route(punchG, 0.35);
    punch.start(now);
    punch.stop(now + 0.1);

    // طبقة 3: هواء وعمق الارتطام (Filtered Pink Noise)
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = getPinkNoise(ctx);
    const nFilt = ctx.createBiquadFilter();
    nFilt.type = 'lowpass';
    nFilt.frequency.setValueAtTime(1600, now);
    nFilt.frequency.exponentialRampToValueAtTime(220, now + d * 0.7);
    const nG = ctx.createGain();
    nG.gain.setValueAtTime(vol * 0.55, now);
    nG.gain.exponentialRampToValueAtTime(0.001, now + d * 0.75);

    nSrc.connect(nFilt);
    nFilt.connect(nG);
    route(nG, 0.55);
    nSrc.start(now);
    nSrc.stop(now + d * 0.8);
  }

  // =========================================================================
  // 2) WHOOSH — موجة هواء ستيريو عضوية ناعمة
  // =========================================================================
  function cinemaWhoosh(dur = 0.45, fStart = 300, fPeak = 2200, fEnd = 400, vol = 0.22) {
    const ctx = getAC();
    if (!ctx) return;
    const now = ctx.currentTime;
    const d = Math.max(0.15, dur);

    const src = ctx.createBufferSource();
    src.buffer = getPinkNoise(ctx);
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.35;
    bp.frequency.setValueAtTime(Math.max(80, fStart), now);
    bp.frequency.exponentialRampToValueAtTime(Math.max(120, fPeak), now + d * 0.46);
    bp.frequency.exponentialRampToValueAtTime(Math.max(80, fEnd), now + d);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4200;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol * 1.45, now + d * 0.42);
    g.gain.exponentialRampToValueAtTime(0.0008, now + d);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(g);

    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      const dir = fPeak >= fStart ? 1 : -1;
      pan.pan.setValueAtTime(-0.45 * dir, now);
      pan.pan.linearRampToValueAtTime(0.45 * dir, now + d);
      g.connect(pan);
      route(pan, 0.42);
    } else {
      route(g, 0.42);
    }

    src.start(now);
    src.stop(now + d + 0.05);
  }

  // =========================================================================
  // 3) CHORD — وتر سينمائي دافئ (Warm Detuned Analog Pad + Filter Sweep)
  // =========================================================================
  function cinemaChord(freqs = [261.63, 392.0, 523.25], vol = 0.08, dur = 1.5) {
    const ctx = getAC();
    if (!ctx || !Array.isArray(freqs) || !freqs.length) return;
    const now = ctx.currentTime;
    const d = Math.max(0.4, dur);

    const bus = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(2400, now + Math.min(0.45, d * 0.35));
    lp.frequency.exponentialRampToValueAtTime(680, now + d);

    bus.gain.setValueAtTime(0.0008, now);
    bus.gain.linearRampToValueAtTime(vol * 0.85, now + Math.min(0.18, d * 0.2));
    bus.gain.setTargetAtTime(0.0008, now + d * 0.45, d * 0.28);

    freqs.forEach((f, idx) => {
      // صوتان متناغمان بانحراف طفيف (±6 cents) لإحساس الأوركسترا الدافئ
      [-6, 6].forEach((detune, di) => {
        const osc = ctx.createOscillator();
        osc.type = di === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.value = f;
        osc.detune.value = detune;

        const vg = ctx.createGain();
        vg.gain.value = (di === 0 ? 0.65 : 0.22) / Math.sqrt(freqs.length);

        osc.connect(vg);
        vg.connect(lp);
        osc.start(now + idx * 0.018);
        osc.stop(now + d + 0.4);
      });
    });

    lp.connect(bus);
    route(bus, 0.68);
  }

  // =========================================================================
  // 4) CHIME — بريق كريستالي ناعم (Harmonic Bell Shimmer)
  // =========================================================================
  function cinemaChime(freqs = [880, 1318.5], vol = 0.09, dur = 0.5) {
    const ctx = getAC();
    if (!ctx || !Array.isArray(freqs)) return;
    const now = ctx.currentTime;
    const d = Math.max(0.3, dur * 1.4);

    freqs.forEach((f, i) => {
      const t0 = now + i * 0.048;
      // النغمة الأساسية + توافقية زجاجية خفيفة
      [1, 2.003].forEach((mult, mi) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f * mult;

        const amp = (mi === 0 ? vol : vol * 0.22) / Math.sqrt(freqs.length);
        const nd = mi === 0 ? d : d * 0.45;
        g.gain.setValueAtTime(0.0008, t0);
        g.gain.linearRampToValueAtTime(amp, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0006, t0 + nd);

        osc.connect(g);
        route(g, 0.72);
        osc.start(t0);
        osc.stop(t0 + nd + 0.05);
      });
    });
  }

  // =========================================================================
  // 5) POP — نقرة عضوية دافئة (Organic Wood/Bubble Pop)
  // =========================================================================
  function cinemaPop(f1 = 350, f2 = 720, vol = 0.16, dur = 0.11) {
    const ctx = getAC();
    if (!ctx) return;
    const now = ctx.currentTime;
    const d = Math.max(0.06, dur);

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(60, f1), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, f2), now + d * 0.55);

    lp.type = 'lowpass';
    lp.frequency.value = 2600;

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol * 0.85, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + d);

    osc.connect(lp);
    lp.connect(g);
    route(g, 0.30);
    osc.start(now);
    osc.stop(now + d + 0.03);
  }

  // =========================================================================
  // 6) CLICK — نقرة استوديو دقيقة وملموسة (Tactile Studio Tick)
  // =========================================================================
  function cinemaClick(freq = 1600, vol = 0.18, dur = 0.045) {
    const ctx = getAC();
    if (!ctx) return;
    const now = ctx.currentTime;
    const d = Math.max(0.02, dur);

    const nSrc = ctx.createBufferSource();
    nSrc.buffer = getPinkNoise(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(4500, Math.max(400, freq));
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 1.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + d);

    nSrc.connect(bp);
    bp.connect(g);
    route(g, 0.25);
    nSrc.start(now);
    nSrc.stop(now + d + 0.02);
  }

  // ربط الترقية بمحرك M.sfx فور جاهزيته
  function patchSfx() {
    if (!window.M || !window.M.sfx) return false;
    window.M.sfx.impact = cinemaImpact;
    window.M.sfx.whoosh = cinemaWhoosh;
    window.M.sfx.chord  = cinemaChord;
    window.M.sfx.chime  = cinemaChime;
    window.M.sfx.pop    = cinemaPop;
    window.M.sfx.click  = cinemaClick;
    window.M.sfx._cinemaPro = true;
    return true;
  }

  if (!patchSfx()) {
    const iv = setInterval(() => { if (patchSfx()) clearInterval(iv); }, 100);
    setTimeout(() => clearInterval(iv), 5000);
  }
})();
