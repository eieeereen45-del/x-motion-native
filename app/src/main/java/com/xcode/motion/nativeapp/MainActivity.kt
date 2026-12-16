package com.xcode.motion.nativeapp

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.view.*
import android.webkit.*
import android.widget.FrameLayout
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.min

class MainActivity : Activity() {

    companion object {
        private const val REQ_FILE_CHOOSER = 505
    }

    private val state = ProjectState()
    private val bitmapCache = ConcurrentHashMap<String, Bitmap>()

    private lateinit var stageView: NativeStageView
    private lateinit var timelineView: NativeTimelineView
    private lateinit var webView: PassThroughWebView

    private val stageRect = RectF()
    private val timelineRect = RectF()
    @Volatile private var modalOpen = false

    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var exporter: NativeExportEngine? = null
    private var lastNanos = 0L

    private val frameCb = object : Choreographer.FrameCallback {
        override fun doFrame(nanos: Long) {
            if (!state.playing) return
            if (lastNanos != 0L) {
                val dt = ((nanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.05f)
                state.time += dt
                if (state.time >= state.duration) state.time = 0f
                timelineView.syncFromEngine()
                stageView.invalidate()
                evalJs("window.XNativeBridge && window.XNativeBridge.onTimeChanged(${state.time})")
            }
            lastNanos = nanos
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E0E"))
        }

        // 1) الطبقة السفلية: المسرح الأصلي (GPU)
        stageView = NativeStageView(this, state) {
            stageView.invalidate()
            val c = state.selectedClip()
            if (c != null) {
                evalJs("window.XNativeBridge && window.XNativeBridge.onClipTransformed('${c.id}', ${c.x}, ${c.y}, -1)")
            }
        }
        root.addView(stageView, FrameLayout.LayoutParams(1, 1))

        // 2) الطبقة السفلية: التايملاين الأصلي (120Hz OverScroller)
        timelineView = NativeTimelineView(
            context = this,
            state = state,
            onScrub = { sec ->
                if (state.playing) setEnginePlaying(false)
                stageView.invalidate()
                evalJs("window.XNativeBridge && window.XNativeBridge.onTimeChanged($sec)")
            },
            onSelectClip = { id ->
                state.selectedId = id
                stageView.invalidate()
                val jsId = if (id != null) "'$id'" else "null"
                evalJs("window.XNativeBridge && window.XNativeBridge.onSelectClip($jsId)")
            },
            onClipMoved = {
                stageView.invalidate()
                val c = state.selectedClip()
                if (c != null) {
                    evalJs("window.XNativeBridge && window.XNativeBridge.onClipTransformed('${c.id}', -1, -1, ${c.start})")
                }
            }
        )
        root.addView(timelineView, FrameLayout.LayoutParams(1, 1))

        // 3) الطبقة العلوية: واجهة x$ الأصلية بالكامل (شفافة فوق المسرح والتايملاين)
        webView = PassThroughWebView(this) { x, y ->
            !modalOpen && (stageRect.contains(x, y) || timelineRect.contains(x, y))
        }.apply {
            setBackgroundColor(Color.TRANSPARENT)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = true
                @Suppress("DEPRECATION")
                allowFileAccessFromFileURLs = true
                @Suppress("DEPRECATION")
                allowUniversalAccessFromFileURLs = true
                mediaPlaybackRequiresUserGesture = false
            }
            addJavascriptInterface(XNativeBridgeJs(), "XNative")
            addJavascriptInterface(LegacyNativeBridgeJs(), "Native")
            webViewClient = WebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    callback: ValueCallback<Array<Uri>>?,
                    params: FileChooserParams?
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    return try {
                        val intent = params?.createIntent() ?: Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                        startActivityForResult(intent, REQ_FILE_CHOOSER)
                        true
                    } catch (_: Exception) {
                        fileChooserCallback = null
                        false
                    }
                }
            }
        }
        root.addView(webView, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        setContentView(root)
        webView.loadUrl("file:///android_asset/index.html")
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE_CHOOSER) {
            val cb = fileChooserCallback
            fileChooserCallback = null
            if (cb != null) {
                val uris = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
                cb.onReceiveValue(uris)
            }
        }
    }

    private fun setEnginePlaying(play: Boolean) {
        state.playing = play
        if (play) {
            lastNanos = 0L
            Choreographer.getInstance().postFrameCallback(frameCb)
        }
    }

    private fun evalJs(js: String) {
        runOnUiThread {
            try { webView.evaluateJavascript(js, null) } catch (_: Exception) {}
        }
    }

    private fun parseColorSafe(hex: String): Int {
        return try { Color.parseColor(hex) } catch (_: Exception) { Color.WHITE }
    }

    // جسر التحكم الجديد بين واجهة x$ الأصلية ومحرك Kotlin 120Hz/80fps
    inner class XNativeBridgeJs {
        @JavascriptInterface
        fun setStageRect(l: Int, t: Int, w: Int, h: Int) {
            runOnUiThread {
                stageRect.set(l.toFloat(), t.toFloat(), (l + w).toFloat(), (t + h).toFloat())
                val lp = stageView.layoutParams as FrameLayout.LayoutParams
                lp.leftMargin = l; lp.topMargin = t
                lp.width = w.coerceAtLeast(2); lp.height = h.coerceAtLeast(2)
                stageView.layoutParams = lp
            }
        }

        @JavascriptInterface
        fun setTimelineRect(l: Int, t: Int, w: Int, h: Int) {
            runOnUiThread {
                timelineRect.set(l.toFloat(), t.toFloat(), (l + w).toFloat(), (t + h).toFloat())
                val lp = timelineView.layoutParams as FrameLayout.LayoutParams
                lp.leftMargin = l; lp.topMargin = t
                lp.width = w.coerceAtLeast(2); lp.height = h.coerceAtLeast(2)
                timelineView.layoutParams = lp
            }
        }

        @JavascriptInterface
        fun setModalOpen(open: Boolean) {
            modalOpen = open
        }

        @JavascriptInterface
        fun setPlaying(play: Boolean) {
            runOnUiThread { setEnginePlaying(play) }
        }

        @JavascriptInterface
        fun registerClipBitmap(clipId: String, base64Png: String) {
            Thread {
                try {
                    val bytes = Base64.decode(base64Png, Base64.DEFAULT)
                    val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return@Thread
                    bitmapCache[clipId] = bmp
                    runOnUiThread {
                        state.clips.firstOrNull { it.id == clipId }?.bitmap = bmp
                        stageView.invalidate()
                    }
                } catch (_: Exception) {}
            }.start()
        }

        @JavascriptInterface
        fun syncState(json: String) {
            runOnUiThread {
                try {
                    val o = JSONObject(json)
                    state.ratioIdx = o.optInt("ratioIdx", 0)
                    state.duration = o.optDouble("duration", 20.0).toFloat().coerceAtLeast(5f)
                    if (!state.playing) state.time = o.optDouble("time", 0.0).toFloat()
                    state.selectedId = o.optString("selectedId", "").ifEmpty { null }
                    state.pxPerSec = o.optDouble("pxPerSec", 90.0).toFloat().coerceIn(30f, 260f)

                    val arr = o.optJSONArray("clips") ?: JSONArray()
                    state.clips.clear()
                    for (i in 0 until arr.length()) {
                        val c = arr.getJSONObject(i)
                        val id = c.optString("id", "c_$i")
                        val rawType = c.optString("type", "IMAGE")
                        val type = when (rawType) {
                            "VIDEO" -> ClipType.VIDEO
                            "TEXT" -> ClipType.TEXT
                            "AUDIO" -> ClipType.AUDIO
                            else -> ClipType.IMAGE
                        }
                        state.clips.add(
                            Clip(
                                id = id,
                                num = c.optInt("num", i + 1),
                                name = c.optString("name", "طبقة"),
                                type = type,
                                track = c.optInt("track", i),
                                start = c.optDouble("start", 0.0).toFloat(),
                                dur = c.optDouble("dur", 5.0).toFloat(),
                                offset = c.optDouble("offset", 0.0).toFloat(),
                                x = c.optDouble("x", 0.5).toFloat(),
                                y = c.optDouble("y", 0.5).toFloat(),
                                scale = c.optDouble("scale", 1.0).toFloat(),
                                rot = c.optDouble("rot", 0.0).toFloat(),
                                opacity = c.optDouble("opacity", 1.0).toFloat(),
                                color = parseColorSafe(c.optString("color", "#FFFFFF")),
                                text = c.optString("text", ""),
                                fontSize = c.optDouble("fontSize", 52.0).toFloat(),
                                volume = c.optDouble("volume", 1.0).toFloat(),
                                speed = c.optDouble("speed", 1.0).toFloat(),
                                bitmap = bitmapCache[id]
                            )
                        )
                    }

                    val ksArr = o.optJSONArray("keyScripts") ?: JSONArray()
                    state.scripts.clear()
                    for (i in 0 until ksArr.length()) {
                        val k = ksArr.getJSONObject(i)
                        state.scripts.add(
                            KeyScript(
                                id = k.optString("id", "ks_$i"),
                                name = k.optString("name", "سكريبت"),
                                code = k.optString("code", ""),
                                enabled = k.optBoolean("enabled", true)
                            )
                        )
                    }

                    stageView.invalidate()
                    timelineView.invalidate()
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun startExport(fps: Int, shortSide: Int, bitrate: Int) {
            runOnUiThread {
                setEnginePlaying(false)
                val eng = NativeExportEngine(this@MainActivity)
                exporter = eng
                eng.exportMp4(
                    state = state,
                    fps = fps,
                    targetShort = shortSide,
                    bitrate = bitrate,
                    onProgress = { pct, spd, rem ->
                        evalJs("window.XNativeBridge && window.XNativeBridge.onExportProgress($pct, $spd, $rem)")
                    },
                    onDone = { path ->
                        val safe = path.replace("'", "")
                        evalJs("window.XNativeBridge && window.XNativeBridge.onExportDone('$safe')")
                    },
                    onError = { err ->
                        val safe = err.replace("'", "")
                        evalJs("window.XNativeBridge && window.XNativeBridge.onExportError('$safe')")
                    }
                )
            }
        }

        @JavascriptInterface
        fun cancelExport() {
            exporter?.cancel()
        }
    }

    // جسر التوافق مع دوال window.Native الموجودة في ملفات x$ الأصلية
    inner class LegacyNativeBridgeJs {
        @JavascriptInterface
        fun copyText(txt: String) {
            runOnUiThread {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("x", txt))
            }
        }

        @JavascriptInterface
        fun toast(msg: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show() }
        }

        @JavascriptInterface
        fun saveBase64Chunk(folder: String, fileName: String, b64: String, append: Boolean): String {
            return try {
                val dir = File(getExternalFilesDir(null), folder)
                if (!dir.exists()) dir.mkdirs()
                val f = File(dir, fileName.replace(Regex("[^a-zA-Z0-9._\\-\\u0600-\\u06FF]"), "_"))
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                FileOutputStream(f, append).use { it.write(bytes) }
                f.absolutePath
            } catch (_: Exception) { "" }
        }

        @JavascriptInterface
        fun scanSavedFile(path: String) {}
    }

    override fun onPause() {
        super.onPause()
        setEnginePlaying(false)
    }
}

