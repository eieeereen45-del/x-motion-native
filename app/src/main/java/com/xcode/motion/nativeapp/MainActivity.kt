package com.xcode.motion.nativeapp

import android.app.Activity
import android.content.Context
import android.graphics.*
import android.os.Bundle
import android.view.*
import android.widget.*
import kotlin.math.*

data class ClipItem(
    val num: Int,
    val name: String,
    val track: Int,
    val startSec: Float,
    val durSec: Float,
    val color: Int
)

class MainActivity : Activity() {
    private lateinit var stageView: NativeStageView
    private lateinit var timelineView: NativeTimelineView
    private lateinit var playBtn: Button

    private var isPlaying = false
    private var currentSec = 0f
    private val totalDurSec = 30f
    private var lastFrameNanos = 0L

    private val demoClips = (1..14).map { i ->
        ClipItem(
            num = i,
            name = "#$i طبقة SVG",
            track = (i - 1) % 5,
            startSec = ((i - 1) * 0.45f),
            durSec = 8f,
            color = if (i % 3 == 0) Color.parseColor("#0D9488") else Color.parseColor("#2563EB")
        )
    }

    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            if (!isPlaying) return
            if (lastFrameNanos != 0L) {
                val dt = ((frameTimeNanos - lastFrameNanos) / 1_000_000_000f).coerceIn(0f, 0.05f)
                currentSec += dt
                if (currentSec >= totalDurSec) currentSec = 0f
                timelineView.setTimeFromEngine(currentSec)
                stageView.setTime(currentSec)
            }
            lastFrameNanos = frameTimeNanos
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#060609"))
        }

        // المنطقة العلوية (المسرح + شريط التحكم الأيمن)
        val topArea = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 0.56f
            )
        }

        stageView = NativeStageView(this, demoClips).apply {
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
        }

        val rightPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#13131A"))
            setPadding(20, 20, 20, 20)
            layoutParams = LinearLayout.LayoutParams(
                (160 * resources.displayMetrics.density).toInt(),
                LinearLayout.LayoutParams.MATCH_PARENT
            )
        }

        val title = TextView(this).apply {
            text = "x$ NATIVE"
            setTextColor(Color.parseColor("#00FFA3"))
            textSize = 18f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        playBtn = Button(this).apply {
            text = "▶ تشغيل"
            setBackgroundColor(Color.parseColor("#00FFA3"))
            setTextColor(Color.parseColor("#09090D"))
            setOnClickListener { togglePlay() }
        }

        rightPanel.addView(title)
        rightPanel.addView(Space(this).apply {
            layoutParams = LinearLayout.LayoutParams(1, (20 * resources.displayMetrics.density).toInt())
        })
        rightPanel.addView(playBtn)

        topArea.addView(stageView)
        topArea.addView(rightPanel)

        // التايملاين الأصلي 60-120fps
        timelineView = NativeTimelineView(this, demoClips, totalDurSec) { sec ->
            if (isPlaying) togglePlay()
            currentSec = sec
            stageView.setTime(sec)
        }.apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 0.44f
            )
        }

        root.addView(topArea)
        root.addView(timelineView)
        setContentView(root)
    }

    private fun togglePlay() {
        isPlaying = !isPlaying
        playBtn.text = if (isPlaying) "⏸ إيقاف" else "▶ تشغيل"
        if (isPlaying) {
            lastFrameNanos = 0L
            Choreographer.getInstance().postFrameCallback(frameCallback)
        }
    }

    override fun onPause() {
        super.onPause()
        if (isPlaying) togglePlay()
    }
}

// مسرح معاينة GPU أصلي يعمل بسرعة شاشة الهاتف
class NativeStageView(context: Context, private val clips: List<ClipItem>) : View(context) {
    private var t = 0f
    private val bgPaint = Paint().apply { color = Color.parseColor("#0B0F14") }
    private val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 28f * resources.displayMetrics.density / 2f
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
    }

    fun setTime(sec: Float) {
        t = sec
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)

        val cx = width * 0.5f
        val cy = height * 0.5f
        val radius = min(width, height) * 0.30f

        for (c in clips) {
            if (t < c.startSec || t > c.startSec + c.durSec) continue
            val lt = t - c.startSec
            val angle = (c.num * 0.45f) + lt * 1.4f
            val x = cx + cos(angle) * radius
            val y = cy + sin(angle) * (radius * 0.65f)
            cardPaint.color = c.color
            canvas.drawCircle(x, y, 22f, cardPaint)
        }

        textPaint.color = Color.parseColor("#00FFA3")
        canvas.drawText(String.format("x$ Native GPU · %.2fs", t), cx, height * 0.14f, textPaint)
    }
}

