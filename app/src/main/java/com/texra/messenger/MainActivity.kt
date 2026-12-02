package com.texra.messenger

import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 48)
        }
        root.addView(TextView(this).apply {
            text = "TEXRA — ComponentActivity 1.9.3 test"
            textSize = 22f
        })
        root.addView(TextView(this).apply {
            text = "این نسخه فقط ComponentActivity نسخه 1.9.3 است؛ Compose اجرا نمی‌شود."
            textSize = 16f
        })
        setContentView(root)
    }
}
