package com.xcode.motion.nativeapp

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.*
import java.io.File
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.max

class ProxyCacheEngine(private val context: Context) {

    @Volatile private var cancelled = false
    @Volatile private var workerThread: Thread? = null

    private data class QueuedFrame(val idx: Int, val t: Float, val decoded: DecodedFrame?)

    fun cancel() {
        cancelled = true
        try { workerThread?.join(400) } catch (_: Exception) {}
        workerThread = null
    }

    fun buildProxyAsync(
        sourceState: ProjectState,
        assetBitmaps: Map<String, Bitmap>,
        onProgress: (Float) -> Unit,
        onReady: (File) -> Unit,
        onCancelled: () -> Unit
    ) {
        cancel()
        cancelled = false

        // أخذ نسخة آمنة من حالة المشروع لمنع أي تضارب مع خيط الواجهة
        val snapState = ProjectState().apply {
            ratioIdx = sourceState.ratioIdx
            duration = sourceState.duration
            clips.addAll(sourceState.clips.map { it.copy() })
            scripts.addAll(sourceState.scripts.map { it.copy() })
        }
        val bmpSnap = HashMap(assetBitmaps)

        val t = Thread {
            var encoder: MediaCodec? = null
            var muxer: MediaMuxer? = null
            var inputSurface: android.view.Surface? = null
            var muxerStarted = false
            val tmpFile = File(context.cacheDir, "xm_proxy_tmp_${System.currentTimeMillis()}.mp4")
            val finalFile = File(context.cacheDir, "xm_proxy_ready.mp4")

            try {
                val fps = 30
                val targetShort = 480
                val bitrate = 2_800_000

                val r = snapState.currentRatio
                val scale = targetShort.toFloat() / minOf(r.w, r.h).toFloat()
                val outW = ((r.w * scale).toInt()) and 1.inv()
                val outH = ((r.h * scale).toInt()) and 1.inv()

                val totalDur = max(1f, snapState.clips.maxOfOrNull { it.start + it.dur } ?: snapState.duration.coerceAtMost(15f))
                val totalFrames = ceil(totalDur * fps).toInt().coerceAtLeast(1)
                val frameDurUs = 1_000_000L / fps

                val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH).apply {
                    setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                    setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
                    setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                    // إطار مفتاحي كل ثانية لجعل السحب والتقديم فورياً
                    setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
                }

                val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
                encoder = enc
                enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                val surf = enc.createInputSurface()
                inputSurface = surf
                enc.start()

                val mx = MediaMuxer(tmpFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
                muxer = mx
                var trackIndex = -1
                val info = MediaCodec.BufferInfo()
                var outFrameIdx = 0L
                var useHwCanvas = true

                fun drain(eos: Boolean) {
                    if (eos) enc.signalEndOfInputStream()
                    while (true) {
                        val outIdx = enc.dequeueOutputBuffer(info, if (eos) 10_000L else 0L)
                        when {
                            outIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> if (!eos) return
                            outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                                trackIndex = mx.addTrack(enc.outputFormat)
                                mx.start()
                                muxerStarted = true
                            }
                            outIdx >= 0 -> {
                                val buf = enc.getOutputBuffer(outIdx)
                                if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0
                                if (info.size > 0 && muxerStarted && buf != null) {
                                    buf.position(info.offset)
                                    buf.limit(info.offset + info.size)
                                    info.presentationTimeUs = outFrameIdx * frameDurUs
                                    mx.writeSampleData(trackIndex, buf, info)
                                    outFrameIdx++
                                }
                                enc.releaseOutputBuffer(outIdx, false)
                                if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return
                            }
                        }
                    }
                }

                val hasScripts = snapState.scripts.any { it.enabled && it.code.isNotBlank() } ||
                        snapState.clips.any { it.customCode.isNotBlank() }
                val replayer = SkiaCommandReplayer()
                val queue = ArrayBlockingQueue<QueuedFrame>(3)
                var producer: Thread? = null

                if (hasScripts) {
                    val baseClipsJson = QuickJsCanvasEngine.buildClipsJson(snapState, outW, outH)
                    producer = Thread {
                        val qjs = QuickJsCanvasEngine()
                        try {
                            val szObj = org.json.JSONObject()
                            for ((k, bmp) in bmpSnap) {
                                if (!bmp.isRecycled) szObj.put(k, org.json.JSONArray().put(bmp.width).put(bmp.height))
                            }
                            qjs.ensureLoaded(snapState.scripts, snapState.clips, szObj.toString())
                            for (f in 0 until totalFrames) {
                                if (cancelled) break
                                val curT = f.toFloat() / fps.toFloat()
                                val dec = qjs.evaluateFrame(curT, outW, outH, baseClipsJson)
                                while (!cancelled && !queue.offer(QueuedFrame(f, curT, dec), 40, TimeUnit.MILLISECONDS)) {}
                            }
                        } finally {
                            qjs.close()
                        }
                    }.apply {
                        priority = Thread.NORM_PRIORITY - 1
                        start()
                    }
                }

                for (f in 0 until totalFrames) {
                    if (cancelled) throw InterruptedException()
                    val curT = f.toFloat() / fps.toFloat()
                    val decoded = if (hasScripts) {
                        var item: QueuedFrame? = null
                        while (!cancelled && item == null) {
                            item = queue.poll(40, TimeUnit.MILLISECONDS)
                        }
                        if (cancelled) throw InterruptedException()
                        item?.decoded
                    } else null

                    val canvas: Canvas = if (useHwCanvas) {
                        try { surf.lockHardwareCanvas() }
                        catch (_: Throwable) {
                            useHwCanvas = false
                            surf.lockCanvas(null)
                        }
                    } else {
                        surf.lockCanvas(null)
                    }

                    StageRenderer.render(canvas, outW, outH, snapState, curT, forExport = true, overrides = decoded?.overrides)
                    if (decoded != null) {
                        replayer.replay(canvas, decoded, bmpSnap)
                    }
                    surf.unlockCanvasAndPost(canvas)
                    drain(false)

                    if (f % 8 == 0 || f == totalFrames - 1) {
                        onProgress((f + 1).toFloat() / totalFrames.toFloat())
                    }
                }

                producer?.join(1500)
                drain(true)
                try { enc.stop(); enc.release() } catch (_: Exception) {}
                encoder = null
                try { surf.release() } catch (_: Exception) {}
                inputSurface = null
                try { if (muxerStarted) mx.stop(); mx.release() } catch (_: Exception) {}
                muxer = null

                if (cancelled) {
                    tmpFile.delete()
                    onCancelled()
                    return@Thread
                }

                if (finalFile.exists()) finalFile.delete()
                tmpFile.renameTo(finalFile)
                onProgress(1f)
                onReady(finalFile)
            } catch (_: Throwable) {
                try { encoder?.stop(); encoder?.release() } catch (_: Exception) {}
                try { inputSurface?.release() } catch (_: Exception) {}
                try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
                tmpFile.delete()
                onCancelled()
            }
        }.apply {
            priority = Thread.NORM_PRIORITY - 1
            start()
        }
        workerThread = t
    }
}
