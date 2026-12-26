package com.chronicai.nativeapp.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val EmeraldPrimary = Color(0xFF10B981)
val EmeraldDark = Color(0xFF059669)
val TealAccent = Color(0xFF14B8A6)
val CyanAccent = Color(0xFF06B6D4)

private val DarkColors = darkColorScheme(
    primary = EmeraldPrimary,
    onPrimary = Color(0xFF031A13),
    secondary = TealAccent,
    onSecondary = Color(0xFF031A13),
    background = Color(0xFF04100D),
    onBackground = Color(0xFFF8FAFC),
    surface = Color(0xFF0B1A16),
    onSurface = Color(0xFFF8FAFC),
    surfaceVariant = Color(0xFF122620),
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = Color(0xFF1E3A32),
    error = Color(0xFFEF4444),
)

private val LightColors = lightColorScheme(
    primary = EmeraldDark,
    onPrimary = Color.White,
    secondary = TealAccent,
    onSecondary = Color.White,
    background = Color(0xFFF3F8F6),
    onBackground = Color(0xFF0F172A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFE6F2EE),
    onSurfaceVariant = Color(0xFF475569),
    outline = Color(0xFFCBD5E1),
    error = Color(0xFFDC2626),
)

@Composable
fun ChronicAITheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content,
    )
}
