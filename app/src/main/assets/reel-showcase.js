(function () {
  'use strict';

  const STORAGE_KEY = 'xm_reel_showcase_custom_code_v4';

  // ================== الكود المستقل الكامل (7 AI Agents Swarm + Ultra-Complex Workstation) ==================
  const DEFAULT_SHOWCASE_CODE = [
    '// === XMotion 9:16 — 7 AI Agents Swarm Assembly + Pro Motion Workstation ===',
    'const CONFIG = {',
    '  introDur: 4.20,          // مدة بناء الواجهة بواسطة الوكلاء الـ 7 قبل بدء عرض الشعار',
    '  timelineDur: 6.50,       // مدة عرض الشعار الفعلية',
    '  freezeLogoAt: 6.42,      // يمنع اختفاء الشعار في نهاية العرض إذا كانت الخلفية أطول',
    '  agentSfx: true,          // نقرات وصوت انطلاق خفيف للوكلاء أثناء البناء',
    '  projectFile: "inDrive_Identity.xm",',
    '  compName: "Main_Comp",',
    '  fps: 30,',
    '',
    '  bgBase: "#07090B",',
    '  surface: "#0F1215",',
    '  surfaceAlt: "#14181C",',
    '  outlinerBg: "#0C0F12",',
    '  border: "rgba(255, 255, 255, 0.08)",',
    '  accent: "#3FB9A2",',
    '  lime: "#A7E23C",',
    '  selectBlue: "#3B82F6",',
    '  selectRed: "#F43F5E",',
    '',
    '  // تعريف الوكلاء الـ 7 (الاسم، اللون المميز، زاوية المدار)',
    '  agents: [',
    '    { name: "Layout-01", color: "#38BDF8" },',
    '    { name: "Stage-02",  color: "#A7E23C" },',
    '    { name: "Track-03",  color: "#F472B6" },',
    '    { name: "Key-04",    color: "#FB923C" },',
    '    { name: "Curve-05",  color: "#A78BFA" },',
    '    { name: "Node-06",   color: "#34D399" },',
    '    { name: "Audio-07",  color: "#FACC15" }',
    '  ]',
    '};',
    '',
    '// ==================== أدوات رياضية ورسم أساسية ====================',
    'ctx.direction = "ltr";',
    'const W = env.W, H = env.H;',
    'const introDur = CONFIG.introDur;',
    'const dur = CONFIG.timelineDur > 0 ? CONFIG.timelineDur : Math.max(2, env.dur);',
    'const totalT = Math.max(0, env.totalT || 0);',
    'const rawStageT = Math.max(0, env.t || 0);',
    'const curT = Math.max(0, Math.min(dur, env.phase === "play" ? rawStageT : 0));',
    '',
    'const clamp = (v, a, b) => Math.max(a, Math.min(b, v));',
    'const lerp = (a, b, k) => a + (b - a) * k;',
    'const easeOutCubic = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);',
    'const easeInOut = (k) => { const x = clamp(k, 0, 1); return x < 0.5 ? 2*x*x : 1 - Math.pow(-2*x + 2, 2)/2; };',
    'const smoothstep = (a, b, x) => { const k = clamp((x - a) / Math.max(0.0001, b - a), 0, 1); return k*k*(3 - 2*k); };',
    '',
    'function rr(x, y, w, h, r) {',
    '  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));',
    '  ctx.beginPath();',
    '  ctx.moveTo(x + rad, y);',
    '  ctx.arcTo(x + w, y, x + w, y + h, rad);',
    '  ctx.arcTo(x + w, y + h, x, y + h, rad);',
    '  ctx.arcTo(x, y + h, x, y, rad);',
    '  ctx.arcTo(x, y, x + w, y, rad);',
    '  ctx.closePath();',
    '}',
    '',
    'function fmtTC(sec, fps) {',
    '  const s = Math.max(0, sec);',
    '  const mm = Math.floor(s / 60);',
    '  const ss = Math.floor(s % 60);',
    '  const ff = Math.floor((s % 1) * fps);',
    '  return String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0") + ":" + String(ff).padStart(2, "0");',
    '}',
    '',
    '// صوت ميكانيكي رقمي خفيف للوكلاء أثناء البناء (يعمل في التشغيل والتصدير فقط)',
    'function triggerAgentTick(id, freq, vol, isLock) {',
    '  if (!CONFIG.agentSfx || !env.playing) return;',
    '  try {',
    '    if (!window._xmSwarmSfx) {',
    '      const AC = window.AudioContext || window.webkitAudioContext;',
    '      if (!AC) return;',
    '      window._xmSwarmSfx = { ac: new AC(), fired: new Set(), lastT: -1 };',
    '    }',
    '    const eng = window._xmSwarmSfx;',
    '    if (totalT < eng.lastT - 0.1) eng.fired.clear();',
    '    eng.lastT = totalT;',
    '    if (eng.fired.has(id)) return;',
    '    eng.fired.add(id);',
    '    if (eng.ac.state === "suspended") eng.ac.resume().catch(() => {});',
    '    const now = eng.ac.currentTime + 0.002;',
    '    const osc = eng.ac.createOscillator();',
    '    const g = eng.ac.createGain();',
    '    osc.type = isLock ? "sine" : "triangle";',
    '    osc.frequency.setValueAtTime(freq, now);',
    '    osc.frequency.exponentialRampToValueAtTime(isLock ? freq * 1.45 : freq * 0.62, now + (isLock ? 0.14 : 0.032));',
    '    g.gain.setValueAtTime(0.0005, now);',
    '    g.gain.linearRampToValueAtTime(vol, now + 0.004);',
    '    g.gain.exponentialRampToValueAtTime(0.0005, now + (isLock ? 0.16 : 0.04));',
    '    osc.connect(g).connect(eng.ac.destination);',
    '    osc.start(now);',
    '    osc.stop(now + (isLock ? 0.18 : 0.05));',
    '  } catch (e) {}',
    '}',
    '',
    '// ==================== خطة بناء الـ 32 وحدة موزّعة على الوكلاء الـ 7 ====================',
    'const TASKS = [',
    '  // Agent 0 (Layout-01)',
    '  { id: "hdr",       ag: 0, t0: 0.86, t1: 1.26, x: 18,  y: 16,   w: 684, h: 36  },',
    '  { id: "vp_shell",  ag: 0, t0: 1.34, t1: 1.82, x: 18,  y: 60,   w: 468, h: 480 },',
    '  { id: "transport", ag: 0, t0: 1.90, t1: 2.36, x: 18,  y: 548,  w: 684, h: 38  },',
    '  { id: "tl_shell",  ag: 0, t0: 2.44, t1: 2.98, x: 18,  y: 594,  w: 684, h: 592 },',
    '  { id: "tl_foot",   ag: 0, t0: 3.06, t1: 3.56, x: 18,  y: 1152, w: 684, h: 34  },',
    '',
    '  // Agent 1 (Stage-02)',
    '  { id: "vp_grid",   ag: 1, t0: 0.98, t1: 1.42, x: 22,  y: 64,   w: 460, h: 472 },',
    '  { id: "artboard",  ag: 1, t0: 1.50, t1: 2.18, x: 50,  y: 102,  w: 404, h: 404, red: true },',
    '  { id: "ab_marks",  ag: 1, t0: 2.26, t1: 2.74, x: 40,  y: 92,   w: 424, h: 424 },',
    '  { id: "ab_stage",  ag: 1, t0: 2.84, t1: 3.60, x: 56,  y: 108,  w: 392, h: 392 },',
    '',
    '  // Agent 2 (Track-03)',
    '  { id: "out_hdr",   ag: 2, t0: 0.92, t1: 1.32, x: 18,  y: 594,  w: 176, h: 32  },',
    '  { id: "out_01",    ag: 2, t0: 1.40, t1: 1.82, x: 18,  y: 626,  w: 176, h: 114 },',
    '  { id: "out_23",    ag: 2, t0: 1.90, t1: 2.34, x: 18,  y: 740,  w: 176, h: 110 },',
    '  { id: "out_4",     ag: 2, t0: 2.42, t1: 2.92, x: 18,  y: 850,  w: 176, h: 132 },',
    '  { id: "out_56",    ag: 2, t0: 3.00, t1: 3.56, x: 18,  y: 982,  w: 176, h: 118 },',
    '',
    '  // Agent 3 (Key-04)',
    '  { id: "ruler",     ag: 3, t0: 0.90, t1: 1.36, x: 194, y: 594,  w: 508, h: 32  },',
    '  { id: "bar_fluid", ag: 3, t0: 1.44, t1: 1.88, x: 212, y: 636,  w: 104, h: 36  },',
    '  { id: "bar_icon",  ag: 3, t0: 1.96, t1: 2.44, x: 282, y: 693,  w: 404, h: 38  },',
    '  { id: "bar_word",  ag: 3, t0: 2.52, t1: 3.02, x: 314, y: 751,  w: 372, h: 38  },',
    '  { id: "bar_dot",   ag: 3, t0: 3.10, t1: 3.64, x: 306, y: 807,  w: 162, h: 34  },',
    '',
    '  // Agent 4 (Curve-05)',
    '  { id: "insp_spr",  ag: 4, t0: 0.94, t1: 1.48, x: 494, y: 184,  w: 208, h: 128 },',
    '  { id: "gr_grid",   ag: 4, t0: 1.56, t1: 2.08, x: 194, y: 850,  w: 508, h: 132 },',
    '  { id: "gr_spline", ag: 4, t0: 2.16, t1: 2.86, x: 304, y: 864,  w: 166, h: 104, red: true },',
    '  { id: "gr_handle", ag: 4, t0: 2.94, t1: 3.58, x: 354, y: 868,  w: 88,  h: 58  },',
    '',
    '  // Agent 5 (Node-06)',
    '  { id: "insp_xf",   ag: 5, t0: 0.88, t1: 1.44, x: 494, y: 60,   w: 208, h: 116 },',
    '  { id: "insp_sty",  ag: 5, t0: 1.52, t1: 2.06, x: 494, y: 320,  w: 208, h: 108 },',
    '  { id: "links",     ag: 5, t0: 2.14, t1: 2.70, x: 266, y: 654,  w: 146, h: 170 },',
    '  { id: "bar_bg",    ag: 5, t0: 2.78, t1: 3.24, x: 208, y: 1054, w: 478, h: 34  },',
    '  { id: "miles",     ag: 5, t0: 3.32, t1: 3.68, x: 194, y: 1100, w: 508, h: 52  },',
    '',
    '  // Agent 6 (Audio-07)',
    '  { id: "insp_aud",  ag: 6, t0: 1.02, t1: 1.58, x: 494, y: 436,  w: 208, h: 104 },',
    '  { id: "sfx_box",   ag: 6, t0: 1.66, t1: 2.22, x: 212, y: 993,  w: 214, h: 42  },',
    '  { id: "sfx_wave",  ag: 6, t0: 2.30, t1: 2.96, x: 218, y: 997,  w: 202, h: 34  },',
    '  { id: "playhead",  ag: 6, t0: 3.04, t1: 3.66, x: 200, y: 596,  w: 22,  h: 554 }',
    '];',
    '',
    'const TASK_MAP = {};',
    'let builtCount = 0;',
    'for (let i = 0; i < TASKS.length; i++) {',
    '  const tk = TASKS[i];',
    '  const p = clamp((totalT - tk.t0) / Math.max(0.05, tk.t1 - tk.t0), 0, 1);',
    '  tk.p = p;',
    '  TASK_MAP[tk.id] = p;',
    '  if (p >= 1) {',
    '    builtCount++;',
    '    if (totalT < introDur) triggerAgentTick("tk_" + tk.id, 620 + (i % 7) * 95, 0.055, false);',
    '  }',
    '}',
    'if (totalT >= introDur - 0.08 && totalT <= introDur + 0.15) {',
    '  triggerAgentTick("swarm_done", 520, 0.09, true);',
    '}',
    'const P = (id) => (TASK_MAP[id] !== undefined ? TASK_MAP[id] : 1);',
    '',
    '// دوال الفيزياء والموجة الصوتية لوقت العرض الحقيقي',
    'function evalSpring(sec) {',
    '  if (sec <= 1.34) return 0.10;',
    '  if (sec <= 1.44) return 0.10 + 0.30 * smoothstep(1.34, 1.44, sec);',
    '  if (sec <= 2.24) { const k = (sec - 1.44) / 0.80; return 0.40 + 0.09 * Math.sin(k * Math.PI); }',
    '  if (sec <= 2.54) { const k = (sec - 2.24) / 0.30; return 0.40 + 0.50 * Math.sin(k * Math.PI * 0.5); }',
    '  if (sec <= 2.98) { const k = (sec - 2.54) / 0.44; return 0.34 + 0.56 * Math.exp(-5.0 * k) * Math.cos(k * Math.PI * 2.5); }',
    '  if (sec <= 3.22) return 0.34;',
    '  if (sec <= 3.55) return 0.34 - 0.24 * smoothstep(3.22, 3.55, sec);',
    '  return 0.10;',
    '}',
    '',
    'function evalAudio(sec, idx) {',
    '  let e = 0.05;',
    '  if (sec >= 0.06 && sec <= 0.98) { const k = (sec - 0.06) / 0.92; e = Math.max(e, 0.56 * Math.sin(k * Math.PI) * (0.65 + 0.35 * k)); }',
    '  if (sec >= 1.02 && sec <= 1.40) e = Math.max(e, 0.98 * Math.exp(-Math.max(0, sec - 1.04) * 10));',
    '  const ticks = [1.46, 1.54, 1.56, 1.71, 1.85, 1.92, 2.00, 2.02, 2.15];',
    '  for (let i = 0; i < ticks.length; i++) { const d = Math.abs(sec - ticks[i]); if (d < 0.055) e = Math.max(e, (0.46 + (i % 3) * 0.08) * Math.exp(-d * 40)); }',
    '  if (sec >= 2.24 && sec <= 2.54) e = Math.max(e, 0.46 * (0.3 + 0.7 * ((sec - 2.24) / 0.30)));',
    '  if (sec >= 2.52 && sec <= 2.96) e = Math.max(e, 0.88 * Math.exp(-Math.max(0, sec - 2.54) * 9.5));',
    '  const h = Math.abs(Math.sin(idx * 23.17 + 1.1) * 43758.5453) % 1;',
    '  return clamp(e * (0.58 + 0.42 * h), 0.05, 1.0);',
    '}',
    '',
    '// إحداثيات المسار لكل وكيل في أي لحظة (مدار -> انطلاق -> بناء متسلسل -> انصراف)',
    'function getAgentState(agIdx, timeSec) {',
    '  const cx = W * 0.5, cy = H * 0.47;',
    '  const myTasks = TASKS.filter(t => t.ag === agIdx);',
    '  const angle0 = (agIdx / 7) * Math.PI * 2;',
    '',
    '  // المرحلة 0: المدار المركزي السريع (0.00s -> 0.65s)',
    '  if (timeSec <= 0.65) {',
    '    const k = timeSec / 0.65;',
    '    const ang = angle0 + k * Math.PI * 2.6;',
    '    const rad = 52 + 24 * Math.sin(k * Math.PI);',
    '    return { x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad, mode: "orbit", task: null };',
    '  }',
    '',
    '  const first = myTasks[0];',
    '  // المرحلة 1: الانطلاق الانفجاري نحو أول مهمة (0.65s -> first.t0)',
    '  if (timeSec < first.t0) {',
    '    const k = easeOutCubic((timeSec - 0.65) / Math.max(0.05, first.t0 - 0.65));',
    '    const ang = angle0 + Math.PI * 2.6;',
    '    const sx = cx + Math.cos(ang) * 52, sy = cy + Math.sin(ang) * 52;',
    '    return { x: lerp(sx, first.x, k), y: lerp(sy, first.y, k), mode: "scatter", task: null };',
    '  }',
    '',
    '  // المرحلة 2: العمل على المهام المتسلسلة (سحب الزاوية القطرية + الانتقال بين المهام)',
    '  for (let i = 0; i < myTasks.length; i++) {',
    '    const tk = myTasks[i];',
    '    if (timeSec >= tk.t0 && timeSec <= tk.t1) {',
    '      const k = easeOutCubic((timeSec - tk.t0) / Math.max(0.05, tk.t1 - tk.t0));',
    '      return {',
    '        x: tk.x + tk.w * (0.12 + 0.88 * k),',
    '        y: tk.y + tk.h * (0.12 + 0.88 * k),',
    '        mode: "drag",',
    '        task: tk,',
    '        prog: k',
    '      };',
    '    }',
    '    const next = myTasks[i + 1];',
    '    if (next && timeSec > tk.t1 && timeSec < next.t0) {',
    '      const k = easeInOut((timeSec - tk.t1) / Math.max(0.02, next.t0 - tk.t1));',
    '      const x0 = tk.x + tk.w, y0 = tk.y + tk.h;',
    '      const mx = (x0 + next.x) * 0.5 + (agIdx % 2 === 0 ? 34 : -34);',
    '      const my = (y0 + next.y) * 0.5 - 24;',
    '      const mt = 1 - k;',
    '      return {',
    '        x: mt*mt*x0 + 2*mt*k*mx + k*k*next.x,',
    '        y: mt*mt*y0 + 2*mt*k*my + k*k*next.y,',
    '        mode: "move",',
    '        task: null',
    '      };',
    '    }',
    '  }',
    '',
    '  // المرحلة 3: الانصراف النظيف خارج الشاشة قبل بدء عرض الشعار (last.t1 -> introDur)',
    '  const last = myTasks[myTasks.length - 1];',
    '  const outK = easeInOut((timeSec - last.t1) / Math.max(0.15, introDur - last.t1));',
    '  const ex = agIdx % 2 === 0 ? (W + 70) : -70;',
    '  const ey = (last.y + last.h) + (agIdx - 3) * 60;',
    '  return {',
    '    x: lerp(last.x + last.w, ex, outK),',
    '    y: lerp(last.y + last.h, ey, outK),',
    '    mode: outK >= 0.99 ? "done" : "exit",',
    '    task: null',
    '  };',
    '}',
    '',
    '// ==================== 1) الخلفية الداكنة + شبكة الـ Blueprint ====================',
    'ctx.fillStyle = CONFIG.bgBase;',
    'ctx.fillRect(0, 0, W, H);',
    '',
    'const ambTL = ctx.createRadialGradient(80, 100, 15, 140, 170, 520);',
    'ambTL.addColorStop(0, "rgba(32, 92, 80, 0.24)");',
    'ambTL.addColorStop(1, "rgba(0, 0, 0, 0)");',
    'ctx.fillStyle = ambTL;',
    'ctx.fillRect(0, 0, W, H);',
    '',
    'const ambBR = ctx.createRadialGradient(W - 60, H - 100, 15, W - 110, H - 180, 520);',
    'ambBR.addColorStop(0, "rgba(24, 68, 84, 0.20)");',
    'ambBR.addColorStop(1, "rgba(0, 0, 0, 0)");',
    'ctx.fillStyle = ambBR;',
    'ctx.fillRect(0, 0, W, H);',
    '',
    '// نواة التشغيل المركزية (تظهر فقط في لحظة انطلاق الوكلاء 0.00s -> 1.05s)',
    'if (totalT < 1.10) {',
    '  const hubA = totalT < 0.65 ? 1 : (1 - smoothstep(0.65, 1.05, totalT));',
    '  ctx.save();',
    '  ctx.globalAlpha = hubA;',
    '  const cx = W * 0.5, cy = H * 0.47;',
    '  rr(cx - 24, cy - 24, 48, 48, 13);',
    '  ctx.fillStyle = "#161B20";',
    '  ctx.fill();',
    '  ctx.strokeStyle = "rgba(63, 185, 162, 0.55)";',
    '  ctx.lineWidth = 1.4;',
    '  ctx.stroke();',
    '  ctx.fillStyle = "#E6ECEA";',
    '  ctx.font = "800 18px system-ui, sans-serif";',
    '  ctx.textAlign = "center";',
    '  ctx.textBaseline = "middle";',
    '  ctx.fillText("X", cx, cy + 1);',
    '  ctx.restore();',
    '}',
    '',
    '// دالة مساعدة لإظهار أي وحدة بشكل تدريجي نظيف من 0 -> 1',
    'function withBuild(id, fn) {',
    '  const p = P(id);',
    '  if (p <= 0.02) return;',
    '  ctx.save();',
    '  ctx.globalAlpha = smoothstep(0.25, 0.92, p);',
    '  fn(p);',
    '  ctx.restore();',
    '}',
    '',
    '// ==================== 2) شريط المحرر العلوي (y: 16..52) ====================',
    'withBuild("hdr", () => {',
    '  rr(18, 16, 684, 36, 11);',
    '  ctx.fillStyle = CONFIG.surface;',
    '  ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border;',
    '  ctx.lineWidth = 1;',
    '  ctx.stroke();',
    '',
    '  rr(28, 24, 20, 20, 5);',
    '  ctx.fillStyle = "rgba(63, 185, 162, 0.16)";',
    '  ctx.fill();',
    '  ctx.fillStyle = CONFIG.accent;',
    '  ctx.font = "800 11px system-ui, sans-serif";',
    '  ctx.textAlign = "center";',
    '  ctx.textBaseline = "middle";',
    '  ctx.fillText("X", 38, 34.5);',
    '',
    '  ctx.textAlign = "left";',
    '  ctx.fillStyle = "#E6ECEA";',
    '  ctx.font = "600 12.5px system-ui, sans-serif";',
    '  ctx.fillText(CONFIG.projectFile + "  /  " + CONFIG.compName, 58, 34.5);',
    '',
    '  rr(492, 24, 72, 20, 5);',
    '  ctx.fillStyle = "rgba(255,255,255,0.05)";',
    '  ctx.fill();',
    '  ctx.fillStyle = "#94A3B8";',
    '  ctx.font = "600 9.5px ui-monospace, monospace";',
    '  ctx.textAlign = "center";',
    '  ctx.fillText("17 LAYERS", 528, 34.5);',
    '',
    '  ctx.textAlign = "right";',
    '  ctx.fillStyle = CONFIG.accent;',
    '  ctx.font = "600 12px ui-monospace, monospace";',
    '  ctx.fillText(fmtTC(curT, CONFIG.fps) + "  •  30fps", 690, 34.5);',
    '});',
    '',
    '// ==================== 3) مساحة العرض اليسرى + Artboard العائم (x: 18..486, y: 60..540) ====================',
    'const vpX = 18, vpY = 60, vpW = 468, vpH = 480;',
    'const abX = 50, abY = 102, abSize = 404;',
    '',
    'withBuild("vp_shell", () => {',
    '  rr(vpX, vpY, vpW, vpH, 16);',
    '  ctx.fillStyle = CONFIG.surface;',
    '  ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border;',
    '  ctx.lineWidth = 1.1;',
    '  ctx.stroke();',
    '});',
    '',
    'withBuild("vp_grid", () => {',
    '  ctx.save();',
    '  rr(vpX, vpY, vpW, vpH, 16);',
    '  ctx.clip();',
    '  // شبكة نقاط دقيقة',
    '  ctx.fillStyle = "rgba(255,255,255,0.038)";',
    '  for (let gx = vpX + 26; gx < vpX + vpW; gx += 22) {',
    '    for (let gy = vpY + 28; gy < vpY + vpH; gy += 22) ctx.fillRect(gx, gy, 1.2, 1.2);',
    '  }',
    '  // مسطرة إحداثيات علوية ويسارية مثل برامج التصميم الهندسي',
    '  ctx.fillStyle = "#0B0E11";',
    '  ctx.fillRect(vpX, vpY, vpW, 18);',
    '  ctx.fillRect(vpX, vpY, 18, vpH);',
    '  ctx.strokeStyle = "rgba(255,255,255,0.06)";',
    '  ctx.beginPath();',
    '  ctx.moveTo(vpX, vpY + 18.5); ctx.lineTo(vpX + vpW, vpY + 18.5);',
    '  ctx.moveTo(vpX + 18.5, vpY); ctx.lineTo(vpX + 18.5, vpY + vpH);',
    '  ctx.stroke();',
    '  ctx.fillStyle = "#5B6770";',
    '  ctx.font = "500 8px ui-monospace, monospace";',
    '  ctx.textAlign = "center";',
    '  ctx.textBaseline = "middle";',
    '  for (let r = 0; r <= 4; r++) {',
    '    ctx.fillText(String(r * 135), abX + (r / 4) * abSize, vpY + 9.5);',
    '  }',
    '  ctx.restore();',
    '});',
    '',
    '// حفظ آخر إطار سليم للشعار قبل 6.42s',
    'let stageSrc = env.stage;',
    'if (env.stage && env.stage.width > 0 && env.stage.height > 0) {',
    '  if (!window._xmSwarmStageBuf || window._xmSwarmStageBuf.width !== env.stage.width || window._xmSwarmStageBuf.height !== env.stage.height) {',
    '    const b = document.createElement("canvas");',
    '    b.width = env.stage.width; b.height = env.stage.height;',
    '    window._xmSwarmStageBuf = b; window._xmSwarmStageValid = false;',
    '  }',
    '  if (env.phase === "play" && rawStageT <= CONFIG.freezeLogoAt) {',
    '    const bctx = window._xmSwarmStageBuf.getContext("2d");',
    '    bctx.clearRect(0, 0, env.stage.width, env.stage.height);',
    '    bctx.drawImage(env.stage, 0, 0);',
    '    window._xmSwarmStageValid = true;',
    '  }',
    '  if (env.phase === "play" && rawStageT > CONFIG.freezeLogoAt && window._xmSwarmStageValid) {',
    '    stageSrc = window._xmSwarmStageBuf;',
    '  }',
    '}',
    '',
    'withBuild("artboard", () => {',
    '  ctx.save();',
    '  ctx.shadowColor = "rgba(0,0,0,0.48)";',
    '  ctx.shadowBlur = 24;',
    '  ctx.shadowOffsetY = 8;',
    '  rr(abX, abY, abSize, abSize, 14);',
    '  ctx.fillStyle = "#FDFDFD";',
    '  ctx.fill();',
    '  ctx.restore();',
    '});',
    '',
    'withBuild("ab_stage", () => {',
    '  ctx.save();',
    '  rr(abX, abY, abSize, abSize, 14);',
    '  ctx.clip();',
    '  if (stageSrc && stageSrc.width > 0 && stageSrc.height > 0) {',
    '    const sw = stageSrc.width, sh = stageSrc.height;',
    '    const sSide = Math.min(sw, sh);',
    '    ctx.imageSmoothingEnabled = true;',
    '    ctx.imageSmoothingQuality = "high";',
    '    ctx.drawImage(stageSrc, (sw - sSide) * 0.5, (sh - sSide) * 0.5, sSide, sSide, abX, abY, abSize, abSize);',
    '  }',
    '  // شبكة بناء خفيفة جداً تزول بمجرد بدء عرض الشعار',
    '  if (env.phase === "build") {',
    '    ctx.strokeStyle = "rgba(59, 130, 246, 0.14)";',
    '    ctx.lineWidth = 1;',
    '    ctx.beginPath();',
    '    ctx.moveTo(abX + abSize * 0.5, abY); ctx.lineTo(abX + abSize * 0.5, abY + abSize);',
    '    ctx.moveTo(abX, abY + abSize * 0.5); ctx.lineTo(abX + abSize, abY + abSize * 0.5);',
    '    ctx.stroke();',
    '  }',
    '  ctx.restore();',
    '  rr(abX, abY, abSize, abSize, 14);',
    '  ctx.strokeStyle = "rgba(255,255,255,0.14)";',
    '  ctx.lineWidth = 1;',
    '  ctx.stroke();',
    '});',
    '',
    'withBuild("ab_marks", () => {',
    '  const cg = 8, cl = 10;',
    '  ctx.strokeStyle = "rgba(63, 185, 162, 0.42)";',
    '  ctx.lineWidth = 1.2;',
    '  [[abX-cg,abY-cg,1,1],[abX+abSize+cg,abY-cg,-1,1],[abX-cg,abY+abSize+cg,1,-1],[abX+abSize+cg,abY+abSize+cg,-1,-1]].forEach(([cx,cy,sx,sy]) => {',
    '    ctx.beginPath(); ctx.moveTo(cx+sx*cl,cy); ctx.lineTo(cx,cy); ctx.lineTo(cx,cy+sy*cl); ctx.stroke();',
    '  });',
    '  ctx.fillStyle = "#64748B";',
    '  ctx.font = "500 9.5px ui-monospace, monospace";',
    '  ctx.textBaseline = "middle";',
    '  ctx.textAlign = "left";',
    '  ctx.fillText("ARTBOARD 01", abX + 2, abY + abSize + 18);',
    '  ctx.textAlign = "right";',
    '  ctx.fillText("540 × 540 • sRGB", abX + abSize - 2, abY + abSize + 18);',
    '});',
    '',
    '// ==================== 4) لوحة الخصائص والفيزياء اليمنى (x: 494..702, y: 60..540) ====================',
    'const ix = 494, iw = 208;',
    'const spVal = evalSpring(curT);',
    'const audLive = env.phase === "play" ? evalAudio(curT, Math.floor(curT * 30)) : 0.06;',
    '',
    '// بطاقة Transform الحية',
    'withBuild("insp_xf", () => {',
    '  rr(ix, 60, iw, 116, 13);',
    '  ctx.fillStyle = CONFIG.surface;',
    '  ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border;',
    '  ctx.stroke();',
    '',
    '  ctx.fillStyle = "#94A3B8";',
    '  ctx.font = "700 9.5px ui-monospace, monospace";',
    '  ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("TRANSFORM", ix + 12, 77);',
    '  ctx.fillStyle = CONFIG.accent;',
    '  ctx.textAlign = "right";',
    '  ctx.fillText("ACTIVE", ix + iw - 12, 77);',
    '',
    '  const liveX = (167 + spVal * 255).toFixed(1);',
    '  const liveY = (480 + Math.sin(curT * 7) * 8 * (curT < 3.1 ? 1 : 0)).toFixed(1);',
    '  const liveSc = curT < 1.02 ? "0.00" : (curT < 1.44 ? (0.2 + 0.8 * easeOutCubic((curT-1.02)/0.42)).toFixed(2) : "1.00");',
    '  const liveRot = (curT >= 2.24 && curT <= 2.98) ? (Math.sin((curT-2.24)*8) * 7.8).toFixed(1) + "°" : "0.0°";',
    '  const fields = [["X", liveX], ["Y", liveY], ["S", liveSc], ["R", liveRot]];',
    '  for (let f = 0; f < 4; f++) {',
    '    const col = f % 2, row = Math.floor(f / 2);',
    '    const fx = ix + 10 + col * 96, fy = 92 + row * 36;',
    '    rr(fx, fy, 90, 28, 6);',
    '    ctx.fillStyle = "#0A0D10";',
    '    ctx.fill();',
    '    ctx.strokeStyle = "rgba(255,255,255,0.06)";',
    '    ctx.stroke();',
    '    ctx.fillStyle = "#5B6770"; ctx.font = "600 9.5px ui-monospace, monospace"; ctx.textAlign = "left";',
    '    ctx.fillText(fields[f][0], fx + 7, fy + 14.5);',
    '    ctx.fillStyle = "#E6ECEA"; ctx.textAlign = "right";',
    '    ctx.fillText(fields[f][1], fx + 83, fy + 14.5);',
    '  }',
    '});',
    '',
    '// بطاقة Spring Physics',
    'withBuild("insp_spr", () => {',
    '  rr(ix, 184, iw, 128, 13);',
    '  ctx.fillStyle = CONFIG.surface; ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border; ctx.stroke();',
    '',
    '  ctx.fillStyle = "#A78BFA"; ctx.font = "700 9.5px ui-monospace, monospace";',
    '  ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("SPRING SOLVER", ix + 12, 201);',
    '',
    '  const rows = [["Stiffness", "280"], ["Damping", "18.4"], ["Velocity", (spVal * 100).toFixed(0) + "%"]];',
    '  for (let r = 0; r < rows.length; r++) {',
    '    const ry = 222 + r * 22;',
    '    ctx.fillStyle = "#7E8A87"; ctx.font = "500 10px system-ui, sans-serif"; ctx.textAlign = "left";',
    '    ctx.fillText(rows[r][0], ix + 12, ry);',
    '    ctx.fillStyle = r === 2 ? CONFIG.lime : "#E6ECEA"; ctx.font = "600 10px ui-monospace, monospace"; ctx.textAlign = "right";',
    '    ctx.fillText(rows[r][1], ix + iw - 12, ry);',
    '  }',
    '',
    '  // شريط سرعة صغير حي',
    '  rr(ix + 12, 286, iw - 24, 14, 5);',
    '  ctx.fillStyle = "#0A0D10"; ctx.fill();',
    '  rr(ix + 12, 286, Math.max(8, (iw - 24) * spVal), 14, 5);',
    '  const sg = ctx.createLinearGradient(ix + 12, 0, ix + iw - 12, 0);',
    '  sg.addColorStop(0, "#7C3AED"); sg.addColorStop(1, "#3FB9A2");',
    '  ctx.fillStyle = sg; ctx.fill();',
    '});',
    '',
    '// بطاقة Vector Style',
    'withBuild("insp_sty", () => {',
    '  rr(ix, 320, iw, 108, 13);',
    '  ctx.fillStyle = CONFIG.surface; ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border; ctx.stroke();',
    '',
    '  ctx.fillStyle = "#34D399"; ctx.font = "700 9.5px ui-monospace, monospace";',
    '  ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("VECTOR ENGINE", ix + 12, 337);',
    '',
    '  const sws = [["#A7E23C", "Brand Lime"], ["#080A07", "Core Ink"]];',
    '  for (let s = 0; s < 2; s++) {',
    '    const sy = 356 + s * 32;',
    '    rr(ix + 12, sy, iw - 24, 24, 6);',
    '    ctx.fillStyle = "#0A0D10"; ctx.fill();',
    '    rr(ix + 18, sy + 5, 14, 14, 4);',
    '    ctx.fillStyle = sws[s][0]; ctx.fill();',
    '    ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.stroke();',
    '    ctx.fillStyle = "#CBD5E1"; ctx.font = "500 10px system-ui, sans-serif"; ctx.textAlign = "left";',
    '    ctx.fillText(sws[s][1], ix + 39, sy + 12.5);',
    '    ctx.fillStyle = "#64748B"; ctx.font = "600 9px ui-monospace, monospace"; ctx.textAlign = "right";',
    '    ctx.fillText(sws[s][0], ix + iw - 18, sy + 12.5);',
    '  }',
    '});',
    '',
    '// بطاقة Audio dB Meter الحية',
    'withBuild("insp_aud", () => {',
    '  rr(ix, 436, iw, 104, 13);',
    '  ctx.fillStyle = CONFIG.surface; ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border; ctx.stroke();',
    '',
    '  ctx.fillStyle = "#FACC15"; ctx.font = "700 9.5px ui-monospace, monospace";',
    '  ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("AUDIO BUS", ix + 12, 453);',
    '  const db = (-42 + audLive * 40).toFixed(1) + " dB";',
    '  ctx.fillStyle = "#94A3B8"; ctx.textAlign = "right";',
    '  ctx.fillText(db, ix + iw - 12, 453);',
    '',
    '  const segs = 18;',
    '  for (let ch = 0; ch < 2; ch++) {',
    '    const my = 474 + ch * 22;',
    '    ctx.fillStyle = "#64748B"; ctx.font = "600 9px ui-monospace, monospace"; ctx.textAlign = "left";',
    '    ctx.fillText(ch === 0 ? "L" : "R", ix + 12, my + 6);',
    '    const level = clamp(audLive * (ch === 0 ? 1.0 : 0.92), 0.04, 1);',
    '    for (let s = 0; s < segs; s++) {',
    '      const sx = ix + 26 + s * 9.2;',
    '      const lit = (s / segs) < level;',
    '      ctx.fillStyle = lit ? (s > 14 ? "#F43F5E" : (s > 10 ? "#FACC15" : "#34D399")) : "rgba(255,255,255,0.06)";',
    '      rr(sx, my, 6.5, 12, 2); ctx.fill();',
    '    }',
    '  }',
    '});',
    '',
    '// ==================== 5) شريط التحكم الوسطي (y: 548..586) ====================',
    'withBuild("transport", () => {',
    '  rr(18, 548, 684, 38, 11);',
    '  ctx.fillStyle = CONFIG.surface; ctx.fill();',
    '  ctx.strokeStyle = CONFIG.border; ctx.stroke();',
    '',
    '  const ty = 567;',
    '  rr(30, ty - 10, 22, 20, 5);',
    '  ctx.fillStyle = "rgba(63, 185, 162, 0.16)"; ctx.fill();',
    '  ctx.fillStyle = CONFIG.accent;',
    '  if (env.phase === "play") {',
    '    ctx.fillRect(38, ty - 4.5, 2.5, 9); ctx.fillRect(42.5, ty - 4.5, 2.5, 9);',
    '  } else {',
    '    ctx.beginPath(); ctx.moveTo(38, ty - 4.5); ctx.lineTo(45.5, ty); ctx.lineTo(38, ty + 4.5); ctx.closePath(); ctx.fill();',
    '  }',
    '',
    '  ctx.textBaseline = "middle"; ctx.textAlign = "left";',
    '  ctx.fillStyle = "#E6ECEA"; ctx.font = "600 12.5px ui-monospace, monospace";',
    '  ctx.fillText(fmtTC(curT, CONFIG.fps) + " / " + fmtTC(dur, CONFIG.fps), 64, ty + 0.5);',
    '',
    '  const tabs = ["Timeline", "Curves", "Nodes"];',
    '  for (let i = 0; i < tabs.length; i++) {',
    '    const tx = 488 + i * 68;',
    '    rr(tx, ty - 10, 62, 20, 5);',
    '    ctx.fillStyle = i === 1 ? "rgba(63,185,162,0.16)" : "rgba(255,255,255,0.04)"; ctx.fill();',
    '    ctx.fillStyle = i === 1 ? CONFIG.accent : "#7E8A87";',
    '    ctx.font = "600 10px system-ui, sans-serif"; ctx.textAlign = "center";',
    '    ctx.fillText(tabs[i], tx + 31, ty + 0.5);',
    '  }',
    '});',
    '',
    '// ==================== 6) التايملاين المعقد + محرر المنحنيات (y: 594..1186) ====================',
    'const tlX = 18, tlY = 594, tlW = 684, tlH = 592;',
    'const outW = 176, rulerH = 32;',
    'const gridL = tlX + outW + 14, gridR = tlX + tlW - 16, gridW = gridR - gridL;',
    'const timeToX = (sec) => gridL + (clamp(sec, 0, dur) / dur) * gridW;',
    '',
    'withBuild("tl_shell", () => {',
    '  rr(tlX, tlY, tlW, tlH, 16);',
    '  ctx.fillStyle = CONFIG.surface; ctx.fill();',
    '  ctx.fillStyle = CONFIG.outlinerBg;',
    '  ctx.save(); rr(tlX, tlY, tlW, tlH, 16); ctx.clip();',
    '  ctx.fillRect(tlX, tlY, outW, tlH - 34);',
    '  ctx.fillStyle = CONFIG.surfaceAlt;',
    '  ctx.fillRect(tlX, tlY, tlW, rulerH);',
    '  ctx.strokeStyle = CONFIG.border;',
    '  ctx.beginPath();',
    '  ctx.moveTo(tlX, tlY + rulerH + 0.5); ctx.lineTo(tlX + tlW, tlY + rulerH + 0.5);',
    '  ctx.moveTo(tlX + outW + 0.5, tlY); ctx.lineTo(tlX + outW + 0.5, tlY + tlH - 34);',
    '  ctx.stroke();',
    '  ctx.restore();',
    '  rr(tlX, tlY, tlW, tlH, 16);',
    '  ctx.strokeStyle = CONFIG.border; ctx.lineWidth = 1.1; ctx.stroke();',
    '});',
    '',
    'withBuild("out_hdr", () => {',
    '  ctx.textBaseline = "middle"; ctx.font = "700 10px ui-monospace, monospace";',
    '  ctx.fillStyle = "#94A3B8"; ctx.textAlign = "left";',
    '  ctx.fillText("LAYERS", tlX + 14, tlY + 16.5);',
    '  ctx.fillStyle = "#5B6770"; ctx.textAlign = "right";',
    '  ctx.fillText("18", tlX + outW - 12, tlY + 16.5);',
    '});',
    '',
    'withBuild("ruler", () => {',
    '  for (let t = 0; t <= dur + 0.001; t += 0.2) {',
    '    const tx = timeToX(t);',
    '    const maj = Math.abs(t - Math.round(t)) < 0.01;',
    '    ctx.strokeStyle = maj ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.07)";',
    '    ctx.beginPath(); ctx.moveTo(tx, tlY + rulerH - (maj ? 9 : 4)); ctx.lineTo(tx, tlY + rulerH); ctx.stroke();',
    '    if (maj) {',
    '      ctx.fillStyle = "#7E8A87"; ctx.font = "500 10px ui-monospace, monospace"; ctx.textAlign = t === 0 ? "left" : "center";',
    '      ctx.fillText(Math.round(t) + "s", tx + (t === 0 ? 2 : 0), tlY + 12);',
    '      ctx.strokeStyle = "rgba(255,255,255,0.028)";',
    '      ctx.beginPath(); ctx.moveTo(tx, tlY + rulerH); ctx.lineTo(tx, tlY + tlH - 34); ctx.stroke();',
    '    }',
    '  }',
    '});',
    '',
    '// صفوف الـ Outliner',
    'function drawOutRow(y, h, name, badge, col, isSub, selected) {',
    '  if (selected) { ctx.fillStyle = "rgba(63,185,162,0.07)"; ctx.fillRect(tlX + 1, y, tlW - 2, h); }',
    '  ctx.strokeStyle = "rgba(255,255,255,0.04)";',
    '  ctx.beginPath(); ctx.moveTo(tlX + 1, y + h + 0.5); ctx.lineTo(tlX + tlW - 1, y + h + 0.5); ctx.stroke();',
    '  const my = y + h * 0.5;',
    '  ctx.fillStyle = col;',
    '  ctx.beginPath(); ctx.arc(tlX + (isSub ? 28 : 16), my, 3.2, 0, Math.PI * 2); ctx.fill();',
    '  ctx.fillStyle = selected ? "#FFFFFF" : (isSub ? "#A78BFA" : "#DDE5E3");',
    '  ctx.font = (selected ? "600 " : "500 ") + "11.5px system-ui, sans-serif";',
    '  ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText(name, tlX + (isSub ? 38 : 26), my + 0.5);',
    '  if (badge) {',
    '    rr(tlX + outW - 38, my - 8, 28, 16, 4);',
    '    ctx.fillStyle = "rgba(255,255,255,0.06)"; ctx.fill();',
    '    ctx.fillStyle = "#8C9895"; ctx.font = "600 9px ui-monospace, monospace"; ctx.textAlign = "center";',
    '    ctx.fillText(badge, tlX + outW - 24, my + 0.5);',
    '  }',
    '}',
    '',
    'withBuild("out_01", () => {',
    '  drawOutRow(626, 56, "Fluid_Wave", "2FX", "#38BDF8", false, false);',
    '  drawOutRow(682, 58, "Icon_Group", "4L",  "#94A3B8", false, false);',
    '});',
    'withBuild("out_23", () => {',
    '  drawOutRow(740, 58, "Wordmark",    "13L", "#3FB9A2", false, false);',
    '  drawOutRow(798, 52, "Writing_Dot", "PTH", "#A7E23C", false, true);',
    '});',
    'withBuild("out_4", () => {',
    '  ctx.fillStyle = "rgba(7,10,12,0.65)"; ctx.fillRect(tlX + 1, 850, tlW - 2, 132);',
    '  drawOutRow(850, 132, "Spring Curve", "", "#A78BFA", true, false);',
    '});',
    'withBuild("out_56", () => {',
    '  drawOutRow(982,  64, "SFX_Master", "WAV", "#FACC15", false, false);',
    '  drawOutRow(1046, 54, "BG_Plate",   "LCK", "#64748B", false, false);',
    '});',
    '',
    '// روابط التزامن خلف الشرائط',
    'withBuild("links", () => {',
    '  ctx.save(); ctx.setLineDash([3, 4]); ctx.strokeStyle = "rgba(63,185,162,0.34)"; ctx.lineWidth = 1.1;',
    '  const x1 = timeToX(1.04), x2 = timeToX(2.54);',
    '  ctx.beginPath(); ctx.moveTo(x1, 654); ctx.quadraticCurveTo(x1 - 16, 682, x1, 711); ctx.stroke();',
    '  ctx.beginPath(); ctx.moveTo(x2, 824); ctx.quadraticCurveTo(x2 - 16, 796, x2, 769); ctx.stroke();',
    '  ctx.restore();',
    '});',
    '',
    '// دالة رسم كيفريمات دقيقة',
    'function drawKfs(kfs, y) {',
    '  for (let i = 0; i < kfs.length; i++) {',
    '    const kx = timeToX(kfs[i]);',
    '    const hit = env.phase === "play" && Math.abs(curT - kfs[i]) < 0.08;',
    '    ctx.save(); ctx.translate(kx, y); ctx.rotate(Math.PI / 4);',
    '    const sz = hit ? 3.8 : 2.8;',
    '    ctx.fillStyle = hit ? CONFIG.lime : (curT >= kfs[i] && env.phase === "play" ? CONFIG.accent : "#181D20");',
    '    ctx.strokeStyle = "rgba(255,255,255,0.52)"; ctx.lineWidth = 0.9;',
    '    ctx.fillRect(-sz, -sz, sz*2, sz*2); ctx.strokeRect(-sz, -sz, sz*2, sz*2);',
    '    ctx.restore();',
    '  }',
    '}',
    '',
    '// الشرائط الأفقية في التايملاين',
    'withBuild("bar_fluid", () => {',
    '  const x1 = timeToX(0.06), x2 = timeToX(1.48);',
    '  rr(x1, 636, x2 - x1, 36, 9); ctx.fillStyle = "#F4F6F7"; ctx.fill();',
    '  ctx.fillStyle = "#151718"; ctx.font = "600 11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("Fluid", x1 + 10, 654.5);',
    '  rr(x2 - 42, 645, 34, 18, 5); ctx.fillStyle = "#26292C"; ctx.fill();',
    '  ctx.fillStyle = "#F3F4F6"; ctx.font = "600 9.5px ui-monospace, monospace"; ctx.textAlign = "center";',
    '  ctx.fillText("1.4s", x2 - 25, 654.5);',
    '  drawKfs([0.06, 1.04, 1.48], 672);',
    '});',
    '',
    'withBuild("bar_icon", () => {',
    '  const x1 = timeToX(1.02), x2 = timeToX(dur), ex = timeToX(1.62);',
    '  rr(x1, 693, x2 - x1, 38, 9);',
    '  const g = ctx.createLinearGradient(x1, 0, x2, 0); g.addColorStop(0, "#2B2F33"); g.addColorStop(1, "#1D2024");',
    '  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,0.09)"; ctx.stroke();',
    '  ctx.fillStyle = "rgba(255,255,255,0.05)"; ctx.fillRect(x1 + 2, 695, ex - x1, 34);',
    '  // تأثير Sheen الفرعي',
    '  const sx1 = timeToX(3.45), sx2 = timeToX(4.15);',
    '  rr(sx1, 699, sx2 - sx1, 26, 6); ctx.fillStyle = "rgba(63,185,162,0.24)"; ctx.fill();',
    '  ctx.strokeStyle = "rgba(63,185,162,0.5)"; ctx.stroke();',
    '  ctx.fillStyle = "#CFFAFE"; ctx.font = "600 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";',
    '  ctx.fillText("Sheen", (sx1 + sx2) * 0.5, 712.5);',
    '  ctx.fillStyle = "#E6ECEA"; ctx.font = "600 11px system-ui, sans-serif"; ctx.textAlign = "left";',
    '  ctx.fillText("Icon_Group", x1 + 10, 712.5);',
    '  drawKfs([1.02, 1.32, 1.62], 731);',
    '});',
    '',
    'withBuild("bar_word", () => {',
    '  const x1 = timeToX(1.46), x2 = timeToX(dur);',
    '  rr(x1, 751, x2 - x1, 38, 9);',
    '  const g = ctx.createLinearGradient(x1, 0, x2, 0); g.addColorStop(0, "#49AE9A"); g.addColorStop(0.45, "#1E5B4F"); g.addColorStop(1, "#0E2622");',
    '  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = "rgba(110,231,210,0.32)"; ctx.stroke();',
    '  ctx.fillStyle = "#F4F6F5"; ctx.font = "600 11.5px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("Wordmark  (13 layers)", x1 + 12, 767);',
    '  const stg = [1.46, 1.54, 1.56, 1.71, 1.85, 1.92, 2.00, 2.02, 2.15];',
    '  for (let s = 0; s < stg.length; s++) {',
    '    const sx = timeToX(stg[s]);',
    '    ctx.fillStyle = (env.phase === "play" && curT >= stg[s]) ? CONFIG.lime : "rgba(255,255,255,0.24)";',
    '    rr(sx, 781, 8, 2.5, 1); ctx.fill();',
    '  }',
    '  drawKfs([1.46, 2.15, 2.54, 2.98], 789);',
    '});',
    '',
    'withBuild("bar_dot", () => {',
    '  const x1 = timeToX(1.34), x2 = timeToX(3.55);',
    '  rr(x1, 807, x2 - x1, 34, 9); ctx.fillStyle = "rgba(63,185,162,0.22)"; ctx.fill();',
    '  ctx.strokeStyle = "rgba(63,185,162,0.58)"; ctx.stroke();',
    '  ctx.fillStyle = "#E6ECEA"; ctx.font = "600 11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("Writing_Dot", x1 + 10, 824.5);',
    '  drawKfs([1.34, 2.24, 2.54, 2.98, 3.55], 841);',
    '});',
    '',
    '// محرر منحنى الفيزياء (y: 850..982)',
    'withBuild("gr_grid", () => {',
    '  const gTop = 866, gBot = 966, gH = gBot - gTop;',
    '  ctx.strokeStyle = "rgba(255,255,255,0.05)"; ctx.lineWidth = 1;',
    '  [0, 0.5, 1].forEach(f => {',
    '    const gy = gBot - f * gH; ctx.beginPath(); ctx.moveTo(gridL, gy); ctx.lineTo(gridR, gy); ctx.stroke();',
    '  });',
    '  ctx.fillStyle = "rgba(167,139,250,0.05)";',
    '  ctx.fillRect(timeToX(1.34), gTop, timeToX(3.55) - timeToX(1.34), gH);',
    '});',
    '',
    'withBuild("gr_spline", () => {',
    '  const gTop = 866, gBot = 966, gH = gBot - gTop;',
    '  const steps = 96;',
    '  ctx.save(); ctx.beginPath();',
    '  for (let s = 0; s <= steps; s++) {',
    '    const sec = 1.34 + (s / steps) * (3.55 - 1.34);',
    '    const px = timeToX(sec), py = gBot - evalSpring(sec) * gH;',
    '    if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);',
    '  }',
    '  ctx.strokeStyle = "#A78BFA"; ctx.lineWidth = 2; ctx.stroke();',
    '  ctx.lineTo(timeToX(3.55), gBot); ctx.lineTo(timeToX(1.34), gBot); ctx.closePath();',
    '  const fg = ctx.createLinearGradient(0, gTop, 0, gBot);',
    '  fg.addColorStop(0, "rgba(167,139,250,0.22)"); fg.addColorStop(1, "rgba(167,139,250,0)");',
    '  ctx.fillStyle = fg; ctx.fill();',
    '  if (env.phase === "play" && curT >= 1.34 && curT <= 3.55) {',
    '    const tx = timeToX(curT), ty = gBot - evalSpring(curT) * gH;',
    '    ctx.fillStyle = CONFIG.lime; ctx.beginPath(); ctx.arc(tx, ty, 4, 0, Math.PI * 2); ctx.fill();',
    '  }',
    '  ctx.restore();',
    '});',
    '',
    'withBuild("gr_handle", () => {',
    '  const gBot = 966, gH = 100;',
    '  const ax = timeToX(2.54), ay = gBot - evalSpring(2.54) * gH;',
    '  ctx.strokeStyle = "rgba(230,236,234,0.45)"; ctx.lineWidth = 1;',
    '  ctx.beginPath(); ctx.moveTo(ax - 26, ay); ctx.lineTo(ax + 24, ay); ctx.stroke();',
    '  [ax - 26, ax + 24].forEach(hx => {',
    '    ctx.fillStyle = CONFIG.surface; ctx.beginPath(); ctx.arc(hx, ay, 2.8, 0, Math.PI * 2); ctx.fill();',
    '    ctx.strokeStyle = "#E6ECEA"; ctx.stroke();',
    '  });',
    '  [1.34, 2.24, 2.54, 2.98, 3.55].forEach(kt => {',
    '    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(timeToX(kt), gBot - evalSpring(kt) * gH, 2.6, 0, Math.PI * 2); ctx.fill();',
    '  });',
    '});',
    '',
    '// شريط الصوت والموجة عالية الكثافة (y: 982..1046)',
    'withBuild("sfx_box", () => {',
    '  const x1 = timeToX(0.06), x2 = timeToX(2.98);',
    '  rr(x1, 993, x2 - x1, 42, 8); ctx.fillStyle = "rgba(250,204,21,0.08)"; ctx.fill();',
    '  ctx.strokeStyle = "rgba(250,204,21,0.34)"; ctx.stroke();',
    '});',
    '',
    'withBuild("sfx_wave", () => {',
    '  const x1 = timeToX(0.06) + 6, x2 = timeToX(2.98) - 6;',
    '  const n = 58, mid = 1014;',
    '  for (let i = 0; i < n; i++) {',
    '    const frac = i / (n - 1);',
    '    const sec = 0.06 + frac * (2.98 - 0.06);',
    '    const amp = evalAudio(sec, i);',
    '    const hh = Math.max(1.5, amp * 16);',
    '    const played = env.phase === "play" && curT >= sec;',
    '    ctx.fillStyle = played ? "rgba(250,204,21,0.82)" : "rgba(250,204,21,0.32)";',
    '    ctx.fillRect(x1 + frac * (x2 - x1), mid - hh, 1.8, hh * 2);',
    '  }',
    '});',
    '',
    '// طبقة الخلفية المقفلة (y: 1046..1100)',
    'withBuild("bar_bg", () => {',
    '  const x1 = timeToX(0), x2 = timeToX(dur);',
    '  rr(x1, 1054, x2 - x1, 34, 8); ctx.fillStyle = "rgba(255,255,255,0.04)"; ctx.fill();',
    '  ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.stroke();',
    '  ctx.fillStyle = "#64748B"; ctx.font = "500 10.5px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '  ctx.fillText("146928.jpg  •  LOCKED", x1 + 12, 1071.5);',
    '});',
    '',
    '// معينات المراحل السفلية والكبسولات (y: 1100..1152)',
    'withBuild("miles", () => {',
    '  const my = 1126;',
    '  [{ t: 1.04, l: "Impact" }, { t: 2.54, l: "Elastic Snap" }, { t: 4.15, l: "Lockup" }].forEach(m => {',
    '    const mx = timeToX(m.t);',
    '    const lit = env.phase === "play" && curT >= m.t;',
    '    ctx.save(); ctx.translate(mx, my); ctx.rotate(Math.PI / 4);',
    '    rr(-7, -7, 14, 14, 3.5); ctx.fillStyle = lit ? "#225B50" : "#22262A"; ctx.fill();',
    '    ctx.strokeStyle = lit ? CONFIG.accent : "rgba(255,255,255,0.14)"; ctx.stroke(); ctx.restore();',
    '    ctx.fillStyle = lit ? "#E6ECEA" : "#7E8A87"; ctx.font = "500 11.5px system-ui, sans-serif";',
    '    ctx.textAlign = "left"; ctx.textBaseline = "middle";',
    '    ctx.fillText(m.l, mx + 14, my + 0.5);',
    '  });',
    '  [5.58, 5.82, 6.06].forEach((ct, idx) => {',
    '    rr(timeToX(ct) - 5, my - 12, 10, 24, 5);',
    '    ctx.fillStyle = idx === 2 ? "#F5F6F7" : (idx === 1 ? "#333A3F" : "#22262A"); ctx.fill();',
    '  });',
    '});',
    '',
    '// تذييل التايملاين (y: 1152..1186)',
    'withBuild("tl_foot", () => {',
    '  ctx.fillStyle = "#0B0E11"; ctx.fillRect(tlX + 1, 1152, tlW - 2, 33);',
    '  ctx.strokeStyle = CONFIG.border; ctx.beginPath(); ctx.moveTo(tlX, 1152.5); ctx.lineTo(tlX + tlW, 1152.5); ctx.stroke();',
    '  ctx.fillStyle = "#64748B"; ctx.font = "500 10px ui-monospace, monospace"; ctx.textBaseline = "middle";',
    '  ctx.textAlign = "left"; ctx.fillText("WORK AREA  0.00s – " + dur.toFixed(2) + "s", tlX + 14, 1169);',
    '  ctx.textAlign = "right"; ctx.fillText("XMOTION ENGINE", tlX + tlW - 14, 1169);',
    '});',
    '',
    '// مؤشر التشغيل Playhead',
    'withBuild("playhead", () => {',
    '  const px = timeToX(curT);',
    '  ctx.strokeStyle = CONFIG.accent; ctx.lineWidth = 1.6;',
    '  ctx.beginPath(); ctx.moveTo(px, tlY + 20); ctx.lineTo(px, 1152); ctx.stroke();',
    '  ctx.fillStyle = CONFIG.accent;',
    '  ctx.beginPath(); ctx.moveTo(px - 6, tlY + 14); ctx.lineTo(px + 6, tlY + 14); ctx.lineTo(px + 6, tlY + 22); ctx.lineTo(px, tlY + 28); ctx.lineTo(px - 6, tlY + 22); ctx.closePath(); ctx.fill();',
    '});',
    '',
    '// ==================== 7) طبقة الوكلاء السبعة + إطارات Figma + خطوط المحاذاة ====================',
    'if (totalT < introDur + 0.08) {',
    '  const overlayFade = totalT < introDur - 0.35 ? 1 : (1 - smoothstep(introDur - 0.35, introDur + 0.02, totalT));',
    '',
    '  // رسم خطوط المحاذاة الليزرية وإطارات التحديد النشطة للوكلاء أثناء السحب',
    '  for (let a = 0; a < 7; a++) {',
    '    const st = getAgentState(a, totalT);',
    '    const ag = CONFIG.agents[a];',
    '    if (st.mode === "drag" && st.task) {',
    '      const tk = st.task;',
    '      const bw = Math.max(8, tk.w * (0.12 + 0.88 * st.prog));',
    '      const bh = Math.max(8, tk.h * (0.12 + 0.88 * st.prog));',
    '      const col = tk.red ? CONFIG.selectRed : CONFIG.selectBlue;',
    '',
    '      ctx.save();',
    '      ctx.globalAlpha = overlayFade;',
    '      // خطوط محاذاة ذكية ممتدة على كامل الشاشة + علامات + + +',
    '      ctx.strokeStyle = tk.red ? "rgba(244,63,94,0.34)" : "rgba(59,130,246,0.30)";',
    '      ctx.lineWidth = 0.9;',
    '      ctx.beginPath();',
    '      ctx.moveTo(0, tk.y); ctx.lineTo(W, tk.y);',
    '      ctx.moveTo(tk.x, 0); ctx.lineTo(tk.x, H);',
    '      ctx.stroke();',
    '',
    '      // علامات + + + على خط المسار تماماً مثل الفيديو المرجعي',
    '      ctx.strokeStyle = ag.color;',
    '      ctx.lineWidth = 1.1;',
    '      for (let c = 1; c <= 4; c++) {',
    '        const cx = tk.x + (bw * c) / 5, cy = tk.y - 8;',
    '        ctx.beginPath(); ctx.moveTo(cx - 2.5, cy); ctx.lineTo(cx + 2.5, cy); ctx.moveTo(cx, cy - 2.5); ctx.lineTo(cx, cy + 2.5); ctx.stroke();',
    '      }',
    '',
    '      // مربع التحديد السلكي + تعبئة خفيفة',
    '      ctx.fillStyle = tk.red ? "rgba(244,63,94,0.08)" : "rgba(59,130,246,0.09)";',
    '      ctx.fillRect(tk.x, tk.y, bw, bh);',
    '      ctx.strokeStyle = col;',
    '      ctx.lineWidth = 1.3;',
    '      ctx.strokeRect(tk.x, tk.y, bw, bh);',
    '',
    '      // مقابض الزوايا الأربع البيضاء',
    '      [[tk.x, tk.y], [tk.x + bw, tk.y], [tk.x, tk.y + bh], [tk.x + bw, tk.y + bh]].forEach(([hx, hy]) => {',
    '        ctx.fillStyle = "#FFFFFF";',
    '        ctx.fillRect(hx - 2.5, hy - 2.5, 5, 5);',
    '        ctx.strokeStyle = col; ctx.lineWidth = 1;',
    '        ctx.strokeRect(hx - 2.5, hy - 2.5, 5, 5);',
    '      });',
    '',
    '      // كبسولة الأبعاد الحية بالبكسل (مثل Figma)',
    '      const dimTxt = Math.round(bw) + " × " + Math.round(bh);',
    '      ctx.font = "600 9.5px ui-monospace, monospace";',
    '      const dw = ctx.measureText(dimTxt).width + 10;',
    '      rr(tk.x + bw * 0.5 - dw * 0.5, tk.y + bh + 5, dw, 16, 4);',
    '      ctx.fillStyle = col; ctx.fill();',
    '      ctx.fillStyle = "#FFFFFF"; ctx.textAlign = "center"; ctx.textBaseline = "middle";',
    '      ctx.fillText(dimTxt, tk.x + bw * 0.5, tk.y + bh + 13.5);',
    '      ctx.restore();',
    '    }',
    '  }',
    '',
    '  // رسم مؤشرات الوكلاء الـ 7 مع ذيول الحركة المضيئة وشارات الأسماء',
    '  for (let a = 0; a < 7; a++) {',
    '    const cur = getAgentState(a, totalT);',
    '    if (cur.mode === "done") continue;',
    '    const ag = CONFIG.agents[a];',
    '',
    '    // ذيل مذنّب مضيء خلف كل مؤشر',
    '    ctx.save();',
    '    ctx.lineCap = "round";',
    '    const trailN = 9;',
    '    for (let s = 0; s < trailN; s++) {',
    '      const p0 = getAgentState(a, Math.max(0, totalT - (s / trailN) * 0.14));',
    '      const p1 = getAgentState(a, Math.max(0, totalT - ((s + 1) / trailN) * 0.14));',
    '      const frac = 1 - s / trailN;',
    '      ctx.strokeStyle = ag.color;',
    '      ctx.globalAlpha = frac * frac * 0.65;',
    '      ctx.lineWidth = Math.max(1, frac * 4.5);',
    '      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();',
    '    }',
    '    ctx.restore();',
    '',
    '    // سهم المؤشر الحاد + توهج خفيف',
    '    ctx.save();',
    '    ctx.translate(cur.x, cur.y);',
    '    ctx.shadowColor = ag.color;',
    '    ctx.shadowBlur = 10;',
    '    ctx.fillStyle = ag.color;',
    '    ctx.strokeStyle = "#07090B";',
    '    ctx.lineWidth = 1.4;',
    '    ctx.beginPath();',
    '    ctx.moveTo(0, 0);',
    '    ctx.lineTo(0, 17);',
    '    ctx.lineTo(4.8, 12.6);',
    '    ctx.lineTo(9.2, 18.5);',
    '    ctx.lineTo(11.6, 17.0);',
    '    ctx.lineTo(7.4, 11.2);',
    '    ctx.lineTo(13.2, 10.6);',
    '    ctx.closePath();',
    '    ctx.fill();',
    '    ctx.stroke();',
    '    ctx.restore();',
    '',
    '    // شارة اسم الوكيل بجانب السهم',
    '    if (cur.mode !== "orbit") {',
    '      ctx.save();',
    '      ctx.font = "700 9px ui-monospace, monospace";',
    '      const nw = ctx.measureText(ag.name).width + 10;',
    '      rr(cur.x + 12, cur.y + 12, nw, 15, 4);',
    '      ctx.fillStyle = ag.color; ctx.fill();',
    '      ctx.fillStyle = "#07090B"; ctx.textAlign = "center"; ctx.textBaseline = "middle";',
    '      ctx.fillText(ag.name, cur.x + 12 + nw * 0.5, cur.y + 19.8);',
    '      ctx.restore();',
    '    }',
    '  }',
    '}',
    '',
    '// ==================== 8) كبسولة حالة الوكلاء السفلية العائمة (y: 1204..1246) ====================',
    'const dockW = 470, dockH = 40, dockX = (W - dockW) * 0.5, dockY = 1206;',
    'ctx.save();',
    'ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 22; ctx.shadowOffsetY = 6;',
    'rr(dockX, dockY, dockW, dockH, 99);',
    'ctx.fillStyle = "rgba(17, 21, 25, 0.94)"; ctx.fill();',
    'ctx.restore();',
    'rr(dockX, dockY, dockW, dockH, 99);',
    'ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1; ctx.stroke();',
    '',
    '// النقاط السبع الملوّنة للوكلاء',
    'for (let a = 0; a < 7; a++) {',
    '  ctx.fillStyle = CONFIG.agents[a].color;',
    '  ctx.beginPath(); ctx.arc(dockX + 20 + a * 11, dockY + 20, 3.6, 0, Math.PI * 2); ctx.fill();',
    '}',
    '',
    'ctx.textBaseline = "middle";',
    'if (env.phase === "build") {',
    '  const pct = clamp(builtCount / TASKS.length, 0, 1);',
    '  ctx.fillStyle = "#E6ECEA"; ctx.font = "600 11.5px ui-monospace, monospace"; ctx.textAlign = "left";',
    '  ctx.fillText("7 agents · " + builtCount + " / " + TASKS.length + " layers", dockX + 104, dockY + 20.5);',
    '',
    '  // شريط تقدم البناء الحي',
    '  rr(dockX + 298, dockY + 16.5, 110, 7, 4);',
    '  ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fill();',
    '  rr(dockX + 298, dockY + 16.5, Math.max(6, 110 * pct), 7, 4);',
    '  const pg = ctx.createLinearGradient(dockX + 298, 0, dockX + 408, 0);',
    '  pg.addColorStop(0, "#38BDF8"); pg.addColorStop(1, "#A7E23C");',
    '  ctx.fillStyle = pg; ctx.fill();',
    '',
    '  ctx.fillStyle = "#94A3B8"; ctx.textAlign = "right";',
    '  ctx.fillText(totalT.toFixed(1) + "s", dockX + dockW - 18, dockY + 20.5);',
    '} else {',
    '  ctx.fillStyle = "#E6ECEA"; ctx.font = "600 11.5px ui-monospace, monospace"; ctx.textAlign = "left";',
    '  ctx.fillText("Built by 7 agents in " + introDur.toFixed(1) + "s", dockX + 104, dockY + 20.5);',
    '  rr(dockX + dockW - 104, dockY + 10, 86, 20, 99);',
    '  ctx.fillStyle = "rgba(167, 226, 60, 0.16)"; ctx.fill();',
    '  ctx.fillStyle = CONFIG.lime; ctx.font = "700 9.5px ui-monospace, monospace"; ctx.textAlign = "center";',
    '  ctx.fillText("● LIVE PLAY", dockX + dockW - 61, dockY + 20.5);',
    '}'
  ].join('\n');

  // ================== 1) أيقونة استوديو 9:16 في الشريط الأيسر ==================
  function ensureShowcaseButton() {
    let btn = document.getElementById('btn-reel-showcase');
    if (btn) return btn;
    const keyBtn = document.getElementById('btn-key-scripts');
    const groups = document.querySelectorAll('.left-bar .lb-group');
    const parent = (keyBtn && keyBtn.parentNode) || groups[1] || groups[0];
    if (!parent) return null;

    btn = document.createElement('button');
    btn.className = 'ico-btn';
    btn.id = 'btn-reel-showcase';
    btn.title = 'استوديو 9:16 (بناء 7 وكلاء AI + عرض احترافي وتصدير)';
    btn.style.color = '#34D399';
    btn.innerHTML = '<i data-lucide="clapperboard"></i>';

    if (keyBtn && keyBtn.parentNode === parent) {
      parent.insertBefore(btn, keyBtn.nextSibling);
    } else {
      parent.prepend(btn);
    }
    return btn;
  }

  // ================== 2) واجهة الاستوديو ==================
  const oldModal = document.getElementById('reel-showcase-modal');
  if (oldModal) oldModal.remove();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="reel-showcase-modal">
    <div class="modal-box" style="max-width:480px;width:96vw;padding:0;overflow:hidden;">
      <div class="modal-h" style="padding:10px 12px;">
        <strong style="color:#48B8A2;display:flex;align-items:center;gap:6px;font-size:13px;">
          <i data-lucide="clapperboard" style="width:16px;height:16px"></i>
          استوديو 9:16 — 7 وكلاء AI
          <span style="font-size:9px;background:rgba(167,226,60,0.16);color:#A7E23C;padding:2px 6px;border-radius:5px;">SWARM PRO</span>
        </strong>
        <button class="ico-btn" id="rs-close" style="width:28px;height:28px"><i data-lucide="x"></i></button>
      </div>

      <div style="display:flex;gap:6px;padding:8px 12px 0 12px;">
        <button type="button" id="rs-tab-view" class="btn primary" style="flex:1;height:30px;font-size:11px;justify-content:center;gap:5px;">
          <i data-lucide="monitor-play" style="width:13px;height:13px"></i><span>المعاينة والتصدير</span>
        </button>
        <button type="button" id="rs-tab-code" class="btn sec" style="flex:1;height:30px;font-size:11px;justify-content:center;gap:5px;">
          <i data-lucide="code-2" style="width:13px;height:13px"></i><span>كود الوكلاء والتايملاين</span>
        </button>
      </div>

      <div class="modal-body" style="padding:10px 12px;gap:8px;max-height:74vh;overflow-y:auto;">
        <div id="rs-err" style="display:none;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);color:#FCA5A5;font-size:11px;padding:7px 9px;border-radius:8px;font-family:monospace;direction:ltr;text-align:left;word-break:break-word;"></div>

        <div id="rs-pane-view" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:center;align-items:center;background:#050708;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:8px;position:relative;">
            <canvas id="rs-canvas" width="720" height="1280" style="height:48vh;max-height:420px;width:auto;aspect-ratio:9/16;border-radius:10px;box-shadow:0 12px 34px rgba(0,0,0,0.65);background:#07090B;"></canvas>
            <div id="rs-rec-badge" style="display:none;position:absolute;top:14px;left:14px;background:rgba(239,68,68,0.92);color:#fff;font-size:10px;font-weight:800;padding:3px 8px;border-radius:99px;">● REC 9:16</div>
          </div>

          <div style="display:flex;align-items:center;gap:8px;background:#0B0E11;padding:6px 10px;border-radius:9px;border:1px solid var(--border);">
            <span id="rs-cur-time" style="font-family:monospace;font-size:11px;color:#48B8A2;min-width:42px;">0.00s</span>
            <input type="range" id="rs-scrub" min="0" max="10.70" step="0.02" value="0" style="flex:1;accent-color:#48B8A2;">
            <span id="rs-max-time" style="font-family:monospace;font-size:11px;color:#94A3B8;min-width:38px;text-align:left;">10.7s</span>
          </div>

          <div id="rs-prog-wrap" style="display:none;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;color:#94A3B8;font-weight:700;">
              <span id="rs-prog-label">جاري التصدير 9:16...</span>
              <span id="rs-prog-pct" style="color:#48B8A2;font-family:monospace;">0%</span>
            </div>
            <div style="height:6px;background:#111827;border-radius:99px;overflow:hidden;">
              <div id="rs-prog-bar" style="height:100%;width:0%;background:linear-gradient(90deg,#38BDF8,#A7E23C);transition:width 0.12s linear;"></div>
            </div>
          </div>
        </div>

        <div id="rs-pane-code" style="display:none;flex-direction:column;gap:7px;">
          <div style="display:flex;gap:6px;justify-content:space-between;align-items:center;">
            <span style="font-size:10.5px;color:#94A3B8;font-weight:700;">كود الوكلاء والتايملاين المستقل (ctx, env)</span>
            <div style="display:flex;gap:5px;">
              <button type="button" id="rs-copy-code" class="btn sec" style="height:26px;font-size:10px;padding:0 8px;">نسخ</button>
              <button type="button" id="rs-reset-code" class="btn sec" style="height:26px;font-size:10px;padding:0 8px;color:#FBBF24;">استعادة</button>
            </div>
          </div>
          <textarea id="rs-code-area" spellcheck="false" style="width:100%;height:46vh;min-height:270px;background:#070A0C;color:#E2E8F0;border:1px solid rgba(72,184,162,0.35);border-radius:10px;padding:10px;font-family:monospace;font-size:11.5px;line-height:1.45;direction:ltr;text-align:left;resize:none;outline:none;tab-size:2;"></textarea>
          <button type="button" id="rs-apply-code" class="btn primary" style="width:100%;height:34px;justify-content:center;gap:6px;background:linear-gradient(135deg,#2A7B6D,#1A5349);border-color:#48B8A2;">
            <i data-lucide="check" style="width:14px;height:14px"></i><span>تطبيق الكود ومعاينة النتيجة</span>
          </button>
        </div>
      </div>

      <div class="modal-f" style="padding:9px 12px;gap:6px;">
        <button type="button" class="btn sec" id="rs-play" style="flex:0.9;justify-content:center;gap:5px;">
          <i data-lucide="play" style="width:14px;height:14px"></i><span>معاينة</span>
        </button>
        <button type="button" class="btn primary" id="rs-export" style="flex:1.4;justify-content:center;gap:6px;background:linear-gradient(135deg,#2A7B6D,#174C42);border-color:#48B8A2;">
          <i data-lucide="download" style="width:15px;height:15px"></i><span>تصدير 9:16 MP4</span>
        </button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap.firstElementChild);

  const modal      = document.getElementById('reel-showcase-modal');
  const rsCanvas   = document.getElementById('rs-canvas');
  const rctx       = rsCanvas.getContext('2d');
  const btnClose   = document.getElementById('rs-close');
  const btnPlay    = document.getElementById('rs-play');
  const btnExport  = document.getElementById('rs-export');
  const tabView    = document.getElementById('rs-tab-view');
  const tabCode    = document.getElementById('rs-tab-code');
  const paneView   = document.getElementById('rs-pane-view');
  const paneCode   = document.getElementById('rs-pane-code');
  const codeArea   = document.getElementById('rs-code-area');
  const btnApply   = document.getElementById('rs-apply-code');
  const btnReset   = document.getElementById('rs-reset-code');
  const btnCopy    = document.getElementById('rs-copy-code');
  const errBox     = document.getElementById('rs-err');
  const scrubInp   = document.getElementById('rs-scrub');
  const curTimeEl  = document.getElementById('rs-cur-time');
  const maxTimeEl  = document.getElementById('rs-max-time');
  const progWrap   = document.getElementById('rs-prog-wrap');
  const progBar    = document.getElementById('rs-prog-bar');
  const progPct    = document.getElementById('rs-prog-pct');
  const progLabel  = document.getElementById('rs-prog-label');
  const recBadge   = document.getElementById('rs-rec-badge');

  // ================== 3) حالة محرك التمهيد + العرض ==================
  const RS = {
    open: false,
    exporting: false,
    runningSeq: false,
    stageStarted: false,
    playStartPerf: 0,
    timelineT: 0,
    introDur: 4.20,
    endT: 6.50,
    rafId: null,
    renderFn: null,
    scrubbing: false
  };

  function getSavedCode() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && saved.trim().length > 20) return saved;
    } catch (e) {}
    return DEFAULT_SHOWCASE_CODE;
  }

  function parseIntroDur(codeStr) {
    const m = String(codeStr || '').match(/introDur\s*:\s*([0-9.]+)/);
    if (!m) return 0;
    const v = parseFloat(m[1]);
    return isFinite(v) && v >= 0 ? v : 0;
  }

  function syncDurationUI() {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    const clips = (st && Array.isArray(st.clips)) ? st.clips : [];
    const projD = clips.length ? Math.max(2, ...clips.map(c => (Number(c.start) || 0) + (Number(c.dur) || 0))) : 6.50;
    RS.endT = projD;
    const totalD = RS.introDur + RS.endT;
    scrubInp.max = totalD.toFixed(2);
    maxTimeEl.textContent = totalD.toFixed(1) + 's';
    return totalD;
  }

  function compileUserCode(codeStr, silent) {
    try {
      const fn = new Function('ctx', 'env', codeStr);
      RS.renderFn = fn;
      RS.introDur = parseIntroDur(codeStr);
      syncDurationUI();
      errBox.style.display = 'none';
      errBox.textContent = '';
      try { localStorage.setItem(STORAGE_KEY, codeStr); } catch (e) {}
      if (!silent && typeof toast === 'function') toast('تم تطبيق كود الوكلاء الـ 7 والتايملاين بنجاح');
      return true;
    } catch (e) {
      errBox.style.display = 'block';
      errBox.textContent = 'Syntax Error: ' + (e.message || e);
      return false;
    }
  }

  function resetAudioAndStage() {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    if (!st) return;
    st.selectedId = null;
    if (typeof updateInspector === 'function') updateInspector();
    if (st.duration < RS.endT) st.duration = RS.endT;
    st.playing = false;
    st.time = 0;
    st.lastTs = 0;

    ['_xmInDriveWriteSfx', '_xmCinemaSfx', '_xmCinemaSfxV2', '_xmCinemaSfxV3', '_xmSwarmSfx'].forEach(k => {
      if (window[k] && window[k].fired) {
        window[k].fired.clear();
        window[k].lastT = -1;
      }
    });

    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    try {
      if (AC) {
        ctx = new AC();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      }
    } catch (e) {}

    if (Array.isArray(st.clips)) {
      for (const c of st.clips) {
        if ((c.type === 'video' || c.type === 'audio') && c._el) {
          try { c._el.pause(); c._el.currentTime = 0; } catch (e) {}
          if (ctx && !c._el.__xmAudioRouted) {
            try {
              const src = ctx.createMediaElementSource(c._el);
              src.connect(ctx.destination);
              c._el.__xmAudioRouted = true;
            } catch (e) {}
          }
        }
      }
    }
  }

  function triggerStagePlaybackNow() {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    if (!st) return;
    ['_xmInDriveWriteSfx', '_xmCinemaSfx', '_xmCinemaSfxV2', '_xmCinemaSfxV3'].forEach(k => {
      if (window[k] && window[k].fired) {
        window[k].fired.clear();
        window[k].lastT = -1;
      }
    });
    st.time = 0;
    st.lastTs = 0;
    st.playing = true;
    if (typeof updatePlayIcon === 'function') updatePlayIcon();
    if (typeof syncScrollToTime === 'function') syncScrollToTime();
  }

  function updatePlayButtonVisual(isPlaying) {
    btnPlay.innerHTML = isPlaying
      ? '<i data-lucide="pause" style="width:14px;height:14px"></i><span>إيقاف</span>'
      : '<i data-lucide="play" style="width:14px;height:14px"></i><span>معاينة</span>';
    if (window.lucide) lucide.createIcons();
  }

  function renderFrameNow() {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    const stageCanvas = document.getElementById('stage-canvas');

    if (RS.runningSeq) {
      if (!RS.stageStarted) {
        RS.timelineT = (performance.now() - RS.playStartPerf) / 1000;
        if (st) { st.playing = false; st.time = 0; }
        if (RS.timelineT >= RS.introDur) {
          RS.stageStarted = true;
          RS.timelineT = RS.introDur;
          triggerStagePlaybackNow();
        }
      } else {
        const sTime = st ? Math.max(0, Number(st.time) || 0) : 0;
        RS.timelineT = RS.introDur + sTime;
        if (!RS.exporting && (!st || !st.playing || sTime >= RS.endT - 0.04)) {
          RS.runningSeq = false;
          if (st) st.playing = false;
          if (typeof updatePlayIcon === 'function') updatePlayIcon();
          updatePlayButtonVisual(false);
        }
      }
    }

    const totalD = RS.introDur + RS.endT;
    const totalT = Math.max(0, Math.min(totalD, RS.timelineT));
    const phase = totalT < RS.introDur ? 'build' : 'play';
    const stageT = phase === 'play' ? Math.max(0, totalT - RS.introDur) : 0;

    if (!RS.scrubbing) {
      scrubInp.value = totalT.toFixed(2);
    }
    curTimeEl.textContent = totalT.toFixed(2) + 's';

    if (!RS.renderFn) return;
    const env = {
      W: rsCanvas.width,
      H: rsCanvas.height,
      totalT: totalT,
      introDur: RS.introDur,
      phase: phase,
      t: stageT,
      dur: RS.endT,
      playing: Boolean(RS.runningSeq || (st && st.playing)),
      stage: stageCanvas,
      clips: (st && st.clips) ? st.clips : []
    };

    try {
      rctx.save();
      RS.renderFn(rctx, env);
      rctx.restore();
      if (errBox.style.display !== 'none' && !errBox.textContent.startsWith('Syntax')) {
        errBox.style.display = 'none';
      }
    } catch (e) {
      rctx.restore();
      errBox.style.display = 'block';
      errBox.textContent = 'Runtime Error: ' + (e.message || e);
    }
  }

  function loopShowcase() {
    if (!RS.open) return;
    renderFrameNow();
    RS.rafId = requestAnimationFrame(loopShowcase);
  }

  // ================== 4) تصدير 9:16 MP4 (تمهيد الوكلاء الـ 7 + العرض الكامل بالصوت) ==================
  function saveShowcaseBlob(blob, fallbackMime, onDone) {
    const sizeKB = Math.max(1, Math.round(blob.size / 1024));
    const reader = new FileReader();
    reader.onerror = () => onDone(false, 'فشل قراءة بيانات الفيديو');
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const marker = ';base64,';
      const idx = res.indexOf(marker);
      const b64 = (idx !== -1 ? res.slice(idx + marker.length) : '').replace(/\s+/g, '');
      if (!b64 || b64.length < 32) {
        onDone(false, 'الملف المسجّل فارغ');
        return;
      }

      let ext = /mp4/i.test(fallbackMime) ? 'mp4' : 'webm';
      try {
        const head = atob(b64.slice(0, 16));
        const b0 = head.charCodeAt(0), b1 = head.charCodeAt(1), b2 = head.charCodeAt(2), b3 = head.charCodeAt(3);
        if (head.slice(4, 8) === 'ftyp') ext = 'mp4';
        else if (b0 === 0x1A && b1 === 0x45 && b2 === 0xDF && b3 === 0xA3) ext = 'webm';
      } catch (e) {}

      const name = 'x_7agents_9x16_' + Date.now() + '.' + ext;

      if (window.Native && typeof Native.saveBase64Chunk === 'function') {
        const CHUNK = 262144;
        let savedPath = '';
        for (let off = 0; off < b64.length; off += CHUNK) {
          savedPath = Native.saveBase64Chunk('x_motion_exports', name, b64.slice(off, off + CHUNK), off > 0);
          if (!savedPath) {
            const err = typeof Native.getLastSaveError === 'function' ? Native.getLastSaveError() : 'خطأ تخزين';
            onDone(false, 'فشل الحفظ: ' + err);
            return;
          }
        }
        if (ext === 'mp4' && typeof Native.finalizeMp4 === 'function') {
          try { savedPath = Native.finalizeMp4(savedPath) || savedPath; } catch (e) {}
        } else if (typeof Native.scanSavedFile === 'function') {
          try { Native.scanSavedFile(savedPath); } catch (e) {}
        }
        onDone(true, 'تم تصدير 9:16 ' + ext.toUpperCase() + ' (' + sizeKB + ' KB): ' + name);
        return;
      }

      if (window.Native && typeof Native.saveBase64 === 'function') {
        if (Native.saveBase64('x_motion_exports', name, b64)) {
          onDone(true, 'تم تصدير 9:16 ' + ext.toUpperCase() + ' (' + sizeKB + ' KB): ' + name);
          return;
        }
      }
      onDone(false, 'تعذر حفظ الفيديو على الجهاز');
    };
    reader.readAsDataURL(blob);
  }

  function startShowcaseExport() {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    const notify = (m) => { if (typeof toast === 'function') toast(m); };
    if (RS.exporting) return;
    if (!compileUserCode(codeArea.value, true)) {
      setTab('code');
      notify('صحّح خطأ الكود أولاً قبل التصدير');
      return;
    }
    if (typeof MediaRecorder === 'undefined' || typeof rsCanvas.captureStream !== 'function') {
      notify('التصدير غير مدعوم على هذا الجهاز');
      return;
    }

    setTab('view');
    RS.runningSeq = false;
    RS.stageStarted = false;
    RS.timelineT = 0;
    resetAudioAndStage();
    renderFrameNow();

    const totalD = RS.introDur + RS.endT;
    const modes = [
      { mimes: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'], audio: true },
      { mimes: ['video/webm;codecs=vp8,opus', 'video/webm;codecs=h264,opus', 'video/webm'], audio: true },
      { mimes: ['video/webm;codecs=vp8', 'video/webm'], audio: false }
    ];

    const runMode = (modeIdx) => {
      const cfg = modes[modeIdx];
      if (!cfg) {
        RS.exporting = false;
        RS.runningSeq = false;
        btnExport.disabled = false;
        recBadge.style.display = 'none';
        progWrap.style.display = 'none';
        notify('فشل التصدير بجميع الصيغ');
        return;
      }

      let chosenMime = '';
      for (const mt of cfg.mimes) {
        try { if (MediaRecorder.isTypeSupported(mt)) { chosenMime = mt; break; } } catch (e) {}
      }
      if (!chosenMime) { runMode(modeIdx + 1); return; }

      let stream = rsCanvas.captureStream(30);
      if (cfg.audio) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          const ctx = AC ? new AC() : null;
          if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
          const aTracks = (ctx && ctx.__xmRecDest && ctx.__xmRecDest.stream)
            ? ctx.__xmRecDest.stream.getAudioTracks() : [];
          if (aTracks.length > 0) {
            stream = new MediaStream([...stream.getVideoTracks(), aTracks[0]]);
          }
        } catch (e) {}
      }

      let rec;
      try {
        const opts = { mimeType: chosenMime, videoBitsPerSecond: 4800000 };
        if (cfg.audio) opts.audioBitsPerSecond = 128000;
        rec = new MediaRecorder(stream, opts);
      } catch (e) {
        runMode(modeIdx + 1);
        return;
      }

      RS.exporting = true;
      btnExport.disabled = true;
      recBadge.style.display = 'block';
      progWrap.style.display = 'flex';
      progBar.style.width = '0%';
      progPct.textContent = '0%';
      progLabel.textContent = 'تهيئة الوكلاء الـ 7 (Pre-Roll)...';

      const chunks = [];
      let finished = false;
      let started = false;
      let preRollTimer = null;
      let pollId = null;
      let hardTimer = null;

      const finishRec = () => {
        if (finished) return;
        finished = true;
        clearTimeout(preRollTimer);
        clearInterval(pollId);
        clearTimeout(hardTimer);
        RS.runningSeq = false;
        if (st) st.playing = false;
        if (typeof updatePlayIcon === 'function') updatePlayIcon();
        try {
          if (rec.state !== 'inactive') {
            if (typeof rec.requestData === 'function') { try { rec.requestData(); } catch (e) {} }
            rec.stop();
          }
        } catch (e) {
          runMode(modeIdx + 1);
        }
      };

      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      rec.onerror = () => {
        clearTimeout(preRollTimer);
        clearInterval(pollId);
        clearTimeout(hardTimer);
        RS.runningSeq = false;
        if (st) st.playing = false;
        runMode(modeIdx + 1);
      };

      rec.onstop = () => {
        const blob = new Blob(chunks, { type: /mp4/i.test(chosenMime) ? 'video/mp4' : 'video/webm' });
        if (!blob.size) { runMode(modeIdx + 1); return; }
        progLabel.textContent = 'جاري تغليف MP4 القياسي وحفظه...';
        progBar.style.width = '100%';
        progPct.textContent = '100%';

        setTimeout(() => {
          saveShowcaseBlob(blob, chosenMime, (ok, msg) => {
            RS.exporting = false;
            btnExport.disabled = false;
            recBadge.style.display = 'none';
            setTimeout(() => { progWrap.style.display = 'none'; }, 1200);
            notify(msg);
          });
        }, 40);
      };

      resetAudioAndStage();
      RS.timelineT = 0;
      RS.stageStarted = false;
      renderFrameNow();

      try { rec.start(400); } catch (e) {
        try { rec.start(); } catch (e2) { runMode(modeIdx + 1); return; }
      }

      preRollTimer = setTimeout(() => {
        if (finished) return;
        RS.playStartPerf = performance.now();
        RS.timelineT = 0;
        RS.stageStarted = RS.introDur <= 0.01;
        RS.runningSeq = true;
        started = true;
        if (RS.stageStarted) triggerStagePlaybackNow();
      }, 280);

      pollId = setInterval(() => {
        if (!started) return;
        const pct = Math.min(99, Math.round((RS.timelineT / Math.max(0.5, totalD)) * 100));
        progBar.style.width = pct + '%';
        progPct.textContent = pct + '%';
        progLabel.textContent = !RS.stageStarted
          ? 'الوكلاء الـ 7 يبنون الواجهة المعقدة...'
          : 'جاري تسجيل العرض الحيّ 9:16...';

        const sTime = st ? (st.time || 0) : 0;
        if (RS.stageStarted && (!st || !st.playing || sTime >= RS.endT - 0.04)) {
          finishRec();
        }
      }, 85);

      hardTimer = setTimeout(finishRec, Math.ceil(totalD * 1000) + 3200);
    };

    runMode(0);
  }

  // ================== 5) التبويبات والأحداث ==================
  function setTab(which) {
    const isView = which === 'view';
    tabView.className = isView ? 'btn primary' : 'btn sec';
    tabCode.className = isView ? 'btn sec' : 'btn primary';
    paneView.style.display = isView ? 'flex' : 'none';
    paneCode.style.display = isView ? 'none' : 'flex';
  }

  tabView.onclick = () => {
    compileUserCode(codeArea.value, true);
    setTab('view');
  };
  tabCode.onclick = () => setTab('code');

  btnApply.onclick = () => {
    if (compileUserCode(codeArea.value, false)) {
      setTab('view');
      renderFrameNow();
    }
  };

  btnReset.onclick = () => {
    codeArea.value = DEFAULT_SHOWCASE_CODE;
    compileUserCode(DEFAULT_SHOWCASE_CODE, true);
    if (typeof toast === 'function') toast('تمت استعادة كود الوكلاء الـ 7 الافتراضي');
    renderFrameNow();
  };

  btnCopy.onclick = () => {
    try {
      navigator.clipboard.writeText(codeArea.value);
      if (typeof toast === 'function') toast('تم نسخ الكود');
    } catch (e) {
      codeArea.select();
      document.execCommand('copy');
      if (typeof toast === 'function') toast('تم نسخ الكود');
    }
  };

  scrubInp.oninput = () => {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    RS.scrubbing = true;
    RS.runningSeq = false;
    updatePlayButtonVisual(false);
    const val = parseFloat(scrubInp.value) || 0;
    RS.timelineT = val;
    if (st) {
      st.playing = false;
      st.time = val < RS.introDur ? 0 : Math.min(RS.endT, val - RS.introDur);
      if (typeof updatePlayIcon === 'function') updatePlayIcon();
      if (typeof syncScrollToTime === 'function') syncScrollToTime();
    }
    renderFrameNow();
  };
  scrubInp.onchange = () => { RS.scrubbing = false; };

  btnPlay.onclick = () => {
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    if (!compileUserCode(codeArea.value, true)) { setTab('code'); return; }
    setTab('view');

    if (RS.runningSeq) {
      RS.runningSeq = false;
      if (st) st.playing = false;
      if (typeof updatePlayIcon === 'function') updatePlayIcon();
      updatePlayButtonVisual(false);
    } else {
      resetAudioAndStage();
      RS.timelineT = 0;
      RS.stageStarted = RS.introDur <= 0.01;
      RS.playStartPerf = performance.now();
      RS.runningSeq = true;
      if (RS.stageStarted) triggerStagePlaybackNow();
      updatePlayButtonVisual(true);
    }
  };

  function openShowcase() {
    codeArea.value = getSavedCode();
    compileUserCode(codeArea.value, true);
    RS.runningSeq = false;
    RS.stageStarted = false;
    RS.timelineT = 0;
    resetAudioAndStage();
    updatePlayButtonVisual(false);
    setTab('view');
    RS.open = true;
    modal.classList.add('open');
    cancelAnimationFrame(RS.rafId);
    loopShowcase();
  }

  function closeShowcase() {
    if (RS.exporting) {
      if (typeof toast === 'function') toast('انتظر حتى يكتمل التصدير...');
      return;
    }
    RS.open = false;
    RS.runningSeq = false;
    cancelAnimationFrame(RS.rafId);
    const st = (typeof S !== 'undefined' && S) ? S : window.S;
    if (st && st.playing) {
      st.playing = false;
      if (typeof updatePlayIcon === 'function') updatePlayIcon();
    }
    modal.classList.remove('open');
  }

  btnExport.onclick = startShowcaseExport;
  btnClose.onclick = closeShowcase;

  const trigger = ensureShowcaseButton();
  if (trigger) trigger.onclick = openShowcase;
  if (window.lucide) lucide.createIcons();
})();
