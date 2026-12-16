package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.*
import kotlin.math.min

object StageRenderer {
    var fontAr: Typeface = Typeface.DEFAULT_BOLD
        private set
    var fontEn: Typeface = Typeface.DEFAULT_BOLD
        private set

    private val arabicRegex = Regex("[\\u0600-\\u06FF]")
    private val bgPaint = Paint().apply { color = Color.BLACK }
    private val bmpPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val txtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
    }
    private val selPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.parseColor("#2DD4BF")
        strokeWidth = 3f
    }

    fun initFonts(context: Context) {
        fontAr = tryLoadFont(context, "libs/Tajawal-Bold.ttf") ?: tryLoadFont(context, "libs/Tajawal-Bold.ttf") ?: tryLoadFont(context, "font_ar.otf")
            ?: tryLoadFont(context, "libs/Cairo.ttf")
            ?: Typeface.DEFAULT_BOLD
        fontEn = tryLoadFont(context, "libs/Tajawal-Bold.ttf")
            ?: fontAr
    }

    private fun tryLoadFont(context: Context, assetPath: String): Typeface? {
        return try {
            Typeface.createFromAsset(context.assets, assetPath)
        } catch (_: Exception) {
            null
        }
    }

    fun typefaceFor(text: String): Typeface {
        return if (arabicRegex.containsMatchIn(text)) fontAr else fontEn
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
            var halfW = 100f
            var halfH = 50f

            when (c.type) {
                ClipType.IMAGE, ClipType.VIDEO -> {
                    val bmp = c.bitmap
                    if (bmp != null && !bmp.isRecycled) {
                        val fit = min((w * 0.70f) / bmp.width, (h * 0.70f) / bmp.height)
                        val dw = bmp.width * fit
                        val dh = bmp.height * fit
                        halfW = dw * 0.5f
                        halfH = dh * 0.5f
                        bmpPaint.alpha = alpha
                        canvas.drawBitmap(bmp, null, RectF(-halfW, -halfH, halfW, halfH), bmpPaint)
                    }
                }
                ClipType.TEXT -> {
                    val content = c.text.ifEmpty { c.name }
                    val scaleRef = min(w, h) / 540f
                    txtPaint.typeface = typefaceFor(content)
                    txtPaint.color = c.color
                    txtPaint.alpha = alpha
                    txtPaint.textSize = c.fontSize * scaleRef

                    val lines = content.split("\n")
                    val fm = txtPaint.fontMetrics
                    val lineH = (fm.descent - fm.ascent) * 1.15f
                    val totalH = lineH * lines.size
                    var maxW = 40f
                    lines.forEachIndexed { idx, line ->
                        val lw = txtPaint.measureText(line)
                        if (lw > maxW) maxW = lw
                        val baselineY = -totalH * 0.5f + lineH * idx - fm.ascent
                        canvas.drawText(line, 0f, baselineY, txtPaint)
                    }
                    halfW = maxW * 0.5f + 14f
                    halfH = totalH * 0.5f + 10f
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
