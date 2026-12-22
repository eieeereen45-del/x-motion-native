package com.xcode.motion.nativeapp

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.PorterDuff
import android.graphics.SurfaceTexture
import android.opengl.*
import android.os.Handler
import android.os.HandlerThread
import android.view.Surface
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.math.min

class GlExportCompositor(
    private val encodeSurface: Surface,
    private val outW: Int,
    private val outH: Int
) {

    data class VideoDrawLayer(
        val clipId: String,
        val file: File,
        val localPtsUs: Long,
        val xNorm: Float,
        val yNorm: Float,
        val scale: Float,
        val rotDeg: Float,
        val opacity: Float
    )

    private class VideoSlot(val texId: Int, val decoder: SequentialVideoDecoder)

    private inner class OverlaySlot(val texId: Int, handler: Handler) : SurfaceTexture.OnFrameAvailableListener {
        private val lock = ReentrantLock()
        private val cond = lock.newCondition()
        @Volatile private var available = false
        private var useHw = true
        val st = SurfaceTexture(texId).apply {
            setDefaultBufferSize(outW, outH)
            setOnFrameAvailableListener(this@OverlaySlot, handler)
        }
        val surface = Surface(st)
        val matrix = FloatArray(16).apply { Matrix.setIdentityM(this, 0) }

        override fun onFrameAvailable(surfaceTexture: SurfaceTexture?) {
            lock.withLock {
                available = true
                cond.signalAll()
            }
        }

        fun renderAndBind(drawFn: (Canvas) -> Unit) {
            val c = if (useHw) {
                try { surface.lockHardwareCanvas() }
                catch (_: Throwable) {
                    useHw = false
                    surface.lockCanvas(null)
                }
            } else {
                surface.lockCanvas(null)
            }
            c.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR)
            drawFn(c)
            lock.withLock { available = false }
            surface.unlockCanvasAndPost(c)
            lock.withLock {
                if (!available) {
                    try { cond.await(200, TimeUnit.MILLISECONDS) } catch (_: InterruptedException) {}
                }
                available = false
            }
            st.updateTexImage()
            st.getTransformMatrix(matrix)
        }

        fun release() {
            try { surface.release() } catch (_: Exception) {}
            try { st.release() } catch (_: Exception) {}
            GLES20.glDeleteTextures(1, intArrayOf(texId), 0)
        }
    }

    private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
    private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE

    private var program = 0
    private var aPos = 0
    private var aTex = 0
    private var uMvp = 0
    private var uStMatrix = 0
    private var uAlpha = 0

    private val mvp = FloatArray(16)
    private val ovThread = HandlerThread("xm-ov-cb").apply { start() }
    private val ovHandler = Handler(ovThread.looper)

    private val bgSlot: OverlaySlot
    private val fgSlot: OverlaySlot

    private val videoSlots = HashMap<String, VideoSlot>()
    private val slotLastUsedPts = HashMap<String, Long>()
    private val frameActiveVideoIds = HashSet<String>()

    private val quadBuf: FloatBuffer = ByteBuffer.allocateDirect(16 * 4)
        .order(ByteOrder.nativeOrder()).asFloatBuffer().apply {
            put(floatArrayOf(
                -1f, -1f, 0f, 0f,
                 1f, -1f, 1f, 0f,
                -1f,  1f, 0f, 1f,
                 1f,  1f, 1f, 1f
            ))
            position(0)
        }

    init {
        eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        val vers = IntArray(2)
        EGL14.eglInitialize(eglDisplay, vers, 0, vers, 1)

        val attribList = intArrayOf(
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            0x3142, 1,
            EGL14.EGL_NONE
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val numCfg = IntArray(1)
        EGL14.eglChooseConfig(eglDisplay, attribList, 0, configs, 0, 1, numCfg, 0)
        val cfg = configs[0] ?: error("لم يتم العثور على إعداد EGL مناسب")

        eglContext = EGL14.eglCreateContext(
            eglDisplay, cfg, EGL14.EGL_NO_CONTEXT,
            intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0
        )
        eglSurface = EGL14.eglCreateWindowSurface(
            eglDisplay, cfg, encodeSurface, intArrayOf(EGL14.EGL_NONE), 0
        )
        EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)

        val vs = compileShader(GLES20.GL_VERTEX_SHADER, """
            attribute vec4 aPos;
            attribute vec4 aTex;
            uniform mat4 uMvp;
            uniform mat4 uStMatrix;
            varying vec2 vTex;
            void main() {
                gl_Position = uMvp * aPos;
                vTex = (uStMatrix * aTex).xy;
            }
        """.trimIndent())

        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            varying vec2 vTex;
            uniform samplerExternalOES sTex;
            uniform float uAlpha;
            void main() {
                vec4 c = texture2D(sTex, vTex);
                gl_FragColor = vec4(c.rgb * uAlpha, c.a * uAlpha);
            }
        """.trimIndent())

        program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, vs)
        GLES20.glAttachShader(program, fs)
        GLES20.glLinkProgram(program)

        aPos = GLES20.glGetAttribLocation(program, "aPos")
        aTex = GLES20.glGetAttribLocation(program, "aTex")
        uMvp = GLES20.glGetUniformLocation(program, "uMvp")
        uStMatrix = GLES20.glGetUniformLocation(program, "uStMatrix")
        uAlpha = GLES20.glGetUniformLocation(program, "uAlpha")

        bgSlot = OverlaySlot(createOesTexture(), ovHandler)
        fgSlot = OverlaySlot(createOesTexture(), ovHandler)
    }

    private fun createOesTexture(): Int {
        val t = IntArray(1)
        GLES20.glGenTextures(1, t, 0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, t[0])
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        return t[0]
    }

    private fun compileShader(type: Int, src: String): Int {
        val sh = GLES20.glCreateShader(type)
        GLES20.glShaderSource(sh, src)
        GLES20.glCompileShader(sh)
        return sh
    }

    private fun bindQuadAndProgram() {
        GLES20.glUseProgram(program)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        quadBuf.position(0)
        GLES20.glVertexAttribPointer(aPos, 2, GLES20.GL_FLOAT, false, 16, quadBuf)
        GLES20.glEnableVertexAttribArray(aPos)
        quadBuf.position(2)
        GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 16, quadBuf)
        GLES20.glEnableVertexAttribArray(aTex)
    }

    fun beginFrame() {
        frameActiveVideoIds.clear()
        GLES20.glViewport(0, 0, outW, outH)
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
        bindQuadAndProgram()
    }

    fun drawOverlayPass(passIdx: Int, drawFn: (Canvas) -> Unit) {
        val slot = when (passIdx) {
            0 -> bgSlot
            1 -> fgSlot
            else -> {
                GLES20.glFinish()
                fgSlot
            }
        }
        slot.renderAndBind(drawFn)
        bindQuadAndProgram()
        Matrix.setIdentityM(mvp, 0)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, slot.texId)
        GLES20.glUniformMatrix4fv(uMvp, 1, false, mvp, 0)
        GLES20.glUniformMatrix4fv(uStMatrix, 1, false, slot.matrix, 0)
        GLES20.glUniform1f(uAlpha, 1f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    fun drawVideoLayer(v: VideoDrawLayer, framePtsUs: Long) {
        if (v.opacity <= 0.01f || !v.file.exists()) return
        frameActiveVideoIds.add(v.clipId)
        val slot = videoSlots.getOrPut(v.clipId) {
            val tid = createOesTexture()
            VideoSlot(tid, SequentialVideoDecoder(v.file, tid))
        }
        slotLastUsedPts[v.clipId] = framePtsUs
        if (!slot.decoder.isValid) return

        slot.decoder.decodeUpTo(v.localPtsUs)

        val dw = slot.decoder.dispWidth.toFloat()
        val dh = slot.decoder.dispHeight.toFloat()
        val fit = min((outW * 0.70f) / dw, (outH * 0.70f) / dh)
        val hw = dw * fit * v.scale * 0.5f
        val hh = dh * fit * v.scale * 0.5f

        bindQuadAndProgram()
        Matrix.setIdentityM(mvp, 0)
        Matrix.translateM(mvp, 0, v.xNorm * 2f - 1f, 1f - v.yNorm * 2f, 0f)
        Matrix.scaleM(mvp, 0, 2f / outW.toFloat(), 2f / outH.toFloat(), 1f)
        if (v.rotDeg != 0f) Matrix.rotateM(mvp, 0, -v.rotDeg, 0f, 0f, 1f)
        Matrix.scaleM(mvp, 0, hw, hh, 1f)

        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, slot.texId)
        GLES20.glUniformMatrix4fv(uMvp, 1, false, mvp, 0)
        GLES20.glUniformMatrix4fv(uStMatrix, 1, false, slot.decoder.stMatrix, 0)
        GLES20.glUniform1f(uAlpha, v.opacity.coerceIn(0f, 1f))
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    fun endFrame(ptsNanos: Long) {
        val nowUs = ptsNanos / 1000L
        val iter = videoSlots.entries.iterator()
        while (iter.hasNext()) {
            val e = iter.next()
            if (e.key !in frameActiveVideoIds) {
                val last = slotLastUsedPts[e.key] ?: 0L
                if (nowUs - last > 800_000L) {
                    e.value.decoder.release()
                    GLES20.glDeleteTextures(1, intArrayOf(e.value.texId), 0)
                    slotLastUsedPts.remove(e.key)
                    iter.remove()
                }
            }
        }
        EGLExt.eglPresentationTimeANDROID(eglDisplay, eglSurface, ptsNanos)
        EGL14.eglSwapBuffers(eglDisplay, eglSurface)
    }

    fun release() {
        for (slot in videoSlots.values) {
            slot.decoder.release()
            GLES20.glDeleteTextures(1, intArrayOf(slot.texId), 0)
        }
        videoSlots.clear()
        bgSlot.release()
        fgSlot.release()
        try { ovThread.quitSafely() } catch (_: Exception) {}
        if (eglDisplay != EGL14.EGL_NO_DISPLAY) {
            EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
            EGL14.eglDestroySurface(eglDisplay, eglSurface)
            EGL14.eglDestroyContext(eglDisplay, eglContext)
            EGL14.eglTerminate(eglDisplay)
        }
        eglDisplay = EGL14.EGL_NO_DISPLAY
    }
}
