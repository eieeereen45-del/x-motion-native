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

class MainActivity : Activity() {

    companion object {
        private const val REQ_FILE_CHOOSER = 505
    }

    private val state = ProjectState()
    private val bitmapCache = ConcurrentHashMap<String, Bitmap>()
    private val audioFileCache = ConcurrentHashMap<String, File>()
    private val videoRawCache = ConcurrentHashMap<String, File>()
    private val videoIoLock = Any()
    private val mainHandler = Handler(Looper.getMainLooper())

    private lateinit var rootFrame: FrameLayout
    private lateinit var webView: WebView
    private lateinit var proxyStageView: ProxyStageView
    private lateinit var timelineView: NativeTimelineView
    private lateinit var toastView: TextView
    private lateinit var proxyEngine: ProxyCacheEngine
    private lateinit var videoProxyTranscoder: VideoProxyTranscoder

    @Volatile private var modalOpen = true
    @Volatile private var isExporting = false
    @Volatile private var isProxyBaking = false
    @Volatile private var isEditingActive = false
    @Volatile private var isScrubbing = false
    @Volatile private var adaptiveJsIntervalNs = 34_000_000L
    private var scrubIdleRunnable: Runnable? = null

    private var lastProxySig = ""
    private var pendingBakeRunnable: Runnable? = null
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var exporter: NativeExportEngine? = null
    private var hideToastRunnable: Runnable? = null

    private var playStartNanos = 0L
    private var playStartSec = 0f
    private var lastJsPushNanos = 0L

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

            if (proxyStageView.visibility == View.VISIBLE) {
                if (!proxyStageView.covers(nextT)) {
                    setProxyVisible(false)
                } else if (!isProxyBaking && !isExporting &&
                    nextT > proxyStageView.windowEndSec - 6f &&
                    proxyStageView.windowEndSec < state.duration - 0.5f
                ) {
                    launchWindowBake(nextT, 20f)
                }
            }

            if (proxyStageView.visibility != View.VISIBLE && nanos - lastJsPushNanos >= adaptiveJsIntervalNs) {
                lastJsPushNanos = nanos
                evalJs("window.XNativeBridge && window.XNativeBridge.onTimeChanged($nextT, false)")
            }
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    private fun setProxyVisible(show: Boolean) {
        val actual = show && !modalOpen && proxyStageView.isReady
        proxyStageView.visibility = if (actual) View.VISIBLE else View.INVISIBLE
        evalJs("window.XNativeBridge && window.XNativeBridge.onProxyDisplayState($actual)")
    }

    private fun cancelAllProxyWork(releasePlayer: Boolean) {
        pendingBakeRunnable?.let { mainHandler.removeCallbacks(it) }
        pendingBakeRunnable = null
        isProxyBaking = false
        proxyEngine.cancel()
        if (releasePlayer) {
            proxyStageView.invalidateProxy()
            setProxyVisible(false)
            timelineView.proxyStartSec = 0f
            timelineView.proxyEndSec = 0f
        }
        timelineView.bakingStartSec = 0f
        timelineView.bakingEndSec = 0f
        timelineView.invalidate()
    }

    private fun launchWindowBake(fromSec: Float, windowDur: Float = 20f) {
        if (isExporting || isEditingActive || isScrubbing) return
        val hasContent = state.clips.any { it.type != ClipType.AUDIO } ||
                state.scripts.any { it.enabled && it.code.isNotBlank() }
        if (!hasContent) return

        isProxyBaking = true
        proxyEngine.buildWindowAsync(
            sourceState = state,
            assetBitmaps = HashMap(bitmapCache),
            windowStartSec = fromSec,
            windowDurSec = windowDur,
            onProgress = { s0, curEnd ->
                runOnUiThread {
                    timelineView.bakingStartSec = s0
                    timelineView.bakingEndSec = curEnd
                    timelineView.invalidate()
                }
            },
            onReady = { file, s0, e0 ->
                runOnUiThread {
                    isProxyBaking = false
                    timelineView.bakingStartSec = 0f
                    timelineView.bakingEndSec = 0f
                    if (isExporting) return@runOnUiThread
                    val autoT = if (state.playing) state.time else null
                    proxyStageView.loadProxyWindow(file, s0, e0, autoT)
                    timelineView.proxyStartSec = s0
                    timelineView.proxyEndSec = e0
                    timelineView.invalidate()
                    if (state.playing && !modalOpen && state.time in s0..e0) {
                        setProxyVisible(true)
                    }
                }
            },
            onCancelled = {
                runOnUiThread {
                    isProxyBaking = false
                    timelineView.bakingStartSec = 0f
                    timelineView.bakingEndSec = 0f
                    timelineView.invalidate()
                }
            }
        )
    }

