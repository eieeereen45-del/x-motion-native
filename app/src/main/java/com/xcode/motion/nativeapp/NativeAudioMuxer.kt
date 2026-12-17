package com.xcode.motion.nativeapp

import android.media.*
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min

object NativeAudioMuxer {

    private const val SAMPLE_RATE = 44100
    private const val CHANNELS = 2
    private const val BIT_RATE = 128_000

    fun mixAndMux(
        videoMp4: File,
        clips: List<Clip>,
        audioFiles: Map<String, File>,
        totalDurSec: Float,
        outMp4: File,
        cacheDir: File
    ): Boolean {
        val activeAudio = clips.filter { it.type == ClipType.AUDIO && audioFiles[it.id]?.exists() == true }
        if (activeAudio.isEmpty()) return false

        val tempM4a = File(cacheDir, "tmp_mix_${System.currentTimeMillis()}.m4a")
        return try {
            val totalFrames = (totalDurSec * SAMPLE_RATE).toInt().coerceAtLeast(SAMPLE_RATE)
            val mixBuf = FloatArray(totalFrames * CHANNELS)
            var anyMixed = false

            for (c in activeAudio) {
                val f = audioFiles[c.id] ?: continue
                val pcm = decodeToStereo44k(f, c.offset.coerceAtLeast(0f), c.dur.coerceAtLeast(0.1f)) ?: continue
                val startFrame = (c.start.coerceAtLeast(0f) * SAMPLE_RATE).toInt()
                val vol = c.volume.coerceIn(0f, 2f)
                val maxSamples = min(pcm.size, (totalFrames - startFrame) * CHANNELS)
                if (maxSamples > 0) {
                    val dstOff = startFrame * CHANNELS
                    for (i in 0 until maxSamples) {
                        mixBuf[dstOff + i] += pcm[i] * vol
                    }
                    anyMixed = true
                }
            }

            if (!anyMixed) return false

            val pcm16 = ShortArray(mixBuf.size) { i ->
                mixBuf[i].coerceIn(-32767f, 32767f).toInt().toShort()
            }

            if (!encodePcmToAac(pcm16, tempM4a)) return false
            muxVideoAndAudio(videoMp4, tempM4a, outMp4)
        } catch (_: Throwable) {
            false
        } finally {
            tempM4a.delete()
        }
    }

    private fun decodeToStereo44k(file: File, offsetSec: Float, durSec: Float): ShortArray? {
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        try {
            extractor.setDataSource(file.absolutePath)
            var trackIdx = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) {
                    trackIdx = i
                    format = fmt
                    break
                }
            }
            if (trackIdx < 0 || format == null) return null

            extractor.selectTrack(trackIdx)
            val startUs = (offsetSec * 1_000_000f).toLong()
            val endUs = ((offsetSec + durSec) * 1_000_000f).toLong()
            if (startUs > 0L) extractor.seekTo(startUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC)

