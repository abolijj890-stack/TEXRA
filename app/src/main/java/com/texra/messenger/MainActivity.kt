package com.texra.messenger

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.rgb(8, 14, 27))
            setPadding(32, 32, 32, 32)
        }

        root.addView(TextView(this).apply {
            text = "TEXRA"
            textSize = 38f
            setTextColor(Color.rgb(85, 200, 255))
            gravity = Gravity.CENTER
        })

        root.addView(TextView(this).apply {
            text = "آزمایش پایهٔ اندروید"
            textSize = 18f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        })

        root.addView(TextView(this).apply {
            text = "اگر این صفحه باز شود، اجرای Activity و رابط بومی اندروید سالم است."
            textSize = 14f
            setTextColor(Color.LTGRAY)
            gravity = Gravity.CENTER
        })

        setContentView(root)
    }
}
