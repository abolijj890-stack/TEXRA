package com.texra.messenger

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun TexraProfileScreen(
    profile: TexraProfileDto,
    isContact: Boolean,
    onToggleContact: () -> Unit,
    onBack: () -> Unit,
    onMessage: () -> Unit
) {
    val navy = Color(0xFF080E1B)
    val panel = Color(0xFF111D30)
    val blue = Color(0xFF55C8FF)
    Column(
        modifier = Modifier.fillMaxSize().background(navy).padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Text("پروفایل کاربر", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
        }
        Spacer(Modifier.height(42.dp))
        Box(
            Modifier.size(104.dp).background(Color(0xFF1C3B5C), CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Text((profile.displayName ?: profile.username ?: "T").take(1), color = blue, fontSize = 38.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(18.dp))
        Text(profile.displayName ?: "کاربر TEXRA", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text("@${profile.username ?: "بدون شناسه"}", color = Color(0xFF9FB5D5), fontSize = 14.sp)
        Spacer(Modifier.height(24.dp))
        Column(
            Modifier.fillMaxWidth().background(panel, RoundedCornerShape(18.dp)).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("شناسه کاربری", color = Color(0xFF9FB5D5), fontSize = 12.sp)
            Text("@${profile.username ?: "ثبت نشده"}", color = Color.White, fontWeight = FontWeight.Medium)
            Text("شناسه حساب", color = Color(0xFF9FB5D5), fontSize = 12.sp)
            Text(profile.userId, color = Color.White, fontSize = 12.sp)
        }
        Spacer(Modifier.height(22.dp))
        Button(
            onClick = onToggleContact,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(
                containerColor = if (isContact) Color(0xFF3A2630) else Color(0xFF203B5E),
                contentColor = Color.White
            )
        ) {
            Text(if (isContact) "حذف از مخاطبین" else "افزودن به مخاطبین", fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(10.dp))
        Button(
            onClick = onMessage,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)
        ) {
            Icon(Icons.Default.Chat, contentDescription = null)
            Spacer(Modifier.size(8.dp))
            Text("ارسال پیام", fontWeight = FontWeight.Bold)
        }
    }
}
