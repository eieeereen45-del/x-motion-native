package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.*
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.widget.OverScroller
import kotlin.math.*

class NativeTimelineView(
    context: Context,
    private val state: ProjectState,
    private val onTouchStart: () -> Unit,
    private val onScrub: (Float) -> Unit,
    private val onSelectClip: (String?) -> Unit,
    private val onClipMoved: () -> Unit
) : View(context) {

    private val dp = resources.displayMetrics.density
    private val rulerH = 28f * dp
    private val trackH = 32f * dp
    private val trackGap = 6f * dp

    private val scroller = OverScroller(context)
    private var velocityTracker: VelocityTracker? = null
    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var scrollYOffset = 0f
    private var moved = false
    private var draggingClip: Clip? = null
    private var dragClipInitStart = 0f

    // ألوان x$ الزمردية الموحدة
    private val bgPaint = Paint().apply { color = Color.parseColor("#0D1112") }
    private val rulerBgPaint = Paint().apply { color = Color.parseColor("#111617") }
    private val borderPaint = Paint().apply { color = Color.parseColor("#1B2629"); strokeWidth = 1f * dp }
    private val tickPaint = Paint().apply { color = Color.parseColor("#334155"); strokeWidth = 1f * dp }
    private val rulerTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#64748B"); textSize = 9.5f * dp
    }
    private val clipPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val clipBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; color = Color.parseColor("#2A3A3D"); strokeWidth = 1f * dp
    }
    private val selStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; color = Color.parseColor("#5EEAD4"); strokeWidth = 2f * dp
    }
    private val clipTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#F1F5F9"); textSize = 10.5f * dp; typeface = Typeface.DEFAULT_BOLD
    }
    private val playheadPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2DD4BF"); strokeWidth = 2f * dp
    }
    private val badgeBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#13302E") }
    private val badgeStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; color = Color.parseColor("#2DD4BF"); strokeWidth = 1.2f * dp
    }
    private val badgeTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#5EEAD4"); textSize = 10.5f * dp; textAlign = Paint.Align.CENTER; typeface = Typeface.MONOSPACE
    }
    private val rectF = RectF()

    private fun pps(): Float = state.pxPerSec * dp

    fun syncFromEngine() {
        if (!scroller.isFinished) scroller.forceFinished(true)
        invalidate()
    }

    private fun hitTestClip(tx: Float, ty: Float): Clip? {
        if (ty < rulerH) return null
        val centerX = width * 0.5f
        val p = pps()
        for (c in state.clips.reversed()) {
            val left = centerX + (c.start - state.time) * p
            val right = left + c.dur * p
            val top = rulerH + 8f * dp + c.track * (trackH + trackGap) - scrollYOffset
            val bot = top + trackH
            if (tx in left..right && ty in top..bot) return c
        }
        return null
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (velocityTracker == null) velocityTracker = VelocityTracker.obtain()
        velocityTracker?.addMovement(e)

        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (!scroller.isFinished) scroller.abortAnimation()
                onTouchStart() // إيقاف فوري للتشغيل والصوت عند أول لمسة
                downX = e.x; downY = e.y; lastX = e.x; lastY = e.y
                moved = false
                val hit = hitTestClip(e.x, e.y)
                if (hit != null && hit.id == state.selectedId) {
                    draggingClip = hit
                    dragClipInitStart = hit.start
                } else {
                    draggingClip = null
                }
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = e.x - lastX
                val dy = e.y - lastY
                lastX = e.x; lastY = e.y
                if (abs(e.x - downX) > 6f * dp || abs(e.y - downY) > 6f * dp) moved = true

                val dc = draggingClip
                if (dc != null) {
                    val totalDx = e.x - downX
                    dc.start = max(0f, dragClipInitStart + totalDx / pps())
                    state.recomputeDuration()
                    onClipMoved()
                    invalidate()
                } else {
                    state.time = (state.time - dx / pps()).coerceIn(0f, state.duration)
                    val maxScrollY = max(0f, (state.clips.maxOfOrNull { it.track } ?: 0) * (trackH + trackGap) - (height - rulerH - 40f * dp))
                    scrollYOffset = (scrollYOffset - dy).coerceIn(0f, maxScrollY)
                    onScrub(state.time)
                    invalidate()
                }
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (!moved) {
                    val hit = hitTestClip(e.x, e.y)
                    onSelectClip(hit?.id)
                    invalidate()
                } else if (draggingClip == null) {
                    velocityTracker?.computeCurrentVelocity(1000)
                    val vx = velocityTracker?.xVelocity ?: 0f
                    val p = pps()
                    scroller.fling((state.time * p).toInt(), 0, (-vx).toInt(), 0, 0, (state.duration * p).toInt(), 0, 0)
                    postInvalidateOnAnimation()
                }
                draggingClip = null
                velocityTracker?.recycle()
                velocityTracker = null
                return true
            }
        }
        return super.onTouchEvent(e)
    }

    override fun computeScroll() {
        if (scroller.computeScrollOffset()) {
            state.time = (scroller.currX / pps()).coerceIn(0f, state.duration)
            onScrub(state.time)
            postInvalidateOnAnimation()
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        val centerX = w * 0.5f
        val p = pps()

        canvas.drawRect(0f, 0f, w, h, bgPaint)

        canvas.save()
        canvas.clipRect(0f, rulerH, w, h)

        for (c in state.clips) {
            val left = centerX + (c.start - state.time) * p
            val right = left + c.dur * p
            if (right < 0f || left > w) continue
            val top = rulerH + 8f * dp + c.track * (trackH + trackGap) - scrollYOffset
            if (top + trackH < rulerH || top > h) continue

            rectF.set(left, top, max(left + 22f * dp, right), top + trackH)
            clipPaint.color = when {
                c.id == state.selectedId -> Color.parseColor("#0F766E")
                c.type == ClipType.AUDIO -> Color.parseColor("#13302B")
                c.type == ClipType.TEXT  -> Color.parseColor("#1F2335")
                else -> Color.parseColor("#1C2528")
            }
            canvas.drawRoundRect(rectF, 9f * dp, 9f * dp, clipPaint)
            canvas.drawRoundRect(rectF, 9f * dp, 9f * dp, if (c.id == state.selectedId) selStrokePaint else clipBorderPaint)
            val label = "#${c.num} ${c.name}"
            canvas.drawText(label, max(left, 6f * dp) + 10f * dp, top + trackH * 0.64f, clipTxtPaint)
        }

        if (state.scripts.any { it.enabled && it.code.isNotBlank() }) {
            val maxTr = (state.clips.maxOfOrNull { it.track } ?: 0) + 1
            val top = rulerH + 8f * dp + maxTr * (trackH + trackGap) - scrollYOffset
            val left = centerX - state.time * p
            val right = left + state.duration * p
            rectF.set(left, top, right, top + 24f * dp)
            clipPaint.color = Color.parseColor("#2B1C4D")
            canvas.drawRoundRect(rectF, 8f * dp, 8f * dp, clipPaint)
            canvas.drawText("Key Scripts (${state.scripts.count { it.enabled }})", max(left, 6f * dp) + 10f * dp, top + 16f * dp, clipTxtPaint)
        }
        canvas.restore()

        // شريط المسطرة العلوي
        canvas.drawRect(0f, 0f, w, rulerH, rulerBgPaint)
        canvas.drawLine(0f, 0f, w, 0f, borderPaint)
        canvas.drawLine(0f, rulerH, w, rulerH, borderPaint)

        val minSec = max(0, floor(state.time - (centerX / p)).toInt())
        val maxSec = min(state.duration.toInt(), ceil(state.time + (centerX / p)).toInt())
        for (s in minSec..maxSec) {
            val x = centerX + (s - state.time) * p
            canvas.drawLine(x, rulerH - 8f * dp, x, rulerH, tickPaint)
            canvas.drawText("${s}s", x + 3f * dp, rulerH - 10f * dp, rulerTxtPaint)
        }

        // مؤشر التشغيل الزمردي المتوهج + كبسولة الزمن
        canvas.drawLine(centerX, rulerH, centerX, h, playheadPaint)
        rectF.set(centerX - 38f * dp, 4f * dp, centerX + 38f * dp, rulerH - 4f * dp)
        canvas.drawRoundRect(rectF, 7f * dp, 7f * dp, badgeBgPaint)
        canvas.drawRoundRect(rectF, 7f * dp, 7f * dp, badgeStrokePaint)
        val secInt = state.time.toInt()
        val csInt = ((state.time - secInt) * 100).toInt().coerceIn(0, 99)
        canvas.drawText(String.format("%02d:%02d.%02d", secInt / 60, secInt % 60, csInt), centerX, rulerH * 0.67f, badgeTxtPaint)
    }
}
