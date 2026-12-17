package com.xcode.motion.nativeapp

import android.graphics.Bitmap
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

enum class ClipType { IMAGE, VIDEO, TEXT, AUDIO }

data class AspectRatio(val label: String, val w: Int, val h: Int)

data class KeyScript(
    val id: String = "ks_" + UUID.randomUUID().toString().take(6),
    var name: String = "سكريبت جديد",
    var code: String = "",
    var enabled: Boolean = true
)

data class Clip(
    val id: String = "c_" + UUID.randomUUID().toString().take(8),
    var num: Int = 1,
    var name: String = "طبقة",
    val type: ClipType,
    var track: Int = 0,
    var start: Float = 0f,
    var dur: Float = 5f,
    var offset: Float = 0f,
    var x: Float = 0.5f,          // موضع أفقي نسبي 0..1
    var y: Float = 0.5f,          // موضع عمودي نسبي 0..1
    var scale: Float = 1f,
    var rot: Float = 0f,
    var opacity: Float = 1f,
    var color: Int = Color.WHITE,
    var text: String = "",
    var fontSize: Float = 52f,
    var volume: Float = 1f,
    var speed: Float = 1f,
    var uriString: String = "",
    var customCode: String = "",
    var propsJson: String = "{}",
    var isVault: Boolean = false,
    var lw: Int = 0,
    var lh: Int = 0,
    var bitmap: Bitmap? = null,
    var player: MediaPlayer? = null,
    var retriever: MediaMetadataRetriever? = null
)

class ProjectState {
    val ratios = listOf(
        AspectRatio("16:9", 1920, 1080),
        AspectRatio("9:16", 1080, 1920),
        AspectRatio("1:1", 1080, 1080)
    )
    var ratioIdx: Int = 0
    val currentRatio: AspectRatio get() = ratios[ratioIdx % ratios.size]

    val clips = mutableListOf<Clip>()
    val scripts = mutableListOf<KeyScript>()
    var duration: Float = 20f
    var time: Float = 0f
    var selectedId: String? = null
    var playing: Boolean = false
    var pxPerSec: Float = 90f

    fun nextNum(): Int = (clips.maxOfOrNull { it.num } ?: 0) + 1

    fun selectedClip(): Clip? = clips.firstOrNull { it.id == selectedId }

    fun recomputeDuration() {
        val maxEnd = clips.maxOfOrNull { it.start + it.dur } ?: 0f
        duration = maxOf(15f, maxEnd + 3f)
    }

    fun findFreeTrack(startSec: Float, durSec: Float): Int {
        val endSec = startSec + durSec
        for (tr in 0..32) {
            val clash = clips.any { c ->
                c.track == tr && !(endSec <= c.start + 0.02f || startSec >= c.start + c.dur - 0.02f)
            }
            if (!clash) return tr
        }
        return clips.size
    }

    fun buildProjectMap(): String {
        val r = currentRatio
        val sb = StringBuilder()
        sb.append("=== XMOTION NATIVE PROJECT MAP ===\n")
        sb.append("Canvas: ${r.w}x${r.h} (${r.label}) | Playhead: ${String.format("%.2f", time)}s | TotalDur: ${String.format("%.2f", duration)}s | Clips: ${clips.size}\n")
        sb.append("### Layers:\n")
        clips.sortedBy { it.track }.forEach { c ->
            val px = (c.x * r.w).toInt()
            val py = (c.y * r.h).toInt()
            sb.append("#${c.num} | ${c.name} | ${c.type.name} | pos=($px,$py) norm=(${String.format("%.2f", c.x)},${String.format("%.2f", c.y)}) | scale=${String.format("%.2f", c.scale)} rot=${c.rot.toInt()} op=${String.format("%.2f", c.opacity)} | t=${String.format("%.2f", c.start)}s..${String.format("%.2f", c.start + c.dur)}s\n")
        }
        return sb.toString()
    }