            val mime = format.getString(MediaFormat.KEY_MIME) ?: return null
            var srcRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            var srcCh = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)

            val dec = MediaCodec.createDecoderByType(mime)
            decoder = dec
            dec.configure(format, null, null, 0)
            dec.start()

            val info = MediaCodec.BufferInfo()
            val outChunks = ArrayList<ShortArray>()
            var totalOut = 0
            var inputDone = false
            var outputDone = false

            while (!outputDone) {
                if (!inputDone) {
                    val inIdx = dec.dequeueInputBuffer(5_000L)
                    if (inIdx >= 0) {
                        val buf = dec.getInputBuffer(inIdx)!!
                        val sz = extractor.readSampleData(buf, 0)
                        val pts = extractor.sampleTime
                        if (sz < 0 || pts > endUs) {
                            dec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            dec.queueInputBuffer(inIdx, 0, sz, pts, 0)
                            extractor.advance()
                        }
                    }
                }

                val outIdx = dec.dequeueOutputBuffer(info, 5_000L)
                when {
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        val of = dec.outputFormat
                        if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) srcRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                        if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) srcCh = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                    }
                    outIdx >= 0 -> {
                        val buf = dec.getOutputBuffer(outIdx)
                        if (buf != null && info.size > 0 && info.presentationTimeUs >= startUs - 50_000L) {
                            buf.position(info.offset)
                            buf.limit(info.offset + info.size)
                            val sb = buf.slice().order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                            val chunk = ShortArray(sb.remaining())
                            sb.get(chunk)
                            val resampled = resampleToStereo44k(chunk, srcRate, srcCh)
                            outChunks.add(resampled)
                            totalOut += resampled.size
                        }
                        dec.releaseOutputBuffer(outIdx, false)
                        if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true
                    }
                }
            }

            val merged = ShortArray(totalOut)
            var pos = 0
            for (ch in outChunks) {
                System.arraycopy(ch, 0, merged, pos, ch.size)
                pos += ch.size
            }
            return merged
        } catch (_: Throwable) {
            return null
        } finally {
            try { decoder?.stop(); decoder?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }
    }

    private fun resampleToStereo44k(src: ShortArray, srcRate: Int, srcCh: Int): ShortArray {
        val ch = srcCh.coerceAtLeast(1)
        val srcFrames = src.size / ch
        if (srcFrames <= 0) return ShortArray(0)
        if (srcRate == SAMPLE_RATE && ch == CHANNELS) return src

        val ratio = srcRate.toDouble() / SAMPLE_RATE.toDouble()
        val dstFrames = (srcFrames / ratio).toInt().coerceAtLeast(1)
        val out = ShortArray(dstFrames * CHANNELS)
        for (i in 0 until dstFrames) {
            val fIdx = (i * ratio).toInt().coerceIn(0, srcFrames - 1)
            val base = fIdx * ch
            val l = src[base]
            val r = if (ch >= 2) src[base + 1] else l
            out[i * 2] = l
            out[i * 2 + 1] = r
        }
        return out
    }

    private fun encodePcmToAac(pcm: ShortArray, outM4a: File): Boolean {
        var encoder: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var muxerStarted = false
        try {
            val fmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, SAMPLE_RATE, CHANNELS).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, BIT_RATE)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
            }
            val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            encoder = enc
            enc.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            enc.start()

            val mx = MediaMuxer(outM4a.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = mx
            var trackIdx = -1
            val info = MediaCodec.BufferInfo()

            var sampleIdx = 0
            var inputDone = false
            var outputDone = false
            val totalSamples = pcm.size

            while (!outputDone) {
                if (!inputDone) {
                    val inIdx = enc.dequeueInputBuffer(5_000L)
                    if (inIdx >= 0) {
                        val buf = enc.getInputBuffer(inIdx)!!
                        buf.clear()
                        if (sampleIdx >= totalSamples) {
                            enc.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            val maxShorts = min(buf.capacity() / 2, totalSamples - sampleIdx)
                            val ptsUs = ((sampleIdx / CHANNELS).toLong() * 1_000_000L) / SAMPLE_RATE
                            buf.order(ByteOrder.LITTLE_ENDIAN)
                            for (k in 0 until maxShorts) buf.putShort(pcm[sampleIdx + k])
                            sampleIdx += maxShorts
                            enc.queueInputBuffer(inIdx, 0, maxShorts * 2, ptsUs, 0)
                        }
                    }
                }

                val outIdx = enc.dequeueOutputBuffer(info, 5_000L)
                when {
                    outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        trackIdx = mx.addTrack(enc.outputFormat)
                        mx.start()
                        muxerStarted = true
                    }
                    outIdx >= 0 -> {
                        val buf = enc.getOutputBuffer(outIdx)
                        if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0
                        if (info.size > 0 && muxerStarted && buf != null) {
                            buf.position(info.offset)
                            buf.limit(info.offset + info.size)
                            mx.writeSampleData(trackIdx, buf, info)
                        }
                        enc.releaseOutputBuffer(outIdx, false)
                        if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true
                    }
                }
            }
            return muxerStarted
        } catch (_: Throwable) {
            return false
        } finally {
            try { encoder?.stop(); encoder?.release() } catch (_: Exception) {}
            try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
        }
    }

    private fun muxVideoAndAudio(videoMp4: File, audioM4a: File, outMp4: File): Boolean {
        val vExt = MediaExtractor()
        val aExt = MediaExtractor()
        var muxer: MediaMuxer? = null
        var started = false
        return try {
            vExt.setDataSource(videoMp4.absolutePath)
            aExt.setDataSource(audioM4a.absolutePath)

            var vSrc = -1
            for (i in 0 until vExt.trackCount) {
                if ((vExt.getTrackFormat(i).getString(MediaFormat.KEY_MIME) ?: "").startsWith("video/")) { vSrc = i; break }
            }
            var aSrc = -1
            for (i in 0 until aExt.trackCount) {
                if ((aExt.getTrackFormat(i).getString(MediaFormat.KEY_MIME) ?: "").startsWith("audio/")) { aSrc = i; break }
            }
            if (vSrc < 0 || aSrc < 0) return false

            vExt.selectTrack(vSrc)
            aExt.selectTrack(aSrc)

            val mx = MediaMuxer(outMp4.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = mx
            val vDst = mx.addTrack(vExt.getTrackFormat(vSrc))
            val aDst = mx.addTrack(aExt.getTrackFormat(aSrc))
            mx.start()
            started = true

            val buf = ByteBuffer.allocate(1024 * 1024)
            val info = MediaCodec.BufferInfo()

            fun copyTrack(ext: MediaExtractor, dstTrack: Int) {
                while (true) {
                    val sz = ext.readSampleData(buf, 0)
                    if (sz < 0) break
                    info.offset = 0
                    info.size = sz
                    info.presentationTimeUs = ext.sampleTime
                    info.flags = if ((ext.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
                    mx.writeSampleData(dstTrack, buf, info)
                    ext.advance()
                }
            }

            copyTrack(vExt, vDst)
            copyTrack(aExt, aDst)
            true
        } catch (_: Throwable) {
            false
        } finally {
            try { if (started) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
            try { vExt.release() } catch (_: Exception) {}
            try { aExt.release() } catch (_: Exception) {}
        }
    }
}
