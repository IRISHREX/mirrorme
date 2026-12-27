package expo.modules.screenmirror

import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom

object TrustStore {
  private const val PREFS_NAME = "biomechasoft_trust"
  private const val KEY_DEVICE_ID = "device_id"
  private const val KEY_HOST_TOKEN = "host_token"
  private const val KEY_DEVICE_NAME = "device_name"
  private const val KEY_CONTROLLERS = "trusted_controllers"

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun randomHex(bytes: Int = 16): String {
    val arr = ByteArray(bytes)
    SecureRandom().nextBytes(arr)
    return arr.joinToString("") { "%02x".format(it) }
  }

  private fun randomNineDigitId(): String {
    val rng = SecureRandom()
    return (100000000 + rng.nextInt(900000000)).toString()
  }

  fun getDeviceId(context: Context): String {
    val p = prefs(context)
    var id = p.getString(KEY_DEVICE_ID, null)
    if (id.isNullOrBlank()) {
      id = randomNineDigitId()
      p.edit().putString(KEY_DEVICE_ID, id).apply()
    }
    return id
  }

  fun getHostToken(context: Context): String {
    val p = prefs(context)
    var tok = p.getString(KEY_HOST_TOKEN, null)
    if (tok.isNullOrBlank()) {
      tok = randomHex(16)
      p.edit().putString(KEY_HOST_TOKEN, tok).apply()
    }
    return tok
  }

  fun regenerateHostToken(context: Context): String {
    val tok = randomHex(16)
    prefs(context).edit().putString(KEY_HOST_TOKEN, tok).apply()
    return tok
  }

  fun getDeviceName(context: Context): String {
    val p = prefs(context)
    return p.getString(KEY_DEVICE_NAME, null)?.takeIf { it.isNotBlank() }
      ?: (Build.MODEL ?: "Android Phone")
  }

  fun getTrustedControllers(context: Context): JSONArray {
    val raw = prefs(context).getString(KEY_CONTROLLERS, "[]") ?: "[]"
    return try {
      JSONArray(raw)
    } catch (_: Exception) {
      JSONArray()
    }
  }

  private fun saveTrustedControllers(context: Context, arr: JSONArray) {
    prefs(context).edit().putString(KEY_CONTROLLERS, arr.toString()).apply()
  }

  fun isTrustedAndGranted(context: Context, peerId: String, trustToken: String): JSONObject? {
    if (peerId.isBlank() || trustToken.isBlank()) return null
    val arr = getTrustedControllers(context)
    for (i in 0 until arr.length()) {
      val item = arr.optJSONObject(i) ?: continue
      if (
        item.optString("peerId") == peerId &&
        item.optString("trustToken") == trustToken &&
        item.optBoolean("controlGranted", false)
      ) {
        item.put("lastSeenAt", System.currentTimeMillis())
        saveTrustedControllers(context, arr)
        return item
      }
    }
    return null
  }

  fun grantController(
    context: Context,
    peerId: String,
    peerName: String,
    existingToken: String? = null
  ): String {
    val cleanId = peerId.ifBlank { peerName.ifBlank { "peer-${System.currentTimeMillis()}" } }
    val token = existingToken?.takeIf { it.isNotBlank() } ?: randomHex(16)
    val arr = getTrustedControllers(context)
    val next = JSONArray()
    val now = System.currentTimeMillis()
    val record = JSONObject().apply {
      put("peerId", cleanId)
      put("peerName", peerName.ifBlank { "Device" })
      put("trustToken", token)
      put("controlGranted", true)
      put("lastSeenAt", now)
    }
    next.put(record)
    for (i in 0 until arr.length()) {
      val item = arr.optJSONObject(i) ?: continue
      if (item.optString("peerId") != cleanId) next.put(item)
    }
    saveTrustedControllers(context, next)
    return token
  }

  fun revokeController(context: Context, peerId: String) {
    val arr = getTrustedControllers(context)
    for (i in 0 until arr.length()) {
      val item = arr.optJSONObject(i) ?: continue
      if (item.optString("peerId") == peerId) {
        item.put("controlGranted", false)
        item.put("revokedAt", System.currentTimeMillis())
      }
    }
    saveTrustedControllers(context, arr)
  }

  fun removeController(context: Context, peerId: String) {
    val arr = getTrustedControllers(context)
    val next = JSONArray()
    for (i in 0 until arr.length()) {
      val item = arr.optJSONObject(i) ?: continue
      if (item.optString("peerId") != peerId) next.put(item)
    }
    saveTrustedControllers(context, next)
  }

  fun getLocalIpAddress(): String {
    return try {
      val interfaces = NetworkInterface.getNetworkInterfaces() ?: return "127.0.0.1"
      var fallback: String? = null
      while (interfaces.hasMoreElements()) {
        val nif = interfaces.nextElement()
        if (!nif.isUp || nif.isLoopback) continue
        val addrs = nif.inetAddresses
        while (addrs.hasMoreElements()) {
          val addr = addrs.nextElement()
          if (addr is Inet4Address && !addr.isLoopbackAddress) {
            val ip = addr.hostAddress ?: continue
            if (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")) {
              if (nif.name.contains("wlan", ignoreCase = true)) return ip
              if (fallback == null) fallback = ip
            }
          }
        }
      }
      fallback ?: "127.0.0.1"
    } catch (_: Exception) {
      "127.0.0.1"
    }
  }
}
