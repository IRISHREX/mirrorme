package expo.modules.screenmirror

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class StartMirrorOptionsRecord : Record {
  @Field var host: String? = null
  @Field var port: Int = 4789
  @Field var token: String? = null
  @Field var wsUrl: String? = null
  @Field var hostMode: String? = "client"
  @Field var deviceName: String? = null
  @Field var fps: Int = 15
  @Field var quality: Int = 65
  @Field var maxWidth: Int = 720
  @Field var audioMode: String = "both"
}

class ScreenMirrorModule : Module() {
  private var pendingPromise: Promise? = null
  private var pendingOptions: StartMirrorOptionsRecord? = null

  companion object {
    private const val REQUEST_CODE_MEDIA_PROJECTION = 9481
    @Volatile
    private var activeModule: ScreenMirrorModule? = null

    fun emitStatus(state: String, message: String) {
      activeModule?.sendEvent(
        "onStatusChange",
        mapOf(
          "state" to state,
          "message" to message
        )
      )
    }

    fun emitControlRequest(fromName: String, peerId: String = "", trustToken: String = "") {
      activeModule?.sendEvent(
        "onControlRequest",
        mapOf(
          "fromName" to fromName,
          "peerId" to peerId,
          "trustToken" to trustToken
        )
      )
    }

    fun emitControlState(allowed: Boolean, reason: String) {
      activeModule?.sendEvent(
        "onControlStateChange",
        mapOf(
          "allowed" to allowed,
          "reason" to reason
        )
      )
    }

    fun emitAccessibilityStatus(enabled: Boolean) {
      activeModule?.sendEvent(
        "onAccessibilityChange",
        mapOf("enabled" to enabled)
      )
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ScreenMirror")

    Events("onStatusChange", "onControlRequest", "onControlStateChange", "onAccessibilityChange")

    OnCreate {
      activeModule = this@ScreenMirrorModule
    }

    OnDestroy {
      if (activeModule === this@ScreenMirrorModule) {
        activeModule = null
      }
    }

    AsyncFunction("startMirroring") { options: StartMirrorOptionsRecord, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("NO_ACTIVITY", "Current activity is unavailable.", null)
        return@AsyncFunction
      }

      if (pendingPromise != null) {
        pendingPromise?.reject("CANCELLED", "A new mirroring request started.", null)
        pendingPromise = null
      }

      pendingOptions = options
      pendingPromise = promise

      emitStatus("requesting", "Tap \"Start now\" / \"Allow\" to share your screen & audio.")

      val manager = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      val captureIntent = manager.createScreenCaptureIntent()
      activity.startActivityForResult(captureIntent, REQUEST_CODE_MEDIA_PROJECTION)
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CODE_MEDIA_PROJECTION) return@OnActivityResult

      val promise = pendingPromise
      val options = pendingOptions
      pendingPromise = null
      pendingOptions = null

      if (promise == null || options == null) return@OnActivityResult

      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null) {
        emitStatus("stopped", "Screen mirroring permission was denied.")
        promise.reject("PERMISSION_DENIED", "Screen mirroring permission was denied.", null)
        return@OnActivityResult
      }

      val context = appContext.reactContext
      if (context == null) {
        promise.reject("NO_CONTEXT", "React context is unavailable.", null)
        return@OnActivityResult
      }

      val serviceIntent = Intent(context, ScreenMirrorService::class.java).apply {
        action = ScreenMirrorService.ACTION_START
        putExtra(ScreenMirrorService.EXTRA_RESULT_CODE, payload.resultCode)
        putExtra(ScreenMirrorService.EXTRA_RESULT_DATA, data)
        putExtra(ScreenMirrorService.EXTRA_HOST, options.host ?: "")
        putExtra(ScreenMirrorService.EXTRA_PORT, options.port)
        putExtra(ScreenMirrorService.EXTRA_TOKEN, options.token ?: "")
        putExtra(ScreenMirrorService.EXTRA_WS_URL, options.wsUrl ?: "")
        putExtra(ScreenMirrorService.EXTRA_HOST_MODE, options.hostMode ?: "client")
        putExtra(ScreenMirrorService.EXTRA_DEVICE, options.deviceName ?: Build.MODEL)
        putExtra(ScreenMirrorService.EXTRA_FPS, options.fps)
        putExtra(ScreenMirrorService.EXTRA_QUALITY, options.quality)
        putExtra(ScreenMirrorService.EXTRA_MAX_WIDTH, options.maxWidth)
        putExtra(ScreenMirrorService.EXTRA_AUDIO_MODE, options.audioMode)
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(serviceIntent)
      } else {
        context.startService(serviceIntent)
      }

