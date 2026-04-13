package com.chatgenie.app

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AccessibilityBridgeModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = MODULE_NAME

  override fun initialize() {
    super.initialize()
    AccessibilityEventDispatcher.setReactContext(reactApplicationContext)
  }

  override fun invalidate() {
    AccessibilityEventDispatcher.setReactContext(null)
    super.invalidate()
  }

  @ReactMethod
  fun showReplyBubble(text: String) {
    val ctx = reactApplicationContext
    ctx.runOnUiQueueThread {
      ReplyOverlayManager.show(ctx, text)
    }
  }

  @ReactMethod
  fun hideReplyBubble() {
    val ctx = reactApplicationContext
    ctx.runOnUiQueueThread {
      ReplyOverlayManager.hide(ctx)
    }
  }

  @ReactMethod
  fun openAccessibilitySettings() {
    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }
    reactApplicationContext.startActivity(intent)
  }

  @ReactMethod
  fun openOverlayPermissionSettings() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
    val intent = Intent(
      Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
      Uri.parse("package:${reactApplicationContext.packageName}")
    ).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }
    try {
      reactApplicationContext.startActivity(intent)
    } catch (_: Exception) {
      val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.parse("package:${reactApplicationContext.packageName}")
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      reactApplicationContext.startActivity(fallback)
    }
  }

  @ReactMethod
  fun canDrawOverlays(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
      promise.resolve(true)
      return
    }
    promise.resolve(Settings.canDrawOverlays(reactApplicationContext))
  }

  @ReactMethod
  fun isAccessibilityServiceEnabled(promise: Promise) {
    val ctx = reactApplicationContext
    val am = ctx.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
    val list =
      am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_GENERIC)
    val targetName = ChatGenieAccessibilityService::class.java.name
    val enabled = list.any { info ->
      val si = info.resolveInfo.serviceInfo
      si.packageName == ctx.packageName && si.name == targetName
    }
    promise.resolve(enabled)
  }

  @ReactMethod
  fun setLiveModeEnabled(enabled: Boolean) {
    LiveModeState.setEnabled(reactApplicationContext, enabled)
  }

  @ReactMethod
  fun getLiveModeEnabled(promise: Promise) {
    promise.resolve(LiveModeState.isEnabled(reactApplicationContext))
  }

  /** Required for NativeEventEmitter on RN new architecture */
  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  companion object {
    const val MODULE_NAME = "AccessibilityBridge"
  }
}
