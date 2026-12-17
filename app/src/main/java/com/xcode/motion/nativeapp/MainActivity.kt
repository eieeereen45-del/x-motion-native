package com.xcode.motion.nativeapp

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.*
import android.webkit.*
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : Activity() {

    companion object {
        private const val REQ_FILE_CHOOSER = 505
    }

    private val state = ProjectState()
    private val bitmapCache = ConcurrentHashMap<String, Bitmap>()
    private val mainHandler = Handler(Looper.getMainLooper())

    // خيط QuickJS مخصص للمعاينة الحية (لا يحجز خيط الواجهة أبداً)
    private val previewExecutor = Executors.newSingleThreadExecutor()
    private val previewQjs = QuickJsCanvasEngine()
    private val evalQueued = AtomicBoolean(false)
    private val pendingRender = AtomicBoolean(false)
    @Volatile private var lastShownErr = ""

    private lateinit var rootFrame: FrameLayout
    private lateinit var webView: WebView
    private lateinit var stageView: NativeStageView
    private lateinit var timelineView: NativeTimelineView
    private lateinit var toastView: TextView

    @Volatile private var modalOpen = true
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var exporter: NativeExportEngine? = null
    private var hideToastRunnable: Runnable? = null

    private var playStartNanos = 0L
    private var playStartSec = 0f

    private val frameCb = object : Choreographer.FrameCallback {
        override fun doFrame(nanos: Long) {
            if (!state.playing) return
            if (playStartNanos == 0L) {
                playStartNanos = nanos
                playStartSec = state.time
            }
            val elapsed = (nanos - playStartNanos) / 1_000_000_000f
            var nextT = playStartSec + elapsed
            if (nextT >= state.duration) {
                nextT = 0f
                playStartNanos = nanos
                playStartSec = 0f
            }
            state.time = nextT
            timelineView.syncFromEngine()
            requestStageRender()
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    private fun requestStageRender() {
        val hasScripts = state.scripts.any { it.enabled && it.code.isNotBlank() } || state.clips.any { it.customCode.isNotBlank() }
        if (!hasScripts) {
            stageView.latestFrame = null
            stageView.invalidate()
            return
        }
        if (!evalQueued.compareAndSet(false, true)) {
            pendingRender.set(true)
            return
        }
        val tSnap = state.time
        val wSnap = stageView.width.takeIf { it > 20 } ?: 960
        val hSnap = stageView.height.takeIf { it > 20 } ?: 540
        val scriptsSnap = state.scripts.map { it.copy() }
        val clipsSnap = state.clips.map { it.copy() }
        val clipsJson = QuickJsCanvasEngine.buildClipsJson(state, wSnap, hSnap)

        previewExecutor.execute {
            try {
                if (previewQjs.ensureLoaded(scriptsSnap, clipsSnap)) {
                    val decoded = previewQjs.evaluateFrame(tSnap, wSnap, hSnap, clipsJson)
                    stageView.latestFrame = decoded
                    stageView.postInvalidate()
                    if (decoded != null && decoded.error.isNotBlank() && decoded.error != lastShownErr) {
                        lastShownErr = decoded.error
                        showTopToast("خطأ سكريبت: " + decoded.error.take(60))
                    }
                }
            } catch (e: Throwable) {
                val msg = e.message ?: "QuickJS error"
                if (msg != lastShownErr) {
                    lastShownErr = msg
                    showTopToast("QuickJS: " + msg.take(60))
                }
            } finally {
                evalQueued.set(false)
                if (pendingRender.compareAndSet(true, false)) {
                    runOnUiThread { requestStageRender() }
                }
            }
        }
    }

    private fun startNativeClock(fromSec: Float) {
        state.time = fromSec.coerceIn(0f, state.duration)
        state.playing = true
        playStartNanos = 0L
        Choreographer.getInstance().removeFrameCallback(frameCb)
        Choreographer.getInstance().postFrameCallback(frameCb)
    }

    private fun stopNativeClock() {
        state.playing = false
        Choreographer.getInstance().removeFrameCallback(frameCb)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        StageRenderer.initFonts(this)
        val dp = resources.displayMetrics.density

        rootFrame = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E0E"))
        }

        // 1) الطبقة الأساسية: واجهة x$ الأصلية (أزرار + خزنة + محرر + نوافذ)
        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E0E"))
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
                        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                            if (params?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                            }
                            val rawTypes = params?.acceptTypes
                                ?.flatMap { it.split(",") }
                                ?.map { it.trim() }
                                ?.filter { it.isNotEmpty() }
                                ?: emptyList()
                            val hasCustomExt = rawTypes.any { it.startsWith(".") }
                            val validMimes = rawTypes.filter { it.contains("/") && !it.startsWith(".") }
                            if (!hasCustomExt && validMimes.isNotEmpty()) {
                                if (validMimes.size == 1) {
                                    type = validMimes[0]
                                } else {
                                    type = "*/*"
                                    putExtra(Intent.EXTRA_MIME_TYPES, validMimes.toTypedArray())
                                }
                            }
                        }
                        startActivityForResult(Intent.createChooser(intent, "اختر ملفاً"), REQ_FILE_CHOOSER)
                        true
                    } catch (_: Exception) {
                        fileChooserCallback = null
                        false
                    }
                }
            }
        }
        rootFrame.addView(webView, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ))

        // 2) مسرح QuickJS + Skia GPU الوحيد (معاينة حية 60-120fps)
        stageView = NativeStageView(this, state) {
            requestStageRender()
            val c = state.selectedClip()
            if (c != null) {
                evalJs("window.XNativeBridge && window.XNativeBridge.onClipTransformed('${c.id}', ${c.x}, ${c.y})")
            }
        }.apply { visibility = View.INVISIBLE }
        rootFrame.addView(stageView, FrameLayout.LayoutParams(1, 1))

        // 3) التايملاين الأصلي 120Hz
        timelineView = NativeTimelineView(
            context = this,
            state = state,
            onTouchStart = {
                stopNativeClock()
                evalJs("window.XNativeBridge && window.XNativeBridge.onForcePause()")
            },
            onScrub = { sec ->
                stopNativeClock()
                requestStageRender()
                evalJs("window.XNativeBridge && window.XNativeBridge.onTimeChanged($sec, true)")
            },
            onSelectClip = { id ->
                state.selectedId = id
                requestStageRender()
                val jsId = if (id != null) "'$id'" else "null"
                evalJs("window.XNativeBridge && window.XNativeBridge.onSelectClip($jsId)")
            },
            onClipChanged = { c ->
                requestStageRender()
                evalJs("window.XNativeBridge && window.XNativeBridge.onClipTiming('${c.id}', ${c.start}, ${c.dur}, ${c.offset})")
            }
        ).apply { visibility = View.INVISIBLE }
        rootFrame.addView(timelineView, FrameLayout.LayoutParams(1, 1))

        // 4) إشعار x$ العائم بخط Tajawal
        toastView = TextView(this).apply {
            setTextColor(Color.parseColor("#E2F8F3"))
            textSize = 12f
            typeface = StageRenderer.fontAr
            setPadding((16 * dp).toInt(), (8 * dp).toInt(), (16 * dp).toInt(), (8 * dp).toInt())
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E610181A"))
                cornerRadius = 99f * dp
                setStroke((1.2f * dp).toInt(), Color.parseColor("#34D399"))
            }
            elevation = 16f * dp
            visibility = View.GONE
        }
        val toastLp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.TOP or Gravity.CENTER_HORIZONTAL
        ).apply { topMargin = (12 * dp).toInt() }
        rootFrame.addView(toastView, toastLp)

        setContentView(rootFrame)
        webView.loadUrl("file:///android_asset/index.html")
    }

    private fun showTopToast(msg: String) {
        if (msg.isBlank()) return
        runOnUiThread {
            hideToastRunnable?.let { mainHandler.removeCallbacks(it) }
            toastView.text = msg
            toastView.visibility = View.VISIBLE
            toastView.bringToFront()
            val r = Runnable { toastView.visibility = View.GONE }
            hideToastRunnable = r
            mainHandler.postDelayed(r, 2400)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE_CHOOSER) {
            val cb = fileChooserCallback
            fileChooserCallback = null
            if (cb != null) {
                if (resultCode == RESULT_OK && data != null) {
                    val clip = data.clipData
                    if (clip != null && clip.itemCount > 0) {
                        val list = Array(clip.itemCount) { idx -> clip.getItemAt(idx).uri }
                        cb.onReceiveValue(list)
                    } else if (data.data != null) {
                        cb.onReceiveValue(arrayOf(data.data!!))
                    } else {
                        cb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
                    }
                } else {
                    cb.onReceiveValue(null)
                }
            }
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

    inner class XNativeBridgeJs {
        @JavascriptInterface
        fun showToast(msg: String) { showTopToast(msg) }

        @JavascriptInterface
        fun setPlaying(play: Boolean, curSec: Float) {
            runOnUiThread { if (play) startNativeClock(curSec) else stopNativeClock() }
        }

        @JavascriptInterface
        fun setStageNorm(nl: Float, nt: Float, nw: Float, nh: Float) {
            runOnUiThread {
                val rw = rootFrame.width.takeIf { it > 0 } ?: return@runOnUiThread
                val rh = rootFrame.height.takeIf { it > 0 } ?: return@runOnUiThread
                val lp = stageView.layoutParams as FrameLayout.LayoutParams
                val l = (nl * rw).toInt()
                val t = (nt * rh).toInt()
                val w = (nw * rw).toInt().coerceAtLeast(2)
                val h = (nh * rh).toInt().coerceAtLeast(2)
                if (lp.leftMargin != l || lp.topMargin != t || lp.width != w || lp.height != h) {
                    lp.leftMargin = l; lp.topMargin = t; lp.width = w; lp.height = h
                    stageView.layoutParams = lp
                    requestStageRender()
                }
                stageView.visibility = if (modalOpen) View.INVISIBLE else View.VISIBLE
            }
        }

        @JavascriptInterface
        fun setTimelineNorm(nl: Float, nt: Float, nw: Float, nh: Float) {
            runOnUiThread {
                val rw = rootFrame.width.takeIf { it > 0 } ?: return@runOnUiThread
                val rh = rootFrame.height.takeIf { it > 0 } ?: return@runOnUiThread
                val lp = timelineView.layoutParams as FrameLayout.LayoutParams
                val l = (nl * rw).toInt()
                val t = (nt * rh).toInt()
                val w = (nw * rw).toInt().coerceAtLeast(2)
                val h = (nh * rh).toInt().coerceAtLeast(2)
                if (lp.leftMargin != l || lp.topMargin != t || lp.width != w || lp.height != h) {
                    lp.leftMargin = l; lp.topMargin = t; lp.width = w; lp.height = h
                    timelineView.layoutParams = lp
                }
                timelineView.visibility = if (modalOpen) View.INVISIBLE else View.VISIBLE
            }
        }

        @JavascriptInterface
        fun setModalOpen(open: Boolean) {
            if (modalOpen == open) return
            modalOpen = open
            runOnUiThread {
                val vis = if (open) View.INVISIBLE else View.VISIBLE
                stageView.visibility = vis
                timelineView.visibility = vis
            }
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
                        requestStageRender()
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
                                customCode = c.optString("customCode", ""),
                                propsJson = c.optString("propsJson", "{}"),
                                isVault = c.optBoolean("isVault", false),
                                lw = c.optInt("lw", 0),
                                lh = c.optInt("lh", 0),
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

                    timelineView.invalidate()
                    requestStageRender()
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun startExport(fps: Int, shortSide: Int, bitrate: Int) {
            runOnUiThread {
                stopNativeClock()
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
        fun cancelExport() { exporter?.cancel() }
    }

    inner class LegacyNativeBridgeJs {
        @JavascriptInterface
        fun copyText(txt: String) {
            runOnUiThread {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("x", txt))
            }
        }

        @JavascriptInterface
        fun toast(msg: String) { showTopToast(msg) }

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
        stopNativeClock()
        evalJs("window.XNativeBridge && window.XNativeBridge.onForcePause()")
    }

    override fun onDestroy() {
        super.onDestroy()
        previewExecutor.execute { previewQjs.close() }
        previewExecutor.shutdown()
    }
}

class NativeStageView(
    context: Context,
    private val state: ProjectState,
    private val onTransform: () -> Unit
) : View(context) {

    @Volatile var latestFrame: DecodedFrame? = null
    private val replayer = SkiaCommandReplayer()
    private val dp = resources.displayMetrics.density
    private var lastX = 0f
    private var lastY = 0f
    private val clipPath = Path()
    private val rect = RectF()
    private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.parseColor("#382DD4BF")
        strokeWidth = 1.2f * dp
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        val c = state.selectedClip() ?: return super.onTouchEvent(e)
        if (c.type == ClipType.AUDIO) return super.onTouchEvent(e)
        val w = width.toFloat().coerceAtLeast(1f)
        val h = height.toFloat().coerceAtLeast(1f)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { lastX = e.x; lastY = e.y; return true }
            MotionEvent.ACTION_MOVE -> {
                c.x = (c.x + (e.x - lastX) / w).coerceIn(-0.5f, 1.5f)
                c.y = (c.y + (e.y - lastY) / h).coerceIn(-0.5f, 1.5f)
                lastX = e.x; lastY = e.y
                onTransform()
                return true
            }
        }
        return super.onTouchEvent(e)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w < 2f || h < 2f) return
        val radius = 12f * dp
        rect.set(0f, 0f, w, h)

        clipPath.reset()
        clipPath.addRoundRect(rect, radius, radius, Path.Direction.CW)

        val frame = latestFrame
        canvas.save()
        canvas.clipPath(clipPath)
        StageRenderer.render(canvas, width, height, state, state.time, forExport = false, overrides = frame?.overrides)
        if (frame != null) {
            replayer.replay(canvas, frame)
        }
        canvas.restore()

        canvas.drawRoundRect(rect, radius, radius, framePaint)
    }
}
