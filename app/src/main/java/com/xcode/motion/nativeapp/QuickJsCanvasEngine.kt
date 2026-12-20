package com.xcode.motion.nativeapp

import android.graphics.*
import android.util.Base64
import app.cash.quickjs.QuickJs
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI

data class ClipOverride(
    val idx: Int,
    val x: Float,
    val y: Float,
    val scale: Float,
    val rot: Float,
    val opacity: Float,
    val color: Int,
    val text: String,
    val start: Float = -1f,
    val dur: Float = -1f
)

data class DecodedFrame(
    val cmds: FloatArray,
    val strings: Array<String>,
    val overrides: List<ClipOverride>,
    val error: String = ""
)

class QuickJsCanvasEngine {

    private var qjs: QuickJs? = null
    private var compiledSig: String = ""

    fun ensureLoaded(scripts: List<KeyScript>, clips: List<Clip>, assetsJson: String = "{}"): Boolean {
        val activeKs = scripts.filter { it.enabled && it.code.isNotBlank() }
        val activeCs = clips.filter { it.customCode.isNotBlank() }
        if (activeKs.isEmpty() && activeCs.isEmpty()) return false

        val sig = buildString {
            activeKs.forEach { append("K:").append(it.id).append(':').append(it.code).append('\n') }
            activeCs.forEach { append("C:").append(it.id).append(':').append(it.customCode).append('\n') }
        }
        if (qjs != null && sig == compiledSig) return true

        close()
        val instance = QuickJs.create()
        instance.evaluate(JS_RUNTIME_SHIM, "xm_runtime.js")

        val ksArr = JSONArray()
        for (sc in activeKs) {
            ksArr.put(JSONObject().apply {
                put("id", sc.id)
                put("name", sc.name)
                put("code", sanitizeJs(sc.code))
            })
        }
        val csArr = JSONArray()
        for (c in activeCs) {
            csArr.put(JSONObject().apply {
                put("id", c.id)
                put("code", sanitizeJs(c.customCode))
                put("isVault", c.isVault)
                put("lw", c.lw)
                put("lh", c.lh)
            })
        }
        instance.evaluate(
            "__xmLoadAll(${JSONObject.quote(ksArr.toString())}, ${JSONObject.quote(csArr.toString())}, ${JSONObject.quote(assetsJson)});",
            "xm_load.js"
        )

        qjs = instance
        compiledSig = sig
        return true
    }

