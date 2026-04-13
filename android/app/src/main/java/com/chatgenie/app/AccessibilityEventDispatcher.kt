package com.chatgenie.app

import android.content.Context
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

  fun emitWhatsAppMessage(text: String, fallbackContext: Context? = null) {
    val ctx = reactContext
    if (ctx == null || !ctx.hasActiveReactInstance()) {
      if (fallbackContext != null && LiveModeState.isEnabled(fallbackContext)) {
        val preview = text.take(180)
        ReplyOverlayManager.show(
          fallbackContext,
          "New message detected on WhatsApp.\n$preview\n\nOpen ChatGenie for AI reply."
        )
      }
      return
    }
    val params = Arguments.createMap()
    params.putString("text", text)
    ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("onWhatsAppMessage", params)
  }
}
