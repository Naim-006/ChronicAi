package com.chronicai.nativeapp.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chronicai.nativeapp.ui.MainUiState
import com.chronicai.nativeapp.ui.theme.CyanAccent
import com.chronicai.nativeapp.ui.theme.EmeraldDark
import com.chronicai.nativeapp.ui.theme.EmeraldPrimary

@Composable
fun DashboardScreen(
    state: MainUiState,
    onRefresh: () -> Unit,
    onNavigateTab: (Int) -> Unit,
    onQuickLogVital: () -> Unit,
) {
    val bundle = state.bundle
    val activeMeds = remember(bundle.medications) {
        bundle.medications.filter { it.status.equals("active", ignoreCase = true) }
    }
    val takenCount = bundle.takenMedIdsToday.size
    val latestGlucose = bundle.metrics.firstOrNull { it.metricType == "glucose" }
    val latestBp = bundle.metrics.firstOrNull { it.metricType == "blood_pressure" }
    val latestHr = bundle.metrics.firstOrNull { it.metricType == "heart_rate" }

    val regimenPercent = remember(activeMeds.size, takenCount, latestGlucose, latestBp) {
        val parts = mutableListOf<Int>()
        if (activeMeds.isNotEmpty()) {
            parts += ((takenCount.toFloat() / activeMeds.size) * 100).toInt().coerceIn(0, 100)
        }
        latestGlucose?.let { g ->
            parts += if (g.valuePrimary in 70.0..140.0) 100 else 65
        }
        latestBp?.let { bp ->
            val dia = bp.valueSecondary ?: 80.0
            parts += if (bp.valuePrimary < 135.0 && dia < 85.0) 100 else 65
        }
        if (parts.isEmpty()) 0 else parts.average().toInt().coerceIn(0, 100)
    }

    val regimenLabel = when {
        regimenPercent >= 85 -> "Optimal"
        regimenPercent >= 60 -> "On Track"
        regimenPercent > 0 -> "Attention"
        else -> "No Data"
    }

    val firstName = bundle.profile?.fullName?.split(" ")?.firstOrNull()?.takeIf { it.isNotBlank() }
        ?: state.session?.email?.substringBefore("@")
        ?: "Patient"

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column {
                    Text(
                        text = "OVERVIEW",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.4.sp,
                        color = EmeraldDark,
                    )
                    Text(
                        text = "Welcome back, $firstName",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                }
                IconButton(onClick = onRefresh) {
                    if (state.isRefreshing) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                    } else {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh")
                    }
                }
            }
        }

        // Active Health Regimen Card
        item {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(EmeraldPrimary),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Favorite, contentDescription = null, tint = Color(0xFF031A13))
                            }
                            Column {
                                Text(
                                    text = if (!bundle.profile?.chronicConditions.isNullOrEmpty())
                                        "Active Health Regimen" else "General Wellness",
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 15.sp,
                                )
                                Text(
                                    text = bundle.profile?.chronicConditions?.takeIf { it.isNotEmpty() }
                                        ?.joinToString(" · ")
                                        ?: "No chronic conditions recorded",
                                    fontSize = 12.sp,
                                    color = EmeraldDark,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }

                        // Native Score Ring
                        Box(modifier = Modifier.size(60.dp), contentAlignment = Alignment.Center) {
                            val trackColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                val stroke = 6.dp.toPx()
                                drawArc(
                                    color = trackColor,
                                    startAngle = -90f,
                                    sweepAngle = 360f,
                                    useCenter = false,
                                    style = Stroke(width = stroke, cap = StrokeCap.Round),
                                )
                                drawArc(
                                    color = EmeraldPrimary,
                                    startAngle = -90f,
                                    sweepAngle = 360f * (regimenPercent / 100f),
                                    useCenter = false,
                                    style = Stroke(width = stroke, cap = StrokeCap.Round),
                                )
                            }
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("$regimenPercent%", fontWeight = FontWeight.Black, fontSize = 12.sp)
                                Text(regimenLabel, fontSize = 8.sp, color = EmeraldDark, fontWeight = FontWeight.Bold)
                            }
                        }
                    }

                    // Live Vitals Waveform Canvas
                    val recentVals = remember(bundle.metrics) {
                        bundle.metrics.take(7).reversed().map { it.valuePrimary.toFloat() }
                    }
                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        if (recentVals.size >= 2) {
                            val minV = recentVals.min()
                            val maxV = recentVals.max()
                            val span = (maxV - minV).takeIf { it > 0.01f } ?: 1f
                            val pts = recentVals.mapIndexed { idx, v ->
                                val x = 12f + (idx.toFloat() / (recentVals.size - 1)) * (size.width - 24f)
                                val y = size.height - 10f - ((v - minV) / span) * (size.height - 20f)
                                Offset(x, y)
                            }
                            val path = Path().apply {
                                moveTo(pts.first().x, pts.first().y)
                                for (i in 1 until pts.size) {
                                    val prev = pts[i - 1]
                                    val cur = pts[i]
                                    val midX = (prev.x + cur.x) / 2f
                                    cubicTo(midX, prev.y, midX, cur.y, cur.x, cur.y)
                                }
                            }
                            drawPath(path, color = EmeraldPrimary, style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round))
                            pts.forEachIndexed { idx, p ->
                                drawCircle(
                                    color = EmeraldPrimary,
                                    radius = if (idx == pts.lastIndex) 5.dp.toPx() else 3.5.dp.toPx(),
                                    center = p,
                                )
                            }
                        } else {
                            drawLine(
                                color = EmeraldPrimary.copy(alpha = 0.4f),
                                start = Offset(0f, size.height / 2f),
                                end = Offset(size.width, size.height / 2f),
                                strokeWidth = 2.dp.toPx(),
                            )
                        }
                    }

                    Text(
                        text = "$takenCount/${activeMeds.size} meds today · ${bundle.metrics.size} vitals logged",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = EmeraldDark,
                    )

                    LinearProgressIndicator(
                        progress = { regimenPercent / 100f },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(7.dp)
                            .clip(CircleShape),
                        color = EmeraldPrimary,
                        trackColor = MaterialTheme.colorScheme.surfaceVariant,
                    )
                }
            }
        }

        // Vitals Summary Grid
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                VitalMiniCard(
                    modifier = Modifier.weight(1f),
                    title = "Fasting Glucose",
                    value = latestGlucose?.let { "${it.valuePrimary.toInt()} mg/dL" } ?: "--",
                    icon = Icons.Rounded.WaterDrop,
                    tint = EmeraldPrimary,
                    onClick = { onNavigateTab(2) },
                )
                VitalMiniCard(
                    modifier = Modifier.weight(1f),
                    title = "Blood Pressure",
                    value = latestBp?.let { "${it.valuePrimary.toInt()}/${(it.valueSecondary ?: 78.0).toInt()}" } ?: "--/--",
                    icon = Icons.Rounded.MonitorHeart,
                    tint = CyanAccent,
                    onClick = { onNavigateTab(2) },
                )
            }
        }

        // Quick Actions (2x2 Grid - without Copilot as requested)
        item {
            Text(
                text = "QUICK ACTIONS",
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.2.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                QuickActionTile(
                    modifier = Modifier.weight(1f),
                    title = "Log Vitals",
                    subtitle = "BP, Glucose",
                    icon = Icons.Rounded.Timeline,
                    onClick = onQuickLogVital,
                )
                QuickActionTile(
                    modifier = Modifier.weight(1f),
                    title = "Scan Record",
                    subtitle = "Camera OCR",
                    icon = Icons.Rounded.DocumentScanner,
                    onClick = { onNavigateTab(4) },
                )
            }
            Spacer(Modifier.height(10.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                QuickActionTile(
                    modifier = Modifier.weight(1f),
                    title = "Medications",
                    subtitle = "$takenCount/${activeMeds.size} logged",
                    icon = Icons.Rounded.Medication,
                    onClick = { onNavigateTab(1) },
                )
                QuickActionTile(
                    modifier = Modifier.weight(1f),
                    title = "Share QR",
                    subtitle = "Doctor access ID",
                    icon = Icons.Rounded.QrCode2,
                    onClick = { onNavigateTab(4) },
                )
            }
        }

        // Upcoming Appointment
        item {
            val upcoming = bundle.appointments.firstOrNull { it.status == "upcoming" }
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.Event, contentDescription = null, tint = EmeraldPrimary, modifier = Modifier.size(18.dp))
                        Text("UPCOMING VISIT", fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.1.sp)
                    }
                    if (upcoming != null) {
                        Text(upcoming.doctorName ?: "Scheduled Consultation", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Text(
                            listOfNotNull(upcoming.specialty, upcoming.hospital, upcoming.appointmentDate?.take(10))
                                .joinToString(" · "),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    } else {
                        Text(
                            "No upcoming appointments scheduled.",
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        if (latestHr != null) {
            item {
                Text(
                    text = "Latest Pulse: ${latestHr.valuePrimary.toInt()} bpm",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun VitalMiniCard(
    modifier: Modifier = Modifier,
    title: String,
    value: String,
    icon: ImageVector,
    tint: Color,
    onClick: () -> Unit,
) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(20.dp))
            Text(title, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.SemiBold)
            Text(value, fontSize = 18.sp, fontWeight = FontWeight.Black)
        }
    }
}

@Composable
private fun QuickActionTile(
    modifier: Modifier = Modifier,
    title: String,
    subtitle: String,
    icon: ImageVector,
    onClick: () -> Unit,
) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(EmeraldPrimary.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = EmeraldDark, modifier = Modifier.size(20.dp))
            }
            Column {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                Text(subtitle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
            }
        }
    }
}