    fun evaluateFrame(t: Float, w: Int, h: Int, clipsJson: String): DecodedFrame? {
        val instance = qjs ?: return null
        val raw = try {
            val escapedClips = JSONObject.quote(clipsJson)
            instance.evaluate("__xmEvalFrame($t, $w, $h, $escapedClips);", "xm_frame.js") as? String
        } catch (e: Throwable) {
            return DecodedFrame(FloatArray(0), emptyArray(), emptyList(), e.message ?: "QuickJS error")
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
                            text = o.optString("tx", ""),
                            start = o.optDouble("st", -1.0).toFloat(),
                            dur = o.optDouble("du", -1.0).toFloat()
                        )
                    )
                }
            } catch (_: Exception) {}
        }

        val err = if (parts.size > 3) parts[3] else ""
        return DecodedFrame(cmds, strings, overrides, err)
    }

    fun close() {
        try { qjs?.close() } catch (_: Exception) {}
        qjs = null
        compiledSig = ""
    }

    private fun sanitizeJs(code: String): String {
        return code.replace(Regex("([a-zA-Z0-9_$.\\[\\]]+)\\s*\\|\\|=\\s*([^;)\\n]+)"), "$1 = $1 || ($2)")
    }

    companion object {
        fun buildClipsJson(state: ProjectState, w: Int, h: Int): String {
            val arr = JSONArray()
            state.clips.forEachIndexed { idx, c ->
                arr.put(JSONObject().apply {
                    put("i", idx)
                    put("id", c.id)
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
                    put("isVault", c.isVault)
                    put("lw", c.lw)
                    put("lh", c.lh)
                    put("propsJson", c.propsJson)
                })
            }
            return arr.toString()
        }

        private val JS_RUNTIME_SHIM = """
(function() {
  globalThis.window = globalThis;
  globalThis.self = globalThis;
  globalThis.console = { log: function(){}, warn: function(){}, error: function(){} };
  globalThis.performance = { now: function(){ return Date.now(); } };
  globalThis.Image = function() {
    var _src = "";
    return {
      complete: false, naturalWidth: 0, naturalHeight: 0, width: 0, height: 0, __assetKey: "",
      get src() { return _src; },
      set src(v) {
        _src = String(v || "");
        var sz = assetSizes[_src];
        if (sz) {
          this.__assetKey = _src;
          this.complete = true;
          this.naturalWidth = sz[0]; this.naturalHeight = sz[1];
          this.width = sz[0]; this.height = sz[1];
        }
      }
    };
  };
  globalThis.document = {
    createElement: function(tag) {
      var el = { width: 512, height: 512, __assetKey: "", tagName: String(tag || "div").toUpperCase(), style: {}, setAttribute: function(){}, addEventListener: function(){}, load: function(){}, pause: function(){}, play: function(){ return Promise.resolve(); }, remove: function(){} };
      el.getContext = function() {
        var c2 = createCtx(el.width, el.height);
        c2.drawImage = function(src) {
          if (src && src.__assetKey) {
            el.__assetKey = src.__assetKey;
            el.naturalWidth = src.naturalWidth || src.width || el.width;
            el.naturalHeight = src.naturalHeight || src.height || el.height;
          }
        };
        return c2;
      };
      return el;
    },
    body: { appendChild: function(){} },
    documentElement: { appendChild: function(){} }
  };

  var cap = 16384;
  var buf = new Float32Array(cap);
  var ptr = 0;
  var strs = [];
  var keyScripts = [];
  var clipScripts = Object.create(null);
  var assetSizes = Object.create(null);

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
    var parts = [];
    for (var i = 0; i < len; i += 3) {
      var a = u8[i];
      var b = (i + 1 < len) ? u8[i + 1] : 0;
      var c = (i + 2 < len) ? u8[i + 2] : 0;
      var tri = (a << 16) | (b << 8) | c;
      parts.push(
        b64Chars[(tri >> 18) & 63],
        b64Chars[(tri >> 12) & 63],
        (i + 1 < len) ? b64Chars[(tri >> 6) & 63] : "=",
        (i + 2 < len) ? b64Chars[tri & 63] : "="
      );
    }
    return parts.join("");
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
    } else if (s.indexOf("hsl") === 0) {
      var hm = s.match(/[\d.]+/g);
      if (hm && hm.length >= 3) {
        var hh = (+hm[0] % 360) / 360, ss = +hm[1] / 100, ll = +hm[2] / 100;
        var q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
        var p = 2 * ll - q;
        var h2r = function(t){ if(t<0)t+=1; if(t>1)t-=1; if(t<1/6)return p+(q-p)*6*t; if(t<1/2)return q; if(t<2/3)return p+(q-p)*(2/3-t)*6; return p; };
        res = [Math.round(h2r(hh+1/3)*255), Math.round(h2r(hh)*255), Math.round(h2r(hh-1/3)*255), hm.length >= 4 ? Math.round(Math.max(0, Math.min(1, +hm[3])) * 255) : 255];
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
    var _cap = "butt", _join = "miter", _sb = 0, _sc = "transparent", _sx = 0, _sy = 0, _dir = "ltr", _comp = "source-over", _flt = "none";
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
      get lineCap() { return _cap; },
      set lineCap(v) { _cap = v; push3(31, v === "round" ? 1 : (v === "square" ? 2 : 0), -1); },
      get lineJoin() { return _join; },
      set lineJoin(v) { _join = v; push3(31, -1, v === "round" ? 1 : (v === "bevel" ? 2 : 0)); },
      get shadowBlur() { return _sb; }, set shadowBlur(v) { _sb = v; },
      get shadowColor() { return _sc; }, set shadowColor(v) { _sc = v; },
      get shadowOffsetX() { return _sx; }, set shadowOffsetX(v) { _sx = v; },
      get shadowOffsetY() { return _sy; }, set shadowOffsetY(v) { _sy = v; },
      get direction() { return _dir; }, set direction(v) { _dir = v; },
      get globalCompositeOperation() { return _comp; }, set globalCompositeOperation(v) { _comp = v; },
      get filter() { return _flt; }, set filter(v) { _flt = v; },
      save: function() { push1(1); },
      __saveLayer: function(mode) { push2(36, mode || 0); },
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
      drawImage: function(img) {
        if (!img || !img.__assetKey) return;
        var a = arguments;
        var iw = img.naturalWidth || img.width || 256;
        var ih = img.naturalHeight || img.height || 256;
        var sx = 0, sy = 0, sw = 0, sh = 0, dx = 0, dy = 0, dw = iw, dh = ih;
        if (a.length >= 9) {
          sx = +a[1]||0; sy = +a[2]||0; sw = +a[3]||0; sh = +a[4]||0;
          dx = +a[5]||0; dy = +a[6]||0; dw = +a[7]||0; dh = +a[8]||0;
        } else if (a.length >= 5) {
          dx = +a[1]||0; dy = +a[2]||0; dw = +a[3]||0; dh = +a[4]||0;
        } else if (a.length >= 3) {
          dx = +a[1]||0; dy = +a[2]||0;
        } else return;
        var keyIdx = strs.length;
        strs.push(img.__assetKey);
        ensure(10);
        buf[ptr++] = 35; buf[ptr++] = keyIdx;
        buf[ptr++] = sx; buf[ptr++] = sy; buf[ptr++] = sw; buf[ptr++] = sh;
        buf[ptr++] = dx; buf[ptr++] = dy; buf[ptr++] = dw; buf[ptr++] = dh;
      }
    };
    return ctx;
  }

  var clamp = function(v, a, b) { return Math.max(a === undefined ? 0 : a, Math.min(b === undefined ? 1 : b, v)); };
  var lerp = function(a, b, k) { return a + (b - a) * k; };
  var EASE = {
    clamp: clamp, lerp: lerp,
    linear: function(x){ return clamp(x); },
    in: function(x){ x = clamp(x); return x*x*x; },
    inQuad: function(x){ x = clamp(x); return x*x; },
    outQuad: function(x){ x = clamp(x); return 1-(1-x)*(1-x); },
    inOutQuad: function(x){ x = clamp(x); return x<0.5?2*x*x:1-Math.pow(-2*x+2,2)/2; },
    inCubic: function(x){ x = clamp(x); return x*x*x; },
    outCubic: function(x){ return 1-Math.pow(1-clamp(x),3); },
    inOutCubic: function(x){ x = clamp(x); return x<0.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2; },
    outQuart: function(x){ return 1-Math.pow(1-clamp(x),4); },
    outQuint: function(x){ return 1-Math.pow(1-clamp(x),5); },
    inOut: function(x) { x = clamp(x); return x < 0.5 ? 2*x*x : 1 - Math.pow(-2*x+2, 2)/2; },
    out: function(x) { return 1 - Math.pow(1 - clamp(x), 3); },
    outExpo: function(x) { x = clamp(x); return x === 1 ? 1 : 1 - Math.pow(2, -10 * x); },
    inOutExpo: function(x) { x = clamp(x); if(x===0||x===1)return x; return x<0.5?Math.pow(2,20*x-10)/2:(2-Math.pow(2,-20*x+10))/2; },
    outBack: function(x, s) { x = clamp(x); var c1 = s || 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    inBack: function(x, s) { x = clamp(x); var c1 = s || 1.70158, c3 = c1 + 1; return c3*x*x*x - c1*x*x; },
    outElastic: function(x) { x = clamp(x); if(x===0||x===1)return x; return Math.pow(2,-10*x)*Math.sin((x*10-0.75)*(2*Math.PI/3))+1; },
    outBounce: function(x) { x = clamp(x); var n1=7.5625, d1=2.75; if(x<1/d1)return n1*x*x; if(x<2/d1)return n1*(x-=1.5/d1)*x+0.75; if(x<2.5/d1)return n1*(x-=2.25/d1)*x+0.9375; return n1*(x-=2.625/d1)*x+0.984375; },
    aeSmooth: function(x) { x = clamp(x); return x*x*(3-2*x); },
    snappy: function(x) { x = clamp(x); return 1 - Math.pow(1 - x, 4); },
    swift: function(x) { x = clamp(x); return 1 - Math.pow(1 - x, 3.2); },
    whip: function(x) { x = clamp(x); return x < 0.5 ? 8*x*x*x*x : 1 - Math.pow(-2*x+2, 4)/2; },
    expoOut: function(x) { x = clamp(x); return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); },
    expoIn: function(x) { x = clamp(x); return x <= 0 ? 0 : Math.pow(2, 10 * x - 10); },
    expoInOut: function(x) { x = clamp(x); if(x===0||x===1)return x; return x<0.5?Math.pow(2,20*x-10)/2:(2-Math.pow(2,-20*x+10))/2; },
    quintInOut: function(x) { x = clamp(x); return x<0.5?16*x*x*x*x*x:1-Math.pow(-2*x+2,5)/2; },
    backOut: function(x) { x = clamp(x); var c1=1.70158, c3=c1+1; return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2); },
    backIn: function(x) { x = clamp(x); var c1=1.70158, c3=c1+1; return c3*x*x*x-c1*x*x; },
    elastic: function(x) { x = clamp(x); if(x===0||x===1)return x; return Math.pow(2,-10*x)*Math.sin((x*10-0.75)*(2*Math.PI/3))+1; },
    bounceOut: function(x) { x = clamp(x); var n1=7.5625, d1=2.75; if(x<1/d1)return n1*x*x; if(x<2/d1)return n1*(x-=1.5/d1)*x+0.75; if(x<2.5/d1)return n1*(x-=2.25/d1)*x+0.9375; return n1*(x-=2.625/d1)*x+0.984375; },
    spring: function(x) { x = clamp(x); return 1 - Math.exp(-6 * x) * Math.cos(12 * x); }
  };

  var M = {
    clamp: clamp, lerp: lerp, ease: EASE, EASE: EASE, spring: EASE.spring,
    inv: function(a, b, v) { return clamp((v - a) / Math.max(0.0001, b - a)); },
    remap: function(v, a1, b1, a2, b2) { return lerp(a2, b2, clamp((v - a1) / Math.max(0.0001, b1 - a1))); },
    smoothstep: function(a, b, v) { var k = clamp((v - a) / Math.max(0.0001, b - a)); return k * k * (3 - 2 * k); },
    kf: function(t, keys) {
      if (!keys || !keys.length) return 0;
      if (t <= keys[0].t) return keys[0].v;
      var last = keys[keys.length - 1];
      if (t >= last.t) return last.v;
      for (var i = 0; i < keys.length - 1; i++) {
        var k0 = keys[i], k1 = keys[i + 1];
        if (t >= k0.t && t <= k1.t) {
          var raw = (t - k0.t) / Math.max(0.0001, k1.t - k0.t);
          var ef = typeof k1.ease === "function" ? k1.ease : (EASE[k1.ease] || EASE.aeSmooth);
          return lerp(k0.v, k1.v, ef(raw));
        }
      }
      return last.v;
    },
    rr: function(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r || 0);
    },
    getClipBounds: function(c, W, H) {
      if (!c) return { el: null, iw: 100, ih: 100, fit: 1, dw: 100, dh: 100, sx: 0, sy: 0, sw: 100, sh: 100, visW: 100, visH: 100, left: W*0.5-50, right: W*0.5+50, top: H*0.5-50, bottom: H*0.5+50 };
      var el = c._el || null;
      var sc = (c.scale !== undefined) ? c.scale : 1;
      var iw = el ? (el.naturalWidth || el.width || 100) : 200;
      var ih = el ? (el.naturalHeight || el.height || 100) : 80;
      var fit = el ? Math.min((W * 0.70) / iw, (H * 0.70) / ih) : (Math.min(W, H) / 540);
      var dw = iw * fit * sc;
      var dh = ih * fit * sc;
      return { el: el, iw: iw, ih: ih, fit: fit, dw: dw, dh: dh, sx: 0, sy: 0, sw: iw, sh: ih, visW: dw, visH: dh, left: c.x - dw*0.5, right: c.x + dw*0.5, top: c.y - dh*0.5, bottom: c.y + dh*0.5 };
    },
    groupBounds: function(list, W, H) {
      if (!list || !list.length) return { minX: W*0.25, minY: H*0.25, maxX: W*0.75, maxY: H*0.75, w: W*0.5, h: H*0.5, cx: W*0.5, cy: H*0.5 };
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (var i = 0; i < list.length; i++) {
        var b = M.getClipBounds(list[i], W, H);
        if (b.left < minX) minX = b.left;
        if (b.top < minY) minY = b.top;
        if (b.right > maxX) maxX = b.right;
        if (b.bottom > maxY) maxY = b.bottom;
      }
      if (!isFinite(minX)) return { minX: W*0.25, minY: H*0.25, maxX: W*0.75, maxY: H*0.75, w: W*0.5, h: H*0.5, cx: W*0.5, cy: H*0.5 };
      return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY), cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
    },
    drawClip: function(cCtx, c, opts) {
      if (!c) return;
      var o = opts || {};
      var W = cCtx.canvas.width, H = cCtx.canvas.height;
      var b = M.getClipBounds(c, W, H);
      var x = (o.x !== undefined) ? o.x : c.x;
      var y = (o.y !== undefined) ? o.y : c.y;
      var rot = (o.rot !== undefined) ? o.rot : (c.rot || 0);
      var sx = (o.scaleX !== undefined ? o.scaleX : 1) * (o.scale !== undefined ? o.scale : 1);
      var sy = (o.scaleY !== undefined ? o.scaleY : 1) * (o.scale !== undefined ? o.scale : 1);
      var alpha = (o.opacity !== undefined) ? o.opacity : 1;
      if (alpha <= 0.002) return;
      cCtx.save();
      cCtx.globalAlpha = cCtx.globalAlpha * alpha;
      cCtx.translate(x, y);
      if (rot) cCtx.rotate((rot * Math.PI) / 180);
      cCtx.scale(sx, sy);
      if (b.el && b.el.__assetKey) {
        cCtx.drawImage(b.el, -b.dw * 0.5, -b.dh * 0.5, b.dw, b.dh);
      } else if (c.type === "text") {
        var sz = (c.fontSize || 52) * (Math.min(W, H) / 540);
        cCtx.fillStyle = c.color || "#FFFFFF";
        cCtx.font = "800 " + sz + "px Tajawal";
        cCtx.textAlign = "center";
        cCtx.textBaseline = "middle";
        cCtx.fillText(c.text || c.name || "", 0, 0);
      }
      cCtx.restore();
    },
    matte: function(cCtx, contentFn, maskFn, invert) {
      if (!cCtx || typeof contentFn !== "function" || typeof maskFn !== "function") return;
      cCtx.__saveLayer(0);
      try { contentFn(cCtx); } catch (e) {}
      cCtx.__saveLayer(invert ? 2 : 1);
      try { maskFn(cCtx); } catch (e) {}
      cCtx.restore();
      cCtx.restore();
    },
    sampleCubic: function(p0, p1, p2, p3, steps) {
      var st = steps || 32, pts = [];
      for (var i = 0; i <= st; i++) {
        var u = i / st, iv = 1 - u;
        pts.push({
          x: iv*iv*iv*p0.x + 3*iv*iv*u*p1.x + 3*iv*u*u*p2.x + u*u*u*p3.x,
          y: iv*iv*iv*p0.y + 3*iv*iv*u*p1.y + 3*iv*u*u*p2.y + u*u*u*p3.y
        });
      }
      return pts;
    },
    trimPath: function(cCtx, pts, startP, endP, opts) {
      if (!pts || pts.length < 2) return;
      var o = opts || {};
      var s0 = clamp(startP), e0 = clamp(endP);
      if (e0 <= s0 + 0.001) return;
      var i0 = Math.floor(s0 * (pts.length - 1));
      var i1 = Math.min(pts.length - 1, Math.ceil(e0 * (pts.length - 1)));
      cCtx.save();
      cCtx.strokeStyle = o.color || "#00FFA3";
      cCtx.lineWidth = o.width || 8;
      cCtx.lineCap = "round";
      cCtx.lineJoin = "round";
      cCtx.beginPath();
      for (var i = i0; i <= i1; i++) {
        if (i === i0) cCtx.moveTo(pts[i].x, pts[i].y);
        else cCtx.lineTo(pts[i].x, pts[i].y);
      }
      cCtx.stroke();
      cCtx.restore();
    },
    sfx: { _frameStart: function(){}, _frameEnd: function(){}, play: function(){}, whoosh: function(){}, pop: function(){}, click: function(){} }
  };
  globalThis.M = M;
  globalThis.EASE = EASE;

  globalThis.__xmLoadAll = function(ksJson, csJson, assetsJson) {
    try { assetSizes = JSON.parse(assetsJson || "{}"); } catch(e) { assetSizes = Object.create(null); }
    keyScripts = [];
    clipScripts = Object.create(null);
    var ks = JSON.parse(ksJson);
    for (var i = 0; i < ks.length; i++) {
      try {
        var fn = new Function(
          "t", "globalT", "clips", "clip", "layer", "all",
          "at", "fade", "show", "between",
          "ctx", "W", "H", "ease", "phase", "draw", "S", "M", "SFX",
          "drawHook", "T", "EASE",
          ks[i].code
        );
        keyScripts.push({ name: ks[i].name, fn: fn });
      } catch (e) {
        keyScripts.push({ name: ks[i].name, err: String(e && e.message ? e.message : e) });
      }
    }
    var cs = JSON.parse(csJson);
    for (var j = 0; j < cs.length; j++) {
      try {
        var cfn = new Function(
          "ctx", "w", "h", "lt", "p", "dur", "props", "M",
          "t", "W", "H", "c", "ease",
          cs[j].code
        );
        clipScripts[cs[j].id] = { fn: cfn, lw: cs[j].lw || 0, lh: cs[j].lh || 0, isVault: !!cs[j].isVault };
      } catch (e) {
        clipScripts[cs[j].id] = { err: String(e && e.message ? e.message : e) };
      }
    }
  };

  globalThis.__xmEvalFrame = function(t, W, H, clipsJson) {
    ptr = 0;
    strs = [];
    var firstErr = "";
    var clips = JSON.parse(clipsJson);
    for (var _ci = 0; _ci < clips.length; _ci++) {
      var _cl = clips[_ci];
      var _asz = assetSizes[_cl.id];
      if (_asz) {
        _cl._el = { complete: true, naturalWidth: _asz[0], naturalHeight: _asz[1], width: _asz[0], height: _asz[1], __assetKey: _cl.id };
      }
    }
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
      c.start = s; c.dur = Math.max(0.05, e - s);
      c.opacity *= fadeFn(s, e, fi, fo);
      return c;
    };
    var phaseFn = function(s, l) { return clamp((t - (s || 0)) / Math.max(0.0001, l || 1)); };

    // 1) تشغيل أكواد مفتاح السكريبتات (Key Scripts)
    for (var i = 0; i < keyScripts.length; i++) {
      var ks = keyScripts[i];
      if (ks.err) { if (!firstErr) firstErr = ks.err; continue; }
      try {
        ks.fn(
          t, t, visClips, clipByNum, layerFn, allFn,
          atFn, fadeFn, showFn, betweenFn,
          ctx, W, H, EASE, phaseFn, drawHook, S, M, M.sfx,
          drawHook, t, EASE
        );
      } catch (e) {
        if (!firstErr) firstErr = String(e && e.message ? e.message : e);
      }
    }

    // 2) تشغيل أكواد قطع الخزنة (Vault) وأكواد الطبقات الفردية (c.code)
    for (var ci = 0; ci < clips.length; ci++) {
      var cl = clips[ci];
      var cs = clipScripts[cl.id];
      if (!cs) continue;
      if (cs.err) { if (!firstErr) firstErr = cs.err; continue; }
      if (t < cl.start || t > cl.start + cl.dur || cl.opacity <= 0.01) continue;
      var dur = Math.max(0.05, cl.dur || 5);
      var lt = t - cl.start;
      var p = clamp(lt / dur);
      var lw = (cl.lw > 0 ? cl.lw : (cs.lw > 0 ? cs.lw : W));
      var lh = (cl.lh > 0 ? cl.lh : (cs.lh > 0 ? cs.lh : H));
      var props = {};
      try { if (cl.propsJson) props = JSON.parse(cl.propsJson); } catch (e) {}

      ctx.save();
      ctx.globalAlpha = cl.opacity;
      ctx.translate(cl.x, cl.y);
      if (cl.rot) ctx.rotate(cl.rot * Math.PI / 180);
      var fit = Math.min(W / lw, H / lh);
      ctx.scale(cl.scale * fit, cl.scale * fit);
      ctx.translate(-lw * 0.5, -lh * 0.5);
      try {
        cs.fn(ctx, lw, lh, lt, p, dur, props, M, t, W, H, cl, EASE);
      } catch (e) {
        if (!firstErr) firstErr = String(e && e.message ? e.message : e);
      }
      ctx.restore();
    }

    // 3) تشغيل دوال draw / drawHook المسجّلة
    for (var j = 0; j < postDraws.length; j++) {
      ctx.save();
      try { postDraws[j](ctx, W, H, t); } catch (e) {
        if (!firstErr) firstErr = String(e && e.message ? e.message : e);
      }
      ctx.restore();
    }

    var ov = [];
    for (var k = 0; k < clips.length; k++) {
      var c = clips[k];
      var col = parseColor(c.color);
      var argb = ((col[3] & 255) << 24) | ((col[0] & 255) << 16) | ((col[1] & 255) << 8) | (col[2] & 255);
      ov.push({ i: c.i, x: c.x / W, y: c.y / H, s: c.scale, r: c.rot, o: c.opacity, c: argb, tx: c.text, st: c.start, du: c.dur });
    }

    var u8 = new Uint8Array(buf.buffer, 0, ptr * 4);
    return toBase64(u8, ptr * 4) + "\u001D" + strs.join("\u001F") + "\u001D" + JSON.stringify(ov) + "\u001D" + firstErr;
  };
})();
"""
    }
}

