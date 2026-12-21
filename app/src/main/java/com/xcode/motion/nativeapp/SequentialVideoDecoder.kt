package com.xcode.motion.nativeapp

import android.graphics.SurfaceTexture
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.Handler
import android.os.HandlerThread
import android.view.Surface
import java.io.File
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

// مفكك فيديو عتادي متسلسل (بدون MediaMetadataRetriever وبدون نسخ CPU)
class SequentialVideoDecoder(
    file: File,
    texId: Int
) : SurfaceTexture.OnFrameAvailableListener {

    private val extractor = MediaExtractor()
    private var decoder: MediaCodec? = null
    private val cbThread = HandlerThread("xm-vdec-cb").apply { start() }
    private val cbHandler = Handler(cbThread.looper)

    private val surfaceTexture = SurfaceTexture(texId)
    private val surface = Surface(surfaceTexture)

    private val frameLock = ReentrantLock()
    private val frameCond = frameLock.newCondition()
    @Volatile private var frameAvailable = false

    val stMatrix = FloatArray(16)
    var dispWidth: Int = 1
        private set
    var dispHeight: Int = 1
        private set
    var durationUs: Long = 0L
        private set
    var isValid: Boolean = false
        private set

    private var curPtsUs: Long = Long.MIN_VALUE
    private var inputDone = false
    private var outputDone = false
    private val info = MediaCodec.BufferInfo()

    init {
        surfaceTexture.setOnFrameAvailableListener(this, cbHandler)
        try {
            extractor.setDataSource(file.absolutePath)
            var vTrack = -1
            var fmt: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("video/")) {
                    vTrack = i
                    fmt = f
                    break
                }
            }
            if (vTrack >= 0 && fmt != null) {
                extractor.selectTrack(vTrack)
                val rawW = fmt.getInteger(MediaFormat.KEY_WIDTH).coerceAtLeast(1)
                val rawH = fmt.getInteger(MediaFormat.KEY_HEIGHT).coerceAtLeast(1)
                val rot = if (fmt.containsKey(MediaFormat.KEY_ROTATION)) fmt.getInteger(MediaFormat.KEY_ROTATION) else 0
                if (rot == 90 || rot == 270) {
                    dispWidth = rawH
                    dispHeight = rawW
                } else {
                    dispWidth = rawW
                    dispHeight = rawH
                }
                durationUs = if (fmt.containsKey(MediaFormat.KEY_DURATION)) fmt.getLong(MediaFormat.KEY_DURATION) else 0L

                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                val dec = MediaCodec.createDecoderByType(mime)
                dec.configure(fmt, surface, null, 0)
                dec.start()
                decoder = dec
                isValid = true
            }
        } catch (_: Throwable) {
            isValid = false
        }
    }

    override fun onFrameAvailable(st: SurfaceTexture?) {
        frameLock.withLock {
            frameAvailable = true
            frameCond.signalAll()
        }
    }

    fun decodeUpTo(requestedPtsUs: Long): Boolean {
        val dec = decoder ?: return false
        if (!isValid) return false
        val targetUs = if (durationUs > 0L) requestedPtsUs.coerceIn(0L, durationUs) else requestedPtsUs.coerceAtLeast(0L)

        // إذا كان المطلوب قبل الإطار الحالي أو قفزة كبيرة جداً -> بحث مرة واحدة فقط ثم قراءة متسلسلة
        if (curPtsUs == Long.MIN_VALUE || targetUs < curPtsUs - 200_000L || targetUs > curPtsUs + 3_000_000L) {
            try {
                extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
                dec.flush()
                inputDone = false
                outputDone = false
                curPtsUs = -1L
            } catch (_: Throwable) {
                return false
            }
        }

        // إعادة استخدام الإطار المعروض حالياً إن كان يطابق الزمن المطلوب (0ms!)
        if (curPtsUs >= 0L && curPtsUs >= targetUs - 16_000L) {
            return false
        }
        if (outputDone) return false

        var renderedNew = false
        var spinLimit = 220

        while (!outputDone && spinLimit-- > 0) {
            if (!inputDone) {
                val inIdx = dec.dequeueInputBuffer(2_000L)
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

            val outIdx = dec.dequeueOutputBuffer(info, 4_000L)
            if (outIdx >= 0) {
                val isEos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                val isTarget = info.size > 0 && (info.presentationTimeUs >= targetUs - 14_000L || isEos)
                if (isTarget) {
                    frameLock.withLock { frameAvailable = false }
                    dec.releaseOutputBuffer(outIdx, true)
                    if (awaitFrame()) {
                        surfaceTexture.updateTexImage()
                        surfaceTexture.getTransformMatrix(stMatrix)
                        curPtsUs = info.presentationTimeUs
                        renderedNew = true
                    }
                    if (isEos) outputDone = true
                    break
                } else {
                    // تخطي الإطار الوسيط دون رفعه إلى GPU لتسريع القفز للأمام
                    dec.releaseOutputBuffer(outIdx, false)
                    curPtsUs = info.presentationTimeUs
                    if (isEos) {
                        outputDone = true
                        break
                    }
                }
            }
        }
        return renderedNew
    }

    private fun awaitFrame(): Boolean {
        frameLock.withLock {
            if (!frameAvailable) {
                try { frameCond.await(250, TimeUnit.MILLISECONDS) } catch (_: InterruptedException) { return false }
            }
            if (!frameAvailable) return false
            frameAvailable = false
            return true
        }
    }

    fun release() {
        isValid = false
        try { decoder?.stop(); decoder?.release() } catch (_: Exception) {}
        decoder = null
        try { extractor.release() } catch (_: Exception) {}
        try { surface.release() } catch (_: Exception) {}
        try { surfaceTexture.release() } catch (_: Exception) {}
        try { cbThread.quitSafely() } catch (_: Exception) {}
    }
}
