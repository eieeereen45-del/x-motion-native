package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.*
import android.view.MotionEvent
import android.view.View
import kotlin.math.*

enum class WheelAction { MEDIA, AUDIO, LAYERS, TEXT, CODE }

class KmWheelView(
    context: Context,
    private val onSelect: (WheelAction) -> Unit
) : View(context) {

    private val dp = resources.displayMetrics.density
    private var pressedAction: WheelAction? = null

    private val outerFill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#12181A") }
    private val outerStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; color = Color.parseColor("#233336"); strokeWidth = 1.5f * dp
    }
    private val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#1B2629"); strokeWidth = 1f * dp
    }
    private val highlightPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2234D399")
    }
    private val centerFill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#0D1C1A") }
    private val centerStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; color = Color.parseColor("#34D399"); strokeWidth = 1.8f * dp
    }
    private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#CBD5E1")
        textSize = 9.5f * dp
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
    }

    private val iconMedia  = LucideDrawable(LucideIcon.IMAGE,  Color.parseColor("#E2E8F0"))
    private val iconAudio  = LucideDrawable(LucideIcon.MUSIC,  Color.parseColor("#34D399"))
    private val iconLayers = LucideDrawable(LucideIcon.LAYERS, Color.parseColor("#2DD4BF"))
    private val iconText   = LucideDrawable(LucideIcon.TYPE,   Color.parseColor("#E2E8F0"))
    private val iconCode   = LucideDrawable(LucideIcon.CODE,   Color.parseColor("#34D399"))

    private val arcRect = RectF()

    private fun hitTest(x: Float, y: Float): WheelAction? {
        val cx = width * 0.5f
        val cy = height * 0.5f
        val r = min(width, height) * 0.47f
        val dist = hypot(x - cx, y - cy)
        if (dist > r) return null
        if (dist <= r * 0.37f) return WheelAction.CODE
        val deg = Math.toDegrees(atan2((y - cy).toDouble(), (x - cx).toDouble()))
        return when {
            deg >= -135.0 && deg < -45.0 -> WheelAction.MEDIA
            deg >= -45.0 && deg < 45.0 -> WheelAction.AUDIO
            deg >= 45.0 && deg < 135.0 -> WheelAction.LAYERS
            else -> WheelAction.TEXT
        }
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                pressedAction = hitTest(e.x, e.y)
                invalidate()
                return pressedAction != null
            }
            MotionEvent.ACTION_MOVE -> {
                val cur = hitTest(e.x, e.y)
                if (cur != pressedAction) {
                    pressedAction = cur
                    invalidate()
                }
                return true
            }
            MotionEvent.ACTION_UP -> {
                val hit = hitTest(e.x, e.y)
                val act = if (hit == pressedAction) hit else null
                pressedAction = null
                invalidate()
                if (act != null) onSelect(act)
                return true
            }
            MotionEvent.ACTION_CANCEL -> {
                pressedAction = null
                invalidate()
                return true
            }
        }
        return super.onTouchEvent(e)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width * 0.5f
        val cy = height * 0.5f
        val r = min(width, height) * 0.47f
        val innerR = r * 0.36f

        // الدائرة الخارجية
        canvas.drawCircle(cx, cy, r, outerFill)

        // تمييز القطاع المضغوط
        val pa = pressedAction
        if (pa != null && pa != WheelAction.CODE) {
            arcRect.set(cx - r, cy - r, cx + r, cy + r)
            val startAngle = when (pa) {
                WheelAction.MEDIA -> -135f
                WheelAction.AUDIO -> -45f
                WheelAction.LAYERS -> 45f
                WheelAction.TEXT -> 135f
                else -> 0f
            }
            canvas.drawArc(arcRect, startAngle, 90f, true, highlightPaint)
        }

        // خطوط الفصل القطرية (45° و 135°)
        val d45 = r * 0.7071f
        canvas.drawLine(cx - d45, cy - d45, cx + d45, cy + d45, dividerPaint)
        canvas.drawLine(cx + d45, cy - d45, cx - d45, cy + d45, dividerPaint)
        canvas.drawCircle(cx, cy, r, outerStroke)

        // رسم الأيقونات الأربع والتسميات
        val midR = (r + innerR) * 0.50f
        val icHalf = (9.5f * dp).toInt()

        fun drawSlot(icon: LucideDrawable, label: String, sx: Float, sy: Float) {
            icon.setBounds((sx - icHalf).toInt(), (sy - icHalf - 4 * dp).toInt(), (sx + icHalf).toInt(), (sy + icHalf - 4 * dp).toInt())
            icon.draw(canvas)
            canvas.drawText(label, sx, sy + icHalf + 6.5f * dp, labelPaint)
        }

        drawSlot(iconMedia,  "وسائط",  cx, cy - midR)
        drawSlot(iconAudio,  "صوت",    cx + midR, cy)
        drawSlot(iconLayers, "طبقات",  cx, cy + midR)
        drawSlot(iconText,   "نص",     cx - midR, cy)

        // الدائرة المركزية للسكريبتات </>
        centerFill.color = if (pressedAction == WheelAction.CODE) Color.parseColor("#163832") else Color.parseColor("#0D1C1A")
        canvas.drawCircle(cx, cy, innerR, centerFill)
        canvas.drawCircle(cx, cy, innerR, centerStroke)

        val cHalf = (12f * dp).toInt()
        iconCode.setBounds((cx - cHalf).toInt(), (cy - cHalf).toInt(), (cx + cHalf).toInt(), (cy + cHalf).toInt())
        iconCode.draw(canvas)
    }
}