    fun buildAiPrompt(): String {
        return """أنت مبرمج موشن غرافيك محترف لتطبيق x$ Native (مفتاح السكريبتات).
اكتب كود JavaScript نقي بدون تغليفه بـ function:
المتغيرات المتاحة: t, W, H, layer('#1'), all(), show('#1', s, e, {fadeIn, fadeOut}), at(s, e, (lt, p)=>{}), M.spring, M.ease.

${buildProjectMap()}
طلبي: [اكتب فكرة الحركة هنا]"""
    }

    fun toJson(): String {
        val root = JSONObject()
        root.put("format", "x" + '$' + "_native")
        root.put("version", 2)
        root.put("ratioIdx", ratioIdx)
        root.put("duration", duration.toDouble())
        root.put("time", time.toDouble())

        val cArr = JSONArray()
        for (c in clips) {
            val o = JSONObject()
            o.put("id", c.id)
            o.put("num", c.num)
            o.put("name", c.name)
            o.put("type", c.type.name)
            o.put("track", c.track)
            o.put("start", c.start.toDouble())
            o.put("dur", c.dur.toDouble())
            o.put("offset", c.offset.toDouble())
            o.put("x", c.x.toDouble())
            o.put("y", c.y.toDouble())
            o.put("scale", c.scale.toDouble())
            o.put("rot", c.rot.toDouble())
            o.put("opacity", c.opacity.toDouble())
            o.put("color", c.color)
            o.put("text", c.text)
            o.put("fontSize", c.fontSize.toDouble())
            o.put("volume", c.volume.toDouble())
            o.put("speed", c.speed.toDouble())
            o.put("uriString", c.uriString)
            cArr.put(o)
        }
        root.put("clips", cArr)

        val sArr = JSONArray()
        for (s in scripts) {
            val o = JSONObject()
            o.put("id", s.id)
            o.put("name", s.name)
            o.put("code", s.code)
            o.put("enabled", s.enabled)
            sArr.put(o)
        }
        root.put("keyScripts", sArr)
        return root.toString()
    }

    fun loadFromJson(raw: String) {
        val root = JSONObject(raw)
        ratioIdx = root.optInt("ratioIdx", 0)
        duration = root.optDouble("duration", 20.0).toFloat()
        time = root.optDouble("time", 0.0).toFloat()

        clips.forEach {
            try { it.player?.release() } catch (_: Exception) {}
            try { it.retriever?.release() } catch (_: Exception) {}
        }
        clips.clear()
        val cArr = root.optJSONArray("clips") ?: JSONArray()
        for (i in 0 until cArr.length()) {
            val o = cArr.getJSONObject(i)
            val type = try { ClipType.valueOf(o.optString("type", "TEXT")) } catch (_: Exception) { ClipType.TEXT }
            clips.add(
                Clip(
                    id = o.optString("id", "c_$i"),
                    num = o.optInt("num", i + 1),
                    name = o.optString("name", "طبقة"),
                    type = type,
                    track = o.optInt("track", i),
                    start = o.optDouble("start", 0.0).toFloat(),
                    dur = o.optDouble("dur", 5.0).toFloat(),
                    offset = o.optDouble("offset", 0.0).toFloat(),
                    x = o.optDouble("x", 0.5).toFloat(),
                    y = o.optDouble("y", 0.5).toFloat(),
                    scale = o.optDouble("scale", 1.0).toFloat(),
                    rot = o.optDouble("rot", 0.0).toFloat(),
                    opacity = o.optDouble("opacity", 1.0).toFloat(),
                    color = o.optInt("color", Color.WHITE),
                    text = o.optString("text", ""),
                    fontSize = o.optDouble("fontSize", 52.0).toFloat(),
                    volume = o.optDouble("volume", 1.0).toFloat(),
                    speed = o.optDouble("speed", 1.0).toFloat(),
                    uriString = o.optString("uriString", "")
                )
            )
        }

        scripts.clear()
        val sArr = root.optJSONArray("keyScripts") ?: JSONArray()
        for (i in 0 until sArr.length()) {
            val o = sArr.getJSONObject(i)
            scripts.add(
                KeyScript(
                    id = o.optString("id", "ks_$i"),
                    name = o.optString("name", "سكريبت"),
                    code = o.optString("code", ""),
                    enabled = o.optBoolean("enabled", true)
                )
            )
        }
        recomputeDuration()
    }
}
