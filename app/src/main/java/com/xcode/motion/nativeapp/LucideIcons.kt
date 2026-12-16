package com.xcode.motion.nativeapp

import android.graphics.*
import android.graphics.drawable.Drawable

enum class LucideIcon {
    KEY, LAYERS, PACKAGE, SPARKLES, MAP, RATIO, CAMERA, SAVE, TRASH, UNDO,
    ZOOM_IN, ZOOM_OUT, DOWNLOAD, IMAGE, MUSIC, TYPE, CODE, PLAY, PAUSE,
    SCISSORS, COPY, CROP, CHECK, ARROW_UP, ARROW_DOWN, ARROW_UP_TOP, ARROW_DOWN_BOT,
    EYE, FILM
}

class LucideDrawable(
    private val icon: LucideIcon,
    private val tintColor: Int,
    private val strokeDp: Float = 1.9f
) : Drawable() {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = tintColor
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    override fun draw(canvas: Canvas) {
        val b = bounds
        val size = minOf(b.width(), b.height()).toFloat()
        if (size <= 0f) return
        val scale = size / 24f
        paint.strokeWidth = strokeDp * (24f / size.coerceAtLeast(12f)) * (size / 24f)
        paint.strokeWidth = 2.0f

        canvas.save()
        canvas.translate(b.left + (b.width() - size) * 0.5f, b.top + (b.height() - size) * 0.5f)
        canvas.scale(scale, scale)

        val p = Path()
        when (icon) {
            LucideIcon.KEY -> {
                p.addCircle(7.5f, 15.5f, 4.5f, Path.Direction.CW)
                p.moveTo(10.8f, 12.2f); p.lineTo(20f, 3f)
                p.moveTo(16f, 7f); p.lineTo(19f, 10f)
                p.moveTo(19f, 4f); p.lineTo(21.5f, 6.5f)
            }
            LucideIcon.LAYERS -> {
                p.moveTo(12f, 2f); p.lineTo(2f, 7f); p.lineTo(12f, 12f); p.lineTo(22f, 7f); p.close()
                p.moveTo(2f, 12f); p.lineTo(12f, 17f); p.lineTo(22f, 12f)
                p.moveTo(2f, 17f); p.lineTo(12f, 22f); p.lineTo(22f, 17f)
            }
            LucideIcon.PACKAGE -> {
                p.moveTo(12f, 2f); p.lineTo(21f, 7f); p.lineTo(21f, 17f); p.lineTo(12f, 22f); p.lineTo(3f, 17f); p.lineTo(3f, 7f); p.close()
                p.moveTo(3f, 7f); p.lineTo(12f, 12f); p.lineTo(21f, 7f)
                p.moveTo(12f, 12f); p.lineTo(12f, 22f)
            }
            LucideIcon.SPARKLES -> {
                p.moveTo(12f, 3f); p.quadTo(12f, 12f, 21f, 12f); p.quadTo(12f, 12f, 12f, 21f)
                p.quadTo(12f, 12f, 3f, 12f); p.quadTo(12f, 12f, 12f, 3f)
                p.moveTo(19f, 3f); p.lineTo(19f, 7f); p.moveTo(17f, 5f); p.lineTo(21f, 5f)
            }
            LucideIcon.MAP -> {
                p.moveTo(3f, 6f); p.lineTo(9f, 3f); p.lineTo(15f, 6f); p.lineTo(21f, 3f)
                p.lineTo(21f, 18f); p.lineTo(15f, 21f); p.lineTo(9f, 18f); p.lineTo(3f, 21f); p.close()
                p.moveTo(9f, 3f); p.lineTo(9f, 18f)
                p.moveTo(15f, 6f); p.lineTo(15f, 21f)
            }
            LucideIcon.RATIO -> {
                p.addRoundRect(RectF(2f, 5f, 22f, 19f), 2.5f, 2.5f, Path.Direction.CW)
                p.moveTo(6f, 9f); p.lineTo(6f, 12f); p.moveTo(6f, 9f); p.lineTo(9f, 9f)
                p.moveTo(18f, 15f); p.lineTo(18f, 12f); p.moveTo(18f, 15f); p.lineTo(15f, 15f)
            }
            LucideIcon.CAMERA -> {
                p.moveTo(3f, 7f); p.lineTo(7f, 7f); p.lineTo(9f, 4f); p.lineTo(15f, 4f); p.lineTo(17f, 7f); p.lineTo(21f, 7f)
                p.lineTo(21f, 19f); p.lineTo(3f, 19f); p.close()
                p.addCircle(12f, 13f, 3.5f, Path.Direction.CW)
            }
            LucideIcon.SAVE -> {
                p.moveTo(5f, 3f); p.lineTo(17f, 3f); p.lineTo(21f, 7f); p.lineTo(21f, 20f); p.lineTo(3f, 20f); p.lineTo(3f, 3f); p.close()
                p.addRect(7f, 3f, 15f, 8f, Path.Direction.CW)
                p.addRect(7f, 13f, 17f, 20f, Path.Direction.CW)
            }
            LucideIcon.TRASH -> {
                p.moveTo(3f, 6f); p.lineTo(21f, 6f)
                p.moveTo(8f, 6f); p.lineTo(8f, 3.5f); p.lineTo(16f, 3.5f); p.lineTo(16f, 6f)
                p.moveTo(6f, 6f); p.lineTo(7f, 20f); p.lineTo(17f, 20f); p.lineTo(18f, 6f)
                p.moveTo(10f, 11f); p.lineTo(10f, 16f); p.moveTo(14f, 11f); p.lineTo(14f, 16f)
            }
            LucideIcon.UNDO -> {
                p.moveTo(9f, 14f); p.lineTo(4f, 9f); p.lineTo(9f, 4f)
                p.moveTo(4f, 9f); p.lineTo(14.5f, 9f)
                p.addArc(RectF(9.5f, 9f, 20f, 19.5f), -90f, 180f)
            }
            LucideIcon.ZOOM_IN -> {
                p.addCircle(11f, 11f, 7f, Path.Direction.CW)
                p.moveTo(21f, 21f); p.lineTo(16.2f, 16.2f)
                p.moveTo(11f, 8f); p.lineTo(11f, 14f)
                p.moveTo(8f, 11f); p.lineTo(14f, 11f)
            }
            LucideIcon.ZOOM_OUT -> {
                p.addCircle(11f, 11f, 7f, Path.Direction.CW)
                p.moveTo(21f, 21f); p.lineTo(16.2f, 16.2f)
                p.moveTo(8f, 11f); p.lineTo(14f, 11f)
            }
            LucideIcon.DOWNLOAD -> {
                p.moveTo(12f, 3f); p.lineTo(12f, 15f)
                p.moveTo(7f, 10f); p.lineTo(12f, 15f); p.lineTo(17f, 10f)
                p.moveTo(4f, 17f); p.lineTo(4f, 20f); p.lineTo(20f, 20f); p.lineTo(20f, 17f)
            }
            LucideIcon.IMAGE -> {
                p.addRoundRect(RectF(3f, 4f, 21f, 20f), 2.5f, 2.5f, Path.Direction.CW)
                p.addCircle(8.5f, 9.5f, 1.5f, Path.Direction.CW)
                p.moveTo(21f, 16f); p.lineTo(16f, 11f); p.lineTo(7f, 20f)
            }
            LucideIcon.FILM -> {
                p.addRoundRect(RectF(3f, 4f, 21f, 20f), 2f, 2f, Path.Direction.CW)
                p.moveTo(7f, 4f); p.lineTo(7f, 20f); p.moveTo(17f, 4f); p.lineTo(17f, 20f)
                p.moveTo(3f, 12f); p.lineTo(21f, 12f)
            }
            LucideIcon.MUSIC -> {
                p.moveTo(9f, 18f); p.lineTo(9f, 5f); p.lineTo(20f, 3f); p.lineTo(20f, 16f)
                p.addCircle(6.5f, 18f, 2.5f, Path.Direction.CW)
                p.addCircle(17.5f, 16f, 2.5f, Path.Direction.CW)
            }
            LucideIcon.TYPE -> {
                p.moveTo(5f, 6f); p.lineTo(5f, 4f); p.lineTo(19f, 4f); p.lineTo(19f, 6f)
                p.moveTo(12f, 4f); p.lineTo(12f, 20f)
                p.moveTo(9f, 20f); p.lineTo(15f, 20f)
            }
            LucideIcon.CODE -> {
                p.moveTo(8f, 7f); p.lineTo(3f, 12f); p.lineTo(8f, 17f)
                p.moveTo(16f, 7f); p.lineTo(21f, 12f); p.lineTo(16f, 17f)
                p.moveTo(14f, 4f); p.lineTo(10f, 20f)
            }
            LucideIcon.PLAY -> {
                p.moveTo(7f, 4.5f); p.lineTo(19.5f, 12f); p.lineTo(7f, 19.5f); p.close()
            }
            LucideIcon.PAUSE -> {
                p.addRoundRect(RectF(6f, 5f, 10f, 19f), 1f, 1f, Path.Direction.CW)
                p.addRoundRect(RectF(14f, 5f, 18f, 19f), 1f, 1f, Path.Direction.CW)
            }
            LucideIcon.SCISSORS -> {
                p.addCircle(6.5f, 6.5f, 2.5f, Path.Direction.CW)
                p.addCircle(6.5f, 17.5f, 2.5f, Path.Direction.CW)
                p.moveTo(8.5f, 8.5f); p.lineTo(20f, 18f)
                p.moveTo(8.5f, 15.5f); p.lineTo(20f, 6f)
            }
            LucideIcon.COPY -> {
                p.addRoundRect(RectF(9f, 9f, 20f, 20f), 2f, 2f, Path.Direction.CW)
                p.moveTo(5f, 15f); p.lineTo(4f, 15f); p.lineTo(4f, 4f); p.lineTo(15f, 4f); p.lineTo(15f, 5f)
            }
            LucideIcon.CROP -> {
                p.moveTo(6f, 2f); p.lineTo(6f, 16f); p.lineTo(20f, 16f)
                p.moveTo(2f, 6f); p.lineTo(18f, 6f); p.lineTo(18f, 22f)
            }
            LucideIcon.CHECK -> {
                p.moveTo(4f, 12.5f); p.lineTo(9.5f, 18f); p.lineTo(20f, 6.5f)
            }
            LucideIcon.ARROW_UP -> {
                p.moveTo(12f, 19f); p.lineTo(12f, 5f)
                p.moveTo(6f, 11f); p.lineTo(12f, 5f); p.lineTo(18f, 11f)
            }
            LucideIcon.ARROW_DOWN -> {
                p.moveTo(12f, 5f); p.lineTo(12f, 19f)
                p.moveTo(6f, 13f); p.lineTo(12f, 19f); p.lineTo(18f, 13f)
            }
            LucideIcon.ARROW_UP_TOP -> {
                p.moveTo(5f, 4f); p.lineTo(19f, 4f)
                p.moveTo(12f, 20f); p.lineTo(12f, 8f)
                p.moveTo(7f, 13f); p.lineTo(12f, 8f); p.lineTo(17f, 13f)
            }
            LucideIcon.ARROW_DOWN_BOT -> {
                p.moveTo(5f, 20f); p.lineTo(19f, 20f)
                p.moveTo(12f, 4f); p.lineTo(12f, 16f)
                p.moveTo(7f, 11f); p.lineTo(12f, 16f); p.lineTo(17f, 11f)
            }
            LucideIcon.EYE -> {
                p.moveTo(2f, 12f); p.quadTo(12f, 4f, 22f, 12f); p.quadTo(12f, 20f, 2f, 12f)
                p.addCircle(12f, 12f, 3f, Path.Direction.CW)
            }
        }
        canvas.drawPath(p, paint)
        canvas.restore()
    }

    override fun setAlpha(alpha: Int) { paint.alpha = alpha }
    override fun setColorFilter(cf: ColorFilter?) { paint.colorFilter = cf }
    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}
