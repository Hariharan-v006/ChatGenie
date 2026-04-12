package com.chatgenie.app

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * SYSTEM_ALERT_WINDOW overlay: draggable bubble; short tap copies reply text.
 */
object ReplyOverlayManager {

  private var windowManager: WindowManager? = null
  private var overlayView: LinearLayout? = null
  private var layoutParams: WindowManager.LayoutParams? = null

  private var dragInitialX = 0
  private var dragInitialY = 0
  private var dragTouchStartX = 0f
  private var dragTouchStartY = 0f
  private var dragging = false

  @SuppressLint("ClickableViewAccessibility")
  fun show(context: Context, message: String) {
    val app = context.applicationContext
    val wm = app.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    windowManager = wm

    hide(app)

    val density = app.resources.displayMetrics.density
    val touchSlop = 24f * density

    val tv = TextView(app).apply {
      text = message
      setTextColor(0xFFFAFAFA.toInt())
      textSize = 15f
      setPadding(dp(app, 16), dp(app, 14), dp(app, 16), dp(app, 6))
      maxLines = 10
    }

    val hint = TextView(app).apply {
      text = "Tap to copy · drag to move"
      setTextColor(0xFFa1a1aa.toInt())
      textSize = 11f
      setPadding(dp(app, 16), 0, dp(app, 16), dp(app, 12))
    }

    val container = LinearLayout(app).apply {
      orientation = LinearLayout.VERTICAL
      addView(tv)
      addView(hint)
      background = android.graphics.drawable.GradientDrawable().apply {
        setColor(0xEE18181B.toInt())
        cornerRadius = dp(app, 14).toFloat()
      }
      elevation = dp(app, 10).toFloat()
    }

    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

    val lp = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      type,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = 32
      y = 180
    }

    layoutParams = lp

    container.setOnTouchListener { v, event ->
      val p = layoutParams ?: return@setOnTouchListener false
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          dragging = false
          dragInitialX = p.x
          dragInitialY = p.y
          dragTouchStartX = event.rawX
          dragTouchStartY = event.rawY
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = abs(event.rawX - dragTouchStartX)
          val dy = abs(event.rawY - dragTouchStartY)
          if (dx + dy > touchSlop) dragging = true
          if (dragging) {
            p.x = dragInitialX + (event.rawX - dragTouchStartX).roundToInt()
            p.y = dragInitialY + (event.rawY - dragTouchStartY).roundToInt()
            try {
              wm.updateViewLayout(v, p)
            } catch (_: Exception) {}
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!dragging) {
            val cm = app.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("ChatGenie", message))
            Toast.makeText(app, "Copied", Toast.LENGTH_SHORT).show()
          }
          true
        }
        else -> false
      }
    }

    overlayView = container

    try {
      wm.addView(container, lp)
    } catch (_: Exception) {
      Toast.makeText(app, "Cannot show overlay — allow “Display over other apps”", Toast.LENGTH_LONG).show()
    }
  }

  fun hide(context: Context) {
    val wm = windowManager
      ?: context.applicationContext.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    val v = overlayView ?: return
    try {
      wm?.removeViewImmediate(v)
    } catch (_: Exception) {
    }
    overlayView = null
    layoutParams = null
    windowManager = null
  }

  private fun dp(ctx: Context, v: Int): Int {
    return (v * ctx.resources.displayMetrics.density).roundToInt()
  }
}
