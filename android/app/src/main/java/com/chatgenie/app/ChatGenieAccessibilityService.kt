package com.chatgenie.app

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Observes WhatsApp window content and forwards the latest visible message text to React Native.
 * Heuristic: last non-empty text leaf in the active window (WhatsApp UI varies by version).
 */
class ChatGenieAccessibilityService : AccessibilityService() {

  private var lastEmitted: String? = null
  private var lastEmitTime: Long = 0
  private val nativeDebounceMs = 400L

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return

    val pkg = event.packageName?.toString() ?: return
    if (pkg != WHATSAPP && pkg != WHATSAPP_BUSINESS) return

    when (event.eventType) {
      AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED,
      AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
      AccessibilityEvent.TYPE_VIEW_SCROLLED -> {
        // continue
      }
      else -> return
    }

    val root = rootInActiveWindow ?: return
    try {
      val text = extractLatestMessageText(root) ?: return
      if (text.isBlank() || text.length < 2) return

      val now = System.currentTimeMillis()
      if (text == lastEmitted && now - lastEmitTime < nativeDebounceMs) return
      lastEmitted = text
      lastEmitTime = now

      AccessibilityEventDispatcher.emitWhatsAppMessage(text.trim(), this)
    } finally {
      root.recycle()
    }
  }

  override fun onInterrupt() {}

  companion object {
    private const val WHATSAPP = "com.whatsapp"
    private const val WHATSAPP_BUSINESS = "com.whatsapp.w4b"

    private fun extractLatestMessageText(root: AccessibilityNodeInfo): String? {
      val lines = mutableListOf<String>()
      collectTextLeaves(root, lines)
      if (lines.isEmpty()) return null
      // Prefer last substantial line (usually latest bubble)
      return lines.asReversed().firstOrNull { it.length >= 2 } ?: lines.last()
    }

    private fun collectTextLeaves(node: AccessibilityNodeInfo?, out: MutableList<String>) {
      if (node == null) return
      try {
        val t = node.text
        if (t != null && t.isNotEmpty()) {
          val s = t.toString().trim()
          if (s.isNotEmpty() && !isNoise(s)) {
            out.add(s)
          }
        }
        for (i in 0 until node.childCount) {
          collectTextLeaves(node.getChild(i), out)
        }
      } catch (_: Exception) {
        // ignore traversal errors on transient nodes
      }
    }

    private fun isNoise(s: String): Boolean {
      if (s.length > 500) return true
      val lower = s.lowercase()
      if (lower.contains("end-to-end encrypted")) return true
      if (lower.contains("typing")) return true
      if (lower.contains("online")) return true
      if (lower.contains("messages and calls are")) return true
      return false
    }
  }
}
