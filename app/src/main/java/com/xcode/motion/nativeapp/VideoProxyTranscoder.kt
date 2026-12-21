package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.SurfaceTexture
import android.media.*
import android.opengl.*
import android.view.Surface
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

// محوّل بروكسي عتادي GPU-to-GPU (480p · Short-GOP) لتسريع البحث والتعديل في طبقات الفيديو
class VideoProxyTranscoder(private val context: Context) {

    private val executor = Executors.newSingleThreadExecutor()
    @Volatile private var cancelled = false
    @Volatile private var busy = false

    fun cancelCurrent() { cancelled = true }

    fun cancelAndAwait(timeoutMs: Long = 1500L) {
        cancelled = true
        val deadline = System.currentTimeMillis() + timeoutMs
        while (busy && System.currentTimeMillis() < deadline) {
            try { Thread.sleep(20L) } catch (_: InterruptedException) { break }
        }
    }

    fun shutdown() {
        cancelled = true
        executor.shutdownNow()
    }

    fun enqueue(
        clipId: String,
        rawFile: File,
        onDone: (clipId: String, proxyFile: File) -> Unit
    ) {
        cancelled = false
        executor.execute {
            if (cancelled || !rawFile.exists()) return@execute
            busy = true
            val safe = clipId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
            val tmpFile = File(context.cacheDir, "vproxy_tmp_$safe.mp4")
            val outFile = File(context.cacheDir, "vproxy_$safe.mp4")
            try {
                if (transcodeGpu(rawFile, tmpFile)) {
                    if (outFile.exists()) outFile.delete()
                    tmpFile.renameTo(outFile)
                    onDone(clipId, outFile)
                } else {
                    tmpFile.delete()
                }
            } catch (_: Throwable) {
                tmpFile.delete()
            } finally {
                busy = false
            }
        }
    }

