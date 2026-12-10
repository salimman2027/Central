package sa.nq.phone

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient

class MainActivity : Activity() {

    companion object { const val EXTRA_ACTION = "nq_action" }

    private lateinit var web: WebView
    private var pendingSimNumber: String? = null
    // اتصال جاي من تطبيق تاني (tel: / nqphone://call?number= / extra "number")
    private var pageReady = false
    private var pendingDial: String? = null
    private var lastDial = ""
    private var lastDialAt = 0L

    private fun ringName(): String {
        val cur = getSharedPreferences("nq_ring", 0).getString("uri", null) ?: return "نغمة الموبايل الافتراضية"
        if (cur == "silent") return "صامت (اهتزاز بس)"
        return try { android.media.RingtoneManager.getRingtone(this, Uri.parse(cur))?.getTitle(this) ?: "نغمة مختارة" } catch (e: Exception) { "نغمة مختارة" }
    }

    @Deprecated("startActivityForResult is enough for a contact pick")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 9) {
            val cb = fileCb; fileCb = null
            if (cb == null) return
            val uris = mutableListOf<Uri>()
            if (resultCode == RESULT_OK && data != null) {
                data.clipData?.let { c -> for (k in 0 until c.itemCount) uris += c.getItemAt(k).uri }
                if (uris.isEmpty()) data.data?.let { uris += it }
            }
            cb.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
            return
        }
        if (requestCode == 10) { onScanResult(resultCode, data); return }
        if (requestCode == 12) { // نغمة الرنين
            if (resultCode == RESULT_OK && data != null) {
                @Suppress("DEPRECATION")
                val u: Uri? = data.getParcelableExtra(android.media.RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
                getSharedPreferences("nq_ring", 0).edit().putString("uri", u?.toString() ?: "silent").apply()
                js("window.onRingtone && onRingtone(" + org.json.JSONObject.quote(ringName()) + ")")
            }
            return
        }
        if (requestCode == 11) {
            val uris = mutableListOf<Uri>()
            if (resultCode == RESULT_OK && data != null) {
                data.clipData?.let { c -> for (k in 0 until c.itemCount) uris += c.getItemAt(k).uri }
                if (uris.isEmpty()) data.data?.let { uris += it }
            }
            if (uris.isNotEmpty()) local.sendFiles(localTarget, uris)
            return
        }
        if (requestCode == 4) { // كلام → نص
            val text = if (resultCode == RESULT_OK)
                data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() ?: "" else ""
            web.evaluateJavascript("window.onDictation && onDictation(" + org.json.JSONObject.quote(text) + ")", null)
            return
        }
        if (requestCode != 3 || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        var name = ""; var number = ""
        contentResolver.query(uri, arrayOf(
            android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER), null, null, null)?.use { c ->
            if (c.moveToFirst()) { name = c.getString(0) ?: ""; number = c.getString(1) ?: "" }
        }
        val js = "window.onContactPicked && onContactPicked(" + org.json.JSONObject.quote(name) + "," + org.json.JSONObject.quote(number) + ")"
        web.evaluateJavascript(js, null)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 5) {
            val r = pendingMic ?: return
            pendingMic = null
            val ok = webResources(r)
            if (ok.isNotEmpty()) r.grant(ok) else {
                r.deny()
                if (r.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) micSettingsHint()
            }
            return
        }
        if (requestCode == 7) {
            if (SimRecSync.canReadLog(this)) SimRecSync.runAsync(this) { simStatusToJs() }
            if (!SimRecSync.hasPermissions(this)) android.app.AlertDialog.Builder(this)
                .setTitle("محتاج إذن")
                .setMessage("عشان يلاقي تسجيلات مكالمات الشريحة ويرفعها، اسمح للتطبيق بـ: سجل المكالمات، والملفات الصوتية. افتح الإعدادات ← الأذونات.")
                .setPositiveButton("فتح الإعدادات") { _, _ ->
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                }.setNegativeButton("إلغاء", null).show()
            simStatusToJs()
            return
        }
        if (requestCode == 13) {   // المايك لمكالمة جاية من تطبيق تاني
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) flushDial()
            else { pendingDial = null; micSettingsHint() }
            return
        }
        if (requestCode == 6) {
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) startDictation(dictLang)
            else { js("window.onDictEnd && onDictEnd()"); micSettingsHint() }
            return
        }
        if (requestCode == 2) {
            val n = pendingSimNumber ?: return
            pendingSimNumber = null
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            if (granted) placeSimCall(n)
            else startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(n))))
        }
    }

    private fun simStatusToJs() = runOnUiThread {
        web.evaluateJavascript("window.onSimStatus && onSimStatus(" + SimRecSync.statusJson(this) + ")", null)
    }

    override fun onResume() {
        super.onResume()
        SimRecSync.runAsync(this) { simStatusToJs() } // بعد ما يرجع من مكالمة شريحة
        try { getSystemService(NotificationManager::class.java).cancel(3) } catch (e: Exception) {}   // إشعار "التطبيق اتقفل"
        js("window.NQKeep && NQKeep.render()")
    }

    private var pendingMic: PermissionRequest? = null

    // ---------- إملاء مستمر: بيفضل يسمع لحد ما الموظف يدوس توقف (من غير ليميت) ----------
    private var sr: android.speech.SpeechRecognizer? = null
    private var dictating = false
    private var dictLang = "ar-EG"

    private fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }
    private val audio by lazy { AudioRoute(this) { js(it) } }

    private fun startDictation(lang: String) {
        dictLang = lang
        if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { js("window.onDictation && onDictation(null)"); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 6); return
        }
        dictating = true
        sr?.destroy()
        sr = android.speech.SpeechRecognizer.createSpeechRecognizer(this).apply {
            setRecognitionListener(object : android.speech.RecognitionListener {
                override fun onResults(b: Bundle?) {
                    val t = b?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                    if (t.isNotBlank()) js("window.onDictChunk && onDictChunk(" + org.json.JSONObject.quote(t) + ")")
                    if (dictating) listen() else endDictation()
                }
                override fun onPartialResults(b: Bundle?) {
                    val t = b?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
                    js("window.onDictPartial && onDictPartial(" + org.json.JSONObject.quote(t) + ")")
                }
                override fun onError(error: Int) {
                    if (!dictating) { endDictation(); return }
                    when (error) {
                        android.speech.SpeechRecognizer.ERROR_NO_MATCH,
                        android.speech.SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> listen()
                        android.speech.SpeechRecognizer.ERROR_RECOGNIZER_BUSY,
                        android.speech.SpeechRecognizer.ERROR_CLIENT -> web.postDelayed({ if (dictating) listen() }, 400)
                        else -> { dictating = false; endDictation() }
                    }
                }
                override fun onReadyForSpeech(p: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(v: Float) {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(t: Int, p: Bundle?) {}
            })
        }
        listen()
    }

    private fun listen() {
        val i = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, dictLang)
            .putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 5000L)
            .putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 5000L)
        try { sr?.startListening(i) } catch (e: Exception) { dictating = false; endDictation() }
    }

    private fun stopDictation() {
        if (!dictating) { endDictation(); return }
        dictating = false
        try { sr?.stopListening() } catch (_: Exception) {}
        web.postDelayed({ if (sr != null) endDictation() }, 2500) // لو الخدمة مرجّعتش نتيجة
    }

    private fun endDictation() {
        sr?.destroy(); sr = null
        js("window.onDictEnd && onDictEnd()")
    }

    /** الويب فيو عاوز المايك: لو أندرويد سحب الإذن (زي "المرة دي بس") نطلبه تاني بدل ما المكالمة تفشل */
    /** المايك للمكالمات، والكاميرا لقراية الـ QR — نطلب من أندرويد اللي ناقص بس */
    private fun grantMic(request: PermissionRequest) {
        val need = mutableListOf<String>()
        if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
            checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) need += Manifest.permission.RECORD_AUDIO
        if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
            checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) need += Manifest.permission.CAMERA
        if (need.isEmpty()) { val ok = webResources(request); if (ok.isNotEmpty()) request.grant(ok) else request.deny(); return }
        pendingMic?.deny()
        pendingMic = request
        requestPermissions(need.toTypedArray(), 5)
    }

    private fun webResources(r: PermissionRequest): Array<String> = r.resources.filter {
        (it == PermissionRequest.RESOURCE_AUDIO_CAPTURE && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) ||
        (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }.toTypedArray()

    private fun micSettingsHint() {
        if (shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) return
        android.app.AlertDialog.Builder(this)
            .setTitle("إذن المايك مقفول")
            .setMessage("مكالمات السنترال محتاجة المايك. افتح الإعدادات ← الأذونات ← الميكروفون واختار \"السماح دائمًا أثناء استخدام التطبيق\".")
            .setPositiveButton("فتح الإعدادات") { _, _ ->
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            }
            .setNegativeButton("إلغاء", null).show()
    }

    /** اتصال مباشر من شريحة الموبايل عن طريق نظام الاتصال نفسه (من غير ما يسأل أنهي تطبيق) */
    @SuppressLint("MissingPermission")
    private fun placeSimCall(number: String) {
        val uri = Uri.fromParts("tel", number, null)
        try {
            val tm = getSystemService(android.telecom.TelecomManager::class.java)
            tm.placeCall(uri, Bundle())
        } catch (e: Exception) {
            val i = Intent(Intent.ACTION_CALL, uri)
            val dialer = getSystemService(android.telecom.TelecomManager::class.java)?.defaultDialerPackage
            if (dialer != null) i.setPackage(dialer)
            startActivity(i)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }

        web = WebView(this)
        setContentView(web)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
        }
        // يخلّي صفحة التليفون شغّالة بأولوية عالية حتى والشاشة مقفولة
        if (Build.VERSION.SDK_INT >= 26) web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        // الصفحة مفتوح جواها جسر "Android" (اتصال من الشريحة، حفظ ملفات، بيانات الدخول) — فمايتفتحش جوه
        // التطبيق غير صفحة التليفون نفسها. أي لينك تاني يتفتح بره في المتصفح/التطبيق المناسب (لو نوعه آمن)
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                if (url?.startsWith("file:///android_asset/phone.html") == true) {
                    pageReady = true
                    // الصفحة لسه بتجهّز نفسها (الدخول والسنترال) — نسيبها لحظة وبعدين نديها الرقم
                    web.postDelayed({ flushDial() }, 400)
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: android.webkit.WebResourceRequest): Boolean {
                val u = request.url
                if (u.scheme == "file" && (u.path ?: "").startsWith("/android_asset/")) return false
                if (request.isForMainFrame) openSafe(u.toString())
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { grantMic(request) }
            }

            // <input type="file"> جوه الصفحة (إرسال ملفات وصور)
            override fun onShowFileChooser(view: WebView, cb: android.webkit.ValueCallback<Array<Uri>>,
                                           params: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null)
                fileCb = cb
                val types = params.acceptTypes.filter { it.isNotBlank() }
                val i = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(if (types.size == 1) types[0] else "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                if (types.size > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                return try { startActivityForResult(Intent.createChooser(i, "اختار"), 9); true }
                catch (e: Exception) { fileCb = null; false }
            }
        }
        web.addJavascriptInterface(Bridge(), "Android")
        web.loadUrl("file:///android_asset/phone.html")

        askPermissions()
        PhoneService.send(this, PhoneService.ACTION_START)
        KeepAlive.maybeShow(this)   // شاومي وغيره: Autostart + بدون قيود بطارية
        handleAction(intent)
        // فتح من «الأخيرة» بعد ما النظام قفل التطبيق: نفس الـ Intent القديم بيرجع — مانتصلش تاني
        if (savedInstanceState == null && (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) handleDial(intent)
        consumeDial()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleAction(intent)
        handleDial(intent)
        setIntent(intent); consumeDial()
    }

    /** الرقم من الـ Intent: tel:… أو nqphone://call?number=… أو extra "number" — بعد التنضيف، أو null */
    private fun dialNumber(i: Intent?): String? {
        if (i == null) return null
        val d = i.data
        val raw = when {
            d?.scheme.equals("tel", true) -> d?.schemeSpecificPart
            d?.scheme.equals("nqphone", true) && d?.host.equals("call", true) -> d?.getQueryParameter("number")
            else -> null
        } ?: i.getStringExtra("number") ?: return null
        var n = raw.trim().replace(Regex("[\\s\\-().\u00A0]"), "")
        // أرقام عربي/فارسي → إنجليزي
        n = n.map { c -> when (c) { in '\u0660'..'\u0669' -> '0' + (c - '\u0660'); in '\u06F0'..'\u06F9' -> '0' + (c - '\u06F0'); else -> c } }.joinToString("")
        if (!Regex("^\\+?\\d{3,15}$").matches(n)) return null   // فاضي أو فيه حروف: نتجاهله
        return n
    }

    private fun handleDial(i: Intent?) {
        val n = dialNumber(i) ?: return
        val now = System.currentTimeMillis()
        if (n == lastDial && now - lastDialAt < 2000) return   // نفس الرقم اتبعت تاني بسرعة
        lastDial = n; lastDialAt = now
        pendingDial = n
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 13); return   // المكالمة محتاجة المايك — نتصل بعد الموافقة
        }
        flushDial()
    }

    private fun flushDial() {
        val n = pendingDial ?: return
        if (!pageReady) return   // أول ما الصفحة تخلص تحميل بتنادي flushDial تاني
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return
        pendingDial = null
        web.evaluateJavascript("window.NQExtDial && NQExtDial(" + org.json.JSONObject.quote(n) + ")", null)
    }

    /** نستهلك الـ Intent بعد القراءة: لف الشاشة أو الرجوع للتطبيق مايعيدش الاتصال */
    private fun consumeDial() {
        val i = intent ?: return
        if (i.data != null || i.hasExtra("number")) {
            i.data = null
            i.removeExtra("number")
            i.action = Intent.ACTION_MAIN
        }
    }

    private fun handleAction(i: Intent?) {
        when (i?.getStringExtra(EXTRA_ACTION)) {
            "answer" -> web.post { web.evaluateJavascript("NQPhone.answer()", null) }
            "reject" -> web.post { web.evaluateJavascript("NQPhone.hangup()", null) }
            "files" -> web.postDelayed({ web.evaluateJavascript("NQFiles.open(); NQFiles.setPane('inbox')", null) }, 600)
            "inbox" -> web.postDelayed({ web.evaluateJavascript("NQInbox.open()", null) }, 600)
        }
        i?.removeExtra(EXTRA_ACTION)
    }

    // متوقفش الصفحة لما الشاشة تتقفل
    override fun onPause() { super.onPause(); web.resumeTimers() }

    // زرار الرجوع: يسأل تخرج ولا لأ
    override fun onBackPressed() {
        // الأول نسيب الصفحة تقفل اللوحة المفتوحة أو ترجع لشاشة الاتصال
        web.evaluateJavascript("(window.nqBack && nqBack()) ? 1 : 0") { handled ->
            if (handled == "1") return@evaluateJavascript
            askExit()
        }
    }

    private fun askExit() {
        web.evaluateJavascript("(window.NQPhone && NQPhone.session) ? 1 : 0") { inCall ->
            val msg = if (inCall == "1") "في مكالمة شغّالة. لو خرجت المكالمة هتقفل ومش هتستقبل مكالمات."
                      else "لو خرجت مش هتستقبل مكالمات لحد ما تفتح التطبيق تاني."
            android.app.AlertDialog.Builder(this)
                .setTitle("تخرج من NQ Phone؟")
                .setMessage(msg)
                .setPositiveButton("خروج") { _, _ -> exitApp() }
                .setNeutralButton("تصغير (يفضل يستقبل)") { _, _ -> moveTaskToBack(true) }
                .setNegativeButton("إلغاء", null)
                .show()
        }
    }

    private fun exitApp() {
        web.evaluateJavascript("try{NQPhone.hangup();NQPhone.ua&&NQPhone.ua.stop()}catch(e){}", null)
        web.postDelayed({
            stopService(Intent(this, PhoneService::class.java))
            finishAndRemoveTask()
        }, 400)
    }

    private fun askPermissions() {
        val need = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= 33) need += Manifest.permission.POST_NOTIFICATIONS
        if (Build.VERSION.SDK_INT >= 31) need += Manifest.permission.BLUETOOTH_CONNECT   // بلوتوث العربية والسماعات
        if (Build.VERSION.SDK_INT <= 28) need += Manifest.permission.WRITE_EXTERNAL_STORAGE
        val missing = need.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isNotEmpty()) requestPermissions(missing.toTypedArray(), 1)

        if (Build.VERSION.SDK_INT >= 34) {
            val nm = getSystemService(NotificationManager::class.java)
            if (!nm.canUseFullScreenIntent()) {
                startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName")))
            }
        }
    }

    /** صفحة التليفون بتكلّم التطبيق من هنا */
    private var pdfView: WebView? = null
    private var fileCb: android.webkit.ValueCallback<Array<Uri>>? = null
    private val local by lazy { LocalNet(this) { fn, json -> js("window.$fn && $fn($json)") } }
    private var localTarget = ""
    private var lastScan: Uri? = null
    private var lastScanName = "scan.pdf"

    // ---------- سكانر المستندات (زي CamScanner) ----------
    private fun startScan() {
        val opts = com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions.Builder()
            .setGalleryImportAllowed(true)
            .setPageLimit(50)
            .setResultFormats(com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions.RESULT_FORMAT_PDF)
            .setScannerMode(com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions.SCANNER_MODE_FULL)
            .build()
        com.google.mlkit.vision.documentscanner.GmsDocumentScanning.getClient(opts)
            .getStartScanIntent(this)
            .addOnSuccessListener { sender ->
                try { startIntentSenderForResult(sender, 10, null, 0, 0, 0) }
                catch (e: Exception) { scanFail(e.message) }
            }
            .addOnFailureListener { e -> scanFail(e.message) }
    }

    private fun scanFail(msg: String?) =
        js("window.onScanDone && onScanDone(" + org.json.JSONObject().put("ok", false)
            .put("error", msg ?: "السكانر مش متاح — حدّث Google Play Services").toString() + ")")

    private fun onScanResult(resultCode: Int, data: Intent?) {
        if (resultCode != RESULT_OK) { js("window.onScanDone && onScanDone({ok:false,cancel:true})"); return }
        val res = com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult.fromActivityResultIntent(data)
        val pdf = res?.pdf ?: run { scanFail("مفيش صفحات"); return }
        Thread {
            try {
                val bytes = contentResolver.openInputStream(pdf.uri)!!.use { it.readBytes() }
                val name = "NQ-Scan-" + java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.US)
                    .format(java.util.Date()) + ".pdf"
                val uri = writeDownload(name, "application/pdf", bytes)
                lastScan = uri; lastScanName = name
                js("window.onScanDone && onScanDone(" + org.json.JSONObject().put("ok", true).put("name", name)
                    .put("pages", pdf.pageCount).put("size", bytes.size).toString() + ")")
            } catch (e: Exception) { scanFail(e.message) }
        }.start()
    }

    private fun shareUri(uri: Uri, mime: String) {
        try {
            val i = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            startActivity(Intent.createChooser(i, "مشاركة").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        } catch (e: Exception) {
            android.widget.Toast.makeText(this, "مفيش برنامج للمشاركة", android.widget.Toast.LENGTH_SHORT).show()
        }
    }

    private fun writeDownload(name: String, mime: String, bytes: ByteArray): Uri {
        if (Build.VERSION.SDK_INT >= 29) {
            val v = android.content.ContentValues().apply {
                put(android.provider.MediaStore.Downloads.DISPLAY_NAME, name)
                put(android.provider.MediaStore.Downloads.MIME_TYPE, mime)
            }
            val uri = contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v)!!
            contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
            return uri
        }
        @Suppress("DEPRECATION")
        val dir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS)
        dir.mkdirs()
        val f = java.io.File(dir, name); f.writeBytes(bytes)
        return Uri.fromFile(f)
    }

    private fun openFile(uri: Uri, mime: String) {
        try {
            if (uri.scheme == "file") {
                @Suppress("DEPRECATION")
                android.os.StrictMode.setVmPolicy(android.os.StrictMode.VmPolicy.Builder().build())
            }
            val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(Intent.createChooser(i, "فتح الملف").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            android.widget.Toast.makeText(this, "الملف في التنزيلات — مفيش برنامج يفتحه", android.widget.Toast.LENGTH_LONG).show()
        }
    }

    private fun makePdf(name: String, html: String) {
        val v = WebView(this)
        pdfView = v
        v.settings.javaScriptEnabled = false
        v.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                val attrs = android.print.PrintAttributes.Builder()
                    .setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4.asLandscape())
                    .setResolution(android.print.PrintAttributes.Resolution("pdf", "pdf", 600, 600))
                    .setMinMargins(android.print.PrintAttributes.Margins.NO_MARGINS).build()
                val tmp = java.io.File(cacheDir, "report.pdf")
                android.print.PdfPrint(attrs).print(view.createPrintDocumentAdapter(name), tmp) { ok ->
                    runOnUiThread {
                        var saved = false
                        if (ok) try {
                            val uri = writeDownload(name, "application/pdf", tmp.readBytes())
                            saved = true
                            openFile(uri, "application/pdf")
                        } catch (_: Exception) {}
                        web.evaluateJavascript("window.onFileSaved && onFileSaved($saved)", null)
                        pdfView?.destroy(); pdfView = null
                    }
                }
            }
        }
        v.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    private fun route(am: AudioManager, speaker: Boolean) {
        try {
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                if (speaker) {
                    am.availableCommunicationDevices.firstOrNull { it.type == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                        ?.let { am.setCommunicationDevice(it) }
                } else {
                    am.clearCommunicationDevice()
                }
            } else {
                @Suppress("DEPRECATION")
                am.isSpeakerphoneOn = speaker
            }
        } catch (e: Exception) {
            @Suppress("DEPRECATION")
            am.isSpeakerphoneOn = speaker
        }
    }

    // لينك من الصفحة يتفتح بره بس لو نوعه آمن (مش intent: ولا file: ولا content:)
    private val safeSchemes = setOf("http", "https", "tel", "mailto", "sms", "smsto", "whatsapp", "geo")
    fun openSafe(url: String): Boolean {
        val u = try { Uri.parse(url) } catch (e: Exception) { null } ?: return false
        if ((u.scheme ?: "").lowercase() !in safeSchemes) return false
        return try { startActivity(Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (e: Exception) { false }
    }

    inner class Bridge {
        @JavascriptInterface fun openUrl(u: String) = runOnUiThread { openSafe(u) }
        @JavascriptInterface fun copyText(t: String) = runOnUiThread {
            (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("NQ", t))
        }
        @JavascriptInterface fun keepAlive() = runOnUiThread { KeepAlive.show(this@MainActivity) }
        @JavascriptInterface fun keepAliveStatus(): String =
            "{\"battery\":${KeepAlive.batteryOk(this@MainActivity)},\"autostart\":${KeepAlive.autostartOk(this@MainActivity)},\"xiaomi\":${KeepAlive.isXiaomi}}"
        @JavascriptInterface fun onIncoming(number: String) {
            if (PhoneService.instance != null) PhoneService.incoming(number)
            else PhoneService.send(this@MainActivity, PhoneService.ACTION_INCOMING, number)
        }

        @JavascriptInterface fun onCallStateChanged(active: Boolean) {
            PhoneService.stopRing()
            runOnUiThread { audio.callActive(active) }   // بلوتوث العربية/السماعات بيتوصل لوحده
        }
        /** مخرج الصوت: earpiece / speaker / bluetooth / wired */
        @JavascriptInterface fun setAudioRoute(kind: String) = runOnUiThread { audio.pick(kind) }
        @JavascriptInterface fun audioRoutes(): String = audio.json()
        /** الموبايل بيرن: زرار السماعة/العربية يرد */
        @JavascriptInterface fun ringButtons(on: Boolean) = runOnUiThread { audio.mediaButtons(on) }
        /** الموظف في مكالمة شريحة (GSM) دلوقتي؟ — من غير صلاحيات إضافية */
        @JavascriptInterface fun inSimCall(): Boolean = try {
            (getSystemService(AUDIO_SERVICE) as android.media.AudioManager).mode == android.media.AudioManager.MODE_IN_CALL
        } catch (e: Exception) { false }

        /** يسجّل كلام بالمايك ويحوّله لنص عربي */
        @JavascriptInterface fun dictate(lang: String) { runOnUiThread { startDictation(lang) } }
        @JavascriptInterface fun dictateStop() { runOnUiThread { stopDictation() } }

        @JavascriptInterface fun pickRingtone() = runOnUiThread {
            val cur = getSharedPreferences("nq_ring", 0).getString("uri", null)
            val i = Intent(android.media.RingtoneManager.ACTION_RINGTONE_PICKER)
                .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TYPE, android.media.RingtoneManager.TYPE_RINGTONE)
                .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TITLE, "نغمة مكالمات NQ")
                .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
                .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, true)
                .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_EXISTING_URI,
                    when (cur) { null -> android.provider.Settings.System.DEFAULT_RINGTONE_URI; "silent" -> null; else -> Uri.parse(cur) })
            try { @Suppress("DEPRECATION") startActivityForResult(i, 12) } catch (e: Exception) {
                android.widget.Toast.makeText(this@MainActivity, "الموبايل مفيهوش شاشة اختيار النغمات", android.widget.Toast.LENGTH_LONG).show() }
        }
        @JavascriptInterface fun ringtoneName(): String = ringName()
        @JavascriptInterface fun testRingtone(on: Boolean) = runOnUiThread {
            PhoneService.send(this@MainActivity, if (on) PhoneService.ACTION_TEST_RING else PhoneService.ACTION_STOP_TEST_RING, "")
        }
        @JavascriptInterface fun pickContact() {
            runOnUiThread {
                @Suppress("DEPRECATION")
                startActivityForResult(Intent(Intent.ACTION_PICK,
                    android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI), 3)
            }
        }

        /** اتصال من شريحة الموبايل نفسه */
        @JavascriptInterface fun callWithSim(number: String) {
            runOnUiThread {
                if (checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) {
                    placeSimCall(number)
                } else {
                    pendingSimNumber = number
                    requestPermissions(arrayOf(Manifest.permission.CALL_PHONE), 2)
                }
            }
        }

        /** يحفظ التقرير في فولدر التنزيلات */
        @JavascriptInterface fun saveFile(name: String, content: String): String {
            return try {
                val bytes = content.toByteArray(Charsets.UTF_8)
                if (Build.VERSION.SDK_INT >= 29) {
                    val v = android.content.ContentValues().apply {
                        put(android.provider.MediaStore.Downloads.DISPLAY_NAME, name)
                        put(android.provider.MediaStore.Downloads.MIME_TYPE, "text/csv")
                    }
                    val uri = contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v)!!
                    contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
                } else {
                    @Suppress("DEPRECATION")
                    val dir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS)
                    java.io.File(dir, name).writeBytes(bytes)
                }
                "Download/$name"
            } catch (e: Exception) { "" }
        }

        @JavascriptInterface fun saveAndOpen(name: String, mime: String, b64: String): Boolean = try {
            val bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT)
            val uri = writeDownload(name, mime, bytes)
            runOnUiThread { openFile(uri, mime) }
            true
        } catch (e: Exception) { false }

        @JavascriptInterface fun savePdf(name: String, html: String) {
            runOnUiThread { makePdf(name, html) }
        }

        @JavascriptInterface fun setSimUpload(host: String, ext: String, pass: String, enabled: Boolean) {
            SimRecSync.configure(this@MainActivity, host, ext, pass, enabled)
            runOnUiThread {
                if (enabled && !SimRecSync.hasPermissions(this@MainActivity)) {
                    requestPermissions(SimRecSync.neededPermissions(), 7)
                } else if (enabled) {
                    SimRecSync.runAsync(this@MainActivity) { simStatusToJs() }
                }
                simStatusToJs()
            }
        }
        @JavascriptInterface fun simUploadStatus(): String = SimRecSync.statusJson(this@MainActivity)
        @JavascriptInterface fun simSyncNow() {
            SimRecSync.runAsync(this@MainActivity) { simStatusToJs() }
        }

        // ---------- نفس الواي فاي (متوافق مع LocalSend) ----------
        @JavascriptInterface fun localStart(alias: String, receive: Boolean) {
            local.alias = alias.ifBlank { "NQ Phone" }; local.receiving = receive; local.start(); local.pushDevices()
        }
        @JavascriptInterface fun localStop() = local.stop()
        @JavascriptInterface fun localRefresh() { local.announce(); local.pushDevices() }
        @JavascriptInterface fun localSetReceive(on: Boolean) { local.receiving = on }
        @JavascriptInterface fun localPickAndSend(fp: String) = runOnUiThread {
            localTarget = fp
            val i = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            startActivityForResult(Intent.createChooser(i, "اختار الملفات"), 11)
        }
        @JavascriptInterface fun localSendLastScan(fp: String) { lastScan?.let { local.sendFiles(fp, listOf(it)) } }
        @JavascriptInterface fun openUri(uri: String, mime: String) = runOnUiThread { openFile(Uri.parse(uri), mime) }
        @JavascriptInterface fun shareUriStr(uri: String, mime: String) = runOnUiThread { shareUri(Uri.parse(uri), mime) }

        @JavascriptInterface fun setCreds(host: String, ext: String, pass: String) = FilesNet.saveCreds(this@MainActivity, host, ext, pass)
        @JavascriptInterface fun scanDocument() = runOnUiThread { startScan() }
        @JavascriptInterface fun openLastScan() = runOnUiThread { lastScan?.let { openFile(it, "application/pdf") } }
        @JavascriptInterface fun shareLastScan() = runOnUiThread { lastScan?.let { shareUri(it, "application/pdf") } }
        @JavascriptInterface fun sendLastScan(host: String, ext: String, pass: String, to: String) {
            val u = lastScan ?: return
            Thread {
                val r = FilesNet.upload(this@MainActivity, host, ext, pass, to, u, lastScanName, "application/pdf")
                runOnUiThread { js("window.onScanSent && onScanSent(" + org.json.JSONObject.quote(r) + ")") }
            }.start()
        }
        /** يحفظ ملف جاله في التنزيلات وبعدين يفتحه أو يشاركه */
        @JavascriptInterface fun saveAndShare(name: String, mime: String, b64: String): Boolean = try {
            val uri = writeDownload(name, mime, android.util.Base64.decode(b64, android.util.Base64.DEFAULT))
            runOnUiThread { shareUri(uri, mime) }; true
        } catch (e: Exception) { false }
        // يفتح رابط بره التطبيق (واتساب wa.me، خرايط…)
        @JavascriptInterface fun openLink(url: String) = runOnUiThread {
            if (!openSafe(url)) android.widget.Toast.makeText(this@MainActivity, "مقدرتش أفتح اللينك ده", android.widget.Toast.LENGTH_SHORT).show()
        }
        // تنبيه على الموبايل (عميل فاتك، متابعة، عميل جديد، الخط واقف)
        @JavascriptInterface fun notify(id: Int, title: String, text: String) {
            try {
                val nm = getSystemService(android.app.NotificationManager::class.java)
                nm.createNotificationChannel(android.app.NotificationChannel("inbox", "المطلوب مني", android.app.NotificationManager.IMPORTANCE_HIGH))
                val open = android.app.PendingIntent.getActivity(this@MainActivity, 9, Intent(this@MainActivity, MainActivity::class.java)
                    .putExtra(EXTRA_ACTION, "inbox").addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                    android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
                nm.notify(1000 + (id and 0xffff), android.app.Notification.Builder(this@MainActivity, "inbox")
                    .setSmallIcon(android.R.drawable.stat_notify_missed_call).setContentTitle(title).setContentText(text)
                    .setStyle(android.app.Notification.BigTextStyle().bigText(text))
                    .setContentIntent(open).setAutoCancel(true).build())
            } catch (_: Exception) {}
        }
        @JavascriptInterface fun shareText(text: String) = runOnUiThread {
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, text), "مشاركة"))
        }
        @JavascriptInterface fun clipboardText(): String {
            val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
            return cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this@MainActivity)?.toString() ?: ""
        }

        @JavascriptInterface fun appVersion(): String = try {
            packageManager.getPackageInfo(packageName, 0).versionName ?: ""
        } catch (e: Exception) { "" }

        /** السبيكر: على أندرويد 12+ لازم setCommunicationDevice — الطريقة القديمة كانت ساعات بتقفل المايك فالطرف التاني مايسمعش */
        @JavascriptInterface fun setSpeaker(on: Boolean) = runOnUiThread {
            audio.pick(if (on) "speaker" else if (audio.btName() != null) "bluetooth" else if (audio.wired()) "wired" else "earpiece")
        }
    }
}
