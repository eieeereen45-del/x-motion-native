package com.xcode.motion.nativeapp

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.*
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.view.Surface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

class NativeExportEngine(private val context: Context) {

    @Volatile private var cancelled = false

    private data class QueuedFrame(val idx: Int, val t: Float, val decoded: DecodedFrame?)

    fun cancel() {
        cancelled = true
    }

    private fun createBestHardwareEncoder(mime: String, outW: Int, outH: Int): MediaCodec {
        try {
            val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
            for (info in list.codecInfos) {
                if (!info.isEncoder) continue
                val supportsMime = info.supportedTypes.any { it.equals(mime, ignoreCase = true) }
                if (!supportsMime) continue
                val isHw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    info.isHardwareAccelerated && !info.isSoftwareOnly
                } else {
                    val n = info.name.lowercase()
                    !n.startsWith("omx.google.") && !n.startsWith("c2.android.") && !n.contains(".sw.")
                }
                if (!isHw) continue
                val caps = try { info.getCapabilitiesForType(mime) } catch (_: Throwable) { null } ?: continue
                val supportsSurface = caps.colorFormats.contains(MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                val vc = caps.videoCapabilities
                val supportsSize = vc == null || vc.isSizeSupported(outW, outH)
                if (supportsSurface && supportsSize) {
                    return MediaCodec.createByCodecName(info.name)
                }
            }
        } catch (_: Throwable) {}
        return MediaCodec.createEncoderByType(mime)
    }