    private fun transcodeGpu(srcFile: File, dstFile: File): Boolean {
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var muxerStarted = false
        var eglHelper: EglSurfaceBridge? = null

        try {
            extractor.setDataSource(srcFile.absolutePath)
            var vTrack = -1
            var inFmt: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                if ((f.getString(MediaFormat.KEY_MIME) ?: "").startsWith("video/")) {
                    vTrack = i
                    inFmt = f
                    break
                }
            }
            if (vTrack < 0 || inFmt == null) return false
            extractor.selectTrack(vTrack)

            val srcW = inFmt.getInteger(MediaFormat.KEY_WIDTH)
            val srcH = inFmt.getInteger(MediaFormat.KEY_HEIGHT)
            val rot = if (inFmt.containsKey(MediaFormat.KEY_ROTATION)) inFmt.getInteger(MediaFormat.KEY_ROTATION) else 0
            val fps = if (inFmt.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                inFmt.getInteger(MediaFormat.KEY_FRAME_RATE).coerceIn(15, 30)
            } else 30

            val shortSide = minOf(srcW, srcH).coerceAtLeast(1)
            val scale = minOf(1f, 480f / shortSide.toFloat())
            val outW = ((srcW * scale).toInt() and 1.inv()).coerceAtLeast(64)
            val outH = ((srcH * scale).toInt() and 1.inv()).coerceAtLeast(64)

            val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            encoder = enc
            val encFmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, 1_800_000)
                setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 0) // All-Intra لبحث فوري 0 لاق
            }
            try {
                enc.configure(encFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            } catch (_: Throwable) {
                // في حال عدم دعم الجهاز لـ 0، نستخدم إطار مفتاحي كل ثانية
                encFmt.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
                enc.configure(encFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            }

            val encInputSurface = enc.createInputSurface()
            enc.start()

            val bridge = EglSurfaceBridge(encInputSurface, outW, outH)
            eglHelper = bridge

            val mime = inFmt.getString(MediaFormat.KEY_MIME) ?: return false
            val dec = MediaCodec.createDecoderByType(mime)
            decoder = dec
            dec.configure(inFmt, bridge.decoderSurface, null, 0)
            dec.start()

            val mx = MediaMuxer(dstFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = mx
            if (rot != 0) mx.setOrientationHint(rot)
            var outTrack = -1

            val decInfo = MediaCodec.BufferInfo()
            val encInfo = MediaCodec.BufferInfo()
            var inputDone = false
            var decDone = false
            var encDone = false

            while (!encDone) {
                if (cancelled) return false

                if (!inputDone) {
                    val inIdx = dec.dequeueInputBuffer(5_000L)
                    if (inIdx >= 0) {
                        val buf = dec.getInputBuffer(inIdx)!!
                        val sz = extractor.readSampleData(buf, 0)
                        if (sz < 0) {
                            dec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            dec.queueInputBuffer(inIdx, 0, sz, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }

                if (!decDone) {
                    val outIdx = dec.dequeueOutputBuffer(decInfo, 5_000L)
                    if (outIdx >= 0) {
                        val doRender = decInfo.size > 0
                        dec.releaseOutputBuffer(outIdx, doRender)
                        if (doRender) {
                            if (bridge.awaitNewFrame()) {
                                bridge.drawFrame(decInfo.presentationTimeUs * 1000L)
                            }
                        }
                        if ((decInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            decDone = true
                            enc.signalEndOfInputStream()
                        }
                    }
                }

                while (true) {
                    val eIdx = enc.dequeueOutputBuffer(encInfo, if (decDone) 5_000L else 0L)
                    when {
                        eIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> break
                        eIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                            outTrack = mx.addTrack(enc.outputFormat)
                            mx.start()
                            muxerStarted = true
                        }
                        eIdx >= 0 -> {
                            val eBuf = enc.getOutputBuffer(eIdx)
                            if ((encInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) encInfo.size = 0
                            if (encInfo.size > 0 && muxerStarted && eBuf != null) {
                                eBuf.position(encInfo.offset)
                                eBuf.limit(encInfo.offset + encInfo.size)
                                mx.writeSampleData(outTrack, eBuf, encInfo)
                            }
                            enc.releaseOutputBuffer(eIdx, false)
                            if ((encInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                                encDone = true
                                break
                            }
                        }
                    }
                }
            }
            return muxerStarted
        } catch (_: Throwable) {
            return false
        } finally {
            try { decoder?.stop(); decoder?.release() } catch (_: Exception) {}
            try { encoder?.stop(); encoder?.release() } catch (_: Exception) {}
            try { eglHelper?.release() } catch (_: Exception) {}
            try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }
    }

    // جسر OpenGL ES 2.0 خفيف لنقل إطارات الفيديو مباشرة داخل ذاكرة GPU
    private class EglSurfaceBridge(
        private val encodeSurface: Surface,
        private val outW: Int,
        private val outH: Int
    ) : SurfaceTexture.OnFrameAvailableListener {

        private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
        private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
        private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
        private var texId = 0
        private var program = 0
        private var aPosHandle = 0
        private var aTexHandle = 0
        private var uStMatrixHandle = 0
        private val stMatrix = FloatArray(16)
        private val frameLock = ReentrantLock()
        private val frameCond = frameLock.newCondition()
        @Volatile private var frameAvailable = false

        val surfaceTexture: SurfaceTexture
        val decoderSurface: Surface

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
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                0x3142, 1, // EGL_RECORDABLE_ANDROID
                EGL14.EGL_NONE
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val numCfg = IntArray(1)
            EGL14.eglChooseConfig(eglDisplay, attribList, 0, configs, 0, 1, numCfg, 0)

            val ctxAttribs = intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE)
            eglContext = EGL14.eglCreateContext(eglDisplay, configs[0]!!, EGL14.EGL_NO_CONTEXT, ctxAttribs, 0)
            eglSurface = EGL14.eglCreateWindowSurface(eglDisplay, configs[0]!!, encodeSurface, intArrayOf(EGL14.EGL_NONE), 0)
            EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)

            val texs = IntArray(1)
            GLES20.glGenTextures(1, texs, 0)
            texId = texs[0]
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texId)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)

            val vs = compileShader(GLES20.GL_VERTEX_SHADER, """
                attribute vec4 aPos;
                attribute vec4 aTex;
                uniform mat4 uStMatrix;
                varying vec2 vTex;
                void main() {
                    gl_Position = aPos;
                    vTex = (uStMatrix * aTex).xy;
                }
            """.trimIndent())
            val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, """
                #extension GL_OES_EGL_image_external : require
                precision mediump float;
                varying vec2 vTex;
                uniform samplerExternalOES sTex;
                void main() {
                    gl_FragColor = texture2D(sTex, vTex);
                }
            """.trimIndent())
            program = GLES20.glCreateProgram()
            GLES20.glAttachShader(program, vs)
            GLES20.glAttachShader(program, fs)
            GLES20.glLinkProgram(program)
            aPosHandle = GLES20.glGetAttribLocation(program, "aPos")
            aTexHandle = GLES20.glGetAttribLocation(program, "aTex")
            uStMatrixHandle = GLES20.glGetUniformLocation(program, "uStMatrix")

            surfaceTexture = SurfaceTexture(texId)
            surfaceTexture.setOnFrameAvailableListener(this)
            decoderSurface = Surface(surfaceTexture)
        }

        private fun compileShader(type: Int, src: String): Int {
            val sh = GLES20.glCreateShader(type)
            GLES20.glShaderSource(sh, src)
            GLES20.glCompileShader(sh)
            return sh
        }

        override fun onFrameAvailable(st: SurfaceTexture?) {
            frameLock.withLock { frameAvailable = true; frameCond.signalAll() }
        }

        fun awaitNewFrame(): Boolean {
            frameLock.withLock {
                if (!frameAvailable) { try { frameCond.await(450, TimeUnit.MILLISECONDS) } catch (_: InterruptedException) { return false } }
                if (!frameAvailable) return false
                frameAvailable = false
            }
            surfaceTexture.updateTexImage()
            surfaceTexture.getTransformMatrix(stMatrix)
            return true
        }

        fun drawFrame(ptsNanos: Long) {
            GLES20.glViewport(0, 0, outW, outH)
            GLES20.glUseProgram(program)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texId)

            quadBuf.position(0)
            GLES20.glVertexAttribPointer(aPosHandle, 2, GLES20.GL_FLOAT, false, 16, quadBuf)
            GLES20.glEnableVertexAttribArray(aPosHandle)
            quadBuf.position(2)
            GLES20.glVertexAttribPointer(aTexHandle, 2, GLES20.GL_FLOAT, false, 16, quadBuf)
            GLES20.glEnableVertexAttribArray(aTexHandle)

            GLES20.glUniformMatrix4fv(uStMatrixHandle, 1, false, stMatrix, 0)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)

            EGLExt.eglPresentationTimeANDROID(eglDisplay, eglSurface, ptsNanos)
            EGL14.eglSwapBuffers(eglDisplay, eglSurface)
        }

        fun release() {
            try { decoderSurface.release() } catch (_: Exception) {}
            try { surfaceTexture.release() } catch (_: Exception) {}
            try { encodeSurface.release() } catch (_: Exception) {}
            if (eglDisplay != EGL14.EGL_NO_DISPLAY) {
                EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                EGL14.eglDestroySurface(eglDisplay, eglSurface)
                EGL14.eglDestroyContext(eglDisplay, eglContext)
                EGL14.eglTerminate(eglDisplay)
            }
        }
    }
}
