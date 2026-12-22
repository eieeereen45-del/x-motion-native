package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.*
import kotlin.math.min

object StageRenderer {
    var fontAr: Typeface = Typeface.DEFAULT_BOLD
        private set
    var fontEn: Typeface = Typeface.DEFAULT_BOLD
        private set

    private val bgPaint = Paint().apply { color = Color.BLACK }
    private val bmpPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val txtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val selPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = Color.parseColor("#2DD4BF")
        strokeWidth = 3f
    }

    fun initFonts(context: Context) {
        val tajawalBold = tryLoadFont(context, "libs/Tajawal-Bold.ttf")
            ?: tryLoadFont(context, "libs/Tajawal-Regular.ttf")
            ?: Typeface.DEFAULT_BOLD
        fontAr = tajawalBold
        fontEn = tajawalBold
    }

    private fun tryLoadFont(context: Context, assetPath: String): Typeface? {
        return try { Typeface.createFromAsset(context.assets, assetPath) } catch (_: Exception) { null }
    }

    fun typefaceFor(text: String): Typeface = fontAr

    fun render(
        canvas: Canvas,
        w: Int,
        h: Int,
        state: ProjectState,
        t: Float,
        forExport: Boolean = false,
        overrides: List<ClipOverride>? = null,
        transparentBg: Boolean = false,
        skipVideoClips: Boolean = false,
        allowedClipIndices: Set<Int>? = null
    ) {
        if (!transparentBg) canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), bgPaint)

        val ovMap = if (!overrides.isNullOrEmpty()) overrides.associateBy { it.idx } else null
        val indexed = state.clips.mapIndexed { idx, clip -> idx to clip }
            .filter { (idx, c) ->
                if (allowedClipIndices != null && idx !in allowedClipIndices) return@filter false
                val ov = ovMap?.get(idx)
                val op = ov?.opacity ?: c.opacity
                val st = if (ov != null && ov.start >= 0f) ov.start else c.start
                val du = if (ov != null && ov.dur > 0f) ov.dur else c.dur
                c.type != ClipType.AUDIO && t >= st && t <= st + du && op > 0.01f
            }
            .sortedBy { it.second.track }

        for ((idx, c) in indexed) {
            if (c.type == ClipType.VIDEO && skipVideoClips) continue
            val ov = ovMap?.get(idx)
            val cx = (ov?.x ?: c.x) * w
            val cy = (ov?.y ?: c.y) * h
            val sc = ov?.scale ?: c.scale
            val rot = ov?.rot ?: c.rot
            val op = ov?.opacity ?: c.opacity
            val col = ov?.color ?: c.color
            val txt = ov?.text?.ifEmpty { c.text } ?: c.text

            canvas.save()
            canvas.translate(cx, cy)
            canvas.rotate(rot)
            canvas.scale(sc, sc)

            val alpha = (op.coerceIn(0f, 1f) * 255).toInt()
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
                    val content = txt.ifEmpty { c.name }
                    val scaleRef = min(w, h) / 540f
                    txtPaint.typeface = fontAr
                    txtPaint.color = col
                    txtPaint.alpha = alpha
                    txtPaint.textSize = c.fontSize * scaleRef

                    val lines = content.split("\n")
                    val fm = txtPaint.fontMetrics
                    val lineH = (fm.descent - fm.ascent) * 1.15f
                    val totalH = lineH * lines.size
                    var maxW = 40f
                    lines.forEachIndexed { li, line ->
                        val lw = txtPaint.measureText(line)
                        if (lw > maxW) maxW = lw
                        val baselineY = -totalH * 0.5f + lineH * li - fm.ascent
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
