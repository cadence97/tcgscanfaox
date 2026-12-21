package expo.modules.tcgscanvision

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import androidx.camera.view.PreviewView
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Card vision for TCGScanFaox, all on the phone:
 *  - analyzeView: grabs the frame the camera preview is showing right now (no shutter,
 *    no photo file, ~20 ms) and reads it. This is the fast path for auto-scan.
 *  - analyze: same, from a saved photo (sharper; used when a card is hard to read).
 * Each look finds the card's corners (CardFinder), samples the border colour, makes an
 * art fingerprint (ArtPrint) and reads every text line with ML Kit, all in viewfinder px.
 *  - artDistance: compares a fingerprint with printings' art images to pick the printing.
 *  - CardHash + loadIndex/matchIndex: recognises the card by its whole picture against the
 *    downloaded picture database of all four games (see server/build-image-index.ts).
 */
private fun FloatArray.toDoubles(): DoubleArray = DoubleArray(size) { this[it].toDouble() }

class ScanVisionModule : Module() {
  private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
  private val pool by lazy { Executors.newFixedThreadPool(4) }
  private val artCache = ConcurrentHashMap<String, FloatArray>()
  private var crashFile: File? = null
  private var bootFile: File? = null

  override fun definition() = ModuleDefinition {
    Name("TCGScanVision")

    /** At start-up: installs the crash recorder, returns last run's crash report (if any). */
    Function("bootCheck") {
      var report: String? = null
      try {
        val ctx = appContext.reactContext?.applicationContext
        if (ctx != null) {
          val c = File(ctx.filesDir, "tcgscanfaox-last-crash.txt")
          val b = File(ctx.filesDir, "tcgscanfaox-booting")
          crashFile = c
          bootFile = b
          val prev = Thread.getDefaultUncaughtExceptionHandler()
          if (prev !is CrashSaver) Thread.setDefaultUncaughtExceptionHandler(CrashSaver(c, prev))
          if (c.exists()) {
            report = c.readText()
            c.delete()
          } else if (b.exists()) {
            report = "TCGScanFaox closed during its last start-up, without an error message (likely a native crash)."
          }
          b.writeText(System.currentTimeMillis().toString())
        }
      } catch (_: Throwable) {}
      report
    }

    Function("bootOk") {
      try { bootFile?.delete() } catch (_: Throwable) {}
      true
    }

    Function("saveCrash") { text: String ->
      try { crashFile?.writeText(text.take(8000)) } catch (_: Throwable) {}
      true
    }

    AsyncFunction("analyze") { uri: String, finderW: Double, finderH: Double ->
      analyzePhoto(uri, finderW, finderH)
    }

    AsyncFunction("analyzeView") { viewTag: Int, finderW: Double, finderH: Double ->
      analyzePreview(viewTag, finderW, finderH)
    }

    /**
     * Detail look: everything analyzeView does, plus a sharp read of the straightened card
     * (text placed exactly on the card), the Japanese / Korean / Chinese readers when the
     * card has little Latin text, and close-up region prints for telling look-alikes apart.
     */
    AsyncFunction("analyzeViewDetail") { viewTag: Int, finderW: Double, finderH: Double ->
      analyzePreview(viewTag, finderW, finderH, true)
    }

    AsyncFunction("analyzeDetail") { uri: String, finderW: Double, finderH: Double ->
      analyzePhoto(uri, finderW, finderH, true)
    }

    /** Close-up region distance from the camera card to each candidate printing's image. */
    AsyncFunction("detailDistance") { sig: List<Double>, urls: List<String> ->
      detailDistances(sig, urls)
    }

    AsyncFunction("artDistance") { sig: List<Double>, urls: List<String> ->
      artDistances(sig, urls)
    }

    /** Load (or replace) one game's picture database from a downloaded file. Returns the card count. */
    AsyncFunction("loadIndex") { game: String, path: String ->
      val f = File(path.removePrefix("file://"))
      val ix = CardIndex.load(f)
      indexes[game] = ix
      ix.count
    }

    Function("indexCounts") { indexes.mapValues { it.value.count } }

    /** Closest cards to a CardHash across the loaded games: [{ g, i, d }], best first. */
    AsyncFunction("matchIndex") { hash: List<Double>, k: Int ->
      matchAll(hash.toDoubleArray(), k)
    }
  }