      promise.resolve(true)
    }

    AsyncFunction("stopMirroring") {
      val context = appContext.reactContext
      if (context != null) {
        val stopIntent = Intent(context, ScreenMirrorService::class.java).apply {
          action = ScreenMirrorService.ACTION_STOP
        }
        context.startService(stopIntent)
      }
      emitStatus("stopped", "Mirroring stopped.")
    }

    AsyncFunction("pauseMirroring") {
      ScreenMirrorService.instance?.setPaused(true)
    }

    AsyncFunction("resumeMirroring") {
      ScreenMirrorService.instance?.setPaused(false)
    }

    AsyncFunction("updateConfig") { fps: Int, quality: Int, maxWidth: Int ->
      ScreenMirrorService.instance?.updateConfig(fps, quality, maxWidth)
    }

    AsyncFunction("setAudioMode") { mode: String ->
      ScreenMirrorService.instance?.setAudioMode(mode)
    }

    Function("isMirroring") {
      ScreenMirrorService.isRunning
    }

    Function("isAccessibilityEnabled") {
      val context = appContext.reactContext ?: return@Function false
      BiomechasoftAccessibilityService.isServiceEnabled(context)
    }

    AsyncFunction("openAccessibilitySettings") {
      val context = appContext.currentActivity ?: appContext.reactContext
      if (context != null) {
        val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
      }
    }

    AsyncFunction("setRemoteControlAllowed") { allowed: Boolean, reason: String? ->
      ScreenMirrorService.instance?.setRemoteControlAllowed(allowed, reason ?: "")
    }

    Function("isRemoteControlAllowed") {
      ScreenMirrorService.instance?.isRemoteControlAllowed() ?: false
    }

    Function("getHostIdentity") {
      val context = appContext.reactContext
      if (context == null) {
        mapOf(
          "deviceId" to "000000000",
          "hostToken" to "",
          "deviceName" to (Build.MODEL ?: "Android Phone"),
          "localIp" to "127.0.0.1",
          "lanPort" to ScreenMirrorService.LAN_SERVER_PORT
        )
      } else {
        mapOf(
          "deviceId" to TrustStore.getDeviceId(context),
          "hostToken" to TrustStore.getHostToken(context),
          "deviceName" to TrustStore.getDeviceName(context),
          "localIp" to TrustStore.getLocalIpAddress(),
          "lanPort" to ScreenMirrorService.LAN_SERVER_PORT
        )
      }
    }

    Function("regenerateHostToken") {
      val context = appContext.reactContext ?: return@Function ""
      TrustStore.regenerateHostToken(context)
    }

    Function("getTrustedControllers") {
      val context = appContext.reactContext ?: return@Function emptyList<Map<String, Any>>()
      val arr = TrustStore.getTrustedControllers(context)
      val out = mutableListOf<Map<String, Any>>()
      for (i in 0 until arr.length()) {
        val o = arr.optJSONObject(i) ?: continue
        out.add(
          mapOf(
            "peerId" to o.optString("peerId"),
            "peerName" to o.optString("peerName"),
            "trustToken" to o.optString("trustToken"),
            "controlGranted" to o.optBoolean("controlGranted", false),
            "lastSeenAt" to o.optLong("lastSeenAt", 0L)
          )
        )
      }
      out
    }

    AsyncFunction("revokeTrustedController") { peerId: String ->
      val context = appContext.reactContext
      if (context != null) {
        TrustStore.revokeController(context, peerId)
        ScreenMirrorService.instance?.revokeIfActivePeer(peerId, "Revoked on host phone")
      }
    }

    AsyncFunction("removeTrustedController") { peerId: String ->
      val context = appContext.reactContext
      if (context != null) {
        TrustStore.removeController(context, peerId)
        ScreenMirrorService.instance?.revokeIfActivePeer(peerId, "Removed on host phone")
      }
    }
  }
}
