package com.xcode.motion.nativeapp

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.*
import android.widget.*
import java.io.File
import java.io.FileOutputStream
import kotlin.math.min

class MainActivity : Activity() {

    companion object {
        private const val REQ_IMAGE = 101
        private const val REQ_VIDEO = 102
        private const val REQ_AUDIO = 103
    }

    private val state = ProjectState()
    private lateinit var stageView: NativeStageView
    private lateinit var timelineView: NativeTimelineView
    private lateinit var wheelBox: LinearLayout
    private lateinit var inspBox: ScrollView
    private lateinit var playBtn: TextView
    private lateinit var ratioBadge: TextView

    // عناصر لوحة الخصائص
    private lateinit var inspTitle: TextView
    private lateinit var sbScale: SeekBar
    private lateinit var sbRot: SeekBar
    private lateinit var sbOp: SeekBar
    private lateinit var sbVol: SeekBar
    private lateinit var sbSpeed: SeekBar

    private var lastNanos = 0L
    private var exporter: NativeExportEngine? = null
    private val dp get() = resources.displayMetrics.density
    private fun d(v: Int) = (v * dp).toInt()

    private val frameCb = object : Choreographer.FrameCallback {
        override fun doFrame(nanos: Long) {
            if (!state.playing) return
            if (lastNanos != 0L) {
                val dt = ((nanos - lastNanos) / 1_000_000_000f).coerceIn(0f, 0.05f)
                state.time += dt
                if (state.time >= state.duration) {
                    state.time = 0f
                    stopAudioPlayers()
                    startAudioPlayers()
                }
                timelineView.syncFromEngine()
                stageView.invalidate()
            }
            lastNanos = nanos
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(buildRootUI())
        autoRestoreProject()
    }

    private fun pillBg(colorHex: String, strokeHex: String? = null, radiusDp: Int = 10): GradientDrawable {
        return GradientDrawable().apply {
            setColor(Color.parseColor(colorHex))
            cornerRadius = radiusDp * dp
            if (strokeHex != null) setStroke(d(1), Color.parseColor(strokeHex))
        }
    }

    private fun makeIconBtn(label: String, colorHex: String = "#CBD5E1", bgHex: String = "#1A1A24", onClick: () -> Unit): TextView {
        return TextView(this).apply {
            text = label
            setTextColor(Color.parseColor(colorHex))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = pillBg(bgHex, "#2A2A38", 9)
            layoutParams = LinearLayout.LayoutParams(d(38), d(34)).apply { bottomMargin = d(6) }
            setOnClickListener { onClick() }
        }
    }

    private fun buildRootUI(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(Color.parseColor("#060609"))
        }

        // 1) الشريط الجانبي الأيسر (نفس أدوات x$)
        val leftScroll = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#13131A"))
            layoutParams = LinearLayout.LayoutParams(d(50), LinearLayout.LayoutParams.MATCH_PARENT)
            isVerticalScrollBarEnabled = false
        }
        val leftBar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(d(4), d(8), d(4), d(8))
        }
        // شارة x$
        leftBar.addView(TextView(this).apply {
            text = "x$"
            setTextColor(Color.parseColor("#00FFA3"))
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = pillBg("#0F2A24", "#00FFA3", 8)
            layoutParams = LinearLayout.LayoutParams(d(38), d(30)).apply { bottomMargin = d(10) }
        })

        leftBar.addView(makeIconBtn("🔑", "#FACC15", "#241E0F") { openKeyScriptsDialog() })
        leftBar.addView(makeIconBtn("🗺", "#2DD4BF", "#0F2626") {
            copyToClipboard(state.buildProjectMap(), "تم نسخ خريطة المشروع (${state.clips.size} طبقة) ✓")
        })
        leftBar.addView(makeIconBtn("✨", "#5EEAD4", "#0F2626") {
            copyToClipboard(state.buildAiPrompt(), "تم نسخ تعليمات AI + الخريطة ✓")
        })
        leftBar.addView(makeIconBtn("📐", "#CBD5E1") { cycleRatio() })
        leftBar.addView(makeIconBtn("📷", "#CBD5E1") { captureSnapshot() })
        leftBar.addView(makeIconBtn("💾", "#34D399") { saveProjectToDisk(true) })
        leftBar.addView(makeIconBtn("🗑", "#F87171") { confirmNewProject() })
        leftScroll.addView(leftBar)
        root.addView(leftScroll)

        // 2) المنطقة الرئيسية (المسرح + اللوحة اليمنى بالأعلى | التايملاين بالأسفل)
        val mainArea = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
        }

        val topArea = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 0.56f)
        }

        // المسرح في المنتصف
        val stageFrame = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
            setPadding(d(8), d(8), d(8), d(8))
        }
        stageView = NativeStageView(this, state) { stageView.invalidate() }
        stageFrame.addView(stageView, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        ratioBadge = TextView(this).apply {
            text = state.currentRatio.label
            setTextColor(Color.parseColor("#CBD5E1"))
            textSize = 10f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(d(9), d(3), d(9), d(3))
            background = pillBg("#13131A", "#2E2E3E", 99)
        }
        stageFrame.addView(ratioBadge, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.START))
        topArea.addView(stageFrame)

        // اللوحة اليمنى (215dp)
        val rightPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#13131A"))
            layoutParams = LinearLayout.LayoutParams(d(215), LinearLayout.LayoutParams.MATCH_PARENT)
        }

        // رأس اللوحة اليمنى (تكبير/تصغير + زر التصدير الأحمر)
        val rpHead = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(d(8), d(6), d(8), d(6))
        }
        rpHead.addView(makeIconBtn("−", "#CBD5E1") {
            state.pxPerSec = (state.pxPerSec * 0.8f).coerceIn(30f, 260f)
            timelineView.invalidate()
        }.apply { layoutParams = LinearLayout.LayoutParams(d(32), d(28)).apply { marginEnd = d(6) } })

        rpHead.addView(makeIconBtn("+", "#CBD5E1") {
            state.pxPerSec = (state.pxPerSec * 1.25f).coerceIn(30f, 260f)
            timelineView.invalidate()
        }.apply { layoutParams = LinearLayout.LayoutParams(d(32), d(28)) })

        rpHead.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 1, 1f) })

        rpHead.addView(TextView(this).apply {
            text = "⬇ تصدير"
            setTextColor(Color.WHITE)
            textSize = 11.5f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(d(12), d(5), d(12), d(5))
            background = pillBg("#FF4D4D", null, 8)
            setOnClickListener { openExportDialog() }
        })
        rightPanel.addView(rpHead)

        // أ) لوحة الأدوات الرئيسية (عجلة x$ + زر التشغيل)
        wheelBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(d(10), d(6), d(10), d(8))
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }

        fun addToolRow(b1: Pair<String, () -> Unit>, b2: Pair<String, () -> Unit>) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = d(7) }
            }
            listOf(b1, b2).forEachIndexed { idx, (lbl, act) ->
                row.addView(TextView(this).apply {
                    text = lbl
                    setTextColor(Color.WHITE)
                    textSize = 11.5f
                    typeface = Typeface.DEFAULT_BOLD
                    gravity = Gravity.CENTER
                    background = pillBg("#1C1C27", "#2D2D3D", 10)
                    layoutParams = LinearLayout.LayoutParams(0, d(38), 1f).apply { if (idx == 0) marginEnd = d(6) }
                    setOnClickListener { act() }
                })
            }
            wheelBox.addView(row)
        }

        addToolRow("🖼 صورة" to { pickFile("image/*", REQ_IMAGE) }, "🎬 فيديو" to { pickFile("video/*", REQ_VIDEO) })
        addToolRow("🎵 صوت" to { pickFile("audio/*", REQ_AUDIO) }, "T نص" to { openAddTextDialog() })
        addToolRow("🔑 سكريبت" to { openKeyScriptsDialog() }, "🗺 خريطة" to {
            copyToClipboard(state.buildProjectMap(), "تم نسخ خريطة المشروع ✓")
        })

        playBtn = TextView(this).apply {
            text = "▶ تشغيل"
            setTextColor(Color.parseColor("#09090D"))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = pillBg("#00FFA3", null, 10)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, d(38)).apply { topMargin = d(4) }
            setOnClickListener { togglePlay() }
        }
        wheelBox.addView(playBtn)
        rightPanel.addView(wheelBox)

        // ب) لوحة خصائص الطبقة المحددة (Inspector)
        inspBox = buildInspectorUI()
        inspBox.visibility = View.GONE
        rightPanel.addView(inspBox)

        topArea.addView(rightPanel)
        mainArea.addView(topArea)

        // التايملاين الأصلي 120Hz في الأسفل
        timelineView = NativeTimelineView(
            context = this,
            state = state,
            onScrub = {
                if (state.playing) togglePlay()
                stageView.invalidate()
            },
            onSelectClip = { id ->
                state.selectedId = id
                refreshInspector()
                stageView.invalidate()
            },
            onClipMoved = {
                stageView.invalidate()
                saveProjectToDisk(false)
            }
        ).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 0.44f)
        }
        mainArea.addView(timelineView)

        root.addView(mainArea)
        return root
    }

    private fun buildInspectorUI(): ScrollView {
        val sv = ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(d(8), d(4), d(8), d(8))
        }

        // رأس الخصائص
        val head = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = d(6) }
        }
        inspTitle = TextView(this).apply {
            text = "طبقة"
            setTextColor(Color.parseColor("#00FFA3"))
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val closeBtn = makeIconBtn("✓", "#00FFA3") {
            state.selectedId = null
            refreshInspector()
            stageView.invalidate()
            timelineView.invalidate()
        }.apply { layoutParams = LinearLayout.LayoutParams(d(30), d(26)) }
        head.addView(inspTitle)
        head.addView(closeBtn)
        box.addView(head)

        // أزرار: قص | نسخ | حذف
        val actRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = d(6) }
        }
        listOf(
            Triple("✂ قص", "#CBD5E1") { splitSelectedClip() },
            Triple("⧉ نسخ", "#CBD5E1") { duplicateSelectedClip() },
            Triple("🗑 حذف", "#F87171") { deleteSelectedClip() }
        ).forEachIndexed { i, (t, col, fn) ->
            actRow.addView(TextView(this).apply {
                text = t
                setTextColor(Color.parseColor(col))
                textSize = 10.5f
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                background = pillBg("#1C1C27", "#2D2D3D", 8)
                layoutParams = LinearLayout.LayoutParams(0, d(30), 1f).apply { if (i < 2) marginEnd = d(4) }
                setOnClickListener { fn() }
            })
        }
        box.addView(actRow)

        // أزرار ترتيب الطبقات (فوق / تحت)
        val ordRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = d(8) }
        }
        listOf("↑ فوق" to 1, "↓ تحت" to -1).forEachIndexed { i, (t, delta) ->
            ordRow.addView(TextView(this).apply {
                text = t
                setTextColor(Color.parseColor("#5EEAD4"))
                textSize = 10.5f
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                background = pillBg("#162326", "#234040", 8)
                layoutParams = LinearLayout.LayoutParams(0, d(28), 1f).apply { if (i == 0) marginEnd = d(4) }
                setOnClickListener {
                    val c = state.selectedClip() ?: return@setOnClickListener
                    c.track = (c.track + delta).coerceAtLeast(0)
                    stageView.invalidate()
                    timelineView.invalidate()
                }
            })
        }
        box.addView(ordRow)

        fun addSlider(label: String, maxVal: Int, onChange: (Int) -> Unit): SeekBar {
            box.addView(TextView(this).apply {
                text = label
                setTextColor(Color.parseColor("#94A3B8"))
                textSize = 10f
            })
            val sb = SeekBar(this).apply {
                max = maxVal
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(s: SeekBar?, p: Int, fromUser: Boolean) {
                        if (fromUser) {
                            onChange(p)
                            stageView.invalidate()
                        }
                    }
                    override fun onStartTrackingTouch(s: SeekBar?) {}
                    override fun onStopTrackingTouch(s: SeekBar?) { saveProjectToDisk(false) }
                })
            }
            box.addView(sb)
            return sb
        }

        sbScale = addSlider("الحجم (Scale)", 300) { p -> state.selectedClip()?.scale = 0.1f + (p / 100f) }
        sbRot   = addSlider("الدوران (Rotation)", 360) { p -> state.selectedClip()?.rot = (p - 180).toFloat() }
        sbOp    = addSlider("الشفافية (Opacity)", 100) { p -> state.selectedClip()?.opacity = p / 100f }
        sbVol   = addSlider("الصوت (Volume)", 100) { p ->
            val c = state.selectedClip() ?: return@addSlider
            c.volume = p / 100f
            try { c.player?.setVolume(c.volume, c.volume) } catch (_: Exception) {}
        }
        sbSpeed = addSlider("السرعة (0.25x – 4x)", 375) { p ->
            val c = state.selectedClip() ?: return@addSlider
            c.speed = 0.25f + (p / 100f)
        }

        sv.addView(box)
        return sv
    }

    private fun refreshInspector() {
        val c = state.selectedClip()
        if (c == null) {
            inspBox.visibility = View.GONE
            wheelBox.visibility = View.VISIBLE
            return
        }
        wheelBox.visibility = View.GONE
        inspBox.visibility = View.VISIBLE
        inspTitle.text = "#${c.num} ${c.name}"
        sbScale.progress = ((c.scale - 0.1f) * 100f).toInt().coerceIn(0, 300)
        sbRot.progress = (c.rot + 180f).toInt().coerceIn(0, 360)
        sbOp.progress = (c.opacity * 100f).toInt().coerceIn(0, 100)
        sbVol.progress = (c.volume * 100f).toInt().coerceIn(0, 100)
        sbSpeed.progress = ((c.speed - 0.25f) * 100f).toInt().coerceIn(0, 375)
    }

    // === عمليات الطبقات ===
    private fun pickFile(mime: String, reqCode: Int) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mime
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(i, reqCode)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        try {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: Exception) {}

        val name = queryFileName(uri)
        when (requestCode) {
            REQ_IMAGE -> {
                val bmp = decodeScaledBitmap(uri, 1280)
                if (bmp == null) { toast("تعذر قراءة الصورة"); return }
                val c = Clip(
                    num = state.nextNum(), name = name, type = ClipType.IMAGE,
                    track = state.findFreeTrack(state.time, 5f),
                    start = state.time, dur = 5f, uriString = uri.toString(), bitmap = bmp
                )
                addClipAndSelect(c)
            }
            REQ_VIDEO -> {
                val ret = MediaMetadataRetriever()
                var bmp: Bitmap? = null
                var durSec = 6f
                try {
                    ret.setDataSource(this, uri)
                    val durMs = ret.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 6000L
                    durSec = (durMs / 1000f).coerceAtLeast(1f)
                    bmp = ret.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                } catch (_: Exception) {}
                val c = Clip(
                    num = state.nextNum(), name = name, type = ClipType.VIDEO,
                    track = state.findFreeTrack(state.time, durSec),
                    start = state.time, dur = durSec, uriString = uri.toString(), bitmap = bmp, retriever = ret
                )
                addClipAndSelect(c)
            }
            REQ_AUDIO -> {
                var durSec = 10f
                val mp = MediaPlayer()
                try {
                    mp.setDataSource(this, uri)
                    mp.prepare()
                    durSec = (mp.duration / 1000f).coerceAtLeast(1f)
                } catch (_: Exception) {}
                val c = Clip(
                    num = state.nextNum(), name = name, type = ClipType.AUDIO,
                    track = state.findFreeTrack(state.time, durSec),
                    start = state.time, dur = durSec, uriString = uri.toString(), player = mp
                )
                addClipAndSelect(c)
            }
        }
    }

    private fun addClipAndSelect(c: Clip) {
        state.clips.add(c)
        state.selectedId = c.id
        state.recomputeDuration()
        refreshInspector()
        stageView.invalidate()
        timelineView.invalidate()
        saveProjectToDisk(false)
        toast("تمت إضافة #${c.num} ${c.name}")
    }

    private fun openAddTextDialog() {
        val inp = EditText(this).apply { hint = "اكتب النص هنا..." }
        AlertDialog.Builder(this)
            .setTitle("إضافة طبقة نص")
            .setView(inp)
            .setPositiveButton("إضافة") { _, _ ->
                val txt = inp.text.toString().trim().ifEmpty { "x$ Motion" }
                val c = Clip(
                    num = state.nextNum(), name = txt.take(14), type = ClipType.TEXT,
                    track = state.findFreeTrack(state.time, 5f),
                    start = state.time, dur = 5f, text = txt, color = Color.WHITE
                )
                addClipAndSelect(c)
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun splitSelectedClip() {
        val c = state.selectedClip() ?: return
        val t = state.time
        if (t <= c.start + 0.08f || t >= c.start + c.dur - 0.08f) {
            toast("حرّك الخط الأحمر داخل الطبقة للقص")
            return
        }
        val leftDur = t - c.start
        val rightDur = (c.start + c.dur) - t
        c.dur = leftDur
        val copy = c.copy(
            id = "c_" + System.currentTimeMillis(),
            num = state.nextNum(),
            start = t,
            dur = rightDur,
            offset = c.offset + leftDur * c.speed,
            player = null,
            retriever = null
        )
        state.clips.add(copy)
        state.selectedId = copy.id
        refreshInspector()
        stageView.invalidate()
        timelineView.invalidate()
        saveProjectToDisk(false)
        toast("تم القص بدقة عند ${String.format("%.2f", t)}s")
    }

    private fun duplicateSelectedClip() {
        val c = state.selectedClip() ?: return
        val copy = c.copy(
            id = "c_" + System.currentTimeMillis(),
            num = state.nextNum(),
            start = c.start + 0.5f,
            track = state.findFreeTrack(c.start + 0.5f, c.dur),
            player = null,
            retriever = null
        )
        addClipAndSelect(copy)
    }

    private fun deleteSelectedClip() {
        val c = state.selectedClip() ?: return
        try { c.player?.release() } catch (_: Exception) {}
        try { c.retriever?.release() } catch (_: Exception) {}
        state.clips.remove(c)
        state.selectedId = null
        refreshInspector()
        stageView.invalidate()
        timelineView.invalidate()
        saveProjectToDisk(false)
    }

    // === التشغيل والصوت ===
    private fun togglePlay() {
        state.playing = !state.playing
        playBtn.text = if (state.playing) "⏸ إيقاف" else "▶ تشغيل"
        if (state.playing) {
            lastNanos = 0L
            startAudioPlayers()
            Choreographer.getInstance().postFrameCallback(frameCb)
        } else {
            stopAudioPlayers()
        }
    }

    private fun startAudioPlayers() {
        for (c in state.clips) {
            if (c.type != ClipType.AUDIO) continue
            val mp = c.player ?: continue
            if (state.time >= c.start && state.time < c.start + c.dur) {
                try {
                    val seekMs = (((state.time - c.start) * c.speed + c.offset) * 1000f).toInt().coerceAtLeast(0)
                    mp.seekTo(seekMs)
                    mp.setVolume(c.volume, c.volume)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        mp.playbackParams = PlaybackParams().setSpeed(c.speed.coerceIn(0.25f, 4f))
                    }
                    mp.start()
                } catch (_: Exception) {}
            }
        }
    }

    private fun stopAudioPlayers() {
        for (c in state.clips) {
            try { if (c.player?.isPlaying == true) c.player?.pause() } catch (_: Exception) {}
        }
    }

    // === مفتاح السكريبتات ===
    private fun openKeyScriptsDialog() {
        val cur = state.scripts.firstOrNull() ?: KeyScript(name = "سكريبت 1").also { state.scripts.add(it) }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(d(16), d(10), d(16), d(8))
        }
        val codeInp = EditText(this).apply {
            setText(cur.code)
            hint = "// الصق كود مفتاح السكريبتات هنا..."
            minLines = 6
            gravity = Gravity.TOP or Gravity.START
        }
        val copyAiBtn = Button(this).apply {
            text = "✨ نسخ تعليمات AI + خريطة الطبقات"
            setOnClickListener { copyToClipboard(state.buildAiPrompt(), "تم نسخ تعليمات AI ✓") }
        }
        box.addView(copyAiBtn)
        box.addView(codeInp)

        AlertDialog.Builder(this)
            .setTitle("🔑 مفتاح السكريبتات (يحفظ مع المشروع)")
            .setView(box)
            .setPositiveButton("حفظ") { _, _ ->
                cur.code = codeInp.text.toString()
                cur.enabled = cur.code.isNotBlank()
                saveProjectToDisk(true)
                timelineView.invalidate()
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    // === التصدير العتادي المباشر MediaCodec Surface ===
    private fun openExportDialog() {
        if (state.playing) togglePlay()
        val options = arrayOf(
            "💎 Full HD 1080p · 60fps (عتادي مباشر)",
            "🔥 Full HD 1080p · 30fps (أسرع 2×)",
            "⚡ HD 720p · 30fps (فائق السرعة)"
        )
        AlertDialog.Builder(this)
            .setTitle("⚡ تصدير عتادي أصلي (MediaCodec Surface)")
            .setItems(options) { _, which ->
                when (which) {
                    0 -> runExport(60, 1080, 12_000_000)
                    1 -> runExport(30, 1080, 8_000_000)
                    else -> runExport(30, 720, 5_000_000)
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun runExport(fps: Int, shortSide: Int, bitrate: Int) {
        val statusTv = TextView(this).apply {
            text = "جاري تشغيل مشفّر MediaCodec..."
            setPadding(d(20), d(16), d(20), d(16))
        }
        val dlg = AlertDialog.Builder(this)
            .setTitle("⚡ جاري التصدير العتادي")
            .setView(statusTv)
            .setCancelable(false)
            .setNegativeButton("إلغاء") { _, _ -> exporter?.cancel() }
            .show()

        val eng = NativeExportEngine(this)
        exporter = eng
        eng.exportMp4(
            state = state,
            fps = fps,
            targetShort = shortSide,
            bitrate = bitrate,
            onProgress = { pct, spd, rem ->
                runOnUiThread { statusTv.text = "$pct%  ·  ${spd} fps  ·  متبقي ~${rem}ث" }
            },
            onDone = { path ->
                runOnUiThread {
                    dlg.dismiss()
                    toast("تم التصدير بنجاح: $path")
                }
            },
            onError = { err ->
                runOnUiThread {
                    dlg.dismiss()
                    toast(err)
                }
            }
        )
    }

    // === أدوات مساعدة ===
    private fun cycleRatio() {
        state.ratioIdx = (state.ratioIdx + 1) % state.ratios.size
        ratioBadge.text = state.currentRatio.label
        stageView.invalidate()
        saveProjectToDisk(false)
    }

    private fun captureSnapshot() {
        val r = state.currentRatio
        val bmp = Bitmap.createBitmap(r.w, r.h, Bitmap.Config.ARGB_8888)
        StageRenderer.render(Canvas(bmp), r.w, r.h, state, state.time, forExport = true)
        val f = File(cacheDir, "snap_${System.currentTimeMillis()}.png")
        FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bmp.recycle()
        toast("تم التقاط إطار PNG بنجاح ✓")
    }

    private fun saveProjectToDisk(showToast: Boolean) {
        try {
            File(filesDir, "latest_project.x$").writeText(state.toJson())
            if (showToast) toast("تم حفظ المشروع بالكامل (الطبقات + السكريبتات) ✓")
        } catch (_: Exception) {}
    }

    private fun autoRestoreProject() {
        val f = File(filesDir, "latest_project.x$")
        if (!f.exists()) return
        try {
            state.loadFromJson(f.readText())
            for (c in state.clips) {
                if (c.uriString.isBlank()) continue
                val uri = Uri.parse(c.uriString)
                when (c.type) {
                    ClipType.IMAGE -> c.bitmap = decodeScaledBitmap(uri, 1280)
                    ClipType.VIDEO -> {
                        try {
                            val ret = MediaMetadataRetriever()
                            ret.setDataSource(this, uri)
                            c.bitmap = ret.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                            c.retriever = ret
                        } catch (_: Exception) {}
                    }
                    ClipType.AUDIO -> {
                        try {
                            val mp = MediaPlayer()
                            mp.setDataSource(this, uri)
                            mp.prepare()
                            c.player = mp
                        } catch (_: Exception) {}
                    }
                    else -> {}
                }
            }
            ratioBadge.text = state.currentRatio.label
            stageView.invalidate()
            timelineView.invalidate()
        } catch (_: Exception) {}
    }

    private fun confirmNewProject() {
        AlertDialog.Builder(this)
            .setTitle("مشروع جديد")
            .setMessage("هل تريد مسح جميع الطبقات والسكريبتات والبدء من الصفر؟")
            .setPositiveButton("نعم") { _, _ ->
                if (state.playing) togglePlay()
                state.clips.clear()
                state.scripts.clear()
                state.selectedId = null
                state.time = 0f
                saveProjectToDisk(false)
                refreshInspector()
                stageView.invalidate()
                timelineView.invalidate()
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun decodeScaledBitmap(uri: Uri, maxDim: Int): Bitmap? {
        return try {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            var sample = 1
            while (opts.outWidth / sample > maxDim || opts.outHeight / sample > maxDim) sample *= 2
            val realOpts = BitmapFactory.Options().apply { inSampleSize = sample }
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, realOpts) }
        } catch (_: Exception) { null }
    }

    private fun queryFileName(uri: Uri): String {
        return try {
            contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (c.moveToFirst() && idx >= 0) c.getString(idx) else "ملف"
            } ?: "ملف"
        } catch (_: Exception) { "ملف" }
    }

    private fun copyToClipboard(text: String, msg: String) {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("x$", text))
        toast(msg)
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    override fun onPause() {
        super.onPause()
        if (state.playing) togglePlay()
        saveProjectToDisk(false)
    }
}

// مسرح العرض الأصلي مع دعم سحب الطبقة المحددة بالإصبع مباشرة
class NativeStageView(
    context: Context,
    private val state: ProjectState,
    private val onTransform: () -> Unit
) : View(context) {

    private var lastX = 0f
    private var lastY = 0f
    private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.parseColor("#2A2A38")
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