    private fun scheduleProxyBake(sig: String) {
        if (isExporting || isEditingActive || isScrubbing || state.playing || sig == lastProxySig) return
        lastProxySig = sig
        cancelAllProxyWork(releasePlayer = true)
        val hasContent = state.clips.any { it.type != ClipType.AUDIO } ||
                state.scripts.any { it.enabled && it.code.isNotBlank() }
        if (!hasContent) return
        val r = Runnable {
            if (!isExporting && !isEditingActive && !isScrubbing && !state.playing) launchWindowBake(state.time, 20f)
        }
        pendingBakeRunnable = r
        mainHandler.postDelayed(r, 2500)
    }

    private fun startNativeClock(fromSec: Float) {
        state.time = fromSec.coerceIn(0f, state.duration)
        state.playing = true
        playStartNanos = 0L
        lastJsPushNanos = 0L
        if (proxyStageView.covers(state.time) && !modalOpen) {
            setProxyVisible(true)
            proxyStageView.playFrom(state.time)
        } else {
            setProxyVisible(false)
        }
        Choreographer.getInstance().removeFrameCallback(frameCb)
        Choreographer.getInstance().postFrameCallback(frameCb)
    }

    private fun stopNativeClock() {
        state.playing = false
        proxyStageView.pauseOnly()
        setProxyVisible(false)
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

        proxyEngine = ProxyCacheEngine(this)
        videoProxyTranscoder = VideoProxyTranscoder(this)
        proxyStageView = ProxyStageView(this).apply { visibility = View.INVISIBLE; isClickable = false; isFocusable = false }
        rootFrame.addView(proxyStageView, FrameLayout.LayoutParams(1, 1))

        timelineView = NativeTimelineView(
            context = this,
            state = state,
            onTouchStart = {
                isScrubbing = true
                cancelAllProxyWork(releasePlayer = false)
                videoProxyTranscoder.cancelCurrent()
                if (state.playing) {
                    stopNativeClock()
                    evalJs("window.XNativeBridge && window.XNativeBridge.onForcePause()")
                }
            },
            onScrub = { sec ->
                state.playing = false
                Choreographer.getInstance().removeFrameCallback(frameCb)
                val hasScripts = state.scripts.any { it.enabled && it.code.isNotBlank() } ||
                        state.clips.any { it.customCode.isNotBlank() }
                if (hasScripts && proxyStageView.covers(sec) && !modalOpen) {
                    setProxyVisible(true)
                    proxyStageView.pauseAndSeek(sec)
                } else {
                    setProxyVisible(false)
                    val now = System.nanoTime()
                    val minGap = if (hasScripts) maxOf(42_000_000L, adaptiveJsIntervalNs) else adaptiveJsIntervalNs
                    if (now - lastJsPushNanos >= minGap) {
                        lastJsPushNanos = now
                        evalJs("window.XNativeBridge && window.XNativeBridge.onTimeChanged($sec, true)")
                    }
                }
                scrubIdleRunnable?.let { mainHandler.removeCallbacks(it) }
                val idleR = Runnable {
                    isScrubbing = false
                    if (!proxyStageView.covers(sec)) {
                        evalJs("window.XNativeBridge && window.XNativeBridge.onTimeChanged($sec, true)")
                    }
                }
                scrubIdleRunnable = idleR
                mainHandler.postDelayed(idleR, 280L)
            },
            onSelectClip = { id ->
                setProxyVisible(false)
                state.selectedId = id
                val jsId = if (id != null) "'$id'" else "null"
                evalJs("window.XNativeBridge && window.XNativeBridge.onSelectClip($jsId)")
            },
            onClipChanged = { c ->
                evalJs("window.XNativeBridge && window.XNativeBridge.onClipTiming('${c.id}', ${c.start}, ${c.dur}, ${c.offset})")
            }
        ).apply { visibility = View.INVISIBLE }
        rootFrame.addView(timelineView, FrameLayout.LayoutParams(1, 1))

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
                val lp = proxyStageView.layoutParams as FrameLayout.LayoutParams
                val l = (nl * rw).toInt()
                val t = (nt * rh).toInt()
                val w = (nw * rw).toInt().coerceAtLeast(2)
                val h = (nh * rh).toInt().coerceAtLeast(2)
                if (lp.leftMargin != l || lp.topMargin != t || lp.width != w || lp.height != h) {
                    lp.leftMargin = l; lp.topMargin = t; lp.width = w; lp.height = h
                    proxyStageView.layoutParams = lp
                }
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
                timelineView.visibility = if (open) View.INVISIBLE else View.VISIBLE
                if (open) setProxyVisible(false)
            }
        }

        @JavascriptInterface
        fun notifyJsFrameMs(ms: Int) {
            val clamped = ms.coerceIn(16, 180)
            adaptiveJsIntervalNs = ((clamped + 12).coerceIn(30, 180)) * 1_000_000L
        }

        @JavascriptInterface
        fun setEditingActive(editing: Boolean) {
            isEditingActive = editing
            if (editing) videoProxyTranscoder.cancelCurrent()
            runOnUiThread {
                if (editing) {
                    cancelAllProxyWork(releasePlayer = false)
                    setProxyVisible(false)
                }
            }
        }

        @JavascriptInterface
        fun saveVideoChunk(clipId: String, base64Chunk: String, append: Boolean) {
            synchronized(videoIoLock) {
                try {
                    val safe = clipId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
                    val tmp = File(cacheDir, "vraw_$safe.tmp")
                    val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)
                    FileOutputStream(tmp, append).use { it.write(bytes) }
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun commitVideoUpload(clipId: String) {
            synchronized(videoIoLock) {
                try {
                    val safe = clipId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
                    val tmp = File(cacheDir, "vraw_$safe.tmp")
                    val finalFile = File(cacheDir, "vraw_$safe.mp4")
                    if (tmp.exists() && tmp.length() > 0L) {
                        if (finalFile.exists()) finalFile.delete()
                        if (tmp.renameTo(finalFile)) videoRawCache[clipId] = finalFile
                    } else if (finalFile.exists() && finalFile.length() > 0L) {
                        videoRawCache[clipId] = finalFile
                    }
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun requestVideoProxy(clipId: String) {
            if (isExporting || isEditingActive || isScrubbing || state.playing) return
            commitVideoUpload(clipId)
            val raw = videoRawCache[clipId] ?: return
            videoProxyTranscoder.enqueue(clipId, raw) { id, proxyFile ->
                val url = "file://" + proxyFile.absolutePath
                evalJs("window.XNativeBridge && window.XNativeBridge.onVideoProxyReady(" + JSONObject.quote(id) + ", " + JSONObject.quote(url) + ")")
            }
        }

        @JavascriptInterface
        fun registerAssetBitmap(assetKey: String, base64Png: String) {
            try {
                val bytes = Base64.decode(base64Png, Base64.DEFAULT)
                val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return
                bitmapCache[assetKey] = bmp
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun saveAudioChunk(clipId: String, base64Chunk: String, append: Boolean) {
            try {
                val safe = clipId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
                val f = File(cacheDir, "aud_$safe.bin")
                val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)
                FileOutputStream(f, append).use { it.write(bytes) }
                audioFileCache[clipId] = f
            } catch (_: Exception) {}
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
                    val sig = "${state.ratioIdx}|${state.clips.size}|" +
                        state.clips.joinToString(",") { "${it.id}:${it.start}:${it.dur}:${it.x}:${it.y}:${it.scale}:${it.rot}:${it.opacity}:${it.text}:${it.customCode.length}:${it.bitmap != null}" } +
                        "|" + state.scripts.joinToString(",") { "${it.id}:${it.enabled}:${it.code.length}" }
                    scheduleProxyBake(sig)
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun startExport(fps: Int, shortSide: Int, bitrate: Int) {
            runOnUiThread {
                isExporting = true
                stopNativeClock()
                cancelAllProxyWork(releasePlayer = true)
                videoProxyTranscoder.cancelAndAwait(1500L)
                val eng = NativeExportEngine(this@MainActivity)
                exporter = eng
                eng.exportMp4(
                    state = state,
                    fps = fps,
                    targetShort = shortSide,
                    bitrate = bitrate,
                    assetBitmaps = HashMap(bitmapCache),
                    audioFiles = HashMap(audioFileCache),
                    videoFiles = HashMap(videoRawCache),
                    onProgress = { pct, spd, rem ->
                        evalJs("window.XNativeBridge && window.XNativeBridge.onExportProgress($pct, $spd, $rem)")
                    },
                    onDone = { path ->
                        isExporting = false
                        val safe = path.replace("'", "")
                        evalJs("window.XNativeBridge && window.XNativeBridge.onExportDone('$safe')")
                    },
                    onError = { err ->
                        isExporting = false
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
        cancelAllProxyWork(releasePlayer = true)
        proxyStageView.releasePlayer()
        videoProxyTranscoder.shutdown()
    }
}
