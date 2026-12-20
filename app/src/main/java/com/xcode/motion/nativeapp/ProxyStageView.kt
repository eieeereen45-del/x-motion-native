package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.Outline
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.os.Build
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewOutlineProvider
import java.io.File

class ProxyStageView(context: Context) : TextureView(context), TextureView.SurfaceTextureListener {

    private var surface: Surface? = null
    private var mediaPlayer: MediaPlayer? = null
    private var pendingFile: File? = null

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
                            seekInternal(readyMp, ((autoPlayAtSec - windowStartSec).coerceAtLeast(0f) * 1000f).toLong())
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
        try {
            seekInternal(mp, ((sec - windowStartSec).coerceAtLeast(0f) * 1000f).toLong())
            if (!mp.isPlaying) mp.start()
        } catch (_: Exception) {}
    }

    fun pauseAndSeek(sec: Float) {
        val mp = mediaPlayer ?: return
        if (!covers(sec)) return
        try {
            if (mp.isPlaying) mp.pause()
            seekInternal(mp, ((sec - windowStartSec).coerceAtLeast(0f) * 1000f).toLong())
        } catch (_: Exception) {}
    }

    fun pauseOnly() {
        val mp = mediaPlayer ?: return
        try { if (mp.isPlaying) mp.pause() } catch (_: Exception) {}
    }

    private fun seekInternal(mp: MediaPlayer, ms: Long) {
        val clamped = ms.coerceIn(0L, mp.duration.toLong().coerceAtLeast(1L))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            mp.seekTo(clamped, MediaPlayer.SEEK_CLOSEST)
        } else {
            mp.seekTo(clamped.toInt())
        }
    }

    fun releasePlayer() {
        isReady = false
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
