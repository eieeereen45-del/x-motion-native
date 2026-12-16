package com.xcode.motion.nativeapp

import android.graphics.*
import android.util.Base64
import app.cash.quickjs.QuickJs
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

data class ClipOverride(
    val idx: Int,
    val x: Float,
    val y: Float,
    val scale: Float,
    val rot: Float,
    val opacity: Float,
    val color: Int,
    val text: String
)

data class DecodedFrame(
    val cmds: FloatArray,
    val strings: Array<String>,
    val overrides: List<ClipOverride>
)

class QuickJsCanvasEngine {

    private var qjs: QuickJs? = null
    private var compiledSig: String = ""

    fun ensureLoaded(scripts: List<KeyScript>): Boolean {
        val active = scripts.filter { it.enabled && it.code.isNotBlank() }
        if (active.isEmpty()) return false

        val sig = active.joinToString("\n---\n") { "${it.id}:${it.code}" }
        if (qjs != null && sig == compiledSig) return true

        close()
        val instance = QuickJs.create()
        instance.evaluate(JS_RUNTIME_SHIM, "xm_runtime.js")

        val arr = JSONArray()
        for (sc in active) {
            arr.put(JSONObject().apply {
                put("id", sc.id)
                put("name", sc.name)
                put("code", sc.code)
            })
        }
        val escaped = JSONObject.quote(arr.toString())
        instance.evaluate("__xmLoadScripts($escaped);", "xm_load.js")

        qjs = instance
        compiledSig = sig
        return true
    }

    fun evaluateFrame(t: Float, w: Int, h: Int, clipsJson: String): DecodedFrame? {
        val instance = qjs ?: return null
        val raw = try {
            val escapedClips = JSONObject.quote(clipsJson)
            instance.evaluate("__xmEvalFrame($t, $w, $h, $escapedClips);", "xm_frame.js") as? String
        } catch (_: Throwable) {
            null
        } ?: return null

        val parts = raw.split('\u001D')
        if (parts.isEmpty()) return null

        val b64 = parts[0]
        val cmds = if (b64.isNotEmpty()) {
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            val fb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer()
            FloatArray(fb.remaining()).also { fb.get(it) }
        } else {
            FloatArray(0)
        }

        val strings = if (parts.size > 1 && parts[1].isNotEmpty()) {
            parts[1].split('\u001F').toTypedArray()
        } else {
            emptyArray()
        }

        val overrides = ArrayList<ClipOverride>()
        if (parts.size > 2 && parts[2].isNotEmpty()) {
            try {
                val arr = JSONArray(parts[2])
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    overrides.add(
                        ClipOverride(
                            idx = o.optInt("i", i),
                            x = o.optDouble("x", 0.5).toFloat(),
                            y = o.optDouble("y", 0.5).toFloat(),
                            scale = o.optDouble("s", 1.0).toFloat(),
                            rot = o.optDouble("r", 0.0).toFloat(),
                            opacity = o.optDouble("o", 1.0).toFloat(),
                            color = o.optInt("c", Color.WHITE),
                            text = o.optString("tx", "")
                        )
                    )
                }
            } catch (_: Exception) {}
        }