class SkiaCommandReplayer {
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()
    private val rectF = RectF()
    private val srcRect = Rect()
    private val bmpPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val dstInPaint = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
    private val dstOutPaint = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT) }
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

    fun replay(canvas: Canvas, frame: DecodedFrame, bitmaps: Map<String, Bitmap> = emptyMap()) {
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
                35 -> {
                    val keyIdx = a[i].toInt()
                    val sx = a[i + 1]; val sy = a[i + 2]; val sw = a[i + 3]; val sh = a[i + 4]
                    val dx = a[i + 5]; val dy = a[i + 6]; val dw = a[i + 7]; val dh = a[i + 8]
                    i += 9
                    val key = frame.strings.getOrNull(keyIdx)
                    val bmp = if (key != null) bitmaps[key] else null
                    if (bmp != null && !bmp.isRecycled && dw > 0.5f && dh > 0.5f) {
                        bmpPaint.alpha = (globalAlpha.coerceIn(0f, 1f) * 255f).toInt()
                        rectF.set(dx, dy, dx + dw, dy + dh)
                        if (sw > 0.5f && sh > 0.5f) {
                            srcRect.set(sx.toInt(), sy.toInt(), (sx + sw).toInt(), (sy + sh).toInt())
                            canvas.drawBitmap(bmp, srcRect, rectF, bmpPaint)
                        } else {
                            canvas.drawBitmap(bmp, null, rectF, bmpPaint)
                        }
                    }
                }
                36 -> {
                    val mode = a[i++].toInt()
                    val lp: Paint? = when (mode) {
                        1 -> dstInPaint
                        2 -> dstOutPaint
                        else -> null
                    }
                    canvas.saveLayer(0f, 0f, canvas.width.toFloat(), canvas.height.toFloat(), lp)
                    stack.add(GState(fillPaint.color, fillPaint.shader, strokePaint.color, strokePaint.shader, strokePaint.strokeWidth, globalAlpha, fontSize, fontWeight, textAlign, textBaseline))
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
