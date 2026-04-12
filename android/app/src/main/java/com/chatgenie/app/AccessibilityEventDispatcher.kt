package com.chatgenie.app

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Sends WhatsApp-detected text to the React Native JS runtime when the bridge is active.
 */
object AccessibilityEventDispatcher {
  @Volatile
  private var reactContext: ReactApplicationContext? = null

  fun setReactContext(ctx: ReactApplicationContext?) {
    reactContext = ctx
  }

  fun emitWhatsAppMessage(text: String) {
    val ctx = reactContext ?: return
    if (!ctx.hasActiveReactInstance()) return
    val params = Arguments.createMap()
    params.putString("text", text)
    ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("onWhatsAppMessage", params)
  }
}