    fun exportMp4(
        state: ProjectState,
        fps: Int,
        targetShort: Int,
        bitrate: Int,
        assetBitmaps: Map<String, Bitmap> = emptyMap(),
        audioFiles: Map<String, File> = emptyMap(),
        videoFiles: Map<String, File> = emptyMap(),
        onProgress: (pct: Int, fpsSpeed: Int, etaSec: Int) -> Unit,
        onDone: (String) -> Unit,
        onError: (String) -> Unit
    ) {
        cancelled = false

        val snapState = ProjectState().apply {
            ratioIdx = state.ratioIdx
            duration = state.duration
            clips.addAll(state.clips.map { it.copy() })
            scripts.addAll(state.scripts.map { it.copy() })
        }
        val bmpSnap = HashMap(assetBitmaps)
        val audSnap = HashMap(audioFiles)
        val vidSnap = HashMap(videoFiles)

        Thread {
            var encoder: MediaCodec? = null
            var muxer: MediaMuxer? = null
            var inputSurface: Surface? = null
            var compositor: GlExportCompositor? = null
            var muxerStarted = false

            val fileName = "x_native_${targetShort}p_${fps}fps_${System.currentTimeMillis()}.mp4"
            val tempFile = File(context.cacheDir, "tmp_$fileName")

            try {
                val r = snapState.currentRatio
                val scale = targetShort.toFloat() / minOf(r.w, r.h).toFloat()
                val outW = ((r.w * scale).toInt()) and 1.inv()
                val outH = ((r.h * scale).toInt()) and 1.inv()

                val clipsEnd = snapState.clips.maxOfOrNull { it.start + it.dur } ?: 0f
                val totalDur = max(1f, if (clipsEnd > 0.5f) clipsEnd else snapState.duration)
                val totalFrames = ceil(totalDur * fps).toInt().coerceAtLeast(1)
                val frameDurUs = 1_000_000L / fps

                val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH).apply {
                    setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                    setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
                    setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                    setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
                }

                val enc = createBestHardwareEncoder(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH)
                encoder = enc
                enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                val surf = enc.createInputSurface()
                inputSurface = surf
                enc.start()

                val mx = MediaMuxer(tempFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
                muxer = mx
                var trackIdx = -1
                val info = MediaCodec.BufferInfo()
                var outFrameIdx = 0L

                fun drain(eos: Boolean) {
                    if (eos) enc.signalEndOfInputStream()
                    var emptyRetries = 0
                    while (true) {
                        val outIdx = enc.dequeueOutputBuffer(info, if (eos) 10_000L else 0L)
                        when {
                            outIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                                if (!eos) return
                                if (++emptyRetries > 80) return
                            }
                            outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                                trackIdx = mx.addTrack(enc.outputFormat)
                                mx.start()
                                muxerStarted = true
                            }
                            outIdx >= 0 -> {
                                emptyRetries = 0
                                val buf = enc.getOutputBuffer(outIdx)
                                if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0
                                if (info.size > 0 && muxerStarted && buf != null) {
                                    buf.position(info.offset)
                                    buf.limit(info.offset + info.size)
                                    info.presentationTimeUs = outFrameIdx * frameDurUs
                                    mx.writeSampleData(trackIdx, buf, info)
                                    outFrameIdx++
                                }
                                enc.releaseOutputBuffer(outIdx, false)
                                if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return
                            }
                        }
                    }
                }

                val hasRealVideos = snapState.clips.any { it.type == ClipType.VIDEO && vidSnap[it.id]?.exists() == true }
                val activeCompositor = if (hasRealVideos) GlExportCompositor(surf, outW, outH) else null
                compositor = activeCompositor

                val hasScripts = snapState.scripts.any { it.enabled && it.code.isNotBlank() } ||
                        snapState.clips.any { it.customCode.isNotBlank() }
                val replayer = SkiaCommandReplayer()
                val queue = ArrayBlockingQueue<QueuedFrame>(4)
                var producerThread: Thread? = null

                if (hasScripts) {
                    val baseClipsJson = QuickJsCanvasEngine.buildClipsJson(snapState, outW, outH)
                    producerThread = Thread {
                        val qjs = QuickJsCanvasEngine()
                        try {
                            val szObj = JSONObject()
                            for ((k, bmp) in bmpSnap) {
                                if (!bmp.isRecycled) szObj.put(k, JSONArray().put(bmp.width).put(bmp.height))
                            }
                            qjs.ensureLoaded(snapState.scripts, snapState.clips, szObj.toString())
                            for (f in 0 until totalFrames) {
                                if (cancelled) break
                                val curT = f.toFloat() / fps.toFloat()
                                val dec = qjs.evaluateFrame(curT, outW, outH, baseClipsJson)
                                while (!cancelled && !queue.offer(QueuedFrame(f, curT, dec), 30, TimeUnit.MILLISECONDS)) {}
                            }
                        } finally {
                            qjs.close()
                        }
                    }.apply {
                        priority = Thread.MAX_PRIORITY - 1
                        start()
                    }
                }

                var useHwCanvas = true
                val t0 = System.nanoTime()

                for (f in 0 until totalFrames) {
                    if (cancelled) throw InterruptedException("تم إلغاء التصدير")
                    val curT = f.toFloat() / fps.toFloat()

                    val decoded = if (hasScripts) {
                        var item: QueuedFrame? = null
                        while (!cancelled && item == null) {
                            item = queue.poll(30, TimeUnit.MILLISECONDS)
                        }
                        if (cancelled) throw InterruptedException("تم إلغاء التصدير")
                        item?.decoded
                    } else null

                    if (activeCompositor != null) {
                        // مسار مركّب GPU بترتيب Z-Order دقيق بين الفيديو والصور والنصوص والسكريبتات
                        val ovMap = decoded?.overrides?.associateBy { it.idx }
                        val visibleOrder = snapState.clips.mapIndexedNotNull { idx, c ->
                            if (c.type == ClipType.AUDIO) return@mapIndexedNotNull null
                            val ov = ovMap?.get(idx)
                            val st = if (ov != null && ov.start >= 0f) ov.start else c.start
                            val du = if (ov != null && ov.dur > 0f) ov.dur else c.dur
                            val op = ov?.opacity ?: c.opacity
                            if (op <= 0.01f || curT < st || curT > st + du) return@mapIndexedNotNull null
                            Triple(idx, c, ov)
                        }.sortedWith(compareBy<Triple<Int, Clip, ClipOverride?>> { it.second.track }.thenBy { it.first })

                        activeCompositor.beginFrame()
                        var overlayPassIdx = 0
                        val pendingNonVideo = HashSet<Int>()

                        fun flushNonVideo(includeScripts: Boolean) {
                            if (pendingNonVideo.isEmpty() && !includeScripts) return
                            val batch = HashSet(pendingNonVideo)
                            pendingNonVideo.clear()
                            activeCompositor.drawOverlayPass(overlayPassIdx++) { ovCanvas ->
                                if (batch.isNotEmpty()) {
                                    StageRenderer.render(
                                        ovCanvas, outW, outH, snapState, curT,
                                        forExport = true, overrides = decoded?.overrides,
                                        transparentBg = true, skipVideoClips = true,
                                        allowedClipIndices = batch
                                    )
                                }
                                if (includeScripts && decoded != null) {
                                    replayer.replay(ovCanvas, decoded, bmpSnap)
                                }
                            }
                        }

                        for ((idx, c, ov) in visibleOrder) {
                            val vf = if (c.type == ClipType.VIDEO) vidSnap[c.id] else null
                            if (vf != null && vf.exists()) {
                                flushNonVideo(includeScripts = false)
                                val st = if (ov != null && ov.start >= 0f) ov.start else c.start
                                val op = ov?.opacity ?: c.opacity
                                val localSec = ((curT - st) * c.speed.coerceIn(0.25f, 4f) + c.offset).coerceAtLeast(0f)
                                activeCompositor.drawVideoLayer(
                                    GlExportCompositor.VideoDrawLayer(
                                        clipId = c.id,
                                        file = vf,
                                        localPtsUs = (localSec * 1_000_000f).toLong(),
                                        xNorm = ov?.x ?: c.x,
                                        yNorm = ov?.y ?: c.y,
                                        scale = ov?.scale ?: c.scale,
                                        rotDeg = ov?.rot ?: c.rot,
                                        opacity = op
                                    ),
                                    f * frameDurUs
                                )
                            } else {
                                pendingNonVideo.add(idx)
                            }
                        }
                        flushNonVideo(includeScripts = decoded != null)
                        activeCompositor.endFrame(f * frameDurUs * 1000L)
                    } else {
                        // مسار مباشر أقصى سرعة (>70fps) للمشاريع بدون فيديو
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
                        if (decoded != null) replayer.replay(canvas, decoded, bmpSnap)
                        surf.unlockCanvasAndPost(canvas)
                    }

                    drain(false)

                    if (f % 6 == 0 || f == totalFrames - 1) {
                        val elapsedSec = max(0.05, (System.nanoTime() - t0) / 1_000_000_000.0)
                        val curFps = ((f + 1) / elapsedSec).roundToInt().coerceAtLeast(1)
                        val remSec = ((totalFrames - (f + 1)) / curFps.toDouble()).roundToInt()
                        val pct = (((f + 1).toFloat() / totalFrames.toFloat()) * 95f).toInt().coerceIn(1, 95)
                        onProgress(pct, curFps, remSec)
                    }
                }

                producerThread?.join(2000)
                drain(true)

                try { compositor?.release() } catch (_: Exception) {}
                compositor = null
                try { enc.stop(); enc.release() } catch (_: Exception) {}
                encoder = null
                try { surf.release() } catch (_: Exception) {}
                inputSurface = null
                try { if (muxerStarted) mx.stop(); mx.release() } catch (_: Exception) {}
                muxer = null

                var finalFile = tempFile
                val muxedFile = File(context.cacheDir, "mux_$fileName")
                if (audSnap.isNotEmpty() && snapState.clips.any { it.type == ClipType.AUDIO }) {
                    onProgress(97, fps, 1)
                    if (NativeAudioMuxer.mixAndMux(tempFile, snapState.clips, audSnap, totalDur, muxedFile, context.cacheDir)) {
                        finalFile = muxedFile
                    }
                }

                val savedPath = publishToGallery(finalFile, fileName)
                tempFile.delete()
                if (muxedFile.exists()) muxedFile.delete()
                onProgress(100, fps, 0)
                onDone(savedPath)
            } catch (e: InterruptedException) {
                try { compositor?.release() } catch (_: Exception) {}
                try { encoder?.stop(); encoder?.release() } catch (_: Exception) {}
                try { inputSurface?.release() } catch (_: Exception) {}
                try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
                tempFile.delete()
                onError("تم إلغاء التصدير")
            } catch (e: Throwable) {
                try { compositor?.release() } catch (_: Exception) {}
                try { encoder?.stop(); encoder?.release() } catch (_: Exception) {}
                try { inputSurface?.release() } catch (_: Exception) {}
                try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
                tempFile.delete()
                onError("خطأ التصدير: ${e.message ?: e.javaClass.simpleName}")
            }
        }.apply {
            priority = Thread.MAX_PRIORITY - 1
            start()
        }
    }

    private fun publishToGallery(src: File, fileName: String): String {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Video.Media.DISPLAY_NAME, fileName)
                    put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                    put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/x_motion_exports")
                }
                val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("MediaStore null")
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(src).use { it.copyTo(out) }
                }
                "Movies/x_motion_exports/$fileName"
            } else {
                @Suppress("DEPRECATION")
                val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "x_motion_exports")
                if (!dir.exists()) dir.mkdirs()
                val dst = File(dir, fileName)
                FileInputStream(src).use { inp -> FileOutputStream(dst).use { out -> inp.copyTo(out) } }
                dst.absolutePath
            }
        } catch (_: Throwable) {
            val fallback = File(context.getExternalFilesDir(Environment.DIRECTORY_MOVIES), fileName)
            fallback.parentFile?.mkdirs()
            src.copyTo(fallback, overwrite = true)
            fallback.absolutePath
        }
    }
}