// تايملاين Canvas أصلي 60-120Hz بفيزياء سحب وقصور ذاتي (OverScroller) بدون HTML DOM
class NativeTimelineView(
    context: Context,
    private val clips: List<ClipItem>,
    private val totalDurSec: Float,
    private val onUserScrub: (Float) -> Unit
) : View(context) {

    private val dp = resources.displayMetrics.density
    private val pxPerSec = 90f * dp
    private val rulerH = 30f * dp
    private val trackH = 32f * dp
    private val trackGap = 6f * dp

    private var scrollXSec = 0f
    private val scroller = OverScroller(context)
    private var velocityTracker: VelocityTracker? = null
    private var lastTouchX = 0f

    private val bgPaint = Paint().apply { color = Color.parseColor("#0D0D13") }
    private val rulerBgPaint = Paint().apply { color = Color.parseColor("#14141D") }
    private val tickPaint = Paint().apply { color = Color.parseColor("#475569"); strokeWidth = 1f * dp }
    private val rulerTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#94A3B8"); textSize = 10f * dp
    }
    private val clipPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val clipTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE; textSize = 11f * dp; typeface = Typeface.DEFAULT_BOLD
    }
    private val playheadPaint = Paint().apply { color = Color.parseColor("#FF4D4D"); strokeWidth = 2f * dp }
    private val badgeTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE; textSize = 11f * dp; textAlign = Paint.Align.CENTER; typeface = Typeface.MONOSPACE
    }
    private val rectF = RectF()

    fun setTimeFromEngine(sec: Float) {
        if (!scroller.isFinished) scroller.forceFinished(true)
        scrollXSec = sec.coerceIn(0f, totalDurSec)
        invalidate()
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (velocityTracker == null) velocityTracker = VelocityTracker.obtain()
        velocityTracker?.addMovement(e)

        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (!scroller.isFinished) scroller.abortAnimation()
                lastTouchX = e.x
                onUserScrub(scrollXSec)
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = e.x - lastTouchX
                lastTouchX = e.x
                scrollXSec = (scrollXSec - dx / pxPerSec).coerceIn(0f, totalDurSec)
                onUserScrub(scrollXSec)
                invalidate()
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                velocityTracker?.computeCurrentVelocity(1000)
                val vx = velocityTracker?.xVelocity ?: 0f
                val maxPx = (totalDurSec * pxPerSec).toInt()
                scroller.fling((scrollXSec * pxPerSec).toInt(), 0, (-vx).toInt(), 0, 0, maxPx, 0, 0)
                postInvalidateOnAnimation()
                velocityTracker?.recycle()
                velocityTracker = null
                return true
            }
        }
        return super.onTouchEvent(e)
    }

    override fun computeScroll() {
        if (scroller.computeScrollOffset()) {
            scrollXSec = (scroller.currX / pxPerSec).coerceIn(0f, totalDurSec)
            onUserScrub(scrollXSec)
            postInvalidateOnAnimation()
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        val centerX = w * 0.5f

        canvas.drawRect(0f, 0f, w, h, bgPaint)
        canvas.drawRect(0f, 0f, w, rulerH, rulerBgPaint)

        // رسم مسطرة الثواني المرئية فقط
        val minSec = max(0, floor(scrollXSec - (centerX / pxPerSec)).toInt())
        val maxSec = min(totalDurSec.toInt(), ceil(scrollXSec + (centerX / pxPerSec)).toInt())
        for (s in minSec..maxSec) {
            val x = centerX + (s - scrollXSec) * pxPerSec
            canvas.drawLine(x, rulerH - 10f * dp, x, rulerH, tickPaint)
            canvas.drawText("${s}s", x + 3f * dp, rulerH - 12f * dp, rulerTxtPaint)
        }

        // رسم الطبقات الـ 14 على GPU مباشرة
        for (c in clips) {
            val left = centerX + (c.startSec - scrollXSec) * pxPerSec
            val right = left + c.durSec * pxPerSec
            if (right < 0f || left > w) continue
            val top = rulerH + 10f * dp + c.track * (trackH + trackGap)
            rectF.set(left, top, right, top + trackH)
            clipPaint.color = c.color
            canvas.drawRoundRect(rectF, 6f * dp, 6f * dp, clipPaint)
            canvas.drawText(c.name, max(left, 8f * dp) + 8f * dp, top + trackH * 0.65f, clipTxtPaint)
        }

        // الخط الأحمر الثابت في المنتصف + كبسولة الزمن
        canvas.drawLine(centerX, rulerH, centerX, h, playheadPaint)
        rectF.set(centerX - 38f * dp, 4f * dp, centerX + 38f * dp, rulerH - 4f * dp)
        clipPaint.color = Color.parseColor("#FF4D4D")
        canvas.drawRoundRect(rectF, 99f, 99f, clipPaint)
        canvas.drawText(String.format("%05.2fs", scrollXSec), centerX, rulerH * 0.68f, badgeTxtPaint)
    }
}
