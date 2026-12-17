package com.xcode.motion.nativeapp

import android.content.ContentValues
import android.content.Context
import android.graphics.Canvas
import android.media.*
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.FileInputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.max

class NativeExportEngine(private val context: Context) {
    @Volatile
    private var cancelled = false

    fun cancel() { cancelled = true }

    private data class QueuedFrame(val idx: Int, val t: Float, val decoded: DecodedFrame?)

    fun exportMp4(
        state: ProjectState,
        fps: Int,
        targetShort: Int,
        bitrate: Int,
        assetBitmaps: Map<String, android.graphics.Bitmap> = emptyMap(),
        audioFiles: Map<String, File> = emptyMap(),
        onProgress: (percent: Int, speedFps: Int, remSec: Int) -> Unit,
        onDone: (savedLabel: String) -> Unit,
        onError: (String) -> Unit
    ) {
        cancelled = false
        Thread {
            var encoder: MediaCodec? = null
            var muxer: MediaMuxer? = null
            var inputSurface: android.view.Surface? = null
            var muxerStarted = false
            val fileName = "x_native_${targetShort}p_${fps}fps_${System.currentTimeMillis()}.mp4"
            val tempFile = File(context.cacheDir, fileName)

            try {
                val r = state.currentRatio
                val scale = targetShort.toFloat() / minOf(r.w, r.h).toFloat()
                val outW = ((r.w * scale).toInt()) and 1.inv()
                val outH = ((r.h * scale).toInt()) and 1.inv()

                val totalDur = max(1f, state.clips.maxOfOrNull { it.start + it.dur } ?: 5f)
                val totalFrames = ceil(totalDur * fps).toInt()
                val frameDurUs = 1_000_000L / fps

                val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH).apply {
                    setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                    setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
                    setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                    setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
                }

                val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
                encoder = enc
                enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                val surf = enc.createInputSurface()
                inputSurface = surf
                enc.start()

                val mx = MediaMuxer(tempFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
                muxer = mx
                var trackIndex = -1
                val info = MediaCodec.BufferInfo()
                var outFrameIdx = 0L
                var useHwCanvas = true

                fun drain(eos: Boolean) {
                    if (eos) enc.signalEndOfInputStream()
                    while (true) {
                        val outIdx = enc.dequeueOutputBuffer(info, if (eos) 12_000L else 0L)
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

                val hasScripts = state.scripts.any { it.enabled && it.code.isNotBlank() } || state.clips.any { it.customCode.isNotBlank() }
                val replayer = SkiaCommandReplayer()
                val queue = ArrayBlockingQueue<QueuedFrame>(3)
                var producerThread: Thread? = null

                // خيط الإنتاج المتوازي (QuickJS Producer) يعمل بالتوازي التام مع خيط التشفير العتادي
                if (hasScripts) {
                    val scriptsSnap = state.scripts.map { it.copy() }
                    val clipsSnap = state.clips.map { it.copy() }
                    val baseClipsJson = QuickJsCanvasEngine.buildClipsJson(state, outW, outH)
                    producerThread = Thread {
                        val qjs = QuickJsCanvasEngine()
                        try {
                            val szObj = org.json.JSONObject()
                            for ((k, bmp) in assetBitmaps) {
                                if (!bmp.isRecycled) szObj.put(k, org.json.JSONArray().put(bmp.width).put(bmp.height))
                            }
                            qjs.ensureLoaded(scriptsSnap, clipsSnap, szObj.toString())
                            for (f in 0 until totalFrames) {
                                if (cancelled) break
                                val curT = f.toFloat() / fps.toFloat()
                                val dec = qjs.evaluateFrame(curT, outW, outH, baseClipsJson)
                                while (!cancelled && !queue.offer(QueuedFrame(f, curT, dec), 50, TimeUnit.MILLISECONDS)) {}
                            }
                        } finally {
                            qjs.close()
                        }
                    }.also { it.start() }
                }

                val t0 = System.nanoTime()
                for (f in 0 until totalFrames) {
                    if (cancelled) throw IllegalStateException("تم إلغاء التصدير")
                    val curT = f.toFloat() / fps.toFloat()
                    val decoded = if (hasScripts) {
                        var item: QueuedFrame? = null
                        while (!cancelled && item == null) {
                            item = queue.poll(50, TimeUnit.MILLISECONDS)
                        }
                        if (cancelled) throw IllegalStateException("تم إلغاء التصدير")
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

                    StageRenderer.render(canvas, outW, outH, state, curT, forExport = true, overrides = decoded?.overrides)
                    if (decoded != null) {
                        replayer.replay(canvas, decoded, assetBitmaps)
                    }
                    surf.unlockCanvasAndPost(canvas)
                    drain(false)

                    if (f % 10 == 0 || f == totalFrames - 1) {
                        val elapsedSec = max(0.05f, (System.nanoTime() - t0) / 1_000_000_000f)
                        val spd = ((f + 1) / elapsedSec).toInt()
                        val rem = max(0, ((totalFrames - f) / max(1, spd)))
                        val pct = ((f + 1) * 96) / totalFrames
                        onProgress(pct, spd, rem)
                    }
                }

                producerThread?.join(2000)
                drain(true)
                try { enc.stop(); enc.release() } catch (_: Exception) {}
                encoder = null
                try { surf.release() } catch (_: Exception) {}
                inputSurface = null
                try { if (muxerStarted) mx.stop(); mx.release() } catch (_: Exception) {}
                muxer = null

                var finalFile = tempFile
                val muxedFile = File(context.cacheDir, "mux_$fileName")
                if (audioFiles.isNotEmpty() && state.clips.any { it.type == ClipType.AUDIO }) {
                    onProgress(97, fps, 1)
                    if (NativeAudioMuxer.mixAndMux(tempFile, state.clips, audioFiles, totalDur, muxedFile, context.cacheDir)) {
                        finalFile = muxedFile
                    }
                }
                val savedPath = publishToGallery(finalFile, fileName)
                if (muxedFile.exists()) muxedFile.delete()
                tempFile.delete()
                onProgress(100, fps, 0)
                onDone(savedPath)
            } catch (e: Exception) {
                try { encoder?.stop(); encoder?.release() } catch (_: Exception) {}
                try { inputSurface?.release() } catch (_: Exception) {}
                try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
                tempFile.delete()
                onError(e.message ?: "فشل التصدير العتادي")
            }
        }.start()
    }

    private fun publishToGallery(src: File, fileName: String): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/x_motion_exports")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("تعذر إنشاء ملف في المعرض")
            resolver.openOutputStream(uri)?.use { out ->
                FileInputStream(src).use { inp -> inp.copyTo(out, 65536) }
            }
            values.clear()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            return "Movies/x_motion_exports/$fileName"
        } else {
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "x_motion_exports")
            if (!dir.exists()) dir.mkdirs()
            val dest = File(dir, fileName)
            src.copyTo(dest, overwrite = true)
            MediaScannerConnection.scanFile(context, arrayOf(dest.absolutePath), arrayOf("video/mp4"), null)
            return "Download/x_motion_exports/$fileName"
        }
    }
}