        return DecodedFrame(cmds, strings, overrides)
    }

    fun close() {
        try { qjs?.close() } catch (_: Exception) {}
        qjs = null
        compiledSig = ""
    }

    companion object {
        fun buildClipsJson(state: ProjectState, w: Int, h: Int): String {
            val arr = JSONArray()
            state.clips.forEachIndexed { idx, c ->
                arr.put(JSONObject().apply {
                    put("i", idx)
                    put("num", c.num)
                    put("name", c.name)
                    put("type", c.type.name.lowercase())
                    put("start", c.start.toDouble())
                    put("dur", c.dur.toDouble())
                    put("x", (c.x * w).toDouble())
                    put("y", (c.y * h).toDouble())
                    put("scale", c.scale.toDouble())
                    put("rot", c.rot.toDouble())
                    put("opacity", c.opacity.toDouble())
                    put("color", String.format("#%06X", 0xFFFFFF and c.color))
                    put("text", c.text)
                })
            }
            return arr.toString()
        }

        // محرك Canvas2D خفيف داخل QuickJS يحوّل جميع أوامر الرسم إلى Float32Array واحد (Zero JNI Overhead)
        private val JS_RUNTIME_SHIM = """
(function() {
  var cap = 16384;
  var buf = new Float32Array(cap);
  var ptr = 0;
  var strs = [];
  var scripts = [];

  function ensure(n) {
    if (ptr + n <= cap) return;
    while (ptr + n > cap) cap *= 2;
    var nb = new Float32Array(cap);
    nb.set(buf);
    buf = nb;
  }
  function push1(a){ ensure(1); buf[ptr++]=a; }
  function push2(a,b){ ensure(2); buf[ptr++]=a; buf[ptr++]=b; }
  function push3(a,b,c){ ensure(3); buf[ptr++]=a; buf[ptr++]=b; buf[ptr++]=c; }
  function push5(a,b,c,d,e){ ensure(5); buf[ptr++]=a; buf[ptr++]=b; buf[ptr++]=c; buf[ptr++]=d; buf[ptr++]=e; }
  function push6(a,b,c,d,e,f){ ensure(6); buf[ptr++]=a; buf[ptr++]=b; buf[ptr++]=c; buf[ptr++]=d; buf[ptr++]=e; buf[ptr++]=f; }
  function push7(a,b,c,d,e,f,g){ ensure(7); buf[ptr++]=a; buf[ptr++]=b; buf[ptr++]=c; buf[ptr++]=d; buf[ptr++]=e; buf[ptr++]=f; buf[ptr++]=g; }

  var b64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function toBase64(u8, len) {
    var out = "";
    for (var i = 0; i < len; i += 3) {
      var a = u8[i];
      var b = (i + 1 < len) ? u8[i + 1] : 0;
      var c = (i + 2 < len) ? u8[i + 2] : 0;
      var tri = (a << 16) | (b << 8) | c;
      out += b64Chars[(tri >> 18) & 63] + b64Chars[(tri >> 12) & 63]
           + ((i + 1 < len) ? b64Chars[(tri >> 6) & 63] : "=")
           + ((i + 2 < len) ? b64Chars[tri & 63] : "=");
    }
    return out;
  }

  var colorCache = Object.create(null);
  function parseColor(val) {
    if (typeof val !== "string") return [255, 255, 255, 255];
    var hit = colorCache[val];
    if (hit) return hit;
    var s = val.trim().toLowerCase();
    var res = [255, 255, 255, 255];
    if (s === "transparent") res = [0, 0, 0, 0];
    else if (s === "black") res = [0, 0, 0, 255];
    else if (s === "white") res = [255, 255, 255, 255];
    else if (s[0] === "#") {
      var h = s.slice(1);
      if (h.length === 3) {
        res = [parseInt(h[0]+h[0],16), parseInt(h[1]+h[1],16), parseInt(h[2]+h[2],16), 255];
      } else if (h.length === 6) {
        res = [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16), 255];
      } else if (h.length === 8) {
        res = [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16), parseInt(h.slice(6,8),16)];
      }
    } else if (s.indexOf("rgb") === 0) {
      var m = s.match(/[\d.]+/g);
      if (m && m.length >= 3) {
        res = [+m[0], +m[1], +m[2], m.length >= 4 ? Math.round(Math.max(0, Math.min(1, +m[3])) * 255) : 255];
      }
    }
    colorCache[val] = res;
    return res;
  }

  function makeGrad(type, a0, a1, a2, a3, a4) {
    return {
      __grad: true, type: type, a0: a0, a1: a1, a2: a2, a3: a3, a4: a4 || 0, stops: [],
      addColorStop: function(pos, col) {
        var c = parseColor(col);
        this.stops.push([pos, c[0], c[1], c[2], c[3]]);
      }
    };
  }

  function emitStyle(opColor, opGrad, v) {
    if (v && v.__grad) {
      var sc = v.stops.length;
      ensure(8 + sc * 5);
      buf[ptr++] = opGrad;
      buf[ptr++] = v.type;
      buf[ptr++] = v.a0; buf[ptr++] = v.a1; buf[ptr++] = v.a2; buf[ptr++] = v.a3; buf[ptr++] = v.a4;
      buf[ptr++] = sc;
      for (var i = 0; i < sc; i++) {
        var st = v.stops[i];
        buf[ptr++] = st[0]; buf[ptr++] = st[1]; buf[ptr++] = st[2]; buf[ptr++] = st[3]; buf[ptr++] = st[4];
      }
    } else {
      var c = parseColor(v);
      push5(opColor, c[0], c[1], c[2], c[3]);
    }
  }

  function createCtx(W, H) {
    var curX = 0, curY = 0;
    var _fontSize = 24, _fontWeight = 700, _align = 0, _base = 0;
    var _fill = "#FFFFFF", _stroke = "#FFFFFF", _lw = 1, _ga = 1;
    var ctx = {
      canvas: { width: W, height: H },
      get fillStyle() { return _fill; },
      set fillStyle(v) { _fill = v; emitStyle(7, 28, v); },
      get strokeStyle() { return _stroke; },
      set strokeStyle(v) { _stroke = v; emitStyle(8, 29, v); },
      get lineWidth() { return _lw; },
      set lineWidth(v) { _lw = +v || 1; push2(9, _lw); },
      get globalAlpha() { return _ga; },
      set globalAlpha(v) { _ga = Math.max(0, Math.min(1, +v)); push2(6, _ga); },
      get font() { return _fontWeight + " " + _fontSize + "px Tajawal"; },
      set font(v) {
        var s = String(v || "");
        var m = s.match(/(\d+(?:\.\d+)?)px/);
        if (m) _fontSize = +m[1];
        _fontWeight = /(bold|700|800|900)/i.test(s) ? 800 : 400;
        push5(25, _fontSize, _fontWeight, _align, _base);
      },
      get textAlign() { return _align === 1 ? "center" : (_align === 2 ? "right" : "left"); },
      set textAlign(v) {
        _align = (v === "center") ? 1 : ((v === "right" || v === "end") ? 2 : 0);
        push5(25, _fontSize, _fontWeight, _align, _base);
      },
      get textBaseline() { return _base === 1 ? "middle" : (_base === 2 ? "top" : "alphabetic"); },
      set textBaseline(v) {
        _base = (v === "middle") ? 1 : ((v === "top" || v === "hanging") ? 2 : 0);
        push5(25, _fontSize, _fontWeight, _align, _base);
      },
      set lineCap(v) { push3(31, v === "round" ? 1 : (v === "square" ? 2 : 0), -1); },
      set lineJoin(v) { push3(31, -1, v === "round" ? 1 : (v === "bevel" ? 2 : 0)); },
      set shadowBlur(v) {},
      set shadowColor(v) {},
      set shadowOffsetX(v) {},
      set shadowOffsetY(v) {},
      set direction(v) {},
      set globalCompositeOperation(v) {},
      set filter(v) {},
      save: function() { push1(1); },
      restore: function() { push1(2); },
      translate: function(x, y) { push3(3, +x || 0, +y || 0); },
      rotate: function(rad) { push2(4, +rad || 0); },
      scale: function(sx, sy) { push3(5, +sx, sy === undefined ? +sx : +sy); },
      transform: function() {},
      setTransform: function() {},
      clearRect: function(x, y, w, h) { push5(30, x, y, w, h); },
      fillRect: function(x, y, w, h) { push5(10, x, y, w, h); },
      strokeRect: function(x, y, w, h) { push5(11, x, y, w, h); },
      beginPath: function() { push1(14); },
      closePath: function() { push1(20); },
      moveTo: function(x, y) { curX = x; curY = y; push3(15, x, y); },
      lineTo: function(x, y) { curX = x; curY = y; push3(16, x, y); },
      quadraticCurveTo: function(cx, cy, x, y) { curX = x; curY = y; push5(17, cx, cy, x, y); },
      bezierCurveTo: function(c1x, c1y, c2x, c2y, x, y) { curX = x; curY = y; push7(18, c1x, c1y, c2x, c2y, x, y); },
      arc: function(cx, cy, r, s, e, ccw) { push7(19, cx, cy, r, s, e, ccw ? 1 : 0); },
      ellipse: function(cx, cy, rx, ry) { push7(19, cx, cy, (rx + ry) * 0.5, 0, Math.PI * 2, 0); },
      rect: function(x, y, w, h) { push5(32, x, y, w, h); },
      roundRect: function(x, y, w, h, r) {
        var rr = Array.isArray(r) ? (+r[0] || 0) : (+r || 0);
        push6(33, x, y, w, h, rr);
      },
      arcTo: function(x1, y1, x2, y2, r) {
        var dx1 = curX - x1, dy1 = curY - y1;
        var dx2 = x2 - x1, dy2 = y2 - y1;
        var l1 = Math.hypot(dx1, dy1) || 1, l2 = Math.hypot(dx2, dy2) || 1;
        var rr = Math.min(r || 0, l1 * 0.5, l2 * 0.5);
        var sx = x1 + (dx1 / l1) * rr, sy = y1 + (dy1 / l1) * rr;
        var ex = x1 + (dx2 / l2) * rr, ey = y1 + (dy2 / l2) * rr;
        push3(16, sx, sy);
        push5(17, x1, y1, ex, ey);
        curX = ex; curY = ey;
      },
      fill: function() { push1(21); },
      stroke: function() { push1(22); },
      clip: function() { push1(23); },
      setLineDash: function(arr) {
        var n = Array.isArray(arr) ? Math.min(arr.length, 6) : 0;
        ensure(2 + n);
        buf[ptr++] = 34; buf[ptr++] = n;
        for (var i = 0; i < n; i++) buf[ptr++] = +arr[i] || 0;
      },
      lineDashOffset: 0,
      createLinearGradient: function(x0, y0, x1, y1) { return makeGrad(0, x0, y0, x1, y1, 0); },
      createRadialGradient: function(x0, y0, r0, x1, y1, r1) { return makeGrad(1, x0, y0, x1, y1, r1); },
      fillText: function(txt, x, y, maxW) {
        var idx = strs.length;
        strs.push(String(txt === undefined ? "" : txt));
        push5(26, idx, +x || 0, +y || 0, maxW ? +maxW : 0);
      },
      strokeText: function(txt, x, y, maxW) {
        var idx = strs.length;
        strs.push(String(txt === undefined ? "" : txt));
        push5(27, idx, +x || 0, +y || 0, maxW ? +maxW : 0);
      },
      measureText: function(txt) {
        return { width: String(txt || "").length * _fontSize * 0.55 };
      },
      drawImage: function() {}
    };
    return ctx;
  }

  var clamp = function(v, a, b) { return Math.max(a === undefined ? 0 : a, Math.min(b === undefined ? 1 : b, v)); };
  var lerp = function(a, b, k) { return a + (b - a) * k; };
  var EASE = {
    clamp: clamp, lerp: lerp,
    inOut: function(x) { x = clamp(x); return x < 0.5 ? 2*x*x : 1 - Math.pow(-2*x+2, 2)/2; },
    out: function(x) { return 1 - Math.pow(1 - clamp(x), 3); },
    outExpo: function(x) { x = clamp(x); return x === 1 ? 1 : 1 - Math.pow(2, -10 * x); },
    outBack: function(x, s) { x = clamp(x); var c1 = s || 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    spring: function(x) { x = clamp(x); return 1 - Math.exp(-6 * x) * Math.cos(12 * x); }
  };
  var M = {
    clamp: clamp, lerp: lerp, ease: EASE, spring: EASE.spring,
    inv: function(a, b, v) { return clamp((v - a) / Math.max(0.0001, b - a)); },
    smoothstep: function(a, b, v) { var k = clamp((v - a) / Math.max(0.0001, b - a)); return k * k * (3 - 2 * k); },
    sfx: { _frameStart: function(){}, _frameEnd: function(){}, play: function(){}, whoosh: function(){}, pop: function(){}, click: function(){} }
  };

  globalThis.__xmLoadScripts = function(jsonStr) {
    scripts = [];
    var arr = JSON.parse(jsonStr);
    for (var i = 0; i < arr.length; i++) {
      try {
        var fn = new Function(
          "t", "T", "visClips", "clipByNum", "layer", "all",
          "at", "fade", "show", "between",
          "ctx", "W", "H", "EASE", "phase", "drawHook", "S", "M", "sfx", "draw",
          arr[i].code
        );
        scripts.push(fn);
      } catch (e) {}
    }
  };

  globalThis.__xmEvalFrame = function(t, W, H, clipsJson) {
    ptr = 0;
    strs = [];
    var clips = JSON.parse(clipsJson);
    var S = { time: t, clips: clips, playing: true };
    var ctx = createCtx(W, H);
    var postDraws = [];
    var drawHook = function(fn) { if (typeof fn === "function") postDraws.push(fn); };

    var visClips = clips.filter(function(c){ return c.type !== "audio"; });
    var clipByNum = function(n) {
      var nv = parseInt(String(n).replace("#", ""), 10);
      for (var i = 0; i < clips.length; i++) if (clips[i].num === nv) return clips[i];
      return null;
    };
    var dummy = function() { return { x: W*0.5, y: H*0.5, scale: 1, rot: 0, opacity: 1, color: "#FFFFFF", text: "", _missing: true }; };
    var layerFn = function(q) {
      if (q === undefined || q === null) return dummy();
      if (typeof q === "number") return clipByNum(q) || dummy();
      var s = String(q).trim();
      if (s[0] === "#") return clipByNum(s) || dummy();
      for (var i = 0; i < clips.length; i++) if (clips[i].name === s || clips[i].name.indexOf(s) !== -1) return clips[i];
      return dummy();
    };
    var allFn = function() { return visClips; };
    var betweenFn = function(s, e) { return t >= s && t <= e; };
    var fadeFn = function(s, e, iS, oS) {
      if (t < s || t > e) return 0;
      var ik = (iS > 0) ? EASE.inOut(clamp((t - s) / iS)) : 1;
      var ok = (oS > 0) ? EASE.inOut(clamp((e - t) / oS)) : 1;
      return ik * ok;
    };
    var atFn = function(s, e, fn) {
      if (t < s || t > e) return false;
      var dur = Math.max(0.0001, e - s);
      var lt = t - s;
      if (typeof fn === "function") fn(lt, clamp(lt / dur), dur);
      return true;
    };
    var showFn = function(target, s, e, opts) {
      var c = (target && typeof target === "object") ? target : layerFn(target);
      if (!c || c._missing) return c;
      var o = opts || {};
      var fi = o.fadeIn !== undefined ? o.fadeIn : (o.in !== undefined ? o.in : 0);
      var fo = o.fadeOut !== undefined ? o.fadeOut : (o.out !== undefined ? o.out : 0);
      if (t < s || t > e) { c.opacity = 0; return c; }
      c.opacity *= fadeFn(s, e, fi, fo);
      return c;
    };
    var phaseFn = function(s, l) { return clamp((t - (s || 0)) / Math.max(0.0001, l || 1)); };

    for (var i = 0; i < scripts.length; i++) {
      try {
        scripts[i](t, t, visClips, clipByNum, layerFn, allFn, atFn, fadeFn, showFn, betweenFn, ctx, W, H, EASE, phaseFn, drawHook, S, M, M.sfx, drawHook);
      } catch (e) {}
    }
    for (var j = 0; j < postDraws.length; j++) {
      ctx.save();
      try { postDraws[j](ctx, W, H, t); } catch (e) {}
      ctx.restore();
    }

    var ov = [];
    for (var k = 0; k < clips.length; k++) {
      var c = clips[k];
      var col = parseColor(c.color);
      var argb = ((col[3] & 255) << 24) | ((col[0] & 255) << 16) | ((col[1] & 255) << 8) | (col[2] & 255);
      ov.push({ i: c.i, x: c.x / W, y: c.y / H, s: c.scale, r: c.rot, o: c.opacity, c: argb, tx: c.text });
    }

    var u8 = new Uint8Array(buf.buffer, 0, ptr * 4);
    return toBase64(u8, ptr * 4) + "\u001D" + strs.join("\u001F") + "\u001D" + JSON.stringify(ov);
  };
})();
"""
    }
}