// WebView يمرّر اللمس مباشرة إلى المسرح والتايملاين الأصليين (120Hz) عند عدم فتح نافذة منبثقة
class PassThroughWebView(
    context: Context,
    private val shouldPassThrough: (Float, Float) -> Boolean
) : WebView(context) {
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.actionMasked == MotionEvent.ACTION_DOWN && shouldPassThrough(ev.x, ev.y)) {
            return false
        }
        return super.dispatchTouchEvent(ev)
    }
}

class NativeStageView(
    context: Context,
    private val state: ProjectState,
    private val onTransform: () -> Unit
) : View(context) {

    private var lastX = 0f
    private var lastY = 0f
    private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.parseColor("#1E2C30")
        strokeWidth = 2f
    }

    private fun computeStageRect(): RectF {
        val r = state.currentRatio
        val fit = min(width.toFloat() / r.w, height.toFloat() / r.h)
        val sw = r.w * fit
        val sh = r.h * fit
        val left = (width - sw) * 0.5f
        val top = (height - sh) * 0.5f
        return RectF(left, top, left + sw, top + sh)
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        val c = state.selectedClip() ?: return super.onTouchEvent(e)
        if (c.type == ClipType.AUDIO) return super.onTouchEvent(e)
        val rect = computeStageRect()
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { lastX = e.x; lastY = e.y; return true }
            MotionEvent.ACTION_MOVE -> {
                val dx = (e.x - lastX) / rect.width().coerceAtLeast(1f)
                val dy = (e.y - lastY) / rect.height().coerceAtLeast(1f)
                lastX = e.x; lastY = e.y
                c.x = (c.x + dx).coerceIn(0f, 1f)
                c.y = (c.y + dy).coerceIn(0f, 1f)
                onTransform()
                return true
            }
        }
        return super.onTouchEvent(e)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val rect = computeStageRect()
        canvas.save()
        canvas.clipRect(rect)
        canvas.translate(rect.left, rect.top)
        StageRenderer.render(canvas, rect.width().toInt().coerceAtLeast(2), rect.height().toInt().coerceAtLeast(2), state, state.time, forExport = false)
        canvas.restore()
        canvas.drawRect(rect, framePaint)
    }
}
