package expo.modules.screenmirror

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ComponentName
import android.content.Context
import android.graphics.Path
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.hypot

/**
 * Consent-based AccessibilityService for Biomechasoft Control.
 *
 * Security invariant: NO gesture, global action, or text edit is ever dispatched
 * unless BOTH ScreenMirrorService.isRunning == true AND the user has explicitly
 * tapped "Allow Control" for the current session (ScreenMirrorService.controlAllowed == true).
 */
class BiomechasoftAccessibilityService : AccessibilityService() {

  companion object {
    @Volatile
    var instance: BiomechasoftAccessibilityService? = null
      private set

    fun isServiceEnabled(context: Context): Boolean {
      if (instance != null) return true
      return try {
        val expected = ComponentName(context, BiomechasoftAccessibilityService::class.java)
        val enabled = Settings.Secure.getString(
          context.contentResolver,
          Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false
        enabled.split(':').any { entry ->
          val cn = ComponentName.unflattenFromString(entry)
          cn != null && cn.packageName == expected.packageName && cn.className == expected.className
        }
      } catch (_: Exception) {
        false
      }
    }
  }

  private var downX: Float = 0.5f
  private var downY: Float = 0.5f
  private var downTimeMs: Long = 0L
  private var lastX: Float = 0.5f
  private var lastY: Float = 0.5f

  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
    ScreenMirrorModule.emitAccessibilityStatus(true)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Intentionally empty: we do NOT scrape or transmit accessibility events/screen text.
  }

  override fun onInterrupt() {
    // Revoke active control if system interrupts the accessibility service.
    ScreenMirrorService.instance?.setRemoteControlAllowed(false, "Accessibility service interrupted")
  }

  override fun onUnbind(intent: android.content.Intent?): Boolean {
    if (instance === this) {
      instance = null
    }
    ScreenMirrorService.instance?.setRemoteControlAllowed(false, "Accessibility service disabled")
    ScreenMirrorModule.emitAccessibilityStatus(false)
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    if (instance === this) {
      instance = null
    }
    super.onDestroy()
  }

  private fun isControlPermitted(): Boolean {
    val svc = ScreenMirrorService.instance
    return svc != null && ScreenMirrorService.isRunning && svc.isRemoteControlAllowed()
  }

  private fun screenSize(): Pair<Int, Int> {
    val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    val metrics = DisplayMetrics()
    @Suppress("DEPRECATION")
    wm.defaultDisplay.getRealMetrics(metrics)
    return Pair(metrics.widthPixels.coerceAtLeast(1), metrics.heightPixels.coerceAtLeast(1))
  }

  private fun clamp01(v: Double): Float = v.coerceIn(0.0, 1.0).toFloat()

  fun handleDesktopInput(
    type: String,
    button: String,
    nx: Double,
    ny: Double,
    wheelDelta: Int,
    key: String,
    keyDown: Boolean
  ) {
    if (!isControlPermitted()) return

    when (type) {
      "move" -> {
        lastX = clamp01(nx)
        lastY = clamp01(ny)
      }
      "down" -> {
        val cx = clamp01(nx)
        val cy = clamp01(ny)
        lastX = cx
        lastY = cy
        if (button == "right") {
          performGlobal("back")
          return
        }
        downX = cx
        downY = cy
        downTimeMs = System.currentTimeMillis()
      }
      "up" -> {
        if (button == "right") return
        val ux = clamp01(nx)
        val uy = clamp01(ny)
        lastX = ux
        lastY = uy
        val dist = hypot((ux - downX).toDouble(), (uy - downY).toDouble())
        val elapsed = (System.currentTimeMillis() - downTimeMs).coerceIn(40L, 1200L)
        if (dist < 0.03) {
          performTap(ux, uy, if (elapsed > 450L) elapsed else 60L)
        } else {
          performSwipe(downX, downY, ux, uy, elapsed.coerceIn(140L, 700L))
        }
      }
      "wheel" -> {
        if (wheelDelta == 0) return
        val anchorX = lastX.coerceIn(0.15f, 0.85f)
        if (wheelDelta < 0) {
          // Scroll down -> swipe finger upward
          performSwipe(anchorX, 0.68f, anchorX, 0.32f, 220L)
        } else {
          // Scroll up -> swipe finger downward
          performSwipe(anchorX, 0.32f, anchorX, 0.68f, 220L)
        }
      }
      "key" -> {
        if (!keyDown) return
        when (key) {
          "Escape", "BrowserBack" -> performGlobal("back")
          "Home" -> performGlobal("home")
          "Backspace" -> backspaceFocusedField()
          "Enter" -> pressEnterOnFocusedField()
          " " -> appendTextToFocusedField(" ")
          else -> {
            if (key.length == 1) {
              appendTextToFocusedField(key)
            }
          }
        }
      }
    }
  }