// مشغّل الأوامر الثنائية مباشرة على Skia GPU (صفر تخصيص ذاكرة Zero-GC داخل الإطارات)
class SkiaCommandReplayer {
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()
    private val rectF = RectF()
    private var fontSize = 24f
    private var fontWeight = 700
    private var textAlign = 0
    private var textBaseline = 0
    private var globalAlpha = 1f

    private class GState(
        var fillColor: Int, var fillShader: Shader?,
        var strokeColor: Int, var strokeShader: Shader?,
        var strokeWidth: Float, var alpha: Float,
        var fontSize: Float, var fontWeight: Int,
        var align: Int, var baseline: Int
    )
    private val stack = ArrayList<GState>(16)

    fun replay(canvas: Canvas, frame: DecodedFrame) {
        val a = frame.cmds
        val n = a.size
        if (n == 0) return

        fillPaint.reset(); fillPaint.isAntiAlias = true; fillPaint.style = Paint.Style.FILL; fillPaint.color = Color.WHITE
        strokePaint.reset(); strokePaint.isAntiAlias = true; strokePaint.style = Paint.Style.STROKE; strokePaint.color = Color.WHITE; strokePaint.strokeWidth = 1f
        path.reset()
        stack.clear()
        fontSize = 24f; fontWeight = 700; textAlign = 0; textBaseline = 0; globalAlpha = 1f

        var i = 0
        while (i < n) {
            val op = a[i++].toInt()
            when (op) {
                1 -> {
                    canvas.save()
                    stack.add(GState(fillPaint.color, fillPaint.shader, strokePaint.color, strokePaint.shader, strokePaint.strokeWidth, globalAlpha, fontSize, fontWeight, textAlign, textBaseline))
                }
                2 -> {
                    if (stack.isNotEmpty()) {
                        val st = stack.removeAt(stack.size - 1)
                        fillPaint.color = st.fillColor; fillPaint.shader = st.fillShader
                        strokePaint.color = st.strokeColor; strokePaint.shader = st.strokeShader
                        strokePaint.strokeWidth = st.strokeWidth
                        globalAlpha = st.alpha; fontSize = st.fontSize; fontWeight = st.fontWeight
                        textAlign = st.align; textBaseline = st.baseline
                        canvas.restore()
                    }
                }
                3 -> { canvas.translate(a[i], a[i + 1]); i += 2 }
                4 -> { canvas.rotate((a[i] * 180.0 / PI).toFloat()); i += 1 }
                5 -> { canvas.scale(a[i], a[i + 1]); i += 2 }
                6 -> { globalAlpha = a[i].coerceIn(0f, 1f); i += 1 }
                7 -> {
                    fillPaint.shader = null
                    fillPaint.color = Color.argb(a[i + 3].toInt(), a[i].toInt(), a[i + 1].toInt(), a[i + 2].toInt())
                    i += 4
                }
                8 -> {
                    strokePaint.shader = null
                    strokePaint.color = Color.argb(a[i + 3].toInt(), a[i].toInt(), a[i + 1].toInt(), a[i + 2].toInt())
                    i += 4
                }
                9 -> { strokePaint.strokeWidth = a[i]; i += 1 }
                10 -> {
                    applyAlpha(fillPaint)
                    canvas.drawRect(a[i], a[i + 1], a[i] + a[i + 2], a[i + 1] + a[i + 3], fillPaint)
                    i += 4
                }
                11 -> {
                    applyAlpha(strokePaint)
                    canvas.drawRect(a[i], a[i + 1], a[i] + a[i + 2], a[i + 1] + a[i + 3], strokePaint)
                    i += 4
                }
                14 -> path.reset()
                15 -> { path.moveTo(a[i], a[i + 1]); i += 2 }
                16 -> { path.lineTo(a[i], a[i + 1]); i += 2 }
                17 -> { path.quadTo(a[i], a[i + 1], a[i + 2], a[i + 3]); i += 4 }
                18 -> { path.cubicTo(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5]); i += 6 }
                19 -> {
                    val cx = a[i]; val cy = a[i + 1]; val r = a[i + 2]
                    val sDeg = (a[i + 3] * 180.0 / PI).toFloat()
                    val eDeg = (a[i + 4] * 180.0 / PI).toFloat()
                    val ccw = a[i + 5] > 0.5f
                    var sweep = eDeg - sDeg
                    if (ccw && sweep > 0f) sweep -= 360f
                    else if (!ccw && sweep < 0f) sweep += 360f
                    if (kotlin.math.abs(sweep) >= 359.9f) {
                        path.addCircle(cx, cy, r, if (ccw) Path.Direction.CCW else Path.Direction.CW)
                    } else {
                        rectF.set(cx - r, cy - r, cx + r, cy + r)
                        path.arcTo(rectF, sDeg, sweep, false)
                    }
                    i += 6
                }
                20 -> path.close()
                21 -> { applyAlpha(fillPaint); canvas.drawPath(path, fillPaint) }
                22 -> { applyAlpha(strokePaint); canvas.drawPath(path, strokePaint) }
                23 -> canvas.clipPath(path)
                25 -> {
                    fontSize = a[i]; fontWeight = a[i + 1].toInt()
                    textAlign = a[i + 2].toInt(); textBaseline = a[i + 3].toInt()
                    i += 4
                }
                26, 27 -> {
                    val strIdx = a[i].toInt(); val tx = a[i + 1]; val ty = a[i + 2]
                    i += 4
                    val txt = frame.strings.getOrNull(strIdx) ?: ""
                    val p = if (op == 26) fillPaint else strokePaint
                    p.textSize = fontSize
                    p.typeface = StageRenderer.fontAr
                    p.textAlign = when (textAlign) {
                        1 -> Paint.Align.CENTER
                        2 -> Paint.Align.RIGHT
                        else -> Paint.Align.LEFT
                    }
                    applyAlpha(p)
                    val fm = p.fontMetrics
                    val drawY = when (textBaseline) {
                        1 -> ty - (fm.ascent + fm.descent) * 0.5f
                        2 -> ty - fm.ascent
                        else -> ty
                    }
                    canvas.drawText(txt, tx, drawY, p)
                }
                28, 29 -> {
                    val gType = a[i].toInt()
                    val x0 = a[i + 1]; val y0 = a[i + 2]; val x1 = a[i + 3]; val y1 = a[i + 4]; val r1 = a[i + 5]
                    val sc = a[i + 6].toInt()
                    i += 7
                    if (sc >= 2) {
                        val cols = IntArray(sc)
                        val poss = FloatArray(sc)
                        for (k in 0 until sc) {
                            poss[k] = a[i].coerceIn(0f, 1f)
                            cols[k] = Color.argb(a[i + 4].toInt(), a[i + 1].toInt(), a[i + 2].toInt(), a[i + 3].toInt())
                            i += 5
                        }
                        val sh: Shader = if (gType == 1 && r1 > 0.5f) {
                            RadialGradient(x1, y1, r1, cols, poss, Shader.TileMode.CLAMP)
                        } else {
                            LinearGradient(x0, y0, x1, y1, cols, poss, Shader.TileMode.CLAMP)
                        }
                        if (op == 28) fillPaint.shader = sh else strokePaint.shader = sh
                    } else {
                        i += sc * 5
                    }
                }
                30 -> {
                    val prev = fillPaint.color; val prevSh = fillPaint.shader
                    fillPaint.shader = null; fillPaint.color = Color.BLACK; fillPaint.alpha = 255
                    canvas.drawRect(a[i], a[i + 1], a[i] + a[i + 2], a[i + 1] + a[i + 3], fillPaint)
                    fillPaint.color = prev; fillPaint.shader = prevSh
                    i += 4
                }
                31 -> {
                    val cap = a[i].toInt(); val join = a[i + 1].toInt(); i += 2
                    if (cap >= 0) strokePaint.strokeCap = when (cap) { 1 -> Paint.Cap.ROUND; 2 -> Paint.Cap.SQUARE; else -> Paint.Cap.BUTT }
                    if (join >= 0) strokePaint.strokeJoin = when (join) { 1 -> Paint.Join.ROUND; 2 -> Paint.Join.BEVEL; else -> Paint.Join.MITER }
                }
                32 -> { path.addRect(a[i], a[i + 1], a[i] + a[i + 2], a[i + 1] + a[i + 3], Path.Direction.CW); i += 4 }
                33 -> {
                    rectF.set(a[i], a[i + 1], a[i] + a[i + 2], a[i + 1] + a[i + 3])
                    path.addRoundRect(rectF, a[i + 4], a[i + 4], Path.Direction.CW)
                    i += 5
                }
                34 -> {
                    val cnt = a[i].toInt(); i += 1
                    if (cnt >= 2) {
                        val dashes = FloatArray(cnt) { k -> a[i + k].coerceAtLeast(1f) }
                        strokePaint.pathEffect = DashPathEffect(dashes, 0f)
                    } else {
                        strokePaint.pathEffect = null
                    }
                    i += cnt
                }
                else -> break
            }
        }
    }

    private fun applyAlpha(p: Paint) {
        if (globalAlpha < 0.999f) {
            p.alpha = ((p.alpha / 255f) * globalAlpha * 255f).toInt().coerceIn(0, 255)
        }
    }
}