  // ---------------------------------------------------------------- picture database

  private val indexes = ConcurrentHashMap<String, CardIndex>()

  /**
   * First look with the standard crop. If it isn't confident (sleeve edges, a rushed card
   * outline), look again with slightly tighter / shifted crops and keep each card's best
   * distance. Tested on simulated sleeves: 77% → 99% recognised, no wrong cards added.
   */
  private fun matchWithSecondLook(packed: DoubleArray, q: DoubleArray): List<Map<String, Any>> {
    val first = matchAll(q, 12)
    val d0 = (first.getOrNull(0)?.get("d") as? Double) ?: 9.0
    val d1 = (first.getOrNull(1)?.get("d") as? Double) ?: 9.0
    if (d0 <= 0.24 && d1 - d0 >= 0.06) return first
    val px = IntArray(packed.size) { packed[it].toInt() }
    val best = HashMap<String, Map<String, Any>>()
    fun keep(list: List<Map<String, Any>>) {
      for (m in list) {
        val key = "${m["g"]}:${m["i"]}"
        val old = best[key]
        if (old == null || (m["d"] as Double) < (old["d"] as Double)) best[key] = m
      }
    }
    keep(first)
    for (box in CardHash.RETRY_BOXES) keep(matchAll(CardHash.fromPixels(px, 126, 176, box), 12))
    return best.values.sortedBy { it["d"] as Double }.take(12)
  }

  private fun matchAll(q: DoubleArray, k: Int): List<Map<String, Any>> {
    val all = ArrayList<Map<String, Any>>()
    for ((game, ix) in indexes) {
      val r = ix.best(q, k)
      for (t in 0 until k) {
        val i = r[t * 2].toInt()
        if (i >= 0) all.add(mapOf("g" to game, "i" to i, "d" to r[t * 2 + 1]))
      }
    }
    return all.sortedBy { it["d"] as Double }.take(k)
  }

  // ---------------------------------------------------------------- frames

  /** The camera preview's current frame. Null if the view isn't there or can't be copied. */
  private fun grabPreview(viewTag: Int): Bitmap? {
    val ctx = appContext.reactContext as? ReactContext ?: return null
    var out: Bitmap? = null
    val done = CountDownLatch(1)
    Handler(Looper.getMainLooper()).post {
      try {
        val root = UIManagerHelper.getUIManagerForReactTag(ctx, viewTag)?.resolveView(viewTag)
        out = findPreview(root)?.bitmap
      } catch (_: Throwable) {
      } finally {
        done.countDown()
      }
    }
    done.await(1500, TimeUnit.MILLISECONDS)
    return out
  }

  private fun findPreview(v: View?): PreviewView? {
    if (v == null) return null
    if (v is PreviewView) return v
    if (v is ViewGroup) for (i in 0 until v.childCount) findPreview(v.getChildAt(i))?.let { return it }
    return null
  }

  private fun analyzePreview(viewTag: Int, finderW: Double, finderH: Double, detail: Boolean = false): Map<String, Any?> {
    val t0 = System.currentTimeMillis()
    val frame = grabPreview(viewTag) ?: return mapOf("grabbed" to false)
    val toFree = arrayListOf(frame)
    try {
      // the preview view is the viewfinder, so its pixels map straight onto it
      return analyzeVisible(frame, finderW, toFree, t0, detail) + ("grabbed" to true)
    } catch (e: Throwable) {
      throw CodedException("ANALYZE_FAILED", e.message ?: "Could not read the camera frame", e)
    } finally {
      toFree.forEach { if (!it.isRecycled) it.recycle() }
    }
  }

