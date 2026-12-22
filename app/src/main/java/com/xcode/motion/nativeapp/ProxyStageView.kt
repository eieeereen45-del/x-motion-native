package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.Outline
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewOutlineProvider
import java.io.File

class ProxyStageView(context: Context) : TextureView(context), TextureView.SurfaceTextureListener {

    private var surface: Surface? = null
    private var mediaPlayer: MediaPlayer? = null
    private var pendingFile: File? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var lastSeekAt = 0L
    private var settleRunnable: Runnable? = null

    @Volatile var isReady: Boolean = false
        private set
    @Volatile var windowStartSec: Float = 0f
        private set
    @Volatile var windowEndSec: Float = 0f
        private set

    init {
        val dp = resources.displayMetrics.density
        isOpaque = false
        surfaceTextureListener = this
        outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, 12f * dp)
            }
        }
        clipToOutline = true
    }

    fun covers(sec: Float): Boolean {
        return isReady && sec >= windowStartSec - 0.05f && sec <= windowEndSec - 0.05f
    }

    fun loadProxyWindow(file: File, startSec: Float, endSec: Float, autoPlayAtSec: Float? = null) {
        pendingFile = file
        windowStartSec = startSec
        windowEndSec = endSec
        isReady = false
        val surf = surface ?: return
        preparePlayer(file, surf, autoPlayAtSec)
    }

    fun invalidateProxy() {
        isReady = false
        pendingFile = null
        windowStartSec = 0f
        windowEndSec = 0f
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        settleRunnable = null
        releasePlayer()
    }

    private fun preparePlayer(file: File, surf: Surface, autoPlayAtSec: Float?) {
        releasePlayer()
        try {
            val mp = MediaPlayer().apply {
                setDataSource(file.absolutePath)
                setSurface(surf)
                setVolume(0f, 0f)
                isLooping = false
                setOnPreparedListener { readyMp ->
                    isReady = true
                    if (autoPlayAtSec != null && covers(autoPlayAtSec)) {
                        try {
                            seekInternal(readyMp, ((autoPlayAtSec - windowStartSec).coerceAtLeast(0f) * 1000f).toLong(), exact = true)
                            readyMp.start()
                        } catch (_: Exception) {}
                    }
                }
                prepareAsync()
            }
            mediaPlayer = mp
        } catch (_: Throwable) {
            isReady = false
        }
    }

    fun playFrom(sec: Float) {
        val mp = mediaPlayer ?: return
        if (!covers(sec)) return
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        try {
            seekInternal(mp, ((sec - windowStartSec).coerceAtLeast(0f) * 1000f).toLong(), exact = true)
            if (!mp.isPlaying) mp.start()
        } catch (_: Exception) {}
    }

    fun pauseAndSeek(sec: Float) {
        val mp = mediaPlayer ?: return
        if (!covers(sec)) return
        val targetMs = ((sec - windowStartSec).coerceAtLeast(0f) * 1000f).toLong()
        try {
            if (mp.isPlaying) mp.pause()
        } catch (_: Exception) {}

        val now = SystemClock.uptimeMillis()
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        val r = Runnable {
            val curMp = mediaPlayer ?: return@Runnable
            if (!covers(sec)) return@Runnable
            try {
                seekInternal(curMp, targetMs, exact = true)
                lastSeekAt = SystemClock.uptimeMillis()
            } catch (_: Exception) {}
        }
        settleRunnable = r

        // أثناء السحب السريع: seek تقريبي فوري كل 90ms، ثم seek دقيق واحد بعد توقف الإصبع
        if (now - lastSeekAt >= 90L) {
            lastSeekAt = now
            try { seekInternal(mp, targetMs, exact = false) } catch (_: Exception) {}
        }
        mainHandler.postDelayed(r, 150L)
    }

    fun pauseOnly() {
        val mp = mediaPlayer ?: return
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        try { if (mp.isPlaying) mp.pause() } catch (_: Exception) {}
    }

    private fun seekInternal(mp: MediaPlayer, ms: Long, exact: Boolean) {
        val clamped = ms.coerceIn(0L, mp.duration.toLong().coerceAtLeast(1L))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mode = if (exact) MediaPlayer.SEEK_CLOSEST else MediaPlayer.SEEK_PREVIOUS_SYNC
            mp.seekTo(clamped, mode)
        } else {
            mp.seekTo(clamped.toInt())
        }
    }

    fun releasePlayer() {
        isReady = false
        settleRunnable?.let { mainHandler.removeCallbacks(it) }
        settleRunnable = null
        try { mediaPlayer?.stop() } catch (_: Exception) {}
        try { mediaPlayer?.release() } catch (_: Exception) {}
        mediaPlayer = null
    }

    override fun onSurfaceTextureAvailable(st: SurfaceTexture, width: Int, height: Int) {
        surface = Surface(st)
        pendingFile?.let { f -> if (f.exists()) preparePlayer(f, surface!!, null) }
    }

    override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, width: Int, height: Int) {}

    override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
        releasePlayer()
        try { surface?.release() } catch (_: Exception) {}
        surface = null
        return true
    }

    override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
}
