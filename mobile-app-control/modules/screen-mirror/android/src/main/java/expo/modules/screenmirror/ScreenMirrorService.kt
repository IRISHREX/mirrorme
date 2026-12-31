package expo.modules.screenmirror

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString.Companion.toByteString
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.InetSocketAddress
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class ScreenMirrorService : Service() {

  companion object {
    const val ACTION_START = "expo.modules.screenmirror.ACTION_START"
    const val ACTION_STOP = "expo.modules.screenmirror.ACTION_STOP"
    const val ACTION_REVOKE_CONTROL = "expo.modules.screenmirror.ACTION_REVOKE_CONTROL"

    const val EXTRA_RESULT_CODE = "result_code"
    const val EXTRA_RESULT_DATA = "result_data"
    const val EXTRA_HOST = "host"
    const val EXTRA_PORT = "port"
    const val EXTRA_TOKEN = "token"
    const val EXTRA_WS_URL = "ws_url"
    const val EXTRA_HOST_MODE = "host_mode"
    const val EXTRA_DEVICE = "device"
    const val LAN_SERVER_PORT = 4790
    const val EXTRA_FPS = "fps"
    const val EXTRA_QUALITY = "quality"
    const val EXTRA_MAX_WIDTH = "max_width"
    const val EXTRA_AUDIO_MODE = "audio_mode"

    private const val CHANNEL_ID = "biomechasoft_mirror_channel"
    private const val NOTIF_ID = 4791

    private const val AUDIO_SAMPLE_RATE = 24000
    private const val AUDIO_CHANNELS = 1

    @Volatile
    var isRunning: Boolean = false
      private set

    @Volatile
    var instance: ScreenMirrorService? = null
      private set
  }

  private var mediaProjection: MediaProjection? = null
  private var virtualDisplay: VirtualDisplay? = null
  private var imageReader: ImageReader? = null
  private var captureThread: HandlerThread? = null
  private var captureHandler: Handler? = null

  private var audioRecord: AudioRecord? = null
  private var audioThread: Thread? = null

  private var okHttpClient: OkHttpClient? = null
  private var webSocket: WebSocket? = null
  private var lanServer: WebSocketServer? = null
  private val lanViewers = CopyOnWriteArraySet<org.java_websocket.WebSocket>()
  private var hostMode: String = "client"
  private var pendingCtrlPeerId: String = ""
  private var pendingCtrlPeerName: String = ""
  private var pendingCtrlTrustToken: String = ""
  private var activeCtrlPeerId: String = ""

  @Volatile
  private var paused: Boolean = false
  @Volatile
  private var controlAllowed: Boolean = false
  @Volatile
  private var audioMode: String = "both" // "phone" | "laptop" | "both"
  @Volatile
  private var targetFps: Int = 15
  @Volatile
  private var jpegQuality: Int = 65
  @Volatile
  private var maxWidth: Int = 720
  @Volatile
  private var lastFrameSentMs: Long = 0L
  @Volatile
  private var lastActivityMs: Long = System.currentTimeMillis()
  @Volatile
  private var privacyCurtainEnabled: Boolean = false

  private var captureWidth: Int = 720
  private var captureHeight: Int = 1280
  private var captureDpi: Int = 320
  private var deviceName: String = Build.MODEL
  private var projectionCallback: MediaProjection.Callback? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent == null) return START_NOT_STICKY

    if (intent.action == ACTION_STOP) {
      stopEverything()
      stopSelf()
      return START_NOT_STICKY
    }

    if (intent.action == ACTION_REVOKE_CONTROL) {
      setRemoteControlAllowed(false, "Stopped from notification")
      return START_NOT_STICKY
    }

    if (intent.action == ACTION_START) {
      val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
      @Suppress("DEPRECATION")
      val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
      } else {
        intent.getParcelableExtra(EXTRA_RESULT_DATA)
      }

      if (resultCode != Activity.RESULT_OK || resultData == null) {
        emitStatus("error", "Missing MediaProjection permission result.")
        stopSelf()
        return START_NOT_STICKY
      }

      val host = intent.getStringExtra(EXTRA_HOST) ?: ""
      val port = intent.getIntExtra(EXTRA_PORT, 4789)
      val token = intent.getStringExtra(EXTRA_TOKEN) ?: ""
      val wsUrl = intent.getStringExtra(EXTRA_WS_URL) ?: ""
      hostMode = intent.getStringExtra(EXTRA_HOST_MODE) ?: "client"
      deviceName = intent.getStringExtra(EXTRA_DEVICE) ?: Build.MODEL
      targetFps = intent.getIntExtra(EXTRA_FPS, 15).coerceIn(3, 30)
      jpegQuality = intent.getIntExtra(EXTRA_QUALITY, 65).coerceIn(20, 95)
      maxWidth = intent.getIntExtra(EXTRA_MAX_WIDTH, 720).coerceIn(320, 1280)
      audioMode = intent.getStringExtra(EXTRA_AUDIO_MODE) ?: "both"

      val targetLabel = if (hostMode == "lan-server") "Wi-Fi host" else if (wsUrl.isNotEmpty()) "online relay" else host
      val notification = buildNotification("Connecting to $targetLabel...")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
      } else {
        startForeground(NOTIF_ID, notification)
      }

      if (hostMode == "lan-server") {
        startLanHostServer(token.ifBlank { TrustStore.getHostToken(this) }, if (port > 0) port else LAN_SERVER_PORT)
      } else {
        startWebSocket(host, port, token, wsUrl)
      }
      startMediaProjection(resultCode, resultData)
    }

    return START_NOT_STICKY
  }

  private fun startWebSocket(host: String, port: Int, token: String, customWsUrl: String) {
    okHttpClient = OkHttpClient.Builder()
      .connectTimeout(10, TimeUnit.SECONDS)
      .readTimeout(0, TimeUnit.MILLISECONDS)
      .pingInterval(10, TimeUnit.SECONDS)
      .build()

    val url = if (customWsUrl.isNotEmpty()) {
      customWsUrl
    } else {
      val encodedDevice = URLEncoder.encode(deviceName, "UTF-8")
      "ws://$host:$port/ws?role=phone&token=${URLEncoder.encode(token, "UTF-8")}&device=$encodedDevice"
    }

    val request = Request.Builder().url(url).build()

    webSocket = okHttpClient?.newWebSocket(request, object : WebSocketListener() {
      override fun onOpen(webSocket: WebSocket, response: Response) {
        val hello = JSONObject().apply {
          put("type", "hello")
          put("device", deviceName)
          put("width", captureWidth)
          put("height", captureHeight)
          put("codec", "jpeg")
          put("audioCodec", "pcm16")
          put("audioMode", audioMode)
          put("audioSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        }
        webSocket.send(hello.toString())
        sendWsStatus("mirroring", "Mirroring live")
        emitStatus("mirroring", "Mirroring live")
        updateNotification("Sharing screen live")
      }

      override fun onMessage(webSocket: WebSocket, text: String) {
        handleIncomingJsonMessage(text)
      }

      override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        emitStatus("error", "Connection failed: ${t.message ?: "unreachable"}")
        stopEverything()
        stopSelf()
      }

      override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
        if (isRunning) {
          emitStatus("stopped", if (reason.isNotEmpty()) reason else "Disconnected (code $code).")
          stopEverything()
          stopSelf()
        }
      }
    })
  }

  private fun startLanHostServer(expectedToken: String, port: Int) {
    try {
      lanServer?.stop(500)
    } catch (_: Exception) {}
    lanViewers.clear()

    val server = object : WebSocketServer(InetSocketAddress("0.0.0.0", port)) {
      override fun onOpen(conn: org.java_websocket.WebSocket, handshake: ClientHandshake) {
        val descriptor = handshake.resourceDescriptor ?: ""
        val tok = descriptor.substringAfter("token=", "").substringBefore("&")
        if (expectedToken.isNotEmpty() && tok != expectedToken) {
          conn.close(4001, "Invalid host token")
          return
        }
        lanViewers.add(conn)
        conn.send(JSONObject().apply {
          put("type", "relay-ready")
          put("mode", "lan-phone")
          put("hostType", "phone")
        }.toString())
        conn.send(JSONObject().apply {
          put("type", "phone-connected")
          put("device", deviceName)
          put("hostType", "phone")
          put("hostId", TrustStore.getDeviceId(this@ScreenMirrorService))
          put("width", captureWidth)
          put("height", captureHeight)
        }.toString())
        emitStatus("mirroring", "Controller connected over Wi-Fi (${lanViewers.size})")
      }

      override fun onClose(conn: org.java_websocket.WebSocket, code: Int, reason: String?, remote: Boolean) {
        lanViewers.remove(conn)
        if (lanViewers.isEmpty()) {
          privacyCurtainEnabled = false
          if (controlAllowed) {
            setRemoteControlAllowed(false, "Controller disconnected")
          }
        }
      }

      override fun onMessage(conn: org.java_websocket.WebSocket, message: String) {
        handleIncomingJsonMessage(message)
      }

      override fun onError(conn: org.java_websocket.WebSocket?, ex: Exception?) {
        if (conn == null) {
          emitStatus("error", "Wi-Fi host server error: ${ex?.message ?: "port busy"}")
        }
      }

      override fun onStart() {
        val ip = TrustStore.getLocalIpAddress()
        emitStatus("mirroring", "Wi-Fi Host ready at $ip:$port — scan QR from Controller")
        updateNotification("Wi-Fi Host live at $ip:$port")
      }
    }
    server.isReuseAddr = true
    lanServer = server
    server.start()
  }

  private fun handleIncomingJsonMessage(text: String) {
    try {
      val json = JSONObject(text)
      when (json.optString("type")) {
        "control" -> {
          when (json.optString("action")) {
            "stop" -> {
              privacyCurtainEnabled = false
              stopEverything()
              stopSelf()
            }
            "pause" -> setPaused(true)
            "resume" -> setPaused(false)
            "resync" -> {
              lastActivityMs = System.currentTimeMillis()
              lastFrameSentMs = 0L
              sendWsStatus(if (paused) "paused" else "mirroring", "Resynced stream")
            }
            "audioMode" -> setAudioMode(json.optString("mode", audioMode))
            "config" -> updateConfig(
              json.optInt("fps", targetFps),
              json.optInt("quality", jpegQuality),
              json.optInt("maxWidth", maxWidth)
            )
          }
        }
        "control-request" -> {
          val fromName = json.optString("fromName", "Helper")
          val peerId = json.optString("peerId", "")
          val trustToken = json.optString("trustToken", "")
          if (!BiomechasoftAccessibilityService.isServiceEnabled(this@ScreenMirrorService)) {
            sendJson(JSONObject().apply {
              put("type", "control-response")
              put("accepted", false)
              put("reason", "Accessibility service is not enabled on this phone.")
            })
            emitStatus("mirroring", "$fromName requested control, but Accessibility is disabled.")
            return
          }
          val trusted = TrustStore.isTrustedAndGranted(this@ScreenMirrorService, peerId, trustToken)
          if (trusted != null) {
            activeCtrlPeerId = peerId
            controlAllowed = true
            sendJson(JSONObject().apply {
              put("type", "control-response")
              put("accepted", true)
              put("autoGranted", true)
              put("trustToken", trusted.optString("trustToken"))
              put("hostId", TrustStore.getDeviceId(this@ScreenMirrorService))
              put("hostName", deviceName)
            })
            updateNotification("Trusted control active ($fromName)")
            ScreenMirrorModule.emitControlState(true, "Trusted device connected: $fromName")
          } else {
            pendingCtrlPeerId = peerId
            pendingCtrlPeerName = fromName
            pendingCtrlTrustToken = trustToken
            ScreenMirrorModule.emitControlRequest(fromName, peerId, trustToken)
          }
        }
        "control-release" -> {
          // Temporary release only — keep trust saved until host explicitly revokes!
          controlAllowed = false
          activeCtrlPeerId = ""
          updateNotification(if (paused) "Mirroring paused" else "Sharing screen live")
          ScreenMirrorModule.emitControlState(false, "Controller released control")
        }
        "input" -> {
          if (controlAllowed) {
            lastActivityMs = System.currentTimeMillis()
            val evt = json.optJSONObject("evt") ?: return
            BiomechasoftAccessibilityService.instance?.handleDesktopInput(
              type = evt.optString("t", ""),
              button = evt.optString("b", "left"),
              nx = evt.optDouble("x", 0.5),
              ny = evt.optDouble("y", 0.5),
              wheelDelta = evt.optInt("d", 0),
              key = evt.optString("k", ""),
              keyDown = evt.optBoolean("down", false)
            )
          }
        }
        "android-action" -> {
          if (controlAllowed) {
            lastActivityMs = System.currentTimeMillis()
            val global = json.optString("global", "")
            if (global.isNotEmpty()) {
              BiomechasoftAccessibilityService.instance?.performGlobal(global)
            }
            val textVal = json.optString("text", "")
            if (textVal.isNotEmpty()) {
              BiomechasoftAccessibilityService.instance?.setFocusedText(textVal)
            }
            if (json.optBoolean("dumpUi", false)) {
              val nodes = BiomechasoftAccessibilityService.instance?.dumpUiTree() ?: org.json.JSONArray()
              sendJson(JSONObject().apply {
                put("type", "ui-tree")
                put("nodes", nodes)
                put("ts", System.currentTimeMillis())
              })
            }
            if (json.has("privacyCurtain")) {
              privacyCurtainEnabled = json.optBoolean("privacyCurtain", false)
              updateNotification(
                if (privacyCurtainEnabled) "Privacy curtain ON (remote control active)"
                else "Remote control active"
              )
              emitStatus("mirroring", if (privacyCurtainEnabled) "Privacy curtain enabled" else "Privacy curtain disabled")
            }
            if (json.optBoolean("getTelemetry", false)) {
              sendJson(JSONObject().apply {
                put("type", "telemetry")
                put("data", collectDeviceTelemetry())
                put("ts", System.currentTimeMillis())
              })
            }
          }
        }
        "clipboard-sync" -> {
          if (controlAllowed) {
            val clipText = json.optString("text", "").take(8192)
            if (clipText.isNotEmpty()) {
              try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                cm.setPrimaryClip(android.content.ClipData.newPlainText("Biomechasoft", clipText))
              } catch (_: Exception) {}
              if (json.optBoolean("autoPaste", false)) {
                BiomechasoftAccessibilityService.instance?.setFocusedText(clipText)
              }
            }
          }
        }
      }
    } catch (_: Exception) {
    }
  }

  /**
   * Collect non-root device diagnostics + AppSec triage metadata (no ADB required).
   */
  private fun collectDeviceTelemetry(): JSONObject {
    val obj = JSONObject()
    try {
      obj.put("model", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
      obj.put("androidVersion", Build.VERSION.RELEASE)
      obj.put("sdkInt", Build.VERSION.SDK_INT)
      obj.put("localIp", TrustStore.getLocalIpAddress())

      val fgPkg = try {
        BiomechasoftAccessibilityService.instance?.rootInActiveWindow?.packageName?.toString() ?: ""
      } catch (_: Exception) { "" }
      obj.put("foregroundPkg", fgPkg)

      try {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
        val mi = android.app.ActivityManager.MemoryInfo()
        am.getMemoryInfo(mi)
        obj.put("ramAvailMb", mi.availMem / (1024 * 1024))
        obj.put("ramTotalMb", mi.totalMem / (1024 * 1024))
        obj.put("lowMemory", mi.lowMemory)
      } catch (_: Exception) {}

      try {
        val bm = getSystemService(Context.BATTERY_SERVICE) as android.os.BatteryManager
        obj.put("batteryPct", bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY))
      } catch (_: Exception) {}

      // AppSec Triage: VPN, HTTP proxy, and user-installed CA certificates (e.g. Burp/mitmproxy)
      var vpnActive = false
      try {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
        val net = cm.activeNetwork
        val caps = if (net != null) cm.getNetworkCapabilities(net) else null
        vpnActive = caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) == true
      } catch (_: Exception) {}
      obj.put("vpnActive", vpnActive)
      obj.put("proxyHost", System.getProperty("http.proxyHost") ?: "")
      obj.put("proxyPort", System.getProperty("http.proxyPort") ?: "")

      var userCaCount = 0
      try {
        val ks = java.security.KeyStore.getInstance("AndroidCAStore")
        ks.load(null)
        val aliases = ks.aliases()
        while (aliases.hasMoreElements()) {
          val a = aliases.nextElement()
          if (a.startsWith("user:")) userCaCount += 1
        }
      } catch (_: Exception) {}
      obj.put("userCaCertCount", userCaCount)
    } catch (_: Exception) {}
    return obj
  }

  private fun computeCaptureSize() {
    val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    val metrics = DisplayMetrics()
    @Suppress("DEPRECATION")
    wm.defaultDisplay.getRealMetrics(metrics)

    val rawW = metrics.widthPixels.coerceAtLeast(1)
    val rawH = metrics.heightPixels.coerceAtLeast(1)
    captureDpi = metrics.densityDpi

    val scale = if (rawW > maxWidth) maxWidth.toFloat() / rawW.toFloat() else 1f
    captureWidth = ((rawW * scale).toInt() / 2) * 2
    captureHeight = ((rawH * scale).toInt() / 2) * 2
    if (captureWidth < 2) captureWidth = 2
    if (captureHeight < 2) captureHeight = 2
  }

  private fun startMediaProjection(resultCode: Int, resultData: Intent) {
    val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    val projection = manager.getMediaProjection(resultCode, resultData)
    if (projection == null) {
      emitStatus("error", "Could not obtain MediaProjection.")
      stopSelf()
      return
    }

    mediaProjection = projection
    isRunning = true

    captureThread = HandlerThread("BiomechasoftCapture").apply { start() }
    captureHandler = Handler(captureThread!!.looper)

    val callback = object : MediaProjection.Callback() {
      override fun onStop() {
        emitStatus("stopped", "Screen sharing ended.")
        stopEverything()
        stopSelf()
      }
    }
    projectionCallback = callback
    projection.registerCallback(callback, captureHandler)

    computeCaptureSize()
    setupVirtualDisplay()
    startAudioCaptureIfAllowed()
  }

  @SuppressLint("MissingPermission")
  private fun startAudioCaptureIfAllowed() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val projection = mediaProjection ?: return

    val hasRecordPerm =
      ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
        PackageManager.PERMISSION_GRANTED
    if (!hasRecordPerm) {
      sendWsStatus("mirroring", "Mirroring live (audio permission not granted)")
      return
    }

    try {
      val config = AudioPlaybackCaptureConfiguration.Builder(projection)
        .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
        .addMatchingUsage(AudioAttributes.USAGE_GAME)
        .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
        .build()

      val format = AudioFormat.Builder()
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(AUDIO_SAMPLE_RATE)
        .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
        .build()

      val minBuf = AudioRecord.getMinBufferSize(
        AUDIO_SAMPLE_RATE,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT
      ).coerceAtLeast(4096)

      val record = AudioRecord.Builder()
        .setAudioFormat(format)
        .setBufferSizeInBytes(minBuf * 2)
        .setAudioPlaybackCaptureConfig(config)
        .build()

      if (record.state != AudioRecord.STATE_INITIALIZED) {
        record.release()
        return
      }

      audioRecord = record
      record.startRecording()

      audioThread = thread(start = true, isDaemon = true, name = "BiomechasoftAudio") {
        val pcmChunk = ByteArray(2048) // ~42ms of 24kHz mono 16-bit PCM
        while (isRunning && audioRecord === record) {
          val read = try {
            record.read(pcmChunk, 0, pcmChunk.size)
          } catch (_: Exception) {
            break
          }

          if (read <= 0 || paused || audioMode == "phone") continue
          val ws = webSocket
          if (ws == null && lanViewers.isEmpty()) continue
          if (ws != null && ws.queueSize() > 512 * 1024 && lanViewers.isEmpty()) continue

          // Header: 'A' 'U' + uint32LE sampleRate + uint8 channels
          val packet = ByteArray(7 + read)
          packet[0] = 0x41.toByte()
          packet[1] = 0x55.toByte()
          val sr = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(AUDIO_SAMPLE_RATE).array()
          System.arraycopy(sr, 0, packet, 2, 4)
          packet[6] = AUDIO_CHANNELS.toByte()
          System.arraycopy(pcmChunk, 0, packet, 7, read)

          if (ws != null && ws.queueSize() <= 512 * 1024) {
            try { ws.send(packet.toByteString(0, packet.size)) } catch (_: Exception) {}
          }
          if (lanViewers.isNotEmpty()) {
            for (v in lanViewers) {
              if (v.isOpen) {
                try { v.send(packet) } catch (_: Exception) {}
              }
            }
          }
        }
      }
    } catch (_: Exception) {
      // Keep video mirroring running cleanly even if audio capture fails on a specific device
    }
  }

  private fun stopAudioCapture() {
    val rec = audioRecord
    audioRecord = null
    try {
      rec?.stop()
    } catch (_: Exception) {
    }
    try {
      rec?.release()
    } catch (_: Exception) {
    }
    audioThread = null
  }

  private fun setupVirtualDisplay() {
    virtualDisplay?.release()
    virtualDisplay = null
    imageReader?.close()
    imageReader = null

    val reader = ImageReader.newInstance(captureWidth, captureHeight, PixelFormat.RGBA_8888, 2)
    imageReader = reader

    reader.setOnImageAvailableListener({ ir ->
      val image = try {
        ir.acquireLatestImage()
      } catch (_: Exception) {
        null
      } ?: return@setOnImageAvailableListener

      try {
        if (paused) return@setOnImageAvailableListener
        val ws = webSocket
        val hasLanViewers = lanViewers.isNotEmpty()
        if (ws == null && !hasLanViewers) return@setOnImageAvailableListener

        val now = System.currentTimeMillis()
        // Idle-aware adaptive FPS (#4): drop to 3 FPS after 2.5s without input, snap back instantly on activity
        val idle = (now - lastActivityMs) > 2500L
        val effectiveFps = if (idle) minOf(targetFps, 3) else targetFps
        val minIntervalMs = (1000L / effectiveFps.coerceIn(2, 30))
        if (now - lastFrameSentMs < minIntervalMs) {
          return@setOnImageAvailableListener
        }

        if (ws != null && ws.queueSize() > 1024 * 1024 && !hasLanViewers) {
          return@setOnImageAvailableListener
        }

        val plane = image.planes[0]
        val buffer = plane.buffer
        val pixelStride = plane.pixelStride
        val rowStride = plane.rowStride
        val rowPadding = rowStride - pixelStride * image.width

        val tempWidth = image.width + rowPadding / pixelStride
        val rawBitmap = Bitmap.createBitmap(tempWidth, image.height, Bitmap.Config.ARGB_8888)
        rawBitmap.copyPixelsFromBuffer(buffer)

        val finalBitmap = if (rowPadding > 0) {
          val cropped = Bitmap.createBitmap(rawBitmap, 0, 0, image.width, image.height)
          rawBitmap.recycle()
          cropped
        } else {
          rawBitmap
        }

        val baos = ByteArrayOutputStream()
        finalBitmap.compress(Bitmap.CompressFormat.JPEG, jpegQuality, baos)
        finalBitmap.recycle()

        val bytes = baos.toByteArray()
        val meta = JSONObject().apply {
          put("type", "frame-meta")
          put("width", image.width)
          put("height", image.height)
        }.toString()
        if (ws != null && ws.queueSize() <= 1024 * 1024) {
          ws.send(bytes.toByteString(0, bytes.size))
          ws.send(meta)
        }
        if (hasLanViewers) {
          for (v in lanViewers) {
            if (v.isOpen) {
              try {
                v.send(bytes)
                v.send(meta)
              } catch (_: Exception) {}
            }
          }
        }
        lastFrameSentMs = now
      } catch (_: Exception) {
      } finally {
        image.close()
      }
    }, captureHandler)

    virtualDisplay = mediaProjection?.createVirtualDisplay(
      "BiomechasoftDisplay",
      captureWidth,
      captureHeight,
      captureDpi,
      DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
      reader.surface,
      null,
      captureHandler
    )
  }

  fun setPaused(shouldPause: Boolean) {
    paused = shouldPause
    val state = if (shouldPause) "paused" else "mirroring"
    val message = if (shouldPause) "Mirroring paused" else "Mirroring live"
    sendWsStatus(state, message)
    emitStatus(state, message)
    updateNotification(message)
  }

  fun setAudioMode(mode: String) {
    if (mode == "phone" || mode == "laptop" || mode == "both") {
      audioMode = mode
      try {
        val json = JSONObject().apply {
          put("type", "audio-mode")
          put("mode", audioMode)
        }
        webSocket?.send(json.toString())
      } catch (_: Exception) {
      }
    }
  }

  fun updateConfig(fps: Int, quality: Int, newMaxWidth: Int) {
    targetFps = fps.coerceIn(3, 30)
    jpegQuality = quality.coerceIn(20, 95)
    val clampedWidth = newMaxWidth.coerceIn(320, 1280)
    if (clampedWidth != maxWidth && isRunning) {
      maxWidth = clampedWidth
      captureHandler?.post {
        computeCaptureSize()
        setupVirtualDisplay()
      }
    }
  }

  fun isRemoteControlAllowed(): Boolean = controlAllowed

  fun setRemoteControlAllowed(allowed: Boolean, reason: String = "") {
    val wasAllowed = controlAllowed
    if (allowed && !BiomechasoftAccessibilityService.isServiceEnabled(this)) {
      controlAllowed = false
      sendJson(
        JSONObject().apply {
          put("type", "control-response")
          put("accepted", false)
          put("reason", "Accessibility service is not enabled on this phone.")
        }
      )
      ScreenMirrorModule.emitControlState(false, "Accessibility service is disabled.")
      return
    }

    controlAllowed = allowed
    if (allowed) {
      val issuedToken = TrustStore.grantController(
        this,
        pendingCtrlPeerId,
        pendingCtrlPeerName,
        pendingCtrlTrustToken.takeIf { it.isNotBlank() }
      )
      activeCtrlPeerId = pendingCtrlPeerId.ifBlank { pendingCtrlPeerName }
      sendJson(
        JSONObject().apply {
          put("type", "control-response")
          put("accepted", true)
          put("trustToken", issuedToken)
          put("hostId", TrustStore.getDeviceId(this@ScreenMirrorService))
          put("hostName", deviceName)
        }
      )
      updateNotification("Remote control ACTIVE — saved as trusted")
      ScreenMirrorModule.emitControlState(true, "Remote control allowed & saved.")
    } else {
      if (wasAllowed) {
        sendJson(
          JSONObject().apply {
            put("type", "control-revoked")
            put("reason", if (reason.isNotEmpty()) reason else "Control revoked on phone.")
          }
        )
      } else if (reason == "denied") {
        sendJson(
          JSONObject().apply {
            put("type", "control-response")
            put("accepted", false)
            put("reason", "Denied on phone.")
          }
        )
      }
      if (isRunning) {
        updateNotification(if (paused) "Mirroring paused" else "Sharing screen live")
      }
      ScreenMirrorModule.emitControlState(false, reason)
    }
  }

  fun revokeIfActivePeer(peerId: String, reason: String) {
    if (controlAllowed && (activeCtrlPeerId.isEmpty() || activeCtrlPeerId == peerId)) {
      activeCtrlPeerId = ""
      setRemoteControlAllowed(false, reason)
    }
  }

  private fun sendJson(json: JSONObject) {
    val payload = json.toString()
    try {
      webSocket?.send(payload)
    } catch (_: Exception) {
    }
    for (v in lanViewers) {
      if (v.isOpen) {
        try { v.send(payload) } catch (_: Exception) {}
      }
    }
  }

  private fun sendWsStatus(state: String, message: String) {
    sendJson(
      JSONObject().apply {
        put("type", "status")
        put("state", state)
        put("message", message)
      }
    )
  }

  private fun emitStatus(state: String, message: String) {
    ScreenMirrorModule.emitStatus(state, message)
  }

  private fun stopEverything() {
    isRunning = false
    paused = false
    if (controlAllowed) {
      controlAllowed = false
      ScreenMirrorModule.emitControlState(false, "Session stopped")
    }

    stopAudioCapture()

    try {
      projectionCallback?.let { mediaProjection?.unregisterCallback(it) }
    } catch (_: Exception) {
    }
    projectionCallback = null

    try {
      virtualDisplay?.release()
    } catch (_: Exception) {
    }
    virtualDisplay = null

    try {
      imageReader?.close()
    } catch (_: Exception) {
    }
    imageReader = null

    try {
      mediaProjection?.stop()
    } catch (_: Exception) {
    }
    mediaProjection = null

    try {
      webSocket?.close(1000, "Stopped by user")
    } catch (_: Exception) {
    }
    webSocket = null

    try {
      lanServer?.stop(500)
    } catch (_: Exception) {
    }
    lanServer = null
    lanViewers.clear()

    okHttpClient?.dispatcher?.executorService?.shutdown()
    okHttpClient = null

    captureThread?.quitSafely()
    captureThread = null
    captureHandler = null
  }

  override fun onDestroy() {
    stopEverything()
    if (instance === this) {
      instance = null
    }
    super.onDestroy()
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Biomechasoft Mirror",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Shows while your screen & audio are being shared"
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(text: String): Notification {
    val stopIntent = Intent(this, ScreenMirrorService::class.java).apply {
      action = ACTION_STOP
    }
    val stopPending = PendingIntent.getService(
      this,
      1,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("Biomechasoft Control")
      .setContentText(text)
      .setSmallIcon(android.R.drawable.ic_menu_view)
      .setOngoing(true)

    if (controlAllowed) {
      val revokeIntent = Intent(this, ScreenMirrorService::class.java).apply {
        action = ACTION_REVOKE_CONTROL
      }
      val revokePending = PendingIntent.getService(
        this,
        2,
        revokeIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      builder.addAction(android.R.drawable.ic_lock_lock, "Stop Control", revokePending)
    }

    builder.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPending)
    return builder.build()
  }

  private fun updateNotification(text: String) {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIF_ID, buildNotification(text))
  }
}