  private fun analyzePhoto(uri: String, finderW: Double, finderH: Double, detail: Boolean = false): Map<String, Any?> {
    val t0 = System.currentTimeMillis()
    val toFree = ArrayList<Bitmap>()
    try {
      val path = uri.removePrefix("file://")
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(path, bounds)
      if (bounds.outWidth <= 0 || finderW <= 0 || finderH <= 0) throw IllegalArgumentException("Unreadable photo")
      var sample = 1
      while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
      var bmp = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: throw IllegalArgumentException("Could not decode photo")
      toFree.add(bmp)
      val deg = when (ExifInterface(path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90f
        ExifInterface.ORIENTATION_ROTATE_180 -> 180f
        ExifInterface.ORIENTATION_ROTATE_270 -> 270f
        else -> 0f
      }
      if (deg != 0f) {
        bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(deg) }, true)
        toFree.add(bmp)
      }
      // the part of the photo under the viewfinder (the preview is "cover" scaled)
      val W = bmp.width
      val H = bmp.height
      val s = max(finderW / W, finderH / H)
      val vw = min(W, (finderW / s).roundToInt()).coerceAtLeast(16)
      val vh = min(H, (finderH / s).roundToInt()).coerceAtLeast(16)
      val vis = Bitmap.createBitmap(bmp, ((W - vw) / 2).coerceAtLeast(0), ((H - vh) / 2).coerceAtLeast(0), vw, vh)
      toFree.add(vis)
      return analyzeVisible(vis, finderW, toFree, t0, detail)
    } catch (e: Throwable) {
      throw CodedException("ANALYZE_FAILED", e.message ?: "Could not analyse photo", e)
    } finally {
      toFree.forEach { if (!it.isRecycled) it.recycle() }
    }
  }

  // ---------------------------------------------------------------- one look

  /** vis = exactly what the viewfinder shows. */
  private fun analyzeVisible(vis: Bitmap, finderW: Double, toFree: ArrayList<Bitmap>, t0: Long, detail: Boolean = false): Map<String, Any?> {
    val vw = vis.width
    val vh = vis.height
    val toFinder = finderW / vw

    // card corners on a small grey copy
    val sw = 240
    val sh = max(16, (vh.toDouble() * sw / vw).roundToInt())
    val small = Bitmap.createScaledBitmap(vis, sw, sh, true)
    toFree.add(small)
    val px = IntArray(sw * sh)
    small.getPixels(px, 0, sw, 0, 0, sw, sh)
    val grey = IntArray(sw * sh) { i ->
      val c = px[i]
      (Color.red(c) * 54 + Color.green(c) * 183 + Color.blue(c) * 19) shr 8
    }
    val quad = CardFinder.find(grey, sw, sh)
    val smallToFinder = finderW / sw

    // border colour, a little inside the left and right sides
    var border: List<Int>? = null
    var art: List<Double>? = null
    var whole: List<Double>? = null
    var shine: List<Double>? = null
    var hash: List<Double>? = null
    var quality: List<Double>? = null
    var matches: List<Map<String, Any>>? = null
    if (quad != null) {
      var r = 0L; var g = 0L; var b = 0L; var n = 0
      for (side in 0..1) {
        val u = if (side == 0) 0.022 else 0.978
        for (k in 0..10) {
          val v = 0.25 + 0.05 * k
          val x = bilerp(quad, u, v, 0).roundToInt()
          val y = bilerp(quad, u, v, 1).roundToInt()
          if (x in 0 until sw && y in 0 until sh) {
            val c = px[y * sw + x]
            r += Color.red(c); g += Color.green(c); b += Color.blue(c); n++
          }
        }
      }
      if (n > 0) border = listOf((r / n).toInt(), (g / n).toInt(), (b / n).toInt())
      try {
        val prints = printsFromCard(vis, quad, vw.toDouble() / sw)
        if (prints != null) {
          art = prints[0].map { it.toDouble() }
          whole = prints[1].map { it.toDouble() }
          shine = prints[2].map { it.toDouble() }
          val h = prints[3].map { it.toDouble() }
          hash = h
          quality = prints[5].toList()
          // recognise by picture right here, so it costs no extra round trip
          if (indexes.isNotEmpty()) matches = matchWithSecondLook(prints[4], h.toDoubleArray())
        }
      } catch (_: Throwable) {}
    }

    // text: read just the card (plus a margin) when we found it, else the whole view
    var ox = 0
    var oy = 0
    var ow = vw
    var oh = vh
    if (quad != null) {
      val k = vw.toDouble() / sw
      val xs = doubleArrayOf(quad[0], quad[2], quad[4], quad[6]).map { it * k }
      val ys = doubleArrayOf(quad[1], quad[3], quad[5], quad[7]).map { it * k }
      val mx = (xs.max() - xs.min()) * 0.06
      val my = (ys.max() - ys.min()) * 0.05
      ox = (xs.min() - mx).roundToInt().coerceIn(0, vw - 16)
      oy = (ys.min() - my).roundToInt().coerceIn(0, vh - 16)
      ow = ((xs.max() + mx).roundToInt() - ox).coerceIn(16, vw - ox)
      oh = ((ys.max() + my).roundToInt() - oy).coerceIn(16, vh - oy)
    }
    val ocrBmp = if (ox == 0 && oy == 0 && ow == vw && oh == vh) vis else Bitmap.createBitmap(vis, ox, oy, ow, oh).also { toFree.add(it) }
    val text = Tasks.await(recognizer.process(InputImage.fromBitmap(ocrBmp, 0)), 15, TimeUnit.SECONDS)
    val lines = ArrayList<Map<String, Any>>()
    for (block in text.textBlocks) {
      for (line in block.lines) {
        val bb = line.boundingBox ?: continue
        lines.add(
          mapOf(
            "t" to line.text,
            "x" to (ox + bb.left) * toFinder,
            "y" to (oy + bb.top) * toFinder,
            "w" to bb.width() * toFinder,
            "h" to bb.height() * toFinder
          )
        )
      }
    }
    val out = HashMap<String, Any?>()
    out["lines"] = lines
    out["card"] = quad?.let { q -> (0 until 8).map { q[it] * smallToFinder } + q[8] }
    out["border"] = border
    out["art"] = art
    out["whole"] = whole
    out["shine"] = shine
    out["hash"] = hash
    out["matches"] = matches
    out["quality"] = quality
    if (detail && quad != null) {
      try {
        out.putAll(detailLook(vis, quad, vw.toDouble() / sw))
      } catch (_: Throwable) {}
    }
    out["ms"] = System.currentTimeMillis() - t0
    return out
  }

  // ---------------------------------------------------------------- detail look

  private val jaReader by lazy { TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build()) }
  private val koReader by lazy { TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build()) }
  private val zhReader by lazy { TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build()) }

  /** Straighten the card onto a w x h canvas. */
  private fun flatten(vis: Bitmap, quad: DoubleArray, k: Double, cw: Int, ch: Int): Bitmap? {
    val src = floatArrayOf(
      (quad[0] * k).toFloat(), (quad[1] * k).toFloat(),
      (quad[2] * k).toFloat(), (quad[3] * k).toFloat(),
      (quad[4] * k).toFloat(), (quad[5] * k).toFloat(),
      (quad[6] * k).toFloat(), (quad[7] * k).toFloat()
    )
    val dst = floatArrayOf(0f, 0f, cw.toFloat(), 0f, cw.toFloat(), ch.toFloat(), 0f, ch.toFloat())
    val m = Matrix()
    if (!m.setPolyToPoly(src, 0, dst, 0, 4)) return null
    val flat = Bitmap.createBitmap(cw, ch, Bitmap.Config.ARGB_8888)
    Canvas(flat).drawBitmap(vis, m, Paint(Paint.FILTER_BITMAP_FLAG))
    return flat
  }

  private fun readLines(reader: com.google.mlkit.vision.text.TextRecognizer, bmp: Bitmap): List<Map<String, Any>> {
    val text = Tasks.await(reader.process(InputImage.fromBitmap(bmp, 0)), 15, TimeUnit.SECONDS)
    val out = ArrayList<Map<String, Any>>()
    for (block in text.textBlocks) for (line in block.lines) {
      val bb = line.boundingBox ?: continue
      out.add(
        mapOf(
          "t" to line.text,
          "u" to (bb.left + bb.width() / 2.0) / bmp.width,
          "v" to (bb.top + bb.height() / 2.0) / bmp.height,
          "rh" to bb.height().toDouble() / bmp.height
        )
      )
    }
    return out
  }

  private fun detailLook(vis: Bitmap, quad: DoubleArray, k: Double): Map<String, Any?> {
    val flat = flatten(vis, quad, k, RegionPrint.W, RegionPrint.H) ?: return emptyMap()
    try {
      val all = IntArray(RegionPrint.W * RegionPrint.H)
      flat.getPixels(all, 0, RegionPrint.W, 0, 0, RegionPrint.W, RegionPrint.H)
      val res = HashMap<String, Any?>()
      res["regions"] = RegionPrint.fromPixels(all, RegionPrint.W, RegionPrint.H).toDoubles().toList()
      // the straightened card is sharper and square-on: small print (set line, stamps) reads better
      val lines = readLines(recognizer, flat)
      res["cardLines"] = lines
      val latin = lines.sumOf { l -> (l["t"] as String).count { it.isLetter() && it.code < 0x250 } }
      // little Latin text on a card we can see: try the Asian-language readers
      val cjk = ArrayList<String>()
      if (latin < 40) {
        try { readLines(jaReader, flat).forEach { cjk.add(it["t"] as String) } } catch (_: Throwable) {}
        val kana = cjk.joinToString("").count { it.code in 0x3040..0x30ff }
        val han = cjk.joinToString("").count { it.code in 0x4e00..0x9fff }
        if (kana < 3 && han < 6) {
          try { readLines(koReader, flat).forEach { cjk.add(it["t"] as String) } } catch (_: Throwable) {}
        } else if (kana < 3) {
          try { readLines(zhReader, flat).forEach { cjk.add(it["t"] as String) } } catch (_: Throwable) {}
        }
      }
      res["cjk"] = cjk
      return res
    } finally {
      flat.recycle()
    }
  }

  private val detailCache = ConcurrentHashMap<String, FloatArray>()

  /** RegionPrint of a candidate printing's full-card image (downloaded once, then cached). */
  private fun detailOfUrl(url: String): FloatArray? {
    detailCache[url]?.let { return it }
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 4000
    conn.readTimeout = 6000
    try {
      val bytes = conn.inputStream.use { it.readBytes() }
      val src = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
      val bmp = Bitmap.createScaledBitmap(src, RegionPrint.W, RegionPrint.H, true)
      if (bmp != src) src.recycle()
      try {
        val p = IntArray(RegionPrint.W * RegionPrint.H)
        bmp.getPixels(p, 0, RegionPrint.W, 0, 0, RegionPrint.W, RegionPrint.H)
        val f = RegionPrint.fromPixels(p, RegionPrint.W, RegionPrint.H)
        if (detailCache.size > 200) detailCache.clear()
        detailCache[url] = f
        return f
      } finally {
        bmp.recycle()
      }
    } finally {
      conn.disconnect()
    }
  }

  private fun detailDistances(sig: List<Double>, urls: List<String>): List<Double> {
    val a = FloatArray(sig.size) { sig[it].toFloat() }
    val jobs = urls.take(12).map { u -> pool.submit<Double> { try { RegionPrint.distance(a, detailOfUrl(u)) } catch (_: Throwable) { 9.0 } } }
    return jobs.map { j -> try { j.get(10, TimeUnit.SECONDS) } catch (_: Throwable) { 9.0 } }
  }

  // ---------------------------------------------------------------- art

  /**
   * Straighten the card (any tilt) onto a 126 x 176 canvas, then fingerprint it three ways:
   *  [0] the art box (Magic printings, as before),
   *  [1] the whole card (alt arts, parallels, SIRs: the full picture changes, not just the box),
   *  [2] raw light readings for the foil detector (ShinePrint).
   */
  private fun printsFromCard(vis: Bitmap, quad: DoubleArray, k: Double): Array<DoubleArray>? {
    val cw = 126
    val ch = 176
    val src = floatArrayOf(
      (quad[0] * k).toFloat(), (quad[1] * k).toFloat(),
      (quad[2] * k).toFloat(), (quad[3] * k).toFloat(),
      (quad[4] * k).toFloat(), (quad[5] * k).toFloat(),
      (quad[6] * k).toFloat(), (quad[7] * k).toFloat()
    )
    val dst = floatArrayOf(0f, 0f, cw.toFloat(), 0f, cw.toFloat(), ch.toFloat(), 0f, ch.toFloat())
    val m = Matrix()
    if (!m.setPolyToPoly(src, 0, dst, 0, 4)) return null
    val flat = Bitmap.createBitmap(cw, ch, Bitmap.Config.ARGB_8888)
    try {
      Canvas(flat).drawBitmap(vis, m, Paint(Paint.FILTER_BITMAP_FLAG))
      // the art box of a modern card; close enough for old frames too
      val ax = (cw * 0.08).roundToInt()
      val ay = (ch * 0.115).roundToInt()
      val aw = (cw * 0.84).roundToInt()
      val ah = (ch * 0.43).roundToInt()
      val p = IntArray(aw * ah)
      flat.getPixels(p, 0, aw, ax, ay, aw, ah)
      val all = IntArray(cw * ch)
      flat.getPixels(all, 0, cw, 0, 0, cw, ch)
      return arrayOf(
        ArtPrint.fromPixels(p, aw, ah).toDoubles(),
        ArtPrint.fromPixels(all, cw, ch).toDoubles(),
        ShinePrint.fromPixels(all, cw, ch).toDoubles(),
        CardHash.fromPixels(all, cw, ch),
        // the straightened pixels themselves, for second looks (packed ints as doubles)
        DoubleArray(all.size) { all[it].toDouble() },
        // sharpness / glare / darkness of the card itself
        FrameQuality.measure(all, cw, ch)
      )
    } finally {
      flat.recycle()
    }
  }

  /** Fingerprint of a printing's art_crop image (downloaded once, then cached). */
  private fun artOfUrl(url: String): FloatArray? {
    artCache[url]?.let { return it }
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 4000
    conn.readTimeout = 5000
    try {
      val bytes = conn.inputStream.use { it.readBytes() }
      val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
      var sample = 1
      while (o.outWidth / (sample * 2) >= 96) sample *= 2
      val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
      try {
        val p = IntArray(bmp.width * bmp.height)
        bmp.getPixels(p, 0, bmp.width, 0, 0, bmp.width, bmp.height)
        val f = ArtPrint.fromPixels(p, bmp.width, bmp.height)
        if (artCache.size > 400) artCache.clear()
        artCache[url] = f
        return f
      } finally {
        bmp.recycle()
      }
    } finally {
      conn.disconnect()
    }
  }

  /** Distance from the scanned art to each URL's art (lower = closer; 9 = couldn't load). */
  private fun artDistances(sig: List<Double>, urls: List<String>): List<Double> {
    val a = FloatArray(sig.size) { sig[it].toFloat() }
    val jobs = urls.take(24).map { u -> pool.submit<Double> { try { ArtPrint.distance(a, artOfUrl(u)) } catch (_: Throwable) { 9.0 } } }
    return jobs.map { j -> try { j.get(8, TimeUnit.SECONDS) } catch (_: Throwable) { 9.0 } }
  }

  /** Point at (u, v) inside the card quad (tl, tr, br, bl), coordinate 0 = x, 1 = y. */
  private fun bilerp(q: DoubleArray, u: Double, v: Double, c: Int): Double {
    val top = q[0 + c] + (q[2 + c] - q[0 + c]) * u
    val bot = q[6 + c] + (q[4 + c] - q[6 + c]) * u
    return top + (bot - top) * v
  }
}

private class CrashSaver(val file: File, val prev: Thread.UncaughtExceptionHandler?) : Thread.UncaughtExceptionHandler {
  override fun uncaughtException(t: Thread, e: Throwable) {
    try {
      file.writeText("Native crash on thread ${t.name}\n" + e.stackTraceToString().take(7000))
    } catch (_: Throwable) {}
    prev?.uncaughtException(t, e)
  }
}
