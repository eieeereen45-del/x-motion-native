package com.xcode.motion.nativeapp

import android.graphics.*
import kotlin.math.min

object StageRenderer {
    private val bgPaint = Paint().apply { color = Color.BLACK }
    private val bmpPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val txtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
    }
    private val selPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.parseColor("#FACC15")
        strokeWidth = 3f
    }

    fun render(canvas: Canvas, w: Int, h: Int, state: ProjectState, t: Float, forExport: Boolean = false) {
        canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), bgPaint)

        val visible = state.clips
            .filter { it.type != ClipType.AUDIO && t >= it.start && t <= it.start + it.dur && it.opacity > 0.01f }
            .sortedBy { it.track }

        for (c in visible) {
            canvas.save()
            val cx = c.x * w
            val cy = c.y * h
            canvas.translate(cx, cy)
            canvas.rotate(c.rot)
            canvas.scale(c.scale, c.scale)

            val alpha = (c.opacity.coerceIn(0f, 1f) * 255).toInt()
            var halfW = 120f
            var halfH = 60f

            when (c.type) {
                ClipType.IMAGE, ClipType.VIDEO -> {
                    val bmp = c.bitmap
                    if (bmp != null && !bmp.isRecycled) {
                        val fit = min((w * 0.72f) / bmp.width, (h * 0.72f) / bmp.height)
                        val dw = bmp.width * fit
                        val dh = bmp.height * fit
                        halfW = dw * 0.5f
                        halfH = dh * 0.5f
                        bmpPaint.alpha = alpha
                        val dst = RectF(-halfW, -halfH, halfW, halfH)
                        canvas.drawBitmap(bmp, null, dst, bmpPaint)
                    }
                }
                ClipType.TEXT -> {
                    val scaleRef = min(w, h) / 540f
                    txtPaint.color = c.color
                    txtPaint.alpha = alpha
                    txtPaint.textSize = c.fontSize * scaleRef
                    val lines = c.text.ifEmpty { c.name }.split("\n")
                    val lineH = txtPaint.textSize * 1.25f
                    val totalH = lineH * lines.size
                    var maxW = 60f
                    lines.forEachIndexed { idx, line ->
                        val lw = txtPaint.measureText(line)
                        if (lw > maxW) maxW = lw
                        val yPos = -totalH * 0.5f + lineH * (idx + 0.78f)
                        canvas.drawText(line, 0f, yPos, txtPaint)
                    }
                    halfW = maxW * 0.5f + 16f
                    halfH = totalH * 0.5f + 12f
                }
                ClipType.AUDIO -> {}
            }

            if (!forExport && c.id == state.selectedId) {
                selPaint.strokeWidth = maxOf(2f, min(w, h) / 260f)
                canvas.drawRect(-halfW, -halfH, halfW, halfH, selPaint)
            }
            canvas.restore()
        }
    }
}
