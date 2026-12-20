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
    private val onClipChanged: (Clip) -> Unit
) : View(context) {

    private enum class DragMode { NONE, SCRUB, MOVE, TRIM_LEFT, TRIM_RIGHT }

    private val dp = resources.displayMetrics.density
    private val rulerH = 28f * dp
    private val trackH = 34f * dp
    private val trackGap = 6f * dp
    private val handleW = 10f * dp
    private val handleHitW = 22f * dp

    private val scroller = OverScroller(context)
    private var velocityTracker: VelocityTracker? = null

    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var scrollYOffset = 0f
    private var moved = false

    private var dragMode = DragMode.NONE
    private var activeClip: Clip? = null
    private var initStart = 0f
    private var initDur = 0f
    private var initOffset = 0f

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
        style = Paint.Style.STROKE; color = Color.parseColor("#5EEAD4"); strokeWidth = 1.8f * dp
    }
    private val handlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private val handleGripPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0F766E"); strokeWidth = 1.5f * dp; strokeCap = Paint.Cap.ROUND
    }
    private val clipTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#F1F5F9"); textSize = 10.5f * dp
    }
    private val playheadPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2DD4BF"); strokeWidth = 2f * dp
    }
    private val badgeBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#13302E") }
    private val badgeStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; color = Color.parseColor("#2DD4BF"); strokeWidth = 1.2f * dp
    }
    private val badgeTxtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#5EEAD4"); textSize = 10.5f * dp; textAlign = Paint.Align.CENTER
    }
    private val rectF = RectF()
    @Volatile var proxyStartSec: Float = 0f
    @Volatile var proxyEndSec: Float = 0f
    @Volatile var bakingStartSec: Float = 0f
    @Volatile var bakingEndSec: Float = 0f
    private val cacheBarPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    private fun pps(): Float = state.pxPerSec * dp

    fun syncFromEngine() {
        if (!scroller.isFinished) scroller.forceFinished(true)
        invalidate()
    }

    private fun clipBounds(c: Clip): RectF {
        val centerX = width * 0.5f
        val p = pps()
        val left = centerX + (c.start - state.time) * p
        val right = max(left + 26f * dp, left + c.dur * p)
        val top = rulerH + 8f * dp + c.track * (trackH + trackGap) - scrollYOffset
        return RectF(left, top, right, top + trackH)
    }

    private fun hitTestClip(tx: Float, ty: Float): Pair<Clip, DragMode>? {
        if (ty < rulerH) return null
        // فحص مقابض الطبقة المحددة أولاً بأولوية عالية
        val sel = state.selectedClip()
        if (sel != null) {
            val r = clipBounds(sel)
            if (ty in (r.top - 4f * dp)..(r.bottom + 4f * dp)) {
                if (abs(tx - r.left) <= handleHitW) return sel to DragMode.TRIM_LEFT
                if (abs(tx - r.right) <= handleHitW) return sel to DragMode.TRIM_RIGHT
                if (tx in r.left..r.right) return sel to DragMode.MOVE
            }
        }
        // فحص باقي الطبقات للتحديد
        for (c in state.clips.reversed()) {
            val r = clipBounds(c)
            if (tx in r.left..r.right && ty in r.top..r.bottom) {
                return c to DragMode.SCRUB
            }
        }
        return null
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (velocityTracker == null) velocityTracker = VelocityTracker.obtain()
        velocityTracker?.addMovement(e)

        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (!scroller.isFinished) scroller.abortAnimation()
                onTouchStart()
                downX = e.x; downY = e.y; lastX = e.x; lastY = e.y
                moved = false
                val hit = hitTestClip(e.x, e.y)
                if (hit != null && hit.first.id == state.selectedId) {
                    activeClip = hit.first
                    dragMode = hit.second
                    initStart = hit.first.start
                    initDur = hit.first.dur
                    initOffset = hit.first.offset
                } else {
                    activeClip = null
                    dragMode = DragMode.SCRUB
                }
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = e.x - lastX
                val dy = e.y - lastY
                lastX = e.x; lastY = e.y
                if (abs(e.x - downX) > 5f * dp || abs(e.y - downY) > 5f * dp) moved = true

                val ac = activeClip
                val totalDt = (e.x - downX) / pps()
                when (dragMode) {
                    DragMode.MOVE -> if (ac != null) {
                        ac.start = max(0f, initStart + totalDt)
                        state.recomputeDuration()
                        onClipChanged(ac)
                        invalidate()
                    }
                    DragMode.TRIM_RIGHT -> if (ac != null) {
                        ac.dur = max(0.20f, initDur + totalDt)
                        state.recomputeDuration()
                        onClipChanged(ac)
                        invalidate()
                    }
                    DragMode.TRIM_LEFT -> if (ac != null) {
                        val maxDelta = initDur - 0.20f
                        val minDelta = -initStart
                        val clamped = totalDt.coerceIn(minDelta, maxDelta)
                        ac.start = max(0f, initStart + clamped)
                        ac.dur = max(0.20f, initDur - clamped)
                        if (ac.type == ClipType.AUDIO || ac.type == ClipType.VIDEO) {
                            ac.offset = max(0f, initOffset + clamped * ac.speed)
                        }
                        state.recomputeDuration()
                        onClipChanged(ac)
                        invalidate()
                    }
                    else -> {
                        state.time = (state.time - dx / pps()).coerceIn(0f, state.duration)
                        val maxScrollY = max(0f, (state.clips.maxOfOrNull { it.track } ?: 0) * (trackH + trackGap) - (height - rulerH - 40f * dp))
                        scrollYOffset = (scrollYOffset - dy).coerceIn(0f, maxScrollY)
                        onScrub(state.time)
                        invalidate()
                    }
                }
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (!moved) {
                    val hit = hitTestClip(e.x, e.y)
                    onSelectClip(hit?.first?.id)
                    invalidate()
                } else if (dragMode == DragMode.SCRUB) {
                    velocityTracker?.computeCurrentVelocity(1000)
                    val vx = velocityTracker?.xVelocity ?: 0f
                    val p = pps()
                    scroller.fling((state.time * p).toInt(), 0, (-vx).toInt(), 0, 0, (state.duration * p).toInt(), 0, 0)
                    postInvalidateOnAnimation()
                }
                activeClip = null
                dragMode = DragMode.NONE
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

        rulerTxtPaint.typeface = StageRenderer.fontEn
        badgeTxtPaint.typeface = StageRenderer.fontEn

        canvas.drawRect(0f, 0f, w, h, bgPaint)

        canvas.save()
        canvas.clipRect(0f, rulerH, w, h)

        for (c in state.clips) {
            val r = clipBounds(c)
            if (r.right < 0f || r.left > w) continue
            if (r.bottom < rulerH || r.top > h) continue

            val isSel = c.id == state.selectedId
            clipPaint.color = when {
                isSel -> Color.parseColor("#0F766E")
                c.type == ClipType.AUDIO -> Color.parseColor("#13302B")
                c.type == ClipType.TEXT  -> Color.parseColor("#1F2335")
                else -> Color.parseColor("#1C2528")
            }
            canvas.drawRoundRect(r, 9f * dp, 9f * dp, clipPaint)
            canvas.drawRoundRect(r, 9f * dp, 9f * dp, if (isSel) selStrokePaint else clipBorderPaint)

            // مقابض التمديد والتقصير البيضاء على طرفي الطبقة المحددة
            if (isSel) {
                val lRect = RectF(r.left, r.top, r.left + handleW, r.bottom)
                val rRect = RectF(r.right - handleW, r.top, r.right, r.bottom)
                canvas.drawRoundRect(lRect, 4f * dp, 4f * dp, handlePaint)
                canvas.drawRoundRect(rRect, 4f * dp, 4f * dp, handlePaint)
                val midY = r.centerY()
                canvas.drawLine(lRect.centerX(), midY - 6f * dp, lRect.centerX(), midY + 6f * dp, handleGripPaint)
                canvas.drawLine(rRect.centerX(), midY - 6f * dp, rRect.centerX(), midY + 6f * dp, handleGripPaint)
            }

            // قص النص داخل حدود الطبقة واستخدام خط x$ العربي/الإنجليزي
            canvas.save()
            val padSide = if (isSel) handleW + 6f * dp else 8f * dp
            canvas.clipRect(r.left + padSide, r.top, max(r.left + padSide, r.right - padSide), r.bottom)
            val label = "#${c.num} ${c.name}"
            clipTxtPaint.typeface = StageRenderer.typefaceFor(label)
            canvas.drawText(label, max(r.left + padSide, 8f * dp), r.top + trackH * 0.65f, clipTxtPaint)
            canvas.restore()
        }

        if (state.scripts.any { it.enabled && it.code.isNotBlank() }) {
            val maxTr = (state.clips.maxOfOrNull { it.track } ?: 0) + 1
            val top = rulerH + 8f * dp + maxTr * (trackH + trackGap) - scrollYOffset
            val left = centerX - state.time * p
            val right = left + state.duration * p
            rectF.set(left, top, right, top + 24f * dp)
            clipPaint.color = Color.parseColor("#2B1C4D")
            canvas.drawRoundRect(rectF, 8f * dp, 8f * dp, clipPaint)
            clipTxtPaint.typeface = StageRenderer.fontEn
            canvas.drawText("Key Scripts (${state.scripts.count { it.enabled }})", max(left, 6f * dp) + 10f * dp, top + 16f * dp, clipTxtPaint)
        }
        canvas.restore()

        // شريط المسطرة العلوي
        canvas.drawRect(0f, 0f, w, rulerH, rulerBgPaint)
        canvas.drawLine(0f, 0f, w, 0f, borderPaint)
        canvas.drawLine(0f, rulerH, w, rulerH, borderPaint)
        if (bakingEndSec > bakingStartSec + 0.05f) {
            val bx1 = (centerX + (bakingStartSec - state.time) * p).coerceIn(0f, w)
            val bx2 = (centerX + (bakingEndSec - state.time) * p).coerceIn(0f, w)
            if (bx2 > bx1) {
                cacheBarPaint.color = Color.parseColor("#FACC15")
                canvas.drawRect(bx1, rulerH - 2.5f * dp, bx2, rulerH, cacheBarPaint)
            }
        }
        if (proxyEndSec > proxyStartSec + 0.05f) {
            val gx1 = (centerX + (proxyStartSec - state.time) * p).coerceIn(0f, w)
            val gx2 = (centerX + (proxyEndSec - state.time) * p).coerceIn(0f, w)
            if (gx2 > gx1) {
                cacheBarPaint.color = Color.parseColor("#34D399")
                canvas.drawRect(gx1, rulerH - 3f * dp, gx2, rulerH, cacheBarPaint)
            }
        }

        val minSec = max(0, floor(state.time - (centerX / p)).toInt())
        val maxSec = min(state.duration.toInt(), ceil(state.time + (centerX / p)).toInt())
        for (s in minSec..maxSec) {
            val x = centerX + (s - state.time) * p
            canvas.drawLine(x, rulerH - 8f * dp, x, rulerH, tickPaint)
            canvas.drawText("${s}s", x + 3f * dp, rulerH - 10f * dp, rulerTxtPaint)
        }

        // مؤشر التشغيل الزمردي وكبسولة الزمن
        canvas.drawLine(centerX, rulerH, centerX, h, playheadPaint)
        rectF.set(centerX - 38f * dp, 4f * dp, centerX + 38f * dp, rulerH - 4f * dp)
        canvas.drawRoundRect(rectF, 7f * dp, 7f * dp, badgeBgPaint)
        canvas.drawRoundRect(rectF, 7f * dp, 7f * dp, badgeStrokePaint)
        val secInt = state.time.toInt()
        val csInt = ((state.time - secInt) * 100).toInt().coerceIn(0, 99)
        canvas.drawText(String.format("%02d:%02d.%02d", secInt / 60, secInt % 60, csInt), centerX, rulerH * 0.67f, badgeTxtPaint)
    }
}