  fun performTap(nx: Float, ny: Float, durationMs: Long = 60L): Boolean {
    if (!isControlPermitted() || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    val (w, h) = screenSize()
    val x = (nx.coerceIn(0f, 1f) * (w - 1))
    val y = (ny.coerceIn(0f, 1f) * (h - 1))

    val path = Path().apply { moveTo(x, y) }
    val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs.coerceIn(20L, 2000L))
    val gesture = GestureDescription.Builder().addStroke(stroke).build()
    return dispatchGesture(gesture, null, null)
  }

  fun performSwipe(nx1: Float, ny1: Float, nx2: Float, ny2: Float, durationMs: Long = 240L): Boolean {
    if (!isControlPermitted() || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    val (w, h) = screenSize()
    val x1 = (nx1.coerceIn(0f, 1f) * (w - 1))
    val y1 = (ny1.coerceIn(0f, 1f) * (h - 1))
    val x2 = (nx2.coerceIn(0f, 1f) * (w - 1))
    val y2 = (ny2.coerceIn(0f, 1f) * (h - 1))

    val path = Path().apply {
      moveTo(x1, y1)
      lineTo(x2, y2)
    }
    val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs.coerceIn(60L, 1500L))
    val gesture = GestureDescription.Builder().addStroke(stroke).build()
    return dispatchGesture(gesture, null, null)
  }

  fun performGlobal(actionName: String): Boolean {
    if (!isControlPermitted()) return false
    val code = when (actionName) {
      "back" -> GLOBAL_ACTION_BACK
      "home" -> GLOBAL_ACTION_HOME
      "recents" -> GLOBAL_ACTION_RECENTS
      "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
      else -> return false
    }
    return performGlobalAction(code)
  }

  private fun findEditableFocus(): AccessibilityNodeInfo? {
    val root = rootInActiveWindow ?: return null
    val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
    if (focused != null && focused.isEditable) return focused
    return null
  }

  fun setFocusedText(text: String): Boolean {
    if (!isControlPermitted()) return false
    val node = findEditableFocus() ?: return false
    val args = Bundle().apply {
      putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
    }
    return node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
  }

  private fun appendTextToFocusedField(addition: String) {
    val node = findEditableFocus() ?: return
    val current = node.text?.toString() ?: ""
    val hint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) node.hintText?.toString() else null
    val base = if (hint != null && current == hint) "" else current
    val args = Bundle().apply {
      putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, base + addition)
    }
    node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
  }

  private fun pressEnterOnFocusedField() {
    val node = findEditableFocus() ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val sent = node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
      if (sent) return
    }
    appendTextToFocusedField("\n")
  }

  /**
   * Dump a compact semantic UI tree of visible interactive/labeled nodes for
   * consent-gated AI automation (normalized cx/cy coordinates in 0..1).
   */
  fun dumpUiTree(maxNodes: Int = 90): JSONArray {
    val result = JSONArray()
    if (!isControlPermitted()) return result
    val root = rootInActiveWindow ?: return result
    val (screenW, screenH) = screenSize()
    val rect = android.graphics.Rect()
    val queue = ArrayDeque<AccessibilityNodeInfo>()
    queue.add(root)

    while (queue.isNotEmpty() && result.length() < maxNodes) {
      val node = queue.removeFirst()
      if (!node.isVisibleToUser) continue

      val text = node.text?.toString()?.trim() ?: ""
      val desc = node.contentDescription?.toString()?.trim() ?: ""
      val resId = node.viewIdResourceName?.substringAfterLast('/') ?: ""
      val isInteractive = node.isClickable || node.isEditable || node.isScrollable || node.isLongClickable

      if (isInteractive || text.isNotEmpty() || desc.isNotEmpty()) {
        node.getBoundsInScreen(rect)
        if (rect.width() > 0 && rect.height() > 0) {
          val cx = ((rect.left + rect.right) / 2.0 / screenW).coerceIn(0.0, 1.0)
          val cy = ((rect.top + rect.bottom) / 2.0 / screenH).coerceIn(0.0, 1.0)
          val item = JSONObject().apply {
            if (text.isNotEmpty()) put("text", text.take(120))
            if (desc.isNotEmpty()) put("desc", desc.take(120))
            if (resId.isNotEmpty()) put("id", resId.take(64))
            put("cls", node.className?.toString()?.substringAfterLast('.') ?: "")
            if (node.isClickable) put("clickable", true)
            if (node.isEditable) put("editable", true)
            if (node.isScrollable) put("scrollable", true)
            put("cx", Math.round(cx * 1000.0) / 1000.0)
            put("cy", Math.round(cy * 1000.0) / 1000.0)
          }
          result.put(item)
        }
      }

      val childCount = node.childCount
      for (i in 0 until childCount) {
        val child = node.getChild(i)
        if (child != null) queue.add(child)
      }
    }
    return result
  }

  private fun backspaceFocusedField() {
    val node = findEditableFocus() ?: return
    val current = node.text?.toString() ?: ""
    if (current.isEmpty()) return
    val args = Bundle().apply {
      putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, current.dropLast(1))
    }
    node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
  }
}
